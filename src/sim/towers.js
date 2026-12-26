import { AIM_MIN_Y, BOLT_JUMP_RANGE, LIMITS, MINE_CLOSE_SPACING, MINE_SPACING, MINE_TRIGGER, MONSTERS, TICKS_PER_SECOND, TOWERS } from './data.js';
import { ROUTES, addFall, blast, densest, hurt, leadOf, remaining } from './combat.js';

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

// 撃てたら true。撃てないときは間隔を消費しない
const FIRE = {
  missile(run, pad, tower, level, x, y) {
    const targets = aim(run, x, y, level.range);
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
      run.events.push({ type: 'launch', pad, x, y, angle });
      fired = true;
    }
    return fired;
  },

  scatter(run, pad, tower, level, x, y) {
    const targets = aim(run, x, y, level.range);
    if (targets.length === 0) return false;
    const shots = level.shots + run.effects.extraTubes;
    const damage = level.damage * run.effects.damageScale;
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
      run.events.push({ type: 'shot', pad, x, y, tx: x + dx * level.range, ty: y + dy * level.range });
      // 弾は射程の端まで貫き、線の上の敵全部に当たる
      for (let other = 0; other < run.monsters.length && !run.ended; other++) {
        const hit = run.monsters[other];
        if (!hit.alive) continue;
        const along = (hit.x - x) * dx + (hit.y - y) * dy;
        const aside = Math.abs((hit.x - x) * dy - (hit.y - y) * dx);
        if (along < 0 || along > level.range || aside > hit.r + TOWERS.scatter.lineWidth) continue;
        const armor = MONSTERS[hit.kind].armored && !run.perks.pierce ? TOWERS.scatter.armorScale : 1;
        hurt(run, other, damage * armor, dx, dy, false);
      }
    }
    return true;
  },

  frost(run, pad, tower, level, x, y) {
    const targets = aim(run, x, y, level.range);
    if (targets.length === 0) return false;
    const center = run.monsters[targets[0]];
    const radius = level.radius * (1 + run.effects.extraTubes * TOWERS.frost.volleyRadius);
    const cx = center.x;
    const cy = center.y;
    tower.angle = Math.atan2(cy - y, cx - x);
    run.events.push({ type: 'frost', pad, x: cx, y: cy, r: radius });
    for (let slot = 0; slot < run.monsters.length && !run.ended; slot++) {
      const m = run.monsters[slot];
      if (!m.alive) continue;
      const distance = Math.hypot(m.x - cx, m.y - cy);
      if (distance > radius) continue;
      if (level.slow >= m.slow) {
        m.slow = level.slow;
        m.slowTicks = level.slowTicks;
      }
      // 霧が解けた直後にまた止まると、敵が進めず決着しなくなる
      if (run.perks.icelock > 0 && m.frostRest === 0) {
        m.freezeTicks = Math.max(m.freezeTicks, run.perks.icelock);
        m.frostRest = run.perks.icelock + ICELOCK_REST_TICKS;
      }
      const dx = distance > 0 ? (m.x - cx) / distance : 0;
      const dy = distance > 0 ? (m.y - cy) / distance : -1;
      hurt(run, slot, level.damage * run.effects.damageScale, dx, dy, false);
    }
    return true;
  },

  bolt(run, pad, tower, level, x, y) {
    const targets = aim(run, x, y, level.range);
    if (targets.length === 0) return false;
    let slot = targets[0];
    const zap = run.zaps[pad];
    zap.points[0].x = x;
    zap.points[0].y = y;
    zap.count = 1;
    tower.angle = Math.atan2(run.monsters[slot].y - y, run.monsters[slot].x - x);
    const jumps = level.jumps + run.effects.extraTubes;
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
      const chip = m.hp * level.hpShare;
      hurt(run, slot, level.damage * run.effects.damageScale * armor + chip, (point.x - from.x) / distance, (point.y - from.y) / distance, false);
      let next = -1;
      let best = BOLT_JUMP_RANGE;
      for (let other = 0; other < run.monsters.length; other++) {
        const candidate = run.monsters[other];
        if (!candidate.alive || candidate.y < AIM_MIN_Y || hit.includes(other)) continue;
        const gap = Math.hypot(candidate.x - point.x, candidate.y - point.y);
        if (gap <= best) {
          next = other;
          best = gap;
        }
      }
      slot = next;
    }
    run.events.push({ type: 'zap', pad, points: zap.points, count: zap.count });
    return true;
  },

  mine(run, pad, tower, level) {
    const max = level.max + run.perks.mines * level.max;
    let laid = 0;
    for (let i = 0; i < run.mines.length; i++) if (run.mines[i].alive && run.mines[i].pad === pad) laid += 1;
    let placed = 0;
    while (placed <= run.perks.mines && laid + placed < max) {
      // 間隔をあけて置ける点が無ければ詰めて置き、それも無ければ隣の台座の地雷に重ねる
      const spot = freeSpot(run, tower, MINE_SPACING) ?? freeSpot(run, tower, MINE_CLOSE_SPACING)
        ?? freeSpot(run, tower, MINE_CLOSE_SPACING, pad);
      if (!spot) break;
      const index = run.mines.findIndex((mine) => !mine.alive);
      if (index < 0) break;
      const mine = run.mines[index];
      mine.alive = true;
      mine.x = spot.x;
      mine.y = spot.y;
      mine.pad = pad;
      placed += 1;
      run.events.push({ type: 'mineLaid', index, x: spot.x, y: spot.y });
    }
    return placed > 0;
  },

  mortar(run, pad, tower, level, x, y) {
    const targets = aim(run, x, y, level.range);
    if (targets.length === 0) return false;
    const r = level.blast * run.effects.blastScale;
    const m = run.monsters[densest(run, r, targets)];
    const { x: tx, y: ty } = leadOf(run, m, level.flight, TICKS_PER_SECOND);
    const damage = level.damage * run.effects.damageScale;
    if (!addFall(run, level.flight, tx, ty, damage, r, 'mortar')) return false;
    for (let i = 0; i < run.perks.cluster * 4; i++) {
      const angle = (i * Math.PI) / 2 + Math.PI / 4;
      addFall(run, level.flight + CLUSTER_DELAY_TICKS, tx + Math.cos(angle) * CLUSTER_OFFSET, ty + Math.sin(angle) * CLUSTER_OFFSET, damage / 2, r / 2, 'card');
    }
    tower.angle = Math.atan2(ty - y, tx - x);
    run.events.push({ type: 'lob', pad, x, y, tx, ty, ticks: level.flight });
    return true;
  },
};

