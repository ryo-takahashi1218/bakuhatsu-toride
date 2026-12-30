import { MONSTERS } from '../sim/data.js';
import {
  COMBO_DIGIT_PX, EFFECT_RADIUS, MONSTER_LOOKS, TURRET_LIFT, UI_FONT, WALK_STEPS, createRandom, damageStageOf, drawFort, drawPriceTag, fieldSizeOf,
  drawShadow, drawSprite, drawTurnedSprite, facingOf,
} from './sprites.js';
import { bodyFit, drawFrozen, drawSlowRing } from './fx-unlocks.js';

export const FX_LIMITS = { particles: 520, corpses: 60, coins: 40, scorches: 40, crowds: 3 };
// これを超えたら、煙の尾などの飾りを出さず、爆発の粒子に場所を残す
const TRAIL_LIMIT = 340;

const TAU = Math.PI * 2;
const PASS = { matter: 0, light: 1, top: 2 };
const LOOK = { matter: 0, light: 1, fire: 2, spark: 3, ring: 4, top: 5 };
const PASS_OF_LOOK = [PASS.matter, PASS.light, PASS.light, PASS.light, PASS.light, PASS.top];
const GRAVITY = 0.17;

// 画面を揺らす幅（論理座標）と長さ。酔わないように小さく短くする
export const SHAKE_MAX = 2;
const SHAKE_FRAMES = 15;
// 続けて着かれても揺れっぱなしにならない間隔
const SHAKE_GAP = 45;
const HIT_STOP_KILLS = 4;
const HIT_STOP_FRAMES = 3;
const FLASH_GAP = 60;
const DANGER_FRAMES = 6;
const DANGER_ALPHA = 0.18;
const WHITEOUT_FRAMES = 8;
const WHITEOUT_ALPHA = 0.25;

const HURT_FRAMES = 14;
const WHITE_FRAMES = 4;
const SPARKED_PER_FRAME = 10;
const WHITES_PER_FRAME = 60;
// 大勢が重なると白い塊になるので薄くする
const WHITE_ALPHA = { base: 0.15, fade: 0.25 };
// これより上の敵は、同じ行にまとめて描く
const ROW_TOP = 50;
const ROWS = 700;
const rowHead = new Int16Array(ROWS);
const HOP_FRAMES = 12;
const HOP_HEIGHT = 6;
const SPLIT_FRAMES = 22;
const SPLIT_HEIGHT = 20;
// 決着の一掃。輪の広がる速さと、1 フレームに吹き飛ばす数（敵が多くても重くしない）
const FINALE_FRAMES = 60;
const FINALE_RADIUS = 60;
const SWEEP_SPEED = 16;
const SWEEP_PER_FRAME = 16;
const FIREWORK_GAP = 6;
const FORT_BLASTS = 4;
const ICE_SHARDS = 5;
// 連続撃破。この時間のうちに次を倒すと続き、少ない数は出さない
const COMBO_FRAMES = 45;
const COMBO_SHOW = 10;
const COMBO_POP_FRAMES = 16;
const COMBO_MILESTONES = [50, 100, 300, 500, 1000];
// これより大きくすると、4 桁のときに台座へ重なる
const COMBO_HEAT_MAX = 3;
// どのステージも台座は中央寄りなので、右端の、取ったカードより下に 2 段で出す
const COMBO_X = 6;
const COMBO_Y = 138;
const COMBO_LABEL_GAP = 20;
// 文字の大きさに対する、数字の間隔
const COMBO_DIGIT_STEP = 0.64;
const COMBO_LABEL_HALF = 24;
// 1 回の爆発でまとめて倒した数。少ない数は出さず、続けて起きたときは多いほうを優先する
const CROWD_KILLS = [10, 20, 30];
const CROWD_FRAMES = 46;
const CROWD_GAP = 14;
const CROWD_RISE = 26;
const CROWD_MARGIN = 34;
const HP_BAR_FRAMES = 90;
const STEP_FRAMES = { tokoru: 7, ganko: 10, pukaru: 3, barara: 8, chibirara: 6, shuba: 4 };
const AFTERIMAGE_ALPHAS = [0.42, 0.26, 0.13];
const AFTERIMAGE_GAP = 8;

const CORPSE_FRAMES_MIN = 24;
const CORPSE_FRAMES_MAX = 36;
const COIN_WAIT = 24;
const COIN_FLIGHT = 26;
const COIN_GRAVITY = 0.3;
const COINS_PER_KILL = 5;
// 飛ばすコインの絵 1 枚が表す額
const COIN_UNIT = 10;

const SCORCH_FRAMES = 360;
const SCORCH_ALPHA = 0.5;
const SCORCH_REACH = 0.7;
// 陰影の向きが左上からずれないように、煙の傾きと回転は小さくする
const PUFF_TILT = 0.25;
const PUFF_SPIN = 0.004;
const SMOKE_ALPHA = 0.92;
const BANNER_FRAMES = 60;
const DROP_FRAMES = 8;
const DROP_HEIGHT = 90;
const RECOIL_FRAMES = 9;
const RECOIL_REACH = 3;
const GLEAM_FRAMES = 18;
const REFUSE_FRAMES = 22;
const GAIN_FRAMES = 60;
const GAIN_RISE = 14;
const GAIN_TOP = 14;
const REACH_FRAMES = 90;
const REACH_FADE = 20;
const FORT_JOLT_FRAMES = 14;


const BANNER_FONT = `900 32px ${UI_FONT}`;
const GAIN_FONT = `900 15px ${UI_FONT}`;

// ---- 状態 ----

const pool = (length, make) => Array.from({ length }, make);

