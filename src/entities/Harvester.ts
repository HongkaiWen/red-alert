import Phaser from 'phaser';
import { Unit } from './Unit';
import type { UnitStats } from './Unit';
import { Building } from './Building';
import { EntityRegistry, type Faction } from './Entity';
import { GameMap, TileType } from '../world/Map';
import type { Pathfinder } from '../systems/Pathfinding';
import type { PlayerState } from '../state/PlayerState';

type HarvesterState = 'idle' | 'seeking' | 'moving_to_ore' | 'harvesting' | 'returning' | 'unloading';

const CARGO_MAX = 400;
const HARVEST_RATE_PER_SEC = 100; // ore/sec
const CREDIT_PER_ORE = 1.5;
const UNLOAD_MS = 2500;

/**
 * 矿车：单位的特化子类，带 FSM。
 * 不直接依赖 GameScene；通过构造时注入的依赖完成全部交互。
 */
export class Harvester extends Unit {
  private map: GameMap;
  private pathfinder: Pathfinder;
  private playerState: PlayerState;
  private fsmState: HarvesterState = 'idle';
  private cargo = 0;
  private harvestTile?: { x: number; y: number };
  private targetRefinery?: Building;
  private unloadElapsed = 0;
  /** 视觉：货箱填充指示 */
  private cargoIndicator: Phaser.GameObjects.Graphics;

  constructor(
    scene: Phaser.Scene,
    faction: Faction,
    stats: UnitStats,
    x: number,
    y: number,
    deps: { map: GameMap; pathfinder: Pathfinder; playerState: PlayerState },
  ) {
    super(scene, faction, stats, x, y);
    this.map = deps.map;
    this.pathfinder = deps.pathfinder;
    this.playerState = deps.playerState;
    this.cargoIndicator = scene.add.graphics();
    this.add(this.cargoIndicator);
    this.refreshCargoIndicator();
    // 出生就开始干活
    this.fsmState = 'seeking';
  }

  /** 玩家手动指令时打断 FSM；走到目标点后回 idle */
  override setPath(path: { x: number; y: number }[]): void {
    super.setPath(path);
    this.fsmState = 'idle';
  }

  override tick(deltaMs: number): void {
    super.tick(deltaMs); // 先沿路径走

    switch (this.fsmState) {
      case 'idle':
        if (!this.hasPath()) {
          // 静止时若有空仓，自动找矿；满仓则回精炼厂
          this.fsmState = this.cargo >= CARGO_MAX ? 'returning' : 'seeking';
        }
        break;
      case 'seeking':
        this.findAndPathToOre();
        break;
      case 'moving_to_ore':
        if (!this.hasPath()) {
          if (this.harvestTile && this.isAtOrAdjacent(this.harvestTile.x, this.harvestTile.y, 1)) {
            this.fsmState = 'harvesting';
          } else {
            this.fsmState = 'seeking';
          }
        }
        break;
      case 'harvesting':
        this.harvest(deltaMs);
        break;
      case 'returning':
        if (!this.hasPath()) {
          if (this.targetRefinery && this.isAtOrAdjacent(this.targetRefinery.tileX, this.targetRefinery.tileY, 3)) {
            this.fsmState = 'unloading';
            this.unloadElapsed = 0;
          } else {
            this.pathToNearestRefinery();
          }
        }
        break;
      case 'unloading':
        this.unload(deltaMs);
        break;
    }
  }

  private findAndPathToOre(): void {
    const ore = this.findNearestOreTile();
    if (!ore) {
      this.fsmState = 'idle';
      return;
    }
    this.harvestTile = ore;
    // 走到矿旁边的可通行点
    const adj = this.pathfinder.findNearestPassable(ore.x, ore.y, 3);
    if (!adj) {
      this.fsmState = 'idle';
      return;
    }
    const path = this.pathfinder.findPath(this.tileX, this.tileY, adj.x, adj.y);
    if (!path) {
      this.fsmState = 'idle';
      return;
    }
    super.setPath(path);
    this.fsmState = 'moving_to_ore';
  }

