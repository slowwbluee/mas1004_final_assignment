# 풍물 리듬 게임
기말 프로젝트. 풍물 동아리 새내기가 장단을 익히는 리듬 게임.
폰 브라우저에서 돌아가는 웹앱 (HTML/CSS/JavaScript, 프레임워크 없음).
서강풍연(필봉 방식) 가락 기준.

## 화면
- 가로 1줄: 노트가 오른쪽에서 왼쪽 판정선으로 흘러옴
- 화면 아래 왼쪽/오른쪽에 큰 터치 영역 2개
- 판정: Perfect / Good / Miss

## 악기
- 북 (입문): 왼쪽·오른쪽 아무 데나 터치. 노트 한 가지 모양
- 장구 (본편): 왼쪽 = 궁편(쿵), 오른쪽 = 열편(덕), 양쪽 동시 = 덩
  - 노트 색으로 궁편/열편 구분, 덩은 큰 노트
  - 궁채 넘겨치기: 왼손(궁채)으로 열편을 치는 주법. 터치는 왼쪽, 소리는 열편 소리
    - 노트는 궁편 색 마름모 + 오른쪽 화살표(→)
- 쇠, 징은 자동 반주. 플레이하지 않는 악기(북 또는 장구)도 자동 반주

## 스테이지
- 가락마다: 북 스테이지 → 장구 스테이지
- guide 단계:
  - full: 노트 + 노트 아래 구음 글자
  - notes: 노트만
  - fade: 판정선 근처에서 노트가 흐려짐
  - none: 노트 안 보임, 가락 이름과 반주만. 판정은 그대로 함
- 북은 full, notes만 / 장구는 4단계 전부
- 가락 하나의 장구 4단계를 깨면 다음 가락이 열림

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
- gueum: 노트 아래에 보여 줄 글자. 구음 그대로 씀 (예: 더궁의 "더"는 lane both, 글자 "더")

### 구음 칸 표기
- 한 박 = 3칸, 0은 쉬는 칸, 박 사이는 띄어 씀. 괄호 친 (쿵)은 넘겨치기
- 예: `덩00 덩00 (쿵)0따 (쿵)00`
- "더궁0" = 칸 0에 덩(both, 글자 "더"), 칸 1에 궁(left)

## 기술 규칙
- 박자 계산은 Web Audio의 currentTime 기준 (setTimeout으로 타이밍 맞추지 말 것)
- 소리 파일은 sounds/ 폴더 (gung.wav, yeol.wav, deong.wav). 없으면 임시 비프음 사용
- 판정 창: Perfect ±50ms, Good ±120ms. 덩은 양쪽 터치가 80ms 안에 들어와야 함 (js/judge.js)
- JSON을 fetch로 읽으므로 파일을 바로 열지 말고 서버로 열 것 (로컬 서버 또는 GitHub Pages)
- PC 시험용 키: D·F = 왼쪽, J·K = 오른쪽
- 나중 단계: LLM이 구음 텍스트를 위 JSON으로 변환 (API 키는 프론트 코드에 넣지 않음)

## 파일 구조
- index.html, css/style.css
- js/main.js (흐름), audio.js (시계·소리), chart.js (JSON → 초), input.js (터치·키),
  judge.js (판정·점수·콤보), render.js (canvas 그리기)
- data/ (가락 JSON), sounds/ (소리 파일)
