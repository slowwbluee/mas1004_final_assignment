// 흐름: 지도 → 레슨 카드 → 플레이 → 결과 → 지도. 설정(타이밍 맞추기·Miss 소리·디버그)도 여기서.
import { initAudio, now, playSound, playAt, MISS_SOUNDS, setMissSound, previewMiss } from './audio.js';
import { chartFromStage, chartFromGarak, atSpeed, SPEEDS } from './chart.js';
import { setupInput } from './input.js';
import { createJudge } from './judge.js';
import { createRenderer } from './render.js';
import { createDebug } from './debug.js';
import { createCalibrator, OFFSET_LIMIT, SD_LIMIT, MIN_TAPS } from './calibrate.js';
import { summarize, describeTiming, describeMean, signedMs } from './stats.js';
import {
  loadCourse, loadProgress, resetProgress, recordResult, lessonStates, levelState, maxLevel, starsOf,
  accuracyOf, LEVELS, passOf,
} from './course.js';
import { renderMap, scrollToNode, renderLessonSheet, starText } from './map.js';
import { placePungi } from './pungi.js';

const LEAD_IN_SEC = 2;   // 시작 후 첫 노트까지 여유
const OUTRO_SEC = 1.2;   // 마지막 노트 뒤 결과 화면까지
const ACCOMP_AHEAD = 0.3; // 반주는 이만큼 앞서 Web Audio 에 예약 (프레임이 늦어도 박이 안 밀림)
const SPEED_KEY = 'pungmul.speed';
const MISS_KEY = 'pungmul.missSound';
const LAST_KEY = 'pungmul.lastLesson'; // 마지막으로 친 레슨: 지도로 돌아오면 그 자리로 스크롤
let pungiAt = null; // 풍이가 있던 레슨 (다음에 지도를 그릴 때 날아올 출발점)
const OFFSET_KEY = 'pungmul.offset'; // 타이밍 보정값 (ms). 판정 시각에서 뺀다
const PREVIEW_KEY = 'pungmul.preview'; // 변환 도구의 "바로 플레이"가 여기에 가락 JSON 을 넣음
const params = new URLSearchParams(location.search);
const preview = params.has('preview');
const UNLOCK_KEY = 'pungmul.unlockAll';
// 모든 레슨 열기 (테스트·발표 시연용): 설정 체크 또는 주소 뒤 ?unlock=1. 진행 상황(별)은 그대로 둠
let unlockAll = params.get('unlock') === '1' || localStorage.getItem(UNLOCK_KEY) === '1';

const $ = (id) => document.getElementById(id);
const el = {
  map: $('map'),
  starTotal: $('star-total'),
  toast: $('toast'),
  lessonSheet: $('lesson-sheet'),
  sheetBody: $('sheet-body'),
  settingsSheet: $('settings-sheet'),
  combo: $('combo'),
  progress: $('progress'),
  playLevel: $('play-level'),
  bigtitle: $('bigtitle'),
  bigTitle: $('big-title'),
  bigSub: $('big-sub'),
  judgement: $('judgement'),
  result: $('result-overlay'),
};

const renderer = createRenderer($('lane'));
const debug = createDebug($('debug'), $('debug-toggle'));
let course = null;       // { units, unknownRepeat }
let progress = loadProgress();
let states = {};
let speedKey = SPEEDS[localStorage.getItem(SPEED_KEY)] ? localStorage.getItem(SPEED_KEY) : 'normal';
let userOffset = loadOffset(); // 타이밍 보정값 (초). +면 늦게 치는 편 → 판정 시각을 그만큼 당김

// 지금 판
let play = null;   // { lesson, level, guide }
let chart = null;
let judge = null;
let startTime = 0; // 곡 시작 시각 (AudioContext currentTime 기준)
let running = false;
let accompIndex = 0;
let hitOffsets = []; // 이 판에서 맞힌 노트의 오차 (결과 화면 통계)
let lastTitle = null;

function loadOffset() {
  const v = Number(localStorage.getItem(OFFSET_KEY));
  return Number.isFinite(v) && Math.abs(v) <= OFFSET_LIMIT * 1000 ? v / 1000 : 0;
}

const songTime = () => now() - startTime;
const setScreen = (name) => { document.body.dataset.screen = name; };

function toast(text) {
  el.toast.textContent = text;
  el.toast.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.toast.classList.remove('show'), 1800);
}