  private pathToNearestRefinery(): void {
    const ref = this.findNearestRefinery();
    if (!ref) {
      this.fsmState = 'idle';
      return;
    }
    this.targetRefinery = ref;
    // 走到精炼厂占地附近
    const slot = this.pathfinder.findNearestPassable(
      ref.tileX + Math.floor(ref.buildingStats.footprint.w / 2),
      ref.tileY + ref.buildingStats.footprint.h,
      4,
    );
    if (!slot) {
      this.fsmState = 'idle';
      return;
    }
    const path = this.pathfinder.findPath(this.tileX, this.tileY, slot.x, slot.y);
    if (!path) {
      this.fsmState = 'idle';
      return;
    }
    super.setPath(path);
    this.fsmState = 'returning';
  }

  private harvest(deltaMs: number): void {
    if (!this.harvestTile) {
      this.fsmState = 'seeking';
      return;
    }
    if (this.cargo >= CARGO_MAX) {
      this.fsmState = 'returning';
      return;
    }
    const t = this.map.get(this.harvestTile.x, this.harvestTile.y);
    if (t.type !== TileType.Ore && t.type !== TileType.Gem) {
      // 这块矿被采空（或别人采空）；找下一块
      this.fsmState = 'seeking';
      return;
    }
    const want = (HARVEST_RATE_PER_SEC * deltaMs) / 1000;
    const got = this.map.harvestOre(this.harvestTile.x, this.harvestTile.y, want);
    this.cargo = Math.min(CARGO_MAX, this.cargo + got);
    if (got <= 0) {
      this.fsmState = 'seeking';
    }
    this.refreshCargoIndicator();
    // 若矿被采空，地图栅格已更新（grass），下一次 tick 会回到 seeking
    if (this.cargo >= CARGO_MAX) {
      this.fsmState = 'returning';
    }
  }

  private unload(deltaMs: number): void {
    this.unloadElapsed += deltaMs;
    if (this.unloadElapsed < UNLOAD_MS) return;
    const credits = Math.floor(this.cargo * CREDIT_PER_ORE);
    this.playerState.addCredits(credits);
    this.cargo = 0;
    this.refreshCargoIndicator();
    this.fsmState = 'seeking';
  }

  private findNearestOreTile(): { x: number; y: number } | null {
    let best: { x: number; y: number } | null = null;
    let bestD = Infinity;
    // 扫描所有 ore tile（80x80 不大，OK）
    for (let y = 0; y < this.map.height; y++) {
      for (let x = 0; x < this.map.width; x++) {
        const t = this.map.get(x, y);
        if (t.type !== TileType.Ore && t.type !== TileType.Gem) continue;
        if (t.oreAmount <= 0) continue;
        const d2 = (x - this.tileX) ** 2 + (y - this.tileY) ** 2;
        if (d2 < bestD) {
          bestD = d2;
          best = { x, y };
        }
      }
    }
    return best;
  }

  private findNearestRefinery(): Building | null {
    let best: Building | null = null;
    let bestD = Infinity;
    for (const e of EntityRegistry.instance.byFaction(this.faction)) {
      if (e.kind !== 'building' || e.stats.name !== 'refinery') continue;
      const b = e as Building;
      const d2 = (b.tileX - this.tileX) ** 2 + (b.tileY - this.tileY) ** 2;
      if (d2 < bestD) {
        bestD = d2;
        best = b;
      }
    }
    return best;
  }

  private isAtOrAdjacent(tx: number, ty: number, maxDist: number): boolean {
    return Math.max(Math.abs(tx - this.tileX), Math.abs(ty - this.tileY)) <= maxDist;
  }

  private refreshCargoIndicator(): void {
    this.cargoIndicator.clear();
    if (this.cargo <= 0) return;
    const pct = this.cargo / CARGO_MAX;
    // 在矿车顶部画一个小条
    const w = 14;
    const h = 2;
    this.cargoIndicator.fillStyle(0x000000, 0.5);
    this.cargoIndicator.fillRect(-w / 2, -10, w, h);
    this.cargoIndicator.fillStyle(0xffe066, 1);
    this.cargoIndicator.fillRect(-w / 2, -10, w * pct, h);
  }

  /** 调试用 */
  getState(): string {
    return `${this.fsmState} (${Math.floor(this.cargo)}/${CARGO_MAX})`;
  }

  // 让 tick 能调用而不破坏 super.setPath() 的语义
  // override 的 setPath 通过中介 super.setPath 调用：见 findAndPathToOre 等
  // （TS 这里不需要 protected 桥）
  // 但 tick() 内部已用 super.setPath，正确。

  destroy(fromScene?: boolean): void {
    this.cargoIndicator?.destroy();
    super.destroy(fromScene);
  }
}
