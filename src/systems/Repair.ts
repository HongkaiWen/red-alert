import Phaser from 'phaser';
import { Building } from '../entities/Building';
import { TILE_SIZE } from '../world/Map';
import type { PlayerState } from '../state/PlayerState';

/**
 * 建筑维修系统：
 *  - 进入维修的建筑每秒回 maxHp / HEAL_TIME_S，按比例扣信用（总修费 = cost × COST_FRACTION）
 *  - 信用不够时暂停（不扣血），有钱后继续
 *  - 满血或建筑死亡自动取消
 *  - 维修中显示黄色扳手图标
 */
const HEAL_TIME_S = 20;
const COST_FRACTION = 0.5;

interface RepairState {
  building: Building;
  iconG: Phaser.GameObjects.Graphics;
  carryCost: number;
}

export class RepairSystem {
  readonly scene: Phaser.Scene;
  readonly playerState: PlayerState;
  private repairing = new Map<number, RepairState>();

  constructor(scene: Phaser.Scene, playerState: PlayerState) {
    this.scene = scene;
    this.playerState = playerState;
  }

  isRepairing(b: Building): boolean {
    return this.repairing.has(b.id);
  }

  /** 切换某个建筑的维修状态（必须是己方且未满血才会启用） */
  toggle(b: Building): boolean {
    if (b.faction !== this.playerState.faction) return false;
    if (this.repairing.has(b.id)) {
      this.stop(b.id);
      return false;
    }
    if (b.hp >= b.stats.hp) return false;
    const iconG = this.scene.add.graphics().setDepth(2500);
    this.drawWrench(iconG);
    this.repairing.set(b.id, { building: b, iconG, carryCost: 0 });
    return true;
  }

  private stop(id: number): void {
    const s = this.repairing.get(id);
    if (!s) return;
    s.iconG.destroy();
    this.repairing.delete(id);
  }

  private drawWrench(g: Phaser.GameObjects.Graphics): void {
    g.clear();
    // 黄色外框
    g.fillStyle(0x000000, 0.6);
    g.fillRoundedRect(-10, -10, 20, 20, 3);
    g.lineStyle(1, 0xffaa00, 1);
    g.strokeRoundedRect(-10, -10, 20, 20, 3);
    // 扳手简笔（一个圆头 + 柄）
    g.fillStyle(0xffd966, 1);
    g.fillCircle(-3, -3, 4);
    g.fillRect(-1, -3, 8, 3);
    g.fillRect(4, 0, 3, 5);
  }

  tick(deltaMs: number): void {
    if (this.repairing.size === 0) return;
    const dt = deltaMs / 1000;
    for (const [id, s] of [...this.repairing]) {
      const b = s.building;
      // 死亡 / 满血 → 退出
      if (!b.active || b.hp <= 0) {
        this.stop(id);
        continue;
      }
      if (b.hp >= b.stats.hp) {
        this.stop(id);
        continue;
      }

      const costPerSec = (b.buildingStats.cost * COST_FRACTION) / HEAL_TIME_S;
      const hpPerCost = b.stats.hp / (b.buildingStats.cost * COST_FRACTION);

      s.carryCost += costPerSec * dt;
      const spend = Math.floor(s.carryCost);
      if (spend > 0) {
        if (this.playerState.spendCredits(spend)) {
          s.carryCost -= spend;
          b.heal(spend * hpPerCost);
        }
        // 钱不够 → 保留 carry，下一帧再试
      }

      // 图标位置 + 微上下浮动
      const fh = b.buildingStats.footprint.h * TILE_SIZE;
      const bob = Math.sin(this.scene.time.now / 220) * 2;
      s.iconG.setPosition(b.x, b.y - fh / 2 - 14 + bob);
    }
  }

  /** 清理所有维修（用于场景重启） */
  stopAll(): void {
    for (const id of [...this.repairing.keys()]) this.stop(id);
  }
}
