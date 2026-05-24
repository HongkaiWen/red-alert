import Phaser from 'phaser';
import { BUILDING_DEFS, buildableForFaction, type BuildingDef } from '../config/buildings';
import { unitListForFaction, type UnitStats } from '../config/units';
import type { PlayerState } from '../state/PlayerState';
import type { ProductionQueue } from '../systems/Production';
import type { UnitProductionQueue } from '../systems/UnitProduction';

type TabKey = 'building' | 'defense' | 'infantry' | 'vehicle' | 'super';

const TAB_DEFS: { key: TabKey; label: string }[] = [
  { key: 'building', label: '建筑' },
  { key: 'defense', label: '防御' },
  { key: 'infantry', label: '步兵' },
  { key: 'vehicle', label: '载具' },
  { key: 'super', label: '超武' },
];

const CARD_W = 184;
const CARD_H = 50;
const CARD_GAP = 3;

interface CardRefs {
  kind: 'building' | 'unit';
  defName: string;
  container: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.Rectangle;
  label: Phaser.GameObjects.Text;
  cost: Phaser.GameObjects.Text;
  status: Phaser.GameObjects.Text;
  progressBar: Phaser.GameObjects.Graphics;
  readyOverlay: Phaser.GameObjects.Rectangle;
  queueBadge?: Phaser.GameObjects.Text;
  shortcutHint?: Phaser.GameObjects.Text;
}

function labelOf(name: string): string {
  return BUILDING_DEFS[name]?.label ?? name;
}

export class Sidebar {
  readonly scene: Phaser.Scene;
  readonly playerState: PlayerState;
  readonly buildingQueue: ProductionQueue;
  readonly infantryQueue: UnitProductionQueue;
  readonly vehicleQueue: UnitProductionQueue;
  readonly originX: number;
  readonly originY: number;
  readonly faction: 'allies' | 'soviet';

  onPurchaseBuilding?: (name: string) => { ok: boolean; reason?: string };
  onPickupBuilding?: (def: BuildingDef) => void;
  onPurchaseUnit?: (name: string, category: 'infantry' | 'vehicle') => { ok: boolean; reason?: string };
  onActivateSuper?: (name: string) => void;

  private currentTab: TabKey = 'building';
  private tabBtns = new Map<TabKey, Phaser.GameObjects.Container>();
  private cards = new Map<string, CardRefs>();
  private toast?: Phaser.GameObjects.Text;
  private toastTimer = 0;

  constructor(
    scene: Phaser.Scene,
    faction: 'allies' | 'soviet',
    playerState: PlayerState,
    buildingQueue: ProductionQueue,
    infantryQueue: UnitProductionQueue,
    vehicleQueue: UnitProductionQueue,
    originX: number,
    originY: number,
  ) {
    this.scene = scene;
    this.faction = faction;
    this.playerState = playerState;
    this.buildingQueue = buildingQueue;
    this.infantryQueue = infantryQueue;
    this.vehicleQueue = vehicleQueue;
    this.originX = originX;
    this.originY = originY;

    this.buildTabs();
    this.buildCards();
    this.setTab('building');
    this.bindHotkeys();

    buildingQueue.on('change', () => this.refresh());
    infantryQueue.on('change', () => this.refresh());
    vehicleQueue.on('change', () => this.refresh());
    playerState.on('credits-change', () => this.refresh());
  }

  private buildTabs(): void {
    const tabW = 38;
    const tabH = 32;
    const tabGap = 2;
    const totalW = (tabW + tabGap) * TAB_DEFS.length - tabGap;
    const startX = this.originX + (200 - totalW) / 2;
    TAB_DEFS.forEach((t, i) => {
      const left = startX + i * (tabW + tabGap);
      const top = this.originY;
      const bg = this.scene.add
        .rectangle(left, top, tabW, tabH, 0x202030)
        .setOrigin(0, 0)
        .setStrokeStyle(1, 0x444466)
        .setInteractive(new Phaser.Geom.Rectangle(0, 0, tabW, tabH), Phaser.Geom.Rectangle.Contains);
      // label 不参与点击，只显示
      this.scene.add.text(left + tabW / 2, top + tabH / 2, t.label, { fontSize: '12px', color: '#cccccc' }).setOrigin(0.5);
      // 快捷键提示
      const shortcut = this.scene.add.text(left + tabW / 2, top + tabH + 10, `QWERT`.charAt(i), {
        fontSize: '10px', color: '#8888aa',
      }).setOrigin(0.5).setVisible(false);
      bg.on('pointerover', () => {
        bg.setStrokeStyle(2, 0xffaa00);
        shortcut.setVisible(true);
      });
      bg.on('pointerout', () => {
        bg.setStrokeStyle(1, 0x444466);
        shortcut.setVisible(false);
      });
      bg.on('pointerup', () => this.setTab(t.key));
      this.tabBtns.set(t.key, bg as unknown as Phaser.GameObjects.Container);
    });
  }

