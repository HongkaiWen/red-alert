import type { Difficulty } from '../scenes/MenuScene';
import { EntityRegistry, type Entity, type Faction } from '../entities/Entity';
import type { GameMap } from '../world/Map';
import type { Pathfinder } from '../systems/Pathfinding';
import type { PlayerState } from '../state/PlayerState';
import { BUILDING_DEFS } from '../config/buildings';
import { UNIT_DEFS } from '../config/units';
import { Unit } from '../entities/Unit';
import { Building } from '../entities/Building';
import type { UnitProductionQueue } from '../systems/UnitProduction';

/** 阵营开局序列 */
const BUILD_ORDER = [
  'power_plant',
  'refinery',
  'barracks',
  'power_plant',
  'war_factory',
  'radar',
  'power_plant',
];

const DEFENSE_BUILD = [
  'pillbox', // 盟军；苏军会替换
  'pillbox',
  'pillbox',
];

const TICK_MS = 2000;

export interface AISystem {
  tick(deltaMs: number): void;
}

export interface AIDeps {
  faction: Faction;
  difficulty: Difficulty;
  state: PlayerState;
  infantryQueue: UnitProductionQueue;
  vehicleQueue: UnitProductionQueue;
  map: GameMap;
  pathfinder: Pathfinder;
  /** 让 GameScene 实例放下建筑（含占位） */
  placeBuilding: (faction: Faction, defName: string, tx: number, ty: number) => Building | null;
}

export class AIPlayer implements AISystem {
  readonly deps: AIDeps;
  private accumMs = 0;
  private currentBuild?: { defName: string; elapsedMs: number };
  private buildIndex = 0;
  private defenseIndex = 0;
  private lastAttackTime = 0;
  private armyTarget = 0;

  constructor(deps: AIDeps) {
    this.deps = deps;
    this.armyTarget = this.targetArmySize();
    if (deps.difficulty === 'hard') {
      // 困难：起始资金加成
      deps.state.addCredits(2000);
    }
  }

  tick(deltaMs: number): void {
    this.accumMs += deltaMs;
    // 推进当前建造
    if (this.currentBuild) {
      this.currentBuild.elapsedMs += deltaMs;
      const def = BUILDING_DEFS[this.currentBuild.defName];
      if (this.currentBuild.elapsedMs >= def.buildTimeMs) {
        this.tryFinishCurrentBuild();
      }
    }
    if (this.accumMs < TICK_MS) return;
    this.accumMs = 0;

    this.maintainEconomy();
    this.advanceBuildOrder();
    this.maybeBuildDefense();
    this.trainArmy();
    this.maybeAttack();
  }

  private tryFinishCurrentBuild(): void {
    if (!this.currentBuild) return;
    const def = BUILDING_DEFS[this.currentBuild.defName];
    const spot = this.findPlacementSpot(def.footprint.w, def.footprint.h);
    if (!spot) {
      // 没地方放，等下一帧再试
      return;
    }
    this.deps.placeBuilding(this.deps.faction, def.name, spot.x, spot.y);
    this.currentBuild = undefined;
  }

  private maintainEconomy(): void {
    // 矿车数：< 2 时补
    const harvesters = EntityRegistry.instance
      .byFaction(this.deps.faction)
      .filter((e) => (e.stats as { archetype?: string }).archetype === 'harvester');
    if (harvesters.length < 2 && this.deps.state.hasBuilding('war_factory')) {
      const name = this.deps.faction === 'allies' ? 'harvester_allies' : 'harvester_soviet';
      this.deps.vehicleQueue.enqueue(name);
    }
  }

  private advanceBuildOrder(): void {
    if (this.currentBuild) return;
    for (let i = this.buildIndex; i < BUILD_ORDER.length; i++) {
      const name = BUILD_ORDER[i];
      const def = BUILDING_DEFS[name];
      if (!def) continue;
      if (this.deps.state.countBuilding(name) > i / 3 + 0.5) {
        this.buildIndex = i + 1;
        continue;
      }
      // 前置满足？
      if (def.prereqs.some((p) => !this.deps.state.hasBuilding(p))) return;
      // 资金？
      if (this.deps.state.getCredits() < def.cost) return;
      if (!this.deps.state.spendCredits(def.cost)) return;
      this.currentBuild = { defName: name, elapsedMs: 0 };
      this.buildIndex = i;
      return;
    }
  }

  private maybeBuildDefense(): void {
    // 等关键建筑齐了再考虑防御
    if (!this.deps.state.hasBuilding('barracks')) return;
    if (this.currentBuild) return;
    if (this.defenseIndex >= DEFENSE_BUILD.length) return;
    const name = this.deps.faction === 'allies'
      ? DEFENSE_BUILD[this.defenseIndex] // pillbox
      : DEFENSE_BUILD[this.defenseIndex] === 'pillbox' ? 'sentry_gun' : DEFENSE_BUILD[this.defenseIndex];
    const def = BUILDING_DEFS[name];
    if (!def) {
      this.defenseIndex++;
      return;
    }
    if (def.prereqs.some((p) => !this.deps.state.hasBuilding(p))) return;
    if (this.deps.state.getCredits() < def.cost) return;
    if (!this.deps.state.spendCredits(def.cost)) return;
    this.currentBuild = { defName: name, elapsedMs: 0 };
    this.defenseIndex++;
  }

