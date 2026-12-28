import { TOWER_LEVELS } from './sprites.js';

const SLOW_STEPS = 8;
export const DEFAULT_SCALE = 2.5;
const LINE = 2;
const THIN_LINE = 1.4;
const TURRET_HALF = 28;
const BODY_HALF_W = 28;
const BODY_HALF_H = 56;
export const ICON_HALF = 20;
export const ICE_RADIUS = 16;

export const COLOR = {
  outline: '#15121f',
  light: '#fff6d8',
  shade: '#2b1250',
  white: '#ffffff',
  steel: '#5c6b8a',
  steelDark: '#39435c',
  steelLight: '#94a6c8',
  red: '#e5484d',
  redDark: '#9c2f45',
  gold: '#ffc93c',
  yellow: '#ffe14d',
  orange: '#ff8a2a',
  ice: '#8fe3ff',
  iceDeep: '#4aa8e8',
  snow: '#eefaff',
  purple: '#8a5cd8',
  purpleDark: '#553a8f',
  green: '#5fbf6a',
  greenDark: '#35804a',
  wood: '#8a5a3c',
  rock: '#8a6a66',
  lamp: '#ffb655',
};

// ---- 下ごしらえ（sprites.js が同じ関数を export したら置き換える） ----

function mix(from, to, amount) {
  const a = parseInt(from.slice(1), 16);
  const b = parseInt(to.slice(1), 16);
  const channel = (shift) => Math.round(((a >> shift) & 255) * (1 - amount) + ((b >> shift) & 255) * amount);
  return `#${((1 << 24) | (channel(16) << 16) | (channel(8) << 8) | channel(0)).toString(16).slice(1)}`;
}
const lighter = (color, amount) => mix(color, COLOR.light, amount);
const darker = (color, amount) => mix(color, COLOR.shade, amount);

export function ellipsePath(x, y, rx, ry = rx, rotation = 0) {
  const path = new Path2D();
  path.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2);
  return path;
}

export function linePath(points) {
  const path = new Path2D();
  points.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
  return path;
}

export function polygonPath(points) {
  const path = linePath(points);
  path.closePath();
  return path;
}

export function boxPath(x, y, w, h, radius) {
  const path = new Path2D();
  path.roundRect(x, y, w, h, radius);
  return path;
}

function strokeShape(ctx, path, color = COLOR.outline, width = LINE) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke(path);
}

export const strokeLine = (ctx, points, color, width) => strokeShape(ctx, linePath(points), color, width);

export function outlinedLine(ctx, points, color, width) {
  strokeLine(ctx, points, COLOR.outline, width + LINE * 1.6);
  strokeLine(ctx, points, color, width);
}

export function fillShape(ctx, path, color) {
  ctx.fillStyle = color;
  ctx.fill(path);
}

function fillOutsideOf(ctx, path, dx, dy, color) {
  const rest = new Path2D();
  rest.rect(-1000, -1000, 2000, 2000);
  rest.addPath(path, { e: dx, f: dy });
  ctx.fillStyle = color;
  ctx.fill(rest, 'evenodd');
}

export function toon(ctx, path, color, { depth = 2.4, line = LINE, light = 0.55, shade = 0.36 } = {}) {
  ctx.save();
  ctx.clip(path);
  fillShape(ctx, path, color);
  fillOutsideOf(ctx, path, depth * 0.55, depth * 0.6, lighter(color, light));
  fillOutsideOf(ctx, path, -depth, -depth * 1.1, darker(color, shade));
  ctx.restore();
  strokeShape(ctx, path, COLOR.outline, line);
}

export function glint(ctx, x, y, rx, ry) {
  ctx.globalAlpha = 0.85;
  fillShape(ctx, ellipsePath(x, y, rx, ry, -0.6), COLOR.white);
  ctx.globalAlpha = 1;
}

