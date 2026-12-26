import {
  BUILD_COST_STEP,
  FIELD,
  FORT,
  LIMITS,
  MIN_CORES,
  MONSTERS,
  SKILLS,
  WAVE_COINS,
  STAGES,
  TICKS_PER_SECOND,
  TOWERS,
  WAVE_CLEAR_DELAY_SEC,
  WAVE_FIRST_SEC,
  WAVE_INTERVAL_SEC,
} from './data.js';
import { createPerks, drawOffer, takeCard } from './cards.js';
import { ROUTES, end, explodeChains, landFalls, place, routeLength } from './combat.js';
import { ownedIds, researchEffects } from './research.js';
import { createRng } from './rng.js';
import { useSkill } from './skills.js';
import { fireTowers, mineSpots, moveMissiles, updateMines } from './towers.js';

// 縦横の両方の区間で横にずれて見えるように、x と y に同じ量を足す
const LANE_SPREAD = 17;
const FLY_SPAWN_MARGIN_X = 40;
// 誘爆とカードの乱数を分けて、モンスターの出方が研究やカードで変わらないようにする
const CHAIN_SEED_SALT = 0x5bd1e995;
const CARD_SEED_SALT = 0x27d4eb2f;
const PROC_SEED_SALT = 0x165667b1;
// このウェーブ数が終わった所で、次の前にカードを出す
const CARD_AFTER_WAVES = [2, 4, 6];

export function createRun(stageIndex, seed, research = {}, options = {}) {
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
    coinRest: 0,
    fort: { hp, maxHp: hp },
    wave: 0,
    waves: stage.waves.length,
    wavesStarted: 0,
    nextWaveTick: WAVE_FIRST_SEC * TICKS_PER_SECOND,
    clearTicks: 0,
    spawners: [],
    pendingChildren: [],
    monsters: Array.from({ length: LIMITS.monsters }, () => ({
      alive: false, id: 0, wave: 0, kind: '', x: 0, y: 0, r: 0, hp: 0, maxHp: 0, flying: false, dirX: 0, dirY: 1,
      staggered: false, charging: false, dashing: false, frozen: false, slow: 0, slowTicks: 0, freezeTicks: 0, frostRest: 0, knocks: 0,
      progress: 0, lane: 0, startX: 0, knockTicks: 0, knockStep: 0, cycleTick: 0,
    })),
    towers: stage.pads.map(() => null),
    missiles: Array.from({ length: LIMITS.missiles }, () => ({
      alive: false, x: 0, y: 0, vx: 0, vy: 0,
      target: -1, targetId: 0, aimX: 0, aimY: 0, age: 0, level: 0,
    })),
    nextMonsterId: 1,
    killed: 0,
    dealt: 0,
    // 持ちこたえたウェーブの数と、そのうち 1 体も通さなかった数
    held: 0,
    clean: 0,
    leaked: false,
    ended: false,
    won: false,
    events: [],
    targets: [],
    rng: createRng(seed),
    chains: Array.from({ length: LIMITS.chains }, () => ({ x: 0, y: 0, tick: 0 })),
    chainHead: 0,
    chainCount: 0,
    chainRng: createRng(seed ^ CHAIN_SEED_SALT),
    unlockedTowers: ['missile', ...ownedIds(research, TOWERS)],
    skills: ownedIds(research, SKILLS).map((id) => ({ id, charge: 0, need: SKILLS[id].need, ready: false })),
    mines: Array.from({ length: LIMITS.mines }, () => ({ alive: false, x: 0, y: 0, pad: 0 })),
    falls: Array.from({ length: LIMITS.falls }, () => ({ alive: false, tick: 0, x: 0, y: 0, damage: 0, r: 0, kind: '' })),
    zaps: stage.pads.map(() => ({ count: 0, points: Array.from({ length: LIMITS.zapPoints }, () => ({ x: 0, y: 0 })) })),
    lead: { x: 0, y: 0, dirX: 0, dirY: 1, progress: 0, lane: 0, startX: 0, flying: false },
    cards: options.cards === true,
    offer: null,
    offeredAt: 0,
    takenCards: [],
    perks: createPerks(),
    cardRng: createRng(seed ^ CARD_SEED_SALT),
    procRng: createRng(seed ^ PROC_SEED_SALT),
  };
}