export function createFx({ sprites, field, pads, slots, seed = 1, calm = false, coinTarget = { x: field.w - 42, y: -18 } }) {
  return {
    sprites, field, pads, calm, coinTarget,
    random: createRandom(seed),
    frame: 0,
    particles: pool(FX_LIMITS.particles, () => ({
      look: 0, sprite: null, x: 0, y: 0, vx: 0, vy: 0, gravity: 0, drag: 1, ground: Infinity, delay: 0, age: 0, life: 1,
      from: 1, to: 1, angle: 0, spin: 0, alpha: 1, fade: 1, variant: 0,
    })),
    particleCount: 0,
    recycled: 0,
    corpses: pool(FX_LIMITS.corpses, () => ({ kind: '', x: 0, y: 0, vx: 0, vy: 0, lift: 0, height: 0, angle: 0, spin: 0, age: 0, life: 1, coins: 0 })),
    corpseCount: 0,
    coins: pool(FX_LIMITS.coins, () => ({ x: 0, y: 0, vx: 0, vy: 0, lift: 0, rise: 0, age: 0, wait: 0, bend: 0, fromX: 0, fromY: 0, phase: 0 })),
    coinCount: 0,
    coinArrivals: 0,
    scorches: pool(FX_LIMITS.scorches, () => ({ x: 0, y: 0, size: 0, angle: 0, left: 0 })),
    nextScorch: 0,
    hurtLeft: new Int16Array(slots),
    whiteLeft: new Int16Array(slots),
    flinchedAt: new Int32Array(slots).fill(-1),
    whites: 0,
    sparkFrame: -1,
    sparked: 0,
    barLeft: new Int16Array(slots),
    hopLeft: new Int16Array(slots),
    hopFrames: new Int16Array(slots),
    hopHeight: new Float32Array(slots),
    shiftX: new Float32Array(slots),
    shiftY: new Float32Array(slots),
    stageSeen: new Int8Array(slots),
    drawOrder: new Int16Array(slots),
    dropLeft: new Int16Array(pads.length),
    recoilLeft: new Int16Array(pads.length),
    gleamLeft: new Int16Array(pads.length),
    refuseLeft: new Int16Array(pads.length),
    gainLeft: new Int16Array(pads.length),
    gainTexts: pads.map(() => ''),
    reachLeft: new Int16Array(pads.length),
    reach: new Float32Array(pads.length),
    fortJolt: 0,
    gone: new Uint8Array(slots),
    finale: { active: false, won: false, x: 0, y: 0, age: 0, path: null, monsters: null },
    combo: 0,
    comboLeft: 0,
    comboPop: 0,
    comboBest: 0,
    shakeLeft: 0,
    sinceShake: SHAKE_GAP,
    shake: { x: 0, y: 0 },
    hitStop: 0,
    killsInBlast: 0,
    crowdBlast: { x: 0, y: 0, kills: 0 },
    crowds: pool(FX_LIMITS.crowds, () => ({ x: 0, y: 0, kills: 0, left: 0 })),
    nextCrowd: 0,
    sinceFlash: FLASH_GAP,
    dangerLeft: 0,
    whiteoutLeft: 0,
    banner: { text: '', left: 0 },
  };
}

export function setCalm(fx, calm) {
  fx.calm = calm;
  if (!calm) return;
  fx.shakeLeft = 0;
  fx.shake.x = 0;
  fx.shake.y = 0;
  fx.dangerLeft = 0;
  fx.whiteoutLeft = 0;
}

// 防衛の進みを掛ける倍率。止め（0）か、ふだん（1）
export const gamePace = (fx) => (fx.hitStop > 0 ? 0 : 1);

export const shakeOf = (fx) => fx.shake;

export function takeCoinArrivals(fx) {
  const arrived = fx.coinArrivals;
  fx.coinArrivals = 0;
  return arrived;
}

const whiteoutAlpha = (fx) => (fx.whiteoutLeft / WHITEOUT_FRAMES) * WHITEOUT_ALPHA;
const dangerAlpha = (fx) => Math.min(1, fx.dangerLeft / (DANGER_FRAMES * 0.6)) * DANGER_ALPHA;

export function fxStats(fx) {
  return {
    particles: fx.particleCount,
    combo: fx.comboLeft > 0 ? fx.combo : 0,
    reach: Array.from(fx.reach).map((radius, pad) => (fx.reachLeft[pad] > 0 ? radius : 0)),
    gains: fx.gainTexts.filter((_, pad) => fx.gainLeft[pad] > 0),
    crowds: fx.crowds.filter(({ left }) => left > 0).map(({ kills }) => kills),
    swept: fx.gone.reduce((sum, gone) => sum + gone, 0),
    corpses: fx.corpseCount,
    coins: fx.coinCount,
    shakeX: fx.shake.x,
    shakeY: fx.shake.y,
    flash: Math.max(whiteoutAlpha(fx), dangerAlpha(fx)),
  };
}

// ---- 粒子 ----

const between = (fx, low, high) => low + fx.random() * (high - low);
const pick = (fx, list) => list[Math.floor(fx.random() * list.length)];
const fieldRadius = (kind) => MONSTER_LOOKS[kind].r * fieldSizeOf(kind);

function addParticle(fx, look, sprite, x, y, vx, vy, life, from, to) {
  let p;
  if (fx.particleCount < FX_LIMITS.particles) {
    p = fx.particles[fx.particleCount++];
  } else {
    fx.recycled = (fx.recycled + 1) % FX_LIMITS.particles;
    p = fx.particles[fx.recycled];
  }
  p.look = look;
  p.sprite = sprite;
  p.x = x;
  p.y = y;
  p.vx = vx;
  p.vy = vy;
  p.life = life;
  p.from = from;
  p.to = to;
  p.gravity = 0;
  p.drag = 1;
  p.ground = Infinity;
  p.delay = 0;
  p.age = 0;
  p.angle = 0;
  p.spin = 0;
  p.alpha = 1;
  p.fade = 1;
  p.variant = 0;
  return p;
}

export function addPuff(fx, sprites, x, y, radius, life, speed, alpha) {
  const angle = fx.random() * TAU;
  const p = addParticle(fx, LOOK.matter, pick(fx, sprites), x, y, Math.cos(angle) * speed, Math.sin(angle) * speed * 0.6 - speed * 0.4, life, (radius * 0.5) / EFFECT_RADIUS, radius / EFFECT_RADIUS);
  p.drag = 0.94;
  p.angle = between(fx, -PUFF_TILT, PUFF_TILT);
  p.spin = between(fx, -PUFF_SPIN, PUFF_SPIN);
  p.alpha = alpha;
  p.fade = 0.7;
  return p;
}

export function addGlow(fx, sprite, x, y, radius, life, alpha) {
  const p = addParticle(fx, LOOK.light, sprite, x, y, 0, 0, life, (radius * 0.8) / EFFECT_RADIUS, radius / EFFECT_RADIUS);
  p.alpha = alpha;
  return p;
}

export function addSparks(fx, x, y, count, speed, lift) {
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * TAU + between(fx, -0.25, 0.25);
    const v = speed * between(fx, 0.55, 1.25);
    const p = addParticle(fx, LOOK.spark, fx.sprites.effects.spark, x, y, Math.cos(angle) * v, Math.sin(angle) * v - lift, between(fx, 20, 35), 1, 0.35);
    p.gravity = GRAVITY;
    p.drag = 0.95;
    p.fade = 0.5;
  }
}

export function addTumbling(fx, look, sprite, x, y, speed, lift, life, size) {
  const angle = fx.random() * TAU;
  const p = addParticle(fx, look, sprite, x, y, Math.cos(angle) * speed, -between(fx, lift * 0.6, lift), life, size, size);
  p.gravity = GRAVITY * 1.3;
  p.ground = y + Math.sin(angle) * speed * 6 + 6;
  p.angle = fx.random() * TAU;
  p.spin = between(fx, -0.3, 0.3);
  p.fade = 0.25;
  return p;
}

export function addRing(fx, x, y, from, to, life, width) {
  const p = addParticle(fx, LOOK.ring, null, x, y, 0, 0, life, from, to);
  p.variant = width;
  return p;
}

