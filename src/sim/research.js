const COST_GROWTH = 1.7;
const VOLLEY_TUBES = 1;
const BLAST_STEP = 0.1;
const CHAIN_STEP = 0.15;
const POWER_STEP = 0.25;
const FUNDS_COINS = 25;
const WALL_HP = 3;

const costsFrom = (first, count) => Array.from({ length: count }, (_, i) => Math.round(first * COST_GROWTH ** i));

// 並びは、同じ値段のときにボットが買う順
export const RESEARCH = [
  { id: 'volley', parent: 'power', name: '一斉発射', effect: `ミサイル +${VOLLEY_TUBES} 本`, costs: costsFrom(40, 3) },
  { id: 'blast', parent: 'power', name: '大爆発', effect: `爆発の半径 +${BLAST_STEP * 100}%`, costs: costsFrom(15, 5) },
  { id: 'chain', parent: 'blast', name: '誘爆', effect: `誘爆の確率 +${CHAIN_STEP * 100}%`, costs: costsFrom(30, 4) },
  { id: 'power', parent: null, name: '火力', effect: `威力 +${POWER_STEP * 100}%`, costs: costsFrom(8, 8) },
  { id: 'funds', parent: 'power', name: '軍資金', effect: `開始コイン +${FUNDS_COINS}`, costs: costsFrom(12, 4) },
  { id: 'wall', parent: 'funds', name: '砦の補強', effect: `砦の HP +${WALL_HP}`, costs: costsFrom(10, 4) },
];

function levelOf(research, { id, costs }) {
  const level = Math.floor(Number(research[id]) || 0);
  return Math.max(0, Math.min(level, costs.length));
}

// 効果の計算では親を見ない。保存データの読み直しを単純にするため
export function researchUnlocked(research, id) {
  const item = RESEARCH.find((candidate) => candidate.id === id);
  if (!item) return false;
  return item.parent === null || levelOf(research, RESEARCH.find((candidate) => candidate.id === item.parent)) > 0;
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
    damageScale: 1 + levels.power * POWER_STEP,
    extraCoins: levels.funds * FUNDS_COINS,
    extraHp: levels.wall * WALL_HP,
  };
}
