import {
  AIM_MIN_Y,
  BUILD_COST_STEP,
  FIELD,
  FORT,
  LIMITS,
  MIN_CORES,
  MONSTERS,
  STAGES,
  TICKS_PER_SECOND,
  TOWERS,
  WAVE_CLEAR_DELAY_SEC,
  WAVE_FIRST_SEC,
  WAVE_INTERVAL_SEC,
} from './data.js';
import { researchEffects } from './research.js';
import { createRng } from './rng.js';

const ROUTES = STAGES.map(({ path }) => {
  const lengths = path.slice(1).map((to, i) => Math.hypot(to.x - path[i].x, to.y - path[i].y));
  return { path, lengths, total: lengths.reduce((sum, length) => sum + length, 0) };
});
// 縦横の両方の区間で横にずれて見えるように、x と y に同じ量を足す
const LANE_SPREAD = 7;
const FLY_SPAWN_MARGIN_X = 40;
const FLY_SPAWN_Y = -20;
const CHILD_SPACING = 12;
const KNOCK_DISTANCE = 14;
const KNOCK_TICKS = 8;
const MISSILE_START_SPEED = 3;
const MISSILE_ACCEL = 0.12;
const MISSILE_MAX_SPEED = 6.5;
const MISSILE_SPREAD_ANGLE = 0.7;
const MISSILE_MAX_FAN = 2.1;
const CHAIN_DELAY_TICKS = 6;
// 誘爆の乱数を分けて、モンスターの出方が研究で変わらないようにする
const CHAIN_SEED_SALT = 0x5bd1e995;
// 旋回の効きを時間とともに 1 まで上げ、目標の周りを回り続けないようにする
const MISSILE_TURN_START = 0.06;
const MISSILE_TURN_GROWTH = 0.006;

export function createRun(stageIndex, seed, research = {}) {
  const stage = STAGES[stageIndex];
  const effects = researchEffects(research);
  const hp = FORT.hp + effects.extraHp;
  return {
    tick: 0,
    stageIndex,
    stage,
    effects,
    coins: stage.startCoins + effects.extraCoins,
    coinsEarned: 0,
    fort: { hp, maxHp: hp },
    wave: 0,
    waves: stage.waves.length,
    wavesStarted: 0,
    nextWaveTick: WAVE_FIRST_SEC * TICKS_PER_SECOND,
    clearTicks: 0,
    spawners: [],
    pendingChildren: [],
    monsters: Array.from({ length: LIMITS.monsters }, () => ({
      alive: false, id: 0, kind: '', x: 0, y: 0, r: 0, hp: 0, maxHp: 0, flying: false, dirX: 0, dirY: 1,
      staggered: false, charging: false, dashing: false,
      progress: 0, lane: 0, startX: 0, knockTicks: 0, knockStep: 0, cycleTick: 0,
    })),
    towers: stage.pads.map(() => null),
    missiles: Array.from({ length: LIMITS.missiles }, () => ({
      alive: false, x: 0, y: 0, vx: 0, vy: 0,
      target: -1, targetId: 0, aimX: 0, aimY: 0, age: 0, level: 0,
    })),
    nextMonsterId: 1,
    killed: 0,
    ended: false,
    won: false,
    events: [],
    targets: [],
    rng: createRng(seed),
    chains: Array.from({ length: LIMITS.chains }, () => ({ x: 0, y: 0, tick: 0 })),
    chainHead: 0,
    chainCount: 0,
    chainRng: createRng(seed ^ CHAIN_SEED_SALT),
  };
}

export function step(run, input) {
  run.events.length = 0;
  if (run.ended) return run.events;
  run.tick += 1;
  if (input.tapPad >= 0) tap(run, input.tapPad);
  startWaveIfDue(run);
  spawnDue(run);
  moveMonsters(run);
  if (!run.ended) {
    fireTowers(run);
    moveMissiles(run);
    explodeChains(run);
    spawnChildren(run);
  }
  return run.events;
}

export function padAction(run, padIndex) {
  const pad = run.stage.pads[padIndex];
  if (!pad) return null;
  const { levels } = TOWERS[pad.tower];
  const tower = run.towers[padIndex];
  if (tower && tower.level >= levels.length) return null;
  const cost = tower
    ? levels[tower.level].cost
    : levels[0].cost + BUILD_COST_STEP * run.towers.filter(Boolean).length;
  return { type: tower ? 'upgrade' : 'build', cost, affordable: run.coins >= cost };
}

