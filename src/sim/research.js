import { SKILLS, TOWERS } from './data.js';
import { NODES } from './nodes.js';

export { BRANCHES } from './nodes.js';

// 持ち分・値段・HP・威力の上限。これより上は桁が壊れる前に切る
export const TOP = 1e100;
export const MAX_LEVEL = 9999;
// 上限のない節で、段の目安として costs に並べる数。前の版で最大だった段は変えない
const LISTED = { power: 8, funds: 4, wall: 4 };
const LISTED_ENDLESS = 10;

const KINDS = { ...Object.fromEntries(Object.keys(TOWERS).map((id) => [id, 'tower'])), ...Object.fromEntries(Object.keys(SKILLS).map((id) => [id, 'skill'])), crumble: 'combo' };

export function priceOf({ cost, growth, tail }, level) {
  const from = tail?.from ?? Infinity;
  return Math.min(TOP, Math.round(cost * growth ** Math.min(level, from) * (tail?.growth ?? 1) ** Math.max(0, level - from)));
}

// max が null なら上限なし。costs は、その節の最初のほうの段の値段
export const RESEARCH = NODES.map((node) => ({
  ...node,
  kind: KINDS[node.id] ?? 'boost',
  effect: node.desc,
  needsCleared: node.cleared ?? 0,
  costs: Array.from({ length: node.max ?? LISTED[node.id] ?? LISTED_ENDLESS }, (_, level) => priceOf(node, level)),
}));
const BY_ID = new Map(RESEARCH.map((item) => [item.id, item]));

export const maxLevel = (item) => item.max ?? MAX_LEVEL;

function levelOf(research, item) {
  const level = Math.floor(Number(research[item.id]) || 0);
  return Math.max(0, Math.min(level, maxLevel(item)));
}

// 効果の計算では親を見ない。保存データの読み直しを単純にするため
export function researchUnlocked(research, id, cleared = 0) {
  const item = BY_ID.get(id);
  if (!item) return false;
  // 親子が変わる前の保存にある、買ってある節は閉じない
  if (levelOf(research, item) > 0) return true;
  if (cleared < item.needsCleared) return false;
  return [item.parent, ...(item.needs ?? [])].every((other) => other === null || levelOf(research, BY_ID.get(other)) > 0);
}

// 買った設置物かスキルの id。並びは TOWERS・SKILLS の順
export function ownedIds(research, table) {
  return Object.keys(table).filter((id) => BY_ID.has(id) && levelOf(research, BY_ID.get(id)) > 0);
}

// どの設置物を使っていても効く節。クリアまでは、これを先に買うと早く勝てる（docs/adr/0031）
export const WIDE = new Set(['power', 'blast', 'chain', 'volley', 'funds', 'wall', 'master']);

export function researchCost(research, id) {
  const item = BY_ID.get(id);
  if (!item) return null;
  const level = levelOf(research, item);
  return level >= maxLevel(item) ? null : priceOf(item, level);
}

// 段を掛けた量。doubles の段数ごとに 2 倍になる節は、その倍率も返す
export const amountAt = ({ amount = 0 }, level) => amount * level;
const STACK_NODES = 10;
export const doubling = ({ doubles }, level) => (doubles ? 2 ** Math.floor(level / doubles) : 1);

const MASTER_HP = 25;
const REGEN_SHARE = 0.01;
const EMBER = {
  missile: ['ms_ember', 36, 2], bomb: ['as_ember', 34, 3], meteor: ['mt_ember', 80, 4],
  chain: ['chain_fire', 34, 1.5], mine: ['mi_ember', 30, 3], mortar: ['mo_ember', 46, 3],
};
const CRIT_SCALE = 3;

