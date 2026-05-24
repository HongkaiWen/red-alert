import Phaser from 'phaser';
import { FACTION_COLORS, type Faction } from '../entities/Entity';
import { TILE_SIZE } from '../world/Map';

/**
 * 程序化图标：每个单位/建筑用纯几何形状绘制可辨识图标。
 * 全部画到一个 Graphics 对象中，统一旋转/缩放/添加到 Container。
 *
 * 坐标系：以图标中心 (0, 0) 为原点。
 */

// ---------- 单位 ----------
export function drawUnitIcon(g: Phaser.GameObjects.Graphics, defName: string, faction: Faction): void {
  g.clear();
  const factionColor = FACTION_COLORS[faction];
  switch (defName) {
    case 'gi':
      drawGI(g, factionColor); break;
    case 'rocketeer':
      drawRocketeer(g, factionColor); break;
    case 'engineer_a':
    case 'engineer_s':
      drawEngineer(g, factionColor); break;
    case 'conscript':
      drawConscript(g, factionColor); break;
    case 'flak_trooper':
      drawFlakTrooper(g, factionColor); break;
    case 'tesla_trooper':
      drawTeslaTrooper(g, factionColor); break;
    case 'grizzly':
      drawGrizzly(g, factionColor); break;
    case 'rhino':
      drawRhino(g, factionColor); break;
    case 'harvester_allies':
    case 'harvester_soviet':
      drawHarvester(g, factionColor); break;
    default:
      drawFallbackInfantry(g, factionColor);
  }
}

// ---------- 建筑 ----------
export function drawBuildingIcon(
  g: Phaser.GameObjects.Graphics,
  defName: string,
  footprintW: number,
  footprintH: number,
  faction: Faction,
): void {
  g.clear();
  const w = footprintW * TILE_SIZE - 2;
  const h = footprintH * TILE_SIZE - 2;
  const factionColor = FACTION_COLORS[faction];
  // 通用底座
  g.fillStyle(0x1a1a22, 1);
  g.fillRect(-w / 2, -h / 2, w, h);
  g.lineStyle(2, factionColor, 1);
  g.strokeRect(-w / 2, -h / 2, w, h);

  switch (defName) {
    case 'construction_yard': drawConstructionYard(g, w, h, factionColor); break;
    case 'power_plant': drawPowerPlant(g, w, h, factionColor); break;
    case 'refinery': drawRefinery(g, w, h, factionColor); break;
    case 'barracks': drawBarracks(g, w, h, factionColor); break;
    case 'war_factory': drawWarFactory(g, w, h, factionColor); break;
    case 'radar': drawRadar(g, w, h, factionColor); break;
    case 'pillbox': drawPillbox(g, w, h, factionColor); break;
    case 'patriot': drawPatriot(g, w, h, factionColor); break;
    case 'sentry_gun': drawSentryGun(g, w, h, factionColor); break;
    case 'flak_cannon': drawFlakCannon(g, w, h, factionColor); break;
    case 'tesla_coil': drawTeslaCoil(g, w, h, factionColor); break;
    case 'nuclear_silo': drawNuclearSilo(g, w, h, factionColor); break;
    case 'chronosphere': drawChronosphere(g, w, h, factionColor); break;
    default:
      drawBuildingLabel(g, defName.charAt(0).toUpperCase(), w, h);
  }
}

// ====================================================================
// 单位绘制实现
// ====================================================================

// 通用步兵头像：身体 + 头
function infantryBase(g: Phaser.GameObjects.Graphics, color: number, skinColor = 0xeec88f, bodyColor = 0x554433): void {
  // 身体（方块）
  g.fillStyle(bodyColor, 1);
  g.fillRect(-3, -1, 6, 6);
  // 阵营色肩章
  g.fillStyle(color, 1);
  g.fillRect(-4, 0, 8, 2);
  // 头（圆）
  g.fillStyle(skinColor, 1);
  g.fillCircle(0, -4, 2.5);
}

function drawGI(g: Phaser.GameObjects.Graphics, color: number): void {
  infantryBase(g, color);
  // 头盔（橄榄绿）
  g.fillStyle(0x556644, 1);
  g.fillRect(-3, -6, 6, 2);
  // 步枪
  g.fillStyle(0x222222, 1);
  g.fillRect(3, -1, 4, 1);
}

