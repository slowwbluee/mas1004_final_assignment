// 노트 데이터(JSON) 불러오기. beat(박) → time(곡 시작부터 몇 초)으로 바꾼다.
// 레슨 = 가락 여러 개를 순서·반복 횟수대로 이어 붙인 것 (data/course.json, js/course.js)

const LANES = ['left', 'right', 'both', 'cross', 'crossboth']; // crossboth = (덩)
const GRACE_LANES = ['left', 'right', 'cross', 'any']; // 꾸밈음은 한쪽 터치. any = [더더] 의 둘째 덩 (아무 쪽)
const SOE_SOUNDS = ['kkwaeng', 'ji', 'ddap']; // ddap = 땁 (지를 조금 크게)

export const BASE_BPM = 90;  // 기준 빠르기. 가락별 비율(course.json tempo)과 느리게·빠르게(atSpeed)를 곱한다
const PLAY_JING = false;     // 징은 지금 반주에서 뺌 (장구 + 쇠만)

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

// 가락 JSON 검사 + 박을 반 칸 단위에 맞추기 + 당김 적용
// pull: { "3": 0.3 } = 3번째 박 안의 칸 간격을 30% 줄여 앞으로 당김 (박 번호는 쉼을 뺀 가락 한 바퀴 기준, 1부터)
function checkGarak(data, name = '', pull = null) {
  const sub = data.subdivision || 1;
  const snap = (b) => Math.round(b * sub * 2) / (sub * 2); // 2.667 같은 소수를 가장 가까운 반 칸에 ([갠갠] 은 반 칸)
  const rests = (data.rests || []).map((r) => ({ beat: snap(r.beat), beats: snap(r.beats) })); // 칸 단위 쉼(1/3박)도 됨
  // 쉼을 뺀 박 위치 (마디·박 번호용)
  const musicBeat = (b) => b - rests.reduce((s, r) => s + (b >= r.beat + r.beats ? r.beats : b > r.beat ? b - r.beat : 0), 0);
  const pulled = (b) => {
    if (!pull) return b;
    const m = musicBeat(b);
    const p = pull[String(Math.floor(m + 1e-6) + 1)];
    if (!p) return b;
    const whole = Math.floor(b + 1e-6);
    return whole + (b - whole) * (1 - p);
  };
  const tracks = data.tracks || {};
  const janggu = (tracks.janggu || []).map((n, i) => {
    if (!LANES.includes(n.lane)) throw new Error(`${name} ${i}번째 노트의 lane 값이 이상해요: ${n.lane}`);
    if (n.grace && !GRACE_LANES.includes(n.grace.lane)) throw new Error(`${name} ${i}번째 노트의 꾸밈음 lane 값이 이상해요: ${n.grace.lane}`);
    const beat = snap(n.beat);
    return { beat, playBeat: pulled(beat), lane: n.lane, gueum: n.gueum || '', grace: n.grace ? { lane: n.grace.lane } : null };
  });
  const soe = (tracks.kkwaenggwari || [])
    .filter((n) => SOE_SOUNDS.includes(n.sound))
    .map((n) => { const beat = snap(n.beat); return { beat, playBeat: pulled(beat), kind: n.sound }; });
  const jing = PLAY_JING ? (tracks.jing || []).map((n) => ({ beat: snap(n.beat), playBeat: snap(n.beat), kind: 'jing' })) : [];
  const lastBeat = Math.max(0, ...janggu.map((n) => n.beat), ...soe.map((n) => n.beat));
  const length = data.length ? snap(data.length) : (Math.floor(lastBeat / data.beatsPerBar) + 1) * data.beatsPerBar;
  return { title: data.title, beatsPerBar: data.beatsPerBar, subdivision: sub, length, janggu, accomp: [...soe, ...jing], rests, musicBeat };
}

