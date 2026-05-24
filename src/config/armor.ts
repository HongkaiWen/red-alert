export type ArmorType = 'none' | 'infantry' | 'light' | 'heavy' | 'building';
export type WeaponType = 'bullet' | 'cannon' | 'rocket' | 'anti_infantry' | 'tesla' | 'flak';

/** weapon → armor 伤害倍率矩阵 */
export const DAMAGE_MATRIX: Record<WeaponType, Record<ArmorType, number>> = {
  bullet: {
    none: 1.0, infantry: 1.0, light: 0.5, heavy: 0.1, building: 0.3,
  },
  cannon: {
    none: 1.0, infantry: 0.4, light: 0.9, heavy: 1.0, building: 1.0,
  },
  rocket: {
    none: 1.0, infantry: 0.7, light: 1.1, heavy: 1.2, building: 0.9,
  },
  anti_infantry: {
    none: 1.0, infantry: 1.5, light: 0.4, heavy: 0.1, building: 0.4,
  },
  tesla: {
    none: 1.0, infantry: 1.5, light: 1.5, heavy: 1.2, building: 0.8,
  },
  flak: {
    none: 1.0, infantry: 0.8, light: 1.2, heavy: 0.5, building: 0.4,
  },
};

/** 弹丸视觉/物理类型 */
export type ProjectileKind = 'tracer' | 'shell' | 'missile' | 'bolt' | 'beam';

export interface WeaponSpec {
  weapon: WeaponType;
  damage: number;
  range: number;        // 像素
  cooldownMs: number;   // 装弹冷却
  projectile: ProjectileKind;
  /** 弹丸速度 px/s；beam 类型为 0（即时命中） */
  projectileSpeed: number;
  /** 范围伤害半径 px，0 表示单体 */
  splash?: number;
}
