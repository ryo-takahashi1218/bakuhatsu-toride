import { FIELD, FORT, STAGES } from '../sim/data.js';
import { padAction } from '../sim/run.js';
import {
  drawFxAir, drawFxGround, drawFxScreen, drawFxShadows, drawJoltedFort, drawMonsterShadows, drawMonsters, drawPad, drawReach,
  drawTower, shakeOf,
} from './fx.js';
import { drawExtraAir, drawExtraGround } from './fx-unlocks.js';
import { drawBackground, drawMissile } from './sprites.js';

const MAX_PIXEL_RATIO = 2;

export function createRenderer(canvas, sprites) {
  const ctx = canvas.getContext('2d');
  // padAction はオブジェクトを作るので、値段が変わりうるときだけ呼ぶ。最大の段は 0
  const costs = new Float64Array(Math.max(...STAGES.map((stage) => stage.pads.length)));
  let pricedRun = null;
  let pricedLevels = -1;
  let pricedType = '';
  // 背の高い設置物が、下の台座の設置物を隠さない順
  let padOrder = [];

  function updateCosts(run, type) {
    let levels = 0;
    for (let pad = 0; pad < run.stage.pads.length; pad++) levels += (run.towers[pad]?.level ?? 0) + (run.towers[pad]?.extra ?? 0);
    if (run === pricedRun && levels === pricedLevels && type === pricedType) return;
    if (run !== pricedRun) padOrder = run.stage.pads.map((_, pad) => pad).sort((a, b) => run.stage.pads[a].y - run.stage.pads[b].y);
    pricedRun = run;
    pricedLevels = levels;
    pricedType = type;
    for (let pad = 0; pad < run.stage.pads.length; pad++) costs[pad] = padAction(run, pad, type)?.cost ?? 0;
  }

  function drawEmptyPads(fx, run, spotPad) {
    for (let pad = 0; pad < run.stage.pads.length; pad++) {
      if (run.towers[pad]) continue;
      const lit = (spotPad < 0 || pad === spotPad) && run.coins >= costs[pad];
      drawPad(ctx, fx, pad, costs[pad], lit);
    }
  }

  function drawTowers(fx, run) {
    for (const pad of padOrder) {
      const tower = run.towers[pad];
      if (tower) drawTower(ctx, fx, pad, tower.level, tower.angle, costs[pad], run.coins >= costs[pad], tower.type);
    }
  }

  function drawMissiles(fx, missiles) {
    for (let i = 0; i < missiles.length; i++) {
      const s = missiles[i];
      if (s.alive) drawMissile(ctx, sprites, s.x, s.y, s.vx, s.vy, fx.frame);
    }
  }

  // spotPad が 0 以上なら、その空き台座だけを光らせる
  function draw(run, fx, spotPad = -1, buildType = 'missile') {
    updateCosts(run, buildType);
    const shake = shakeOf(fx);
    // 揺れでできる隙間に前のコマが残らないよう、揺らす前にも背景を描く
    drawBackground(ctx, sprites);
    ctx.save();
    ctx.translate(shake.x, shake.y);
    drawBackground(ctx, sprites);
    drawFxGround(ctx, fx);
    drawExtraGround(ctx, fx, run);
    drawReach(ctx, fx);
    drawEmptyPads(fx, run, spotPad);
    drawJoltedFort(ctx, fx, FORT.x, FORT.y, run.fort.hp, run.fort.maxHp);
    drawMonsterShadows(ctx, fx, run.monsters);
    drawFxShadows(ctx, fx);
    drawMonsters(ctx, fx, run.monsters);
    drawTowers(fx, run);
    // 決着後はシミュレーションが止まるので、描くと空中で静止して見える
    if (!run.ended) drawMissiles(fx, run.missiles);
    drawExtraAir(ctx, fx, run);
    drawFxAir(ctx, fx);
    ctx.restore();
    drawFxScreen(ctx, fx);
  }

  // 大きさを変えると canvas の中身が消えるので、呼んだ側で描き直す
  function fit() {
    const ratio = Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO);
    const width = Math.round(canvas.clientWidth * ratio);
    const height = Math.round(canvas.clientHeight * ratio);
    if (width === 0 || height === 0) return false;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      ctx.setTransform(width / FIELD.w, 0, 0, height / FIELD.h, 0, 0);
    }
    return true;
  }

  function clientPoint(x, y) {
    const rect = canvas.getBoundingClientRect();
    return { x: rect.left + (x * rect.width) / FIELD.w, y: rect.top + (y * rect.height) / FIELD.h };
  }

  function fieldPoint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return { x: ((clientX - rect.left) * FIELD.w) / rect.width, y: ((clientY - rect.top) * FIELD.h) / rect.height };
  }

  return { draw, fit, clientPoint, fieldPoint };
}
