const SAVE_KEY = 'monster-td-save-v1';

// 壊れた保存や localStorage が使えない環境では、初めての状態にする
export function loadSave() {
  let data = null;
  try {
    data = JSON.parse(localStorage.getItem(SAVE_KEY));
  } catch {}
  return { guides: { build: data?.guides?.build === true, upgrade: data?.guides?.upgrade === true } };
}

export function writeSave(save) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // 保存できなくても遊べるようにする
  }
}
