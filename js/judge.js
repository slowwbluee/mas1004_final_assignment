// 판정, 덩 처리, 꾸밈음, 점수와 콤보. 시간은 모두 "곡 시작부터 몇 초" 단위.

export const WINDOW = { perfect: 0.05, good: 0.15 }; // ± 초 (새내기용으로 Good 을 너그럽게)
export const DEONG_GAP = 0.12;   // 덩: 양쪽 터치 간격이 이 안이어야 함
export const GRACE_WINDOW = 0.2; // 꾸밈음: 원래 노트의 마지막 터치 뒤 이 시간 안에 쳐야 함
const DELIVERY_SLACK = 0.04;     // 터치 이벤트가 늦게 도착할 여유 (시간 초과 판정에만 씀)
const POINTS = { perfect: 100, good: 50, miss: 0 };

// 어느 쪽 터치로 칠 수 있는 노트인가
const ACCEPTS = {
  left: ['left', 'both', 'any'], // any = [더더] 의 둘째 덩 (꾸밈음, 아무 쪽)
  right: ['right', 'cross', 'crossboth', 'both', 'any'], // 넘겨치기·(덩)은 궁채가 열편으로 넘어가므로 오른쪽
};

// 노트를 맞혔을 때 나는 소리 (넘겨치기는 열편 소리)
const NOTE_SOUND = { left: 'left', right: 'right', cross: 'cross', crossboth: 'crossboth', both: 'both', any: 'both' }; // cross = 궁 소리를 작게 (audio.js)

// 꾸밈음을 빼먹었을 때 한 단계 낮춤
const DOWNGRADE = { perfect: 'good', good: 'good' };

