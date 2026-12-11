// 칸 표기 읽기·검사·비교 (LLM 없이 코드로 하는 부분)
//
// 칸 표기: 한 줄 = 박들을 띄어쓰기로 구분, 한 박 = 소박 수만큼의 칸 글자
//   예) 덩0따 (쿵)따0 더궁0
// 칸 글자: 덩·더 = 양쪽, 쿵·궁·구 = 왼쪽, 따·다 = 오른쪽, (쿵) = 넘겨치기, 0 = 쉼
//          (덩) = 궁채를 열편으로 넘긴 채 열채와 같이 침 (두 채 다 열편. 게임에서는 오른쪽 터치 하나)
//          [더더] = 한 칸을 반으로 나눠 덩 두 번 (칸 하나로 셈). 게임에서는 덩 + 꾸밈음(아무 쪽)
//          기 = 노트로 안 넣음 (쉼). 같은 박에서 더 바로 뒤 궁 = 더궁 (덩 + 꾸밈음 궁)

const TOKEN = /\[(?:덩|더)(?:덩|더)\]|\((?:쿵|궁|구)\)|\((?:덩|더)\)|덩|더|쿵|궁|구|따|다|기|덕|0/gy;

// 한 박 문자열 → 칸 글자 목록. 모르는 글자가 있으면 error
export function tokenizeBeat(beat) {
  const tokens = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < beat.length) {
    const start = TOKEN.lastIndex;
    const m = TOKEN.exec(beat);
    if (!m) return { tokens, error: `모르는 글자 "${beat.slice(start)}"${beat[start] === '[' ? ' (한 칸 두 번은 [더더]만 됨)' : ''}` };
    tokens.push(m[0]);
  }
  return { tokens };
}

// 칸 글자 하나 → 소리 종류
function laneOf(tok) {
  if (tok.startsWith('[')) return 'both'; // [더더]
  if (tok === '(덩)' || tok === '(더)') return 'crossboth';
  if (tok.startsWith('(')) return 'cross';
  if (tok === '덩' || tok === '더') return 'both';
  if (tok === '쿵' || tok === '궁' || tok === '구') return 'left';
  if (tok === '따' || tok === '다' || tok === '덕') return 'right';
  return null; // 0, 기
}

// 한 박의 칸 글자 → 칸별 의미 [{ lane, grace? } | null]
// "더" 바로 다음 칸의 궁/쿵/구 는 꾸밈음으로 합치고, 그 칸은 비움
export function beatEvents(tokens) {
  const ev = tokens.map((t) => {
    const lane = laneOf(t);
    if (t.startsWith('[')) return { lane: 'both', grace: 'any', split: true }; // [더더]: 덩 + 꾸밈음 덩
    return lane ? { lane } : null;
  });
  for (let i = 0; i < tokens.length - 1; i++) {
    if (tokens[i] === '더' && ['궁', '쿵', '구'].includes(tokens[i + 1])) {
      ev[i] = { lane: 'both', grace: 'left' };
      ev[i + 1] = null;
    }
  }
  return ev;
}

// 칸별 의미 → 표준 칸 표기 (모델마다 다른 글자를 같은 모양으로)
export function canonicalBeat(events) {
  let s = '';
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    if (!e) { s += '0'; continue; }
    if (e.split) { s += '[더더]'; continue; } // 한 칸 두 번
    if (e.grace) { s += '더궁'; i++; continue; } // 더궁은 두 칸을 씀 (두 번째 칸은 쉼)
    s += { both: '덩', left: '쿵', right: '따', cross: '(쿵)', crossboth: '(덩)' }[e.lane];
  }
  return s;
}