// pad を渡すと、その台座の地雷とだけ間隔を比べる
function freeSpot(run, tower, spacing, pad = -1) {
  return tower.spots.find((spot) => !run.mines.some((mine) => mine.alive && (pad < 0 || mine.pad === pad)
    && Math.hypot(mine.x - spot.x, mine.y - spot.y) < spacing));
}

// 地雷を置ける道の上の点を、入口に近い順に並べる
export function mineSpots(run, pad, level) {
  const { x, y } = run.stage.pads[pad];
  const { path, lengths } = ROUTES[run.stageIndex];
  const { range } = TOWERS.mine.levels[level - 1];
  const spots = [];
  for (let i = 0; i < lengths.length; i++) {
    for (let done = 0; done < lengths[i]; done += SPOT_STEP) {
      const t = done / lengths[i];
      const spot = { x: path[i].x + (path[i + 1].x - path[i].x) * t, y: path[i].y + (path[i + 1].y - path[i].y) * t };
      if (spot.y >= AIM_MIN_Y && Math.hypot(spot.x - x, spot.y - y) <= range) spots.push(spot);
    }
  }
  return spots;
}

export function fireTowers(run) {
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
    if (!FIRE[tower.type](run, pad, tower, level, x, y)) continue;
    // 弾の増えない種類は、一斉発射で間隔が縮む
    const rate = 1 + run.effects.extraTubes * (TOWERS[tower.type].volleyRate ?? 0);
    tower.cooldown = Math.round(level.interval / rate) - 1;
    if (tower.type === 'bolt' && run.perks.rebound) tower.echo = ECHO_DELAY_TICKS;
  }
}

export function updateMines(run) {
  for (let index = 0; index < run.mines.length && !run.ended; index++) {
    const mine = run.mines[index];
    if (!mine.alive) continue;
    const trodden = run.monsters.some((m) => m.alive && !m.flying && Math.hypot(m.x - mine.x, m.y - mine.y) <= m.r + MINE_TRIGGER);
    if (!trodden) continue;
    mine.alive = false;
    run.events.push({ type: 'mineGone', index });
    const level = TOWERS.mine.levels[run.towers[mine.pad].level - 1];
    blast(run, mine.x, mine.y, level.blast * run.effects.blastScale, level.damage * run.effects.damageScale, 'mine');
  }
}

export function moveMissiles(run) {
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
      const level = TOWERS.missile.levels[missile.level - 1];
      const r = level.blast * run.effects.blastScale;
      const damage = level.damage * run.effects.damageScale;
      blast(run, missile.aimX, missile.aimY, r, damage, 'missile');
      if (run.ended) return;
      if (run.perks.twin > 0) addFall(run, TWIN_DELAY_TICKS, missile.aimX, missile.aimY, damage * run.perks.twin, r, 'card');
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
