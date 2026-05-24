import Phaser from 'phaser';

export interface CameraConfig {
  edgeMargin: number;
  panSpeed: number;
  minZoom: number;
  maxZoom: number;
  /** UI 占用边距：边缘滚动和指针越界判定会跳过这些区域 */
  uiPadding: { top: number; right: number; bottom: number; left: number };
}

const DEFAULT_CONFIG: CameraConfig = {
  edgeMargin: 12,
  panSpeed: 800,
  minZoom: 0.5,
  maxZoom: 2.0,
  uiPadding: { top: 40, right: 200, bottom: 0, left: 0 },
};

/**
 * RTS 相机：键盘 WASD、屏幕边缘滚动、中键/右键拖拽、滚轮缩放。
 * 注意：右键在 RTS 中用于移动指令，所以拖拽用 **中键**，避免冲突。
 */
export class RTSCamera {
  readonly scene: Phaser.Scene;
  readonly cam: Phaser.Cameras.Scene2D.Camera;
  readonly config: CameraConfig;

  private keys: Record<'W' | 'A' | 'S' | 'D' | 'UP' | 'DOWN' | 'LEFT' | 'RIGHT', Phaser.Input.Keyboard.Key>;
  private dragging = false;
  private lastDrag = { x: 0, y: 0 };

  constructor(scene: Phaser.Scene, config: Partial<CameraConfig> = {}) {
    this.scene = scene;
    this.cam = scene.cameras.main;
    this.config = { ...DEFAULT_CONFIG, ...config };

    const kb = scene.input.keyboard!;
    this.keys = {
      W: kb.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      A: kb.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      S: kb.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      D: kb.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      UP: kb.addKey(Phaser.Input.Keyboard.KeyCodes.UP),
      DOWN: kb.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN),
      LEFT: kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
      RIGHT: kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
    };

    // 中键拖拽
    scene.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (p.middleButtonDown()) {
        this.dragging = true;
        this.lastDrag = { x: p.x, y: p.y };
      }
    });
    scene.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.dragging) return;
      const dx = p.x - this.lastDrag.x;
      const dy = p.y - this.lastDrag.y;
      this.cam.scrollX -= dx / this.cam.zoom;
      this.cam.scrollY -= dy / this.cam.zoom;
      this.lastDrag = { x: p.x, y: p.y };
    });
    scene.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (!p.middleButtonDown()) this.dragging = false;
    });

    // 滚轮缩放（以光标位置为锚点）
    scene.input.on('wheel', (_p: Phaser.Input.Pointer, _objs: unknown, _dx: number, dy: number) => {
      const factor = dy > 0 ? 0.9 : 1.1;
      const newZoom = Phaser.Math.Clamp(this.cam.zoom * factor, this.config.minZoom, this.config.maxZoom);
      // 缩放锚定：保持光标下的世界点不动
      const pointer = scene.input.activePointer;
      const worldBefore = this.cam.getWorldPoint(pointer.x, pointer.y);
      this.cam.setZoom(newZoom);
      const worldAfter = this.cam.getWorldPoint(pointer.x, pointer.y);
      this.cam.scrollX += worldBefore.x - worldAfter.x;
      this.cam.scrollY += worldBefore.y - worldAfter.y;
    });

    // 禁用浏览器右键菜单和中键自动滚动
    scene.input.mouse?.disableContextMenu();
  }

  setBounds(width: number, height: number): void {
    this.cam.setBounds(0, 0, width, height);
  }

  centerOn(x: number, y: number): void {
    this.cam.centerOn(x, y);
  }

  update(_time: number, deltaMS: number): void {
    const dt = deltaMS / 1000;
    let dx = 0;
    let dy = 0;
    if (this.keys.W.isDown || this.keys.UP.isDown) dy -= 1;
    if (this.keys.S.isDown || this.keys.DOWN.isDown) dy += 1;
    if (this.keys.A.isDown || this.keys.LEFT.isDown) dx -= 1;
    if (this.keys.D.isDown || this.keys.RIGHT.isDown) dx += 1;

    // 边缘滚动：永远以 canvas 真实边缘为触发点，包括 sidebar 上方
    // 这样把光标推到屏幕最右就一定能往右滚地图
    const p = this.scene.input.activePointer;
    const sw = this.scene.scale.width;
    const sh = this.scene.scale.height;
    if (p.x >= 0 && p.y >= 0 && p.x <= sw && p.y <= sh) {
      const m = this.config.edgeMargin;
      if (p.x < m) dx -= 1;
      else if (p.x > sw - m) dx += 1;
      if (p.y < m) dy -= 1;
      else if (p.y > sh - m) dy += 1;
    }

    if (dx !== 0 || dy !== 0) {
      const len = Math.hypot(dx, dy) || 1;
      dx /= len;
      dy /= len;
      const speed = this.config.panSpeed / this.cam.zoom;
      this.cam.scrollX += dx * speed * dt;
      this.cam.scrollY += dy * speed * dt;
    }
  }
}
