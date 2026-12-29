// スキルツリー：枝のタブ、枝ごとの節、「おすすめ」の帯
import { CURRENCIES, SKILLS, STAGES, TOWERS } from '../sim/data.js';
import { BRANCHES, RESEARCH, WIDE, researchCost, researchUnlocked } from '../sim/research.js';
import { iconCanvas } from './art.js';
import { formatPrice } from './number.js';
import { buyResearch } from './progress.js';
import { totalText } from './totals.js';
import { layoutTree } from './tree.js';
import { currencyIcon } from './wallet.js';

const CELL_SIZE = 100;
const NODE_ICON_SIZE = 30;
const PRICE_ICON_SIZE = 14;
// 丸がこれより多いと節の幅に入らないので、数字にする
const MAX_PIPS = 5;
// 列がこれより少ない枝は、説明の字を大きくできる
const WIDE_COLUMNS = 3;
const HOLD_MS = 400;
const HOLD_REPEAT_MS = 70;
// おまかせは何十段も買うので、続けるほど速くする
const AUTO_FASTEST_MS = 25;
// 1 回の防衛で買う節が 20 種類ほどになるころから、おまかせを出す
const AUTO_CLEARED = 3;
const SVG_NS = 'http://www.w3.org/2000/svg';
const COMBO_SUMMARIES = { crumble: '止まった敵は、大きい爆発で 2 倍くだける' };

const testId = (id) => document.querySelector(`[data-testid="${id}"]`);
const currencyName = (id) => CURRENCIES.find((currency) => currency.id === id).name;
const itemOf = (id) => RESEARCH.find((item) => item.id === id);
const summaryOf = ({ id, kind, effect }) => ({ tower: TOWERS[id]?.summary, skill: SKILLS[id]?.summary, combo: COMBO_SUMMARIES[id] }[kind] ?? effect);
const isUnlock = ({ kind }) => kind !== 'boost';

export function element(tag, className, parent) {
  const node = document.createElement(tag);
  node.className = className;
  parent.append(node);
  return node;
}

// 親と子の節を結ぶ線。節の並びを CELL_SIZE の升目とみなし、段の間で折って別の節を横切らないように引く
function link(svg, from, to) {
  const center = (cell) => (cell - 0.5) * CELL_SIZE;
  const [x1, y1, x2, y2] = [center(from.column), center(from.row), center(to.column), center(to.row)];
  const bend = y1 + CELL_SIZE / 2;
  const line = document.createElementNS(SVG_NS, 'polyline');
  line.setAttribute('points', `${x1},${y1} ${x1},${bend} ${x2},${bend} ${x2},${y2}`);
  svg.append(line);
  return line;
}

function replay(node, name) {
  node.classList.remove(name);
  // 外してすぐ付けると演出がやり直されないので、いちど反映させる
  node.getBoundingClientRect();
  node.classList.add(name);
}

function levelText({ max, costs, doubles }, level) {
  if (max === null) return doubles ? `Lv ${level}\n2倍まで ${doubles - (level % doubles)}` : `Lv ${level}`;
  return costs.length > MAX_PIPS ? `${level}/${max}` : '●'.repeat(level) + '○'.repeat(max - level);
}