export function resultOf(run) {
  const { stageIndex: stage, won, wave, waves, killed, coinsEarned, tick: ticks } = run;
  return { stage, won, wave, waves, killed, coinsEarned, cores: coresOf(run), ticks };
}

function coresOf({ stage, killed, won }) {
  const earned = Math.floor(killed * stage.coresPerKill) + (won ? stage.clearCores : 0);
  return killed > 0 ? Math.max(MIN_CORES, earned) : earned;
}

// 空きが無ければ何もせず -1
export function spawnMonster(run, kind, progress = 0, fromSlot = -1) {
  const slot = run.monsters.findIndex((m) => !m.alive);
  if (slot < 0) return -1;
  const type = MONSTERS[kind];
  const m = run.monsters[slot];
  m.alive = true;
  m.id = run.nextMonsterId++;
  m.kind = kind;
  m.r = type.r;
  m.hp = type.hp * run.stage.hpRate;
  m.maxHp = m.hp;
  m.flying = Boolean(type.flying);
  m.progress = progress;
  m.lane = m.flying || type.boss ? 0 : (run.rng() * 2 - 1) * LANE_SPREAD;
  m.startX = m.flying ? FLY_SPAWN_MARGIN_X + run.rng() * (FIELD.w - FLY_SPAWN_MARGIN_X * 2) : 0;
  m.knockTicks = 0;
  m.cycleTick = 0;
  m.staggered = false;
  m.charging = Boolean(type.chargeTicks);
  m.dashing = false;
  place(ROUTES[run.stageIndex], m);
  const event = { type: 'spawn', slot, kind, x: m.x, y: m.y };
  if (fromSlot >= 0) event.fromSlot = fromSlot;
  run.events.push(event);
  if (type.boss) run.events.push({ type: 'boss', slot });
  return slot;
}

function routeLength(route, m) {
  return m.flying ? Math.hypot(FORT.x - m.startX, FORT.y - FLY_SPAWN_Y) : route.total;
}

function place(route, m) {
  if (m.flying) {
    const length = routeLength(route, m);
    m.dirX = (FORT.x - m.startX) / length;
    m.dirY = (FORT.y - FLY_SPAWN_Y) / length;
    m.x = m.startX + m.dirX * m.progress;
    m.y = FLY_SPAWN_Y + m.dirY * m.progress;
    return;
  }
  let rest = m.progress;
  let i = 0;
  const { path, lengths } = route;
  while (i < lengths.length - 1 && rest > lengths[i]) rest -= lengths[i++];
  const from = path[i];
  const to = path[i + 1];
  m.dirX = (to.x - from.x) / lengths[i];
  m.dirY = (to.y - from.y) / lengths[i];
  m.x = from.x + m.dirX * rest + m.lane;
  m.y = from.y + m.dirY * rest + m.lane;
}

function tap(run, padIndex) {
  const action = padAction(run, padIndex);
  if (!action) return;
  if (!action.affordable) {
    run.events.push({ type: 'denied', pad: padIndex });
    return;
  }
  run.coins -= action.cost;
  if (action.type === 'build') {
    run.towers[padIndex] = { type: run.stage.pads[padIndex].tower, level: 1, angle: -Math.PI / 2, cooldown: 0 };
    run.events.push({ type: 'build', pad: padIndex });
    return;
  }
  const tower = run.towers[padIndex];
  tower.level += 1;
  run.events.push({ type: 'upgrade', pad: padIndex, level: tower.level });
}

function startWaveIfDue(run) {
  if (run.wavesStarted >= run.waves) return;
  const empty = run.wavesStarted > 0 && run.spawners.length === 0 && run.pendingChildren.length === 0
    && !run.monsters.some((m) => m.alive);
  run.clearTicks = empty ? run.clearTicks + 1 : 0;
  if (run.tick < run.nextWaveTick && run.clearTicks < WAVE_CLEAR_DELAY_SEC * TICKS_PER_SECOND) return;
  run.wave = run.wavesStarted;
  run.wavesStarted += 1;
  run.nextWaveTick = run.tick + WAVE_INTERVAL_SEC * TICKS_PER_SECOND;
  run.clearTicks = 0;
  for (const { kind, count, gap, delay } of run.stage.waves[run.wave]) {
    run.spawners.push({ kind, left: count, gap: Math.round(gap * TICKS_PER_SECOND), nextTick: run.tick + Math.round(delay * TICKS_PER_SECOND) });
  }
  run.events.push({ type: 'wave', index: run.wave });
}

