import Phaser from 'phaser';
import type { Faction } from '../entities/Entity';

export class SpriteRenderer {
  private static readonly TEXTURE_MAP: Record<string, string> = {
    // Units
    'gi': 'gi',
    'rocketeer': 'rocketeer',
    'engineer_a': 'engineer_a',
    'engineer_s': 'engineer_s',
    'conscript': 'conscript',
    'flak_trooper': 'flak_trooper',
    'tesla_trooper': 'tesla_trooper',
    'grizzly': 'grizzly',
    'rhino': 'rhino',
    'harvester_allies': 'harvester',
    'harvester_soviet': 'harvester',
    // Buildings
    'construction_yard': 'construction_yard',
    'power_plant': 'power_plant',
    'refinery': 'refinery',
    'barracks': 'barracks',
    'war_factory': 'war_factory',
    // Terrain tiles
    'grass': 'grass',
    'ore': 'ore',
  };

  private static readonly SIZE_MAP: Record<string, { w: number; h: number }> = {
    // Units: 32x32
    'gi': { w: 32, h: 32 },
    'rocketeer': { w: 32, h: 32 },
    'engineer_a': { w: 32, h: 32 },
    'engineer_s': { w: 32, h: 32 },
    'conscript': { w: 32, h: 32 },
    'flak_trooper': { w: 32, h: 32 },
    'tesla_trooper': { w: 32, h: 32 },
    'grizzly': { w: 32, h: 32 },
    'rhino': { w: 32, h: 32 },
    'harvester': { w: 32, h: 32 },
    // Buildings: 64x64
    'construction_yard': { w: 64, h: 64 },
    'power_plant': { w: 64, h: 64 },
    'refinery': { w: 64, h: 64 },
    'barracks': { w: 64, h: 64 },
    'war_factory': { w: 64, h: 64 },
    // Terrain tiles: 64x64
    'grass': { w: 64, h: 64 },
    'ore': { w: 64, h: 64 },
  };

  /** Get sprite for a unit or building name. Returns null if not found. */
  static getSprite(scene: Phaser.Scene, defName: string): Phaser.GameObjects.Sprite | null {
    const textureKey = this.TEXTURE_MAP[defName];
    if (!textureKey) return null;
    if (!scene.textures.exists(textureKey)) return null;

    const size = this.SIZE_MAP[textureKey] ?? { w: 32, h: 32 };
    const sprite = scene.add.sprite(0, 0, textureKey);
    sprite.setOrigin(0.5, 0.5);
    sprite.setDisplaySize(size.w, size.h);
    return sprite;
  }

  /** Check if a sprite exists for the given def name */
  static hasSprite(scene: Phaser.Scene, defName: string): boolean {
    const textureKey = this.TEXTURE_MAP[defName];
    return textureKey ? scene.textures.exists(textureKey) : false;
  }
}