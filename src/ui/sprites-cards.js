// 防衛中のカードの図案（40×40）。起動時に canvas で描く
import {
  COLOR, DEFAULT_SCALE, ICON_HALF, boxPath, crystal, drawBomb, drawMeteorRock, drawMineShape, drawShell, ellipsePath, fillShape, glint,
  linePath, makeSprite, outlinedLine, polygonPath, starPath, strokeLine, toon, turnedInIcon,
} from './sprites-unlocks.js';

function rocket(ctx, x, y, angle, size) {
  turnedInIcon(ctx, x, y, angle, size, () => {
    fillShape(ctx, polygonPath([[-10, -4], [-20, 0], [-10, 4]]), COLOR.orange);
    fillShape(ctx, polygonPath([[-10, -2], [-15, 0], [-10, 2]]), COLOR.yellow);
    for (const side of [-1, 1]) toon(ctx, polygonPath([[-9, side * 3], [-13, side * 10], [-3, side * 4]]), COLOR.redDark, { depth: 1 });
    toon(ctx, boxPath(-10, -5.5, 18, 11, 2), '#f4f6ff', { depth: 2.2 });
    toon(ctx, polygonPath([[7, -5.5], [15, -3.5], [19, 0], [15, 3.5], [7, 5.5]]), COLOR.red, { depth: 1.8 });
  });
}

function burst(ctx, x, y, size) {
  toon(ctx, starPath(x, y, size, size * 0.6, 9), COLOR.orange, { depth: 1.6 });
  fillShape(ctx, starPath(x, y, size * 0.66, size * 0.4, 9), COLOR.yellow);
  fillShape(ctx, ellipsePath(x, y, size * 0.26), COLOR.white);
}

// 右を向いた矢じり
const chevron = (x, h) => [[x, -h], [x + h * 0.6, 0], [x, h]];

function boltPath(x, y, size) {
  return polygonPath([[2, -16], [-9, 2], [-2, 2], [-5, 16], [9, -4], [2, -4], [7, -16]].map(([px, py]) => [x + px * size, y + py * size]));
}

function coin(ctx, x, y, r) {
  toon(ctx, ellipsePath(x, y, r), COLOR.gold, { depth: r * 0.25 });
  strokeLine(ctx, [[x, y - r * 0.45], [x, y + r * 0.45]], COLOR.orange, r * 0.3);
}

