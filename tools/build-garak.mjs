// 칸 표기 파일(data/gakbo/*.txt) → 게임 JSON(data/garak/*.json)
//   node tools/build-garak.mjs            모두 다시 만들기
//   node tools/build-garak.mjs chae-4chae 하나만
// 변환 도구(tools/serve.mjs)에서 저장할 때도 같은 변환을 쓴다.

import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from './lib/llm.mjs';
import { gakboFileToJson, formatGarakJson } from './lib/gakbo.mjs';

const srcDir = path.join(ROOT, 'data', 'gakbo');
const outDir = path.join(ROOT, 'data', 'garak');
await mkdir(outDir, { recursive: true });

const only = process.argv.slice(2);
const files = (await readdir(srcDir)).filter((f) => f.endsWith('.txt') && (!only.length || only.includes(f.replace(/\.txt$/, ''))));
let failed = 0;
for (const f of files) {
  const id = f.replace(/\.txt$/, '');
  const { json, errors } = gakboFileToJson(await readFile(path.join(srcDir, f), 'utf8'), `data/gakbo/${f}`);
  if (errors.length) {
    failed++;
    console.log(`✗ ${f}\n   ${errors.join('\n   ')}`);
    continue;
  }
  await writeFile(path.join(outDir, `${id}.json`), formatGarakJson(json));
  console.log(`✓ ${f} → data/garak/${id}.json (장구 ${json.tracks.janggu.length}, 쇠 ${json.tracks.kkwaenggwari.length}, 징 ${json.tracks.jing.length}, ${json.length}박)`);
}
process.exit(failed ? 1 : 0);
