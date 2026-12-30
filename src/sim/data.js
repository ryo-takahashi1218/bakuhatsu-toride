import { NODES } from './nodes.js';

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

export const FORT = { x: 180, y: 560, hp: 50 };

// 並びはボットが建てる順。先頭は初回の案内で光らせる、道の入口に近い台座
export const PADS = [
  { x: 125, y: 70 },
  { x: 230, y: 330 },
  { x: 240, y: 460 },
  { x: 230, y: 180 },
  { x: 120, y: 360 },
  { x: 130, y: 210 },
  { x: 120, y: 480 },
];

// speed は px/秒。resist は押し戻しを打ち消す割合
export const MONSTERS = {
  tokoru: { name: 'トコル', r: 7, hp: 10, speed: 112, coins: 30, leak: 1, resist: 0 },
  ganko: { name: 'ガンコ', trait: '固い敵', r: 10, hp: 45, speed: 80, coins: 70, leak: 2, resist: 0.7, armored: true },
  pukaru: { name: 'プカル', trait: '速い敵', r: 7, hp: 14, speed: 280, coins: 40, leak: 1, resist: 0 },
  barara: { name: 'バララ', trait: '分かれる敵', r: 9, hp: 24, speed: 100, coins: 60, leak: 2, resist: 0.3, splitInto: 'chibirara', splitCount: 3 },
  chibirara: { name: 'チビララ', r: 5, hp: 8, speed: 132, coins: 10, leak: 1, resist: 0 },
  shuba: { name: 'シュバ', trait: '急に走る敵', r: 6, hp: 16, speed: 298, coins: 50, leak: 1, resist: 0.2, chargeTicks: 60, dashTicks: 42 },
};

// levels[0].cost は、その種類の最初の値段。並びは解放の順
export const TOWERS = {
  missile: {
    name: 'ミサイル砲',
    summary: '追いかけて、群れごと爆発',
    levels: [
      { cost: 500, damage: 10, blast: 34, interval: 83, range: 115, tubes: 1 },
      { cost: 800, damage: 13, blast: 40, interval: 83, range: 120, tubes: 2 },
      { cost: 1600, damage: 16, blast: 48, interval: 83, range: 125, tubes: 4 },
    ],
  },
  // armored の敵へのダメージは armorScale 倍
  scatter: {
    name: 'バラマキ砲',
    summary: '大群を貫く。固い敵は苦手',
    armorScale: 0.5,
    // 弾が貫く線の、敵の半径に足す幅
    lineWidth: 4,
    levels: [
      { cost: 500, damage: 12, interval: 8, range: 100, shots: 1 },
      { cost: 800, damage: 12, interval: 8, range: 105, shots: 2 },
      { cost: 1600, damage: 15, interval: 7, range: 110, shots: 3 },
    ],
  },
  frost: {
    name: 'コオリ砲',
    summary: '敵を遅く、もろくする',
    // 冷えた敵が受ける全部のダメージの倍率
    chillScale: 1.8,
    volleyRadius: 0.15,
    levels: [
      { cost: 600, damage: 12, interval: 66, range: 100, radius: 60, slow: 0.45, slowTicks: 90 },
      { cost: 800, damage: 16, interval: 62, range: 105, radius: 66, slow: 0.55, slowTicks: 96 },
      { cost: 1600, damage: 22, interval: 58, range: 110, radius: 74, slow: 0.65, slowTicks: 108 },
    ],
  },
  bolt: {
    name: 'イナズマ塔',
    summary: '飛び移って、固い敵も削る',
    armorScale: 0.5,
    levels: [
      { cost: 700, damage: 36, interval: 50, range: 105, jumps: 7, hpShare: 0.2 },
      { cost: 900, damage: 46, interval: 46, range: 110, jumps: 9, hpShare: 0.23 },
      { cost: 1700, damage: 60, interval: 42, range: 120, jumps: 12, hpShare: 0.26 },
    ],
  },
  mine: {
    name: 'ジライ工房',
    summary: '踏むと大爆発の地雷を置く',
    volleyRate: 0.2,
    levels: [
      { cost: 600, damage: 305, blast: 44, interval: 95, range: 100, max: 3 },
      { cost: 800, damage: 410, blast: 50, interval: 88, range: 105, max: 4 },
      { cost: 1600, damage: 555, blast: 58, interval: 80, range: 110, max: 5 },
    ],
  },
  mortar: {
    name: 'オオヅツ',
    summary: '遠くの群れへ大爆発',
    volleyRate: 0.5,
    levels: [
      { cost: 900, damage: 300, blast: 60, interval: 150, range: 230, flight: 60 },
      { cost: 1100, damage: 420, blast: 68, interval: 140, range: 250, flight: 60 },
      { cost: 2000, damage: 580, blast: 78, interval: 130, range: 270, flight: 60 },
    ],
  },
};

