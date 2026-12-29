import { AIM_MIN_Y, BOLT_JUMP_RANGE, LIMITS, MINE_CLOSE_SPACING, MINE_SPACING, MINE_TIGHT_SPACING, MINE_TRIGGER, MONSTERS, TICKS_PER_SECOND, TOWERS } from './data.js';
import { ROUTES, addFall, blast, densest, hurt, leadOf, place, remaining } from './combat.js';
import {
  endBolt, floatBall, forkBolt, hopMine, onBoltHit, onFrostFire, onLand, onScatterHit, ringOfFire, scatterShards, tripleShell,
} from './procs.js';
import { chargeAll, pullTo, rollOrb, stickMine } from './triggers.js';

const MISSILE_START_SPEED = 3;
const MISSILE_ACCEL = 0.12;
const MISSILE_MAX_SPEED = 6.5;
const MISSILE_SPREAD_ANGLE = 0.7;
const MISSILE_MAX_FAN = 2.1;
// 旋回の効きを時間とともに 1 まで上げ、目標の周りを回り続けないようにする
const MISSILE_TURN_START = 0.06;
const MISSILE_TURN_GROWTH = 0.006;
const TWIN_DELAY_TICKS = 12;
const ECHO_DELAY_TICKS = 12;
const ICELOCK_REST_TICKS = 90;
const CLUSTER_DELAY_TICKS = 14;
const CLUSTER_OFFSET = 46;
const SPOT_STEP = 4;
const MARK_TICKS = 120;
const MIN_INTERVAL = 4;
// ふたつ割れとはね弾
const CHILD_BLAST = 0.7;
const SPLIT_DISTANCE = 45;
const CHILD_REACH = 110;
const TURN_REACH = 140;
const HEAT_MAX = 10;
const HEAT_TICKS = 90;
const FAN = { every: 6, step: 0.22 };
const RICOCHET_REACH = 110;
const SALVO = { every: 10 * TICKS_PER_SECOND, ticks: 2 * TICKS_PER_SECOND };
const MAGNET = { targets: 4, reach: 80 };
const SHRAPNEL = { reach: 90, share: 0.8 };
const AIR_MINE_SPREAD = 260;
const MAX_SLOW = 0.9;
const MUSHROOM_EVERY = 12;
const MIRV = { every: 8, count: 5 };
const PULL = { every: 6, r: 60 };
const SPIN = { every: 5 * TICKS_PER_SECOND, count: 16 };
const CRACK_MAX = 5;
const ORB_EVERY = 6;
const DEEP_HITS = 3;
const IDLE_MAX = 3;
const STUN_TICKS = 18;
const AGED_MAX = 10;
const KING = { every: 8, scale: 1.6 };
const MINE_PULL_RADIUS = 70;
const STICK_EVERY = 4;
const BIG_SHELL = { every: 5, scale: 1.5 };

function aim(run, x, y, range) {
  const route = ROUTES[run.stageIndex];
  const targets = run.targets;
  targets.length = 0;
  for (let slot = 0; slot < run.monsters.length; slot++) {
    const m = run.monsters[slot];
    if (m.alive && m.y >= AIM_MIN_Y && (m.x - x) ** 2 + (m.y - y) ** 2 <= range * range) targets.push(slot);
  }
  if (targets.length > 1) targets.sort((a, b) => remaining(route, run.monsters[a]) - remaining(route, run.monsters[b]));
  return targets;
}

// 線の上の敵全部に当たる。origin が scatter のときだけ、当たった敵への節が起きる
export function fireLine(run, x, y, dx, dy, range, damage, origin = 'scatter') {
  const width = TOWERS.scatter.lineWidth + run.effects.lineWidth;
  const armorScale = Math.min(1, TOWERS.scatter.armorScale + run.effects.armorScale);
  const own = origin === 'scatter';
  const power = damage * (run.perks.pierce || 1);
  for (let slot = 0; slot < run.monsters.length && !run.ended; slot++) {
    const m = run.monsters[slot];
    if (!m.alive) continue;
    const along = (m.x - x) * dx + (m.y - y) * dy;
    const aside = Math.abs((m.x - x) * dy - (m.y - y) * dx);
    if (along < 0 || along > range || aside > m.r + width) continue;
    const armor = MONSTERS[m.kind].armored && !run.perks.pierce ? armorScale : 1;
    if (own && (run.effects.markScale > 1 || run.effects.shotMark > 1)) m.markTicks = MARK_TICKS;
    hurt(run, slot, power * armor, dx, dy, false, false, origin);
    if (own) onScatterHit(run, m, power);
  }
}