export function researchEffects(research) {
  const levels = {};
  for (const item of RESEARCH) levels[item.id] = levelOf(research, item);
  const add = (id) => amountAt(BY_ID.get(id), levels[id]);
  const scale = (id) => Math.min(TOP, (1 + add(id)) * doubling(BY_ID.get(id), levels[id]));
  const plus = (id) => Math.min(TOP, add(id) * doubling(BY_ID.get(id), levels[id]));
  const power = (id) => (1 + BY_ID.get(id).amount) ** levels[id];
  const owned = RESEARCH.filter(({ id }) => levels[id] > 0).length;
  const stacked = 1 + add('core_stack') * Math.floor(owned / STACK_NODES);
  const damageScale = Math.min(TOP, scale('power') * power('master') * stacked);
  const blastScale = 1 + add('blast');
  const rate = 1 + add('core_quick');
  const item = (damage, radius, own, range, master) => ({
    range: (1 + add('core_reach')) * (range ? 1 + add(range) : 1),
    damage: Math.min(TOP, damageScale * scale(damage) * (master ? power(master) : 1)),
    radius: blastScale * (radius ? 1 + add(radius) : 1),
    rate: own ? rate * (1 + add(own)) : rate,
  });
  return {
    levels,
    extraTubes: add('volley'),
    damageScale,
    blastScale,
    of: {
      missile: item('ms_dmg', 'ms_radius', 'ms_rate', 'ms_range', 'ms_master'),
      scatter: item('sc_dmg', null, 'sc_rate', 'sc_range', 'sc_master'),
      // 広がるのは凍える範囲だけで、大爆発は効かない
      frost: { ...item('fr_dmg', null, 'fr_rate', null, 'fr_master'), radius: 1 + add('fr_radius') },
      bolt: item('bo_dmg', null, 'bo_rate', 'bo_range', 'bo_master'),
      mine: item('mi_dmg', 'mi_radius', 'mi_rate', 'mi_range', 'mi_master'),
      mortar: item('mo_dmg', 'mo_radius', 'mo_rate', 'mo_range', 'mo_master'),
      airstrike: item('as_dmg', 'as_radius', null, null, 'as_master'),
      meteor: item('mt_dmg', 'mt_radius', null, null, 'mt_master'),
      chain: item('chain_power', 'chain_radius'),
    },
    critChance: add('core_crit'),
    critScale: CRIT_SCALE + add('core_critdmg'),
    critBlast: add('core_critblast'),
    lowScale: 1 + add('core_finish'),
    armoredScale: 1 + add('core_giant'),
    frozenScale: 1 + add('fz_brittle'),
    slipScale: 1 + add('cb_slip'),
    chainGrow: add('chain_grow'),
    leakScale: 1 + add('fort_armor'),
    buildCost: 1 + add('coin_build'),
    upgradeCost: 1 + add('coin_up'),
    freshScale: 1 + add('core_first'),
    markScale: 1 + add('cb_mark'),
    chainChance: add('chain'),
    extraCoins: Math.min(TOP, add('funds')),
    extraHp: Math.min(TOP, add('wall') + levels.master * MASTER_HP),
    regen: add('fort_regen'),
    regenShare: levels.fort_regen * REGEN_SHARE,
    killCoins: scale('coin_kill'),
    waveCoins: plus('coin_wave'),
    gain: { cores: 1 + add('gain_core'), gears: 1 + add('gain_gear'), gems: 1 + add('gain_gem'), win: 1 + add('gain_win') },
    lineWidth: add('sc_width'),
    jumps: add('bo_jump'),
    needScale: { airstrike: 1 + add('as_need'), freeze: 1 + add('fz_need'), meteor: 1 + add('mt_need') },
    stocks: { airstrike: 1 + add('as_stock'), freeze: 1 + add('fz_stock'), meteor: 1 + add('mt_stock') },
    bombs: add('as_count'),
    freezeSeconds: add('fz_time'),
    freezeDamage: Math.min(TOP, plus('fz_dmg') * damageScale),
    crumble: levels.crumble > 0,
    embers: Object.fromEntries(Object.entries(EMBER).map(([kind, [id, r, seconds]]) => [kind, { share: add(id), r, seconds }])),
    split: add('ms_split'),
    hop: add('ms_hop'),
    burst: add('sc_burst'),
    snowSeconds: levels.fr_snow > 0 ? 1 + add('fr_snow') : 0,
    spreadRadius: add('fr_spread'),
    fork: add('bo_fork'),
    mineHop: add('mi_hop'),
    bounce: add('mo_bounce'),
    shatter: add('fz_shatter'),
    smallMeteors: add('mt_small'),
    snowChance: add('cb_snow'),
    iceShare: add('cb_zapice'),
    salvoRate: add('core_salvo'),
    windRate: add('fz_wind'),
    rodRate: add('cb_rod'),
    far: add('ms_far'),
    lock: add('ms_lock'),
    ace: add('ms_ace'),
    fireRing: add('ms_ring'),
    heat: add('sc_heat'),
    armorScale: add('sc_armor'),
    ricochet: add('sc_ric'),
    fan: add('sc_fan'),
    slowTime: 1 + add('fr_time'),
    slow: add('fr_slow'),
    aura: add('fr_aura'),
    icicles: add('fr_icicle'),
    hpShare: add('bo_share'),
    endSpark: add('bo_end'),
    ball: add('bo_ball'),
    mineMax: add('mi_max'),
    shards: add('mi_shard'),
    mineAgain: add('mi_again'),
    firstMines: add('mi_start'),
    flight: 1 + add('mo_fast'),
    triple: add('mo_triple'),
    supply: Math.min(TOP, add('as_supply')),
    gun: add('as_gun'),
    thawSeconds: add('fz_after'),
    secondFreeze: add('fz_wave'),
    shockRing: add('mt_ring'),
    rocketChance: add('cb_rocket'),
    magnet: add('cb_magnet'),
    airMines: add('cb_airmine'),
    iceShell: add('cb_iceshell'),
    shrapnel: add('cb_shrapnel'),
    call: add('cb_call'),
    crowdScale: 1 + add('core_crowd'),
    execute: add('core_exec'),
    overkill: add('core_over'),
    chainShow: add('chain_ten'),
    chainRocket: add('chain_shot'),
    refire: add('core_double'),
    echo: -add('core_echo'),
    revenge: Math.min(TOP, add('fort_revenge') * damageScale),
    mud: add('fort_mud'),
    standShare: add('fort_stand'),
    freeBuilds: add('coin_tower'),
    goldCoins: Math.min(TOP, add('coin_gold')),
    moreCards: add('card_more'),
    goldCard: add('card_gold'),
    mushroom: add('ms_mush'),
    chase: add('ms_chase'),
    mirv: add('ms_mirv'),
    rain: add('ms_rain'),
    missileSpeed: 1 + add('ms_speed'),
    missilePull: add('ms_pull'),
    shotMark: 1 + add('sc_mark'),
    splitShot: add('sc_split'),
    backShot: add('sc_back'),
    spin: add('sc_spin'),
    shotCoins: 1 + add('sc_coin'),
    crack: add('fr_crack'),
    slowScale: 1 + add('fr_brittle'),
    orb: add('fr_orb'),
    deepFreeze: add('fr_deep'),
    thawBurst: add('fr_burst'),
    idle: add('bo_idle'),
    boltCharge: add('bo_skill'),
    backBolt: add('bo_same'),
    net: add('bo_net'),
    thunder: add('bo_sky'),
    stunChance: add('bo_stun'),
    aged: add('mi_old'),
    king: add('mi_king'),
    minePull: add('mi_magnet'),
    stick: add('mi_stick'),
    perHit: add('mo_crowd'),
    center: add('mo_core'),
    shardRain: add('mo_shell'),
    gifts: add('mo_gift'),
    quake: add('mo_quake'),
    bigShell: add('mo_big'),
    lastBomb: add('as_end'),
    secondStrike: add('as_second'),
    cross: add('as_cross'),
    glacier: add('fz_glacier'),
    spikes: add('fz_spike'),
    saveSeconds: add('fz_save'),
    meteorCores: add('mt_core'),
    trail: add('mt_trail'),
    meteorPull: add('mt_pull'),
    twin: add('mt_twin'),
    storm: add('cb_storm'),
    wire: add('cb_wire'),
    meteorRate: add('cb_heat'),
    six: 1 + add('cb_six'),
    finale: add('cb_finale'),
    gunDamage: Math.min(TOP, add('fort_gun') * damageScale),
  };
}