export const BOLT_JUMP_RANGE = 60;
export const MINE_SPACING = 30;
export const MINE_CLOSE_SPACING = 8;
export const MINE_TIGHT_SPACING = 4;
// 「二枚仕掛け」で、置く数と上限に足す倍数
export const MINE_CARD_EXTRA = 1;
export const MINE_TRIGGER = 6;

// need は、たまるまでに倒す数（1 体の重みが 1 のとき）。seconds は、1 体も倒さなくてもたまるまでの秒数
export const SKILLS = {
  airstrike: { name: '空爆', summary: '道に爆弾が続けて落ちる', need: 30, seconds: 30, damage: 50, blast: 44, count: 5, spacing: 40, firstTicks: 20, gapTicks: 8 },
  freeze: { name: 'カチコチ波', summary: '全部の敵を止める', need: 40, seconds: 45, ticks: 180 },
  meteor: { name: 'メテオ', summary: '広い範囲を吹き飛ばす', need: 70, seconds: 60, damage: 2600, blast: 100, ticks: 48 },
};

// こなごな：止まった敵が、大きい爆発から受けるダメージの倍率
export const CRUMBLE = { scale: 2, kinds: ['bomb', 'meteor', 'mortar'] };

export const BUILD_COST_STEP = 250;
// 倒せないうちも次の設置物が建つように、ウェーブの始まりに渡す
export const WAVE_COINS = 500;
// これより上は画面の端で体が切れるので撃たない
export const AIM_MIN_Y = 40;

// span は同じ組が出終わるまで、delay はウェーブ開始からの待ち（どちらも秒）
const group = (kind, count, span, delay = 0) => ({ kind, count, span, delay });

const points = (list) => list.map(([x, y]) => ({ x, y }));
const padsAt = (list) => list.map(([x, y]) => ({ x, y }));

