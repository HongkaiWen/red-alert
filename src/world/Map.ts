import Phaser from 'phaser';

export const TILE_SIZE = 24;

export enum TileType {
  Grass = 0,
  Sand = 1,
  Water = 2,
  Ore = 3,
  Gem = 4,
  Rock = 5,
  Tree = 6,
}

export interface TileInfo {
  type: TileType;
  /** 矿储量，仅 Ore/Gem 有意义 */
  oreAmount: number;
  /** 是否可被陆地单位通行 */
  passable: boolean;
}

const COLORS: Record<TileType, number> = {
  [TileType.Grass]: 0x2d5a2d,
  [TileType.Sand]: 0xb59758,
  [TileType.Water]: 0x1f4e7a,
  [TileType.Ore]: 0xc8a83a,
  [TileType.Gem]: 0x33aaff,
  [TileType.Rock]: 0x555555,
  [TileType.Tree]: 0x183d18,
};

const PASSABLE: Record<TileType, boolean> = {
  [TileType.Grass]: true,
  [TileType.Sand]: true,
  [TileType.Water]: false,
  [TileType.Ore]: true,
  [TileType.Gem]: true,
  [TileType.Rock]: false,
  [TileType.Tree]: false,
};

export interface MapOptions {
  width: number;
  height: number;
  seed?: number;
}

export class GameMap {
  readonly width: number;
  readonly height: number;
  private tiles: TileInfo[];
  /** 建筑占位栅格：值为占位实体 id，0 表示无占位。叠加在 tile.passable 之上。 */
  private buildingOccupancy: Int32Array;
  private rng: Phaser.Math.RandomDataGenerator;
  private dirty = new Set<number>();
  private renderTex?: Phaser.GameObjects.RenderTexture;

  constructor(opts: MapOptions) {
    this.width = opts.width;
    this.height = opts.height;
    this.rng = new Phaser.Math.RandomDataGenerator([String(opts.seed ?? 1)]);
    this.tiles = new Array(this.width * this.height);
    this.buildingOccupancy = new Int32Array(this.width * this.height);
    this.generate();
  }

