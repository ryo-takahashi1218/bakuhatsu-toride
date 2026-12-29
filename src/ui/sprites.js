import { MONSTERS } from '../sim/data.js';
import { formatPrice } from './number.js';
export const FACING = { right: 0, left: 1, down: 2, up: 3 };
export const WALK_STEPS = 4;
export const DAMAGE_STAGES = 3;
export const TOWER_LEVELS = 3;
export const PATH_WIDTH = 46;
export const TURRET_LIFT = 9;
export const UI_FONT = '"Hiragino Maru Gothic ProN", "Hiragino Sans", "Noto Sans JP", system-ui, sans-serif';

const TAG_FONT = `800 10px ${UI_FONT}`;

const DEFAULT_SCALE = 2.5;
const BACKGROUND_SEED = 20;
const DECORATIONS = 60;
const BUSH_SHARE = 0.22;
const DECORATION_PATH_GAP = 13;
const DECORATION_PAD_GAP = 32;

const LINE = 2;
const THIN_LINE = 1.3;
const RIM_WIDTH = 1;
const RIM_ALPHA = 0.5;
const RIM_DIRECTIONS = 8;

const COLOR = {
  outline: '#15121f',
  light: '#fff6d8',
  shade: '#2b1250',
  white: '#ffffff',
  mouth: '#7a1f3d',
  tongue: '#ff8fa3',
  bone: '#f6e6c4',
  ground: '#1e3d3a',
  path: '#5b4a3f',
  pathLight: '#8a705a',
  pathDark: '#142826',
  steel: '#5c6b8a',
  steelDark: '#39435c',
  steelLight: '#94a6c8',
  red: '#e5484d',
  gold: '#ffc93c',
  goldDark: '#c77d1a',
  stone: '#7d8296',
  lamp: '#ffb655',
};

export const MONSTER_LOOKS = {
  tokoru: { r: 11, color: '#7bd389', stages: 1, draw: drawTokoru },
  ganko: { r: 15, color: '#f4a259', stages: DAMAGE_STAGES, draw: drawGanko },
  pukaru: { r: 12, color: '#6ec5ff', stages: 1, draw: drawPukaru },
  barara: { r: 14, color: '#ff7aa2', stages: 1, draw: drawBarara },
  chibirara: { r: 7, color: '#ff9dbb', stages: 1, draw: drawChibirara },
  shuba: { r: 10, color: '#ffd23f', stages: 1, draw: drawShuba },
};

const GANKO_SHELL = '#8d86a8';
const LOOK_VECTORS = [{ x: 1, y: 0.1 }, { x: -1, y: 0.1 }, { x: 0, y: 0.7 }, { x: 0, y: -0.7 }];

// ---- 色と形の下ごしらえ ----

function mix(from, to, amount) {
  const a = parseInt(from.slice(1), 16);
  const b = parseInt(to.slice(1), 16);
  const channel = (shift) => {
    const start = (a >> shift) & 255;
    return Math.round(start + (((b >> shift) & 255) - start) * amount);
  };
  return `#${((1 << 24) | (channel(16) << 16) | (channel(8) << 8) | channel(0)).toString(16).slice(1)}`;
}

const lighter = (color, amount) => mix(color, COLOR.light, amount);
const darker = (color, amount) => mix(color, COLOR.shade, amount);

export function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function ellipsePath(x, y, rx, ry, rotation = 0) {
  const path = new Path2D();
  path.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2);
  return path;
}

function polygonPath(points) {
  const path = new Path2D();
  points.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
  path.closePath();
  return path;
}

function smoothPath(points) {
  const path = new Path2D();
  const last = points[points.length - 1];
  path.moveTo((last[0] + points[0][0]) / 2, (last[1] + points[0][1]) / 2);
  points.forEach(([x, y], i) => {
    const next = points[(i + 1) % points.length];
    path.quadraticCurveTo(x, y, (x + next[0]) / 2, (y + next[1]) / 2);
  });
  path.closePath();
  return path;
}

function boxPath(x, y, w, h, radius) {
  const path = new Path2D();
  path.roundRect(x, y, w, h, radius);
  return path;
}

function fillOutsideOf(ctx, path, dx, dy, color) {
  const rest = new Path2D();
  rest.rect(-1000, -1000, 2000, 2000);
  rest.addPath(path, { e: dx, f: dy });
  ctx.fillStyle = color;
  ctx.fill(rest, 'evenodd');
}

// 左上のハイライトと右下の影を付けた、輪郭線のある形
function toon(ctx, path, color, { depth = 2.4, line = LINE, light = 0.55, shade = 0.36 } = {}) {
  ctx.save();
  ctx.clip(path);
  ctx.fillStyle = color;
  ctx.fill(path);
  fillOutsideOf(ctx, path, depth * 0.55, depth * 0.6, lighter(color, light));
  fillOutsideOf(ctx, path, -depth, -depth * 1.1, darker(color, shade));
  ctx.restore();
  strokeShape(ctx, path, COLOR.outline, line);
}

function strokeShape(ctx, path, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke(path);
}

function strokeLine(ctx, points, color, width) {
  const path = new Path2D();
  points.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
  strokeShape(ctx, path, color, width);
}

function fillShape(ctx, path, color) {
  ctx.fillStyle = color;
  ctx.fill(path);
}

function glint(ctx, x, y, rx, ry, rotation = -0.6) {
  ctx.globalAlpha = 0.85;
  fillShape(ctx, ellipsePath(x, y, rx, ry, rotation), COLOR.white);
  ctx.globalAlpha = 1;
}

function lumpyPath(random, radius, bumps, roughness) {
  const points = [];
  for (let i = 0; i < bumps; i++) {
    const angle = (i / bumps) * Math.PI * 2;
    const reach = radius * (1 - roughness + random() * roughness * 2);
    points.push([Math.cos(angle) * reach, Math.sin(angle) * reach]);
  }
  return smoothPath(points);
}

// 原点を中央に置いた 1 枚の絵。大きさは論理座標で持つ
function makeSprite(scale, halfW, halfH, paint) {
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
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, halfW: sprite.halfW, halfH: sprite.halfH };
}

// 暗い背景で輪郭線が沈まないように、外側に明るい縁を足す
function withRim(scale, sprite, color) {
  const rim = tinted(sprite, lighter(color, 0.5));
  return makeSprite(scale, sprite.halfW, sprite.halfH, (ctx) => {
    ctx.globalAlpha = RIM_ALPHA;
    for (let i = 0; i < RIM_DIRECTIONS; i++) {
      const angle = (i / RIM_DIRECTIONS) * Math.PI * 2;
      drawSprite(ctx, rim, Math.cos(angle) * RIM_WIDTH, Math.sin(angle) * RIM_WIDTH);
    }
    ctx.globalAlpha = 1;
    drawSprite(ctx, sprite, 0, 0);
  });
}

// ---- モンスター ----

function drawEyes(ctx, x, y, gap, size, pose) {
  for (const side of [-1, 1]) {
    const cx = x + side * gap;
    if (pose.mood === 'hit') {
      const s = size * 0.72;
      strokeLine(ctx, [[cx + side * s, y - s], [cx - side * s * 0.8, y], [cx + side * s, y + s]], COLOR.outline, Math.max(1.7, size * 0.42));
    } else if (pose.mood === 'dead') {
      const s = size * 0.68;
      const width = Math.max(1.7, size * 0.42);
      strokeLine(ctx, [[cx - s, y - s], [cx + s, y + s]], COLOR.outline, width);
      strokeLine(ctx, [[cx + s, y - s], [cx - s, y + s]], COLOR.outline, width);
    } else {
      const white = ellipsePath(cx, y, size * 0.92, size * 1.08);
      fillShape(ctx, white, COLOR.white);
      ctx.save();
      ctx.clip(white);
      const px = cx + pose.look.x * size * 0.34;
      const py = y + pose.look.y * size * 0.3;
      fillShape(ctx, ellipsePath(px, py, size * 0.58, size * 0.7), COLOR.outline);
      fillShape(ctx, ellipsePath(px - size * 0.2, py - size * 0.28, size * 0.25, size * 0.25), COLOR.white);
      ctx.restore();
      strokeShape(ctx, white, COLOR.outline, THIN_LINE);
    }
  }
}

