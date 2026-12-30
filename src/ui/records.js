// 積み上がる記録と、節目の星。強さには影響しない
import { formatAmount } from './number.js';
import { element } from './research-tree.js';

const COUNT_MAX = Number.MAX_SAFE_INTEGER;

export const RECORDS = [
  { id: 'kills', name: '倒した数', unit: '体', steps: [1_000, 10_000, 100_000, 500_000, 2_000_000] },
  { id: 'most', name: '1 回で倒した数', unit: '体', steps: [500, 1_000, 2_000, 4_000, 8_000] },
  { id: 'combo', name: '連続で倒した数', unit: '体', steps: [50, 100, 300, 500, 1_000] },
  { id: 'runs', name: '防衛した回数', unit: '回', steps: [3, 10, 30, 100, 300] },
  { id: 'best', name: '無限モードの最高ウェーブ', unit: '', steps: [10, 30, 60, 100, 150] },
];
const COUNTED = RECORDS.filter(({ id }) => id !== 'best');

// 0 のものは持たない。すべて 0 なら空
export function normalizeRecords(records) {
  const counts = COUNTED.map(({ id }) => [id, Number.isFinite(records?.[id]) ? Math.min(COUNT_MAX, Math.floor(records[id])) : 0]);
  return Object.fromEntries(counts.filter(([, count]) => count > 0));
}

export function addRecords(save, { killed, combo }) {
  const old = save.records ?? {};
  save.records = normalizeRecords({
    kills: (old.kills ?? 0) + killed,
    most: Math.max(old.most ?? 0, killed),
    combo: Math.max(old.combo ?? 0, combo),
    runs: (old.runs ?? 0) + 1,
  });
}

export function recordRows(save) {
  return RECORDS.map(({ id, name, unit, steps }) => {
    const value = (id === 'best' ? save.best : save.records?.[id]) ?? 0;
    const stars = steps.filter((step) => value >= step).length;
    return { id, name, unit, value, stars, max: steps.length, next: steps[stars] ?? null };
  });
}

export const starsOf = (save) => recordRows(save).reduce((sum, { stars }) => sum + stars, 0);

export function createRecords({ save, persist }) {
  const open = document.querySelector('[data-testid="records-open"]');
  const count = open.querySelector('small');
  const badge = open.querySelector('.new');
  const dialog = document.getElementById('records');
  const list = document.getElementById('record-list');

  function refresh() {
    const stars = starsOf(save);
    count.textContent = `★${stars}`;
    badge.hidden = stars <= (save.starsSeen ?? 0);
    count.hidden = !badge.hidden;
  }

  open.addEventListener('click', () => {
    list.replaceChildren();
    for (const { name, unit, value, stars, max, next } of recordRows(save)) {
      const item = element('li', '', list);
      const head = element('p', '', item);
      element('span', '', head).textContent = name;
      element('b', '', head).textContent = `${formatAmount(value)}${unit && ` ${unit}`}`;
      const foot = element('p', '', item);
      const row = element('span', 'stars', foot);
      row.setAttribute('aria-label', `星 ${stars} 個`);
      row.textContent = '★'.repeat(stars) + '☆'.repeat(max - stars);
      element('small', '', foot).textContent = next === null ? '全部とった' : `次の ★ は ${formatAmount(next)}${unit && ` ${unit}`}`;
    }
    dialog.showModal();
    if (starsOf(save) <= (save.starsSeen ?? 0)) return;
    save.starsSeen = starsOf(save);
    refresh();
    persist();
  });
  document.querySelector('[data-testid="records-close"]').addEventListener('click', () => dialog.close());
  return { refresh };
}