  private idx(x: number, y: number): number {
    return y * this.width + x;
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  get(x: number, y: number): TileInfo {
    return this.tiles[this.idx(x, y)];
  }

  setType(x: number, y: number, type: TileType, ore = 0): void {
    if (!this.inBounds(x, y)) return;
    const t = this.tiles[this.idx(x, y)];
    t.type = type;
    t.oreAmount = ore;
    t.passable = PASSABLE[type];
    this.dirty.add(this.idx(x, y));
  }

  /** 矿车采矿调用：返回实际采到的量并更新储量 */
  harvestOre(x: number, y: number, amount: number): number {
    if (!this.inBounds(x, y)) return 0;
    const t = this.tiles[this.idx(x, y)];
    if (t.type !== TileType.Ore && t.type !== TileType.Gem) return 0;
    const taken = Math.min(t.oreAmount, amount);
    t.oreAmount -= taken;
    if (t.oreAmount <= 0) {
      this.setType(x, y, TileType.Grass, 0);
    }
    return taken;
  }

  isPassable(x: number, y: number): boolean {
    if (!this.inBounds(x, y)) return false;
    const i = this.idx(x, y);
    return this.tiles[i].passable && this.buildingOccupancy[i] === 0;
  }

  /** 建筑占位：建筑放下时调用，标记 footprint 区域不可通行 */
  occupyBuilding(tx: number, ty: number, w: number, h: number, buildingId: number): void {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        if (!this.inBounds(tx + dx, ty + dy)) continue;
        this.buildingOccupancy[this.idx(tx + dx, ty + dy)] = buildingId;
      }
    }
  }

  /** 建筑销毁时调用 */
  releaseBuilding(tx: number, ty: number, w: number, h: number): void {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        if (!this.inBounds(tx + dx, ty + dy)) continue;
        this.buildingOccupancy[this.idx(tx + dx, ty + dy)] = 0;
      }
    }
  }

  buildingAt(tx: number, ty: number): number {
    if (!this.inBounds(tx, ty)) return 0;
    return this.buildingOccupancy[this.idx(tx, ty)];
  }

  worldToTile(wx: number, wy: number): { x: number; y: number } {
    return { x: Math.floor(wx / TILE_SIZE), y: Math.floor(wy / TILE_SIZE) };
  }

  tileToWorld(tx: number, ty: number): { x: number; y: number } {
    return { x: tx * TILE_SIZE + TILE_SIZE / 2, y: ty * TILE_SIZE + TILE_SIZE / 2 };
  }

  get pixelWidth(): number {
    return this.width * TILE_SIZE;
  }

  get pixelHeight(): number {
    return this.height * TILE_SIZE;
  }

  /** 程序化生成地形：草地为主，撒矿斑、岩石和树 */
  private generate(): void {
    // 全图初始化为草地
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        this.tiles[this.idx(x, y)] = {
          type: TileType.Grass,
          oreAmount: 0,
          passable: true,
        };
      }
    }

    // 几个矿斑：每片随机半径，泊松式散点
    const oreFieldCount = Math.max(4, Math.floor((this.width * this.height) / 700));
    for (let i = 0; i < oreFieldCount; i++) {
      const cx = this.rng.between(6, this.width - 7);
      const cy = this.rng.between(6, this.height - 7);
      const radius = this.rng.between(3, 6);
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (dx * dx + dy * dy > radius * radius) continue;
          const tx = cx + dx;
          const ty = cy + dy;
          if (!this.inBounds(tx, ty)) continue;
          if (this.rng.frac() < 0.85) {
            const isGem = this.rng.frac() < 0.06;
            this.setType(
              tx,
              ty,
              isGem ? TileType.Gem : TileType.Ore,
              isGem ? this.rng.between(200, 400) : this.rng.between(80, 200),
            );
          }
        }
      }
    }

    // 岩石和树（少量装饰 + 通行阻挡）
    const obstacles = Math.floor((this.width * this.height) / 80);
    for (let i = 0; i < obstacles; i++) {
      const x = this.rng.between(0, this.width - 1);
      const y = this.rng.between(0, this.height - 1);
      if (this.get(x, y).type !== TileType.Grass) continue;
      const type = this.rng.frac() < 0.6 ? TileType.Tree : TileType.Rock;
      this.setType(x, y, type);
    }

    // 在地图中央和两个对角清出一片空地，作为基地起始位置
    const clearSpot = (cx: number, cy: number, r: number) => {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const tx = cx + dx;
          const ty = cy + dy;
          if (!this.inBounds(tx, ty)) continue;
          const cur = this.get(tx, ty);
          if (cur.type === TileType.Rock || cur.type === TileType.Tree) {
            this.setType(tx, ty, TileType.Grass);
          }
        }
      }
    };
    clearSpot(8, 8, 4);
    clearSpot(this.width - 9, this.height - 9, 4);
  }

  /** 把地图渲染到 RenderTexture，作为静态背景 sprite。后续若有 dirty tile 再补丁更新。 */
  renderTo(scene: Phaser.Scene): Phaser.GameObjects.RenderTexture {
    const rt = scene.add.renderTexture(0, 0, this.pixelWidth, this.pixelHeight).setOrigin(0, 0);
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const t = this.tiles[this.idx(x, y)];
        g.fillStyle(COLORS[t.type], 1);
        g.fillRect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        // 微弱网格线，方便看清格子
        g.lineStyle(1, 0x000000, 0.08);
        g.strokeRect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        // 矿石加点纹理感
        if (t.type === TileType.Ore || t.type === TileType.Gem) {
          g.fillStyle(t.type === TileType.Gem ? 0x66ddff : 0xffd866, 0.4);
          const r = TILE_SIZE / 6;
          g.fillCircle(x * TILE_SIZE + TILE_SIZE / 2, y * TILE_SIZE + TILE_SIZE / 2, r);
        }
        // 树画三角
        if (t.type === TileType.Tree) {
          g.fillStyle(0x0e2e0e, 1);
          g.fillTriangle(
            x * TILE_SIZE + TILE_SIZE / 2,
            y * TILE_SIZE + 3,
            x * TILE_SIZE + 3,
            y * TILE_SIZE + TILE_SIZE - 3,
            x * TILE_SIZE + TILE_SIZE - 3,
            y * TILE_SIZE + TILE_SIZE - 3,
          );
        }
      }
    }
    rt.draw(g);
    g.destroy();
    this.renderTex = rt;
    this.dirty.clear();
    return rt;
  }

  /** 单格刷新（用于矿被采空、被建筑覆盖等场景） */
  redrawTile(x: number, y: number): void {
    if (!this.renderTex || !this.inBounds(x, y)) return;
    const t = this.tiles[this.idx(x, y)];
    const g = this.renderTex.scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(COLORS[t.type], 1);
    g.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
    g.lineStyle(1, 0x000000, 0.08);
    g.strokeRect(0, 0, TILE_SIZE, TILE_SIZE);
    this.renderTex.draw(g, x * TILE_SIZE, y * TILE_SIZE);
    g.destroy();
  }

  /** 给 Minimap 用：返回每个 tile 的颜色，分辨率压缩到 minimap 像素 */
  getColorAt(x: number, y: number): number {
    return COLORS[this.tiles[this.idx(x, y)].type];
  }
}
