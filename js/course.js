// 지도(길 따라 깨는 레슨): data/course.json 읽기, 기초 레슨 만들기, 진행 상황 저장·잠금 풀기

import { BASE_BPM, garakUrl } from './chart.js';

export const COURSE_URL = 'data/course.json';
const PROGRESS_KEY = 'pungmul.progress';
// 별 단계마다 통과 정확도(Perfect 1, Good 0.5): ★ 70%, ★★ 80%, ★★★ 90%. 기초 레슨은 ★ 기준
export const PASS = [null, 0.7, 0.8, 0.9];
export const passOf = (level) => PASS[level] ?? PASS[1];

// 별 단계: ★ 가락보(노트 + 구음), ★★ 노트만, ★★★ 쇠 소리 듣고 치기 (장단 첫 박 노트만)
export const LEVELS = [
  null,
  { stars: 1, guide: 'full', name: '가락보 보며 치기', desc: '노트 + 구음 글자' },
  { stars: 2, guide: 'notes', name: '노트만 보고 치기', desc: '구음 글자 없음' },
  { stars: 3, guide: 'none', name: '쇠 소리 듣고 치기', desc: '장단 첫 박 노트만 보임' },
];

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) {
    const err = new Error(`${url} 을(를) 불러오지 못했어요 (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

// 기초 레슨: 같은 노트 8번 (2박마다), 박마다 쇠 "지"로 박자만 짚어 줌
export const BASIC_NOTES = 8;
export function basicGarak(lesson) {
  const janggu = [];
  for (let i = 0; i < BASIC_NOTES; i++) {
    const n = { beat: i * 2, lane: lesson.lane, gueum: lesson.gueum };
    if (lesson.grace) n.grace = { lane: lesson.grace };
    janggu.push(n);
  }
  const kkwaenggwari = Array.from({ length: BASIC_NOTES * 2 }, (_, b) => ({ beat: b, sound: 'ji', gueum: '지' }));
  return {
    title: lesson.title, bpm: BASE_BPM, beatsPerBar: 4, subdivision: 3, length: BASIC_NOTES * 2,
    tracks: { janggu, buk: [], kkwaenggwari, jing: [] },
  };
}

// 코스 불러오기. 레슨마다 가락 데이터를 붙여 둔다.
// lesson: { ...설정, unit, index, parts: [{ ...설정, garakData }], ready, candidate, hasSoe, basic }
export async function loadCourse() {
  const config = await fetchJson(COURSE_URL);
  const cache = {};
  const getGarak = (id) => (cache[id] ??= fetchJson(garakUrl(id)).catch((err) => {
    if (err.status === 404) return null; // 아직 칸 표기가 없음
    throw err;
  }));
  const units = await Promise.all(config.units.map(async (u) => {
    const lessons = await Promise.all(u.lessons.map(async (l, index) => {
      const lesson = { ...l, unit: u, index };
      if (u.type === 'basics') {
        lesson.basic = true;
        lesson.parts = [{ garak: l.id, repeat: 1, label: l.title, garakData: basicGarak(l) }];
      } else if (u.locked) {
        // 잠긴 단원(준비 중)은 가락 파일을 읽지 않음 (없는 파일 404 를 피함)
        lesson.parts = (l.parts || []).map((p) => ({ ...p, garakData: null }));
      } else {
        lesson.parts = await Promise.all((l.parts || []).map(async (p) => ({ ...p, garakData: await getGarak(p.garak) })));
      }
      lesson.ready = lesson.parts.length > 0 && lesson.parts.every((p) => p.garakData);
      lesson.candidate = lesson.parts.some((p) => p.garakData?.candidate);
      // ★★★ 은 모든 부분에 확인된 쇠 가락이 있어야 함 (soeCandidate = 쇠 줄 확인 전)
      lesson.hasSoe = lesson.ready && lesson.parts.every((p) => (p.garakData.tracks?.kkwaenggwari || []).length > 0 && !p.garakData.soeCandidate);
      return lesson;
    }));
    return { ...u, lessons };
  }));
  return { units, unknownRepeat: config.unknownRepeat || 1, tempo: config.tempo || {}, pull: config.pull || {}, hint3: config.hint3 || {} };
}

// ---- 진행 상황 (폰에 저장) ----
// { [lessonId]: { stars: 0~3, best: { 1: 0.92, 2: 0.81 } } }
export function loadProgress() {
  try {
    return JSON.parse(localStorage.getItem(PROGRESS_KEY)) || {};
  } catch {
    return {};
  }
}

export function saveProgress(p) {
  localStorage.setItem(PROGRESS_KEY, JSON.stringify(p));
}

export function resetProgress() {
  localStorage.removeItem(PROGRESS_KEY);
}

export const starsOf = (progress, id) => progress[id]?.stars || 0;

// 결과 기록: 통과하면 그 별까지. 돌려줌 { passed, newStar, best }
export function recordResult(progress, lesson, level, accuracy) {
  const rec = progress[lesson.id] || { stars: 0, best: {} };
  const passed = accuracy >= passOf(level);
  const before = rec.stars;
  rec.best[level] = Math.max(rec.best[level] || 0, accuracy);
  if (passed) rec.stars = Math.max(rec.stars, level);
  progress[lesson.id] = rec;
  saveProgress(progress);
  return { passed, newStar: rec.stars > before, best: rec.best[level] };
}

// 기초 레슨은 별 하나(통과)만
export const maxLevel = (lesson) => (lesson.basic ? 1 : 3);

// 단계를 할 수 있는지: 앞 별을 깼고, ★★★ 은 쇠 가락이 있어야
// unlockAll (설정 "모든 레슨 열기"): 앞 별을 안 깨도 열림 (쇠 없는 ★★★ 은 그대로 잠김)
export function levelState(progress, lesson, level, unlockAll = false) {
  if (level > maxLevel(lesson)) return 'none';
  if (level === 3 && !lesson.hasSoe) return 'no-soe';
  if (unlockAll) return 'open';
  return starsOf(progress, lesson.id) >= level - 1 ? 'open' : 'locked';
}

// 레슨 상태: done(★ 이상) / current(다음에 할 것) / open(열렸지만 지금 것 아님) / locked / soon(준비 중)
// 길 순서대로: 앞의 "할 수 있는" 레슨을 다 깨야 다음이 열림. 칸 표기가 없는 레슨은 건너뜀
export function lessonStates(units, progress, unlockAll = false) {
  const states = {};
  let blocked = false;
  let currentSet = false;
  for (const u of units) {
    for (const l of u.lessons) {
      if (u.locked || !l.ready) {
        states[l.id] = 'soon';
        continue;
      }
      const done = starsOf(progress, l.id) >= 1;
      if (done) states[l.id] = 'done';
      else if (unlockAll) states[l.id] = currentSet ? 'open' : 'current';
      else states[l.id] = blocked ? 'locked' : 'current';
      if (!done) {
        if (states[l.id] === 'current') currentSet = true;
        blocked = true;
      }
    }
  }
  return states;
}

// 정확도: Perfect 1, Good 0.5
export function accuracyOf(counts) {
  const total = counts.perfect + counts.good + counts.miss;
  return total ? (counts.perfect + counts.good * 0.5) / total : 0;
}
