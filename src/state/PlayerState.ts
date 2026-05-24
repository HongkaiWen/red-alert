import Phaser from 'phaser';
import type { Faction } from '../entities/Entity';
import { EntityRegistry } from '../entities/Entity';
import { Building } from '../entities/Building';

/**
 * 每个玩家（含 AI）的运行时状态：信用、电力、生产、已知建筑等。
 * 通过 events 通知 UI/AI。
 */
export class PlayerState extends Phaser.Events.EventEmitter {
  readonly faction: Faction;
  private credits: number;

  constructor(faction: Faction, startingCredits = 5000) {
    super();
    this.faction = faction;
    this.credits = startingCredits;
  }

  // ---------- 信用 ----------
  getCredits(): number {
    return this.credits;
  }

  addCredits(amount: number): void {
    if (amount <= 0) return;
    this.credits += amount;
    this.emit('credits-change', this.credits);
  }

  spendCredits(amount: number): boolean {
    if (amount > this.credits) return false;
    this.credits -= amount;
    this.emit('credits-change', this.credits);
    return true;
  }

  // ---------- 电力 ----------
  /** 累加所有友方建筑的 power 字段；正数=产出，负数=消耗 */
  computePower(): { produced: number; consumed: number } {
    let produced = 0;
    let consumed = 0;
    for (const e of EntityRegistry.instance.byFaction(this.faction)) {
      if (e.kind !== 'building') continue;
      const p = (e as Building).buildingStats.power;
      if (p > 0) produced += p;
      else consumed -= p;
    }
    return { produced, consumed };
  }

  /** 当前电力是否充足；M5 阶段只暴露状态供 UI 着色，逻辑停摆放到 M6 之后再串 */
  isLowPower(): boolean {
    const { produced, consumed } = this.computePower();
    return consumed > produced;
  }

  // ---------- 建筑清单 ----------
  /** 持有的某种建筑数量（用于前置依赖检查） */
  countBuilding(defName: string): number {
    let n = 0;
    for (const e of EntityRegistry.instance.byFaction(this.faction)) {
      if (e.kind === 'building' && e.stats.name === defName) n++;
    }
    return n;
  }

  hasBuilding(defName: string): boolean {
    return this.countBuilding(defName) > 0;
  }

  /** 是否有可工作的雷达：拥有雷达建筑 + 电力充足 */
  hasWorkingRadar(): boolean {
    if (!this.hasBuilding('radar')) return false;
    return !this.isLowPower();
  }
}
