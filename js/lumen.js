// 光（v6）：画在角色之上的一层光。凡是落在她身上的光，形状都跟着她此刻的轮廓走（每一帧从角色画布上取），不是贴上去的图。
//
//   · 眼中的光（glint）：出场睁眼时落在两只瞳孔上（位置取自模型里虹膜网格的实时顶点，会跟着视线走）。
//       亮度跟着眼皮睁开的程度走，不是凭空冒出来的；向外拉出一道很细的光芒，越亮越长；几粒细小的鳞光从眼里飘出去。
//   · 瞳中映光（reflect）：首页常态里，光标是夜里的一盏小灯——她看向它时，两只瞳孔里各映出一点菱形的小光，
//       位置偏向光标那一侧，离她越近越清楚；眨眼、闭眼时跟着眼皮一起消失。
//   · 脸上的光（faceGlow）：睁眼那一刻，光从两眼之间漫到脸与头发上，很快褪去。
//   · 光波落在她身上的那一段（ripple）：和背景里的波前是同一圈，只是按她的轮廓画——所以光是「扫过她」，不是蒙在画面上。
//   · 逆光描边（rim）：v5 的效果，v6 默认关掉（config.js → light.rim = 0）。
// 这层画布用「滤色」叠在角色上：只会提亮，不会弄脏她本来的颜色。
import { TAU, clamp, lerp, rng } from './util.js';

const Q = 0.5; // 轮廓计算用的分辨率（相对 CSS 像素）；光本来就是柔的，半分辨率足够
const PAD = 24; // 轮廓四周留的边（把角色在画面边缘被裁掉的部分延伸出去，免得画面边缘也被当成「外缘」）

export class Lumen {
  constructor(canvas, { stage, sky, cfg }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.stage = stage;
    this.sky = sky;
    this.ring = cfg.model.landmarks.ring;
    this.faceZone = cfg.model.landmarks.faceZone;
    this.opt = { rim: 0, rimWidth: 5, breathe: 0.06, reflect: 1, ...cfg.light };
    this.canFilter = typeof this.ctx.filter === 'string';
    // 由 intro / main 每帧写入
    this.rim = 0;        // 描边的出现程度 0..1（首页常态 = 1）
    this.rimBoost = 0;   // 描边的额外增强（出场的逆光剪影阶段）
    this.glint = 0;      // 眼中之光 0..1
    this.streak = 0;     // 光芒的长度 0..1
    this.spark = 0;      // 打盹醒来时眼里那一下小小的光（自己慢慢消散）
    this.faceGlow = 0;   // 脸上的光 0..1
    this.faceSpread = 0; // 脸上的光漫开的程度 0..1
    this.breath = 0.5;
    this.eyeOpen = [1, 1]; // 两只眼睛睁开的程度（画面左、画面右），由 main 接到 life 上
    this.lamp = { x: 0, y: 0, on: 0, goal: 0 }; // 光标那盏小灯（屏幕坐标；on 0..1）：映在她瞳孔里，也照亮身后的夜空
    this.t = 0;
    this.motes = [];
    this.rand = rng(4242);
    const mk = () => {
      const c = document.createElement('canvas');
      return [c, c.getContext('2d')];
    };
    [this.A, this.a] = mk(); // 轮廓
    [this.B, this.b] = mk(); // 模糊（描边 / 辉光的中间结果）
    [this.C, this.c] = mk(); // 描边
    [this.D, this.d] = mk(); // 落在她身上的光
    this.W = 0;
    this.H = 0;
    this.dpr = 1;
  }

  resize(W, H, dpr) {
    this.W = W;
    this.H = H;
    this.dpr = Math.min(dpr, 1.5);
    this.canvas.width = Math.round(W * this.dpr);
    this.canvas.height = Math.round(H * this.dpr);
    this.wq = Math.ceil(W * Q);
    this.hq = Math.ceil(H * Q);
    for (const c of [this.A, this.B, this.C, this.D]) {
      c.width = this.wq + 2 * PAD;
      c.height = this.hq + 2 * PAD;
    }
  }

  /** 睁眼那一刻：几粒细小的鳞光从两只眼睛里飘出去（画面左边那只往左，右边那只往右） */
  /** 打盹醒来：眼里轻轻一亮，飘出两三粒鳞光 */
  sparkle(k = 0.4) {
    this.spark = Math.max(this.spark, k);
    if (this.irises) this.burst(this.irises, 0.35);
  }

