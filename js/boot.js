// 加载画面（v9.1）：像电影 / 动画开场的一张标题卡——Hypnagos / 浅眠屿，上下两道花边，下面两行小字。
//   · 两道花边就是进度条：从左到右由灰暗变明亮（progress → --p，真实进度，没有假进度），亮起来的那一端有一颗小光点
//   · 字体到了才把字淡入（is-type），免得先闪一下系统字体
//   · 载完以后（outro）：
//       一道很柔的边从左往右把字擦去，擦起来的墨变成很细的光尘，被吸进正在卷成的圆环里（v9.3 第 17 轮；原来是化成花瓣往右上方飘走）；
//       两道花边像两股线，被一个慢慢转起来的「纺锤」卷成一个圆环（v9.3 第 16 轮，见 drawWind）——它正好落在入场第一帧那轮圆光的位置、大小上，
//       之后交给 intro.js：圆光里透出月面、她被照亮、睁眼……（圆环由背景画布接手，这一层淡出）
//   · quick（再次来访 / 减少动态）：字散得更快，花边直接淡出，不合成圆环
//   · 字要读得清（v9.3 第 15 轮）：完整的收尾开始前，字至少要完整地亮一会儿（READ 秒，从字开始淡入算起）——
//     重看出场、或者一下子就载完的时候会先停一停；散开也放慢了，从左到右约一秒多散完
const WIND_T = 1.9; // 花边卷成圆环用多久（秒）
const SPIN_A = Math.PI * 0.65; // 卷的时候圆环多转的角度：一边成形一边转，成形后慢下来，接着按 RING_SPIN 一直转
const WIPE_T = 1.4; // 擦去的那道边从左扫到右用多久（秒）
const READ = 3.2; // 从标题卡开始浮出（字淡入约 1 秒）到开始散开，至少隔这么久：清清楚楚地停两秒多
import { RING_SPIN, ringGradient, drawRingBead } from './util.js';

const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeInOutSine = (t) => -(Math.cos(Math.PI * t) - 1) / 2;
const smooth = (t) => t * t * (3 - 2 * t);

export class Boot {
  constructor(root) {
    this.root = root;
    this.pct = root.querySelector('#bootPct');
    this.msg = root.querySelector('#bootMsg');
    this.card = root.querySelector('#bootCard');
    this.canvas = root.querySelector('#bootFx');
    this.p = 0;
    this.rate = 1;
    this.running = false;
    this.typedAt = null; // 标题卡上的字什么时候开始淡入（读得清要从这里算）
    this.spin = 0; // 卷成的圆环转到哪个角度了：交给入场时，背景画布上的圆光从这个角度接着转
    this.waitFonts();
  }

  /** 标题卡上的字：等字体到了再淡入（最多等 1.6 秒） */
  waitFonts() {
    const show = () => {
      if (this.typedAt == null) this.typedAt = performance.now();
      this.root.classList.add('is-type');
    };
    const want = [
      ['400 80px "Cormorant Garamond"', 'Hypnagos'],
      ['italic 500 20px "Cormorant Garamond"', 'Waking'],
      ['20px "Lamentlit Classic"', '浅眠屿现实'],
    ];
    if (document.fonts && document.fonts.load) {
      Promise.all(want.map(([f, s]) => document.fonts.load(f, s))).then(show, show);
    } else {
      show();
    }
    setTimeout(show, 1600);
  }

  /** 真实进度 0..1（单调不回退）：两道花边从左往右亮到这里 */
  progress(p) {
    this.p = Math.max(this.p, Math.min(p, 1));
    this.root.style.setProperty('--p', this.p.toFixed(4));
  }

  /** 交接：黑幕退去，露出后面的背景画布（圆环由它接手） */
  ignite() {
    this.root.classList.add('is-lit');
  }

