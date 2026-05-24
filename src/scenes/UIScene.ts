import Phaser from 'phaser';
import { SCENE_KEYS } from './BootScene';
import type { MatchConfig } from './MenuScene';
import { Minimap } from '../world/Minimap';
import type { GameMap } from '../world/Map';
import type { FogOfWar } from '../world/Fog';
import type { GameScene } from './GameScene';
import type { Entity } from '../entities/Entity';
import type { PlayerState } from '../state/PlayerState';
import type { ProductionQueue } from '../systems/Production';
import type { UnitProductionQueue } from '../systems/UnitProduction';
import type { SuperWeaponSystem } from '../systems/SuperWeapon';
import { Sidebar } from '../ui/Sidebar';

const MINIMAP_SIZE = 180;
const SIDEBAR_W = 200;

export class UIScene extends Phaser.Scene {
  matchConfig!: MatchConfig;
  private creditsText!: Phaser.GameObjects.Text;
  private powerText!: Phaser.GameObjects.Text;
  private minimap?: Minimap;
  private selectionText!: Phaser.GameObjects.Text;
  private sidebar?: Sidebar;
  private placingHint?: Phaser.GameObjects.Text;
  private superBar?: Phaser.GameObjects.Container;
  private superSlots = new Map<number, { ring: Phaser.GameObjects.Graphics; text: Phaser.GameObjects.Text }>();
  private lastSelection: Entity[] = [];
  private selectionPanelRefreshAt = 0;

  constructor() {
    super({ key: SCENE_KEYS.UI });
  }

  init(data: MatchConfig): void {
    this.matchConfig = data;
  }

  create(): void {
    const { width, height } = this.scale;

    // 顶部资源栏
    this.add.rectangle(0, 0, width, 40, 0x000000, 0.7).setOrigin(0, 0).setStrokeStyle(1, 0x444466);
    this.creditsText = this.add.text(20, 12, '$ 0', { fontSize: '16px', color: '#ffd966', fontStyle: 'bold' });
    this.powerText = this.add.text(220, 12, '⚡ 0 / 0', { fontSize: '16px', color: '#88ff88' });
    this.add
      .text(width - SIDEBAR_W - 20, 12, `${this.matchConfig.playerFaction === 'allies' ? '盟军' : '苏军'} · ${this.diffLabel()}`, {
        fontSize: '14px', color: '#cccccc',
      })
      .setOrigin(1, 0);

    const muteIndicator = this.add.text(width - SIDEBAR_W - 200, 12, '', {
      fontSize: '13px', color: '#ff8888',
    }).setOrigin(1, 0);

    // 右侧建造栏背景
    this.add.rectangle(width - SIDEBAR_W, 40, SIDEBAR_W, height - 40, 0x05050a, 0.85).setOrigin(0, 0).setStrokeStyle(1, 0x444466);

    // 左下选中信息
    this.add.rectangle(0, height - 100, 260, 100, 0x000000, 0.6).setOrigin(0, 0).setStrokeStyle(1, 0x444466);
    this.selectionText = this.add.text(10, height - 92, '未选中', {
      fontSize: '13px', color: '#cccccc', lineSpacing: 4, wordWrap: { width: 240 },
    });

    // 底部提示
    this.add.text(width / 2, height - 12, 'ASD 平移 / 中键拖 / 滚轮缩 / 左键选+命令 / 右键取消选中 / QWERT 建造栏 / F 维修 / M 静音 / ESC 取消', {
      fontSize: '12px', color: '#666666',
    }).setOrigin(0.5);

    // 放置提示
    this.placingHint = this.add.text(width / 2, 60, '', {
      fontSize: '15px', color: '#33ff66', backgroundColor: '#000000', padding: { x: 10, y: 5 },
    }).setOrigin(0.5).setVisible(false);

    // 超武条（左下方上方）
    this.superBar = this.add.container(10, height - 160);

    const gameScene = this.scene.get(SCENE_KEYS.GAME) as GameScene;
    gameScene.events.on('selection-change', (sel: Entity[]) => {
      this.lastSelection = sel;
      this.refreshSelectionPanel(sel);
    });
    gameScene.events.on('power-update', () => this.refreshPower());
    gameScene.events.on('game-end', (win: boolean) => this.showGameEnd(win));
    gameScene.events.on('voice-muted', (muted: boolean) => {
      muteIndicator.setText(muted ? '🔇 静音' : '');
    });

    const tryInit = () => {
      const map = this.registry.get('map') as GameMap | undefined;
      const ps = this.registry.get('playerState') as PlayerState | undefined;
      const queue = this.registry.get('production') as ProductionQueue | undefined;
      const infQ = this.registry.get('infantryQueue') as UnitProductionQueue | undefined;
      const vehQ = this.registry.get('vehicleQueue') as UnitProductionQueue | undefined;
      const fog = this.registry.get('fog') as FogOfWar | undefined;
      const sw = this.registry.get('superWeapon') as SuperWeaponSystem | undefined;
      if (!map || !ps || !queue || !infQ || !vehQ) return;

      if (!this.minimap) {
        this.minimap = new Minimap(this, map, gameScene.cameras.main, this.matchConfig.playerFaction,
          width - MINIMAP_SIZE - SIDEBAR_W - 10, 50, MINIMAP_SIZE);
        if (fog) this.minimap.setFog(fog);
        this.minimap.setPlayerState(ps);
      }
      if (!this.sidebar) {
        this.sidebar = new Sidebar(this, this.matchConfig.playerFaction, ps, queue, infQ, vehQ,
          width - SIDEBAR_W, 50);
        this.sidebar.onPurchaseBuilding = (name) => gameScene.startProduction(name);
        this.sidebar.onPickupBuilding = (def) => gameScene.beginPlacement(def);
        this.sidebar.onPurchaseUnit = (name, cat) => gameScene.startUnitProduction(name, cat);
        this.sidebar.onActivateSuper = () => {
          // 超武单独从 superBar 触发
        };
      }
      this.refreshCredits();
      this.refreshPower();
      ps.on('credits-change', () => this.refreshCredits());

      gameScene.placement.on('begin', (def: { label: string }) => {
        this.placingHint?.setText(`放置: ${def.label}（左键确认 / 右键或 ESC 取消）`).setVisible(true);
      });
      gameScene.placement.on('cancel', () => this.placingHint?.setVisible(false));

      if (sw) {
        sw.on('targeting-begin', () => {
          this.placingHint?.setText('选择目标点（左键确认 / 右键或 ESC 取消）').setVisible(true);
        });
        sw.on('targeting-cancel', () => this.placingHint?.setVisible(false));
        sw.on('register', () => this.refreshSuperBar());
        sw.on('ready', () => this.refreshSuperBar());
      }
    };
    tryInit();
    gameScene.events.once('map-ready', tryInit);
  }