function spawnDue(run) {
  for (let i = 0; i < run.spawners.length; i++) {
    const spawner = run.spawners[i];
    if (run.tick < spawner.nextTick || spawnMonster(run, spawner.kind) < 0) continue;
    spawner.left -= 1;
    spawner.nextTick = run.tick + spawner.gap;
    if (spawner.left === 0) run.spawners.splice(i--, 1);
  }
}

function spawnChildren(run) {
  const pending = run.pendingChildren;
  while (pending.length > 0) {
    const { kind, progress, fromSlot } = pending[0];
    if (spawnMonster(run, kind, progress, fromSlot) < 0) return;
    pending.shift();
  }
}

function moveMonsters(run) {
  const route = ROUTES[run.stageIndex];
  for (let slot = 0; slot < run.monsters.length; slot++) {
    const m = run.monsters[slot];
    if (!m.alive) continue;
    const type = MONSTERS[m.kind];
    if (m.knockTicks > 0) {
      m.knockTicks -= 1;
      m.progress = Math.max(0, m.progress - m.knockStep);
      m.staggered = m.knockTicks > 0;
      m.dashing = false;
    } else {
      if (type.chargeTicks) {
        m.charging = m.cycleTick % (type.chargeTicks + type.dashTicks) < type.chargeTicks;
        m.dashing = !m.charging;
        m.cycleTick += 1;
      }
      if (!m.charging) m.progress += type.speed / TICKS_PER_SECOND;
    }
    place(route, m);
    if (m.progress < routeLength(route, m)) continue;
    m.alive = false;
    const damage = type.leak === 'all' ? run.fort.hp : type.leak;
    run.fort.hp = Math.max(0, run.fort.hp - damage);
    run.events.push({ type: 'leak', slot, kind: m.kind, damage });
    if (run.fort.hp === 0) {
      end(run, false);
      return;
    }
  }
}

function end(run, won) {
  run.ended = true;
  run.won = won;
  run.events.push({ type: 'end', won });
}

function fireTowers(run) {
  const route = ROUTES[run.stageIndex];
  for (let pad = 0; pad < run.towers.length; pad++) {
    const tower = run.towers[pad];
    if (!tower) continue;
    if (tower.cooldown > 0) {
      tower.cooldown -= 1;
      continue;
    }
    const { x, y } = run.stage.pads[pad];
    const level = TOWERS[tower.type].levels[tower.level - 1];
    const { range, interval } = level;
    const tubes = level.tubes + run.effects.extraTubes;
    const spread = Math.min(MISSILE_SPREAD_ANGLE, MISSILE_MAX_FAN / (tubes - 1));
    const targets = run.targets;
    targets.length = 0;
    for (let slot = 0; slot < run.monsters.length; slot++) {
      const m = run.monsters[slot];
      if (m.alive && m.y >= AIM_MIN_Y && Math.hypot(m.x - x, m.y - y) <= range) targets.push(slot);
    }
    if (targets.length === 0) continue;
    targets.sort((a, b) => remaining(route, run.monsters[a]) - remaining(route, run.monsters[b]));
    for (let tube = 0; tube < tubes; tube++) {
      const missile = run.missiles.find((candidate) => !candidate.alive);
      if (!missile) break;
      // 狙える数が本数より少ないときは、同じ相手に重ねて撃つ
      const slot = targets[tube % targets.length];
      const m = run.monsters[slot];
      const aim = Math.atan2(m.y - y, m.x - x);
      const angle = aim + (tube - (tubes - 1) / 2) * spread;
      if (tube === 0) tower.angle = aim;
      missile.alive = true;
      missile.x = x;
      missile.y = y;
      missile.vx = Math.cos(angle) * MISSILE_START_SPEED;
      missile.vy = Math.sin(angle) * MISSILE_START_SPEED;
      missile.target = slot;
      missile.targetId = m.id;
      missile.aimX = m.x;
      missile.aimY = m.y;
      missile.age = 0;
      missile.level = tower.level;
      run.events.push({ type: 'launch', pad, x, y, angle });
      tower.cooldown = interval - 1;
    }
  }
}

