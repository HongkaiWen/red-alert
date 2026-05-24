import type { BuildingStats as BaseBuildingStats } from '../entities/Building';
import type { ArmorType, WeaponSpec } from './armor';

export type BuildingCategory = 'main' | 'defense' | 'super';

export interface BuildingDef extends BaseBuildingStats {
  prereqs: string[];
  order: number;
  armor: ArmorType;
  category: BuildingCategory;
  /** 防御类建筑的武器；其他建筑无 */
  weapon?: WeaponSpec;
  /** 是否需要电力才能工作（防御 / 雷达 / 超武）；电力不足时禁用 */
  needsPower: boolean;
  /** 阵营，决定在哪个阵营 sidebar 显示 */
  faction: 'allies' | 'soviet' | 'both';
  /** 超级武器属性：充能时间 ms，0 表示非超武 */
  superChargeMs?: number;
  superKind?: 'nuke' | 'lightning' | 'spy_sat';
}

export const BUILDING_DEFS: Record<string, BuildingDef> = {
  // ---------- 通用主建筑 ----------
  construction_yard: {
    name: 'construction_yard', label: '建造场',
    hp: 1000, sight: 8, footprint: { w: 3, h: 3 },
    armor: 'building',
    power: 0, cost: 2500, buildTimeMs: 0,
    prereqs: [], order: 0, category: 'main', needsPower: false, faction: 'both',
  },
  power_plant: {
    name: 'power_plant', label: '发电厂',
    hp: 400, sight: 4, footprint: { w: 2, h: 2 },
    armor: 'building',
    power: 100, cost: 600, buildTimeMs: 8000,
    prereqs: ['construction_yard'], order: 10, category: 'main', needsPower: false, faction: 'both',
  },
  refinery: {
    name: 'refinery', label: '精炼厂',
    hp: 600, sight: 4, footprint: { w: 3, h: 3 },
    armor: 'building',
    power: -50, cost: 2000, buildTimeMs: 12000,
    prereqs: ['power_plant'], order: 20, category: 'main', needsPower: false, faction: 'both',
  },
  barracks: {
    name: 'barracks', label: '兵营',
    hp: 500, sight: 4, footprint: { w: 2, h: 2 },
    armor: 'building',
    power: -20, cost: 500, buildTimeMs: 7000,
    prereqs: ['power_plant'], order: 30, category: 'main', needsPower: false, faction: 'both',
  },
  war_factory: {
    name: 'war_factory', label: '战车工厂',
    hp: 700, sight: 4, footprint: { w: 3, h: 3 },
    armor: 'building',
    power: -40, cost: 2000, buildTimeMs: 15000,
    prereqs: ['barracks', 'refinery'], order: 40, category: 'main', needsPower: false, faction: 'both',
  },
  radar: {
    name: 'radar', label: '雷达',
    hp: 500, sight: 12, footprint: { w: 2, h: 2 },
    armor: 'building',
    power: -40, cost: 1000, buildTimeMs: 10000,
    prereqs: ['refinery'], order: 50, category: 'main', needsPower: true, faction: 'both',
  },

  // ---------- 防御 ----------
  pillbox: {
    name: 'pillbox', label: '机枪碉堡',
    hp: 400, sight: 6, footprint: { w: 1, h: 1 },
    armor: 'building',
    power: 0, cost: 500, buildTimeMs: 4000,
    prereqs: ['barracks'], order: 110, category: 'defense', needsPower: false, faction: 'allies',
    weapon: { weapon: 'bullet', damage: 25, range: 160, cooldownMs: 400, projectile: 'tracer', projectileSpeed: 900 },
  },
  patriot: {
    name: 'patriot', label: '爱国者导弹',
    hp: 500, sight: 8, footprint: { w: 1, h: 1 },
    armor: 'building',
    power: -50, cost: 1000, buildTimeMs: 6000,
    prereqs: ['radar'], order: 120, category: 'defense', needsPower: true, faction: 'allies',
    weapon: { weapon: 'rocket', damage: 60, range: 200, cooldownMs: 1500, projectile: 'missile', projectileSpeed: 400, splash: 8 },
  },
  sentry_gun: {
    name: 'sentry_gun', label: '哨戒炮',
    hp: 400, sight: 6, footprint: { w: 1, h: 1 },
    armor: 'building',
    power: 0, cost: 500, buildTimeMs: 4000,
    prereqs: ['barracks'], order: 110, category: 'defense', needsPower: false, faction: 'soviet',
    weapon: { weapon: 'bullet', damage: 28, range: 160, cooldownMs: 400, projectile: 'tracer', projectileSpeed: 900 },
  },
  flak_cannon: {
    name: 'flak_cannon', label: '防空炮',
    hp: 500, sight: 8, footprint: { w: 1, h: 1 },
    armor: 'building',
    power: -25, cost: 800, buildTimeMs: 5000,
    prereqs: ['radar'], order: 115, category: 'defense', needsPower: true, faction: 'soviet',
    weapon: { weapon: 'flak', damage: 35, range: 180, cooldownMs: 800, projectile: 'tracer', projectileSpeed: 700 },
  },
  tesla_coil: {
    name: 'tesla_coil', label: '磁暴线圈',
    hp: 600, sight: 8, footprint: { w: 1, h: 1 },
    armor: 'building',
    power: -75, cost: 1500, buildTimeMs: 7000,
    prereqs: ['radar'], order: 120, category: 'defense', needsPower: true, faction: 'soviet',
    weapon: { weapon: 'tesla', damage: 100, range: 200, cooldownMs: 2000, projectile: 'bolt', projectileSpeed: 0 },
  },

  // ---------- 超级武器 ----------
  nuclear_silo: {
    name: 'nuclear_silo', label: '核弹发射井',
    hp: 800, sight: 5, footprint: { w: 2, h: 2 },
    armor: 'building',
    power: -200, cost: 5000, buildTimeMs: 20000,
    prereqs: ['radar'], order: 200, category: 'super', needsPower: true, faction: 'soviet',
    superChargeMs: 240000, superKind: 'nuke',
  },
  chronosphere: {
    name: 'chronosphere', label: '闪电风暴',
    hp: 800, sight: 5, footprint: { w: 2, h: 2 },
    armor: 'building',
    power: -200, cost: 5000, buildTimeMs: 20000,
    prereqs: ['radar'], order: 200, category: 'super', needsPower: true, faction: 'allies',
    superChargeMs: 240000, superKind: 'lightning',
  },
};

export function buildableForFaction(faction: 'allies' | 'soviet'): BuildingDef[] {
  return Object.values(BUILDING_DEFS)
    .filter((d) => d.name !== 'construction_yard' && (d.faction === faction || d.faction === 'both'))
    .sort((a, b) => a.order - b.order);
}

export function buildableList(): BuildingDef[] {
  return buildableForFaction('allies').concat(buildableForFaction('soviet'));
}
