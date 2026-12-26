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

const points = (list) => list.map(([x, y]) => ({ x, y }));
const padsAt = (list) => list.map(([x, y]) => ({ x, y, tower: 'missile' }));

export const STAGES = [
  {
    name: '夕暮れの野原',
    path: PATH,
    pads: PADS,
    startCoins: 80,
    hpRate: 1.24,
    coresPerKill: 0.134,
    clearCores: 20,
    waves: [
      [group('tokoru', 6, 1.2)],
      [group('tokoru', 30, 0.28)],
      [group('tokoru', 8, 0.28), group('ganko', 3, 1, 2)],
      [group('tokoru', 11, 0.24), group('pukaru', 6, 0.48, 2)],
      [group('barara', 7, 0.56), group('ganko', 4, 0.8, 3)],
      [group('shuba', 20, 0.4), group('tokoru', 41, 0.2, 2), group('pukaru', 13, 0.4, 5)],
      [group('ganko', 27, 0.56), group('barara', 27, 0.48, 3), group('pukaru', 27, 0.32, 6)],
      [group('dosugon', 1, 1), group('tokoru', 67, 0.2, 2), group('shuba', 27, 0.4, 5), group('barara', 17, 0.6, 8)],
    ],
  },
  {
    name: '枯れ木の谷',
    path: points([[290, -30], [290, 210], [70, 210], [70, 360], [290, 360], [290, 470], [180, 470], [180, 560]]),
    pads: padsAt([[235, 80], [230, 275], [235, 415], [130, 155], [125, 285], [235, 150], [120, 420]]),
    startCoins: 60,
    hpRate: 3.58,
    coresPerKill: 0.165,
    clearCores: 56,
    waves: [
      [group('tokoru', 8, 1)],
      [group('tokoru', 30, 0.28)],
      [group('tokoru', 21, 0.28), group('shuba', 12, 0.4, 2)],
      [group('shuba', 12, 0.35), group('tokoru', 12, 0.24, 2)],
      [group('ganko', 3, 0.8), group('shuba', 7, 0.35, 3)],
      [group('shuba', 29, 0.3), group('tokoru', 34, 0.2, 2), group('pukaru', 11, 0.4, 5)],
      [group('barara', 23, 0.5), group('shuba', 38, 0.32, 3), group('ganko', 15, 0.6, 5)],
      [group('dosugon', 1, 1), group('tokoru', 52, 0.2, 2), group('shuba', 42, 0.35, 5), group('barara', 13, 0.6, 8)],
    ],
  },
  {
    name: '石切り場',
    path: points([[60, -30], [60, 260], [180, 260], [180, 130], [300, 130], [300, 430], [180, 430], [180, 560]]),
    pads: padsAt([[115, 70], [240, 320], [235, 485], [240, 190], [120, 200], [120, 320], [240, 75]]),
    startCoins: 60,
    hpRate: 11.7,
    coresPerKill: 0.145,
    clearCores: 50,
    waves: [
      [group('tokoru', 8, 1)],
      [group('tokoru', 30, 0.28)],
      [group('tokoru', 22, 0.28), group('ganko', 13, 0.8, 2)],
      [group('ganko', 8, 0.7), group('pukaru', 6, 0.48, 2), group('tokoru', 8, 0.24, 4)],
      [group('ganko', 24, 0.6), group('barara', 14, 0.6, 3)],
      [group('ganko', 27, 0.6), group('shuba', 24, 0.4, 2), group('tokoru', 59, 0.2, 4)],
      [group('ganko', 47, 0.45), group('barara', 25, 0.5, 3), group('pukaru', 25, 0.32, 6)],
      [group('dosugon', 1, 1), group('tokoru', 38, 0.2, 2), group('ganko', 20, 0.6, 3), group('barara', 10, 0.6, 8)],
    ],
  },
  {
    name: 'つづら折りの丘',
    path: points([[300, -30], [300, 90], [60, 90], [60, 205], [300, 205], [300, 320], [180, 320], [180, 560]]),
    pads: padsAt([[245, 35], [240, 262], [235, 390], [120, 147], [125, 262], [230, 147], [125, 390]]),
    startCoins: 60,
    hpRate: 12.6,
    coresPerKill: 0.187,
    clearCores: 51,
    waves: [
      [group('tokoru', 8, 1)],
      [group('tokoru', 30, 0.28)],
      [group('tokoru', 8, 0.28), group('pukaru', 8, 0.48, 2)],
      [group('pukaru', 14, 0.35), group('tokoru', 9, 0.24, 2)],
      [group('barara', 8, 0.56), group('pukaru', 13, 0.4, 3)],
      [group('pukaru', 31, 0.3), group('tokoru', 37, 0.2, 2), group('shuba', 12, 0.4, 5)],
      [group('ganko', 20, 0.56), group('pukaru', 36, 0.3, 3), group('barara', 18, 0.5, 6)],
      [group('dosugon', 1, 1), group('tokoru', 58, 0.2, 2), group('pukaru', 43, 0.32, 5), group('ganko', 14, 0.8, 8)],
    ],
  },
  {
    name: '火口のふち',
    path: points([[180, -30], [180, 70], [300, 70], [300, 200], [60, 200], [60, 340], [300, 340], [300, 450], [180, 450], [180, 560]]),
    pads: padsAt([[125, 50], [235, 265], [240, 395], [240, 130], [120, 270], [125, 145], [120, 400]]),
    startCoins: 60,
    hpRate: 27,
    coresPerKill: 0.122,
    clearCores: 0,
    waves: [
      [group('tokoru', 8, 1)],
      [group('tokoru', 32, 0.28)],
      [group('barara', 13, 0.6), group('tokoru', 23, 0.24, 2)],
      [group('barara', 17, 0.5), group('pukaru', 15, 0.48, 2), group('shuba', 11, 0.4, 4)],
      [group('barara', 21, 0.45), group('ganko', 12, 0.8, 3)],
      [group('barara', 12, 0.5), group('shuba', 12, 0.4, 2), group('tokoru', 18, 0.2, 3), group('pukaru', 9, 0.4, 6)],
      [group('barara', 37, 0.4), group('ganko', 29, 0.56, 3), group('pukaru', 26, 0.32, 6)],
      [group('dosugon', 1, 1), group('barara', 17, 0.45, 2), group('tokoru', 24, 0.2, 2), group('shuba', 13, 0.4, 5), group('ganko', 8, 0.6, 7), group('pukaru', 9, 0.32, 9)],
    ],
  },
];

export const WAVE_FIRST_SEC = 1;
export const WAVE_INTERVAL_SEC = 13;
export const WAVE_CLEAR_DELAY_SEC = 2;

export const LIMITS = { monsters: 80, missiles: 64, chains: 32 };

// 早い負けでも根の研究が買える数
export const MIN_CORES = 10;