// 빠르기 지도: 박(전체 차트 기준) → 빠르기 비율. 구간마다 비율이 f0 → f1 로 고르게 바뀜
// blocks: [{ start, len, spec }] (spec = 숫자 비율 | 'ramp' | [처음, 끝])
// - 숫자: 그 비율 그대로. 다음 블록 비율이 다르면 이 블록 끝 rampBeats 박 동안 다음 비율로 바뀜
// - 'ramp' (이음새): 앞 블록 비율 → 다음 블록 비율로 블록 전체에 걸쳐 바뀜 (없으면 1)
// - [처음, 끝] (몰아치기): 블록 전체에 걸쳐 처음 비율 → 끝 비율 (예: 내는굿 마지막 휘모리)
// - { points: [[박, 비율], ...] } (빠르기 곡선): 블록 시작부터 센 박마다 비율, 사이는 고르게, 마지막 점 뒤는 그 비율 그대로
//   (예: 가진 영산 "점점 속도를 올린다". 반복을 모두 이어서 셈)
function buildTempo(blocks, rampBeats) {
  const segs = [];
  const startOf = (spec) => (typeof spec === 'number' ? spec : Array.isArray(spec) ? spec[0] : spec?.points ? spec.points[0][1] : null);
  const nextFixed = (i) => {
    for (let j = i + 1; j < blocks.length; j++) if (startOf(blocks[j].spec) !== null) return startOf(blocks[j].spec);
    return null;
  };
  blocks.forEach((b, i) => {
    const end = b.start + b.len;
    const prev = segs.length ? segs[segs.length - 1].f1 : 1;
    if (Array.isArray(b.spec)) {
      segs.push({ b0: b.start, b1: end, f0: b.spec[0], f1: b.spec[1] });
      return;
    }
    if (b.spec?.points) {
      const pts = b.spec.points.filter(([x]) => x < b.len);
      let x0 = 0, f0 = pts[0][1];
      for (const [x, f] of pts) {
        if (x > x0) segs.push({ b0: b.start + x0, b1: b.start + x, f0, f1: f });
        x0 = x; f0 = f;
      }
      // 다음 가락 빠르기가 다르면 끝 rampBeats 박 동안 그쪽으로 (숫자 비율과 같은 규칙)
      const next = i + 1 < blocks.length ? startOf(blocks[i + 1].spec) : null;
      const r = next !== null && next !== f0 && rampBeats > 0 ? Math.min(rampBeats, b.len - x0) : 0;
      if (b.len - r > x0) segs.push({ b0: b.start + x0, b1: end - r, f0, f1: f0 });
      if (r > 0) segs.push({ b0: end - r, b1: end, f0, f1: next });
      return;
    }
    if (typeof b.spec !== 'number') {
      const to = nextFixed(i) ?? prev;
      segs.push({ b0: b.start, b1: end, f0: prev, f1: to });
      return;
    }
    const f = b.spec;
    const next = i + 1 < blocks.length ? startOf(blocks[i + 1].spec) : null;
    if (next !== null && next !== f && rampBeats > 0) {
      const r = Math.min(rampBeats, b.len);
      if (b.len > r) segs.push({ b0: b.start, b1: end - r, f0: f, f1: f });
      segs.push({ b0: end - r, b1: end, f0: f, f1: next });
    } else {
      segs.push({ b0: b.start, b1: end, f0: f, f1: f });
    }
  });
  // 박 → 초 (BASE_BPM 기준). 비율이 고르게 바뀌는 구간은 적분: ∫ spb / f(b) db
  const spb = 60 / BASE_BPM;
  const startTimes = [];
  let acc = 0;
  const span = (sg, x) => {
    const L = sg.b1 - sg.b0;
    const d = x - sg.b0;
    if (Math.abs(sg.f1 - sg.f0) < 1e-9 || L <= 0) return (d * spb) / sg.f0;
    const k = (sg.f1 - sg.f0) / L;
    return (spb / k) * Math.log((sg.f0 + k * d) / sg.f0);
  };
  for (const sg of segs) {
    startTimes.push(acc);
    acc += span(sg, sg.b1);
  }
  const find = (b) => {
    let i = segs.findIndex((sg) => b < sg.b1);
    return i < 0 ? segs.length - 1 : i;
  };
  return {
    timeAt(b) {
      const i = find(b);
      return startTimes[i] + span(segs[i], b);
    },
    factorAt(b) {
      const sg = segs[find(b)];
      const L = sg.b1 - sg.b0;
      return L > 0 ? sg.f0 + (sg.f1 - sg.f0) * Math.min(1, Math.max(0, (b - sg.b0) / L)) : sg.f0;
    },
  };
}

