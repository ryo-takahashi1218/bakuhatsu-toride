import { STAGES } from '../sim/data.js';
import { recordFromOld } from '../sim/endless.js';
import { normalizeRecords } from './records.js';
import { RESEARCH, TOP, maxLevel } from '../sim/research.js';

export const SAVE_KEY = 'monster-td-save-v1';

function countOf(value, max) {
  return Number.isFinite(value) ? Math.max(0, Math.min(Math.floor(value), max)) : 0;
}

function researchOf(research) {
  const levels = RESEARCH.map((item) => [item.id, countOf(research?.[item.id], maxLevel(item))]);
  return Object.fromEntries(levels.filter(([, level]) => level > 0));
}

// 無限モードの硬さの決め方の版。記録に添え、前の版の記録は読むときに直す
export const ENDLESS_RULE = 2;

function bestOf(data) {
  const best = countOf(data?.best, Number.MAX_SAFE_INTEGER);
  return data?.endlessRule === ENDLESS_RULE ? best : recordFromOld(best);
}

export function normalizeSave(data) {
  const records = normalizeRecords(data?.records);
  const starsSeen = countOf(data?.starsSeen, Number.MAX_SAFE_INTEGER);
  const best = bestOf(data);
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
    best,
    ...(best > 0 && { endlessRule: ENDLESS_RULE }),
    // 無限モードで、次に始めるウェーブ（0 から）
    ...(best > 0 && Number.isFinite(data.start) && { start: Math.min(countOf(data.start, best), best) }),
    played: data?.played === true,
    calm: data?.calm === true,
    ...(data?.muted === true && { muted: true }),
    // 積み上がる記録と、記録の窓を開いたときの星の数
    ...(Object.keys(records).length > 0 && { records }),
    ...(starsSeen > 0 && { starsSeen }),
    // アップデート情報を開いた、いちばん新しい版
    ...(typeof data?.seen === 'string' && /^\d+\.\d+\.\d+$/.test(data.seen) && { seen: data.seen }),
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
  delete save.endlessRule;
  delete save.start;
  delete save.seen;
  delete save.records;
  delete save.starsSeen;
  Object.assign(save, rest);
}