  private trainArmy(): void {
    const infantry = EntityRegistry.instance
      .byFaction(this.deps.faction)
      .filter((e) => e.kind === 'unit' && (e.stats as { archetype?: string }).archetype === 'infantry');
    const vehicles = EntityRegistry.instance
      .byFaction(this.deps.faction)
      .filter((e) => e.kind === 'unit' && (e.stats as { archetype?: string }).archetype === 'vehicle');

    if (this.deps.state.hasBuilding('barracks') && infantry.length < this.armyTarget && this.deps.infantryQueue.slots.length < 3) {
      const choices = this.deps.faction === 'allies' ? ['gi', 'gi', 'rocketeer'] : ['conscript', 'conscript', 'flak_trooper'];
      const pick = choices[Math.floor(Math.random() * choices.length)];
      this.deps.infantryQueue.enqueue(pick);
    }
    if (this.deps.state.hasBuilding('war_factory') && vehicles.length < Math.floor(this.armyTarget / 3) && this.deps.vehicleQueue.slots.length < 2) {
      const tankName = this.deps.faction === 'allies' ? 'grizzly' : 'rhino';
      this.deps.vehicleQueue.enqueue(tankName);
    }
  }

  private maybeAttack(): void {
    const army = EntityRegistry.instance
      .byFaction(this.deps.faction)
      .filter((e): e is Unit => {
        if (e.kind !== 'unit') return false;
        const arch = (e.stats as { archetype?: string }).archetype;
        return arch === 'infantry' || arch === 'vehicle';
      }) as Unit[];

    const minWave = Math.max(4, Math.floor(this.armyTarget * 0.6));
    if (army.length < minWave) return;

    // 攻击冷却 30 秒
    const now = Date.now();
    if (now - this.lastAttackTime < 30000) return;
    this.lastAttackTime = now;

    // 找玩家建造场
    const targetBldg = this.findPlayerTarget();
    if (!targetBldg) return;
    for (const u of army) {
      const path = this.deps.pathfinder.findPath(u.tileX, u.tileY, targetBldg.tileX, targetBldg.tileY);
      if (path) u.setPath(path);
      u.attackTarget = targetBldg;
      u.commandMode = 'aggressive';
    }
  }

  private findPlayerTarget(): Entity | null {
    let best: Entity | null = null;
    let bestPriority = -1;
    for (const e of EntityRegistry.instance.all()) {
      if (e.faction === this.deps.faction || e.faction === 'neutral') continue;
      if (e.kind !== 'building') continue;
      // 优先建造场 > 精炼厂 > 兵营 > 其他
      let pri = 1;
      if (e.stats.name === 'construction_yard') pri = 4;
      else if (e.stats.name === 'refinery') pri = 3;
      else if (e.stats.name === 'barracks' || e.stats.name === 'war_factory') pri = 2;
      if (pri > bestPriority) {
        best = e;
        bestPriority = pri;
      }
    }
    return best;
  }

  /** 在已有友方建筑附近找一个空地块组 */
  private findPlacementSpot(w: number, h: number): { x: number; y: number } | null {
    const friendly = EntityRegistry.instance
      .byFaction(this.deps.faction)
      .filter((e): e is Building => e.kind === 'building') as Building[];
    if (friendly.length === 0) return null;
    // 选一个起点建筑（建造场优先）
    friendly.sort((a, b) => (a.stats.name === 'construction_yard' ? -1 : 0) - (b.stats.name === 'construction_yard' ? -1 : 0));
    for (const base of friendly) {
      for (let r = 2; r <= 10; r++) {
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
            const tx = base.tileX + dx;
            const ty = base.tileY + dy;
            if (this.validSpot(tx, ty, w, h)) return { x: tx, y: ty };
          }
        }
      }
    }
    return null;
  }

  private validSpot(tx: number, ty: number, w: number, h: number): boolean {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        if (!this.deps.map.isPassable(tx + dx, ty + dy)) return false;
      }
    }
    // 邻接 friendly building
    const fb = EntityRegistry.instance.byFaction(this.deps.faction).filter((e) => e.kind === 'building') as Building[];
    for (let dy = -1; dy <= h; dy++) {
      for (let dx = -1; dx <= w; dx++) {
        if (dx >= 0 && dx < w && dy >= 0 && dy < h) continue;
        const cx = tx + dx;
        const cy = ty + dy;
        if (!this.deps.map.inBounds(cx, cy)) continue;
        const occ = this.deps.map.buildingAt(cx, cy);
        if (occ === 0) continue;
        if (fb.find((b) => b.id === occ)) return true;
      }
    }
    return false;
  }

  private targetArmySize(): number {
    switch (this.deps.difficulty) {
      case 'easy': return 6;
      case 'normal': return 10;
      case 'hard': return 16;
    }
  }
}
