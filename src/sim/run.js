import {
  BUILD_COST_STEP,
  FORT,
  LIMITS,
  MIN_CORES,
  MONSTERS,
  SKILLS,
  WAVE_COINS,
  TICKS_PER_SECOND,
  TOWERS,
  WAVE_CLEAR_DELAY_SEC,
  WAVE_FIRST_SEC,
  WAVE_INTERVAL_SEC,
  stageOf,
} from './data.js';
import { createPerks, drawOffer, takeCard } from './cards.js';
import { end, explodeChains, landFalls, place, routeOf } from './combat.js';
import { BOOST, GOAL_SCALE, groupsOf, hpScaleOf, leakOf, payOf, startCoinsOf, startRush } from './endless.js';
import { createProcs, updateProcs } from './procs.js';
import { createTriggers, onLeak, onThaw, onWaveStart, standUp, updateTriggers } from './triggers.js';
import { TOP, ownedIds, researchEffects } from './research.js';
import { createRng } from './rng.js';
import { chargeByTime, useSkill } from './skills.js';
import { fireTowers, layMines, mineSpots, moveMissiles, updateMines } from './towers.js';

// 縦横の両方の区間で横にずれて見えるように、x と y に同じ量を足す
const LANE_SPREAD = 17;
// 誘爆とカードの乱数を分けて、モンスターの出方が研究やカードで変わらないようにする
const CHAIN_SEED_SALT = 0x5bd1e995;
const CARD_SEED_SALT = 0x27d4eb2f;
const PROC_SEED_SALT = 0x165667b1;
const CRIT_SEED_SALT = 0x2545f491;
const NODE_SEED_SALT = 0x3c6ef372;
// このウェーブ数が終わった所で、次の前にカードを出す
const CARD_AFTER_WAVES = [2, 4, 6];
const METEOR_CORES = 5;
const ENDLESS_CARD_WAVES = [...CARD_AFTER_WAVES, 10, 14, 18];