// ---- 지도 ----
async function boot() {
  try {
    course = await loadCourse();
  } catch (err) {
    const hint = location.protocol === 'file:'
      ? '<br>파일을 바로 열면 안 되고, 로컬 서버나 GitHub Pages 주소로 열어야 해요.' : '';
    el.map.innerHTML = `<p class="notice" style="margin:20px">${err.message}${hint}</p>`;
    return;
  }
  if (preview) {
    startPreview();
    return;
  }
  showMap();
}

function allLessons() {
  return course.units.flatMap((u) => u.lessons);
}

function showMap() {
  setScreen('map');
  states = lessonStates(course.units, progress, unlockAll);
  const total = allLessons().reduce((s, l) => s + starsOf(progress, l.id), 0);
  el.starTotal.textContent = `★ ${total}`;
  const node = renderMap(el.map, course.units, progress, states, pickLesson, unlockAll);
  // 스크롤: 마지막으로 친 레슨 자리 (없으면 지금 할 레슨). 모든 레슨 열기에서는 지금 할 레슨이 맨 위 기초라 자꾸 맨 위로 갔음
  const lastId = localStorage.getItem(LAST_KEY);
  const lastNode = lastId ? el.map.querySelector(`[data-lesson="${lastId}"]`) : null;
  // 풍이: 보고 있는 자리 근처의 "다음에 할 레슨" 옆 (pungiSpot). 자리가 바뀌었으면 방금 깬 레슨에서 날아옴
  const spotId = pungiSpot(lastId, node?.dataset.lesson || null);
  const fromId = pungiAt && pungiAt !== spotId && states[pungiAt] === 'done' ? pungiAt : null;
  pungiAt = spotId;
  const spot = spotId ? el.map.querySelector(`[data-lesson="${spotId}"]`) : null;
  requestAnimationFrame(() => {
    scrollToNode(el.map, lastNode || node);
    const from = fromId ? el.map.querySelector(`[data-lesson="${fromId}"]`) : null;
    placePungi(el.map, spot, from);
  });
}

// 풍이 자리: 마지막으로 친 레슨이 아직 안 깼으면 그 레슨, 깼으면 그 뒤 처음 열린 안 깬 레슨, 없으면 지금 할 레슨.
// 예전엔 늘 "지금 할 레슨"이었는데, 모든 레슨 열기에서는 그게 맨 위 기초라 스크롤한 자리에서 풍이가 안 보였음 (폰)
function pungiSpot(lastId, curId) {
  const list = allLessons();
  const i = lastId ? list.findIndex((l) => l.id === lastId) : -1;
  if (i < 0) return curId;
  const playable = (id) => states[id] === 'current' || states[id] === 'open';
  if (playable(lastId)) return lastId;
  const next = list.slice(i + 1).find((l) => playable(l.id));
  return next ? next.id : curId;
}

function pickLesson(lesson, state) {
  if (state === 'soon') {
    toast(lesson.unit.locked ? `${lesson.unit.title}은(는) 준비 중이에요` : '가락보 준비 중이에요');
    return;
  }
  if (state === 'locked') {
    toast('앞 레슨을 먼저 깨야 열려요');
    return;
  }
  openLessonSheet(lesson);
}

function openSheet(wrap) { wrap.classList.remove('hidden'); }
function closeSheets() {
  el.lessonSheet.classList.add('hidden');
  el.settingsSheet.classList.add('hidden');
}
for (const d of document.querySelectorAll('[data-close]')) d.addEventListener('click', closeSheets);

// 레슨 카드 속도 버튼에 보일 비율: 가락 하나짜리 레슨만 (휘모리 108 BPM 등)
function tempoFactorOf(lesson) {
  // 가락이 여럿이어도 빠르기 비율이 모두 같으면 그 비율 (휘모리 영산 기본·변주1·변주2)
  // 빠르기 곡선·몰아치기가 있으면 [가장 느린, 가장 빠른] (이음새 'ramp' 는 앞뒤 사이라 뺌)
  const specs = lesson.parts.map((p) => p.tempo ?? course.tempo?.garak?.[p.garak] ?? 1);
  const fs = [];
  for (const s of specs) {
    if (typeof s === 'number') fs.push(s);
    else if (Array.isArray(s)) fs.push(...s);
    else if (s?.points) fs.push(...s.points.map(([, f]) => f));
  }
  if (!fs.length) return 1;
  const lo = Math.min(...fs), hi = Math.max(...fs);
  if (hi - lo < 1e-9) return lo;
  // 비율이 다른 가락이 섞인 전체 레슨(풍류굿 전체 등)은 예전처럼 기준 값만
  const curve = specs.some((s) => Array.isArray(s) || s?.points);
  const nums = new Set(specs.filter((s) => typeof s === 'number'));
  return curve && nums.size <= 1 ? [lo, hi] : 1;
}