export function addSparkles(fx, x, y, count, reach) {
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * TAU + between(fx, -0.3, 0.3);
    const v = between(fx, 0.6, 1.1) * reach * 0.09;
    const p = addParticle(fx, LOOK.light, fx.sprites.effects.sparkle, x, y, Math.cos(angle) * v, Math.sin(angle) * v - 0.4, between(fx, 22, 36), 0.9, 0.2);
    p.drag = 0.93;
    p.spin = between(fx, -0.08, 0.08);
    p.fade = 0.4;
  }
}

function startShake(fx) {
  if (fx.calm || fx.sinceShake < SHAKE_GAP) return;
  fx.sinceShake = 0;
  fx.shakeLeft = SHAKE_FRAMES;
}

function flashAllowed(fx) {
  if (fx.calm || fx.sinceFlash < FLASH_GAP) return false;
  fx.sinceFlash = 0;
  return true;
}

// ---- 起こす ----

export function explode(fx, x, y, r, power) {
  const { effects } = fx.sprites;
  const more = Math.min(1.6, 0.85 + power * 0.15);
  fx.killsInBlast = 0;

  addGlow(fx, effects.glowWarm, x, y, r * 2.5, 16, 0.75);
  addGlow(fx, effects.glowWhite, x, y, r * 1.2, 4, 1).fade = 0.5;
  addGlow(fx, effects.glowWhite, x, y, r * 0.75, 9, 0.8);

  const lumps = Math.round(7 * more);
  for (let i = 0; i < lumps; i++) {
    const angle = (i / lumps) * TAU + between(fx, -0.4, 0.4);
    const reach = i === 0 ? 0 : r * between(fx, 0.35, 0.62);
    const p = addParticle(fx, LOOK.fire, null, x + Math.cos(angle) * reach * 0.35, y + Math.sin(angle) * reach * 0.35, Math.cos(angle) * reach * 0.13, Math.sin(angle) * reach * 0.13 - 0.25, between(fx, 15, 22), (r * 0.34) / EFFECT_RADIUS, (r * (i === 0 ? 0.8 : between(fx, 0.44, 0.66))) / EFFECT_RADIUS);
    p.drag = 0.88;
    p.variant = i;
    p.angle = fx.random() * TAU;
    p.spin = between(fx, -0.05, 0.05);
    p.fade = 0.4;
  }

  addRing(fx, x, y, r * 0.3, r * 1.4, 16, 6);
  addSparks(fx, x, y, Math.round(12 * more), r * 0.12 + 1, 1.2);
  const clods = Math.round(5 * more);
  for (let i = 0; i < clods; i++) addTumbling(fx, LOOK.matter, pick(fx, effects.clods), x, y, between(fx, 0.8, 2.2), 4.2, 46, between(fx, 0.6, 1));
  const puffs = Math.round(5 * more);
  for (let i = 0; i < puffs; i++) {
    const angle = (i / puffs) * TAU;
    const p = addPuff(fx, effects.smoke, x + Math.cos(angle) * r * 0.35, y + Math.sin(angle) * r * 0.3, r * between(fx, 0.36, 0.52), between(fx, 45, 60), 0.5, SMOKE_ALPHA);
    p.delay = 7 + i;
    p.vy -= 0.55;
    p.drag = 0.98;
  }

  // 重ねると道が見えない黒いかたまりになるので、近くの焦げ跡は消して 1 つにする
  for (const old of fx.scorches) if (Math.hypot(old.x - x, old.y - y) < r * SCORCH_REACH) old.left = 0;
  const scorch = fx.scorches[fx.nextScorch];
  fx.nextScorch = (fx.nextScorch + 1) % FX_LIMITS.scorches;
  scorch.x = x;
  scorch.y = y;
  scorch.size = (r * SCORCH_REACH) / EFFECT_RADIUS;
  scorch.angle = fx.random() * TAU;
  scorch.left = SCORCH_FRAMES;
}

export function launch(fx, pad, x, y, angle) {
  const { effects } = fx.sprites;
  fx.recoilLeft[pad] = RECOIL_FRAMES;
  addGlow(fx, effects.glowWhite, x, y, 17, 4, 1).fade = 0.4;
  addGlow(fx, effects.glowWarm, x, y, 34, 8, 0.8);
  for (let i = 0; i < 2; i++) {
    const p = addPuff(fx, effects.steam, x, y, 8, 26, 0.3, 0.55);
    p.vx -= Math.cos(angle) * (0.8 + i * 0.6);
    p.vy -= Math.sin(angle) * (0.8 + i * 0.6);
  }
  for (let i = 0; i < 4; i++) {
    const spread = angle + between(fx, -0.5, 0.5);
    const p = addParticle(fx, LOOK.spark, effects.spark, x, y, Math.cos(spread) * 4, Math.sin(spread) * 4, 10, 0.7, 0.3);
    p.drag = 0.88;
  }
}

export function trailMissile(fx, slot, x, y, vx, vy) {
  if ((fx.frame + slot) % 2 || fx.particleCount > TRAIL_LIMIT || gamePace(fx) === 0) return;
  const speed = Math.hypot(vx, vy) || 1;
  const p = addPuff(fx, fx.sprites.effects.steam, x - (vx / speed) * 13, y - (vy / speed) * 13, 6.5, 30, 0.15, 0.42);
  p.from = 2.4 / EFFECT_RADIUS;
}

export function forgetSlot(fx, slot) {
  fx.hurtLeft[slot] = 0;
  fx.whiteLeft[slot] = 0;
  fx.flinchedAt[slot] = -1;
  fx.barLeft[slot] = 0;
  fx.hopLeft[slot] = 0;
  fx.shiftX[slot] = 0;
  fx.shiftY[slot] = 0;
  fx.stageSeen[slot] = 0;
  fx.gone[slot] = 0;
}

function hop(fx, slot, frames, height) {
  fx.hopLeft[slot] = frames;
  fx.hopFrames[slot] = frames;
  fx.hopHeight[slot] = height;
}

export function flinch(fx, slot, monster) {
  const { effects } = fx.sprites;
  const look = MONSTER_LOOKS[monster.kind];
  // 同じフレームに何度当たっても、ひるみは 1 回。火花も数を決め、大勢に当たっても爆発の炎を押し出さない
  if (fx.flinchedAt[slot] !== fx.frame) {
    fx.flinchedAt[slot] = fx.frame;
    fx.hurtLeft[slot] = HURT_FRAMES;
    fx.whiteLeft[slot] = WHITE_FRAMES;
    fx.barLeft[slot] = HP_BAR_FRAMES;
    hop(fx, slot, HOP_FRAMES, HOP_HEIGHT);
    if (fx.sparkFrame !== fx.frame) {
      fx.sparkFrame = fx.frame;
      fx.sparked = 0;
    }
    if (fx.sparked++ < SPARKED_PER_FRAME) addSparks(fx, monster.x, monster.y - look.r * 0.4, 4, 2.4, 0.8);
  }

  const stage = damageStageOf(monster.kind, monster.hp, monster.maxHp);
  for (let lost = fx.stageSeen[slot]; lost < stage; lost++) {
    for (let i = 0; i < 4; i++) addTumbling(fx, LOOK.top, effects.shellChip, monster.x, monster.y - 8, 1.4, 4, 50, between(fx, 0.5, 0.9));
  }
  fx.stageSeen[slot] = stage;
}

