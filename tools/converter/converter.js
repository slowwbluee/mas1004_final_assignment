// 가락보 변환 도구 (화면). 모델 호출·저장은 tools/serve.mjs 가 한다 (API 키는 서버에만).
import { parseLines, diffByBeat, tokenizeBeat, beatEvents, toGarakJson, formatGarakJson, toGakboFile, parseGakboFile } from '/tools/lib/gakbo.mjs';

const $ = (id) => document.getElementById(id);
const PREVIEW_KEY = 'pungmul.preview';
const MAX_SIDE = 2000; // 사진을 이 크기로 줄여서 보냄

let imageData = null;    // data URL
let modelAnswer = null;  // 모델이 읽은 원래 칸 표기 (사람이 몇 박 고쳤는지 세려고)
let models = [];
let recommended = [];
const compareSet = new Set();

const structure = () => ({ beats: Number($('beats').value) || 0, sub: Number($('sub').value) || 0 });
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const textLines = (id) => $(id).value.split('\n').map((l) => l.trim()).filter(Boolean);

async function api(method, url, body) {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({ error: `서버 응답이 이상해요 (${res.status})` }));
  if (!res.ok || json.error) throw new Error(json.error || res.status);
  return json;
}

// ---------- 1. 사진 ----------
$('photo').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const img = new Image();
  img.src = URL.createObjectURL(file);
  await img.decode();
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * scale);
  c.height = Math.round(img.naturalHeight * scale);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  imageData = c.toDataURL('image/jpeg', 0.9);
  $('photo-preview').src = imageData;
  $('photo-preview').hidden = false;
  $('photo-info').textContent = `${file.name} · ${c.width}×${c.height} (사진은 서버에 저장하지 않고 모델에만 보내요)`;
});

// 저장된 칸 표기 불러오기 (사진 없이 고치기·플레이)
let savedGakbo = [];
async function loadSavedList() {
  try {
    savedGakbo = await api('GET', '/api/gakbo');
    for (const g of savedGakbo) $('load-gakbo').append(new Option(g.id, g.id));
  } catch { /* 서버 없이 열었을 때 */ }
}
$('load-gakbo').addEventListener('change', (e) => {
  const g = savedGakbo.find((x) => x.id === e.target.value);
  if (!g) return;
  const info = parseGakboFile(g.text);
  $('section').value = info['가락'] || '';
  $('gut').value = info['굿'] || '';
  $('beats').value = info['박'] || 4;
  $('sub').value = info['소박'] || 3;
  $('janggu').value = (info.lines['장구'] || []).join('\n');
  $('soe').value = (info.lines['쇠'] || []).join('\n');
  $('jing').value = (info.lines['징'] || []).join('\n');
  $('file-id').value = g.id;
  modelAnswer = null;
  update();
});

// ---------- 2. 모델 고르기 ----------
async function loadModels() {
  try {
    ({ models, recommended } = await api('GET', '/api/models'));
  } catch (err) {
    $('read-status').innerHTML = `<span class="bad">모델 목록을 못 받았어요: ${esc(err.message)}</span><br>node tools/serve.mjs 로 연 주소인지, .env 에 키가 있는지 확인해 주세요.`;
    return;
  }
  for (const m of models) {
    $('model').append(new Option(m + (recommended.includes(m) ? ' (추천)' : ''), m));
    $('add-model').append(new Option(m, m));
  }
  recommended.forEach((m) => compareSet.add(m));
  drawChips();
}

function drawChips() {
  $('compare-models').innerHTML = '';
  for (const m of compareSet) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.innerHTML = `${esc(m)} <b>×</b>`;
    chip.addEventListener('click', () => { compareSet.delete(m); drawChips(); });
    $('compare-models').append(chip);
  }
}
$('add-model').addEventListener('change', (e) => {
  if (e.target.value) compareSet.add(e.target.value);
  e.target.value = '';
  drawChips();
});
for (const r of document.querySelectorAll('input[name=mode]')) {
  r.addEventListener('change', () => {
    const compare = document.querySelector('input[name=mode]:checked').value === 'compare';
    $('single-opts').hidden = compare;
    $('compare-opts').hidden = !compare;
  });
}

