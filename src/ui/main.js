import { FIELD, LIMITS, MONSTERS, stageOf, TICKS_PER_SECOND, TOWERS } from '../sim/data.js';
import { GOAL_SCALE, goalOf, hordeOf } from '../sim/endless.js';
import { createRun, earningsOf, giveUp, padAction, resultOf, step } from '../sim/run.js';
import { createBaseScreen } from './base.js';
import { createCardsView } from './cards-view.js';
import { createExtra } from './fx-unlocks.js';
import { advanceFx, createFx, fxStats, gamePace, setCalm, takeCoinArrivals, trailMissile } from './fx.js';
import { createRenderer } from './render.js';
import { adopt, watchSprites } from './recover.js';
import { createGuide } from './guide.js';
import { createPause } from './pause.js';
import { buyableUnlocks, lastOpenStage, recordResult } from './progress.js';
import { formatAmount } from './number.js';
import { addRecords } from './records.js';
import { loadSave, replaceSave, SAVE_KEY, writeSave } from './save.js';
import { showEvents } from './show-events.js';
import { createUpdates } from './updates.js';
import { createSound } from './sound.js';
import { clearPriceTags, createSprites, createStageBackground } from './sprites.js';
import { createCardIcons } from './sprites-cards.js';
import { createUnlockSprites } from './sprites-unlocks.js';
import { createTitle } from './title.js';
import { createTray } from './tray.js';
import { createEarnings } from './wallet.js';

const SCREEN_IDS = { title: 'title-screen', base: 'base-screen', run: 'run-screen', result: 'base-screen' };
const TICK_MS = 1000 / TICKS_PER_SECOND;
// タブが裏にいたあとに一気に進めないための、1 フレームで進める実時間の上限
const MAX_FRAME_MS = 100;
const DEFEAT_RESULT_DELAY_MS = 1500;
// ボスの大爆発と噴き出すコインが見えるまで
const CLEAR_RESULT_DELAY_MS = 2600;
const COIN_BUMP_SCALE = 1.3;
// 出してから消えるまで（style.css の pop-in と同じ長さ）
const RECORD_MS = 2400;
const TIP_MS = 2000;
const COIN_BUMP_MS = 180;
const AFTER_CARD_LOCK_MS = 350;
const TAP_RADIUS_CSS_PX = 28;
const SEED_RANGE = 2 ** 32;
const NO_TAP = { tapPad: -1 };

const testId = (id) => document.querySelector(`[data-testid="${id}"]`);
const canvas = document.getElementById('field');
const save = loadSave();
const persist = () => writeSave(save);
const mapOf = () => save.records?.runs ?? 0;
let backgroundStage = stageOf(lastOpenStage(save), mapOf());
const sprites = createSprites({ field: FIELD, path: backgroundStage.path, pads: backgroundStage.pads, scene: backgroundStage.scene });
sprites.unlocks = createUnlockSprites();
sprites.cards = createCardIcons();

// 背景は大きいので、今のステージの 1 枚だけを持つ
function backgroundOf(stage) {
  if (stage === backgroundStage) return sprites.background;
  backgroundStage = stage;
  // iOS の Safari は、大きさを 0 にすると回収を待たずに手放す
  sprites.background.canvas.width = 0;
  return createStageBackground({ field: FIELD, path: stage.path, pads: stage.pads, scene: stage.scene });
}
const renderer = createRenderer(canvas, sprites);
const hudFort = testId('hud-fort');
const hudWave = testId('hud-wave');
const recordBanner = testId('record');
const towerTip = testId('tower-tip');
const hudCoins = testId('hud-coins');

