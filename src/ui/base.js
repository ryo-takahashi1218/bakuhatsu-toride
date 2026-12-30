import { CURRENCIES, MONSTERS, STAGES, mainFoeOf, stageOf } from '../sim/data.js';
import { GOAL_SCALE, START_STEP, deepStart, deepestOf, goalOf } from '../sim/endless.js';
import { drawFoe, drawResultArt, iconCanvas } from './art.js';
import { formatAmount } from './number.js';
import { lastOpenStage } from './progress.js';
import { createRecords } from './records.js';
import { createResearchTree, element } from './research-tree.js';
import { currencyIcon } from './wallet.js';

// 防衛中に連打していた指で、そのままボタンを押さないための時間
const RESULT_LOCK_MS = 600;
const ENDLESS_INDEX = STAGES.length;
const POP_ICON_SIZE = 96;
const POP_MS = 1500;
const NEWS_ICON_SIZE = 52;
const NEWS_ICON_SIZE_MANY = 36;
const WALLET_ICON_SIZE = 22;
const GAIN_ICON_SIZE = 20;
const KIND_NAMES = { tower: '設置物', skill: 'スキル', combo: '合わせ技' };

const testId = (id) => document.querySelector(`[data-testid="${id}"]`);

// 研究とステージの選択の画面。防衛のあとは、上に結果を出す
export function createBaseScreen({ sprites, save, persist, onSortie, onSound }) {
  const root = document.getElementById('base-screen');
  const panel = document.getElementById('result-panel');
  const art = document.getElementById('result-art');
  const wallets = CURRENCIES.map(({ id, name }) => {
    const wallet = element('span', `wallet cur-${id}`, document.getElementById('wallets'));
    wallet.append(currencyIcon(sprites, id, WALLET_ICON_SIZE), `${name} `);
    const amount = element('b', '', wallet);
    amount.dataset.testid = id;
    return { id, amount };
  });
  const gains = CURRENCIES.map(({ id, name, how }) => {
    const row = element('li', `cur-${id}`, document.getElementById('result-gains'));
    row.dataset.gain = id;
    row.append(currencyIcon(sprites, id, GAIN_ICON_SIZE), name);
    const amount = element('b', '', row);
    amount.dataset.testid = `result-${id}`;
    element('small', '', row).textContent = how;
    return { id, amount };
  });
  const stageName = testId('stage-name');
  const foe = testId('stage-foe');
  const sortie = document.getElementById('sortie');
  const calm = testId('base-calm');
  let result = null;
  let selected = 0;
  let last = null;
  let startedFrom = 0;
  let from = 0;
  let locked = false;
  let unlockTimer = 0;
  let popTimer = 0;
  const pop = testId('pop');
  const records = createRecords({ save, persist });
  const news = testId('unlock-news');

  const tree = createResearchTree({
    sprites,
    save,
    onBuy: (item) => {
      persist();
      render();
      onSound(item.kind === 'boost' ? 'buy' : 'unlock');
      if (item.kind !== 'boost') showPop(item);
    },
  });

  function showPop(item) {
    clearTimeout(popTimer);
    const icon = iconCanvas(sprites.unlocks.icons[item.id], POP_ICON_SIZE);
    const name = document.createElement('b');
    name.textContent = item.name;
    // 作り直すと、続けて買ったときも演出が最初から動く
    const card = document.createElement('div');
    card.append(icon, name);
    pop.replaceChildren(card);
    pop.hidden = false;
    popTimer = setTimeout(() => {
      pop.hidden = true;
    }, POP_MS);
  }

  function showNews(items = []) {
    news.hidden = items.length === 0;
    if (news.hidden) return;
    onSound('unlock');
    const kinds = [...new Set(items.map(({ kind }) => KIND_NAMES[kind]))];
    news.querySelector('span').textContent = `新しい${kinds.join('・')}が解放できます`;
    news.classList.toggle('many', items.length > 1);
    news.querySelector('ul').replaceChildren(...items.map(({ id, name }) => {
      const row = document.createElement('li');
      const label = document.createElement('b');
      label.textContent = name;
      row.append(iconCanvas(sprites.unlocks.icons[id], items.length > 1 ? NEWS_ICON_SIZE_MANY : NEWS_ICON_SIZE), label);
      return row;
    }));
  }

  const startWave = testId('start-wave');
  const startLabel = startWave.querySelector('b');
  const goalLabel = startWave.querySelector('small');
  const [earlier, later] = startWave.querySelectorAll('button');
  for (const [button, step] of [[earlier, -START_STEP], [later, START_STEP]]) {
    button.addEventListener('click', () => {
      from += step;
      render();
    });
  }

  const stageButtons = [...STAGES, null].map((stage, index) => {
    const button = element('button', 'stage', document.getElementById('stage-list'));
    button.type = 'button';
    button.dataset.testid = stage ? `stage-${index + 1}` : 'stage-endless';
    element('b', '', button).textContent = stage ? index + 1 : '∞';
    const note = element('span', '', button);
    button.addEventListener('click', () => {
      selected = index;
      render();
    });
    return { button, note };
  });

  function sortieLabel() {
    if (!result || selected !== result.next) return '出撃';
    if (result.next === ENDLESS_INDEX && result.stage !== ENDLESS_INDEX) return '無限モードへ';
    return result.next > result.stage ? '次のステージへ' : 'もう一度';
  }

  function render() {
    for (const { id, amount } of wallets) amount.textContent = formatAmount(save[id]);
    tree.render();
    records.refresh();
    const open = lastOpenStage(save);
    stageButtons.forEach(({ button, note }, index) => {
      const opened = index === ENDLESS_INDEX && save.best > 0 ? `最高${save.best}` : '挑戦';
      note.textContent = index > open ? '未開放' : index < save.cleared ? 'クリア' : opened;
      button.disabled = locked || index > open;
      button.setAttribute('aria-pressed', index === selected);
    });
    const { name, endless } = stageOf(selected);
    stageName.textContent = endless ? `無限モード：ウェーブ ${goalOf(save.best)} に届くと、もらえる量 ${GOAL_SCALE} 倍` : `ステージ ${selected + 1}：${name}`;
    const deepest = deepestOf(save);
    startWave.hidden = !endless || deepest === 0;
    stageName.hidden = !startWave.hidden;
    showFoe(endless ? null : mainFoeOf(stageOf(selected)));
    from = Math.max(0, Math.min(deepest, from));
    startLabel.textContent = `ウェーブ ${from + 1} から`;
    goalLabel.textContent = `${goalOf(save.best)} に届くと、もらえる量 ${GOAL_SCALE} 倍`;
    earlier.disabled = locked || from === 0;
    later.disabled = locked || from === deepest;
    sortie.textContent = sortieLabel();
    sortie.disabled = locked;
    calm.disabled = locked;
  }

  function showFoe(kind) {
    foe.hidden = kind === null;
    if (foe.hidden || foe.dataset.kind === kind) return;
    foe.dataset.kind = kind;
    drawFoe(foe.querySelector('canvas'), sprites, kind);
    foe.querySelector('span').textContent = `${MONSTERS[kind].trait}が多い`;
  }

  function lock(value) {
    clearTimeout(unlockTimer);
    locked = value;
    tree.setLocked(value);
    if (!value) return;
    unlockTimer = setTimeout(() => {
      locked = false;
      tree.setLocked(false);
      render();
    }, RESULT_LOCK_MS);
  }

  function showResult(finished) {
    const { stage, won, wave, waves, killed, record, quit } = finished;
    result = { stage, next: won ? stage + 1 : stage };
    selected = result.next;
    const cleared = stage === STAGES.length - 1 ? '全ステージ クリア！' : 'クリア！';
    const lost = record ? '新記録！' : quit ? 'ここまで！' : wave + 1 >= waves - 1 ? 'あと少し！' : 'やられた…';
    testId('result-title').textContent = won ? cleared : lost;
    testId('result-killed').textContent = killed;
    // 同じ所から始めた前の回より、多く倒せたときだけ
    const place = `${stage}:${stage === ENDLESS_INDEX ? startedFrom : 0}`;
    testId('result-more').textContent = last?.place === place && killed > last.killed ? `前回 +${killed - last.killed}` : '';
    last = { place, killed };
    testId('result-wave').textContent = wave + 1;
    testId('result-waves').textContent = waves === Infinity ? '' : `/${waves}`;
    for (const { id, amount } of gains) amount.textContent = formatAmount(finished[id] ?? 0);
    drawResultArt(art, sprites, won || record);
  }

  // finished は resultOf の値。準備だけを出すときは null
  function open(finished) {
    result = null;
    pop.hidden = true;
    showNews(finished?.news);
    selected = lastOpenStage(save);
    if (!finished || finished.stage === ENDLESS_INDEX) from = save.start ?? deepStart(save.best);
    if (finished) showResult(finished);
    panel.hidden = !finished;
    root.classList.toggle('with-result', Boolean(finished));
    // もらい方の説明は、まだ 1 つもクリアしていない人にだけ出す
    root.classList.toggle('brief', Boolean(finished) && save.cleared > 0);
    sortie.dataset.testid = finished ? 'retry' : 'sortie';
    lock(Boolean(finished));
    render();
    tree.open();
  }

  sortie.addEventListener('click', () => {
    tree.close();
    startedFrom = from;
    onSortie(selected, from);
  });

  return { open, refresh: render };
}