export function makeSprite(scale, halfW, halfH, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(halfW * 2 * scale);
  canvas.height = Math.ceil(halfH * 2 * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.translate(halfW, halfH);
  paint(ctx);
  return { canvas, halfW, halfH };
}

function tinted(sprite, color) {
  const canvas = document.createElement('canvas');
  canvas.width = sprite.canvas.width;
  canvas.height = sprite.canvas.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(sprite.canvas, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  fillShape(ctx, boxPath(0, 0, canvas.width, canvas.height, 0), color);
  return { canvas, halfW: sprite.halfW, halfH: sprite.halfH };
}

export function starPath(x, y, outer, inner, points) {
  return polygonPath(Array.from({ length: points * 2 }, (_, i) => {
    const angle = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const reach = i % 2 ? inner : outer;
    return [x + Math.cos(angle) * reach, y + Math.sin(angle) * reach];
  }));
}

// 下端の中央を (x, y) にした六角柱の結晶
export function crystal(ctx, x, y, w, h, tilt = 0, color = COLOR.ice) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  toon(ctx, polygonPath([[-w * 0.6, 0], [-w, -h * 0.62], [0, -h], [w, -h * 0.62], [w * 0.6, 0]]), color, { depth: 2, light: 0.85, shade: 0.28, line: 1.7 });
  strokeLine(ctx, [[0, -h + 2], [-w * 0.15, -2]], COLOR.white, 1.1);
  ctx.restore();
}

// ---- バラマキ砲（+x を向く） ----

const SCATTER_TUBES = [{ rows: [-6, 0, 6], radius: 3.2 }, { rows: [-8.4, -2.8, 2.8, 8.4], radius: 3 }, { rows: [-10, -5, 0, 5, 10], radius: 2.8 }];

function drawScatterTurret(ctx, level) {
  const { rows, radius } = SCATTER_TUBES[level - 1];
  const half = Math.max(...rows) + radius;
  if (level >= 2) {
    for (const side of [-1, 1]) toon(ctx, boxPath(-12, side * (half + 1) - 4, 11, 8, 3), COLOR.orange, { depth: 1.4, line: 1.7 });
  }
  // 中央の筒を最後に描いて、束の丸みを出す
  for (const row of [...rows].sort((a, b) => Math.abs(b) - Math.abs(a))) {
    const reach = 19 - Math.abs(row) * 0.25;
    toon(ctx, boxPath(-4, row - radius, reach + 1, radius * 2, 1.8), level === 3 ? '#fff0a8' : COLOR.yellow, { depth: 1.6, line: 1.6 });
    toon(ctx, ellipsePath(reach - 2.5, row, 2.3, radius), COLOR.steelLight, { depth: 0.8, line: 1.4 });
    fillShape(ctx, ellipsePath(reach - 2.2, row, 1, radius * 0.5), COLOR.outline);
  }
  toon(ctx, boxPath(5, -half - 0.8, 3.6, half * 2 + 1.6, 1.6), level === 3 ? COLOR.red : COLOR.steel, { depth: 1.1, line: 1.6 });
  toon(ctx, ellipsePath(-7, 0, 9.5, half + 0.5), COLOR.gold, { depth: 2.6 });
  toon(ctx, ellipsePath(-8, 0, 4.2), level === 1 ? COLOR.steel : level === 2 ? COLOR.orange : COLOR.red, { depth: 1.2, line: 1.6 });
  if (level === 3) fillShape(ctx, starPath(-8, 0, 3, 1.3, 5), COLOR.white);
  glint(ctx, -10.5, -half * 0.55, 2.4, 1.2);
}

// ---- オオヅツ（+x を向き、砲口が上を向く） ----

function drawMortarTurret(ctx, level) {
  const half = [9.5, 11, 12.5][level - 1];
  if (level >= 2) {
    for (const side of [-1, 1]) toon(ctx, boxPath(-13, side * (half + 1.5) - 3.5, 19, 7, 2.5), COLOR.steelDark, { depth: 1.4 });
  }
  toon(ctx, ellipsePath(-9, 0, 8, half), COLOR.steel, { depth: 2.4 });
  toon(ctx, boxPath(-9, -half + 0.5, 21, half * 2 - 1, 4), level === 3 ? '#b8343f' : COLOR.red, { depth: 3.2 });
  toon(ctx, boxPath(-3, -half - 0.8, 4.5, half * 2 + 1.6, 1.8), level === 3 ? COLOR.gold : COLOR.steelLight, { depth: 1.2, line: 1.6 });
  toon(ctx, ellipsePath(12, 0, 7, half + 1.6), level === 3 ? COLOR.gold : COLOR.steelLight, { depth: 2.2 });
  fillShape(ctx, ellipsePath(12.6, 0, 4.4, half - 2.4), COLOR.outline);
  fillShape(ctx, ellipsePath(14, 1, 2.2, half - 4.8), '#4a2038');
  if (level >= 2) {
    for (const side of [-1, 1]) fillShape(ctx, ellipsePath(-6, side * (half - 3.4), 1.5), COLOR.white);
  }
  if (level === 3) {
    for (const side of [-1, 1]) toon(ctx, polygonPath([[-12, side * (half - 2)], [-21, side * (half + 4)], [-14, side * 3]]), COLOR.gold, { depth: 1, line: 1.6 });
    toon(ctx, starPath(6, 0, 3.8, 1.7, 5), COLOR.yellow, { depth: 0.8, line: 1.2 });
  }
  glint(ctx, 1, -half * 0.55, 3.4, 1.3);
}

// ---- コオリ砲（原点は土台の中心） ----

function drawFrostBody(ctx, level) {
  toon(ctx, polygonPath([[-9, 2], [-5, -8], [5, -8], [9, 2]]), COLOR.steelLight, { depth: 2 });
  if (level >= 2) {
    for (const side of [-1, 1]) crystal(ctx, side * 12, 3, 4, level === 3 ? 19 : 14, side * 0.3, level === 3 ? COLOR.iceDeep : COLOR.ice);
  }
  toon(ctx, boxPath(-8.5, -19, 17, 12, 4), COLOR.ice, { depth: 2.6, light: 0.85, shade: 0.24 });
  strokeLine(ctx, [[0, -18], [0, -8]], COLOR.outline, THIN_LINE);
  glint(ctx, -4.6, -15, 1.3, 2.4);
  toon(ctx, boxPath(-10, -22, 20, 5, 2.5), level === 3 ? COLOR.iceDeep : COLOR.steelLight, { depth: 1.4 });
  if (level === 3) {
    for (const x of [-7, 0, 7]) toon(ctx, polygonPath([[x - 2.4, -18], [x + 2.4, -18], [x, -12.5]]), COLOR.snow, { depth: 0.8, line: 1.2, shade: 0.2 });
    for (const side of [-1, 1]) crystal(ctx, side * 6, -21, 3.4, 13, side * 0.6, COLOR.snow);
  }
  crystal(ctx, 0, -21, [5.5, 6.2, 7][level - 1], [15, 18, 22][level - 1]);
}

// ---- イナズマ塔 ----

const BOLT_ORB_Y = [-28, -30, -32];
const BOLT_ORB_R = [5.5, 6.5, 7.8];

function drawBoltBody(ctx, level) {
  const top = BOLT_ORB_Y[level - 1];
  const orb = BOLT_ORB_R[level - 1];
  if (level === 3) {
    for (const side of [-1, 1]) toon(ctx, polygonPath([[side * 7, 3], [side * 17, -20], [side * 12, 4]]), COLOR.gold, { depth: 1.2, line: 1.7 });
  }
  toon(ctx, polygonPath([[-10, 2], [-2.5, top], [2.5, top], [10, 2], [0, 5]]), level === 3 ? '#6b46b8' : COLOR.purple, { depth: 3 });
  const rings = [[-8, 11], [-16, 9], [-1, 13]].slice(0, level);
  for (const [y, rx] of rings.sort((a, b) => a[0] - b[0])) {
    const front = new Path2D();
    front.ellipse(0, y, rx, rx * 0.34, 0, -0.15, Math.PI + 0.15);
    strokeShape(ctx, front, COLOR.outline, 5.4);
    strokeShape(ctx, front, level === 1 ? COLOR.steelLight : COLOR.yellow, 2.4);
  }
  if (level >= 2) {
    for (const side of [-1, 1]) outlinedLine(ctx, [[side * (orb + 2), top + 2], [side * (orb + 7), top - 2], [side * (orb + 5), top - 4], [side * (orb + 9), top - 9]], COLOR.yellow, 1.6);
  }
  toon(ctx, ellipsePath(0, top - 2, orb), COLOR.yellow, { depth: 2.2, light: 0.85, shade: 0.22 });
  glint(ctx, -orb * 0.35, top - 2 - orb * 0.4, orb * 0.3, orb * 0.18);
  if (level === 3) outlinedLine(ctx, [[0, top - orb - 3], [-2, top - orb - 7], [1.5, top - orb - 8], [0, top - orb - 12]], COLOR.yellow, 1.4);
}

// ---- ジライ工房 ----

const MINE_CHIMNEYS = [[[8, -26]], [[8, -32]], [[9, -34], [-10, -31]]];

function drawChimney(ctx, x, top, color) {
  toon(ctx, boxPath(x - 4, top + 2, 8, -top - 14, 1.5), color, { depth: 1.6, line: 1.7 });
  toon(ctx, boxPath(x - 5.2, top, 10.4, 4.6, 1.5), COLOR.steelDark, { depth: 1, line: 1.7 });
}

function drawMineBody(ctx, level) {
  for (const [x, top] of MINE_CHIMNEYS[level - 1]) drawChimney(ctx, x, top, level === 3 ? COLOR.steelLight : COLOR.orange);
  toon(ctx, boxPath(-14, -13, 28, 19, 3), level === 3 ? COLOR.greenDark : COLOR.green, { depth: 2.6 });
  toon(ctx, polygonPath([[-17.5, -11], [-9, -23], [9, -23], [17.5, -11]]), COLOR.orange, { depth: 2.4 });
  const door = boxPath(-4.5, -5, 9, 11, [4.5, 4.5, 0, 0]);
  fillShape(ctx, door, COLOR.wood);
  strokeShape(ctx, door, COLOR.outline, 1.7);
  fillShape(ctx, ellipsePath(2, 1, 1.1), COLOR.gold);
  if (level >= 2) {
    for (const x of [-9.5, 9.5]) {
      toon(ctx, boxPath(x - 2.8, -7, 5.6, 5.6, 1.5), COLOR.lamp, { depth: 0.8, line: 1.4 });
    }
    drawMineShape(ctx, -15, 5, 0.6, false);
  }
  if (level === 3) {
    for (const x of [-9, -3, 3, 9]) strokeLine(ctx, [[x - 1.8, -12], [x + 1.8, -9]], COLOR.yellow, 2);
    toon(ctx, starPath(0, -18, 7, 5, 8), COLOR.gold, { depth: 1, line: 1.5 });
    fillShape(ctx, ellipsePath(0, -18, 2), COLOR.outline);
    drawMineShape(ctx, 15, 5, 0.6, false);
  }
}

// ---- 弾・地雷・爆弾・隕石・氷 ----

export function drawMineShape(ctx, x, y, size, lit) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  for (const angle of [-Math.PI, -Math.PI * 0.75, -Math.PI / 2, -Math.PI / 4, 0]) {
    outlinedLine(ctx, [[Math.cos(angle) * 7, Math.sin(angle) * 6 + 1], [Math.cos(angle) * 11, Math.sin(angle) * 9 + 1]], COLOR.steelLight, 2.4);
  }
  toon(ctx, ellipsePath(0, 2, 9.5, 6.5), COLOR.steelDark, { depth: 2 });
  toon(ctx, ellipsePath(0, -2, 4.2, 3.6), lit ? COLOR.yellow : COLOR.redDark, { depth: 1.2, line: 1.6 });
  if (lit) glint(ctx, -1.2, -3.2, 1.8, 1.2);
  ctx.restore();
}

