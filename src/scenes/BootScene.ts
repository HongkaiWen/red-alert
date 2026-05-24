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

    // Load unit sprites
    this.load.image('gi', 'assets/units/gi.png');
    this.load.image('rocketeer', 'assets/units/rocketeer.png');
    this.load.image('engineer_a', 'assets/units/engineer_a.png');
    this.load.image('engineer_s', 'assets/units/engineer_s.png');
    this.load.image('conscript', 'assets/units/conscript.png');
    this.load.image('flak_trooper', 'assets/units/flak_trooper.png');
    this.load.image('tesla_trooper', 'assets/units/tesla_trooper.png');
    this.load.image('grizzly', 'assets/units/grizzly.png');
    this.load.image('rhino', 'assets/units/rhino.png');
    this.load.image('harvester_allies', 'assets/units/harvester.png');
    this.load.image('harvester_soviet', 'assets/units/harvester.png');

    // Load building sprites
    this.load.image('construction_yard', 'assets/buildings/construction_yard.png');
    this.load.image('power_plant', 'assets/buildings/power_plant.png');
    this.load.image('refinery', 'assets/buildings/refinery.png');
    this.load.image('barracks', 'assets/buildings/barracks.png');
    this.load.image('war_factory', 'assets/buildings/war_factory.png');

    // Load terrain tiles
    this.load.image('grass', 'assets/tiles/grass.png');
    this.load.image('ore', 'assets/tiles/ore.png');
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