export function step(run, input) {
  run.events.length = 0;
  if (run.ended) return run.events;
  if (run.offer) {
    if (input.card !== undefined) takeCard(run, input.card);
    return run.events;
  }
  run.tick += 1;
  if (input.tapPad >= 0) tap(run, input.tapPad, input.buildType);
  if (input.skill) useSkill(run, input.skill);
  startWaveIfDue(run);
  spawnDue(run);
  moveMonsters(run);
  if (!run.ended) {
    fireTowers(run);
    updateMines(run);
    moveMissiles(run);
    landFalls(run);
    explodeChains(run);
    spawnChildren(run);
    if (!run.ended && run.wavesStarted === run.waves && isEmpty(run)) end(run, true);
  }
  return run.events;
}

const typeToBuild = (run, buildType) => (run.unlockedTowers.includes(buildType) ? buildType : 'missile');

export function padAction(run, padIndex, buildType = 'missile') {
  if (!run.stage.pads[padIndex]) return null;
  const tower = run.towers[padIndex];
  const { levels } = TOWERS[tower ? tower.type : typeToBuild(run, buildType)];
  if (tower && tower.level >= levels.length) return null;
  const cost = tower
    ? levels[tower.level].cost
    : levels[0].cost + BUILD_COST_STEP * run.towers.filter(Boolean).length;
  return { type: tower ? 'upgrade' : 'build', cost, affordable: run.coins >= cost };
}

// 防衛の途中でも、そこまでにもらえた量を返す。最後のウェーブの分はクリアで足す
export function earningsOf({ stage, dealt, killed, held, clean, leaked, won }) {
  const cores = Math.floor(Math.sqrt(dealt) * stage.coreRate);
  return {
    cores: killed > 0 ? Math.max(MIN_CORES, cores) : cores,
    gears: (held + (won ? 1 : 0)) * stage.pay,
    gems: (clean + (won && !leaked ? 1 : 0)) * stage.pay,
  };
}

export function resultOf(run) {
  const { stageIndex: stage, won, wave, waves, killed, coinsEarned, tick: ticks } = run;
  return { stage, won, wave, waves, killed, coinsEarned, ...earningsOf(run), ticks };
}

// 空きが無ければ何もせず -1
export function spawnMonster(run, kind, progress = 0, fromSlot = -1, wave = run.wave) {
  const slot = run.monsters.findIndex((m) => !m.alive);
  if (slot < 0) return -1;
  const type = MONSTERS[kind];
  const m = run.monsters[slot];
  m.alive = true;
  m.id = run.nextMonsterId++;
  m.kind = kind;
  m.r = type.r;
  const progressed = run.waves > 1 ? wave / (run.waves - 1) : 0;
  m.wave = wave;
  m.hp = type.hp * run.stage.hpRate * (1 + run.stage.hpRamp * progressed ** 2);
  m.maxHp = m.hp;
  m.flying = Boolean(type.flying);
  m.progress = progress;
  m.lane = m.flying ? 0 : (run.rng() * 2 - 1) * LANE_SPREAD;
  m.startX = m.flying ? FLY_SPAWN_MARGIN_X + run.rng() * (FIELD.w - FLY_SPAWN_MARGIN_X * 2) : 0;
  m.knockTicks = 0;
  m.cycleTick = 0;
  m.staggered = false;
  m.charging = Boolean(type.chargeTicks);
  m.dashing = false;
  m.frozen = false;
  m.slow = 0;
  m.slowTicks = 0;
  m.freezeTicks = 0;
  m.knocks = 0;
  m.frostRest = 0;
  place(ROUTES[run.stageIndex], m);
  const event = { type: 'spawn', slot, kind, x: m.x, y: m.y };
  if (fromSlot >= 0) event.fromSlot = fromSlot;
  run.events.push(event);
  return slot;
}

function tap(run, padIndex, buildType) {
  const action = padAction(run, padIndex, buildType);
  if (!action) return;
  if (!action.affordable) {
    run.events.push({ type: 'denied', pad: padIndex });
    return;
  }
  run.coins -= action.cost;
  if (action.type === 'build') {
    const type = typeToBuild(run, buildType);
    const tower = { type, level: 1, angle: -Math.PI / 2, cooldown: 0, echo: 0 };
    if (type === 'mine') tower.spots = mineSpots(run, padIndex, 1);
    run.towers[padIndex] = tower;
    run.events.push({ type: 'build', pad: padIndex });
    return;
  }
  const tower = run.towers[padIndex];
  tower.level += 1;
  if (tower.type === 'mine') tower.spots = mineSpots(run, padIndex, tower.level);
  run.events.push({ type: 'upgrade', pad: padIndex, level: tower.level });
}

