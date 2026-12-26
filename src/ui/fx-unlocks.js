// 解放した設置物とスキルの、エフェクトと盤面に置くものの描画
import { MONSTERS, SKILLS, LIMITS as SIM_LIMITS } from '../sim/data.js';
import { addGlow, addPuff, addRing, addSparkles, addSparks, addTumbling, showBanner } from './fx.js';
import { drawShadow, drawSprite, drawTurnedSprite, TURRET_LIFT } from './sprites.js';

const TAU = Math.PI * 2;
const LIMITS = { pellets: 64, rings: 24, falls: 48 };
const PELLET_FRAMES = 6;
const FROST_FRAMES = 26;
const WAVE_FRAMES = 36;
const WAVE_REACH = 700;
const ZAP_FRAMES = 12;
const ZAP_STEPS = 3;
const ZAP_JITTER = 7;
const RECOIL_FRAMES = 9;
// 台座の中心から、設置物の絵の足元まで
const BODY_FOOT = 12;
const TOP_MARGIN = 2;
const SHELL_HEIGHT = 120;
const BOMB_HEIGHT = 190;
const METEOR_FROM = { x: 220, y: -300 };
const METEOR_SIZE = 1.5;
const METEOR_ANGLE = Math.atan2(-METEOR_FROM.y, -METEOR_FROM.x);
const MINE_BLINK_FRAMES = 20;
const ICE = '#8fe3ff';
const FROZEN_SCALE = 1.25;

const pool = (length) => Array.from({ length }, () => ({ born: 0, end: 0, x: 0, y: 0, fromX: 0, fromY: 0, r: 0, kind: '', alive: false }));

export function createExtra(padCount) {
  return {
    pellets: pool(LIMITS.pellets),
    rings: pool(LIMITS.rings),
    falls: pool(LIMITS.falls),
    zaps: Array.from({ length: padCount }, () => ({
      born: 0, count: 0, points: Array.from({ length: SIM_LIMITS.zapPoints }, () => ({ x: 0, y: 0 })),
    })),
    next: { pellets: 0, rings: 0, falls: 0 },
  };
}

function take(extra, name) {
  const list = extra[name];
  const item = list[extra.next[name]];
  extra.next[name] = (extra.next[name] + 1) % list.length;
  item.alive = true;
  return item;
}

// 上端の台座では、背の高い絵を足元を揃えたまま縮めて、盤面の中に収める
export function bodyFit(set, level, padY) {
  const size = Math.min(1, (padY + BODY_FOOT - TOP_MARGIN) / (set.tops[level - 1] + BODY_FOOT));
  return { size, shift: BODY_FOOT * (1 - size) };
}

// 発射口の位置。回らない絵は tips、回る砲は向きの先
function muzzleOf(fx, run, pad) {
  const tower = run.towers[pad];
  const { x, y } = run.stage.pads[pad];
  const set = fx.sprites.unlocks.towers[tower.type];
  if (!set.rotates) {
    const [tx, ty] = set.tips[tower.level - 1][0];
    const { size, shift } = bodyFit(set, tower.level, y);
    return { x: x + tx * size, y: y + shift + ty * size };
  }
  const reach = set.muzzle[tower.level - 1];
  return { x: x + Math.cos(tower.angle) * reach, y: y - TURRET_LIFT + Math.sin(tower.angle) * reach };
}

function ring(fx, kind, x, y, r, frames) {
  const item = take(fx.extra, 'rings');
  item.kind = kind;
  item.x = x;
  item.y = y;
  item.r = r;
  item.born = fx.frame;
  item.end = fx.frame + frames;
}

function fall(fx, run, kind, x, y, ticks, fromX, fromY) {
  const item = take(fx.extra, 'falls');
  item.kind = kind;
  item.x = x;
  item.y = y;
  item.fromX = fromX;
  item.fromY = fromY;
  item.born = run.tick;
  item.end = run.tick + ticks;
}