// ---------- 2→3. 읽기 ----------
$('read-btn').addEventListener('click', async () => {
  if (!imageData) return status('먼저 사진을 골라 주세요.', true);
  const section = $('section').value.trim();
  if (!section) return status('가락 이름을 적어 주세요 (사진에서 어느 부분인지).', true);
  const compare = document.querySelector('input[name=mode]:checked').value === 'compare';
  const list = compare ? [...compareSet] : [$('model').value];
  const runs = compare ? Math.max(1, Math.min(5, Number($('runs').value) || 1)) : 1;
  if (!list.length || !list[0]) return status('모델을 골라 주세요.', true);

  const jobs = list.flatMap((model) => Array.from({ length: runs }, (_, i) => ({ model, run: i + 1 })));
  $('read-btn').disabled = true;
  let done = 0;
  const started = Date.now();
  status(`읽는 중… 0 / ${jobs.length}`);
  const timer = setInterval(() => status(`읽는 중… ${done} / ${jobs.length} (${Math.round((Date.now() - started) / 1000)}초)`), 500);
  await Promise.all(jobs.map(async (job) => {
    try {
      const r = await api('POST', '/api/read', { model: job.model, image: imageData, section, ...structure() });
      const parsed = parseLines(r.lines, structure());
      Object.assign(job, { text: r.text, ms: r.ms, prompt: r.prompt, lines: parsed.lines.map((l) => l.canon), errors: parsed.errors });
    } catch (err) {
      Object.assign(job, { error: err.message, lines: [], errors: [err.message] });
    }
    done++;
  }));
  clearInterval(timer);
  $('read-btn').disabled = false;
  status(`끝 (${Math.round((Date.now() - started) / 1000)}초)`);
  showResult(jobs, compare);
});

function status(msg, bad = false) {
  $('read-status').innerHTML = bad ? `<span class="bad">${esc(msg)}</span>` : esc(msg);
}

// ---------- 3. 결과 (한 모델 / 비교) ----------
function showResult(jobs, compare) {
  $('step-result').hidden = false;
  const box = $('result');
  const label = (j) => (compare ? `${j.model} #${j.run}` : j.model);
  const ok = jobs.filter((j) => !j.error);

  let html = '';
  if (compare && ok.length) {
    // 줄별로 나란히, 서로 다른 박 표시
    const table = diffByBeat(ok.map((j) => ({ label: label(j), lines: j.lines })));
    for (const row of table) {
      html += `<h3>${row.row}번째 줄</h3><table class="cmp">`;
      ok.forEach((j, i) => {
        const cells = row.values[i].map((b, bi) => `<span class="${row.differs[bi] ? 'diff' : ''}">${esc(b || '∅')}</span>`).join(' ');
        html += `<tr><th>${esc(label(j))}</th><td>${cells}</td></tr>`;
      });
      html += '</table>';
    }
    // 모델별 일관성
    html += '<h3>모델별 일관성</h3><table class="sum"><tr><th>모델</th><th>매번 같음</th><th>서로 다른 답</th><th>평균 시간</th></tr>';
    for (const m of [...new Set(jobs.map((j) => j.model))]) {
      const mine = ok.filter((j) => j.model === m);
      const distinct = new Set(mine.map((j) => j.lines.join('\n'))).size;
      const avg = mine.length ? (mine.reduce((s, j) => s + j.ms, 0) / mine.length / 1000).toFixed(1) : '-';
      html += `<tr><td>${esc(m)}</td><td>${distinct === 1 ? '✅' : '❌'}</td><td>${distinct}</td><td>${avg}초</td></tr>`;
    }
    html += '</table>';
    const answers = new Set(ok.map((j) => j.lines.join('\n')));
    html += `<p class="${answers.size === 1 ? 'good' : 'bad'}">${answers.size === 1 ? '✅ 모든 실행이 같은 답' : `서로 다른 답 ${answers.size}가지 — 노란 칸이 갈린 박`}</p>`;
  }

  // 실행별 답 (고치기로 가져가기)
  html += '<div class="runs">';
  jobs.forEach((j, i) => {
    html += `<div class="run ${j.error ? 'failed' : ''}">
      <div class="run-head"><b>${esc(label(j))}</b> ${j.error ? '' : `<span>${(j.ms / 1000).toFixed(1)}초</span>`}
        ${j.error ? '' : `<button data-use="${i}">이 답으로 고치기</button>`}</div>
      ${j.error ? `<p class="bad">${esc(j.error)}</p>` : `<pre>${esc(j.lines.join('\n') || '(칸 표기를 못 찾음)')}</pre>`}
      ${j.errors?.length && !j.error ? `<p class="bad">${j.errors.map(esc).join('<br>')}</p>` : ''}
      ${j.text ? `<details><summary>모델 답 원문</summary><pre>${esc(j.text)}</pre></details>` : ''}
    </div>`;
  });
  html += '</div>';
  if (jobs[0]?.prompt) html += `<details><summary>보낸 프롬프트</summary><pre>${esc(jobs[0].prompt)}</pre></details>`;
  box.innerHTML = html;
  for (const btn of box.querySelectorAll('[data-use]')) btn.addEventListener('click', () => useAnswer(jobs[btn.dataset.use]));

  // 가장 많이 나온 답을 바로 고치기 칸에
  if (ok.length) {
    const counts = {};
    for (const j of ok) counts[j.lines.join('\n')] = (counts[j.lines.join('\n')] || 0) + 1;
    const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
    useAnswer(ok.find((j) => j.lines.join('\n') === best), false);
  }
}