// ★★★ 힌트 방식 (course.json hint3). 레슨 가락들이 모두 같으면 그 값, 섞여 있으면 'mixed'
function hint3Of(lesson) {
  const modes = new Set((lesson.parts || []).map((p) => JSON.stringify(p.hint3 ?? course.hint3?.[p.garak] ?? 'bar')));
  return modes.size === 1 ? JSON.parse([...modes][0]) : 'mixed';
}

function openLessonSheet(lesson) {
  renderLessonSheet(el.sheetBody, lesson, {
    progress,
    unlockAll,
    speedKey,
    tempoFactor: tempoFactorOf(lesson),
    hint3: hint3Of(lesson),
    onSpeed: (k) => { speedKey = k; localStorage.setItem(SPEED_KEY, k); },
    onStart: (level) => startLesson(lesson, level),
    onListen: () => listenBasic(lesson),
    onShow: (faces) => showBasic(lesson, faces),
  });
  el.sheetBody.scrollTop = 0;
  openSheet(el.lessonSheet);
}

// 기초 레슨: 소리 듣기 / 치는 모습 (장구 그림이 소리에 맞춰 반짝)
const BASIC_SOUND = { left: 'left', right: 'right', both: 'both', cross: 'cross' };
async function listenBasic(lesson) {
  await initAudio();
  const t = now() + 0.05;
  playAt(BASIC_SOUND[lesson.lane], t);
  if (lesson.grace) playAt(lesson.grace, t + 0.12);
}
async function showBasic(lesson, faces) {
  await initAudio();
  const hits = []; // { at, sides }
  const sidesOf = (lane) => (lane === 'both' ? ['left', 'right'] : lane === 'left' ? ['left'] : ['right']);
  const t0 = now() + 0.2;
  for (let i = 0; i < 3; i++) {
    const at = t0 + i * 0.9;
    playAt(BASIC_SOUND[lesson.lane], at);
    hits.push({ at, sides: sidesOf(lesson.lane) });
    if (lesson.grace) {
      playAt(lesson.grace, at + 0.12);
      hits.push({ at: at + 0.12, sides: sidesOf(lesson.grace) });
    }
  }
  const end = t0 + 3 * 0.9;
  (function frame() {
    const t = now();
    const lit = new Set();
    for (const h of hits) if (t >= h.at && t < h.at + 0.1) h.sides.forEach((s) => lit.add(s));
    faces.left.classList.toggle('hit', lit.has('left'));
    faces.right.classList.toggle('hit', lit.has('right'));
    if (t < end) requestAnimationFrame(frame);
  })();
}

// ---- 플레이 ----
async function startLesson(lesson, level) {
  if (levelState(progress, lesson, level, unlockAll) !== 'open' && !lesson.basic) return;
  localStorage.setItem(LAST_KEY, lesson.id);
  await initAudio(); // 버튼 터치 안에서 오디오를 켜야 폰에서 소리가 난다
  const single = lesson.parts.length === 1;
  const stage = {
    title: lesson.title,
    repeatAll: lesson.repeatAll,
    parts: lesson.parts.map((p) => ({ ...p, label: single ? lesson.title : (p.label || p.garakData?.title) })),
  };
  const base = chartFromStage(stage, course.unknownRepeat, { tempo: course.tempo, pull: course.pull, hint3: course.hint3 });
  begin({ lesson, level, guide: LEVELS[level].guide }, atSpeed(base, lesson.basic ? 'normal' : speedKey));
}

function startPreview() {
  const data = JSON.parse(localStorage.getItem(PREVIEW_KEY) || 'null');
  if (!data) {
    el.map.innerHTML = '<p class="notice" style="margin:20px">미리 볼 가락이 없어요. 변환 도구에서 "바로 플레이"를 눌러 주세요.</p>';
    return;
  }
  const base = chartFromGarak(data.garak, data.repeat || 1);
  const go = async () => {
    await initAudio();
    begin({ lesson: null, level: 1, guide: 'full', preview: true }, atSpeed(base, 'normal'));
  };
  // 소리를 켜려면 터치가 한 번 필요함
  el.map.innerHTML = `<div class="unit"><div class="name">미리보기</div><div class="desc">${base.title}</div></div>
    <div style="padding:16px"><button type="button" class="btn" id="preview-go">시작</button></div>`;
  $('preview-go').addEventListener('click', go);
}

