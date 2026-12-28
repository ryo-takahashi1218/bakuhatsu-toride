// 防衛中のカード。needs は、その設置物かスキルを持っているときだけ出す id（'skill' はどれかのスキル）
import { MINE_CARD_EXTRA } from './data.js';

const card = (id, needs, name, effect, apply) => ({ id, needs, name, effect, apply });
// 重ねても効果が変わらないので、選んだら候補から外す
const once = (item) => ({ ...item, once: true });
const perk = (key, value) => (run) => {
  run.perks[key] = value;
};
const stack = (key, value) => (run) => {
  run.perks[key] += value;
};

const TWIN_DAMAGE = 0.35;
const PIERCE_DAMAGE = 1.3;
const SHATTER_DAMAGE = 40;
const SHATTER_BLAST = 40;
const ICELOCK_TICKS = 30;
const STAR_CHANCE = 0.08;
// 倒した敵の最大 HP に掛ける。どのステージでも同じように効かせるため
const STAR_SHARE = 0.5;
const STAR_BLAST = 60;
const STAR_TICKS = 30;
const BOUNTY_RATE = 0.5;
const CHARGE_RATE = 0.5;
const REPAIR_SHARE = 0.4;
const REPAIR_MAX_SHARE = 0.2;
const OFFER_SIZE = 3;
// 選んだことのあるカードの出やすさ
const TAKEN_WEIGHT = 0.2;

export const CARDS = [
  once(card('twin', 'missile', '二度爆発', 'ミサイルの爆発が 2 回起きる', perk('twin', TWIN_DAMAGE))),
  card('salvo', 'missile', '追いうち弾', 'ミサイルが 1 本増える', stack('salvo', 1)),
  card('push', 'missile', '爆風', '爆発の押し戻しが 2 倍', stack('push', 1)),
  once(card('pierce', 'scatter', 'つらぬき弾', 'バラマキ砲の威力が 1.3 倍で、固い敵にも効く', perk('pierce', PIERCE_DAMAGE))),
  card('shatter', 'frost', '砕ける氷', '遅い敵は倒すと砕けて周りも傷つく', (run) => {
    run.perks.shatter += SHATTER_DAMAGE;
    run.perks.shatterBlast = SHATTER_BLAST;
  }),
  card('icelock', 'frost', '凍てつく霧', 'コオリ砲が当たった敵を一瞬止める', stack('icelock', ICELOCK_TICKS)),
  once(card('rebound', 'bolt', 'こだま電撃', '電撃がもう一度飛ぶ', perk('rebound', true))),
  once(card('doublemine', 'mine', '二枚仕掛け', '地雷を一度に 2 つ置き、上限も 2 倍', perk('mines', MINE_CARD_EXTRA))),
  once(card('cluster', 'mortar', '子だね弾', 'オオヅツの爆発のあと 4 つ弾ける', perk('cluster', 1))),
  once(card('carpet', 'airstrike', 'じゅうたん空爆', '空爆の爆弾が 2 倍', perk('carpet', 1))),
  card('charge', 'skill', '早だめ', 'スキルが 1.5 倍の速さでたまる', stack('charge', CHARGE_RATE)),
  card('star', null, '星くず', '敵を倒すと、たまに小さい隕石', (run) => {
    run.perks.starChance += STAR_CHANCE;
    Object.assign(run.perks, { starShare: STAR_SHARE, starBlast: STAR_BLAST, starTicks: STAR_TICKS });
  }),
  card('bounty', null, 'ごほうび', '倒したときのコインが 1.5 倍', stack('bounty', BOUNTY_RATE)),
  card('repair', null, '砦の修理', '砦の HP を 40% 回復し、上限 +20%', ({ fort }) => {
    const { maxHp } = fort;
    fort.maxHp += Math.round(maxHp * REPAIR_MAX_SHARE);
    fort.hp = Math.min(fort.maxHp, fort.hp + Math.round(maxHp * REPAIR_SHARE));
  }),
];

export const createPerks = () => ({
  twin: 0, salvo: 0, push: 0, pierce: 0, shatter: 0, shatterBlast: 0, icelock: 0, rebound: false, mines: 0,
  cluster: 0, carpet: 0, charge: 0, starChance: 0, starShare: 0, starBlast: 0, starTicks: 0, bounty: 0,
});

function owns(run, needs) {
  if (!needs) return true;
  if (needs === 'skill') return run.skills.length > 0;
  if (run.skills.some((skill) => skill.id === needs)) return true;
  // 台座が埋まると建て替えられないので、建てた種類だけにする
  if (run.towers.every(Boolean)) return run.towers.some((tower) => tower.type === needs);
  return run.unlockedTowers.includes(needs);
}

export function drawOffer(run) {
  const size = OFFER_SIZE + run.effects.moreCards;
  const pool = CARDS.filter((candidate) => owns(run, candidate.needs) && !(candidate.once && run.takenCards.includes(candidate.id)));
  const offer = [];
  while (offer.length < size && pool.length > 0) {
    const weights = pool.map(({ id }) => (run.takenCards.includes(id) ? TAKEN_WEIGHT : 1));
    let rest = run.cardRng() * weights.reduce((sum, weight) => sum + weight, 0);
    let i = 0;
    while (i < pool.length - 1 && rest >= weights[i]) rest -= weights[i++];
    const [picked] = pool.splice(i, 1);
    const gold = !picked.once && run.effects.goldCard > 0 && run.nodeRng() < run.effects.goldCard;
    offer.push(gold ? { ...picked, gold } : picked);
  }
  return offer;
}

export function takeCard(run, index) {
  const chosen = run.offer?.[index];
  if (!chosen) return;
  chosen.apply(run);
  if (chosen.gold) chosen.apply(run);
  run.takenCards.push(chosen.id);
  run.offer = null;
  run.events.push({ type: 'card', id: chosen.id });
}