export function showUnlockEvent(fx, run, event) {
  const { effects } = fx.sprites;
  switch (event.type) {
    case 'shot': {
      const from = muzzleOf(fx, run, event.pad);
      const pellet = take(fx.extra, 'pellets');
      pellet.x = event.tx;
      pellet.y = event.ty;
      pellet.fromX = from.x;
      pellet.fromY = from.y;
      pellet.born = fx.frame;
      fx.recoilLeft[event.pad] = RECOIL_FRAMES;
      addGlow(fx, effects.glowWhite, from.x, from.y, 13, 4, 1);
      break;
    }
    case 'frost': {
      const from = muzzleOf(fx, run, event.pad);
      addGlow(fx, effects.glowWhite, from.x, from.y, 20, 8, 0.9);
      ring(fx, 'frost', event.x, event.y, event.r, FROST_FRAMES);
      addSparkles(fx, event.x, event.y, Math.round(event.r / 5), event.r);
      break;
    }
    case 'zap': {
      const zap = fx.extra.zaps[event.pad];
      zap.born = fx.frame;
      zap.count = event.count;
      for (let i = 0; i < event.count; i++) Object.assign(zap.points[i], event.points[i]);
      Object.assign(zap.points[0], muzzleOf(fx, run, event.pad));
      addGlow(fx, effects.glowWhite, zap.points[0].x, zap.points[0].y, 24, 8, 1);
      for (let i = 1; i < event.count; i++) addGlow(fx, effects.glowWhite, zap.points[i].x, zap.points[i].y, 16, 7, 0.8);
      break;
    }
    case 'mineLaid':
      addPuff(fx, effects.dust, event.x, event.y, 9, 22, 0.5, 0.7);
      break;
    case 'lob': {
      const from = muzzleOf(fx, run, event.pad);
      fx.recoilLeft[event.pad] = RECOIL_FRAMES;
      addGlow(fx, effects.glowWarm, from.x, from.y, 52, 10, 1);
      for (let i = 0; i < 4; i++) addPuff(fx, effects.smoke, from.x, from.y, 12, 36, 0.9, 0.7);
      fall(fx, run, 'shell', event.tx, event.ty, event.ticks, from.x, from.y);
      break;
    }
    case 'bombDrop':
      fall(fx, run, 'bomb', event.x, event.y, event.ticks, event.x, event.y - BOMB_HEIGHT);
      break;
    case 'meteorDrop':
      fall(fx, run, 'meteor', event.x, event.y, event.ticks, event.x + METEOR_FROM.x, event.y + METEOR_FROM.y);
      break;
    case 'skill':
      showBanner(fx, SKILLS[event.id].name);
      if (event.id === 'freeze') ring(fx, 'wave', event.x, event.y, WAVE_REACH, WAVE_FRAMES);
      break;
  }
}

// 爆発の種類ごとの足し分。揺れと全画面の光は使わない
export function flavorExplosion(fx, kind, x, y, r) {
  const { effects } = fx.sprites;
  if (kind === 'mine') {
    for (let i = 0; i < 8; i++) addTumbling(fx, 0, effects.clods[i % effects.clods.length], x, y, 1.8, 6.5, 50, 0.9);
    addRing(fx, x, y, 6, r * 1.1, 24, 3);
  } else if (kind === 'mortar' || kind === 'meteor') {
    const huge = kind === 'meteor';
    addGlow(fx, effects.glowGold, x, y, r * (huge ? 2.6 : 2), 22, 0.9);
    addRing(fx, x, y, r * 0.2, r * (huge ? 2 : 1.7), 26, huge ? 10 : 7);
    addSparks(fx, x, y, huge ? 28 : 14, r * 0.1 + 2, 2.4);
    for (let i = 0; i < (huge ? 14 : 7); i++) addPuff(fx, effects.smoke, x, y, r * 0.4, 64, huge ? 3.2 : 2, 0.8);
  } else if (kind === 'bomb') {
    addSparks(fx, x, y, 6, 3, 4);
  } else if (kind === 'card') {
    addSparkles(fx, x, y, 6, r);
  }
}

export function drawMines(ctx, fx, mines) {
  const sprites = fx.sprites.unlocks.mine;
  for (let i = 0; i < mines.length; i++) {
    const mine = mines[i];
    if (mine.alive) drawSprite(ctx, sprites[Math.floor(fx.frame / MINE_BLINK_FRAMES + i) % 2], mine.x, mine.y);
  }
}