function begin(p, c) {
  closeSheets();
  el.result.classList.add('hidden');
  play = p;
  chart = c;
  judge = createJudge(chart.notes, showJudgement);
  debug.reset(chart, userOffset);
  hitOffsets = [];
  renderer.reset();
  lastTitle = null;
  setScreen('play');
  renderer.resize();
  el.playLevel.innerHTML = p.preview ? '미리보기'
    : p.lesson.basic ? '기초 · 따라 치기'
      : `${'★'.repeat(p.level)} ${LEVELS[p.level].name} · ${chart.speedLabel}`;
  el.bigtitle.classList.toggle('compact', p.guide === 'notes'); // ★★: 가락 이름 조금 작게
  startTime = now() + LEAD_IN_SEC;
  accompIndex = 0;
  if (p.guide === 'none') countIn();
  running = true;
  el.combo.textContent = '0';
  requestAnimationFrame(loop);
}

// ★★★ (장단 첫 박 노트만): 시작 전에 박을 낮은 소리로 세어 줌
function countIn() {
  const spb = 60 / (chart.segments[0]?.bpm || chart.bpm);
  for (let k = 1; -k * spb > -LEAD_IN_SEC + 0.2; k++) playAt('tickLow', startTime - k * spb);
}

function loop() {
  if (!running) return;
  const t = songTime();
  debug.frame(performance.now() / 1000);
  judge.update(t);
  scheduleAccomp(t);
  showTitle(t);
  el.progress.style.width = `${Math.max(0, Math.min(1, t / chart.endTime)) * 100}%`;
  renderer.draw(t, chart, judge.notes, play.guide);

  const lastTime = chart.notes.length ? chart.notes[chart.notes.length - 1].time : 0;
  if (judge.done() && t > Math.max(lastTime + OUTRO_SEC, chart.endTime)) {
    finish();
    return;
  }
  requestAnimationFrame(loop);
}

// 쇠 반주: 곧 칠 소리를 Web Audio 시계에 미리 예약한다 (setTimeout 안 씀)
function scheduleAccomp(t) {
  const list = chart.accomp;
  while (accompIndex < list.length && list[accompIndex].time < t + ACCOMP_AHEAD) {
    const a = list[accompIndex++];
    if (a.time >= t - 0.05) playAt(a.kind, startTime + a.time);
  }
}