export function nearest(run, x, y, reach, skip = -1) {
  let best = -1;
  let gap = reach ** 2;
  for (let slot = 0; slot < run.monsters.length; slot++) {
    const m = run.monsters[slot];
    if (!m.alive || slot === skip || m.y < AIM_MIN_Y) continue;
    const square = (m.x - x) ** 2 + (m.y - y) ** 2;
    if (square < gap) {
      best = slot;
      gap = square;
    }
  }
  return best;
}

// 射程の端から、一番近い敵のほうへ 1 回はね返る
function ricochet(run, pad, x, y, damage) {
  const slot = nearest(run, x, y, RICOCHET_REACH);
  if (slot < 0) return;
  const m = run.monsters[slot];
  const distance = Math.hypot(m.x - x, m.y - y) || 1;
  const dx = (m.x - x) / distance;
  const dy = (m.y - y) / distance;
  run.events.push({ type: 'shot', pad, x, y, tx: x + dx * RICOCHET_REACH, ty: y + dy * RICOCHET_REACH, from: true });
  fireLine(run, x, y, dx, dy, RICOCHET_REACH, damage * run.effects.ricochet, 'ric');
}

// 角度 angle へ、節が足した弾を撃つ
function addedShot(run, pad, x, y, angle, range, damage) {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  run.events.push({ type: 'shot', pad, x, y, tx: x + dx * range, ty: y + dy * range, from: true });
  fireLine(run, x, y, dx, dy, range, damage, 'ric');
}

