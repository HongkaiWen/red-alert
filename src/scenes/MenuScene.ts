import Phaser from 'phaser';
import { SCENE_KEYS } from './BootScene';

export type Faction = 'allies' | 'soviet';
export type Difficulty = 'easy' | 'normal' | 'hard';

export interface MatchConfig {
  playerFaction: Faction;
  aiFaction: Faction;
  difficulty: Difficulty;
  mapName: string;
}

export class MenuScene extends Phaser.Scene {
  private selectedFaction: Faction = 'allies';
  private selectedDifficulty: Difficulty = 'normal';

  constructor() {
    super({ key: SCENE_KEYS.MENU });
  }

  create(): void {
    const { width, height } = this.scale;
    const cx = width / 2;

    // 背景
    this.add.rectangle(0, 0, width, height, 0x0a0a14).setOrigin(0, 0);

    // 标题
    this.add
      .text(cx, height * 0.18, '红色警戒 · Web', {
        fontSize: '56px',
        fontStyle: 'bold',
        color: '#ff3030',
      })
      .setOrigin(0.5);

    this.add
      .text(cx, height * 0.18 + 60, 'COMMAND & CONQUER · RED ALERT (Tribute)', {
        fontSize: '14px',
        color: '#888888',
        fontStyle: 'italic',
      })
      .setOrigin(0.5);

    // 阵营选择
    this.makeLabel(cx, height * 0.34, '阵营');
    const factionAllies = this.makeButton(cx - 90, height * 0.4, '盟军', () => {
      this.selectedFaction = 'allies';
      this.refreshButtons();
    });
    const factionSoviet = this.makeButton(cx + 90, height * 0.4, '苏军', () => {
      this.selectedFaction = 'soviet';
      this.refreshButtons();
    });
    factionAllies.setData('group', 'faction');
    factionAllies.setData('value', 'allies');
    factionSoviet.setData('group', 'faction');
    factionSoviet.setData('value', 'soviet');

    // 难度选择
    this.makeLabel(cx, height * 0.5, '电脑难度');
    const diffs: { label: string; value: Difficulty }[] = [
      { label: '简单', value: 'easy' },
      { label: '普通', value: 'normal' },
      { label: '困难', value: 'hard' },
    ];
    diffs.forEach((d, i) => {
      const btn = this.makeButton(cx + (i - 1) * 110, height * 0.56, d.label, () => {
        this.selectedDifficulty = d.value;
        this.refreshButtons();
      });
      btn.setData('group', 'difficulty');
      btn.setData('value', d.value);
    });

    // 开始按钮
    const start = this.makeButton(cx, height * 0.72, '开始遭遇战', () => this.startMatch(), true);
    start.setData('group', 'start');

    // 提示
    this.add
      .text(cx, height * 0.85, 'WASD / 鼠标拖拽 滚轮缩放　左键框选　右键移动', {
        fontSize: '13px',
        color: '#666666',
      })
      .setOrigin(0.5);

    this.refreshButtons();
  }

  private makeLabel(x: number, y: number, text: string): Phaser.GameObjects.Text {
    return this.add
      .text(x, y, text, { fontSize: '18px', color: '#cccccc' })
      .setOrigin(0.5);
  }

  private makeButton(
    x: number,
    y: number,
    label: string,
    onClick: () => void,
    primary = false,
  ): Phaser.GameObjects.Container {
    const w = primary ? 200 : 90;
    const h = 44;
    const bg = this.add.rectangle(0, 0, w, h, primary ? 0x8b0000 : 0x2a2a3a).setStrokeStyle(2, 0x555566);
    const txt = this.add
      .text(0, 0, label, { fontSize: primary ? '20px' : '16px', color: '#ffffff' })
      .setOrigin(0.5);
    const container = this.add.container(x, y, [bg, txt]).setSize(w, h).setInteractive({ useHandCursor: true });
    container.on('pointerover', () => bg.setStrokeStyle(2, 0xffaa00));
    container.on('pointerout', () => bg.setStrokeStyle(2, 0x555566));
    container.on('pointerup', onClick);
    container.setData('bg', bg);
    return container;
  }

  private refreshButtons(): void {
    this.children.list.forEach((c) => {
      if (!(c instanceof Phaser.GameObjects.Container)) return;
      const group = c.getData('group');
      const value = c.getData('value');
      const bg = c.getData('bg') as Phaser.GameObjects.Rectangle | undefined;
      if (!bg) return;
      let selected = false;
      if (group === 'faction') selected = value === this.selectedFaction;
      if (group === 'difficulty') selected = value === this.selectedDifficulty;
      if (selected) {
        bg.setFillStyle(0x4a4a6a);
        bg.setStrokeStyle(2, 0xffaa00);
      } else if (group === 'start') {
        bg.setFillStyle(0x8b0000);
      } else {
        bg.setFillStyle(0x2a2a3a);
        bg.setStrokeStyle(2, 0x555566);
      }
    });
  }

  private startMatch(): void {
    const config: MatchConfig = {
      playerFaction: this.selectedFaction,
      aiFaction: this.selectedFaction === 'allies' ? 'soviet' : 'allies',
      difficulty: this.selectedDifficulty,
      mapName: 'default',
    };
    this.scene.start(SCENE_KEYS.GAME, config);
    this.scene.launch(SCENE_KEYS.UI, config);
  }
}
