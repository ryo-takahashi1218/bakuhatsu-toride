// 道の上の位置と、ダメージ・爆発。設置物とスキルとカードで共有する
import { boostOf } from './endless.js';
import { onChain, onFell } from './triggers.js';
import { bounceShell, onCrit, onKill, onLand } from './procs.js';
import { CARD_FALLS, CRUMBLE, ENDLESS, FIELD, LIMITS, MONSTERS, STAGES, TOWERS } from './data.js';

export const ROUTES = [...STAGES, ENDLESS].map(({ path }) => {
  const lengths = path.slice(1).map((to, i) => Math.hypot(to.x - path[i].x, to.y - path[i].y));
  return { path, lengths, total: lengths.reduce((sum, length) => sum + length, 0) };
});
const CHILD_SPACING = 12;
const KNOCK_DISTANCE = 14;
const KNOCK_TICKS = 8;
const KNOCK_TIRE = 0.022;
// この回数を超えて押された敵は、押されない間が 1 回ごとに延びる
export const KNOCK_BRACE = { from: 60, step: 0.5, max: 60 };
const CHAIN_DELAY_TICKS = 6;
const CHAIN_MERGE = 20;
const DENSEST_SAMPLES = 40;
const DENSEST_MARGIN = 1.25;
const LOW_HP = 0.3;
const CROWD = 100;
const CHIP_MAX = 0.5;
const CHIP_TIMES = 20;
const LOCK_MAX = 5;
const PER_HIT_MAX = 30;
// 続いた誘爆で、広さと威力が増える回数
const CHAIN_GROWS = 10;
// 節が足した攻撃。敵を押さず、ほかの節も起こさない
const ADDED = new Set(['burst', 'ice', 'hop', 'small', 'shell', 'split', 'fork', 'ember', 'crit', 'ring', 'icicle', 'spark', 'ric', 'ball', 'gun', 'shrapnel', 'triple', 'over', 'firework', 'orb', 'wire', 'thunder', 'shard', 'spike', 'second', 'cross', 'twin']);

export function chill(m, slow, ticks) {
  if (slow < m.slow) return;
  m.slow = slow;
  m.slowTicks = Math.max(m.slowTicks, ticks);
}

// もっと強く冷えている敵には、足取りの重さとして重ねる。冷えに隠れて効かなくならないようにする
export function dragDown(m, slow, ticks) {
  if (slow >= m.slow) {
    chill(m, slow, ticks);
    return;
  }
  m.drag = Math.max(m.drag, slow);
  m.dragTicks = Math.max(m.dragTicks, ticks);
}

// 予備の節があると、2 回分までためておける
export function fill(skill, amount) {
  skill.charge = Math.min(skill.need * skill.stock, skill.charge + amount);
  skill.ready = skill.charge >= skill.need;
}

export function place(route, m) {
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
  return route.total - m.progress;
}