function useAnswer(job, scroll = true) {
  modelAnswer = job.lines.slice();
  $('janggu').value = job.lines.join('\n');
  if (!$('file-id').value) $('file-id').value = suggestId();
  update();
  if (scroll) $('step-edit').scrollIntoView({ behavior: 'smooth' });
}

// 파일 이름 추천 (영어): 채굿 + 두마치 → chae-dumachi
const ROMAN = {
  채굿: 'chae', 내는굿: 'naeneun', 영산굿: 'yeongsan', 풍류굿: 'pungryu',
  두마치: 'dumachi', 느린갠지갱: 'neurin-gaenjigaeng', 갠지갱: 'gaenjigaeng', 휘모리: 'hwimori',
  가진영산: 'gajin', 영산: 'yeongsan', 기본: 'basic', 변주: 'var', 채: 'chae',
};
function roman(text) {
  let s = text.trim();
  for (const k of Object.keys(ROMAN).sort((a, b) => b.length - a.length)) s = s.split(k).join(` ${ROMAN[k]} `);
  return s.replace(/(\d)\s+chae/g, '$1chae').replace(/[^a-z0-9]+/gi, '-').toLowerCase().replace(/^-+|-+$/g, '');
}
function suggestId() {
  return [roman($('gut').value), roman($('section').value)].filter(Boolean).join('-').replace(/^(\w+)-\1-/, '$1-');
}

// ---------- 4. 칸 그리드 (누르면 바뀜) ----------
const CYCLE = ['0', '덩', '쿵', '따', '(쿵)', '(덩)', '더궁', '[더더]'];
const CELL_CLASS = { both: 'c-both', left: 'c-left', right: 'c-right', cross: 'c-cross', crossboth: 'c-crossboth' };

function drawGrid() {
  const { sub } = structure();
  const grid = $('grid');
  grid.innerHTML = '';
  $('janggu').value.split('\n').forEach((line, li) => {
    if (!line.trim()) return;
    const row = document.createElement('div');
    row.className = 'kan-row';
    row.innerHTML = `<span class="kan-no">${li + 1}</span>`;
    line.trim().split(/\s+/).forEach((beatStr, bi) => {
      const beat = document.createElement('div');
      beat.className = 'kan-beat';
      const { tokens, error } = tokenizeBeat(beatStr);
      if (error || (sub && tokens.length !== sub)) {
        beat.classList.add('bad-beat');
        beat.textContent = beatStr;
        beat.title = error || `칸이 ${tokens.length}개`;
        row.append(beat);
        return;
      }
      const events = beatEvents(tokens);
      tokens.forEach((tok, si) => {
        const cell = document.createElement('button');
        cell.type = 'button';
        const ev = events[si];
        const graceTail = si > 0 && events[si - 1]?.grace && !events[si - 1].split; // 더궁의 궁 칸
        cell.className = 'kan ' + (ev ? CELL_CLASS[ev.lane] : graceTail ? 'c-grace' : 'c-rest');
        cell.textContent = ev?.split ? '더더' : ev?.grace ? '더' : graceTail ? '궁' : ev ? tok.replace(/[()]/g, '') : '';
        if (ev?.lane === 'cross') cell.classList.add('cross');
        cell.addEventListener('click', () => cycleCell(li, bi, si));
        beat.append(cell);
      });
      row.append(beat);
    });
    grid.append(row);
  });
}

