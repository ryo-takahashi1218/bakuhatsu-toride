// タイトルのバージョンと、アップデート情報の窓
import { keepUnits } from './number.js';
import { RELEASES, VERSION } from './releases.js';
import { element } from './research-tree.js';

export function createUpdates({ save, persist }) {
  const open = document.querySelector('[data-testid="title-updates"]');
  const badge = open.querySelector('.new');
  const dialog = document.getElementById('updates');
  const list = document.getElementById('update-list');
  document.querySelector('[data-testid="version"]').textContent = `Ver. ${VERSION}`;
  // 初めての人には、全部が新しいので付けない
  badge.hidden = !save.played || save.seen === VERSION;

  for (const { version, date, changes } of RELEASES) {
    const item = element('li', '', list);
    const head = element('h3', '', item);
    head.textContent = `Ver. ${version}`;
    element('time', '', head).textContent = date.replaceAll('-', '/');
    const lines = element('ul', '', item);
    for (const change of changes) element('li', '', lines).textContent = keepUnits(change);
  }

  open.addEventListener('click', () => {
    dialog.showModal();
    list.scrollTop = 0;
    if (save.seen === VERSION) return;
    save.seen = VERSION;
    badge.hidden = true;
    persist();
  });
  document.querySelector('[data-testid="updates-close"]').addEventListener('click', () => dialog.close());
}