// 敵の HP は hpRate 倍。ウェーブが進むほど硬くなり、最後のウェーブで (1 + hpRamp) 倍
// coinRate は、倒したときのコインだけに掛ける倍率（ウェーブの支給の分を引く）
// speedRate は敵の進む速さの倍率。coreRate は、与えたダメージの平方根に掛けるコアの量。pay はウェーブ 1 つ分の歯車とジェム
export const STAGES = [
  {
    name: '夕暮れの野原',
    scene: 'field',
    path: PATH,
    pads: PADS,
    startCoins: 1200,
    hpRate: 0.34,
    hpRamp: 8,
    worthRate: 1.4,
    coinRate: 0.72,
    speedRate: 1,
    coreRate: 0.66,
    pay: 1,
    waves: [
      [group('tokoru', 20, 7)],
      [group('tokoru', 45, 7)],
      [group('tokoru', 45, 7), group('ganko', 4, 4, 2)],
      [group('tokoru', 60, 7), group('pukaru', 10, 4, 2)],
      [group('tokoru', 190, 6), group('barara', 5, 5), group('ganko', 4, 4, 2)],
      [group('tokoru', 210, 6), group('shuba', 16, 6), group('pukaru', 12, 4, 3)],
      [group('tokoru', 200, 6), group('ganko', 14, 7), group('barara', 10, 6, 2), group('pukaru', 14, 5, 3)],
      [group('tokoru', 330, 7), group('shuba', 30, 7, 1), group('barara', 14, 7, 1)],
    ],
  },
  {
    name: '枯れ木の谷',
    scene: 'valley',
    path: points([[290, -30], [290, 210], [70, 210], [70, 360], [290, 360], [290, 470], [180, 470], [180, 560]]),
    pads: padsAt([[235, 80], [230, 275], [235, 415], [130, 155], [125, 285], [235, 150], [120, 420]]),
    startCoins: 600,
    hpRate: 0.92,
    hpRamp: 60,
    coinRate: 0.66,
    speedRate: 1,
    coreRate: 0.6,
    pay: 2,
    waves: [
      [group('tokoru', 45, 7)],
      [group('tokoru', 90, 7)],
      [group('tokoru', 100, 7), group('shuba', 14, 5, 2)],
      [group('tokoru', 130, 6), group('shuba', 20, 6, 1)],
      [group('tokoru', 130, 6), group('shuba', 30, 5, 2), group('ganko', 10, 5, 3)],
      [group('tokoru', 160, 7), group('shuba', 45, 7, 1), group('pukaru', 24, 5, 3)],
      [group('tokoru', 120, 8), group('shuba', 50, 8, 1), group('barara', 18, 7, 2), group('ganko', 20, 7, 2)],
      [group('tokoru', 240, 8), group('shuba', 80, 8, 1), group('barara', 20, 8, 1)],
    ],
  },
  {
    name: '石切り場',
    scene: 'quarry',
    path: points([[60, -30], [60, 260], [180, 260], [180, 130], [300, 130], [300, 430], [180, 430], [180, 560]]),
    pads: padsAt([[115, 70], [240, 320], [235, 485], [240, 190], [120, 200], [120, 320], [240, 75]]),
    startCoins: 600,
    hpRate: 8.2,
    hpRamp: 42,
    coinRate: 0.68,
    speedRate: 1,
    coreRate: 1.25,
    pay: 3,
    waves: [
      [group('tokoru', 50, 7)],
      [group('tokoru', 105, 7)],
      [group('tokoru', 90, 7), group('ganko', 20, 6, 1)],
      [group('tokoru', 80, 7), group('ganko', 25, 6, 1), group('pukaru', 20, 5, 2)],
      [group('tokoru', 80, 7), group('ganko', 35, 7, 1), group('barara', 14, 6, 2)],
      [group('tokoru', 115, 8), group('ganko', 40, 7, 1), group('shuba', 30, 6, 2)],
      [group('tokoru', 80, 8), group('ganko', 60, 8), group('barara', 20, 7, 2), group('pukaru', 30, 5, 4)],
      [group('tokoru', 195, 9), group('ganko', 60, 8, 1), group('barara', 20, 8, 1)],
    ],
  },
  {
    name: 'つづら折りの丘',
    scene: 'hill',
    path: points([[300, -30], [300, 90], [60, 90], [60, 205], [300, 205], [300, 320], [180, 320], [180, 560]]),
    pads: padsAt([[245, 35], [240, 262], [235, 390], [120, 147], [125, 262], [230, 147], [125, 390]]),
    startCoins: 600,
    hpRate: 39,
    hpRamp: 38,
    coinRate: 0.67,
    speedRate: 1,
    coreRate: 1.7,
    pay: 6,
    waves: [
      [group('tokoru', 60, 7)],
      [group('tokoru', 125, 7)],
      [group('tokoru', 110, 7), group('pukaru', 20, 5, 2)],
      [group('tokoru', 120, 7), group('pukaru', 26, 6, 1)],
      [group('tokoru', 115, 7), group('pukaru', 25, 6, 1), group('barara', 14, 6, 2)],
      [group('tokoru', 155, 8), group('pukaru', 42, 7, 1), group('shuba', 35, 6, 2)],
      [group('tokoru', 130, 8), group('pukaru', 50, 7, 1), group('ganko', 40, 7, 1), group('barara', 18, 7, 2)],
      [group('tokoru', 275, 9), group('pukaru', 70, 8, 1), group('ganko', 40, 8, 1)],
    ],
  },
  {
    name: '火口のふち',
    scene: 'crater',
    path: points([[180, -30], [180, 70], [300, 70], [300, 200], [60, 200], [60, 340], [300, 340], [300, 450], [180, 450], [180, 560]]),
    pads: padsAt([[125, 50], [235, 265], [240, 395], [240, 130], [120, 270], [125, 145], [120, 400]]),
    startCoins: 1100,
    hpRate: 300,
    hpRamp: 64,
    coinRate: 0.63,
    speedRate: 1,
    coreRate: 4.2,
    pay: 9,
    waves: [
      [group('tokoru', 70, 7)],
      [group('tokoru', 145, 7)],
      [group('tokoru', 100, 7), group('barara', 18, 6, 1)],
      [group('tokoru', 105, 7), group('barara', 20, 6, 1), group('pukaru', 20, 5, 2), group('shuba', 25, 5, 2)],
      [group('tokoru', 100, 7), group('barara', 28, 7), group('ganko', 25, 6, 1)],
      [group('tokoru', 135, 8), group('barara', 24, 7), group('shuba', 45, 6, 2), group('pukaru', 20, 5, 3)],
      [group('tokoru', 115, 8), group('barara', 40, 8), group('ganko', 50, 7, 1), group('pukaru', 35, 6, 3)],
      [group('tokoru', 240, 9), group('barara', 40, 8), group('shuba', 60, 7, 1), group('ganko', 40, 7, 2), group('pukaru', 30, 6, 3)],
    ],
  },
];

