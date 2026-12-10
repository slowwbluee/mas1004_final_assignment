// 변환 도구 + 게임을 내 컴퓨터에서 여는 작은 서버
//
//   node tools/serve.mjs          → http://localhost:8000/tools/converter/ (변환 도구), http://localhost:8000/ (게임)
//
// - API 키는 이 서버(.env)에만 있고 브라우저로 보내지 않는다.
// - 내 컴퓨터(127.0.0.1)에서만 열린다. .env·.git·photos/ 같은 파일은 내보내지 않는다.
// - 가락보 사진은 브라우저에서 올린 것을 모델에 바로 보내고, 서버에 저장하지 않는다.

import http from 'node:http';
import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { ROOT, askWithImage, listModels } from './lib/llm.mjs';
import { buildPrompt } from './lib/prompt.mjs';
import { extractLines, gakboFileToJson, formatGarakJson } from './lib/gakbo.mjs';

const PORT = Number(process.env.PORT) || 8000;
const HOST = '127.0.0.1';
const DEFAULT_MODELS = ['gpt-6.2-sol', 'claude-sonnet-5-5']; // 가락보 사진 읽기 비교에서 정답 (docs/model-comparison)

// 내보내도 되는 것만 (게임 파일 + 변환 도구 + 브라우저에서 같이 쓰는 칸 표기 코드)
const PUBLIC = ['index.html', 'css/', 'js/', 'data/', 'sounds/', 'tools/converter/', 'tools/lib/gakbo.mjs'];
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.wav': 'audio/wav', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};

const send = (res, status, body, type = 'application/json; charset=utf-8') => {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};

async function readBody(req, limit = 25 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new Error('보낸 내용이 너무 커요 (사진은 25MB 이하)');
    chunks.push(c);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

const ID_RE = /^[a-z0-9][a-z0-9-]{0,60}$/;

const api = {
  // 모델 목록 (기본 추천 모델을 앞에)
  'GET /api/models': async () => {
    const all = await listModels();
    const rec = DEFAULT_MODELS.filter((m) => all.includes(m));
    return { recommended: rec, models: [...rec, ...all.filter((m) => !rec.includes(m)).sort()] };
  },

  // 사진 → 모델이 읽은 칸 표기
  'POST /api/read': async (body) => {
    const { model, image, section, beats, sub } = body;
    if (!model || !image || !section) throw new Error('모델, 사진, 가락 이름이 필요해요');
    if (!/^data:image\/(png|jpeg|webp|gif);base64,/.test(image)) throw new Error('사진 형식이 이상해요');
    const prompt = buildPrompt({ section, beats: Number(beats), sub: Number(sub) });
    const r = await askWithImage({ model, prompt, imageUrl: image });
    return { model, text: r.text, lines: extractLines(r.text), ms: r.ms, prompt };
  },

  // 저장된 칸 표기 목록 (정답지 불러와서 고치기용)
  'GET /api/gakbo': async () => {
    const dir = path.join(ROOT, 'data', 'gakbo');
    const files = (await readdir(dir)).filter((f) => f.endsWith('.txt')).sort();
    return Promise.all(files.map(async (f) => ({ id: f.replace(/\.txt$/, ''), text: await readFile(path.join(dir, f), 'utf8') })));
  },

  // 저장: data/gakbo/<id>.txt (칸 표기) + data/garak/<id>.json (게임 JSON)
  'POST /api/save': async (body) => {
    const { id, gakbo, overwrite } = body;
    if (!ID_RE.test(id || '')) throw new Error('파일 이름은 영어 소문자·숫자·- 만 (예: chae-dumachi)');
    const txt = path.join(ROOT, 'data', 'gakbo', `${id}.txt`);
    const out = path.join(ROOT, 'data', 'garak', `${id}.json`);
    if (!overwrite && (existsSync(txt) || existsSync(out))) return { exists: true };
    const { json, errors } = gakboFileToJson(gakbo, `data/gakbo/${id}.txt`);
    if (errors.length) throw new Error('코드 검사에서 걸린 게 있어 저장하지 않았어요:\n' + errors.join('\n'));
    await mkdir(path.dirname(out), { recursive: true });
    await writeFile(txt, gakbo);
    await writeFile(out, formatGarakJson(json));
    return { saved: [`data/gakbo/${id}.txt`, `data/garak/${id}.json`] };
  },
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const route = api[`${req.method} ${url.pathname}`];
  if (route) {
    try {
      const body = req.method === 'POST' ? await readBody(req) : {};
      send(res, 200, await route(body));
    } catch (err) {
      send(res, 400, { error: err.message });
    }
    return;
  }
  if (req.method !== 'GET') return send(res, 405, { error: 'GET 만 돼요' });

  // 정적 파일
  let rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
  if (rel === '' ) rel = 'index.html';
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.resolve(ROOT, rel);
  const relNorm = path.relative(ROOT, file).split(path.sep).join('/');
  const allowed = !relNorm.startsWith('..') && !relNorm.split('/').some((s) => s.startsWith('.'))
    && PUBLIC.some((p) => (p.endsWith('/') ? relNorm.startsWith(p) : relNorm === p));
  if (!allowed) return send(res, 404, 'not found', 'text/plain; charset=utf-8');
  try {
    send(res, 200, await readFile(file), MIME[path.extname(file).toLowerCase()] || 'application/octet-stream');
  } catch {
    send(res, 404, 'not found', 'text/plain; charset=utf-8');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`변환 도구: http://localhost:${PORT}/tools/converter/`);
  console.log(`게임:      http://localhost:${PORT}/`);
  console.log('끄려면 Ctrl+C');
});
