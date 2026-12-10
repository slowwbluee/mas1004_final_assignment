// 서강대 API(OpenAI 호환) 확인 도구
//
//   node tools/check-api.mjs                      → 쓸 수 있는 모델 목록
//   node tools/check-api.mjs 사진.jpg [모델이름]   → 그 모델이 사진을 읽을 수 있는지 시험
//
// 키는 저장소 맨 위 폴더의 .env 파일에서 읽는다 (.env.example 참고). 키를 화면에 출력하지 않는다.

import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// .env 읽기 (따로 설치할 것 없이 간단히)
async function loadEnv() {
  const file = path.join(ROOT, '.env');
  if (!existsSync(file)) return {};
  const env = {};
  for (const line of (await readFile(file, 'utf8')).split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !line.trim().startsWith('#')) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return env;
}

const env = { ...(await loadEnv()), ...process.env };
const KEY = env.SOGANG_API_KEY;
const BASE = (env.SOGANG_BASE_URL || 'https://factchat-cloud.mindlogic.ai/v1/gateway').replace(/\/+$/, '');

if (!KEY || KEY === '여기에_키') {
  console.log(`API 키가 없어요.
  1) 저장소 맨 위 폴더의 .env.example 을 복사해서 .env 로 저장
  2) 메모장 같은 편집기로 .env 를 열어 SOGANG_API_KEY= 뒤에 키를 붙여 넣고 저장
  3) 다시 실행: node tools/check-api.mjs`);
  process.exit(1);
}

const headers = { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };

// 오류 내용에 키가 섞여 나오지 않게 가림
const hide = (text) => String(text).split(KEY).join('***');

async function call(method, url, body) {
  let res;
  try {
    res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch (err) {
    console.log(`연결 실패: ${url}\n  ${hide(err.message)}`);
    if (process.env.HTTPS_PROXY && !process.env.NODE_USE_ENV_PROXY) {
      console.log('→ 프록시를 거치는 환경(클라우드 세션 등)이면 앞에 NODE_USE_ENV_PROXY=1 을 붙여 실행하세요.');
    }
    process.exit(1);
  }
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* JSON 아님 */ }
  return { ok: res.ok, status: res.status, json, text: hide(text).slice(0, 800) };
}

const [imagePath, modelArg] = process.argv.slice(2);

if (!imagePath) {
  // 1) 모델 목록
  console.log(`모델 목록 요청: ${BASE}/models`);
  const r = await call('GET', `${BASE}/models`);
  if (!r.ok) {
    console.log(`실패 (HTTP ${r.status})\n${r.text}`);
    if (r.status === 401 || r.status === 403) console.log('→ 키가 틀렸거나 권한이 없어요. .env 의 키를 확인하세요.');
    if (r.status === 404) console.log('→ 이 주소에는 모델 목록 기능이 없을 수 있어요. 학교에서 받은 안내에서 모델 이름을 찾아 보세요.');
    process.exit(1);
  }
  const models = (r.json?.data || r.json?.models || []).map((m) => (typeof m === 'string' ? m : m.id || m.name));
  if (!models.length) {
    console.log('목록이 비어 있거나 형식이 달라요. 받은 내용:\n' + r.text);
  } else {
    console.log(`쓸 수 있는 모델 ${models.length}개:`);
    for (const m of models) console.log('  - ' + m);
    console.log('\n사진을 읽을 수 있는지 시험: node tools/check-api.mjs 사진.jpg 모델이름');
    console.log('(이름에 vision, 4o, gpt-4.1, gemini, claude 등이 들어간 모델이 사진을 읽을 가능성이 높아요)');
  }
  process.exit(0);
}

// 2) 사진 읽기 시험
const model = modelArg || env.SOGANG_MODEL;
if (!model) {
  console.log('모델 이름을 같이 적어 주세요: node tools/check-api.mjs 사진.jpg 모델이름');
  process.exit(1);
}
const ext = path.extname(imagePath).toLowerCase();
const mime = ext === '.png' ? 'image/png' : 'image/jpeg';
const b64 = (await readFile(imagePath)).toString('base64');

console.log(`모델 ${model} 에 사진(${Math.round(b64.length * 0.75 / 1024)}KB)을 보내는 중…`);
const r = await call('POST', `${BASE}/chat/completions`, {
  model,
  max_tokens: 200,
  messages: [{
    role: 'user',
    content: [
      { type: 'text', text: '이 사진 맨 위에 손글씨로 크게 적힌 제목을 그대로 적어 주세요. 사진을 볼 수 없으면 "이미지 못 봄"이라고만 답하세요.' },
      { type: 'image_url', image_url: { url: `data:${mime};base64,${b64}` } },
    ],
  }],
});

if (!r.ok) {
  console.log(`실패 (HTTP ${r.status})\n${r.text}`);
  if (/image|vision|multimodal|content/i.test(r.text)) console.log('→ 이 모델은 사진 입력을 지원하지 않는 것 같아요. 다른 모델로 시험해 보세요.');
  process.exit(1);
}
const answer = r.json?.choices?.[0]?.message?.content ?? r.text;
console.log(`\n모델의 답: ${typeof answer === 'string' ? answer : JSON.stringify(answer)}`);
console.log('\n→ 사진 제목(예: 내는굿, 풍류굿)을 맞게 읽었으면 이 모델은 사진 입력을 지원해요.');
console.log('  "이미지 못 봄"이거나 엉뚱한 답이면 사진을 못 읽는 모델이에요.');