export function createRun(stageIndex, seed, research = {}, options = {}) {
  const stage = stageOf(stageIndex, options.map);
  const from = stage.endless ? options.from ?? 0 : 0;
  const effects = researchEffects(research);
  const hp = FORT.hp + effects.extraHp;
  return {
    tick: 0,
    stageIndex,
    stage,
    route: routeOf(stage),
    effects,
    coins: stage.startCoins + effects.extraCoins + startCoinsOf(from, effects),
    coinsEarned: 0,
    coinRest: 0,
    fort: { hp, maxHp: hp },
    firstWave: from,
    wave: from,
    waves: stage.endless ? Infinity : stage.waves.length,
    goal: stage.endless ? options.goal ?? Infinity : Infinity,
    wavesStarted: from,
    rush: 0,
    rushScale: 1,
    nextWaveTick: WAVE_FIRST_SEC * TICKS_PER_SECOND,
    clearTicks: 0,
    spawners: [],
    pendingChildren: [],
    monsters: Array.from({ length: LIMITS.monsters }, () => ({
      alive: false, id: 0, wave: 0, kind: '', x: 0, y: 0, r: 0, hp: 0, maxHp: 0, dirX: 0, dirY: 1,
      staggered: false, charging: false, dashing: false, frozen: false, slow: 0, slowTicks: 0, drag: 0, dragTicks: 0, freezeTicks: 0, frostRest: 0, knocks: 0, knockRest: 0, markTicks: 0, iced: 0, locks: 0, cold: false, cracks: 0, chills: 0, shoved: 0, orb: 0,
      progress: 0, lane: 0, knockTicks: 0, knockStep: 0, cycleTick: 0,
    })),
    towers: stage.pads.map(() => null),
    missiles: Array.from({ length: LIMITS.missiles }, () => ({
      alive: false, x: 0, y: 0, vx: 0, vy: 0,
      target: -1, targetId: 0, aimX: 0, aimY: 0, age: 0, level: 0, boost: 1, share: 0, hops: false, splits: false, scale: 1, turned: false, wide: 1, mirv: false,
    })),
    nextMonsterId: 1,
    killed: 0,
    dealt: 0,
    // 持ちこたえたウェーブの数と、そのうち 1 体も通さなかった数
    held: 0,
    clean: 0,
    heldPay: 0,
    cleanPay: 0,
    leaked: false,
    leakRest: 0,
    ended: false,
    won: false,
    events: [],
    targets: [],
    rng: createRng(seed),
    chains: Array.from({ length: LIMITS.chains }, () => ({ x: 0, y: 0, tick: 0, generation: 0 })),
    chainHead: 0,
    chainCount: 0,
    chainGeneration: 0,
    // 撃つ速さが上がっている間の、終わりの tick
    windUntil: 0,
    rodUntil: 0,
    heatUntil: 0,
    crowd: 0,
    sixKinds: false,
    triggers: createTriggers(),
    chainRng: createRng(seed ^ CHAIN_SEED_SALT),
    unlockedTowers: ['missile', ...ownedIds(research, TOWERS)],
    skills: ownedIds(research, SKILLS).map((id) => ({ id, charge: 0, need: SKILLS[id].need * effects.needScale[id], stock: effects.stocks[id], ready: false })),
    mines: Array.from({ length: LIMITS.mines }, () => ({ alive: false, x: 0, y: 0, pad: 0, progress: 0, dropped: false, born: 0, king: false })),
    falls: Array.from({ length: LIMITS.falls }, () => ({ alive: false, tick: 0, x: 0, y: 0, damage: 0, r: 0, kind: '', progress: 0 })),
    zaps: stage.pads.map(() => ({ count: 0, points: Array.from({ length: LIMITS.zapPoints }, () => ({ x: 0, y: 0 })) })),
    forks: stage.pads.map(() => ({ count: 0, points: Array.from({ length: LIMITS.forkPoints }, () => ({ x: 0, y: 0 })) })),
    lead: { x: 0, y: 0, dirX: 0, dirY: 1, progress: 0, lane: 0 },
    cards: options.cards === true,
    offer: null,
    offeredAt: 0,
    takenCards: [],
    perks: createPerks(),
    cardRng: createRng(seed ^ CARD_SEED_SALT),
    procRng: createRng(seed ^ PROC_SEED_SALT),
    critRng: createRng(seed ^ CRIT_SEED_SALT),
    nodeRng: createRng(seed ^ NODE_SEED_SALT),
    procs: createProcs(),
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
  chargeByTime(run);
  startWaveIfDue(run);
  spawnDue(run);
  moveMonsters(run);
  if (!run.ended) {
    fireTowers(run);
    updateMines(run);
    moveMissiles(run);
    landFalls(run);
    updateProcs(run);
    if (!run.ended) updateTriggers(run);
    explodeChains(run);
    spawnChildren(run);
    if (!run.ended && run.wavesStarted === run.waves && isEmpty(run)) end(run, true);
  }
  return run.events;
}

// 台座に、その種類の level 段目があるときに攻撃が届く半径
export const reachOf = (run, type, level) => TOWERS[type].levels[level - 1].range * run.effects.of[type].range;

// 途中でやめたときも、負けと同じく、そこまでの分を持ち帰る
export function giveUp(run) {
  if (!run.ended) end(run, false);
}

const typeToBuild = (run, buildType) => (run.unlockedTowers.includes(buildType) ? buildType : 'missile');

export function padAction(run, padIndex, buildType = 'missile') {
  if (!run.stage.pads[padIndex]) return null;
  const tower = run.towers[padIndex];
  const { levels } = TOWERS[tower ? tower.type : typeToBuild(run, buildType)];
  const full = tower && tower.level >= levels.length;
  if (full && !run.stage.endless) return null;
  const built = run.towers.filter(Boolean).length;
  let cost = built < run.effects.freeBuilds ? 0 : levels[0].cost + BUILD_COST_STEP * built;
  if (full) cost = levels.at(-1).cost * BOOST.cost ** (tower.extra + 1);
  else if (tower) cost = levels[tower.level].cost;
  cost = Math.min(TOP, Math.round(cost * (tower ? run.effects.upgradeCost : run.effects.buildCost)));
  return { type: tower ? 'upgrade' : 'build', cost, affordable: run.coins >= cost };
}

// 防衛の途中でも、そこまでにもらえた量を返す。最後のウェーブの分はクリアで足す
export function earningsOf({ stage, effects: { gain, meteorCores }, dealt, killed, heldPay, cleanPay, leaked, won, rush, triggers, wave, goal }) {
  const bonus = (won || rush > 0 ? gain.win : 1) * (wave + 1 >= goal ? GOAL_SCALE : 1);
  const cores = Math.min(TOP, Math.floor(Math.sqrt(dealt) * stage.coreRate * gain.cores * bonus * (1 + meteorCores * Math.min(METEOR_CORES, triggers.meteors))));
  return {
    cores: killed > 0 ? Math.max(MIN_CORES, cores) : cores,
    gears: Math.min(TOP, Math.floor((heldPay + (won ? stage.pay : 0)) * gain.gears * bonus + 1e-9)),
    gems: Math.min(TOP, Math.floor((cleanPay + (won && !leaked ? stage.pay : 0)) * gain.gems * bonus + 1e-9)),
  };
}

export function resultOf(run) {
  const { stageIndex: stage, firstWave: from, won, wave, waves, killed, coinsEarned, tick: ticks } = run;
  return { stage, from, won, wave, waves, killed, coinsEarned, ...earningsOf(run), ticks };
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
  m.wave = wave;
  m.hp = type.hp * hpScaleOf(run, wave);
  m.maxHp = m.hp;
  m.progress = progress;
  m.lane = (run.rng() * 2 - 1) * LANE_SPREAD;
  m.knockTicks = 0;
  m.cycleTick = 0;
  m.staggered = false;
  m.charging = Boolean(type.chargeTicks);
  m.dashing = false;
  m.frozen = false;
  m.slow = 0;
  m.slowTicks = 0;
  m.drag = 0;
  m.dragTicks = 0;
  m.freezeTicks = 0;
  m.knocks = 0;
  m.locks = 0;
  m.cold = false;
  m.cracks = 0;
  m.chills = 0;
  m.shoved = 0;
  m.orb = run.triggers.orbId;
  m.knockRest = 0;
  m.frostRest = 0;
  m.markTicks = 0;
  place(run.route, m);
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
    const tower = { type, level: 1, angle: -Math.PI / 2, cooldown: 0, echo: 0, extra: 0, boost: 1, shots: 0, heat: 0, heatUntil: 0, idle: 0, spin: 0 };
    if (type === 'mine') tower.spots = mineSpots(run, padIndex, 1);
    run.towers[padIndex] = tower;
    run.sixKinds = Object.keys(TOWERS).every((kind) => run.towers.some((other) => other?.type === kind));
    run.events.push({ type: 'build', pad: padIndex });
    if (type === 'mine' && run.effects.firstMines > 0) layMines(run, padIndex, tower, run.effects.firstMines);
    return;
  }
  const tower = run.towers[padIndex];
  if (tower.level >= TOWERS[tower.type].levels.length) {
    tower.extra += 1;
    tower.boost = Math.min(TOP, tower.boost * BOOST.damage);
    run.events.push({ type: 'upgrade', pad: padIndex, level: tower.level });
    return;
  }
  tower.level += 1;
  if (tower.type === 'mine') tower.spots = mineSpots(run, padIndex, tower.level);
  run.events.push({ type: 'upgrade', pad: padIndex, level: tower.level });
}