function drawRocketeer(g: Phaser.GameObjects.Graphics, color: number): void {
  infantryBase(g, color);
  // 火箭筒（粗管）
  g.fillStyle(0x444444, 1);
  g.fillRect(2, -3, 6, 2);
  g.fillStyle(0xff5555, 1);
  g.fillRect(7, -3, 2, 2); // 弹头红
}

function drawEngineer(g: Phaser.GameObjects.Graphics, color: number): void {
  // 黄色工程师
  infantryBase(g, color, 0xeec88f, 0xddaa22);
  // 扳手符号（+）
  g.lineStyle(1.5, 0x222222, 1);
  g.lineBetween(-2, 2, 2, 2);
  g.lineBetween(0, 0, 0, 4);
}

function drawConscript(g: Phaser.GameObjects.Graphics, color: number): void {
  infantryBase(g, color, 0xeec88f, 0x6a4848);
  // 红星
  g.fillStyle(0xff4444, 1);
  g.fillCircle(0, -4, 1.5);
  // 步枪
  g.fillStyle(0x222222, 1);
  g.fillRect(3, -1, 4, 1);
}

function drawFlakTrooper(g: Phaser.GameObjects.Graphics, color: number): void {
  infantryBase(g, color, 0xeec88f, 0x556644);
  // 防空炮（朝上）
  g.fillStyle(0x444444, 1);
  g.fillRect(-1, -8, 2, 5);
  g.fillRect(-2, -8, 4, 1);
}

function drawTeslaTrooper(g: Phaser.GameObjects.Graphics, color: number): void {
  infantryBase(g, color, 0xeec88f, 0x335577);
  // 闪电符号
  g.lineStyle(1.5, 0x99ddff, 1);
  g.lineBetween(2, -3, 5, 0);
  g.lineBetween(5, 0, 3, 1);
  g.lineBetween(3, 1, 6, 4);
}

function drawFallbackInfantry(g: Phaser.GameObjects.Graphics, color: number): void {
  infantryBase(g, color);
}

// ----- 载具 -----
function tankBase(g: Phaser.GameObjects.Graphics, color: number, bodyColor: number, w: number, h: number): void {
  // 履带（两条黑条）
  g.fillStyle(0x111111, 1);
  g.fillRect(-w / 2, -h / 2, w, 2);
  g.fillRect(-w / 2, h / 2 - 2, w, 2);
  // 车身
  g.fillStyle(bodyColor, 1);
  g.fillRect(-w / 2 + 1, -h / 2 + 2, w - 2, h - 4);
  // 阵营色边
  g.lineStyle(1, color, 1);
  g.strokeRect(-w / 2 + 1, -h / 2 + 2, w - 2, h - 4);
}

function drawGrizzly(g: Phaser.GameObjects.Graphics, color: number): void {
  tankBase(g, color, 0x4a5a3a, 18, 16);
  // 炮塔
  g.fillStyle(0x607048, 1);
  g.fillRect(-4, -3, 8, 6);
  // 主炮
  g.fillStyle(0x222222, 1);
  g.fillRect(4, -1, 8, 2);
}

function drawRhino(g: Phaser.GameObjects.Graphics, color: number): void {
  tankBase(g, color, 0x6a4040, 20, 18);
  // 炮塔（更大）
  g.fillStyle(0x8a5050, 1);
  g.fillRect(-5, -4, 10, 8);
  // 主炮（粗管）
  g.fillStyle(0x222222, 1);
  g.fillRect(5, -1.5, 10, 3);
}

function drawHarvester(g: Phaser.GameObjects.Graphics, color: number): void {
  // 履带
  g.fillStyle(0x111111, 1);
  g.fillRect(-10, -8, 20, 2);
  g.fillRect(-10, 6, 20, 2);
  // 货箱
  g.fillStyle(0xb8a050, 1);
  g.fillRect(-8, -6, 16, 12);
  g.lineStyle(1, color, 1);
  g.strokeRect(-8, -6, 16, 12);
  // 横条纹（货箱质感）
  g.lineStyle(1, 0x806030, 1);
  g.lineBetween(-7, -2, 7, -2);
  g.lineBetween(-7, 2, 7, 2);
  // 前部铲斗
  g.fillStyle(0x444444, 1);
  g.fillRect(8, -3, 3, 6);
}

// ====================================================================
// 建筑绘制实现
// ====================================================================

