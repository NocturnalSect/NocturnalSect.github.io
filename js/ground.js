// 浅眠屿的地面（v8）：她站在海中一座小岛的露台上——「还在地上，背景是天空」。
//
// 由远到近：
//   远景  海平线上几座小岛，岛上一簇簇尖塔、塔楼、城垛的剪影（偏紫、发灰，隔着海雾），零星几扇窗亮着
//   灯塔  左边礁石上一座细高的哥特式灯塔：灯室慢慢地转，一束光扫过夜空与海面；正对着你的那一刻亮一闪
//   中景  右边岛上的大教堂：两座尖塔、一扇玫瑰窗、中殿上一排飞扶壁的小尖塔；岸边的码头点着几盏灯
//   海面  倒影、碎光、月光铺出的路、涟漪（见 sea.js）
//   近景  她身后的一道哥特式石栏杆：扶手、一排尖拱镂空（透出后面的海）、每隔一段一根带尖顶的石柱；
//         栏杆上右侧点着几支蜡烛，还坐着一只黑猫
// 剪影的右上边缘有一道很细的亮边——被右上方的月亮照着。
//
// 和别的部分的联动：
//   · 第一次出场时窗、灯塔、蜡烛都是暗的：睁眼的那圈光波扫到哪里，哪里才亮（蜡烛、灯塔被点着的那一下会先亮一闪）
//   · 光标从蜡烛旁边划过，火苗会被带得歪一下；光标在海面上划过，水面漾开涟漪；点一下海面，涟漪更大
//   · 她睡着（浅眠）时，烛火矮一点，猫也眯起眼，海也静一点
//   · 熄灯（页脚的「灯火」开关）：城里的窗一盏盏熄掉，蜡烛灭了、冒一缕烟，码头的灯暗一点；只有灯塔还亮着
// 全部画在背景画布上（她的身后），位置按视口算；远处的层视差小，近处的大。
import { TAU, clamp, lerp, rng, smooth } from './util.js';
import { Sea } from './sea.js';

export class Ground {
  constructor(opts = {}) {
    this.opt = { gothic: 1, candles: 1, cat: 1, lighthouse: 1, boats: 1, ...opts };
    this.t = 0;
    this.W = 0;
    this.H = 0;
    this.dpr = 1;
    this.u = 1;
    this.windows = [];
    this.candles = [];
    this.cat = null;
    this.rose = null;
    this.lh = null;       // 灯塔
    this.lhEnv = null;    // 灯塔给海面用的那份（位置、亮度、闪光）
    this.doze = 0;        // 她睡着的程度（main 写入）
    this.figureRight = 0; // 首页时她左右缘的屏幕横坐标：大教堂、蜡烛、猫在她右边，灯塔在她左边
    this.figureLeft = 0;
    this.labelsRight = 0; // 入口那几行字的右缘：灯塔放在字和她之间
    this.lightsOn = true; // 熄灯开关（页脚的「灯火」）
    this.offFarY = 0;
    this.hz = 0;
    this.sea = new Sea();
    this.layers = {};
  }

  resize(W, H, dpr) {
    this.W = W;
    this.H = H;
    this.dpr = Math.min(dpr, 1.5);
    this.build();
  }

  /** rebuild = false：只记下位置（马上要 resize，resize 时会重建） */
  setFigure(right, left = this.figureLeft, labelsRight = this.labelsRight, rebuild = true) {
    const moved =
      Math.abs(right - this.figureRight) > 0.5 ||
      Math.abs((left || 0) - this.figureLeft) > 0.5 ||
      Math.abs((labelsRight || 0) - this.labelsRight) > 0.5;
    this.figureRight = right;
    this.figureLeft = left || 0;
    this.labelsRight = labelsRight || 0;
    if (moved && rebuild && this.W) this.build();
  }

  /** 首页时海平线的屏幕纵坐标（垂丝停在它上面）；关掉地面时没有海 */
  seaTopHome() {
    return this.W && this.opt.gothic > 0 ? this.hz : Infinity;
  }

  /** 这一帧海平线的屏幕纵坐标 */
  seaTop() {
    return this.W && this.opt.gothic > 0 ? this.hz + this.offFarY : Infinity;
  }

  /** 第一次完整出场开始时：窗、灯塔、蜡烛都暗下去，等光波来点亮 */
  sleep() {
    for (const w of this.windows) w.lit = 0;
    for (const c of this.candles) {
      c.lit = 0;
      c.flare = 0;
    }
    if (this.cat) this.cat.lit = 0;
    if (this.rose) this.rose.lit = 0;
    if (this.lh) {
      this.lh.lit = 0;
      this.lh.flare = 0;
    }
  }

  /** 首页常态：全部点亮 */
  wake() {
    for (const w of this.windows) w.lit = 1;
    for (const c of this.candles) c.lit = 1;
    if (this.cat) this.cat.lit = 1;
    if (this.rose) this.rose.lit = 1;
    if (this.lh) this.lh.lit = 1;
  }

  /**
   * 熄灯 / 掌灯（页脚的「灯火」开关）。
   * 熄灯：城里的窗在几秒里一盏盏熄掉（留下零星几盏），蜡烛灭了、冒一缕烟，码头的灯暗一点；灯塔不熄——它替她守夜。
   * 掌灯：窗一盏盏亮回来，蜡烛重新点着（先「噗」地窜高一下）。
   */
  setLights(on) {
    if (on === this.lightsOn) return;
    this.lightsOn = on;
    const r = Math.random;
    for (const w of this.windows) {
      if (w.kind === 'quay') continue;
      w.pending = on ? false : r() < 0.84;
      w.delay = on ? r() * 1.8 : 0.2 + r() * 4.2;
    }
    this.candles.forEach((c, i) => {
      c.pending = !on;
      c.delay = on ? 0.25 + i * 0.22 + r() * 0.15 : 0.15 + i * 0.35 + r() * 0.2;
    });
  }

  /* ───────────── 预渲染 ───────────── */