const params = new URLSearchParams(location.search);
function numberParam(name) {
  const value = Number(params.get(name) || NaN);
  return Number.isFinite(value) ? value : null;
}
const fixedSeed = numberParam('seed');
const requestedSpeed = numberParam('speed');
const speed = requestedSpeed > 0 ? requestedSpeed : 1;
const calmParam = params.get('calm') === '1';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const isCalm = () => calmParam || save.calm || reducedMotion.matches;
const sound = createSound({ isEnabled: () => !save.muted });
const earnings = createEarnings(document.getElementById('earnings'), sprites);
const pendingSkills = [];
let pendingCard;
// ダブルタップの 2 回目が下の台座に届かないように、この時刻まで盤面のタップを受けない
let boardOpensAt = 0;
const tray = createTray({
  root: document.getElementById('tray'),
  sprites,
  // 止めている間も、押したことがすぐ画面に出るようにする
  onSelect: (id) => {
    guide.finish('tray');
    showTowerTip(id);
    if (game.run) present();
  },
  onSkill: (id) => {
    if (!pendingSkills.includes(id)) pendingSkills.push(id);
  },
});
const cardsView = createCardsView({
  overlay: document.getElementById('cards'),
  list: document.getElementById('card-list'),
  takenRoot: testId('taken-cards'),
  sprites,
  onPick: (index) => {
    pendingCard = index;
    boardOpensAt = performance.now() + AFTER_CARD_LOCK_MS;
  },
});
const guide = createGuide({
  bubble: testId('guide'),
  fieldArea: document.getElementById('field-area'),
  clientPoint: renderer.clientPoint,
  anchorOf: tray.rectOf,
  save,
  persist,
});
const base = createBaseScreen({ sprites, save, persist, onSortie: startRun, onSound: (type) => sound.events([{ type }]) });
const calmButtons = document.querySelectorAll('.calm-toggle');
const soundButtons = document.querySelectorAll('.sound-toggle');
const pause = createPause({
  sprites,
  earned: () => earningsOf(game.run),
  canOpen: () => Boolean(game.run) && !game.run.ended,
  onQuit: () => {
    giveUp(game.run);
    settle(game.run, true);
    showBase('result', { ...finished, quit: true });
  },
});

const taps = [];
const tapInput = { tapPad: -1 };
const shown = { fort: null, wave: null, coins: null };
let paused = false;
let lastTime = performance.now();
let pendingMs = 0;
let pendingTicks = 0;
let endedMs = 0;
let fx = null;
let coinBump = null;
let recordTimer = 0;
let tipTimer = 0;
let goalShown = false;
let finished = null;

const game = {
  screen: 'title',
  run: null,
  setPaused(value) {
    paused = value;
  },
  advance(ticks, input) {
    const events = [];
    if (!game.run) return events;
    // 決着したあともエフェクトは指定の数だけ進める
    for (let t = 0; t < ticks; t++) simulateFrame(1, () => (t === 0 ? input : NO_TAP), events);
    present();
    return events;
  },
  clientPoint: renderer.clientPoint,
  soundStats: () => sound.stats(),
  padAction: (padIndex) => (game.run ? padAction(game.run, padIndex, tray.selected()) : null),
  fxStats: () => (fx ? fxStats(fx) : { particles: 0, corpses: 0, coins: 0, shakeX: 0, shakeY: 0, flash: 0 }),
};
window.__game = game;

function showScreen(name) {
  game.screen = name;
  for (const id of new Set(Object.values(SCREEN_IDS))) document.getElementById(id).hidden = id !== SCREEN_IDS[name];
}

function showCalm() {
  for (const button of calmButtons) {
    button.textContent = save.calm ? '揺れ：なし' : '揺れ：あり';
    button.setAttribute('aria-pressed', save.calm);
  }
  // 「あり」のままでも、URL や端末の設定で止めていることがある
  guide.setCalm(calmParam || save.calm);
  if (fx) setCalm(fx, isCalm());
}

function showSound() {
  for (const button of soundButtons) {
    button.textContent = save.muted ? '音：なし' : '音：あり';
    button.setAttribute('aria-pressed', Boolean(save.muted));
  }
}

// 無限モードで、これまでの記録を超えた瞬間に 1 回だけ出す
function showRecord() {
  if (hudWave.classList.contains('new-record')) return;
  hudWave.classList.add('new-record');
  announce(`記録更新！\n${save.best} ウェーブを超えた`);
}

function showGoal() {
  if (goalShown) return;
  goalShown = true;
  announce(`ウェーブ ${game.run.goal} 到達！\nもらえる量 ${GOAL_SCALE} 倍`);
}

function announce(text, warn = false) {
  hideRecord();
  recordBanner.classList.toggle('warn', warn);
  recordBanner.textContent = text;
  recordBanner.hidden = false;
  recordTimer = setTimeout(hideRecord, RECORD_MS);
  if (!warn) sound.events([{ type: 'record' }]);
}

// 下の帯の絵だけでは何の設置物か分からないので、選んだときに名前と得意なことを出す
function showTowerTip(id) {
  clearTimeout(tipTimer);
  const name = document.createElement('b');
  name.textContent = TOWERS[id].name;
  towerTip.replaceChildren(name, TOWERS[id].summary);
  towerTip.hidden = false;
  tipTimer = setTimeout(hideTowerTip, TIP_MS);
}

function hideTowerTip() {
  clearTimeout(tipTimer);
  towerTip.hidden = true;
}

function hideRecord() {
  clearTimeout(recordTimer);
  recordBanner.hidden = true;
}

