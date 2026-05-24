import Phaser from 'phaser';
import { UNIT_DEFS, type UnitStats } from '../config/units';
import type { PlayerState } from '../state/PlayerState';

export type UnitQueueCategory = 'infantry' | 'vehicle';

interface QueueSlot {
  def: UnitStats;
  elapsedMs: number;
}

/**
 * 单位生产队列。每个类别（infantry / vehicle）独立，最多 5 个在排队。
 * 完成后自动出兵（不需要放置），通过 'complete' 事件通知 GameScene。
 */
export class UnitProductionQueue extends Phaser.Events.EventEmitter {
  readonly category: UnitQueueCategory;
  readonly playerState: PlayerState;
  readonly maxQueue = 5;
  slots: QueueSlot[] = [];

  constructor(category: UnitQueueCategory, playerState: PlayerState) {
    super();
    this.category = category;
    this.playerState = playerState;
  }

  canEnqueue(defName: string): { ok: boolean; reason?: string } {
    const def = UNIT_DEFS[defName];
    if (!def) return { ok: false, reason: '未知单位' };
    if (!this.matchesCategory(def)) return { ok: false, reason: '类别不匹配' };
    if (!this.playerState.hasBuilding(def.producedBy)) {
      return { ok: false, reason: `需要 ${def.producedBy === 'barracks' ? '兵营' : '战车工厂'}` };
    }
    if (this.slots.length >= this.maxQueue) return { ok: false, reason: '队列已满' };
    if (this.playerState.getCredits() < def.cost) return { ok: false, reason: '资金不足' };
    return { ok: true };
  }

  enqueue(defName: string): { ok: boolean; reason?: string } {
    const can = this.canEnqueue(defName);
    if (!can.ok) return can;
    const def = UNIT_DEFS[defName];
    if (!this.playerState.spendCredits(def.cost)) return { ok: false, reason: '扣款失败' };
    this.slots.push({ def, elapsedMs: 0 });
    this.emit('change');
    return { ok: true };
  }

  /** 取消最末位（最后排队的，未在建优先） */
  cancel(): void {
    if (this.slots.length === 0) return;
    let idx = this.slots.length - 1;
    // 不取消正在建造（idx=0），优先尾部
    if (idx === 0 && this.slots.length === 1) {
      const def = this.slots[0].def;
      this.playerState.addCredits(def.cost);
      this.slots.shift();
    } else {
      const slot = this.slots.splice(idx, 1)[0];
      this.playerState.addCredits(slot.def.cost);
    }
    this.emit('change');
  }

  tick(deltaMs: number): UnitStats | null {
    if (this.slots.length === 0) return null;
    const head = this.slots[0];
    head.elapsedMs += deltaMs;
    if (head.elapsedMs >= head.def.buildTimeMs) {
      this.slots.shift();
      this.emit('change');
      return head.def; // 出兵
    }
    this.emit('change');
    return null;
  }

  getProgressPct(defName: string): number {
    const head = this.slots[0];
    if (!head || head.def.name !== defName) return 0;
    return head.elapsedMs / head.def.buildTimeMs;
  }

  countOf(defName: string): number {
    return this.slots.filter((s) => s.def.name === defName).length;
  }

  private matchesCategory(def: UnitStats): boolean {
    if (this.category === 'infantry') return def.archetype === 'infantry' || def.archetype === 'engineer';
    return def.archetype === 'vehicle' || def.archetype === 'harvester';
  }
}
