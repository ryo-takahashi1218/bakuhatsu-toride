// 防衛中のカードの選択と、選んだカードの並び
import { drawIcon, iconCanvas } from './art.js';

// 連打していた指で、そのまま選ばないための時間
const CARD_LOCK_MS = 500;
const ICON_SIZE = 56;
const MANY_FROM = 3;
const TAKEN_SIZE = 26;

function iconOf(sprites, run, { id, needs }) {
  const { icons } = sprites.unlocks;
  if (needs === 'skill') return icons[run.skills[0].id];
  if (needs) return icons[needs];
  if (id === 'star') return icons.meteor;
  return id === 'repair' ? sprites.bases[2] : sprites.coins[0];
}

export function createCardsView({ overlay, list, takenRoot, sprites, onPick }) {
  let offer = null;
  let takenCount = 0;
  let timer = 0;
  const offered = new Map();

  function open(run) {
    offer = run.offer;
    clearTimeout(timer);
    list.replaceChildren(...offer.map((card, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = card.gold ? 'card gold' : 'card';
      button.dataset.testid = `card-${index}`;
      button.disabled = true;
      const icon = iconCanvas(iconOf(sprites, run, card), ICON_SIZE);
      const name = document.createElement('b');
      name.textContent = card.name;
      const effect = document.createElement('span');
      effect.textContent = card.gold ? `金のカード（効果 2 倍）：${card.effect}` : card.effect;
      button.append(icon, name, effect);
      button.addEventListener('click', () => onPick(index));
      offered.set(card.id, card);
      return button;
    }));
    overlay.classList.toggle('many', offer.length > MANY_FROM);
    overlay.hidden = false;
    timer = setTimeout(() => {
      for (const button of list.children) button.disabled = false;
    }, CARD_LOCK_MS);
  }

  function close() {
    offer = null;
    clearTimeout(timer);
    list.replaceChildren();
    overlay.hidden = true;
  }

  function update(run) {
    if (run.offer !== offer) {
      if (run.offer) open(run);
      else close();
    }
    while (takenCount < run.takenCards.length) {
      const card = offered.get(run.takenCards[takenCount++]);
      if (!card) continue;
      const icon = iconCanvas(iconOf(sprites, run, card), TAKEN_SIZE, 'taken');
      icon.removeAttribute('aria-hidden');
      icon.setAttribute('role', 'img');
      icon.setAttribute('aria-label', card.name);
      takenRoot.append(icon);
    }
  }

  return {
    start() {
      close();
      takenCount = 0;
      takenRoot.replaceChildren();
    },
    update,
  };
}
