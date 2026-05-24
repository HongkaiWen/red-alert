import Phaser from 'phaser';
import { Entity, EntityRegistry, type EntityStats, type Faction } from './Entity';
import { TILE_SIZE } from '../world/Map';
import { drawBuildingIcon } from '../render/Icons';

export interface BuildingStats extends EntityStats {
  /** 产出/消耗的电力（正数产出，负数消耗） */
  power: number;
  /** 造价 */
  cost: number;
  /** 建造耗时（毫秒） */
  buildTimeMs: number;
}

export class Building extends Entity {
  readonly buildingStats: BuildingStats;

  constructor(scene: Phaser.Scene, faction: Faction, stats: BuildingStats, tileX: number, tileY: number) {
    const wx = tileX * TILE_SIZE + (stats.footprint.w * TILE_SIZE) / 2;
    const wy = tileY * TILE_SIZE + (stats.footprint.h * TILE_SIZE) / 2;
    super(scene, 'building', faction, stats, wx, wy);
    this.buildingStats = stats;
    this.tileX = tileX;
    this.tileY = tileY;

    // 建筑下方标签
    const h = stats.footprint.h * TILE_SIZE;
    this.nameText = scene.add
      .text(0, h / 2 - 6, stats.label, {
        fontSize: '10px', color: '#ffffff', backgroundColor: '#000000aa', padding: { x: 2, y: 1 },
      })
      .setOrigin(0.5, 1);
    this.add(this.nameText);

    EntityRegistry.instance.add(this);
  }

  protected createBody(): Phaser.GameObjects.Graphics {
    const g = this.scene.add.graphics();
    drawBuildingIcon(g, this.stats.name, this.stats.footprint.w, this.stats.footprint.h, this.faction);
    return g;
  }

  protected selectRadius(): number {
    return Math.max(this.stats.footprint.w, this.stats.footprint.h) * TILE_SIZE / 2 + 2;
  }

  protected override onKilled(): void {
    // 释放地图占位
    const map = (this.scene as Phaser.Scene & { map?: import('../world/Map').GameMap }).map
      ?? this.scene.registry.get('map') as import('../world/Map').GameMap | undefined;
    if (map) {
      map.releaseBuilding(this.tileX, this.tileY, this.stats.footprint.w, this.stats.footprint.h);
    }
    // 爆炸视觉
    const r = this.selectRadius();
    const expl = this.scene.add.graphics().setDepth(150);
    expl.fillStyle(0xffaa33, 0.7);
    expl.fillCircle(this.x, this.y, r);
    this.scene.tweens.add({
      targets: expl,
      alpha: 0,
      duration: 600,
      onComplete: () => expl.destroy(),
    });
    super.onKilled();
  }
}
