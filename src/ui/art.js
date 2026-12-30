import { drawShadow, drawSprite, drawTurnedSprite, FACING, MONSTER_LOOKS, TURRET_LIFT } from './sprites.js';

const MAX_PIXEL_RATIO = 2;
const UP = -Math.PI / 2;

// 絵の置き場所は、canvas の data-w・data-h の大きさを基準にする
function prepare(canvas) {
  const width = Number(canvas.dataset.w);
  const height = Number(canvas.dataset.h);
  const ratio = Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO);
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);
  return ctx;
}

function monster(ctx, sprites, kind, x, y, size, facing = FACING.down) {
  const { r } = MONSTER_LOOKS[kind];
  drawShadow(ctx, sprites, x, y + r * size, r * 1.1 * size);
  drawSprite(ctx, sprites.monsters[kind].walk[0][facing][0], x, y, size);
}

function turret(ctx, sprites, level, x, y, angle, size) {
  drawSprite(ctx, sprites.bases[level - 1], x, y, size);
  drawTurnedSprite(ctx, sprites.turrets[level - 1], x, y - TURRET_LIFT * size, angle, size);
}

export function drawTitleArt(canvas, sprites) {
  // 絵が失われたときに描き直せるように、描き方を canvas に持たせる
  canvas.repaint = () => drawTitleArt(canvas, sprites);
  const ctx = prepare(canvas);
  // 後ろから押し寄せる小さな群れ
  for (const [kind, x, y] of [['tokoru', 150, 40], ['chibirara', 184, 26], ['shuba', 214, 44], ['chibirara', 140, 72], ['tokoru', 196, 68], ['barara', 168, 86], ['chibirara', 222, 80], ['tokoru', 120, 46], ['chibirara', 250, 52]]) {
    monster(ctx, sprites, kind, x, y, 1.1);
  }
  monster(ctx, sprites, 'ganko', 72, 82, 1.5, FACING.right);
  monster(ctx, sprites, 'barara', 290, 84, 1.5, FACING.left);
  monster(ctx, sprites, 'pukaru', 42, 30, 1.3);
  monster(ctx, sprites, 'shuba', 312, 32, 1.4, FACING.left);
  monster(ctx, sprites, 'tokoru', 112, 128, 1.4, FACING.right);
  monster(ctx, sprites, 'tokoru', 246, 130, 1.4, FACING.left);
  turret(ctx, sprites, 2, 64, 178, UP + 0.5, 1.4);
  turret(ctx, sprites, 3, 180, 180, UP, 1.7);
  turret(ctx, sprites, 2, 296, 178, UP - 0.5, 1.4);
  for (const [x, y, angle] of [[104, 148, UP + 0.7], [160, 134, UP - 0.25], [204, 130, UP + 0.2], [258, 150, UP - 0.7]]) {
    drawTurnedSprite(ctx, sprites.missile, x, y, angle, 1.5);
  }
}

export function drawFoe(canvas, sprites, kind) {
  canvas.repaint = () => drawFoe(canvas, sprites, kind);
  const ctx = prepare(canvas);
  monster(ctx, sprites, kind, Number(canvas.dataset.w) / 2, Number(canvas.dataset.h) / 2 + 1, 0.95);
}

export function drawResultArt(canvas, sprites, won) {
  canvas.repaint = () => drawResultArt(canvas, sprites, won);
  const ctx = prepare(canvas);
  const x = Number(canvas.dataset.w) / 2;
  if (won) turret(ctx, sprites, 3, x, 46, UP, 1.6);
  else {
    for (const [kind, dx, y] of [['chibirara', -8, 16], ['tokoru', 20, 27], ['barara', -17, 38], ['tokoru', 9, 49]]) monster(ctx, sprites, kind, x + dx, y, 1);
  }
}

// canvas の data-w の大きさいっぱいに、絵を 1 枚置く
export function drawIcon(canvas, sprite) {
  canvas.repaint = () => drawIcon(canvas, sprite);
  const ctx = prepare(canvas);
  const size = Number(canvas.dataset.w);
  drawSprite(ctx, sprite, size / 2, size / 2, size / (2 * Math.max(sprite.halfW, sprite.halfH)));
}

export function iconCanvas(sprite, size, className = 'icon') {
  const canvas = document.createElement('canvas');
  canvas.className = className;
  canvas.dataset.w = canvas.dataset.h = size;
  canvas.setAttribute('aria-hidden', 'true');
  drawIcon(canvas, sprite);
  return canvas;
}
