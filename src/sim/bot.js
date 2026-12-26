import { PADS } from './data.js';
import { createRun, padAction, resultOf, step } from './run.js';

export function botInput(run) {
  let cheapest = -1;
  let cheapestCost = Infinity;
  for (let pad = 0; pad < PADS.length; pad++) {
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

export function playRun(stageIndex, seed, inputOf = botInput) {
  const run = createRun(stageIndex, seed);
  while (!run.ended) step(run, inputOf(run));
  return resultOf(run);
}
