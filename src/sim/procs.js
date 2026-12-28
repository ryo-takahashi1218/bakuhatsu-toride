// 節が足す爆発・残り火・雪。敵を押さず、ほかの節も起こさない（誘爆だけは起きる）
import { AIM_MIN_Y, FORT, LIMITS, TICKS_PER_SECOND } from './data.js';
import { ROUTES, blast, chill, dragDown, hurt, leadOf, place } from './combat.js';
import { burstShrapnel } from './towers.js';
import { burnTrail, drop, pushBack, shardRain, stormCloud } from './triggers.js';

const HEAT_TICKS = 5 * TICKS_PER_SECOND;
const BLASTS_PER_TICK = 12;
const MERGE_TICKS = 6;
const MERGE_MOST = 4;
const EMBER_GAP_TICKS = 30;
const SNOW_SLOW = 0.4;
const SNOW_RADIUS = 36;
const SNOW_TICKS = 12;
const BURST_HITS = 15;
const BURST_RADIUS = 22;
const SHATTER_RADIUS = 28;
const ICE_RADIUS = 28;
const SPREAD_TICKS = 72;
const CB_SNOW_TICKS = 60;
const GUN_GAP_TICKS = 6 * TICKS_PER_SECOND;
const GUN_FLIGHT_TICKS = 40;
const GUN_RADIUS = 60;
const HOP_TICKS = 14;
const MINE_HOP = 34;
const BOUNCE = 50;
const SMALL_METEOR = { r: 40, share: 0.2, spread: 120, gap: 7 };
const RING = { every: 3, count: 6, r: 26 };
const CRIT_RADIUS = 26;
const CHAIN_FIRE_CHANCE = 0.2;
const ICICLE = { every: 4, r: 20, share: 0.6, ticks: 24, spread: 30 };
const SPARK_RADIUS = 34;
const BALL = { every: 4, ticks: 180, gap: 30, targets: 8, reach: 70 };
const STORM_REACH = 90;
const QUAKE_RADIUS = 90;
const SHARD = { count: 5, r: 16 };
const TRIPLE = { every: 4, count: 3, step: 42 };
const ICE_SHELL = { r: 80, slow: 0.5 };
const SHOCK = { count: 12, r: 24, from: 60, step: 45, gap: 6 };
const AURA = { r: 80, every: 12 };
const FORK_TARGETS = LIMITS.forkPoints - 1;
const FORK_RANGE = 70;

export const createProcs = () => ({
  queue: Array.from({ length: LIMITS.procs }, () => ({ alive: false, tick: 0, x: 0, y: 0, r: 0, damage: 0, most: 0, kind: '', slot: -1, id: 0 })),
  embers: Array.from({ length: LIMITS.embers }, () => ({ alive: false, x: 0, y: 0, r: 0, left: 0, damage: 0, kind: '' })),
  snows: Array.from({ length: LIMITS.snows }, () => ({ alive: false, x: 0, y: 0, r: 0, left: 0 })),
  balls: Array.from({ length: LIMITS.balls }, () => ({ alive: false, x: 0, y: 0, left: 0, damage: 0, storm: false })),
  nextBall: 0,
  nextEmber: 0,
  nextSnow: 0,
  hits: 0,
  landed: 0,
  // カチコチ波の二度目の波が来る tick
  secondWave: Infinity,
});

// 空きが無いときは、もう積んである同じ種類の威力へ足す
export function addBlast(run, delay, x, y, r, damage, kind, slot = -1, id = 0) {
  const { queue } = run.procs;
  let same = null;
  for (const item of queue) {
    if (!item.alive) {
      Object.assign(item, { alive: true, tick: run.tick + delay, x, y, r, damage, most: damage, kind, slot, id });
      return;
    }
    if (item.kind === kind) same = item;
  }
  if (same) same.damage += damage;
}

// 少しの間に起きる同じ種類は 1 つにまとめる。大勢に当たる攻撃から、爆発があふれないように
export function addOne(run, x, y, r, damage, kind) {
  const same = run.procs.queue.find((item) => item.alive && item.kind === kind);
  if (same) {
    // 固まった群れでは、当たった数だけ足すと、数の 2 乗で強くなってしまう
    same.most = Math.max(same.most, damage);
    same.damage = Math.min(same.damage + damage, same.most * MERGE_MOST);
  } else addBlast(run, MERGE_TICKS, x, y, r, damage, kind);
}

export function onCrit(run, m, damage) {
  if (run.effects.critBlast > 0) addOne(run, m.x, m.y, CRIT_RADIUS, damage * run.effects.critBlast, 'crit');
}

function ringBlasts(run, x, y, reach, { count, r }, damage, kind) {
  for (let i = 0; i < count; i++) {
    const angle = (i * Math.PI * 2) / count;
    addBlast(run, 2 + i, x + Math.cos(angle) * reach, y + Math.sin(angle) * reach, r, damage, kind);
  }
}