export function blowAway(fx, kind, x, y, dx, dy, byBlast = true) {
  const { effects } = fx.sprites;
  // 止めるのは、1 回の爆発でまとめて倒したときだけ
  if (byBlast && ++fx.killsInBlast === HIT_STOP_KILLS) fx.hitStop = HIT_STOP_FRAMES;
  if (byBlast) fx.crowdBlast.kills++;
  addGlow(fx, effects.glowWhite, x, y, fieldRadius(kind) * 1.7, 6, 0.8);
  if (fx.corpseCount === FX_LIMITS.corpses) popCorpse(fx, 0);

  const corpse = fx.corpses[fx.corpseCount++];
  const reach = between(fx, 58, 118);
  const margin = 14;
  const landX = Math.max(margin, Math.min(fx.field.w - margin, x + dx * reach));
  const landY = Math.max(margin * 2, Math.min(fx.field.h - margin, y + dy * reach));
  corpse.life = between(fx, CORPSE_FRAMES_MIN, CORPSE_FRAMES_MAX);
  corpse.kind = kind;
  corpse.x = x;
  corpse.y = y;
  corpse.vx = (landX - x) / corpse.life;
  corpse.vy = (landY - y) / corpse.life;
  corpse.height = between(fx, 28, 58);
  corpse.lift = 0;
  corpse.angle = 0;
  corpse.spin = (dx < 0 ? -1 : 1) * between(fx, 0.2, 0.36);
  corpse.age = 0;
  corpse.coins = 0;
}

function popCorpse(fx, index) {
  const { effects } = fx.sprites;
  const corpse = fx.corpses[index];
  const r = fieldRadius(corpse.kind);
  const { x } = corpse;
  const y = corpse.y - corpse.lift;
  addGlow(fx, effects.glowWhite, x, y, r * 1.5, 6, 0.9);
  addRing(fx, x, y, r * 0.5, r * 2.1, 11, 3);
  for (let i = 0; i < 3; i++) addPuff(fx, effects.steam, x + between(fx, -r, r) * 0.6, y, r * 0.75, 26, 0.7, 0.75);
  const blobs = 6 + Math.floor(fx.random() * 3);
  for (let i = 0; i < blobs; i++) addTumbling(fx, LOOK.top, effects.blobs[corpse.kind], x, y, between(fx, 1.4, 3.2), 3.8, 40, between(fx, 0.35, 0.5) + r * 0.018);
  if (corpse.coins) scatterCoins(fx, x, corpse.y, corpse.coins, 2.2);

  fx.corpseCount--;
  fx.corpses[index] = fx.corpses[fx.corpseCount];
  fx.corpses[fx.corpseCount] = corpse;
}

function scatterCoins(fx, x, y, count, speed) {
  for (let i = 0; i < count && fx.coinCount < FX_LIMITS.coins; i++) {
    const coin = fx.coins[fx.coinCount++];
    const angle = (i / count) * TAU + between(fx, 0, 1);
    coin.x = x;
    coin.y = y;
    coin.vx = Math.cos(angle) * speed * between(fx, 0.4, 1);
    coin.vy = Math.sin(angle) * speed * between(fx, 0.3, 0.7);
    coin.lift = 4;
    coin.rise = between(fx, 2.8, 4) * Math.min(1.6, 0.6 + speed * 0.25);
    coin.age = 0;
    coin.wait = COIN_WAIT + Math.floor(between(fx, 0, 14));
    coin.bend = between(fx, -60, 60);
    coin.phase = Math.floor(fx.random() * 16);
  }
}

// その場でやられたモンスターが飛んでいれば、着地ではじけたときにコインを出す
export function dropCoins(fx, x, y, amount) {
  const count = Math.max(1, Math.min(COINS_PER_KILL, Math.round(amount / COIN_UNIT)));
  for (let i = fx.corpseCount - 1; i >= 0; i--) {
    const corpse = fx.corpses[i];
    if (corpse.age === 0 && corpse.coins === 0 && corpse.x === x && corpse.y === y) {
      corpse.coins = count;
      return;
    }
  }
  scatterCoins(fx, x, y, count, 1.5);
}

export function splitOut(fx, slot, monster, fromX, fromY) {
  forgetSlot(fx, slot);
  fx.shiftX[slot] = fromX - monster.x + between(fx, -10, 10);
  fx.shiftY[slot] = fromY - monster.y + between(fx, -6, 6);
  hop(fx, slot, SPLIT_FRAMES, SPLIT_HEIGHT);
  addPuff(fx, fx.sprites.effects.steam, fromX, fromY, 9, 22, 0.8, 0.6);
}

export function breachFort(fx, x, y) {
  if (flashAllowed(fx)) fx.dangerLeft = DANGER_FRAMES;
  startShake(fx);
  fx.fortJolt = FORT_JOLT_FRAMES;
  for (let i = 0; i < 5; i++) addTumbling(fx, LOOK.matter, pick(fx, fx.sprites.effects.clods), x, y, 2, 4, 40, 0.8);
  for (let i = 0; i < 4; i++) addPuff(fx, fx.sprites.effects.dust, x + between(fx, -18, 18), y, 13, 34, 0.8, 0.7);
}

export function showBanner(fx, text) {
  fx.banner.text = text;
  fx.banner.left = BANNER_FRAMES;
}

export function dropTower(fx, pad) {
  fx.dropLeft[pad] = DROP_FRAMES;
}

function landTower(fx, pad) {
  const { x, y } = fx.pads[pad];
  addRing(fx, x, y + 4, 14, 44, 14, 4);
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * TAU;
    const p = addPuff(fx, fx.sprites.effects.dust, x + Math.cos(angle) * 18, y + 6 + Math.sin(angle) * 13, 10, 30, 0, 0.75);
    p.vx = Math.cos(angle) * 1.9;
    p.vy = Math.sin(angle) * 1.3;
    p.drag = 0.9;
  }
  addSparks(fx, x, y, 8, 3, 1);
}

export function upgradeTower(fx, pad, text) {
  fx.gainTexts[pad] = text;
  fx.gainLeft[pad] = GAIN_FRAMES;
  const { x, y } = fx.pads[pad];
  fx.gleamLeft[pad] = GLEAM_FRAMES;
  addGlow(fx, fx.sprites.effects.glowGold, x, y, 58, 20, 1);
  addRing(fx, x, y, 12, 54, 22, 6);
  addRing(fx, x, y, 6, 36, 28, 3);
  addSparkles(fx, x, y - 6, 8, 42);
}

export function showReach(fx, pad, radius) {
  fx.reach[pad] = radius;
  fx.reachLeft[pad] = REACH_FRAMES;
}

export function refuseTap(fx, pad) {
  fx.refuseLeft[pad] = REFUSE_FRAMES;
}

