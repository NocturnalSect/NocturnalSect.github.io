// 海（v8）：浅眠屿四周的海面。
//
//   · 水面：靠近海平线的地方映着天边的雾光，浅一点；越往近处越暗
//   · 倒影：远处的小岛、灯塔、大教堂都倒映在水里，随水波一条条轻轻错动（越远离岸边，错得越开）
//   · 碎光：窗里的灯、码头的灯、灯塔的灯在水里拖出一道道断续的光；月亮在水面上铺出一条碎银的路；
//          灯塔的光转到正对着你时，它脚下的水也跟着亮一下；光标那盏灯照到的水面也会闪
//   · 涟漪：光标在海面上划过，水面漾开一圈圈扁扁的涟漪；点一下更大（倒影也跟着晃一阵）；偶尔自己泛起一圈，像有鱼
//   · 睁眼的那圈光波扫过海面时，水面上的碎光跟着一闪
//   · 她睡着（浅眠）时，海也静一点：倒影错动得小、碎光闪得慢；熄灯以后星星更亮，水面上的碎光也更亮一点
// 由 ground.js 按远近穿插着画（远处的岛 → 它的倒影 → 更近的水面 → 灯塔 → ……），所以近处的岛会挡住它后面的水光。
import { TAU, clamp, lerp, rng } from './util.js';

/** 正态分布的随机数（Box–Muller）：月光、灯光的碎光往中间聚 */
const gauss = (r) => Math.sqrt(-2 * Math.log(Math.max(1e-6, r()))) * Math.cos(TAU * r());

export class Sea {
  constructor() {
    this.t = 0;
    this.tt = 0;     // 水的「时间」：她睡着时走得慢一点
    this.calm = 0;   // 她睡着的程度（平滑过的）
    this.stir = 0;   // 点一下海面后，倒影晃得更厉害一阵
    this.ripples = [];
    this.mirrors = {};
    this.glints = [];
    this.moonGlints = [];
    this.lampGlints = [];
    this.nextDrop = 5;
    this.boat = null;   // 偶尔一只小船：船头挑着一盏灯，船尾坐着一个披着斗篷的摆渡人，慢慢划过远处的海面
    this.nextBoat = 24;
    this.trail = 0;  // 光标在海面上走过的距离：每走一段漾开一圈
    this.px = null;
    this.py = null;
    this.g = null;
  }

  /** g = Ground：用它的尺寸、海平线、各层剪影（窗口大小变了要重建） */
  build(g) {
    this.g = g;
    const { W } = g;
    const r = rng(7741);
    const mk = (v, extra) => ({ v, y: this.yAt(v), ph: r() * TAU, sp: lerp(0.7, 2.4, r()), len: lerp(0.55, 1.45, r()), ...extra });
    // 水面上到处都有的一点碎光（映着星空）
    this.glints = [];
    for (let i = 0; i < 260; i++) this.glints.push(mk(r(), { x: r() * W }));
    // 月光铺出的那条路：横坐标相对月亮，近处更宽
    this.moonGlints = [];
    for (let i = 0; i < 160; i++) this.moonGlints.push(mk(Math.pow(r(), 0.85), { g: gauss(r) }));
    // 灯塔脚下的光：横坐标相对灯塔
    this.lampGlints = [];
    for (let i = 0; i < 70; i++) this.lampGlints.push(mk(r(), { g: gauss(r) }));
    for (const arr of [this.glints, this.moonGlints, this.lampGlints]) arr.sort((a, b) => a.y - b.y);
    // 倒影：把各层剪影上下翻过来、压暗，离岸越远越淡
    this.mirrors = {};
    for (const id of ['far', 'mid', 'near']) {
      const L = g.layers[id];
      const m = L && this.mirror(L);
      if (m) this.mirrors[id] = m;
    }
    this.ripples.length = 0;
    this.boat = null; // 窗口大小变了：海平线挪了，船也重新来
  }

  /** 水面上深度 v（0 = 海平线，1 = 画面底边）处的屏幕纵坐标：越近，同样的深度在屏幕上占得越多 */
  yAt(v) {
    const { H, hz } = this.g;
    return hz + 1 + (H - hz) * Math.pow(v, 1.55);
  }

  depthAt(y) {
    const { H, hz } = this.g;
    return Math.pow(clamp((y - hz - 1) / (H - hz)), 1 / 1.55);
  }