export function ringOfFire(run, x, y, r, damage) {
  if (run.effects.fireRing === 0 || ++run.procs.landed % RING.every !== 0) return;
  ringBlasts(run, x, y, r, RING, damage * run.effects.fireRing, 'ring');
}

export function scatterShards(run, x, y, r, damage) {
  if (run.effects.shards > 0) ringBlasts(run, x, y, r, SHARD, damage * run.effects.shards, 'ring');
}

export function endBolt(run, x, y, damage) {
  if (run.effects.endSpark > 0) addBlast(run, 1, x, y, SPARK_RADIUS, damage * run.effects.endSpark, 'spark');
}

export function floatBall(run, x, y, damage, shots) {
  if (run.effects.ball === 0 || shots % BALL.every !== 0) return;
  const { procs } = run;
  const slot = procs.balls[procs.nextBall];
  procs.nextBall = (procs.nextBall + 1) % procs.balls.length;
  Object.assign(slot, { alive: true, x, y, left: BALL.ticks, damage: damage * run.effects.ball, storm: false });
}

export function floatStorm(run, x, y, damage) {
  const { procs } = run;
  const slot = procs.balls[procs.nextBall];
  procs.nextBall = (procs.nextBall + 1) % procs.balls.length;
  Object.assign(slot, { alive: true, x, y, left: BALL.ticks, damage, storm: true });
}

// 着弾点の前後の道へ、追加の玉を落とす
export function tripleShell(run, pad, x, y, progress, flight, r, damage, shots) {
  if (run.effects.triple === 0 || shots % TRIPLE.every !== 0) return;
  for (let i = 1; i <= TRIPLE.count; i++) {
    const { x: tx, y: ty } = onRoad(run, progress + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * TRIPLE.step);
    const ticks = flight + i * 5;
    addBlast(run, ticks, tx, ty, r, damage * run.effects.triple, 'triple');
    run.events.push({ type: 'lob', pad, x, y, tx, ty, ticks });
  }
}

// 爆弾・隕石・ミサイル・誘爆・地雷・玉が落ちた所
export function onLand(run, kind, x, y, damage) {
  if (kind === 'mortar') {
    if (run.effects.iceShell > 0) {
      for (const m of run.monsters) {
        if (m.alive && (m.x - x) ** 2 + (m.y - y) ** 2 <= ICE_SHELL.r ** 2) chill(m, ICE_SHELL.slow, Math.round(run.effects.iceShell * TICKS_PER_SECOND));
      }
      run.events.push({ type: 'chillRing', x, y, r: ICE_SHELL.r });
    }
    burstShrapnel(run, x, y);
    if (run.ended) return;
    pushBack(run, x, y, QUAKE_RADIUS, run.effects.quake);
    shardRain(run, x, y, damage);
    stormCloud(run, x, y, damage);
  }
  if (kind === 'meteor') {
    burnTrail(run, x, y, damage);
    if (run.effects.meteorRate > 0) run.heatUntil = run.tick + HEAT_TICKS;
  }
  if (kind === 'meteor' && run.effects.shockRing > 0) {
    for (let i = 0; i < SHOCK.count; i++) {
      const angle = (i * Math.PI * 2) / SHOCK.count;
      const step = i % 3;
      const reach = SHOCK.from + step * SHOCK.step;
      addBlast(run, 2 + step * SHOCK.gap, x + Math.cos(angle) * reach, y + Math.sin(angle) * reach, SHOCK.r, damage * run.effects.shockRing, 'ring');
    }
  }
  const ember = run.effects.embers[kind];
  if (!ember || ember.share === 0 || run.ended) return;
  const { procs } = run;
  const slot = procs.embers[procs.nextEmber];
  // 数の多い誘爆の火で、ほかの火を消さない
  if (kind === 'chain' && (slot.alive || run.nodeRng() >= CHAIN_FIRE_CHANCE)) return;
  procs.nextEmber = (procs.nextEmber + 1) % procs.embers.length;
  Object.assign(slot, { alive: true, x, y, r: ember.r, left: ember.seconds * TICKS_PER_SECOND, damage: (damage * ember.share * EMBER_GAP_TICKS) / TICKS_PER_SECOND, kind });
}

