import { initAudio, now, playSound, playAt, MISS_SOUNDS, setMissSound, previewMiss } from './audio.js';
import { loadStages, chartFromStage, chartFromGarak, atSpeed, SPEEDS } from './chart.js';
import { setupInput } from './input.js';
import { createJudge } from './judge.js';
import { createRenderer } from './render.js';
import { createDebug } from './debug.js';
import { createCalibrator, OFFSET_LIMIT, SD_LIMIT, MIN_TAPS } from './calibrate.js';
import { summarize, describeTiming, describeMean, signedMs } from './stats.js';

const LEAD_IN_SEC = 2;   // 시작 버튼 후 첫 노트까지 여유
const OUTRO_SEC = 1.2;   // 마지막 노트 뒤 결과 화면까지
const ACCOMP_AHEAD = 0.3; // 반주는 이만큼 앞서 Web Audio 에 예약 (프레임이 늦어도 박이 안 밀림)
const SPEED_KEY = 'pungmul.speed';
const MISS_KEY = 'pungmul.missSound';
const STAGE_KEY = 'pungmul.stage';
const OFFSET_KEY = 'pungmul.offset'; // 타이밍 보정값 (ms). 판정 시각에서 뺀다
const PREVIEW_KEY = 'pungmul.preview'; // 변환 도구의 "바로 플레이"가 여기에 가락 JSON 을 넣음
const preview = new URLSearchParams(location.search).has('preview');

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
  part: $('part'),
  stagePick: $('stage-pick'),
  stageNote: $('stage-note'),
};

const renderer = createRenderer($('lane'));
const debug = createDebug($('debug'), $('debug-toggle'));
let stageList = [];    // data/stages.json
let unknownRepeat = 1;
let stageId = localStorage.getItem(STAGE_KEY);
let baseChart = null; // 고른 스테이지를 이어 붙인 것 (원래 BPM)
let chart = null;     // 고른 속도를 적용한 것
let speedKey = SPEEDS[localStorage.getItem(SPEED_KEY)] ? localStorage.getItem(SPEED_KEY) : 'normal';
let judge = null;
let startTime = 0; // 곡 시작 시각 (AudioContext currentTime 기준)
let running = false;
let accompIndex = 0; // 다음에 예약할 반주 소리
let hitOffsets = []; // 이 판에서 맞힌 노트의 오차 (결과 화면 통계)
let userOffset = loadOffset(); // 타이밍 보정값 (초). +면 늦게 치는 편 → 판정 시각을 그만큼 당김

function loadOffset() {
  const v = Number(localStorage.getItem(OFFSET_KEY));
  return Number.isFinite(v) && Math.abs(v) <= OFFSET_LIMIT * 1000 ? v / 1000 : 0;
}

const songTime = () => now() - startTime;

async function boot() {
  try {
    if (preview) {
      // 변환 도구에서 넘어온 가락 하나
      const data = JSON.parse(localStorage.getItem(PREVIEW_KEY) || 'null');
      if (!data) throw new Error('미리 볼 가락이 없어요. 변환 도구에서 "바로 플레이"를 눌러 주세요.');
      baseChart = chartFromGarak(data.garak, data.repeat || 1);
      el.overlayTitle.textContent = `미리보기: ${baseChart.title}`;
      el.stagePick.hidden = true;
    } else {
      ({ stages: stageList, unknownRepeat } = await loadStages());
      buildStagePicker();
    }
  } catch (err) {
    const hint = location.protocol === 'file:'
      ? '<br>파일을 바로 열면 안 되고, 로컬 서버나 GitHub Pages 주소로 열어야 해요.'
      : '';
    el.overlayBody.innerHTML = `<p class="error">${err.message}${hint}</p>`;
    el.startBtn.textContent = '불러오기 실패';
    return;
  }
  el.startBtn.disabled = false;
  el.startBtn.textContent = '시작';
  setSpeed(speedKey);
}

// 가락 고르기: data/stages.json 의 스테이지. 칸 표기가 하나도 없으면 "준비 중"
function buildStagePicker() {
  el.stagePick.innerHTML = '';
  for (const s of stageList) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.stage = s.id;
    btn.disabled = !s.playable;
    btn.innerHTML = `${s.title}${s.playable ? '' : '<small>준비 중</small>'}`;
    btn.addEventListener('click', () => selectStage(s.id));
    el.stagePick.append(btn);
  }
  const first = stageList.find((s) => s.playable);
  selectStage(stageList.some((s) => s.id === stageId && s.playable) ? stageId : first?.id);
}

