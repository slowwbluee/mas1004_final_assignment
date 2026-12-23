// 지도 화면: 단원 현판 + 지그재그 길 위의 레슨 동그라미, 레슨 카드(아래에서 올라옴)
// - 깨기 전 레슨은 이름 대신 風, 깬 다음에야 이름(short 또는 title)과 별이 보임
// - 기초 레슨 카드: 장구 그림 + 치는 법 + 소리 듣기·보기
// - 가락 레슨 카드: 구음 미리보기, 속도, 별 단계 (★ 가락보 / ★★ 노트만 / ★★★ 쇠 소리 + 첫 박)

import { LEVELS, starsOf, maxLevel, levelState, passOf } from './course.js';
import { SPEEDS, BASE_BPM } from './chart.js';

const ROW = 112;       // 레슨 사이 세로 간격 (px)
const ZIG = [0, 1, 0, -1]; // 지그재그: 가운데 → 오른쪽 → 가운데 → 왼쪽
const ZIG_X = 72;      // 좌우로 벗어나는 거리 (px)

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ★★★ 카드 설명: 가락별 힌트 (course.json hint3, js/chart.js hintNotes)
const HINT3_DESC = {
  bar: '장단 첫 박 노트만 보임',
  beats: '박마다 첫 칸(대박) 노트만 보임',
  firstCross: '줄마다 첫 넘겨치기 (쿵)만 보임',
  mixed: '가락마다 힌트 노트 몇 개만 보임',
};

function hint3Desc(h) {
  if (Array.isArray(h)) return `${h.join('·')}박 첫 칸 노트만 보임`;
  if (h && typeof h === 'object' && 'base' in h) {
    const extra = [h.hideDeongRun && '덩만 이어지는 곳은 안 보임', h.lines && Object.keys(h.lines).length && '몇몇 줄은 노트를 더 보여 줌'].filter(Boolean);
    return `${hint3Desc(h.base)}${extra.length ? ` (${extra.join(', ')})` : ''}`;
  }
  if (h && typeof h === 'object' && 'once' in h) {
    const short = (x) => ({ bar: '장단 첫 박', beats: '대박', firstCross: '첫 (쿵)' })[x] || hint3Desc(x).replace(/ (노트만 )?보임$/, '');
    if (h.once?.base) return `${hint3Desc(h.once.base)}, 몇몇 줄은 노트를 더 보여 줌 (처음 한 바퀴에 더 많이)`;
    return `처음 한 번은 ${short(h.once)}, 그다음은 ${short(h.then ?? 'bar')}만 보임`;
  }
  if (h && typeof h === 'object') {
    const parts = [];
    if (h.first?.length) parts.push(`${h.first.join('·')}박 첫 칸`);
    if (h.all?.length) parts.push(`${h.all.join('·')}박 노트 전부`);
    return `${parts.join(' + ')} 보임`;
  }
  return HINT3_DESC[h];
}

export function starText(n, max = 3) {
  return '★'.repeat(n) + `<span class="off">${'★'.repeat(Math.max(0, max - n))}</span>`;
}

