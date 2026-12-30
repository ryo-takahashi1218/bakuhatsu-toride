// 大きな数の表示。1 万からは 3 桁くらいに丸めて、単位を付ける
const STEP = 10_000;
const UNITS = ['', '万', '億', '兆', '京', '垓'];
const TOP_UNIT = STEP ** UNITS.length;
const PRECISION = 12;

// 1.15 × 100 が 114.99… になる分を消してから丸める
const clean = (value) => Number(value.toPrecision(PRECISION));

function cut(value, round) {
  const scale = value < 10 ? 100 : value < 100 ? 10 : 1;
  return round(clean(value * scale)) / scale;
}

function format(value, round) {
  if (value < STEP) return String(round(value));
  if (value >= TOP_UNIT) {
    let power = Math.floor(Math.log10(value));
    let head = cut(value / 10 ** power, round);
    if (head >= 10) [head, power] = [1, power + 1];
    return `${head.toFixed(2)}e${power}`;
  }
  const index = Math.min(UNITS.length - 1, Math.floor(clean(Math.log10(value)) / 4));
  const head = cut(value / STEP ** index, round);
  return head >= STEP ? format(STEP ** (index + 1), round) : `${head}${UNITS[index]}`;
}

// 持ち分は切り捨て、値段は切り上げて、足りないのに買えるように見せない
export const formatAmount = (value) => format(value, Math.floor);
export const formatPrice = (value) => format(value, Math.ceil);

// 数と単位の間で行が折れないようにする
export const keepUnits = (text) => text.replace(/(\d) (?=[^\x00-\x7f])/g, '$1\u00a0');
