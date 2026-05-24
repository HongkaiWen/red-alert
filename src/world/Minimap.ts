import Phaser from 'phaser';
import { GameMap } from './Map';
import type { FogOfWar } from './Fog';
import { EntityRegistry, type Faction } from '../entities/Entity';
import type { PlayerState } from '../state/PlayerState';

/**
 * Minimap：固定到屏幕右上角的 UIScene 内。
 * 显示地形（受迷雾影响）、单位/建筑散点、相机视口框。
 * 点击/拖拽跳转主相机。
 */
export class Minimap {
  readonly scene: Phaser.Scene;
  readonly map: GameMap;
  readonly mainCam: Phaser.Cameras.Scene2D.Camera;
  readonly playerFaction: Faction;
  readonly size: number;
  readonly x: number;
  readonly y: number;
  fog?: FogOfWar;
  playerState?: PlayerState;

  private terrainGfx: Phaser.GameObjects.Graphics;
  private overlayG: Phaser.GameObjects.Graphics;
  private offlineLabel?: Phaser.GameObjects.Text;
  private scaleX: number;
  private scaleY: number;
  private redrawTerrainTimer = 0;

  constructor(
    scene: Phaser.Scene,
    map: GameMap,
    mainCam: Phaser.Cameras.Scene2D.Camera,
    playerFaction: Faction,
    x: number,
    y: number,
    size: number,
  ) {
    this.scene = scene;
    this.map = map;
    this.mainCam = mainCam;
    this.playerFaction = playerFaction;
    this.x = x;
    this.y = y;
    this.size = size;
    this.scaleX = size / map.pixelWidth;
    this.scaleY = size / map.pixelHeight;

    scene.add.rectangle(x, y, size, size, 0x000000, 0.8).setOrigin(0, 0).setStrokeStyle(1, 0x444466);
    this.terrainGfx = scene.add.graphics();
    this.overlayG = scene.add.graphics().setDepth(10);

    const zone = scene.add.zone(x, y, size, size).setOrigin(0, 0).setInteractive();
    zone.on('pointerdown', (p: Phaser.Input.Pointer) => this.jumpTo(p));
    zone.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (p.isDown) this.jumpTo(p);
    });
  }

  setFog(fog: FogOfWar): void {
    this.fog = fog;
  }

  setPlayerState(ps: PlayerState): void {
    this.playerState = ps;
  }

  private drawTerrain(): void {
    const tilePxX = this.size / this.map.width;
    const tilePxY = this.size / this.map.height;
    this.terrainGfx.clear();
    for (let ty = 0; ty < this.map.height; ty++) {
      for (let tx = 0; tx < this.map.width; tx++) {
        const base = this.map.getColorAt(tx, ty);
        const c = this.fog ? this.fog.colorFor(tx, ty, base) : base;
        this.terrainGfx.fillStyle(c, 1);
        this.terrainGfx.fillRect(
          this.x + Math.floor(tx * tilePxX),
          this.y + Math.floor(ty * tilePxY),
          Math.ceil(tilePxX),
          Math.ceil(tilePxY),
        );
      }
    }
  }

  private jumpTo(p: Phaser.Input.Pointer): void {
    const localX = (p.x - this.x) / this.size;
    const localY = (p.y - this.y) / this.size;
    if (localX < 0 || localX > 1 || localY < 0 || localY > 1) return;
    this.mainCam.centerOn(localX * this.map.pixelWidth, localY * this.map.pixelHeight);
  }

  update(deltaMs: number): void {
    const hasRadar = this.playerState?.hasWorkingRadar() ?? true;

    // 没雷达时小地图变盲
    if (!hasRadar) {
      this.terrainGfx.clear();
      this.terrainGfx.fillStyle(0x000000, 1);
      this.terrainGfx.fillRect(this.x, this.y, this.size, this.size);
      this.overlayG.clear();
      // 视口框还显示（方便玩家知道自己在哪）
      const viewX = this.x + this.mainCam.worldView.x * this.scaleX;
      const viewY = this.y + this.mainCam.worldView.y * this.scaleY;
      const viewW = this.mainCam.worldView.width * this.scaleX;
      const viewH = this.mainCam.worldView.height * this.scaleY;
      this.overlayG.lineStyle(1, 0x666666, 0.6);
      this.overlayG.strokeRect(viewX, viewY, viewW, viewH);
      if (!this.offlineLabel) {
        this.offlineLabel = this.scene.add.text(this.x + this.size / 2, this.y + this.size / 2, '需要雷达', {
          fontSize: '12px', color: '#ff5555', fontStyle: 'bold',
        }).setOrigin(0.5).setDepth(11);
      }
      this.offlineLabel.setVisible(true);
      this.redrawTerrainTimer = 999; // 雷达上线时强制重绘
      return;
    }

    this.offlineLabel?.setVisible(false);

    this.redrawTerrainTimer += deltaMs;
    if (this.redrawTerrainTimer > 300) {
      this.redrawTerrainTimer = 0;
      this.drawTerrain();
    }
    this.overlayG.clear();
    // 单位/建筑散点
    for (const e of EntityRegistry.instance.all()) {
      if (e.faction !== this.playerFaction) {
        if (this.fog && !this.fog.isVisible(e.tileX, e.tileY)) continue;
      }
      const color = e.faction === 'allies' ? 0x55aaff : e.faction === 'soviet' ? 0xff5555 : 0xaaaaaa;
      const sx = this.x + e.tileX * (this.size / this.map.width);
      const sy = this.y + e.tileY * (this.size / this.map.height);
      const sz = e.kind === 'building' ? 3 : 2;
      this.overlayG.fillStyle(color, 1);
      this.overlayG.fillRect(sx - sz / 2, sy - sz / 2, sz, sz);
    }
    // 视口框
    const viewX = this.x + this.mainCam.worldView.x * this.scaleX;
    const viewY = this.y + this.mainCam.worldView.y * this.scaleY;
    const viewW = this.mainCam.worldView.width * this.scaleX;
    const viewH = this.mainCam.worldView.height * this.scaleY;
    this.overlayG.lineStyle(1, 0xffffff, 0.9);
    this.overlayG.strokeRect(viewX, viewY, viewW, viewH);
  }
}
