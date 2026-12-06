// 小工具：缓动、插值、随机数。没有任何依赖。
export const TAU = Math.PI * 2;
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const remap = (v, a, b) => clamp((v - a) / (b - a));
export const smooth = (t) => t * t * (3 - 2 * t);
export const easeInQuad = (t) => t * t;
export const easeInCubic = (t) => t * t * t;
export const easeInQuart = (t) => t * t * t * t;
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeOutQuart = (t) => 1 - Math.pow(1 - t, 4);
export const easeOutQuint = (t) => 1 - Math.pow(1 - t, 5);
export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeInOutQuart = (t) => (t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2);
export const easeOutBack = (t, k = 1.4) => 1 + (k + 1) * Math.pow(t - 1, 3) + k * Math.pow(t - 1, 2);
export const easeInOutSine = (t) => -(Math.cos(Math.PI * t) - 1) / 2;
export const easeOutSine = (t) => Math.sin((t * Math.PI) / 2);
/** 0→1→0 的钟形：t 在 [0,1] 之外为 0 */
export const bump = (t) => (t <= 0 || t >= 1 ? 0 : Math.sin(Math.PI * t));

/** 与帧率无关的平滑逼近：lambda 越大越快（约 1/lambda 秒到达 63%） */
export const damp = (cur, target, lambda, dt) => cur + (target - cur) * (1 - Math.exp(-lambda * dt));

/** 可复现的随机数（星点、火星的分布每次一样） */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/* ── 圆光那一圈（v9.3 第 16 轮）：加载画面卷成的圆环、首页背后的圆光共用，交接时看不出接缝 ── */

/** 圆环慢慢转动的角速度（弧度 / 秒）：约 45 秒转一圈 */
export const RING_SPIN = 0.14;

/** 圆环的颜色：一段亮的玫瑰红（在 bright 这个角度上），其余渐渐暗成紫。(cx, cy) 是圆心 */
export function ringGradient(ctx, cx, cy, bright, k = 1) {
  const g = ctx.createConicGradient(bright, cx, cy);
  g.addColorStop(0.0, `rgba(255,96,128,${Math.min(1, 0.95 * k)})`);
  g.addColorStop(0.1, `rgba(255,52,100,${Math.min(1, 0.55 * k)})`);
  g.addColorStop(0.34, 'rgba(150,70,210,0.20)');
  g.addColorStop(0.62, 'rgba(120,50,170,0.12)');
  g.addColorStop(0.9, `rgba(255,52,100,${Math.min(1, 0.4 * k)})`);
  g.addColorStop(1.0, `rgba(255,96,128,${Math.min(1, 0.95 * k)})`);
  return g;
}

/** 圆环上的一颗红菱：细长的菱形，长轴顺着圆环（ang 是它在圆环上的角度），带一点红光 */
export function drawRingBead(ctx, x, y, ang, size, alpha) {
  if (alpha < 0.01) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.shadowColor = 'rgba(255,60,100,0.9)';
  ctx.shadowBlur = size * 2.2;
  ctx.fillStyle = '#ff5c7e';
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.42, 0);
  ctx.lineTo(0, size);
  ctx.lineTo(-size * 0.42, 0);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(255,236,242,0.9)';
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.45);
  ctx.lineTo(size * 0.17, 0);
  ctx.lineTo(0, size * 0.45);
  ctx.lineTo(-size * 0.17, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export const prefersReducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
