// 首页的标题（v10「海报」，第 24 轮定下）：上面「凄煌的」和右边两行小字 VESPER / LAMENTLIT'S，下面「浅眠屿」放到最大，
// Hypnagos 用玫瑰红像签名一样压在大字右下角。字的位置是量出来的：先用和页面同一套字体在画布上量每个字墨迹的范围，再按范围排。
// 几处笔画上的改动也是这样找的：把字画到画布上，互不相连的几块就是单独的几笔——
//   「浅」右上那一点换成外白内红的菱形；「浅」最下面那一横去掉（仙人掌古典宋的「浅」是日文三横的写法，中文是两横）；
//   「屿」中间那一横整条换成一笔新画的线，出了字飞成流星的拖尾。
// 这些工具最早写在原型项目的标题样稿里（samples/title-r24/），排法也是在那里定下的。

const NS = 'http://www.w3.org/2000/svg';
const F = {
  zh: '"Lamentlit Display"', // 思源宋体 Noto Serif SC（凄煌、的）
  cl: '"Lamentlit Classic"', // 仙人掌古典宋（浅眠屿）
  pinyon: '"Lamentlit Pinyon"', // Pinyon Script（Hypnagos）
  en: '"Cormorant Garamond"', // 小字
};
const C = {
  bone: '#f4e7e4',
  boneDim: 'rgba(244,231,228,.86)',
  small: 'rgba(240,226,236,.9)',
  lilac: '#e6dbf3',
  crimson: '#e0214b',
  hi: '#ff5c7e',
};
const ROSE = [[0, '#ffb3c6'], [0.45, '#ff6688'], [1, '#c41d47']]; // 签名的玫瑰红
const NO_LIGA = 'font-feature-settings:"liga" 0,"clig" 0,"calt" 0,"dlig" 0;'; // 关掉连字，花体的字形保持不变
const ZH_OPACITY = 0.86; // 中文淡一点，压在夜空上不那么硬


/* ── 小工具 ─────────────────────────────────────────────── */
const r2 = (v) => +(+v).toFixed(2);
const cv = document.createElement('canvas').getContext('2d');
const fontCSS = (o) => `${o.italic ? 'italic ' : ''}${o.weight || 400} ${o.size}px ${o.family}`;
/** 一段字的墨迹范围（相对起笔点和基线）：l/r 左右，t/b 上下（t 是负的），adv 是步进宽度 */
function ink(s, o) {
  cv.font = fontCSS(o);
  const m = cv.measureText(s);
  return { l: -m.actualBoundingBoxLeft, r: m.actualBoundingBoxRight, t: -m.actualBoundingBoxAscent, b: m.actualBoundingBoxDescent, adv: m.width };
}
class Box {
  constructor() {
    this.x0 = this.y0 = Infinity;
    this.x1 = this.y1 = -Infinity;
  }
  add(x0, y0, x1, y1) {
    this.x0 = Math.min(this.x0, x0);
    this.y0 = Math.min(this.y0, y0);
    this.x1 = Math.max(this.x1, x1);
    this.y1 = Math.max(this.y1, y1);
  }
}
function el(tag, attrs = {}, parent = null) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, typeof v === 'number' ? String(r2(v)) : v);
  if (parent) parent.append(e);
  return e;
}
/** 写一段字；返回元素和它墨迹的范围（x0..x1, y0..y1），顺便记进整张的范围 B */
function text(parent, s, x, y, o, B) {
  const t = el('text', { x, y }, parent);
  let css = `font-family:${o.family};font-size:${o.size}px;font-weight:${o.weight || 400};font-style:${o.italic ? 'italic' : 'normal'};fill:${o.fill || C.bone};`;
  if (o.script) css += NO_LIGA;
  if (o.opacity != null) css += `opacity:${o.opacity};`;
  if (o.ls) css += `letter-spacing:${o.ls}px;`;
  t.setAttribute('style', css);
  if (o.textLength) {
    t.setAttribute('textLength', String(r2(o.textLength)));
    t.setAttribute('lengthAdjust', 'spacing');
  }
  t.textContent = s;
  const k = ink(s, o);
  const n = [...s].length;
  const box = o.textLength || o.ls
    ? { x0: x + Math.min(0, k.l), x1: x + (o.textLength || k.adv + o.ls * (n - 1)), y0: y + k.t, y1: y + k.b }
    : { x0: x + k.l, x1: x + k.r, y0: y + k.t, y1: y + k.b };
  if (B) B.add(box.x0, box.y0, box.x1, box.y1);
  return { el: t, k, ox: x, oy: y, o, ...box };
}
/** 一行汉字：按墨迹排（字与字之间的空隙一样），小字可以和第一个字底边对齐 */
function zhRun(parent, items, x, base, B) {
  const out = [];
  for (const it of items) {
    const k = ink(it.ch, it);
    const prev = out[out.length - 1];
    const ox = prev ? prev.x1 + (it.gap ?? it.size * 0.08) - k.l : x;
    let by = base;
    if (it.align && out.length) {
      const ref = out[0];
      by = it.align === 'bottom' ? ref.y1 - k.b : (ref.y0 + ref.y1) / 2 - (k.t + k.b) / 2;
    }
    out.push(text(parent, it.ch, ox, by, it, B));
  }
  return out;
}
const span = (a) => ({
  x0: Math.min(...a.map((v) => v.x0)),
  y0: Math.min(...a.map((v) => v.y0)),
  x1: Math.max(...a.map((v) => v.x1)),
  y1: Math.max(...a.map((v) => v.y1)),
});
/** 默认的一行「凄煌的浅眠屿」：凄煌、的用思源宋体，浅眠屿用仙人掌古典宋（和现在一样），「的」小一号、底边对齐 */
function zhItems(Cz, o = {}) {
  return [
    { ch: '凄', family: F.zh, size: Cz, weight: 600 },
    { ch: '煌', family: F.zh, size: Cz, weight: 600, gap: Cz * (o.gap ?? 0.08) },
    { ch: '的', family: F.zh, size: Cz * (o.de ?? 0.52), weight: 500, gap: Cz * (o.gapDe ?? 0.1), align: o.deAlign || 'bottom', fill: C.boneDim },
    { ch: '浅', family: F.cl, size: Cz, gap: Cz * (o.gapDe ?? 0.1) },
    { ch: '眠', family: F.cl, size: Cz, gap: Cz * (o.gap ?? 0.08) },
    { ch: '屿', family: F.cl, size: Cz, gap: Cz * (o.gap ?? 0.08) },
  ];
}
function grad(defs, id, stops, attrs = { x1: 0, y1: 0, x2: 1, y2: 1 }) {
  const g = el('linearGradient', { id, ...attrs }, defs);
  for (const [o, c, a = 1] of stops) el('stop', { offset: o, 'stop-color': c, 'stop-opacity': a }, g);
  return `url(#${id})`;
}
const hgrad = (defs, id, x0, x1, stops) => grad(defs, id, stops, { gradientUnits: 'userSpaceOnUse', x1: x0, y1: 0, x2: x1, y2: 0 });
const vgrad = (defs, id, y0, y1, stops) => grad(defs, id, stops, { gradientUnits: 'userSpaceOnUse', x1: 0, y1: y0, x2: 0, y2: y1 });
/** 让一层字在另一些字的四周空出一道细缝（像两种字互相穿过）：返回 mask 的地址 */
function knock(defs, id, sources, sw, extra = [], wrapMask = null) {
  const m = el('mask', { id, maskUnits: 'userSpaceOnUse', x: -4000, y: -4000, width: 9000, height: 9000 }, defs);
  el('rect', { x: -4000, y: -4000, width: 9000, height: 9000, fill: '#fff' }, m);
  const into = wrapMask ? el('g', { mask: wrapMask }, m) : m;
  for (const s of sources) {
    const c = s.el.cloneNode(true);
    c.style.fill = '#000';
    c.style.stroke = '#000';
    c.style.strokeWidth = `${sw}px`;
    c.style.strokeLinejoin = 'round';
    c.style.opacity = '1';
    into.append(c);
  }
  for (const e of extra) m.append(e);
  return `url(#${id})`;
}
function gem(parent, x, y, r) {
  return el('path', {
    d: `M${r2(x)} ${r2(y - r)}L${r2(x + r * 0.72)} ${r2(y)}L${r2(x)} ${r2(y + r)}L${r2(x - r * 0.72)} ${r2(y)}Z`,
    fill: C.crimson, style: 'filter:drop-shadow(0 0 3px rgba(255,60,100,.85))',
  }, parent);
}
function star(parent, x, y, r, op = 0.9) {
  const p = (a, b) => `${r2(x + a)} ${r2(y + b)}`;
  const s = r * 0.19;
  return el('path', {
    d: `M${p(0, -r)}L${p(s, -s)}L${p(r, 0)}L${p(s, s)}L${p(0, r)}L${p(-s, s)}L${p(-r, 0)}L${p(-s, -s)}Z`,
    fill: '#fff4f7', opacity: op, style: 'filter:drop-shadow(0 0 3px rgba(255,176,204,.9))',
  }, parent);
}
function hair(parent, x0, y0, x1, y1, stroke, w = 1) {
  return el('path', { d: `M${r2(x0)} ${r2(y0)}L${r2(x1)} ${r2(y1)}`, stroke, 'stroke-width': w, fill: 'none', 'stroke-linecap': 'round' }, parent);
}