function drawConstructionYard(g: Phaser.GameObjects.Graphics, w: number, h: number, color: number): void {
  // 巨型工厂状：屋顶 + 大门
  g.fillStyle(0x3a3a44, 1);
  g.fillRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8);
  // 大门
  g.fillStyle(0x222228, 1);
  g.fillRect(-6, h / 2 - 14, 12, 10);
  // 阵营旗
  g.fillStyle(color, 1);
  g.fillRect(-2, -h / 2 + 4, 4, 8);
  // 顶部铆钉
  g.fillStyle(0xaaaaaa, 1);
  for (let dx = -10; dx <= 10; dx += 5) g.fillCircle(dx, -h / 2 + 6, 1);
  drawBuildingLabel(g, '建', w, h);
}

function drawPowerPlant(g: Phaser.GameObjects.Graphics, w: number, h: number, _color: number): void {
  // 矩形底座 + 烟囱
  g.fillStyle(0x404048, 1);
  g.fillRect(-w / 2 + 3, -h / 2 + 8, w - 6, h - 12);
  // 高烟囱（左右两个）
  g.fillStyle(0x303038, 1);
  g.fillRect(-w / 2 + 4, -h / 2 + 2, 5, 12);
  g.fillRect(w / 2 - 9, -h / 2 + 2, 5, 12);
  // 闪电符号
  g.lineStyle(2, 0xffe066, 1);
  g.beginPath();
  g.moveTo(-2, h / 2 - 12);
  g.lineTo(2, h / 2 - 6);
  g.lineTo(-1, h / 2 - 5);
  g.lineTo(3, h / 2 - 1);
  g.strokePath();
  void _color;
}

function drawRefinery(g: Phaser.GameObjects.Graphics, w: number, h: number, _color: number): void {
  // 主体
  g.fillStyle(0x504030, 1);
  g.fillRect(-w / 2 + 4, -h / 2 + 6, w - 8, h - 10);
  // 仓储罐（圆）
  g.fillStyle(0x807060, 1);
  g.fillCircle(-w / 4, h / 4, 8);
  g.fillCircle(w / 4, h / 4, 8);
  // 矿石堆（亮黄）
  g.fillStyle(0xffd866, 1);
  g.fillCircle(0, -h / 4, 5);
  g.fillCircle(-5, -h / 4 + 2, 3);
  g.fillCircle(5, -h / 4 + 2, 3);
  void _color;
}

function drawBarracks(g: Phaser.GameObjects.Graphics, w: number, h: number, color: number): void {
  // 营房主体
  g.fillStyle(0x556644, 1);
  g.fillRect(-w / 2 + 3, -h / 2 + 6, w - 6, h - 9);
  // 屋顶斜线
  g.fillStyle(0x445533, 1);
  g.fillTriangle(-w / 2 + 3, -h / 2 + 6, w / 2 - 3, -h / 2 + 6, 0, -h / 2 + 1);
  // 门
  g.fillStyle(0x222222, 1);
  g.fillRect(-3, h / 2 - 9, 6, 6);
  // 阵营旗
  g.fillStyle(color, 1);
  g.fillRect(-1, -h / 2 + 1, 2, 3);
}

function drawWarFactory(g: Phaser.GameObjects.Graphics, w: number, h: number, _color: number): void {
  // 大型车间
  g.fillStyle(0x4a4a55, 1);
  g.fillRect(-w / 2 + 4, -h / 2 + 5, w - 8, h - 10);
  // 卷帘门
  g.fillStyle(0x222226, 1);
  g.fillRect(-w / 2 + 6, h / 2 - 14, w - 12, 12);
  // 卷帘横线
  g.lineStyle(1, 0x444450, 1);
  for (let dy = h / 2 - 12; dy < h / 2 - 4; dy += 2) {
    g.lineBetween(-w / 2 + 6, dy, w / 2 - 6, dy);
  }
  // 顶部"WF"或坦克剪影
  g.fillStyle(0x333333, 1);
  g.fillRect(-6, -h / 2 + 8, 12, 4);
  g.fillRect(-2, -h / 2 + 6, 4, 2);
  void _color;
}

function drawRadar(g: Phaser.GameObjects.Graphics, w: number, h: number, color: number): void {
  // 塔基
  g.fillStyle(0x444450, 1);
  g.fillRect(-w / 4, -h / 4, w / 2, h - 4);
  // 天线碟（圆扇）
  g.fillStyle(0xaaaaaa, 1);
  g.fillCircle(0, -h / 4 + 2, 8);
  g.fillStyle(0x444444, 1);
  g.fillCircle(0, -h / 4 + 2, 5);
  // 阵营色扫描线
  g.lineStyle(2, color, 1);
  g.lineBetween(0, -h / 4 + 2, 8, -h / 2);
}

