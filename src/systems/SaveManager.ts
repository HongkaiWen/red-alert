import Phaser from 'phaser';
import { EntityRegistry } from '../entities/Entity';
import type { Faction } from '../entities/Entity';
import type { GameScene } from '../scenes/GameScene';
import type { GameMap } from '../world/Map';

export interface SaveData {
  version: string;
  timestamp: number;
  playerFaction: Faction;
  playerCredits: number;
  enemyCredits: number;
  mapSeed: number;
  entities: EntitySaveData[];
}

export interface EntitySaveData {
  id: number;
  kind: 'unit' | 'building';
  faction: Faction;
  name: string;
  hp: number;
  x: number;
  y: number;
  tileX: number;
  tileY: number;
  // Extra data for buildings
  underConstruction?: boolean;
  constructionElapsed?: number;
}

export class SaveManager {
  private static readonly SAVE_KEY = 'red-alert-save';
  private static readonly SAVE_VERSION = '1.0';

  static saveGame(scene: GameScene): { success: boolean; message?: string } {
    try {
      const data: SaveData = {
        version: this.SAVE_VERSION,
        timestamp: Date.now(),
        playerFaction: scene.matchConfig.playerFaction,
        playerCredits: scene.playerState.getCredits(),
        enemyCredits: scene.enemyState.getCredits(),
        mapSeed: (scene.map as any).seed || 0,
        entities: [],
      };

      // Collect all entities from EntityRegistry
      for (const e of EntityRegistry.instance.all()) {
        const entityData: EntitySaveData = {
          id: e.id,
          kind: e.kind,
          faction: e.faction,
          name: e.stats.name,
          hp: e.hp,
          x: e.x,
          y: e.y,
          tileX: e.tileX,
          tileY: e.tileY,
        };
        // Building-specific data
        if (e.kind === 'building') {
          entityData.underConstruction = (e as any).underConstruction ?? false;
          entityData.constructionElapsed = (e as any).constructionElapsed ?? 0;
        }
        data.entities.push(entityData);
      }

      const json = JSON.stringify(data);
      localStorage.setItem(this.SAVE_KEY, json);
      return { success: true };
    } catch (error) {
      return { success: false, message: '保存失败: ' + (error as Error).message };
    }
  }

  static loadGame(): SaveData | null {
    try {
      const json = localStorage.getItem(this.SAVE_KEY);
      if (!json) return null;
      return JSON.parse(json);
    } catch {
      return null;
    }
  }

  static hasSave(): boolean {
    return localStorage.getItem(this.SAVE_KEY) !== null;
  }

  static deleteSave(): void {
    localStorage.removeItem(this.SAVE_KEY);
  }
}