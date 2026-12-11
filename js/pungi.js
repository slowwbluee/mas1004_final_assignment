// 풍이: 지도를 따라다니는 바람 구름 캐릭터 (시안: docs/design/mascot-v5.html "후")
// - 평소: "지금 할 레슨" 동그라미 옆에 떠서 살랑 (길 바깥쪽에서 동그라미를 바라봄)
// - 레슨을 깨고 지도로 돌아오면: 웃는 얼굴로 깬 레슨 → 다음 레슨으로 날아감
// - 누르면: 구음 한마디 말풍선 + 그 소리

import { initAudio, playAt, now } from './audio.js';

const W = 100;            // 풍이 가로 (px). 세로는 viewBox 비율대로
const H = Math.round((W * 85) / 180);
const GAP = 6;            // 동그라미와 떨어진 거리

const FACES = {
  normal: `<ellipse cx="-9" cy="0" rx="3.2" ry="4.2" fill="#3a2a1a"/><ellipse cx="12" cy="0" rx="3.2" ry="4.2" fill="#3a2a1a"/>
    <circle cx="-8" cy="-1.5" r="1.1" fill="#fff"/><circle cx="13" cy="-1.5" r="1.1" fill="#fff"/>
    <path d="M-2 7 Q2 10 6 7" fill="none" stroke="#3a2a1a" stroke-width="1.8" stroke-linecap="round"/>`,
  happy: `<path d="M-13 1 Q-9 -5 -5 1" fill="none" stroke="#3a2a1a" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M8 1 Q12 -5 16 1" fill="none" stroke="#3a2a1a" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M-3 6 Q2 13 7 6 Z" fill="#b3412f" stroke="#3a2a1a" stroke-width="1.4" stroke-linejoin="round"/>`,
};

function svg() {
  return `<svg viewBox="-130 -45 180 85" width="${W}" height="${H}" aria-hidden="true">
  <defs>
    <radialGradient id="pg-blush"><stop offset="0" stop-color="#e58a73" stop-opacity=".75"/><stop offset="1" stop-color="#e58a73" stop-opacity="0"/></radialGradient>
    <linearGradient id="pg-body" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#fffdf6"/><stop offset=".6" stop-color="#fbf3e2"/><stop offset="1" stop-color="#ecdcbc"/></linearGradient>
  </defs>
  <g transform="rotate(-6)">
    <path d="M30 14 C44 8 44 -10 32 -14 C34 -32 12 -38 2 -28 C-6 -40 -28 -36 -30 -20
             C-44 -20 -54 -10 -66 -8 C-80 -6 -92 -14 -100 -24
             C-104 -10 -96 2 -82 6 C-70 10 -56 14 -40 20 C-26 30 -8 30 0 24 C10 30 24 26 30 14 Z"
          fill="url(#pg-body)" stroke="#6b4320" stroke-width="3" stroke-linejoin="round"/>
    <path d="M-100 -24 C-110 -34 -122 -28 -118 -18 C-115 -12 -107 -14 -109 -20" fill="none" stroke="#6b4320" stroke-width="2.8" stroke-linecap="round"/>
    <path d="M-86 -2 C-74 0 -62 -2 -50 -8" fill="none" stroke="#6b4320" stroke-width="1.6" stroke-linecap="round" opacity=".4"/>
    <path d="M-30 -20 C-22 -22 -18 -14 -23 -11 C-27 -9 -30 -13 -27 -15" fill="none" stroke="#6b4320" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M2 -28 C-2 -22 4 -18 8 -21" fill="none" stroke="#6b4320" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M-70 26 C-82 30 -96 28 -104 20" fill="none" stroke="#2f5b8c" stroke-width="2.4" stroke-linecap="round" opacity=".6"/>
    <g transform="translate(4 -4)">
      <g class="pg-face">${FACES.normal}</g>
      <ellipse cx="-16" cy="8" rx="6" ry="4" fill="url(#pg-blush)"/><ellipse cx="20" cy="8" rx="6" ry="4" fill="url(#pg-blush)"/>
    </g>
  </g>
</svg>`;
}

