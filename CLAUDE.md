# 풍물 리듬 게임
기말 프로젝트. 풍물 동아리 새내기가 장단을 익히는 리듬 게임.
폰 브라우저에서 돌아가는 웹앱 (HTML/CSS/JavaScript, 프레임워크 없음).
서강풍연(필봉 방식) 가락 기준.

## 화면 흐름
- 지도(듀오링고 식 길) → 레슨 카드(아래에서 올라옴) → 플레이 → 결과 → 지도. 설정은 지도 오른쪽 위 ⚙ (js/main.js, js/map.js)
- 지도: 단원 현판 + 지그재그 점선 길 위의 레슨 동그라미. 앞 레슨을 깨야(★ 1개 이상) 다음이 열림
  - 깨기 전 레슨은 이름 대신 風 (바람 풍). 깬 다음에야 이름(course.json short 또는 title)과 별이 보임
  - 지금 할 레슨에 "시작!" 말풍선, 후보 가락보면 "후보" 꼬리표, 준비 중이면 흐린 색 + 누르면 알림
  - ?unlock=1 = 시험용으로 모두 열기
- 레슨 카드: 구음 미리보기(앞 8박), 속도, 별 단계. 기초 레슨은 장구 그림 + 치는 법 + 소리 듣기·치는 모습 + 따라 치기 8번
- 별 단계 (js/course.js LEVELS): ★ 가락보 보며(노트 + 구음) / ★★ 노트만 / ★★★ 쇠 소리만 듣고 (노트 안 보임, 판정은 그대로)
  - 앞 별을 깨야 다음 별. 통과 = 정확도 80% 이상 (Perfect 1, Good 0.5)
  - ★★★ 은 레슨의 모든 가락에 쇠 줄이 있어야 열림. 없으면 "쇠 가락 준비 중" (쇠 가락보는 사용자가 보내 줄 예정)
  - ★★★ 은 시작 전 박을 낮은 소리로 세어 줌. Miss 표시에 노트 글자 안 보임
- 진행 상황: localStorage pungmul.progress = { 레슨id: { stars, best: { 단계: 정확도 } } }. 설정에서 "처음부터"
- 플레이 화면: 위에 지금 가락 이름 크게 + "2 / 4". ★★ 에서는 가락 이름을 조금 작게. 진행 막대, 콤보
- 결과: 통과/별, 정확도, Perfect·Good·Miss, 타이밍 통계. 다음 = 다음 별 단계, 없으면 다음 레슨
- 북 모드는 일단 뺌. 어르기(시작 전 장단)는 안 넣음. 앱 이름은 나중에 정함 (지금 "풍물 리듬 게임")

