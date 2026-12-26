import { STAGES } from '../sim/data.js';
import { RESEARCH } from '../sim/research.js';

export const SAVE_KEY = 'monster-td-save-v1';

function countOf(value, max) {
  return Number.isFinite(value) ? Math.max(0, Math.min(Math.floor(value), max)) : 0;
}

function researchOf(research) {
  const levels = RESEARCH.map(({ id, costs }) => [id, countOf(research?.[id], costs.length)]);
  return Object.fromEntries(levels.filter(([, level]) => level > 0));
}

export function normalizeSave(data) {
  return {
    guides: {
      build: data?.guides?.build === true,
      upgrade: data?.guides?.upgrade === true,
      // あとから足した案内は、済んだときだけ持つ
      ...(data?.guides?.tray === true && { tray: true }),
      ...(data?.guides?.skill === true && { skill: true }),
    },
    cores: countOf(data?.cores, Number.MAX_SAFE_INTEGER),
    gears: countOf(data?.gears, Number.MAX_SAFE_INTEGER),
    gems: countOf(data?.gems, Number.MAX_SAFE_INTEGER),
    research: researchOf(data?.research),
    cleared: countOf(data?.cleared, STAGES.length),
    played: data?.played === true,
    calm: data?.calm === true,
    ...(data?.muted === true && { muted: true }),
  };
}

// 壊れた保存や localStorage が使えない環境では、初めての状態にする
export function loadSave() {
  let data = null;
  try {
    data = JSON.parse(localStorage.getItem(SAVE_KEY));
  } catch {}
  return normalizeSave(data);
}

export function writeSave(save) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // 保存できなくても遊べるようにする
  }
}

// 案内が guides の参照を持ち続けるので、中身だけを入れ替える
export function replaceSave(save, { guides, ...rest }) {
  Object.assign(save.guides, guides);
  delete save.muted;
  Object.assign(save, rest);
}