// 撃てたら true。撃てないときは間隔を消費しない
const FIRE = {
  missile(run, pad, tower, level, x, y) {
    const targets = aim(run, x, y, level.range * run.effects.of.missile.range);
    if (targets.length === 0) return false;
    const tubes = level.tubes + run.effects.extraTubes + run.perks.salvo;
    const spread = Math.min(MISSILE_SPREAD_ANGLE, MISSILE_MAX_FAN / (tubes - 1));
    let fired = false;
    for (let tube = 0; tube < tubes; tube++) {
      const missile = run.missiles.find((candidate) => !candidate.alive);
      if (!missile) break;
      // 狙える数が本数より少ないときは、同じ相手に重ねて撃つ
      const slot = targets[tube % targets.length];
      const m = run.monsters[slot];
      const toward = Math.atan2(m.y - y, m.x - x);
      const angle = toward + (tube - (tubes - 1) / 2) * spread;
      if (tube === 0) tower.angle = toward;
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
      missile.boost = tower.boost;
      missile.share = 0;
      missile.turned = false;
      missile.scale = 1 + run.effects.far * Math.min(1, Math.hypot(m.x - x, m.y - y) / (level.range * run.effects.of.missile.range));
      missile.wide = run.effects.mushroom > 0 && tube === 0 && tower.shots % MUSHROOM_EVERY === 0 ? 1 + run.effects.mushroom : 1;
      missile.mirv = run.effects.mirv > 0 && tube === 0 && tower.shots % MIRV.every === 0;
      missile.hops = tube === 0 && run.effects.hop > 0;
      missile.splits = run.effects.split > 0;
      run.events.push({ type: 'launch', pad, x, y, angle });
      fired = true;
    }
    return fired;
  },

  scatter(run, pad, tower, level, x, y) {
    const targets = aim(run, x, y, level.range * run.effects.of.scatter.range);
    if (targets.length === 0) return false;
    const shots = level.shots + run.effects.extraTubes;
    const range = level.range * run.effects.of.scatter.range;
    const damage = level.damage * tower.boost * run.effects.of.scatter.damage;
    for (let shot = 0; shot < shots && !run.ended; shot++) {
      let slot = -1;
      for (let i = 0; i < targets.length && slot < 0; i++) {
        const candidate = targets[(shot + i) % targets.length];
        if (run.monsters[candidate].alive) slot = candidate;
      }
      if (slot < 0) break;
      const m = run.monsters[slot];
      const distance = Math.hypot(m.x - x, m.y - y) || 1;
      const dx = (m.x - x) / distance;
      const dy = (m.y - y) / distance;
      tower.angle = Math.atan2(dy, dx);
      run.events.push({ type: 'shot', pad, x, y, tx: x + dx * range, ty: y + dy * range });
      fireLine(run, x, y, dx, dy, range, damage);
      if (shot === 0 && run.effects.ricochet > 0) ricochet(run, pad, x + dx * range, y + dy * range, damage);
    }
    if (run.effects.backShot > 0 && !run.ended) addedShot(run, pad, x, y, tower.angle + Math.PI, range, damage * run.effects.backShot);
    if (run.effects.spin > 0 && run.tick >= tower.spin) {
      tower.spin = run.tick + SPIN.every;
      for (let i = 0; i < SPIN.count && !run.ended; i++) addedShot(run, pad, x, y, (i * Math.PI * 2) / SPIN.count, range, damage * run.effects.spin);
    }
    if (run.effects.fan > 0 && tower.shots % FAN.every === 0) {
      for (let i = 0; i < run.effects.fan && !run.ended; i++) {
        const angle = tower.angle + (i % 2 ? -1 : 1) * FAN.step * Math.ceil((i + 1) / 2);
        const dx = Math.cos(angle);
        const dy = Math.sin(angle);
        run.events.push({ type: 'shot', pad, x, y, tx: x + dx * range, ty: y + dy * range });
        fireLine(run, x, y, dx, dy, range, damage);
      }
    }
    return true;
  },

  frost(run, pad, tower, level, x, y) {
    const targets = aim(run, x, y, level.range * run.effects.of.frost.range);
    if (targets.length === 0) return false;
    const center = run.monsters[targets[0]];
    const radius = level.radius * run.effects.of.frost.radius * (1 + run.effects.extraTubes * TOWERS.frost.volleyRadius);
    const cx = center.x;
    const cy = center.y;
    tower.angle = Math.atan2(cy - y, cx - x);
    run.events.push({ type: 'frost', pad, x: cx, y: cy, r: radius });
    const slow = Math.min(MAX_SLOW, level.slow + run.effects.slow);
    const damage = level.damage * tower.boost * run.effects.of.frost.damage;
    onFrostFire(run, cx, cy, damage, tower.shots);
    if (run.effects.orb > 0 && tower.shots % ORB_EVERY === 0) rollOrb(run, center.progress, damage * run.effects.orb);
    for (let slot = 0; slot < run.monsters.length && !run.ended; slot++) {
      const m = run.monsters[slot];
      if (!m.alive) continue;
      const distance = Math.hypot(m.x - cx, m.y - cy);
      if (distance > radius) continue;
      if (slow >= m.slow) {
        m.slow = slow;
        m.slowTicks = Math.round(level.slowTicks * run.effects.slowTime);
      }
      if (run.effects.crack > 0) m.cracks = Math.min(CRACK_MAX, m.cracks + 1);
      if (run.effects.deepFreeze > 0 && ++m.chills === DEEP_HITS) m.freezeTicks = Math.max(m.freezeTicks, Math.round(run.effects.deepFreeze * TICKS_PER_SECOND));
      // 霧が解けた直後にまた止まると、敵が進めず決着しなくなる
      if (run.perks.icelock > 0 && m.frostRest === 0) {
        m.freezeTicks = Math.max(m.freezeTicks, run.perks.icelock);
        m.frostRest = run.perks.icelock + ICELOCK_REST_TICKS;
      }
      const dx = distance > 0 ? (m.x - cx) / distance : 0;
      const dy = distance > 0 ? (m.y - cy) / distance : -1;
      hurt(run, slot, damage, dx, dy, false, false, 'frost');
    }
    return true;
  },

  bolt(run, pad, tower, level, x, y) {
    const targets = aim(run, x, y, level.range * run.effects.of.bolt.range);
    if (targets.length === 0) return false;
    let slot = targets[0];
    const zap = run.zaps[pad];
    zap.points[0].x = x;
    zap.points[0].y = y;
    zap.count = 1;
    tower.angle = Math.atan2(run.monsters[slot].y - y, run.monsters[slot].x - x);
    const jumps = level.jumps + run.effects.extraTubes + run.effects.jumps;
    const damage = level.damage * tower.boost * run.effects.of.bolt.damage * (1 + run.effects.idle * Math.min(IDLE_MAX, tower.idle / TICKS_PER_SECOND));
    chargeAll(run, run.effects.boltCharge);
    const hit = run.targets;
    hit.length = 0;
    for (let jump = 0; jump <= jumps && slot >= 0 && zap.count < LIMITS.zapPoints && !run.ended; jump++) {
      const m = run.monsters[slot];
      const point = zap.points[zap.count];
      const from = zap.points[zap.count - 1];
      point.x = m.x;
      point.y = m.y;
      zap.count += 1;
      hit.push(slot);
      const distance = Math.hypot(point.x - from.x, point.y - from.y) || 1;
      const armor = MONSTERS[m.kind].armored ? TOWERS.bolt.armorScale : 1;
      onBoltHit(run, m, damage);
      hurt(run, slot, damage * armor, (point.x - from.x) / distance, (point.y - from.y) / distance, false, false, 'bolt', level.hpShare + run.effects.hpShare);
      if (run.effects.stunChance > 0 && m.alive && run.nodeRng() < run.effects.stunChance) m.freezeTicks = Math.max(m.freezeTicks, STUN_TICKS);
      let next = -1;
      let best = (BOLT_JUMP_RANGE * (m.freezeTicks > 0 ? 1 + run.effects.wire : 1)) ** 2;
      for (let other = 0; other < run.monsters.length; other++) {
        const candidate = run.monsters[other];
        if (!candidate.alive || candidate.y < AIM_MIN_Y) continue;
        const gap = (candidate.x - point.x) ** 2 + (candidate.y - point.y) ** 2;
        if (gap <= best && !hit.includes(other)) {
          next = other;
          best = gap;
        }
      }
      slot = next;
    }
    run.events.push({ type: 'zap', pad, points: zap.points, count: zap.count });
    returnBolt(run, hit, jumps, damage, slot);
    if (run.effects.fork > 0 && !run.ended) forkBolt(run, pad, zap.points[1], damage * run.effects.fork, hit);
    if (run.ended) return true;
    const last = zap.points[zap.count - 1];
    endBolt(run, last.x, last.y, damage);
    floatBall(run, zap.points[1].x, zap.points[1].y, damage, tower.shots);
    return true;
  },

  mine(run, pad, tower, level) {
    const max = (level.max + run.effects.mineMax) * (1 + run.perks.mines);
    let laid = 0;
    for (const mine of run.mines) if (mine.alive && mine.pad === pad && !mine.dropped) laid += 1;
    return layMines(run, pad, tower, Math.min(1 + run.perks.mines, max - laid)) > 0;
  },

  mortar(run, pad, tower, level, x, y) {
    const targets = aim(run, x, y, level.range * run.effects.of.mortar.range);
    if (targets.length === 0) return false;
    const big = run.effects.bigShell > 0 && tower.shots % BIG_SHELL.every === 0;
    const r = level.blast * run.effects.of.mortar.radius * (big ? BIG_SHELL.scale : 1);
    const flight = Math.round(level.flight * run.effects.flight);
    const m = run.monsters[densest(run, r, targets)];
    const { x: tx, y: ty, progress } = leadOf(run, m, flight, TICKS_PER_SECOND);
    const damage = level.damage * tower.boost * run.effects.of.mortar.damage * (big ? 1 + run.effects.bigShell : 1);
    if (!addFall(run, flight, tx, ty, damage, r, 'mortar', progress)) return false;
    for (let i = 0; i < run.perks.cluster * 4; i++) {
      const angle = (i * Math.PI) / 2 + Math.PI / 4;
      addFall(run, flight + CLUSTER_DELAY_TICKS, tx + Math.cos(angle) * CLUSTER_OFFSET, ty + Math.sin(angle) * CLUSTER_OFFSET, damage / 2, r / 2, 'card');
    }
    tower.angle = Math.atan2(ty - y, tx - x);
    run.events.push({ type: 'lob', pad, x, y, tx, ty, ticks: flight });
    tripleShell(run, pad, x, y, progress, flight, r, damage, tower.shots);
    return true;
  },
};

