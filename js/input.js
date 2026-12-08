// 터치 입력: 왼쪽/오른쪽 영역. PC에서 시험할 때는 키보드 D·F = 왼쪽, J·K = 오른쪽.
//
// 폰에서는 touchstart 를 쓴다.
// - 손가락마다 changedTouches 에 하나씩 들어오므로 두 엄지 동시 터치(덩)를 빠짐없이 받을 수 있다.
// - preventDefault 로 더블탭 확대·마우스 흉내 이벤트를 막아, 같은 자리 빠른 연속 터치((쿵)따)도 매번 받는다.
// 마우스는 pointerdown 으로 받는다.
//
// onPress(side, delay, source)
//   delay: { used, raw } (초)
//     raw  = 손가락이 닿은 시각(e.timeStamp)부터 이 코드가 불리기까지 걸린 시간
//     used = 판정 시각에서 실제로 빼는 값. 최대 MAX_CORRECTION 까지만.
//            아이폰 사파리에서 빠른 연속 터치에 127ms 같은 큰 값이 나와 시각을 너무 당긴 적이 있어 상한을 둠.

export const MAX_CORRECTION = 0.04;

const KEYS = { KeyD: 'left', KeyF: 'left', KeyJ: 'right', KeyK: 'right' };

export function setupInput(onPress) {
  const pads = {
    left: document.getElementById('pad-left'),
    right: document.getElementById('pad-right'),
  };

  const sideOf = (target) => {
    const pad = target instanceof Element ? target.closest('.pad') : null;
    if (pad === pads.left) return 'left';
    if (pad === pads.right) return 'right';
    return null;
  };

  const press = (side, e, source) => {
    onPress(side, eventDelay(e), source);
    flash(pads[side]);
  };

  const hasTouch = 'ontouchstart' in window;

  if (hasTouch) {
    document.addEventListener('touchstart', (e) => {
      let onPad = false;
      for (const touch of e.changedTouches) {
        const side = sideOf(touch.target);
        if (!side) continue;
        onPad = true;
        press(side, e, e.changedTouches.length > 1 ? `touch×${e.changedTouches.length}` : 'touch');
      }
      if (onPad) e.preventDefault(); // 버튼(시작 등)은 그대로 눌리게 패드에서만 막음
    }, { passive: false });
  }

  document.addEventListener('pointerdown', (e) => {
    if (hasTouch && e.pointerType === 'touch') return; // touchstart 에서 이미 처리
    const side = sideOf(e.target);
    if (!side) return;
    e.preventDefault();
    press(side, e, e.pointerType || 'pointer');
  });

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const side = KEYS[e.code];
    if (side) press(side, e, 'key');
  });

  // 길게 누를 때 뜨는 메뉴 막기
  window.addEventListener('contextmenu', (e) => e.preventDefault());
}

// 이벤트가 생긴 시각(e.timeStamp)과 지금의 차이
function eventDelay(e) {
  const raw = (performance.now() - e.timeStamp) / 1000;
  if (!(raw >= 0 && raw < 1)) return { used: 0, raw: 0 }; // 이상한 값
  return { used: Math.min(raw, MAX_CORRECTION), raw };
}

function flash(el) {
  el.classList.add('active');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('active'), 90); // 화면 효과일 뿐, 박자와 무관
}