  private bindHotkeys(): void {
    const kb = this.scene.input.keyboard;
    if (!kb) return;
    // Q/W/E/R/T 切换五个 tab（按顺序对应 TAB_DEFS）
    const codes = [
      Phaser.Input.Keyboard.KeyCodes.Q,
      Phaser.Input.Keyboard.KeyCodes.W,
      Phaser.Input.Keyboard.KeyCodes.E,
      Phaser.Input.Keyboard.KeyCodes.R,
      Phaser.Input.Keyboard.KeyCodes.T,
    ];
    codes.forEach((code, i) => {
      const def = TAB_DEFS[i];
      if (!def) return;
      kb.addKey(code).on('down', () => this.setTab(def.key));
    });
    // 1-9 数字键快速点击卡片
    const numCodes = [
      Phaser.Input.Keyboard.KeyCodes.ONE,
      Phaser.Input.Keyboard.KeyCodes.TWO,
      Phaser.Input.Keyboard.KeyCodes.THREE,
      Phaser.Input.Keyboard.KeyCodes.FOUR,
      Phaser.Input.Keyboard.KeyCodes.FIVE,
      Phaser.Input.Keyboard.KeyCodes.SIX,
      Phaser.Input.Keyboard.KeyCodes.SEVEN,
      Phaser.Input.Keyboard.KeyCodes.EIGHT,
      Phaser.Input.Keyboard.KeyCodes.NINE,
    ];
    numCodes.forEach((code, i) => {
      kb.addKey(code).on('down', () => this.clickCardByIndex(i + 1));
    });
  }

  private clickCardByIndex(index: number): void {
    const visibleCards = this.getVisibleCards();
    if (index < 1 || index > visibleCards.length) return;
    const refs = visibleCards[index - 1];
    const def = refs.kind === 'building'
      ? BUILDING_DEFS[refs.defName]
      : this.unitDef(refs.defName);
    if (!def) return;
    if (refs.kind === 'building') {
      this.clickBuildingCard(def as BuildingDef);
    } else {
      this.clickUnitCard(def as UnitStats);
    }
  }

  private getVisibleCards(): CardRefs[] {
    const visible: CardRefs[] = [];
    for (const [key, refs] of this.cards) {
      if (refs.container.visible) visible.push(refs);
    }
    return visible;
  }

  private setTab(tab: TabKey): void {
    this.currentTab = tab;
    for (const [key, c] of this.tabBtns) {
      // c 实际是 Rectangle（构造时改用 bg 直接当按钮）
      const bg = c as unknown as Phaser.GameObjects.Rectangle;
      if (key === tab) bg.setFillStyle(0x4a4a6a);
      else bg.setFillStyle(0x202030);
    }
    this.refresh();
  }

  private buildCards(): void {
    // 建筑（含 main + defense + super）
    for (const def of buildableForFaction(this.faction)) {
      this.makeBuildingCard(def);
    }
    // 单位
    for (const u of unitListForFaction(this.faction)) {
      this.makeUnitCard(u);
    }
  }

  private makeBuildingCard(def: BuildingDef): void {
    const refs = this.makeCardSkeleton(def.name, 'building', def.label, def.cost);
    refs.container.on('pointerup', () => this.clickBuildingCard(def));
    this.cards.set('b:' + def.name, refs);
  }

  private makeUnitCard(def: UnitStats): void {
    const refs = this.makeCardSkeleton(def.name, 'unit', def.label, def.cost);
    refs.container.on('pointerup', () => this.clickUnitCard(def));
    refs.queueBadge = this.scene.add.text(CARD_W - 20, 4, '', { fontSize: '11px', color: '#ffd966' });
    refs.container.add(refs.queueBadge);
    this.cards.set('u:' + def.name, refs);
  }

