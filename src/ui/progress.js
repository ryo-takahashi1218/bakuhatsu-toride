import { STAGES } from '../sim/data.js';
import { researchCost, researchUnlocked } from '../sim/research.js';

export const lastOpenStage = ({ cleared }) => Math.min(cleared, STAGES.length - 1);

export function recordResult(save, { stage, won, cores }) {
  save.cores += cores;
  save.played = true;
  if (won) save.cleared = Math.max(save.cleared, stage + 1);
}

export function buyResearch(save, id) {
  const cost = researchCost(save.research, id);
  if (!researchUnlocked(save.research, id) || cost === null || cost > save.cores) return false;
  save.cores -= cost;
  save.research[id] = (save.research[id] ?? 0) + 1;
  return true;
}