// 凍った敵が大きい爆発で砕けたときの破片
export function shatterIce(fx, x, y) {
  for (let i = 0; i < ICE_SHARDS; i++) addTumbling(fx, LOOK.top, fx.sprites.effects.iceShard, x, y, 2.4, 4.5, between(fx, 30, 50), between(fx, 0.5, 0.9));
}

export function countKill(fx) {
  fx.combo = fx.comboLeft > 0 ? fx.combo + 1 : 1;
  fx.comboLeft = COMBO_FRAMES;
  fx.comboBest = Math.max(fx.comboBest, fx.combo);
  if (!COMBO_MILESTONES.includes(fx.combo)) return;
  fx.comboPop = COMBO_POP_FRAMES;
  addSparkles(fx, fx.field.w - 36, COMBO_Y, 10 + 5 * heatOf(COMBO_MILESTONES, fx.combo), 36);
}

const heatOf = (steps, count) => steps.filter((step) => count >= step).length;

// 爆発ごとに倒した数を数え直す。終わった爆発が大勢を倒していたら、その場所に数を出す
export function beginBlast(fx, x, y) {
  const { crowdBlast } = fx;
  const { kills } = crowdBlast;
  if (kills >= CROWD_KILLS[0]) showCrowd(fx, crowdBlast.x, crowdBlast.y, kills);
  Object.assign(crowdBlast, { x, y, kills: 0 });
}

export const endBlasts = (fx) => beginBlast(fx, 0, 0);

function showCrowd(fx, x, y, kills) {
  const last = fx.crowds[(fx.nextCrowd + fx.crowds.length - 1) % fx.crowds.length];
  if (last.left > CROWD_FRAMES - CROWD_GAP && last.kills >= kills) return;
  const slot = last.left > CROWD_FRAMES - CROWD_GAP ? last : fx.crowds[fx.nextCrowd];
  if (slot !== last) fx.nextCrowd = (fx.nextCrowd + 1) % fx.crowds.length;
  const heat = heatOf(CROWD_KILLS, kills);
  Object.assign(slot, {
    x: Math.max(CROWD_MARGIN, Math.min(fx.field.w - CROWD_MARGIN, x)),
    y: Math.max(CROWD_MARGIN + CROWD_RISE, Math.min(fx.field.h - CROWD_MARGIN, y)),
    kills,
    left: CROWD_FRAMES,
  });
  addGlow(fx, fx.sprites.effects.glowGold, x, y, 50 + heat * 22, 20, 1);
  for (let i = 0; i < heat; i++) addRing(fx, x, y, 14, 60 + i * 34, 20 + i * 6, 7 - i);
  addSparkles(fx, x, y, 6 + heat * 6, 40 + heat * 16);
}

export function startFinale(fx, { won, x, y, path, monsters }) {
  Object.assign(fx.finale, { active: true, won, x, y, path, monsters, age: 0 });
  explode(fx, x, y, FINALE_RADIUS, 5);
  addRing(fx, x, y, 20, FINALE_RADIUS * 6, 36, 9);
  addSparks(fx, x, y, 34, 9, 1.5);
  // 画面を揺らすのは砦に着かれたときだけなので、クリアでは光だけ出す
  if (!won) startShake(fx);
  if (flashAllowed(fx)) fx.whiteoutLeft = WHITEOUT_FRAMES;
}

// 輪が届いた敵から外へ吹き飛ばす。倒した数やコインには入れない
function advanceFinale(fx) {
  const { finale } = fx;
  const { monsters, path } = finale;
  finale.age++;
  const reach = finale.age * SWEEP_SPEED;
  let left = SWEEP_PER_FRAME;
  let waiting = false;
  for (let slot = 0; slot < monsters.length; slot++) {
    const monster = monsters[slot];
    if (!monster.alive || fx.gone[slot]) continue;
    const dx = monster.x - finale.x;
    const dy = monster.y - finale.y;
    const distance = Math.hypot(dx, dy) || 1;
    if (left === 0 || distance > reach) {
      waiting = true;
      continue;
    }
    left--;
    fx.gone[slot] = 1;
    blowAway(fx, monster.kind, monster.x, monster.y, dx / distance, dy / distance, false);
  }
  // 負けは砦のまわりで誘爆を続け、クリアは道をさかのぼって花火のように爆発させる
  if (finale.age % FIREWORK_GAP === 0 && finale.age < FINALE_FRAMES) {
    const step = finale.age / FIREWORK_GAP;
    const point = finale.won ? path[Math.max(0, path.length - 1 - step)] : { x: finale.x + between(fx, -55, 55), y: finale.y - between(fx, 0, 50) };
    if (finale.won || step <= FORT_BLASTS) {
      const x = Math.max(30, Math.min(fx.field.w - 30, point.x));
      const y = Math.max(30, Math.min(fx.field.h - 30, point.y));
      explode(fx, x, y, FINALE_RADIUS * 0.7, 2);
    }
  }
  finale.active = waiting || finale.age < FINALE_FRAMES;
}

// ---- 1 フレーム進める ----

function advanceParticles(fx, pace) {
  for (let i = fx.particleCount - 1; i >= 0; i--) {
    const p = fx.particles[i];
    if (p.delay > 0) {
      p.delay -= pace;
      continue;
    }
    p.age += pace;
    if (p.age >= p.life) {
      fx.particleCount--;
      fx.particles[i] = fx.particles[fx.particleCount];
      fx.particles[fx.particleCount] = p;
      continue;
    }
    const drag = 1 - (1 - p.drag) * pace;
    p.vx *= drag;
    p.vy = p.vy * drag + p.gravity * pace;
    p.x += p.vx * pace;
    p.y += p.vy * pace;
    p.angle += p.spin * pace;
    if (p.y > p.ground && p.vy > 0) {
      p.y = p.ground;
      p.vy *= -0.35;
      p.vx *= 0.5;
      p.spin *= 0.4;
      if (p.vy > -0.6) {
        p.vy = 0;
        p.gravity = 0;
        p.vx = 0;
        p.spin = 0;
      }
    }
  }
}

function advanceCorpses(fx, pace) {
  for (let i = fx.corpseCount - 1; i >= 0; i--) {
    const corpse = fx.corpses[i];
    corpse.age += pace;
    corpse.x += corpse.vx * pace;
    corpse.y += corpse.vy * pace;
    corpse.angle += corpse.spin * pace;
    const t = Math.min(1, corpse.age / corpse.life);
    corpse.lift = corpse.height * 4 * t * (1 - t);
    if (fx.frame % 4 === 0 && fx.particleCount < TRAIL_LIMIT) addPuff(fx, fx.sprites.effects.steam, corpse.x, corpse.y - corpse.lift, 5, 16, 0.1, 0.35);
    if (corpse.age >= corpse.life) popCorpse(fx, i);
  }
}

