import { SKILLS, TOWERS } from './data.js';

const COST_GROWTH = 2.0;
const VOLLEY_TUBES = 1;
const BLAST_STEP = 0.1;
const CHAIN_STEP = 0.15;
const POWER_STEP = 0.25;
const FUNDS_COINS = 250;
const WALL_HP = 15;
const MASTER_HP = 25;
const MASTER_STEP = 0.25;
const MASTER_COST = 800;
const MASTER_LEVELS = 10;
const MASTER_GROWTH = 1.07;
const MASTER_NEEDS_CLEARED = 3;

const costsFrom = (first, count, growth = COST_GROWTH) => Array.from({ length: count }, (_, i) => Math.round(first * growth ** i));

const boost = (item) => ({ ...item, kind: 'boost', currency: 'cores', needsCleared: 0 });
// 解放の節の id は、設置物とスキルの id と同じ
const unlock = (kind, id, parent, needsCleared, cost) => {
  const { name } = (kind === 'tower' ? TOWERS : SKILLS)[id];
  // ツリーの節は幅が狭いので、働きの説明は TOWERS・SKILLS の summary を使う
  return { id, parent, name, effect: kind === 'tower' ? '設置物' : 'スキル', kind, currency: kind === 'tower' ? 'gears' : 'gems', needsCleared, costs: [cost] };
};

// 並びは、ツリーの列の順で、同じ値段のときにボットが買う順
export const RESEARCH = [
  boost({ id: 'power', parent: null, name: '火力', effect: `威力 +${POWER_STEP * 100}%`, costs: costsFrom(8, 8) }),
  boost({ id: 'blast', parent: 'power', name: '大爆発', effect: `爆発 +${BLAST_STEP * 100}%`, costs: costsFrom(15, 5) }),
  boost({ id: 'chain', parent: 'blast', name: '誘爆', effect: `誘爆 +${CHAIN_STEP * 100}%`, costs: costsFrom(30, 4) }),
  boost({ id: 'volley', parent: 'chain', name: '一斉発射', effect: `弾 +${VOLLEY_TUBES}`, costs: costsFrom(40, 3) }),
  boost({ id: 'funds', parent: 'power', name: '軍資金', effect: `コイン +${FUNDS_COINS}`, costs: costsFrom(12, 4) }),
  boost({ id: 'wall', parent: 'funds', name: '砦の補強', effect: `砦の HP +${WALL_HP}`, costs: costsFrom(10, 4) }),
  // ほかの強化を買い切ったあとも、負けるたびに強くなれるようにする
  { ...boost({ id: 'master', parent: 'power', name: '極意', effect: `威力 ×${1 + MASTER_STEP}・HP +${MASTER_HP}`, costs: costsFrom(MASTER_COST, MASTER_LEVELS, MASTER_GROWTH) }), needsCleared: MASTER_NEEDS_CLEARED },
  unlock('tower', 'scatter', 'power', 0, 12),
  unlock('tower', 'frost', 'scatter', 1, 24),
  unlock('tower', 'bolt', 'frost', 2, 36),
  unlock('tower', 'mine', 'bolt', 3, 60),
  unlock('tower', 'mortar', 'mine', 4, 200),
  unlock('skill', 'airstrike', 'power', 0, 4),
  unlock('skill', 'freeze', 'airstrike', 1, 20),
  unlock('skill', 'meteor', 'freeze', 3, 60),
  { id: 'crumble', parent: 'freeze', name: 'こなごな', effect: '合わせ技', kind: 'combo', currency: 'gems', needsCleared: 3, costs: [30] },
];

function levelOf(research, { id, costs }) {
  const level = Math.floor(Number(research[id]) || 0);
  return Math.max(0, Math.min(level, costs.length));
}

// 効果の計算では親を見ない。保存データの読み直しを単純にするため
export function researchUnlocked(research, id, cleared = 0) {
  const item = RESEARCH.find((candidate) => candidate.id === id);
  if (!item) return false;
  // 親子が変わる前の保存にある、買ってある節は閉じない
  if (levelOf(research, item) > 0) return true;
  if (cleared < item.needsCleared) return false;
  return item.parent === null || levelOf(research, RESEARCH.find((candidate) => candidate.id === item.parent)) > 0;
}

// 買った設置物かスキルの id。並びは TOWERS・SKILLS の順
export function ownedIds(research, table) {
  return Object.keys(table).filter((id) => RESEARCH.some((item) => item.id === id && levelOf(research, item) > 0));
}

export function researchCost(research, id) {
  const item = RESEARCH.find((candidate) => candidate.id === id);
  return item?.costs[levelOf(research, item)] ?? null;
}

export function researchEffects(research) {
  const levels = Object.fromEntries(RESEARCH.map((item) => [item.id, levelOf(research, item)]));
  return {
    extraTubes: levels.volley * VOLLEY_TUBES,
    blastScale: 1 + levels.blast * BLAST_STEP,
    chainChance: levels.chain * CHAIN_STEP,
    damageScale: (1 + levels.power * POWER_STEP) * (1 + MASTER_STEP) ** levels.master,
    extraCoins: levels.funds * FUNDS_COINS,
    extraHp: levels.wall * WALL_HP + levels.master * MASTER_HP,
    crumble: levels.crumble > 0,
  };
}
