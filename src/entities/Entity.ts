import Phaser from 'phaser';
import type { ArmorType, WeaponSpec } from '../config/armor';

export type Faction = 'allies' | 'soviet' | 'neutral';

export const FACTION_COLORS: Record<Faction, number> = {
  allies: 0x3a7bd5,
  soviet: 0xd53a3a,
  neutral: 0xaaaaaa,
};

export type EntityKind = 'unit' | 'building';

export interface EntityStats {
  name: string;
  label: string;
  hp: number;
  sight: number;
  footprint: { w: number; h: number };
  armor: ArmorType;
  weapon?: WeaponSpec;
}

let nextId = 1;

export abstract class Entity extends Phaser.GameObjects.Container {
  readonly id: number;
  readonly kind: EntityKind;
  readonly faction: Faction;
  readonly stats: EntityStats;
  hp: number;
  /** 是否选中（视觉状态由 SelectionSystem 控制） */
  selected = false;
  /** 当前所在 tile（中心格） */
  tileX = 0;
  tileY = 0;
  /** 战斗状态（由 CombatSystem 维护） */
  attackTarget?: Entity;
  lastFiredAt = 0;
  /** 命令模式：guard 自动反击、hold 不主动、aggressive 追击 */
  commandMode: 'guard' | 'hold' | 'aggressive' = 'guard';

  protected bodyShape: Phaser.GameObjects.Graphics | Phaser.GameObjects.Container;
  protected nameText?: Phaser.GameObjects.Text;
  protected selectionRing: Phaser.GameObjects.Graphics;
  protected hpBar: Phaser.GameObjects.Graphics;
  protected groupNumberText?: Phaser.GameObjects.Text;
  protected damageFlash?: Phaser.GameObjects.Graphics;
  protected damageFlashTimer = 0;

  constructor(scene: Phaser.Scene, kind: EntityKind, faction: Faction, stats: EntityStats, x: number, y: number) {
    super(scene, x, y);
    this.id = nextId++;
    this.kind = kind;
    this.faction = faction;
    this.stats = stats;
    this.hp = stats.hp;

    this.bodyShape = this.createBody();
    this.selectionRing = scene.add.graphics();
    this.hpBar = scene.add.graphics();
    this.damageFlash = scene.add.graphics();
    this.groupNumberText = scene.add.text(0, 0, '', {
      fontSize: '12px',
      color: '#00ff00',
      fontStyle: 'bold',
      stroke: '#000000',
      strokeThickness: 3,
    });
    this.groupNumberText.setOrigin(0.5, 0.5);
    this.groupNumberText.setVisible(false);
    this.add([this.bodyShape, this.selectionRing, this.hpBar, this.damageFlash, this.groupNumberText]);

    this.refreshSelection();
    this.refreshHpBar();

    scene.add.existing(this as Phaser.GameObjects.Container);
    this.setDepth(kind === 'building' ? 10 : 20);
    this.updateTilePos();
  }

  protected abstract createBody(): Phaser.GameObjects.Graphics | Phaser.GameObjects.Container;

  setSelected(v: boolean): void {
    if (this.selected === v) return;
    this.selected = v;
    this.refreshSelection();
  }

  takeDamage(amount: number): void {
    this.hp = Math.max(0, this.hp - amount);
    this.refreshHpBar();
    // Trigger damage flash effect
    this.triggerDamageFlash();
    if (this.hp <= 0) this.onKilled();
  }

  heal(amount: number): void {
    if (amount <= 0 || this.hp <= 0) return;
    this.hp = Math.min(this.stats.hp, this.hp + amount);
    this.refreshHpBar();
  }

  protected onKilled(): void {
    EntityRegistry.instance.remove(this);
    this.destroy();
  }

  destroy(fromScene?: boolean): void {
    this.selectionRing?.destroy();
    this.hpBar?.destroy();
    super.destroy(fromScene);
  }

  /** 选中圈/HP 条朝向相机不变（不旋转），所以直接画在 container 内 */
  protected refreshSelection(): void {
    this.selectionRing.clear();
    if (!this.selected) return;
    const radius = this.selectRadius();
    this.selectionRing.lineStyle(2, 0x00ff00, 1);
    // 画 4 段弧（红警风格的方形选中角）
    const len = Math.min(8, radius * 0.5);
    const r = radius;
    this.selectionRing.beginPath();
    // 左上
    this.selectionRing.moveTo(-r, -r + len); this.selectionRing.lineTo(-r, -r); this.selectionRing.lineTo(-r + len, -r);
    this.selectionRing.moveTo(r, -r + len); this.selectionRing.lineTo(r, -r); this.selectionRing.lineTo(r - len, -r);
    this.selectionRing.moveTo(-r, r - len); this.selectionRing.lineTo(-r, r); this.selectionRing.lineTo(-r + len, r);
    this.selectionRing.moveTo(r, r - len); this.selectionRing.lineTo(r, r); this.selectionRing.lineTo(r - len, r);
    this.selectionRing.strokePath();
  }

