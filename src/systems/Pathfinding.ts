import { GameMap } from '../world/Map';

export interface TilePoint {
  x: number;
  y: number;
}

/**
 * 二叉堆优先队列。比每次 sort 整个数组快很多。
 */
class MinHeap<T> {
  private data: T[] = [];
  constructor(private less: (a: T, b: T) => boolean) {}

  size(): number {
    return this.data.length;
  }

  push(item: T): void {
    this.data.push(item);
    this.siftUp(this.data.length - 1);
  }

  pop(): T | undefined {
    if (this.data.length === 0) return undefined;
    const top = this.data[0];
    const last = this.data.pop()!;
    if (this.data.length > 0) {
      this.data[0] = last;
      this.siftDown(0);
    }
    return top;
  }

  private siftUp(i: number): void {
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.less(this.data[i], this.data[parent])) {
        [this.data[i], this.data[parent]] = [this.data[parent], this.data[i]];
        i = parent;
      } else break;
    }
  }

  private siftDown(i: number): void {
    const n = this.data.length;
    while (true) {
      const l = i * 2 + 1;
      const r = i * 2 + 2;
      let best = i;
      if (l < n && this.less(this.data[l], this.data[best])) best = l;
      if (r < n && this.less(this.data[r], this.data[best])) best = r;
      if (best === i) break;
      [this.data[i], this.data[best]] = [this.data[best], this.data[i]];
      i = best;
    }
  }
}

interface AStarNode {
  x: number;
  y: number;
  g: number;
  f: number;
  parent: number; // 索引到 closed 数组
}

const SQRT2 = Math.SQRT2;

// 8 方向：上下左右 + 4 对角
const DIRS = [
  { dx: 0, dy: -1, cost: 1 },
  { dx: 1, dy: 0, cost: 1 },
  { dx: 0, dy: 1, cost: 1 },
  { dx: -1, dy: 0, cost: 1 },
  { dx: 1, dy: -1, cost: SQRT2 },
  { dx: 1, dy: 1, cost: SQRT2 },
  { dx: -1, dy: 1, cost: SQRT2 },
  { dx: -1, dy: -1, cost: SQRT2 },
];

/** 八向距离启发式 */
function octile(ax: number, ay: number, bx: number, by: number): number {
  const dx = Math.abs(ax - bx);
  const dy = Math.abs(ay - by);
  return Math.max(dx, dy) + (SQRT2 - 1) * Math.min(dx, dy);
}

export class Pathfinder {
  readonly map: GameMap;
  /** 起点—终点路径缓存（key 编码自坐标，5 秒 TTL） */
  private cache = new Map<string, { path: TilePoint[]; expires: number }>();

  constructor(map: GameMap) {
    this.map = map;
  }

  /**
   * A* 寻路。返回 tile 坐标序列（不含起点，含终点）。无法到达返回 null。
   * 起点不可通行也允许（单位可能站在建筑边上的格子），但终点必须可通行。
   */
  findPath(sx: number, sy: number, gx: number, gy: number): TilePoint[] | null {
    if (sx === gx && sy === gy) return [];
    if (!this.map.inBounds(gx, gy)) return null;
    // 终点不可通行时找最近的可通行点
    if (!this.map.isPassable(gx, gy)) {
      const fallback = this.findNearestPassable(gx, gy, 6);
      if (!fallback) return null;
      gx = fallback.x;
      gy = fallback.y;
    }

    const key = `${sx},${sy}->${gx},${gy}`;
    const now = Date.now();
    const cached = this.cache.get(key);
    if (cached && cached.expires > now) {
      return [...cached.path];
    }

    const path = this.aStar(sx, sy, gx, gy);
    if (path) {
      this.cache.set(key, { path: [...path], expires: now + 5000 });
      if (this.cache.size > 256) {
        // 简单清理：删最早的
        const firstKey = this.cache.keys().next().value;
        if (firstKey) this.cache.delete(firstKey);
      }
    }
    return path;
  }