function drawBrows(ctx, x, y, gap, size, slant, width) {
  for (const side of [-1, 1]) {
    strokeLine(ctx, [[x + side * (gap - size), y + slant], [x + side * (gap + size), y - slant]], COLOR.outline, width);
  }
}

function drawOpenMouth(ctx, x, y, rx, ry) {
  const mouth = ellipsePath(x, y, rx, ry);
  fillShape(ctx, mouth, COLOR.mouth);
  ctx.save();
  ctx.clip(mouth);
  fillShape(ctx, ellipsePath(x, y + ry * 0.8, rx * 0.8, ry * 0.7), COLOR.tongue);
  ctx.restore();
  strokeShape(ctx, mouth, COLOR.outline, THIN_LINE);
}

function drawSmile(ctx, x, y, width, depth) {
  const path = new Path2D();
  path.moveTo(x - width, y);
  path.quadraticCurveTo(x, y + depth, x + width, y);
  strokeShape(ctx, path, COLOR.outline, 1.5);
}

function drawFeet(ctx, color, gap, y, rx, ry, lift, pose) {
  for (const side of [-1, 1]) {
    const raised = pose.step === (side < 0 ? 0 : 2);
    const planted = pose.step === (side < 0 ? 2 : 0);
    const stride = pose.look.x * lift * (raised ? 0.9 : planted ? -0.7 : 0);
    const splay = pose.mood === 'dead' ? side * rx * 0.6 : 0;
    toon(ctx, ellipsePath(side * gap + stride + splay, y - (raised ? lift : 0), rx, ry), color, { depth: 1.2 });
  }
}

const bobOf = (pose, amount) => (pose.step % 2 ? -amount : 0);

function drawTokoru(ctx, pose) {
  const { color } = MONSTER_LOOKS.tokoru;
  const y = bobOf(pose, 1.5);
  const sway = [-2.6, 0, 2.6, 0][pose.step] - pose.look.x * 1.5;
  drawFeet(ctx, darker(color, 0.25), 4.2, 9.6, 3.5, 2.6, 2.6, pose);

  const stem = new Path2D();
  stem.moveTo(0, y - 9);
  stem.quadraticCurveTo(0, y - 13, sway * 0.5, y - 14.5);
  strokeShape(ctx, stem, COLOR.outline, 3.6);
  strokeShape(ctx, stem, '#3f9a58', 1.6);
  ctx.save();
  ctx.translate(sway * 0.5, y - 14);
  ctx.rotate(sway * 0.12 + 0.5);
  toon(ctx, smoothPath([[0, 1], [-4.5, -2.5], [-4.2, -8], [1, -11.5], [4.6, -7], [4, -2]]), '#c6f04f', { depth: 1.6 });
  strokeLine(ctx, [[0, -1], [0.4, -7]], '#5fa52f', 1.1);
  ctx.restore();

  const body = smoothPath([[-7, y - 10], [2, y - 12.5], [9.5, y - 8], [9.2, y - 0.5], [11, y + 6], [5, y + 10.5], [-5, y + 10.5], [-10.8, y + 6], [-10.4, y - 2]]);
  toon(ctx, body, color);
  const fx = pose.look.x * 2.2;
  fillShape(ctx, ellipsePath(fx, y + 6.3, 5, 2.8), lighter(color, 0.5));
  glint(ctx, -5.4, y - 7.2, 2.1, 1.1);
  fillShape(ctx, ellipsePath(fx - 6.6, y + 2.6, 1.7, 1.1), '#ff9a8b');
  fillShape(ctx, ellipsePath(fx + 6.6, y + 2.6, 1.7, 1.1), '#ff9a8b');
  drawEyes(ctx, fx, y - 1.8, 3.9, 3.7, pose);
  if (pose.mood === 'dead') drawOpenMouth(ctx, fx, y + 5, 2.6, 2.8);
  else drawSmile(ctx, fx, y + (pose.mood === 'hit' ? 5 : 4.2), 1.8, pose.mood === 'hit' ? -1.8 : 1.8);
}

function drawGanko(ctx, pose) {
  const { color } = MONSTER_LOOKS.ganko;
  const y = bobOf(pose, 1);
  drawFeet(ctx, darker(color, 0.3), 7.5, 12.6, 5, 3.2, 2.2, pose);
  toon(ctx, smoothPath([[-13, y - 3], [0, y - 7], [13, y - 3], [15, y + 7], [9, y + 13.5], [-9, y + 13.5], [-15, y + 7]]), color);

  const fx = pose.look.x * 3;
  drawEyes(ctx, fx, y + 3.8, 5, 3.9, pose);
  if (pose.mood === 'dead') drawOpenMouth(ctx, fx, y + 10, 3, 2.2);
  else strokeLine(ctx, [[fx - 2.6, y + 10], [fx, y + 9.2], [fx + 2.6, y + 10]], COLOR.outline, 1.6);

  const shellPoints = [[-17.5, y + 1.5], [-17, y - 7], [-11.5, y - 14.5], [-3, y - 18], [6, y - 16.5], [13.5, y - 11.5], [17.5, y - 3.5], [17, y + 1.8], [8, y - 0.6], [0, y + 1], [-9, y - 0.8]];
  const shell = polygonPath(shellPoints);
  fillShape(ctx, shell, GANKO_SHELL);
  ctx.save();
  ctx.clip(shell);
  fillShape(ctx, polygonPath([[-18, y - 4], [-11.5, y - 14.5], [-3, y - 18], [-4, y - 9]]), lighter(GANKO_SHELL, 0.62));
  fillShape(ctx, polygonPath([[-3, y - 18], [6, y - 16.5], [6, y - 8], [-4, y - 9]]), lighter(GANKO_SHELL, 0.3));
  fillShape(ctx, polygonPath([[6, y - 16.5], [18, y - 9], [18, y + 3], [9, y + 0], [6, y - 8]]), darker(GANKO_SHELL, 0.34));
  fillShape(ctx, polygonPath([[-18, y + 2], [-8, y - 5], [-9, y + 1]]), darker(GANKO_SHELL, 0.2));
  if (pose.damage >= 1) {
    strokeLine(ctx, [[-2, y - 18], [1, y - 12.5], [-3.5, y - 9.5], [0, y - 5], [-1, y + 1]], COLOR.outline, 1.8);
    strokeLine(ctx, [[1, y - 12.5], [5, y - 11]], COLOR.outline, 1.4);
  }
  if (pose.damage >= 2) {
    fillShape(ctx, polygonPath([[5, y - 18], [16, y - 12], [10.5, y - 9.5], [7.5, y - 11.5]]), darker(color, 0.12));
    strokeLine(ctx, [[5, y - 18], [7.5, y - 11.5], [10.5, y - 9.5], [16, y - 12]], COLOR.outline, 1.8);
    strokeLine(ctx, [[10.5, y - 9.5], [9, y - 5], [12, y - 1]], COLOR.outline, 1.5);
    strokeLine(ctx, [[-17, y - 6], [-11, y - 7.5], [-8.5, y - 4], [-10, y]], COLOR.outline, 1.6);
  }
  ctx.restore();
  strokeShape(ctx, shell, COLOR.outline, LINE);
}