// onBuy(item) は、1 段買うたびに呼ぶ
export function createResearchTree({ sprites, save, onBuy }) {
  const root = document.getElementById('research-list');
  const scroller = testId('tree');
  const info = testId('node-info');
  const tabRoot = document.getElementById('branch-tabs');
  const picker = testId('branch-picker');
  const next = testId('next-buy');
  const auto = testId('auto-buy');
  let current = BRANCHES[0].id;
  let locked = false;
  let target = null;
  let holdTimer = 0;
  let held = false;

  const isHidden = (item) => save.cleared < item.needsCleared && !save.research[item.id];
  const levelOf = (id) => save.research[id] ?? 0;

  function describe(item) {
    info.hidden = false;
    info.textContent = isHidden(item)
      ? `ステージ ${item.needsCleared} クリアで解放：${summaryOf(item)}`
      : `${item.name}：${!isUnlock(item) && levelOf(item.id) > 0 ? totalText(item, levelOf(item.id)) : summaryOf(item)}`;
  }

  function buy(view) {
    if (locked || !buyResearch(save, view.item.id)) return false;
    replay(view.button, 'bought');
    if (view.line) replay(view.line, 'bought');
    describe(view.item);
    onBuy(view.item);
    return true;
  }

  function stopHold() {
    clearTimeout(holdTimer);
  }

  // 押し続けている間、買えなくなるまで続けて買う。離したときの click は、その 1 回だけ捨てる
  function startHold(view) {
    stopHold();
    const repeat = () => {
      held = true;
      if (buy(view)) holdTimer = setTimeout(repeat, HOLD_REPEAT_MS);
    };
    holdTimer = setTimeout(repeat, HOLD_MS);
  }
  for (const type of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(type, stopHold);

  // おすすめを順に買う。解放は見せ場なので、1 つ買ったら止める
  let autoCount = 0;
  function buyNext() {
    if (!target?.buyable) return false;
    const { item } = target;
    if (!buy(target)) return false;
    autoCount += 1;
    if (isUnlock(item)) return false;
    info.hidden = false;
    info.textContent = autoCount === 1 ? `${item.name} を買った` : `${item.name} など ${autoCount} 段 買った`;
    return true;
  }
  auto.addEventListener('pointerdown', () => {
    stopHold();
    held = false;
    autoCount = 0;
    const repeat = () => {
      held = true;
      if (buyNext()) holdTimer = setTimeout(repeat, Math.max(AUTO_FASTEST_MS, HOLD_REPEAT_MS - autoCount));
    };
    holdTimer = setTimeout(repeat, HOLD_MS);
  });
  auto.addEventListener('click', () => {
    if (!held) {
      autoCount = 0;
      buyNext();
    }
    held = false;
  });
  auto.addEventListener('contextmenu', (event) => event.preventDefault());

  function createNode(item, tree, lines, cells) {
    const button = element('button', 'research', tree);
    button.type = 'button';
    button.dataset.testid = `research-${item.id}`;
    if (isUnlock(item)) {
      button.classList.add('unlock', item.kind);
      button.append(iconCanvas(sprites.unlocks.icons[item.id], NODE_ICON_SIZE));
    }
    let unknown = null;
    if (item.needsCleared > 0) {
      unknown = element('span', 'unknown', button);
      unknown.textContent = `ステージ ${item.needsCleared}\nクリアで解放`;
    }
    const cell = cells.get(item.id);
    button.style.gridRow = cell.row;
    button.style.gridColumn = `${Math.round(cell.column * 2) - 1} / span 2`;
    const name = element('b', 'name', button);
    name.textContent = item.name;
    element('span', 'effect', button).textContent = item.effect;
    const pips = element('span', 'pips', button);
    const price = element('span', `price cur-${item.currency}`, button);
    const priceIcon = currencyIcon(sprites, item.currency, PRICE_ICON_SIZE);
    const priceText = document.createElement('span');
    price.append(priceIcon, priceText);
    const parent = cells.get(item.parent);
    const view = { item, button, pips, priceIcon, priceText, line: parent ? link(lines, parent, cell) : null, name, unknown };
    for (const node of [button, view.line]) node?.addEventListener('animationend', () => node.classList.remove('bought', 'spot'));
    button.addEventListener('click', () => {
      if (!held) buy(view);
      held = false;
    });
    if (item.max !== 1) button.addEventListener('pointerdown', () => startHold(view));
    return view;
  }

  const branches = BRANCHES.map(({ id, name }) => {
    const items = RESEARCH.filter((item) => item.branch === id);
    const { cells, rows, columns } = layoutTree(items);
    const tree = element('div', 'research-tree', root);
    tree.dataset.branch = id;
    tree.classList.toggle('wide', columns <= WIDE_COLUMNS);
    // 親が子の間に来られるように、1 列を 2 つに割って節に 2 つ分を使わせる
    tree.style.gridTemplateColumns = `repeat(${columns * 2}, minmax(0, 1fr))`;
    const lines = document.createElementNS(SVG_NS, 'svg');
    lines.setAttribute('viewBox', `0 0 ${columns * CELL_SIZE} ${rows * CELL_SIZE}`);
    lines.setAttribute('preserveAspectRatio', 'none');
    lines.setAttribute('aria-hidden', 'true');
    tree.append(lines);
    const tab = element('button', 'branch-tab', tabRoot);
    tab.type = 'button';
    tab.dataset.testid = `branch-${id}`;
    const label = element('span', '', tab);
    const count = element('b', 'count', tab);
    tab.addEventListener('click', () => {
      show(id);
      scroller.scrollTop = 0;
    });
    return { id, name, items, tree, tab, label, count, views: items.map((item) => createNode(item, tree, lines, cells)) };
  });
  const views = branches.flatMap((branch) => branch.views);

  // 1 つも買ったことのない人にだけ、最初の節の横に出す
  const [first] = views;
  const tip = element('span', '', first.button.parentElement);
  tip.id = 'buy-tip';
  tip.dataset.testid = 'buy-tip';
  tip.setAttribute('role', 'status');
  tip.textContent = 'タップして\n強くなる';
  tip.style.gridColumn = `1 / ${parseInt(first.button.style.gridColumn, 10)}`;

  function openPicker(value) {
    tabRoot.classList.toggle('open', value);
    picker.setAttribute('aria-expanded', value);
  }
  picker.addEventListener('click', () => openPicker(!tabRoot.classList.contains('open')));

  function show(id) {
    current = id;
    openPicker(false);
    info.hidden = true;
    for (const branch of branches) {
      branch.tree.hidden = branch.id !== id;
      branch.tab.setAttribute('aria-pressed', branch.id === id);
      if (branch.id === id) picker.firstElementChild.textContent = branch.name;
    }
  }

  // 押せない節は click が起きないので、触った位置から節を探して説明を出す
  root.addEventListener('click', ({ clientX, clientY }) => {
    const hit = views.find(({ item, button }) => {
      if (item.branch !== current || !button.disabled) return false;
      const rect = button.getBoundingClientRect();
      return clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
    });
    if (hit) describe(hit.item);
  });
  root.addEventListener('pointerdown', () => {
    held = false;
  }, true);
  root.addEventListener('contextmenu', (event) => event.preventDefault());

  function reveal(view) {
    show(view.item.branch);
    scroller.scrollTop = 0;
    const offset = view.button.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    scroller.scrollTop = offset - (scroller.clientHeight - view.button.offsetHeight) / 2;
  }

  next.addEventListener('click', () => {
    if (!target) return;
    reveal(target);
    replay(target.button, 'spot');
  });

  // 買えるものは、設置物とスキルの解放、全体に効く節、そのほかの順。同じ順の中では、持ち分に対していちばん安い節
  function rankOf(item) {
    if (isUnlock(item)) return 0;
    return save.cleared < STAGES.length && WIDE.has(item.id) ? 1 : 2;
  }

  function recommend() {
    let best = null;
    let bestScore = Infinity;
    for (const view of views) {
      if (!view.open || view.cost === null) continue;
      const share = view.cost / Math.max(1, save[view.item.currency]);
      const score = share <= 1 ? rankOf(view.item) + share : 3 + share;
      if (score >= bestScore) continue;
      best = view;
      bestScore = score;
    }
    return best;
  }

  const nextLabel = element('span', 'next-label', next);
  const nextPrice = element('span', 'next-price', next);

  function renderNext() {
    target = recommend();
    next.disabled = locked || !target;
    auto.hidden = save.cleared < AUTO_CLEARED;
    auto.disabled = locked || !target?.buyable;
    next.classList.toggle('ready', Boolean(target?.buyable));
    delete next.dataset.node;
    nextPrice.replaceChildren();
    if (!target) {
      nextLabel.textContent = '全部 最大';
      return;
    }
    const { item, cost, buyable } = target;
    next.dataset.node = item.id;
    nextLabel.textContent = `${buyable ? 'おすすめ' : 'もうすぐ'}：`;
    element('b', '', nextLabel).textContent = item.name;
    const amount = element('b', `cur-${item.currency}`, nextPrice);
    amount.textContent = buyable ? formatPrice(cost) : `あと ${formatPrice(cost - save[item.currency])}`;
    nextPrice.prepend(currencyIcon(sprites, item.currency, PRICE_ICON_SIZE));
  }

  // 別の枝の親がまだなら、その名前を札に出す
  function missing({ parent, needs = [], branch }) {
    const others = [parent, ...needs].filter((id) => id && levelOf(id) === 0 && itemOf(id).branch !== branch);
    return others.map((id) => (isHidden(itemOf(id)) ? '？' : itemOf(id).name));
  }

  function renderNode(view) {
    const { item, button, pips, priceIcon, priceText, line, name, unknown } = view;
    const level = levelOf(item.id);
    const cost = researchCost(save.research, item.id);
    const open = researchUnlocked(save.research, item.id, save.cleared);
    const buyable = open && cost !== null && cost <= save[item.currency];
    Object.assign(view, { cost, open, buyable });
    const owned = isUnlock(item) && level > 0;
    const before = open ? [] : missing(item);
    priceIcon.hidden = owned || cost === null || before.length > 0;
    priceText.textContent = before.length > 0 ? `前提：${before.join('・')}` : owned ? '入手ずみ' : cost === null ? '最大' : formatPrice(cost);
    const priceLabel = priceIcon.hidden ? priceText.textContent : `${currencyName(item.currency)} ${priceText.textContent}`;
    pips.textContent = levelText(item, level);
    const hidden = isHidden(item);
    if (unknown) {
      button.classList.toggle('mystery', hidden);
      name.textContent = hidden ? '？' : item.name;
    }
    button.dataset.level = level;
    button.setAttribute('aria-label', hidden
      ? `？、${unknown.textContent}`
      : `${item.name}、${item.effect}、${item.max === null ? `${level}段` : `${level}/${item.max}段`}、${priceLabel}${open ? '' : '、未解放'}`);
    button.classList.toggle('locked', !open);
    button.classList.toggle('max', cost === null);
    button.classList.toggle('short', open && cost !== null && !buyable);
    button.classList.toggle('ready', buyable);
    button.disabled = locked || !buyable;
    line?.classList.toggle('lit', level > 0);
  }

  function render() {
    for (const view of views) renderNode(view);
    for (const { name, items, tab, label, count, views: own } of branches) {
      const ready = own.filter(({ buyable }) => buyable).length;
      const hidden = items.every(isHidden);
      label.textContent = hidden ? '？' : name;
      count.textContent = ready || '';
      count.hidden = ready === 0;
      tab.classList.toggle('locked', own.every(({ open }) => !open));
      tab.setAttribute('aria-label', hidden ? '？' : `${name}、買えるもの ${ready}`);
      tab.disabled = locked;
    }
    picker.disabled = locked;
    tip.hidden = !first.buyable || views.some(({ item }) => levelOf(item.id) > 0);
    renderNext();
  }

  return {
    render,
    setLocked(value) {
      locked = value;
    },
    // render のあとに呼ぶ
    open() {
      stopHold();
      // 光り終わる前に画面を閉じると animationend が来ない
      for (const { button, line } of views) for (const node of [button, line]) node?.classList.remove('bought', 'spot');
      if (target) reveal(target);
      else show(current);
    },
    close: stopHold,
  };
}
