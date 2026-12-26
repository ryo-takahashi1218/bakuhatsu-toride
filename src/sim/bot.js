import { STAGES } from './data.js';
import { RESEARCH, researchCost, researchUnlocked } from './research.js';
import { createRng } from './rng.js';
import { createRun, padAction, resultOf, step } from './run.js';

const MAX_LOSSES_PER_STAGE = 30;
const SEED_RANGE = 2 ** 32;

export function botInput(run) {
  let cheapest = -1;
  let cheapestCost = Infinity;
  for (let pad = 0; pad < run.stage.pads.length; pad++) {
    const action = padAction(run, pad);
    if (!action) continue;
    if (action.type === 'build') return { tapPad: action.affordable ? pad : -1 };
    if (action.cost < cheapestCost) {
      cheapest = pad;
      cheapestCost = action.cost;
    }
  }
  return { tapPad: cheapestCost <= run.coins ? cheapest : -1 };
}

export function playRun(stageIndex, seed, inputOf = botInput, research = {}) {
  const run = createRun(stageIndex, seed, research);
  while (!run.ended) step(run, inputOf(run));
  return resultOf(run);
}

// 買えるものが無くなるまで安い順に買い、残ったコアを返す
function buyResearch(research, cores) {
  for (;;) {
    let cheapest = null;
    let cheapestCost = Infinity;
    for (const { id } of RESEARCH) {
      const cost = researchCost(research, id);
      if (cost !== null && cost < cheapestCost && researchUnlocked(research, id)) {
        cheapest = id;
        cheapestCost = cost;
      }
    }
    if (cheapestCost > cores) return cores;
    cores -= cheapestCost;
    research[cheapest] = (research[cheapest] ?? 0) + 1;
  }
}

export function playCampaign(seed) {
  const nextSeed = createRng(seed);
  const research = {};
  const log = [];
  let cores = 0;
  for (let stage = 0; stage < STAGES.length; stage++) {
    let losses = 0;
    let won = false;
    while (!won) {
      if (losses === MAX_LOSSES_PER_STAGE) return log;
      const result = playRun(stage, Math.floor(nextSeed() * SEED_RANGE), botInput, research);
      won = result.won;
      if (!won) losses += 1;
      cores = buyResearch(research, cores + result.cores);
      log.push({ stage, won, ticks: result.ticks, cores: result.cores, research: { ...research } });
    }
  }
  return log;
}