function advanceCoins(fx, pace) {
  for (let i = fx.coinCount - 1; i >= 0; i--) {
    const coin = fx.coins[i];
    coin.age += pace;
    if (coin.age < coin.wait) {
      coin.x += coin.vx * pace;
      coin.y += coin.vy * pace;
      coin.lift += coin.rise * pace;
      coin.rise -= COIN_GRAVITY * pace;
      if (coin.lift <= 0 && coin.rise < 0) {
        coin.lift = 0;
        coin.rise = coin.rise < -1.4 ? coin.rise * -0.45 : 0;
        coin.vx *= 0.5;
        coin.vy *= 0.5;
      }
      coin.fromX = coin.x;
      coin.fromY = coin.y - coin.lift;
      continue;
    }
    const t = Math.min(1, (coin.age - coin.wait) / COIN_FLIGHT);
    const eased = t * t;
    const middleX = (coin.fromX + fx.coinTarget.x) / 2 + coin.bend;
    const middleY = Math.max(coin.fromY, fx.coinTarget.y) + 24;
    coin.lift = 0;
    coin.x = (1 - eased) * (1 - eased) * coin.fromX + 2 * (1 - eased) * eased * middleX + eased * eased * fx.coinTarget.x;
    coin.y = (1 - eased) * (1 - eased) * coin.fromY + 2 * (1 - eased) * eased * middleY + eased * eased * fx.coinTarget.y;
    if (t < 1) continue;
    fx.coinArrivals++;
    addGlow(fx, fx.sprites.effects.glowGold, coin.x, coin.y, 16, 8, 0.9);
    fx.coinCount--;
    fx.coins[i] = fx.coins[fx.coinCount];
    fx.coins[fx.coinCount] = coin;
  }
}

function countDown(timers) {
  for (let i = 0; i < timers.length; i++) if (timers[i] > 0) timers[i]--;
}

export function advanceFx(fx) {
  const pace = gamePace(fx);
  fx.frame++;
  if (fx.hitStop > 0) fx.hitStop--;

  if (pace > 0) {
    advanceParticles(fx, pace);
    advanceCorpses(fx, pace);
    advanceCoins(fx, pace);
    countDown(fx.hurtLeft);
    countDown(fx.whiteLeft);
    countDown(fx.barLeft);
    countDown(fx.hopLeft);
    for (const scorch of fx.scorches) if (scorch.left > 0) scorch.left -= pace;
    if (fx.finale.active) advanceFinale(fx);
  }

  for (let pad = 0; pad < fx.pads.length; pad++) {
    if (fx.dropLeft[pad] > 0 && --fx.dropLeft[pad] === 0) landTower(fx, pad);
  }
  countDown(fx.recoilLeft);
  countDown(fx.gleamLeft);
  countDown(fx.refuseLeft);
  countDown(fx.gainLeft);
  countDown(fx.reachLeft);
  if (fx.fortJolt > 0) fx.fortJolt--;
  if (fx.comboLeft > 0) fx.comboLeft--;
  if (fx.comboPop > 0) fx.comboPop--;
  for (const crowd of fx.crowds) if (crowd.left > 0) crowd.left--;
  if (fx.banner.left > 0) fx.banner.left--;
  if (fx.dangerLeft > 0) fx.dangerLeft--;
  if (fx.whiteoutLeft > 0) fx.whiteoutLeft--;
  fx.sinceFlash++;

  fx.sinceShake++;
  if (fx.shakeLeft > 0) fx.shakeLeft--;
  const shake = (SHAKE_MAX * fx.shakeLeft) / SHAKE_FRAMES;
  fx.shake.x = shake * Math.sin(fx.frame * 2.3);
  fx.shake.y = shake * Math.sin(fx.frame * 1.7 + 1.3);
}

// ---- 描く：地面の側 ----

export function drawFxGround(ctx, fx) {
  for (const scorch of fx.scorches) {
    if (scorch.left <= 0) continue;
    ctx.globalAlpha = SCORCH_ALPHA * Math.min(1, (scorch.left / SCORCH_FRAMES) * 1.4);
    drawTurnedSprite(ctx, fx.sprites.effects.scorch, scorch.x, scorch.y, scorch.angle, scorch.size);
  }
  ctx.globalAlpha = 1;
}

export function drawFxShadows(ctx, fx) {
  for (let i = 0; i < fx.corpseCount; i++) {
    const corpse = fx.corpses[i];
    const r = fieldRadius(corpse.kind);
    drawShadow(ctx, fx.sprites, corpse.x, corpse.y + r * 0.7, r * (1 - corpse.lift * 0.008));
  }
  for (let i = 0; i < fx.coinCount; i++) {
    const coin = fx.coins[i];
    if (coin.age < coin.wait) drawShadow(ctx, fx.sprites, coin.x, coin.y + 5, 5);
  }
}

