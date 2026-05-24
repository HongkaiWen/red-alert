import Phaser from 'phaser';
import { GameMap, TILE_SIZE } from '../world/Map';
import type { BuildingDef } from '../config/buildings';
import type { Faction } from '../entities/Entity';
import { EntityRegistry } from '../entities/Entity';
import { Building } from '../entities/Building';

/** 新建筑允许距离最近友军建筑的最大 tile 数（Chebyshev / 切比雪夫距离） */
const BUILD_RADIUS_TILES = 5;

/**
 * 建筑摆放模式：跟随光标显示半透明预览，红/绿合法性提示。
 * 摆放规则：
 *  1. footprint 内所有 tile 地形可通行
 *  2. footprint 内任一 tile 没有建筑占位
 *  3. footprint 与某座友军建筑的切比雪夫距离 <= BUILD_RADIUS_TILES（"基地辐射范围"）
 */
export class BuildPlacement extends Phaser.Events.EventEmitter {
  readonly scene: Phaser.Scene;
  readonly map: GameMap;
  readonly faction: Faction;
  private preview?: Phaser.GameObjects.Graphics;
  private active = false;
  private currentDef?: BuildingDef;

  /** 监听者：成功摆放时调用 */
  onPlace?: (def: BuildingDef, tileX: number, tileY: number) => void;

  constructor(scene: Phaser.Scene, map: GameMap, faction: Faction) {
    super();
    this.scene = scene;
    this.map = map;
    this.faction = faction;

    scene.input.on('pointermove', () => this.refreshPreview());
    scene.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onPointerDown(p));
  }

  isActive(): boolean {
    return this.active;
  }

  begin(def: BuildingDef): void {
    this.cancel();
    this.currentDef = def;
    this.active = true;
    this.preview = this.scene.add.graphics().setDepth(2000);
    this.refreshPreview();
    this.emit('begin', def);
  }

  cancel(): void {
    if (!this.active) return;
    this.preview?.destroy();
    this.preview = undefined;
    this.active = false;
    const def = this.currentDef;
    this.currentDef = undefined;
    this.emit('cancel', def);
  }

  private onPointerDown(p: Phaser.Input.Pointer): void {
    if (!this.active || !this.currentDef) return;
    // 中键不参与
    if (p.middleButtonDown()) return;
    // 屏幕右侧 sidebar 区域（200px）或顶部资源栏（40px）的点击交给 UIScene 处理
    const w = this.scene.scale.width;
    if (p.x > w - 200 || p.y < 40) return;
    if (p.rightButtonDown()) {
      this.cancel();
      return;
    }
    if (!p.leftButtonDown()) return;

    const world = this.scene.cameras.main.getWorldPoint(p.x, p.y);
    const def = this.currentDef;
    const tile = this.tileForCenter(world.x, world.y, def);
    if (!this.isValid(tile.x, tile.y, def)) return; // 红色无效区，吃掉点击
    this.onPlace?.(def, tile.x, tile.y);
    // 注意：consume 由调用方完成（GameScene），这里只触发 onPlace
    this.cancel();
  }

  private refreshPreview(): void {
    if (!this.active || !this.currentDef || !this.preview) return;
    const def = this.currentDef;
    const p = this.scene.input.activePointer;
    const world = this.scene.cameras.main.getWorldPoint(p.x, p.y);
    const tile = this.tileForCenter(world.x, world.y, def);
    const valid = this.isValid(tile.x, tile.y, def);

    const w = def.footprint.w * TILE_SIZE;
    const h = def.footprint.h * TILE_SIZE;
    const x = tile.x * TILE_SIZE;
    const y = tile.y * TILE_SIZE;

    this.preview.clear();
    // 半透明填充
    this.preview.fillStyle(valid ? 0x33ff66 : 0xff4444, 0.25);
    this.preview.fillRect(x, y, w, h);
    // 边框
    this.preview.lineStyle(2, valid ? 0x33ff66 : 0xff4444, 1);
    this.preview.strokeRect(x, y, w, h);
    // 逐 tile 标记不合法的格子
    for (let dy = 0; dy < def.footprint.h; dy++) {
      for (let dx = 0; dx < def.footprint.w; dx++) {
        const tx = tile.x + dx;
        const ty = tile.y + dy;
        if (this.map.inBounds(tx, ty) && this.map.isPassable(tx, ty)) continue;
        this.preview.lineStyle(2, 0xff4444, 1);
        this.preview.strokeRect(tx * TILE_SIZE + 2, ty * TILE_SIZE + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      }
    }
  }

  /** 把世界坐标转为 footprint 左上角 tile，使光标处于建筑中心 */
  private tileForCenter(wx: number, wy: number, def: BuildingDef): { x: number; y: number } {
    const tx = Math.floor(wx / TILE_SIZE) - Math.floor(def.footprint.w / 2);
    const ty = Math.floor(wy / TILE_SIZE) - Math.floor(def.footprint.h / 2);
    return { x: tx, y: ty };
  }

  private isValid(tx: number, ty: number, def: BuildingDef): boolean {
    const w = def.footprint.w;
    const h = def.footprint.h;
    // 1. 地形可通行
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        if (!this.map.isPassable(tx + dx, ty + dy)) return false;
      }
    }
    // 2. 基地辐射：footprint 与某座友军建筑的切比雪夫距离 <= BUILD_RADIUS_TILES
    const friendlyBuildings = EntityRegistry.instance
      .byFaction(this.faction)
      .filter((e): e is Building => e.kind === 'building');
    if (friendlyBuildings.length === 0) return false;

    // 新建筑 footprint 的矩形（含右下边界）
    const ax0 = tx;
    const ay0 = ty;
    const ax1 = tx + w - 1;
    const ay1 = ty + h - 1;
    for (const b of friendlyBuildings) {
      const bx0 = b.tileX;
      const by0 = b.tileY;
      const bx1 = b.tileX + b.buildingStats.footprint.w - 1;
      const by1 = b.tileY + b.buildingStats.footprint.h - 1;
      // 两矩形的最小切比雪夫距离 = max(横向间隔, 纵向间隔)
      const gapX = Math.max(0, Math.max(bx0 - ax1, ax0 - bx1));
      const gapY = Math.max(0, Math.max(by0 - ay1, ay0 - by1));
      if (Math.max(gapX, gapY) <= BUILD_RADIUS_TILES) return true;
    }
    return false;
  }
}
