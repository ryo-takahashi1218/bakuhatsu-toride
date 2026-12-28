export const MAX_VOICES = 12;
// 数の多い小さな音で埋まっても、大事な音が鳴る枠を残す
const MINOR_VOICES = 8;
const VOLUME = 0.3;
const BIG_POWER = 1.6;
const BIG_KINDS = new Set(['mortar', 'meteor', 'mine']);
const SILENCE = 0.0001;

const tone = (wave, from, to, dur, gain, at = 0) => ({ wave, from, to, dur, gain, at });
const noise = (from, to, dur, gain, at = 0) => ({ wave: 'noise', from, to, dur, gain, at });
const notes = (wave, freqs, step, gain) => freqs.map((freq, i) => tone(wave, freq, freq, step * 1.6, gain, step * i));

// gap は同じ音を次に鳴らすまでの最短の秒数
const SOUNDS = {
  shot: { gap: 0.09, parts: [tone('triangle', 520, 260, 0.05, 0.08)] },
  boom: { gap: 0.07, parts: [noise(1400, 200, 0.22, 0.35)] },
  bigBoom: { gap: 0.15, parts: [noise(900, 80, 0.55, 0.6), tone('sine', 110, 40, 0.4, 0.4)] },
  die: { gap: 0.06, parts: [tone('square', 330, 110, 0.08, 0.1)] },
  coin: { gap: 0.08, parts: notes('square', [988, 1319], 0.05, 0.07) },
  build: { major: true, gap: 0.08, parts: [tone('square', 180, 360, 0.14, 0.2), noise(900, 300, 0.1, 0.15)] },
  upgrade: { major: true, gap: 0.08, parts: notes('square', [523, 659, 880], 0.06, 0.15) },
  airstrike: { major: true, gap: 0.3, parts: [tone('sawtooth', 1200, 300, 0.6, 0.18)] },
  freeze: { major: true, gap: 0.3, parts: notes('sine', [1568, 2093, 1760, 2637], 0.08, 0.2) },
  meteor: { major: true, gap: 0.3, parts: [tone('sawtooth', 90, 45, 0.8, 0.3), noise(400, 1600, 0.7, 0.2)] },
  card: { major: true, gap: 0.1, parts: notes('triangle', [659, 988], 0.08, 0.3) },
  leak: { major: true, gap: 0.2, parts: [tone('sawtooth', 160, 70, 0.25, 0.3)] },
  record: { major: true, gap: 1, parts: notes('square', [784, 1047, 1319], 0.09, 0.18) },
  clear: { major: true, gap: 1, parts: notes('square', [523, 659, 784, 1047], 0.13, 0.18) },
  lose: { major: true, gap: 1, parts: notes('triangle', [392, 330, 262, 196], 0.18, 0.3) },
  finale: { major: true, gap: 1, parts: [noise(1200, 60, 1.4, 0.7), tone('sine', 90, 30, 1.2, 0.5)] },
};

function namesOf(event) {
  switch (event.type) {
    case 'launch':
    case 'shot':
    case 'zap':
    case 'frost':
    case 'lob':
    case 'fortShot':
      return ['shot'];
    case 'explode':
      return [BIG_KINDS.has(event.kind) || event.power >= BIG_POWER ? 'bigBoom' : 'boom'];
    case 'hit':
      return event.killed ? ['die'] : [];
    case 'coin':
    case 'build':
    case 'upgrade':
    case 'card':
    case 'leak':
    case 'record':
      return [event.type];
    case 'skill':
      return [event.id];
    case 'end':
      return ['finale', event.won ? 'clear' : 'lose'];
    default:
      return [];
  }
}

// 音が使えない環境でもゲームが進むように、Web Audio の例外はここで止める
export function createSound({ isEnabled }) {
  let context = null;
  let output = null;
  let noiseBuffer = null;
  let ends = [];
  let peak = 0;
  const lastAt = {};
  const played = {};

  function create() {
    const Context = window.AudioContext ?? window.webkitAudioContext;
    if (!Context) return;
    context = new Context();
    const compressor = context.createDynamicsCompressor();
    compressor.connect(context.destination);
    output = context.createGain();
    output.gain.value = VOLUME;
    output.connect(compressor);
    noiseBuffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  function start({ wave, from, to, dur, gain, at }, now) {
    const begin = now + at;
    const volume = context.createGain();
    volume.gain.setValueAtTime(gain, begin);
    volume.gain.exponentialRampToValueAtTime(SILENCE, begin + dur);
    volume.connect(output);
    let source;
    let sweep;
    if (wave === 'noise') {
      source = context.createBufferSource();
      source.buffer = noiseBuffer;
      source.loop = true;
      const filter = context.createBiquadFilter();
      source.connect(filter);
      filter.connect(volume);
      sweep = filter.frequency;
    } else {
      source = context.createOscillator();
      source.type = wave;
      source.connect(volume);
      sweep = source.frequency;
    }
    sweep.setValueAtTime(from, begin);
    sweep.exponentialRampToValueAtTime(to, begin + dur);
    source.start(begin);
    source.stop(begin + dur);
  }

  function play(name) {
    const sound = SOUNDS[name];
    // 止まっている間に積むと、再開したときにまとめて鳴る
    if (!sound || context?.state !== 'running') return;
    const now = context.currentTime;
    if (now - lastAt[name] < sound.gap) return;
    ends = ends.filter((end) => end > now);
    if (ends.length >= (sound.major ? MAX_VOICES : MINOR_VOICES)) return;
    for (const part of sound.parts) start(part, now);
    lastAt[name] = now;
    ends.push(now + Math.max(...sound.parts.map((part) => part.at + part.dur)));
    peak = Math.max(peak, ends.length);
    played[name] = (played[name] ?? 0) + 1;
  }

  return {
    // iOS は、ユーザーの操作の中で作るか再開しないと鳴らない。interrupted もここで戻る
    unlock() {
      if (!isEnabled()) return;
      try {
        if (!context) create();
        if (context && context.state !== 'running') context.resume().catch(() => {});
      } catch {}
    },
    setVisible(visible) {
      if (!context || (visible && !isEnabled())) return;
      try {
        (visible ? context.resume() : context.suspend()).catch(() => {});
      } catch {}
    },
    events(list) {
      if (!isEnabled()) return;
      try {
        for (const event of list) for (const name of namesOf(event)) play(name);
      } catch {}
    },
    stats: () => ({
      played: { ...played },
      active: ends.filter((end) => end > (context?.currentTime ?? 0)).length,
      peak,
      state: context?.state ?? 'none',
    }),
  };
}