  burst(irises, k = 1) {
    const r = this.rand;
    irises.forEach((e, i) => {
      const dir = i === 0 ? -1 : 1;
      const n = Math.round(8 * k);
      for (let j = 0; j < n; j++) {
        const sp = lerp(40, 240, Math.pow(r(), 1.3)) * (e.r / 32);
        const ang = lerp(-0.6, 0.32, r());
        this.motes.push({
          x: e.x + (r() - 0.5) * e.r * 0.5,
          y: e.y + (r() - 0.5) * e.r * 0.35,
          vx: dir * sp * Math.cos(ang),
          vy: sp * Math.sin(ang) - 10,
          age: -r() * 0.22,
          life: lerp(0.9, 1.9, r()),
          size: lerp(1.4, 3.8, Math.pow(r(), 2)) * Math.max(0.7, e.r / 32),
          rot: r() * TAU,
          spin: (r() - 0.5) * 5,
          violet: r() < 0.3,
        });
      }
    });
  }

  /**
   * 光标那盏小灯：每帧由 main 传入光标位置与是否活跃（在窗口里、最近动过、不在出场中）。
   * 灯亮起 / 熄灭都是缓的。同一个对象也交给 sky，用来照亮身后的夜空。
   */
  setLamp(x, y, active, dt) {
    const L = this.lamp;
    L.x = x;
    L.y = y;
    L.goal = active ? 1 : 0;
    L.on += (L.goal - L.on) * (1 - Math.exp(-(L.goal > L.on ? 5 : 2.2) * dt));
  }

  draw(dt) {
    const { ctx, W, H, dpr, opt } = this;
    if (!W) return;
    this.t += dt;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    this.irises = this.stage.irisScreen();
    const breathK = 1 - opt.breathe * (1 - this.breath);
    const rimA = opt.rim * this.rim * (1 + this.rimBoost + 0.9 * this.sky.pulse) * breathK;
    const ripple = this.sky.waves.some((w) => w.a > 0.01 && w.r > 4);
    const wantRim = rimA > 0.004 && this.canFilter;
    if (wantRim || ripple || this.faceGlow > 0.004) {
      if (this.buildMask()) {
        if (wantRim) this.drawRim(rimA);
        if (ripple || this.faceGlow > 0.004) this.drawOnHer();
      }
    }
    this.drawGlints(dt);
    this.drawReflections();
  }