function drawRings(ctx, fx) {
  for (const item of fx.extra.rings) {
    if (!item.alive) continue;
    const t = (fx.frame - item.born) / (item.end - item.born);
    if (t >= 1) {
      item.alive = false;
      continue;
    }
    const grow = 1 - (1 - t) * (1 - t);
    const radius = item.kind === 'wave' ? item.r * grow : item.r * Math.min(1, 0.4 + t * 3);
    ctx.beginPath();
    ctx.arc(item.x, item.y, radius, 0, TAU);
    if (item.kind === 'frost') {
      ctx.globalAlpha = 0.3 * (1 - t);
      ctx.fillStyle = ICE;
      ctx.fill();
    }
    ctx.globalAlpha = 1 - t;
    ctx.strokeStyle = ICE;
    ctx.lineWidth = item.kind === 'wave' ? 12 * (1 - t) + 2 : 3;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

// 着弾する場所の印
function drawTargets(ctx, fx, run) {
  ctx.strokeStyle = '#ff6a5c';
  ctx.lineWidth = 2;
  for (const item of fx.extra.falls) {
    if (!item.alive || run.tick >= item.end) continue;
    const t = (run.tick - item.born) / (item.end - item.born);
    const r = item.kind === 'meteor' ? 30 : 13;
    ctx.globalAlpha = 0.35 + 0.5 * t;
    ctx.beginPath();
    ctx.ellipse(item.x, item.y, r * (1.5 - t * 0.5), r * (1.5 - t * 0.5) * 0.6, 0, 0, TAU);
    ctx.stroke();
    drawShadow(ctx, fx.sprites, item.x, item.y, r * t);
  }
  ctx.globalAlpha = 1;
}

export function drawExtraGround(ctx, fx, run) {
  drawMines(ctx, fx, run.mines);
  if (!run.ended) drawTargets(ctx, fx, run);
  drawRings(ctx, fx);
}

function drawFalls(ctx, fx, run) {
  const { unlocks } = fx.sprites;
  for (const item of fx.extra.falls) {
    if (!item.alive) continue;
    if (run.tick >= item.end) {
      item.alive = false;
      continue;
    }
    const t = (run.tick - item.born) / (item.end - item.born);
    const x = item.fromX + (item.x - item.fromX) * t;
    let y = item.fromY + (item.y - item.fromY) * t;
    if (item.kind === 'shell') {
      y -= SHELL_HEIGHT * 4 * t * (1 - t);
      const slope = item.y - item.fromY - SHELL_HEIGHT * 4 * (1 - 2 * t);
      drawTurnedSprite(ctx, unlocks.shell, x, y, Math.atan2(slope, item.x - item.fromX), 1.15);
    } else if (item.kind === 'bomb') {
      drawSprite(ctx, unlocks.bomb, x, y, 1.1);
    } else {
      drawTurnedSprite(ctx, unlocks.meteor, x, y, METEOR_ANGLE, METEOR_SIZE);
    }
  }
}

function drawPellets(ctx, fx) {
  const sprite = fx.sprites.unlocks.pellet;
  for (const item of fx.extra.pellets) {
    if (!item.alive) continue;
    const t = (fx.frame - item.born + 1) / PELLET_FRAMES;
    if (t > 1) {
      item.alive = false;
      continue;
    }
    const x = item.fromX + (item.x - item.fromX) * t;
    const y = item.fromY + (item.y - item.fromY) * t;
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = '#ffe14d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(item.fromX, item.fromY);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.globalAlpha = 1;
    drawTurnedSprite(ctx, sprite, x, y, Math.atan2(item.y - item.fromY, item.x - item.fromX), 1.2);
  }
}

// 折れ線を、毎フレーム少しずつ違う形にする
function traceZap(ctx, fx, zap) {
  ctx.beginPath();
  ctx.moveTo(zap.points[0].x, zap.points[0].y);
  for (let i = 1; i < zap.count; i++) {
    const from = zap.points[i - 1];
    const to = zap.points[i];
    const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    for (let step = 1; step < ZAP_STEPS; step++) {
      const t = step / ZAP_STEPS;
      const offset = Math.sin(fx.frame * 12.9 + i * 78.2 + step * 37.7) * ZAP_JITTER;
      ctx.lineTo(from.x + (to.x - from.x) * t - ((to.y - from.y) / length) * offset, from.y + (to.y - from.y) * t + ((to.x - from.x) / length) * offset);
    }
    ctx.lineTo(to.x, to.y);
  }
}

function drawZaps(ctx, fx) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const zap of fx.extra.zaps) {
    const left = ZAP_FRAMES - (fx.frame - zap.born);
    if (zap.count === 0 || left <= 0) continue;
    ctx.globalAlpha = Math.min(1, left / (ZAP_FRAMES / 2));
    traceZap(ctx, fx, zap);
    ctx.strokeStyle = '#8a5cd8';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = '#ffe14d';
    ctx.lineWidth = 3.4;
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

export function drawExtraAir(ctx, fx, run) {
  drawPellets(ctx, fx);
  drawZaps(ctx, fx);
  if (!run.ended) drawFalls(ctx, fx, run);
}

// 遅い敵は足元の水色の輪、凍った敵は氷をかぶせる
export function drawChill(ctx, fx, monster, x, y, r) {
  if (monster.frozen) {
    drawSprite(ctx, fx.sprites.unlocks.ice, x, y, (r * FROZEN_SCALE) / 16);
    return;
  }
  if (!monster.slow) return;
  ctx.strokeStyle = ICE;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.ellipse(x, y + r * 0.8, r * 1.1, r * 0.5, 0, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = '#eefaff';
  for (let i = 0; i < 3; i++) {
    const angle = fx.frame * 0.05 + (i * TAU) / 3 + MONSTERS[monster.kind].r;
    ctx.fillRect(x + Math.cos(angle) * r - 1.5, y + Math.sin(angle) * r * 0.6 - 1.5, 3, 3);
  }
}
