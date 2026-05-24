import Phaser from 'phaser';
import { Entity, EntityRegistry, type Faction } from '../entities/Entity';

/**
 * SelectionSystem
 * - 左键单击：选中点下方实体（点击空白：清空选择）
 * - 左键拖拽：框选玩家阵营单位
 * - Shift 加选
 * - 数字 1..9：选择编队；Ctrl+1..9：创建编队；双击数字：跳转相机
 */
export class SelectionSystem {
  readonly scene: Phaser.Scene;
  readonly playerFaction: Faction;
  selected: Set<Entity> = new Set();

  private groups = new Map<number, Set<Entity>>();
  private lastNumPress = new Map<number, number>();

  private boxStartWorld?: Phaser.Math.Vector2;
  private boxScreenStart = new Phaser.Math.Vector2();
  private boxActive = false;
  private boxGraphics: Phaser.GameObjects.Graphics;

  private ctrlKey: Phaser.Input.Keyboard.Key;
  private shiftKey: Phaser.Input.Keyboard.Key;

  /** 选中变化事件回调 */
  onChange?: (selected: Entity[]) => void;
  /** 右键命令回调（M3 使用） */
  onCommand?: (worldX: number, worldY: number, target: Entity | null, additive: boolean) => void;

  constructor(scene: Phaser.Scene, playerFaction: Faction) {
    this.scene = scene;
    this.playerFaction = playerFaction;
    this.boxGraphics = scene.add.graphics();
    this.boxGraphics.setScrollFactor(0).setDepth(10000);

    const kb = scene.input.keyboard!;
    this.ctrlKey = kb.addKey(Phaser.Input.Keyboard.KeyCodes.CTRL);
    this.shiftKey = kb.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT);

