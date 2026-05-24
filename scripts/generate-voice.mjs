// 用 Microsoft Edge TTS 批量生成游戏配音 mp3。
// 用法：
//   npm install              # 装 msedge-tts
//   npm run voice            # 生成全部缺失的文件
//   npm run voice -- --force # 强制重生成所有文件
//
// 输出：public/assets/voice/{faction}/{id}.mp3  +  manifest.json
//
// Edge TTS 是 Edge 浏览器调用的微软 Azure 神经语音端点，免费、无需 API key、
// 离线不可用（生成时需要联网）。生成结果是离线 mp3，运行时不联网。

import { EdgeTTS } from 'node-edge-tts';
import { mkdir, writeFile, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(PROJECT_ROOT, 'public/assets/voice');
const FORMAT = 'audio-24khz-48kbitrate-mono-mp3';
const FORCE = process.argv.includes('--force');

// 阵营 → Edge 语音模型映射
//   yunyang : 清晰中年男声，盟军军官味
//   yunjian : 低沉播报男声，苏军硬汉味
//   xiaoxiao: 标准女声，EVA 播报员
const VOICES = {
  allies: 'zh-CN-YunyangNeural',
  soviet: 'zh-CN-YunjianNeural',
  eva: 'zh-CN-XiaoxiaoNeural',
};

// [faction, id, text]
// 单位语音（select/move/attack）每类给 3-4 条，运行时随机播放避免重复疲劳。
const LINES = [
  // ===== 盟军单位 =====
  ['allies', 'select_01', '听候差遣'],
  ['allies', 'select_02', '随时待命'],
  ['allies', 'select_03', '盟军单位就位'],
  ['allies', 'select_04', '请下达指令'],
  ['allies', 'move_01', '了解'],
  ['allies', 'move_02', '明白'],
  ['allies', 'move_03', '马上出发'],
  ['allies', 'move_04', '前往目标'],
  ['allies', 'attack_01', '锁定目标'],
  ['allies', 'attack_02', '正在交战'],
  ['allies', 'attack_03', '开火'],

  // ===== 苏军单位 =====
  ['soviet', 'select_01', '同志'],
  ['soviet', 'select_02', '听令'],
  ['soviet', 'select_03', '为苏维埃服务'],
  ['soviet', 'select_04', '准备战斗'],
  ['soviet', 'move_01', '执行命令'],
  ['soviet', 'move_02', '为了祖国'],
  ['soviet', 'move_03', '前进'],
  ['soviet', 'move_04', '出发'],
  ['soviet', 'attack_01', '消灭敌人'],
  ['soviet', 'attack_02', '为苏维埃而战'],
  ['soviet', 'attack_03', '开火'],

  // ===== EVA 全局播报 =====
  ['eva', 'build_complete', '建造完成'],
  ['eva', 'unit_ready', '单位就绪'],
  ['eva', 'low_credits', '资金不足'],
  ['eva', 'low_power', '电力不足'],
  ['eva', 'base_attack', '基地受到攻击'],
  ['eva', 'nuke_ready', '核弹井就绪'],
  ['eva', 'nuke_launch', '核弹发射'],
  ['eva', 'lightning_ready', '闪电风暴就绪'],
  ['eva', 'lightning_launch', '闪电风暴启动'],
  ['eva', 'victory', '胜利'],
  ['eva', 'defeat', '任务失败'],
];

async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

// 苏军单位音调略低（更糙）；EVA 语速稍慢（播报感）
const PROSODY = {
  allies: { rate: '+5%', pitch: '+0Hz' },
  soviet: { rate: '+0%', pitch: '-30Hz' },
  eva: { rate: '-5%', pitch: '+0Hz' },
};

async function genOne(faction, id, text) {
  const dir = path.join(OUT_DIR, faction);
  await mkdir(dir, { recursive: true });
  const outPath = path.join(dir, `${id}.mp3`);
  if (!FORCE && (await exists(outPath))) return { status: 'skip', outPath };

  const tts = new EdgeTTS({
    voice: VOICES[faction],
    outputFormat: FORMAT,
    rate: PROSODY[faction].rate,
    pitch: PROSODY[faction].pitch,
  });
  await tts.ttsPromise(text, outPath);
  return { status: 'gen', outPath };
}

async function main() {
  console.log(`输出目录: ${OUT_DIR}`);
  console.log(`模式: ${FORCE ? '强制重生成' : '仅生成缺失文件'}`);
  console.log(`待处理: ${LINES.length} 条\n`);

  let gen = 0;
  let skip = 0;
  let fail = 0;
  for (const [faction, id, text] of LINES) {
    const tag = `${faction}/${id}`.padEnd(22);
    process.stdout.write(`${tag}  "${text}"  ... `);
    try {
      const r = await genOne(faction, id, text);
      if (r.status === 'gen') {
        gen++;
        console.log('生成');
      } else {
        skip++;
        console.log('跳过');
      }
    } catch (err) {
      fail++;
      console.log(`失败: ${err?.message ?? err}`);
    }
  }

  // 清单：运行时按 faction+category 索引文件
  const manifest = {
    voices: VOICES,
    lines: LINES.map(([faction, id, text]) => {
      // category 取 id 中第一个下划线前的部分（select / move / attack / ...）
      // EVA 的 id 没有下划线（如 build_complete 用整段做 category）
      const m = id.match(/^(select|move|attack|die)_/);
      const category = m ? m[1] : id;
      return { faction, id, text, category, file: `${faction}/${id}.mp3` };
    }),
  };
  await writeFile(
    path.join(OUT_DIR, 'manifest.json'),
    JSON.stringify(manifest, null, 2),
  );

  console.log(`\n完成: ${gen} 生成, ${skip} 跳过, ${fail} 失败 / 共 ${LINES.length}`);
  console.log(`清单: ${path.relative(PROJECT_ROOT, path.join(OUT_DIR, 'manifest.json'))}`);
  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('FATAL', err);
  process.exit(1);
});