// ticks 後にいる位置を run.lead に入れる。溜めと突進は、ならした速さで見込む
export function leadOf(run, m, ticks, ticksPerSecond) {
  const lead = run.lead;
  lead.lane = m.lane;
  const moving = Math.max(0, ticks - m.freezeTicks);
  const { speed, chargeTicks, dashTicks } = MONSTERS[m.kind];
  const average = chargeTicks ? (speed * dashTicks) / (chargeTicks + dashTicks) : speed;
  // 移動より前に残り tick が減るので、遅いままなのは slowTicks - 1 回目の移動まで
  const until = (left) => Math.max(0, Math.min(ticks, left - 1) - m.freezeTicks);
  const slowed = until(m.slowTicks);
  const dragged = until(m.dragTicks);
  const lost = m.slow * slowed + m.drag * dragged - m.slow * m.drag * Math.min(slowed, dragged);
  lead.progress = m.progress + (average * run.stage.speedRate * (moving - lost)) / ticksPerSecond;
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
    // 候補は砦に近い順。はっきり多いときだけ奥を狙う。わずかな差で奥を選ぶと、射程が伸びるほど手前の敵を通してしまう
    if (count > bestCount * DENSEST_MARGIN) {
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
  chain.generation = run.chainGeneration + 1;
  run.chainCount += 1;
}

// 遅れて爆発するもの。空きが無ければ捨てる
export function addFall(run, ticks, x, y, damage, r, kind, progress = 0) {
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
  fall.progress = progress;
  return true;
}

// 押し戻すのは爆発だけ。origin は攻撃の種類。share は、残り HP から削る割合
export function hurt(run, slot, base, dx, dy, isBlast, crumbled = false, origin = '', share = 0) {
  const m = run.monsters[slot];
  const { effects } = run;
  const added = ADDED.has(origin);
  let scale = m.slow > 0 ? TOWERS.frost.chillScale * effects.slowScale : 1;
  if (run.crowd >= CROWD) scale *= effects.crowdScale;
  if (run.sixKinds) scale *= effects.six;
  if (m.markTicks > 0) scale *= effects.shotMark;
  scale *= 1 + effects.crack * m.cracks;
  if (m.hp === m.maxHp) scale *= effects.freshScale;
  const type = MONSTERS[m.kind];
  if (m.hp <= m.maxHp * LOW_HP) scale *= effects.lowScale;
  if (type.armored) scale *= effects.armoredScale;
  if (m.freezeTicks > 0) scale *= effects.frozenScale;
  if (origin === 'mine' && m.slow > 0) scale *= effects.slipScale;
  if (origin === 'missile') {
    if (m.markTicks > 0) scale *= effects.markScale;
    scale *= 1 + effects.lock * m.locks;
    m.locks = Math.min(LOCK_MAX, m.locks + 1);
  }
  const crit = !added && effects.critChance > 0 && run.critRng() < effects.critChance;
  // 敵の状態の倍率は、節が足す爆発が当たるときにも掛かるので、渡す威力には入れない
  const plain = crit ? base * effects.critScale : base;
  const own = plain * scale;
  if (crit) onCrit(run, m, plain);
  // 割合で削る分は、残り HP の半分までで、その攻撃の威力の CHIP_TIMES 倍まで。どんなに硬い敵も同じ手数で倒せるのを防ぐ
  const damage = own + Math.min(m.hp * Math.min(CHIP_MAX, share * scale), own * CHIP_TIMES);
  const { perks } = run;
  const extra = own - m.hp;
  run.dealt += Math.min(m.hp, damage);
  m.hp = Math.max(0, m.hp - damage);
  if (m.hp <= m.maxHp * effects.execute) m.hp = 0;
  const killed = m.hp === 0;
  run.events.push({ type: 'hit', slot, kind: m.kind, x: m.x, y: m.y, dx, dy, killed, blast: isBlast, crumbled });
  if (!killed) {
    if (!isBlast || added || m.knockRest > 0) return false;
    m.knockTicks = KNOCK_TICKS;
    // 押されるほど踏ん張る。硬い群れを押し続けて決着しなくなるのを防ぐ
    m.knockStep = (KNOCK_DISTANCE * (1 + perks.push) * (1 - type.resist)) / KNOCK_TICKS / (1 + KNOCK_TIRE * m.knocks);
    m.knocks += 1;
    if (m.knocks > KNOCK_BRACE.from) m.knockRest = KNOCK_TICKS + Math.min(KNOCK_BRACE.max, Math.ceil((m.knocks - KNOCK_BRACE.from) * KNOCK_BRACE.step));
    m.staggered = true;
    return false;
  }
  m.alive = false;
  run.killed += 1;
  const { worth } = run.stage;
  // 1 枚に満たない分は、次に倒したときまでためる
  run.coinRest += type.coins * (1 + perks.bounty) * effects.killCoins * run.stage.coinWorth * (origin === 'scatter' ? effects.shotCoins : 1);
  const coins = Math.floor(run.coinRest + 1e-9);
  if (coins > 0) {
    run.coinRest -= coins;
    run.coins += coins;
    run.coinsEarned += coins;
    run.events.push({ type: 'coin', x: m.x, y: m.y, amount: coins });
  }
  for (const skill of run.skills) {
    fill(skill, (1 + perks.charge) * worth);
  }
  for (let i = 0; i < (type.splitCount ?? 0); i++) {
    run.pendingChildren.push({ kind: type.splitInto, progress: Math.max(0, m.progress - i * CHILD_SPACING), fromSlot: slot, wave: m.wave });
  }
  if (run.effects.chainChance > 0 && run.chainRng() < run.effects.chainChance) queueChain(run, m.x, m.y);
  if (!added) onKill(run, m, plain);
  onFell(run, m, origin, added, extra, dx, dy);
  if (perks.shatter > 0 && m.slow > 0) {
    addFall(run, CHAIN_DELAY_TICKS, m.x, m.y, perks.shatter * run.effects.damageScale * boostOf(run), perks.shatterBlast * run.effects.blastScale, 'card');
  }
  if (perks.starChance > 0 && run.procRng() < perks.starChance * worth) {
    const x = Math.max(0, Math.min(FIELD.w, m.x));
    if (addFall(run, perks.starTicks, x, m.y, perks.starDamage * run.effects.damageScale * boostOf(run), perks.starBlast * run.effects.blastScale, 'card')) {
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
    const center = kind === 'mortar' ? 1 + run.effects.center * (1 - distance / r) : 1;
    hurt(run, slot, (crumbled ? damage * CRUMBLE.scale : damage) * center, dx, dy, true, crumbled, kind);
  }
}

// 密集ごろし：巻きこむ数が多いほど強い
function crowded(run, { x, y, r }) {
  if (run.effects.perHit === 0) return 1;
  let count = 0;
  for (const m of run.monsters) if (m.alive && (m.x - x) ** 2 + (m.y - y) ** 2 <= r * r) count += 1;
  return 1 + run.effects.perHit * Math.min(PER_HIT_MAX, count);
}

export function landFalls(run) {
  for (let i = 0; i < run.falls.length && !run.ended; i++) {
    const fall = run.falls[i];
    if (!fall.alive || fall.tick > run.tick) continue;
    fall.alive = false;
    blast(run, fall.x, fall.y, fall.r, fall.damage * (fall.kind === 'mortar' ? crowded(run, fall) : 1), fall.kind);
    onLand(run, fall.kind, fall.x, fall.y, fall.damage);
    if (fall.kind === 'mortar') bounceShell(run, fall.progress, fall.r, fall.damage);
  }
}

// 待ち時間は一定なので、積んだ順に起きる
// 同じ tick にすぐそばで起きる誘爆は、威力を足して 1 つにする。群れが固まったときに、当たりの数があふれないように
export function explodeChains(run) {
  const { damage, blast: radius } = TOWERS.missile.levels[0];
  const groups = [];
  while (run.chainCount > 0 && run.chains[run.chainHead].tick <= run.tick) {
    const { x, y, generation } = run.chains[run.chainHead];
    run.chainHead = (run.chainHead + 1) % LIMITS.chains;
    run.chainCount -= 1;
    const grow = 1 + run.effects.chainGrow * Math.min(CHAIN_GROWS, generation - 1);
    const power = damage * run.effects.of.chain.damage * grow;
    const near = groups.find((group) => (group.x - x) ** 2 + (group.y - y) ** 2 <= CHAIN_MERGE ** 2);
    if (near) {
      near.power += power;
      near.count += 1;
      near.grow = Math.max(near.grow, grow);
      near.generation = Math.max(near.generation, generation);
    } else groups.push({ x, y, power, grow, generation, count: 1 });
  }
  for (const { x, y, power, grow, generation, count } of groups) {
    if (run.ended) return;
    run.chainGeneration = generation;
    blast(run, x, y, radius * run.effects.of.chain.radius * grow, power, 'chain');
    run.chainGeneration = 0;
    if (run.ended) return;
    onLand(run, 'chain', x, y, power);
    for (let i = 0; i < count; i++) onChain(run, x, y, power / count);
  }
}