// 지도 그리기. onPick(lesson, state) 은 동그라미를 눌렀을 때
// showNames: 모든 레슨 열기(시연)일 때는 깨기 전에도 이름을 보여 줌
export function renderMap(box, units, progress, states, onPick, showNames = false) {
  box.innerHTML = '';
  let currentNode = null;
  const width = box.clientWidth || 360;
  const cx = width / 2;

  for (const u of units) {
    const banner = document.createElement('div');
    banner.className = 'unit' + (u.locked ? ' locked' : '');
    banner.innerHTML = `<div class="name">${esc(u.title)}</div><div class="desc">${esc(u.desc)}</div>`;
    box.append(banner);

    const path = document.createElement('div');
    path.className = 'path';
    const pts = [];
    let y = 62;
    u.lessons.forEach((l, i) => {
      if (l.big && i > 0) y += 14;
      pts.push({ x: cx + ZIG[i % ZIG.length] * ZIG_X, y, l });
      y += ROW + (l.big ? 14 : 0);
    });
    path.style.height = `${y - ROW + 70}px`;

    // 점선 길 (동그라미 사이를 부드럽게)
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', width);
    svg.setAttribute('height', y);
    let d = '';
    pts.forEach((p, i) => {
      if (i === 0) d += `M${p.x},${p.y}`;
      else {
        const q = pts[i - 1];
        const my = (q.y + p.y) / 2;
        d += ` C${q.x},${my} ${p.x},${my} ${p.x},${p.y}`;
      }
    });
    svg.innerHTML = `<path d="${d}" fill="none" stroke="${u.locked ? '#e0cba6' : '#c9a57c'}" stroke-width="6" stroke-linecap="round" stroke-dasharray="2 14"/>`;
    path.append(svg);

    for (const p of pts) {
      const l = p.l;
      const st = states[l.id];
      const node = document.createElement('button');
      node.type = 'button';
      node.className = `node ${st}${l.big ? ' big' : ''}`;
      node.style.left = `${p.x}px`;
      node.style.top = `${p.y}px`;
      node.dataset.lesson = l.id;
      const stars = starsOf(progress, l.id);
      if (st === 'done' || (showNames && st !== 'soon')) {
        const name = l.short || l.title;
        if (name.length > 3) node.classList.add('long');
        node.innerHTML = esc(name)
          + (st === 'done' ? `<span class="stars">${l.basic ? '✓' : starText(stars, maxLevel(l))}</span>` : '');
        node.setAttribute('aria-label', `${l.title} (${l.basic ? '통과' : `별 ${stars}개`})`);
      } else {
        // 깨기 전에는 이름을 숨기고 風
        node.innerHTML = '<span class="wind">風</span>';
        node.setAttribute('aria-label', st === 'soon' ? '준비 중' : st === 'locked' ? '잠김' : '다음 레슨');
      }
      if (l.candidate && st !== 'soon') node.insertAdjacentHTML('beforeend', '<span class="tag">후보</span>');
      node.addEventListener('click', () => onPick(l, st));
      path.append(node);

      if (st === 'current') {
        const bubble = document.createElement('div');
        bubble.className = 'bubble';
        bubble.textContent = '시작!';
        bubble.style.left = `${p.x}px`;
        bubble.style.top = `${p.y - (l.big ? 46 : 37) - 10}px`;
        path.append(bubble);
        currentNode = node;
      }
    }
    box.append(path);
  }
  return currentNode;
}

export function scrollToNode(box, node) {
  if (!node) return;
  const top = node.offsetTop + node.parentElement.offsetTop;
  box.scrollTop = Math.max(0, top - box.clientHeight * 0.45);
}

// ---- 레슨 카드 ----

// 구음 미리보기: 첫 가락의 앞 8박 (박마다 소박 칸)
function gueumPreview(garak) {
  const sub = garak.subdivision || 3;
  const beats = Math.min(garak.length || 8, 8);
  const cells = Array.from({ length: beats * sub }, () => null);
  for (const n of garak.tracks.janggu) {
    const k = Math.round(n.beat * sub);
    if (k < cells.length) cells[k] = n;
  }
  const cls = { left: 'L', right: 'R', both: 'B', cross: 'X', crossboth: 'XB' };
  let html = '';
  for (let b = 0; b < beats; b++) {
    html += '<span class="beat">';
    for (let s = 0; s < sub; s++) {
      const n = cells[b * sub + s];
      html += n ? `<span class="k ${cls[n.lane]}">${esc(n.gueum)}</span>` : '<span class="k rest"></span>';
    }
    html += '</span>';
  }
  return `<div class="gueum" aria-label="구음 미리보기">${html}</div>`;
}

