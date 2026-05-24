import Phaser from 'phaser';

export const SCENE_KEYS = {
  BOOT: 'BootScene',
  MENU: 'MenuScene',
  GAME: 'GameScene',
  UI: 'UIScene',
} as const;

export interface VoiceManifestEntry {
  faction: 'allies' | 'soviet' | 'eva';
  id: string;
  text: string;
  category: string;
  file: string;
}
export interface VoiceManifest {
  voices: Record<string, string>;
  lines: VoiceManifestEntry[];
}

export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: SCENE_KEYS.BOOT });
  }

  preload(): void {
    this.generatePlaceholderTextures();
    this.load.json('voice-manifest', 'assets/voice/manifest.json');
    // manifest 加载完成后再排队 audio
    this.load.once('filecomplete-json-voice-manifest', () => {
      const m = this.cache.json.get('voice-manifest') as VoiceManifest | undefined;
      if (!m) return;
      for (const line of m.lines) {
        // Phaser key: voice_<faction>_<id>，如 voice_allies_select_01
        this.load.audio(`voice_${line.faction}_${line.id}`, `assets/voice/${line.file}`);
      }
      // 由于 preload 已经在跑，这里追加的 audio 会被同一 loader 一并加载
      this.load.start();
    });
  }

  create(): void {
    this.scene.start(SCENE_KEYS.MENU);
  }

  /** 用 Graphics 生成占位贴图，避免依赖外部 spritesheet */
  private generatePlaceholderTextures(): void {
    const g = this.make.graphics({ x: 0, y: 0 }, false);

    // 1x1 白色像素，供后续上色复用
    g.fillStyle(0xffffff, 1);
    g.fillRect(0, 0, 1, 1);
    g.generateTexture('pixel', 1, 1);
    g.clear();
  }
}