    scene.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onPointerDown(p));
    scene.input.on('pointermove', (p: Phaser.Input.Pointer) => this.onPointerMove(p));
    scene.input.on('pointerup', (p: Phaser.Input.Pointer) => this.onPointerUp(p));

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
      kb.addKey(code).on('down', () => this.onNumKey(i + 1));
    });
  }

  private isPlayerSelectable(e: Entity): boolean {
    return e.faction === this.playerFaction;
  }

  private onPointerDown(p: Phaser.Input.Pointer): void {
    if (p.middleButtonDown()) return;
    // 忽略落在 HUD 区域的点击（右侧 sidebar 200px、顶部资源栏 40px、左下选中面板 260×100）
    const w = this.scene.scale.width;
    const h = this.scene.scale.height;
    if (p.x > w - 200 || p.y < 40) return;
    if (p.x < 260 && p.y > h - 100) return;
    if (p.rightButtonDown()) {
      this.handleRightClick(p);
      return;
    }
    if (!p.leftButtonDown()) return;
    this.boxScreenStart.set(p.x, p.y);
    const world = this.scene.cameras.main.getWorldPoint(p.x, p.y);
    this.boxStartWorld = new Phaser.Math.Vector2(world.x, world.y);
    this.boxActive = false;
  }

  private onPointerMove(p: Phaser.Input.Pointer): void {
    if (!this.boxStartWorld || !p.leftButtonDown()) return;
    const dx = p.x - this.boxScreenStart.x;
    const dy = p.y - this.boxScreenStart.y;
    if (!this.boxActive && Math.hypot(dx, dy) > 4) this.boxActive = true;
    if (this.boxActive) {
      const world = this.scene.cameras.main.getWorldPoint(p.x, p.y);
      this.drawBox(this.boxStartWorld.x, this.boxStartWorld.y, world.x, world.y);
    }
  }

  private onPointerUp(p: Phaser.Input.Pointer): void {
    if (!this.boxStartWorld) return;
    const additive = this.shiftKey.isDown;
    if (this.boxActive) {
      const end = this.scene.cameras.main.getWorldPoint(p.x, p.y);
      const rect = new Phaser.Geom.Rectangle(
        Math.min(this.boxStartWorld.x, end.x),
        Math.min(this.boxStartWorld.y, end.y),
        Math.abs(end.x - this.boxStartWorld.x),
        Math.abs(end.y - this.boxStartWorld.y),
      );
      const inBox = EntityRegistry.instance
        .inRect(rect)
        .filter((e) => this.isPlayerSelectable(e) && e.kind === 'unit');
      this.commitSelection(inBox, additive);
    } else {
      const world = this.scene.cameras.main.getWorldPoint(p.x, p.y);
      const hit = this.findEntityAt(world.x, world.y);
      if (hit && this.isPlayerSelectable(hit)) {
        // 点中己方实体 → 选中
        this.commitSelection([hit], additive);
      } else if (hit && hit.faction !== this.playerFaction && hit.faction !== 'neutral' && this.selected.size > 0) {
        // 点中敌方 + 已有选中 → 攻击
        this.onCommand?.(world.x, world.y, hit, additive);
      } else if (!hit && this.selected.size > 0 && !additive) {
        // 点中空地 + 已有选中 → 移动（左键也支持，对 Mac 触控板友好）
        this.onCommand?.(world.x, world.y, null, additive);
      } else if (!additive) {
        this.clear();
      }
    }
    this.boxGraphics.clear();
    this.boxStartWorld = undefined;
    this.boxActive = false;
  }

  private handleRightClick(_p: Phaser.Input.Pointer): void {
    // 右键 = 取消选中（移动/攻击改走左键）
    if (this.selected.size > 0) this.clear();
  }

  private findEntityAt(wx: number, wy: number): Entity | null {
    let best: Entity | null = null;
    let bestDist = Infinity;
    for (const e of EntityRegistry.instance.all()) {
      const r =
        e.kind === 'building'
          ? Math.max(e.stats.footprint.w, e.stats.footprint.h) * 12
          : 12;
      const d = Phaser.Math.Distance.Between(wx, wy, e.x, e.y);
      if (d <= r && d < bestDist) {
        best = e;
        bestDist = d;
      }
    }
    return best;
  }

  private commitSelection(entities: Entity[], additive: boolean): void {
    if (!additive) {
      // When clearing selection, also clear group number display
      this.clear();
    }
    for (const e of entities) this.select(e);
    this.emitChange();
  }

  private select(e: Entity): void {
    if (this.selected.has(e)) return;
    this.selected.add(e);
    e.setSelected(true);
  }

  clear(): void {
    for (const e of this.selected) e.setSelected(false);
    this.selected.clear();
    this.emitChange();
  }

  private emitChange(): void {
    this.onChange?.([...this.selected]);
  }

  private drawBox(x1: number, y1: number, x2: number, y2: number): void {
    const s1 = this.worldToScreen(x1, y1);
    const s2 = this.worldToScreen(x2, y2);
    this.boxGraphics.clear();
    this.boxGraphics.lineStyle(1, 0x00ff00, 0.9);
    this.boxGraphics.fillStyle(0x00ff00, 0.1);
    const x = Math.min(s1.x, s2.x);
    const y = Math.min(s1.y, s2.y);
    const w = Math.abs(s2.x - s1.x);
    const h = Math.abs(s2.y - s1.y);
    this.boxGraphics.fillRect(x, y, w, h);
    this.boxGraphics.strokeRect(x, y, w, h);
  }

  private worldToScreen(wx: number, wy: number): { x: number; y: number } {
    const cam = this.scene.cameras.main;
    return {
      x: (wx - cam.scrollX) * cam.zoom,
      y: (wy - cam.scrollY) * cam.zoom,
    };
  }

  private onNumKey(n: number): void {
    // Mac 用户的 Cmd 在浏览器中通常作为 META，但 Phaser 不暴露此 KeyCode；
    // 这里只识别 Ctrl，Mac 用户也可按 Ctrl+1..9 设置编队。
    const ctrl = this.ctrlKey.isDown;
    if (ctrl) {
      // 创建编队
      const group = new Set([...this.selected]);
      this.groups.set(n, group);
      // Update group number display for all entities
      this.updateGroupNumbers(n, group);
      return;
    }
    const now = this.scene.time.now;
    const last = this.lastNumPress.get(n) ?? -Infinity;
    const isDouble = now - last < 300;
    this.lastNumPress.set(n, now);

    const group = this.groups.get(n);
    if (!group || group.size === 0) return;
    // 清理已死亡实体
    const all = new Set(EntityRegistry.instance.all());
    for (const e of [...group]) if (!all.has(e)) group.delete(e);

    this.clear();
    for (const e of group) this.select(e);
    this.emitChange();

    if (isDouble && group.size > 0) {
      let cx = 0;
      let cy = 0;
      for (const e of group) {
        cx += e.x;
        cy += e.y;
      }
      this.scene.cameras.main.centerOn(cx / group.size, cy / group.size);
    }
  }

  private updateGroupNumbers(groupNum: number, group: Set<Entity>): void {
    // Clear all group numbers first
    for (const e of EntityRegistry.instance.all()) {
      (e as any).setGroupNumber?.(null);
    }
    // Set group number for entities in this group
    for (const e of group) {
      (e as any).setGroupNumber?.(groupNum);
    }
  }
}
