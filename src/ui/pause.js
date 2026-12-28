// 防衛中の一時停止の窓。続ける・設定・ここで終わる
import { CURRENCIES } from '../sim/data.js';
import { formatAmount } from './number.js';
import { element } from './research-tree.js';
import { currencyIcon } from './wallet.js';

const ICON_SIZE = 20;
const QUIT_TEXT = 'ここで終わる';
const QUIT_AGAIN_TEXT = 'もう一度タップで終わる';

const testId = (id) => document.querySelector(`[data-testid="${id}"]`);

export function createPause({ sprites, earned, canOpen, onQuit }) {
  const dialog = document.getElementById('pause');
  const quit = testId('pause-quit');
  const amounts = CURRENCIES.map(({ id, name }) => {
    const item = element('li', `cur-${id}`, document.getElementById('pause-gains'));
    item.append(currencyIcon(sprites, id, ICON_SIZE), `${name} `);
    return { id, amount: element('b', '', item) };
  });
  let asked = false;

  function ask(value) {
    asked = value;
    quit.textContent = value ? QUIT_AGAIN_TEXT : QUIT_TEXT;
    quit.classList.toggle('asked', value);
  }

  function open() {
    if (dialog.open || !canOpen()) return;
    const now = earned();
    for (const { id, amount } of amounts) amount.textContent = `+${formatAmount(now[id])}`;
    ask(false);
    dialog.showModal();
  }

  testId('pause-open').addEventListener('click', open);
  testId('pause-resume').addEventListener('click', () => dialog.close());
  quit.addEventListener('click', () => {
    if (!asked) return ask(true);
    dialog.close();
    onQuit();
  });

  return { open, close: () => dialog.close(), isOpen: () => dialog.open };
}