function updateHud() {
  const { fort, wave, waves, coins } = game.run;
  if (shown.fort !== fort.hp) {
    shown.fort = fort.hp;
    hudFort.textContent = formatAmount(fort.hp);
  }
  if (shown.wave !== wave) {
    shown.wave = wave;
    hudWave.textContent = waves === Infinity ? wave + 1 : `${wave + 1}/${waves}`;
    const horde = hordeOf(game.run, wave);
    if (horde) announce(`${MONSTERS[horde].trait}の\n大群！`, true);
    if (waves === Infinity && save.best > 0 && wave + 1 > save.best) showRecord();
    if (wave + 1 >= game.run.goal) showGoal();
  }
  if (shown.coins !== coins) {
    shown.coins = coins;
    hudCoins.textContent = formatAmount(coins);
  }
}

function bumpCoins() {
  if (coinBump?.playState === 'running') return;
  coinBump = hudCoins.animate(
    [{ transform: 'scale(1)' }, { transform: `scale(${COIN_BUMP_SCALE})` }, { transform: 'scale(1)' }],
    COIN_BUMP_MS,
  );
}

function present() {
  updateHud();
  earnings.update(earningsOf(game.run));
  if (takeCoinArrivals(fx) > 0) bumpCoins();
  tray.update(game.run);
  cardsView.update(game.run);
  renderer.draw(game.run, fx, guide.spotPad(), tray.selected());
  guide.refresh(game.run);
}

function trailMissiles() {
  const { missiles } = game.run;
  for (let slot = 0; slot < missiles.length; slot++) {
    const s = missiles[slot];
    if (s.alive) trailMissile(fx, slot, s.x, s.y, s.vx, s.vy);
  }
}

// 1 フレーム分。ルールを ticks 回進め（決着したら止まる）、エフェクトを 1 回進める
function simulateFrame(ticks, nextInput, collected) {
  const { run } = game;
  for (let t = 0; t < ticks && !run.ended; t++) {
    const events = step(run, nextInput());
    showEvents(fx, run, events);
    sound.events(events);
    guide.notice(events);
    collected?.push(...events);
    if (run.ended) settle(run);
  }
  if (!run.ended && !run.offer) trailMissiles();
  advanceFx(fx);
}

// 結果が出る前に閉じても失わないよう、決着した時点で保存する
function settle(run, quit = false) {
  const before = buyableUnlocks(save);
  const { best } = save;
  const result = resultOf(run);
  recordResult(save, { ...result, quit });
  addRecords(save, { killed: run.killed, combo: fx.comboBest });
  finished = { ...result, record: save.best > best, news: buyableUnlocks(save).filter((item) => !before.includes(item)) };
  persist();
}

function takeTap() {
  // カードの選択中はルールがほかの入力を捨てるので、順番待ちに残す
  const choosing = Boolean(game.run.offer);
  const tap = choosing ? undefined : taps.shift();
  tapInput.tapPad = tap?.pad ?? -1;
  tapInput.buildType = tap?.buildType;
  tapInput.skill = choosing ? undefined : pendingSkills.shift();
  tapInput.card = pendingCard;
  pendingCard = undefined;
  return tapInput;
}

function coinTarget() {
  const rect = hudCoins.getBoundingClientRect();
  return renderer.fieldPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
}

function redraw() {
  if (!game.run || !renderer.fit()) return;
  fx.coinTarget = coinTarget();
  present();
  guide.place();
}

function startRun(stageIndex, from) {
  const seed = fixedSeed ?? Math.floor(Math.random() * SEED_RANGE);
  game.run = createRun(stageIndex, seed, save.research, { cards: save.played, from, goal: goalOf(save.best), map: mapOf() });
  const { stage } = game.run;
  sprites.background = backgroundOf(stage);
  fx = createFx({
    sprites, field: FIELD, pads: stage.pads, slots: LIMITS.monsters, seed, calm: isCalm(),
  });
  fx.extra = createExtra(stage.pads.length);
  tray.start(game.run);
  cardsView.start();
  earnings.start();
  pendingCard = undefined;
  pendingSkills.length = 0;
  taps.length = 0;
  paused = false;
  pendingMs = 0;
  pendingTicks = 0;
  endedMs = 0;
  shown.fort = shown.wave = shown.coins = null;
  hideRecord();
  hideTowerTip();
  goalShown = false;
  hudWave.classList.remove('new-record');
  guide.start();
  showScreen('run');
  updateHud();
  redraw();
  checkSprites();
}

