// 節のうち、倒した数・ウェーブ・砦に着かれたとき・決まった秒ごとに起きるもの
import { AIM_MIN_Y, FORT, SKILLS, TICKS_PER_SECOND, TOWERS } from './data.js';
import { ROUTES, blast, chill, dragDown, densest, fill, hurt, place } from './combat.js';
import { skillScaleOf } from './endless.js';
import { addBlast, addOne, floatStorm } from './procs.js';
import { flyTo, fireLine, frontOf, nearest } from './towers.js';

// 1 体が押し引きされる距離の合計。これを超えると動かないので、敵は必ず進む
const SHOVE_TOTAL = 120;
const CHAIN_SHOW = { every: 10, r: 80, ticks: 24 };
const ECHO_KILLS = 120;
const GOLD_KILLS = 50;
const REVENGE = { r: 110, rest: TICKS_PER_SECOND };
const MUD = { r: 150, every: 12 };
const SAVE = { r: 160, rest: 12 * TICKS_PER_SECOND };
const SPLIT_SHOT = { reach: 60, perTick: 2 };
const ORB = { r: 22, speed: 4, far: 300, slow: 0.5, ticks: 60 };
const NET = { reach: 180, width: 24, every: TICKS_PER_SECOND };
const THUNDER = { every: 5 * TICKS_PER_SECOND, r: 38, ticks: 14 };
const GIFT = { r: 55, share: 0.5, ticks: 40, gap: 8 };
const FINALE = { within: 12 * TICKS_PER_SECOND, r: 60, damage: 400, ticks: 26, gap: 5 };
const SPIKE = { r: 26, damage: 150, ticks: 14, gap: 3 };
const SHARDS = { count: 6, r: 20, spread: 80, ticks: 16, gap: 3 };
const TRAIL = { count: 6, r: 40, stepX: 24, stepY: -33 };
const BURST_THAW = { r: 36, pending: 10 };

export const createTriggers = () => ({
  chains: 0, echoed: 0, gold: 0, revengeAt: 0, saveAt: 0, stood: false, splitTick: -1, splits: 0,
  rain: 0, gifts: 0, meteors: 0, laid: 0, sticks: 0, pulls: 0, used: {},
  orbs: Array.from({ length: 6 }, () => ({ alive: false, id: 0, progress: 0, left: 0, damage: 0, x: 0, y: 0 })),
  nextOrb: 0,
  orbId: 0,
});

export function drop(run, kind, x, y, ticks, r, damage) {
  addBlast(run, ticks, x, y, r, damage, kind);
  run.events.push({ type: 'drop', kind, x, y, ticks });
}

const within = (m, x, y, r) => m.alive && (m.x - x) ** 2 + (m.y - y) ** 2 <= r * r;

function shove(run, m, distance) {
  if (run.rush > 0) return;
  const allowed = Math.min(Math.abs(distance), SHOVE_TOTAL - m.shoved);
  if (allowed <= 0) return;
  m.shoved += allowed;
  m.progress = Math.max(0, m.progress + Math.sign(distance) * allowed);
  place(ROUTES[run.stageIndex], m);
}

// 道に沿って、(x, y) へ集める
export function pullTo(run, x, y, r, distance) {
  if (distance === 0) return;
  for (const m of run.monsters) {
    if (!within(m, x, y, r)) continue;
    const along = (x - m.x) * m.dirX + (y - m.y) * m.dirY;
    shove(run, m, Math.sign(along) * Math.min(Math.abs(along), distance));
  }
}
export function pushBack(run, x, y, r, distance) {
  if (distance === 0) return;
  for (const m of run.monsters) if (within(m, x, y, r)) shove(run, m, -distance);
}

export function onChain(run, x, y, damage) {
  const { triggers, effects } = run;
  if (effects.chainShow > 0 && ++triggers.chains % CHAIN_SHOW.every === 0) drop(run, 'firework', x, y, CHAIN_SHOW.ticks, CHAIN_SHOW.r, damage * effects.chainShow);
  if (effects.chainRocket > 0 && run.nodeRng() < effects.chainRocket) flyTo(run, frontOf(run), x, y, 1, 1, 0.5);
}

