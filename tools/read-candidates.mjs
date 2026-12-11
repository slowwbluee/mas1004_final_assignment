// 정답지가 없는 가락을 모델로 읽어 "후보" 칸 표기를 만든다 (사람이 확인하기 전).
//   SOGANG_API_KEY=... node tools/read-candidates.mjs [id ...]
// - 장구: 모델마다 2번씩 → 가장 많이 나온 답 (같으면 gpt-6.2-sol 쪽)
// - 쇠(빨간 글씨): 모델마다 1번 → 둘이 같으면 그 답, 다르면 gpt-6.2-sol 답 + 다르다고 표시
// - 결과: data/gakbo/<id>.txt (상태: 후보), docs/model-comparison/candidates.md (실행별 답, 갈린 박)
// 이미 정답지(상태: 후보 아님)가 있는 id 는 건너뛴다.

import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { ROOT, askWithImage, imageDataUrl } from './lib/llm.mjs';
import { buildPrompt, buildSoePrompt } from './lib/prompt.mjs';
import { extractLines, extractSoeLines, parseLines, parseSoeLines, diffByBeat, parseGakboFile } from './lib/gakbo.mjs';

const MODELS = ['gpt-6.2-sol', 'claude-sonnet-5-5'];
const JANGGU_RUNS = 2;

// 사진에서 읽을 곳 (위에서부터 순서)
const SECTIONS = [
  { id: 'naeneun-doensamchae', photo: 'naeneun.jpg', gut: '내는굿', title: '된삼채', section: '3. 된삼채', lines: 2,
    hint: '사진 왼쪽 아래 "3. 된삼채" 아래의 두 줄짜리 칸' },
  { id: 'naeneun-ieumsae-1', photo: 'naeneun.jpg', gut: '내는굿', title: '된삼채 → 느린 갠지갱 이음새', section: '4. 된삼채-느린 갠지갱 이음새', lines: 1,
    hint: '사진 오른쪽 위 "4. 된삼채-느린 갠지갱 이음새" 아래의 한 줄' },
  { id: 'naeneun-ieumsae-2', photo: 'naeneun.jpg', gut: '내는굿', title: '느린 갠지갱 → 휘모리 이음새', section: '6. 느린갠지갱-휘모리 이음새', lines: 1,
    hint: '사진 오른쪽 "6. 느린갠지갱-휘모리 이음새" 아래의 한 줄' },
  { id: 'pungryu-ieumsae-1', photo: 'pungryu.jpg', gut: '풍류굿', title: '이음새 (느린 풍류 앞)', section: '첫 번째 (이음새)', lines: 2,
    hint: '왼쪽에 "(이음새)"라고 적힌 맨 위 블록 (느린 풍류 바로 위, 두 줄)' },
  { id: 'pungryu-neurin', photo: 'pungryu.jpg', gut: '풍류굿', title: '느린 풍류', section: '느린 풍류', lines: 2,
    hint: '왼쪽에 "느린 풍류"라고 적힌, 위에서 두 번째 블록 (두 줄)' },
  { id: 'pungryu-banpungryu', photo: 'pungryu.jpg', gut: '풍류굿', title: '반풍류', section: '반풍류', lines: 2,
    hint: '왼쪽에 "반풍류"라고 적힌, 위에서 세 번째 블록 (두 줄)' },
  { id: 'pungryu-ieumsae-2', photo: 'pungryu.jpg', gut: '풍류굿', title: '이음새 (반풍류 뒤)', section: '반풍류 뒤 (이음새)', lines: 4,
    hint: '반풍류 아래 "(이음새)" 옆의 두 블록 네 줄 (오른쪽 메모: 마지막 따만 다르다, 빨간 ✓ 자리)' },
  { id: 'pungryu-ppareun-gaenjigaeng', photo: 'pungryu.jpg', gut: '풍류굿', title: '빠른 갠지갱', section: '빠른갠지갱', lines: 1,
    hint: '왼쪽에 "빠른갠지갱"이라고 적힌 한 줄' },
  { id: 'pungryu-ieumsae-3', photo: 'pungryu.jpg', gut: '풍류굿', title: '이음새 (휘모리 앞)', section: '빠른갠지갱 뒤 (이음새)', lines: 1,
    hint: '빠른갠지갱 아래 "(이음새)" 옆의 한 줄 (휘모리 바로 위)' },
  { id: 'pungryu-hwimori', photo: 'pungryu.jpg', gut: '풍류굿', title: '휘모리', section: '휘모리', lines: 1,
    hint: '맨 아래 왼쪽에 "휘모리"라고 적힌 한 줄' },
  // 채굿: 두마치 다음 이음새 (쇠는 쇠 가락보 "느린갠지갱 전 이음새"에서 따로)
  { id: 'chae-ieumsae', photo: 'chae.jpg', gut: '채굿', title: '이음새 (두마치 → 느린 갠지갱)', section: '이음새 (노란 형광펜 줄)', lines: 1, noSoe: true,
    hint: '왼쪽에 "이음새"라고 적힌 블록(두마치 아래, 느린갠지갱 위)의 둘째 줄. 노란 형광펜이 칠해진 그 줄 하나 전체 (더궁으로 시작)' },
  // 영산굿 (쇠 가락 없음 → noSoe)
  { id: 'yeongsan-gajin-front', photo: 'yeongsan.jpg', gut: '영산굿', title: '가진 영산 앞', section: '가진 영산 앞', lines: 2, noSoe: true,
    hint: '오른쪽에 "앞"이라고 적힌 맨 위 두 줄짜리 블록' },
  { id: 'yeongsan-a', photo: 'yeongsan.jpg', gut: '영산굿', title: '가진 영산 A', section: '가진 영산 중간 A줄', lines: 1, noSoe: true,
    hint: '오른쪽에 "중간"이라고 적힌 블록에서, 왼쪽에 파란 글씨 "A -"가 붙은 첫째 줄만' },
  { id: 'yeongsan-b', photo: 'yeongsan.jpg', gut: '영산굿', title: '가진 영산 B', section: '가진 영산 중간 B줄', lines: 1, noSoe: true,
    hint: '오른쪽에 "중간"이라고 적힌 블록에서, 왼쪽에 파란 글씨 "B -"가 붙은 둘째 줄만' },
  { id: 'yeongsan-c', photo: 'yeongsan.jpg', gut: '영산굿', title: '가진 영산 C', section: '가진 영산 중간 C줄', lines: 1, noSoe: true,
    hint: '오른쪽에 "중간"이라고 적힌 블록에서, 왼쪽에 파란 글씨 "C -"가 붙은 셋째 줄만' },
  { id: 'yeongsan-gajin-back', photo: 'yeongsan.jpg', gut: '영산굿', title: '가진 영산 뒤', section: '가진 영산 뒤', lines: 3, noSoe: true,
    hint: '오른쪽에 "뒤"라고 적힌 세 줄짜리 블록 (중간 블록 바로 아래)' },
  { id: 'yeongsan-dadeuraegi', photo: 'yeongsan.jpg', gut: '영산굿', title: '다드래기 영산', section: '다드래기 영산 (뒤만 반복)', lines: 3, noSoe: true,
    hint: '왼쪽에 "다드래기 영산", 오른쪽에 "뒤만 반복"이라고 적힌 세 줄짜리 블록' },
  { id: 'yeongsan-hwimori-basic', photo: 'yeongsan.jpg', gut: '영산굿', title: '휘모리 영산 기본', section: '휘모리 영산 기본', lines: 1, noSoe: true,
    hint: '왼쪽 "휘모리 영산" 옆, 오른쪽에 "기본"이라고 적힌 한 줄' },
  { id: 'yeongsan-hwimori-var1', photo: 'yeongsan.jpg', gut: '영산굿', title: '휘모리 영산 변주1', section: '휘모리 영산 변주1', lines: 1, noSoe: true,
    hint: '오른쪽에 "변주1"이라고 적힌 한 줄' },
  { id: 'yeongsan-hwimori-var2', photo: 'yeongsan.jpg', gut: '영산굿', title: '휘모리 영산 변주2', section: '휘모리 영산 변주2', lines: 1, noSoe: true,
    hint: '오른쪽에 "변주2"라고 적힌 맨 아래 한 줄' },
];
const structure = { beats: 4, sub: 3 };

