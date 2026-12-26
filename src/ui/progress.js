import { CURRENCIES, STAGES } from '../sim/data.js';
import { RESEARCH, researchCost, researchUnlocked } from '../sim/research.js';

export const lastOpenStage = ({ cleared }) => Math.min(cleared, STAGES.length - 1);

export function recordResult(save, { stage, won, ...result }) {
  for (const { id } of CURRENCIES) save[id] += result[id] ?? 0;
  save.played = true;
  if (won) save.cleared = Math.max(save.cleared, stage + 1);
}

// 今の持ち分で買える、まだ持っていない設置物とスキル
export const buyableUnlocks = (save) => RESEARCH.filter((item) => {
  const cost = researchCost(save.research, item.id);
  return item.kind !== 'boost' && cost !== null && cost <= save[item.currency]
    && researchUnlocked(save.research, item.id, save.cleared);
});

export function buyResearch(save, id) {
  const cost = researchCost(save.research, id);
  const { currency } = RESEARCH.find((item) => item.id === id) ?? {};
  if (!researchUnlocked(save.research, id, save.cleared) || cost === null || cost > save[currency]) return false;
  save[currency] -= cost;
  save.research[id] = (save.research[id] ?? 0) + 1;
  return true;
}
