import {
  EFFECT_RADIUS, MONSTER_LOOKS, TURRET_LIFT, UI_FONT, WALK_STEPS, createRandom, damageStageOf, drawFort, drawPriceTag,
  drawShadow, drawSprite, drawTurnedSprite, facingOf,
} from './sprites.js';

export const FX_LIMITS = { particles: 700, corpses: 60, coins: 120, scorches: 40 };
// これを超えたら、煙の尾などの飾りを出さず、爆発の粒子に場所を残す
const TRAIL_LIMIT = 460;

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
const HOP_FRAMES = 12;
const HOP_HEIGHT = 6;
const SPLIT_FRAMES = 22;
const SPLIT_HEIGHT = 20;
const HP_BAR_FRAMES = 90;
const FLY_HEIGHT = 15;
const STEP_FRAMES = { tokoru: 7, ganko: 10, pukaru: 3, barara: 8, chibirara: 6, shuba: 4, dosugon: 14 };
const AFTERIMAGE_ALPHAS = [0.42, 0.26, 0.13];
const AFTERIMAGE_GAP = 8;

const CORPSE_FRAMES_MIN = 24;
const CORPSE_FRAMES_MAX = 36;
const COIN_WAIT = 24;
const COIN_FLIGHT = 26;
const COIN_GRAVITY = 0.3;
const COINS_PER_KILL = 5;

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
const FORT_JOLT_FRAMES = 14;

const SLOW_FRAMES = 42;
const SLOW_PACE = 0.3;
const BOSS_BLASTS = 6;
const BOSS_BLAST_GAP = 7;
const BOSS_FINALE = 46;
const BOSS_COINS = 30;
const BOSS_BLAST_RADIUS = 44;

const BANNER_FONT = `900 32px ${UI_FONT}`;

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
    fortJolt: 0,
    shakeLeft: 0,
    sinceShake: SHAKE_GAP,
    shake: { x: 0, y: 0 },
    hitStop: 0,
    slowLeft: 0,
    killsInBlast: 0,
    sinceFlash: FLASH_GAP,
    dangerLeft: 0,
    whiteoutLeft: 0,
    banner: { text: '', boss: false, left: 0 },
    boss: { kind: '', x: 0, y: 0, age: 0, active: false },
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

// 防衛の進みを掛ける倍率。止め（0）、ボスがやられた直後（0.3）、ふだん（1）
export function gamePace(fx) {
  if (fx.hitStop > 0) return 0;
  return fx.slowLeft > 0 ? SLOW_PACE : 1;
}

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

function addPuff(fx, sprites, x, y, radius, life, speed, alpha) {
  const angle = fx.random() * TAU;
  const p = addParticle(fx, LOOK.matter, pick(fx, sprites), x, y, Math.cos(angle) * speed, Math.sin(angle) * speed * 0.6 - speed * 0.4, life, (radius * 0.5) / EFFECT_RADIUS, radius / EFFECT_RADIUS);
  p.drag = 0.94;
  p.angle = between(fx, -PUFF_TILT, PUFF_TILT);
  p.spin = between(fx, -PUFF_SPIN, PUFF_SPIN);
  p.alpha = alpha;
  p.fade = 0.7;
  return p;
}

function addGlow(fx, sprite, x, y, radius, life, alpha) {
  const p = addParticle(fx, LOOK.light, sprite, x, y, 0, 0, life, (radius * 0.8) / EFFECT_RADIUS, radius / EFFECT_RADIUS);
  p.alpha = alpha;
  return p;
}

function addSparks(fx, x, y, count, speed, lift) {
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * TAU + between(fx, -0.25, 0.25);
    const v = speed * between(fx, 0.55, 1.25);
    const p = addParticle(fx, LOOK.spark, fx.sprites.effects.spark, x, y, Math.cos(angle) * v, Math.sin(angle) * v - lift, between(fx, 20, 35), 1, 0.35);
    p.gravity = GRAVITY;
    p.drag = 0.95;
    p.fade = 0.5;
  }
}

function addTumbling(fx, look, sprite, x, y, speed, lift, life, size) {
  const angle = fx.random() * TAU;
  const p = addParticle(fx, look, sprite, x, y, Math.cos(angle) * speed, -between(fx, lift * 0.6, lift), life, size, size);
  p.gravity = GRAVITY * 1.3;
  p.ground = y + Math.sin(angle) * speed * 6 + 6;
  p.angle = fx.random() * TAU;
  p.spin = between(fx, -0.3, 0.3);
  p.fade = 0.25;
  return p;
}