// parts: [{ garak (검사한 것), repeat, label, repeatUnknown, tempo }] 를 이어 붙여 차트 하나로
function compose(title, parts, rampBeats = 0) {
  const notes = [];
  const accomp = [];
  const beats = [];    // 박 선: { baseTime, isBar, isRest }
  const segments = []; // 지금 치는 부분 표시용: { label, rep, reps, repeatUnknown, bpm, start, end }
  const rests = [];    // 쉬는 구간: { start, end }

  // 빠르기 지도는 전체 박 배치를 알아야 만들 수 있음
  let pos0 = 0;
  const blocks = parts.map((p) => {
    const b = { start: pos0, len: p.garak.length * p.repeat, spec: p.tempo ?? 1 };
    pos0 += b.len;
    return b;
  });
  const tempo = buildTempo(blocks, rampBeats);

  let beatOffset = 0;
  let barOffset = 0;
  for (const part of parts) {
    const g = part.garak;
    for (let rep = 1; rep <= part.repeat; rep++) {
      const hints = hintNotes(g, hintForRep(part.hint3, rep));
      const at = (b) => tempo.timeAt(beatOffset + b);
      for (const n of g.janggu) {
        const mb = g.musicBeat(n.beat);
        const slots = Math.round(mb * g.subdivision * 2) / 2;
        const beatIn = Math.floor(slots / g.subdivision + 1e-6);
        const slot = slots - beatIn * g.subdivision;
        const pos = `${barOffset + Math.floor(beatIn / g.beatsPerBar) + 1}-${(beatIn % g.beatsPerBar) + 1}-${slot}`;
        notes.push({ ...n, beat: beatOffset + n.beat, baseTime: at(n.playBeat), pos, hint: hints.has(n) });
      }
      for (const a of g.accomp) accomp.push({ ...a, baseTime: at(a.playBeat) });
      // 박 선: 쉼을 뺀 음악 박마다 (쉼이 1칸처럼 박보다 짧아도 박 선이 노트 칸에 맞게). 쉼 안에는 쉼 박 선
      for (let m = 0; m < g.musicBeat(g.length) - 1e-6; m++) {
        let b = m;
        for (const r of g.rests) if (b >= r.beat - 1e-6) b += r.beats;
        beats.push({ baseTime: at(b), isBar: Math.abs(m % g.beatsPerBar) < 1e-6, isRest: false });
      }
      for (const r of g.rests) {
        for (let k = 0; k < r.beats - 1e-6; k++) beats.push({ baseTime: at(r.beat + k), isBar: false, isRest: true });
      }
      for (const r of g.rests) rests.push({ start: at(r.beat), end: at(r.beat + r.beats) });
      segments.push({
        label: part.label || g.title, rep, reps: part.repeat, repeatUnknown: part.repeatUnknown,
        bpm: Math.round(BASE_BPM * tempo.factorAt(beatOffset)), start: at(0), end: at(g.length),
      });
      beatOffset += g.length;
      barOffset += Math.ceil(g.musicBeat(g.length) / g.beatsPerBar);
    }
  }
  const endTime = tempo.timeAt(beatOffset);
  beats.push({ baseTime: endTime, isBar: true, isRest: false });
  beats.sort((a, b) => a.baseTime - b.baseTime);
  notes.sort((a, b) => a.baseTime - b.baseTime);
  accomp.sort((a, b) => a.baseTime - b.baseTime);

  const first = parts[0].garak;
  return {
    title,
    bpm: segments[0]?.bpm || BASE_BPM,
    beatsPerBar: first.beatsPerBar,
    subdivision: first.subdivision,
    endTime,
    notes,
    accomp,
    beats,
    segments,
    rests,
  };
}

