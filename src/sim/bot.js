import { CURRENCIES, STAGES } from './data.js';
import { RESEARCH, researchCost, researchUnlocked } from './research.js';
import { createRng } from './rng.js';
import { createRun, padAction, resultOf, step } from './run.js';

const MAX_LOSSES_PER_STAGE = 30;
const SEED_RANGE = 2 ** 32;

// この数より敵が多いときにスキルを使う
const SKILL_CROWD = 40;
const CARD_ORDER = [
  'twin', 'salvo', 'doublemine', 'rebound', 'cluster', 'shatter', 'carpet', 'pierce', 'star', 'charge', 'icelock', 'bounty',
  'push', 'repair',
];

function pickCard(run) {
  const built = (needs) => !needs || run.towers.some((tower) => tower?.type === needs)
    || run.skills.some((skill) => needs === 'skill' || skill.id === needs);
  for (const id of CARD_ORDER) {
    const index = run.offer.findIndex((card) => card.id === id && built(card.needs));
    if (index >= 0) return index;
  }
  return 0;
}

function pickSkill(run) {
  const ready = run.skills.find((skill) => skill.ready);
  if (!ready) return undefined;
  const alive = run.monsters.reduce((sum, m) => sum + (m.alive ? 1 : 0), 0);
  return alive >= SKILL_CROWD ? ready.id : undefined;
}

// ミサイル砲を 1 つおきにして、間にほかの種類を、新しく解放したものから順にまぜる
function mixedType(run) {
  const others = run.unlockedTowers.length - 1;
  const built = run.towers.filter(Boolean).length;
  return built % 2 === 0 || others === 0 ? 'missile' : run.unlockedTowers[others - (((built - 1) / 2) % others)];
}

export function botInput(run) {
  if (run.offer) return { tapPad: -1, card: pickCard(run) };
  const skill = pickSkill(run);
  const buildType = mixedType(run);
  let cheapest = -1;
  let cheapestCost = Infinity;
  for (let pad = 0; pad < run.stage.pads.length; pad++) {
    const action = padAction(run, pad, buildType);
    if (!action) continue;
    if (action.type === 'build') return { tapPad: action.affordable ? pad : -1, buildType, skill };
    if (action.cost < cheapestCost) {
      cheapest = pad;
      cheapestCost = action.cost;
    }
  }
  return { tapPad: cheapestCost <= run.coins ? cheapest : -1, buildType, skill };
}

export function playRun(stageIndex, seed, inputOf = botInput, research = {}, options = {}) {
  const run = createRun(stageIndex, seed, research, options);
  while (!run.ended) step(run, inputOf(run));
  return resultOf(run);
}

// それぞれの財布で買える中の一番安いものを、買えるものが無くなるまで買う
function buyResearch(research, purse, cleared) {
  for (;;) {
    let best = null;
    let bestCost = Infinity;
    for (const item of RESEARCH) {
      const cost = researchCost(research, item.id);
      if (cost !== null && cost <= purse[item.currency] && cost < bestCost && researchUnlocked(research, item.id, cleared)) {
        best = item;
        bestCost = cost;
      }
    }
    if (!best) return;
    purse[best.currency] -= bestCost;
    research[best.id] = (research[best.id] ?? 0) + 1;
  }
}

export function playCampaign(seed, inputOf = botInput) {
  const nextSeed = createRng(seed);
  const research = {};
  const log = [];
  const purse = Object.fromEntries(CURRENCIES.map(({ id }) => [id, 0]));
  for (let stage = 0; stage < STAGES.length; stage++) {
    let losses = 0;
    let won = false;
    while (!won) {
      if (losses === MAX_LOSSES_PER_STAGE) return log;
      // カードは、防衛を一度終えてから出る
      const options = { cards: log.length > 0 };
      const run = createRun(stage, Math.floor(nextSeed() * SEED_RANGE), research, options);
      while (!run.ended) step(run, inputOf(run));
      const result = resultOf(run);
      won = result.won;
      if (!won) losses += 1;
      for (const { id } of CURRENCIES) purse[id] += result[id];
      buyResearch(research, purse, won ? stage + 1 : stage);
      log.push({ stage, won, ticks: result.ticks, cores: result.cores, gears: result.gears, gems: result.gems, research: { ...research } });
    }
  }
  return log;
}
