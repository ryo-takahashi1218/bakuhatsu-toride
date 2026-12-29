// 買ったぶんを合わせた効き目を、節の説明と同じ文で書く
import { TOWERS } from '../sim/data.js';
import { BOOST } from '../sim/endless.js';
import { TOP, amountAt, doubling } from '../sim/research.js';
import { formatAmount } from './number.js';

const round = (value) => Number(value.toFixed(value >= 10 ? 1 : 2));
const show = (value) => (value >= 1000 ? formatAmount(value) : String(round(value)));
const times = (value) => `${show(Math.min(TOP, value))} 倍`;

// 1 段ごとの数をそのまま掛けられない節
const SPECIAL = {
  master: (level) => `全部の威力 ${times(1.25 ** level)}、砦の HP +${show(25 * level)}`,
  fort_regen: (level) => `ウェーブごとに、砦の HP を ${3 * level} と ${level}% 回復`,
  core_echo: (level) => `${120 - 12 * level} 体倒すたびに全部が一斉に撃つ`,
  fr_snow: (level) => `撃った所に雪が ${show(1 + 0.4 * level)} 秒残る`,
  cb_rocket: (level) => {
    const chance = Math.round(level * 30);
    return chance > 100 ? `地雷が爆発すると 1 本、さらに ${chance - 100}% で 2 本目のミサイルが飛び出す` : `地雷が爆発すると ${chance}% でミサイルが飛び出す`;
  },
};

export function totalText(item, level) {
  if (SPECIAL[item.id]) return SPECIAL[item.id](level);
  const { effect, amount } = item;
  const step = Math.abs(amount);
  const scale = doubling(item, level);
  const percent = `${round(step * 100)}%`;
  if (effect.includes(`×${1 + step}`)) return effect.replace(` ×${1 + step}`, ` ${times((1 + step) ** level)}`);
  if (item.doubles && effect.includes(` +${percent}`)) return effect.replace(` +${percent}`, ` ${times((1 + amountAt(item, level)) * scale)}`);
  const total = Math.min(TOP, Math.abs(amountAt(item, level)) * scale);
  if (effect.includes(percent)) return effect.replace(percent, `${show(total * 100)}%`);
  // 「6 回に 1 回、弾が 1 発多く」のように同じ数が 2 つある文では、後ろが効き目
  const at = effect.lastIndexOf(String(step));
  return effect.slice(0, at) + show(total) + effect.slice(at + String(step).length);
}

// 1 秒に出す威力。弾の数が増える種類は、買った節の分の弾も数える
function firepower({ damage, interval, tubes, shots }, { effects, perks }) {
  const bullets = tubes ? tubes + effects.extraTubes + perks.salvo : shots ? shots + effects.extraTubes : 1;
  return (damage * bullets) / interval;
}

// 強化した直後の設置物が、強化の前の何倍になったか
export function upgradeText(run, { type, level, extra }) {
  const { levels } = TOWERS[type];
  const gain = extra > 0 ? BOOST.damage : firepower(levels[level - 1], run) / firepower(levels[level - 2], run);
  return `威力 ${times(Math.round(gain * 100) / 100)}`;
}