  /** 这一点是不是落在看得见的海面上（海平线以下、栏杆以上） */
  onWater(x, y) {
    const g = this.g;
    return !!g && g.opt.gothic > 0 && y > g.hz + 3 && y < g.railY - 2 && x >= 0 && x <= g.W;
  }

  mirror(L) {
    const { dpr, H, W } = this.g;
    const depth = Math.min(L.depth, H - L.wl + 2);
    if (depth < 4) return null;
    const x0 = Math.max(0, Math.floor(L.x0));
    const x1 = Math.min(W, Math.ceil(L.x1));
    if (x1 - x0 < 4) return null;
    const w = Math.max(1, Math.round((x1 - x0) * dpr));
    const h = Math.max(1, Math.round(depth * dpr));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    // 取水线以上 depth 高的那一段，上下翻过来：水线落在倒影的第一行
    g.save();
    g.translate(0, h);
    g.scale(1, -1);
    g.drawImage(L.c, x0 * dpr, (L.wl - depth - L.top) * dpr, w, h, 0, 0, w, h);
    g.restore();
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = L.tint; // 倒影比实物更暗、更冷
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'destination-in';
    const fade = g.createLinearGradient(0, 0, 0, h);
    fade.addColorStop(0, 'rgba(0,0,0,0.92)');
    fade.addColorStop(0.45, 'rgba(0,0,0,0.5)');
    fade.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = fade;
    g.fillRect(0, 0, w, h);
    return { c, x0, wl: L.wl, depth, ph: Math.random() * TAU, step: L.step || 3, alpha: L.ralpha || 0.8 };
  }

  /** 涟漪：k 越大圈越大；quiet = 自己泛起的那种，更淡 */
  spawn(x, y, k = 1, quiet = false) {
    const v = this.depthAt(y);
    const u = this.g.u;
    if (this.ripples.length > 28) this.ripples.shift();
    this.ripples.push({
      x, y, v, t: 0,
      T: lerp(1.7, 2.9, v) * (0.8 + 0.3 * k),
      R: (1.3 + 7 * v) * u * (0.55 + 0.75 * k),
      rings: k > 1.2 ? 3 : 2,
      a: (quiet ? 0.2 : 0.36) * Math.min(1.5, 0.6 + 0.5 * k),
      flat: 0.12 + 0.2 * v, // 越远越扁
      big: k > 1.2,
    });
  }

  /** 点一下海面：一圈大的涟漪，倒影晃一阵 */
  poke(x, y) {
    if (!this.onWater(x, y)) return false;
    this.spawn(x, y, 1.7);
    this.stir = Math.min(1.6, this.stir + 0.9);
    return true;
  }