function drawPukaru(ctx, pose) {
  const { color } = MONSTER_LOOKS.pukaru;
  const y = bobOf(pose, 2);
  drawFeet(ctx, darker(color, 0.3), 5.5, 13.5, 4.2, 2.8, 4.5, pose);
  toon(ctx, smoothPath([[-8, y - 11], [0, y - 13.6], [8, y - 11], [13.4, y - 2], [10, y + 8], [0, y + 14], [-10, y + 8], [-13.4, y - 2]]), color, { depth: 2.8 });
  glint(ctx, -6.2, y - 7.4, 3.4, 1.7);
  glint(ctx, -9.3, y - 2.6, 1, 1.2);

  const fx = pose.look.x * 2.4;
  fillShape(ctx, ellipsePath(fx - 7, y + 3.6, 2.3, 1.6), '#ff9fc4');
  fillShape(ctx, ellipsePath(fx + 7, y + 3.6, 2.3, 1.6), '#ff9fc4');
  drawEyes(ctx, fx, y - 1, 4.2, 3.7, pose);
  if (pose.mood === 'dead') drawOpenMouth(ctx, fx, y + 6, 2.8, 3);
  else drawOpenMouth(ctx, fx, y + 5.4, 1.4, 1.5);
}

function drawRingAntenna(ctx, x, y, size, color) {
  strokeLine(ctx, [[x, y], [x + size * 0.3, y - size * 1.6]], COLOR.outline, size * 0.9);
  toon(ctx, ellipsePath(x + size * 0.35, y - size * 2, size, size), lighter(color, 0.55), { depth: 0.8, line: 1.6 });
}

function drawBarara(ctx, pose) {
  const { color } = MONSTER_LOOKS.barara;
  const sway = [-2.2, 0, 2.2, 0][pose.step];
  const y = bobOf(pose, 1.2);
  const scatter = pose.mood === 'dead' ? 2.5 : 0;
  drawFeet(ctx, darker(color, 0.4), 6, 13, 3.8, 2.4, 1.8, pose);

  const base = darker(color, 0.22);
  toon(ctx, ellipsePath(-sway * 0.5 - scatter, y + 8, 13.6, 6.8), base, { depth: 2 });
  strokeLine(ctx, [[-sway * 0.5 - scatter - 6, y + 9.6], [-sway * 0.5 - scatter - 2.4, y + 9.6]], COLOR.outline, 1.4);
  strokeLine(ctx, [[-sway * 0.5 - scatter + 2.4, y + 9.6], [-sway * 0.5 - scatter + 6, y + 9.6]], COLOR.outline, 1.4);
  const middle = sway * 0.6 + scatter;
  toon(ctx, ellipsePath(middle, y + 0.5, 11.8, 6.8), color, { depth: 2 });
  strokeLine(ctx, [[middle - 5.4, y + 3.2], [middle - 2.2, y + 3.2]], COLOR.outline, 1.4);
  strokeLine(ctx, [[middle + 2.2, y + 3.2], [middle + 5.4, y + 3.2]], COLOR.outline, 1.4);

  const topX = sway * 1.3;
  drawRingAntenna(ctx, topX, y - 15.5, 2.1, color);
  toon(ctx, ellipsePath(topX, y - 8.4, 10, 8.2), lighter(color, 0.24), { depth: 2.2 });
  glint(ctx, topX - 5.4, y - 12.6, 2.2, 1.1);
  const fx = topX + pose.look.x * 1.9;
  drawEyes(ctx, fx, y - 8.6, 3.9, 3.6, pose);
  if (pose.mood === 'dead') drawOpenMouth(ctx, fx, y - 3.2, 2.4, 2);
  else drawSmile(ctx, fx, y - (pose.mood === 'hit' ? 2.9 : 3.6), 1.6, pose.mood === 'hit' ? -1.4 : 1.4);
}

function drawChibirara(ctx, pose) {
  const { color } = MONSTER_LOOKS.chibirara;
  const hop = [0, -3.2, 0, -3.2][pose.step];
  const squash = pose.step % 2 ? 0.94 : 1.1;
  drawRingAntenna(ctx, 0, hop - 5.4, 1.6, color);
  toon(ctx, ellipsePath(0, hop + 0.8, 7.4 * squash, 6.4 / squash), color, { depth: 1.8, line: 1.6 });
  glint(ctx, -3.7, hop - 2.6, 1.5, 0.8);
  const fx = pose.look.x * 1.3;
  drawEyes(ctx, fx, hop + 0.2, 2.8, 2.8, pose);
  if (pose.mood === 'dead') drawOpenMouth(ctx, fx, hop + 4.2, 1.6, 1.6);
}

function drawShuba(ctx, pose) {
  const { color } = MONSTER_LOOKS.shuba;
  const vertical = Math.abs(pose.look.y) > 0.5;
  const heading = vertical ? Math.sign(pose.look.y) * (Math.PI / 2) : pose.look.x > 0 ? 0 : Math.PI;
  const wave = [-2.5, 0, 2.5, 0][pose.step];
  const y = bobOf(pose, 1);
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  const turn = ([px, py]) => [px * cos - py * sin, px * sin + py * cos + y];

  for (const side of [-1, 1]) {
    const tail = smoothPath([[-6, side * 1.5], [-13, side * 5 + wave * 0.4], [-20, side * 6 + wave], [-22.5, side * 8.5 + wave], [-14, side * 9.5 + wave * 0.4], [-6, side * 6.5]].map(turn));
    toon(ctx, tail, '#ff8a3c', { depth: 1.4 });
  }
  const body = new Path2D();
  const outline = [[17, 0], [6, -7.5], [-5, -10.5], [-11, -9], [-7, 0], [-11, 9], [-5, 10.5], [6, 7.5]].map(turn);
  body.moveTo(...outline[0]);
  body.quadraticCurveTo(...outline[1], ...outline[2]);
  body.quadraticCurveTo(...outline[3], ...outline[4]);
  body.quadraticCurveTo(...outline[5], ...outline[6]);
  body.quadraticCurveTo(...outline[7], ...outline[0]);
  body.closePath();
  toon(ctx, body, color, { depth: 2.4 });
  ctx.save();
  ctx.clip(body);
  fillShape(ctx, polygonPath([[18, 0], [10, -6], [11.5, 0], [10, 6]].map(turn)), '#ff8a3c');
  ctx.restore();
  strokeShape(ctx, body, COLOR.outline, LINE);

  const [ex, ey] = turn([1.5, 0]);
  const gap = 3.7;
  const eyeY = vertical ? ey : ey - 0.6;
  drawEyes(ctx, ex, eyeY, gap, 3.5, pose);
  if (pose.mood === 'walk') drawBrows(ctx, ex, eyeY - 3.6, gap, 2.4, 1.1, 1.8);
  if (pose.mood === 'dead') drawOpenMouth(ctx, ex, eyeY + 5, 2, 1.7);
}

// 大群を描くので、盤面では小さく描く。半径から決めて、ルール側の半径が小さくなっても二重に縮まないようにする
const FIELD_SIZE = 0.6;
const DRAW_PER_RADIUS = 0.9;
const SMALL_SCALE = 2.2;
const TAG_HALF_W = 23;
const TAG_HALF_H = 10;

export function fieldSizeOf(kind) {
  return Math.min(FIELD_SIZE, (MONSTERS[kind].r * DRAW_PER_RADIUS) / MONSTER_LOOKS[kind].r);
}

// 毎フレーム縮めて貼らないように、盤面で使う大きさに焼いておく
function shrunk(set, size) {
  const small = (sprite) => makeSprite(SMALL_SCALE, sprite.halfW * size, sprite.halfH * size, (ctx) => drawSprite(ctx, sprite, 0, 0, size));
  const deep = (value) => (Array.isArray(value) ? value.map(deep) : small(value));
  return { walk: deep(set.walk), hit: deep(set.hit), white: deep(set.white), dead: deep(set.dead) };
}

function createMonsterSprites(scale) {
  const monsters = {};
  for (const [kind, look] of Object.entries(MONSTER_LOOKS)) {
    const half = look.r * 1.5 + 11;
    const paint = (mood, facing, step, damage) => withRim(
      scale,
      makeSprite(scale, half, half, (ctx) => look.draw(ctx, { mood, step, damage, look: LOOK_VECTORS[facing] })),
      look.color,
    );
    const set = { walk: [], hit: [], white: [], dead: [] };
    for (let damage = 0; damage < look.stages; damage++) {
      const facings = LOOK_VECTORS.map((_, facing) => facing);
      set.walk.push(facings.map((facing) => Array.from({ length: WALK_STEPS }, (_, step) => paint('walk', facing, step, damage))));
      set.hit.push(facings.map((facing) => paint('hit', facing, 1, damage)));
      set.white.push(set.hit[damage].map((sprite) => tinted(sprite, COLOR.white)));
      set.dead.push(paint('dead', FACING.down, 1, damage));
    }
    const size = fieldSizeOf(kind);
    set.field = size < 1 ? shrunk(set, size) : set;
    monsters[kind] = set;
  }
  return monsters;
}