  /**
   * 瞳中映光：光标那盏小灯映在她的两只瞳孔里——一点菱形的小光（光标本身也是一枚菱形），带一圈很淡的柔光。
   * 位置偏向光标那一侧（像弧面上的反光）；光标离她的脸越近，映得越清楚；眼皮合上时一起消失。
   * 虹膜网格的上半截本来就藏在上眼皮和睫毛下面，所以小光的上下位置要限制在「眼白此刻露在外面的那一段」里，
   * 上沿留出睫毛的厚度、下沿留出下眼皮：光标在很高的地方、她抬眼看时，小光也不会跑到睫毛或眼皮上。
   */
  drawReflections() {
    const k = (this.opt.reflect || 0) * this.lamp.on;
    if (k < 0.01 || !this.irises) return;
    const ctx = this.ctx;
    const st = this.stage;
    const s = st.cam.s;
    const { x: lx, y: ly } = this.lamp;
    const [l, r] = this.irises;
    const H = this.H;
    const dFace = Math.hypot(lx - (l.x + r.x) / 2, ly - (l.y + r.y) / 2);
    const near = 1 - clamp((dFace - 0.1 * H) / (0.75 * H));
    const base = k * lerp(0.3, 1, near * near);
    ctx.globalCompositeOperation = 'lighter';
    this.irises.forEach((e, i) => {
      // 只在眼睛几乎全睁时出现：半闭的时候眼缝太窄，放不下
      const open = this.eyeOpen ? this.eyeOpen[i] : 1;
      const I = base * clamp((open - 0.72) / 0.22);
      if (I < 0.01) return;
      let R = Math.max(5, e.r);
      const Rm = R / s; // 虹膜半径（模型像素）
      const dx = lx - e.x;
      const dy = ly - e.y;
      const d = Math.hypot(dx, dy) || 1;
      const reach = Math.min(1, d / (R * 5));
      // 先在模型坐标里定位置：从虹膜中心偏向光标一侧（横向多、纵向少——露出来的眼睛是扁的）
      let mx = e.mx + (dx / d) * Rm * 0.34 * reach;
      let my = e.my + (dy / d) * Rm * 0.3 * reach;
      const band = st.eyeOpening(i, mx, Rm * 0.22);
      if (band) {
        mx = clamp(mx, band.left + Rm * 0.3, band.right - Rm * 0.3);
        const h = band.bottom - band.top;
        const lo = band.top + h * 0.4; // 上沿往下让出睫毛的厚度
        const hi = band.bottom - h * 0.28; // 下沿往上让出下眼皮
        my = lo < hi ? clamp(my, lo, hi) : (band.top + band.bottom) / 2;
        R = Math.min(R, h * s * 1.05); // 眼缝窄的时候，小光也跟着小一点
      }
      const [x, y] = st.screenOf(mx, my);
      const gr = Math.max(R * 0.55, 9);
      const g = ctx.createRadialGradient(x, y, 0, x, y, gr);
      g.addColorStop(0, `rgba(255,226,236,${0.34 * I})`);
      g.addColorStop(0.4, `rgba(255,140,176,${0.12 * I})`);
      g.addColorStop(1, 'rgba(255,120,160,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - gr, y - gr, gr * 2, gr * 2);
      const tw = 1 + 0.07 * Math.sin(this.t * 3.1 + i * 1.3);
      const hh = Math.max(R * 0.15, 3.2) * tw; // 人物缩小以后眼睛也小了：小光至少要看得出是一枚菱形
      const hw = hh * 0.57;
      ctx.globalAlpha = Math.min(1, 0.95 * I);
      ctx.fillStyle = '#fff6f8';
      ctx.beginPath();
      ctx.moveTo(x, y - hh);
      ctx.lineTo(x + hw, y);
      ctx.lineTo(x, y + hh);
      ctx.lineTo(x - hw, y);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    });
    ctx.globalCompositeOperation = 'source-over';
  }

  /** 角色的轮廓（半分辨率），四周延伸出去一圈 */
  buildMask() {
    const src = this.stage.canvas;
    const sw = src.width;
    const sh = src.height;
    if (!sw || !sh) return false;
    const { a, wq, hq } = this;
    a.clearRect(0, 0, this.A.width, this.A.height);
    a.drawImage(src, 0, 0, sw, sh, PAD, PAD, wq, hq);
    a.drawImage(src, 0, sh - 1, sw, 1, PAD, PAD + hq, wq, PAD); // 下
    a.drawImage(src, 0, 0, sw, 1, PAD, 0, wq, PAD);              // 上
    a.drawImage(src, 0, 0, 1, sh, 0, PAD, PAD, hq);              // 左
    a.drawImage(src, sw - 1, 0, 1, sh, PAD + wq, PAD, PAD, hq);  // 右
    return true;
  }

  drawRim(rimA) {
    const { b, c, A, B, C, H, opt } = this;
    const Aw = A.width;
    const Ah = A.height;
    const blur = Math.max(1.5, opt.rimWidth * (H / 1080) * Q);
    b.clearRect(0, 0, Aw, Ah);
    b.filter = `blur(${blur.toFixed(2)}px)`;
    b.drawImage(A, 0, 0);
    b.filter = 'none';
    // 轮廓 ×（1 − 模糊）
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, Aw, Ah);
    c.drawImage(A, 0, 0);
    c.globalCompositeOperation = 'destination-out';
    c.drawImage(B, 0, 0);
    // 上色：以圆光为中心
    const st = this.stage;
    const [hx, hy] = st.screenOf(this.ring[0], this.ring[1]);
    const R = this.ring[2] * st.cam.s * Q;
    const gx = hx * Q + PAD;
    const gy = hy * Q + PAD;
    // 颜色要饱和：滤色叠在棕发上，淡粉会变成一圈发白的「描边贴纸」，深红才像是被身后的红光照亮
    const g = c.createRadialGradient(gx, gy, 0, gx, gy, R * 1.75);
    g.addColorStop(0, 'rgba(110,70,230,0.3)');
    g.addColorStop(0.36, 'rgba(160,60,215,0.42)');
    g.addColorStop(0.5, 'rgba(235,36,98,0.86)');
    g.addColorStop(0.571, 'rgba(255,62,116,1)'); // 圆环所在
    g.addColorStop(0.68, 'rgba(220,34,92,0.6)');
    g.addColorStop(1, 'rgba(190,28,86,0.14)');
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = g;
    c.fillRect(0, 0, Aw, Ah);
    c.globalCompositeOperation = 'source-over';
    // 辉光：描边再模糊一份
    b.clearRect(0, 0, Aw, Ah);
    b.filter = `blur(${(blur * 2.4).toFixed(2)}px)`;
    b.drawImage(C, 0, 0);
    b.filter = 'none';
    const ctx = this.ctx;
    ctx.globalCompositeOperation = 'lighter';
    // 强度可以超过 1：叠画几次（「变亮」叠加是相加的）
    const put = (img, amount) => {
      for (let left = amount; left > 0.004; left -= 1) {
        ctx.globalAlpha = Math.min(1, left);
        ctx.drawImage(img, PAD, PAD, this.wq, this.hq, 0, 0, this.W, this.H);
      }
    };
    put(B, rimA * 0.7);
    put(C, rimA);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /** 落在她身上的光：脸上的光 + 光波经过的那一段，最后按她的轮廓裁出来 */
  drawOnHer() {
    const { d, A, D } = this;
    const Aw = A.width;
    const Ah = A.height;
    d.globalCompositeOperation = 'source-over';
    d.clearRect(0, 0, Aw, Ah);
    d.globalCompositeOperation = 'lighter';
    const st = this.stage;
    const fA = this.faceGlow;
    // 颜色要饱和、范围要小：淡粉白的光铺在她脸上会像蒙了一层雾；深一点的玫红只在暗处（头发、龙角）显出来
    if (fA > 0.004 && this.irises) {
      const [l, r] = this.irises;
      const cx = ((l.x + r.x) / 2) * Q + PAD;
      const cy = ((l.y + r.y) / 2) * Q + PAD;
      const fr = this.faceZone[0] * st.cam.s * Q;
      const rad = fr * lerp(0.45, 1.25, this.faceSpread);
      const g = d.createRadialGradient(cx, cy, 0, cx, cy, rad);
      g.addColorStop(0, `rgba(255,140,172,${0.14 * fA})`);
      g.addColorStop(0.45, `rgba(240,64,118,${0.1 * fA})`);
      g.addColorStop(1, 'rgba(220,50,110,0)');
      d.fillStyle = g;
      d.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    }
    for (const w of this.sky.waves) {
      if (w.a < 0.01 || w.r < 4) continue;
      const cx = w.x * Q + PAD;
      const cy = w.y * Q + PAD;
      const r = w.r * Q;
      const ww = w.w * Q;
      const inner = Math.max(0, r - ww * 1.6);
      const outer = r + ww * 0.4;
      const at = (x) => clamp((x - inner) / (outer - inner));
      const g = d.createRadialGradient(cx, cy, inner, cx, cy, outer);
      g.addColorStop(0, 'rgba(230,50,110,0)');
      g.addColorStop(at(r - ww * 0.7), `rgba(235,56,112,${0.12 * w.a})`);
      g.addColorStop(at(r - ww * 0.12), `rgba(255,140,176,${0.2 * w.a})`);
      g.addColorStop(1, 'rgba(255,160,190,0)');
      d.fillStyle = g;
      d.beginPath();
      d.arc(cx, cy, outer, 0, TAU);
      d.fill();
    }
    d.globalCompositeOperation = 'destination-in';
    d.drawImage(A, 0, 0);
    d.globalCompositeOperation = 'source-over';
    const ctx = this.ctx;
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(D, PAD, PAD, this.wq, this.hq, 0, 0, this.W, this.H);
    ctx.globalCompositeOperation = 'source-over';
  }

  drawGlints(dt) {
    const ctx = this.ctx;
    this.spark = Math.max(0, this.spark - dt * 0.9);
    const I = Math.max(this.glint, this.spark);
    this.sparkOnly = this.spark > this.glint; // 醒来时的那一下：光芒很短
    ctx.globalCompositeOperation = 'lighter';
    if (I > 0.003 && this.irises) {
      const [l, r] = this.irises;
      const tilt = Math.atan2(r.y - l.y, r.x - l.x);
      // 光芒只往外伸（画面左边那只往左、右边那只往右）：两道光芒不会在鼻梁上连成一条横线
      this.irises.forEach((e, i) => this.glintAt(e.x, e.y, Math.max(6, e.r), I, i === 0 ? tilt + Math.PI : tilt));
    }
    // 鳞光：从眼里飘出去，越飘越慢、慢慢上浮、淡去
    for (let i = this.motes.length - 1; i >= 0; i--) {
      const m = this.motes[i];
      m.age += dt;
      if (m.age >= m.life) {
        this.motes.splice(i, 1);
        continue;
      }
      if (m.age < 0) continue;
      const k = Math.exp(-1.7 * dt);
      m.vx *= k;
      m.vy = m.vy * k - 9 * dt;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.rot += m.spin * dt;
      const f = m.age / m.life;
      const al = Math.pow(1 - f, 1.5) * Math.min(1, m.age * 7);
      if (al < 0.01) continue;
      const z = m.size * (1 - 0.35 * f);
      ctx.globalAlpha = al * 0.5;
      const gs = z * 5;
      const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, gs);
      g.addColorStop(0, m.violet ? 'rgba(190,160,255,0.9)' : 'rgba(255,150,178,0.9)');
      g.addColorStop(1, 'rgba(255,120,160,0)');
      ctx.fillStyle = g;
      ctx.fillRect(m.x - gs, m.y - gs, gs * 2, gs * 2);
      ctx.globalAlpha = al;
      ctx.fillStyle = m.violet ? '#e4dcff' : '#ffe6ec';
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.rot);
      ctx.beginPath();
      ctx.moveTo(0, -z * 1.3);
      ctx.lineTo(z * 0.55, 0);
      ctx.lineTo(0, z * 1.3);
      ctx.lineTo(-z * 0.55, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /**
   * 一只眼睛里的光：柔光 + 向外伸出的细光芒（越亮越长，尾部偏紫）+ 短竖芒 + 一颗缓缓转的四角星 + 白热的芯。
   * out = 光芒伸出去的方向（弧度）。
   */
  glintAt(x, y, ir, I, out) {
    const ctx = this.ctx;
    const u = ir / 32; // 以 1080p 首页时虹膜的半径（约 32 像素）为单位
    const S = this.sparkOnly ? 0.12 : this.streak;
    // 椭圆的光：back = 往回（朝鼻梁）伸多少（占 len 的比例）
    const ell = (len, thick, rot, stops, back = 1) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.scale(1, thick / len);
      const off = len * (1 - back) * 0.5;
      const rad = len * (1 + back) * 0.5;
      const g = ctx.createRadialGradient(0, 0, 0, off, 0, rad);
      for (const [o, c] of stops) g.addColorStop(o, c);
      ctx.fillStyle = g;
      ctx.fillRect(-len, -len, len * 2, len * 2);
      ctx.restore();
    };
    let g = ctx.createRadialGradient(x, y, 0, x, y, 58 * u);
    g.addColorStop(0, `rgba(255,226,236,${0.42 * I})`);
    g.addColorStop(0.2, `rgba(255,110,150,${0.24 * I})`);
    g.addColorStop(0.55, `rgba(230,50,110,${0.07 * I})`);
    g.addColorStop(1, 'rgba(230,50,110,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 58 * u, y - 58 * u, 116 * u, 116 * u);
    const Ls = (46 + 150 * S) * u;
    ell(Ls * 1.6, 7 * u, out, [
      [0, `rgba(255,100,150,${0.18 * I})`],
      [0.55, `rgba(160,100,255,${0.06 * I})`],
      [1, 'rgba(150,100,255,0)'],
    ], 0.22);
    ell(Ls, 1.9 * u, out, [
      [0, `rgba(255,248,250,${0.95 * I})`],
      [0.16, `rgba(255,186,206,${0.55 * I})`],
      [0.5, `rgba(255,90,140,${0.16 * I})`],
      [1, 'rgba(255,80,130,0)'],
    ], 0.3);
    ell((16 + 18 * S) * u, 1.3 * u, out + Math.PI / 2, [
      [0, `rgba(255,240,245,${0.6 * I})`],
      [1, 'rgba(255,120,160,0)'],
    ]);
    const sp = this.t * 0.5;
    for (const q of [1, -1]) {
      ell(12 * u, 1 * u, out + q * (Math.PI / 4) + sp, [
        [0, `rgba(255,236,242,${0.34 * I})`],
        [1, 'rgba(255,120,160,0)'],
      ]);
    }
    g = ctx.createRadialGradient(x, y, 0, x, y, 8 * u);
    g.addColorStop(0, `rgba(255,255,255,${0.95 * I})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 8 * u, y - 8 * u, 16 * u, 16 * u);
  }
}
