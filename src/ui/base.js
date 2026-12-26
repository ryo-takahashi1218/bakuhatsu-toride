import { STAGES } from '../sim/data.js';
import { RESEARCH, researchCost, researchUnlocked } from '../sim/research.js';
import { drawResultArt } from './art.js';
import { buyResearch, lastOpenStage } from './progress.js';
import { layoutTree } from './tree.js';

// 防衛中に連打していた指で、そのままボタンを押さないための時間
const RESULT_LOCK_MS = 600;
const CELL_SIZE = 100;
const SVG_NS = 'http://www.w3.org/2000/svg';

const testId = (id) => document.querySelector(`[data-testid="${id}"]`);

// 親と子の節を結ぶ線。節の並びを CELL_SIZE の升目とみなして引く
function branch(svg, from, to) {
  const center = (cell) => (cell - 0.5) * CELL_SIZE;
  const line = document.createElementNS(SVG_NS, 'line');
  line.setAttribute('x1', center(from.column));
  line.setAttribute('y1', center(from.row));
  line.setAttribute('x2', center(to.column));
  line.setAttribute('y2', center(to.row));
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
  const cores = testId('cores');
  const stageName = testId('stage-name');
  const sortie = document.getElementById('sortie');
  const calm = testId('base-calm');
  let result = null;
  let selected = 0;
  let locked = false;
  let unlockTimer = 0;

  const tree = document.getElementById('research-list');
  const lines = document.getElementById('research-lines');
  const { cells, rows, columns } = layoutTree(RESEARCH);
  // 親が子の間に来られるように、1 列を 2 つに割って節に 2 つ分を使わせる
  tree.style.gridTemplateColumns = `repeat(${columns * 2}, minmax(0, 1fr))`;
  lines.setAttribute('viewBox', `0 0 ${columns * CELL_SIZE} ${rows * CELL_SIZE}`);
  const researchButtons = RESEARCH.map((item) => {
    const button = element('button', 'research', tree);
    button.type = 'button';
    button.dataset.testid = `research-${item.id}`;
    const cell = cells.get(item.id);
    button.style.gridRow = cell.row;
    button.style.gridColumn = `${Math.round(cell.column * 2) - 1} / span 2`;
    element('b', 'name', button).textContent = item.name;
    element('span', 'effect', button).textContent = item.effect;
    const pips = element('span', 'pips', button);
    const price = element('span', 'price', button);
    const line = item.parent ? branch(lines, cells.get(item.parent), cell) : null;
    for (const node of [button, line]) node?.addEventListener('animationend', () => node.classList.remove('bought'));
    button.addEventListener('click', () => {
      if (!buyResearch(save, item.id)) return;
      persist();
      render();
      flash(button);
      if (line) flash(line);
    });
    return { item, button, pips, price, line };
  });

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
    cores.textContent = save.cores;
    for (const { item, button, pips, price, line } of researchButtons) {
      const level = save.research[item.id] ?? 0;
      const cost = researchCost(save.research, item.id);
      const open = researchUnlocked(save.research, item.id);
      const buyable = open && cost !== null && cost <= save.cores;
      pips.textContent = '●'.repeat(level) + '○'.repeat(item.costs.length - level);
      price.textContent = cost === null ? '最大' : `コア ${cost}`;
      button.dataset.level = level;
      button.setAttribute('aria-label', `${item.name}、${item.effect}、${level}/${item.costs.length}段、${price.textContent}${open ? '' : '、未解放'}`);
      button.classList.toggle('locked', !open);
      button.classList.toggle('max', cost === null);
      button.classList.toggle('short', open && cost !== null && cost > save.cores);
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

  function showResult({ stage, won, wave, killed, cores: gained }) {
    result = { stage, next: won ? Math.min(stage + 1, STAGES.length - 1) : stage };
    selected = result.next;
    testId('result-title').textContent = won ? 'クリア！' : 'やられた…';
    testId('result-killed').textContent = killed;
    testId('result-wave').textContent = wave + 1;
    testId('result-cores').textContent = gained;
    drawResultArt(art, sprites, won);
  }

  // finished は resultOf の値。準備だけを出すときは null
  function open(finished) {
    result = null;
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
  }

  sortie.addEventListener('click', () => onSortie(selected));

  return { open, refresh: render };
}