// ---- 背景 ----

function distanceToPath(path, x, y) {
  let nearest = Infinity;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    nearest = Math.min(nearest, Math.hypot(x - a.x - dx * t, y - a.y - dy * t));
  }
  return nearest;
}

function drawGrass(ctx, random) {
  ctx.scale(1.45, 1.35);
  const color = ['#3f7a5e', '#356b58', '#4d8a62'][Math.floor(random() * 3)];
  for (let i = -2; i <= 2; i++) {
    const blade = new Path2D();
    blade.moveTo(i * 1.6 - 1, 2);
    blade.quadraticCurveTo(i * 2, -4, i * 3.4, -7 - random() * 3 + Math.abs(i) * 1.6);
    blade.quadraticCurveTo(i * 2.6 + 0.8, -3, i * 1.6 + 1, 2);
    fillShape(ctx, blade, i < 0 ? lighter(color, 0.14) : color);
  }
}

function drawStone(ctx, random) {
  const size = 3 + random() * 4;
  fillShape(ctx, ellipsePath(1.5, size * 0.6, size * 1.2, size * 0.5), 'rgba(8,16,22,0.4)');
  toon(ctx, polygonPath([[-size, size * 0.5], [-size * 0.8, -size * 0.3], [-size * 0.1, -size * 0.8], [size * 0.8, -size * 0.3], [size, size * 0.5]]), '#566473', { depth: 1.6, line: THIN_LINE, light: 0.35 });
}

function drawFlower(ctx, random) {
  ctx.scale(1.35, 1.35);
  const petal = ['#c98bb5', '#d9b26a', '#8fa8d8'][Math.floor(random() * 3)];
  strokeLine(ctx, [[0, 4], [0, -1]], '#3f7a5e', 1.4);
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 - Math.PI / 2;
    fillShape(ctx, ellipsePath(Math.cos(angle) * 2, -2 + Math.sin(angle) * 2, 1.6, 1.6), petal);
  }
  fillShape(ctx, ellipsePath(0, -2, 1.2, 1.2), '#ffe9a8');
}

function drawBush(ctx, random) {
  const color = '#37705a';
  const size = 10 + random() * 5;
  fillShape(ctx, ellipsePath(3, size * 0.55, size * 1.3, size * 0.45), 'rgba(8,16,22,0.42)');
  const bush = smoothPath([[-size * 1.2, size * 0.5], [-size * 1.25, -size * 0.3], [-size * 0.5, -size * 0.6], [-size * 0.2, -size * 1.1], [size * 0.6, -size * 0.8], [size * 0.8, -size * 0.3], [size * 1.35, 0], [size * 1.1, size * 0.6]]);
  toon(ctx, bush, color, { depth: 3.4, light: 0.3, line: THIN_LINE });
  for (let i = 0; i < 4; i++) {
    fillShape(ctx, ellipsePath((random() - 0.5) * size * 1.5, (random() - 0.6) * size * 0.8, 1.3, 1.3), '#d98a6a');
  }
}

function drawDryGrass(ctx, random) {
  ctx.scale(1.3, 1.25);
  const color = ['#8a7448', '#75623e'][Math.floor(random() * 2)];
  for (let i = -2; i <= 2; i++) strokeLine(ctx, [[i * 1.5, 2], [i * 3, -6 - random() * 4]], color, 1.2);
}

function drawDeadTree(ctx, random) {
  const size = 0.85 + random() * 0.4;
  ctx.scale(random() < 0.5 ? size : -size, size);
  fillShape(ctx, ellipsePath(3, 9, 11, 3.5), 'rgba(8,10,14,0.42)');
  const limbs = [[[0, 9], [-1, 0], [1, -12]], [[-0.5, 1], [-8, -7], [-9, -13]], [[0, -3], [7, -9], [11, -9]], [[0.5, -8], [-4, -15]]];
  for (const limb of limbs) strokeLine(ctx, limb, COLOR.outline, 6);
  for (const limb of limbs) strokeLine(ctx, limb, '#7a6250', 3.2);
}

function drawBlocks(ctx, random) {
  const size = 7 + random() * 3;
  fillShape(ctx, ellipsePath(2, size * 0.7, size * 1.7, size * 0.5), 'rgba(8,12,18,0.42)');
  const block = (x, y, w, h) => toon(ctx, boxPath(x, y, w, h, 1.5), '#66707f', { depth: 2.4, light: 0.3, line: THIN_LINE });
  block(-size * 1.4, -size * 0.3, size * 1.5, size);
  block(size * 0.2, -size * 0.1, size * 1.1, size * 0.8);
  if (random() < 0.6) block(-size * 0.8, -size * 1.1, size * 1.2, size * 0.8);
}

function drawHeather(ctx, random) {
  ctx.scale(1.3, 1.3);
  const color = ['#8a6aa8', '#a0749c', '#6f78b0'][Math.floor(random() * 3)];
  for (const [x, top] of [[-3, -5], [0, -8], [3, -6]]) {
    strokeLine(ctx, [[x * 0.4, 3], [x, top]], '#566a4a', 1.2);
    for (let i = 0; i < 3; i++) fillShape(ctx, ellipsePath(x * (1 - i * 0.12), top + i * 2, 1.5, 1.3), color);
  }
}

function drawPine(ctx, random) {
  const size = 0.85 + random() * 0.35;
  ctx.scale(size, size);
  fillShape(ctx, ellipsePath(3, 9, 10, 3.5), 'rgba(8,10,20,0.42)');
  strokeLine(ctx, [[0, 9], [0, 3]], '#4d3a3a', 3.5);
  for (const [y, half] of [[5, 10], [-2, 8], [-8, 5.5]]) toon(ctx, polygonPath([[-half, y], [0, y - 10], [half, y]]), '#3e5a5c', { depth: 2.4, light: 0.25, line: THIN_LINE });
}

function drawBurntRock(ctx, random) {
  const size = 8 + random() * 5;
  fillShape(ctx, ellipsePath(2, size * 0.55, size * 1.3, size * 0.45), 'rgba(8,6,12,0.45)');
  toon(ctx, polygonPath([[-size * 1.1, size * 0.5], [-size * 0.8, -size * 0.4], [-size * 0.2, -size], [size * 0.5, -size * 0.7], [size * 1.1, size * 0.5]]), '#54424c', { depth: 3, light: 0.22, line: THIN_LINE });
}

function drawLavaCrack(ctx, random) {
  ctx.rotate(random() * Math.PI);
  const points = [[-13, 0], [-6, -3 + random() * 3], [-1, 2], [5, -2 - random() * 2], [12, 1]];
  strokeLine(ctx, points, '#1c1016', 6);
  strokeLine(ctx, points, '#8f3420', 3.2);
  strokeLine(ctx, points.slice(1, 4), '#c9642c', 1.4);
}

function drawDarkCrystal(ctx, random) {
  const size = 0.9 + random() * 0.4;
  ctx.scale(size, size);
  fillShape(ctx, ellipsePath(2, 6, 10, 3.5), 'rgba(8,6,18,0.45)');
  for (const [x, top, half] of [[-5, -5, 3], [5, -3, 3], [0, -11, 4]]) {
    toon(ctx, polygonPath([[x - half, 6], [x - half, top + 4], [x, top], [x + half, top + 4], [x + half, 6]]), '#6a56a0', { depth: 2, light: 0.35, line: THIN_LINE });
  }
}