const isEmpty = (run) => run.spawners.length === 0 && run.pendingChildren.length === 0 && !run.monsters.some((m) => m.alive);

function startWaveIfDue(run) {
  if (run.wavesStarted >= run.waves) return;
  run.clearTicks = run.wavesStarted > 0 && isEmpty(run) ? run.clearTicks + 1 : 0;
  if (run.tick < run.nextWaveTick && run.clearTicks < WAVE_CLEAR_DELAY_SEC * TICKS_PER_SECOND) return;
  if (run.cards && run.offeredAt < run.wavesStarted && CARD_AFTER_WAVES.includes(run.wavesStarted)) {
    run.offeredAt = run.wavesStarted;
    run.offer = drawOffer(run);
    run.events.push({ type: 'offer' });
    return;
  }
  run.wave = run.wavesStarted;
  run.wavesStarted += 1;
  run.nextWaveTick = run.tick + WAVE_INTERVAL_SEC * TICKS_PER_SECOND;
  run.clearTicks = 0;
  if (run.wave > 0) {
    run.held += 1;
    if (!run.leaked) run.clean += 1;
  }
  run.leaked = false;
  for (const { kind, count, span, delay } of run.stage.waves[run.wave]) {
    run.spawners.push({ kind, wave: run.wave, left: count, gap: (span * TICKS_PER_SECOND) / count, nextTick: run.tick + Math.round(delay * TICKS_PER_SECOND) });
  }
  run.coins += WAVE_COINS;
  run.events.push({ type: 'wave', index: run.wave, coins: WAVE_COINS });
}

function spawnDue(run) {
  for (let i = 0; i < run.spawners.length; i++) {
    const spawner = run.spawners[i];
    while (spawner.left > 0 && run.tick >= spawner.nextTick && spawnMonster(run, spawner.kind, 0, -1, spawner.wave) >= 0) {
      spawner.left -= 1;
      spawner.nextTick += spawner.gap;
    }
    if (spawner.left === 0) run.spawners.splice(i--, 1);
  }
}

function spawnChildren(run) {
  const pending = run.pendingChildren;
  while (pending.length > 0) {
    const { kind, progress, fromSlot, wave } = pending[0];
    if (spawnMonster(run, kind, progress, fromSlot, wave) < 0) return;
    pending.shift();
  }
}

function moveMonsters(run) {
  const route = ROUTES[run.stageIndex];
  for (let slot = 0; slot < run.monsters.length; slot++) {
    const m = run.monsters[slot];
    if (!m.alive) continue;
    const type = MONSTERS[m.kind];
    m.frozen = m.freezeTicks > 0;
    if (m.frozen) m.freezeTicks -= 1;
    if (m.frostRest > 0) m.frostRest -= 1;
    if (m.slowTicks > 0 && --m.slowTicks === 0) m.slow = 0;
    if (m.knockTicks > 0) {
      m.knockTicks -= 1;
      m.progress = Math.max(0, m.progress - m.knockStep);
      m.staggered = m.knockTicks > 0;
      m.dashing = false;
    } else if (!m.frozen) {
      if (type.chargeTicks) {
        m.charging = m.cycleTick % (type.chargeTicks + type.dashTicks) < type.chargeTicks;
        m.dashing = !m.charging;
        m.cycleTick += 1;
      }
      if (!m.charging) m.progress += (run.stage.speedRate * type.speed * (1 - m.slow)) / TICKS_PER_SECOND;
    }
    place(route, m);
    if (m.progress < routeLength(route, m)) continue;
    m.alive = false;
    run.leaked = true;
    const damage = type.leak;
    run.fort.hp = Math.max(0, run.fort.hp - damage);
    run.events.push({ type: 'leak', slot, kind: m.kind, damage });
    if (run.fort.hp === 0) {
      end(run, false);
      return;
    }
  }
}
