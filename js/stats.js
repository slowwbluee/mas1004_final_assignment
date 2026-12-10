// 타이밍 통계: 평균 오차·표준편차 (타이밍 맞추기, 게임 결과 화면에서 같이 씀)
// 오차 = 친 시각 − 맞는 시각 (초). 음수 = 빠르게 침, 양수 = 늦게 침

export const OUTLIER_SD = 2; // 평균에서 표준편차 이 배수보다 더 벗어난 값은 빼고 다시 계산

function meanSd(xs) {
  const n = xs.length;
  if (!n) return { mean: 0, sd: 0 };
  const mean = xs.reduce((s, x) => s + x, 0) / n;
  const sd = n > 1 ? Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1)) : 0; // 표본 표준편차
  return { mean, sd };
}

// 돌려줌: { n, mean, sd, removed: [빠진 값], all: { mean, sd } (빼기 전) }
export function summarize(values) {
  const all = meanSd(values);
  const keep = all.sd > 0 ? values.filter((x) => Math.abs(x - all.mean) <= OUTLIER_SD * all.sd) : values.slice();
  const removed = values.filter((x) => !keep.includes(x));
  const { mean, sd } = meanSd(keep);
  return { n: keep.length, total: values.length, mean, sd, removed, all };
}

const ms = (sec) => Math.round(Math.abs(sec) * 1000);

// "30ms 빠름" / "25ms 늦음" / "거의 정확" (5ms 미만)
export function describeMean(sec) {
  if (ms(sec) < 5) return '거의 정확';
  return `${ms(sec)}ms ${sec < 0 ? '빠름' : '늦음'}`;
}

// "+32ms" / "−18ms"
export function signedMs(sec) {
  return `${sec < 0 ? '−' : '+'}${ms(sec)}ms`;
}

// 게임 결과 화면: "평균 30ms 빠름, 흔들림 ±25ms"
export function describeTiming(sum) {
  if (!sum || !sum.n) return '맞힌 노트가 없어요';
  return `평균 ${describeMean(sum.mean)}, 흔들림 ±${ms(sum.sd)}ms`;
}