const only = process.argv.slice(2);
const todo = SECTIONS.filter((s) => !only.length || only.includes(s.id)).filter((s) => {
  const file = path.join(ROOT, 'data', 'gakbo', `${s.id}.txt`);
  if (!existsSync(file)) return true;
  return false; // 이미 있음 (후보든 정답지든) — 다시 읽으려면 파일을 지우고 실행
});

const images = {};
for (const s of todo) images[s.photo] ??= await imageDataUrl(path.join(ROOT, 'photos', s.photo));

// 호출 목록
const jobs = [];
for (const s of todo) {
  for (const model of MODELS) {
    for (let run = 1; run <= JANGGU_RUNS; run++) jobs.push({ s, model, run, part: 'janggu' });
    if (!s.noSoe) jobs.push({ s, model, run: 1, part: 'soe' });
  }
}
console.log(`${todo.length}개 가락, 호출 ${jobs.length}번`);
const queue = [...jobs];
await Promise.all(Array.from({ length: 6 }, async () => {
  while (queue.length) {
    const j = queue.shift();
    const opts = { section: j.s.section, ...structure, hint: j.s.hint, lines: j.s.lines };
    const prompt = j.part === 'janggu' ? buildPrompt(opts) : buildSoePrompt(opts);
    try {
      const r = await askWithImage({ model: j.model, prompt, imageUrl: images[j.s.photo] });
      j.text = r.text;
      j.ms = r.ms;
      if (j.part === 'janggu') {
        const parsed = parseLines(extractLines(r.text), structure);
        j.lines = parsed.lines.map((l) => l.canon);
        j.errors = parsed.errors;
      } else {
        j.lines = extractSoeLines(r.text).map((l) => l.replace(/[갱깽개]/g, '갠').replace(/딱/g, '땁'));
        j.errors = parseSoeLines(j.lines, structure).errors;
      }
      if (j.lines.length !== j.s.lines) j.errors.push(`줄 수 ${j.lines.length} (있어야 할 수 ${j.s.lines})`);
    } catch (err) {
      j.error = err.message;
      j.lines = [];
      j.errors = [err.message];
    }
    console.log(`  ${j.s.id} ${j.part} ${j.model} #${j.run}: ${j.error || `${j.lines.length}줄${j.errors.length ? ' 오류 ' + j.errors.length : ''}`}`);
  }
}));