// ★★★ (쇠 소리 듣고 치기)에서 보여 줄 노트 (course.json hint3 에서 가락별로 고름, 없으면 'bar')
// - 'bar': 장단 첫 박 첫 칸 (덩 같은 대박)
// - 'beats': 박마다 첫 칸 (대박)
// - 'firstCross': 줄(장단)마다 첫 넘겨치기 (쿵) 하나
// - 'none': 하나도 안 보임
// - [박 번호, ...] (1부터): 장단마다 그 박의 첫 칸만 (예: 내는굿 이음새2 [1, 2] = 더궁 더궁)
// - { first: [박 번호], all: [박 번호] }: first 박은 첫 칸만, all 박은 노트 전부 (예: 빠른 갠지갱 1·2박 대박 + 3·4박 (쿵)따따 (쿵)따)
// - { once: 방식, then: 방식 }: 그 가락 처음 한 바퀴는 once, 반복하는 나머지는 then (예: 풍류굿 휘모리 처음만 대박, 뒤는 첫 덩만)
function hintForRep(mode, rep) {
  return mode && typeof mode === 'object' && 'once' in mode ? (rep === 1 ? mode.once : mode.then ?? 'bar') : mode;
}

// - { base: 방식, hideDeongRun: N, lines: { 줄: 'all' | [박] } }: base 대로 보이되, 덩이 한 박씩 N번 넘게 이어지는 곳(덩00 덩00 …)은 숨김 (예: 7채 2·3줄 덩 7번),
//   lines 의 줄은 노트 전부, 또는 그 박만 노트 전부 (예: 가진 영산 2줄 'all')
function deongRuns(g, min) {
  const hide = new Set(); let run = [];
  const flush = () => { if (run.length >= min) run.forEach((n) => hide.add(n)); run = []; };
  for (const n of [...g.janggu].sort((a, b) => a.beat - b.beat)) {
    const isDeong = n.lane === 'both' && !n.grace && n.gueum === '덩';
    const prev = run[run.length - 1];
    if (isDeong && prev && Math.abs(g.musicBeat(n.beat) - g.musicBeat(prev.beat) - 1) < 1e-3) run.push(n);
    else { flush(); if (isDeong) run.push(n); }
  }
  flush();
  return hide;
}

function hintNotes(g, mode = 'bar') {
  if (mode && typeof mode === 'object' && 'base' in mode) {
    const show = hintNotes(g, mode.base);
    if (mode.hideDeongRun) for (const n of deongRuns(g, mode.hideDeongRun)) show.delete(n);
    // lines: { 줄 번호(1부터): 'all' | [박 번호] } = 그 줄은 노트 전부, 또는 그 박만 노트 전부
    //   (예: 가진 영산 2줄 'all', 처음 바퀴의 5줄 [2, 4] = 쿵따쿵·쿵따)
    for (const n of g.janggu) {
      const beatIn = Math.floor(g.musicBeat(n.beat) + 1e-6);
      const spec = mode.lines?.[Math.floor(beatIn / g.beatsPerBar) + 1];
      if (spec === 'all' || (Array.isArray(spec) && spec.includes((beatIn % g.beatsPerBar) + 1))) show.add(n);
    }
    return show;
  }
  const show = new Set();
  const seenCross = new Set();
  for (const n of [...g.janggu].sort((a, b) => a.beat - b.beat)) {
    const slots = Math.round(g.musicBeat(n.beat) * g.subdivision * 2) / 2;
    const beatIn = Math.floor(slots / g.subdivision + 1e-6);
    const slot = slots - beatIn * g.subdivision;
    const bar = Math.floor(beatIn / g.beatsPerBar);
    const beatNo = (beatIn % g.beatsPerBar) + 1;
    if (Array.isArray(mode) ? slot === 0 && mode.includes(beatNo)
      : mode && typeof mode === 'object' ? (slot === 0 && (mode.first || []).includes(beatNo)) || (mode.all || []).includes(beatNo)
      : mode === 'beats' ? slot === 0
      : mode === 'firstCross' ? n.lane === 'cross' && !seenCross.has(bar) && seenCross.add(bar)
        : mode === 'bar' ? slot === 0 && beatIn % g.beatsPerBar === 0 : false) show.add(n);
  }
  return show;
}