export function drawPad(ctx, fx, pad, cost, affordable) {
  const { x, y } = fx.pads[pad];
  const { sprites } = fx;
  const refused = fx.refuseLeft[pad];
  const px = x + Math.sin(refused * 1.5) * refused * 0.2;
  const pulse = 0.5 + 0.5 * Math.sin(fx.frame * 0.07);
  if (affordable) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.5 + pulse * 0.5;
    drawSprite(ctx, sprites.effects.glowGold, px, y, 1.5);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
  drawSprite(ctx, affordable ? sprites.padReady : sprites.padLocked, px, y);
  if (affordable) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = '#ffd76a';
    ctx.lineWidth = 2.4;
    ctx.globalAlpha = 0.35 + pulse * 0.6;
    ctx.beginPath();
    ctx.ellipse(px, y, 22 + pulse * 3.5, 20 + pulse * 3.2, 0, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
  drawPriceTag(ctx, sprites, px, y + 25, cost, affordable, refused > 0);
}

// upgradeCost は、最大の段なら 0
export function drawTower(ctx, fx, pad, level, angle, upgradeCost, affordable, type = 'missile') {
  const { x, y } = fx.pads[pad];
  const { sprites } = fx;
  const refused = fx.refuseLeft[pad];
  const px = x + Math.sin(refused * 1.5) * refused * 0.2;
  const falling = fx.dropLeft[pad] / DROP_FRAMES;
  const py = y - falling * falling * DROP_HEIGHT;
  const recoil = Math.sin((fx.recoilLeft[pad] / RECOIL_FRAMES) * Math.PI) * RECOIL_REACH;
  const turretX = px - Math.cos(angle) * recoil;
  const turretY = py - TURRET_LIFT - Math.sin(angle) * recoil;
  const set = type === 'missile' ? null : sprites.unlocks.towers[type];
  const turret = set ? set.sprites[level - 1] : sprites.turrets[level - 1];
  const white = set ? set.white[level - 1] : sprites.turretsWhite[level - 1];
  const fit = set && !set.rotates ? bodyFit(set, level, y) : null;
  const paintTower = (body) => {
    if (fit) drawSprite(ctx, body, px, py + fit.shift, fit.size);
    else drawTurnedSprite(ctx, body, turretX, turretY, angle);
  };
  drawSprite(ctx, sprites.bases[level - 1], px, py);
  paintTower(turret);
  if (fx.gleamLeft[pad] > 0) {
    ctx.globalAlpha = fx.gleamLeft[pad] / GLEAM_FRAMES;
    drawSprite(ctx, sprites.basesWhite[level - 1], px, py);
    paintTower(white);
    ctx.globalAlpha = 1;
  }
  if (!upgradeCost || falling > 0) return;
  if (affordable) drawSprite(ctx, sprites.upgradeArrow, px + 19, py - 19 + Math.sin(fx.frame * 0.12) * 1.8);
  if (affordable || refused > 0) drawPriceTag(ctx, sprites, px, y + 27, upgradeCost, affordable, refused > 0);
}

export function drawJoltedFort(ctx, fx, x, y, hp, maxHp) {
  drawFort(ctx, fx.sprites, x + Math.sin(fx.fortJolt * 2.2) * fx.fortJolt * 0.22, y, hp, maxHp);
}

// ---- 描く：モンスター ----

function hopLift(fx, slot) {
  if (fx.hopLeft[slot] <= 0) return 0;
  const t = fx.hopLeft[slot] / fx.hopFrames[slot];
  return fx.hopHeight[slot] * 4 * t * (1 - t);
}

const shiftLeft = (fx, slot) => (fx.hopLeft[slot] > 0 ? fx.hopLeft[slot] / fx.hopFrames[slot] : 0);

export function drawMonsterShadows(ctx, fx, monsters) {
  for (let slot = 0; slot < monsters.length; slot++) {
    const monster = monsters[slot];
    if (!monster.alive || fx.gone[slot]) continue;
    const r = fieldRadius(monster.kind);
    const shift = shiftLeft(fx, slot);
    const x = monster.x + fx.shiftX[slot] * shift;
    const y = monster.y + fx.shiftY[slot] * shift;
    if (monster.slow && !monster.frozen) drawSlowRing(ctx, fx, monster, x, y, r);
    else drawShadow(ctx, fx.sprites, x, y + r * 0.65, r * 1.15);
  }
}

function drawMonster(ctx, fx, monster, slot) {
  const { kind } = monster;
  const r = fieldRadius(kind);
  const set = fx.sprites.monsters[kind].field;
  const damage = damageStageOf(kind, monster.hp, monster.maxHp);
  const facing = facingOf(monster.dirX, monster.dirY);
  const shift = shiftLeft(fx, slot);
  const tremble = monster.charging ? Math.sin(fx.frame * 2.6) * 1.3 : 0;
  const x = monster.x + fx.shiftX[slot] * shift + tremble;
  const y = monster.y + fx.shiftY[slot] * shift - r * 0.3 - hopLift(fx, slot);
  const hurt = fx.hurtLeft[slot] > 0 || monster.staggered;
  const step = monster.charging || monster.frozen ? 1 : Math.floor((fx.frame + slot * 5) / STEP_FRAMES[kind]) % WALK_STEPS;
  const sprite = hurt ? set.hit[damage][facing] : set.walk[damage][facing][step];
  if (monster.dashing && !hurt) {
    for (let i = AFTERIMAGE_ALPHAS.length; i > 0; i--) {
      ctx.globalAlpha = AFTERIMAGE_ALPHAS[i - 1];
      drawSprite(ctx, sprite, x - monster.dirX * AFTERIMAGE_GAP * i, y - monster.dirY * AFTERIMAGE_GAP * i);
    }
    ctx.globalAlpha = 1;
  }
  drawSprite(ctx, sprite, x, y);
  // 大勢が同時に光るときは、フレームごとに交代で白くする
  if (fx.whiteLeft[slot] > 0 && (++fx.whites <= WHITES_PER_FRAME || (slot + fx.frame) % 4 === 0)) {
    ctx.globalAlpha = WHITE_ALPHA.base + WHITE_ALPHA.fade * (fx.whiteLeft[slot] / WHITE_FRAMES);
    drawSprite(ctx, set.white[damage][facing], x, y);
    ctx.globalAlpha = 1;
  }
  if (monster.frozen) drawFrozen(ctx, fx, x, y, r);
  if (fx.barLeft[slot] > 0 && (MONSTERS[kind].armored)) {
    const width = r * 2;
    const top = y - r * 1.5 - 5;
    const ratio = Math.max(0, monster.hp / monster.maxHp);
    ctx.fillStyle = '#15121f';
    ctx.fillRect(x - r - 1.2, top - 1.2, width + 2.4, 5.4);
    ctx.fillStyle = ratio > 0.34 ? '#8dff7a' : '#ff6a5c';
    ctx.fillRect(x - r, top, width * ratio, 3);
  }
}

// y の行ごとに分けて、奥の行から描く。数が多いので挿入ソートは使わない
export function drawMonsters(ctx, fx, monsters) {
  const rowNext = fx.drawOrder;
  fx.whites = 0;
  rowHead.fill(-1);
  for (let slot = monsters.length - 1; slot >= 0; slot--) {
    const monster = monsters[slot];
    if (!monster.alive || fx.gone[slot]) continue;
    const row = Math.max(0, Math.min(ROWS - 1, (monster.y + ROW_TOP) | 0));
    rowNext[slot] = rowHead[row];
    rowHead[row] = slot;
  }
  for (let row = 0; row < ROWS; row++) {
    for (let slot = rowHead[row]; slot >= 0; slot = rowNext[slot]) drawMonster(ctx, fx, monsters[slot], slot);
  }
}

// ---- 描く：モンスターの上 ----

function drawFire(ctx, fx, p, t, size, alpha) {
  const { fire } = fx.sprites.effects;
  const heat = t < 0.28 ? 0 : t < 0.62 ? 1 : 2;
  const variants = fire[heat];
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = alpha * 0.85;
  drawTurnedSprite(ctx, variants[p.variant % variants.length], p.x, p.y, p.angle, size);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha * (heat === 2 ? 0.25 : 0.55);
  drawTurnedSprite(ctx, variants[p.variant % variants.length], p.x, p.y, p.angle, size * 0.9);
}

function drawParticles(ctx, fx, pass) {
  for (let i = 0; i < fx.particleCount; i++) {
    const p = fx.particles[i];
    if (PASS_OF_LOOK[p.look] !== pass || p.delay > 0) continue;
    const t = p.age / p.life;
    const alpha = p.alpha * Math.min(1, (1 - t) / p.fade);
    const eased = 1 - (1 - t) * (1 - t);
    const size = p.from + (p.to - p.from) * eased;
    ctx.globalAlpha = alpha;
    if (p.look === LOOK.fire) {
      drawFire(ctx, fx, p, t, size, alpha);
    } else if (p.look === LOOK.spark) {
      const speed = Math.hypot(p.vx, p.vy);
      drawTurnedSprite(ctx, p.sprite, p.x, p.y, Math.atan2(p.vy, p.vx), size * Math.min(1.3, 0.3 + speed * 0.2), size * 0.8);
    } else if (p.look === LOOK.ring) {
      ctx.strokeStyle = '#ffe2a6';
      ctx.lineWidth = p.variant * (1 - t) + 0.3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, size, 0, TAU);
      ctx.stroke();
    } else if (p.angle === 0) {
      drawSprite(ctx, p.sprite, p.x, p.y, size);
    } else {
      drawTurnedSprite(ctx, p.sprite, p.x, p.y, p.angle, size);
    }
  }
  ctx.globalAlpha = 1;
}