function drawMineFrame(ctx, lit) {
  if (lit) {
    ctx.globalAlpha = 0.4;
    fillShape(ctx, ellipsePath(0, 0, 14, 12), COLOR.orange);
    ctx.globalAlpha = 1;
  }
  drawMineShape(ctx, 0, 0, 1, lit);
}

function drawPellet(ctx) {
  toon(ctx, ellipsePath(0, 0, 4.6, 3.4), COLOR.yellow, { depth: 1.2, line: 1.5, light: 0.85 });
  fillShape(ctx, ellipsePath(1, -1, 1.2), COLOR.white);
}

export function drawShell(ctx) {
  for (const side of [-1, 1]) toon(ctx, polygonPath([[-8, side * 5], [-14, side * 9], [-13, side * 2]]), COLOR.redDark, { depth: 0.8, line: 1.6 });
  toon(ctx, ellipsePath(0, 0, 12, 8.5), COLOR.steelDark, { depth: 3, light: 0.75 });
  toon(ctx, boxPath(-3, -8.6, 4.4, 17.2, 2), COLOR.red, { depth: 1.2, line: 1.5 });
  glint(ctx, 5, -3.6, 2.8, 1.5);
}

// 下向きに落ちる
export function drawBomb(ctx) {
  for (const side of [-1, 1]) toon(ctx, polygonPath([[side * 2, -6], [side * 8, -13], [side * 7, -4]]), COLOR.red, { depth: 0.8, line: 1.6 });
  toon(ctx, boxPath(-2.5, -13, 5, 7, 1), COLOR.redDark, { depth: 0.8, line: 1.6 });
  toon(ctx, smoothBombPath(), COLOR.steel, { depth: 3, light: 0.7 });
  strokeLine(ctx, [[-6, -1], [6, -1]], COLOR.yellow, 2.6);
  glint(ctx, -3, 3, 1.6, 2.6);
}

