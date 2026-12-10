// 모델 비교: 같은 가락보 사진을 여러 모델로 여러 번 읽혀서 결과를 나란히 비교한다.
//
//   node tools/compare-models.mjs --image 채굿.jpg --section "4채" --beats 4 --sub 3 \
//        --models gpt-6.2-sol,claude-sonnet-5-5 --runs 3 --name chae-4chae [--golden data/gakbo/chae-4chae.txt]
//
// 결과: docs/model-comparison/<name>.json (원본 답 전부), <name>.md (발표용 정리)
// 정답지(--golden)가 있으면 박 단위 정확도도 계산한다.
//
// 다시 채점 (모델을 다시 부르지 않음): 저장해 둔 결과에 정답지만 대 본다.
//   node tools/compare-models.mjs --rescore docs/model-comparison/chae-4chae.json --golden data/gakbo/chae-4chae.txt

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { askWithImage, imageDataUrl, ROOT } from './lib/llm.mjs';
import { buildPrompt } from './lib/prompt.mjs';
import { extractLines, parseLines, diffByBeat, parseGakboFile } from './lib/gakbo.mjs';

const args = Object.fromEntries(process.argv.slice(2).join(' ').split(/\s*--/).filter(Boolean).map((a) => {
  const [k, ...v] = a.split(' ');
  return [k, v.join(' ').replace(/^"|"$/g, '')];
}));
const saved = args.rescore ? JSON.parse(await readFile(args.rescore, 'utf8')) : null;
const image = saved ? saved.image : args.image;
const section = saved ? saved.section : args.section;
const structure = saved ? saved.structure : { beats: Number(args.beats) || 0, sub: Number(args.sub) || 0 };
const models = saved ? saved.models : (args.models || '').split(',').filter(Boolean);
const runs = saved ? saved.runs : Number(args.runs) || 3;
const name = args.name || (saved ? path.basename(args.rescore, '.json') : section);
const parallel = Number(args.parallel) || 4;
const date = saved?.date || new Date().toISOString().slice(0, 10);
if (!image || !section || !models.length) {
  console.log('사용법: node tools/compare-models.mjs --image 사진 --section "4채" --beats 4 --sub 3 --models a,b --runs 3 --name 이름');
  process.exit(1);
}

const prompt = buildPrompt({ section, ...structure });
const golden = args.golden ? parseGakboFile(await readFile(args.golden, 'utf8')).lines['장구'] : null;

// 작업 목록: 모델 × 횟수
const jobs = saved ? saved.jobs : models.flatMap((model) => Array.from({ length: runs }, (_, i) => ({ model, run: i + 1 })));
if (saved) console.log(`"${section}" — 저장된 결과 ${jobs.length}개를 다시 채점`);
else console.log(`"${section}" — 모델 ${models.length}개 × ${runs}번 = ${jobs.length}번 호출 (동시에 ${parallel}개)`);
const imageUrl = saved ? null : await imageDataUrl(path.isAbsolute(image) ? image : path.resolve(image));

async function runJob(job) {
  try {
    const r = await askWithImage({ model: job.model, prompt, imageUrl });
    const lines = extractLines(r.text);
    const parsed = parseLines(lines, structure);
    Object.assign(job, { text: r.text, ms: r.ms, usage: r.usage, lines: parsed.lines.map((l) => l.canon), errors: parsed.errors });
  } catch (err) {
    Object.assign(job, { error: err.message, lines: [], errors: [err.message] });
  }
  console.log(`  ${job.model} #${job.run}: ${job.error ? '실패 ' + job.error : `${job.lines.length}줄, ${(job.ms / 1000).toFixed(1)}초${job.errors.length ? ', 검사 오류 ' + job.errors.length : ''}`}`);
  return job;
}

// 동시에 parallel 개씩
const queue = saved ? [] : [...jobs];
await Promise.all(Array.from({ length: parallel }, async () => {
  while (queue.length) await runJob(queue.shift());
}));

// ---- 정리 ----
const label = (j) => `${j.model} #${j.run}`;
const table = diffByBeat(jobs.map((j) => ({ label: label(j), lines: j.lines })));

function accuracy(lines) {
  if (!golden) return null;
  let ok = 0, total = 0;
  golden.forEach((gl, li) => {
    const g = parseLines([gl], structure).lines[0].canon.split(' ');
    const m = (lines[li] || '').split(' ');
    g.forEach((b, bi) => { total++; if (m[bi] === b) ok++; });
  });
  const exact = golden.length === lines.length && accuracy._eq(lines);
  return { ok, total, pct: Math.round((ok / total) * 100), exact };
}
accuracy._eq = (lines) => golden.every((gl, i) => parseLines([gl], structure).lines[0].canon === lines[i]);