function selectStage(id) {
  const stage = stageList.find((s) => s.id === id);
  if (!stage) return;
  stageId = id;
  localStorage.setItem(STAGE_KEY, id);
  for (const btn of el.stagePick.children) btn.classList.toggle('selected', btn.dataset.stage === id);
  baseChart = chartFromStage(stage, unknownRepeat);
  // 순서 안내: 4채 ×4(횟수 미정) → 두마치 ×4 …, 아직 없는 가락은 흐리게
  const order = stage.parts.map((p) => {
    const name = p.label || p.garakData?.title || p.garak;
    const times = p.repeat == null ? `×${unknownRepeat}<i>(횟수 미정)</i>` : `×${p.repeat}`;
    return p.garakData ? `${name} ${times}` : `<s>${name} ${times}</s>`;
  }).join(' → ');
  el.stageNote.innerHTML = `${order}${stage.repeatAll > 1 ? ` (전체 ×${stage.repeatAll})` : ''}`
    + (stage.missing.length ? `<br><span class="muted">준비 중이라 건너뜀: ${stage.missing.join(', ')}</span>` : '');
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
  el.part.textContent = '';
  renderer.draw(-LEAD_IN_SEC, chart, chart.notes);
}

el.startBtn.addEventListener('click', async () => {
  if (!chart) return;
  await initAudio(); // 버튼 터치 안에서 오디오를 켜야 폰에서 소리가 난다
  start();
});

function start() {
  judge = createJudge(chart.notes, showJudgement);
  debug.reset(chart, userOffset);
  hitOffsets = [];
  renderer.reset();
  startTime = now() + LEAD_IN_SEC;
  accompIndex = 0;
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
  scheduleAccomp(t);
  showPart(t);
  renderer.draw(t, chart, judge.notes);

  const lastTime = chart.notes.length ? chart.notes[chart.notes.length - 1].time : 0;
  if (judge.done() && t > Math.max(lastTime + OUTRO_SEC, chart.endTime)) {
    finish();
    return;
  }
  requestAnimationFrame(loop);
}

// 쇠·징 반주: 곧 칠 소리를 Web Audio 시계에 미리 예약한다 (setTimeout 안 씀)
function scheduleAccomp(t) {
  const list = chart.accomp;
  while (accompIndex < list.length && list[accompIndex].time < t + ACCOMP_AHEAD) {
    const a = list[accompIndex++];
    if (a.time >= t - 0.05) playAt(a.kind, startTime + a.time);
  }
}

// 지금 치는 부분: "두마치 2/4"
let lastPartText = null;
function showPart(t) {
  const seg = chart.segments.find((s) => t < s.end) || chart.segments[chart.segments.length - 1];
  const text = !seg ? '' : chart.segments.length === 1 && seg.reps === 1 ? seg.label
    : `${seg.label} ${seg.rep}/${seg.reps}${seg.repeatUnknown ? ' (횟수 미정)' : ''}`;
  if (text !== lastPartText) el.part.textContent = lastPartText = text;
}

setupInput((side, delay, source) => {
  if (calib.active) {
    calib.tap(delay);
    return;
  }
  if (!running) return;
  // 손가락이 실제로 닿은 시각 (이벤트 지연 보정은 최대 40ms) − 타이밍 보정값
  const t = songTime() - delay.used - userOffset;
  const info = judge.hit(side, t);
  if (info.sound) playSound(info.sound);
  debug.touch(side, t, info, delay, source);
});

function showJudgement({ note, result, offset, reason, grace }) {
  if (reason) debug.autoMiss(note, reason);
  if (grace === 'missed') debug.graceMissed(note, result);
  updateHud();
  if (result !== 'miss' && offset !== null && offset !== undefined) hitOffsets.push(offset);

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
  lastPartText = null;
  const { score, maxCombo, counts } = judge.state;
  el.overlayTitle.textContent = '결과';
  el.overlayBody.innerHTML = `
    <table class="result-table">
      <tr><td>Perfect</td><td>${counts.perfect}</td></tr>
      <tr><td>Good</td><td>${counts.good}</td></tr>
      <tr><td>Miss</td><td>${counts.miss}</td></tr>
      <tr><td>속도</td><td>${chart.speedLabel} · ${chart.bpm} BPM</td></tr>
      <tr><td>타이밍</td><td>${describeTiming(summarize(hitOffsets))}</td></tr>
      <tr><td>보정</td><td>${userOffset ? signedMs(userOffset) : '없음'}</td></tr>
      <tr><td>최대 콤보</td><td>${maxCombo}</td></tr>
      <tr><td><b>점수</b></td><td><b>${score}</b></td></tr>
    </table>`;
  el.startBtn.textContent = '다시 하기';
  el.overlay.classList.remove('hidden');
}