function showBase(name, result) {
  game.run = null;
  fx = null;
  guide.hide();
  showScreen(name);
  base.open(result);
}

function progress(elapsedMs) {
  const { run } = game;
  if (run.ended) {
    endedMs += elapsedMs;
    if (endedMs >= (run.won ? CLEAR_RESULT_DELAY_MS : DEFEAT_RESULT_DELAY_MS)) {
      showBase('result', finished);
      return;
    }
  }
  guide.elapse(elapsedMs);
  pendingMs += elapsedMs;
  if (pendingMs < TICK_MS) return;
  while (pendingMs >= TICK_MS) {
    pendingMs -= TICK_MS;
    // 建てる案内の間は、エフェクトだけ進めて、指した台座のタップを待つ
    if (guide.holding() && taps.length === 0 && pendingSkills.length === 0) {
      simulateFrame(0, takeTap);
      continue;
    }
    pendingTicks += gamePace(fx) * speed;
    const ticks = Math.floor(pendingTicks);
    pendingTicks -= ticks;
    simulateFrame(ticks, takeTap);
  }
  present();
}

function frame(now) {
  const elapsedMs = Math.max(0, Math.min(now - lastTime, MAX_FRAME_MS));
  lastTime = now;
  if (game.run && !paused && !pause.isOpen()) progress(elapsedMs);
  requestAnimationFrame(frame);
}

function padAt(clientX, clientY) {
  const at = renderer.fieldPoint(clientX, clientY);
  const cssPerUnit = renderer.clientPoint(1, 0).x - renderer.clientPoint(0, 0).x;
  let nearest = -1;
  let best = TAP_RADIUS_CSS_PX / cssPerUnit;
  game.run.stage.pads.forEach((pad, index) => {
    const distance = Math.hypot(pad.x - at.x, pad.y - at.y);
    if (distance <= best) {
      nearest = index;
      best = distance;
    }
  });
  return nearest;
}

canvas.addEventListener('pointerdown', (event) => {
  if (!game.run || performance.now() < boardOpensAt) return;
  const pad = padAt(event.clientX, event.clientY);
  if (pad >= 0 && guide.accepts(pad)) taps.push({ pad, buildType: tray.selected() });
});
testId('start').addEventListener('click', () => {
  title.leave();
  if (save.played) showBase('base', null);
  else startRun(0);
});
for (const button of calmButtons) {
  button.addEventListener('click', () => {
    save.calm = !save.calm;
    persist();
    showCalm();
  });
}
for (const button of soundButtons) {
  button.addEventListener('click', () => {
    if (save.muted) delete save.muted;
    else save.muted = true;
    persist();
    showSound();
    sound.unlock();
  });
}
// iOS の Safari は pointerdown を操作と数えないので、指を離したときにも呼ぶ
for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) {
  document.addEventListener(type, () => sound.unlock(), true);
}
document.addEventListener('visibilitychange', () => {
  const visible = document.visibilityState === 'visible';
  sound.setVisible(visible);
  if (!visible) pause.open();
});
// 古いタブの操作で、他のタブの進み具合を上書きしないようにする
window.addEventListener('storage', ({ key }) => {
  if (key !== SAVE_KEY) return;
  replaceSave(save, loadSave());
  showCalm();
  showSound();
  title.refresh();
  if (game.screen === 'base' || game.screen === 'result') base.refresh();
});
showCalm();
showSound();
createUpdates({ save, persist });
const title = createTitle({ save, sprites });

// 絵だけを作り直す。防衛の進みと保存には触らない
function rebakeSprites() {
  const { path, pads, scene } = backgroundStage;
  const fresh = createSprites({ field: FIELD, path, pads, scene });
  fresh.unlocks = createUnlockSprites();
  fresh.cards = createCardIcons();
  adopt(sprites, fresh);
  clearPriceTags();
  for (const node of document.querySelectorAll('canvas')) node.repaint?.();
  // 大きさを入れ直して、盤面の canvas の変形を設定し直す
  canvas.width = 0;
  redraw();
}
const checkSprites = watchSprites(sprites, rebakeSprites);
canvas.addEventListener('contextrestored', () => {
  canvas.width = 0;
  redraw();
  checkSprites();
});
canvas.addEventListener('contextlost', () => setTimeout(checkSprites, 0));
requestAnimationFrame(checkSprites);
const resizeObserver = new ResizeObserver(redraw);
resizeObserver.observe(canvas);
// canvas の大きさが同じでも、HUD との位置関係は変わる
resizeObserver.observe(document.getElementById('field-area'));
requestAnimationFrame(frame);