// 가락 JSON 하나 (테스트용·변환 도구 미리보기용)
export function chartFromGarak(data, repeat = 1) {
  const g = checkGarak(data, data.title);
  return compose(g.title, [{ garak: g, repeat, label: g.title }]);
}

export async function loadChart(url, repeat = 1) {
  return chartFromGarak(await fetchJson(url), repeat);
}

// 레슨 하나 → 차트 (칸 표기 없는 가락은 건너뜀). stage: { title, parts: [{ garak, garakData, repeat, label }], repeatAll }
// opts: { tempo: { garak: { id: 비율 | 'ramp' }, rampBeats }, pull: { id: { 박번호: 비율 } }, hint3: { id: 'bar' | 'beats' | 'firstCross' | [박 번호] | { first, all } | { once, then } | { base, hideDeongRun, lines } } } (data/course.json)
export function chartFromStage(stage, unknownRepeat, opts = {}) {
  const tempoOf = opts.tempo?.garak || {};
  const once = stage.parts
    .filter((p) => p.garakData)
    .map((p) => {
      const garak = checkGarak(p.garakData, p.garak, opts.pull?.[p.garak]);
      return {
        garak,
        repeat: p.repeat ?? unknownRepeat,
        repeatUnknown: p.repeat == null,
        label: p.label || garak.title,
        tempo: p.tempo ?? tempoOf[p.garak] ?? 1, // 레슨 part 의 tempo 가 가락 비율보다 먼저
        hint3: p.hint3 ?? opts.hint3?.[p.garak] ?? 'bar', // ★★★ 에서 보여 줄 노트 (레슨 part 의 hint3 가 가락 설정보다 먼저)
      };
    });
  if (!once.length) throw new Error(`${stage.title}: 칠 수 있는 가락이 아직 없어요`);
  // part 의 gapBefore(박): 그 가락 앞에 노트·쇠 없이 쉬는 박을 넣음 (가락이 확 바뀌는 곳에 숨 돌릴 틈).
  // 빠르기는 쉬는 동안 앞 가락 → 다음 가락으로 바뀜 ('ramp'). 위 제목은 "다음: 가락 이름"
  for (let i = once.length - 1; i > 0; i--) {
    const gap = stage.parts.filter((p) => p.garakData)[i].gapBefore;
    if (!gap) continue;
    const g = checkGarak({ title: '쉼', beatsPerBar: once[i].garak.beatsPerBar, subdivision: once[i].garak.subdivision,
      length: gap, rests: [{ beat: 0, beats: gap }], tracks: {} }, 'gap');
    once.splice(i, 0, { garak: g, repeat: 1, repeatUnknown: false, label: `다음: ${once[i].label}`, tempo: 'ramp' });
  }
  const parts = Array.from({ length: stage.repeatAll || 1 }, () => once).flat();
  return compose(stage.title, parts, opts.tempo?.rampBeats ?? 0);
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
    rests: chart.rests.map((r) => ({ start: t(r.start), end: t(r.end) })),
  };
}