export function createJudge(chartNotes, onJudge) {
  // chartNotes 는 시각 순으로 정렬되어 있어야 함 (chart.js 에서 정렬)
  const notes = chartNotes.map((n) => ({
    ...n,
    judged: false,
    result: null,
    hits: {},         // 덩일 때 { left: 시각, right: 시각 }
    graceWait: null,  // 꾸밈음 기다리는 중: { until, result, offset, mainTime }
  }));
  const state = { score: 0, combo: 0, maxCombo: 0, counts: { perfect: 0, good: 0, miss: 0 } };

  // 최종 판정. extra: { reason, grace } — reason 은 터치 없이 생긴 Miss 의 이유,
  // grace 는 꾸밈음 결과('hit' | 'missed')
  function finish(note, result, offset, extra = {}) {
    note.judged = true;
    note.result = result;
    note.graceWait = null;
    state.counts[result]++;
    state.score += POINTS[result];
    state.combo = result === 'miss' ? 0 : state.combo + 1;
    state.maxCombo = Math.max(state.maxCombo, state.combo);
    onJudge({ note, result, offset, ...extra });
  }

  function grade(offset) {
    const a = Math.abs(offset);
    if (a <= WINDOW.perfect) return 'perfect';
    if (a <= WINDOW.good) return 'good';
    return 'miss';
  }

  // 원래 노트(덩 등)가 성공했을 때: 꾸밈음이 있으면 기다리고, 없으면 바로 판정
  function mainDone(note, result, offset, mainTime, info) {
    if (note.grace) {
      note.graceWait = { until: mainTime + GRACE_WINDOW, result, offset, mainTime };
      return { ...info, status: 'grace-wait', result, offset };
    }
    finish(note, result, offset);
    return { ...info, status: 'judged', result, offset };
  }

  // 터치 한 번을 처리하고 무슨 일이 있었는지 돌려준다.
  // { status: 'judged' | 'pending' | 'grace-wait' | 'none', sound, note, offset, result, gap, grace, nearest }
  // [더더] 둘째 덩을 한 손으로 인정한 뒤, 반대 손도 같이 쳤으면 그 터치는 흘려보냄 (다음 노트를 가로채지 않게)
  let absorb = null; // { side, at, until, note }

  function hit(side, t) {
    if (absorb && absorb.side === side && t <= absorb.until) {
      // 다음 노트에 더 가까운 터치면 흘리지 않고 그 노트로 (한 손으로 친 뒤 다음 덩을 칠 때)
      const next = notes.find((n) => !n.judged && !n.graceWait && n !== absorb.note && ACCEPTS[side].includes(n.lane)
        && Math.abs(t - n.time) <= WINDOW.good);
      const note = absorb.note;
      const closerToNext = next && Math.abs(t - next.time) < t - absorb.at;
      absorb = null;
      if (!closerToNext) return { status: 'absorbed', sound: null, note };
    }
    // 1) 꾸밈음을 기다리는 노트가 있으면 그쪽이 먼저.
    //    원래 노트 "다음에 들어온" 터치면 인정 (시각 보정으로 덩과 같은 순간이 나와도 됨)
    for (const n of notes) {
      if (!n.graceWait || !ACCEPTS[side].includes(n.grace.lane)) continue;
      if (t > n.graceWait.until) continue;
      const { result, offset, mainTime } = n.graceWait;
      finish(n, result, offset, { grace: 'hit' });
      if (n.grace.lane === 'any') absorb = { side: side === 'left' ? 'right' : 'left', at: t, until: t + DEONG_GAP, note: n };
      return {
        status: 'judged', sound: NOTE_SOUND[n.grace.lane], note: n,
        result, offset, grace: 'hit', graceDelay: t - mainTime,
      };
    }

    // 2) 판정 범위 안에서 "가장 이른" 노트에 맞춘다.
    //    (가장 가까운 노트를 고르면 (쿵)따처럼 간격이 짧을 때 늦게 친 쿵이 따를 가로챌 수 있음)
    let best = null;
    for (const n of notes) {
      if (n.judged || n.graceWait || !ACCEPTS[side].includes(n.lane)) continue;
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
      return mainDone(best, grade(offset), offset, t, { sound: NOTE_SOUND[best.lane], note: best });
    }

    // 덩: 한쪽 먼저 들어오면 반대쪽을 기다린다
    best.hits[side] = t;
    const { left, right } = best.hits;
    if (left === undefined || right === undefined) {
      return { status: 'pending', sound: null, note: best, offset };
    }

    const gap = Math.abs(left - right);
    if (gap > DEONG_GAP) {
      finish(best, 'miss', null, { reason: 'gap' });
      return { status: 'judged', sound: null, note: best, offset, result: 'miss', gap };
    }
    // 두 터치 중 더 어긋난 쪽 기준
    const offL = left - best.time;
    const offR = right - best.time;
    const worst = Math.abs(offL) > Math.abs(offR) ? offL : offR;
    return mainDone(best, grade(worst), worst, Math.max(left, right), { sound: 'both', note: best, gap });
  }

  // 디버그용: 시각이 가장 가까운 노트 (쪽·판정 여부 상관없이)
  function nearestNote(t) {
    let best = null;
    for (const n of notes) {
      if (!best || Math.abs(t - n.time) < Math.abs(t - best.time)) best = n;
    }
    return best;
  }

  // 매 프레임: 지나간 노트, 한쪽만 친 덩, 빼먹은 꾸밈음 처리
  function update(t) {
    for (const n of notes) {
      if (n.judged) continue;
      if (n.graceWait) {
        if (t > n.graceWait.until + DELIVERY_SLACK) {
          finish(n, DOWNGRADE[n.graceWait.result], n.graceWait.offset, { grace: 'missed' });
        }
        continue;
      }
      if (n.lane === 'both') {
        const first = n.hits.left ?? n.hits.right;
        if (first !== undefined && t - first > DEONG_GAP + DELIVERY_SLACK) {
          finish(n, 'miss', null, { reason: n.hits.left !== undefined ? 'oneside-left' : 'oneside-right' });
          continue;
        }
      }
      if (t - n.time > WINDOW.good + (n.lane === 'both' ? DELIVERY_SLACK : 0)) {
        finish(n, 'miss', null, { reason: 'passed' });
      }
    }
  }

  const done = () => notes.every((n) => n.judged);

  return { notes, state, hit, update, done };
}