  private makeCardSkeleton(defName: string, kind: 'building' | 'unit', label: string, cost: number): CardRefs {
    const bg = this.scene.add.rectangle(0, 0, CARD_W, CARD_H, 0x202030, 0.95).setOrigin(0, 0).setStrokeStyle(1, 0x444466);
    const labelT = this.scene.add.text(8, 5, label, { fontSize: '13px', color: '#ffffff', fontStyle: 'bold' });
    const costT = this.scene.add.text(8, 22, `$${cost}`, { fontSize: '11px', color: '#ffd966' });
    const status = this.scene.add.text(8, 35, '', { fontSize: '10px', color: '#aa9999' });
    const progressBar = this.scene.add.graphics();
    const readyOverlay = this.scene.add.rectangle(0, 0, CARD_W, CARD_H, 0x33ff66, 0.15).setOrigin(0, 0).setVisible(false);
    const container = this.scene.add
      .container(0, 0, [bg, progressBar, readyOverlay, labelT, costT, status])
      .setSize(CARD_W, CARD_H);
    // Phaser Container 的 origin 固定 (0.5, 0.5)，hitArea 默认会以 container.x 为中心扩散；
    // 但 child 是从 container.x 起向右下绘制。所以把 hitArea 起点偏移 (w/2, h/2)，
    // 让 hit 区与视觉对齐。
    container.setInteractive(
      new Phaser.Geom.Rectangle(CARD_W / 2, CARD_H / 2, CARD_W, CARD_H),
      Phaser.Geom.Rectangle.Contains,
    );
    // 快捷键提示（1-9 数字键）
    const shortcutHint = this.scene.add.text(CARD_W - 10, CARD_H + 6, '', {
      fontSize: '10px', color: '#8888aa',
    }).setOrigin(1, 0).setVisible(false);
    container.add(shortcutHint);
    container.on('pointerover', () => {
      bg.setStrokeStyle(1, 0xffaa00);
      shortcutHint.setVisible(true);
    });
    container.on('pointerout', () => {
      bg.setStrokeStyle(1, 0x444466);
      shortcutHint.setVisible(false);
    });
    return {
      kind, defName, container, bg, label: labelT, cost: costT, status, progressBar, readyOverlay, shortcutHint,
    };
  }

  private clickBuildingCard(def: BuildingDef): void {
    if (def.category === 'super') {
      // 超武建筑：与普通建筑同流程，但放置后才能激活
      // 不在 super tab 里走另一个流程
    }
    const slot = this.buildingQueue.slot;
    if (slot && slot.def.name === def.name) {
      if (slot.phase === 'ready') {
        this.onPickupBuilding?.(def);
        return;
      }
      // 取消并退款
      this.buildingQueue.cancel(true);
      return;
    }
    if (slot) {
      this.showToast('建筑队列已被占用');
      return;
    }
    const res = this.onPurchaseBuilding?.(def.name) ?? { ok: false, reason: '未接入' };
    if (!res.ok && res.reason) this.showToast(res.reason);
  }

  private clickUnitCard(def: UnitStats): void {
    const cat: 'infantry' | 'vehicle' = (def.archetype === 'vehicle' || def.archetype === 'harvester') ? 'vehicle' : 'infantry';
    const res = this.onPurchaseUnit?.(def.name, cat) ?? { ok: false, reason: '未接入' };
    if (!res.ok && res.reason) this.showToast(res.reason);
  }

