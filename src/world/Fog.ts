import Phaser from 'phaser';
import { GameMap, TILE_SIZE } from './Map';
import { EntityRegistry, type Faction } from '../entities/Entity';

const UNKNOWN_ALPHA = 1.0;
const EXPLORED_ALPHA = 0.55;
const VISIBLE_ALPHA = 0.0;

/**
 * 战争迷雾：三态可见性（未知/已探索/可见）。
 * 每帧根据玩家阵营所有友军实体的 sight 半径刷新 visible，
 * 已访问过的 tile 留为 explored。
 * 用 Graphics 在 GameScene 中渲染遮罩。敌方实体在不可见 tile 时隐藏。
 */
export class FogOfWar {
  readonly scene: Phaser.Scene;
  readonly map: GameMap;
  readonly playerFaction: Faction;
  readonly width: number;
  readonly height: number;
  private explored: Uint8Array;
  private visible: Uint8Array;
  private fogGfx: Phaser.GameObjects.Graphics;
  /** 累计自上次重绘以来的时间，节流 */
  private accumMs = 0;
  private redrawIntervalMs = 100;

  constructor(scene: Phaser.Scene, map: GameMap, playerFaction: Faction) {
    this.scene = scene;
    this.map = map;
    this.playerFaction = playerFaction;
    this.width = map.width;
    this.height = map.height;
    this.explored = new Uint8Array(this.width * this.height);
    this.visible = new Uint8Array(this.width * this.height);
    this.fogGfx = scene.add.graphics().setDepth(800);
    this.computeAndDraw();
  }

  private idx(x: number, y: number): number {
    return y * this.width + x;
  }

  update(deltaMs: number): void {
    this.accumMs += deltaMs;
    if (this.accumMs < this.redrawIntervalMs) {
      // 但隐藏/显示敌方仍每帧更新
      this.updateEnemyVisibility();
      return;
    }
    this.accumMs = 0;
    this.computeAndDraw();
    this.updateEnemyVisibility();
  }

  isVisible(tx: number, ty: number): boolean {
    if (!this.map.inBounds(tx, ty)) return false;
    return this.visible[this.idx(tx, ty)] === 1;
  }

  isExplored(tx: number, ty: number): boolean {
    if (!this.map.inBounds(tx, ty)) return false;
    return this.explored[this.idx(tx, ty)] === 1;
  }

  /** Minimap 用，返回每个 tile 的颜色（带 fog 上色） */
  colorFor(tx: number, ty: number, base: number): number {
    if (!this.map.inBounds(tx, ty)) return 0;
    if (this.visible[this.idx(tx, ty)]) return base;
    if (this.explored[this.idx(tx, ty)]) {
      // 暗化
      const r = ((base >> 16) & 0xff) * 0.4;
      const g = ((base >> 8) & 0xff) * 0.4;
      const b = (base & 0xff) * 0.4;
      return (r << 16) | (g << 8) | b;
    }
    return 0x000000;
  }

  private computeAndDraw(): void {
    // 1. 把现 visible 合并到 explored
    for (let i = 0; i < this.visible.length; i++) {
      if (this.visible[i]) this.explored[i] = 1;
    }
    // 2. 清 visible
    this.visible.fill(0);
    // 3. 为每个友方实体打圆形 visible
    for (const e of EntityRegistry.instance.byFaction(this.playerFaction)) {
      const r = e.stats.sight;
      const cx = e.tileX;
      const cy = e.tileY;
      const r2 = r * r;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (dx * dx + dy * dy > r2) continue;
          const tx = cx + dx;
          const ty = cy + dy;
          if (!this.map.inBounds(tx, ty)) continue;
          this.visible[this.idx(tx, ty)] = 1;
        }
      }
    }
    // 4. 绘制
    this.draw();
  }

  private draw(): void {
    const g = this.fogGfx;
    g.clear();
    g.fillStyle(0x000000, 1);
    // 黑色块（unknown）
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const i = this.idx(x, y);
        if (this.visible[i]) continue;
        if (this.explored[i]) continue;
        g.fillRect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
      }
    }
    // 灰雾（explored 但 not visible）
    g.fillStyle(0x000000, EXPLORED_ALPHA);
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const i = this.idx(x, y);
        if (this.visible[i]) continue;
        if (!this.explored[i]) continue;
        g.fillRect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
      }
    }
  }

  private updateEnemyVisibility(): void {
    for (const e of EntityRegistry.instance.all()) {
      if (e.faction === this.playerFaction || e.faction === 'neutral') continue;
      const vis = this.visible[this.idx(e.tileX, e.tileY)] === 1;
      e.setVisible(vis);
    }
  }

  /** Buildings/单位被销毁后，其占用 tile 应保持已探索 */
  // （当前实现已隐含：explored 是累积的）
}

void UNKNOWN_ALPHA;
void VISIBLE_ALPHA;
