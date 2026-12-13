# 풍덩 (Pungdeong)

**풍물에 빠져보자.**

풍물 동아리 새내기가 장구 장단을 익히는 리듬 게임입니다. 폰 브라우저에서 바로 쳐 볼 수 있습니다.
이름은 풍물의 "풍"과 장구 첫 소리 "덩"을 합친 것이고, 풍물에 풍덩 뛰어든다는 뜻도 담았습니다.
가락은 서강풍연(필봉 방식) 가락보를 따릅니다.

▶ 플레이: https://slowwbluee.github.io/mas1004_final_assignment/

## 어떻게 하나요
- 지도 길을 따라 레슨을 하나씩 깹니다: 기초 → 내는굿 → 풍류굿 → 채굿 → 영산굿.
- 노트가 오른쪽에서 왼쪽 판정선으로 흘러옵니다. 화면 아래 왼쪽(궁편, 쿵)과 오른쪽(열편, 따)을 터치하고, 양쪽을 같이 누르면 덩입니다.
- 레슨마다 별 세 단계가 있습니다. ★ 노트 + 구음 → ★★ 노트만 → ★★★ 쇠 소리 듣고 치기.
- 사람과 폰마다 지연이 달라서, 설정(⚙)의 "타이밍 맞추기"로 박자를 보정할 수 있습니다.
- PC에서는 D·F 키가 왼쪽, J·K 키가 오른쪽입니다.

## 직접 실행
데이터(JSON)를 fetch로 읽기 때문에 파일을 바로 열지 말고 서버로 여세요.

```bash
node tools/serve.mjs
```

브라우저에서 http://localhost:8000/ 을 엽니다. 가락보 변환 도구는 http://localhost:8000/tools/converter/ 에 있습니다.

## 만든 방법
- HTML/CSS/JavaScript, 프레임워크 없음. 박자는 Web Audio 시계 기준.
- 가락: 동아리 손글씨 가락보 사진을 LLM이 칸 표기로 읽고, 사람이 확인한 정답지를 게임 데이터로 바꿉니다 (`data/gakbo/` → `data/garak/`).
- 빠르기: 구음 녹음으로 실제 연주 빠르기를 쟀습니다.
- 자료: 모델 비교·빠르기 측정은 [docs/model-comparison/](docs/model-comparison/), 써 보고 바꾼 기록은 [docs/changelog.md](docs/changelog.md).
- 글꼴: Song Myung, Gowun Dodum (Google Fonts, OFL).
