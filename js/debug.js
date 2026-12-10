// 디버그 표시: 터치할 때마다 "어느 쪽 / 몇 ms / 어떤 노트에 매칭됐는지"를 화면 구석에 보여 준다.
// 설정의 "디버그 표시" 체크 또는 주소 뒤에 ?debug=1 로 켠다.

const MAX_LINES = 6;
const BIG_DELAY = 0.04;  // 이보다 큰 터치 지연은 ! 로 표시 (input.js 보정 상한과 같음)
const JANK_FRAME = 0.05; // 화면 프레임 간격이 이보다 길면 "끊김"
const STORE_KEY = 'pungmul.debug';

export function createDebug(panel, checkbox) {
  const params = new URLSearchParams(location.search);
  let enabled = params.get('debug') === '1' || localStorage.getItem(STORE_KEY) === '1';
  let chart = null;
  const lines = [];
  const lastTouch = { left: null, right: null };
  const frames = []; // 최근 긴 프레임 간격 [{ at, gap }] (performance.now 초)
  let lastFrame = null;

  checkbox.checked = enabled;
  checkbox.addEventListener('change', () => {
    enabled = checkbox.checked;
    localStorage.setItem(STORE_KEY, enabled ? '1' : '0');
    apply();
  });

  function apply() {
    panel.hidden = !enabled;
  }
  apply();

  function push(text, cls = '') {
    if (!enabled) return;
    lines.push({ text, cls });
    while (lines.length > MAX_LINES) lines.shift();
    panel.innerHTML = lines
      .map((l) => `<div class="${l.cls}">${escapeHtml(l.text)}</div>`)
      .join('');
  }

  // 노트 위치를 "마디-박-칸" 으로 (1부터). 예: beat 7.333 → 2-4-1
  function pos(note) {
    if (!chart || !note) return '?';
    if (note.pos) return note.pos;
    const sub = chart.subdivision;
    const slots = Math.round(note.beat * sub);
    const beat = Math.floor(slots / sub);
    const slot = slots % sub;
    const bar = Math.floor(beat / chart.beatsPerBar) + 1;
    return `${bar}-${(beat % chart.beatsPerBar) + 1}-${slot}`;
  }

  const ms = (sec) => `${sec >= 0 ? '+' : '−'}${Math.round(Math.abs(sec) * 1000)}ms`;
  const sideMark = { left: 'L', right: 'R' };
  const needs = { left: 'L', right: 'R', both: 'LR', cross: 'R', crossboth: 'R' }; // 그 노트를 치는 쪽
  // 노트 이름: 구음 글자. 넘겨치기는 →, 글자가 덩이 아닌 양쪽 노트(더)는 (덩)
  const name = (n) => n.gueum + (n.lane === 'cross' || n.lane === 'crossboth' ? '→' : n.lane === 'both' && n.gueum !== '덩' && !n.grace ? '(덩)' : '');
  const label = { perfect: 'Perfect', good: 'Good', miss: 'Miss' };

  return {
    get enabled() { return enabled; },

    // 매 프레임 호출: 화면이 멈췄던 구간 기록 (터치 지연이 진짜 멈춤 때문인지 가리려고)
    frame(nowSec) {
      if (lastFrame !== null && nowSec - lastFrame > JANK_FRAME) {
        frames.push({ at: nowSec, gap: nowSec - lastFrame });
        if (frames.length > 20) frames.shift();
      }
      lastFrame = nowSec;
    },

    reset(c, offset = 0) {
      chart = c;
      lines.length = 0;
      lastTouch.left = lastTouch.right = null;
      panel.innerHTML = '';
      push('쪽 노트 마디-박-칸 ±ms(−빠름) 간격/직전/지연(ms)', 'dim');
      push(`타이밍 보정 ${offset ? ms(offset) : '없음'} (판정 시각에서 뺌)`, 'dim');
    },

    // 터치 한 번의 결과
    touch(side, t, info, delay, source) {
      const prev = lastTouch[side];
      lastTouch[side] = t;
      const since = prev === null ? '' : ` 직전${Math.round((t - prev) * 1000)}`;
      let extra = ` 지연${Math.round(delay.raw * 1000)}${delay.raw > BIG_DELAY ? '!' : ''}`;
      if (delay.raw > BIG_DELAY) {
        // 지연이 클 때: 그 직전 0.3초 안에 화면이 멈췄었는지
        const nowSec = performance.now() / 1000;
        const jank = frames.filter((f) => nowSec - f.at < 0.3 + delay.raw);
        if (jank.length) extra += ` 끊김${Math.round(Math.max(...jank.map((f) => f.gap)) * 1000)}`;
      }
      if (source !== 'touch') extra += ` ${source}`;
      const s = sideMark[side];

      if (info.status === 'none') {
        const n = info.nearest;
        const near = n
          ? ` 가까운:${name(n)}(${needs[n.lane]}) ${pos(n)} ${ms(t - n.time)}${n.judged ? ' 판정됨' : ''}`
          : '';
        push(`${s} 매칭없음${near}${since}${extra}`, 'none');
        return;
      }
      const n = info.note;
      const head = `${s} ${name(n)} ${pos(n)}`;
      if (info.status === 'pending') {
        push(`${head} ${ms(info.offset)} 대기${since}${extra}`, 'dim');
        return;
      }
      if (info.status === 'absorbed') {
        push(`${s} ${name(n)} 둘째 덩 반대손 (흘림)${since}${extra}`, 'dim');
        return;
      }
      if (info.grace === 'hit') {
        push(`${s} ${name(n)} 꾸밈음 덩뒤${Math.round(info.graceDelay * 1000)} → ${label[info.result]}${since}${extra}`, info.result);
        return;
      }
      const gap = info.gap !== undefined ? ` 간격${Math.round(info.gap * 1000)}` : '';
      const off = info.result === 'miss' ? '' : ` ${ms(info.offset)}`;
      const wait = info.status === 'grace-wait' ? ' 꾸밈음대기' : '';
      push(`${head} ${label[info.result]}${off}${gap}${wait}${since}${extra}`, info.status === 'grace-wait' ? 'dim' : info.result);
    },

    // 꾸밈음을 빼먹어 한 단계 낮아진 판정
    graceMissed(note, result) {
      push(`· ${name(note)} 꾸밈음 빠짐 → ${label[result]}`, 'good');
    },

    // 터치 없이 생긴 Miss (지나감, 덩 한쪽만)
    autoMiss(note, reason) {
      const why = {
        passed: '안 침',
        'oneside-left': '덩 L만 침',
        'oneside-right': '덩 R만 침',
      }[reason];
      if (!why) return;
      push(`· ${name(note)} ${pos(note)} Miss (${why})`, 'miss');
    },
  };
}

function escapeHtml(s) {
  return s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
}