function smoothBombPath() {
  const path = new Path2D();
  path.moveTo(0, 13);
  path.bezierCurveTo(-9, 11, -9, -2, -3.5, -8);
  path.lineTo(3.5, -8);
  path.bezierCurveTo(9, -2, 9, 11, 0, 13);
  path.closePath();
  return path;
}

// +x に進み、炎は後ろへ伸びる
export function drawMeteorRock(ctx) {
  for (const [reach, width, color] of [[-44, 16, COLOR.red], [-34, 12, COLOR.orange], [-23, 8, COLOR.yellow]]) {
    const flame = polygonPath([[4, -width], [reach * 0.45, -width * 0.8], [reach * 0.75, -width * 1.05], [reach * 0.65, -width * 0.35], [reach, 0], [reach * 0.6, width * 0.3], [reach * 0.8, width], [reach * 0.4, width * 0.8], [4, width]]);
    fillShape(ctx, flame, color);
    if (color === COLOR.red) strokeShape(ctx, flame);
  }
  toon(ctx, polygonPath([[14, -3], [10, 9], [0, 14], [-9, 10], [-12, -1], [-7, -11], [3, -14], [11, -10]]), COLOR.rock, { depth: 4 });
  for (const [x, y, r] of [[3, -5, 3.4], [-4, 4, 2.6], [7, 5, 2]]) toon(ctx, ellipsePath(x, y, r), '#6a4a50', { depth: 1, line: 1.3 });
  strokeLine(ctx, [[12, -7], [15, -1], [12, 7]], COLOR.yellow, 2);
}