// 行き先が無くなった電撃は、来た道を戻る
function returnBolt(run, hit, jumps, damage, slot) {
  if (run.effects.backBolt === 0 || slot >= 0) return;
  let left = jumps + 1 - hit.length;
  for (let i = hit.length - 2; i >= 0 && left > 0 && !run.ended; i--, left--) {
    if (run.monsters[hit[i]].alive) hurt(run, hit[i], damage * run.effects.backBolt, 0, -1, false, false, 'fork');
  }
}

function putMine(run, spot, pad, dropped = false) {
  const index = run.mines.findIndex((mine) => !mine.alive);
  if (index < 0) return false;
  Object.assign(run.mines[index], { alive: true, x: spot.x, y: spot.y, pad, progress: spot.progress, dropped, born: run.tick, king: run.effects.king > 0 && ++run.triggers.laid % KING.every === 0 });
  run.events.push({ type: 'mineLaid', index, x: spot.x, y: spot.y });
  return true;
}

export function layMines(run, pad, tower, count) {
  let placed = 0;
  while (placed < count) {
    // 間隔をあけて置ける点が無ければ詰めて置き、それも無ければ隣の台座の地雷に重ね、最後はさらに詰める
    const spot = freeSpot(run, tower, MINE_SPACING) ?? freeSpot(run, tower, MINE_CLOSE_SPACING)
      ?? freeSpot(run, tower, MINE_CLOSE_SPACING, pad) ?? freeSpot(run, tower, MINE_TIGHT_SPACING, pad);
    if (!spot || !putMine(run, spot, pad)) break;
    placed += 1;
  }
  return placed;
}