function cycleCell(li, bi, si) {
  const lines = $('janggu').value.split('\n');
  const beats = lines[li].trim().split(/\s+/);
  const { tokens } = tokenizeBeat(beats[bi]);
  const isGrace = tokens[si] === '더' && ['궁', '쿵', '구'].includes(tokens[si + 1]);
  let cur = isGrace ? '더궁' : tokens[si];
  if (['더'].includes(cur)) cur = '덩';
  if (['궁', '구'].includes(cur)) cur = '쿵';
  if (cur === '다') cur = '따';
  if (cur === '(더)') cur = '(덩)';
  else if (cur.startsWith('[')) cur = '[더더]';
  else if (/^\(/.test(cur) && cur !== '(덩)') cur = '(쿵)';
  let next = CYCLE[(CYCLE.indexOf(cur) + 1) % CYCLE.length];
  if (next === '더궁' && si + 1 >= tokens.length) next = '[더더]'; // 더궁은 두 칸이 필요
  if (isGrace) tokens[si + 1] = '0';
  if (next === '더궁') { tokens[si] = '더'; tokens[si + 1] = '궁'; } else tokens[si] = next;
  beats[bi] = tokens.join('');
  lines[li] = beats.join(' ');
  $('janggu').value = lines.join('\n');
  update();
}

// ---------- 5·6. 검사 + JSON ----------
let current = null; // { json, gakbo, errors }

function update() {
  drawGrid();
  const s = structure();
  const janggu = textLines('janggu');
  const title = $('section').value.trim() || '이름 없는 가락';
  const { json, errors } = toGarakJson({
    title, gut: $('gut').value.trim(), ...s,
    janggu, soe: textLines('soe'), jing: textLines('jing'),
    source: $('file-id').value ? `data/gakbo/${$('file-id').value}.txt` : '',
  });
  if (!janggu.length) errors.unshift('장구 칸 표기가 비어 있어요');
  current = {
    json, errors,
    gakbo: toGakboFile({ title, gut: $('gut').value.trim(), ...s, janggu, soe: textLines('soe'), jing: textLines('jing'), note: '변환 도구로 만듦, 사람이 확인' }),
  };

  // 검사 결과
  let html;
  if (errors.length) {
    html = `<p class="bad">✗ 고칠 곳 ${errors.length}개</p><ul class="errors">${errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>`;
  } else {
    const n = json.tracks.janggu;
    const count = (f) => n.filter(f).length;
    html = `<p class="good">✓ 통과: ${janggu.length}줄 × ${s.beats}박 × ${s.sub}칸 = ${json.length}박</p>
      <p>장구 노트 ${n.length}개 (덩 ${count((x) => x.lane === 'both' && !x.grace)} · 더궁 ${count((x) => x.grace && x.grace.lane !== 'any')} · 더더 ${count((x) => x.grace?.lane === 'any')} · 쿵 ${count((x) => x.lane === 'left')} · 따 ${count((x) => x.lane === 'right')} · 넘겨치기 ${count((x) => x.lane === 'cross')} · (덩) ${count((x) => x.lane === 'crossboth')}),
      쇠 ${json.tracks.kkwaenggwari.length}개${json.tracks.jing.length ? `, 징 ${json.tracks.jing.length}개 (게임에서는 안 냄)` : ''}</p>`;
  }
  // 사람이 고친 박 수 (모델 답과 비교)
  if (modelAnswer) {
    const final = parseLines(janggu, s).lines.map((l) => l.canon);
    const table = diffByBeat([{ label: '모델', lines: modelAnswer }, { label: '최종', lines: final }]);
    const total = table.reduce((t, r) => t + r.differs.length, 0);
    const changed = table.reduce((t, r) => t + r.differs.filter(Boolean).length, 0);
    html += `<p>모델 답에서 사람이 고친 박: <b>${changed}</b> / ${total}${changed === 0 ? ' (모델 답 그대로)' : ''}</p>`;
  }
  $('check').innerHTML = html;
  $('json').textContent = errors.length ? '(검사를 통과하면 여기에 JSON 이 나와요)' : formatGarakJson(json);
  $('play-btn').disabled = $('save-btn').disabled = errors.length > 0;
}

for (const id of ['janggu', 'soe', 'jing', 'beats', 'sub', 'section', 'gut', 'file-id']) $(id).addEventListener('input', update);

// ---------- 7. 플레이·저장 ----------
$('play-btn').addEventListener('click', () => {
  if (!current || current.errors.length) return;
  localStorage.setItem(PREVIEW_KEY, JSON.stringify({ garak: current.json, repeat: Number($('repeat').value) || 1 }));
  window.open('/index.html?preview=1', '_blank');
});

$('save-btn').addEventListener('click', async () => {
  if (!current || current.errors.length) return;
  const id = $('file-id').value.trim();
  const out = $('save-status');
  try {
    let r = await api('POST', '/api/save', { id, gakbo: current.gakbo });
    if (r.exists) {
      if (!confirm(`${id} 은(는) 이미 있어요. 덮어쓸까요?`)) return;
      r = await api('POST', '/api/save', { id, gakbo: current.gakbo, overwrite: true });
    }
    const course = await fetch('/data/course.json').then((x) => x.json()).catch(() => null);
    const using = course ? course.units.flatMap((u) => u.lessons.filter((l) => (l.parts || []).some((p) => p.garak === id)).map((l) => `${u.title} ${l.title}`)) : [];
    out.innerHTML = `<span class="good">저장했어요: ${r.saved.join(', ')}</span><br>`
      + (using.length ? `지도 레슨에 바로 들어가요: ${using.map(esc).join(', ')}` : `data/course.json 레슨에 "${esc(id)}" 를 넣으면 지도에 들어가요.`)
      + '<br>GitHub 에 올려야 폰(GitHub Pages)에서도 보여요.';
  } catch (err) {
    out.innerHTML = `<span class="bad">${esc(err.message).replace(/\n/g, '<br>')}</span>`;
  }
});

loadModels();
loadSavedList();
update();