export const WAVE_FIRST_SEC = 1;
export const WAVE_INTERVAL_SEC = 10;
export const WAVE_CLEAR_DELAY_SEC = 0.5;

// どの台座もジライ工房で、「地雷の在庫」を買い切って「二枚仕掛け」を取った数。空から落とす分も空けておく
const AIR_MINES = 16;
const MAX_MINES = Math.max(...STAGES.map((stage) => stage.pads.length))
  * (Math.max(...TOWERS.mine.levels.map((level) => level.max)) + NODES.find(({ id }) => id === 'mi_max').max) * (1 + MINE_CARD_EXTRA) + AIR_MINES;
// 同時に出る敵の数。ほかの上限もここから決まる
export const CROWD = 400;
// 残りは設置物とスキルのために空けておく
export const CARD_FALLS = Math.ceil(CROWD / 8);
export const LIMITS = { monsters: CROWD, missiles: 64, chains: Math.ceil(CROWD / 4), mines: MAX_MINES, falls: 48 + CARD_FALLS, zapPoints: 20, forkPoints: 9, procs: 48, embers: 24, snows: 24, balls: 8 };

const bodies = ({ kind, count }) => count * (1 + (MONSTERS[kind].splitCount ?? 0));
export const totalOf = (stage) => stage.waves.flat().reduce((sum, item) => sum + bodies(item), 0);
// そのステージで目立って多い種類。どこにでもいるトコルは数えない
const FOE_SHARE = 0.1;
export function mainFoeOf(stage) {
  const counts = {};
  let total = 0;
  for (const { kind, count } of stage.waves.flat()) {
    total += count;
    if (kind !== 'tokoru') counts[kind] = (counts[kind] ?? 0) + count;
  }
  const [kind, count] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return count >= total * FOE_SHARE ? kind : null;
}

// 1 体の重み。数が増えても、1 回の防衛でもらえるコインとスキルの回数を変えない
const WORTH_TOTAL = 340;
for (const stage of STAGES) {
  stage.worth = (WORTH_TOTAL * (stage.worthRate ?? 1)) / totalOf(stage);
  stage.coinWorth = stage.worth * stage.coinRate;
}

// 無限モード。最後のステージと同じ地図で、負けるまで続く。番号は最後のステージの次
export const ENDLESS = { ...STAGES.at(-1), name: '終わらない火口', scene: 'abyss', endless: true, coreRate: STAGES.at(-1).coreRate / 3 };
// 無限モードの地形。硬さと並びは同じで、道と台座だけがステージの順に変わる
export const ENDLESS_MAPS = STAGES.map(({ path, pads, scene }, index) => (index === STAGES.length - 1 ? ENDLESS : { ...ENDLESS, path, pads, scene }));
export const stageOf = (index, map = STAGES.length - 1) => STAGES[index] ?? ENDLESS_MAPS[map % ENDLESS_MAPS.length];

export const CURRENCIES = [
  { id: 'cores', name: 'コア', how: '攻撃を当てる' },
  { id: 'gears', name: '歯車', how: 'ウェーブを持ちこたえる' },
  { id: 'gems', name: 'ジェム', how: '1 体も通さずウェーブを終える' },
];

// 早い負けでも根の研究が買える数
export const MIN_CORES = 10;
