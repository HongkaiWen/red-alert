import Phaser from 'phaser';
import { SCENE_KEYS } from './BootScene';
import type { MatchConfig } from './MenuScene';
import { GameMap, TILE_SIZE } from '../world/Map';
import { RTSCamera } from '../world/Camera';
import { FogOfWar } from '../world/Fog';
import { EntityRegistry, type Faction, type Entity } from '../entities/Entity';
import { Unit } from '../entities/Unit';
import { Harvester } from '../entities/Harvester';
import { Building } from '../entities/Building';
import { UNIT_DEFS, type UnitStats } from '../config/units';
import { BUILDING_DEFS, type BuildingDef } from '../config/buildings';
import { SelectionSystem } from '../systems/Selection';
import { Pathfinder, type TilePoint } from '../systems/Pathfinding';
import { PlayerState } from '../state/PlayerState';
import { ProductionQueue } from '../systems/Production';
import { BuildPlacement } from '../systems/BuildPlacement';
import { CombatSystem } from '../systems/Combat';
import { UnitProductionQueue } from '../systems/UnitProduction';
import { SuperWeaponSystem } from '../systems/SuperWeapon';
import { RepairSystem } from '../systems/Repair';
import { VoiceSystem } from '../systems/Voice';
import { SaveManager } from '../systems/SaveManager';
import { AIPlayer } from '../ai/AIPlayer';

export class GameScene extends Phaser.Scene {
  matchConfig!: MatchConfig;
  map!: GameMap;
  rtsCamera!: RTSCamera;
  selection!: SelectionSystem;
  pathfinder!: Pathfinder;

  playerState!: PlayerState;
  enemyState!: PlayerState;
  playerInfantryQ!: UnitProductionQueue;
  playerVehicleQ!: UnitProductionQueue;
  aiInfantryQ!: UnitProductionQueue;
  aiVehicleQ!: UnitProductionQueue;
  production!: ProductionQueue;
  placement!: BuildPlacement;
  combat!: CombatSystem;
  fog!: FogOfWar;
  superWeapon!: SuperWeaponSystem;
  repair!: RepairSystem;
  voice!: VoiceSystem;
  ai!: AIPlayer;
  private lastBaseAttackVoiceAt = 0;
  private lastBaseHpCheckAt = 0;
  private lastBaseTotalHp = 0;

  private moveMarker?: Phaser.GameObjects.Graphics;
  private moveMarkerExpire = 0;
  private gameOver = false;

  constructor() {
    super({ key: SCENE_KEYS.GAME });
  }

  init(data: MatchConfig): void {
    this.matchConfig = data;
  }

