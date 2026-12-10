# 가락보 사진 읽기 — 모델 비교 (발표 자료)

학교 OpenAI 호환 게이트웨이로 손글씨 가락보 사진을 모델에 보내 칸 표기로 받아 비교.
같은 프롬프트(tools/lib/prompt.mjs), 박 4 · 소박 3. 도구: `node tools/compare-models.mjs`

## 1차: 후보 고르기 (내는굿 휘모리, 정답지 data/gakbo/naeneun-hwimori.txt, 1회씩)

| 모델 | 결과 |
|---|---|
| gpt-6.2-sol | ✅ 정답 |
| claude-sonnet-5-5 | ✅ 정답 |
| claude-opus-5-5 | ✅ 정답 |
| gemini-3.8-flash | ❌ 칸 위치 틀림 |
| gemini-4-hydrogen | ❌ 빈 답 |

## 2차: 일관성 (채굿 4채·7채, 두 모델 × 3번)

| 가락 | 모델 | 3번 모두 같음 | 평균 시간 | 두 모델 답 일치 |
|---|---|---|---|---|
| 4채 (3줄) | gpt-6.2-sol | ✅ | 4.7초 | ✅ |
| 4채 (3줄) | claude-sonnet-5-5 | ✅ | 10.4초 | |
| 7채 (4줄) | gpt-6.2-sol | ✅ | 3.2초 | ✅ |
| 7채 (4줄) | claude-sonnet-5-5 | ✅ | 9.3초 | |

- 12번 실행 전부 같은 답, 표기 검사 오류 0
- 정확도: 정답지 확정 후 기입 (사람이 확인)
- 자세한 줄별 결과: [chae-4chae.md](chae-4chae.md), [chae-7chae.md](chae-7chae.md)
