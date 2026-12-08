import { initAudio, now, playSound, MISS_SOUNDS, setMissSound, previewMiss } from './audio.js';
import { loadChart, atSpeed, SPEEDS } from './chart.js';
import { setupInput } from './input.js';
import { createJudge } from './judge.js';
import { createRenderer } from './render.js';
import { createDebug } from './debug.js';

const CHART_URL = 'data/test-garak.json';
const LEAD_IN_SEC = 2;   // 시작 버튼 후 첫 노트까지 여유
const OUTRO_SEC = 1.2;   // 마지막 노트 뒤 결과 화면까지
const SPEED_KEY = 'pungmul.speed';
const MISS_KEY = 'pungmul.missSound';

const $ = (id) => document.getElementById(id);
const el = {
  title: $('title'),
  score: $('score'),
  combo: $('combo'),
  judgement: $('judgement'),
  overlay: $('overlay'),
  overlayTitle: $('overlay-title'),
  overlayBody: $('overlay-body'),
  startBtn: $('start-btn'),
};

const renderer = createRenderer($('lane'));
const debug = createDebug($('debug'), $('debug-toggle'));
let baseChart = null; // JSON 그대로 (원래 BPM)
let chart = null;     // 고른 속도를 적용한 것
let speedKey = SPEEDS[localStorage.getItem(SPEED_KEY)] ? localStorage.getItem(SPEED_KEY) : 'normal';
let judge = null;
let startTime = 0; // 곡 시작 시각 (AudioContext currentTime 기준)
let running = false;

const songTime = () => now() - startTime;

async function boot() {
  try {
    baseChart = await loadChart(CHART_URL);
  } catch (err) {
    const hint = location.protocol === 'file:'
      ? '<br>파일을 바로 열면 안 되고, 로컬 서버나 GitHub Pages 주소로 열어야 해요.'
      : '';
    el.overlayBody.innerHTML = `<p class="error">${err.message}${hint}</p>`;
    el.startBtn.textContent = '불러오기 실패';
    return;
  }
  el.overlayTitle.textContent = baseChart.title;
  el.startBtn.disabled = false;
  el.startBtn.textContent = '시작';
  setSpeed(speedKey);
}

// Miss 소리 고르기: 누르면 미리 듣고 그 소리로 정함
const missPick = $('miss-pick');
for (const [key, label] of Object.entries(MISS_SOUNDS)) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.dataset.miss = key;
  btn.textContent = label;
  btn.addEventListener('click', () => {
    selectMissSound(key);
    previewMiss(key);
  });
  missPick.append(btn);
}
function selectMissSound(key) {
  if (!MISS_SOUNDS[key]) key = Object.keys(MISS_SOUNDS)[0];
  setMissSound(key);
  localStorage.setItem(MISS_KEY, key);
  for (const btn of missPick.children) btn.classList.toggle('selected', btn.dataset.miss === key);
}
selectMissSound(localStorage.getItem(MISS_KEY));

// 속도 선택 (느리게 / 보통 / 빠르게)
const speedButtons = document.querySelectorAll('#speed button');
for (const btn of speedButtons) {
  const key = btn.dataset.speed;
  btn.addEventListener('click', () => setSpeed(key));
}

function setSpeed(key) {
  speedKey = key;
  localStorage.setItem(SPEED_KEY, key);
  for (const btn of speedButtons) {
    btn.classList.toggle('selected', btn.dataset.speed === key);
  }
  if (!baseChart) return;
  chart = atSpeed(baseChart, key);
  for (const btn of speedButtons) {
    const bpm = Math.round(baseChart.bpm * SPEEDS[btn.dataset.speed].factor);
    btn.innerHTML = `${SPEEDS[btn.dataset.speed].label}<small>${bpm} BPM</small>`;
  }
  el.title.textContent = chart.title;
  const tag = document.createElement('span');
  tag.className = 'hud-speed';
  tag.textContent = `${chart.speedLabel} · ${chart.bpm} BPM`;
  el.title.append(tag);
  renderer.draw(-LEAD_IN_SEC, chart, chart.notes);
}

el.startBtn.addEventListener('click', async () => {
  if (!chart) return;
  await initAudio(); // 버튼 터치 안에서 오디오를 켜야 폰에서 소리가 난다
  start();
});

function start() {
  judge = createJudge(chart.notes, showJudgement);
  debug.reset(chart);
  renderer.reset();
  startTime = now() + LEAD_IN_SEC;
  running = true;
  updateHud();
  el.overlay.classList.add('hidden');
  requestAnimationFrame(loop);
}

function loop() {
  if (!running) return;
  const t = songTime();
  debug.frame(performance.now() / 1000);
  judge.update(t);
  renderer.draw(t, chart, judge.notes);

  const lastTime = chart.notes.length ? chart.notes[chart.notes.length - 1].time : 0;
  if (judge.done() && t > lastTime + OUTRO_SEC) {
    finish();
    return;
  }
  requestAnimationFrame(loop);
}

setupInput((side, delay, source) => {
  if (!running) return;
  const t = songTime() - delay.used; // 손가락이 실제로 닿은 시각 (보정은 최대 40ms)
  const info = judge.hit(side, t);
  if (info.sound) playSound(info.sound);
  debug.touch(side, t, info, delay, source);
});

function showJudgement({ note, result, offset, reason, grace }) {
  if (reason) debug.autoMiss(note, reason);
  if (grace === 'missed') debug.graceMissed(note, result);
  updateHud();

  // Miss 는 판정선 위 큰 글자 대신 놓친 노트 자리 근처에 표시
  if (result === 'miss') {
    playSound('miss');
    renderer.showMiss(note, songTime());
    return;
  }

  const labels = { perfect: 'Perfect', good: 'Good' };
  let sub = '';
  if (result === 'good' && offset !== null) sub = offset < 0 ? '빠름' : '느림';

  const j = el.judgement;
  j.className = 'judgement';
  j.innerHTML = labels[result] + (sub ? `<small>${sub}</small>` : '');
  void j.offsetWidth; // 애니메이션 다시 시작
  j.classList.add(result, 'show');
}

function updateHud() {
  el.score.textContent = judge.state.score;
  el.combo.textContent = judge.state.combo;
}

function finish() {
  running = false;
  const { score, maxCombo, counts } = judge.state;
  el.overlayTitle.textContent = '결과';
  el.overlayBody.innerHTML = `
    <table class="result-table">
      <tr><td>Perfect</td><td>${counts.perfect}</td></tr>
      <tr><td>Good</td><td>${counts.good}</td></tr>
      <tr><td>Miss</td><td>${counts.miss}</td></tr>
      <tr><td>속도</td><td>${chart.speedLabel} · ${chart.bpm} BPM</td></tr>
      <tr><td>최대 콤보</td><td>${maxCombo}</td></tr>
      <tr><td><b>점수</b></td><td><b>${score}</b></td></tr>
    </table>`;
  el.startBtn.textContent = '다시 하기';
  el.overlay.classList.remove('hidden');
}

boot();
