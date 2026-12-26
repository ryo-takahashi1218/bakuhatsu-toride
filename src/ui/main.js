import { FIELD, LIMITS, PADS, PATH, TICKS_PER_SECOND } from '../sim/data.js';
import { createRun, padAction, resultOf, step } from '../sim/run.js';
import { advanceFx, createFx, fxStats, gamePace, takeCoinArrivals, trailMissile } from './fx.js';
import { createRenderer } from './render.js';
import { createGuide } from './guide.js';
import { showEvents } from './show-events.js';
import { createSprites } from './sprites.js';

const SCREENS = ['title', 'run', 'result'];
const STAGE_INDEX = 0;
const TICK_MS = 1000 / TICKS_PER_SECOND;
// タブが裏にいたあとに一気に進めないための、1 フレームで進める実時間の上限
const MAX_FRAME_MS = 100;
const DEFEAT_RESULT_DELAY_MS = 1500;
// ボスの大爆発と噴き出すコインが見えるまで
const CLEAR_RESULT_DELAY_MS = 2600;
const COIN_BUMP_SCALE = 1.3;
const COIN_BUMP_MS = 180;
const TAP_RADIUS_CSS_PX = 28;
const SEED_RANGE = 2 ** 32;
const NO_TAP = { tapPad: -1 };

const testId = (id) => document.querySelector(`[data-testid="${id}"]`);
const canvas = document.getElementById('field');
const sprites = createSprites({ field: FIELD, path: PATH, pads: PADS });
const renderer = createRenderer(canvas, sprites);
const hudFort = testId('hud-fort');
const hudWave = testId('hud-wave');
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
const guide = createGuide({ bubble: testId('guide'), clientPoint: renderer.clientPoint, calm: calmParam });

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
  padAction: (padIndex) => (game.run ? padAction(game.run, padIndex) : null),
  fxStats: () => (fx ? fxStats(fx) : { particles: 0, corpses: 0, coins: 0, shakeX: 0, shakeY: 0, flash: 0 }),
};
window.__game = game;

function showScreen(name) {
  game.screen = name;
  for (const screen of SCREENS) document.getElementById(`${screen}-screen`).hidden = screen !== name;
}

function updateHud() {
  const { fort, wave, waves, coins } = game.run;
  if (shown.fort !== fort.hp) {
    shown.fort = fort.hp;
    hudFort.textContent = fort.hp;
  }
  if (shown.wave !== wave) {
    shown.wave = wave;
    hudWave.textContent = `${wave + 1}/${waves}`;
  }
  if (shown.coins !== coins) {
    shown.coins = coins;
    hudCoins.textContent = coins;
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
  if (takeCoinArrivals(fx) > 0) bumpCoins();
  renderer.draw(game.run, fx, guide.spotPad());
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
    guide.notice(events);
    collected?.push(...events);
  }
  if (!run.ended) trailMissiles();
  advanceFx(fx);
}

function takeTap() {
  tapInput.tapPad = taps.length > 0 ? taps.shift() : -1;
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

function startRun() {
  const seed = fixedSeed ?? Math.floor(Math.random() * SEED_RANGE);
  game.run = createRun(STAGE_INDEX, seed);
  fx = createFx({
    sprites, field: FIELD, pads: PADS, slots: LIMITS.monsters, seed, calm: calmParam || reducedMotion.matches,
  });
  taps.length = 0;
  paused = false;
  pendingMs = 0;
  pendingTicks = 0;
  endedMs = 0;
  shown.fort = shown.wave = shown.coins = null;
  guide.start();
  showScreen('run');
  updateHud();
  redraw();
}

function showResult() {
  const { won, killed, wave } = resultOf(game.run);
  game.run = null;
  fx = null;
  guide.hide();
  testId('result-title').textContent = won ? 'クリア！' : 'やられた…';
  testId('result-killed').textContent = killed;
  testId('result-wave').textContent = wave + 1;
  showScreen('result');
}

function progress(elapsedMs) {
  const { run } = game;
  if (run.ended) {
    endedMs += elapsedMs;
    if (endedMs >= (run.won ? CLEAR_RESULT_DELAY_MS : DEFEAT_RESULT_DELAY_MS)) {
      showResult();
      return;
    }
  }
  guide.elapse(elapsedMs);
  pendingMs += elapsedMs;
  if (pendingMs < TICK_MS) return;
  while (pendingMs >= TICK_MS) {
    pendingMs -= TICK_MS;
    // 建てる案内の間は、エフェクトだけ進めて、指した台座のタップを待つ
    if (guide.holding() && taps.length === 0) {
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
  if (game.run && !paused) progress(elapsedMs);
  requestAnimationFrame(frame);
}

function padAt(clientX, clientY) {
  const at = renderer.fieldPoint(clientX, clientY);
  const cssPerUnit = renderer.clientPoint(1, 0).x - renderer.clientPoint(0, 0).x;
  let nearest = -1;
  let best = TAP_RADIUS_CSS_PX / cssPerUnit;
  PADS.forEach((pad, index) => {
    const distance = Math.hypot(pad.x - at.x, pad.y - at.y);
    if (distance <= best) {
      nearest = index;
      best = distance;
    }
  });
  return nearest;
}

canvas.addEventListener('pointerdown', (event) => {
  const pad = padAt(event.clientX, event.clientY);
  if (pad >= 0 && guide.accepts(pad)) taps.push(pad);
});
testId('start').addEventListener('click', startRun);
testId('retry').addEventListener('click', startRun);
const resizeObserver = new ResizeObserver(redraw);
resizeObserver.observe(canvas);
// canvas の大きさが同じでも、HUD との位置関係は変わる
resizeObserver.observe(document.getElementById('field-area'));
requestAnimationFrame(frame);
