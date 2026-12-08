// 터치 입력: 왼쪽/오른쪽 영역. PC에서 시험할 때는 키보드 D·F = 왼쪽, J·K = 오른쪽.
//
// 폰에서는 touchstart 를 쓴다.
// - 손가락마다 changedTouches 에 하나씩 들어오므로 두 엄지 동시 터치(덩)를 빠짐없이 받을 수 있다.
// - preventDefault 로 더블탭 확대·마우스 흉내 이벤트를 막아, 같은 자리 빠른 연속 터치((쿵)따)도 매번 받는다.
// 마우스는 pointerdown 으로 받는다.
//
// onPress(side, delaySec, source)
//   delaySec: 실제로 손가락이 닿은 뒤 이 코드가 불리기까지 걸린 시간(초).
//             판정 시각에서 빼서, 이벤트가 늦게 도착해도 판정이 밀리지 않게 한다.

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

// 이벤트가 생긴 시각(e.timeStamp)과 지금의 차이. 이상한 값이면 0.
function eventDelay(e) {
  const d = (performance.now() - e.timeStamp) / 1000;
  return d >= 0 && d < 0.25 ? d : 0;
}

function flash(el) {
  el.classList.add('active');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('active'), 90); // 화면 효과일 뿐, 박자와 무관
}