// 위쪽 큰 글씨: 지금 치는 가락 이름 + "2/4"
function showTitle(t) {
  const seg = chart.segments.find((s) => t < s.end) || chart.segments[chart.segments.length - 1];
  if (!seg) return;
  const inRest = (chart.rests || []).some((r) => t >= r.start && t < r.end);
  const count = seg.reps > 1 ? `${seg.rep} / ${seg.reps}${seg.repeatUnknown ? ' (횟수 미정)' : ''}` : '';
  const sub = inRest ? `${count ? count + ' · ' : ''}쉼` : count;
  const key = seg.label + '|' + sub;
  if (key === lastTitle) return;
  lastTitle = key;
  el.bigTitle.textContent = seg.label;
  el.bigSub.textContent = sub;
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
  el.combo.textContent = judge.state.combo;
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

function stopPlay() {
  running = false;
  el.judgement.className = 'judgement';
}

$('quit-btn').addEventListener('click', () => {
  if (calib.active) {
    calib.cancel();
    backFromCalib();
    return;
  }
  stopPlay();
  if (play?.preview) location.href = location.pathname;
  else showMap();
});

// ---- 결과 ----
function finish() {
  stopPlay();
  const { maxCombo, counts } = judge.state;
  const acc = accuracyOf(counts);
  const { lesson, level } = play;
  let rec = { passed: acc >= passOf(level), newStar: false };
  if (!play.preview) rec = recordResult(progress, lesson, level, acc);

  const max = play.preview ? 1 : maxLevel(lesson);
  const have = play.preview ? (rec.passed ? 1 : 0) : starsOf(progress, lesson.id);
  $('result-title').textContent = rec.passed ? (rec.newStar ? '통과!' : '잘했어요') : '조금만 더!';
  $('result-stars').innerHTML = lesson?.basic || play.preview ? (rec.passed ? '✓' : '') : starText(have, max);
  $('result-acc').innerHTML = `정확도 <b>${Math.round(acc * 100)}%</b> (통과 ${Math.round(passOf(level) * 100)}%)`;
  $('result-table').innerHTML = `
    <tr><td>Perfect · Good · Miss</td><td>${counts.perfect} · ${counts.good} · ${counts.miss}</td></tr>
    <tr><td>최대 콤보</td><td>${maxCombo}</td></tr>
    <tr><td>타이밍</td><td>${describeTiming(summarize(hitOffsets))}</td></tr>
    <tr><td>보정</td><td>${userOffset ? signedMs(userOffset) : '없음'}</td></tr>
    <tr><td>속도</td><td>${chart.speedLabel} · ${chart.bpm} BPM</td></tr>`;

  // 다음: 통과했으면 다음 별 단계, 없으면 다음 레슨
  const next = $('next-btn');
  next.hidden = true;
  next.onclick = null;
  if (rec.passed && !play.preview) {
    const nextLevel = level + 1;
    if (nextLevel <= maxLevel(lesson) && levelState(progress, lesson, nextLevel, unlockAll) === 'open') {
      next.hidden = false;
      next.textContent = `${'★'.repeat(nextLevel)} ${LEVELS[nextLevel].name}`;
      next.onclick = () => startLesson(lesson, nextLevel);
    } else {
      const nextStates = lessonStates(course.units, progress, unlockAll);
      const nl = allLessons().find((l) => nextStates[l.id] === 'current');
      if (nl) {
        next.hidden = false;
        next.textContent = '다음 레슨';
        next.onclick = () => { el.result.classList.add('hidden'); showMap(); openLessonSheet(nl); };
      }
    }
  }
  el.result.classList.remove('hidden');
}

$('retry-btn').addEventListener('click', async () => {
  if (play.preview) {
    await initAudio();
    begin(play, chart);
  } else startLesson(play.lesson, play.level);
});
$('map-btn').addEventListener('click', () => {
  el.result.classList.add('hidden');
  if (play?.preview) location.href = location.pathname;
  else showMap();
});

// ---- 설정 ----
$('settings-btn').addEventListener('click', () => openSheet(el.settingsSheet));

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

const unlockToggle = $('unlock-toggle');
unlockToggle.checked = unlockAll;
unlockToggle.addEventListener('change', () => {
  unlockAll = unlockToggle.checked;
  localStorage.setItem(UNLOCK_KEY, unlockAll ? '1' : '0');
  showMap();
  openSheet(el.settingsSheet);
  toast(unlockAll ? '모든 레슨과 별 단계를 열었어요' : '원래대로 깬 레슨만 열려요');
});

$('reset-progress').addEventListener('click', () => {
  if (!confirm('별과 깬 레슨을 모두 지우고 처음부터 할까요?')) return;
  resetProgress();
  localStorage.removeItem(LAST_KEY);
  progress = loadProgress();
  closeSheets();
  showMap();
});

// ---- 타이밍 맞추기 (플레이 화면의 노트 줄 자리에서) ----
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
  info.innerHTML = `보정 ${signedMs(userOffset)} (${userOffset > 0 ? '늦게' : '빠르게'} 치는 편) <button type="button" class="btn link" id="offset-reset">초기화</button>`;
  $('offset-reset').addEventListener('click', () => saveOffset(0));
}

function saveOffset(sec) {
  userOffset = Math.round(sec * 1000) / 1000;
  localStorage.setItem(OFFSET_KEY, String(Math.round(userOffset * 1000)));
  showOffsetInfo();
}

function startCalib() {
  closeSheets();
  $('calib-overlay').classList.add('hidden');
  setScreen('play');
  renderer.resize();
  renderer.reset();
  el.playLevel.textContent = '타이밍 맞추기';
  el.bigtitle.classList.remove('compact');
  el.bigTitle.textContent = '타이밍 맞추기';
  el.bigSub.textContent = '';
  el.progress.style.width = '0';
  el.combo.textContent = '0';
  calib.begin();
}

function backFromCalib() {
  $('calib-overlay').classList.add('hidden');
  showMap();
  openSheet(el.settingsSheet);
}

$('calib-btn').addEventListener('click', async () => {
  await initAudio(); // 버튼 터치 안에서 오디오를 켜야 폰에서 소리가 난다
  startCalib();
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

$('calib-save').addEventListener('click', () => { saveOffset(calibResult.offset); backFromCalib(); });
$('calib-force').addEventListener('click', () => { saveOffset(calibResult.offset); backFromCalib(); });
$('calib-close').addEventListener('click', backFromCalib);
$('calib-retry').addEventListener('click', startCalib);

// 화면 크기가 바뀌면 지도 다시 그리기 (지그재그 위치가 너비에 따라 정해짐)
let resizeT = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeT);
  resizeT = setTimeout(() => { if (course && document.body.dataset.screen === 'map' && !preview) showMap(); }, 150);
});

showOffsetInfo();
boot();