// 足した爆発で倒したときも数える。origin は攻撃の種類、extra は余った威力、dx・dy は攻撃の向き
export function onFell(run, m, origin, added, extra, dx, dy) {
  const { triggers, effects } = run;
  if (effects.echo > 0 && run.killed - triggers.echoed >= ECHO_KILLS - effects.echo) {
    triggers.echoed = run.killed;
    for (const tower of run.towers) if (tower) tower.cooldown = 0;
  }
  if (effects.goldCoins > 0 && ++triggers.gold % GOLD_KILLS === 0) giveCoins(run, m.x, m.y, effects.goldCoins);
  if (added) return;
  if (effects.overkill > 0 && extra > 0) addOne(run, m.x, m.y, 30, extra * effects.overkill, 'over');
  if (origin === 'missile' && effects.chase > 0 && run.nodeRng() < effects.chase) flyTo(run, frontOf(run), m.x, m.y, 1, 1, 0.5);
  if (origin === 'scatter' && effects.splitShot > 0) {
    if (triggers.splitTick !== run.tick) triggers.splits = 0;
    triggers.splitTick = run.tick;
    if (triggers.splits++ >= SPLIT_SHOT.perTick) return;
    const damage = TOWERS.scatter.levels[0].damage * effects.of.scatter.damage * effects.splitShot;
    for (const side of [-1, 1]) {
      const sx = -dy * side;
      const sy = dx * side;
      run.events.push({ type: 'shot', pad: -1, x: m.x, y: m.y, tx: m.x + sx * SPLIT_SHOT.reach, ty: m.y + sy * SPLIT_SHOT.reach, from: true });
      fireLine(run, m.x, m.y, sx, sy, SPLIT_SHOT.reach, damage, 'ric');
      if (run.ended) return;
    }
  }
}

export function giveCoins(run, x, y, amount) {
  run.coins += amount;
  run.coinsEarned += amount;
  run.events.push({ type: 'coin', x, y, amount });
}

// 砦の HP が 0 になったとき、立ち直れたら true
export function standUp(run) {
  if (run.effects.standShare === 0 || run.triggers.stood) return false;
  run.triggers.stood = true;
  run.fort.hp = Math.round(run.fort.maxHp * run.effects.standShare);
  run.events.push({ type: 'stand', x: FORT.x, y: FORT.y });
  return true;
}

export function onLeak(run) {
  const { triggers, effects } = run;
  if (effects.revenge > 0 && run.tick >= triggers.revengeAt) {
    triggers.revengeAt = run.tick + REVENGE.rest;
    addBlast(run, 1, FORT.x, FORT.y - 20, REVENGE.r, effects.revenge, 'shell');
  }
  if (effects.saveSeconds > 0 && run.tick >= triggers.saveAt) {
    triggers.saveAt = run.tick + SAVE.rest;
    const ticks = Math.round(effects.saveSeconds * TICKS_PER_SECOND);
    for (const m of run.monsters) if (within(m, FORT.x, FORT.y, SAVE.r)) m.freezeTicks = Math.max(m.freezeTicks, ticks);
    run.events.push({ type: 'chillRing', x: FORT.x, y: FORT.y, r: SAVE.r });
  }
}

export function onWaveStart(run) {
  const { triggers, effects } = run;
  const count = (type) => run.towers.filter((tower) => tower?.type === type).length;
  triggers.rain = effects.rain * count('missile');
  triggers.gifts = count('mortar') > 0 ? effects.gifts : 0;
}

// 動けるようになったとき。cold は、カチコチ波で止まっていたとき
export function onThaw(run, m, cold) {
  if (cold) {
    if (run.effects.thawSeconds > 0) dragDown(m, 0.4, Math.round(run.effects.thawSeconds * TICKS_PER_SECOND));
    if (run.effects.glacier > 0) shove(run, m, -run.effects.glacier);
  }
  if (run.effects.thawBurst === 0) return;
  let pending = 0;
  for (const item of run.procs.queue) if (item.alive && item.kind === 'ice') pending += 1;
  if (pending >= BURST_THAW.pending) return;
  addBlast(run, 1, m.x, m.y, BURST_THAW.r, TOWERS.frost.levels[0].damage * run.effects.of.frost.damage * run.effects.thawBurst, 'ice');
}