export function onFrostFire(run, x, y, damage, shots) {
  if (run.effects.icicles > 0 && shots % ICICLE.every === 0) {
    for (let i = 0; i < run.effects.icicles; i++) {
      const angle = run.nodeRng() * Math.PI * 2;
      const px = x + Math.cos(angle) * ICICLE.spread * run.nodeRng();
      const py = y + Math.sin(angle) * ICICLE.spread * run.nodeRng();
      const ticks = ICICLE.ticks + i * 4;
      drop(run, 'icicle', px, py, ticks, ICICLE.r, damage * ICICLE.share);
    }
  }
  if (run.effects.snowSeconds === 0) return;
  const { procs } = run;
  const slot = procs.snows[procs.nextSnow];
  procs.nextSnow = (procs.nextSnow + 1) % procs.snows.length;
  Object.assign(slot, { alive: true, x, y, r: SNOW_RADIUS, left: Math.round(run.effects.snowSeconds * TICKS_PER_SECOND) });
}

export function onScatterHit(run, m, damage) {
  const { burst, snowChance } = run.effects;
  if (snowChance > 0 && m.alive && run.nodeRng() < snowChance) chill(m, SNOW_SLOW, CB_SNOW_TICKS);
  if (burst > 0 && ++run.procs.hits >= BURST_HITS) {
    run.procs.hits = 0;
    addOne(run, m.x, m.y, BURST_RADIUS, damage * burst, 'burst');
  }
}

export function onBoltHit(run, m, damage) {
  if (run.effects.iceShare === 0 || !(m.slow > 0) || m.iced === m.id) return;
  m.iced = m.id;
  addBlast(run, 2, m.x, m.y, ICE_RADIUS, damage * run.effects.iceShare, 'ice');
}

export function forkBolt(run, pad, first, damage, taken, targets = FORK_TARGETS, reach = FORK_RANGE) {
  const fork = run.forks[pad];
  fork.points[0].x = first.x;
  fork.points[0].y = first.y;
  fork.count = 1;
  let from = first;
  for (let jump = 0; jump < targets && !run.ended; jump++) {
    let next = -1;
    let best = reach * reach;
    for (let slot = 0; slot < run.monsters.length; slot++) {
      const m = run.monsters[slot];
      if (!m.alive || m.y < AIM_MIN_Y) continue;
      const gap = (m.x - from.x) ** 2 + (m.y - from.y) ** 2;
      if (gap <= best && !taken.includes(slot)) {
        best = gap;
        next = slot;
      }
    }
    if (next < 0) break;
    taken.push(next);
    const m = run.monsters[next];
    const point = fork.points[fork.count++];
    const distance = Math.hypot(m.x - from.x, m.y - from.y) || 1;
    const dx = (m.x - from.x) / distance;
    const dy = (m.y - from.y) / distance;
    point.x = m.x;
    point.y = m.y;
    from = point;
    hurt(run, next, damage, dx, dy, false, false, 'fork');
  }
  if (fork.count > 1) run.events.push({ type: 'zap', pad, points: fork.points, count: fork.count, fork: true });
}

const onRoad = (run, progress) => {
  const { lead } = run;
  const route = ROUTES[run.stageIndex];
  lead.lane = 0;
  lead.progress = Math.max(0, Math.min(route.total, progress));
  place(route, lead);
  return lead;
};

// 道の先へはねて、もう一度爆発する
function hop(run, progress, reach, r, damage, kind) {
  const { x, y } = onRoad(run, progress);
  const to = onRoad(run, progress + reach);
  addBlast(run, HOP_TICKS, to.x, to.y, r, damage, 'hop');
  run.events.push({ type: 'hop', kind, x, y, tx: to.x, ty: to.y, ticks: HOP_TICKS });
}

export function hopMine(run, progress, r, damage) {
  if (run.effects.mineHop > 0) hop(run, progress, MINE_HOP, r, damage * run.effects.mineHop, 'mine');
}

export function bounceShell(run, progress, r, damage) {
  if (run.effects.bounce > 0) hop(run, progress, BOUNCE, r, damage * run.effects.bounce, 'shell');
}

export function followMeteor(run, x, y, ticks, damage) {
  const { smallMeteors, of } = run.effects;
  for (let i = 0; i < smallMeteors; i++) {
    const angle = run.nodeRng() * Math.PI * 2;
    const far = SMALL_METEOR.spread * Math.sqrt(run.nodeRng());
    const px = Math.max(0, Math.min(360, x + Math.cos(angle) * far));
    const py = Math.max(AIM_MIN_Y, Math.min(FORT.y, y + Math.sin(angle) * far));
    const delay = ticks + (i + 1) * SMALL_METEOR.gap;
    addBlast(run, delay, px, py, SMALL_METEOR.r * of.meteor.radius, damage * SMALL_METEOR.share, 'small');
    run.events.push({ type: 'meteorDrop', x: px, y: py, ticks: delay, small: true });
  }
}