// 場面ごとの色と飾り。big は場所を広く取り、残りは small・pebble・extra で分け合う
const SCENES = {
  field: { sky: '#2b4b47', ground: COLOR.ground, low: '#17302f', spots: ['#2f5f52', '#142b2d'], path: COLOR.path, rim: COLOR.pathLight, dark: COLOR.pathDark, grit: ['#46382f', '#806a58'], big: drawBush, small: drawGrass, pebble: drawStone, extra: drawFlower },
  valley: { sky: '#514530', ground: '#3f3626', low: '#2a2320', spots: ['#5a4b32', '#2b2420'], path: '#665648', rim: '#9a8064', dark: '#1f1a18', grit: ['#4c3f35', '#8a7562'], big: drawDeadTree, small: drawDryGrass, pebble: drawStone, extra: drawDryGrass },
  quarry: { sky: '#3d4858', ground: '#2c3645', low: '#1e2532', spots: ['#465468', '#1f2734'], path: '#5f5a5c', rim: '#8f8b8c', dark: '#161b26', grit: ['#48444a', '#85807f'], big: drawBlocks, small: drawStone, pebble: drawStone, extra: drawGrass },
  hill: { sky: '#47406a', ground: '#332f4e', low: '#221f38', spots: ['#4b4470', '#262240'], path: '#5c4c4c', rim: '#8d7474', dark: '#1a172c', grit: ['#483a3e', '#806c6a'], big: drawPine, small: drawHeather, pebble: drawStone, extra: drawHeather },
  crater: { sky: '#4a2c2c', ground: '#372126', low: '#24161e', spots: ['#52302e', '#23151c'], path: '#54474c', rim: '#877078', dark: '#170e14', grit: ['#3d3238', '#776469'], big: drawBurntRock, small: drawLavaCrack, pebble: drawStone, extra: drawBurntRock },
  abyss: { sky: '#2f2350', ground: '#211a3a', low: '#150f26', spots: ['#3a2b60', '#140f24'], path: '#4e465c', rim: '#7e7296', dark: '#0e0a1a', grit: ['#393246', '#6d6480'], big: drawDarkCrystal, small: drawLavaCrack, pebble: drawBurntRock, extra: drawDarkCrystal },
};

export function createStageBackground({ field, path, pads, scene = 'field', scale = DEFAULT_SCALE }) {
  const look = SCENES[scene];
  const random = createRandom(BACKGROUND_SEED);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(field.w * scale);
  canvas.height = Math.ceil(field.h * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);

  const dusk = ctx.createLinearGradient(0, 0, field.w * 0.4, field.h);
  dusk.addColorStop(0, look.sky);
  dusk.addColorStop(0.45, look.ground);
  dusk.addColorStop(1, look.low);
  ctx.fillStyle = dusk;
  ctx.fillRect(0, 0, field.w, field.h);
  for (let i = 0; i < 46; i++) {
    ctx.save();
    ctx.translate(random() * field.w, random() * field.h);
    ctx.scale(1.5, 0.8);
    ctx.globalAlpha = 0.16 + random() * 0.14;
    fillShape(ctx, lumpyPath(random, 16 + random() * 26, 9, 0.22), look.spots[random() < 0.5 ? 0 : 1]);
    ctx.restore();
  }

  const road = new Path2D();
  road.moveTo(path[0].x, path[0].y);
  for (let i = 1; i < path.length - 1; i++) road.arcTo(path[i].x, path[i].y, path[i + 1].x, path[i + 1].y, PATH_WIDTH * 0.55);
  road.lineTo(path[path.length - 1].x, path[path.length - 1].y);
  ctx.save();
  ctx.translate(0, 3);
  strokeShape(ctx, road, look.dark, PATH_WIDTH + 7);
  ctx.restore();
  strokeShape(ctx, road, look.rim, PATH_WIDTH + 2);
  strokeShape(ctx, road, darker(look.path, 0.22), PATH_WIDTH - 1.5);
  ctx.save();
  ctx.translate(0, 2);
  strokeShape(ctx, road, look.path, PATH_WIDTH - 6);
  ctx.restore();
  ctx.globalAlpha = 0.28;
  strokeShape(ctx, road, lighter(look.path, 0.2), PATH_WIDTH - 24);
  ctx.globalAlpha = 1;
  for (let i = 0; i < 900; i++) {
    const x = random() * field.w;
    const y = random() * field.h;
    if (distanceToPath(path, x, y) > PATH_WIDTH / 2 - 5) continue;
    const size = 0.7 + random() * 1.7;
    ctx.globalAlpha = 0.5;
    fillShape(ctx, ellipsePath(x, y, size * 1.3, size), look.grit[random() < 0.5 ? 0 : 1]);
  }
  ctx.globalAlpha = 1;

  const spots = [];
  for (let attempt = 0; spots.length < DECORATIONS && attempt < 4000; attempt++) {
    const x = random() * field.w;
    const y = random() * field.h;
    const kind = random();
    const room = kind < BUSH_SHARE ? 10 : 0;
    if (distanceToPath(path, x, y) < PATH_WIDTH / 2 + DECORATION_PATH_GAP + room) continue;
    if (pads.some((pad) => Math.hypot(pad.x - x, pad.y - y) < DECORATION_PAD_GAP + room)) continue;
    if (spots.some((spot) => Math.hypot(spot.x - x, spot.y - y) < 12)) continue;
    spots.push({ x, y, draw: kind < BUSH_SHARE ? look.big : kind < 0.62 ? look.small : kind < 0.8 ? look.pebble : look.extra });
  }
  spots.sort((a, b) => a.y - b.y);
  for (const spot of spots) {
    ctx.save();
    ctx.translate(spot.x, spot.y);
    spot.draw(ctx, random);
    ctx.restore();
  }

  const edge = ctx.createRadialGradient(field.w / 2, field.h * 0.48, field.w * 0.45, field.w / 2, field.h * 0.5, field.h * 0.66);
  edge.addColorStop(0, 'rgba(10,8,28,0)');
  edge.addColorStop(1, 'rgba(10,8,28,0.6)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, field.w, field.h);
  return { canvas, w: field.w, h: field.h };
}

// ---- 台座・砲台・ミサイル・砦・コイン ----

function hexagonPath(radius, y) {
  return polygonPath(Array.from({ length: 6 }, (_, i) => {
    const angle = (i / 6) * Math.PI * 2;
    return [Math.cos(angle) * radius, y + Math.sin(angle) * radius * 0.86];
  }));
}

function drawEmptyPad(ctx, affordable) {
  const steel = affordable ? COLOR.steel : '#363f52';
  fillShape(ctx, ellipsePath(2, 5, 23, 20), 'rgba(8,10,22,0.45)');
  fillShape(ctx, ellipsePath(0, 3.5, 21, 19), COLOR.outline);
  toon(ctx, ellipsePath(0, 0, 20, 18), steel, { depth: 2.6 });
  fillShape(ctx, ellipsePath(0, 0, 14.5, 12.8), affordable ? COLOR.steelDark : '#262d3d');
  ctx.setLineDash([4, 3.4]);
  strokeShape(ctx, ellipsePath(0, 0, 16.8, 15), affordable ? '#d6e4ff' : '#596480', 1.6);
  ctx.setLineDash([]);
  const plus = affordable ? COLOR.gold : '#67718a';
  for (const [color, width] of [[COLOR.outline, 7], [plus, 3.6]]) {
    strokeLine(ctx, [[-6, 0], [6, 0]], color, width);
    strokeLine(ctx, [[0, -6], [0, 6]], color, width);
  }
}

function drawTowerBase(ctx, level) {
  fillShape(ctx, ellipsePath(3, 7, 24, 17), 'rgba(8,10,22,0.5)');
  const trim = [COLOR.steelLight, '#7fd0ff', COLOR.gold][level - 1];
  toon(ctx, hexagonPath(21, 5), COLOR.steelDark, { depth: 2 });
  toon(ctx, hexagonPath(21, 0), COLOR.steel, { depth: 2.8, light: 0.7 });
  strokeShape(ctx, hexagonPath(15.5, 0), COLOR.outline, 3);
  strokeShape(ctx, hexagonPath(15.5, 0), trim, 1.5);
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const x = Math.cos(angle) * 17.8;
    const y = Math.sin(angle) * 15.4;
    fillShape(ctx, ellipsePath(x + 0.5, y + 0.6, 1.8, 1.8), COLOR.outline);
    fillShape(ctx, ellipsePath(x, y, 1.4, 1.4), COLOR.steelLight);
  }
  toon(ctx, boxPath(-7, -TURRET_LIFT, 14, 11, 4), COLOR.steelDark, { depth: 1.6 });
}