// 凍った敵に重ねるので、中が透けるように塗る
function drawIce(ctx) {
  const r = ICE_RADIUS;
  const block = polygonPath([[-r, -r * 0.45], [-r * 0.55, -r], [r * 0.15, -r * 0.85], [r * 0.6, -r * 1.1], [r, -r * 0.3], [r * 0.92, r * 0.75], [r * 0.4, r], [-r * 0.65, r * 0.95], [-r, r * 0.55]]);
  ctx.globalAlpha = 0.45;
  fillShape(ctx, block, COLOR.ice);
  ctx.globalAlpha = 0.6;
  fillShape(ctx, polygonPath([[-r, -r * 0.45], [-r * 0.55, -r], [r * 0.15, -r * 0.85], [-r * 0.45, -r * 0.25]]), COLOR.snow);
  ctx.globalAlpha = 1;
  strokeShape(ctx, block, COLOR.outline, LINE);
  strokeLine(ctx, [[-r * 0.72, -r * 0.3], [-r * 0.72, r * 0.35]], COLOR.white, 2);
  strokeLine(ctx, [[r * 0.45, r * 0.72], [r * 0.7, r * 0.45]], COLOR.white, 2);
  fillShape(ctx, starPath(r * 0.55, -r * 0.6, 4, 1.1, 4), COLOR.white);
}

// ---- 図案（40×40） ----

