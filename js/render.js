// 화면 그리기: 오른쪽에서 왼쪽 판정선으로 흘러오는 노트 한 줄 (guide "full": 노트 + 구음 글자)

export const JUDGE_X_RATIO = 0.15; // 판정선 위치 (화면 너비 비율). CSS .judgement 의 left 와 맞출 것
const APPROACH_SEC = 1.6;          // 노트가 화면 오른쪽 끝에서 판정선까지 오는 시간

const COLORS = {
  left: '#3b82f6',
  right: '#ef4444',
  both: '#a855f7',
  cross: '#ef4444', // 누를 곳(열편)과 같은 색. 궁채라는 건 마름모 모양으로 표시
  miss: '#6b7280',
  beat: 'rgba(255,255,255,0.10)',
  bar: 'rgba(255,255,255,0.28)',
  judgeLine: '#fbbf24',
  text: '#f3ece4',
};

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

  // t: 곡 시작부터 지난 초 (음수면 아직 시작 전)
  function draw(t, chart, notes) {
    g.clearRect(0, 0, w, h);

    const judgeX = w * JUDGE_X_RATIO;
    const speed = (w - judgeX) / APPROACH_SEC; // px/초
    const xOf = (time) => judgeX + (time - t) * speed;
    const laneY = h * 0.42;
    const r = Math.max(11, Math.min(15, h * 0.075));

    // 줄 바탕
    g.fillStyle = 'rgba(255,255,255,0.04)';
    g.fillRect(0, laneY - r * 2, w, r * 4);

    // 박 선 (마디 첫 박은 진하게)
    for (let b = 0; b <= chart.totalBeats; b++) {
      const x = xOf(b * chart.secPerBeat);
      if (x < -2 || x > w + 2) continue;
      const isBar = b % chart.beatsPerBar === 0;
      g.strokeStyle = isBar ? COLORS.bar : COLORS.beat;
      g.lineWidth = isBar ? 2 : 1;
      g.beginPath();
      g.moveTo(x, laneY - r * 2);
      g.lineTo(x, laneY + r * 2);
      g.stroke();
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
    g.font = `700 ${Math.round(r * 1.15)}px sans-serif`;
    for (let i = notes.length - 1; i >= 0; i--) {
      const n = notes[i];
      if (n.judged && n.result !== 'miss') continue; // 맞힌 노트는 사라짐
      const x = xOf(n.time);
      if (x < -r * 2 || x > w + r * 2) continue;

      const missed = n.result === 'miss';
      g.globalAlpha = missed ? 0.35 : 1;
      drawNote(g, n.lane, x, laneY, r, missed ? COLORS.miss : COLORS[n.lane]);

      // 구음 글자
      g.fillStyle = COLORS.text;
      g.fillText(n.gueum, x, laneY + r * 2.2);
      g.globalAlpha = 1;
    }
  }

  return { draw, resize };
}

function drawNote(g, lane, x, y, r, color) {
  g.fillStyle = color;
  g.strokeStyle = 'rgba(255,255,255,0.85)';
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

    g.strokeStyle = '#fff';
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
    return;
  }

  const radius = lane === 'both' ? r * 1.45 : r; // 덩은 큰 노트
  g.beginPath();
  g.arc(x, y, radius, 0, Math.PI * 2);
  g.fill();
  g.stroke();
}