const PAINTS = {
  twin(ctx) {
    burst(ctx, -6, 6, 13);
    burst(ctx, 8, -7, 11);
  },
  salvo(ctx) {
    rocket(ctx, -5, -6, -Math.PI / 4, 0.68);
    rocket(ctx, 7, 7, -Math.PI / 4, 0.68);
  },
  push(ctx) {
    burst(ctx, -11, 0, 9);
    for (const [x, h] of [[-1, 9], [8, 14]]) outlinedLine(ctx, chevron(x, h), COLOR.snow, 3.4);
  },
  pierce(ctx) {
    toon(ctx, boxPath(-2, -17, 9, 34, 3), COLOR.steel, { depth: 2.4 });
    fillShape(ctx, starPath(3, 0, 11, 5, 8), COLOR.orange);
    outlinedLine(ctx, [[-18, 0], [8, 0]], COLOR.yellow, 4);
    toon(ctx, polygonPath([[7, -7], [19, 0], [7, 7]]), COLOR.yellow, { depth: 1.4 });
  },
  shatter(ctx) {
    crystal(ctx, -4, 10, 7, 25, -0.35);
    crystal(ctx, 5, 10, 7, 25, 0.35);
    for (const [x, y] of [[-15, 8], [15, 8], [0, 16]]) toon(ctx, polygonPath([[x - 4, y], [x + 1, y - 5], [x + 4, y + 3]]), COLOR.ice, { depth: 1, line: 1.6 });
    strokeLine(ctx, [[0, -14], [-3, -5], [3, 1], [-1, 10]], COLOR.outline, 2.2);
  },
  icelock(ctx) {
    toon(ctx, ellipsePath(0, -7, 8), COLOR.steelDark, { depth: 0.1 });
    fillShape(ctx, ellipsePath(0, -6, 4.6), COLOR.outline);
    toon(ctx, boxPath(-13, -5, 26, 21, 4), COLOR.ice, { depth: 3, light: 0.85, shade: 0.28 });
    for (let i = 0; i < 3; i++) {
      const [x, y] = [Math.cos((i * Math.PI) / 3) * 7, Math.sin((i * Math.PI) / 3) * 7];
      strokeLine(ctx, [[-x, 5.5 - y], [x, 5.5 + y]], COLOR.white, 2.4);
    }
  },
  rebound(ctx) {
    toon(ctx, boltPath(-7, 0, 1), COLOR.yellow, { depth: 1.4 });
    toon(ctx, boltPath(10, 2, 0.7), COLOR.purple, { depth: 1.2 });
  },
  doublemine(ctx) {
    drawMineShape(ctx, -6, -6, 1.05, false);
    drawMineShape(ctx, 6, 9, 1.05, true);
  },
  cluster(ctx) {
    turnedInIcon(ctx, 1, 0, -Math.PI / 2, 0.9, () => drawShell(ctx));
    for (const [x, y] of [[-14, -12], [14, -12], [-14, 12], [14, 12]]) toon(ctx, ellipsePath(x, y, 4.4), COLOR.orange, { depth: 1.2, line: 1.6 });
  },
  carpet(ctx) {
    for (const [x, y] of [[-12, -7], [0, 5], [12, -7]]) turnedInIcon(ctx, x, y, 0, 0.86, () => drawBomb(ctx));
  },
  charge(ctx) {
    toon(ctx, ellipsePath(0, 2, 16), '#f4f6ff', { depth: 3 });
    toon(ctx, boxPath(-4, -19, 8, 5, 1.5), COLOR.red, { depth: 1, line: 1.6 });
    const slice = linePath([[0, 2], [0, -10]]);
    slice.arc(0, 2, 12, -Math.PI / 2, Math.PI * 0.75);
    slice.closePath();
    fillShape(ctx, slice, COLOR.orange);
    strokeLine(ctx, [[0, -8], [0, 2], [7, 6]], COLOR.outline, 2.8);
  },
  star(ctx) {
    turnedInIcon(ctx, 6, 7, Math.PI / 4, 0.55, () => drawMeteorRock(ctx));
    for (const [x, y, r] of [[11, -11, 7], [-12, 11, 6]]) toon(ctx, starPath(x, y, r, r * 0.45, 5), COLOR.yellow, { depth: 0.8, line: 1.6 });
  },
  bounty(ctx) {
    for (const y of [13, 7, 1]) toon(ctx, ellipsePath(-5, y, 11, 5), COLOR.gold, { depth: 1.8 });
    coin(ctx, 8, -8, 9);
  },
  repair(ctx) {
    toon(ctx, polygonPath([[-16, 17], [-16, -10], [-9, -10], [-9, -4], [-3.5, -4], [-3.5, -10], [3.5, -10], [3.5, -4], [9, -4], [9, -10], [16, -10], [16, 17]]), COLOR.steelLight, { depth: 3 });
    toon(ctx, polygonPath([[-3, -1], [3, -1], [3, 4], [8, 4], [8, 10], [3, 10], [3, 15], [-3, 15], [-3, 10], [-8, 10], [-8, 4], [-3, 4]]), COLOR.green, { depth: 1.4 });
    glint(ctx, -12, -6, 2, 1.2);
  },
};

export const createCardIcons = (scale = DEFAULT_SCALE) => Object.fromEntries(
  Object.entries(PAINTS).map(([id, paint]) => [id, makeSprite(scale, ICON_HALF, ICON_HALF, paint)]),
);