  protected refreshHpBar(): void {
    this.hpBar.clear();
    if (!this.selected && this.hp === this.stats.hp) return; // 满血未选中不显示
    const r = this.selectRadius();
    const w = r * 2;
    const h = 3;
    const y = -r - 6;
    const pct = this.hp / this.stats.hp;
    this.hpBar.fillStyle(0x000000, 0.6);
    this.hpBar.fillRect(-r, y, w, h);
    let color = 0x33dd33;
    if (pct < 0.6) color = 0xddcc33;
    if (pct < 0.3) color = 0xdd3333;
    this.hpBar.fillStyle(color, 1);
    this.hpBar.fillRect(-r, y, w * pct, h);
  }

  triggerDamageFlash(): void {
    this.damageFlashTimer = 150; // 150ms flash duration
  }

  updateDamageFlash(time: number, delta: number): void {
    if (!this.damageFlash) return;
    if (this.damageFlashTimer <= 0) {
      this.damageFlash.clear();
      return;
    }
    this.damageFlashTimer -= delta;
    const intensity = Math.min(1, this.damageFlashTimer / 50);
    const alpha = intensity * 0.5;
    this.damageFlash.clear();
    this.damageFlash.fillStyle(0xff0000, alpha);
    const r = this.selectRadius();
    this.damageFlash.fillCircle(0, 0, r);
  }

  setGroupNumber(num: number | null): void {
    if (!this.groupNumberText) return;
    if (num === null) {
      this.groupNumberText.setVisible(false);
    } else {
      this.groupNumberText.setText(num.toString());
      this.groupNumberText.setVisible(true);
      // Position above the unit
      const r = this.selectRadius();
      this.groupNumberText.setPosition(0, -r - 12);
    }
  }

  protected selectRadius(): number {
    return (this.kind === 'building' ? Math.max(this.stats.footprint.w, this.stats.footprint.h) * 12 : 10) + 2;
  }

  protected updateTilePos(): void {
    this.tileX = Math.floor(this.x / 24);
    this.tileY = Math.floor(this.y / 24);
  }

  /** 子类移动后调用，更新 tile 索引 */
  syncTilePos(): void {
    const oldX = this.tileX;
    const oldY = this.tileY;
    this.updateTilePos();
    if (oldX !== this.tileX || oldY !== this.tileY) {
      EntityRegistry.instance.onTileChange(this, oldX, oldY);
    }
  }
}

/**
 * 全局实体注册表：按 ID/阵营/类型/tile 索引快速查询。
 * 单例足够小游戏使用，比依赖注入更省事。
 */
export class EntityRegistry {
  private static _instance?: EntityRegistry;
  static get instance(): EntityRegistry {
    if (!this._instance) this._instance = new EntityRegistry();
    return this._instance;
  }

  static reset(): void {
    this._instance = new EntityRegistry();
  }

  private byId = new Map<number, Entity>();
  private byTile = new Map<number, Set<Entity>>();

  private tileKey(x: number, y: number): number {
    return ((x & 0xffff) << 16) | (y & 0xffff);
  }

  add(e: Entity): void {
    this.byId.set(e.id, e);
    this.addToTile(e, e.tileX, e.tileY);
  }

  remove(e: Entity): void {
    this.byId.delete(e.id);
    this.removeFromTile(e, e.tileX, e.tileY);
  }

  private addToTile(e: Entity, x: number, y: number): void {
    const k = this.tileKey(x, y);
    let s = this.byTile.get(k);
    if (!s) {
      s = new Set();
      this.byTile.set(k, s);
    }
    s.add(e);
  }

  private removeFromTile(e: Entity, x: number, y: number): void {
    const k = this.tileKey(x, y);
    const s = this.byTile.get(k);
    if (!s) return;
    s.delete(e);
    if (s.size === 0) this.byTile.delete(k);
  }

  onTileChange(e: Entity, oldX: number, oldY: number): void {
    this.removeFromTile(e, oldX, oldY);
    this.addToTile(e, e.tileX, e.tileY);
  }

  all(): Entity[] {
    return [...this.byId.values()];
  }

  byFaction(faction: Faction): Entity[] {
    return this.all().filter((e) => e.faction === faction);
  }

  atTile(x: number, y: number): Entity[] {
    return [...(this.byTile.get(this.tileKey(x, y)) ?? [])];
  }

  /** 给定世界矩形，返回所有在内的单位（用于框选） */
  inRect(rect: Phaser.Geom.Rectangle): Entity[] {
    return this.all().filter((e) => Phaser.Geom.Rectangle.Contains(rect, e.x, e.y));
  }
}