function addRing(fx, x, y, from, to, life, width) {
  const p = addParticle(fx, LOOK.ring, null, x, y, 0, 0, life, from, to);
  p.variant = width;
  return p;
}

function addSparkles(fx, x, y, count, reach) {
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
  fx.barLeft[slot] = 0;
  fx.hopLeft[slot] = 0;
  fx.shiftX[slot] = 0;
  fx.shiftY[slot] = 0;
  fx.stageSeen[slot] = 0;
}

function hop(fx, slot, frames, height) {
  fx.hopLeft[slot] = frames;
  fx.hopFrames[slot] = frames;
  fx.hopHeight[slot] = height;
}

export function flinch(fx, slot, monster) {
  const { effects } = fx.sprites;
  const look = MONSTER_LOOKS[monster.kind];
  fx.hurtLeft[slot] = HURT_FRAMES;
  fx.whiteLeft[slot] = WHITE_FRAMES;
  fx.barLeft[slot] = HP_BAR_FRAMES;
  if (monster.kind !== 'dosugon') hop(fx, slot, HOP_FRAMES, HOP_HEIGHT);
  addSparks(fx, monster.x, monster.y - look.r * 0.4, 4, 2.4, 0.8);

  const stage = damageStageOf(monster.kind, monster.hp, monster.maxHp);
  for (let lost = fx.stageSeen[slot]; lost < stage; lost++) {
    if (monster.kind === 'dosugon') addTumbling(fx, LOOK.top, effects.armorPlate, monster.x, monster.y, 2, 5.5, 80, 1);
    else for (let i = 0; i < 4; i++) addTumbling(fx, LOOK.top, effects.shellChip, monster.x, monster.y - 8, 1.4, 4, 50, between(fx, 0.5, 0.9));
  }
  fx.stageSeen[slot] = stage;
}

