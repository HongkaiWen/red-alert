import Phaser from 'phaser';
import { Entity, EntityRegistry, type Faction } from './Entity';
import { TILE_SIZE } from '../world/Map';
import type { TilePoint } from '../systems/Pathfinding';
import type { UnitStats } from '../config/units';
import { drawUnitIcon } from '../render/Icons';
import { SpriteRenderer } from '../render/Sprites';

export type { UnitStats } from '../config/units';
export type { UnitArchetype } from '../config/units';

const ARRIVE_EPS = 2; // 到达判定距离（px）

export class Unit extends Entity {
  readonly unitStats: UnitStats;
  /** 当前路径（tile 序列），空表示静止 */
  private path: TilePoint[] = [];
  private pathIdx = 0;
  /** 朝向角度（弧度），仅用于车辆显示 */
  facing = 0;
  /** 工程师专用：要捕获的目标建筑 */
  captureTarget?: import('./Building').Building;

  constructor(scene: Phaser.Scene, faction: Faction, stats: UnitStats, x: number, y: number) {
    super(scene, 'unit', faction, stats, x, y);
    this.unitStats = stats;
    EntityRegistry.instance.add(this);
  }

  protected createBody(): Phaser.GameObjects.Container {
    const container = this.scene.add.container(0, 0);

    // Try to load sprite first
    const sprite = SpriteRenderer.getSprite(this.scene, this.stats.name);
    if (sprite) {
      // Add sprite to container
      container.add(sprite);
      // Store reference
      (container as any).sprite = sprite;
    } else {
      // Fallback to procedural graphics
      const g = this.scene.add.graphics();
      drawUnitIcon(g, this.stats.name, this.faction);
      container.add(g);
      (container as any).graphics = g;
    }

    return container;
  }

  /** 设置一条新路径（覆盖旧路径） */
  setPath(path: TilePoint[]): void {
    this.path = path;
    this.pathIdx = 0;
  }

  clearPath(): void {
    this.path = [];
    this.pathIdx = 0;
  }

  hasPath(): boolean {
    return this.pathIdx < this.path.length;
  }

  /** 由 GameScene 每帧驱动 */
  tick(deltaMs: number): void {
    if (!this.hasPath()) return;
    const dt = deltaMs / 1000;
    const speed = this.unitStats.speed;

    while (this.pathIdx < this.path.length) {
      const target = this.path[this.pathIdx];
      const tx = target.x * TILE_SIZE + TILE_SIZE / 2;
      const ty = target.y * TILE_SIZE + TILE_SIZE / 2;
      const dx = tx - this.x;
      const dy = ty - this.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= ARRIVE_EPS) {
        this.pathIdx++;
        continue;
      }
      const step = speed * dt;
      if (step >= dist) {
        this.x = tx;
        this.y = ty;
        this.pathIdx++;
      } else {
        const inv = step / dist;
        this.x += dx * inv;
        this.y += dy * inv;
        this.facing = Math.atan2(dy, dx);
        // 旋转车辆 body
        const archetype = (this.stats as UnitStats).archetype;
        if (archetype !== 'infantry') {
          this.bodyShape.setRotation(this.facing);
        }
        break;
      }
    }
    this.syncTilePos();
  }
}