// 倒れた敵が残すもの。origin が足した爆発のときは呼ばない
export function onKill(run, m, damage) {
  const { shatter, spreadRadius } = run.effects;
  if (shatter > 0 && m.freezeTicks > 0) addBlast(run, 3, m.x, m.y, SHATTER_RADIUS, damage * shatter, 'ice');
  if (spreadRadius > 0 && m.slow > 0) {
    for (const other of run.monsters) {
      if (other.alive && (other.x - m.x) ** 2 + (other.y - m.y) ** 2 <= spreadRadius * spreadRadius) chill(other, SNOW_SLOW, SPREAD_TICKS);
    }
  }
}

function fireFortGun(run) {
  if (run.effects.gunDamage === 0 || run.tick % GUN_GAP_TICKS !== 0) return;
  let front = null;
  for (const m of run.monsters) if (m.alive && m.y >= AIM_MIN_Y && (!front || m.progress > front.progress)) front = m;
  if (!front) return;
  const { x, y } = leadOf(run, front, GUN_FLIGHT_TICKS, TICKS_PER_SECOND);
  addBlast(run, GUN_FLIGHT_TICKS, x, y, GUN_RADIUS * run.effects.blastScale, run.effects.gunDamage, 'shell');
  run.events.push({ type: 'fortShot', x: FORT.x, y: FORT.y, tx: x, ty: y, ticks: GUN_FLIGHT_TICKS });
}

// コオリ砲のそばは、いつも少し遅い
function chillNear(run) {
  if (run.effects.aura === 0 || run.tick % AURA.every !== 0) return;
  for (let pad = 0; pad < run.towers.length; pad++) {
    if (run.towers[pad]?.type !== 'frost') continue;
    const { x, y } = run.stage.pads[pad];
    for (const m of run.monsters) if (m.alive && (m.x - x) ** 2 + (m.y - y) ** 2 <= AURA.r ** 2) dragDown(m, run.effects.aura, AURA.every + 2);
  }
}

export function stopAll(run, seconds) {
  const ticks = Math.round(seconds * TICKS_PER_SECOND);
  for (const m of run.monsters) {
    if (!m.alive) continue;
    m.freezeTicks = Math.max(m.freezeTicks, ticks);
    m.cold = true;
  }
}

function strikeBalls(run) {
  for (const ball of run.procs.balls) {
    if (!ball.alive) continue;
    ball.left -= 1;
    if (ball.left <= 0) ball.alive = false;
    if (ball.left % BALL.gap !== 0) continue;
    let struck = 0;
    for (let slot = 0; slot < run.monsters.length && struck < BALL.targets && !run.ended; slot++) {
      const m = run.monsters[slot];
      if (!m.alive || (m.x - ball.x) ** 2 + (m.y - ball.y) ** 2 > (ball.storm ? STORM_REACH : BALL.reach) ** 2) continue;
      hurt(run, slot, ball.damage, 0, -1, false, false, 'ball');
      struck += 1;
    }
  }
}

export function updateProcs(run) {
  const { queue, embers, snows } = run.procs;
  fireFortGun(run);
  chillNear(run);
  strikeBalls(run);
  if (run.tick >= run.procs.secondWave) {
    run.procs.secondWave = Infinity;
    stopAll(run, run.effects.secondFreeze);
    run.events.push({ type: 'coldWave', x: FORT.x, y: FORT.y });
  }
  let blasts = 0;
  for (let i = 0; i < queue.length && !run.ended && blasts < BLASTS_PER_TICK; i++) {
    const item = queue[i];
    if (!item.alive || item.tick > run.tick) continue;
    item.alive = false;
    blasts += 1;
    const holder = run.monsters[item.slot];
    if (holder?.alive && holder.id === item.id) {
      item.x = holder.x;
      item.y = holder.y;
    }
    blast(run, item.x, item.y, item.r, item.damage, item.kind);
  }
  for (let i = 0; i < embers.length && !run.ended; i++) {
    const ember = embers[i];
    if (!ember.alive) continue;
    ember.left -= 1;
    if (ember.left <= 0) ember.alive = false;
    if (ember.left % EMBER_GAP_TICKS !== 0) continue;
    for (let slot = 0; slot < run.monsters.length && !run.ended; slot++) {
      const m = run.monsters[slot];
      const dx = m.x - ember.x;
      const dy = m.y - ember.y;
      if (!m.alive || dx * dx + dy * dy > ember.r * ember.r) continue;
      hurt(run, slot, ember.damage, 0, -1, false, false, 'ember');
    }
  }
  for (const snow of snows) {
    if (!snow.alive) continue;
    snow.left -= 1;
    if (snow.left <= 0) snow.alive = false;
    if (snow.left % SNOW_TICKS !== 0) continue;
    for (const m of run.monsters) {
      if (m.alive && (m.x - snow.x) ** 2 + (m.y - snow.y) ** 2 <= snow.r * snow.r) chill(m, SNOW_SLOW, SNOW_TICKS + 2);
    }
  }
}
