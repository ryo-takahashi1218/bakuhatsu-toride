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
  { x: 230, y: 330, tower: 'missile' },
  { x: 240, y: 460, tower: 'missile' },
  { x: 230, y: 180, tower: 'missile' },
  { x: 120, y: 360, tower: 'missile' },
  { x: 130, y: 210, tower: 'missile' },
  { x: 120, y: 480, tower: 'missile' },
];

// speed は px/秒。resist は押し戻しを打ち消す割合
export const MONSTERS = {
  tokoru: { name: 'トコル', r: 11, hp: 10, speed: 56, coins: 3, leak: 1, resist: 0 },
  ganko: { name: 'ガンコ', r: 15, hp: 45, speed: 40, coins: 7, leak: 2, resist: 0.7 },
  pukaru: { name: 'プカル', r: 12, hp: 8, speed: 76, coins: 4, leak: 1, resist: 0, flying: true },
  barara: { name: 'バララ', r: 14, hp: 24, speed: 50, coins: 6, leak: 2, resist: 0.3, splitInto: 'chibirara', splitCount: 3 },
  chibirara: { name: 'チビララ', r: 7, hp: 8, speed: 66, coins: 1, leak: 1, resist: 0 },
  shuba: { name: 'シュバ', r: 10, hp: 16, speed: 149, coins: 5, leak: 1, resist: 0.2, chargeTicks: 60, dashTicks: 42 },
  // leak が 'all' のものは、砦に着いた時点で負け
  dosugon: { name: 'ドスゴン', r: 34, hp: 1300, speed: 30, coins: 70, leak: 'all', resist: 0.95, boss: true },
};

export const TOWERS = {
  missile: {
    name: 'ミサイル砲',
    levels: [
      { cost: 50, damage: 10, blast: 34, interval: 83, range: 115, tubes: 1 },
      { cost: 80, damage: 13, blast: 40, interval: 83, range: 120, tubes: 2 },
      { cost: 160, damage: 16, blast: 48, interval: 83, range: 125, tubes: 4 },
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
      [group('tokoru', 30, 0.28)],
      [group('tokoru', 25, 0.28), group('ganko', 8, 1, 2)],
      [group('tokoru', 30, 0.24), group('pukaru', 16, 0.48, 2)],
      [group('barara', 17, 0.56), group('ganko', 9, 0.8, 3)],
      [group('shuba', 20, 0.4), group('tokoru', 41, 0.2, 2), group('pukaru', 13, 0.4, 5)],
      [group('ganko', 20, 0.56), group('barara', 20, 0.48, 3), group('pukaru', 20, 0.32, 6)],
      [group('dosugon', 1, 1), group('tokoru', 50, 0.2, 2), group('shuba', 20, 0.4, 5), group('barara', 13, 0.6, 8)],
    ],
  },
];

export const WAVE_FIRST_SEC = 1;
export const WAVE_INTERVAL_SEC = 13;
export const WAVE_CLEAR_DELAY_SEC = 2;

export const LIMITS = { monsters: 80, missiles: 64 };