const perModel = models.map((model) => {
  const mine = jobs.filter((j) => j.model === model);
  const outputs = mine.map((j) => j.lines.join('\n'));
  const distinct = [...new Set(outputs)];
  const acc = mine.map((j) => accuracy(j.lines));
  return {
    model,
    distinct: distinct.length,
    consistent: distinct.length === 1,
    avgSec: +(mine.reduce((s, j) => s + (j.ms || 0), 0) / mine.length / 1000).toFixed(1),
    errors: mine.reduce((s, j) => s + j.errors.length, 0),
    accuracy: golden ? acc : null,
  };
});

// 모델별 가장 많이 나온 답
const majority = (model) => {
  const counts = {};
  for (const j of jobs.filter((x) => x.model === model)) {
    const k = j.lines.join('\n');
    counts[k] = (counts[k] || 0) + 1;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
};

const goldenCanon = golden ? golden.map((gl) => parseLines([gl], structure).lines[0].canon.split(' ')) : null;
const mark = (beats, differs, row) => beats.map((b, i) => {
  let t = differs[i] ? `**[${b}]**` : b;
  if (goldenCanon && goldenCanon[row - 1]?.[i] !== b) t = `~~${t}~~`;
  return t;
}).join(' ');
let md = `# 모델 비교: ${section}

- 사진: \`${path.basename(image)}\`
- 구조: 한 줄 ${structure.beats}박 × 한 박 ${structure.sub}칸
- 모델: ${models.join(', ')} / 모델마다 ${runs}번
- 날짜: ${date}
- 정답지: ${golden ? '`' + args.golden + '`' : '아직 없음 (사람이 고른 뒤 다시 계산)'}
- **[ ]** 로 감싼 박 = 실행 결과끼리 서로 다른 박${golden ? ', ~~ ~~ 로 그은 박 = 정답지와 다른 박' : ''}

## 줄별 결과
`;
for (const row of table) {
  md += `\n### ${row.row}번째 줄\n\n| 실행 | 결과 |\n|---|---|\n`;
  jobs.forEach((j, i) => { md += `| ${label(j)} | ${row.values[i].join(' ') ? mark(row.values[i], row.differs, row.row) : '(없음)'} |\n`; });
  if (golden?.[row.row - 1]) md += `| **정답지** | ${parseLines([golden[row.row - 1]], structure).lines[0].canon} |\n`;
}
md += `\n## 일관성·정확도\n\n| 모델 | 3번 결과가 모두 같음 | 서로 다른 답 수 | 검사 오류 | 평균 시간 |${golden ? ' 정확도 (박 단위, 실행별) |' : ''}\n|---|---|---|---|---|${golden ? '---|' : ''}\n`;
for (const m of perModel) {
  md += `| ${m.model} | ${m.consistent ? '✅' : '❌'} | ${m.distinct} | ${m.errors} | ${m.avgSec}초 |${golden ? ' ' + m.accuracy.map((a) => `${a.pct}%${a.exact ? ' (완전 일치)' : ''}`).join(', ') + ' |' : ''}\n`;
}
const maj = models.map((m) => majority(m)?.[0]);
if (golden) {
  const allExact = perModel.every((m) => m.accuracy.every((a) => a.exact));
  const exactCount = perModel.reduce((s, m) => s + m.accuracy.filter((a) => a.exact).length, 0);
  md += `\n- 정답지와 완전히 일치한 실행: ${exactCount} / ${jobs.length}${allExact ? ' ✅ 전부 정답' : ''}`;
}
md += `\n- 모델끼리 가장 많이 나온 답이 같은가: ${maj.every((x) => x === maj[0]) ? '✅ 같음' : '❌ 다름'}\n`;
const errs = jobs.filter((j) => j.errors.length);
if (errs.length) {
  md += `\n## 코드 검사에서 걸린 것\n\n`;
  for (const j of errs) md += `- ${label(j)}: ${j.errors.join(' / ')}\n`;
}
md += `\n## 사용한 프롬프트\n\n\`\`\`\n${prompt}\n\`\`\`\n`;

const outDir = path.join(ROOT, 'docs', 'model-comparison');
await mkdir(outDir, { recursive: true });
await writeFile(path.join(outDir, `${name}.json`), JSON.stringify({ section, structure, models, runs, image: path.basename(image), date, golden, jobs, perModel }, null, 2));
await writeFile(path.join(outDir, `${name}.md`), md);
console.log(`\n저장: docs/model-comparison/${name}.md, ${name}.json`);
