// 타이밍 맞추기: 일정한 박자("딱")에 맞춰 10번 터치 → 평균 오차를 보정값으로.
//
// - 박자는 게임 '보통'과 같은 90 BPM. 처음 4박은 준비 박(낮은 소리, 세지 않음)
// - 터치는 게임과 같은 입력 처리(이벤트 지연 보정 최대 40ms)를 거친 시각으로 잰다.
//   그래서 보정값에는 사람 + 폰 + 소리 출력의 남은 지연만 들어간다.
// - 화면 반짝임도 게임 노트처럼 Web Audio 시계 기준 (소리 출력 지연을 따로 빼지 않음 → 게임과 같은 조건)
// - 소리는 Web Audio 시계에 미리 예약 (setTimeout 안 씀)

import { now, playAt } from './audio.js';
import { summarize } from './stats.js';

export const CALIB_BPM = 90;
const COUNT_IN = 4;      // 준비 박
const TARGET_TAPS = 10;  // 이만큼 모이면 끝
const MAX_BEATS = 16;    // 준비 박 뒤 최대 박 수 (놓쳐도 이 안에서 10번)
export const MIN_TAPS = 7;       // 이보다 적게 쓸 수 있으면 다시
export const SD_LIMIT = 0.04;    // 표준편차가 이보다 크면 "박자가 고르지 않아요"
export const OFFSET_LIMIT = 0.25; // 보정값은 ±250ms 까지만

export function createCalibrator({ box, dot, count, onFinish }) {
  const spb = 60 / CALIB_BPM;
  let active = false;
  let start = 0;       // 첫 박(준비 박 포함) 시각
  let taps = [];       // { beat, error }
  let used = new Set(); // 이미 친 박 (한 박에 한 번만)
  let raf = 0;
  let nextTick = 0;     // 다음에 예약할 박

  const beatTime = (k) => start + k * spb;

  function begin() {
    active = true;
    taps = [];
    used = new Set();
    start = now() + 0.6;
    nextTick = 0;
    box.hidden = false;
    count.textContent = '준비…';
    raf = requestAnimationFrame(frame);
  }

  function frame() {
    if (!active) return;
    const t = now();
    // 곧 올 박 소리를 0.3초 앞서 예약 (끝나면 더 예약하지 않으니 남는 소리가 없음)
    while (nextTick < COUNT_IN + MAX_BEATS && beatTime(nextTick) < t + 0.3) {
      playAt(nextTick < COUNT_IN ? 'tickLow' : 'tick', beatTime(nextTick));
      nextTick++;
    }
    const k = Math.round((t - start) / spb);
    const since = t - beatTime(k);
    // 박마다 0.12초 반짝 (준비 박은 흐리게)
    dot.className = 'calib-dot' + (since >= 0 && since < 0.12 && k >= 0 ? (k < COUNT_IN ? ' flash-low' : ' flash') : '');
    if (k < COUNT_IN) count.textContent = k < 0 ? '준비…' : `준비 ${COUNT_IN - k}`;
    else count.textContent = `${taps.length} / ${TARGET_TAPS}`;
    // 다 모았거나 박이 끝났으면 마무리
    if (taps.length >= TARGET_TAPS || t > beatTime(COUNT_IN + MAX_BEATS - 1) + spb / 2) {
      finish();
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  // 터치: delay = 입력 지연 보정값 (input.js 와 같음)
  function tap(delay) {
    if (!active) return;
    const t = now() - delay.used;
    const k = Math.round((t - start) / spb); // 가장 가까운 박
    if (k < COUNT_IN || k >= COUNT_IN + MAX_BEATS || used.has(k)) return; // 준비 박·두 번 친 박은 버림
    used.add(k);
    taps.push({ beat: k, error: t - beatTime(k) });
  }

  function finish() {
    active = false;
    cancelAnimationFrame(raf);
    box.hidden = true;
    const errors = taps.map((x) => x.error);
    const sum = summarize(errors);
    let problem = null;
    if (sum.n < MIN_TAPS) problem = 'few';
    else if (sum.sd > SD_LIMIT) problem = 'uneven';
    const offset = Math.max(-OFFSET_LIMIT, Math.min(OFFSET_LIMIT, sum.mean));
    onFinish({ ...sum, errors, offset, clamped: offset !== sum.mean, problem });
  }

  function cancel() {
    active = false;
    cancelAnimationFrame(raf);
    box.hidden = true;
  }

  return { begin, tap, cancel, get active() { return active; } };
}
