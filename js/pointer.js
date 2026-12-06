// 全站共用的指针状态（光标、视线、脊线摆动都读这里）。
export const pointer = {
  x: innerWidth * 0.5,
  y: innerHeight * 0.5,
  vx: 0,
  vy: 0,
  speed: 0,
  inside: false,   // 指针是否在窗口里
  seen: false,     // 是否出现过真实的指针移动（触屏/未动鼠标时为 false）
  down: false,
  hover: false,    // 是否悬停在可点击元素上
  lastMove: 0,
};

let lx = pointer.x;
let ly = pointer.y;
const listeners = { down: [], up: [] };
export const onPointer = (type, fn) => listeners[type].push(fn);

export function bindPointer() {
  addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType === 'touch') return;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.inside = true;
      pointer.seen = true;
      pointer.lastMove = performance.now();
      const t = e.target;
      pointer.hover = !!(t && t.closest && t.closest('a, button, [data-hover]'));
    },
    { passive: true },
  );
  addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'touch') return;
      pointer.down = true;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      listeners.down.forEach((fn) => fn(e));
    },
    { passive: true },
  );
  addEventListener(
    'pointerup',
    (e) => {
      pointer.down = false;
      listeners.up.forEach((fn) => fn(e));
    },
    { passive: true },
  );
  document.documentElement.addEventListener('mouseleave', () => (pointer.inside = false));
  document.documentElement.addEventListener('mouseenter', () => (pointer.inside = true));
  addEventListener('blur', () => {
    pointer.inside = false;
    pointer.down = false;
  });
}

/** 每帧调用一次：估算指针速度（像素/秒） */
export function stepPointer(dt) {
  const d = Math.max(dt, 1 / 240);
  const nvx = (pointer.x - lx) / d;
  const nvy = (pointer.y - ly) / d;
  pointer.vx += (nvx - pointer.vx) * 0.35;
  pointer.vy += (nvy - pointer.vy) * 0.35;
  pointer.speed = Math.hypot(pointer.vx, pointer.vy);
  lx = pointer.x;
  ly = pointer.y;
}
