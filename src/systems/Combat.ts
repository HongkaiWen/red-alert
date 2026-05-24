import Phaser from 'phaser';
import { Entity, EntityRegistry, type Faction } from '../entities/Entity';
import { Projectile } from '../entities/Projectile';
import { Unit } from '../entities/Unit';
import { Building } from '../entities/Building';
import type { PlayerState } from '../state/PlayerState';
import type { BuildingDef } from '../config/buildings';

export class CombatSystem {
  readonly scene: Phaser.Scene;
  readonly playerStates: Map<Faction, PlayerState>;
  private projectiles = new Set<Projectile>();

  constructor(scene: Phaser.Scene, playerStates: Map<Faction, PlayerState>) {
    this.scene = scene;
    this.playerStates = playerStates;
  }

  tick(deltaMs: number, time: number): void {
    // 推进弹丸
    for (const p of [...this.projectiles]) {
      if (!p.active) {
        this.projectiles.delete(p);
        continue;
      }
      p.update(deltaMs);
      if (!p.active) this.projectiles.delete(p);
    }

    const all = EntityRegistry.instance.all();
    for (const e of all) {
      const w = e.stats.weapon;
      if (!w) continue;

      // 建筑电力检查
      if (e.kind === 'building') {
        const def = (e.stats as BuildingDef);
        if (def.needsPower) {
          const ps = this.playerStates.get(e.faction);
          if (ps?.isLowPower()) continue;
        }
      }

      // 清理已死的目标
      if (e.attackTarget && !e.attackTarget.active) e.attackTarget = undefined;

      // 移动中不射击（载具/步兵移动时停火），可调整
      if (e.kind === 'unit' && (e as Unit).hasPath() && e.commandMode !== 'aggressive') {
        // 移动中也允许射击 → 把这行注释掉。这里默认移动中不开火，更接近 RA 体感
        // continue;
      }

      // 自动获取目标
      if (!e.attackTarget && e.commandMode !== 'hold') {
        e.attackTarget = this.findNearestEnemy(e, w.range);
      }

      if (!e.attackTarget) continue;

      const dx = e.attackTarget.x - e.x;
      const dy = e.attackTarget.y - e.y;
      const dist = Math.hypot(dx, dy);
      if (dist > w.range) {
        // 超出射程
        if (e.commandMode === 'aggressive' && e.kind === 'unit') {
          // M6 简化：不主动 path 追击；目标走出范围就丢弃
        }
        e.attackTarget = undefined;
        continue;
      }

      // 冷却
      if (time - e.lastFiredAt < w.cooldownMs) continue;
      e.lastFiredAt = time;

      // 转身（车辆视觉）
      if (e.kind === 'unit' && (e as Unit).unitStats.archetype !== 'infantry') {
        const facing = Math.atan2(dy, dx);
        (e as Unit).facing = facing;
      }

      const p = new Projectile(this.scene, e.x, e.y, e.attackTarget, w, e.faction);
      this.projectiles.add(p);
    }
  }

  private findNearestEnemy(self: Entity, range: number): Entity | undefined {
    let best: Entity | undefined;
    let bestDist = range;
    for (const e of EntityRegistry.instance.all()) {
      if (e === self) continue;
      if (e.faction === self.faction || e.faction === 'neutral') continue;
      // 矿车/工程师不视为非战斗目标（仍可被攻击）
      const d = Math.hypot(e.x - self.x, e.y - self.y);
      if (d < bestDist) {
        bestDist = d;
        best = e;
      }
    }
    return best;
  }

  /** 手动下令攻击（M11 强攻命令） */
  setTarget(attacker: Entity, target: Entity): void {
    attacker.attackTarget = target;
    attacker.commandMode = 'aggressive';
  }
}

void Building; // 防止 TS 抱怨未使用，未来扩展会用