// ctx: { progress, unlockAll, speedKey, onSpeed(key), onStart(level), onListen(), onShow(faces) }
export function renderLessonSheet(body, lesson, ctx) {
  const u = lesson.unit;
  const head = `<div class="grip"></div>
    <div class="unitname">${esc(u.title)} · ${lesson.index + 1}번째</div>
    <div class="title">${esc(lesson.title)}</div>
    ${lesson.sub ? `<div class="sub">${esc(lesson.sub)}</div>` : ''}`;

  if (lesson.basic) {
    const lane = lesson.lane;
    const leftT = lane === 'left' || lane === 'both' || lesson.grace === 'left';
    const rightT = lane === 'right' || lane === 'both' || lane === 'cross';
    body.innerHTML = `${head}
      <div class="drum" aria-hidden="true">
        <div class="body"></div>
        ${lane === 'cross' ? '<div class="arrow">궁채 →</div>' : ''}
        <div class="face left${leftT ? ' target' : ''}">궁편</div>
        <div class="face right${rightT ? ' target' : ''}">열편</div>
      </div>
      <div class="listen">
        <button type="button" data-act="listen">🔊 소리 듣기</button>
        <button type="button" data-act="show">👀 치는 모습</button>
      </div>
      <div class="explain">${lesson.how || ''}</div>
      <button type="button" class="btn" data-act="start">따라 치기 (8번)</button>
      <p class="fine">${Math.round(passOf(1) * 100)}% 넘게 맞히면 통과</p>`;
    body.querySelector('[data-act=listen]').addEventListener('click', () => ctx.onListen());
    body.querySelector('[data-act=show]').addEventListener('click', () => ctx.onShow({
      left: body.querySelector('.face.left'), right: body.querySelector('.face.right'),
    }));
    body.querySelector('[data-act=start]').addEventListener('click', () => ctx.onStart(1));
    return;
  }

  const stars = starsOf(ctx.progress, lesson.id);
  const best = ctx.progress[lesson.id]?.best || {};
  // 처음 고른 단계: 아직 안 깬 가장 낮은 단계 (열린 것 중)
  let selected = 1;
  for (let lv = 1; lv <= 3; lv++) if (levelState(ctx.progress, lesson, lv, ctx.unlockAll) === 'open') selected = lv;
  selected = Math.min(selected, stars + 1);
  if (levelState(ctx.progress, lesson, selected, ctx.unlockAll) !== 'open') selected = 1;

  const steps = [1, 2, 3].map((lv) => {
    const st = levelState(ctx.progress, lesson, lv, ctx.unlockAll);
    const L = LEVELS[lv];
    const desc = lv !== 3 ? L.desc : hint3Desc(ctx.hint3) || L.desc;
    const note = st === 'no-soe' ? '쇠 가락 준비 중' : st === 'locked' ? `★${lv - 1 > 1 ? '★' : ''} 먼저` : `${desc} · ${Math.round(passOf(lv) * 100)}%`;
    const b = best[lv] ? `${Math.round(best[lv] * 100)}%` : '';
    return `<button type="button" class="step ${st}" data-level="${lv}" ${st === 'open' ? '' : 'aria-disabled="true"'}>
      <span class="st">${starText(lv)}</span>
      <span class="what"><b>${L.name}</b><span>${note}</span></span>
      <span class="best">${st === 'open' ? b : '🔒'}</span>
    </button>`;
  }).join('');

  // tempoFactor: 숫자 하나 또는 [가장 느린, 가장 빠른] (빠르기 곡선이 있는 레슨은 "68~75 BPM")
  const [tLo, tHi] = Array.isArray(ctx.tempoFactor) ? ctx.tempoFactor : [ctx.tempoFactor || 1, ctx.tempoFactor || 1];
  const bpmText = (f) => {
    const lo = Math.round(BASE_BPM * tLo * f), hi = Math.round(BASE_BPM * tHi * f);
    return lo === hi ? `${lo} BPM` : `${lo}~${hi}`;
  };
  const chips = Object.entries(SPEEDS).map(([k, s]) =>
    `<button type="button" data-speed="${k}"${k === ctx.speedKey ? ' class="selected"' : ''}>${s.label}<small>${bpmText(s.factor)}</small></button>`).join('');

  const order = lesson.parts.length > 1
    ? `<div class="sub">${lesson.parts.map((p) => esc(p.label || p.garakData?.title)).join(' → ')}</div>` : '';

  body.innerHTML = `${head}${order}
    ${lesson.candidate ? '<div class="notice">후보 가락보예요. 사진을 모델이 읽은 것이라 동아리 확인 전이에요.</div>' : ''}
    ${gueumPreview(lesson.parts[0].garakData)}
    <div class="speed-chips">${chips}</div>
    ${steps}
    <button type="button" class="btn" data-act="start"></button>`;

  const startBtn = body.querySelector('[data-act=start]');
  const select = (lv) => {
    selected = lv;
    for (const s of body.querySelectorAll('.step')) s.classList.toggle('selected', Number(s.dataset.level) === lv);
    startBtn.textContent = `${'★'.repeat(lv)} 시작`;
  };
  for (const s of body.querySelectorAll('.step')) {
    s.addEventListener('click', () => {
      const lv = Number(s.dataset.level);
      if (levelState(ctx.progress, lesson, lv, ctx.unlockAll) === 'open') select(lv);
    });
  }
  for (const c of body.querySelectorAll('[data-speed]')) {
    c.addEventListener('click', () => {
      for (const o of body.querySelectorAll('[data-speed]')) o.classList.toggle('selected', o === c);
      ctx.onSpeed(c.dataset.speed);
    });
  }
  startBtn.addEventListener('click', () => ctx.onStart(selected));
  select(selected);
}