function remaining(route, m) {
  return routeLength(route, m) - m.progress;
}

function moveMissiles(run) {
  for (const missile of run.missiles) {
    if (!missile.alive) continue;
    const target = run.monsters[missile.target];
    if (target.alive && target.id === missile.targetId) {
      missile.aimX = target.x;
      missile.aimY = target.y;
    }
    missile.age += 1;
    const dx = missile.aimX - missile.x;
    const dy = missile.aimY - missile.y;
    const distance = Math.hypot(dx, dy);
    const speed = Math.min(MISSILE_MAX_SPEED, MISSILE_START_SPEED + MISSILE_ACCEL * missile.age);
    if (distance <= speed) {
      missile.alive = false;
      explode(run, missile.aimX, missile.aimY, missile.level);
      if (run.ended) return;
      continue;
    }
    const turn = Math.min(1, MISSILE_TURN_START + MISSILE_TURN_GROWTH * missile.age);
    const vx = missile.vx + ((dx / distance) * speed - missile.vx) * turn;
    const vy = missile.vy + ((dy / distance) * speed - missile.vy) * turn;
    const length = Math.hypot(vx, vy) || 1;
    missile.vx = (vx / length) * speed;
    missile.vy = (vy / length) * speed;
    missile.x += missile.vx;
    missile.y += missile.vy;
  }
}

function queueChain(run, x, y) {
  if (run.chainCount === LIMITS.chains) return;
  const chain = run.chains[(run.chainHead + run.chainCount) % LIMITS.chains];
  chain.x = x;
  chain.y = y;
  chain.tick = run.tick + CHAIN_DELAY_TICKS;
  run.chainCount += 1;
}

// 待ち時間は一定なので、積んだ順に起きる
function explodeChains(run) {
  while (!run.ended && run.chainCount > 0 && run.chains[run.chainHead].tick <= run.tick) {
    const { x, y } = run.chains[run.chainHead];
    run.chainHead = (run.chainHead + 1) % LIMITS.chains;
    run.chainCount -= 1;
    explode(run, x, y, 1);
  }
}

function explode(run, x, y, level) {
  const { levels } = TOWERS.missile;
  const { blastScale, damageScale, chainChance } = run.effects;
  const damage = levels[level - 1].damage * damageScale;
  const blast = levels[level - 1].blast * blastScale;
  run.events.push({ type: 'explode', x, y, r: blast, power: blast / levels[0].blast });
  for (let slot = 0; slot < run.monsters.length; slot++) {
    const m = run.monsters[slot];
    if (!m.alive) continue;
    const distance = Math.hypot(m.x - x, m.y - y);
    if (distance > blast) continue;
    const type = MONSTERS[m.kind];
    const dx = distance > 0 ? (m.x - x) / distance : 0;
    const dy = distance > 0 ? (m.y - y) / distance : -1;
    m.hp = Math.max(0, m.hp - damage);
    const killed = m.hp === 0;
    run.events.push({ type: 'hit', slot, kind: m.kind, x: m.x, y: m.y, dx, dy, killed });
    if (!killed) {
      m.knockTicks = KNOCK_TICKS;
      m.knockStep = (KNOCK_DISTANCE * (1 - type.resist)) / KNOCK_TICKS;
      m.staggered = true;
      continue;
    }
    m.alive = false;
    run.killed += 1;
    run.coins += type.coins;
    run.coinsEarned += type.coins;
    run.events.push({ type: 'coin', x: m.x, y: m.y, amount: type.coins });
    for (let i = 0; i < (type.splitCount ?? 0); i++) {
      run.pendingChildren.push({ kind: type.splitInto, progress: Math.max(0, m.progress - i * CHILD_SPACING), fromSlot: slot });
    }
    if (type.boss) {
      end(run, true);
      return;
    }
    if (chainChance > 0 && run.chainRng() < chainChance) queueChain(run, m.x, m.y);
  }
}