// 空から落とす地雷。工房が建っていなければ、1 段の地雷にする
export function dropMines(run, progress, count) {
  const pad = run.towers.findIndex((tower) => tower?.type === 'mine');
  const spot = { x: 0, y: 0, progress: 0, lane: 0, dirX: 0, dirY: 0 };
  for (let i = 0; i < count; i++) {
    spot.progress = Math.max(0, progress - (run.nodeRng() * AIR_MINE_SPREAD));
    place(ROUTES[run.stageIndex], spot);
    if (spot.y >= AIM_MIN_Y) putMine(run, spot, pad, true);
  }
}

// pad を渡すと、その台座の地雷とだけ間隔を比べる
function freeSpot(run, tower, spacing, pad = -1) {
  return tower.spots.find((spot) => !run.mines.some((mine) => mine.alive && (pad < 0 || mine.pad === pad)
    && Math.hypot(mine.x - spot.x, mine.y - spot.y) < spacing));
}

// 地雷を置ける道の上の点を、入口に近い順に並べる
export function mineSpots(run, pad, level) {
  const { x, y } = run.stage.pads[pad];
  const { path, lengths } = ROUTES[run.stageIndex];
  const range = TOWERS.mine.levels[level - 1].range * run.effects.of.mine.range;
  let start = 0;
  const spots = [];
  for (let i = 0; i < lengths.length; i++) {
    for (let done = 0; done < lengths[i]; done += SPOT_STEP) {
      const t = done / lengths[i];
      const spot = { x: path[i].x + (path[i + 1].x - path[i].x) * t, y: path[i].y + (path[i + 1].y - path[i].y) * t, progress: start + done };
      if (spot.y >= AIM_MIN_Y && Math.hypot(spot.x - x, spot.y - y) <= range) spots.push(spot);
    }
    start += lengths[i];
  }
  return spots;
}

export function fireTowers(run) {
  const { salvoRate, windRate, rodRate, heat } = run.effects;
  const common = 1 + (run.tick % SALVO.every < SALVO.ticks ? salvoRate : 0) + (run.tick < run.windUntil ? windRate : 0);
  for (let pad = 0; pad < run.towers.length; pad++) {
    const tower = run.towers[pad];
    if (!tower || run.ended) continue;
    const { x, y } = run.stage.pads[pad];
    const level = TOWERS[tower.type].levels[tower.level - 1];
    if (tower.echo > 0 && --tower.echo === 0) FIRE.bolt(run, pad, tower, level, x, y);
    if (tower.cooldown > 0) {
      tower.cooldown -= 1;
      continue;
    }
    tower.shots += 1;
    if (!FIRE[tower.type](run, pad, tower, level, x, y)) {
      tower.shots -= 1;
      tower.idle += 1;
      continue;
    }
    tower.idle = 0;
    // 弾の増えない種類は、一斉発射で間隔が縮む
    let rate = (1 + run.effects.extraTubes * (TOWERS[tower.type].volleyRate ?? 0)) * common;
    if (tower.type === 'bolt' && run.tick < run.rodUntil) rate *= 1 + rodRate;
    if (tower.type === 'missile' && run.tick < run.heatUntil) rate *= 1 + run.effects.meteorRate;
    if (tower.type === 'scatter' && heat > 0) {
      tower.heat = run.tick <= tower.heatUntil ? Math.min(HEAT_MAX, tower.heat + 1) : 0;
      tower.heatUntil = run.tick + HEAT_TICKS;
      rate *= 1 + heat * tower.heat;
    }
    tower.cooldown = Math.max(MIN_INTERVAL, Math.round(level.interval / rate / run.effects.of[tower.type].rate)) - 1;
    if (run.effects.refire > 0 && run.nodeRng() < run.effects.refire) tower.cooldown = Math.min(tower.cooldown, MIN_INTERVAL);
    if (tower.type === 'bolt' && run.perks.rebound) tower.echo = ECHO_DELAY_TICKS;
  }
}