  update(dt, ptr, env) {
    if (!this.g) return;
    this.t += dt;
    this.calm += ((env.doze || 0) - this.calm) * (1 - Math.exp(-1.2 * dt));
    this.tt += dt * (1 - 0.5 * this.calm);
    this.stir = Math.max(0, this.stir - dt * 0.55);
    // 光标在海面上划过：每走一段漾开一圈（只在首页常态）
    const live = env.ambient && ptr && ptr.seen && ptr.inside;
    if (live && this.onWater(ptr.x, ptr.y)) {
      if (this.px != null) this.trail += Math.hypot(ptr.x - this.px, ptr.y - this.py);
      if (this.trail > lerp(30, 72, this.depthAt(ptr.y))) {
        this.trail = 0;
        this.spawn(ptr.x, ptr.y, 0.7);
      }
    } else {
      this.trail = 0;
    }
    if (live) {
      this.px = ptr.x;
      this.py = ptr.y;
    } else {
      this.px = null;
    }
    // 偶尔自己泛起一圈（像有鱼，或一滴夜露）
    if (env.ambient && (this.nextDrop -= dt) <= 0) {
      this.nextDrop = lerp(3, 8, Math.random()) * (1 + this.calm);
      const y = this.yAt(lerp(0.05, 0.75, Math.random()));
      if (y < this.g.railY - 4) this.spawn(Math.random() * this.g.W, y, 0.45, true);
    }
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.t += dt;
      if (rp.t > rp.T + rp.rings * 0.4) this.ripples.splice(i, 1);
    }
    // 小船：首页常态时，每隔一两分钟从一边划到另一边（要划两三分钟）
    if (env.ambient && this.g.opt.boats > 0 && !this.boat && (this.nextBoat -= dt) <= 0) this.spawnBoat();
    const B = this.boat;
    if (B) {
      B.t += dt;
      B.x += B.vx * dt;
      if (B.x < -8 * this.g.u || B.x > this.g.W + 8 * this.g.u) {
        this.boat = null;
        this.nextBoat = lerp(60, 140, Math.random());
      }
    }
  }

  spawnBoat() {
    const { W, H, u } = this.g;
    const dir = Math.random() < 0.5 ? 1 : -1;
    const v = lerp(0.07, 0.15, Math.random()); // 离海平线不远
    this.boat = {
      dir, v, y: this.yAt(v), t: 0, ph: Math.random() * TAU,
      x: dir > 0 ? -6 * u : W + 6 * u,
      vx: dir * lerp(9, 14, Math.random()) * (H / 1080),
    };
  }

  /** 小船：剪影（船身、摆渡人、桨、挑灯的竿）+ 船头那盏灯 + 灯在水里的倒影 + 船尾拖出的几道水纹 */
  drawBoat(ctx, B, env) {
    const u = this.g.u;
    const a = env.a;
    const s = u * (0.5 + 0.9 * B.v);
    const d = B.dir;
    const x = B.x + env.off.far[0];
    const y = B.y + env.off.far[1] + Math.sin(B.t * 1.3 + B.ph) * 0.1 * s; // 随波轻轻起伏
    const tt = this.tt;
    // 船尾拖出的水纹
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 1; i <= 3; i++) {
      ctx.fillStyle = `rgba(214,200,255,${(0.16 * a * (1 - i / 4)).toFixed(3)})`;
      ctx.fillRect(x - d * (1.8 + i * 1.3) * s - (0.6 + 0.3 * i) * s, y + (0.32 + 0.1 * i) * s, (1.2 + 0.6 * i) * s, 1);
    }
    // 船头那盏灯在水里的倒影
    const lx = x + d * 1.62 * s;
    const ly = y - 1.22 * s;
    for (let i = 0; i < 4; i++) {
      const hw = (0.22 + 0.12 * i) * s * (0.7 + 0.3 * Math.sin(tt * 2.6 + B.ph + i));
      ctx.fillStyle = `rgba(255,200,140,${(0.4 * a * (1 - i / 5)).toFixed(3)})`;
      ctx.fillRect(lx - hw + Math.sin(tt * 2 + i * 1.4) * 0.15 * s, y + (0.55 + 0.42 * i) * s, hw * 2, 1);
    }
    ctx.globalCompositeOperation = 'source-over';
    // 剪影
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(d, 1);
    ctx.rotate(Math.sin(B.t * 1.1 + B.ph) * 0.035);
    const p = new Path2D();
    p.moveTo(-1.75 * s, -0.32 * s); // 船身
    p.quadraticCurveTo(-1.5 * s, 0.36 * s, 0, 0.38 * s);
    p.quadraticCurveTo(1.45 * s, 0.34 * s, 1.9 * s, -0.62 * s);
    p.lineTo(1.5 * s, -0.24 * s);
    p.lineTo(-1.4 * s, -0.2 * s);
    p.closePath();
    p.moveTo(-1.08 * s, -0.2 * s); // 披着斗篷的摆渡人
    p.quadraticCurveTo(-1.0 * s, -1.2 * s, -0.66 * s, -1.5 * s);
    p.quadraticCurveTo(-0.34 * s, -1.22 * s, -0.26 * s, -0.2 * s);
    p.closePath();
    p.rect(1.24 * s, -1.6 * s, 0.09 * s, 1.36 * s); // 挑灯的竿
    p.rect(1.24 * s, -1.6 * s, 0.42 * s, 0.08 * s);
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(170,150,232,0.45)';
    ctx.translate(0.6, -0.6);
    ctx.fill(p);
    ctx.translate(-0.6, 0.6);
    ctx.fillStyle = 'rgb(24,16,40)';
    ctx.fill(p);
    ctx.strokeStyle = 'rgb(24,16,40)'; // 桨
    ctx.lineWidth = Math.max(1, 0.08 * s);
    ctx.beginPath();
    ctx.moveTo(-0.55 * s, -0.85 * s);
    ctx.lineTo(-1.95 * s, 0.45 * s);
    ctx.stroke();
    ctx.restore();
    ctx.globalAlpha = 1;
    // 船头的灯
    ctx.globalCompositeOperation = 'lighter';
    const gr = 1.5 * s;
    const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, gr);
    g.addColorStop(0, `rgba(255,214,160,${0.5 * a})`);
    g.addColorStop(0.35, `rgba(255,170,120,${0.14 * a})`);
    g.addColorStop(1, 'rgba(255,150,110,0)');
    ctx.fillStyle = g;
    ctx.fillRect(lx - gr, ly - gr, gr * 2, gr * 2);
    ctx.fillStyle = `rgba(255,236,200,${0.95 * a})`;
    ctx.beginPath();
    ctx.arc(lx, ly, Math.max(0.9, 0.16 * s), 0, TAU);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  /** 水面本身 + 月亮在水里的那一大片柔光 + 海平线那道细细的亮线 */
  drawWater(ctx, env) {
    const { W, H, hz, u } = this.g;
    const top = hz + env.off.far[1];
    const a = env.a;
    const g = ctx.createLinearGradient(0, top, 0, H);
    g.addColorStop(0, 'rgb(66,51,106)');
    g.addColorStop(0.07, 'rgb(48,37,82)');
    g.addColorStop(0.45, 'rgb(31,23,57)');
    g.addColorStop(1, 'rgb(12,8,22)');
    ctx.globalAlpha = a;
    ctx.fillStyle = g;
    ctx.fillRect(-2, top, W + 4, H - top + 2);
    ctx.globalAlpha = 1;
    // 月光：水面上一大片竖长的柔光，碎银的路就铺在它上面
    const M = env.moon;
    if (M && env.moonA > 0.01) {
      const w = M.r * 2.6;
      const h = H - top;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(M.x, top + h * 0.18);
      ctx.scale(1, h / w);
      const rg = ctx.createRadialGradient(0, 0, 0, 0, 0, w);
      rg.addColorStop(0, `rgba(176,160,250,${0.075 * env.moonA * a * (1 + 0.4 * env.dark)})`);
      rg.addColorStop(0.5, `rgba(150,130,230,${0.03 * env.moonA * a})`);
      rg.addColorStop(1, 'rgba(140,120,220,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(-w, -w, 2 * w, 2 * w);
      ctx.restore();
    }
    // 海平线：一道很细的亮线（中间亮、两头淡）
    const hl = ctx.createLinearGradient(0, 0, W, 0);
    hl.addColorStop(0, 'rgba(176,156,236,0.05)');
    hl.addColorStop(0.5, `rgba(196,176,246,${0.26 * a})`);
    hl.addColorStop(1, `rgba(176,156,236,${0.16 * a})`);
    ctx.fillStyle = hl;
    ctx.fillRect(0, top - 0.5, W, Math.max(1, 0.1 * u));
  }

  /** 海平线上的一层薄雾：远处小岛的脚没在里面 */
  drawMist(ctx, env) {
    const { W, hz, u } = this.g;
    const y = hz + env.off.far[1];
    const g = ctx.createLinearGradient(0, y - 3.2 * u, 0, y + 2.2 * u);
    g.addColorStop(0, 'rgba(72,56,114,0)');
    g.addColorStop(0.6, `rgba(72,56,114,${0.42 * env.a})`);
    g.addColorStop(1, 'rgba(72,56,114,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, y - 3.2 * u, W, 5.4 * u);
  }

  /** 一层剪影的倒影：一条条横着切开，各自随水波错开一点 */
  drawReflection(ctx, id, env) {
    const R = this.mirrors[id];
    if (!R || env.a < 0.01) return;
    const off = env.off[id];
    const { dpr, H } = this.g;
    const wob = (1 - 0.6 * this.calm) * (1 + this.stir);
    const tt = this.tt;
    const step = R.step;
    const sw = R.c.width;
    const dw = sw / dpr;
    ctx.globalAlpha = env.a * R.alpha;
    for (let j = 0; j < R.depth; j += step) {
      const y = R.wl + off[1] + j;
      if (y > H) break;
      const f = j / R.depth;
      const dx = (Math.sin(j * 0.21 - tt * 1.6 + R.ph) * (0.3 + 2.6 * f) + Math.sin(j * 0.057 + tt * 0.7 + R.ph) * 1.3 * f) * wob;
      const h = Math.min(step, R.depth - j);
      ctx.drawImage(R.c, 0, j * dpr, sw, h * dpr, R.x0 + off[0] + dx, y, dw, h);
    }
    ctx.globalAlpha = 1;
  }

  /** 灯在水里的倒影：一串断续的、横着的碎光，随水波左右错动（lights 里 layer 相同、k > 0 的才画） */
  drawStreaks(ctx, lights, id, wl, off, a) {
    if (a < 0.01) return;
    const { u, H } = this.g;
    const tt = this.tt;
    const wob = (1 - 0.6 * this.calm) * (1 + this.stir);
    const top = wl + off[1] + 1;
    ctx.globalCompositeOperation = 'lighter';
    for (const L of lights) {
      if (L.layer !== id) continue;
      const k = L.k * a;
      if (k < 0.02) continue;
      const quay = L.kind === 'quay';
      const n = quay ? 5 : 3;
      const gap = (id === 'far' ? 0.42 : 0.6) * u;
      const x = L.x + off[0];
      const ym = top + (wl - L.y) * 0.9;
      for (let i = 0; i < n; i++) {
        const y = ym + (i - 0.6) * gap;
        if (y < top || y > H) continue;
        const hw = Math.max(0.6, L.w * (quay ? 1.3 : 0.8)) * (1 + 0.5 * i) * (0.7 + 0.3 * Math.sin(tt * 2.3 + L.ph + i * 1.7));
        const dx = Math.sin(tt * 1.9 + L.ph * 2 + i * 1.3) * (0.15 + 0.14 * i) * u * wob;
        ctx.fillStyle = `rgba(255,${quay ? 200 : 186},${quay ? 140 : 128},${Math.min(1, k * 0.5 * (1 - i / (n + 1))).toFixed(3)})`;
        ctx.fillRect(x + dx - hw, y, hw * 2, i ? 1 : 1.4);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  /**
   * 水面上纵坐标落在 [y0, y1) 里的东西：碎光、月光的路、灯塔脚下的光、光标那盏灯的倒影、涟漪。
   * ground.js 在两座岛之间调用它几次，这样近处的岛会挡住它后面的水光。
   */
  drawSurface(ctx, env, y0, y1) {
    const g = this.g;
    if (!g || env.a < 0.01) return;
    const { u, hz } = g;
    const a = env.a;
    const tt = this.tt;
    const sky = env.sky;
    const lampOn = env.lampOn;
    const waving = env.waving;
    const ox = env.off.far[0];
    const oy = env.off.far[1];
    const pokes = this.ripples.filter((rp) => rp.big);
    // 点一下海面时，那圈大涟漪经过的碎光会亮一下
    const ring = (x, y) => {
      let b = 0;
      for (const rp of pokes) {
        const k = rp.t / rp.T;
        if (k >= 1) continue;
        const rr = rp.R * (1 - Math.pow(1 - k, 2.2));
        const d = Math.hypot(x - rp.x, (y - rp.y) / rp.flat) - rr;
        if (d > -1.2 * u && d < 1.2 * u) b += (1 - k) * (1 - Math.abs(d) / (1.2 * u));
      }
      return b;
    };
    ctx.globalCompositeOperation = 'lighter';

    // 1) 到处都有的一点碎光；光标那盏灯、光波、大涟漪经过的地方更亮
    ctx.fillStyle = 'rgb(214,200,255)';
    for (const p of this.glints) {
      if (p.y < y0) continue;
      if (p.y >= y1) break;
      const x = p.x + ox + Math.sin(tt * 0.6 + p.ph) * 0.35 * u * p.v;
      const y = p.y + oy;
      const tw = 0.5 + 0.5 * Math.sin(tt * p.sp + p.ph);
      let k = 0.07 * tw * tw * tw * (1 + 0.7 * env.dark);
      if (lampOn) k += 0.9 * sky.lampBoost(x, y) * (0.3 + 0.7 * tw);
      if (waving) k += 1.2 * sky.waveBoost(x, y) * (0.4 + 0.6 * tw);
      if (pokes.length) k += 0.8 * ring(x, y);
      k *= a;
      if (k < 0.015) continue;
      const len = (0.35 + 1.9 * p.v) * u * p.len * (0.55 + 0.45 * tw);
      ctx.globalAlpha = Math.min(1, k);
      ctx.fillRect(x - len / 2, y, len, p.v > 0.55 ? 1.5 : 1);
    }

    // 2) 月光铺出的碎银的路
    const M = env.moon;
    if (M && env.moonA > 0.01) {
      ctx.fillStyle = 'rgb(238,232,255)';
      for (const p of this.moonGlints) {
        if (p.y < y0) continue;
        if (p.y >= y1) break;
        const spread = M.r * (0.3 + 1.6 * p.v);
        const x = M.x + p.g * spread + Math.sin(tt * 0.8 + p.ph) * 0.4 * u * p.v;
        const y = p.y + oy;
        const tw = 0.5 + 0.5 * Math.sin(tt * p.sp * 1.3 + p.ph);
        const core = Math.exp(-0.5 * p.g * p.g);
        let k = env.moonA * (0.12 + 0.6 * tw * tw) * (0.35 + 0.65 * core) * (1 + 0.5 * env.dark);
        if (waving) k += 0.8 * sky.waveBoost(x, y);
        if (pokes.length) k += 0.6 * ring(x, y);
        k *= a;
        if (k < 0.015) continue;
        const len = (0.5 + 2.6 * p.v) * u * p.len * (0.5 + 0.5 * tw);
        ctx.globalAlpha = Math.min(1, k);
        ctx.fillRect(x - len / 2, y, len, p.v > 0.5 ? 1.5 : 1);
      }
    }

    // 3) 灯塔脚下的光：只在它前面的水上；灯转到正对着你时更亮
    const LH = env.lighthouse;
    if (LH && LH.k > 0.01) {
      ctx.fillStyle = 'rgb(255,214,160)';
      const lo = Math.max(y0, LH.wl);
      for (const p of this.lampGlints) {
        if (p.y < lo) continue;
        if (p.y >= y1) break;
        const x = LH.x + p.g * (0.5 + 2.4 * p.v) * u + Math.sin(tt * 0.9 + p.ph) * 0.3 * u * p.v;
        const y = p.y + oy;
        const tw = 0.5 + 0.5 * Math.sin(tt * p.sp * 1.5 + p.ph);
        const k = LH.k * a * (0.08 + 0.3 * tw * tw + 0.75 * LH.flash) * Math.exp(-0.5 * p.g * p.g);
        if (k < 0.015) continue;
        const len = (0.4 + 2 * p.v) * u * p.len * (0.5 + 0.5 * tw);
        ctx.globalAlpha = Math.min(1, k);
        ctx.fillRect(x - len / 2, y, len, 1.2);
      }
    }

    // 4) 光标那盏灯落在水面上：一团扁扁的柔光
    const L = sky.lamp;
    if (lampOn && L.y >= y0 && L.y < y1 && L.y > hz + 2 && L.y < g.railY) {
      const v = this.depthAt(L.y);
      const rx = sky.lampR * (0.55 + 0.5 * v);
      const ry = rx * (0.12 + 0.2 * v);
      ctx.save();
      ctx.translate(L.x, L.y);
      ctx.scale(1, ry / rx);
      const rg = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      rg.addColorStop(0, `rgba(255,170,200,${0.09 * L.on * a})`);
      rg.addColorStop(0.5, `rgba(220,130,200,${0.035 * L.on * a})`);
      rg.addColorStop(1, 'rgba(180,120,230,0)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = rg;
      ctx.fillRect(-rx, -rx, 2 * rx, 2 * rx);
      ctx.restore();
    }

    // 5) 小船（在它那一段水面上；近处的岛会挡住它）
    const B = this.boat;
    if (B && B.y >= y0 && B.y < y1) {
      ctx.globalAlpha = 1;
      this.drawBoat(ctx, B, env);
      ctx.globalCompositeOperation = 'lighter';
    }

    // 6) 涟漪：扁扁的椭圆，一圈接一圈地漾开、变淡
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1;
    for (const rp of this.ripples) {
      if (rp.y < y0 || rp.y >= y1) continue;
      for (let i = 0; i < rp.rings; i++) {
        const k = (rp.t - i * 0.4) / rp.T;
        if (k <= 0 || k >= 1) continue;
        const rr = rp.R * (1 - Math.pow(1 - k, 2.2)) * (1 - 0.18 * i);
        const al = rp.a * Math.pow(1 - k, 1.6) * (i ? 0.65 : 1) * a * (1 + (lampOn ? 1.2 * sky.lampBoost(rp.x, rp.y) : 0));
        if (al < 0.01) continue;
        ctx.strokeStyle = `rgba(222,210,255,${Math.min(1, al).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(rp.x, rp.y, Math.max(0.5, rr), Math.max(0.3, rr * rp.flat), 0, 0, TAU);
        ctx.stroke();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}