export function drawFxAir(ctx, fx) {
  const { sprites } = fx;
  drawParticles(ctx, fx, PASS.matter);
  ctx.globalCompositeOperation = 'lighter';
  drawParticles(ctx, fx, PASS.light);
  ctx.globalAlpha = 0.45;
  for (let i = 0; i < fx.coinCount; i++) drawSprite(ctx, sprites.effects.glowGold, fx.coins[i].x, fx.coins[i].y - fx.coins[i].lift, 0.4);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';

  drawParticles(ctx, fx, PASS.top);
  for (let i = 0; i < fx.corpseCount; i++) {
    const corpse = fx.corpses[i];
    const { dead } = sprites.monsters[corpse.kind].field;
    drawTurnedSprite(ctx, dead[dead.length - 1], corpse.x, corpse.y - corpse.lift, corpse.angle, 1 + corpse.lift * 0.006);
  }
  for (let i = 0; i < fx.coinCount; i++) {
    const coin = fx.coins[i];
    drawSprite(ctx, sprites.coins[Math.floor((fx.frame + coin.phase) / 4) % sprites.coins.length], coin.x, coin.y - coin.lift);
  }
}

// right は、一番右の数字の右端
function drawCount(ctx, fx, count, right, y, size, heat) {
  const { comboDigits, comboOutline } = fx.sprites;
  const step = size * COMBO_DIGIT_STEP;
  // 縁を全部描いてから数字を重ね、隣の数字の縁で欠けないようにする
  for (const digits of [comboOutline, comboDigits[heat]]) {
    let x = right - step / 2;
    for (let rest = count; rest > 0; rest = Math.floor(rest / 10), x -= step) {
      drawSprite(ctx, digits[rest % 10], x, y, size / COMBO_DIGIT_PX);
    }
  }
}

function drawCrowds(ctx, fx) {
  for (const { x, y, kills, left } of fx.crowds) {
    if (left <= 0) continue;
    const age = CROWD_FRAMES - left;
    const heat = heatOf(CROWD_KILLS, kills);
    const size = (22 + heat * 5) * (1 + 0.6 * Math.max(0, 1 - age / 7));
    const step = size * COMBO_DIGIT_STEP;
    const digits = String(kills).length;
    const label = (size / COMBO_DIGIT_PX) * 0.9;
    const top = y - CROWD_RISE * Math.min(1, age / 18);
    const width = digits * step + size * 0.7;
    ctx.globalAlpha = Math.min(1, left / 12);
    drawCount(ctx, fx, kills, x - width / 2 + digits * step, top, size, heat);
    drawSprite(ctx, fx.sprites.crowdLabels[heat], x + width / 2 - size * 0.35, top + size * 0.1, label);
  }
  ctx.globalAlpha = 1;
}

// 揺れをかけずに、いちばん上に描く分
function drawCombo(ctx, fx) {
  if (fx.comboLeft <= 0 || fx.combo < COMBO_SHOW) return;
  const heat = heatOf(COMBO_MILESTONES, fx.combo);
  const size = 16 + Math.min(COMBO_HEAT_MAX, heat) * 3 + (fx.comboPop / COMBO_POP_FRAMES) * 6;
  const { comboLabels } = fx.sprites;
  drawCount(ctx, fx, fx.combo, fx.field.w - COMBO_X, COMBO_Y, size, heat);
  drawSprite(ctx, comboLabels[heat], fx.field.w - COMBO_X - COMBO_LABEL_HALF, COMBO_Y + COMBO_LABEL_GAP);
}

// 攻撃が届く範囲。敵と設置物を隠さないように、地面に薄く敷く
export function drawReach(ctx, fx) {
  for (const [pad, { x, y }] of fx.pads.entries()) {
    const left = fx.reachLeft[pad];
    if (left === 0) continue;
    const alpha = Math.min(1, left / REACH_FADE);
    ctx.beginPath();
    ctx.arc(x, y, fx.reach[pad], 0, TAU);
    ctx.globalAlpha = 0.07 * alpha;
    ctx.fillStyle = '#ffe9a8';
    ctx.fill();
    ctx.globalAlpha = 0.6 * alpha;
    ctx.strokeStyle = '#ffe9a8';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

// 強化した設置物の上に、何倍になったかを浮かべる
function drawGains(ctx, fx) {
  for (const [pad, { x, y }] of fx.pads.entries()) {
    const left = fx.gainLeft[pad];
    if (left === 0) continue;
    ctx.save();
    ctx.globalAlpha = Math.min(1, left / 12);
    ctx.font = GAIN_FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4;
    const top = Math.max(GAIN_TOP, y - 34 - GAIN_RISE * (1 - left / GAIN_FRAMES));
    ctx.strokeStyle = '#15121f';
    ctx.strokeText(fx.gainTexts[pad], x, top);
    ctx.fillStyle = '#ffd76a';
    ctx.fillText(fx.gainTexts[pad], x, top);
    ctx.restore();
  }
}

export function drawFxScreen(ctx, fx) {
  drawGains(ctx, fx);
  drawCrowds(ctx, fx);
  drawCombo(ctx, fx);
  const { field, banner } = fx;
  if (banner.left > 0) {
    const age = BANNER_FRAMES - banner.left;
    const enter = Math.min(1, age / 7);
    const leave = Math.min(1, banner.left / 9);
    const y = field.h / 3;
    const half = 27 * enter * leave;
    ctx.globalAlpha = 0.84;
    ctx.fillStyle = '#221a3f';
    ctx.fillRect(0, y - half, field.w, half * 2);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#7fd0ff';
    ctx.fillRect(0, y - half - 3, field.w, 3);
    ctx.fillRect(0, y + half, field.w, 3);
    ctx.save();
    ctx.globalAlpha = Math.min(enter, leave);
    ctx.translate(field.w / 2 + (1 - enter) * 60 - (1 - leave) * 60, y + 1);
    const size = 1 + (1 - enter) * 0.7;
    ctx.scale(size, size);
    ctx.font = BANNER_FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#15121f';
    ctx.strokeText(banner.text, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(banner.text, 0, 0);
    ctx.restore();
  }
  if (fx.dangerLeft > 0) {
    ctx.globalAlpha = dangerAlpha(fx);
    drawSprite(ctx, fx.sprites.effects.dangerEdge, field.w / 2, field.h / 2);
  }
  if (fx.whiteoutLeft > 0) {
    ctx.globalAlpha = whiteoutAlpha(fx);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, field.w, field.h);
  }
  ctx.globalAlpha = 1;
}
