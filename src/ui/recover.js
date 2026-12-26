// WebKit は負荷が高いと、焼いた canvas の中身をまとめて失うことがある（例外も出ない）
const CHECK_MS = 3000;
const RETRY_MS = [500, 1500, 4000];

// 絵を持つ側が参照を握り続けるので、入れ物は残して中身だけを入れ替える
export function adopt(target, fresh) {
  for (const key of Object.keys(fresh)) {
    const value = fresh[key];
    if (value && typeof value === 'object' && !(value instanceof HTMLCanvasElement) && target[key]) adopt(target[key], value);
    else target[key] = value;
  }
}

// 焼いた絵を 1 点だけ読んで、空になっていたら rebake を呼ぶ。戻り値は、何かあったときの確認
export function watchSprites(sprites, rebake) {
  const probe = document.createElement('canvas');
  probe.width = probe.height = 1;
  const ctx = probe.getContext('2d', { willReadFrequently: true });
  let tries = 0;
  let timer = 0;

  function isBlank() {
    const { canvas } = sprites.tag;
    ctx.clearRect(0, 0, 1, 1);
    ctx.drawImage(canvas, canvas.width >> 1, canvas.height >> 1, 1, 1, 0, 0, 1, 1);
    return ctx.getImageData(0, 0, 1, 1).data[3] === 0;
  }

  function repair() {
    timer = 0;
    if (!isBlank()) {
      tries = 0;
      return;
    }
    if (tries === RETRY_MS.length) return;
    timer = setTimeout(repair, RETRY_MS[tries++]);
    rebake();
  }

  const check = () => {
    if (!timer && !document.hidden) repair();
  };
  const recheck = () => {
    tries = 0;
    check();
  };
  setInterval(check, CHECK_MS);
  document.addEventListener('visibilitychange', recheck);
  window.addEventListener('pageshow', recheck);
  return recheck;
}
