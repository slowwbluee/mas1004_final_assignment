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

## 2차: 정확도·일관성 (채굿 4채·7채, 두 모델 × 3번)

정답지: data/gakbo/chae-4chae.txt, chae-7chae.txt (사람이 사진을 보고 확인)

| 가락 | 모델 | 정답 (완전 일치) | 3번 모두 같음 | 평균 시간 |
|---|---|---|---|---|
| 4채 (3줄, 12박) | gpt-6.2-sol | 3 / 3 | ✅ | 4.7초 |
| 4채 (3줄, 12박) | claude-sonnet-5-5 | 3 / 3 | ✅ | 10.4초 |
| 7채 (4줄, 16박) | gpt-6.2-sol | 3 / 3 | ✅ | 3.2초 |
| 7채 (4줄, 16박) | claude-sonnet-5-5 | 3 / 3 | ✅ | 9.3초 |

- **12번 실행 전부 정답** (박 단위 정확도 100%), 표기 검사 오류 0
- 같은 모델을 여러 번 돌려도 답이 바뀌지 않음 → 이 사진들에서는 한 번만 읽어도 충분
- 두 모델 정확도는 같음, gpt-6.2-sol 이 2~3배 빠름

## 결론

- 변환 도구 기본 모델: gpt-6.2-sol (정확도 같고 더 빠름), 비교용: claude-sonnet-5-5
- 그래도 사람이 칸 표기를 확인·수정하는 단계는 남김 (사진이 바뀌면 틀릴 수 있음, 1차의 gemini 사례)
- 자세한 줄별 결과: [chae-4chae.md](chae-4chae.md), [chae-7chae.md](chae-7chae.md)