  create(): void {
    EntityRegistry.reset();
    this.gameOver = false;

    this.map = new GameMap({ width: 80, height: 80, seed: Date.now() & 0xffff });
    this.map.renderTo(this);
    this.pathfinder = new Pathfinder(this.map);

    const playerFaction = this.matchConfig.playerFaction;
    const enemyFaction: Faction = playerFaction === 'allies' ? 'soviet' : 'allies';

    this.playerState = new PlayerState(playerFaction, 5000);
    this.enemyState = new PlayerState(enemyFaction, 5000);

    this.production = new ProductionQueue(this.playerState);
    this.placement = new BuildPlacement(this, this.map, playerFaction);
    this.placement.onPlace = (def, tx, ty) => {
      const b = this.placeBuilding(playerFaction, def.name, tx, ty);
      if (b && BUILDING_DEFS[def.name].superChargeMs) this.superWeapon.register(b);
      this.production.consume();
      this.scene.get(SCENE_KEYS.UI).events.emit('power-update');
    };

    this.playerInfantryQ = new UnitProductionQueue('infantry', this.playerState);
    this.playerVehicleQ = new UnitProductionQueue('vehicle', this.playerState);
    this.aiInfantryQ = new UnitProductionQueue('infantry', this.enemyState);
    this.aiVehicleQ = new UnitProductionQueue('vehicle', this.enemyState);

    const playerStates = new Map<Faction, PlayerState>([
      [playerFaction, this.playerState],
      [enemyFaction, this.enemyState],
    ]);
    this.combat = new CombatSystem(this, playerStates);
    this.fog = new FogOfWar(this, this.map, playerFaction);
    this.superWeapon = new SuperWeaponSystem(this);
    this.repair = new RepairSystem(this, this.playerState);
    this.voice = new VoiceSystem(this, playerFaction);

    // 生产完成 / 超武就绪 → EVA
    this.production.on('ready', () => this.voice.playEva('build_complete'));
    this.superWeapon.on('ready', (b: Building) => {
      if (b.faction !== playerFaction) return;
      const kind = BUILDING_DEFS[b.stats.name].superKind;
      if (kind === 'nuke') this.voice.playEva('nuke_ready');
      else if (kind === 'lightning') this.voice.playEva('lightning_ready');
    });

    this.registry.set('map', this.map);
    this.registry.set('gameScene', this);
    this.registry.set('playerState', this.playerState);
    this.registry.set('production', this.production);
    this.registry.set('infantryQueue', this.playerInfantryQ);
    this.registry.set('vehicleQueue', this.playerVehicleQ);
    this.registry.set('placement', this.placement);
    this.registry.set('superWeapon', this.superWeapon);
    this.registry.set('fog', this.fog);

    this.rtsCamera = new RTSCamera(this);
    this.rtsCamera.setBounds(this.map.pixelWidth, this.map.pixelHeight);
    this.rtsCamera.centerOn(10 * TILE_SIZE, 10 * TILE_SIZE);
    // 主相机视口排除右侧 sidebar（200）和顶部资源栏（40）
    this.applyCameraViewport();
    this.scale.on('resize', () => this.applyCameraViewport());

    this.selection = new SelectionSystem(this, playerFaction);
    let prevSelIds = new Set<number>();
    this.selection.onChange = (sel) => {
      this.scene.get(SCENE_KEYS.UI).events.emit('selection-change', sel);
      // 有新加入的己方单位 → 触发"待命"语音（VoiceSystem 有冷却防刷屏）
      const grewWithUnit = sel.some((e) => e.kind === 'unit' && e.faction === playerFaction && !prevSelIds.has(e.id));
      if (grewWithUnit) this.voice.playUnit('select');
      prevSelIds = new Set(sel.map((e) => e.id));
    };
    this.selection.onCommand = (wx, wy, target, additive) => {
      if (this.placement.isActive()) return;
      if (this.superWeapon.isTargeting()) return;
      this.issueCommand(wx, wy, target, additive);
      // 攻击 vs 移动指令的语音区分
      if (target && target.faction !== playerFaction && target.faction !== 'neutral') {
        this.voice.playUnit('attack');
      } else {
        this.voice.playUnit('move');
      }
    };

    // 超武发射 → EVA
    this.superWeapon.on('fire', (e: { kind: 'nuke' | 'lightning'; faction: Faction }) => {
      if (e.faction !== playerFaction) return; // 只播自己发射时的语音（敌方核弹有屏幕警告）
      if (e.kind === 'nuke') this.voice.playEva('nuke_launch');
      else if (e.kind === 'lightning') this.voice.playEva('lightning_launch');
    });

    // 超武目标输入（左键确认；右键/ESC 取消）
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.superWeapon.isTargeting()) return;
      const world = this.cameras.main.getWorldPoint(p.x, p.y);
      this.superWeapon.updatePreview(world.x, world.y);
    });
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (!this.superWeapon.isTargeting()) return;
      const w = this.scale.width;
      if (p.x > w - 200 || p.y < 40) return;
      if (p.rightButtonDown()) {
        this.superWeapon.cancelTargeting();
        return;
      }
      if (!p.leftButtonDown()) return;
      const world = this.cameras.main.getWorldPoint(p.x, p.y);
      this.superWeapon.fire(world.x, world.y);
    });

    this.moveMarker = this.add.graphics().setDepth(900);

    this.setupDebugGrid();
    this.spawnStartingForces(playerFaction, enemyFaction);

    // 初始化 AI
    this.ai = new AIPlayer({
      faction: enemyFaction,
      difficulty: this.matchConfig.difficulty,
      state: this.enemyState,
      infantryQueue: this.aiInfantryQ,
      vehicleQueue: this.aiVehicleQ,
      map: this.map,
      pathfinder: this.pathfinder,
      placeBuilding: (f, name, tx, ty) => {
        const b = this.placeBuilding(f, name, tx, ty);
        if (b && BUILDING_DEFS[name].superChargeMs) this.superWeapon.register(b);
        return b;
      },
    });

    this.input.keyboard?.on('keydown-ESC', () => {
      if (this.placement.isActive()) { this.placement.cancel(); return; }
      if (this.superWeapon.isTargeting()) { this.superWeapon.cancelTargeting(); return; }
      this.scene.stop(SCENE_KEYS.UI);
      this.scene.start(SCENE_KEYS.MENU);
    });

    // F：对选中的己方建筑（未满血）切换维修状态
    this.input.keyboard?.on('keydown-F', () => this.toggleRepairOnSelection());

    // M：静音切换
    this.input.keyboard?.on('keydown-M', () => {
      const muted = this.voice.toggleMuted();
      this.scene.get(SCENE_KEYS.UI).events.emit('voice-muted', muted);
    });

    // Ctrl+S：保存游戏
    const sKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.S);
    const ctrlKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.CTRL);
    sKey?.on('down', () => {
      if (!ctrlKey?.isDown) return;
      const result = SaveManager.saveGame(this);
      const uiScene = this.scene.get(SCENE_KEYS.UI);
      if (result.success) {
        this.events.emit('toast', '游戏已保存');
      } else {
        this.events.emit('toast', result.message || '保存失败');
      }
    });

    this.events.emit('map-ready');
    this.playerState.emit('credits-change', this.playerState.getCredits());
  }

  private applyCameraViewport(): void {
    const SIDEBAR_W = 200;
    const TOP_BAR_H = 40;
    const w = Math.max(100, this.scale.width - SIDEBAR_W);
    const h = Math.max(100, this.scale.height - TOP_BAR_H);
    this.cameras.main.setViewport(0, TOP_BAR_H, w, h);
  }

  // ---------- 玩家命令 ----------
  beginPlacement(def: BuildingDef): void { this.placement.begin(def); }
  startProduction(name: string): { ok: boolean; reason?: string } { return this.production.startBuild(name); }
  startUnitProduction(name: string, category: 'infantry' | 'vehicle'): { ok: boolean; reason?: string } {
    const q = category === 'infantry' ? this.playerInfantryQ : this.playerVehicleQ;
    return q.enqueue(name);
  }
  activateSuperWeapon(buildingId: number): void { this.superWeapon.beginTargeting(buildingId); }

  // ---------- 命令处理 ----------
  private issueCommand(wx: number, wy: number, target: Entity | null, _additive: boolean): void {
    const units = [...this.selection.selected].filter((e): e is Unit => e.kind === 'unit') as Unit[];
    if (units.length === 0) return;

    // 攻击目标：右键敌方
    if (target && target.faction !== this.matchConfig.playerFaction && target.faction !== 'neutral') {
      for (const u of units) {
        u.attackTarget = target;
        u.commandMode = 'aggressive';
        // 工程师：走入目标建筑后捕获
        if (u.unitStats.archetype === 'engineer' && target.kind === 'building') {
          u.captureTarget = target as Building;
          const path = this.pathfinder.findPath(u.tileX, u.tileY, target.tileX, target.tileY);
          if (path) u.setPath(path);
          continue;
        }
        // 普通单位：走到射程内
        if (!u.unitStats.weapon) continue;
        const w = u.unitStats.weapon;
        const inRange = Math.hypot(target.x - u.x, target.y - u.y) <= w.range;
        if (!inRange) {
          const path = this.pathfinder.findPath(u.tileX, u.tileY, target.tileX, target.tileY);
          if (path) u.setPath(path);
        }
      }
      this.showMoveMarker(wx, wy, true);
      return;
    }

    // 普通移动：清攻击目标，分配编队
    for (const u of units) {
      u.attackTarget = undefined;
      u.commandMode = 'guard';
      u.captureTarget = undefined;
    }
    const goalTile = this.map.worldToTile(wx, wy);
    if (units.length === 1) {
      const u = units[0];
      const path = this.pathfinder.findPath(u.tileX, u.tileY, goalTile.x, goalTile.y);
      if (path) u.setPath(path);
      this.showMoveMarker(wx, wy, path !== null);
      return;
    }
    const slots = this.pathfinder.computeFormation(goalTile.x, goalTile.y, units.length);
    const passable = slots.filter((s) => this.map.isPassable(s.x, s.y));
    const assigned = new Set<number>();
    let anyPath = false;
    for (const u of units) {
      let best = -1, bestD = Infinity;
      for (let i = 0; i < passable.length; i++) {
        if (assigned.has(i)) continue;
        const d = Math.hypot(passable[i].x - u.tileX, passable[i].y - u.tileY);
        if (d < bestD) { bestD = d; best = i; }
      }
      const slot: TilePoint = best >= 0 ? passable[best] : goalTile;
      if (best >= 0) assigned.add(best);
      const path = this.pathfinder.findPath(u.tileX, u.tileY, slot.x, slot.y);
      if (path) { u.setPath(path); anyPath = true; }
    }
    this.showMoveMarker(wx, wy, anyPath);
  }

  private showMoveMarker(wx: number, wy: number, ok: boolean): void {
    if (!this.moveMarker) return;
    this.moveMarker.clear();
    this.moveMarker.lineStyle(2, ok ? 0x33ff66 : 0xff5555, 1);
    this.moveMarker.strokeCircle(wx, wy, 14);
    this.moveMarker.strokeCircle(wx, wy, 7);
    this.moveMarkerExpire = this.time.now + 500;
  }

  // ---------- 起始放兵 ----------
  private spawnStartingForces(player: Faction, enemy: Faction): void {
    this.placeBuilding(player, 'construction_yard', 7, 7);
    this.placeBuilding(player, 'power_plant', 11, 7);
    this.placeBuilding(player, 'refinery', 7, 11);
    this.placeBuilding(player, 'barracks', 11, 10);

    const pInf = player === 'allies' ? 'gi' : 'conscript';
    const pHar = player === 'allies' ? 'harvester_allies' : 'harvester_soviet';
    const pTank = player === 'allies' ? 'grizzly' : 'rhino';
    for (let i = 0; i < 3; i++) this.placeUnit(player, pInf, 14 + i, 11);
    this.placeHarvester(player, pHar, 11, 14);
    this.placeUnit(player, pTank, 14, 14);

    const ex = this.map.width - 10;
    const ey = this.map.height - 10;
    this.placeBuilding(enemy, 'construction_yard', ex, ey);
    this.placeBuilding(enemy, 'power_plant', ex + 4, ey);
    this.placeBuilding(enemy, 'refinery', ex, ey + 4);
    this.placeBuilding(enemy, 'barracks', ex + 4, ey + 4);
    const eInf = enemy === 'allies' ? 'gi' : 'conscript';
    const eHar = enemy === 'allies' ? 'harvester_allies' : 'harvester_soviet';
    const eTank = enemy === 'allies' ? 'grizzly' : 'rhino';
    for (let i = 0; i < 3; i++) this.placeUnit(enemy, eInf, ex + i, ey + 7);
    this.placeHarvester(enemy, eHar, ex + 3, ey + 7);
    this.placeUnit(enemy, eTank, ex + 4, ey + 7);
  }

  // ---------- 工厂方法 ----------
  placeUnit(faction: Faction, defName: string, tileX: number, tileY: number): Unit | null {
    const def = UNIT_DEFS[defName];
    if (!def) return null;
    const { x, y } = this.map.tileToWorld(tileX, tileY);
    return new Unit(this, faction, def, x, y);
  }

  placeHarvester(faction: Faction, defName: string, tileX: number, tileY: number): Harvester | null {
    const def = UNIT_DEFS[defName];
    if (!def) return null;
    const { x, y } = this.map.tileToWorld(tileX, tileY);
    const state = faction === this.matchConfig.playerFaction ? this.playerState : this.enemyState;
    return new Harvester(this, faction, def, x, y, { map: this.map, pathfinder: this.pathfinder, playerState: state });
  }

  placeBuilding(faction: Faction, defName: string, tileX: number, tileY: number): Building | null {
    const def = BUILDING_DEFS[defName];
    if (!def) return null;
    const b = new Building(this, faction, def, tileX, tileY);
    this.map.occupyBuilding(tileX, tileY, def.footprint.w, def.footprint.h, b.id);
    return b;
  }

  // 单位生产完成 → 在指定建筑旁边出兵
  private spawnProducedUnit(faction: Faction, def: UnitStats): void {
    // 找一个生产建筑
    const producer = EntityRegistry.instance.byFaction(faction).find(
      (e) => e.kind === 'building' && e.stats.name === def.producedBy,
    ) as Building | undefined;
    if (!producer) return;
    const fp = producer.buildingStats.footprint;
    const baseTx = producer.tileX + Math.floor(fp.w / 2);
    const baseTy = producer.tileY + fp.h; // 建筑下方一格
    // 找邻近可通行格子
    const passable = this.pathfinder.findNearestPassable(baseTx, baseTy, 4);
    const tx = passable?.x ?? baseTx;
    const ty = passable?.y ?? baseTy;
    if (def.archetype === 'harvester') {
      this.placeHarvester(faction, def.name, tx, ty);
    } else {
      this.placeUnit(faction, def.name, tx, ty);
    }
    if (faction === this.matchConfig.playerFaction) this.voice.playEva('unit_ready');
  }

  // ---------- 调试 ----------
  private setupDebugGrid(): void {
    let gridGfx: Phaser.GameObjects.Graphics | undefined;
    this.input.keyboard?.on('keydown-G', () => {
      if (gridGfx) { gridGfx.destroy(); gridGfx = undefined; return; }
      gridGfx = this.add.graphics().setDepth(1000);
      gridGfx.lineStyle(1, 0xffffff, 0.08);
      for (let x = 0; x <= this.map.width; x++) gridGfx.lineBetween(x * TILE_SIZE, 0, x * TILE_SIZE, this.map.pixelHeight);
      for (let y = 0; y <= this.map.height; y++) gridGfx.lineBetween(0, y * TILE_SIZE, this.map.pixelWidth, y * TILE_SIZE);
    });
  }

  // ---------- 主循环 ----------
  update(time: number, delta: number): void {
    if (this.gameOver) return;

    this.rtsCamera.update(time, delta);
    this.production.tick(delta);

    // 推进单位生产队列
    const inf1 = this.playerInfantryQ.tick(delta);
    if (inf1) this.spawnProducedUnit(this.matchConfig.playerFaction, inf1);
    const veh1 = this.playerVehicleQ.tick(delta);
    if (veh1) this.spawnProducedUnit(this.matchConfig.playerFaction, veh1);
    const enemyFaction: Faction = this.matchConfig.playerFaction === 'allies' ? 'soviet' : 'allies';
    const inf2 = this.aiInfantryQ.tick(delta);
    if (inf2) this.spawnProducedUnit(enemyFaction, inf2);
    const veh2 = this.aiVehicleQ.tick(delta);
    if (veh2) this.spawnProducedUnit(enemyFaction, veh2);

    // 单位 tick
    for (const e of EntityRegistry.instance.all()) {
      if (e.kind === 'unit') (e as Unit).tick(delta);
      // 更新受伤闪烁效果
      (e as any).updateDamageFlash?.(time, delta);
      // 更新建造进度
      if (e.kind === 'building') (e as Building).updateConstruction(delta);
    }
    this.applyUnitRepulsion(delta);

    // 战斗
    this.combat.tick(delta, time);

    // 工程师捕获
    this.handleEngineerCapture();

    // 迷雾
    this.fog.update(delta);

    // 超武
    this.superWeapon.tick(delta);
    this.maybeAIUseSuperWeapon();

    // 维修
    this.repair.tick(delta);

    // 基地受袭检测（每秒一次比对玩家建筑总 HP）
    if (time - this.lastBaseHpCheckAt > 1000) {
      this.lastBaseHpCheckAt = time;
      let total = 0;
      for (const e of EntityRegistry.instance.byFaction(this.matchConfig.playerFaction)) {
        if (e.kind === 'building') total += e.hp;
      }
      // 第一次只记录基线；之后只在掉血且超过冷却时播报
      if (this.lastBaseTotalHp > 0 && total < this.lastBaseTotalHp - 20 && time - this.lastBaseAttackVoiceAt > 8000) {
        this.lastBaseAttackVoiceAt = time;
        this.voice.playEva('base_attack');
      }
      this.lastBaseTotalHp = total;
    }

    // AI
    this.ai.tick(delta);

    // 移动标记
    if (this.moveMarker && this.time.now > this.moveMarkerExpire) this.moveMarker.clear();

    // 胜负
    this.checkVictory();
  }

  private handleEngineerCapture(): void {
    for (const e of EntityRegistry.instance.all()) {
      if (e.kind !== 'unit') continue;
      const u = e as Unit;
      if (u.unitStats.archetype !== 'engineer') continue;
      if (!u.captureTarget) continue;
      if (!u.captureTarget.active) { u.captureTarget = undefined; continue; }
      const d = Phaser.Math.Distance.Between(u.x, u.y, u.captureTarget.x, u.captureTarget.y);
      if (d < 24) {
        // 捕获：建筑换边
        const b = u.captureTarget;
        EntityRegistry.instance.remove(b);
        (b as unknown as { faction: Faction }).faction = u.faction;
        EntityRegistry.instance.add(b);
        b.setVisible(true);
        b.hp = b.stats.hp; // 修血
        u.takeDamage(u.hp + 1); // 工程师自毁
        u.captureTarget = undefined;
      }
    }
  }

  private maybeAIUseSuperWeapon(): void {
    const enemyFaction: Faction = this.matchConfig.playerFaction === 'allies' ? 'soviet' : 'allies';
    const list = this.superWeapon.list(enemyFaction).filter((i) => i.ready);
    if (list.length === 0) return;
    // 选玩家建筑最密集的点
    const buildings = EntityRegistry.instance.byFaction(this.matchConfig.playerFaction).filter((e) => e.kind === 'building');
    if (buildings.length === 0) return;
    // 简单：随机一个玩家建筑
    const target = buildings[Math.floor(Math.random() * buildings.length)];
    for (const inst of list) {
      this.superWeapon.fireFor(inst.building.id, target.x, target.y);
    }
  }

  private checkVictory(): void {
    if (this.gameOver) return;
    const playerYards = EntityRegistry.instance.byFaction(this.matchConfig.playerFaction)
      .filter((e) => e.kind === 'building' && e.stats.name === 'construction_yard').length;
    const enemyFaction: Faction = this.matchConfig.playerFaction === 'allies' ? 'soviet' : 'allies';
    const enemyYards = EntityRegistry.instance.byFaction(enemyFaction)
      .filter((e) => e.kind === 'building' && e.stats.name === 'construction_yard').length;
    if (playerYards === 0) { this.endGame(false); return; }
    if (enemyYards === 0) { this.endGame(true); return; }
  }

  private endGame(win: boolean): void {
    this.gameOver = true;
    this.events.emit('game-end', win);
    this.voice.playEva(win ? 'victory' : 'defeat');
  }

  private applyUnitRepulsion(deltaMs: number): void {
    const units = EntityRegistry.instance.all().filter((e): e is Unit => e.kind === 'unit') as Unit[];
    const dt = deltaMs / 1000;
    const minDist = 14;
    for (let i = 0; i < units.length; i++) {
      const a = units[i];
      for (let j = i + 1; j < units.length; j++) {
        const b = units[j];
        const aMoving = a.hasPath();
        const bMoving = b.hasPath();
        // 两个都静止：不互推，免得在矿点/卸货点附近无限震荡
        if (!aMoving && !bMoving) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 0.01 || d2 > minDist * minDist) continue;
        const d = Math.sqrt(d2);
        const overlap = minDist - d;
        const push = overlap * 30 * dt;
        const nx = dx / d;
        const ny = dy / d;
        // 静止的一方不动，全由移动的一方让位
        let aShare = 0.5;
        let bShare = 0.5;
        if (aMoving && !bMoving) { aShare = 1; bShare = 0; }
        else if (!aMoving && bMoving) { aShare = 0; bShare = 1; }
        a.x -= nx * push * aShare;
        a.y -= ny * push * aShare;
        b.x += nx * push * bShare;
        b.y += ny * push * bShare;
        if (aShare !== 0) a.syncTilePos();
        if (bShare !== 0) b.syncTilePos();
      }
    }
  }

  private toggleRepairOnSelection(): void {
    const buildings = [...this.selection.selected].filter(
      (e): e is Building => e.kind === 'building' && e.faction === this.matchConfig.playerFaction,
    );
    if (buildings.length === 0) return;
    // 整体策略：如果有任一未在维修的受损建筑，则全部开启维修；否则全部关闭
    const anyToStart = buildings.some((b) => b.hp < b.stats.hp && !this.repair.isRepairing(b));
    for (const b of buildings) {
      const isRep = this.repair.isRepairing(b);
      if (anyToStart && !isRep && b.hp < b.stats.hp) this.repair.toggle(b);
      else if (!anyToStart && isRep) this.repair.toggle(b);
    }
  }
}