const ICE_SHARDS = [
  [[-2, -3], [-13, -17], [-3, -16]],
  [[3, -4], [8, -18], [17, -10]],
  [[5, 2], [18, 2], [13, 13]],
  [[0, 5], [6, 17], [-6, 17]],
  [[-5, 1], [-16, 11], [-18, -3]],
];

function drawCrumbleIcon(ctx) {
  fillShape(ctx, starPath(0, 0, 13, 5, 8), COLOR.yellow);
  for (const shard of ICE_SHARDS) toon(ctx, polygonPath(shard), COLOR.ice, { depth: 2, light: 0.85, shade: 0.28, line: 1.7 });
  fillShape(ctx, starPath(0, 0, 6, 2, 4), COLOR.white);
}

export function turnedInIcon(ctx, x, y, angle, size, paint) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(size, size);
  paint(ctx);
  ctx.restore();
}

function drawMissileIcon(ctx) {
  turnedInIcon(ctx, 1, -1, -Math.PI / 4, 1, () => {
    fillShape(ctx, polygonPath([[-10, -4], [-21, 0], [-10, 4]]), COLOR.orange);
    fillShape(ctx, polygonPath([[-10, -2], [-16, 0], [-10, 2]]), COLOR.yellow);
    for (const side of [-1, 1]) toon(ctx, polygonPath([[-9, side * 3], [-13, side * 11], [-3, side * 4]]), COLOR.redDark, { depth: 1, line: 1.7 });
    toon(ctx, boxPath(-10, -5.5, 18, 11, 2), '#f4f6ff', { depth: 2.2 });
    const nose = new Path2D();
    nose.moveTo(7, -5.5);
    nose.quadraticCurveTo(17, -4, 19, 0);
    nose.quadraticCurveTo(17, 4, 7, 5.5);
    nose.closePath();
    toon(ctx, nose, COLOR.red, { depth: 1.8 });
    toon(ctx, ellipsePath(0, 0, 2.6), COLOR.ice, { depth: 0.8, line: 1.4 });
  });
}

function drawScatterIcon(ctx) {
  toon(ctx, ellipsePath(0, 0, 17), COLOR.gold, { depth: 3.4 });
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(angle) * 10.2;
    const y = Math.sin(angle) * 10.2;
    toon(ctx, ellipsePath(x, y, 4.8), COLOR.yellow, { depth: 1.2, line: 1.5 });
    fillShape(ctx, ellipsePath(x, y, 2.3), COLOR.outline);
  }
  toon(ctx, ellipsePath(0, 0, 4), COLOR.orange, { depth: 1.2, line: 1.5 });
}

function drawMortarIcon(ctx) {
  turnedInIcon(ctx, 0, 0, -Math.PI * 0.3, 0.86, () => {
    toon(ctx, ellipsePath(-9, 0, 7.5, 10), COLOR.redDark, { depth: 2 });
    toon(ctx, boxPath(-9, -10, 19, 20, 3), COLOR.red, { depth: 3.4 });
    toon(ctx, boxPath(-4, -11, 5, 22, 2), COLOR.steelLight, { depth: 1.2, line: 1.6 });
    toon(ctx, ellipsePath(11, 0, 6, 12.5), COLOR.steelLight, { depth: 2 });
    fillShape(ctx, ellipsePath(11.5, 0, 3.5, 8.5), COLOR.outline);
  });
  toon(ctx, ellipsePath(-5, 10, 8.5), COLOR.steel, { depth: 2.4 });
  toon(ctx, ellipsePath(-5, 10, 3), COLOR.gold, { depth: 1, line: 1.4 });
}

const towerIcon = (y, size, paint) => (ctx) => turnedInIcon(ctx, 0, y, 0, size, () => paint(ctx, 1));