export function blowAway(fx, kind, x, y, dx, dy) {
  const { effects } = fx.sprites;
  fx.killsInBlast++;
  if (fx.killsInBlast === HIT_STOP_KILLS) fx.hitStop = HIT_STOP_FRAMES;
  addGlow(fx, effects.glowWhite, x, y, MONSTER_LOOKS[kind].r * 1.7, 6, 0.8);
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
  const { r } = MONSTER_LOOKS[corpse.kind];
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
  const count = Math.max(1, Math.min(COINS_PER_KILL, Math.round(amount)));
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

export function showBanner(fx, text, boss) {
  fx.banner.text = text;
  fx.banner.boss = boss;
  fx.banner.left = BANNER_FRAMES;
}

export function bossArrive(fx) {
  startShake(fx);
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

export function upgradeTower(fx, pad) {
  const { x, y } = fx.pads[pad];
  fx.gleamLeft[pad] = GLEAM_FRAMES;
  addGlow(fx, fx.sprites.effects.glowGold, x, y, 58, 20, 1);
  addRing(fx, x, y, 12, 54, 22, 6);
  addRing(fx, x, y, 6, 36, 28, 3);
  addSparkles(fx, x, y - 6, 8, 42);
}

export function refuseTap(fx, pad) {
  fx.refuseLeft[pad] = REFUSE_FRAMES;
}

export function fellBoss(fx, kind, x, y) {
  fx.boss.kind = kind;
  fx.boss.x = x;
  fx.boss.y = y;
  fx.boss.age = 0;
  fx.boss.active = true;
  fx.slowLeft = SLOW_FRAMES;
}

function advanceBossFall(fx) {
  const { boss } = fx;
  const { effects } = fx.sprites;
  if (boss.age % BOSS_BLAST_GAP === 0 && boss.age < BOSS_BLASTS * BOSS_BLAST_GAP) {
    const angle = (boss.age / BOSS_BLAST_GAP) * 2.4;
    explode(fx, boss.x + Math.cos(angle) * 30, boss.y - 6 + Math.sin(angle) * 28, BOSS_BLAST_RADIUS * 0.72, 1.5);
  }
  boss.age++;
  if (boss.age < BOSS_FINALE) return;

  const { x, y } = boss;
  boss.active = false;
  explode(fx, x, y, BOSS_BLAST_RADIUS * 2.5, 5);
  startShake(fx);
  if (flashAllowed(fx)) fx.whiteoutLeft = WHITEOUT_FRAMES;
  addRing(fx, x, y, 20, BOSS_BLAST_RADIUS * 4.4, 30, 9);
  addSparks(fx, x, y, 34, 9, 1.5);
  addSparkles(fx, x, y, 16, 120);
  for (let i = 0; i < 20; i++) addTumbling(fx, LOOK.top, effects.blobs[boss.kind], x + between(fx, -26, 26), y + between(fx, -26, 26), between(fx, 1.5, 5), 7, 70, between(fx, 0.9, 1.7));
  for (let i = 0; i < 2; i++) addTumbling(fx, LOOK.top, effects.horn, x + (i ? 24 : -24), y - 24, 3.4, 8, 90, 1.2);
  for (let i = 0; i < 3; i++) addTumbling(fx, LOOK.top, effects.armorPlate, x + (i - 1) * 16, y + 8, 3.6, 7.5, 90, 1);
  scatterCoins(fx, x, y, BOSS_COINS, 3.8);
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
  else if (fx.slowLeft > 0) fx.slowLeft--;

  if (pace > 0) {
    advanceParticles(fx, pace);
    advanceCorpses(fx, pace);
    advanceCoins(fx, pace);
    countDown(fx.hurtLeft);
    countDown(fx.whiteLeft);
    countDown(fx.barLeft);
    countDown(fx.hopLeft);
    for (const scorch of fx.scorches) if (scorch.left > 0) scorch.left -= pace;
    if (fx.boss.active) advanceBossFall(fx);
  }

  for (let pad = 0; pad < fx.pads.length; pad++) {
    if (fx.dropLeft[pad] > 0 && --fx.dropLeft[pad] === 0) landTower(fx, pad);
  }
  countDown(fx.recoilLeft);
  countDown(fx.gleamLeft);
  countDown(fx.refuseLeft);
  if (fx.fortJolt > 0) fx.fortJolt--;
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
    const { r } = MONSTER_LOOKS[corpse.kind];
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
export function drawTower(ctx, fx, pad, level, angle, upgradeCost, affordable) {
  const { x, y } = fx.pads[pad];
  const { sprites } = fx;
  const refused = fx.refuseLeft[pad];
  const px = x + Math.sin(refused * 1.5) * refused * 0.2;
  const falling = fx.dropLeft[pad] / DROP_FRAMES;
  const py = y - falling * falling * DROP_HEIGHT;
  const recoil = Math.sin((fx.recoilLeft[pad] / RECOIL_FRAMES) * Math.PI) * RECOIL_REACH;
  const turretX = px - Math.cos(angle) * recoil;
  const turretY = py - TURRET_LIFT - Math.sin(angle) * recoil;
  drawSprite(ctx, sprites.bases[level - 1], px, py);
  drawTurnedSprite(ctx, sprites.turrets[level - 1], turretX, turretY, angle);
  if (fx.gleamLeft[pad] > 0) {
    ctx.globalAlpha = fx.gleamLeft[pad] / GLEAM_FRAMES;
    drawSprite(ctx, sprites.basesWhite[level - 1], px, py);
    drawTurnedSprite(ctx, sprites.turretsWhite[level - 1], turretX, turretY, angle);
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
    if (!monster.alive) continue;
    const { r } = MONSTER_LOOKS[monster.kind];
    const shift = shiftLeft(fx, slot);
    const size = monster.flying ? r * 0.8 : r * 1.15;
    drawShadow(ctx, fx.sprites, monster.x + fx.shiftX[slot] * shift, monster.y + fx.shiftY[slot] * shift + r * 0.65, size);
  }
}

function drawMonster(ctx, fx, monster, slot) {
  const { kind } = monster;
  const { r } = MONSTER_LOOKS[kind];
  const set = fx.sprites.monsters[kind];
  const damage = damageStageOf(kind, monster.hp, monster.maxHp);
  const facing = facingOf(monster.dirX, monster.dirY);
  const shift = shiftLeft(fx, slot);
  const hovering = monster.flying ? FLY_HEIGHT + Math.sin(fx.frame * 0.09 + slot) * 2 : 0;
  const tremble = monster.charging ? Math.sin(fx.frame * 2.6) * 1.3 : 0;
  const x = monster.x + fx.shiftX[slot] * shift + tremble;
  const y = monster.y + fx.shiftY[slot] * shift - r * 0.3 - hopLift(fx, slot) - hovering;
  const hurt = fx.hurtLeft[slot] > 0 || monster.staggered;
  const step = monster.charging ? 1 : Math.floor((fx.frame + slot * 5) / STEP_FRAMES[kind]) % WALK_STEPS;
  const sprite = hurt ? set.hit[damage][facing] : set.walk[damage][facing][step];
  if (monster.dashing && !hurt) {
    for (let i = AFTERIMAGE_ALPHAS.length; i > 0; i--) {
      ctx.globalAlpha = AFTERIMAGE_ALPHAS[i - 1];
      drawSprite(ctx, sprite, x - monster.dirX * AFTERIMAGE_GAP * i, y - monster.dirY * AFTERIMAGE_GAP * i);
    }
    ctx.globalAlpha = 1;
  }
  drawSprite(ctx, sprite, x, y);
  if (fx.whiteLeft[slot] > 0) {
    ctx.globalAlpha = 0.35 + 0.6 * (fx.whiteLeft[slot] / WHITE_FRAMES);
    drawSprite(ctx, set.white[damage][facing], x, y);
    ctx.globalAlpha = 1;
  }
  if (fx.barLeft[slot] > 0) {
    const width = r * 2;
    const top = y - r * 1.5 - 5;
    const ratio = Math.max(0, monster.hp / monster.maxHp);
    ctx.fillStyle = '#15121f';
    ctx.fillRect(x - r - 1.2, top - 1.2, width + 2.4, 5.4);
    ctx.fillStyle = ratio > 0.34 ? '#8dff7a' : '#ff6a5c';
    ctx.fillRect(x - r, top, width * ratio, 3);
  }
}

export function drawMonsters(ctx, fx, monsters, flying) {
  const order = fx.drawOrder;
  let count = 0;
  for (let slot = 0; slot < monsters.length; slot++) {
    const monster = monsters[slot];
    if (!monster.alive || monster.flying !== flying) continue;
    let at = count++;
    while (at > 0 && monsters[order[at - 1]].y > monster.y) {
      order[at] = order[at - 1];
      at--;
    }
    order[at] = slot;
  }
  for (let i = 0; i < count; i++) drawMonster(ctx, fx, monsters[order[i]], order[i]);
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

function drawBossFall(ctx, fx) {
  const { boss } = fx;
  const set = fx.sprites.monsters[boss.kind];
  const damage = set.dead.length - 1;
  const t = boss.age / BOSS_FINALE;
  const x = boss.x + Math.sin(boss.age * 2.4) * (1.5 + t * 3);
  const y = boss.y - MONSTER_LOOKS[boss.kind].r * 0.3;
  const size = 1 + t * t * 0.18;
  drawSprite(ctx, set.dead[damage], x, y, size);
  ctx.globalAlpha = t * t * 0.85;
  drawSprite(ctx, set.white[damage][2], x, y, size);
  ctx.globalAlpha = 1;
}

export function drawFxAir(ctx, fx) {
  const { sprites } = fx;
  if (fx.boss.active) drawBossFall(ctx, fx);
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
    const { dead } = sprites.monsters[corpse.kind];
    drawTurnedSprite(ctx, dead[dead.length - 1], corpse.x, corpse.y - corpse.lift, corpse.angle, 1 + corpse.lift * 0.006);
  }
  for (let i = 0; i < fx.coinCount; i++) {
    const coin = fx.coins[i];
    drawSprite(ctx, sprites.coins[Math.floor((fx.frame + coin.phase) / 4) % sprites.coins.length], coin.x, coin.y - coin.lift);
  }
}

// 揺れをかけずに、いちばん上に描く分
export function drawFxScreen(ctx, fx) {
  const { field, banner } = fx;
  if (banner.left > 0) {
    const age = BANNER_FRAMES - banner.left;
    const enter = Math.min(1, age / 7);
    const leave = Math.min(1, banner.left / 9);
    const y = field.h / 3;
    const half = 27 * enter * leave;
    ctx.globalAlpha = 0.84;
    ctx.fillStyle = banner.boss ? '#a3142f' : '#221a3f';
    ctx.fillRect(0, y - half, field.w, half * 2);
    ctx.globalAlpha = 1;
    ctx.fillStyle = banner.boss ? '#ffb13d' : '#7fd0ff';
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
