import { padAction } from '../sim/run.js';

const BUILD_PAD = 0;
const TEXT = {
  build: 'ここをタップして砲台を建てる',
  upgrade: '砲台をタップして強化',
  tray: '使う設置物を選んでから、台座をタップ',
  skill: 'たまったらタップ',
};
// 押されなくても、合計これだけ出したら済みにする
const TIMED = ['upgrade', 'tray', 'skill'];
const SHOW_LIMIT_MS = 6000;
// 早く強化すると砲台が足りずに早く負けるので、この数が建つまで勧めない
const UPGRADE_GUIDE_TOWERS = 3;
// 台座の中心から、台座の絵の上端と値段の札の下端まで（論理座標）
const PAD_TOP = 24;
const PAD_BOTTOM = 38;
// 三角の高さと揺れ幅（style.css）に余白を足した、台座との間隔
const GAP_PX = 13;
const EDGE_PX = 8;
const ARROW_INSET_PX = 16;

const clamp = (value, min, max) => Math.max(min, Math.min(value, max));

export function createGuide({ bubble, fieldArea, clientPoint, anchorOf, save, persist }) {
  const { guides } = save;
  let shown = null;
  let shownPad = -1;
  let pads = null;
  const shownMs = { upgrade: 0, tray: 0, skill: 0 };
  let upgradePad = -1;
  let upgradeReady = false;
  let checkedRun = null;
  let checkedCoins = -1;

  function finish(name) {
    if (guides[name]) return;
    guides[name] = true;
    persist();
  }

  // 指す対象の上端・下端・中央（ビューポートの座標）
  function target() {
    if (shownPad < 0) {
      const rect = anchorOf(shown);
      return { top: rect.top, bottom: rect.bottom, center: rect.left + rect.width / 2 };
    }
    const pad = pads[shownPad];
    return { top: clientPoint(pad.x, pad.y - PAD_TOP).y, bottom: clientPoint(pad.x, pad.y + PAD_BOTTOM).y, center: clientPoint(pad.x, pad.y).x };
  }

  function place() {
    if (!shown) return;
    const at = target();
    const area = bubble.offsetParent.getBoundingClientRect();
    const limit = (shownPad < 0 ? area.bottom : fieldArea.getBoundingClientRect().bottom) - area.top;
    const top = at.top - area.top;
    const bottom = at.bottom - area.top;
    const center = at.center - area.left;
    const width = bubble.offsetWidth;
    const height = bubble.offsetHeight;
    // 帯を指すときは、ほかのボタンに重ならないように上に出す
    const below = shownPad < 0 ? top - GAP_PX - height < 0 : bottom + GAP_PX + height <= limit;
    const left = clamp(center - width / 2, EDGE_PX, area.width - width - EDGE_PX);
    bubble.dataset.side = below ? 'below' : 'above';
    bubble.style.left = `${left}px`;
    bubble.style.top = `${below ? bottom + GAP_PX : top - GAP_PX - height}px`;
    bubble.style.setProperty('--arrow-x', `${clamp(center - left, ARROW_INSET_PX, width - ARROW_INSET_PX)}px`);
  }

  function show(name, pad) {
    if (name === shown && pad === shownPad) return;
    shown = name;
    shownPad = pad;
    bubble.hidden = !name;
    if (!name) return;
    bubble.textContent = TEXT[name];
    place();
  }

  const hide = () => show(null, -1);

  const canUpgrade = (run, pad) => Boolean(run.towers[pad] && padAction(run, pad)?.affordable);

  // padAction はオブジェクトを作るので、コインが変わったときだけ調べる
  function checkUpgrade(run) {
    if (run === checkedRun && run.coins === checkedCoins) return;
    checkedRun = run;
    checkedCoins = run.coins;
    if (run.towers.filter(Boolean).length < UPGRADE_GUIDE_TOWERS) return;
    if (upgradePad < 0) upgradePad = run.stage.pads.findIndex((_, pad) => canUpgrade(run, pad));
    upgradeReady = upgradePad >= 0 && canUpgrade(run, upgradePad);
  }

  function refresh(run) {
    // 隠している間は elapse が時間を数えないので、カードを選んだあとに残りだけ出る
    if (run.ended || run.offer) return hide();
    pads = run.stage.pads;
    if (!guides.build) return show('build', BUILD_PAD);
    if (!guides.tray && run.unlockedTowers.length > 1) return show('tray', -1);
    if (!guides.skill && run.skills.some((skill) => skill.ready)) return show('skill', -1);
    if (guides.upgrade) return hide();
    checkUpgrade(run);
    return upgradeReady ? show('upgrade', upgradePad) : hide();
  }

  return {
    start() {
      upgradePad = -1;
      upgradeReady = false;
      checkedRun = null;
      hide();
    },
    hide,
    finish,
    setCalm: (calm) => bubble.classList.toggle('calm', calm),
    place,
    refresh,
    holding: () => !guides.build,
    spotPad: () => (guides.build ? -1 : BUILD_PAD),
    accepts: (pad) => guides.build || pad === BUILD_PAD,
    notice(events) {
      for (const { type } of events) {
        if (type === 'build' || type === 'upgrade' || type === 'skill') finish(type);
        if (type === 'build' && shown === 'tray') finish('tray');
      }
    },
    elapse(ms) {
      if (!TIMED.includes(shown)) return;
      shownMs[shown] += ms;
      if (shownMs[shown] >= SHOW_LIMIT_MS) finish(shown);
    },
  };
}