// 여러 줄 칸 표기 검사. structure: { beats, sub } (가락마다 따로)
// 돌려줌: { lines: [{ raw, beats: [{ raw, tokens, events, canon, error }] , error }], errors: [] }
export function parseLines(lines, structure) {
  const errors = [];
  const out = lines.map((raw, li) => {
    const beatStrs = raw.trim().split(/\s+/).filter(Boolean);
    const line = { raw, beats: [], error: null };
    if (structure.beats && beatStrs.length !== structure.beats) {
      line.error = `${li + 1}번째 줄: 박이 ${beatStrs.length}개 (있어야 할 수: ${structure.beats})`;
      errors.push(line.error);
    }
    beatStrs.forEach((b, bi) => {
      const { tokens, error } = tokenizeBeat(b);
      const beat = { raw: b, tokens, error: error || null };
      if (!error && structure.sub && tokens.length !== structure.sub) {
        beat.error = `칸이 ${tokens.length}개 (있어야 할 수: ${structure.sub})`;
      }
      if (beat.error) errors.push(`${li + 1}번째 줄 ${bi + 1}박 "${b}": ${beat.error}`);
      beat.events = beat.error ? null : beatEvents(tokens);
      beat.canon = beat.events ? canonicalBeat(beat.events) : b;
      line.beats.push(beat);
    });
    line.canon = line.beats.map((b) => b.canon).join(' ');
    return line;
  });
  return { lines: out, errors };
}

// LLM 답에서 칸 표기 줄만 골라내기 (설명·기호·코드블록 무시)
export function extractLines(text) {
  const body = (text.match(/```[a-z]*\n([\s\S]*?)```/) || [null, text])[1];
  return body
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\s>*\-•]*(?:[0-9]+[.)]\s*|[A-Z]\s*[:：]\s*|장구\s*[:：]?\s*)?/, '').replace(/\*\*/g, '').trim())
    .filter((l) => l && /^[덩더쿵궁구따다기덕0()\[\]\s]+$/.test(l) && /[덩더쿵궁구따다]/.test(l));
}

// 여러 결과(같은 줄 수)를 박 단위로 비교: 박마다 서로 다른지 표시
// results: [{ label, lines: [canonLine] }]
export function diffByBeat(results) {
  const rows = Math.max(...results.map((r) => r.lines.length));
  const table = [];
  for (let li = 0; li < rows; li++) {
    const perResult = results.map((r) => (r.lines[li] || '').split(' '));
    const beats = Math.max(...perResult.map((b) => b.length));
    const differs = [];
    for (let bi = 0; bi < beats; bi++) {
      const vals = new Set(perResult.map((b) => b[bi] || '∅'));
      differs.push(vals.size > 1);
    }
    table.push({ row: li + 1, differs, values: perResult });
  }
  return table;
}

// 칸 표기 파일 (data/gakbo/*.txt) 읽기 → { 가락, 굿, 박, 소박, 장구: [줄], 쇠: [줄] }
export function parseGakboFile(text) {
  const info = { lines: {} };
  let section = null;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*/, '').trimEnd();
    if (!line.trim()) continue;
    const kv = line.match(/^(\S+)\s*:\s*(.*)$/);
    if (kv && !/^\s/.test(line)) {
      const [, k, v] = kv;
      if (v === '') { section = k; info.lines[k] = []; } else { info[k] = /^\d+$/.test(v) ? Number(v) : v; section = null; }
    } else if (section) {
      info.lines[section].push(line.trim().replace(/^[A-Z]\s*:\s*/, ''));
    }
  }
  return info;
}

// ---- 칸 표기 → 게임 JSON ----

// [갠갠] = 한 칸에 두 번 (반 칸 간격)
// 쇠 가락보 글자: 갠·갱·개·깽·깨 = 치는 소리, 지·듭·드리 = 막는 소리(지), 땁·갯·딱 = 지를 조금 크게, 읏·0 = 쉼
// ("드리"는 두 글자지만 칸 하나)
const SOE_TOKEN = /\[(?:갠|갱|깽|개|깨)(?:갠|갱|깽|개|깨)\]|드리|갠|갱|깽|개|깨|지|듭|땁|갯|딱|읏|0/gy;
const SOE_SOUND = { 갠: 'kkwaeng', 갱: 'kkwaeng', 깽: 'kkwaeng', 개: 'kkwaeng', 깨: 'kkwaeng', 지: 'ji', 듭: 'ji', 드리: 'ji', 땁: 'ddap', 갯: 'ddap', 딱: 'ddap' };

