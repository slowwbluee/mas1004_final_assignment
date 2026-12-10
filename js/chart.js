// 노트 데이터(JSON) 불러오기. beat(박) → time(곡 시작부터 몇 초)으로 바꾼다.
// 스테이지 = 가락 여러 개를 순서·반복 횟수대로 이어 붙인 것 (data/stages.json)

const LANES = ['left', 'right', 'both', 'cross'];
const GRACE_LANES = ['left', 'right', 'cross']; // 꾸밈음은 한쪽 터치
const SOE_SOUNDS = ['kkwaeng', 'ji'];

export const BASE_BPM = 90;  // 빠르기는 가락마다 정하지 않고 모두 90 (느리게·빠르게는 atSpeed)
const PLAY_JING = false;     // 징은 지금 반주에서 뺌 (장구 + 쇠만)

export const STAGES_URL = 'data/stages.json';
export const garakUrl = (id) => `data/garak/${id}.json`;

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) {
    const err = new Error(`${url} 을(를) 불러오지 못했어요 (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

// 가락 JSON 검사 + 박을 소박 칸에 맞추기
function checkGarak(data, name = '') {
  const sub = data.subdivision || 1;
  const snap = (b) => Math.round(b * sub) / sub; // 2.667 같은 소수를 가장 가까운 소박 칸에
  const tracks = data.tracks || {};
  const janggu = (tracks.janggu || []).map((n, i) => {
    if (!LANES.includes(n.lane)) throw new Error(`${name} ${i}번째 노트의 lane 값이 이상해요: ${n.lane}`);
    if (n.grace && !GRACE_LANES.includes(n.grace.lane)) throw new Error(`${name} ${i}번째 노트의 꾸밈음 lane 값이 이상해요: ${n.grace.lane}`);
    return { beat: snap(n.beat), lane: n.lane, gueum: n.gueum || '', grace: n.grace ? { lane: n.grace.lane } : null };
  });
  const soe = (tracks.kkwaenggwari || [])
    .filter((n) => SOE_SOUNDS.includes(n.sound))
    .map((n) => ({ beat: snap(n.beat), kind: n.sound }));
  const jing = PLAY_JING ? (tracks.jing || []).map((n) => ({ beat: snap(n.beat), kind: 'jing' })) : [];
  const lastBeat = Math.max(0, ...janggu.map((n) => n.beat), ...soe.map((n) => n.beat));
  const length = data.length || (Math.floor(lastBeat / data.beatsPerBar) + 1) * data.beatsPerBar;
  return { title: data.title, bpm: BASE_BPM, beatsPerBar: data.beatsPerBar, subdivision: sub, length, janggu, accomp: [...soe, ...jing] };
}

// parts: [{ garak (검사한 것), repeat, label, repeatUnknown }] 를 이어 붙여 차트 하나로
function compose(title, parts) {
  const notes = [];
  const accomp = [];
  const beats = [];    // 박 선: { baseTime, isBar }
  const segments = []; // 지금 치는 부분 표시용: { label, rep, reps, repeatUnknown, start, end }
  let beatOffset = 0;
  let timeOffset = 0;
  let barOffset = 0;

  for (const part of parts) {
    const g = part.garak;
    const bpm = g.bpm;
    const spb = 60 / bpm;
    for (let rep = 1; rep <= part.repeat; rep++) {
      const at = (b) => timeOffset + b * spb;
      for (const n of g.janggu) {
        const slots = Math.round(n.beat * g.subdivision);
        const beatIn = Math.floor(slots / g.subdivision);
        const pos = `${barOffset + Math.floor(beatIn / g.beatsPerBar) + 1}-${(beatIn % g.beatsPerBar) + 1}-${slots % g.subdivision}`;
        notes.push({ ...n, beat: beatOffset + n.beat, baseTime: at(n.beat), pos });
      }
      for (const a of g.accomp) accomp.push({ ...a, baseTime: at(a.beat) });
      for (let b = 0; b < g.length; b++) beats.push({ baseTime: at(b), isBar: b % g.beatsPerBar === 0 });
      segments.push({ label: part.label || g.title, rep, reps: part.repeat, repeatUnknown: part.repeatUnknown, bpm, start: at(0), end: at(g.length) });
      beatOffset += g.length;
      barOffset += Math.ceil(g.length / g.beatsPerBar);
      timeOffset = at(g.length);
    }
  }
  beats.push({ baseTime: timeOffset, isBar: true });
  notes.sort((a, b) => a.baseTime - b.baseTime);
  accomp.sort((a, b) => a.baseTime - b.baseTime);

  const first = parts[0].garak;
  return {
    title,
    bpm: first.bpm,
    beatsPerBar: first.beatsPerBar,
    subdivision: first.subdivision,
    endTime: timeOffset,
    notes,
    accomp,
    beats,
    segments,
  };
}

// 가락 JSON 하나 (테스트용·변환 도구 미리보기용)
export function chartFromGarak(data, repeat = 1) {
  const g = checkGarak(data, data.title);
  return compose(g.title, [{ garak: g, repeat, label: g.title }]);
}

export async function loadChart(url, repeat = 1) {
  return chartFromGarak(await fetchJson(url), repeat);
}

// 스테이지 목록: 가락 파일이 있는지까지 확인해서 돌려준다
// [{ id, title, parts: [{ ...설정, garakData|null }], playable, missing: [이름] }]
export async function loadStages() {
  const config = await fetchJson(STAGES_URL);
  const cache = {};
  const getGarak = (id) => (cache[id] ??= fetchJson(garakUrl(id)).catch((err) => {
    if (err.status === 404) return null; // 아직 칸 표기가 없음
    throw err;
  }));
  const stages = await Promise.all(config.stages.map(async (s) => {
    const parts = await Promise.all((s.parts || []).map(async (p) => ({ ...p, garakData: await getGarak(p.garak) })));
    const missing = [...new Set(parts.filter((p) => !p.garakData).map((p) => p.label || p.garak))];
    return { ...s, parts, playable: parts.some((p) => p.garakData), missing };
  }));
  return { stages, unknownRepeat: config.unknownRepeat || 1 };
}

// 스테이지 하나 → 차트 (칸 표기 없는 가락은 건너뜀)
export function chartFromStage(stage, unknownRepeat) {
  const once = stage.parts
    .filter((p) => p.garakData)
    .map((p) => {
      const garak = checkGarak(p.garakData, p.garak);
      return {
        garak,
        repeat: p.repeat ?? unknownRepeat,
        repeatUnknown: p.repeat == null,
        label: p.label || garak.title,
      };
    });
  if (!once.length) throw new Error(`${stage.title}: 칠 수 있는 가락이 아직 없어요`);
  const parts = Array.from({ length: stage.repeatAll || 1 }, () => once).flat();
  return compose(stage.title, parts);
}

// 속도 적용: 박(beat)은 그대로 두고 시각(초)만 다시 계산한다 (모든 BPM 에 같은 비율).
// 판정 범위(ms), 덩 간격, 꾸밈음 시간은 속도와 상관없이 같다.
export const SPEEDS = {
  slow: { label: '느리게', factor: 0.7 },
  normal: { label: '보통', factor: 1 },
  fast: { label: '빠르게', factor: 4 / 3 }, // 90 → 120
};

export function atSpeed(chart, speedKey) {
  const speed = SPEEDS[speedKey] || SPEEDS.normal;
  const f = speed.factor;
  const t = (x) => x / f;
  return {
    ...chart,
    bpm: Math.round(chart.bpm * f),
    originalBpm: chart.bpm,
    speedKey,
    speedLabel: speed.label,
    endTime: t(chart.endTime),
    notes: chart.notes.map((n) => ({ ...n, time: t(n.baseTime) })),
    accomp: chart.accomp.map((a) => ({ ...a, time: t(a.baseTime) })),
    beats: chart.beats.map((b) => ({ ...b, time: t(b.baseTime) })),
    segments: chart.segments.map((s) => ({ ...s, bpm: Math.round(s.bpm * f), start: t(s.start), end: t(s.end) })),
  };
}
