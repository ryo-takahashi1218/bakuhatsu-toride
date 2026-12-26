import { STAGES } from '../sim/data.js';
import { RESEARCH, researchCost, researchUnlocked } from '../sim/research.js';
import { CURRENCIES, SKILLS, TOWERS } from '../sim/data.js';
import { drawResultArt, iconCanvas } from './art.js';
import { buyResearch, lastOpenStage } from './progress.js';
import { layoutTree } from './tree.js';
import { currencyIcon } from './wallet.js';

// 防衛中に連打していた指で、そのままボタンを押さないための時間
const RESULT_LOCK_MS = 600;
const CELL_SIZE = 100;
const NODE_ICON_SIZE = 30;
const POP_ICON_SIZE = 96;
const POP_MS = 1500;
const NEWS_ICON_SIZE = 52;
const NEWS_ICON_SIZE_MANY = 36;
const PRICE_ICON_SIZE = 14;
const WALLET_ICON_SIZE = 22;
const GAIN_ICON_SIZE = 20;
const currencyName = (id) => CURRENCIES.find((currency) => currency.id === id).name;
const KIND_NAMES = { tower: '設置物', skill: 'スキル', combo: '合わせ技' };
const COMBO_SUMMARIES = { crumble: '止まった敵は、大きい爆発で 2 倍くだける' };
const summaryOf = ({ id, kind, effect }) => ({ tower: TOWERS[id]?.summary, skill: SKILLS[id]?.summary, combo: COMBO_SUMMARIES[id] }[kind] ?? effect);
// 横の列を 5 つに抑えて、幅の狭い画面でも名前が読めるようにする
const BESIDE_ROOT = ['master'];
// 丸がこれより多いと節の幅に入らないので、数字にする
const MAX_PIPS = 5;
const SVG_NS = 'http://www.w3.org/2000/svg';

const testId = (id) => document.querySelector(`[data-testid="${id}"]`);

// 親と子の節を結ぶ線。節の並びを CELL_SIZE の升目とみなし、段の間で折って別の節を横切らないように引く
function branch(svg, from, to) {
  const center = (cell) => (cell - 0.5) * CELL_SIZE;
  const [x1, y1, x2, y2] = [center(from.column), center(from.row), center(to.column), center(to.row)];
  const bend = y1 === y2 ? y1 : y1 + CELL_SIZE / 2;
  const line = document.createElementNS(SVG_NS, 'polyline');
  line.setAttribute('points', `${x1},${y1} ${x1},${bend} ${x2},${bend} ${x2},${y2}`);
  svg.append(line);
  return line;
}

function flash(node) {
  node.classList.remove('bought');
  // 外してすぐ付けると演出がやり直されないので、いちど反映させる
  node.getBoundingClientRect();
  node.classList.add('bought');
}

function element(tag, className, parent) {
  const node = document.createElement(tag);
  node.className = className;
  parent.append(node);
  return node;
}

