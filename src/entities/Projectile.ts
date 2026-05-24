import Phaser from 'phaser';
import { Entity, EntityRegistry } from './Entity';
import type { WeaponSpec, ProjectileKind } from '../config/armor';
import { DAMAGE_MATRIX } from '../config/armor';

const COLORS: Record<ProjectileKind, number> = {
  tracer: 0xffe066,
  shell: 0xffaa33,
  missile: 0xff5555,
  bolt: 0x99ddff,
  beam: 0xffffff,
};

export class Projectile extends Phaser.GameObjects.Graphics {
  private vx = 0;
  private vy = 0;
  private speed: number;
  private kind: ProjectileKind;
  private weapon: WeaponSpec;
  private target: Entity;
  private attackerFaction: string;
  /** 已存活时长，超 4 秒清理 */
  private age = 0;

  constructor(scene: Phaser.Scene, sx: number, sy: number, target: Entity, weapon: WeaponSpec, attackerFaction: string) {
    super(scene, { x: sx, y: sy });
    scene.add.existing(this);
    this.setDepth(50);
    this.kind = weapon.projectile;
    this.speed = weapon.projectileSpeed;
    this.weapon = weapon;
    this.target = target;
    this.attackerFaction = attackerFaction;
    this.draw();

    // beam（电球/激光）即时命中
    if (this.kind === 'bolt' || this.kind === 'beam' || this.speed <= 0) {
      this.instantHit(sx, sy, target);
      return;
    }
    const dx = target.x - sx;
    const dy = target.y - sy;
    const d = Math.hypot(dx, dy) || 1;
    this.vx = (dx / d) * this.speed;
    this.vy = (dy / d) * this.speed;
  }

  private draw(): void {
    this.clear();
    const c = COLORS[this.kind];
    if (this.kind === 'tracer') {
      this.fillStyle(c, 1);
      this.fillCircle(0, 0, 2);
    } else if (this.kind === 'shell') {
      this.fillStyle(c, 1);
      this.fillCircle(0, 0, 3);
    } else if (this.kind === 'missile') {
      this.fillStyle(c, 1);
      this.fillTriangle(-4, -2, -4, 2, 4, 0);
    } else if (this.kind === 'bolt' || this.kind === 'beam') {
      this.fillStyle(c, 0.8);
      this.fillCircle(0, 0, 4);
    }
  }

  /** 即时命中：直接对目标施加伤害，再播放电链效果 */
  private instantHit(sx: number, sy: number, target: Entity): void {
    // 画电链：起点到目标的折线
    this.lineStyle(2, COLORS[this.kind], 1);
    const segs = 6;
    let prevX = sx;
    let prevY = sy;
    for (let i = 1; i <= segs; i++) {
      const t = i / segs;
      const px = sx + (target.x - sx) * t + (Math.random() - 0.5) * 8;
      const py = sy + (target.y - sy) * t + (Math.random() - 0.5) * 8;
      this.beginPath();
      this.moveTo(prevX - this.x, prevY - this.y);
      this.lineTo(px - this.x, py - this.y);
      this.strokePath();
      prevX = px;
      prevY = py;
    }
    this.applyDamage(target);
    // 短暂存在后清除
    this.scene.time.delayedCall(150, () => this.destroy());
  }

  update(deltaMs: number): void {
    if (this.speed <= 0) return; // 即时命中已处理
    this.age += deltaMs;
    if (this.age > 4000) {
      this.destroy();
      return;
    }
    const dt = deltaMs / 1000;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    // 简单跟踪：每帧重新指向目标（导弹效果）
    if (this.kind === 'missile' && this.target.active) {
      const dx = this.target.x - this.x;
      const dy = this.target.y - this.y;
      const d = Math.hypot(dx, dy) || 1;
      this.vx = (dx / d) * this.speed;
      this.vy = (dy / d) * this.speed;
      this.setRotation(Math.atan2(this.vy, this.vx));
    }
    // 命中判定
    if (this.target.active) {
      const d = Phaser.Math.Distance.Between(this.x, this.y, this.target.x, this.target.y);
      if (d < 10) {
        this.onImpact();
      }
    } else {
      // 目标已死：飞到原方向不再追踪
      // 如果飞了一段，直接消失
      this.destroy();
    }
  }

  private onImpact(): void {
    if (this.weapon.splash && this.weapon.splash > 0) {
      // 范围伤害：对范围内所有非友军实体施加伤害
      const cx = this.x;
      const cy = this.y;
      const r2 = this.weapon.splash * this.weapon.splash;
      for (const e of EntityRegistry.instance.all()) {
        if (e.faction === this.attackerFaction) continue;
        const d2 = (e.x - cx) ** 2 + (e.y - cy) ** 2;
        if (d2 <= r2) this.applyDamage(e);
      }
    } else {
      this.applyDamage(this.target);
    }
    this.destroy();
  }

  private applyDamage(e: Entity): void {
    const armor = (e as { armor?: string }).armor ?? (e.stats as { armor?: string }).armor ?? 'none';
    const mul = DAMAGE_MATRIX[this.weapon.weapon][armor as keyof typeof DAMAGE_MATRIX.bullet] ?? 1;
    e.takeDamage(this.weapon.damage * mul);
  }
}
