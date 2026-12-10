// 학교 API(OpenAI 호환)로 사진 + 글을 보내고 답을 받는다.
// 키: .env 의 SOGANG_API_KEY (Claude 클라우드 세션에서는 프록시가 붙여 주므로 "proxy-injected")
// 키는 출력하지 않는다.

import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

async function loadEnv() {
  const file = path.join(ROOT, '.env');
  const env = {};
  if (existsSync(file)) {
    for (const line of (await readFile(file, 'utf8')).split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (m && !line.trim().startsWith('#')) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
  return { ...env, ...process.env };
}

export async function getConfig() {
  const env = await loadEnv();
  const key = env.SOGANG_API_KEY;
  if (!key || key === '여기에_키') throw new Error('API 키가 없어요 (.env 의 SOGANG_API_KEY)');
  return {
    key,
    base: (env.SOGANG_BASE_URL || 'https://factchat-cloud.mindlogic.ai/v1/gateway').replace(/\/+$/, ''),
    model: env.SOGANG_MODEL || null,
  };
}

// 사진 파일 → data URL
export async function imageDataUrl(file) {
  const ext = path.extname(file).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : 'image/jpeg';
  return `data:${mime};base64,${(await readFile(file)).toString('base64')}`;
}

// 사진 + 글 → 답. { text, ms, usage }
export async function askWithImage({ model, prompt, imageUrl, maxTokens = 8000, timeoutMs = 240000 }) {
  const cfg = await getConfig();
  const started = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(`${cfg.base}/chat/completions`, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { Authorization: `Bearer ${cfg.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        messages: [{ role: 'user', content: [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: imageUrl } },
        ] }],
      }),
    });
  } catch (err) {
    const hint = process.env.HTTPS_PROXY && !process.env.NODE_USE_ENV_PROXY ? ' (프록시 환경이면 NODE_USE_ENV_PROXY=1)' : '';
    throw new Error(`연결 실패: ${err.name === 'AbortError' ? '시간 초과' : err.message}${hint}`);
  } finally {
    clearTimeout(timer);
  }
  const raw = (await res.text()).split(cfg.key).join('***');
  let json = null;
  try { json = JSON.parse(raw); } catch { /* JSON 아님 */ }
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${raw.slice(0, 300)}`);
  let content = json?.choices?.[0]?.message?.content ?? '';
  if (Array.isArray(content)) content = content.map((c) => c.text || '').join('');
  return { text: String(content), ms: Date.now() - started, usage: json?.usage || null };
}

// 쓸 수 있는 모델 목록 (이름만)
export async function listModels() {
  const cfg = await getConfig();
  let res;
  try {
    res = await fetch(`${cfg.base}/models`, { headers: { Authorization: `Bearer ${cfg.key}` } });
  } catch (err) {
    throw new Error(`연결 실패: ${err.message}`);
  }
  const raw = (await res.text()).split(cfg.key).join('***');
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${raw.slice(0, 300)}`);
  const json = JSON.parse(raw);
  return (json?.data || json?.models || []).map((m) => (typeof m === 'string' ? m : m.id || m.name)).filter(Boolean);
}