// 研究とステージの選択の画面。防衛のあとは、上に結果を出す
export function createBaseScreen({ sprites, save, persist, onSortie }) {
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
  const sortie = document.getElementById('sortie');
  const calm = testId('base-calm');
  let result = null;
  let selected = 0;
  let locked = false;
  let unlockTimer = 0;
  let popTimer = 0;
  const info = testId('node-info');
  const pop = testId('pop');
  const news = testId('unlock-news');
  const scroller = testId('tree');

  const tree = document.getElementById('research-list');
  const lines = document.getElementById('research-lines');
  const { cells, rows, columns } = layoutTree(RESEARCH, BESIDE_ROOT);
  // 親が子の間に来られるように、1 列を 2 つに割って節に 2 つ分を使わせる
  tree.style.gridTemplateColumns = `repeat(${columns * 2}, minmax(0, 1fr))`;
  lines.setAttribute('viewBox', `0 0 ${columns * CELL_SIZE} ${rows * CELL_SIZE}`);
  const researchButtons = RESEARCH.map((item) => {
    const button = element('button', 'research', tree);
    button.type = 'button';
    button.dataset.testid = `research-${item.id}`;
    const unlock = item.kind !== 'boost';
    let icon = null;
    let unknown = null;
    if (unlock) {
      button.classList.add('unlock', item.kind);
      icon = iconCanvas(sprites.unlocks.icons[item.id], NODE_ICON_SIZE);
      button.append(icon);
    }
    if (item.needsCleared > 0) {
      unknown = element('span', 'unknown', button);
      unknown.textContent = `ステージ ${item.needsCleared}\nクリアで解放`;
    }
    const cell = cells.get(item.id);
    button.style.gridRow = cell.row;
    button.style.gridColumn = `${Math.round(cell.column * 2) - 1} / span 2`;
    const name = element('b', 'name', button);
    name.textContent = item.name;
    element('span', 'effect', button).textContent = item.effect.replace('・', '\n');
    const pips = element('span', 'pips', button);
    const price = element('span', `price cur-${item.currency}`, button);
    const priceIcon = currencyIcon(sprites, item.currency, PRICE_ICON_SIZE);
    const priceText = document.createElement('span');
    price.append(priceIcon, priceText);
    const line = item.parent ? branch(lines, cells.get(item.parent), cell) : null;
    for (const node of [button, line]) node?.addEventListener('animationend', () => node.classList.remove('bought'));
    button.addEventListener('click', () => {
      if (!buyResearch(save, item.id)) return;
      persist();
      render();
      flash(button);
      if (line) flash(line);
      if (!unlock) return;
      describe(item);
      showPop(item);
    });
    return { item, button, pips, priceIcon, priceText, line, name, icon, unknown };
  });

  const isHidden = (item) => save.cleared < item.needsCleared && !save.research[item.id];

  function describe(item) {
    info.hidden = false;
    info.textContent = isHidden(item)
      ? `ステージ ${item.needsCleared} クリアで解放：${summaryOf(item)}`
      : `${item.name}：${summaryOf(item)}`;
  }

  // 押せない節は click が起きないので、触った位置から節を探して説明を出す
  tree.addEventListener('click', ({ clientX, clientY }) => {
    const hit = researchButtons.find(({ item, button }) => {
      const rect = button.getBoundingClientRect();
      return (item.kind !== 'boost' || item.needsCleared > 0) && clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
    });
    if (hit) describe(hit.item);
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

  // いま買える節を、ツリーの真ん中に持ってくる。設置物とスキルを先に見せる
  function scrollToReady() {
    const ready = researchButtons.filter(({ button }) => button.classList.contains('ready'));
    const target = ready.find(({ item }) => item.kind !== 'boost')
      ?? ready.sort((a, b) => a.button.offsetTop - b.button.offsetTop)[0];
    scroller.scrollTop = 0;
    if (!target) return;
    const offset = target.button.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    scroller.scrollTop = offset - (scroller.clientHeight - target.button.offsetHeight) / 2;
  }

  const stageButtons = STAGES.map((_, index) => {
    const button = element('button', 'stage', document.getElementById('stage-list'));
    button.type = 'button';
    button.dataset.testid = `stage-${index + 1}`;
    element('b', '', button).textContent = index + 1;
    const note = element('span', '', button);
    button.addEventListener('click', () => {
      selected = index;
      render();
    });
    return { button, note };
  });

  function sortieLabel() {
    if (!result || selected !== result.next) return '出撃';
    return result.next > result.stage ? '次のステージへ' : 'もう一度';
  }

  function render() {
    for (const { id, amount } of wallets) amount.textContent = save[id];
    for (const { item, button, pips, priceIcon, priceText, line, name, unknown } of researchButtons) {
      const money = save[item.currency];
      const level = save.research[item.id] ?? 0;
      const cost = researchCost(save.research, item.id);
      const open = researchUnlocked(save.research, item.id, save.cleared);
      const buyable = open && cost !== null && cost <= money;
      const owned = item.kind !== 'boost' && level > 0;
      priceText.textContent = owned ? '入手ずみ' : cost ?? '最大';
      priceIcon.hidden = owned || cost === null;
      const priceLabel = priceIcon.hidden ? priceText.textContent : `${currencyName(item.currency)} ${cost}`;
      pips.textContent = item.costs.length > MAX_PIPS
        ? `${level}/${item.costs.length}`
        : '●'.repeat(level) + '○'.repeat(item.costs.length - level);
      button.dataset.level = level;
      button.setAttribute('aria-label', `${item.name}、${item.effect}、${level}/${item.costs.length}段、${priceLabel}${open ? '' : '、未解放'}`);
      if (unknown) {
        const hidden = isHidden(item);
        button.classList.toggle('mystery', hidden);
        name.textContent = hidden ? '？' : item.name;
        if (hidden) button.setAttribute('aria-label', `？、${unknown.textContent}`);
      }
      button.classList.toggle('locked', !open);
      button.classList.toggle('max', cost === null);
      button.classList.toggle('short', open && cost !== null && cost > money);
      button.classList.toggle('ready', buyable);
      button.disabled = locked || !buyable;
      line?.classList.toggle('lit', level > 0);
    }
    const open = lastOpenStage(save);
    stageButtons.forEach(({ button, note }, index) => {
      note.textContent = index > open ? '未開放' : index < save.cleared ? 'クリア' : '挑戦';
      button.disabled = locked || index > open;
      button.setAttribute('aria-pressed', index === selected);
    });
    stageName.textContent = `ステージ ${selected + 1}：${STAGES[selected].name}`;
    sortie.textContent = sortieLabel();
    sortie.disabled = locked;
    calm.disabled = locked;
  }

  function lock(value) {
    clearTimeout(unlockTimer);
    locked = value;
    if (!value) return;
    unlockTimer = setTimeout(() => {
      locked = false;
      render();
    }, RESULT_LOCK_MS);
  }

  function showResult(finished) {
    const { stage, won, wave, killed } = finished;
    result = { stage, next: won ? Math.min(stage + 1, STAGES.length - 1) : stage };
    selected = result.next;
    const cleared = stage === STAGES.length - 1 ? '全ステージ クリア！' : 'クリア！';
    testId('result-title').textContent = won ? cleared : 'やられた…';
    testId('result-killed').textContent = killed;
    testId('result-wave').textContent = wave + 1;
    for (const { id, amount } of gains) amount.textContent = finished[id] ?? 0;
    drawResultArt(art, sprites, won);
  }

  // finished は resultOf の値。準備だけを出すときは null
  function open(finished) {
    result = null;
    info.hidden = true;
    pop.hidden = true;
    showNews(finished?.news);
    selected = lastOpenStage(save);
    if (finished) showResult(finished);
    panel.hidden = !finished;
    root.classList.toggle('with-result', Boolean(finished));
    sortie.dataset.testid = finished ? 'retry' : 'sortie';
    lock(Boolean(finished));
    // 光り終わる前に画面を閉じると animationend が来ない
    for (const { button, line } of researchButtons) {
      button.classList.remove('bought');
      line?.classList.remove('bought');
    }
    render();
    scrollToReady();
  }

  sortie.addEventListener('click', () => onSortie(selected));

  return { open, refresh: render };
}
