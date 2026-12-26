// 道の上の位置と、ダメージ・爆発。設置物とスキルとカードで共有する
import { CARD_FALLS, CRUMBLE, FIELD, FORT, LIMITS, MONSTERS, STAGES, TOWERS } from './data.js';

export const ROUTES = STAGES.map(({ path }) => {
  const lengths = path.slice(1).map((to, i) => Math.hypot(to.x - path[i].x, to.y - path[i].y));
  return { path, lengths, total: lengths.reduce((sum, length) => sum + length, 0) };
});
export const FLY_SPAWN_Y = -20;
const CHILD_SPACING = 12;
const KNOCK_DISTANCE = 14;
const KNOCK_TICKS = 8;
const KNOCK_TIRE = 0.022;
const CHAIN_DELAY_TICKS = 6;
const DENSEST_SAMPLES = 40;

export function routeLength(route, m) {
  return m.flying ? Math.hypot(FORT.x - m.startX, FORT.y - FLY_SPAWN_Y) : route.total;
}

export function place(route, m) {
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

export function remaining(route, m) {
  return routeLength(route, m) - m.progress;
}

// ticks 後にいる位置を run.lead に入れる。溜めと突進は、ならした速さで見込む
export function leadOf(run, m, ticks, ticksPerSecond) {
  const lead = run.lead;
  lead.flying = m.flying;
  lead.startX = m.startX;
  lead.lane = m.lane;
  const moving = Math.max(0, ticks - m.freezeTicks);
  const { speed, chargeTicks, dashTicks } = MONSTERS[m.kind];
  const average = chargeTicks ? (speed * dashTicks) / (chargeTicks + dashTicks) : speed;
  // 移動より前に残り tick が減るので、遅いままなのは slowTicks - 1 回目の移動まで
  const slowed = Math.max(0, Math.min(ticks, m.slowTicks - 1) - m.freezeTicks);
  lead.progress = m.progress + (average * run.stage.speedRate * (moving - m.slow * slowed)) / ticksPerSecond;
  place(ROUTES[run.stageIndex], lead);
  return lead;
}

// 半径の中の仲間が一番多いモンスターの slot。位置を見込むときは ticks を渡す
export function densest(run, radius, slots) {
  let best = -1;
  let bestCount = 0;
  // 大群では、間引いた候補だけを調べる
  const step = Math.ceil(slots.length / DENSEST_SAMPLES);
  for (let i = 0; i < slots.length; i += step) {
    const a = run.monsters[slots[i]];
    let count = 0;
    for (let j = 0; j < run.monsters.length; j++) {
      const b = run.monsters[j];
      if (b.alive && (a.x - b.x) ** 2 + (a.y - b.y) ** 2 <= radius * radius) count += 1;
    }
    if (count > bestCount) {
      best = slots[i];
      bestCount = count;
    }
  }
  return best;
}

export function end(run, won) {
  run.ended = true;
  run.won = won;
  run.offer = null;
  run.events.push({ type: 'end', won });
}

function queueChain(run, x, y) {
  if (run.chainCount === LIMITS.chains) return;
  const chain = run.chains[(run.chainHead + run.chainCount) % LIMITS.chains];
  chain.x = x;
  chain.y = y;
  chain.tick = run.tick + CHAIN_DELAY_TICKS;
  run.chainCount += 1;
}

// 遅れて爆発するもの。空きが無ければ捨てる
export function addFall(run, ticks, x, y, damage, r, kind) {
  // カードの爆発が枠を使い切って、設置物とスキルが撃てなくならないようにする
  if (kind === 'card' && run.falls.filter((fall) => fall.alive && fall.kind === 'card').length >= CARD_FALLS) return false;
  const fall = run.falls.find((candidate) => !candidate.alive);
  if (!fall) return false;
  fall.alive = true;
  fall.tick = run.tick + ticks;
  fall.x = x;
  fall.y = y;
  fall.damage = damage;
  fall.r = r;
  fall.kind = kind;
  return true;
}

// 押し戻すのは爆発だけ
export function hurt(run, slot, base, dx, dy, isBlast, crumbled = false) {
  const m = run.monsters[slot];
  const damage = m.slow > 0 ? base * TOWERS.frost.chillScale : base;
  const type = MONSTERS[m.kind];
  const { perks } = run;
  run.dealt += Math.min(m.hp, damage);
  m.hp = Math.max(0, m.hp - damage);
  const killed = m.hp === 0;
  run.events.push({ type: 'hit', slot, kind: m.kind, x: m.x, y: m.y, dx, dy, killed, blast: isBlast, crumbled });
  if (!killed) {
    if (!isBlast) return false;
    m.knockTicks = KNOCK_TICKS;
    // 押されるほど踏ん張る。硬い群れを押し続けて決着しなくなるのを防ぐ
    m.knockStep = (KNOCK_DISTANCE * (1 + perks.push) * (1 - type.resist)) / KNOCK_TICKS / (1 + KNOCK_TIRE * m.knocks);
    m.knocks += 1;
    m.staggered = true;
    return false;
  }
  m.alive = false;
  run.killed += 1;
  const { worth } = run.stage;
  // 1 枚に満たない分は、次に倒したときまでためる
  run.coinRest += type.coins * (1 + perks.bounty) * run.stage.coinWorth;
  const coins = Math.floor(run.coinRest + 1e-9);
  if (coins > 0) {
    run.coinRest -= coins;
    run.coins += coins;
    run.coinsEarned += coins;
    run.events.push({ type: 'coin', x: m.x, y: m.y, amount: coins });
  }
  for (const skill of run.skills) {
    skill.charge = Math.min(skill.need, skill.charge + (1 + perks.charge) * worth);
    skill.ready = skill.charge >= skill.need;
  }
  for (let i = 0; i < (type.splitCount ?? 0); i++) {
    run.pendingChildren.push({ kind: type.splitInto, progress: Math.max(0, m.progress - i * CHILD_SPACING), fromSlot: slot, wave: m.wave });
  }
  if (run.effects.chainChance > 0 && run.chainRng() < run.effects.chainChance) queueChain(run, m.x, m.y);
  if (perks.shatter > 0 && m.slow > 0) {
    addFall(run, CHAIN_DELAY_TICKS, m.x, m.y, perks.shatter * run.effects.damageScale, perks.shatterBlast * run.effects.blastScale, 'card');
  }
  if (perks.starChance > 0 && run.procRng() < perks.starChance * worth) {
    const x = Math.max(0, Math.min(FIELD.w, m.x));
    if (addFall(run, perks.starTicks, x, m.y, perks.starDamage * run.effects.damageScale, perks.starBlast * run.effects.blastScale, 'card')) {
      run.events.push({ type: 'meteorDrop', x, y: m.y, ticks: perks.starTicks });
    }
  }
  return true;
}

// damage と r は、研究の倍率を掛けたあとの値
export function blast(run, x, y, r, damage, kind) {
  const crumbles = run.effects.crumble && CRUMBLE.kinds.includes(kind);
  run.events.push({ type: 'explode', x, y, r, power: r / TOWERS.missile.levels[0].blast, kind });
  for (let slot = 0; slot < run.monsters.length && !run.ended; slot++) {
    const m = run.monsters[slot];
    if (!m.alive) continue;
    const offX = m.x - x;
    const offY = m.y - y;
    const square = offX * offX + offY * offY;
    if (square > r * r) continue;
    const distance = Math.sqrt(square);
    const dx = distance > 0 ? (m.x - x) / distance : 0;
    const dy = distance > 0 ? (m.y - y) / distance : -1;
    const crumbled = crumbles && m.freezeTicks > 0;
    hurt(run, slot, crumbled ? damage * CRUMBLE.scale : damage, dx, dy, true, crumbled);
  }
}

export function landFalls(run) {
  for (let i = 0; i < run.falls.length && !run.ended; i++) {
    const fall = run.falls[i];
    if (!fall.alive || fall.tick > run.tick) continue;
    fall.alive = false;
    blast(run, fall.x, fall.y, fall.r, fall.damage, fall.kind);
  }
}

// 待ち時間は一定なので、積んだ順に起きる
export function explodeChains(run) {
  const { damage, blast: radius } = TOWERS.missile.levels[0];
  while (!run.ended && run.chainCount > 0 && run.chains[run.chainHead].tick <= run.tick) {
    const { x, y } = run.chains[run.chainHead];
    run.chainHead = (run.chainHead + 1) % LIMITS.chains;
    run.chainCount -= 1;
    blast(run, x, y, radius * run.effects.blastScale, damage * run.effects.damageScale, 'chain');
  }
}