export function rollOrb(run, progress, damage) {
  const { triggers } = run;
  const orb = triggers.orbs[triggers.nextOrb];
  triggers.nextOrb = (triggers.nextOrb + 1) % triggers.orbs.length;
  Object.assign(orb, { alive: true, id: ++triggers.orbId, progress, left: ORB.far, damage });
}

function moveOrbs(run) {
  for (const orb of run.triggers.orbs) {
    if (!orb.alive) continue;
    orb.progress -= ORB.speed;
    orb.left -= ORB.speed;
    if (orb.left <= 0 || orb.progress <= 0) {
      orb.alive = false;
      continue;
    }
    const { lead } = run;
    lead.lane = 0;
    lead.progress = orb.progress;
    place(ROUTES[run.stageIndex], lead);
    orb.x = lead.x;
    orb.y = lead.y;
    for (let slot = 0; slot < run.monsters.length && !run.ended; slot++) {
      const m = run.monsters[slot];
      if (m.orb >= orb.id || !within(m, orb.x, orb.y, ORB.r)) continue;
      m.orb = orb.id;
      chill(m, ORB.slow, ORB.ticks);
      hurt(run, slot, orb.damage, 0, -1, false, false, 'orb');
    }
  }
}

// 近い 2 つのイナズマ塔の組
export function wiresOf(run) {
  const pads = [];
  run.towers.forEach((tower, pad) => {
    if (tower?.type === 'bolt') pads.push(run.stage.pads[pad]);
  });
  return pads.flatMap((a, i) => pads.slice(i + 1).filter((b) => Math.hypot(a.x - b.x, a.y - b.y) <= NET.reach).map((b) => [a, b]));
}

function strikeWires(run) {
  if (run.effects.net === 0 || run.tick % NET.every !== 0) return;
  const damage = TOWERS.bolt.levels[0].damage * run.effects.of.bolt.damage * run.effects.net;
  for (const [a, b] of wiresOf(run)) {
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const dx = (b.x - a.x) / length;
    const dy = (b.y - a.y) / length;
    for (let slot = 0; slot < run.monsters.length && !run.ended; slot++) {
      const m = run.monsters[slot];
      if (!m.alive) continue;
      const along = (m.x - a.x) * dx + (m.y - a.y) * dy;
      if (along < 0 || along > length || Math.abs((m.x - a.x) * dy - (m.y - a.y) * dx) > m.r + NET.width) continue;
      hurt(run, slot, damage, 0, -1, false, false, 'wire');
    }
  }
}

function seen(run) {
  const { targets } = run;
  targets.length = 0;
  for (let slot = 0; slot < run.monsters.length; slot++) if (run.monsters[slot].alive && run.monsters[slot].y >= AIM_MIN_Y) targets.push(slot);
  return targets;
}

function thunder(run) {
  if (run.effects.thunder === 0 || run.tick % THUNDER.every !== 0 || !run.towers.some((tower) => tower?.type === 'bolt')) return;
  const targets = seen(run);
  if (targets.length === 0) return;
  const m = run.monsters[densest(run, THUNDER.r, targets)];
  drop(run, 'thunder', m.x, m.y, THUNDER.ticks, THUNDER.r, TOWERS.bolt.levels[0].damage * run.effects.of.bolt.damage * run.effects.thunder);
}