## 디자인 (한국 전통 느낌)
- 바탕 한지 아이보리(#f4ecda), 버튼·길·노트 테두리는 갈색 계열. 검은 바탕 쓰지 않음
- 제목 글꼴 Song Myung(송명, 붓 느낌 명조), 본문 Gowun Dodum (Google Fonts, OFL). 안 되면 기본 글꼴
- 노트 색: 궁편 쪽빛 #2f5b8c, 열편 주홍 #b3412f, 덩 자주 #6e3b63, 판정선·별 황토 #c08a2e (css 변수와 render.js COLORS 같이 고칠 것)
- 문양은 은은하게만: 창살 격자 띠, 현판 모서리 구름무늬. 시안: docs/design/mockup.html

## 플레이
- 가로 1줄: 노트가 오른쪽에서 왼쪽 판정선으로 흘러옴
- 화면 아래 왼쪽/오른쪽에 큰 터치 영역 2개
- 판정: Perfect / Good / Miss
  - Perfect/Good은 판정선 위 큰 글자. Miss는 판정선 바로 왼쪽, 노트 줄 위에 "Miss + 놓친 노트 글자"를 0.6초 표시
  - Miss가 나면 Miss 소리 (안 치고 지나감, 덩 한쪽만, 덩 간격 초과). 노트 없는 곳 터치·꾸밈음 빠짐은 Miss 소리 없음
  - Miss 소리 후보: 삐-빅 / 불협화음 / 퍽. 설정에서 누르면 미리 듣고 선택 (js/audio.js MISS_SOUNDS). 선택은 기억함
- 타이밍 맞추기 (사람·폰마다 지연이 달라서): 설정 버튼 → 플레이 화면 노트 줄 자리에 박자 동그라미 (js/calibrate.js)
  - 90 BPM "딱" 소리 + 동그라미 반짝임. 준비 박 4번(낮은 소리) 뒤 아래 패드 아무 쪽이나 10번 (최대 16박 안에서)
  - 터치는 게임과 같은 입력 처리(지연 보정 최대 40ms)를 거친 시각으로, 가장 가까운 박과의 오차를 잼. 한 박에 한 번만
  - 평균·표준편차 → 평균에서 표준편차 2배 넘게 벗어난 값은 빼고 다시 계산 (js/stats.js)
  - 표준편차 40ms 초과 또는 쓴 터치 7개 미만 → "박자가 고르지 않아요, 다시 해 볼까요?" (저장 안 함, "그래도 저장" 있음)
  - 결과 화면: 평균 오차(±ms, 빠름/늦음), 표준편차, 쓴 터치 수(뺀 개수), 빼기 전 값
  - 저장: localStorage pungmul.offset (ms, ±250 까지). 판정 시각 = 터치 시각 − 지연 보정 − 보정값. 속도와 상관없이 같음
  - 설정에 지금 보정값과 초기화, 디버그 표시 첫 줄에도 보정값
- 게임 결과 화면 (교육용): 그 판에서 맞힌 노트(Miss·꾸밈음 터치 빼고, 덩은 판정에 쓴 쪽)의 오차 평균·표준편차
  - 같은 2배 표준편차 규칙. 표시: "평균 30ms 빠름, 흔들림 ±25ms" (5ms 미만이면 "거의 정확"), 보정값도 같이
- 속도 선택: 레슨 카드에서 느리게(BPM × 0.7) / 보통 / 빠르게(BPM × 4/3, 90 → 120). 선택은 기억함
  - 박 → 초 계산에만 적용 (js/chart.js atSpeed). 판정 범위·덩 간격·꾸밈음 시간(ms)과 노트 흐르는 화면 속도는 그대로

## 악기
- 북: 일단 뺌 (나중에 다시 생각)
- 장구 (본편): 왼쪽 = 궁편(쿵), 오른쪽 = 열편(덕), 양쪽 동시 = 덩
  - 노트 색으로 궁편/열편 구분, 덩은 큰 노트
  - 궁채 넘겨치기: 왼손(궁채)이 열편 쪽으로 넘어가서 치는 주법. 터치는 오른쪽(열편 영역), 소리는 열편 소리
    - 노트는 열편 색(빨강) 마름모 + 오른쪽 화살표(→). 마름모 = "궁채를 넘겨서 쳐라"
    - 소리: 궁 소리(gung.wav)를 작게 (js/audio.js ALIASES.cross, 0.55배)
  - 꾸밈음: 어떤 소리 바로 뒤에 거의 붙여 치는 소리 (예: 더궁 = 덩 + 바로 붙는 궁)
    - 따로 칸을 차지하지 않고, 원래 노트에 붙음 (JSON의 grace)
    - 판정: 원래 노트를 성공한 뒤, 그 마지막 터치부터 200ms 안에 꾸밈음 쪽을 한 번 더 치면 성공
      - 꾸밈음 성공: 원래 노트 판정 그대로 / 빠뜨림: 한 단계 낮춤 (Perfect → Good, Good → Good)
      - 원래 노트가 Miss면 Miss
      - 기다리는 동안 그쪽 터치는 다른 노트보다 꾸밈음에 먼저 매칭 (보정된 시각이 원래 노트와 같아도 인정)
      - 판정 글자·점수는 꾸밈음 결과가 나온 뒤(최대 200ms 뒤)에 표시
    - 소리: 원래 노트 소리 + 꾸밈음 쪽 소리
    - 노트 모양: 원래 노트 오른쪽에 일반 노트 크기의 동그라미(꾸밈음 쪽 색)를 겹쳐, 원래 노트 위에 그림.
      중심은 원래 노트 반지름의 0.85배 오른쪽 (화면상 약 0.08초 뒤). 원래 노트를 치면 꼬리만 남음
      - 오른쪽 = 시간상 뒤 (노트가 오른쪽→왼쪽으로 흐르므로). 왼쪽에 두면 순서가 거꾸로 읽힘
      - 꼬리를 더 떨어뜨리면 화면상 늦게 치라는 뜻으로 보여 박자가 늘어짐
- 쇠, 징은 자동 반주
  - 지금 반주는 쇠만 (장구 + 쇠). 쇠: 녹음 소리 (갠 = kkwaeng.wav, 지 = ji.wav)
  - 크기 (js/audio.js VOLUME): 장구 1.4, 쇠 0.35 (쇠는 작게, 장구는 크게). 전체에 컴프레서를 걸어 깨짐 방지
  - 기초 레슨은 박마다 쇠 "지"로 박자만 짚어 줌
  - 징은 반주에서 뺌 (js/chart.js PLAY_JING = false). 합성 코드는 audio.js 에 남겨 둠
  - 반주는 Web Audio 시계에 0.3초 앞서 예약 (js/main.js scheduleAccomp)
  - 쇠 칸 표기가 없는 가락(4채·7채·두마치, 풍류굿 대부분)은 쇠도 안 나옴

## 레슨 (data/course.json, js/course.js)
- 단원(units) → 레슨(lessons) 순서대로 길에 놓임. 레슨 parts: garak(data/garak 파일 이름), repeat, label / repeatAll
  - short: 지도 이름(깬 뒤), sub: 카드 설명, big: 단원 끝 "전체" 레슨, locked: 단원 전체 "준비 중"
  - repeat: null = 아직 모르는 횟수 → unknownRepeat(4)번 치고 "횟수 미정" 표시
  - 칸 표기 파일이 없는 레슨은 "준비 중"으로 건너뜀 (잠긴 단원은 파일을 읽지도 않음)
- 기초: 덩 / 쿵 / 따 / 넘겨치기 / 더궁 (type basics, 같은 노트 8번 따라 치기, 별 없이 통과만)
- 내는굿: 휘모리 → 된삼채 → 이음새 → 느린 갠지갱 → 이음새 → 내는굿 전체
- 풍류굿: 이음새 → 느린 풍류 → 반풍류 → 이음새 → 빠른 갠지갱 → 이음새 → 휘모리 → 풍류굿 전체
- 채굿, 영산굿: 잠김 ("준비 중")
  - 채굿 느린갠지갱 = 내는굿 5번 느린 갠지갱, 채굿 휘모리 = 내는굿 휘모리 (같은 파일을 씀)
- 빠르기: 가락마다 정하지 않고 모두 90 (js/chart.js BASE_BPM). 느리게/보통/빠르게만 적용
- 후보 가락보: 정답지가 없는 가락(된삼채, 이음새들, 풍류굿)은 모델이 읽은 것. 칸 표기 파일에 "상태: 후보" → JSON candidate
  - 지도에 "후보" 꼬리표, 카드에 안내. 사용자가 확인하면 "상태: 후보" 줄을 지우고 build-garak
  - 만들기: SOGANG_API_KEY=proxy-injected NODE_USE_ENV_PROXY=1 node tools/read-candidates.mjs (이미 있는 파일은 건너뜀)
  - 결과·메모: docs/model-comparison/candidates.md

## 노트 데이터 (JSON)
```json
{
  "title": "가락 이름",
  "bpm": 90,
  "beatsPerBar": 4,
  "subdivision": 3,
  "tracks": {
    "janggu": [ { "beat": 0, "lane": "both", "gueum": "덩" } ],
    "buk": [], "kkwaenggwari": [], "jing": []
  }
}
```
- lane: "left" | "right" | "both" | "cross" (cross = 궁채 넘겨치기)
- subdivision: 한 박을 몇 개로 쪼개는지 (3소박 장단은 3)
- beat: 박 단위, 0부터. 소박은 소수로 적음 (3소박이면 칸 1 = .333, 칸 2 = .667)
  - 불러올 때 가장 가까운 소박 칸(1/subdivision)에 맞춤
- gueum: 노트 아래에 보여 줄 글자. 구음 그대로 씀
- grace (선택): 꾸밈음. `{ "lane": "left" | "right" | "cross" }`
  - 예: `{ "beat": 8, "lane": "both", "gueum": "더궁", "grace": { "lane": "left" } }`
- length: 가락 한 바퀴 박 수 (끝의 쉬는 칸까지). 반복할 때 이만큼씩 이어 붙임
- kkwaenggwari: `{ "beat": 0, "sound": "kkwaeng" | "ji", "gueum": "갠" }`, jing: `{ "beat": 0 }`
- data/garak/*.json 은 data/gakbo/*.txt(칸 표기)에서 만듦: node tools/build-garak.mjs (손으로 고치지 말 것)

### 구음 칸 표기
- 한 박 = 3칸, 0은 쉬는 칸, 박 사이는 띄어 씀. 괄호 친 (쿵)은 넘겨치기
- 예: `덩00 덩00 (쿵)0따 (쿵)00`
- "더궁0" = 한 박. 칸 0에 더궁 (덩 + 꾸밈음 궁). 칸 1은 쓰지 않음

### 동아리 가락보(손글씨 사진) 읽는 법
- 큰 칸 하나 = 한 박, 그 안의 작은 칸(또는 점선) = 소박. 빈칸은 쉬는 칸
- 박 수·소박 수는 가락마다 다를 수 있음. 고정하지 말고 칸 구조 그대로 읽음
- 검은 글씨 = 장구. 빨간 글씨 = 쇠 가락 (나중에 따로 처리)
- 파란 쿵(궁·구) = 넘겨치기 (cross). 파란 따는 그냥 따 (right)
- 덩 = 더 (양쪽), 쿵 = 궁 = 구 (왼쪽), 따 = 다 (오른쪽), 기덕 = 기따
- "기"(영산굿 등)는 노트로 넣지 않음 (쉬는 칸으로 처리)
- 위아래로 여러 줄 붙은 칸 = 위 줄 → 아래 줄 순서로 이어 침 (블록 전체가 가락 한 바퀴)
- 같은 박 안에서 "더" 바로 뒤 "궁" = 더궁 (덩 + 꾸밈음 궁). 사진에서 작은 칸 두 개에 나뉘어 적혀 있어도 같음
- 메모 반영: "마지막 '따'만 다르다"(✓ 자리), 노란 형광펜 = 바뀌는 부분
- 정답지: data/gakbo/ (naeneun-hwimori, naeneun-neurin-gaenjigaeng, chae-4chae, chae-7chae, chae-dumachi). 사람이 확인한 칸 표기
  - 나머지 data/gakbo/ 파일은 후보 (상태: 후보)
  - 4채·7채·두마치 쇠 줄은 아직 없음 (쇠 가락보를 따로 받을 예정)
  - 형식: 가락:/굿:/박:/소박:/상태:(선택, 후보)/장구:(줄들)/쇠:(줄들)/징:(선택)
  - 쇠 칸 글자: 갠·갱 = 치는 소리, 지·땁 = 막는 소리, 0 = 쉼

## 변환 도구 (만드는 사람용, 게임에는 안 들어감)
- 실행: node tools/serve.mjs → http://localhost:8000/tools/converter/ (게임도 같은 서버 http://localhost:8000/)
  - 클라우드 세션: SOGANG_API_KEY=proxy-injected NODE_USE_ENV_PROXY=1 node tools/serve.mjs
  - 127.0.0.1 에서만 열림. 게임 파일·변환 도구만 내보냄 (.env, .git, photos/ 안 내보냄). 사진은 서버에 저장 안 함
- 화면 단계 (발표 시연용으로 단계마다 결과를 보여 줌):
  1 사진 (또는 저장된 칸 표기 불러오기) → 2 모델에게 읽히기 (한 모델 / 여러 모델 비교, 모델마다 N번)
  → 3 결과 (비교: 줄별로 나란히, 갈린 박 노란색, 모델별 일관성) → 4 고치기 (칸 누르면 0→덩→쿵→따→(쿵)→더궁)
  → 5 코드 검사 (+ 모델 답에서 사람이 고친 박 수) → 6 게임 JSON → 7 바로 플레이(index.html?preview=1) · 저장
- 저장: data/gakbo/<이름>.txt + data/garak/<이름>.json. course.json 레슨 parts 에 그 이름이 있으면 바로 레슨이 됨
- 추천 모델: gpt-6.2-sol (기본), claude-sonnet-5-5 (비교). 근거: docs/model-comparison/
- 명령줄 비교: node tools/compare-models.mjs (--rescore 저장된 결과 + --golden 정답지로 다시 채점)
- 코드: tools/lib/gakbo.mjs (칸 표기 검사·비교·JSON 변환, 브라우저와 같이 씀), llm.mjs (API), prompt.mjs (읽는 법 프롬프트)

## 기술 규칙
- 박자 계산은 Web Audio의 currentTime 기준 (setTimeout으로 타이밍 맞추지 말 것)
- 소리 파일은 sounds/ 폴더 (gung.wav 쿵, yeol.wav 따, deong.wav 덩, kkwaeng.wav 쇠 갠, ji.wav 쇠 지, miss.wav). 없으면 임시 비프음 사용
  - 동아리 녹음(.mov)에서 뽑음: 한 번 친 소리, 앞 공백 자름, 처음 50ms 크기를 맞춤 (-12dBFS, 최고점 -1dBFS 이하)
- 판정 창: Perfect ±50ms, Good ±150ms (새내기용). 덩은 양쪽 터치 간격 120ms 이내, 꾸밈음 200ms (js/judge.js)
- 터치는 판정 창 안의 "가장 이른" 노트에 매칭 (가장 가까운 노트로 하면 (쿵)따에서 뒤 노트를 가로챔)
- 터치 입력은 touchstart + preventDefault (멀티터치, 더블탭 확대 방지). 판정 시각은 이벤트 지연(e.timeStamp)만큼 보정하되 최대 40ms
  - 아이폰 사파리에서 빠른 연속 터치에 지연 127ms가 찍혀 시각을 너무 당긴 일이 있어 상한을 둠
- 디버그 표시: 설정 체크 또는 ?debug=1. 터치마다 쪽·노트(마디-박-칸)·±ms·간격 표시 (js/debug.js)
  - 지연이 40ms를 넘으면 "지연127!", 그 직전에 화면이 멈췄으면 "끊김120"도 표시 (실제 멈춤인지 가리는 용도)
- JSON을 fetch로 읽으므로 파일을 바로 열지 말고 서버로 열 것 (로컬 서버 또는 GitHub Pages)
- PC 시험용 키: D·F = 왼쪽, J·K = 오른쪽
- LLM 변환은 변환 도구(아래)에서만. API 키는 프론트 코드에 넣지 않음 (서버 tools/serve.mjs 에만)
- API 키: 서강대 OpenAI 호환 게이트웨이. 키는 저장소 맨 위 .env 에만 (.gitignore 에 있음, 저장소가 Public이라 절대 커밋 금지)
  - .env.example 참고 (SOGANG_API_KEY, SOGANG_BASE_URL, SOGANG_MODEL). 모델·사진 입력 확인: node tools/check-api.mjs
  - Claude 클라우드 세션: 환경 "mas1004_final_assignment"에 키가 네트워크 비밀로 저장됨 (프록시가 요청에 자동으로 붙임).
    스크립트는 SOGANG_API_KEY=proxy-injected NODE_USE_ENV_PROXY=1 로 실행
  - 사진 읽기 시험 (내는굿 휘모리 정답지와 비교, 1회): gpt-6.2-sol, claude-sonnet-5-5, claude-opus-5-5 정답.
    gemini-3.8-flash 칸 위치 틀림, gemini-4-hydrogen 빈 답

## 파일 구조
- index.html, css/style.css
- js/main.js (화면 흐름·플레이·반주 예약·결과·설정·타이밍 보정 반영), map.js (지도·레슨 카드), course.js (코스·진행 상황·별), calibrate.js (타이밍 맞추기), stats.js (평균·표준편차), audio.js (시계·소리), chart.js (JSON → 초, 레슨 가락 이어 붙이기), input.js (터치·키),
  judge.js (판정·점수·콤보), render.js (canvas 그리기), debug.js (디버그 표시)
- data/course.json (지도: 단원·레슨·순서·반복), data/gakbo/ (칸 표기), data/garak/ (게임 JSON), data/test-garak.json (예전 테스트 가락), sounds/ (소리 파일)
- tools/serve.mjs + tools/converter/ (변환 도구), tools/build-garak.mjs, tools/read-candidates.mjs (후보 읽기), tools/compare-models.mjs, tools/check-api.mjs, tools/lib/
- docs/model-comparison/ (모델 비교 결과, 후보 결과, 발표 자료), docs/design/ (지도·디자인 시안)