  update(_t: number, delta: number): void {
    this.minimap?.update(delta);
    this.sidebar?.update();
    this.refreshSuperBar();
    // 电力每秒刷一次
    if (this.time.now % 1000 < 16) this.refreshPower();
    // 选中面板每 300ms 重刷一次，让 HP / 维修状态实时更新
    if (this.lastSelection.length > 0 && this.time.now >= this.selectionPanelRefreshAt) {
      this.selectionPanelRefreshAt = this.time.now + 300;
      // 过滤已死亡的实体
      this.lastSelection = this.lastSelection.filter((e) => e.active);
      this.refreshSelectionPanel(this.lastSelection);
    }
  }

  private refreshCredits(): void {
    const ps = this.registry.get('playerState') as PlayerState | undefined;
    if (!ps) return;
    this.creditsText.setText(`$ ${ps.getCredits().toLocaleString()}`);
  }

  private refreshPower(): void {
    const ps = this.registry.get('playerState') as PlayerState | undefined;
    if (!ps) return;
    const { produced, consumed } = ps.computePower();
    const ok = consumed <= produced;
    this.powerText.setText(`⚡ ${consumed} / ${produced}`);
    this.powerText.setColor(ok ? '#88ff88' : '#ff6666');
  }

  private refreshSuperBar(): void {
    const sw = this.registry.get('superWeapon') as SuperWeaponSystem | undefined;
    const gameScene = this.scene.get(SCENE_KEYS.GAME) as GameScene;
    if (!sw || !this.superBar) return;
    const list = sw.list(this.matchConfig.playerFaction);

    // 清除已不存在的卡
    for (const [id, refs] of [...this.superSlots]) {
      if (!list.find((i) => i.building.id === id)) {
        refs.ring.destroy();
        refs.text.destroy();
        this.superSlots.delete(id);
      }
    }

    list.forEach((inst, idx) => {
      let refs = this.superSlots.get(inst.building.id);
      const x = idx * 70;
      const y = 0;
      if (!refs) {
        const ring = this.add.graphics().setPosition(x + 30, y + 30);
        const text = this.add.text(x + 30, y + 62, '', { fontSize: '10px', color: '#cccccc' }).setOrigin(0.5);
        refs = { ring, text };
        this.superBar!.add([ring, text]);
        this.superSlots.set(inst.building.id, refs);
        ring.setInteractive(new Phaser.Geom.Circle(0, 0, 28), Phaser.Geom.Circle.Contains);
        ring.on('pointerup', () => {
          if (inst.ready) gameScene.activateSuperWeapon(inst.building.id);
        });
      }
      refs.ring.setPosition(x + 30, y + 30);
      refs.text.setPosition(x + 30, y + 62);
      const pct = inst.ready ? 1 : inst.chargeMs / inst.def.superChargeMs!;
      refs.ring.clear();
      refs.ring.fillStyle(0x000000, 0.7);
      refs.ring.fillCircle(0, 0, 28);
      // 充能弧
      refs.ring.lineStyle(4, inst.ready ? 0x33ff66 : 0xffaa00, 1);
      refs.ring.beginPath();
      refs.ring.arc(0, 0, 24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct, false);
      refs.ring.strokePath();
      // 内圈标签
      const labelText = inst.def.superKind === 'nuke' ? '核弹' : inst.def.superKind === 'lightning' ? '闪电' : '?';
      refs.text.setText(`${labelText} ${inst.ready ? '就绪' : Math.floor((1 - pct) * (inst.def.superChargeMs! / 1000)) + 's'}`);
    });
  }

