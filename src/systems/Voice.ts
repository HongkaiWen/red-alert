import Phaser from 'phaser';
import type { VoiceManifest, VoiceManifestEntry } from '../scenes/BootScene';
import type { Faction } from '../entities/Entity';

type UnitCategory = 'select' | 'move' | 'attack' | 'die';
type EvaId =
  | 'build_complete'
  | 'unit_ready'
  | 'low_credits'
  | 'low_power'
  | 'base_attack'
  | 'nuke_ready'
  | 'nuke_launch'
  | 'lightning_ready'
  | 'lightning_launch'
  | 'victory'
  | 'defeat';

const DEFAULT_COOLDOWN_MS: Record<string, number> = {
  select: 900,
  move: 600,
  attack: 700,
  die: 200,
  build_complete: 0,
  unit_ready: 400,
  low_credits: 4000,
  low_power: 5000,
  base_attack: 6000,
  nuke_ready: 0,
  nuke_launch: 0,
  lightning_ready: 0,
  lightning_launch: 0,
  victory: 0,
  defeat: 0,
};

interface PoolEntry {
  key: string;
  faction: 'allies' | 'soviet' | 'eva';
  category: string;
}

/**
 * VoiceSystem：随机挑词、按类别节流、统一播放音量/静音。
 *  - Phaser 的 sound key 形如 voice_<faction>_<id>，对应 BootScene 加载好的 audio
 *  - 单位语音只播玩家阵营的（避免敌方说话误导）
 */
export class VoiceSystem {
  readonly scene: Phaser.Scene;
  readonly playerFaction: Faction;
  private pool: PoolEntry[] = [];
  private byKey: Record<string, PoolEntry[]> = {}; // `${faction}:${category}` → entries
  private lastPlayedAt: Record<string, number> = {};
  private muted = false;
  private volume = 0.8;

  constructor(scene: Phaser.Scene, playerFaction: Faction) {
    this.scene = scene;
    this.playerFaction = playerFaction;
    this.loadManifest();
  }

  private loadManifest(): void {
    const m = this.scene.cache.json.get('voice-manifest') as VoiceManifest | undefined;
    if (!m) {
      // 音频未加载完成（或失败）— 退化为静音模式
      return;
    }
    for (const line of m.lines) {
      const entry: PoolEntry = {
        key: `voice_${line.faction}_${line.id}`,
        faction: line.faction,
        category: line.category,
      };
      this.pool.push(entry);
      const k = `${line.faction}:${line.category}`;
      (this.byKey[k] ??= []).push(entry);
    }
  }

  toggleMuted(): boolean {
    this.muted = !this.muted;
    if (this.muted) this.scene.sound.stopAll();
    return this.muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  /** 单位语音（select / move / attack / die）。只播玩家阵营。 */
  playUnit(category: UnitCategory): void {
    if (this.playerFaction !== 'allies' && this.playerFaction !== 'soviet') return;
    this.playFromBucket(this.playerFaction, category);
  }

  /** EVA 全局播报。 */
  playEva(id: EvaId): void {
    this.playFromBucket('eva', id);
  }

  private playFromBucket(faction: 'allies' | 'soviet' | 'eva', category: string): void {
    if (this.muted) return;
    const bucket = this.byKey[`${faction}:${category}`];
    if (!bucket || bucket.length === 0) return;
    const cdKey = `${faction}:${category}`;
    const cd = DEFAULT_COOLDOWN_MS[category] ?? 500;
    const now = this.scene.time.now;
    if (cd > 0 && now - (this.lastPlayedAt[cdKey] ?? -Infinity) < cd) return;
    this.lastPlayedAt[cdKey] = now;
    const pick = bucket[Math.floor(Math.random() * bucket.length)];
    if (!this.scene.cache.audio.exists(pick.key)) return;
    this.scene.sound.play(pick.key, { volume: this.volume });
  }
}

export type { UnitCategory, EvaId };