  private refresh(): void {
    // 切换 tab：只显示当前 tab 的卡片
    const visible: CardRefs[] = [];
    for (const [key, refs] of this.cards) {
      const kind = key.startsWith('b:') ? 'building' : 'unit';
      let show = false;
      if (kind === 'building') {
        const def = BUILDING_DEFS[refs.defName];
        if (this.currentTab === 'building' && def.category === 'main') show = true;
        if (this.currentTab === 'defense' && def.category === 'defense') show = true;
        if (this.currentTab === 'super' && def.category === 'super') show = true;
      } else {
        // unit
        const u = this.unitDef(refs.defName);
        if (u) {
          if (this.currentTab === 'infantry' && (u.archetype === 'infantry' || u.archetype === 'engineer')) show = true;
          if (this.currentTab === 'vehicle' && (u.archetype === 'vehicle' || u.archetype === 'harvester')) show = true;
        }
      }
      refs.container.setVisible(show);
      if (show) {
        if (!refs.container.input?.enabled) {
          refs.container.setInteractive(
            new Phaser.Geom.Rectangle(CARD_W / 2, CARD_H / 2, CARD_W, CARD_H),
            Phaser.Geom.Rectangle.Contains,
          );
        }
        visible.push(refs);
      } else {
        refs.container.disableInteractive();
        refs.container.setPosition(-9999, -9999);
      }
    }

    // 重新摆位（tab 高 32 + 间隔 12 = 44px 偏移）
    visible.forEach((refs, i) => {
      const x = this.originX + 8;
      const y = this.originY + 44 + i * (CARD_H + CARD_GAP);
      refs.container.setPosition(x, y);
    });

    // 状态更新
    const credits = this.playerState.getCredits();
    const buildingSlot = this.buildingQueue.slot;
    for (const refs of visible) {
      if (refs.kind === 'building') {
        const def = BUILDING_DEFS[refs.defName];
        const prereqMissing = def.prereqs.filter((p) => !this.playerState.hasBuilding(p));
        const isProducing = !!buildingSlot && buildingSlot.def.name === def.name;
        const isReady = isProducing && buildingSlot!.phase === 'ready';
        const isBuilding = isProducing && buildingSlot!.phase === 'building';
        const lacksCredits = credits < def.cost;
        const queueBusy = !!buildingSlot && !isProducing;
        const disabled = prereqMissing.length > 0 || (!isProducing && lacksCredits) || queueBusy;
        refs.bg.setFillStyle(disabled ? 0x121218 : 0x202030, 0.95);
        refs.label.setColor(disabled ? '#666666' : '#ffffff');
        refs.cost.setColor(lacksCredits ? '#ff7777' : '#ffd966');
        if (prereqMissing.length > 0) {
          refs.status.setText('需: ' + prereqMissing.map(labelOf).join('、'));
        } else if (isBuilding) {
          refs.status.setText(`建造中 ${Math.floor(this.buildingQueue.getProgressPct() * 100)}%`);
        } else if (isReady) {
          refs.status.setText('就绪 — 点击放置');
        } else {
          refs.status.setText(def.category === 'super' ? '超级武器' : '');
        }
        refs.progressBar.clear();
        if (isBuilding) {
          refs.progressBar.fillStyle(0xffaa00, 0.4);
          refs.progressBar.fillRect(0, 0, CARD_W * this.buildingQueue.getProgressPct(), CARD_H);
        }
        refs.readyOverlay.setVisible(isReady);
        if (isReady) {
          const phase = (Math.sin(this.scene.time.now / 200) + 1) / 2;
          refs.readyOverlay.setAlpha(0.15 + phase * 0.25);
        }
      } else {
        // unit
        const def = this.unitDef(refs.defName);
        if (!def) continue;
        const queue = (def.archetype === 'vehicle' || def.archetype === 'harvester') ? this.vehicleQueue : this.infantryQueue;
        const hasProducer = this.playerState.hasBuilding(def.producedBy);
        const lacksCredits = credits < def.cost;
        const disabled = !hasProducer || lacksCredits;
        refs.bg.setFillStyle(disabled ? 0x121218 : 0x202030, 0.95);
        refs.label.setColor(disabled ? '#666666' : '#ffffff');
        refs.cost.setColor(lacksCredits ? '#ff7777' : '#ffd966');
        const queued = queue.countOf(def.name);
        if (refs.queueBadge) refs.queueBadge.setText(queued > 0 ? `×${queued}` : '');
        if (!hasProducer) {
          refs.status.setText(`需 ${labelOf(def.producedBy)}`);
        } else {
          refs.status.setText('');
        }
        // 进度（当前队列头是这个单位时）
        refs.progressBar.clear();
        const head = queue.slots[0];
        if (head && head.def.name === def.name) {
          const pct = queue.getProgressPct(def.name);
          refs.progressBar.fillStyle(0xffaa00, 0.4);
          refs.progressBar.fillRect(0, 0, CARD_W * pct, CARD_H);
          refs.status.setText(`训练中 ${Math.floor(pct * 100)}%`);
        }
      }
    }

    this.refreshToast();
  }

  private unitDef(name: string): UnitStats | undefined {
    return unitListForFaction(this.faction).find((u) => u.name === name);
  }

  private showToast(msg: string): void {
    if (!this.toast) {
      this.toast = this.scene.add.text(this.originX + 10, this.originY - 22, '', {
        fontSize: '12px', color: '#ffcc66', backgroundColor: '#000000', padding: { x: 6, y: 3 },
      });
    }
    this.toast.setText(msg).setAlpha(1);
    this.toastTimer = this.scene.time.now + 2000;
  }

  private refreshToast(): void {
    if (!this.toast) return;
    const r = this.toastTimer - this.scene.time.now;
    if (r <= 0) this.toast.setAlpha(0);
    else if (r < 400) this.toast.setAlpha(r / 400);
  }

  update(): void {
    this.refresh();
  }
}
