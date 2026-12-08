// 터치 입력: 왼쪽/오른쪽 영역. PC에서 시험할 때는 키보드 D·F = 왼쪽, J·K = 오른쪽.

const KEYS = { KeyD: 'left', KeyF: 'left', KeyJ: 'right', KeyK: 'right' };

export function setupInput(onPress) {
  const pads = {
    left: document.getElementById('pad-left'),
    right: document.getElementById('pad-right'),
  };

  const press = (side) => {
    onPress(side);
    flash(pads[side]);
  };

  for (const [side, el] of Object.entries(pads)) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      press(side);
    });
  }

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const side = KEYS[e.code];
    if (side) press(side);
  });

  // 길게 누를 때 뜨는 메뉴 막기
  window.addEventListener('contextmenu', (e) => e.preventDefault());
}

function flash(el) {
  el.classList.add('active');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('active'), 90); // 화면 효과일 뿐, 박자와 무관
}