// 敵と地雷の全部の組を毎 tick 調べるので、平方根を使わない
function troddenBy(monsters, { x, y }) {
  for (let slot = 0; slot < monsters.length; slot++) {
    const m = monsters[slot];
    if (!m.alive) continue;
    const reach = m.r + MINE_TRIGGER;
    const dx = m.x - x;
    if (dx > reach || dx < -reach) continue;
    const dy = m.y - y;
    if (dx * dx + dy * dy <= reach * reach) return true;
  }
  return false;
}

export function updateMines(run) {
  for (let index = 0; index < run.mines.length && !run.ended; index++) {
    const mine = run.mines[index];
    if (!mine.alive) continue;
    if (!troddenBy(run.monsters, mine)) continue;
    mine.alive = false;
    run.events.push({ type: 'mineGone', index });
    // 台座の無い地雷は、空から落としたもの
    const tower = run.towers[mine.pad];
    const level = TOWERS.mine.levels[(tower?.level ?? 1) - 1];
    const { king, aged, minePull, stick } = run.effects;
    const r = level.blast * run.effects.of.mine.radius * (mine.king ? KING.scale : 1);
    const damage = level.damage * (tower?.boost ?? 1) * run.effects.of.mine.damage * (mine.king ? 1 + king : 1)
      * (1 + aged * Math.min(AGED_MAX, (run.tick - mine.born) / TICKS_PER_SECOND));
    pullTo(run, mine.x, mine.y, MINE_PULL_RADIUS, minePull);
    if (stick > 0 && ++run.triggers.sticks % STICK_EVERY === 0) stickMine(run, mine.x, mine.y, r, damage * (1 + stick));
    else blast(run, mine.x, mine.y, r, damage, 'mine');
    if (run.ended) return;
    hopMine(run, mine.progress, r, damage);
    scatterShards(run, mine.x, mine.y, r, damage);
    onLand(run, 'mine', mine.x, mine.y, damage);
    const { magnet, rocketChance, mineAgain } = run.effects;
    if (magnet > 0) forkBolt(run, Math.max(0, mine.pad), mine, damage * magnet, [], MAGNET.targets, MAGNET.reach);
    // 100% を超えた分は、2 本目が飛ぶ確率にする
    if (rocketChance > 0) {
      const rockets = Math.floor(rocketChance) + (run.nodeRng() < rocketChance % 1 ? 1 : 0);
      for (let i = 0; i < rockets; i++) sendRocket(run, mine.x, mine.y);
    }
    if (mineAgain > 0 && run.nodeRng() < mineAgain) {
      mine.alive = true;
      mine.born = run.tick;
      run.events.push({ type: 'mineLaid', index, x: mine.x, y: mine.y });
    }
  }
}

export function flyTo(run, best, x, y, level, boost, share, except = null) {
  const child = best < 0 ? undefined : run.missiles.find((candidate) => !candidate.alive && candidate !== except);
  if (!child) return;
  const m = run.monsters[best];
  const angle = Math.atan2(m.y - y, m.x - x);
  Object.assign(child, {
    alive: true, x, y, vx: Math.cos(angle) * MISSILE_START_SPEED, vy: Math.sin(angle) * MISSILE_START_SPEED,
    target: best, targetId: m.id, aimX: m.x, aimY: m.y, age: 0, level, boost, share, scale: 1, turned: true, hops: false, splits: false, wide: 1, mirv: false,
  });
}

// 元の相手とは別の、一番近い敵へ飛ばす
const sendChild = (run, parent, x, y, share) => flyTo(run, nearest(run, x, y, CHILD_REACH, parent.target), x, y, parent.level, parent.boost, share, parent);