  /** 这一层（卷成的圆环、还没散尽的光尘）的透明度：交接时淡出 */
  threadAlpha(a) {
    this.root.style.setProperty('--ta', clamp(a).toFixed(3));
  }

  /** 重看出场：重新铺上黑幕与标题卡（花边是满的） */
  rearm() {
    this.gen = (this.gen || 0) + 1; // 停掉上一次还没画完的收尾
    document.documentElement.classList.remove('lam-direct'); // 直接进首页时藏起来的标题卡，重看时要亮出来
    this.root.classList.remove('is-lit', 'is-gone', 'is-fail', 'is-outro');
    this.root.hidden = false;
    this.p = 1;
    this.root.style.setProperty('--p', '1');
    this.root.style.setProperty('--ta', '1');
    for (const el of this.card.querySelectorAll('.bt, .bf, .bf .dim, .bf .lit .deco')) {
      el.style.opacity = '';
      el.style.visibility = '';
      el.style.transition = '';
      el.style.webkitMaskImage = '';
      el.style.maskImage = '';
    }
    this.spin = 0;
    // 标题卡慢慢浮出来（字自己还会再淡入 1.1 秒），读得清以后才开始散
    this.card.style.transition = 'none';
    this.card.style.opacity = '0';
    void this.card.offsetWidth;
    this.card.style.transition = '';
    this.card.style.opacity = '';
    this.typedAt = performance.now();
    const g = this.canvas.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  hide() {
    this.root.classList.add('is-gone');
    this.root.hidden = true;
  }

  fail(message) {
    document.documentElement.classList.remove('lam-direct');
    this.root.classList.add('is-fail');
    this.msg.textContent = message;
  }

  /** 跳过：把收尾快进（Enter / Space / Esc） */
  skip() {
    if (this.running) this.rate = 4;
  }

  /**
   * 收尾：字被擦去、化成光尘；full 模式下两道花边卷成圆环 ring = { x, y, r }（屏幕坐标），光尘也被吸进这个圆环。
   * 返回的 Promise 在可以交给入场动画时兑现（圆环已经合拢 / quick 模式下字差不多散完）。
   */
  outro({ mode = 'full', ring = null, reduced = false } = {}) {
    return new Promise((resolve) => {
      const gen = (this.gen = (this.gen || 0) + 1);
      this.rate = 1;
      this.running = true;
      this.root.classList.add('is-outro');
      if (reduced) {
        this.card.style.transition = 'opacity .45s ease';
        this.card.style.opacity = '0';
        setTimeout(() => {
          this.running = false;
          resolve();
        }, 450);
        return;
      }
      const quick = mode !== 'full' || !ring;
      // 先让字读得清：从字开始淡入算起不到 READ 秒，就先等一等（按 Enter / Space / Esc 会快进）
      const since = this.typedAt == null ? 0 : (performance.now() - this.typedAt) / 1000;
      const hold = quick ? 0 : Math.max(0, READ - since);
      if (hold > 0) {
        let waited = 0;
        let prev = performance.now();
        const wait = (now) => {
          if (gen !== this.gen) return;
          waited += Math.min(0.05, Math.max(0, (now - prev) / 1000)) * this.rate;
          prev = now;
          if (waited < hold) requestAnimationFrame(wait);
          else this.dissolve({ gen, quick, ring, resolve });
        };
        requestAnimationFrame(wait);
      } else {
        this.dissolve({ gen, quick, ring, resolve });
      }
    });
  }

  /**
   * 收尾的正文（v9.3 第 17 轮）：
   *   · 擦去：一道很柔的边从左往右扫过，扫过的地方字像墨迹被轻轻提起一样淡掉（和首页 Hypnagos 被「写」出来正好相反）
   *   · 光尘：提起来的墨变成很细、很淡的光尘（颜色跟着每一行字），顺着花边卷动的同一个方向，被慢慢吸进正在转的圆环，到环上就没了
   *   · 花边：两道花边被纺锤卷成圆环（drawWind）
   * 整张标题卡被同一个动作收进圆环里。读得清以后才从这里开始。quick（再次来访、载得慢时）擦得快，光尘往上飘散，花边直接淡出。
   */
  dissolve({ gen, quick, ring, resolve }) {
    const W = innerWidth;
    const H = innerHeight;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const cv = this.canvas;
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.root.style.setProperty('--ta', '1');

    const texts = [...this.card.querySelectorAll('.bt')];
    const frames = [...this.card.querySelectorAll('.bf')];
    const wind = quick ? null : this.prepWind(frames.map((bf) => this.track(bf.querySelector('.lit .bf-main'))), ring);
    const M0 = 1.5; // 花边开始卷成圆环（字差不多都擦完以后）
    const MT = WIND_T;
    const handAt = quick ? 0.5 : M0 + MT + 0.05;
    // 擦去：那道边从最左边的字前面扫到最右边的字后面
    const wipeT = quick ? 0.5 : WIPE_T;
    const rects = texts.map((el) => el.getBoundingClientRect()); // 每一行的框（连同四周留出的 padding）：遮罩按它摆
    const inner = texts.map((el, i) => this.textBox(el, rects[i])); // 字本身占的地方：擦的范围、光尘按它算
    const F = quick ? 40 : 70; // 边的柔和程度（像素）
    const left = Math.min(...inner.map((r) => r.left)) - F;
    const right = Math.max(...inner.map((r) => r.right)) + F;
    const frontAt = (tt) => left + (right - left) * easeInOutSine(clamp(tt / wipeT));
    const setWipe = (front) => {
      texts.forEach((el, i) => {
        const lf = front - rects[i].left;
        const m = `linear-gradient(90deg, transparent ${(lf - F).toFixed(1)}px, #000 ${(lf + F * 0.6).toFixed(1)}px)`;
        el.style.webkitMaskImage = m;
        el.style.maskImage = m;
      });
    };
    for (const el of texts) el.style.transition = 'none';
    setWipe(left);
    const dust = this.sampleDust(texts, inner, quick, (x) => {
      // 边扫过这一点的时刻（easeInOutSine 的反函数），稍晚一点点再起身
      const y = clamp((x - left) / (right - left));
      return (wipeT * Math.acos(1 - 2 * y)) / Math.PI + 0.05;
    });
    if (quick) {
      for (const el of frames) {
        el.style.transition = 'opacity .5s ease';
        el.style.opacity = '0';
      }
    }
    let decoFaded = false;
    let wiped = false;
    let t = 0;
    let last = performance.now();
    let handed = false;
    let framesHidden = false;
    const step = (now) => {
      if (gen !== this.gen) return; // 已经有新的一次收尾（或重看出场）了
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)) * this.rate;
      last = now;
      t += dt;
      g.clearRect(0, 0, W, H);
      if (!wiped) {
        setWipe(frontAt(t));
        if (t >= wipeT) {
          wiped = true;
          for (const el of texts) el.style.opacity = '0';
        }
      }
      const alive = this.drawDust(g, dust, dt, t, quick ? null : ring, handAt);
      if (!quick) {
        // 先把花边上的小饰件、底下那层暗线慢慢收掉，只留主线；主线交给画布接着画（同一位置、同一颜色，看不出接缝）
        if (t >= M0 - 0.45 && !decoFaded) {
          decoFaded = true;
          for (const el of this.card.querySelectorAll('.bf .dim, .bf .lit .deco')) {
            el.style.transition = 'opacity .45s ease';
            el.style.opacity = '0';
          }
        }
        if (t >= M0 && !framesHidden) {
          framesHidden = true;
          for (const el of frames) el.style.visibility = 'hidden';
        }
        if (framesHidden) this.drawWind(g, wind, ring, t - M0, MT);
        this.spin = this.spinAt(Math.max(0, t - M0), MT);
      }
      if (!handed && t >= handAt) {
        handed = true;
        this.running = false;
        resolve();
      }
      // 圆环交给背景画布、这一层淡出（threadAlpha → 0）以后就可以停了
      const faded = parseFloat(this.root.style.getPropertyValue('--ta') || '1') < 0.01;
      if ((alive || !handed || !faded) && !this.root.hidden && t < 12) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /** 一行字本身占的地方：它的框减去四周留出的 padding */
  textBox(el, r) {
    const cs = getComputedStyle(el);
    const pl = parseFloat(cs.paddingLeft) || 0;
    const pr = parseFloat(cs.paddingRight) || 0;
    const pt = parseFloat(cs.paddingTop) || 0;
    const pb = parseFloat(cs.paddingBottom) || 0;
    return { left: r.left + pl, top: r.top + pt, right: r.right - pr, bottom: r.bottom - pb, width: r.width - pl - pr, height: r.height - pt - pb };
  }

  /**
   * 光尘：把标题卡上每一行字画到一张小画布上，稀疏地取一些有字的像素，每一颗变成一粒很细的光尘（颜色跟着那一行字，偏亮一点）。
   * releaseAt(x)：擦去的那道边扫过 x 的时刻——那一粒从那时起才离开字。
   */
  sampleDust(els, rects, quick, releaseAt) {
    const parts = [];
    const r = Math.random;
    els.forEach((el, n) => {
      const rect = rects[n];
      if (!rect.width || !el.textContent) return;
      const cs = getComputedStyle(el);
      const fs = parseFloat(cs.fontSize) || 16;
      const pad = Math.ceil(fs * 0.3);
      const w = Math.ceil(rect.width + pad * 2);
      const h = Math.ceil(rect.height + pad * 2);
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      if ('letterSpacing' in x) x.letterSpacing = cs.letterSpacing;
      x.textBaseline = 'middle';
      x.fillStyle = '#fff';
      x.fillText(el.textContent, pad, h / 2 + fs * 0.03);
      const data = x.getImageData(0, 0, w, h).data;
      const stepPx = Math.max(3, Math.round(fs / 16));
      const m = cs.color.match(/[\d.]+/g) || ['240', '228', '236'];
      const col = [0, 1, 2].map((k) => Math.round(Number(m[k]) + (255 - Number(m[k])) * 0.3));
      for (let yy = 0; yy < h; yy += stepPx) {
        for (let xx = 0; xx < w; xx += stepPx) {
          if (data[(yy * w + xx) * 4 + 3] < 110 || r() > 0.6) continue;
          const px = rect.left - pad + xx + (r() - 0.5) * stepPx;
          const py = rect.top - pad + yy + (r() - 0.5) * stepPx;
          parts.push({
            x: px, y: py, rel: releaseAt(px) + r() * 0.08, init: false, dead: false, done: 0,
            pr: 0, pa: 0,
            size: lerp(0.7, 1.5, r()), col,
            w: lerp(0.75, 1.15, r()), k: lerp(1.7, 2.4, r()), ph: r() * TAU,
            life: lerp(0.5, 0.9, r()), vy: lerp(18, 40, r()),
          });
        }
      }
    });
    return parts;
  }

  /**
   * 光尘的运动。ring：顺着花边卷动的方向（顺时针）绕圆心转，同时慢慢靠到圆环上，到了就轻轻消失；
   * 没有 ring（quick）：往上飘一小段就散了。交给入场之前一定散尽。返回是否还有没散完的
   */
  drawDust(g, parts, dt, t, ring, handAt) {
    let alive = false;
    const cx = ring ? ring.x : 0;
    const cy = ring ? ring.y : 0;
    const R = ring ? ring.r : 0;
    const out = ring ? 1 - smooth(clamp((t - (handAt - 0.45)) / 0.4)) : 1; // 交接前散尽
    g.globalCompositeOperation = 'lighter';
    for (const p of parts) {
      if (p.dead) continue;
      const age = t - p.rel;
      alive = true;
      if (age <= 0) continue; // 还在字里，没被擦到
      let x;
      let y;
      let a;
      if (ring) {
        if (!p.init) {
          p.init = true;
          p.pr = Math.hypot(p.x - cx, p.y - cy);
          p.pa = Math.atan2(p.y - cy, p.x - cx);
        }
        const go = smooth(clamp(age / 0.5)); // 先轻轻离开字面，再被卷走
        p.pa += p.w * 0.95 * go * dt;
        p.pr += (R - p.pr) * (1 - Math.exp(-p.k * go * dt));
        if (Math.abs(p.pr - R) < 2.5 && age > 0.8) p.done += dt; // 到了圆环上：跟着转一会儿，等花边卷上来再慢慢没入
        if (p.done > 0.9 || age > 3.6) {
          p.dead = true;
          continue;
        }
        x = cx + Math.cos(p.pa) * p.pr;
        y = cy + Math.sin(p.pa) * p.pr;
        a = 0.62 * Math.min(1, age / 0.12) * (1 - smooth(p.done / 0.9)) * (1 - 0.3 * go) * out;
      } else {
        const k = age / p.life;
        if (k >= 1) {
          p.dead = true;
          continue;
        }
        p.y -= p.vy * dt;
        p.x += Math.sin(age * 2.2 + p.ph) * 8 * dt;
        x = p.x;
        y = p.y;
        a = 0.6 * Math.min(1, age / 0.1) * (1 - k);
      }
      if (a < 0.01) continue;
      const [cr, cgc, cb] = p.col;
      g.fillStyle = `rgb(${cr},${cgc},${cb})`;
      g.globalAlpha = a;
      g.fillRect(x - p.size / 2, y - p.size / 2, p.size, p.size);
      g.globalAlpha = a * 0.18;
      g.fillRect(x - p.size * 1.5, y - p.size * 1.5, p.size * 3, p.size * 3);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    return alive;
  }

  /** 一道花边的主线，按长度均匀取点：[屏幕 x, 屏幕 y, 花边自己坐标里的 x, y]（下面那道是上下翻过来的，也照样从左到右） */
  track(path) {
    if (!path) return [];
    const L = path.getTotalLength();
    const m = path.getScreenCTM();
    const N = 240;
    const pts = [];
    for (let i = 0; i <= N; i++) {
      const p = path.getPointAtLength((L * i) / N);
      const q = new DOMPoint(p.x, p.y).matrixTransform(m);
      pts.push([q.x, q.y, p.x, p.y]);
    }
    return pts;
  }

  /**
   * 卷成圆环之前先算好每一点：它在花边上的位置（相对圆心的半径、角度）、要去的圆环上的角度（上面那道去上半圈，下面那道去下半圈），
   * 以及什么时候开始动——两头先松开、先卷上去，中间（花边正中的菱形）最后到。
   */
  prepWind(tracks, ring) {
    const { x: cx, y: cy } = ring;
    return tracks.map((pts, fi) => {
      const N = pts.length - 1;
      return pts.map(([x, y, vx, vy], i) => {
        const u = N ? i / N : 0;
        const phi0 = Math.atan2(y - cy, x - cx);
        // 花边正中那颗菱形（花边自己的坐标里 x 在 487–513、y 在 56 以上）：不铺到圆环上，而是一起收进正中那一点，变成环上的红菱
        const dia = vx > 480 && vx < 520 && vy < 55;
        const th = fi === 0 ? Math.PI + Math.PI * (dia ? 0.5 : u) : Math.PI - Math.PI * (dia ? 0.5 : u);
        return { r0: Math.hypot(x - cx, y - cy), phi0, d: Math.atan2(Math.sin(th - phi0), Math.cos(th - phi0)), s: (1 - Math.abs(2 * u - 1)) * 0.4 };
      });
    });
  }

  /** 卷的时候圆环转到的角度：一边成形一边多转 SPIN_A（两头慢、中间快），成形以后就按 RING_SPIN 一直慢慢转 */
  spinAt(tt, T) {
    return RING_SPIN * tt + SPIN_A * easeInOutCubic(clamp(tt / T));
  }

  /**
   * 两道花边卷成圆环（v9.3 第 16 轮，替换原来「直接弯成两个半圆」）：
   * 两道花边像两股线，被一个慢慢转起来的纺锤卷进去——两头的卷花先松开，沿着螺旋（半径和角度分开过渡，半径慢半拍）绕上圆环；
   * 已经卷上去的部分跟着圆环一起转，把中间那段一点点带过去；花边正中的菱形最后到，变成环上的两颗红菱，跟着圆环一直转。
   * 转得快的那一会儿，线后面拖着几道很淡的残影。颜色从花边的玫瑰—银白慢慢变成圆光那一圈的颜色（亮的一段跟着上面那颗红菱）。
   */
  drawWind(g, wind, ring, tt, T) {
    const { x: cx, y: cy, r: R } = ring;
    const pos = (P, time) => {
      const tau = clamp(time / T);
      const e = easeInOutSine(clamp((tau - P.s) / 0.6));
      const ang = P.phi0 + e * (P.d + this.spinAt(time, T));
      const rad = lerp(P.r0, R, Math.pow(e, 1.35));
      return [cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad, e];
    };
    const m = smooth(clamp(tt / T)); // 有几分像圆环了（决定颜色）
    const lw = Math.max(1.1, R * 0.0032);
    const ringCol = ringGradient(g, cx, cy, this.spinAt(tt, T) - Math.PI / 2);
    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';
    // 残影：同一条线在稍早几个瞬间的样子，越早越淡（只在转得快的那一会儿看得出来）
    const backs = tt < T + 0.3 ? [0.12, 0.08, 0.04, 0] : [0];
    for (const back of backs) {
      const time = tt - back;
      if (time < 0) continue;
      const fade = back === 0 ? 1 : 0.42 * (1 - back / 0.14);
      for (const pts of wind) {
        g.beginPath();
        let x0 = Infinity;
        let x1 = -Infinity;
        pts.forEach((P, i) => {
          const [x, y] = pos(P, time);
          if (i) g.lineTo(x, y);
          else g.moveTo(x, y);
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
        });
        if (m < 0.999) {
          const grad = g.createLinearGradient(x0, 0, Math.max(x1, x0 + 1), 0);
          grad.addColorStop(0, '#a8405c');
          grad.addColorStop(0.45, '#ff7d9b');
          grad.addColorStop(1, '#fff0f5');
          g.globalAlpha = fade * (1 - m);
          g.strokeStyle = grad;
          g.lineWidth = 1.3;
          if (back === 0) {
            g.shadowColor = 'rgba(255,92,126,0.6)';
            g.shadowBlur = 6;
          }
          g.stroke();
          g.shadowBlur = 0;
        }
        if (m > 0.001) {
          g.strokeStyle = ringCol;
          g.globalAlpha = fade * m;
          g.lineWidth = lw;
          g.stroke();
          g.globalAlpha = fade * m * 0.35;
          g.lineWidth = Math.max(4, R * 0.016);
          g.stroke();
        }
      }
    }
    // 两颗红菱：两道花边正中的菱形最后到，落在圆环上，跟着转
    for (const pts of wind) {
      const [x, y, e] = pos(pts[pts.length >> 1], tt);
      drawRingBead(g, x, y, Math.atan2(y - cy, x - cx), Math.max(5.5, R * 0.028) * (0.6 + 0.4 * e), 0.85 * smooth(clamp((e - 0.55) / 0.45)));
    }
    g.restore();
    g.globalAlpha = 1;
  }
}
