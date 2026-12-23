// 화면 그리기: 오른쪽에서 왼쪽 판정선으로 흘러오는 노트 한 줄
// guide: "full" 노트 + 구음 글자 (★) / "notes" 노트만 (★★) / "none" 힌트 노트만 (기본 장단 첫 박, 가락별 course.json hint3), 구음 없음 (★★★)

export const JUDGE_X_RATIO = 0.15; // 판정선 위치 (화면 너비 비율). CSS .judgement 의 left 와 맞출 것
const APPROACH_SEC = 1.6;          // 노트가 화면 오른쪽 끝에서 판정선까지 오는 시간
const MISS_SHOW_SEC = 0.6;         // Miss 표시가 판정선 왼쪽에 머무는 시간

// 전통 색: 궁편 쪽빛, 열편 주홍, 덩 자주 (css/style.css 의 --gung --yeol --deong 과 같음)
const COLORS = {
  left: '#2f5b8c',
  right: '#b3412f',
  both: '#6e3b63',
  cross: '#b3412f', // 누를 곳(열편)과 같은 색. 궁채라는 건 마름모 모양으로 표시
  any: '#6e3b63', // [더더] 의 둘째 덩 꼬리 (아무 쪽): 덩 색
  crossboth: '#b3412f', // (덩): 오른쪽 하나로 치므로 열편 색, 덩 크기 + → 표시
  miss: '#b5a08a',
  missText: '#b3412f',
  lane: 'rgba(122,78,45,0.07)',
  beat: 'rgba(122,78,45,0.16)',
  bar: 'rgba(122,78,45,0.42)',
  judgeLine: '#c08a2e',
  text: '#3b2a1a',
  edge: '#fbf4e4', // 노트 테두리 (한지색)
};
const TITLE_FONT = "'Song Myung', 'Nanum Myeongjo', serif";
const BODY_FONT = "'Gowun Dodum', sans-serif";

export function createRenderer(canvas) {
  const g = canvas.getContext('2d');
  let w = 0;
  let h = 0;

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    w = rect.width;
    h = rect.height;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  // Miss 표시: 놓친 노트 이름을 판정선 바로 왼쪽에 잠깐 띄운다 (가장 최근 것 하나)
  let missMark = null; // { gueum, at }
  function showMiss(note, t) {
    missMark = { gueum: note.gueum, at: t };
  }
  function reset() {
    missMark = null;
  }

  // t: 곡 시작부터 지난 초 (음수면 아직 시작 전)
  function draw(t, chart, notes, guide = 'full') {
    g.clearRect(0, 0, w, h);

    const judgeX = w * JUDGE_X_RATIO;
    const speed = (w - judgeX) / APPROACH_SEC; // px/초
    const xOf = (time) => judgeX + (time - t) * speed;
    const laneY = h * 0.42;
    const r = Math.max(11, Math.min(15, h * 0.075));

    // 줄 바탕
    g.fillStyle = COLORS.lane;
    g.fillRect(0, laneY - r * 2, w, r * 4);

    // 박 선 (마디 첫 박은 진하게)
    for (const { time, isBar } of chart.beats) {
      const x = xOf(time);
      if (x < -2 || x > w + 2) continue;
      g.strokeStyle = isBar ? COLORS.bar : COLORS.beat;
      g.lineWidth = isBar ? 2 : 1;
      g.beginPath();
      g.moveTo(x, laneY - r * 2);
      g.lineTo(x, laneY + r * 2);
      g.stroke();
    }

    // 쉬는 구간: 옅은 띠 + "쉼" (박 선은 그대로 지나감)
    for (const rest of chart.rests || []) {
      const x0 = xOf(rest.start);
      const x1 = xOf(rest.end);
      if (x1 < 0 || x0 > w) continue;
      g.fillStyle = 'rgba(122,78,45,0.10)';
      g.fillRect(x0, laneY - r * 2, x1 - x0, r * 4);
      g.fillStyle = 'rgba(122,78,45,0.55)';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      // 아주 짧은 쉼(반 칸, 예: 7채 4줄 앞 약 0.1초)은 글자가 노트에 가려서 띠만
      if (x1 - x0 < r * 2.5) continue;
      // 짧은 쉼(1칸)은 띠가 좁아 다음 노트에 가리므로 띠 위쪽에 작게
      const narrow = x1 - x0 < r * 5;
      g.font = `${Math.round(r * (narrow ? 0.85 : 1.5))}px ${TITLE_FONT}`;
      g.fillText('쉼', narrow ? x0 + (x1 - x0) * 0.4 : (x0 + x1) / 2, narrow ? laneY - r * 1.5 : laneY);
    }

    // 판정선
    g.strokeStyle = COLORS.judgeLine;
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(judgeX, laneY - r * 2.6);
    g.lineTo(judgeX, laneY + r * 2.6);
    g.stroke();

    // 노트 (나중 노트부터 그려서 앞 노트가 위에 오게)
    g.textAlign = 'center';
    g.textBaseline = 'top';
    g.font = `${Math.round(r * 1.25)}px ${TITLE_FONT}`;
    // ★★★ (guide 'none'): 힌트 노트만 보여 줌 (n.hint: js/chart.js hintNotes, 가락별 course.json hint3. 기본 = 장단 첫 박)
    // 쇠 소리만으로는 너무 어려워서 짚어 줌 (사용자 요청). hint 가 없는 차트는 장단 첫 박(마디-1-0)
    const firstBeat = (n) => n.hint ?? /^\d+-1-0$/.test(n.pos || '');
    for (let i = notes.length - 1; i >= 0; i--) {
      const n = notes[i];
      if (guide === 'none' && !firstBeat(n)) continue;
      if (n.judged && n.result !== 'miss') continue; // 맞힌 노트는 사라짐
      const x = xOf(n.time);
      if (x < -r * 4 || x > w + r * 4) continue;

      const missed = n.result === 'miss';
      g.globalAlpha = missed ? 0.35 : 1;
      if (n.graceWait) {
        // 원래 노트는 맞힘 → 꾸밈음 꼬리만 남김
        drawGrace(g, n, x, laneY, r, COLORS[n.grace.lane]);
        g.globalAlpha = 1;
        continue;
      }
      drawNote(g, n.lane, x, laneY, r, missed ? COLORS.miss : COLORS[n.lane]);
      if (n.grace) drawGrace(g, n, x, laneY, r, missed ? COLORS.miss : COLORS[n.grace.lane]); // 꼬리는 위에 겹쳐 그림

      // 구음 글자 (★ 가락보 단계만)
      if (guide === 'full') {
        g.fillStyle = COLORS.text;
        g.fillText(n.gueum, x, laneY + r * 2.2);
      }
      g.globalAlpha = 1;
    }

    // Miss 표시 (판정선 바로 왼쪽, 구음 글자 줄)
    if (missMark) {
      const age = t - missMark.at;
      if (age < 0 || age > MISS_SHOW_SEC) {
        if (age > MISS_SHOW_SEC) missMark = null;
      } else {
        const fade = Math.min(1, (MISS_SHOW_SEC - age) / 0.2); // 마지막 0.2초 동안 흐려짐
        // 노트 줄 바로 위 빈 칸에 표시 (구음 글자 줄은 판정선을 지나는 노트 글자와 겹침)
        const mx = Math.max(judgeX * 0.55, 26);
        const bandTop = laneY - r * 2;
        g.globalAlpha = fade;
        g.fillStyle = COLORS.missText;
        g.textBaseline = 'bottom';
        g.font = `${Math.round(r * 1.05)}px ${TITLE_FONT}`;
        if (guide !== 'none') g.fillText(missMark.gueum, mx, bandTop - 4); // ★★★ 은 무슨 노트였는지 안 알려 줌
        g.font = `700 ${Math.round(r * 1.1)}px ${BODY_FONT}`;
        g.fillText('Miss', mx, bandTop - 4 - r * 1.25);
        g.textBaseline = 'top';
        g.globalAlpha = 1;
      }
    }
  }

  return { draw, resize, showMiss, reset };
}