// 다수결
function pick(list) {
  const ok = list.filter((j) => !j.errors.length);
  if (!ok.length) return null;
  const counts = new Map();
  for (const j of ok) {
    const k = j.lines.join('\n');
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  const best = Math.max(...counts.values());
  const winners = [...counts.entries()].filter(([, c]) => c === best).map(([k]) => k);
  const preferred = ok.find((j) => j.model === MODELS[0] && winners.includes(j.lines.join('\n')));
  const answer = preferred ? preferred.lines.join('\n') : winners[0];
  return { lines: answer.split('\n'), agree: counts.get(answer), total: list.length, distinct: counts.size };
}

let md = `# 후보 칸 표기 (정답지 없는 가락, 사람 확인 전)\n\n- 모델: ${MODELS.join(', ')}. 장구는 모델마다 ${JANGGU_RUNS}번, 쇠(빨간 글씨)는 1번\n- 후보 = 가장 많이 나온 답. **[ ]** = 실행끼리 갈린 박\n- 날짜: ${new Date().toISOString().slice(0, 10)}\n`;
const mark = (beats, differs) => beats.map((b, i) => (differs[i] ? `**[${b}]**` : b)).join(' ');

for (const s of todo) {
  const jj = jobs.filter((j) => j.s === s && j.part === 'janggu');
  const ss = jobs.filter((j) => j.s === s && j.part === 'soe');
  const jp = pick(jj);
  const sp = pick(ss);
  md += `\n## ${s.gut} ${s.title} (\`${s.id}\`)\n\n### 장구 — ${jp ? `${jp.total}번 중 ${jp.agree}번 같은 답` : '읽기 실패'}\n\n`;
  for (const [title, list] of [['장구', jj], ['쇠', ss]]) {
    if (title === '쇠' && s.noSoe) { md += '\n### 쇠 — 가락보에 없음\n'; continue; }
    if (title === '쇠') md += `\n### 쇠 — ${sp ? (sp.agree === sp.total ? '두 모델 같음' : '두 모델 다름 (gpt-6.2-sol 답을 후보로)') : '읽기 실패'}\n\n`;
    const okList = list.filter((j) => j.lines.length);
    const table = okList.length ? diffByBeat(okList.map((j) => ({ label: j.model, lines: j.lines }))) : [];
    md += '| 실행 | 결과 |\n|---|---|\n';
    for (const j of list) {
      const idx = okList.indexOf(j);
      const rows = idx < 0 ? [`(실패: ${j.errors.join(' / ')})`] : table.map((r) => mark(r.values[idx], r.differs));
      md += `| ${j.model} #${j.run} | ${rows.join('<br>')}${j.errors.length && idx >= 0 ? ` ⚠ ${j.errors.join(' / ')}` : ''} |\n`;
    }
  }
  if (!jp) continue;
  const txt = [
    `# 후보 (사람 확인 전): ${s.gut} "${s.title}"`,
    `# 장구: 모델 ${jp.total}번 중 ${jp.agree}번 같은 답. 쇠: ${s.noSoe ? '가락보에 없음' : sp ? (sp.agree === sp.total ? '두 모델 같음' : '두 모델 다름') : '못 읽음'}`,
    `# 자세히: docs/model-comparison/candidates.md. 확인되면 "상태: 후보" 줄과 이 주석을 지울 것`,
    `상태: 후보`,
    `가락: ${s.title}`,
    `굿: ${s.gut}`,
    `박: ${structure.beats}`,
    `소박: ${structure.sub}`,
    '장구:',
    ...jp.lines.map((l) => '  ' + l),
    '쇠:',
    ...(sp ? sp.lines.map((l) => '  ' + l) : []),
    '',
  ].join('\n');
  await writeFile(path.join(ROOT, 'data', 'gakbo', `${s.id}.txt`), txt);
}

const mdFile = path.join(ROOT, 'docs', 'model-comparison', 'candidates.md');
const prev = existsSync(mdFile) && only.length ? await readFile(mdFile, 'utf8') : '';
await writeFile(mdFile, prev ? prev + md.replace(/^# .*\n\n(- .*\n)+/, '') : md);
await writeFile(path.join(ROOT, 'docs', 'model-comparison', 'candidates.json'), JSON.stringify(jobs.map(({ s, ...j }) => ({ id: s.id, ...j })), null, 2));
console.log('저장: data/gakbo/*.txt (후보), docs/model-comparison/candidates.md');
