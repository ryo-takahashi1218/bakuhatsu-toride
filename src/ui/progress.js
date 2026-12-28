import { CURRENCIES, STAGES } from '../sim/data.js';
import { nextStart } from '../sim/endless.js';
import { RESEARCH, TOP, researchCost, researchUnlocked } from '../sim/research.js';
import { ENDLESS_RULE } from './save.js';

// 全部クリアしたら、最後のステージの次の番号が無限モード
export const lastOpenStage = ({ cleared }) => Math.min(cleared, STAGES.length);

export function recordResult(save, { stage, won, wave, from, ticks, quit, ...result }) {
  for (const { id } of CURRENCIES) save[id] = Math.min(TOP, save[id] + (result[id] ?? 0));
  save.played = true;
  if (stage === STAGES.length) {
    const start = nextStart(save, { from, wave, ticks, quit });
    Object.assign(save, { best: Math.max(save.best, wave + 1), endlessRule: ENDLESS_RULE, start });
  }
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
