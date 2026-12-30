// 無限モード：続くウェーブの数と硬さ、もらえる量、必ず決着させるラッシュ
import { ENDLESS, TICKS_PER_SECOND } from './data.js';
import { TOP } from './research.js';

const LOOP = 4;
const CROWD_STEP = 0.02;
const CROWD_MAX = 1.6;
const HP_STEP = 1.5;
const LEAK_WAVES = 10;
const START_COINS_PER_WAVE = 700;
const START_BACK = 20;
const START_BACK_SHARE = 0.25;
const SKILL_SCALE = 3;
export const START_STEP = 5;
// 1 ウェーブで硬さが 1.5 倍になるので、自動で動かす幅は小さくする（docs/adr/0039）
const AHEAD = 1;
const BACK = 2;
export const RUSH_TICKS = 330 * TICKS_PER_SECOND;
const SHORT_TICKS = 180 * TICKS_PER_SECOND;
const RUSH_SCALE = 3;
const RUSH_LEAK = 0.02;
// 節を全部最大にして威力を重ねても届かず、足し合わせても無限大にならない値
const HP_TOP = 1e290;
export const BOOST = { damage: 1.25, cost: 1.5 };

const over = ({ stage }, wave) => Math.max(0, wave - stage.waves.length + 1);

// 並びを使い切ったあとは 5 ウェーブに 1 回、1 種類が大群で来る。体力の合計は、ふつうのウェーブと同じくらい
const HORDE = { every: 5, at: 3 };
const HORDES = [
  [{ kind: 'shuba', count: 230, span: 9, delay: 0 }, { kind: 'tokoru', count: 100, span: 8, delay: 1 }],
  [{ kind: 'ganko', count: 100, span: 9, delay: 0 }, { kind: 'tokoru', count: 150, span: 8, delay: 0 }],
  [{ kind: 'pukaru', count: 260, span: 9, delay: 0 }, { kind: 'tokoru', count: 100, span: 8, delay: 1 }],
  [{ kind: 'barara', count: 90, span: 9, delay: 0 }, { kind: 'tokoru', count: 100, span: 8, delay: 0 }],
];
const hordeAt = ({ stage }, wave) => (stage.endless && wave >= stage.waves.length && (wave + 1) % HORDE.every === HORDE.at
  ? HORDES[Math.floor(wave / HORDE.every) % HORDES.length] : null);
export const hordeOf = (run, wave) => hordeAt(run, wave)?.[0].kind ?? null;

// 並びを使い切ったら、後ろの LOOP 個を、数を増やしながらくり返す
export function groupsOf(run, wave) {
  const { waves } = run.stage;
  if (wave < waves.length) return waves[wave];
  const scale = Math.min(CROWD_MAX, 1 + CROWD_STEP * over(run, wave));
  return (hordeAt(run, wave) ?? waves[waves.length - LOOP + ((wave - waves.length) % LOOP)]).map((group) => ({ ...group, count: Math.round(group.count * scale) }));
}

export function hpScaleOf(run, wave) {
  const last = run.stage.waves.length - 1;
  const progressed = last > 0 ? Math.min(1, wave / last) : 0;
  const scale = run.stage.hpRate * (1 + run.stage.hpRamp * progressed ** 2);
  return run.stage.endless ? Math.min(HP_TOP, scale * HP_STEP ** over(run, wave) * run.rushScale) : scale;
}

export function leakOf(run, m, leak) {
  if (!run.stage.endless) return leak;
  const damage = leak * (1 + Math.floor(m.wave / LEAK_WAVES));
  return run.rush > 0 ? Math.max(damage, Math.ceil(run.fort.maxHp * RUSH_LEAK)) : damage;
}

export const payOf = ({ stage }, wave) => (stage.endless ? Math.floor(stage.pay * Math.sqrt(wave)) : stage.pay);

// 時間を過ぎたら、ウェーブのたびに、もう出ている敵も硬くする。倍率も増え、どんな威力でもいつか追い越す
export function startRush(run) {
  if (!run.stage.endless || run.tick < RUSH_TICKS) return;
  run.rush += 1;
  const scale = RUSH_SCALE ** run.rush;
  run.rushScale = Math.min(HP_TOP, run.rushScale * scale);
  for (const m of run.monsters) {
    if (!m.alive) continue;
    m.hp = Math.min(HP_TOP, m.hp * scale);
    m.maxHp = Math.min(HP_TOP, m.maxHp * scale);
  }
}

// 飛ばしたウェーブの分のコイン。お金の節の効果も入れ、深く始めても順に進んだときに近い建て方ができるようにする
export const startCoinsOf = (from, { killCoins, waveCoins }) => Math.min(TOP, from * (START_COINS_PER_WAVE * killCoins + waveCoins));

// 硬さが 1 ウェーブに 1.15 倍だったときの記録を、同じ硬さのウェーブに読み替える
const OLD_HP_STEP = 1.15;
const PLAIN_WAVES = ENDLESS.waves.length;
export const recordFromOld = (best) => (best <= PLAIN_WAVES ? best : PLAIN_WAVES + Math.floor(((best - PLAIN_WAVES) * Math.log(OLD_HP_STEP)) / Math.log(HP_STEP)));

// 最高記録から、始められる一番深いウェーブ（0 から）を決める
export const deepStart = (best) => Math.max(0, Math.floor((best - Math.max(START_BACK, best * START_BACK_SHARE)) / START_STEP) * START_STEP);

// 記録の節目。初めて届いた回は、もらえる量が全部 GOAL_SCALE 倍になる
const GOAL_STEP = 20;
export const GOAL_SCALE = 1.5;
export const goalOf = (best) => (Math.floor(best / GOAL_STEP) + 1) * GOAL_STEP;

// 選べる一番先。start は、前の回の結果から決めた次の始まり（nextStart）
export const deepestOf = ({ best, start = 0 }) => Math.max(deepStart(best), start);

// 次に始めるウェーブ。ラッシュまで生き残ると、強くなっても記録が伸びないので先へ進め、一番先で早く負けたら手前へ戻す
export function nextStart(before, { from, wave, ticks, quit }) {
  const best = Math.max(before.best, wave + 1);
  if (ticks >= RUSH_TICKS) return Math.max(from + AHEAD, deepStart(best));
  if (!quit && ticks < SHORT_TICKS && from > 0 && from >= deepestOf(before)) return Math.max(0, from - BACK);
  return best > before.best ? Math.max(from, deepStart(best)) : from;
}

// コインで一番強くした設置物の倍率。設置物のほかの攻撃にも掛けないと、深く進むほど効かなくなる
export function boostOf(run) {
  let most = 1;
  if (run.stage.endless) for (const tower of run.towers) if (tower) most = Math.max(most, tower.boost);
  return most;
}

export const skillScaleOf = (run) => (run.stage.endless ? boostOf(run) * SKILL_SCALE : 1);