// 쇠 칸 표기 검사: 갠·갱 = 열어 치는 소리(kkwaeng), 지 = 막는 소리(ji), 땁 = 지를 조금 크게(ddap), 0·읏 = 쉼
export function parseSoeLines(lines, structure) {
  const errors = [];
  const events = [];
  lines.forEach((raw, li) => {
    const beatStrs = raw.trim().split(/\s+/).filter(Boolean);
    if (structure.beats && beatStrs.length !== structure.beats) errors.push(`쇠 ${li + 1}번째 줄: 박이 ${beatStrs.length}개 (있어야 할 수: ${structure.beats})`);
    beatStrs.forEach((b, bi) => {
      const toks = [];
      SOE_TOKEN.lastIndex = 0;
      while (SOE_TOKEN.lastIndex < b.length) {
        const start = SOE_TOKEN.lastIndex;
        const m = SOE_TOKEN.exec(b);
        if (!m) { errors.push(`쇠 ${li + 1}번째 줄 ${bi + 1}박 "${b}": 모르는 글자 "${b.slice(start)}"`); return; }
        toks.push(m[0]);
      }
      if (structure.sub && toks.length !== structure.sub) { errors.push(`쇠 ${li + 1}번째 줄 ${bi + 1}박 "${b}": 칸이 ${toks.length}개 (있어야 할 수: ${structure.sub})`); return; }
      toks.forEach((t, si) => {
        if (t.startsWith('[')) {
          events.push({ line: li, beat: bi, slot: si, sound: 'kkwaeng', gueum: t.slice(1, 3) });
          events.push({ line: li, beat: bi, slot: si + 0.5, sound: 'kkwaeng', gueum: '' });
        } else if (SOE_SOUND[t]) events.push({ line: li, beat: bi, slot: si, sound: SOE_SOUND[t], gueum: t });
      });
    });
  });
  return { events, errors };
}

const round3 = (x) => Math.round(x * 1000) / 1000;

// 칸 표기 → 게임 JSON (CLAUDE.md "노트 데이터" 형식)
// opts: { title, gut, beats, sub, bpm, janggu: [줄], soe: [줄], jing: [줄] | null }
// 징 줄이 없으면 징 없음. 빠르기는 가락마다 정하지 않고 모두 90
// 돌려줌: { json, errors }
// rests: [{ afterLine, beats }] = 그 줄(1부터)을 친 뒤 노트 없이 쉬는 박 수
export function toGarakJson({ title, gut = '', beats, sub, bpm = 90, janggu = [], soe = [], jing = null, source = '', rests = [] }) {
  const structure = { beats, sub };
  const parsed = parseLines(janggu, structure);
  const errors = [...parsed.errors];
  const restBefore = (li) => rests.filter((r) => r.afterLine <= li).reduce((s, r) => s + r.beats, 0);
  const at = (li, bi, si) => round3(li * beats + restBefore(li) + bi + si / sub);

  const jangguNotes = [];
  parsed.lines.forEach((line, li) => line.beats.forEach((b, bi) => {
    if (!b.events) return;
    b.events.forEach((e, si) => {
      if (!e) return;
      const tok = b.tokens[si];
      const gueum = e.split ? '더더' : e.grace ? tok + b.tokens[si + 1] : tok.replace(/[()]/g, '');
      const note = { beat: at(li, bi, si), lane: e.lane, gueum };
      if (e.grace) note.grace = { lane: e.grace };
      jangguNotes.push(note);
    });
  }));

  const soeParsed = parseSoeLines(soe, structure);
  errors.push(...soeParsed.errors);
  const soeNotes = soeParsed.events.map((e) => ({ beat: at(e.line, e.beat, e.slot), sound: e.sound, gueum: e.gueum }));

  const jingNotes = [];
  if (jing && jing.length) {
    jing.forEach((raw, li) => raw.trim().split(/\s+/).forEach((b, bi) => {
      [...b].forEach((ch, si) => { if (ch === '징') jingNotes.push({ beat: at(li, bi, si) }); });
    }));
  }

  const json = {
    title,
    gut,
    bpm,
    beatsPerBar: beats,
    subdivision: sub,
    length: round3(janggu.length * beats + restBefore(janggu.length)),
    ...(rests.length ? { rests: rests.map((r) => ({ beat: round3(r.afterLine * beats + restBefore(r.afterLine - 1)), beats: round3(r.beats) })) } : {}),
    source,
    tracks: { janggu: jangguNotes, buk: [], kkwaenggwari: soeNotes, jing: jingNotes },
  };
  return { json, errors };
}