// ウェーブの始まりに撃つ分は、敵が見えてから出す
function openWave(run) {
  const { triggers } = run;
  if (triggers.rain === 0 && triggers.gifts === 0) return;
  const targets = seen(run);
  if (targets.length === 0) return;
  let shot = 0;
  run.towers.forEach((tower, pad) => {
    if (tower?.type !== 'missile') return;
    const { x, y } = run.stage.pads[pad];
    for (let i = 0; i < run.effects.rain && triggers.rain > 0; i++, triggers.rain--) flyTo(run, targets[shot++ % targets.length], x, y, tower.level, tower.boost, 1);
  });
  triggers.rain = 0;
  const { damage } = TOWERS.mortar.levels[0];
  const m = triggers.gifts > 0 ? run.monsters[densest(run, GIFT.r, targets)] : null;
  for (let i = 0; i < triggers.gifts; i++) {
    const ticks = GIFT.ticks + i * GIFT.gap;
    addBlast(run, ticks, m.x, m.y, GIFT.r * run.effects.of.mortar.radius, damage * run.effects.of.mortar.damage * GIFT.share, 'triple');
    run.events.push({ type: 'fortShot', x: FORT.x, y: FORT.y, tx: m.x, ty: m.y, ticks });
  }
  triggers.gifts = 0;
}

export function shardRain(run, x, y, damage) {
  if (run.effects.shardRain === 0) return;
  for (let i = 0; i < SHARDS.count; i++) {
    const angle = run.nodeRng() * Math.PI * 2;
    const far = SHARDS.spread * Math.sqrt(run.nodeRng());
    drop(run, 'shard', x + Math.cos(angle) * far, y + Math.sin(angle) * far, SHARDS.ticks + i * SHARDS.gap, SHARDS.r, damage * run.effects.shardRain);
  }
}

export function burnTrail(run, x, y, damage) {
  if (run.effects.trail === 0) return;
  for (let i = 1; i <= TRAIL.count; i++) addBlast(run, i * 2, x + TRAIL.stepX * i, y + TRAIL.stepY * i, TRAIL.r, damage * run.effects.trail, 'ring');
}

export const stormCloud = (run, x, y, damage) => {
  if (run.effects.storm > 0) floatStorm(run, x, y, damage * run.effects.storm);
};

export function growSpikes(run) {
  const targets = seen(run);
  for (let i = 0; i < run.effects.spikes && targets.length > 0; i++) {
    const m = run.monsters[targets[Math.floor(run.nodeRng() * targets.length)]];
    drop(run, 'spike', m.x, m.y, SPIKE.ticks + i * SPIKE.gap, SPIKE.r, SPIKE.damage * run.effects.damageScale * skillScaleOf(run));
  }
}

// 3 種のスキルを続けて使うと、花火があがる
export function noteSkill(run, id) {
  const { used } = run.triggers;
  used[id] = run.tick;
  if (run.effects.finale === 0) return;
  if (!Object.keys(SKILLS).every((skill) => run.tick - (used[skill] ?? -Infinity) <= FINALE.within)) return;
  run.triggers.used = {};
  const targets = seen(run);
  for (let i = 0; i < run.effects.finale; i++) {
    const m = targets.length > 0 ? run.monsters[targets[Math.floor(run.nodeRng() * targets.length)]] : FORT;
    drop(run, 'firework', m.x, m.y, FINALE.ticks + i * FINALE.gap, FINALE.r, FINALE.damage * run.effects.damageScale * skillScaleOf(run));
  }
}

export function chargeAll(run, amount) {
  if (amount > 0) for (const skill of run.skills) fill(skill, amount * run.stage.worth);
}

export function updateTriggers(run) {
  if (run.effects.mud > 0 && run.tick % MUD.every === 0) {
    for (const m of run.monsters) if (within(m, FORT.x, FORT.y, MUD.r)) dragDown(m, run.effects.mud, MUD.every + 2);
  }
  openWave(run);
  thunder(run);
  strikeWires(run);
  if (!run.ended) moveOrbs(run);
}

// 踏んだ敵にくっついて、少しあとに爆発する
export function stickMine(run, x, y, r, damage) {
  const slot = nearest(run, x, y, r);
  if (slot < 0) {
    blast(run, x, y, r, damage, 'stick');
    return;
  }
  addBlast(run, TICKS_PER_SECOND, x, y, r, damage, 'stick', slot, run.monsters[slot].id);
}