/* ── 第 23 轮：笔画上的小变形 ───────────────────────────── */
const GA = 400; // 分析用的字号（像素）
const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const partsCache = new Map();
/** 把一个字画到画布上，找出互不相连的几块（每块大致是一笔或几笔连在一起） */
function parts(ch, o) {
  const f = fontCSS({ ...o, size: GA });
  const key = `${ch}|${f}`;
  if (partsCache.has(key)) return partsCache.get(key);
  const W = Math.ceil(GA * 1.4);
  const H = W;
  const ox = Math.round(GA * 0.2);
  const oy = Math.round(GA * 1.1);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.font = f;
  g.fillStyle = '#fff';
  g.fillText(ch, ox, oy);
  const a = g.getImageData(0, 0, W, H).data;
  const lab = new Int32Array(W * H).fill(-1);
  const q = new Int32Array(W * H);
  const comps = [];
  let total = 0;
  for (let i = 0; i < W * H; i++) {
    if (a[i * 4 + 3] <= 100 || lab[i] >= 0) continue;
    const id = comps.length;
    let h = 0;
    let t = 0;
    q[t++] = i;
    lab[i] = id;
    let x0 = W, y0 = H, x1 = 0, y1 = 0, n = 0, sx = 0, sy = 0;
    while (h < t) {
      const p = q[h++];
      const px = p % W;
      const py = (p / W) | 0;
      n++;
      sx += px;
      sy += py;
      if (px < x0) x0 = px;
      if (px > x1) x1 = px;
      if (py < y0) y0 = py;
      if (py > y1) y1 = py;
      for (const [dx, dy] of N8) {
        const nx = px + dx;
        const ny = py + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        if (a[j * 4 + 3] > 100 && lab[j] < 0) {
          lab[j] = id;
          q[t++] = j;
        }
      }
    }
    total += n;
    comps.push({ id, n, x0, y0, x1: x1 + 1, y1: y1 + 1, cx: sx / n, cy: sy / n });
  }
  const box = [Math.min(...comps.map((v) => v.x0)), Math.min(...comps.map((v) => v.y0)), Math.max(...comps.map((v) => v.x1)), Math.max(...comps.map((v) => v.y1))];
  const alpha = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) alpha[i] = a[i * 4 + 3];
  const res = { W, H, ox, oy, lab, comps, total, box, alpha };
  partsCache.set(key, res);
  return res;
}
/** 一个字里离 (u, v) 最近的那一小块；u、v 是它在这个字墨迹范围里的相对位置（0..1） */
function partNear(P, u, v) {
  const [x0, y0, x1, y1] = P.box;
  let best = null;
  let bd = Infinity;
  for (const c of P.comps) {
    if (c.n > P.total * 0.2) continue; // 只挑小块（点、短横），不挑字的主体
    const d = Math.hypot((c.cx - x0) / (x1 - x0) - u, (c.cy - y0) / (y1 - y0) - v);
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return best;
}
/** 分析画布上的一点 → 这个字在 SVG 里的坐标 */
const toSvg = (t, P, px, py) => [t.ox + ((px - P.ox) * t.o.size) / GA, t.oy + ((py - P.oy) * t.o.size) / GA];
function partBox(t, P, c) {
  const [x0, y0] = toSvg(t, P, c.x0, c.y0);
  const [x1, y1] = toSvg(t, P, c.x1, c.y1);
  const [cx, cy] = toSvg(t, P, c.cx, c.cy);
  return { x0, y0, x1, y1, cx, cy, w: x1 - x0, h: y1 - y0 };
}
/** 这一块在某一列里的上下边（分析画布的像素） */
function colSpan(P, c, px) {
  let a = Infinity;
  let b = -Infinity;
  for (let py = c.y0; py < c.y1; py++) {
    if (P.lab[py * P.W + px] === c.id) {
      a = Math.min(a, py);
      b = Math.max(b, py + 1);
    }
  }
  return [a, b];
}
/** 第 y 行里 [l, r) 那一笔真正的左右边（按每个像素被盖住的多少算，比「有墨的像素」准，精确到零点几个像素） */
function rowEdges(P, y, l, r) {
  let T = 0;
  let S = 0;
  for (let x = l - 2; x < r + 2; x++) {
    const w = P.alpha[y * P.W + x] / 255;
    T += w;
    S += (x + 0.5) * w;
  }
  const m = S / T;
  return [m - T / 2, m + T / 2];
}
/** 第 x 列里 [a, b) 那一笔真正的上下边 */
function colEdges(P, x, a, b) {
  let T = 0;
  let S = 0;
  for (let y = a - 2; y < b + 2; y++) {
    const w = P.alpha[y * P.W + x] / 255;
    T += w;
    S += (y + 0.5) * w;
  }
  const m = S / T;
  return [m - T / 2, m + T / 2];
}
const diamond = (x, y, r, k = 0.72) => `M${r2(x)} ${r2(y - r)}L${r2(x + r * k)} ${r2(y)}L${r2(x)} ${r2(y + r)}L${r2(x - r * k)} ${r2(y)}Z`;
/** 一弯小月：和垂丝上挂的月亮一样（rot：开口朝向） */
function crescent(parent, x, y, r, rot = -35, op = 0.92) {
  const d = 0.46 * r;
  const ri = 0.84 * r;
  const a = (r * r - ri * ri + d * d) / (2 * d);
  const h = Math.sqrt(r * r - a * a);
  return el('path', {
    d: `M${r2(a)} ${r2(-h)}A${r2(r)} ${r2(r)} 0 1 0 ${r2(a)} ${r2(h)}A${r2(ri)} ${r2(ri)} 0 1 1 ${r2(a)} ${r2(-h)}Z`,
    transform: `translate(${r2(x)} ${r2(y)}) rotate(${rot})`,
    fill: '#f6e9ee', opacity: op, style: 'filter:drop-shadow(0 0 3px rgba(255,190,214,.85))',
  }, parent);
}
const dot = (parent, x, y, r, op = 0.85) => el('circle', { cx: x, cy: y, r, fill: '#ffe1ea', opacity: op, style: 'filter:drop-shadow(0 0 2px rgba(255,170,200,.9))' }, parent);
/** 字旁的一小簇装饰（像活动标题字边上的小星星，换成页面上有的东西）：spark = 两颗四角星 + 一点；moon = 一弯小月 + 两点 */
function cluster(parent, kind, x, y, s = 1, B = null) {
  if (kind === 'spark') {
    star(parent, x, y, 9 * s, 0.95);
    star(parent, x + 14 * s, y - 11 * s, 4.6 * s, 0.85);
    dot(parent, x - 10 * s, y + 11 * s, 1.7 * s);
  } else {
    crescent(parent, x, y, 7.5 * s, -35);
    dot(parent, x + 12 * s, y - 8 * s, 1.6 * s);
    dot(parent, x + 18 * s, y + 3 * s, 1.1 * s, 0.7);
  }
  if (B) B.add(x - 12 * s, y - 16 * s, x + 20 * s, y + 13 * s);
}

/* ── 第 24 轮：一个字上同时改几处、去掉一整横、流星拖尾 ──────── */
/**
 * 一个字上的几处修改合成一张遮罩（一个字只能挂一张遮罩）。每一项是：
 *   { comp, keep }：藏起这一块（keep(px, py) 为真的像素留着）
 *   { core, protect, box }：core(px, py) 为真的像素藏起来，protect(px, py) 为真的不藏；box 是这一项的范围（分析画布的像素）
 */
function hideMany(defs, id, t, P, items) {
  const m = el('mask', { id, maskUnits: 'userSpaceOnUse', x: -4000, y: -4000, width: 9000, height: 9000 }, defs);
  el('rect', { x: -4000, y: -4000, width: 9000, height: 9000, fill: '#fff' }, m);
  const D = 2; // 往外多藏两个像素，边上半透明的那一圈也藏干净
  const k = t.o.size / GA;
  for (const it of items) {
    const core = it.core || ((px, py) => P.lab[py * P.W + px] === it.comp.id && !(it.keep && it.keep(px, py)));
    const protect = it.protect || it.keep || null;
    const [ax0, ay0, ax1, ay1] = it.box || [it.comp.x0 - D - 1, it.comp.y0 - D - 1, it.comp.x1 + D + 1, it.comp.y1 + D + 1];
    const bx0 = Math.max(0, ax0);
    const by0 = Math.max(0, ay0);
    const bx1 = Math.min(P.W, ax1);
    const by1 = Math.min(P.H, ay1);
    const w = bx1 - bx0;
    const h = by1 - by0;
    const cvs = document.createElement('canvas');
    cvs.width = w;
    cvs.height = h;
    const g = cvs.getContext('2d');
    const img = g.createImageData(w, h);
    for (let yy = 0; yy < h; yy++) {
      for (let xx = 0; xx < w; xx++) {
        const px = bx0 + xx;
        const py = by0 + yy;
        if (protect && protect(px, py)) continue;
        let hit = false;
        for (let dy = -D; dy <= D && !hit; dy++) {
          for (let dx = -D; dx <= D; dx++) {
            if (dx * dx + dy * dy > D * D + 1) continue;
            const nx = px + dx;
            const ny = py + dy;
            if (nx < 0 || ny < 0 || nx >= P.W || ny >= P.H) continue;
            if (core(nx, ny)) {
              hit = true;
              break;
            }
          }
        }
        if (hit) img.data[(yy * w + xx) * 4 + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    const [sx, sy] = toSvg(t, P, bx0, by0);
    el('image', { href: cvs.toDataURL(), x: sx, y: sy, width: w * k, height: h * k, preserveAspectRatio: 'none' }, m);
  }
  t.el.setAttribute('mask', `url(#${id})`);
}
/** 一个字里最大的那一块里，中心在 u 右边的那块（比如「浅」右边的「戋」） */
function bigPartRightOf(P, u) {
  const [x0, , x1] = P.box;
  return P.comps.filter((c) => (c.cx - x0) / (x1 - x0) > u).sort((a, b) => b.n - a.n)[0];
}
/**
 * 去掉一整横（u0..u1 是它左右的大致范围、v 是它的大致高度，都是这个字墨迹范围里的相对位置）：
 * 先一列一列找出这一横、拟合出它的中线，再沿着中线把每一列里属于这一横的那一段藏掉（按这一列实际的上下边，两头带收笔的那几列整段藏掉）；
 * 穿过它的笔画（那几列特别高）那几列只藏这一横该有的粗细，那一笔中间那一条留着（字不会断成两片），两边的边按那一笔在这一横上下两边的样子补一块同色的四边形（patches，由调用的地方画上去），边是干净的直线；
 * 藏完以后，这一块里除了最大的那一片，剩下的碎块全部藏掉。
 * （第 24 轮修：原来右端收笔的小三角和一小截横没藏干净）
 */
function barItem(P, c, u0, u1, v) {
  const [ix0, iy0, ix1, iy1] = P.box;
  const W = P.W;
  const H = P.H;
  const at = (x, y) => x >= 0 && y >= 0 && x < W && y < H && P.lab[y * W + x] === c.id;
  const xa = Math.round(ix0 + (ix1 - ix0) * u0);
  const xb = Math.round(ix0 + (ix1 - ix0) * u1);
  const yg = Math.round(iy0 + (iy1 - iy0) * v);
  /** 第 x 列里中心离 yc 最近的那一段墨 */
  const runAt = (x, yc, reach) => {
    let best = null;
    for (let y = Math.round(yc - reach); y <= Math.round(yc + reach); y++) {
      if (!at(x, y)) continue;
      let y1 = y;
      while (at(x, y1 - 1)) y1--;
      let y2 = y;
      while (at(x, y2 + 1)) y2++;
      const mid = (y1 + y2 + 1) / 2;
      if (!best || Math.abs(mid - yc) < Math.abs(best.mid - yc)) best = { x, top: y1, bot: y2 + 1, mid, len: y2 + 1 - y1 };
      y = y2;
    }
    return best;
  };
  const first = [];
  for (let x = xa; x <= xb; x++) {
    const r = runAt(x, yg, 34);
    if (r) first.push(r);
  }
  const med = first.map((r) => r.len).sort((p, q) => p - q)[first.length >> 1];
  const fitLine = (arr) => {
    let sx = 0;
    let sy = 0;
    let sxx = 0;
    let sxy = 0;
    for (const [x, y] of arr) {
      sx += x;
      sy += y;
      sxx += x * x;
      sxy += x * y;
    }
    const n = arr.length;
    const m = (n * sxy - sx * sy) / (n * sxx - sx * sx);
    return { m, q: (sy - m * sx) / n };
  };
  const line = fitLine(first.filter((r) => r.len <= med * 1.6).map((r) => [r.x, r.mid]));
  const cy = (x) => line.m * x + line.q;
  // 沿着中线再找一遍，从中间往两边走到这一横断开为止，就是它的左右两头
  const col = new Map();
  for (let x = xa; x <= xb; x++) {
    const r = runAt(x, cy(x), med * 1.4);
    // 有别的笔画穿过的列，那一段很长、中心离中线远，但它盖住了中线，也算在这一横上
    if (r && (Math.abs(r.mid - cy(x)) < med * 2.5 || (r.top <= cy(x) && r.bot >= cy(x)))) col.set(x, r);
  }
  const thinXs = [...col.values()].filter((r) => r.len <= med * 1.6).map((r) => r.x);
  const xm = thinXs[thinXs.length >> 1];
  let x0 = xm;
  let x1 = xm;
  while (col.has(x0 - 1)) x0--;
  while (col.has(x1 + 1)) x1++;
  const thinAt = (x) => {
    const r = col.get(x);
    return r && r.len <= med * 1.6 ? r : null;
  };
  /** 这一横在第 x 列该有的半宽：取左右最近的细列 */
  const halfAt = (x) => {
    let l = x;
    let r = x;
    while (l > x0 && !thinAt(l)) l--;
    while (r < x1 && !thinAt(r)) r++;
    const a = thinAt(l);
    const b = thinAt(r);
    if (a && b) return (a.len + (b.len - a.len) * ((x - l) / Math.max(1, r - l))) / 2;
    return (a || b || { len: med }).len / 2;
  };
  const endL = x0 + med * 2;
  const endR = x1 - med * 5;
  // 穿过这一横的笔画
  const segs = [];
  for (let x = x0; x <= x1; x++) {
    const r = col.get(x);
    const crossing = r.len > med * 1.6 && x > endL && (x < endR || r.len > med * 3.5);
    if (!crossing) continue;
    const sg = segs[segs.length - 1];
    if (sg && x <= sg.x1 + 2) sg.x1 = x;
    else segs.push({ x0: x, x1: x });
  }
  const spans = segs.map((sg) => {
    const xc = (sg.x0 + sg.x1) / 2;
    const hw = halfAt(Math.round(xc));
    const yA = Math.floor(cy(xc) - hw - 6);
    const yB = Math.ceil(cy(xc) + hw + 6);
    // 这一行里离穿过点最近的那一段，就是穿过去的那一笔
    const edge = (yy) => {
      let best = null;
      let x = sg.x0 - 26;
      while (x <= sg.x1 + 26) {
        if (!at(x, yy)) {
          x++;
          continue;
        }
        let x2 = x;
        while (at(x2 + 1, yy)) x2++;
        const mid = (x + x2 + 1) / 2;
        if (!best || Math.abs(mid - xc) < Math.abs((best[0] + best[1]) / 2 - xc)) best = [x, x2 + 1];
        x = x2 + 1;
      }
      return best;
    };
    return { yA, yB, A: edge(yA), Z: edge(yB) };
  }).filter((q) => q.A && q.Z);
  const protect = (px, py) => spans.some((q2) => {
    if (py < q2.yA || py > q2.yB) return false;
    const f = (py - q2.yA) / (q2.yB - q2.yA);
    const l = q2.A[0] + (q2.Z[0] - q2.A[0]) * f;
    const r = q2.A[1] + (q2.Z[1] - q2.A[1]) * f;
    return px >= l + 1 && px < r - 1;
  });
  const hide = new Uint8Array(W * H);
  let Y0 = Infinity;
  let Y1 = -Infinity;
  for (let x = x0; x <= x1; x++) {
    const r = col.get(x);
    let a;
    let b;
    if (r.len <= med * 1.6 || ((x <= endL || x >= endR) && r.len <= med * 3.5)) {
      a = r.top - 1; // 细的列、两头收笔的列：这一段整段藏掉
      b = r.bot + 1;
    } else {
      const hw = halfAt(x) + 1; // 有别的笔画穿过的列：只藏这一横该有的粗细
      a = Math.floor(cy(x) - hw);
      b = Math.ceil(cy(x) + hw);
    }
    for (let y = a; y < b; y++) if (at(x, y) && !protect(x, y)) hide[y * W + x] = 1;
    Y0 = Math.min(Y0, a);
    Y1 = Math.max(Y1, b);
  }
  // 藏完以后：这一块里只留最大的那一片，其余碎块（收笔的小三角、断开的一小截）都藏掉
  const seen = new Uint8Array(W * H);
  const q = new Int32Array(c.n + 8);
  const pieces = [];
  for (let y = c.y0; y < c.y1; y++) {
    for (let x = c.x0; x < c.x1; x++) {
      const i0 = y * W + x;
      if (!at(x, y) || hide[i0] || seen[i0]) continue;
      let h0 = 0;
      let t0 = 0;
      q[t0++] = i0;
      seen[i0] = 1;
      const list = [];
      while (h0 < t0) {
        const p = q[h0++];
        list.push(p);
        const px = p % W;
        const py = (p / W) | 0;
        for (const [dx, dy] of N8) {
          const nx = px + dx;
          const ny = py + dy;
          const j = ny * W + nx;
          if (at(nx, ny) && !hide[j] && !seen[j]) {
            seen[j] = 1;
            q[t0++] = j;
          }
        }
      }
      pieces.push(list);
    }
  }
  pieces.sort((p1, p2) => p2.length - p1.length);
  let bx0 = x0;
  let bx1 = x1;
  for (const list of pieces.slice(1)) {
    for (const p of list) {
      hide[p] = 1;
      const px = p % W;
      const py = (p / W) | 0;
      bx0 = Math.min(bx0, px);
      bx1 = Math.max(bx1, px);
      Y0 = Math.min(Y0, py);
      Y1 = Math.max(Y1, py + 1);
    }
  }
  // 穿过去的那一笔：按它在这一横上下两边那两行真正的边（rowEdges），补一块四边形
  const patches = spans.map((q2) => {
    const [aL, aR] = rowEdges(P, q2.yA, q2.A[0], q2.A[1]);
    const [zL, zR] = rowEdges(P, q2.yB, q2.Z[0], q2.Z[1]);
    return [[aL, q2.yA + 0.5], [aR, q2.yA + 0.5], [zR, q2.yB + 0.5], [zL, q2.yB + 0.5]];
  });
  return { core: (px, py) => hide[py * W + px] === 1, protect, box: [bx0 - 6, Y0 - 6, bx1 + 7, Y1 + 6], patches };
}
/**
 * 一横整条换成一笔新画的线（第 24 轮第三版：比在原来那一横中间接一条曲线自然）：
 * 原来那一横整条藏掉，从它起笔的地方画一条新的线——起笔和原来一样粗、一样平（中线、粗细、起笔的位置都按原来那一横真正的轮廓量），
 * 在字里就开始一点点变细、一点点扬起，出了字越飞越细，最后是一根发丝，尽头是流星头。整条是一条曲线，中间没有接口。
 * extra：过了这一横原来平直那一段的右端以后再飞多远；angle：最后飞出去的角度（度）。
 * 返回要交给 hideMany 的那一项（整条横），以及这一笔的范围。
 */
function strokeToMeteor(defs, id, t, P, c, body, orn, extra, angle) {
  const k = t.o.size / GA;
  const sm = (v) => {
    const x = Math.min(1, Math.max(0, v));
    return x * x * (3 - 2 * x);
  };
  // 量原来这一横：每一列真正的上下边
  const cols = [];
  for (let x = c.x0; x < c.x1; x++) {
    const [a, b] = colSpan(P, c, x);
    if (!Number.isFinite(a)) continue;
    const [tp, bt] = colEdges(P, x, a, b);
    cols.push({ x, tp, bt, w: bt - tp });
  }
  const ws = cols.map((q) => q.w).sort((p, q) => p - q);
  const wMed = ws[ws.length >> 1];
  const flat = cols.filter((q) => Math.abs(q.w - wMed) < 0.9); // 平直的那一段（不含右端收笔的小三角）
  const mids = flat.map((q) => (q.tp + q.bt) / 2).sort((p, q) => p - q);
  const ymPx = mids[mids.length >> 1];
  // 起笔：最左一列按它被盖住的多少，算出真正的左边
  const first = cols[0];
  let cover = 0;
  let cn = 0;
  for (let y = Math.floor(first.tp); y < Math.ceil(first.bt); y++) {
    cover += P.alpha[y * P.W + first.x] / 255;
    cn++;
  }
  const xsPx = first.x + (1 - (cn ? cover / cn : 1));
  const xePx = flat[flat.length - 1].x + 1; // 平直的那一段到这里为止
  const [Sx, Sy] = toSvg(t, P, xsPx, ymPx);
  const w0 = wMed * k;
  const bodyLen = (xePx - xsPx) * k;
  const L = bodyLen + extra;
  const a = (angle * Math.PI) / 180;
  const rise = Math.tan(a) * (extra + bodyLen * 0.35);
  const K = [
    [Sx, Sy],
    [Sx + L * 0.42, Sy], // 起笔是平的，和原来那一横一个方向
    [Sx + L - Math.cos(a) * L * 0.3, Sy - rise + Math.sin(a) * L * 0.3],
    [Sx + L, Sy - rise],
  ];
  const bez = (u) => {
    const v = 1 - u;
    const w = [v * v * v, 3 * v * v * u, 3 * v * u * u, u * u * u];
    return [w[0] * K[0][0] + w[1] * K[1][0] + w[2] * K[2][0] + w[3] * K[3][0], w[0] * K[0][1] + w[1] * K[1][1] + w[2] * K[2][1] + w[3] * K[3][1]];
  };
  // 粗细：起笔一段和原来一样粗，快到「与」那一竖（这一横六成多）才开始变细，
  // 变细的这一段拉长到飞出去的七成，细得慢，过了那一竖还保持一阵粗细，再慢慢收成细线
  // （试过从这一横九成才开始、一路细到流星头、最细四成粗，配上后半段的光，比较之后还是这一版好看）
  const u1 = (bodyLen * 0.62) / L;
  const u2 = (bodyLen + extra * 0.7) / L;
  const wMin = 0.95; // 最细也留一根看得清的线（太细的话放到首页上只剩半个像素，中间像断了一样）
  const width = (u) => w0 + (wMin - w0) * sm((u - u1) / (u2 - u1));
  const N = 96;
  const up = [];
  const dn = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const [x, y] = bez(u);
    const [xa, ya] = bez(Math.max(0, u - 0.004));
    const [xb, yb] = bez(Math.min(1, u + 0.004));
    let nx = -(yb - ya);
    let ny = xb - xa;
    const Ln = Math.hypot(nx, ny) || 1;
    nx /= Ln;
    ny /= Ln;
    const hw = width(u) / 2;
    up.push([x + nx * hw, y + ny * hw]);
    dn.push([x - nx * hw, y - ny * hw]);
  }
  const pts = (arr) => arr.map((p) => `${r2(p[0])} ${r2(p[1])}`).join('L');
  el('path', { d: `M${pts(up)}L${pts(dn.reverse())}Z`, fill: C.bone }, body);
  // 流星头：一颗小一点的四角星，只带很淡的一圈光。
  // （有一版尾巴后半段有一层越来越亮的光，流星头的光圈也大，尾巴末端看着又变粗了——粗、细、粗，中间像断了一样，所以去掉）
  const head = K[3];
  const halo = el('radialGradient', { id: `${id}-halo` }, defs);
  el('stop', { offset: 0, 'stop-color': '#fff6f9', 'stop-opacity': 0.35 }, halo);
  el('stop', { offset: 1, 'stop-color': '#ffb3c9', 'stop-opacity': 0 }, halo);
  el('circle', { cx: head[0], cy: head[1], r: 6, fill: `url(#${id}-halo)` }, orn);
  star(orn, head[0], head[1], 6.5, 0.95);
  return {
    // 整条横藏掉；挨着它的别的笔画（「与」的竖）不跟着被削掉
    item: { comp: c, protect: (px, py) => { const l = P.lab[py * P.W + px]; return l >= 0 && l !== c.id; } },
    x0: Sx, y0: Math.min(Sy - w0, head[1] - 9), x1: head[0] + 9, y1: Sy + w0, head,
  };
}

/* ── 首页的标题（v10「海报」）────────────────────────────── */
// 「浅」右上那一点：外白内红的菱形（第 24 轮第 5 份；白的那一层收过光，不刺眼）
const GEM_DOT = { fill: '#f6e9ee', op: 0.92, core: C.crimson, glow: 'rgba(255,176,204,.45)' };

/**
 * 把标题排进 host（#lockup）：底下一张 SVG 是字本身（lk-base），上面一张是光标移上来时的呼应（lk-hover）。
 * 字的位置要先量字形才排得出来，所以先等字体到（最多等 3 秒）。
 * 返回 main.js 要用的东西：viewBox、花体签名、逐字显现的每个字、量范围用的各部分、两颗菱形、流星头的位置等。
 */
export async function buildPosterTitle(host, p) {
  await Promise.race([
    Promise.all([
      document.fonts.load(`600 100px ${F.zh}`, '凄煌的浅眠屿'),
      document.fonts.load(`500 100px ${F.zh}`, '的'),
      document.fonts.load(`100px ${F.cl}`, '浅眠屿'),
      document.fonts.load(`100px ${F.pinyon}`, p.script || 'Hypnagos'),
      document.fonts.load(`600 100px ${F.en}`, (p.lines || []).join(' ') || 'VESPER LAMENTLIT’S'),
    ]),
    new Promise((r) => setTimeout(r, 3000)),
  ]);
  host.textContent = '';
  const base = el('svg', { 'aria-hidden': 'true', focusable: 'false', class: 'lk-base' });
  const hover = el('svg', { 'aria-hidden': 'true', focusable: 'false', class: 'lk-hover' });
  const defs = el('defs', {}, base);
  const B = new Box();
  const id = (n) => `lk-${n}`;
  // 花体签名被「写」出来的遮罩：边缘从左推到右（出场时由 main.js 的 setWrite 推动）
  const wg = el('linearGradient', { id: 'hyWriteGrad', gradientUnits: 'userSpaceOnUse', x1: -2, y1: 0, x2: -1, y2: 0 }, defs);
  el('stop', { offset: 0, 'stop-color': '#fff' }, wg);
  el('stop', { offset: 1, 'stop-color': '#000' }, wg);
  const wm = el('mask', { id: 'hyWrite', maskUnits: 'userSpaceOnUse', x: -2000, y: -2000, width: 5000, height: 5000 }, defs);
  el('rect', { x: -2000, y: -2000, width: 5000, height: 5000, fill: 'url(#hyWriteGrad)' }, wm);

  const [zA = '', zB = '', zC = ''] = p.title || [];
  const lines = (p.lines && p.lines.length ? p.lines : ['VESPER', 'LAMENTLIT’S']).slice(0, 2);
  const script = p.script || 'Hypnagos';
  const A = 70; // 「凄煌的」的字号
  const Bz = 150; // 「浅眠屿」的字号
  const gBig = el('g', {}, base);
  const gTop = el('g', {}, base);
  const gSig = el('g', { mask: 'url(#hyWrite)' }, base);
  const gOrn = el('g', { class: 'lk-orn' }, base); // 竖线、红菱、小字、小月、星：随标题一起淡进来
  // 中文：每个字一个 .gl（出场时逐字显现、光波扫过时亮一下，见 main.css 的 .lockup .gl），整体淡一点
  const glyphs = [];
  const zhLayer = (parent) => el('g', { style: `opacity:${ZH_OPACITY}` }, parent);
  const wrap = (layer, run) => run.map((t) => {
    const g = el('g', { class: 'gl' }, layer);
    g.append(t.el);
    glyphs.push(g);
    t.g = g;
    return t;
  });

  // 上：「凄煌的」
  const topLayer = zhLayer(gTop);
  const topItems = [...zA].map((ch, i) => ({ ch, family: F.zh, size: A, weight: 600, gap: i ? A * 0.06 : undefined }));
  for (const ch of zB) topItems.push({ ch, family: F.zh, size: A * 0.56, weight: 500, gap: A * 0.1, align: 'bottom', fill: C.boneDim });
  const top = wrap(topLayer, zhRun(topLayer, topItems, 0, 0, B));
  const tz = span(top);
  // 右边：一道竖线、顶上一颗红菱、两行小字；小月跟在第一行后面，右边差不多和第二行齐
  const bx = tz.x1 + 26;
  hair(gOrn, bx - 11, tz.y0 + 4, bx - 11, tz.y1, vgrad(defs, id('vr'), tz.y0, tz.y1, [[0, C.hi, 0.8], [1, C.lilac, 0.1]]), 0.9);
  const gemTop = el('g', { class: 'lk-gemp' }, gOrn);
  gem(gemTop, bx - 11, tz.y0 - 3, 4.4);
  const gems = [{ el: gemTop, x: bx - 11, y: tz.y0 - 3 }];
  const cap = { family: F.en, size: 15.5, weight: 600, ls: 3.6, fill: C.small };
  const caps = lines.map((s, i) => text(gOrn, s, bx, tz.y0 + (i ? 46 : 21), cap, B));
  const l1 = caps[0];
  const l2 = caps[1] || caps[0];
  cluster(gOrn, 'moon', Math.max(l1.x1 + 14, l2.x1 - 18), tz.y0 + 15, 0.9, B);

  // 下：「浅眠屿」放到最大
  const bigLayer = zhLayer(gBig);
  const items = [...zC].map((ch) => ({ ch, family: F.cl, size: Bz, gap: Bz * 0.04 }));
  const k0 = ink(items[0].ch, items[0]);
  const big = wrap(bigLayer, zhRun(bigLayer, items, tz.x0 - k0.l, tz.y1 + 20 - k0.t, B));
  const bz = span(big);
  const extras = []; // 补块、流星拖尾：灯下的字也要有它们

  // 「浅」：右上那一点 → 外白内红的菱形；最下面那一横去掉（仙人掌古典宋是日文三横的写法，中文是两横）
  const q = big.find((g) => g.el.textContent === '浅');
  if (q) {
    const Pq = parts('浅', q.o);
    const dotC = partNear(Pq, 0.77, 0.08);
    const db = partBox(q, Pq, dotC);
    const bar = barItem(Pq, bigPartRightOf(Pq, 0.4), 0.3, 1.0, 0.56);
    hideMany(defs, id('q'), q, Pq, [{ comp: dotC }, bar]);
    for (const poly of bar.patches) {
      extras.push(el('path', { d: `M${poly.map(([px, py]) => toSvg(q, Pq, px, py).map(r2).join(' ')).join('L')}Z`, fill: C.bone }, q.g));
    }
    const rr = Math.max(db.w, db.h) * 0.56;
    const gg = el('g', { class: 'lk-gemp' }, gOrn);
    const g2 = el('g', { style: `filter:drop-shadow(0 0 3px ${GEM_DOT.glow})` }, gg);
    el('path', { d: diamond(db.cx, db.cy, rr, 0.6), fill: GEM_DOT.fill, opacity: GEM_DOT.op }, g2);
    el('path', { d: diamond(db.cx, db.cy, rr * 0.45, 0.6), fill: GEM_DOT.core }, g2);
    gems.push({ el: gg, x: db.cx, y: db.cy });
  }

  // 「屿」：中间那一横整条换成一笔新画的线 → 出了字飞成流星的拖尾，尽头一颗小星
  let pingAt = null;
  const yu = big.find((g) => g.el.textContent === '屿');
  if (yu) {
    const Py = parts('屿', yu.o);
    const met = strokeToMeteor(defs, id('m'), yu, Py, partNear(Py, 0.6, 0.64), yu.g, gOrn, Bz * 1.02, 13);
    hideMany(defs, id('y'), yu, Py, [met.item]);
    extras.push(yu.g.lastElementChild);
    B.add(met.x0, met.y0, met.x1, met.y1);
    pingAt = met.head;
  }

  // 签名：Hypnagos（玫瑰红）压在大字右下角；大字在签名四周让出一道缝（这道缝也跟着签名一起被「写」出来）
  const ho = { family: F.pinyon, size: 98, fill: grad(defs, id('rose'), ROSE), script: true };
  const hk = ink(script, ho);
  const sig = text(gSig, script, bz.x1 + 30 - hk.r, bz.y1 + 12, ho, B);
  const edge = sig.el.cloneNode(true); // 光波扫过时轮廓上那一下亮光（main.css 的 .lk-edge，--lhit）
  edge.setAttribute('class', 'lk-edge');
  edge.style.fill = 'none';
  gSig.append(edge);
  gBig.setAttribute('mask', knock(defs, id('ko'), [sig], 7, [], 'url(#hyWrite)'));
  cluster(gOrn, 'spark', bz.x0 + 20, bz.y1 + 36, 0.9, B); // 「浅」左下两颗四角星

  // 画布范围、大小：整张按 --S（main.css 的 .lockup）等比缩放，最宽 4 个 --S、最高 2.35 个 --S
  const pad = 14;
  const view = [B.x0 - pad, B.y0 - pad, B.x1 - B.x0 + pad * 2, B.y1 - B.y0 + pad * 2].map(r2);
  for (const s of [base, hover]) {
    s.setAttribute('viewBox', view.join(' '));
    s.setAttribute('preserveAspectRatio', 'xMinYMin meet');
  }
  base.style.setProperty('--n', String(glyphs.length));
  glyphs.forEach((g, i) => g.style.setProperty('--i', String(i)));
  const aspect = view[2] / view[3];
  const w = Math.min(4.0, 2.35 * aspect);
  host.style.setProperty('--lkW', w.toFixed(4));
  host.style.setProperty('--lkH', (w / aspect).toFixed(4));

  // 光标移上来时的呼应（上面那一张）：灯下的字（每个字一份更亮的副本，只在光标附近那一圈露出来）、流星头闪一下
  const hdefs = el('defs', {}, hover);
  const lg = el('radialGradient', { id: 'lkLampGrad', gradientUnits: 'userSpaceOnUse', cx: -999, cy: -999, r: 118 }, hdefs);
  el('stop', { offset: 0, 'stop-color': '#fff', 'stop-opacity': 1 }, lg);
  el('stop', { offset: 0.42, 'stop-color': '#fff', 'stop-opacity': 0.58 }, lg);
  el('stop', { offset: 1, 'stop-color': '#fff', 'stop-opacity': 0 }, lg);
  const lm = el('mask', { id: 'lkLamp', maskUnits: 'userSpaceOnUse', x: view[0] - 200, y: view[1] - 200, width: view[2] + 400, height: view[3] + 400 }, hdefs);
  el('rect', { x: view[0] - 200, y: view[1] - 200, width: view[2] + 400, height: view[3] + 400, fill: 'url(#lkLampGrad)' }, lm);
  const lamp = el('g', { class: 'lk-lamp', mask: 'url(#lkLamp)', style: 'opacity:0' }, hover);
  const glow = el('g', { class: 'lk-lamp-glow' }, lamp);
  for (const t of [...top, ...big, ...caps]) {
    const c = t.el.cloneNode(true);
    c.style.fill = '#fff3f7';
    glow.append(c);
  }
  for (const e of extras) glow.append(e.cloneNode(true));
  glow.append(sig.el.cloneNode(true));
  let ping = null;
  if (pingAt) {
    ping = star(hover, pingAt[0], pingAt[1], 11, 0);
    ping.setAttribute('class', 'lk-star lk-ping');
  }

  host.append(base, hover);
  return {
    base, hover, view, sig: sig.el, glyphs,
    parts: [...top.map((t) => t.el), ...big.map((t) => t.el), ...extras, ...caps.map((t) => t.el), sig.el, gOrn],
    gems, ping, pingAt, lamp, lampGrad: lg, grad: wg,
  };
}
