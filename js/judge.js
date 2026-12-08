// 판정, 덩 처리, 점수와 콤보. 시간은 모두 "곡 시작부터 몇 초" 단위.

export const WINDOW = { perfect: 0.05, good: 0.12 }; // ± 초
export const DEONG_GAP = 0.08; // 덩: 양쪽 터치가 이 안에 들어와야 함
const POINTS = { perfect: 100, good: 50, miss: 0 };

// 어느 쪽 터치로 칠 수 있는 노트인가
const ACCEPTS = {
  left: ['left', 'both'],
  right: ['right', 'cross', 'both'], // 넘겨치기는 궁채가 열편으로 넘어가므로 오른쪽
};

// 노트를 맞혔을 때 나는 소리 (넘겨치기는 열편 소리)
const NOTE_SOUND = { left: 'left', right: 'right', cross: 'right', both: 'both' };

export function createJudge(chartNotes, onJudge) {
  const notes = chartNotes.map((n) => ({
    ...n,
    judged: false,
    result: null,
    hits: {}, // 덩일 때 { left: 시각, right: 시각 }
  }));
  const state = { score: 0, combo: 0, maxCombo: 0, counts: { perfect: 0, good: 0, miss: 0 } };

  function finish(note, result, offset) {
    note.judged = true;
    note.result = result;
    state.counts[result]++;
    state.score += POINTS[result];
    state.combo = result === 'miss' ? 0 : state.combo + 1;
    state.maxCombo = Math.max(state.maxCombo, state.combo);
    onJudge({ note, result, offset });
  }

  function grade(offset) {
    const a = Math.abs(offset);
    if (a <= WINDOW.perfect) return 'perfect';
    if (a <= WINDOW.good) return 'good';
    return 'miss';
  }

  // 터치 한 번. 낼 소리 종류를 돌려준다 (null이면 소리 없음).
  function hit(side, t) {
    let best = null;
    let bestDist = Infinity;
    for (const n of notes) {
      if (n.judged || !ACCEPTS[side].includes(n.lane)) continue;
      if (n.lane === 'both' && n.hits[side] !== undefined) continue; // 이미 이쪽은 쳤음
      const d = Math.abs(t - n.time);
      if (d <= WINDOW.good && d < bestDist) {
        best = n;
        bestDist = d;
      }
    }

    // 맞출 노트가 없으면 그 편 소리만 낸다 (감점 없음)
    if (!best) return side;

    if (best.lane !== 'both') {
      finish(best, grade(t - best.time), t - best.time);
      return NOTE_SOUND[best.lane];
    }

    // 덩: 한쪽 먼저 들어오면 반대쪽을 기다린다
    best.hits[side] = t;
    const { left, right } = best.hits;
    if (left === undefined || right === undefined) return null;

    if (Math.abs(left - right) > DEONG_GAP) {
      finish(best, 'miss', null);
      return null;
    }
    // 두 터치 중 더 어긋난 쪽 기준
    const offL = left - best.time;
    const offR = right - best.time;
    const offset = Math.abs(offL) > Math.abs(offR) ? offL : offR;
    finish(best, grade(offset), offset);
    return 'both';
  }

  // 매 프레임: 지나간 노트와 한쪽만 친 덩을 Miss 처리
  function update(t) {
    for (const n of notes) {
      if (n.judged) continue;
      if (n.lane === 'both') {
        const first = n.hits.left ?? n.hits.right;
        if (first !== undefined && t - first > DEONG_GAP) {
          finish(n, 'miss', null);
          continue;
        }
      }
      if (t - n.time > WINDOW.good) finish(n, 'miss', null);
    }
  }

  const done = () => notes.every((n) => n.judged);

  return { notes, state, hit, update, done };
}
