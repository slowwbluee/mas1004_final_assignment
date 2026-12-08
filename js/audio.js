// 오디오: 게임의 모든 시간은 이 AudioContext의 currentTime(초)을 기준으로 한다.

let ctx = null;

// 소리 종류: 'left' = 궁편, 'right' = 열편(넘겨치기도 이 소리), 'both' = 덩, 'miss' = 틀림
const SOUND_FILES = {
  left: 'sounds/gung.wav',
  right: 'sounds/yeol.wav',
  both: 'sounds/deong.wav',
  miss: 'sounds/miss.wav',
};

// 소리 파일이 없을 때 쓰는 임시 비프음
// freq: 음높이 Hz (to 가 있으면 그 높이까지 떨어짐), type: 파형, dur: 길이 초, vol: 크기
const BEEPS = {
  left:  { freq: 150, type: 'triangle', dur: 0.18, vol: 0.35 },
  right: { freq: 700, type: 'square',   dur: 0.08, vol: 0.35 },
  both:  { freq: 350, type: 'sawtooth', dur: 0.16, vol: 0.35 },
};

// Miss 소리 후보 (시작 화면에서 골라 들어 볼 수 있음). sounds/miss.wav 가 있으면 그 파일이 우선.
export const MISS_SOUNDS = {
  quiz: '삐-빅',      // 퀴즈 오답처럼 짧게 내려가는 두 음
  clash: '불협화음',  // 반음 차이로 어긋난 음들이 부딪치는 소리
  thud: '퍽',         // 둔탁하게 막힌 타격음
};
let missSound = 'quiz';

export function setMissSound(key) {
  if (MISS_SOUNDS[key]) missSound = key;
}

// 시작 화면에서 미리 듣기 (첫 터치면 오디오도 여기서 켠다)
export async function previewMiss(key) {
  await initAudio();
  playMissSynth(key);
}

const buffers = {};

// 시작 버튼을 누를 때(사용자 터치 안에서) 불러야 폰에서 소리가 난다.
export async function initAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC({ latencyHint: 'interactive' });
    await loadSounds();
  }
  if (ctx.state !== 'running') await ctx.resume();
  return ctx;
}

export function now() {
  return ctx ? ctx.currentTime : 0;
}

async function loadSounds() {
  await Promise.all(Object.entries(SOUND_FILES).map(async ([kind, url]) => {
    try {
      const res = await fetch(url);
      if (!res.ok) return; // 파일 없음 → 비프음 사용
      buffers[kind] = await ctx.decodeAudioData(await res.arrayBuffer());
    } catch {
      // 비프음 사용
    }
  }));
}

export function playSound(kind) {
  if (!ctx) return;
  if (kind === 'miss' && !buffers.miss) {
    playMissSynth(missSound);
    return;
  }
  if (buffers[kind]) {
    const src = ctx.createBufferSource();
    src.buffer = buffers[kind];
    src.connect(ctx.destination);
    src.start();
    return;
  }
  const b = BEEPS[kind];
  if (!b) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = b.type;
  osc.frequency.setValueAtTime(b.freq, t);
  if (b.to) osc.frequency.exponentialRampToValueAtTime(b.to, t + b.dur);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(b.vol, t + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + b.dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + b.dur + 0.02);
}

// ---- Miss 소리 만들기 ----
// 장구 비프음보다 확실히 크게 들리도록 압축기(compressor)를 거쳐 키운다.
let missOut = null;
function missOutput() {
  if (!missOut) {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 6;
    const gain = ctx.createGain();
    gain.gain.value = 1.6;
    comp.connect(gain).connect(ctx.destination);
    missOut = comp;
  }
  return missOut;
}

// 한 음: 시작 t, 길이 dur, 음높이 freq(→ to), 파형 type, 크기 vol
function tone(t, dur, freq, type, vol, to) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
  g.gain.setValueAtTime(vol, t + dur * 0.7);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(missOutput());
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function playMissSynth(key) {
  if (!ctx) return;
  const t = ctx.currentTime;
  if (key === 'clash') {
    // 반음·증4도로 어긋난 세 음을 한꺼번에 (0.3초)
    tone(t, 0.3, 233, 'sawtooth', 0.35);
    tone(t, 0.3, 247, 'sawtooth', 0.35);
    tone(t, 0.3, 330, 'square', 0.2);
  } else if (key === 'thud') {
    // 낮은 "둥" + 잡음을 막아서 만든 "퍽"
    tone(t, 0.16, 140, 'sine', 0.9, 45);
    const len = Math.floor(ctx.sampleRate * 0.12);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 700;
    const g = ctx.createGain();
    g.gain.value = 1.2;
    src.connect(lp).connect(g).connect(missOutput());
    src.start(t);
  } else {
    // quiz: "삐-빅" 높은 음 → 낮은 음
    tone(t, 0.12, 520, 'square', 0.4);
    tone(t + 0.14, 0.2, 260, 'square', 0.4);
  }
}
