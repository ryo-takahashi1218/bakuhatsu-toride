export const TICKS_PER_SECOND = 60;
export const FIELD = { w: 360, h: 600 };

export const PATH = [
  { x: 70, y: -30 },
  { x: 70, y: 120 },
  { x: 290, y: 120 },
  { x: 290, y: 270 },
  { x: 70, y: 270 },
  { x: 70, y: 420 },
  { x: 180, y: 420 },
  { x: 180, y: 560 },
];

export const FORT = { x: 180, y: 560, hp: 10 };

// 並びはボットが建てる順。先頭は初回の案内で光らせる、道の入口に近い台座
export const PADS = [
  { x: 125, y: 70, tower: 'missile' },
  { x: 230, y: 180, tower: 'missile' },
  { x: 130, y: 210, tower: 'missile' },
  { x: 230, y: 330, tower: 'missile' },
  { x: 120, y: 360, tower: 'missile' },
  { x: 240, y: 460, tower: 'missile' },
  { x: 120, y: 480, tower: 'missile' },
];

// speed は px/秒。resist は押し戻しを打ち消す割合
export const MONSTERS = {
  tokoru: { name: 'トコル', r: 11, hp: 10, speed: 34, coins: 3, leak: 1, resist: 0 },
  ganko: { name: 'ガンコ', r: 15, hp: 55, speed: 24, coins: 7, leak: 2, resist: 0.7 },
  pukaru: { name: 'プカル', r: 12, hp: 8, speed: 46, coins: 4, leak: 1, resist: 0, flying: true },
  barara: { name: 'バララ', r: 14, hp: 30, speed: 30, coins: 6, leak: 2, resist: 0.3, splitInto: 'chibirara', splitCount: 3 },
  chibirara: { name: 'チビララ', r: 7, hp: 8, speed: 40, coins: 1, leak: 1, resist: 0 },
  shuba: { name: 'シュバ', r: 10, hp: 20, speed: 90, coins: 5, leak: 1, resist: 0.2, chargeTicks: 60, dashTicks: 42 },
  // leak が 'all' のものは、砦に着いた時点で負け
  dosugon: { name: 'ドスゴン', r: 34, hp: 1300, speed: 24, coins: 70, leak: 'all', resist: 0.95, boss: true },
};

export const TOWERS = {
  missile: {
    name: 'ミサイル砲',
    levels: [
      { cost: 50, damage: 10, blast: 34, interval: 72, range: 130, tubes: 1 },
      { cost: 80, damage: 13, blast: 40, interval: 72, range: 135, tubes: 2 },
      { cost: 160, damage: 16, blast: 48, interval: 72, range: 140, tubes: 4 },
    ],
  },
};

export const BUILD_COST_STEP = 25;
// これより上は画面の端で体が切れるので撃たない
export const AIM_MIN_Y = 40;

// gap は同じ組の出る間隔、delay はウェーブ開始からの待ち（どちらも秒）
const group = (kind, count, gap, delay = 0) => ({ kind, count, gap, delay });

export const STAGES = [
  {
    name: '夕暮れの野原',
    startCoins: 60,
    waves: [
      [group('tokoru', 6, 1.2)],
      [group('tokoru', 19, 0.44)],
      [group('tokoru', 16, 0.44), group('ganko', 5, 1.56, 2)],
      [group('tokoru', 19, 0.38), group('pukaru', 10, 0.75, 2)],
      [group('barara', 11, 0.88), group('ganko', 6, 1.25, 3)],
      [group('shuba', 13, 0.63), group('tokoru', 26, 0.31, 2), group('pukaru', 8, 0.63, 5)],
      [group('ganko', 13, 0.88), group('barara', 13, 0.75, 3), group('pukaru', 13, 0.5, 6)],
      [group('dosugon', 1, 1), group('tokoru', 32, 0.31, 2), group('shuba', 13, 0.63, 5), group('barara', 8, 0.94, 8)],
    ],
  },
];

export const WAVE_FIRST_SEC = 1;
export const WAVE_INTERVAL_SEC = 13;
export const WAVE_CLEAR_DELAY_SEC = 2;

export const LIMITS = { monsters: 80, missiles: 64 };