function drawAirstrikeIcon(ctx) {
  turnedInIcon(ctx, 0, -6, 0, 1, () => {
    toon(ctx, polygonPath([[-18, 2], [-3, -5], [3, -5], [18, 2], [18, 5], [-18, 5]]), COLOR.steelLight, { depth: 1.6, line: 1.7 });
    toon(ctx, polygonPath([[-8, -12], [8, -12], [3, -8], [-3, -8]]), COLOR.steel, { depth: 1, line: 1.6 });
    toon(ctx, ellipsePath(0, -2, 4.5, 11), COLOR.steel, { depth: 1.8, line: 1.7 });
    toon(ctx, ellipsePath(0, 2, 2.4, 3.2), COLOR.ice, { depth: 0.8, line: 1.2 });
  });
  for (const [x, y] of [[-9, 11], [9, 11]]) turnedInIcon(ctx, x, y, 0, 0.6, () => drawBomb(ctx));
}

function drawFreezeIcon(ctx) {
  toon(ctx, ellipsePath(0, 0, 18), COLOR.iceDeep, { depth: 3 });
  strokeShape(ctx, ellipsePath(0, 0, 14), COLOR.ice, 1.8);
  for (const [color, width] of [[COLOR.outline, 6], [COLOR.white, 2.8]]) {
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2 - Math.PI / 2;
      const at = (reach, turn = 0) => [Math.cos(angle + turn) * reach, Math.sin(angle + turn) * reach];
      strokeLine(ctx, [[0, 0], at(13)], color, width);
      strokeLine(ctx, [at(11.5, 0.38), at(8), at(11.5, -0.38)], color, width);
    }
  }
}

function drawMeteorIcon(ctx) {
  turnedInIcon(ctx, 7, 7, Math.PI / 4, 0.66, () => drawMeteorRock(ctx));
}

// ---- 成長アイテム（40×40）。丸・歯・ひし形で、色が分からなくても見分けられる形にする ----

function drawCoreIcon(ctx) {
  toon(ctx, ellipsePath(0, 0, 17), COLOR.iceDeep, { depth: 3.4 });
  strokeShape(ctx, ellipsePath(0, 0, 10.5), COLOR.snow, 2.6);
  toon(ctx, ellipsePath(0, 0, 5.5), COLOR.ice, { depth: 1.2, line: 1.6, light: 0.9 });
  glint(ctx, -8, -9, 4, 2.2);
}

function drawGearIcon(ctx) {
  const teeth = 6;
  const points = [];
  for (let i = 0; i < teeth; i++) {
    for (const [turn, reach] of [[-0.32, 12], [-0.2, 18.5], [0.2, 18.5], [0.32, 12]]) {
      const angle = ((i + turn) / teeth) * Math.PI * 2 - Math.PI / 2;
      points.push([Math.cos(angle) * reach, Math.sin(angle) * reach]);
    }
  }
  toon(ctx, polygonPath(points), COLOR.orange, { depth: 3 });
  fillShape(ctx, ellipsePath(0, 0, 5.5), COLOR.outline);
}

function drawGemIcon(ctx) {
  toon(ctx, polygonPath([[-10, -15], [10, -15], [18, -5], [0, 18], [-18, -5]]), '#e8559c', { depth: 3.4 });
  strokeLine(ctx, [[-18, -5], [18, -5]], COLOR.outline, THIN_LINE);
  strokeLine(ctx, [[-10, -15], [-6, -5], [0, 18], [6, -5], [10, -15]], COLOR.outline, THIN_LINE);
  glint(ctx, -8, -10, 3.4, 1.8);
}

const CURRENCY_ICONS = { cores: drawCoreIcon, gears: drawGearIcon, gems: drawGemIcon };

const ICONS = {
  missile: drawMissileIcon,
  scatter: drawScatterIcon,
  frost: towerIcon(16.5, 0.96, drawFrostBody),
  bolt: towerIcon(16, 0.9, drawBoltBody),
  mine: towerIcon(13, 1.05, drawMineBody),
  mortar: drawMortarIcon,
  airstrike: drawAirstrikeIcon,
  freeze: drawFreezeIcon,
  meteor: drawMeteorIcon,
  crumble: drawCrumbleIcon,
};

// 絵の中心から、塗ってある一番上までの高さ
function topOf({ canvas, halfH }) {
  const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  let i = 3;
  while (i < data.length && data[i] === 0) i += 4;
  return halfH - (Math.floor(i / 4 / canvas.width) * halfH * 2) / canvas.height;
}

