// 始まりの画面。続きの人には、いまのステージの景色と進み具合を出す
import { STAGES } from '../sim/data.js';
import { drawTitleArt } from './art.js';
import { lastOpenStage } from './progress.js';
import { RECORDS, starsOf } from './records.js';
import { drawBackground } from './sprites.js';

const SCENE_SCALE = 2;
const STARS = RECORDS.reduce((sum, { steps }) => sum + steps.length, 0);

export function progressText(save) {
  const stage = lastOpenStage(save);
  const place = stage === STAGES.length ? `無限モード 最高ウェーブ ${save.best}` : `ステージ ${stage + 1}：${STAGES[stage].name}`;
  const stars = starsOf(save);
  return [stage === STAGES.length && !save.best ? '無限モードに挑戦' : place, stars ? `★ ${stars} / ${STARS}` : ''];
}

function drawScene(canvas, sprites) {
  canvas.repaint = () => drawScene(canvas, sprites);
  canvas.width = sprites.background.w * SCENE_SCALE;
  canvas.height = sprites.background.h * SCENE_SCALE;
  const ctx = canvas.getContext('2d');
  ctx.scale(SCENE_SCALE, SCENE_SCALE);
  drawBackground(ctx, sprites);
}

export function createTitle({ save, sprites }) {
  const scene = document.getElementById('title-scene');
  const start = document.querySelector('[data-testid="start"]');
  const intro = document.getElementById('title-intro');
  const progress = document.querySelector('[data-testid="title-progress"]');

  function refresh() {
    start.textContent = save.played ? 'つづきから' : 'はじめる';
    intro.hidden = save.played;
    progress.hidden = !save.played;
    if (!save.played) return;
    const [place, stars] = progressText(save);
    progress.querySelector('b').textContent = place;
    progress.querySelector('span').textContent = stars;
  }

  // この画面には戻らないので、景色の大きな canvas を手放す
  function leave() {
    scene.repaint = null;
    scene.width = 0;
  }

  drawScene(scene, sprites);
  drawTitleArt(document.getElementById('title-art'), sprites);
  refresh();
  return { refresh, leave };
}