const TUBE_ROWS = [[0], [-4.4, 4.4], [-9.6, -3.2, 3.2, 9.6]];

function drawTurret(ctx, level) {
  const rows = TUBE_ROWS[level - 1];
  const tube = [4.6, 3.8, 3][level - 1];
  const half = Math.max(...rows) + tube + 1.6;
  toon(ctx, boxPath(-15, -half * 0.62, 8, half * 1.24, 2.5), COLOR.steelDark, { depth: 1.4 });
  for (const row of rows) {
    toon(ctx, polygonPath([[14, row - tube * 0.62], [20.5, row], [14, row + tube * 0.62]]), COLOR.red, { depth: 1, line: 1.5 });
    toon(ctx, boxPath(-6, row - tube, 21, tube * 2, 1.6), lighter(COLOR.steel, 0.3), { depth: 1.7, light: 0.75 });
    strokeLine(ctx, [[12.4, row - tube + 1], [12.4, row + tube - 1]], COLOR.outline, 1.6);
  }
  toon(ctx, boxPath(-10, -half, 15, half * 2, 4), level === 3 ? '#6e5a86' : COLOR.steel, { depth: 2.2, light: 0.7 });
  if (level === 3) {
    fillShape(ctx, boxPath(-1.5, -half + 1, 4.5, half * 2 - 2, 1), COLOR.red);
    fillShape(ctx, boxPath(-1.5, -half + 1, 1.4, half * 2 - 2, 1), '#ff9a8b');
  }
  toon(ctx, ellipsePath(-5, 0, 3, 3), level === 1 ? '#7fd0ff' : level === 2 ? '#7dffb0' : COLOR.gold, { depth: 0.9, line: 1.5 });
}

function drawMissileBody(ctx) {
  for (const side of [-1, 1]) {
    toon(ctx, polygonPath([[-8.5, side * 2], [-10.5, side * 6], [-6.5, side * 5.2], [-3, side * 2]]), '#8b2f45', { depth: 0.8, line: 1.4 });
  }
  toon(ctx, boxPath(-8.5, -3.2, 13, 6.4, 1.6), '#f4f6ff', { depth: 1.5, line: 1.7 });
  const nose = new Path2D();
  nose.moveTo(4, -3.2);
  nose.quadraticCurveTo(9.5, -2.6, 11.5, 0);
  nose.quadraticCurveTo(9.5, 2.6, 4, 3.2);
  nose.closePath();
  toon(ctx, nose, COLOR.red, { depth: 1.2, line: 1.7 });
  strokeLine(ctx, [[-4.5, -2.2], [-4.5, 2.2]], COLOR.red, 1.8);
}

function drawFlame(ctx, length) {
  for (const [reach, width, color] of [[length, 4, '#ff6a1f'], [length * 0.72, 2.9, '#ffb02e'], [length * 0.42, 1.8, '#fff7cf']]) {
    const flame = new Path2D();
    flame.moveTo(0, -width);
    flame.quadraticCurveTo(-reach * 0.5, -width * 0.9, -reach, 0);
    flame.quadraticCurveTo(-reach * 0.5, width * 0.9, 0, width);
    flame.closePath();
    fillShape(ctx, flame, color);
  }
}

function drawFortress(ctx, stage) {
  fillShape(ctx, ellipsePath(0, 27, 62, 9), 'rgba(8,10,22,0.5)');
  const stone = COLOR.stone;
  toon(ctx, boxPath(-40, -14, 80, 42, 2), darker(stone, 0.18), { depth: 3 });
  for (const x of [-34, -17, 0, 17, 34]) toon(ctx, boxPath(x - 6, -22, 12, 11, 1.5), stone, { depth: 1.8 });
  for (const side of [-1, 1]) {
    const x = side * 45;
    if (stage >= 2 && side > 0) {
      toon(ctx, polygonPath([[x - 13, -22], [x - 7, -12], [x - 1, -15], [x + 4, -5], [x + 9, -8], [x + 13, 2], [x + 13, 28], [x - 13, 28]]), stone, { depth: 3.4 });
      for (const [rx, ry, size] of [[x + 9, 27, 5], [x + 16, 29, 3.5], [x - 17, 30, 4]]) toon(ctx, polygonPath([[rx - size, ry + size * 0.6], [rx - size * 0.5, ry - size * 0.7], [rx + size * 0.6, ry - size * 0.6], [rx + size, ry + size * 0.6]]), lighter(stone, 0.12), { depth: 1.4, line: 1.6 });
      continue;
    }
    toon(ctx, boxPath(x - 13, -26, 26, 54, 3), stone, { depth: 3.4 });
    for (const notch of [-10, 0, 10]) toon(ctx, boxPath(x + notch - 4, -34, 8, 10, 1.5), lighter(stone, 0.12), { depth: 1.5 });
    fillShape(ctx, boxPath(x - 3.5, -14, 7, 13, 3.5), COLOR.outline);
    fillShape(ctx, boxPath(x - 2, -12.5, 4, 10, 2), COLOR.lamp);
    strokeLine(ctx, [[x, -34], [x, -48]], COLOR.outline, 2.4);
    toon(ctx, polygonPath([[x, -49], [x + 14, -45], [x, -40]]), COLOR.red, { depth: 1.2, line: 1.6 });
    strokeLine(ctx, [[x - 9, 8], [x - 2, 8]], darker(stone, 0.4), 1.4);
    strokeLine(ctx, [[x + 2, 16], [x + 9, 16]], darker(stone, 0.4), 1.4);
  }
  const gate = new Path2D();
  gate.moveTo(-17, 28);
  gate.lineTo(-17, 6);
  gate.arc(0, 6, 17, Math.PI, 0);
  gate.lineTo(17, 28);
  gate.closePath();
  strokeShape(ctx, gate, COLOR.outline, 9);
  strokeShape(ctx, gate, lighter(stone, 0.35), 5);
  const glow = ctx.createLinearGradient(0, -11, 0, 28);
  glow.addColorStop(0, '#7a3a2a');
  glow.addColorStop(1, '#ffc565');
  ctx.fillStyle = glow;
  ctx.fill(gate);
  strokeShape(ctx, gate, COLOR.outline, LINE);
  for (const x of [-9, 0, 9]) strokeLine(ctx, [[x, -8 + Math.abs(x) * 0.4], [x, 12]], COLOR.outline, 2.6);
  strokeLine(ctx, [[-16, 3], [16, 3]], COLOR.outline, 2.6);
  if (stage >= 1) {
    strokeLine(ctx, [[-50, -26], [-44, -18], [-49, -9], [-42, 2], [-46, 10]], COLOR.outline, 2.2);
    strokeLine(ctx, [[26, -12], [23, -3], [29, 5]], COLOR.outline, 2);
  }
  if (stage >= 2) {
    strokeLine(ctx, [[44, -14], [40, 0], [47, 8], [43, 20]], COLOR.outline, 2.4);
    strokeLine(ctx, [[-24, -13], [-29, 0], [-23, 9], [-28, 22]], COLOR.outline, 2.4);
    strokeLine(ctx, [[-49, -9], [-57, -2], [-54, 14]], COLOR.outline, 2);
  }
}

// 連続撃破の数の色。続くほど熱くなる
const COMBO_COLORS = ['#ffffff', '#ffd23d', '#ff9a2e', '#ff5252', '#ff7be0', '#7df0ff'];

// 数字は、この大きさで焼いておき、伸び縮みさせて使う
export const COMBO_DIGIT_PX = 24;

