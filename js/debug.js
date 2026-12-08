// 디버그 표시: 터치할 때마다 "어느 쪽 / 몇 ms / 어떤 노트에 매칭됐는지"를 화면 구석에 보여 준다.
// 시작 화면의 "디버그 표시" 체크 또는 주소 뒤에 ?debug=1 로 켠다.

const MAX_LINES = 6;
const STORE_KEY = 'pungmul.debug';

export function createDebug(panel, checkbox) {
  const params = new URLSearchParams(location.search);
  let enabled = params.get('debug') === '1' || localStorage.getItem(STORE_KEY) === '1';
  let chart = null;
  const lines = [];
  const lastTouch = { left: null, right: null };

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
    const sub = chart.subdivision;
    const slots = Math.round(note.beat * sub);
    const beat = Math.floor(slots / sub);
    const slot = slots % sub;
    const bar = Math.floor(beat / chart.beatsPerBar) + 1;
    return `${bar}-${(beat % chart.beatsPerBar) + 1}-${slot}`;
  }

  const ms = (sec) => `${sec >= 0 ? '+' : '−'}${Math.round(Math.abs(sec) * 1000)}ms`;
  const sideMark = { left: 'L', right: 'R' };
  const needs = { left: 'L', right: 'R', both: 'LR', cross: 'R' }; // 그 노트를 치는 쪽
  // 노트 이름: 구음 글자. 넘겨치기는 →, 글자가 덩이 아닌 양쪽 노트(더)는 (덩)
  const name = (n) => n.gueum + (n.lane === 'cross' ? '→' : n.lane === 'both' && n.gueum !== '덩' ? '(덩)' : '');
  const label = { perfect: 'Perfect', good: 'Good', miss: 'Miss' };

  return {
    get enabled() { return enabled; },

    reset(c) {
      chart = c;
      lines.length = 0;
      lastTouch.left = lastTouch.right = null;
      panel.innerHTML = '';
      push('쪽 노트 마디-박-칸 ±ms(−빠름) 간격/직전/지연(ms)', 'dim');
    },

    // 터치 한 번의 결과
    touch(side, t, info, delay, source) {
      const prev = lastTouch[side];
      lastTouch[side] = t;
      const since = prev === null ? '' : ` 직전${Math.round((t - prev) * 1000)}`;
      const extra = ` 지연${Math.round(delay * 1000)}${source === 'touch' ? '' : ' ' + source}`;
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
      const gap = info.gap !== undefined ? ` 간격${Math.round(info.gap * 1000)}` : '';
      const off = info.result === 'miss' ? '' : ` ${ms(info.offset)}`;
      push(`${head} ${label[info.result]}${off}${gap}${since}${extra}`, info.result);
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