// 遅い敵の足元の輪と、まわる雪の粒。半径 10 の敵に合わせて描く
function drawSlow(ctx, step) {
  ctx.fillStyle = 'rgb(6 6 18 / 0.5)';
  ctx.beginPath();
  ctx.ellipse(0, 6.5, 11.5, 4.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = COLOR.ice;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, 6.5, 13, 6, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = COLOR.snow;
  for (let i = 0; i < 3; i++) {
    const angle = ((i + step / SLOW_STEPS) * Math.PI * 2) / 3;
    ctx.fillRect(Math.cos(angle) * 13 - 2, 6.5 + Math.sin(angle) * 6 - 2, 4, 4);
  }
}

function drawSnowball(ctx) {
  ctx.fillStyle = COLOR.light;
  ctx.beginPath();
  ctx.arc(0, 0, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = LINE;
  ctx.strokeStyle = COLOR.outline;
  ctx.stroke();
  ctx.fillStyle = '#b5e2f5';
  for (const [x, y, r] of [[-6, 5, 5], [6, -5, 4], [7, 8, 3]]) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBall(ctx, turn) {
  ctx.fillStyle = COLOR.purple;
  ctx.beginPath();
  ctx.arc(0, 0, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = LINE;
  ctx.strokeStyle = COLOR.outline;
  ctx.stroke();
  ctx.fillStyle = COLOR.light;
  ctx.beginPath();
  ctx.arc(-1, -1, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = COLOR.yellow;
  for (let i = 0; i < 4; i++) {
    const angle = turn + (i * Math.PI) / 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * 6, Math.sin(angle) * 6);
    ctx.lineTo(Math.cos(angle + 0.35) * 11, Math.sin(angle + 0.35) * 11);
    ctx.lineTo(Math.cos(angle) * 16, Math.sin(angle) * 16);
    ctx.stroke();
  }
}

// ---- 公開する入口 ----

export function createUnlockSprites({ scale = DEFAULT_SCALE } = {}) {
  const levels = Array.from({ length: TOWER_LEVELS }, (_, i) => i + 1);
  const byLevel = (halfW, halfH, paint) => {
    const sprites = levels.map((level) => makeSprite(scale, halfW, halfH, (ctx) => paint(ctx, level)));
    return { sprites, white: sprites.map((sprite) => tinted(sprite, COLOR.white)) };
  };
  const turret = (paint, muzzle) => ({ rotates: true, muzzle, ...byLevel(TURRET_HALF, TURRET_HALF, paint) });
  const body = (paint, tips) => {
    const set = byLevel(BODY_HALF_W, BODY_HALF_H, paint);
    return { rotates: false, tips, tops: set.sprites.map(topOf), ...set };
  };
  const iconSprites = (table) => Object.fromEntries(Object.entries(table).map(([id, paint]) => [id, makeSprite(scale, ICON_HALF, ICON_HALF, paint)]));
  return {
    towers: {
      scatter: turret(drawScatterTurret, [19, 19, 19]),
      frost: body(drawFrostBody, [-36, -39, -43].map((y) => [[0, y]])),
      bolt: body(drawBoltBody, BOLT_ORB_Y.map((y) => [[0, y - 2]])),
      mine: body(drawMineBody, MINE_CHIMNEYS),
      mortar: turret(drawMortarTurret, [17, 17, 17]),
    },
    pellet: makeSprite(scale, 6, 5, drawPellet),
    shell: makeSprite(scale, 16, 11, drawShell),
    mine: [false, true].map((lit) => makeSprite(scale, 15, 13, (ctx) => drawMineFrame(ctx, lit))),
    bomb: makeSprite(scale, 10, 15, drawBomb),
    meteor: makeSprite(scale, 47, 20, drawMeteorRock),
    ice: makeSprite(scale, 20, 20, drawIce),
    snowball: makeSprite(scale, 21, 21, drawSnowball),
    ball: [0, 0.5, 1].map((turn) => makeSprite(scale, 18, 18, (ctx) => drawBall(ctx, turn))),
    slow: Array.from({ length: SLOW_STEPS }, (_, step) => makeSprite(scale, 16, 16, (ctx) => drawSlow(ctx, step))),
    icons: iconSprites(ICONS),
    currencies: iconSprites(CURRENCY_ICONS),
  };
}
