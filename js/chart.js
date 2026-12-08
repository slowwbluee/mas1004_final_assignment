// 노트 데이터(JSON) 불러오기. beat(박) → time(곡 시작부터 몇 초)으로 바꾼다.

const LANES = ['left', 'right', 'both', 'cross'];
const GRACE_LANES = ['left', 'right', 'cross']; // 꾸밈음은 한쪽 터치

export async function loadChart(url, instrument = 'janggu') {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} 을(를) 불러오지 못했어요 (${res.status})`);
  const data = await res.json();

  const sub = data.subdivision || 1;
  const secPerBeat = 60 / data.bpm;
  const raw = (data.tracks && data.tracks[instrument]) || [];

  const notes = raw.map((n, i) => {
    if (!LANES.includes(n.lane)) {
      throw new Error(`${i}번째 노트의 lane 값이 이상해요: ${n.lane}`);
    }
    if (n.grace && !GRACE_LANES.includes(n.grace.lane)) {
      throw new Error(`${i}번째 노트의 꾸밈음 lane 값이 이상해요: ${n.grace.lane}`);
    }
    // 2.667 같은 소수를 가장 가까운 소박 칸(1/subdivision)에 맞춘다.
    const beat = Math.round(n.beat * sub) / sub;
    return {
      beat,
      time: beat * secPerBeat,
      lane: n.lane,
      gueum: n.gueum || '',
      grace: n.grace ? { lane: n.grace.lane } : null,
    };
  }).sort((a, b) => a.time - b.time);

  const lastBeat = notes.length ? notes[notes.length - 1].beat : 0;
  const bars = Math.floor(lastBeat / data.beatsPerBar) + 1;

  return {
    title: data.title,
    bpm: data.bpm,
    beatsPerBar: data.beatsPerBar,
    subdivision: sub,
    secPerBeat,
    totalBeats: bars * data.beatsPerBar,
    notes,
  };
}

// 속도 적용: 박(beat)은 그대로 두고 BPM 에 비율을 곱해 시각(초)만 다시 계산한다.
// 판정 범위(ms), 덩 간격, 꾸밈음 시간은 속도와 상관없이 같다.
export const SPEEDS = {
  slow: { label: '느리게', factor: 0.7 },
  normal: { label: '보통', factor: 1 },
  fast: { label: '빠르게', factor: 4 / 3 }, // 90 → 120
};

export function atSpeed(chart, speedKey) {
  const speed = SPEEDS[speedKey] || SPEEDS.normal;
  const bpm = Math.round(chart.bpm * speed.factor);
  const secPerBeat = 60 / bpm;
  return {
    ...chart,
    bpm,
    originalBpm: chart.bpm,
    speedKey,
    speedLabel: speed.label,
    secPerBeat,
    notes: chart.notes.map((n) => ({ ...n, time: n.beat * secPerBeat })),
  };
}
