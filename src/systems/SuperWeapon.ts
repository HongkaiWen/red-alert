import Phaser from 'phaser';
import { Building } from '../entities/Building';
import { EntityRegistry, type Entity, type Faction } from '../entities/Entity';
import { BUILDING_DEFS, type BuildingDef } from '../config/buildings';
import { TILE_SIZE } from '../world/Map';
import { DAMAGE_MATRIX } from '../config/armor';

interface SwInstance {
  building: Building;
  def: BuildingDef;
  chargeMs: number;
  ready: boolean;
}

/**
 * 超级武器系统：自动跟踪所有 super 建筑、推进充能、提供激活接口。
 */
export class SuperWeaponSystem extends Phaser.Events.EventEmitter {
  readonly scene: Phaser.Scene;
  private instances = new Map<number, SwInstance>();
  /** 玩家阵营当前选中目标的预览模式 */
  private targetingFor?: SwInstance;
  private targetingGfx?: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    super();
    this.scene = scene;
  }

  /** 在建筑建成时由 GameScene 调用 */
  register(b: Building): void {
    const def = BUILDING_DEFS[b.stats.name];
    if (!def?.superChargeMs) return;
    this.instances.set(b.id, { building: b, def, chargeMs: 0, ready: false });
    this.emit('register', b);
  }

  tick(deltaMs: number): void {
    for (const [id, inst] of [...this.instances]) {
      if (!inst.building.active) {
        this.instances.delete(id);
        continue;
      }
      if (inst.ready) continue;
      inst.chargeMs += deltaMs;
      if (inst.chargeMs >= inst.def.superChargeMs!) {
        inst.ready = true;
        inst.chargeMs = inst.def.superChargeMs!;
        this.emit('ready', inst.building);
      }
    }
  }

  list(faction: Faction): SwInstance[] {
    return [...this.instances.values()].filter((i) => i.building.faction === faction);
  }

  /** 玩家点击 ready 卡片：进入选目标模式 */
  beginTargeting(buildingId: number): void {
    const inst = this.instances.get(buildingId);
    if (!inst || !inst.ready) return;
    this.cancelTargeting();
    this.targetingFor = inst;
    this.targetingGfx = this.scene.add.graphics().setDepth(2500);
    this.emit('targeting-begin', inst);
  }

  cancelTargeting(): void {
    if (!this.targetingFor) return;
    this.targetingFor = undefined;
    this.targetingGfx?.destroy();
    this.targetingGfx = undefined;
    this.emit('targeting-cancel');
  }

  isTargeting(): boolean {
    return !!this.targetingFor;
  }

  updatePreview(wx: number, wy: number): void {
    if (!this.targetingFor || !this.targetingGfx) return;
    const def = this.targetingFor.def;
    const g = this.targetingGfx;
    g.clear();
    const r = def.superKind === 'nuke' ? 80 : 100;
    g.lineStyle(2, 0xff5555, 1);
    g.strokeCircle(wx, wy, r);
    g.lineStyle(1, 0xff5555, 0.4);
    g.strokeCircle(wx, wy, r + 8);
  }

  fire(wx: number, wy: number): void {
    if (!this.targetingFor) return;
    const inst = this.targetingFor;
    this.cancelTargeting();
    inst.ready = false;
    inst.chargeMs = 0;
    const kind = inst.def.superKind!;
    const faction = inst.building.faction;
    if (kind === 'nuke') this.fireNuke(wx, wy, faction);
    else if (kind === 'lightning') this.fireLightning(wx, wy, faction);
    this.emit('fire', { kind, faction });
  }

  /** AI 调用：选定目标位置发射 */
  fireFor(buildingId: number, wx: number, wy: number): void {
    const inst = this.instances.get(buildingId);
    if (!inst || !inst.ready) return;
    inst.ready = false;
    inst.chargeMs = 0;
    const kind = inst.def.superKind!;
    const faction = inst.building.faction;
    if (kind === 'nuke') this.fireNuke(wx, wy, faction);
    else if (kind === 'lightning') this.fireLightning(wx, wy, faction);
    this.emit('fire', { kind, faction });
  }

  private fireNuke(wx: number, wy: number, attackerFaction: Faction): void {
    // 警告：屏幕飘红 + 倒计时
    const warning = this.scene.add.text(this.scene.scale.width / 2, 100, '⚠ 核弹来袭', {
      fontSize: '28px', color: '#ff3030', fontStyle: 'bold', backgroundColor: '#000000', padding: { x: 14, y: 6 },
    }).setOrigin(0.5).setScrollFactor(0).setDepth(3000);

    // 标记目标点（世界坐标）
    const marker = this.scene.add.graphics().setDepth(2500);
    marker.lineStyle(3, 0xff3030, 1);
    marker.strokeCircle(wx, wy, 80);

    this.scene.time.delayedCall(5000, () => {
      warning.destroy();
      marker.destroy();
      this.spawnExplosion(wx, wy, 80, 800, 'cannon', attackerFaction);
    });
  }

  private fireLightning(wx: number, wy: number, attackerFaction: Faction): void {
    const warning = this.scene.add.text(this.scene.scale.width / 2, 100, '⚡ 闪电风暴', {
      fontSize: '24px', color: '#99ddff', fontStyle: 'bold', backgroundColor: '#000000', padding: { x: 14, y: 6 },
    }).setOrigin(0.5).setScrollFactor(0).setDepth(3000);
    const marker = this.scene.add.graphics().setDepth(2500);
    marker.lineStyle(3, 0x99ddff, 1);
    marker.strokeCircle(wx, wy, 100);

    let strikes = 0;
    const maxStrikes = 16;
    const interval = this.scene.time.addEvent({
      delay: 400,
      repeat: maxStrikes - 1,
      callback: () => {
        const angle = Math.random() * Math.PI * 2;
        const dist = Math.random() * 100;
        const px = wx + Math.cos(angle) * dist;
        const py = wy + Math.sin(angle) * dist;
        // 击雷视觉
        const bolt = this.scene.add.graphics().setDepth(150);
        bolt.lineStyle(3, 0x99ddff, 1);
        bolt.lineBetween(px, py - 200, px, py);
        this.scene.time.delayedCall(120, () => bolt.destroy());
        this.spawnExplosion(px, py, 25, 150, 'tesla', attackerFaction);
        strikes++;
        if (strikes >= maxStrikes) {
          warning.destroy();
          marker.destroy();
          interval.remove();
        }
      },
    });
  }

  private spawnExplosion(wx: number, wy: number, radius: number, baseDmg: number, weapon: keyof typeof DAMAGE_MATRIX, attackerFaction: Faction): void {
    // 视觉：扩张圆 + 闪光
    const ring = this.scene.add.graphics().setDepth(150);
    ring.fillStyle(0xffaa33, 0.6);
    ring.fillCircle(wx, wy, radius);
    this.scene.tweens.add({
      targets: ring,
      alpha: 0,
      duration: 500,
      onComplete: () => ring.destroy(),
    });
    // 伤害
    for (const e of EntityRegistry.instance.all()) {
      if (e.faction === attackerFaction) continue;
      if (e.faction === 'neutral') continue;
      const d = Math.hypot(e.x - wx, e.y - wy);
      if (d > radius) continue;
      const falloff = 1 - d / radius;
      const armor = (e.stats.armor ?? 'none') as keyof typeof DAMAGE_MATRIX.bullet;
      const mul = DAMAGE_MATRIX[weapon][armor] ?? 1;
      e.takeDamage(baseDmg * mul * (0.5 + falloff * 0.5));
    }
  }
}

