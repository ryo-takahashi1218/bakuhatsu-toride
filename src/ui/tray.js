// 防衛の下端の帯：設置物の並びと、スキルのボタン
import { SKILLS, TOWERS } from '../sim/data.js';
import { padAction } from '../sim/run.js';
import { iconCanvas } from './art.js';

const ICON_SIZE = 30;

function makeButton(parent, testId, label, icon, className) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.dataset.testid = testId;
  button.setAttribute('aria-label', label);
  const text = document.createElement('span');
  button.append(iconCanvas(icon, ICON_SIZE), text);
  parent.append(button);
  return { button, text };
}

export function createTray({ root, sprites, onSelect, onSkill }) {
  const towerRoot = root.querySelector('#tray-towers');
  const skillRoot = root.querySelector('#tray-skills');
  let selected = 'missile';
  let towers = [];
  let skills = [];
  let built = -1;

  function select(id) {
    selected = id;
    for (const tower of towers) tower.button.setAttribute('aria-pressed', tower.id === id);
  }

  function start(run) {
    towerRoot.replaceChildren();
    skillRoot.replaceChildren();
    built = -1;
    towers = (run.unlockedTowers.length > 1 ? run.unlockedTowers : []).map((id) => {
      const made = makeButton(towerRoot, `build-${id}`, TOWERS[id].name, sprites.unlocks.icons[id], 'tray-tower');
      made.button.addEventListener('click', () => {
        select(id);
        onSelect(id);
      });
      return { ...made, id, cost: 0, short: null };
    });
    skills = run.skills.map(({ id }) => {
      const made = makeButton(skillRoot, `skill-${id}`, SKILLS[id].name, sprites.unlocks.icons[id], 'tray-skill');
      made.text.textContent = SKILLS[id].name;
      made.button.disabled = true;
      made.button.addEventListener('click', () => onSkill(id));
      return { ...made, percent: -1, ready: false, spare: false };
    });
    root.classList.toggle('four', towers.length === 4);
    towerRoot.hidden = towers.length === 0;
    skillRoot.hidden = skills.length === 0;
    root.hidden = towers.length === 0 && skills.length === 0;
    select(run.unlockedTowers.includes(selected) ? selected : 'missile');
  }

  function updateTowers(run) {
    let count = 0;
    for (const tower of run.towers) if (tower) count += 1;
    if (count !== built) {
      built = count;
      const empty = run.towers.indexOf(null);
      for (const tower of towers) {
        tower.cost = empty < 0 ? null : padAction(run, empty, tower.id).cost;
        tower.text.textContent = tower.cost ?? '';
      }
    }
    for (const tower of towers) {
      const short = tower.cost !== null && run.coins < tower.cost;
      if (short === tower.short) continue;
      tower.short = short;
      tower.button.classList.toggle('short', short);
    }
  }

  function update(run) {
    updateTowers(run);
    for (let i = 0; i < skills.length; i++) {
      const view = skills[i];
      const { charge, need, ready } = run.skills[i];
      const percent = Math.floor(Math.min(1, charge / need) * 100);
      if (percent !== view.percent) {
        view.percent = percent;
        view.button.style.setProperty('--charge', `${percent}%`);
      }
      const spare = ready && charge >= need * 2;
      if (spare !== view.spare) {
        view.spare = spare;
        view.button.classList.toggle('spare', spare);
      }
      if (ready === view.ready) continue;
      view.ready = ready;
      view.button.disabled = !ready;
      view.button.classList.toggle('ready', ready);
    }
  }

  return {
    start,
    update,
    selected: () => selected,
    rectOf: (name) => (name === 'tray' ? towerRoot : skillRoot.querySelector('.ready') ?? skillRoot).getBoundingClientRect(),
  };
}