// 누르면 하는 말: [글자, [[소리, 몇 초 뒤], ...]]
const SAYINGS = [
  ['덩!', [['both', 0]]],
  ['쿵!', [['left', 0]]],
  ['따!', [['right', 0]]],
  ['더궁!', [['both', 0], ['left', 0.09]]],
  ['덩 따 쿵!', [['both', 0], ['right', 0.33], ['left', 0.66]]],
];

let el = null;
let sayTimer = 0;
let sayIndex = 0;

function setFace(name) {
  const f = el?.querySelector('.pg-face');
  if (f) f.innerHTML = FACES[name];
}

// 동그라미 옆 자리 (지도 스크롤 상자 기준 좌표). 길 바깥쪽에 두고 동그라미를 바라보게
function spotFor(box, node) {
  const b = box.getBoundingClientRect();
  const r = node.getBoundingClientRect();
  const cx = r.left + r.width / 2 - b.left + box.scrollLeft;
  const cy = r.top + r.height / 2 - b.top + box.scrollTop;
  const half = r.width / 2;
  const onRight = cx > box.clientWidth / 2 + 10; // 동그라미가 오른쪽이면 풍이는 왼쪽
  let x = onRight ? cx - half - GAP - W : cx + half + GAP;
  x = Math.max(4, Math.min(box.clientWidth - W - 4, x));
  const y = cy - H / 2 - 16;
  return { x, y, flip: !onRight }; // 오른쪽에 있으면 왼쪽(동그라미)을 보게 뒤집음
}

function say() {
  const [text, sounds] = SAYINGS[sayIndex++ % SAYINGS.length];
  const bubble = el.querySelector('.pg-say');
  bubble.textContent = text;
  bubble.classList.remove('show');
  void bubble.offsetWidth;
  bubble.classList.add('show');
  setFace('happy');
  clearTimeout(sayTimer);
  sayTimer = setTimeout(() => { bubble.classList.remove('show'); setFace('normal'); }, 1200);
  initAudio().then(() => {
    const t = now() + 0.02;
    for (const [kind, dt] of sounds) playAt(kind, t + dt);
  }).catch(() => {});
}

function make(box) {
  el = document.createElement('button');
  el.type = 'button';
  el.className = 'pungi';
  el.setAttribute('aria-label', '풍이');
  el.innerHTML = `<span class="pg-say"></span><span class="pg-float"><span class="pg-flip">${svg()}</span></span>`;
  el.addEventListener('click', (e) => { e.stopPropagation(); say(); });
  box.append(el);
}

// 지도를 다시 그린 뒤 부름. node: 지금 할 레슨, from: 방금 깬 레슨 동그라미 (있으면 거기서 날아옴)
export function placePungi(box, node, from = null) {
  el = null;
  if (!node) return;
  make(box);
  const to = spotFor(box, node);
  const move = (p) => {
    el.style.left = `${p.x}px`;
    el.style.top = `${p.y}px`;
    el.classList.toggle('flip', p.flip);
  };
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (!from || reduce || !el.animate) {
    move(to);
    return;
  }
  // 깬 레슨 옆에서 출발 → 위로 살짝 떠올랐다가 다음 레슨 옆으로
  const start = spotFor(box, from);
  const dx = start.x - to.x;
  const dy = start.y - to.y;
  move(to);
  el.classList.toggle('flip', to.x < start.x); // 날아가는 쪽을 바라봄
  el.classList.add('flying');
  setFace('happy');
  const dist = Math.hypot(dx, dy);
  const anim = el.animate([
    { transform: `translate(${dx}px, ${dy}px)` },
    { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 40}px) rotate(-4deg)`, offset: 0.5 },
    { transform: 'translate(0, 0)' },
  ], { duration: Math.min(1600, 700 + dist * 2.5), delay: 350, easing: 'ease-in-out', fill: 'backwards' });
  anim.onfinish = () => {
    el.classList.remove('flying');
    el.classList.toggle('flip', to.flip);
    setTimeout(() => setFace('normal'), 500);
  };
}