export function frontOf(run) {
  let front = -1;
  for (let slot = 0; slot < run.monsters.length; slot++) {
    const m = run.monsters[slot];
    if (m.alive && m.y >= AIM_MIN_Y && (front < 0 || m.progress > run.monsters[front].progress)) front = slot;
  }
  return front;
}

// ロケット地雷：1 段のミサイルが、一番先へ進んだ敵へ飛び出す
const sendRocket = (run, x, y) => flyTo(run, frontOf(run), x, y, 1, 1, 1);

// さく裂散弾：着弾点から、輪の形に弾が広がる
export function burstShrapnel(run, x, y) {
  const count = run.effects.shrapnel;
  if (count === 0) return;
  const { damage } = TOWERS.scatter.levels[0];
  for (let i = 0; i < count && !run.ended; i++) {
    const angle = (i / count) * Math.PI * 2 + run.nodeRng();
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    run.events.push({ type: 'shot', pad: -1, x, y, tx: x + dx * SHRAPNEL.reach, ty: y + dy * SHRAPNEL.reach, from: true });
    fireLine(run, x, y, dx, dy, SHRAPNEL.reach, damage * run.effects.of.scatter.damage * SHRAPNEL.share, 'shrapnel');
  }
}

// 親子弾：近くの別々の敵へ、子ミサイルが散る
function scatterChildren(run, missile) {
  const near = [];
  for (let slot = 0; slot < run.monsters.length && near.length < MIRV.count; slot++) {
    const m = run.monsters[slot];
    if (m.alive && m.y >= AIM_MIN_Y && (m.x - missile.x) ** 2 + (m.y - missile.y) ** 2 <= CHILD_REACH ** 2) near.push(slot);
  }
  for (let i = 0; i < MIRV.count && near.length > 0; i++) flyTo(run, near[i % near.length], missile.x, missile.y, missile.level, missile.boost, run.effects.mirv, missile);
}

export function moveMissiles(run) {
  for (const missile of run.missiles) {
    if (!missile.alive) continue;
    const target = run.monsters[missile.target];
    if (target.alive && target.id === missile.targetId) {
      missile.aimX = target.x;
      missile.aimY = target.y;
    } else if (run.effects.ace > 0 && !missile.turned) {
      const next = nearest(run, missile.x, missile.y, TURN_REACH);
      if (next >= 0) {
        const m = run.monsters[next];
        Object.assign(missile, { target: next, targetId: m.id, aimX: m.x, aimY: m.y, age: 0, turned: true });
        missile.scale *= 1 + run.effects.ace;
      }
    }
    missile.age += 1;
    const dx = missile.aimX - missile.x;
    const dy = missile.aimY - missile.y;
    const distance = Math.hypot(dx, dy);
    const speed = Math.min(MISSILE_MAX_SPEED, MISSILE_START_SPEED + MISSILE_ACCEL * missile.age) * run.effects.missileSpeed;
    if (distance <= speed) {
      missile.alive = false;
      const level = TOWERS.missile.levels[missile.level - 1];
      const r = level.blast * run.effects.of.missile.radius * missile.wide;
      const damage = level.damage * missile.boost * missile.scale * run.effects.of.missile.damage;
      if (missile.share > 0) {
        blast(run, missile.aimX, missile.aimY, r * CHILD_BLAST, damage * missile.share, 'split');
        if (run.ended) return;
        continue;
      }
      if (run.effects.missilePull > 0 && ++run.triggers.pulls % PULL.every === 0) pullTo(run, missile.aimX, missile.aimY, PULL.r, run.effects.missilePull);
      blast(run, missile.aimX, missile.aimY, r, damage, 'missile');
      if (run.ended) return;
      onLand(run, 'missile', missile.aimX, missile.aimY, damage);
      ringOfFire(run, missile.aimX, missile.aimY, r, damage);
      if (missile.hops) sendChild(run, missile, missile.aimX, missile.aimY, run.effects.hop);
      if (run.perks.twin > 0) addFall(run, TWIN_DELAY_TICKS, missile.aimX, missile.aimY, damage * run.perks.twin, r, 'card');
      continue;
    }
    if (missile.mirv && distance <= SPLIT_DISTANCE) {
      missile.mirv = false;
      scatterChildren(run, missile);
    }
    if (missile.splits && distance <= SPLIT_DISTANCE) {
      missile.splits = false;
      sendChild(run, missile, missile.x, missile.y, run.effects.split);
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