// ---- 타이밍 맞추기 ----
const calib = createCalibrator({
  box: $('calib'), dot: $('calib-dot'), count: $('calib-count'),
  onFinish: showCalibResult,
});
let calibResult = null;

function showOffsetInfo() {
  const info = $('offset-info');
  if (!userOffset) {
    info.textContent = '보정 안 함';
    return;
  }
  info.innerHTML = `보정 ${signedMs(userOffset)}<br>(${userOffset > 0 ? '늦게' : '빠르게'} 치는 편) <button type="button" class="link" id="offset-reset">초기화</button>`;
  $('offset-reset').addEventListener('click', () => saveOffset(0));
}

function saveOffset(sec) {
  userOffset = Math.round(sec * 1000) / 1000;
  localStorage.setItem(OFFSET_KEY, String(Math.round(userOffset * 1000)));
  showOffsetInfo();
}

$('calib-btn').addEventListener('click', async () => {
  await initAudio(); // 버튼 터치 안에서 오디오를 켜야 폰에서 소리가 난다
  el.overlay.classList.add('hidden');
  $('calib-overlay').classList.add('hidden');
  el.part.textContent = '';
  calib.begin();
});
$('calib-cancel').addEventListener('click', () => {
  calib.cancel();
  el.overlay.classList.remove('hidden');
});

function showCalibResult(r) {
  calibResult = r;
  const ms = (x) => Math.round(Math.abs(x) * 1000);
  $('calib-table').innerHTML = `
    <tr><td>평균 오차</td><td>${r.n ? `${signedMs(r.mean)} (${describeMean(r.mean)})` : '-'}</td></tr>
    <tr><td>표준편차</td><td>${r.n > 1 ? `±${ms(r.sd)}ms` : '-'}</td></tr>
    <tr><td>쓴 터치</td><td>${r.n} / ${r.total}${r.removed.length ? ` (${r.removed.length}개는 너무 벗어나서 뺌)` : ''}</td></tr>
    ${r.removed.length ? `<tr><td>빼기 전</td><td>평균 ${signedMs(r.all.mean)}, ±${ms(r.all.sd)}ms</td></tr>` : ''}`;
  const msg = $('calib-msg');
  if (r.problem === 'few') {
    msg.className = 'calib-msg bad';
    msg.textContent = `터치가 ${MIN_TAPS}번보다 적게 잡혔어요. 다시 해 볼까요?`;
  } else if (r.problem === 'uneven') {
    msg.className = 'calib-msg bad';
    msg.textContent = `박자가 고르지 않아요 (흔들림이 ±${Math.round(SD_LIMIT * 1000)}ms 넘음), 다시 해 볼까요?`;
  } else {
    msg.className = 'calib-msg good';
    msg.textContent = `저장하면 판정 시각을 ${ms(r.offset)}ms ${r.offset > 0 ? '당겨서' : '늦춰서'} 봐요.${r.clamped ? ` (최대 ${OFFSET_LIMIT * 1000}ms)` : ''}`;
  }
  $('calib-save').hidden = !!r.problem;
  $('calib-force').hidden = !r.problem || r.n === 0;
  $('calib-overlay').classList.remove('hidden');
}

function closeCalib() {
  $('calib-overlay').classList.add('hidden');
  el.overlay.classList.remove('hidden');
}
$('calib-save').addEventListener('click', () => { saveOffset(calibResult.offset); closeCalib(); });
$('calib-force').addEventListener('click', () => { saveOffset(calibResult.offset); closeCalib(); });
$('calib-close').addEventListener('click', closeCalib);
$('calib-retry').addEventListener('click', () => {
  $('calib-overlay').classList.add('hidden');
  calib.begin();
});

showOffsetInfo();
boot();