function comboText(ctx, text, x, px, outline, color) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 5;
  ctx.font = `800 ${px}px ${UI_FONT}`;
  ctx.strokeStyle = '#221a3f';
  if (outline) ctx.strokeText(text, x, 0);
  ctx.fillStyle = color;
  if (color) ctx.fillText(text, x, 0);
}

const comboDigits = (scale, outline, color) => Array.from({ length: 10 }, (_, digit) => (
  makeSprite(scale, 10.4, 16, (ctx) => comboText(ctx, String(digit), 0, COMBO_DIGIT_PX, outline, color))));

const COIN_WIDTHS = [1, 0.74, 0.42, 0.74];

function drawCoinFace(ctx, width) {
  const r = 5.2;
  toon(ctx, ellipsePath(0, 0, Math.max(1.4, r * width), r), COLOR.gold, { depth: 1.4, line: width < 0.5 ? 1.2 : 1.7, light: 0.8 });
  if (width < 0.5) return;
  strokeShape(ctx, ellipsePath(0, 0, r * width * 0.58, r * 0.58), COLOR.goldDark, 1.1);
  glint(ctx, -1.6 * width, -2, 1.2 * width, 0.8);
}

// ---- 光・煙・かけら ----

function glowSprite(scale, radius, stops) {
  return makeSprite(scale, radius, radius, (ctx) => {
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    for (const [at, color] of stops) glow.addColorStop(at, color);
    ctx.fillStyle = glow;
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
  });
}

const FIRE_HEATS = [
  ['#fffbe0', '#ffe066', '#ff9d2e'],
  ['#ffd95a', '#ff8a24', '#e2421a'],
  ['#e2521e', '#a32518', '#4f1220'],
];
export const EFFECT_RADIUS = 32;
const LUMPS = 3;

function drawFireLump(ctx, random, [core, body, edge]) {
  fillShape(ctx, lumpyPath(random, EFFECT_RADIUS * 0.86, 13, 0.2), edge);
  ctx.translate(-2, -2);
  fillShape(ctx, lumpyPath(random, EFFECT_RADIUS * 0.66, 12, 0.26), body);
  ctx.translate(-2, -2);
  fillShape(ctx, lumpyPath(random, EFFECT_RADIUS * 0.38, 11, 0.32), core);
}

// 半径と距離は EFFECT_RADIUS に対する比
const SMOKE_CORE = 0.72;
const SMOKE_BUMP_COUNTS = [5, 6, 7];
const SMOKE_BUMP_REACH = 0.55;
const SMOKE_BUMP_MIN = 0.3;
const SMOKE_BUMP_VARY = 0.18;
const SMOKE_LIT = { dx: -3.5, dy: -4.5, size: 0.86 };
const SMOKE_HIGHLIGHT = { dx: -5, dy: -6, size: 0.55 };

// 縁をぼかすのは、重なったときに円の縁が線に見えないようにするため
function softDisc(ctx, x, y, r, color, core) {
  const paint = ctx.createRadialGradient(x, y, r * core, x, y, r);
  paint.addColorStop(0, color);
  paint.addColorStop(1, `${color}00`);
  fillShape(ctx, ellipsePath(x, y, r, r), paint);
}

function drawSmokeLump(ctx, random, color, variant) {
  const count = SMOKE_BUMP_COUNTS[variant];
  const balls = [{ x: 0, y: 0, r: EFFECT_RADIUS * SMOKE_CORE }];
  for (let i = 0; i < count; i++) {
    const angle = ((i + random() * 0.6) / count) * Math.PI * 2;
    balls.push({
      x: Math.cos(angle) * EFFECT_RADIUS * SMOKE_BUMP_REACH,
      y: Math.sin(angle) * EFFECT_RADIUS * SMOKE_BUMP_REACH,
      r: EFFECT_RADIUS * (SMOKE_BUMP_MIN + random() * SMOKE_BUMP_VARY),
    });
  }
  for (const { x, y, r } of balls) softDisc(ctx, x, y, r, darker(color, 0.35), 0.8);
  ctx.globalCompositeOperation = 'source-atop';
  for (const { x, y, r } of balls) softDisc(ctx, x + SMOKE_LIT.dx, y + SMOKE_LIT.dy, r * SMOKE_LIT.size, color, 0.75);
  for (const { x, y, r } of balls) {
    // 右下のこぶは明るくしない
    if (x + y <= 0) softDisc(ctx, x + SMOKE_HIGHLIGHT.dx, y + SMOKE_HIGHLIGHT.dy, r * SMOKE_HIGHLIGHT.size, lighter(color, 0.2), 0.6);
  }
  ctx.globalCompositeOperation = 'source-over';
}

function createEffectSprites(scale, field) {
  const random = createRandom(BACKGROUND_SEED + 1);
  const half = EFFECT_RADIUS + 4;
  const lumps = (draw, colors) => Array.from({ length: LUMPS }, (_, i) => makeSprite(scale, half, half, (ctx) => draw(ctx, random, colors, i)));
  const chip = (points, color) => makeSprite(scale, 9, 9, (ctx) => toon(ctx, polygonPath(points), color, { depth: 1.4, line: 1.5 }));
  return {
    glowWhite: glowSprite(scale, EFFECT_RADIUS, [[0, 'rgba(255,255,255,1)'], [0.45, 'rgba(255,255,240,0.95)'], [0.7, 'rgba(255,238,170,0.45)'], [1, 'rgba(255,200,90,0)']]),
    glowWarm: glowSprite(scale, EFFECT_RADIUS, [[0, 'rgba(255,190,90,0.9)'], [0.4, 'rgba(255,130,40,0.4)'], [1, 'rgba(200,50,10,0)']]),
    glowGold: glowSprite(scale, EFFECT_RADIUS, [[0, 'rgba(255,240,170,0.95)'], [0.35, 'rgba(255,205,70,0.45)'], [1, 'rgba(255,170,20,0)']]),
    fire: FIRE_HEATS.map((heat) => lumps(drawFireLump, heat)),
    smoke: lumps(drawSmokeLump, '#5b5270'),
    dust: lumps(drawSmokeLump, '#a08a78'),
    steam: lumps(drawSmokeLump, '#e6e2f2'),
    spark: makeSprite(scale, 16, 3, (ctx) => {
      const heat = ctx.createLinearGradient(-15, 0, 15, 0);
      heat.addColorStop(0, 'rgba(255,90,20,0)');
      heat.addColorStop(0.55, 'rgba(255,170,50,0.9)');
      heat.addColorStop(1, 'rgba(255,255,230,1)');
      ctx.fillStyle = heat;
      ctx.fill(polygonPath([[-15, 0], [10, -2.4], [15, 0], [10, 2.4]]));
    }),
    sparkle: makeSprite(scale, 12, 12, (ctx) => {
      const star = new Path2D();
      star.moveTo(0, -11);
      for (const [cx, cy, x, y] of [[1.2, -1.2, 11, 0], [1.2, 1.2, 0, 11], [-1.2, 1.2, -11, 0], [-1.2, -1.2, 0, -11]]) star.quadraticCurveTo(cx, cy, x, y);
      fillShape(ctx, star, '#ffe37a');
      ctx.scale(0.55, 0.55);
      fillShape(ctx, star, COLOR.white);
    }),
    clods: [
      chip([[-5, -2], [0, -5], [5, -1], [3, 4], [-3, 4]], '#7a5c46'),
      chip([[-4, -4], [4, -3], [5, 3], [-2, 5]], '#8d6b4f'),
      chip([[-5, 1], [-1, -4], [5, 0], [0, 4]], '#5f4a3c'),
    ],
    shellChip: chip([[-6, 0], [-2, -6], [5, -4], [6, 3], [-1, 6]], GANKO_SHELL),
    iceShard: makeSprite(scale, 8, 8, (ctx) => toon(ctx, polygonPath([[0, -7], [4, 1], [0, 6], [-3, 0]]), '#bfefff', { depth: 1, line: 1.2 })),
    blobs: Object.fromEntries(Object.entries(MONSTER_LOOKS).map(([kind, look]) => [kind, makeSprite(scale, 8, 8, (ctx) => {
      toon(ctx, ellipsePath(0, 0, 6, 6), look.color, { depth: 1.8, line: 1.6 });
      glint(ctx, -2.2, -2.6, 1.5, 0.9);
    })])),
    scorch: makeSprite(scale, half, half, (ctx) => {
      ctx.scale(1, 0.86);
      for (const [size, alpha] of [[0.95, 0.2], [0.74, 0.28], [0.48, 0.3]]) {
        ctx.globalAlpha = alpha;
        fillShape(ctx, lumpyPath(random, EFFECT_RADIUS * size, 14, 0.14), '#0d0a12');
      }
      ctx.globalAlpha = 0.5;
      for (let i = 0; i < 9; i++) {
        const angle = random() * Math.PI * 2;
        strokeLine(ctx, [[Math.cos(angle) * 15, Math.sin(angle) * 15], [Math.cos(angle) * 30, Math.sin(angle) * 30]], '#0d0a12', 2);
      }
    }),
    dangerEdge: makeSprite(0.5, field.w / 2, field.h / 2, (ctx) => {
      ctx.scale(field.w / field.h, 1);
      const reach = field.h / 2;
      const edge = ctx.createRadialGradient(0, 0, reach * 0.62, 0, 0, reach * 1.35);
      edge.addColorStop(0, 'rgba(255,30,40,0)');
      edge.addColorStop(1, 'rgba(255,30,40,1)');
      ctx.fillStyle = edge;
      ctx.fillRect(-reach, -reach, reach * 2, reach * 2);
    }),
  };
}

