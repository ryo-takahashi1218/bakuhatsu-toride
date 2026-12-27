import { STAGES } from '../sim/data.js';
import { RESEARCH, TOP, maxLevel } from '../sim/research.js';

export const SAVE_KEY = 'monster-td-save-v1';

function countOf(value, max) {
  return Number.isFinite(value) ? Math.max(0, Math.min(Math.floor(value), max)) : 0;
}

function researchOf(research) {
  const levels = RESEARCH.map((item) => [item.id, countOf(research?.[item.id], maxLevel(item))]);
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
    cores: countOf(data?.cores, TOP),
    gears: countOf(data?.gears, TOP),
    gems: countOf(data?.gems, TOP),
    research: researchOf(data?.research),
    cleared: countOf(data?.cleared, STAGES.length),
    // 無限モードで届いた一番先のウェーブ
    best: countOf(data?.best, Number.MAX_SAFE_INTEGER),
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
