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
  miss:  { freq: 200, to: 80, type: 'sawtooth', dur: 0.25, vol: 0.22 }, // 낮게 떨어지는 버저음 "뿌웅"
};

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
