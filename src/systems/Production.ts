import Phaser from 'phaser';
import { BUILDING_DEFS, type BuildingDef } from '../config/buildings';
import type { PlayerState } from '../state/PlayerState';

export type ProductionPhase = 'building' | 'ready' | 'idle';

export interface ProductionSlot {
  def: BuildingDef;
  phase: ProductionPhase;
  /** 已花费的建造时间 ms */
  elapsedMs: number;
}

/**
 * 单个生产队列（一次只能在建一个建筑）。
 * 玩家点击 → 扣钱 + 开建；倒计时完成 → ready；玩家再点击 → 进入放置模式；放下 → idle。
 */
export class ProductionQueue extends Phaser.Events.EventEmitter {
  readonly playerState: PlayerState;
  slot: ProductionSlot | null = null;

  constructor(playerState: PlayerState) {
    super();
    this.playerState = playerState;
  }

  /** 玩家点击建筑卡片：开始建造（如已在建则忽略） */
  startBuild(defName: string): { ok: boolean; reason?: string } {
    if (this.slot) return { ok: false, reason: '已有建造任务' };
    const def = BUILDING_DEFS[defName];
    if (!def) return { ok: false, reason: '未知建筑' };
    // 前置检查
    for (const p of def.prereqs) {
      if (!this.playerState.hasBuilding(p)) return { ok: false, reason: `需要先建造 ${BUILDING_DEFS[p]?.label ?? p}` };
    }
    if (this.playerState.getCredits() < def.cost) return { ok: false, reason: '资金不足' };
    if (!this.playerState.spendCredits(def.cost)) return { ok: false, reason: '扣款失败' };
    this.slot = { def, phase: 'building', elapsedMs: 0 };
    this.emit('change');
    return { ok: true };
  }

  cancel(refund = true): void {
    if (!this.slot) return;
    if (refund) this.playerState.addCredits(this.slot.def.cost);
    this.slot = null;
    this.emit('change');
  }

  tick(deltaMs: number): void {
    if (!this.slot || this.slot.phase !== 'building') return;
    this.slot.elapsedMs += deltaMs;
    if (this.slot.elapsedMs >= this.slot.def.buildTimeMs) {
      this.slot.elapsedMs = this.slot.def.buildTimeMs;
      this.slot.phase = 'ready';
      this.emit('ready', this.slot.def);
    }
    this.emit('change');
  }

  /** 玩家点击已 ready 的卡片：返回是否可以进入放置模式 */
  pickupForPlacement(): BuildingDef | null {
    if (!this.slot || this.slot.phase !== 'ready') return null;
    return this.slot.def;
  }

  /** 摆放成功后调用 */
  consume(): void {
    this.slot = null;
    this.emit('change');
  }

  getProgressPct(): number {
    if (!this.slot) return 0;
    if (this.slot.def.buildTimeMs <= 0) return 1;
    return this.slot.elapsedMs / this.slot.def.buildTimeMs;
  }
}