function drawPillbox(g: Phaser.GameObjects.Graphics, w: number, h: number, _color: number): void {
  // 圆形碉堡
  g.fillStyle(0x666666, 1);
  g.fillCircle(0, 0, Math.min(w, h) / 2 - 2);
  g.fillStyle(0x222222, 1);
  // 射击口
  g.fillRect(-Math.min(w, h) / 2 + 1, -2, Math.min(w, h) - 2, 4);
  void _color;
}

function drawPatriot(g: Phaser.GameObjects.Graphics, w: number, h: number, _color: number): void {
  // 发射器底座
  g.fillStyle(0x4a4a55, 1);
  g.fillRect(-w / 2 + 3, h / 2 - 8, w - 6, 5);
  // 火箭（朝上）
  g.fillStyle(0xcccccc, 1);
  g.fillRect(-2, -h / 2 + 4, 4, h - 12);
  g.fillStyle(0xff5555, 1);
  g.fillTriangle(-3, -h / 2 + 4, 3, -h / 2 + 4, 0, -h / 2);
  void _color;
}

function drawSentryGun(g: Phaser.GameObjects.Graphics, w: number, h: number, color: number): void {
  drawPillbox(g, w, h, color);
  // 双管机枪
  g.fillStyle(0x111111, 1);
  g.fillRect(0, -2, w / 2, 1.5);
  g.fillRect(0, 0.5, w / 2, 1.5);
}

function drawFlakCannon(g: Phaser.GameObjects.Graphics, w: number, h: number, _color: number): void {
  // 基座
  g.fillStyle(0x4a5a4a, 1);
  g.fillRect(-w / 2 + 2, h / 4, w - 4, h / 4);
  // 双管炮（朝上）
  g.fillStyle(0x222222, 1);
  g.fillRect(-4, -h / 2 + 2, 2, h / 2 + 2);
  g.fillRect(2, -h / 2 + 2, 2, h / 2 + 2);
  void _color;
}

function drawTeslaCoil(g: Phaser.GameObjects.Graphics, w: number, h: number, _color: number): void {
  // 塔身
  g.fillStyle(0x4a4a5a, 1);
  g.fillRect(-3, -h / 2 + 4, 6, h - 6);
  // 顶部线圈球
  g.fillStyle(0x99ddff, 1);
  g.fillCircle(0, -h / 2 + 4, 4);
  // 电光线
  g.lineStyle(1, 0x99ddff, 0.8);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    g.lineBetween(0, -h / 2 + 4, Math.cos(a) * 6, -h / 2 + 4 + Math.sin(a) * 6);
  }
  void _color;
}

function drawNuclearSilo(g: Phaser.GameObjects.Graphics, w: number, h: number, _color: number): void {
  // 仓口
  g.fillStyle(0x333339, 1);
  g.fillRect(-w / 2 + 4, -h / 2 + 6, w - 8, h - 10);
  // 中央圆形开口
  g.fillStyle(0x111111, 1);
  g.fillCircle(0, 0, Math.min(w, h) / 4);
  // 危险条纹
  g.fillStyle(0xffe033, 1);
  for (let dx = -w / 2 + 4; dx < w / 2 - 4; dx += 4) {
    g.fillRect(dx, -h / 2 + 4, 2, 2);
  }
  void _color;
}

function drawChronosphere(g: Phaser.GameObjects.Graphics, w: number, h: number, _color: number): void {
  // 圆环
  g.lineStyle(3, 0x99ddff, 1);
  g.strokeCircle(0, 0, Math.min(w, h) / 2 - 3);
  g.lineStyle(2, 0x66bbee, 0.9);
  g.strokeCircle(0, 0, Math.min(w, h) / 2 - 8);
  g.lineStyle(1, 0xddeeff, 0.7);
  g.strokeCircle(0, 0, Math.min(w, h) / 2 - 12);
  // 中心点
  g.fillStyle(0xffffff, 1);
  g.fillCircle(0, 0, 2);
  void _color;
}

function drawBuildingLabel(g: Phaser.GameObjects.Graphics, _text: string, _w: number, _h: number): void {
  // 已废弃，文字由 Building.nameText 提供
  void _text; void _w; void _h; void g;
}
