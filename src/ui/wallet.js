// 成長アイテムの絵と、防衛中にもらった量の表示
import { CURRENCIES } from '../sim/data.js';
import { iconCanvas } from './art.js';
import { formatAmount } from './number.js';

const HUD_ICON_SIZE = 18;
const BUMP_SCALE = 1.25;
const BUMP_MS = 180;

export function currencyIcon(sprites, id, size) {
  const canvas = iconCanvas(sprites.unlocks.currencies[id], size, 'currency');
  canvas.dataset.currency = id;
  return canvas;
}

export function createEarnings(root, sprites) {
  const views = CURRENCIES.map(({ id, name }) => {
    const row = document.createElement('div');
    row.className = `earned cur-${id}`;
    row.setAttribute('aria-label', name);
    const amount = document.createElement('b');
    amount.dataset.testid = `earned-${id}`;
    row.append(currencyIcon(sprites, id, HUD_ICON_SIZE), amount);
    root.append(row);
    return { id, row, amount, value: null, bump: null };
  });

  return {
    start() {
      for (const view of views) view.value = null;
    },
    update(earned) {
      for (const view of views) {
        const value = earned[view.id];
        if (value === view.value) continue;
        const grew = view.value !== null && value > view.value;
        view.value = value;
        view.amount.textContent = formatAmount(value);
        if (!grew || view.bump?.playState === 'running') continue;
        view.bump = view.row.animate([{ transform: 'scale(1)' }, { transform: `scale(${BUMP_SCALE})` }, { transform: 'scale(1)' }], BUMP_MS);
      }
    },
  };
}