  /** 在以 (cx, cy) 为中心的半径内找最近可通行点 */
  findNearestPassable(cx: number, cy: number, maxR: number): TilePoint | null {
    if (this.map.isPassable(cx, cy)) return { x: cx, y: cy };
    for (let r = 1; r <= maxR; r++) {
      // BFS 式扫描环带
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = cx + dx;
          const y = cy + dy;
          if (this.map.isPassable(x, y)) return { x, y };
        }
      }
    }
    return null;
  }

  private aStar(sx: number, sy: number, gx: number, gy: number): TilePoint[] | null {
    const W = this.map.width;
    const nodeIndex = (x: number, y: number) => y * W + x;

    // 已访问节点池
    const closed: AStarNode[] = [];
    const closedSet = new Uint8Array(W * this.map.height);
    const indexOf = new Int32Array(W * this.map.height).fill(-1);
    const gScore = new Float64Array(W * this.map.height).fill(Infinity);

    const heap = new MinHeap<AStarNode>((a, b) => a.f < b.f);

    const startNode: AStarNode = {
      x: sx,
      y: sy,
      g: 0,
      f: octile(sx, sy, gx, gy),
      parent: -1,
    };
    heap.push(startNode);
    gScore[nodeIndex(sx, sy)] = 0;

    let iter = 0;
    const MAX_ITER = 6000; // 80*80 = 6400, 给点裕度

    while (heap.size() > 0) {
      if (++iter > MAX_ITER) return null;
      const cur = heap.pop()!;
      const ci = nodeIndex(cur.x, cur.y);
      if (closedSet[ci]) continue;
      closedSet[ci] = 1;

      // 记录到 closed pool
      const myIdx = closed.length;
      closed.push(cur);
      indexOf[ci] = myIdx;

      if (cur.x === gx && cur.y === gy) {
        // 回溯路径
        const path: TilePoint[] = [];
        let n: AStarNode | undefined = cur;
        while (n && n.parent !== -1) {
          path.push({ x: n.x, y: n.y });
          n = closed[n.parent];
        }
        path.reverse();
        return path;
      }

      for (const d of DIRS) {
        const nx = cur.x + d.dx;
        const ny = cur.y + d.dy;
        if (!this.map.isPassable(nx, ny)) continue;
        // 对角防穿墙：相邻的正交方向至少有一个可通行
        if (d.dx !== 0 && d.dy !== 0) {
          if (!this.map.isPassable(cur.x + d.dx, cur.y) || !this.map.isPassable(cur.x, cur.y + d.dy)) {
            continue;
          }
        }
        const ni = nodeIndex(nx, ny);
        if (closedSet[ni]) continue;
        const tentativeG = cur.g + d.cost;
        if (tentativeG >= gScore[ni]) continue;
        gScore[ni] = tentativeG;
        const f = tentativeG + octile(nx, ny, gx, gy);
        heap.push({ x: nx, y: ny, g: tentativeG, f, parent: myIdx });
      }
    }
    return null;
  }

  /**
   * 多单位编队：把 N 个单位安排到目标点附近的格子。
   * 简单网格：以目标为中心摆 ⌈√N⌉ × ⌈√N⌉ 阵列，跳过不可通行格子。
   */
  computeFormation(centerX: number, centerY: number, count: number): TilePoint[] {
    if (count <= 0) return [];
    const side = Math.ceil(Math.sqrt(count));
    const half = (side - 1) / 2;
    const slots: TilePoint[] = [];
    for (let dy = 0; dy < side; dy++) {
      for (let dx = 0; dx < side; dx++) {
        const tx = Math.round(centerX - half + dx);
        const ty = Math.round(centerY - half + dy);
        if (!this.map.inBounds(tx, ty)) continue;
        slots.push({ x: tx, y: ty });
        if (slots.length >= count) break;
      }
      if (slots.length >= count) break;
    }
    // 若可通行点不够，用周围环带补齐
    let r = side;
    while (slots.length < count && r < 20) {
      r++;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const tx = centerX + dx;
          const ty = centerY + dy;
          if (!this.map.inBounds(tx, ty)) continue;
          slots.push({ x: tx, y: ty });
          if (slots.length >= count) break;
        }
        if (slots.length >= count) break;
      }
    }
    return slots;
  }
}