// ---- 公開する入口 ----

export function createSprites({ field, path, pads, scene, scale = DEFAULT_SCALE }) {
  const levels = Array.from({ length: TOWER_LEVELS }, (_, i) => i + 1);
  const turrets = levels.map((level) => makeSprite(scale, 25, 25, (ctx) => drawTurret(ctx, level)));
  const bases = levels.map((level) => makeSprite(scale, 30, 30, (ctx) => drawTowerBase(ctx, level)));
  return {
    background: createStageBackground({ field, path, pads, scene, scale }),
    monsters: createMonsterSprites(scale),
    shadow: glowSprite(scale, 16, [[0, 'rgba(6,6,18,0.6)'], [0.65, 'rgba(6,6,18,0.5)'], [1, 'rgba(6,6,18,0)']]),
    padReady: makeSprite(scale, 28, 28, (ctx) => drawEmptyPad(ctx, true)),
    padLocked: makeSprite(scale, 28, 28, (ctx) => drawEmptyPad(ctx, false)),
    tag: makeSprite(scale, 23, 10, (ctx) => toon(ctx, boxPath(-21, -7.5, 42, 15, 5), '#2c2740', { depth: 1.4, line: 1.6 })),
    tagDenied: makeSprite(scale, 23, 10, (ctx) => toon(ctx, boxPath(-21, -7.5, 42, 15, 5), '#d5323c', { depth: 1.4, line: 1.6 })),
    upgradeArrow: makeSprite(scale, 9, 9, (ctx) => toon(ctx, polygonPath([[0, -7], [7, 0], [3, 0], [3, 6], [-3, 6], [-3, 0], [-7, 0]]), '#7dff9b', { depth: 1.4, line: 1.7 })),
    bases,
    basesWhite: bases.map((sprite) => tinted(sprite, COLOR.white)),
    turrets,
    turretsWhite: turrets.map((sprite) => tinted(sprite, COLOR.white)),
    missile: makeSprite(scale, 14, 9, drawMissileBody),
    flames: [15, 10, 13].map((length) => makeSprite(scale, 17, 6, (ctx) => drawFlame(ctx, length))),
    forts: Array.from({ length: DAMAGE_STAGES }, (_, stage) => makeSprite(scale, 66, 54, (ctx) => drawFortress(ctx, stage))),
    coins: COIN_WIDTHS.map((width) => makeSprite(scale, 7, 7, (ctx) => drawCoinFace(ctx, width))),
    comboLabels: COMBO_COLORS.map((color) => makeSprite(scale, 28, 10, (ctx) => comboText(ctx, 'れんぱつ', 0, 12, true, color))),
    comboOutline: comboDigits(scale, true, ''),
    crowdLabels: COMBO_COLORS.map((color) => makeSprite(scale, 12, 14, (ctx) => comboText(ctx, '体', 0, 17, true, color))),
    comboDigits: COMBO_COLORS.map((color) => comboDigits(scale, false, color)),
    effects: createEffectSprites(scale, field),
  };
}

export function drawSprite(ctx, sprite, x, y, size = 1) {
  const w = sprite.halfW * size;
  const h = sprite.halfH * size;
  ctx.drawImage(sprite.canvas, x - w, y - h, w * 2, h * 2);
}

export function drawTurnedSprite(ctx, sprite, x, y, angle, sizeX = 1, sizeY = sizeX) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(sizeX, sizeY);
  ctx.drawImage(sprite.canvas, -sprite.halfW, -sprite.halfH, sprite.halfW * 2, sprite.halfH * 2);
  ctx.restore();
}

export function drawBackground(ctx, sprites) {
  ctx.drawImage(sprites.background.canvas, 0, 0, sprites.background.w, sprites.background.h);
}

export function drawShadow(ctx, sprites, x, y, radius) {
  const { canvas } = sprites.shadow;
  ctx.drawImage(canvas, x - radius, y - radius * 0.4, radius * 2, radius * 0.8);
}

export function facingOf(dirX, dirY) {
  if (Math.abs(dirX) > Math.abs(dirY)) return dirX > 0 ? FACING.right : FACING.left;
  return dirY < 0 ? FACING.up : FACING.down;
}

export function damageStageOf(kind, hp, maxHp) {
  if (MONSTER_LOOKS[kind].stages === 1) return 0;
  return stageOf(hp, maxHp);
}

function stageOf(hp, maxHp) {
  if (hp * DAMAGE_STAGES > maxHp * 2) return 0;
  return hp * DAMAGE_STAGES > maxHp ? 1 : 2;
}

export function drawFort(ctx, sprites, x, y, hp, maxHp) {
  drawSprite(ctx, sprites.forts[stageOf(hp, maxHp)], x, y);
}

export function drawMissile(ctx, sprites, x, y, vx, vy, frame) {
  const angle = Math.atan2(vy, vx);
  const flame = sprites.flames[frame % sprites.flames.length];
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalCompositeOperation = 'lighter';
  drawSprite(ctx, sprites.effects.glowWarm, -10, 0, 0.42);
  drawSprite(ctx, flame, -9, 0);
  ctx.globalCompositeOperation = 'source-over';
  drawSprite(ctx, sprites.missile, 0, 0);
  ctx.restore();
}

const TAG_TEXT_W = 27;
const tagCache = new Map();
export const clearPriceTags = () => tagCache.clear();

// 値札は文字を含めて 1 枚の画像にためる
export function drawPriceTag(ctx, sprites, x, y, cost, affordable, denied) {
  const key = `${cost}/${affordable}/${denied}`;
  let tag = tagCache.get(key);
  if (!tag) {
    tag = makeSprite(SMALL_SCALE, TAG_HALF_W, TAG_HALF_H, (c) => paintPriceTag(c, sprites, cost, affordable, denied));
    tagCache.set(key, tag);
  }
  drawSprite(ctx, tag, x, y);
}

function paintPriceTag(ctx, sprites, cost, affordable, denied) {
  const x = 0;
  const y = 0;
  drawSprite(ctx, denied ? sprites.tagDenied : sprites.tag, x, y);
  drawSprite(ctx, sprites.coins[0], x - 13.5, y, 0.8);
  ctx.font = TAG_FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = affordable || denied ? COLOR.white : '#9a94b0';
  ctx.fillText(formatPrice(cost), x + 4.8, y + 0.6, TAG_TEXT_W);
}
