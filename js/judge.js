// 판정, 덩 처리, 점수와 콤보. 시간은 모두 "곡 시작부터 몇 초" 단위.

export const WINDOW = { perfect: 0.05, good: 0.12 }; // ± 초
export const DEONG_GAP = 0.12;   // 덩: 양쪽 터치 간격이 이 안이어야 함
const DEONG_GRACE = 0.04;        // 두 번째 터치 이벤트가 늦게 도착할 여유 (덩 시간 초과 판정에만 씀)
const POINTS = { perfect: 100, good: 50, miss: 0 };

// 어느 쪽 터치로 칠 수 있는 노트인가
const ACCEPTS = {
  left: ['left', 'both'],
  right: ['right', 'cross', 'both'], // 넘겨치기는 궁채가 열편으로 넘어가므로 오른쪽
};

// 노트를 맞혔을 때 나는 소리 (넘겨치기는 열편 소리)
const NOTE_SOUND = { left: 'left', right: 'right', cross: 'right', both: 'both' };

export function createJudge(chartNotes, onJudge) {
  // chartNotes 는 시각 순으로 정렬되어 있어야 함 (chart.js 에서 정렬)
  const notes = chartNotes.map((n) => ({
    ...n,
    judged: false,
    result: null,
    hits: {}, // 덩일 때 { left: 시각, right: 시각 }
  }));
  const state = { score: 0, combo: 0, maxCombo: 0, counts: { perfect: 0, good: 0, miss: 0 } };

  function finish(note, result, offset, reason = null) {
    note.judged = true;
    note.result = result;
    state.counts[result]++;
    state.score += POINTS[result];
    state.combo = result === 'miss' ? 0 : state.combo + 1;
    state.maxCombo = Math.max(state.maxCombo, state.combo);
    onJudge({ note, result, offset, reason });
  }

  function grade(offset) {
    const a = Math.abs(offset);
    if (a <= WINDOW.perfect) return 'perfect';
    if (a <= WINDOW.good) return 'good';
    return 'miss';
  }

  // 터치 한 번을 처리하고 무슨 일이 있었는지 돌려준다.
  // { status: 'judged' | 'pending' | 'none', sound, note, offset, result, gap, nearest }
  function hit(side, t) {
    // 판정 범위 안에서 "가장 이른" 노트에 맞춘다.
    // (가장 가까운 노트를 고르면 (쿵)따처럼 간격이 짧을 때 늦게 친 쿵이 따를 가로챌 수 있음)
    let best = null;
    for (const n of notes) {
      if (n.judged || !ACCEPTS[side].includes(n.lane)) continue;
      if (n.lane === 'both' && n.hits[side] !== undefined) continue; // 이미 이쪽은 쳤음
      if (Math.abs(t - n.time) <= WINDOW.good) {
        best = n;
        break;
      }
    }

    // 맞출 노트가 없으면 그 편 소리만 낸다 (감점 없음)
    if (!best) return { status: 'none', sound: side, nearest: nearestNote(t) };

    const offset = t - best.time;

    if (best.lane !== 'both') {
      const result = grade(offset);
      finish(best, result, offset);
      return { status: 'judged', sound: NOTE_SOUND[best.lane], note: best, offset, result };
    }

    // 덩: 한쪽 먼저 들어오면 반대쪽을 기다린다
    best.hits[side] = t;
    const { left, right } = best.hits;
    if (left === undefined || right === undefined) {
      return { status: 'pending', sound: null, note: best, offset };
    }

    const gap = Math.abs(left - right);
    if (gap > DEONG_GAP) {
      finish(best, 'miss', null, 'gap');
      return { status: 'judged', sound: null, note: best, offset, result: 'miss', gap };
    }
    // 두 터치 중 더 어긋난 쪽 기준
    const offL = left - best.time;
    const offR = right - best.time;
    const worst = Math.abs(offL) > Math.abs(offR) ? offL : offR;
    const result = grade(worst);
    finish(best, result, worst);
    return { status: 'judged', sound: 'both', note: best, offset: worst, result, gap };
  }

  // 디버그용: 시각이 가장 가까운 노트 (쪽·판정 여부 상관없이)
  function nearestNote(t) {
    let best = null;
    for (const n of notes) {
      if (!best || Math.abs(t - n.time) < Math.abs(t - best.time)) best = n;
    }
    return best;
  }

  // 매 프레임: 지나간 노트와 한쪽만 친 덩을 Miss 처리
  function update(t) {
    for (const n of notes) {
      if (n.judged) continue;
      if (n.lane === 'both') {
        const first = n.hits.left ?? n.hits.right;
        if (first !== undefined && t - first > DEONG_GAP + DEONG_GRACE) {
          finish(n, 'miss', null, n.hits.left !== undefined ? 'oneside-left' : 'oneside-right');
          continue;
        }
      }
      if (t - n.time > WINDOW.good + (n.lane === 'both' ? DEONG_GRACE : 0)) {
        finish(n, 'miss', null, 'passed');
      }
    }
  }

  const done = () => notes.every((n) => n.judged);

  return { notes, state, hit, update, done };
}