  private showGameEnd(win: boolean): void {
    const { width, height } = this.scale;
    this.add.rectangle(0, 0, width, height, 0x000000, 0.7).setOrigin(0, 0).setDepth(5000);
    this.add.text(width / 2, height / 2 - 60, win ? '胜利' : '失败', {
      fontSize: '64px', color: win ? '#33ff66' : '#ff5555', fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(5001);
    const btn = this.add.rectangle(width / 2, height / 2 + 40, 200, 50, 0x4a4a6a).setStrokeStyle(2, 0xffaa00).setInteractive({ useHandCursor: true }).setDepth(5001);
    this.add.text(width / 2, height / 2 + 40, '返回主菜单', { fontSize: '18px', color: '#ffffff' }).setOrigin(0.5).setDepth(5002);
    btn.on('pointerup', () => {
      this.scene.stop(SCENE_KEYS.GAME);
      this.scene.start(SCENE_KEYS.MENU);
    });
  }

  private diffLabel(): string {
    return { easy: '简单', normal: '普通', hard: '困难' }[this.matchConfig.difficulty];
  }

  private refreshSelectionPanel(sel: Entity[]): void {
    if (sel.length === 0) { this.selectionText.setText('未选中'); return; }
    if (sel.length === 1) {
      const e = sel[0];
      const lines = [
        `${e.stats.label}`,
        `HP: ${Math.ceil(e.hp)} / ${e.stats.hp}`,
        `阵营: ${e.faction === 'allies' ? '盟军' : e.faction === 'soviet' ? '苏军' : '中立'}`,
      ];
      if (e.kind === 'building' && e.faction === this.matchConfig.playerFaction) {
        const gs = this.scene.get(SCENE_KEYS.GAME) as GameScene;
        const isRep = gs.repair?.isRepairing(e as import('../entities/Building').Building);
        if (isRep) lines.push('维修中（F 停止）');
        else if (e.hp < e.stats.hp) lines.push('F 开始维修');
      }
      this.selectionText.setText(lines.join('\n'));
      return;
    }
    const counts = new Map<string, number>();
    for (const e of sel) counts.set(e.stats.label, (counts.get(e.stats.label) ?? 0) + 1);
    const lines = [`选中 ${sel.length} 个单位`];
    for (const [label, n] of counts) lines.push(`· ${label} × ${n}`);
    this.selectionText.setText(lines.join('\n'));
  }
}