// 꾸밈음 꼬리: 원래 노트 오른쪽(시간상 뒤)에 일반 노트와 같은 크기로 겹쳐, 원래 노트 위에 그린다.
// 너무 멀리 떨어뜨리면 화면상 늦게 치라는 뜻으로 보여 박자가 늘어지므로,
// 중심을 원래 노트 반지름의 0.85배 지점(화면상 약 0.08초 뒤)에 둔다.
function drawGrace(g, note, x, y, r, color) {
  const main = note.lane === 'both' || note.lane === 'crossboth' ? r * 1.45 : r;
  const gx = x + main * 0.85;
  g.fillStyle = color;
  g.strokeStyle = COLORS.edge;
  g.lineWidth = 2;
  g.beginPath();
  g.arc(gx, y, r, 0, Math.PI * 2);
  g.fill();
  g.stroke();
}

function drawNote(g, lane, x, y, r, color) {
  g.fillStyle = color;
  g.strokeStyle = COLORS.edge;
  g.lineWidth = 2;

  if (lane === 'cross') {
    // 넘겨치기: 마름모 + 오른쪽 화살표 (궁채를 넘겨 열편을 친다)
    const s = r * 1.25;
    g.beginPath();
    g.moveTo(x, y - s);
    g.lineTo(x + s, y);
    g.lineTo(x, y + s);
    g.lineTo(x - s, y);
    g.closePath();
    g.fill();
    g.stroke();

    drawArrow(g, x, y, s);
    return;
  }

  if (lane === 'crossboth') {
    // (덩): 덩 크기의 열편 색 동그라미 + 오른쪽 화살표 (궁채를 넘겨 열채와 같이 열편을 친다)
    const R = r * 1.45;
    g.beginPath();
    g.arc(x, y, R, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    drawArrow(g, x, y, R * 0.95);
    return;
  }

  const radius = lane === 'both' ? r * 1.45 : r; // 덩은 큰 노트
  g.beginPath();
  g.arc(x, y, radius, 0, Math.PI * 2);
  g.fill();
  g.stroke();
}

// 넘겨치기 표시: 노트 안의 오른쪽 화살표 (s = 노트 반 크기)
function drawArrow(g, x, y, s) {
  g.strokeStyle = COLORS.edge;
  g.lineWidth = 2.5;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x - s * 0.45, y);
  g.lineTo(x + s * 0.45, y);
  g.moveTo(x + s * 0.12, y - s * 0.3);
  g.lineTo(x + s * 0.45, y);
  g.lineTo(x + s * 0.12, y + s * 0.3);
  g.stroke();
  g.lineCap = 'butt';
}