const isEmpty = (run) => run.spawners.length === 0 && run.pendingChildren.length === 0 && !run.monsters.some((m) => m.alive);

function startWaveIfDue(run) {
  if (run.wavesStarted >= run.waves) return;
  run.clearTicks = run.wavesStarted > run.firstWave && isEmpty(run) ? run.clearTicks + 1 : 0;
  if (run.tick < run.nextWaveTick && run.clearTicks < WAVE_CLEAR_DELAY_SEC * TICKS_PER_SECOND) return;
  if (run.cards && run.offeredAt < run.wavesStarted && (run.stage.endless ? ENDLESS_CARD_WAVES : CARD_AFTER_WAVES).includes(run.wavesStarted - run.firstWave)) {
    run.offeredAt = run.wavesStarted;
    run.offer = drawOffer(run);
    run.events.push({ type: 'offer' });
    return;
  }
  run.wave = run.wavesStarted;
  run.wavesStarted += 1;
  run.nextWaveTick = run.tick + WAVE_INTERVAL_SEC * TICKS_PER_SECOND;
  run.clearTicks = 0;
  if (run.wave > run.firstWave) {
    const pay = payOf(run, run.wave);
    run.held += 1;
    run.heldPay += pay;
    if (!run.leaked) {
      run.clean += 1;
      run.cleanPay += pay;
    }
    run.fort.hp = Math.min(run.fort.maxHp, run.fort.hp + run.effects.regen + Math.round(run.fort.maxHp * run.effects.regenShare));
  }
  run.leaked = false;
  startRush(run);
  onWaveStart(run);
  for (const { kind, count, span, delay } of groupsOf(run, run.wave)) {
    run.spawners.push({ kind, wave: run.wave, left: count, gap: (span * TICKS_PER_SECOND) / count, nextTick: run.tick + Math.round(delay * TICKS_PER_SECOND) });
  }
  const coins = Math.min(TOP, WAVE_COINS + run.effects.waveCoins);
  run.coins += coins;
  run.events.push({ type: 'wave', index: run.wave, coins, rush: run.rush > 0 });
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
  const route = run.route;
  run.crowd = 0;
  for (let slot = 0; slot < run.monsters.length; slot++) {
    const m = run.monsters[slot];
    if (!m.alive) continue;
    run.crowd += 1;
    const type = MONSTERS[m.kind];
    if (run.rush > 0) m.freezeTicks = m.slowTicks = m.slow = m.dragTicks = m.drag = m.knockTicks = 0;
    m.frozen = m.freezeTicks > 0;
    if (m.frozen && --m.freezeTicks === 0) {
      onThaw(run, m, m.cold);
      m.cold = false;
    }
    if (m.frostRest > 0) m.frostRest -= 1;
    if (m.knockRest > 0) m.knockRest -= 1;
    if (m.markTicks > 0) m.markTicks -= 1;
    if (m.slowTicks > 0 && --m.slowTicks === 0) m.slow = 0;
    if (m.dragTicks > 0 && --m.dragTicks === 0) m.drag = 0;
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
      if (!m.charging) m.progress += (run.stage.speedRate * type.speed * (1 - m.slow) * (1 - m.drag)) / TICKS_PER_SECOND;
    }
    place(route, m);
    if (m.progress < route.total) continue;
    m.alive = false;
    run.leaked = true;
    // 1 に満たない分は、次に通したときまでためる
    run.leakRest += leakOf(run, m, type.leak) * run.effects.leakScale;
    const damage = Math.floor(run.leakRest + 1e-9);
    run.leakRest = Math.max(0, run.leakRest - damage);
    run.fort.hp = Math.max(0, run.fort.hp - damage);
    run.events.push({ type: 'leak', slot, kind: m.kind, damage });
    onLeak(run);
    if (run.fort.hp === 0 && !standUp(run)) {
      end(run, false);
      return;
    }
  }
}
