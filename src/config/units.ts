import type { EntityStats } from '../entities/Entity';
import type { ArmorType, WeaponSpec } from './armor';

export type UnitArchetype = 'infantry' | 'vehicle' | 'harvester' | 'engineer';

export interface UnitStats extends EntityStats {
  archetype: UnitArchetype;
  speed: number;
  armor: ArmorType;
  /** 武器规格，无武器单位（矿车/工程师）为 undefined */
  weapon?: WeaponSpec;
  /** 训练耗时（毫秒），生产建筑/造价 */
  cost: number;
  buildTimeMs: number;
  /** 训练于哪个建筑（按 BUILDING_DEFS 名） */
  producedBy: string;
  /** UI 顺序 */
  order: number;
  /** 阵营，决定在哪个阵营 sidebar 显示 */
  faction: 'allies' | 'soviet' | 'both';
}

export const UNIT_DEFS: Record<string, UnitStats> = {
  // ---------- 盟军 ----------
  gi: {
    name: 'gi', label: '大兵', archetype: 'infantry',
    hp: 100, sight: 6, footprint: { w: 1, h: 1 }, speed: 60,
    armor: 'infantry',
    weapon: { weapon: 'bullet', damage: 14, range: 110, cooldownMs: 600, projectile: 'tracer', projectileSpeed: 800 },
    cost: 200, buildTimeMs: 1500, producedBy: 'barracks', order: 10, faction: 'allies',
  },
  rocketeer: {
    name: 'rocketeer', label: '火箭兵', archetype: 'infantry',
    hp: 80, sight: 7, footprint: { w: 1, h: 1 }, speed: 70,
    armor: 'infantry',
    weapon: { weapon: 'rocket', damage: 30, range: 150, cooldownMs: 1200, projectile: 'missile', projectileSpeed: 380, splash: 12 },
    cost: 350, buildTimeMs: 2000, producedBy: 'barracks', order: 20, faction: 'allies',
  },
  engineer_a: {
    name: 'engineer_a', label: '工程师', archetype: 'engineer',
    hp: 75, sight: 5, footprint: { w: 1, h: 1 }, speed: 55,
    armor: 'infantry',
    cost: 500, buildTimeMs: 2500, producedBy: 'barracks', order: 30, faction: 'allies',
  },
  grizzly: {
    name: 'grizzly', label: '灰熊坦克', archetype: 'vehicle',
    hp: 300, sight: 7, footprint: { w: 1, h: 1 }, speed: 100,
    armor: 'heavy',
    weapon: { weapon: 'cannon', damage: 40, range: 150, cooldownMs: 1300, projectile: 'shell', projectileSpeed: 600 },
    cost: 700, buildTimeMs: 3500, producedBy: 'war_factory', order: 40, faction: 'allies',
  },
  harvester_allies: {
    name: 'harvester_allies', label: '采矿车', archetype: 'harvester',
    hp: 600, sight: 5, footprint: { w: 1, h: 1 }, speed: 70,
    armor: 'heavy',
    cost: 1400, buildTimeMs: 6000, producedBy: 'war_factory', order: 50, faction: 'allies',
  },

  // ---------- 苏军 ----------
  conscript: {
    name: 'conscript', label: '动员兵', archetype: 'infantry',
    hp: 90, sight: 6, footprint: { w: 1, h: 1 }, speed: 65,
    armor: 'infantry',
    weapon: { weapon: 'bullet', damage: 16, range: 100, cooldownMs: 600, projectile: 'tracer', projectileSpeed: 800 },
    cost: 100, buildTimeMs: 1000, producedBy: 'barracks', order: 10, faction: 'soviet',
  },
  flak_trooper: {
    name: 'flak_trooper', label: '防空步兵', archetype: 'infantry',
    hp: 100, sight: 7, footprint: { w: 1, h: 1 }, speed: 65,
    armor: 'infantry',
    weapon: { weapon: 'flak', damage: 22, range: 130, cooldownMs: 900, projectile: 'tracer', projectileSpeed: 700 },
    cost: 300, buildTimeMs: 1800, producedBy: 'barracks', order: 20, faction: 'soviet',
  },
  engineer_s: {
    name: 'engineer_s', label: '工程师', archetype: 'engineer',
    hp: 75, sight: 5, footprint: { w: 1, h: 1 }, speed: 55,
    armor: 'infantry',
    cost: 500, buildTimeMs: 2500, producedBy: 'barracks', order: 30, faction: 'soviet',
  },
  tesla_trooper: {
    name: 'tesla_trooper', label: '磁暴兵', archetype: 'infantry',
    hp: 125, sight: 6, footprint: { w: 1, h: 1 }, speed: 50,
    armor: 'infantry',
    weapon: { weapon: 'tesla', damage: 35, range: 120, cooldownMs: 1500, projectile: 'bolt', projectileSpeed: 0 },
    cost: 500, buildTimeMs: 2500, producedBy: 'barracks', order: 35, faction: 'soviet',
  },
  rhino: {
    name: 'rhino', label: '犀牛坦克', archetype: 'vehicle',
    hp: 400, sight: 7, footprint: { w: 1, h: 1 }, speed: 85,
    armor: 'heavy',
    weapon: { weapon: 'cannon', damage: 55, range: 150, cooldownMs: 1500, projectile: 'shell', projectileSpeed: 600 },
    cost: 900, buildTimeMs: 4000, producedBy: 'war_factory', order: 40, faction: 'soviet',
  },
  harvester_soviet: {
    name: 'harvester_soviet', label: '采矿车', archetype: 'harvester',
    hp: 600, sight: 5, footprint: { w: 1, h: 1 }, speed: 70,
    armor: 'heavy',
    cost: 1400, buildTimeMs: 6000, producedBy: 'war_factory', order: 50, faction: 'soviet',
  },
};

/** 列出某阵营可生产的单位（按 order 排序） */
export function unitListForFaction(faction: 'allies' | 'soviet'): UnitStats[] {
  return Object.values(UNIT_DEFS)
    .filter((u) => u.faction === faction || u.faction === 'both')
    .sort((a, b) => a.order - b.order);
}