  /** 一张离屏画布，覆盖屏幕纵向 [top, bottom]，用屏幕坐标画 */
  canvas(top, bottom = this.H) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(this.W * this.dpr));
    c.height = Math.max(1, Math.round((bottom - top) * this.dpr));
    const g = c.getContext('2d');
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, -top * this.dpr);
    return { c, g, top, bottom };
  }

  /** 把一条剪影路径画成「深色主体 + 右上边一道月光亮边」 */
  paint(g, path, body, rim) {
    g.fillStyle = rim;
    g.fill(path);
    g.save();
    g.translate(-1.3, 0.9);
    g.fillStyle = body;
    g.fill(path);
    g.restore();
  }

  /** 灯塔的位置：入口那几行字与她之间（窄窗口里挤一挤） */
  lighthouseX(u) {
    const { W } = this;
    const lo = Math.max((this.labelsRight || W * 0.2) + 6 * u, W * 0.12);
    const hi = (this.figureLeft || W * 0.42) - 5 * u;
    return hi - lo > 2 * u ? lerp(lo, hi, 0.45) : Math.min(lo, hi + 3 * u);
  }

  build() {
    const { W, H } = this;
    if (!W || !H) return;
    const u = (this.u = H / 100); // 以视口高度的 1% 为单位
    const r = rng(90210);
    const dark = !this.lightsOn;
    this.windows = [];
    const addWindow = (layer, x, y, w, h, on = 0.85, kind = 'win') => {
      const off = kind === 'win' && dark && r() < 0.84;
      const isOn = r() < on ? 1 : 0;
      this.windows.push({
        layer, kind, x, y, w, h,
        lit: 1, on: kind === 'quay' ? 1 : isOn, off, pending: null, delay: 0,
        level: kind === 'quay' ? (dark ? 0.35 : 1) : isOn && !off ? 1 : 0,
        ph: r() * TAU, sp: lerp(0.4, 1.3, r()),
        flip: lerp(25, 90, r()), // 多久可能换一次亮灭（秒）
        k: 0,
      });
    };
    const hz = (this.hz = H * 0.735);        // 海平线
    const wlMid = (this.wlMid = H * 0.79);   // 灯塔那块礁石的水线
    const wlNear = (this.wlNear = H * 0.806); // 大教堂那座岛的水线
    const lx = this.lighthouseX(u);

    /* 远景：海平线上的几座小岛，岛上一簇簇塔楼与尖塔（中间高、两头低，所以看得出是岛） */
    {
      const top = hz - 26 * u;
      const base = hz + 0.35 * u;
      const L = this.canvas(top, hz + 2 * u);
      const p = new Path2D();
      const clusters = [
        { a: -5 * u, b: lx - 10 * u, h: 0.55 }, // 左边：在入口的字后面，压低
        { a: lx + 9 * u, b: W * 0.6, h: 0.8 },  // 中间：大多被她挡着
        { a: W * 0.645, b: W + 5 * u, h: 1 },   // 右边：大教堂身后
      ];
      for (const c of clusters) {
        if (c.b - c.a < 4 * u) continue;
        const span = c.b - c.a;
        const taper = (x) => 0.35 + 0.65 * smooth(clamp(Math.min(x - c.a, c.b - x) / (span * 0.3)));
        // 岛：岸边一道低低的礁石
        const ra = c.a - 3 * u;
        const rb = c.b + 3 * u;
        p.moveTo(ra, base + 0.6 * u);
        for (let x = ra; x <= rb; x += lerp(0.9, 2.4, r()) * u) {
          const e = smooth(clamp(Math.min(x - ra, rb - x) / (2.5 * u)));
          p.lineTo(x, base - lerp(0.25, 1.3, r()) * u * e);
        }
        p.lineTo(rb, base + 0.6 * u);
        p.closePath();
        // 岛上的塔楼与尖塔
        let x = c.a;
        while (x < c.b) {
          const w = lerp(1.3, 3.6, r()) * u;
          const k = c.h * taper(x + w / 2); // 岛的轮廓：中间高、两头低（尖顶也跟着矮）
          const h = lerp(3, 11.5, Math.pow(r(), 1.35)) * u * k;
          const t0 = base - h;
          p.rect(x, t0, w, base - t0 + 1);
          const roll = r();
          if (roll < 0.3) this.spire(p, x, t0, w, w * lerp(1.7, 3.3, r()) * Math.min(1, k * 1.1));
          else if (roll < 0.55) this.spire(p, x, t0, w, w * lerp(0.7, 1.2, r()));
          else if (roll < 0.7) this.crenels(p, x, t0, w, u);
          else this.spire(p, x, t0, w, w * lerp(0.28, 0.5, r()));
          if (r() < 0.4) this.pinnacles(p, x, t0, w, u * 0.9 * Math.min(1, k * 1.2));
          if (r() < 0.45 && h > 3.2 * u) addWindow('far', x + w * lerp(0.3, 0.6, r()), t0 + h * lerp(0.22, 0.55, r()), 0.2 * u, 0.42 * u, 0.7);
          x += w * lerp(0.55, 1.05, r());
        }
      }
      this.paint(L.g, p, 'rgb(43,32,72)', 'rgba(132,112,190,0.55)');
      this.fog(L.g, base - 4.5 * u, base + 0.5 * u, 'rgba(62,48,100,0)', 'rgba(62,48,100,0.85)');
      Object.assign(L, { wl: base, x0: 0, x1: W, depth: 13 * u, tint: 'rgba(10,6,22,0.5)', ralpha: 0.78, step: 3 });
      this.far = L;
    }

    /* 灯塔：一块礁石上，细高的塔身，回廊与栏杆，灯室，尖尖的哥特式尖顶，顶上一颗小菱形 */
    {
      const s = 0.82 * u;
      const wl = wlMid;
      const top = wl - 20 * s - 2 * u;
      const L = this.canvas(top, wl + 2 * u);
      const p = new Path2D();
      // 礁石：中间拱起的一堆乱石，左边低低地伸出去一截；几块零散的石头露在水面上
      p.moveTo(lx - 9.5 * s, wl + 0.8 * s);
      for (let dx = -9.5; dx <= 7.5; dx += lerp(0.45, 1.25, r())) {
        const mound = 3.0 * Math.exp(-Math.pow((dx - 0.4) / 3.6, 2)) + (dx < -4 ? 0.55 : 0.2);
        p.lineTo(lx + dx * s, wl - mound * s * lerp(0.72, 1.18, r()));
      }
      p.lineTo(lx + 7.8 * s, wl + 0.8 * s);
      p.closePath();
      for (const [dx, rr] of [[-11.6, 0.55], [9.4, 0.75], [10.6, 0.4]]) {
        p.moveTo(lx + (dx + rr) * s, wl + 0.3 * s);
        p.ellipse(lx + dx * s, wl + 0.3 * s, rr * s, rr * 0.8 * s, 0, 0, Math.PI, true);
      }
      // 塔基：一圈稍宽的石台
      p.rect(lx - 1.9 * s, wl - 3.3 * s, 3.8 * s, 1 * s);
      // 塔身：下宽上窄
      const yt = wl - 13.2 * s;
      p.moveTo(lx - 1.45 * s, wl - 2.4 * s);
      p.lineTo(lx - 1.0 * s, yt);
      p.lineTo(lx + 1.0 * s, yt);
      p.lineTo(lx + 1.45 * s, wl - 2.4 * s);
      p.closePath();
      // 回廊：比塔顶宽一点的平台，上面一圈细栏杆
      p.rect(lx - 1.75 * s, yt - 0.45 * s, 3.5 * s, 0.45 * s);
      p.rect(lx - 1.6 * s, yt - 1.25 * s, 3.2 * s, 0.14 * s);
      for (let i = 0; i <= 6; i++) p.rect(lx - 1.6 * s + i * (3.2 / 6) * s - 0.06 * s, yt - 1.25 * s, 0.12 * s, 0.85 * s);
      // 灯室：左右两根立柱、檐，中间是空的（灯光从这里透出来，见 drawLighthouse）
      const yl = yt - 0.45 * s; // 灯室底
      const yr = yl - 2.1 * s;  // 灯室顶
      p.rect(lx - 1.0 * s, yr, 0.16 * s, yl - yr);
      p.rect(lx + 0.84 * s, yr, 0.16 * s, yl - yr);
      p.rect(lx - 1.1 * s, yr - 0.24 * s, 2.2 * s, 0.28 * s);
      // 尖顶与顶上的小菱形
      this.spire(p, lx - 1.0 * s, yr - 0.22 * s, 2.0 * s, 2.9 * s);
      const ya = yr - 0.22 * s - 2.9 * s;
      p.moveTo(lx, ya - 1.05 * s);
      p.lineTo(lx + 0.24 * s, ya - 0.5 * s);
      p.lineTo(lx, ya + 0.1 * s);
      p.lineTo(lx - 0.24 * s, ya - 0.5 * s);
      p.closePath();
      this.paint(L.g, p, 'rgb(36,26,58)', 'rgba(160,140,224,0.5)');
      this.fog(L.g, wl - 1.6 * u, wl + 0.6 * u, 'rgba(50,38,84,0)', 'rgba(50,38,84,0.7)');
      // 塔身上两扇小窗
      addWindow('mid', lx + 0.1 * s, wl - 6 * s, 0.24 * s, 0.6 * s, 1);
      addWindow('mid', lx - 0.05 * s, wl - 9.8 * s, 0.22 * s, 0.55 * s, 0.8);
      const old = this.lh;
      this.lh = {
        x: lx, s, wl, yl, yr, lampY: (yl + yr) / 2,
        lit: old ? old.lit : 1, flare: 0, ang: old ? old.ang : 0.6, flash: 0,
      };
      Object.assign(L, { wl, x0: lx - 12.5 * s, x1: lx + 11.5 * s, depth: Math.min(21 * s, wl - top), tint: 'rgba(6,4,14,0.6)', ralpha: 0.85, step: 2 });
      this.mid = L;
    }

    /* 中景：右边岛上的大教堂（两座西塔 + 中间的山墙与玫瑰窗 + 中殿与飞扶壁），岸边一道码头 */
    {
      const v = 0.82 * u; // 隔着一片海，比 v8 初版小一点
      const base = wlNear;
      const top = base - 42 * v;
      const L = this.canvas(top, base + 2.5 * u);
      const p = new Path2D();
      const c = clamp(W * 0.79, Math.max(W * 0.62, this.figureRight + 13 * u), W - 12 * u);
      const tower = (x, w, t0, spireH) => {
        p.rect(x, t0, w, base - t0 + 2);
        this.spire(p, x - w * 0.06, t0, w * 1.12, spireH);
        this.pinnacles(p, x - w * 0.06, t0, w * 1.12, v * 1.4);
      };
      tower(c - 10 * v, 6 * v, base - 25 * v, 15 * v);
      tower(c + 4 * v, 6 * v, base - 23 * v, 13 * v);
      p.rect(c - 4.2 * v, base - 17 * v, 8.4 * v, 17 * v + 2);
      this.spire(p, c - 4.2 * v, base - 17 * v, 8.4 * v, 5 * v);
      const rose = this.rose; // 窗口大小变了重建时，保留它亮没亮
      this.rose = { x: c, y: base - 12.6 * v, r: 2.0 * v, lit: rose ? rose.lit : 1, level: rose ? rose.level : 1 };
      // 中殿与飞扶壁
      p.rect(c + 10 * v, base - 12.5 * v, 13 * v, 12.5 * v + 2);
      this.spire(p, c + 10 * v, base - 12.5 * v, 13 * v, 2.6 * v);
      for (let i = 0; i < 4; i++) {
        const px = c + 11 * v + i * 3.6 * v;
        p.rect(px, base - 16 * v, 0.9 * v, 16 * v);
        this.spire(p, px - 0.15 * v, base - 16 * v, 1.2 * v, 3.2 * v);
        addWindow('near', px + 1.6 * v, base - 9.5 * v, 0.36 * v, 1.15 * v, 0.6);
      }
      // 左侧的小礼拜堂
      p.rect(c - 17 * v, base - 10 * v, 7.5 * v, 10 * v + 2);
      this.spire(p, c - 17 * v, base - 10 * v, 7.5 * v, 3.4 * v);
      // 塔上的尖拱窗
      addWindow('near', c - 7.4 * v, base - 21 * v, 0.45 * v, 1.5 * v, 0.9);
      addWindow('near', c - 8.3 * v, base - 15 * v, 0.42 * v, 1.35 * v, 0.6);
      addWindow('near', c + 6.7 * v, base - 19 * v, 0.45 * v, 1.5 * v, 0.9);
      addWindow('near', c + 7.6 * v, base - 13 * v, 0.42 * v, 1.35 * v, 0.5);
      addWindow('near', c - 14 * v, base - 6.5 * v, 0.4 * v, 1.25 * v, 0.7);
      // 最右边一座细塔
      if (c + 26 * v < W + 4 * u) {
        p.rect(c + 25 * v, base - 18 * v, 3 * v, 18 * v);
        this.spire(p, c + 25 * v, base - 18 * v, 3 * v, 4 * v);
        addWindow('near', c + 26.2 * v, base - 14 * v, 0.4 * v, 1.3 * v, 0.8);
      }
      // 岛上低矮的屋脊（教堂两侧）
      for (const [a, b] of [[c - 27 * v, c - 17 * v], [c + 23 * v, c + 34 * v]]) {
        let x = a;
        while (x < b) {
          const w = lerp(3.5, 7, r()) * v;
          const h = lerp(3, 6.5, r()) * v;
          p.rect(x, base - h, w, h + 2);
          this.spire(p, x, base - h, w, w * lerp(0.25, 0.45, r()));
          if (r() < 0.4) addWindow('near', x + w * lerp(0.25, 0.7, r()), base - h * lerp(0.35, 0.6, r()), 0.42 * v, 1.1 * v, 0.6);
          x += w * lerp(0.85, 1.1, r());
        }
      }
      // 岸：一道低低的石砌码头，两头是礁石
      const qa = c - 29 * v;
      const qb = c + 36 * v;
      p.rect(qa, base - 1.5 * v, qb - qa, 1.5 * v + 2);
      p.moveTo(qa - 4.5 * v, base + 0.6 * v);
      for (const [dx, h] of [[-4.5, 0.3], [-3.2, 1.0], [-1.8, 1.7], [0, 2.2]]) p.lineTo(qa + dx * v, base - h * v);
      p.lineTo(qa + 1 * v, base + 0.6 * v);
      p.closePath();
      p.moveTo(qb - 1 * v, base + 0.6 * v);
      for (const [dx, h] of [[0, 2.4], [1.5, 1.6], [3, 0.9], [4.5, 0.3]]) p.lineTo(qb + dx * v, base - h * v);
      p.lineTo(qb + 5 * v, base + 0.6 * v);
      p.closePath();
      // 码头的灯柱
      for (const dx of [-24, -6, 9, 30]) {
        const x = c + dx * v;
        if (x > W - 1.5 * u) continue;
        p.rect(x - 0.12 * v, base - 4.3 * v, 0.24 * v, 2.9 * v);
        p.rect(x - 0.36 * v, base - 4.6 * v, 0.72 * v, 0.32 * v);
        addWindow('near', x, base - 5.05 * v, 0.34 * v, 0.6 * v, 1, 'quay');
      }
      // 中景比栏杆远得多：颜色更浅、更灰紫，脚下没进一层薄薄的海雾
      this.paint(L.g, p, 'rgb(33,23,52)', 'rgba(170,150,232,0.42)');
      this.fog(L.g, base - 5 * u, base + 1.5 * u, 'rgba(58,42,92,0)', 'rgba(58,42,92,0.55)');
      Object.assign(L, { wl: base, x0: qa - 6 * v, x1: qb + 7 * v, depth: Math.min(H - base + 2, base - top), tint: 'rgba(8,5,18,0.48)', ralpha: 0.8, step: 3 });
      this.near = L;
    }

    /* 近景：她身后的石栏杆 */
    {
      const L = this.canvas(H * 0.8);
      const g = L.g;
      const y0 = H * 0.89; // 扶手上沿
      const rail = 1.8 * u;
      const body = new Path2D();
      body.rect(-2, y0, W + 4, H - y0 + 2);
      // 石柱：每隔一段一根，比扶手高出一截，顶上一个小尖顶
      this.piers = [];
      const step = 21 * u;
      for (let px = 2.5 * u; px < W + step; px += step) {
        body.rect(px - 1.7 * u, y0 - 2.8 * u, 3.4 * u, 2.8 * u + 1);
        this.spire(body, px - 1.9 * u, y0 - 2.8 * u, 3.8 * u, 3.2 * u);
        this.piers.push(px);
      }
      this.paint(g, body, 'rgb(17,11,27)', 'rgba(188,168,240,0.55)');
      // 扶手下面的尖拱镂空（透出后面的海）
      g.save();
      g.globalCompositeOperation = 'destination-out';
      const arch = (x, top, w, h) => {
        g.beginPath();
        g.moveTo(x, top + h);
        g.lineTo(x, top + w * 0.55);
        g.quadraticCurveTo(x, top, x + w / 2, top - w * 0.15);
        g.quadraticCurveTo(x + w, top, x + w, top + w * 0.55);
        g.lineTo(x + w, top + h);
        g.closePath();
        g.fill();
      };
      for (let i = 0; i < this.piers.length - 1; i++) {
        const a = this.piers[i] + 2.4 * u;
        const b = this.piers[i + 1] - 2.4 * u;
        const n = Math.max(1, Math.floor((b - a) / (3.1 * u)));
        const gap = (b - a) / n;
        for (let j = 0; j < n; j++) arch(a + j * gap + gap * 0.22, y0 + rail + 1.4 * u, gap * 0.56, 4.6 * u);
      }
      g.restore();
      // 扶手与石柱上沿的月光
      g.fillStyle = 'rgba(196,178,245,0.32)';
      g.fillRect(0, y0, W, 1);
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.fillRect(0, y0 + rail, W, Math.max(1, 0.35 * u));
      // 越往下越暗
      g.globalCompositeOperation = 'source-atop';
      const dg = g.createLinearGradient(0, y0, 0, H);
      dg.addColorStop(0, 'rgba(6,3,12,0)');
      dg.addColorStop(1, 'rgba(6,3,12,0.55)');
      g.fillStyle = dg;
      g.fillRect(0, y0 - 8 * u, W, H - y0 + 8 * u);
      g.globalCompositeOperation = 'source-over';
      this.parapet = L;
      this.railY = y0;
    }

    /* 栏杆上的蜡烛与黑猫：都在她右边 */
    const right = Math.max(W * 0.64, this.figureRight + 4 * u);
    const room = W - right > 16 * u; // 窗口太窄、她右边放不下的时候，蜡烛和猫就不摆了（免得挤在右下角的按钮旁边）
    const xs = [right + (W - right) * 0.28, right + (W - right) * 0.28 + 1.7 * u, right + (W - right) * 0.78];
    const hs = [3.4, 2.4, 2.9];
    this.candles = xs
      .map((x, i) => ({
        x, h: hs[i] * u, w: 0.85 * u, lit: 1, flare: 0,
        lean: 0, lv: 0, ph: r() * TAU, seed: r() * 100,
        out: dark, outK: dark ? 1 : 0, smoke: 0, pending: null, delay: 0,
      }))
      .filter((cd) => room && cd.x < W - 1.5 * u);
    const catX = right + (W - right) * 0.55;
    this.cat = this.opt.cat > 0 && room && catX < W - 4 * u
      ? { x: catX, lit: 1, blink: 0, nextBlink: 3 + r() * 4, look: 0, tail: 0, tv: 0 }
      : null;

    this.layers = { far: this.far, mid: this.opt.lighthouse > 0 ? this.mid : null, near: this.near };
    this.sea.build(this);
  }

  /** 尖顶（三角）；宽一点就是山墙或锥顶 */
  spire(p, x, top, w, h) {
    p.moveTo(x, top + 0.5);
    p.lineTo(x + w / 2, top - h);
    p.lineTo(x + w, top + 0.5);
    p.closePath();
  }

  /** 城垛 */
  crenels(p, x, top, w, u) {
    const n = Math.max(2, Math.round(w / (0.9 * u)));
    const cw = w / (n * 2 - 1);
    for (let i = 0; i < n; i++) p.rect(x + i * 2 * cw, top - 0.8 * u, cw, 0.8 * u + 0.5);
  }

  /** 塔角上的两根细小尖塔 */
  pinnacles(p, x, top, w, h) {
    const pw = Math.max(1.2, w * 0.14);
    this.spire(p, x - pw * 0.2, top, pw, h * 1.6);
    this.spire(p, x + w - pw * 0.8, top, pw, h * 1.6);
  }

  /** 剪影底部渐渐没入雾里 */
  fog(g, y0, y1, c0, c1) {
    g.save();
    g.globalCompositeOperation = 'source-atop';
    const gr = g.createLinearGradient(0, y0, 0, y1);
    gr.addColorStop(0, c0);
    gr.addColorStop(1, c1);
    g.fillStyle = gr;
    g.fillRect(0, y0, this.W, y1 - y0 + this.H);
    g.restore();
  }

  /* ───────────── 每帧 ───────────── */

  /**
   * @param waves 背景里正在扩散的光波（屏幕坐标），用来点亮窗、灯塔与蜡烛
   * @param ptr   光标 { x, y, vx, inside, seen }
   * @param off   近景（栏杆）的视差偏移 [x, y]
   * @param env   { ambient }：首页常态时海面才会自己泛起涟漪、跟着光标漾开
   */
  update(dt, waves, ptr, off, env = {}) {
    this.t += dt;
    const reach = (x, y) => {
      let v = 0;
      for (const w of waves) {
        if (w.amp < 0.5) continue; // 只有睁眼那一圈会点亮（点击的涟漪不会）
        v = Math.max(v, clamp((w.r - Math.hypot(x - w.x, y - w.y)) / 90));
      }
      return v;
    };
    const waving = waves.length > 0;
    const quayLevel = this.lightsOn ? 1 : 0.35;
    for (const w of this.windows) {
      if (waving && w.lit < 1) w.lit = Math.max(w.lit, reach(w.x, w.y));
      if (w.pending != null && (w.delay -= dt) <= 0) {
        w.off = w.pending;
        w.pending = null;
      }
      // 偶尔有窗熄灭、有窗亮起（很慢），让远处的城看起来有人住
      if (w.kind === 'win' && r01(w, this.t) && w.lit >= 1 && this.lightsOn) w.on = w.on ? (Math.random() < 0.5 ? 0 : 1) : 1;
      const target = w.kind === 'quay' ? quayLevel : w.on && !w.off ? 1 : 0;
      w.level += (target - w.level) * (1 - Math.exp(-(target < w.level ? 2.2 : 0.9) * dt));
    }
    if (this.rose) {
      const R = this.rose;
      if (waving && R.lit < 1) R.lit = Math.max(R.lit, reach(R.x, R.y));
      R.level += ((this.lightsOn ? 1 : 0.28) - R.level) * (1 - Math.exp(-1.1 * dt));
    }
    const live = ptr && ptr.seen && ptr.inside;
    for (const c of this.candles) {
      const fx = c.x + off[0];
      const fy = this.railY - c.h - 1.2 + off[1];
      if (waving && c.lit < 1) {
        const v = reach(fx, fy);
        if (v > 0 && c.lit === 0) c.flare = 1; // 点着的那一下
        c.lit = Math.max(c.lit, v);
      }
      if (c.pending != null && (c.delay -= dt) <= 0) {
        if (c.pending && !c.out) c.smoke = 1;  // 灭了：冒一缕烟
        if (!c.pending && c.out) c.flare = 0.8; // 重新点着：先窜高一下
        c.out = c.pending;
        c.pending = null;
      }
      c.outK += ((c.out ? 1 : 0) - c.outK) * (1 - Math.exp(-(c.out ? 7 : 4) * dt));
      c.smoke = Math.max(0, c.smoke - dt / 3.2);
      c.flare = Math.max(0, c.flare - dt * 1.6);
      // 光标从旁边划过：火苗被带得歪一下
      let target = 0;
      if (live) {
        const d = Math.hypot(ptr.x - fx, ptr.y - fy);
        target = clamp(-ptr.vx / 1500, -0.55, 0.55) * Math.exp(-(d * d) / (2 * 170 * 170));
      }
      c.lv += ((target - c.lean) * 40 - c.lv * 7) * dt;
      c.lean += c.lv * dt;
    }
    const cat = this.cat;
    if (cat) {
      if (waving && cat.lit < 1) cat.lit = Math.max(cat.lit, reach(cat.x + off[0], this.railY - 4 * this.u + off[1]));
      cat.nextBlink -= dt;
      if (cat.nextBlink <= 0) {
        cat.blink = 0.2;
        cat.nextBlink = 3.5 + Math.random() * 6;
      }
      cat.blink = Math.max(0, cat.blink - dt);
      let look = 0;
      if (live) {
        const dx = ptr.x - (cat.x + off[0]);
        const dy = ptr.y - (this.railY + off[1]);
        if (Math.hypot(dx, dy) < 320) look = clamp(dx / 200, -1, 1);
      }
      cat.look += (look - cat.look) * (1 - Math.exp(-4 * dt));
      // 尾巴：慢慢地摆；光标靠近时摆得快一点
      const tgt = Math.sin(this.t * (0.9 + Math.abs(look) * 1.4)) * (0.55 + 0.35 * Math.abs(look));
      cat.tv += ((tgt - cat.tail) * 9 - cat.tv * 3.5) * dt;
      cat.tail += cat.tv * dt;
    }
    // 灯塔：二十秒转一圈（两束光，背对背）；被光波点着的那一下先亮一闪
    const lh = this.lh;
    if (lh) {
      lh.ang += (dt * TAU) / 20;
      if (waving && lh.lit < 1) {
        const v = reach(lh.x, lh.lampY);
        if (v > 0 && lh.lit === 0) lh.flare = 1;
        lh.lit = Math.max(lh.lit, v);
      }
      lh.flare = Math.max(0, lh.flare - dt * 0.9);
      lh.flash = Math.pow(Math.abs(Math.sin(lh.ang)), 40); // 有一束光正对着你
      const k = this.opt.lighthouse > 0 ? smooth(clamp(lh.lit)) : 0;
      this.lhEnv = { x: lh.x, wl: lh.wl, k, flash: Math.max(lh.flash, lh.flare * 0.7) };
    }
    this.sea.update(dt, ptr, { ambient: env.ambient, doze: this.doze });
  }

  drawLayer(ctx, L, ox, oy, a) {
    if (!L || a < 0.003) return;
    ctx.globalAlpha = a;
    ctx.drawImage(L.c, ox, L.top + oy, this.W, L.bottom - L.top);
    ctx.globalAlpha = 1;
  }

  /**
   * 海、远处的岛、灯塔、大教堂：按远近穿插着画（近处的岛会挡住它后面的水光、涟漪）。
   * env: { off: { far, mid, near }, a, sky, moon, moonA, lampOn, waving, dark }
   */
  drawScene(ctx, env) {
    if (this.opt.gothic <= 0 || !this.far) return;
    const { off, a } = env;
    this.offFarY = off.far[1];
    if (a < 0.003) return;
    const sea = this.sea;
    env.lighthouse = this.opt.lighthouse > 0 ? this.lhEnv : null;
    sea.drawWater(ctx, env);
    // 远处的岛与它们的倒影
    this.drawLayer(ctx, this.far, off.far[0], off.far[1], a);
    this.drawWindows(ctx, 'far', off.far, a * 0.75);
    sea.drawReflection(ctx, 'far', env);
    sea.drawStreaks(ctx, this.windows, 'far', this.far.wl, off.far, a * 0.75);
    sea.drawMist(ctx, env);
    sea.drawSurface(ctx, env, -Infinity, this.wlMid);
    // 灯塔
    if (this.opt.lighthouse > 0) {
      this.drawLighthouse(ctx, off.mid, a);
      sea.drawReflection(ctx, 'mid', env);
      sea.drawStreaks(ctx, this.windows, 'mid', this.wlMid, off.mid, a);
    }
    sea.drawSurface(ctx, env, this.wlMid, this.wlNear);
    // 大教堂
    this.drawLayer(ctx, this.near, off.near[0], off.near[1], a);
    this.drawRose(ctx, off.near, a);
    this.drawWindows(ctx, 'near', off.near, a);
    sea.drawReflection(ctx, 'near', env);
    sea.drawStreaks(ctx, this.windows, 'near', this.wlNear, off.near, a);
    sea.drawSurface(ctx, env, this.wlNear, Infinity);
  }

  drawWindows(ctx, layer, off, a) {
    const u = this.u;
    ctx.globalCompositeOperation = 'lighter';
    for (const w of this.windows) {
      if (w.layer !== layer) continue;
      w.k = w.lit * w.level * (0.82 + 0.18 * Math.sin(this.t * w.sp + w.ph));
      const k = a * w.k;
      if (k < 0.02) continue;
      const x = w.x + off[0];
      const y = w.y + off[1];
      if (w.kind === 'quay') {
        // 码头的灯：一点圆圆的暖光
        const gr = 1.8 * u;
        const g = ctx.createRadialGradient(x, y, 0, x, y, gr);
        g.addColorStop(0, `rgba(255,214,160,${0.5 * k})`);
        g.addColorStop(0.3, `rgba(255,170,120,${0.15 * k})`);
        g.addColorStop(1, 'rgba(255,150,110,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - gr, y - gr, gr * 2, gr * 2);
        ctx.fillStyle = `rgba(255,236,200,${Math.min(1, k)})`;
        ctx.beginPath();
        ctx.arc(x, y, Math.max(0.9, w.w * 0.55), 0, TAU);
        ctx.fill();
        continue;
      }
      const gr = Math.max(w.w, w.h) * 2.6;
      const g = ctx.createRadialGradient(x, y, 0, x, y, gr);
      g.addColorStop(0, `rgba(255,186,128,${0.32 * k})`);
      g.addColorStop(1, 'rgba(255,150,110,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - gr, y - gr, gr * 2, gr * 2);
      // 尖拱形的窗
      ctx.fillStyle = `rgba(255,${layer === 'far' ? 196 : 206},${layer === 'far' ? 150 : 160},${Math.min(1, 0.9 * k)})`;
      ctx.beginPath();
      ctx.moveTo(x - w.w / 2, y + w.h / 2);
      ctx.lineTo(x - w.w / 2, y - w.h / 2 + w.w * 0.5);
      ctx.lineTo(x, y - w.h / 2 - (layer === 'far' ? 0 : 0.15 * u));
      ctx.lineTo(x + w.w / 2, y - w.h / 2 + w.w * 0.5);
      ctx.lineTo(x + w.w / 2, y + w.h / 2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  /** 大教堂的玫瑰窗：一圈暖光，上面压着放射状的石格（熄灯时暗下去，不全灭） */
  drawRose(ctx, off, a) {
    const R = this.rose;
    if (!R) return;
    const k = a * R.lit * R.level * (0.85 + 0.15 * Math.sin(this.t * 0.7));
    if (k < 0.02) return;
    const x = R.x + off[0];
    const y = R.y + off[1];
    ctx.globalCompositeOperation = 'lighter';
    let g = ctx.createRadialGradient(x, y, 0, x, y, R.r * 3);
    g.addColorStop(0, `rgba(255,150,170,${0.16 * k})`);
    g.addColorStop(1, 'rgba(255,120,150,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - R.r * 3, y - R.r * 3, R.r * 6, R.r * 6);
    g = ctx.createRadialGradient(x, y, 0, x, y, R.r);
    g.addColorStop(0, `rgba(255,214,180,${0.75 * k})`);
    g.addColorStop(0.6, `rgba(236,120,150,${0.55 * k})`);
    g.addColorStop(1, `rgba(150,90,200,${0.4 * k})`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, R.r, 0, TAU);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    // 石格
    ctx.strokeStyle = 'rgba(20,13,32,0.95)';
    ctx.lineWidth = Math.max(1, R.r * 0.13);
    ctx.beginPath();
    ctx.arc(x, y, R.r * 0.42, 0, TAU);
    for (let i = 0; i < 8; i++) {
      const t = (i / 8) * TAU;
      ctx.moveTo(x + Math.cos(t) * R.r * 0.42, y + Math.sin(t) * R.r * 0.42);
      ctx.lineTo(x + Math.cos(t) * R.r, y + Math.sin(t) * R.r);
    }
    ctx.stroke();
    ctx.lineWidth = Math.max(1, R.r * 0.18);
    ctx.beginPath();
    ctx.arc(x, y, R.r, 0, TAU);
    ctx.stroke();
  }

  /**
   * 灯塔：礁石与塔身的剪影 → 两束背对背的光（慢慢转）→ 灯室里的光。
   * 光束是横着扫的：转到侧面时最长；转到正对着你时变短、变宽，灯室亮一闪（横竖两道细细的光芒）；转到背面时光束往海平线那边收。
   */
  drawLighthouse(ctx, off, a) {
    const L = this.lh;
    if (!L) return;
    this.drawLayer(ctx, this.mid, off[0], off[1], a);
    this.drawWindows(ctx, 'mid', off, a);
    const lit = smooth(clamp(L.lit)) * a;
    if (lit < 0.01) return;
    const u = this.u;
    const s = L.s;
    const x = L.x + off[0];
    const y = L.lampY + off[1];
    const ca = Math.cos(L.ang);
    const sa = Math.sin(L.ang);
    const flash = Math.max(L.flash, L.flare * 0.7);
    ctx.globalCompositeOperation = 'lighter';
    this.drawBeam(ctx, x, y, ca, sa, lit, u);
    this.drawBeam(ctx, x, y, -ca, -sa, lit, u);
    // 灯的光晕（很小，亮的是灯本身；正对着你时也只是稍微大一点）
    const gr = (2 + 2.4 * flash) * u;
    const g = ctx.createRadialGradient(x, y, 0, x, y, gr);
    g.addColorStop(0, `rgba(255,240,214,${(0.42 + 0.3 * flash) * lit})`);
    g.addColorStop(0.3, `rgba(255,200,140,${(0.12 + 0.14 * flash) * lit})`);
    g.addColorStop(1, 'rgba(255,170,120,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - gr, y - gr, gr * 2, gr * 2);
    // 灯室的玻璃
    ctx.fillStyle = `rgba(255,228,176,${0.85 * lit})`;
    ctx.fillRect(x - 0.84 * s, L.yr + off[1], 1.68 * s, L.yl - L.yr);
    // 正对着你的那一下：横竖两道细细的光芒（一颗四角星）
    if (flash > 0.02) {
      const fw = 11 * u * flash;
      const hg = ctx.createLinearGradient(x - fw, 0, x + fw, 0);
      hg.addColorStop(0, 'rgba(255,230,200,0)');
      hg.addColorStop(0.5, `rgba(255,248,232,${0.6 * flash * lit})`);
      hg.addColorStop(1, 'rgba(255,230,200,0)');
      ctx.fillStyle = hg;
      ctx.fillRect(x - fw, y - 0.6, fw * 2, 1.2);
      const vg = ctx.createLinearGradient(0, y - fw * 0.3, 0, y + fw * 0.3);
      vg.addColorStop(0, 'rgba(255,230,200,0)');
      vg.addColorStop(0.5, `rgba(255,248,232,${0.6 * flash * lit})`);
      vg.addColorStop(1, 'rgba(255,230,200,0)');
      ctx.fillStyle = vg;
      ctx.fillRect(x - 0.6, y - fw * 0.3, 1.2, fw * 0.6);
    }
    ctx.globalCompositeOperation = 'source-over';
    // 灯室中间的一根窗棂
    ctx.fillStyle = `rgba(36,26,58,${a})`;
    ctx.fillRect(x - 0.06 * s, L.yr + off[1], 0.12 * s, L.yl - L.yr);
  }

  /** 一束灯塔的光：(cx, fz) 是光束方向的横向分量与朝向你的分量 */
  drawBeam(ctx, x, y, cx, fz, lit, u) {
    const side = cx >= 0 ? 1 : -1;
    const proj = Math.abs(cx);
    const toward = Math.max(0, fz);
    const away = Math.max(0, -fz);
    const len = this.W * 0.34 * (0.14 + 0.86 * proj);
    const ex = x + side * len;
    const ey = y + (this.hz - y) * 0.3 * away - 1.5 * u * toward;
    const w0 = 0.35 * u;
    const w1 = (1.2 + 3.2 * proj + 2.4 * toward) * u;
    const al = 0.1 * lit * (0.3 + 0.7 * proj) * (1 + 0.8 * toward) * (1 - 0.3 * this.doze);
    if (al < 0.004) return;
    const dx = ex - x;
    const dy = ey - y;
    const dl = Math.hypot(dx, dy) || 1;
    const nx = -dy / dl;
    const ny = dx / dl;
    const g = ctx.createLinearGradient(x, y, ex, ey);
    g.addColorStop(0, `rgba(255,236,200,${al})`);
    g.addColorStop(0.3, `rgba(255,214,170,${al * 0.5})`);
    g.addColorStop(1, 'rgba(255,200,160,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x + nx * w0, y + ny * w0);
    ctx.lineTo(ex + nx * w1, ey + ny * w1);
    ctx.lineTo(ex - nx * w1, ey - ny * w1);
    ctx.lineTo(x - nx * w0, y - ny * w0);
    ctx.closePath();
    ctx.fill();
  }

  /** 近景：石栏杆 + 蜡烛 + 黑猫 */
  drawParapet(ctx, off, a) {
    if (this.opt.gothic <= 0 || a < 0.003) return;
    this.drawLayer(ctx, this.parapet, off[0], off[1], a);
    if (this.opt.candles > 0) for (const c of this.candles) this.drawCandle(ctx, c, off, a);
    if (this.cat) this.drawCat(ctx, this.cat, off, a);
  }

  drawCandle(ctx, c, off, a) {
    const u = this.u;
    const x = c.x + off[0];
    const base = this.railY + off[1];
    const top = base - c.h;
    // 蜡烛本身：一侧被火光照亮的象牙色，顶上有几道蜡泪
    ctx.globalAlpha = a;
    const g = ctx.createLinearGradient(x - c.w / 2, 0, x + c.w / 2, 0);
    const warm = 1 - 0.55 * c.outK; // 灭了以后，被火光照亮的那一侧也暗下去
    g.addColorStop(0, 'rgb(118,92,104)');
    g.addColorStop(0.35, `rgb(${Math.round(120 + 94 * warm)},${Math.round(104 + 88 * warm)},${Math.round(120 + 76 * warm)})`);
    g.addColorStop(1, 'rgb(96,74,92)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x - c.w / 2, base);
    ctx.lineTo(x - c.w / 2, top + 0.25 * u);
    ctx.quadraticCurveTo(x - c.w / 2, top, x - c.w * 0.2, top + 0.05 * u);
    ctx.lineTo(x - c.w * 0.25, top + 0.75 * u); // 一道蜡泪
    ctx.quadraticCurveTo(x - c.w * 0.12, top + 0.95 * u, x - c.w * 0.05, top + 0.1 * u);
    ctx.quadraticCurveTo(x + c.w / 2, top - 0.05 * u, x + c.w / 2, top + 0.3 * u);
    ctx.lineTo(x + c.w / 2, base);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    if (c.smoke > 0.01) this.drawSmoke(ctx, c, x, top, a);
    // 火苗
    const lit = smooth(clamp(c.lit)) * (1 - c.outK);
    if (lit < 0.01) {
      this.drawWick(ctx, x, top, 0, a);
      return;
    }
    const n = Math.sin(this.t * 7.3 + c.seed) * 0.5 + Math.sin(this.t * 12.1 + c.seed * 1.7) * 0.3 + Math.sin(this.t * 3.1 + c.seed) * 0.2;
    const sleepy = 1 - 0.22 * this.doze;
    const fh = (1.55 + 0.12 * n + 1.1 * c.flare) * u * lit * sleepy;
    const fw = (0.5 + 0.04 * n + 0.18 * c.flare) * u * Math.max(0.3, lit);
    const fx = x;
    const fy = top - 0.15 * u;
    const lean = c.lean + 0.05 * Math.sin(this.t * 2.3 + c.seed);
    // 暖光：照亮周围，也落在扶手上
    ctx.globalCompositeOperation = 'lighter';
    const R = (7 + 2.5 * c.flare) * u * sleepy;
    let gl = ctx.createRadialGradient(fx, fy - fh * 0.4, 0, fx, fy - fh * 0.4, R);
    gl.addColorStop(0, `rgba(255,176,112,${0.2 * a * lit})`);
    gl.addColorStop(0.35, `rgba(255,120,90,${0.07 * a * lit})`);
    gl.addColorStop(1, 'rgba(255,100,80,0)');
    ctx.fillStyle = gl;
    ctx.fillRect(fx - R, fy - fh * 0.4 - R, R * 2, R * 2);
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(lean);
    // 外焰（玫瑰橙）→ 内焰（暖白）
    gl = ctx.createRadialGradient(0, -fh * 0.28, 0, 0, -fh * 0.32, fh * 0.78);
    gl.addColorStop(0, `rgba(255,246,222,${0.95 * a * lit})`);
    gl.addColorStop(0.35, `rgba(255,196,110,${0.85 * a * lit})`);
    gl.addColorStop(0.75, `rgba(255,96,72,${0.4 * a * lit})`);
    gl.addColorStop(1, 'rgba(255,80,70,0)');
    ctx.fillStyle = gl;
    ctx.beginPath();
    ctx.moveTo(0, 0.12 * u);
    ctx.bezierCurveTo(fw, 0, fw * 0.9, -fh * 0.55, 0, -fh);
    ctx.bezierCurveTo(-fw * 0.9, -fh * 0.55, -fw, 0, 0, 0.12 * u);
    ctx.fill();
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
    this.drawWick(ctx, x, top, lean, a);
  }

  drawWick(ctx, x, top, lean, a) {
    const u = this.u;
    ctx.strokeStyle = `rgba(30,18,24,${a})`;
    ctx.lineWidth = Math.max(1, 0.12 * u);
    ctx.beginPath();
    ctx.moveTo(x, top + 0.05 * u);
    ctx.lineTo(x + lean * 0.3 * u, top - 0.35 * u);
    ctx.stroke();
  }

  /** 蜡烛灭了以后的一缕烟：细细的、弯弯的，往上飘、越来越淡 */
  drawSmoke(ctx, c, x, top, a) {
    const u = this.u;
    const age = 1 - c.smoke;
    const h = (1.6 + 7.5 * age) * u;
    const y0 = top - 0.35 * u;
    const g = ctx.createLinearGradient(0, y0 - h, 0, y0);
    g.addColorStop(0, 'rgba(176,164,198,0)');
    g.addColorStop(1, `rgba(176,164,198,${(0.4 * c.smoke * a).toFixed(3)})`);
    ctx.strokeStyle = g;
    ctx.lineWidth = Math.max(1, 0.14 * u);
    ctx.beginPath();
    for (let i = 0; i <= 18; i++) {
      const f = i / 18;
      const yy = y0 - h * f;
      const xx = x + Math.sin(f * 5.5 - this.t * 2.4 + c.seed) * (0.08 + 0.9 * f) * u;
      if (i) ctx.lineTo(xx, yy);
      else ctx.moveTo(xx, yy);
    }
    ctx.stroke();
  }

  /** 黑猫：坐在扶手上望着她，尾巴慢慢摆；眼睛是两点暖金色，会眨，她睡着时也眯起来 */
  drawCat(ctx, cat, off, a) {
    const u = this.u;
    const x = cat.x + off[0];
    const b = this.railY + off[1]; // 扶手上沿
    const s = u * 1.05;
    const p = new Path2D();
    // 身体（坐姿，下宽上窄）
    p.moveTo(x - 1.25 * s, b);
    p.bezierCurveTo(x - 1.55 * s, b - 1.4 * s, x - 1.05 * s, b - 2.75 * s, x - 0.45 * s, b - 3.05 * s);
    p.lineTo(x + 0.35 * s, b - 2.95 * s);
    p.bezierCurveTo(x + 1.1 * s, b - 2.4 * s, x + 1.45 * s, b - 1.0 * s, x + 1.2 * s, b);
    p.closePath();
    // 头（朝左偏一点，望向她）与耳朵
    const hx = x - 0.45 * s + cat.look * 0.12 * s;
    const hy = b - 3.75 * s;
    p.moveTo(hx + 0.95 * s, hy);
    p.arc(hx, hy, 0.95 * s, 0, TAU);
    p.moveTo(hx - 0.85 * s, hy - 0.35 * s);
    p.lineTo(hx - 0.7 * s, hy - 1.55 * s);
    p.lineTo(hx - 0.15 * s, hy - 0.8 * s);
    p.closePath();
    p.moveTo(hx + 0.2 * s, hy - 0.85 * s);
    p.lineTo(hx + 0.75 * s, hy - 1.5 * s);
    p.lineTo(hx + 0.88 * s, hy - 0.3 * s);
    p.closePath();
    // 尾巴：从身后绕出来，末端向上卷，随 cat.tail 摆动
    const tw = cat.tail;
    p.moveTo(x + 1.0 * s, b - 0.15 * s);
    p.bezierCurveTo(x + 2.6 * s, b - 0.05 * s, x + (2.9 + tw * 0.4) * s, b - (1.4 + tw * 0.5) * s, x + (2.3 + tw * 0.9) * s, b - (2.5 + tw * 0.3) * s);
    p.bezierCurveTo(x + (2.1 + tw * 0.9) * s, b - (2.3 + tw * 0.3) * s, x + (2.55 + tw * 0.35) * s, b - 1.2 * s, x + 1.0 * s, b - 0.55 * s);
    p.closePath();
    ctx.globalAlpha = a;
    this.paint(ctx, p, 'rgb(12,7,18)', 'rgba(176,156,236,0.6)');
    ctx.globalAlpha = 1;
    // 眼睛
    const lit = smooth(clamp(cat.lit));
    const open = (cat.blink > 0 ? 0.15 : 1) * (1 - 0.85 * this.doze);
    if (lit < 0.02 || open < 0.05) return;
    ctx.globalCompositeOperation = 'lighter';
    for (const ex of [-0.42, 0.18]) {
      const px = hx + (ex + cat.look * 0.12) * s;
      const py = hy + 0.05 * s;
      const gr = ctx.createRadialGradient(px, py, 0, px, py, 0.6 * s);
      gr.addColorStop(0, `rgba(255,214,140,${0.55 * a * lit * open})`); // 眯起眼时，眼里的光也收起来
      gr.addColorStop(1, 'rgba(255,190,120,0)');
      ctx.fillStyle = gr;
      ctx.fillRect(px - 0.6 * s, py - 0.6 * s, 1.2 * s, 1.2 * s);
      ctx.fillStyle = `rgba(255,232,170,${0.95 * a * lit})`;
      ctx.beginPath();
      ctx.ellipse(px, py, 0.17 * s, 0.13 * s * open, 0, 0, TAU);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}

/** 每扇窗大约每 w.flip 秒有一次机会换亮灭（用时间分段判断，避免每帧掷骰子） */
function r01(w, t) {
  const slot = Math.floor((t + w.ph * 10) / w.flip);
  if (slot !== w.slot) {
    const first = w.slot === undefined;
    w.slot = slot;
    return !first;
  }
  return false;
}