// 칸 표기 파일 내용 → 게임 JSON
// "쉼: 1줄 뒤 2박" (여러 개면 쉼표로) → [{ afterLine: 1, beats: 2 }]
function parseRests(v, errors, sub = 3) {
  if (!v) return [];
  return String(v).split(',').map((s) => {
    // "1줄 뒤 2박" 또는 "1줄 뒤 1칸" (칸 = 1/소박 박)
    const m = s.trim().match(/^(\d+)\s*줄\s*뒤\s*(\d+(?:\.\d+)?)\s*(박|칸)$/);
    if (!m) { errors.push(`쉼 "${s.trim()}" 을 읽지 못함 (예: 1줄 뒤 2박, 1줄 뒤 1칸)`); return null; }
    return { afterLine: Number(m[1]), beats: m[3] === '칸' ? Number(m[2]) / sub : Number(m[2]) };
  }).filter(Boolean);
}

export function gakboFileToJson(text, source = '') {
  const info = parseGakboFile(text);
  const errors0 = [];
  const out = toGarakJson({
    title: info['가락'] || '',
    gut: info['굿'] || '',
    beats: info['박'],
    sub: info['소박'],
    janggu: info.lines['장구'] || [],
    soe: info.lines['쇠'] || [],
    jing: info.lines['징'] || null,
    source,
    rests: parseRests(info['쉼'], errors0, Number(info['소박']) || 3),
  });
  out.errors.push(...errors0);
  // "상태: 후보" = 사람이 확인하기 전 (모델이 읽은 것). 게임에서 "후보" 표시
  if (info['상태'] === '후보') out.json = { ...out.json, candidate: true };
  // "쇠상태: 후보" = 장구는 확인했지만 쇠 줄은 아직. 게임에서 ★★★ 잠금
  if (info['쇠상태'] === '후보') out.json = { ...out.json, soeCandidate: true };
  return out;
}

// 게임 JSON 쪽 정보 → 칸 표기 파일 내용
export function toGakboFile({ title, gut, beats, sub, janggu, soe = [], jing = [], note = '' }) {
  return [
    `# 칸 표기: ${gut ? gut + ' ' : ''}"${title}"${note ? ' — ' + note : ''}`,
    `가락: ${title}`,
    ...(gut ? [`굿: ${gut}`] : []),
    `박: ${beats}`,
    `소박: ${sub}`,
    '장구:',
    ...janggu.map((l) => '  ' + l.trim()),
    '쇠:',
    ...soe.filter((l) => l.trim()).map((l) => '  ' + l.trim()),
    ...(jing.filter((l) => l.trim()).length ? ['징:', ...jing.filter((l) => l.trim()).map((l) => '  ' + l.trim())] : []),
    '',
  ].join('\n');
}

// 게임 JSON 을 사람이 읽기 좋게: 노트 하나 = 한 줄
export function formatGarakJson(json) {
  const { tracks, ...head } = json;
  const lines = JSON.stringify(head, null, 2).slice(0, -2).split('\n');
  const tr = Object.entries(tracks).map(([k, arr]) => arr.length
    ? `    "${k}": [\n${arr.map((n) => '      ' + JSON.stringify(n).replace(/,"/g, ', "').replace(/":/g, '": ')).join(',\n')}\n    ]`
    : `    "${k}": []`);
  return `${lines.join('\n')},\n  "tracks": {\n${tr.join(',\n')}\n  }\n}\n`;
}

// LLM 답에서 쇠 칸 표기 줄만 (0 만 있는 줄도 받음)
export function extractSoeLines(text) {
  const body = (text.match(/```[a-z]*\n([\s\S]*?)```/) || [null, text])[1];
  return body
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\s>*\-•]*(?:[0-9]+[.)]\s*|쇠\s*[:：]?\s*)?/, '').replace(/\*\*/g, '').trim())
    .filter((l) => l && /^[갠갱깽개깨지듭드리땁갯딱읏0\[\]\s]+$/.test(l) && /\s/.test(l));
}
