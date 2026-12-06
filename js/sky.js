// 背景（v6 起；v8 加了月亮、浅眠屿的海与岛）
//
// 层次，由远到近：
//   星云（两层缓慢漂移的雾，一冷一暖）→ 光标那盏灯在雾里照出的微光 → 圆光的射线 → 星野 → 月亮 → 流星、蝙蝠
//   → 三组星座（「鳞」是一串菱形，「线」是一道红线，「羽」在月亮与圆光之间）
//   → 浅眠屿（ground.js / sea.js）：海、海平线上的小岛、灯塔、大教堂，倒影、碎光、涟漪、偶尔一只小船
//   → 垂丝（从顶端垂下的细线，末端一颗菱形珠，光标掠过会被推开；都停在海面之上；左侧文字后面另有一组）
//   → 地面的雾 → 她身后的石栏杆、蜡烛、黑猫 → 浮光（前景虚焦光斑）
//   → 暗月（圆光：月面 + 外圈光晕 + 细环）→ 缓缓上升的火星
//
// 全部画在「模型坐标系」里，与角色共用同一套镜头；每层有自己的视差系数，镜头一推，整个背景会有纵深。
//
// 圆光的亮度与 v2 相同（淡淡的）：呼吸只会让它暗一点点；光冠、涨亮都只是细环本身微微一亮。
//
// 出场时：
//   · 加载的那道细线是一道竖着的瞳缝（vis.open 0→1）：它像眼睛一样睁开，月面从缝里透出来，最后合拢成圆环。
//   · 睁眼之前「屏息」（hush）：星点、星云暗一点，火星慢慢向她聚拢（gather）。
//   · 睁眼那一闪引出一圈光波（emitWave）：光波经过哪里，那里的星点就亮一下、星座被点亮、垂丝被吹开、火星被推开；
//     碰到圆环时，一点光从离她最近的地方（肩后）沿两侧向上跑，合成一顶很淡的光冠。
// 首页常态：
//   · 光标是夜里的一盏小灯（lamp）：周围的雾被淡淡照亮，近处的星星、星座亮起来，火星慢慢向它聚拢。
//   · 点击头部时，同样的光波以很淡的涟漪再来一次。
import { TAU, clamp, lerp, rng, smooth, remap, bump, easeInOutCubic, easeInOutSine, RING_SPIN, ringGradient, drawRingBead } from './util.js';
import { Ground } from './ground.js';
import { eorzeaDay } from './eorzea.js';

/** 点 (px,py) 到线段 (x0,y0)-(x1,y1) 的距离 */
const segDist = (px, py, x0, y0, x1, y1) => {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const t = clamp(((px - x0) * dx + (py - y0) * dy) / (dx * dx + dy * dy || 1));
  return Math.hypot(px - (x0 + dx * t), py - (y0 + dy * t));
};

const TILE = 256;
const CROWN_T = 0.85; // 光冠：光沿圆环从最近点跑到顶上用多久（秒）
// 月亮的光从哪边来（x 向右，y 向下，z 朝向观者）：从左下方的背后照过来，亮的一弯朝向她
const MOON_L = (() => {
  const v = [-0.8, 0.34, -0.5];
  const n = Math.hypot(...v);
  return v.map((c) => c / n);
})();

/* ── 可无缝平铺的分形噪声（星云用） ── */
function noiseTile(seed, lattice, octaves, gain) {
  const r = rng(seed);
  const grids = [];
  for (let o = 0; o < octaves; o++) {
    const f = lattice * (1 << o);
    const g = new Float32Array(f * f);
    for (let i = 0; i < g.length; i++) g[i] = r();
    grids.push({ f, g });
  }
  let norm = 0;
  for (let o = 0, a = 1; o < octaves; o++, a *= gain) norm += a;
  const out = new Float32Array(TILE * TILE);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      let v = 0;
      let a = 1;
      for (let o = 0; o < octaves; o++) {
        const { f, g } = grids[o];
        const fx = (x / TILE) * f;
        const fy = (y / TILE) * f;
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const tx = fx - x0;
        const ty = fy - y0;
        const sx = tx * tx * (3 - 2 * tx);
        const sy = ty * ty * (3 - 2 * ty);
        const xa = x0 % f;
        const ya = y0 % f;
        const xb = (x0 + 1) % f;
        const yb = (y0 + 1) % f;
        v += a * lerp(lerp(g[ya * f + xa], g[ya * f + xb], sx), lerp(g[yb * f + xa], g[yb * f + xb], sx), sy);
        a *= gain;
      }
      out[y * TILE + x] = v / norm;
    }
  }
  return out;
}

function colorize(noise, ramp) {
  const c = document.createElement('canvas');
  c.width = c.height = TILE;
  const g = c.getContext('2d');
  const img = g.createImageData(TILE, TILE);
  for (let i = 0; i < noise.length; i++) {
    const [r, gg, b, a] = ramp(noise[i], i);
    img.data[i * 4] = r;
    img.data[i * 4 + 1] = gg;
    img.data[i * 4 + 2] = b;
    img.data[i * 4 + 3] = a;
  }
  g.putImageData(img, 0, 0);
  return c;
}

const sstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/* ── 星座：坐标是相对圆光中心的模型像素（x 向右，y 向下）。
      「鳞」：三个叠起来的菱形，和她颈上的鳞纹同形；「线」：一道红线，由星子连成；「羽」：右上角的一小串。 ── */
const CONSTELLATIONS = [
  {
    name: '鳞', k: 0.42, red: false,
    pts: [[-1050, -610], [-1185, -470], [-925, -435], [-1062, -300], [-1195, -188], [-935, -150], [-1072, -58], [-862, -528], [-1268, -332]],
    lines: [[0, 1], [0, 2], [1, 3], [2, 3], [3, 4], [3, 5], [4, 6], [5, 6]],
  },
  {
    name: '线', k: 0.5, red: true,
    pts: [[-1637, 593], [-1478, 469], [-1284, 399], [-1143, 240], [-985, 169], [-861, 46]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]],
  },
  {
    // v8：挪到圆光与月亮之间的那片天上（右下方有了教堂的尖塔，原来的位置会被挡住）
    name: '羽', k: 0.4, red: false,
    pts: [[110, -536], [216, -413], [93, -289], [269, -183], [181, -60]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4]],
  },
];

/* ── 星野按艾欧泽亚的日子洗牌（第 25 轮）──
      同一个 ET 日（现实约 70 分钟）里，所有人看到的星空都一样；过了 ET 0 点，换一片新的（旧的慢慢淡出、新的慢慢浮现）。
      只换星星本身（位置、大小、颜色、闪烁的节奏）；星座、月亮、垂丝是专门摆好的，不跟着变。开关：config.js → background.starsET */
const STAR_SEED = 20261205;
const starSeed = (day) => (Math.imul(day ^ 0x9e3779b9, 2654435761) ^ STAR_SEED) >>> 0;
function makeStars(seed) {
  const r = rng(seed);
  return Array.from({ length: 560 }, () => ({
    x: lerp(-2800, 5000, r()),
    y: lerp(-1800, 4000, r()),
    d: lerp(0.1, 0.8, Math.pow(r(), 1.5)),
    size: lerp(0.7, 2.0, Math.pow(r(), 3)),
    ph: r() * TAU,
    sp: lerp(0.35, 1.5, r()),
    tint: r() < 0.62 ? 0 : r() < 0.6 ? 1 : 2,
  }));
}
const STAR_FADE = 12; // 换星空时交叠的秒数

export class Sky {
  /**
   * @param ring [中心x, 中心y, 半径]（模型画布像素）
   * @param bg   各层的强度倍率 { nebula, rays, constellations, threads, bokeh, fog }，0 = 关闭
   * @param opts { breathe }：圆光随呼吸起伏的幅度
   */
  constructor(canvas, ring, bg = {}, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.ring = ring;
    this.bg = { nebula: 1, rays: 1, constellations: 1, threads: 1, bokeh: 1, fog: 1, moon: 1, gothic: 1, candles: 1, cat: 1, bats: 1, meteors: 1, ...bg };
    this.breathe = opts.breathe ?? 0.08;
    this.W = 0;
    this.H = 0;
    this.dpr = 1;
    this.t = 0;
    this.frames = 0;   // 已经画过多少帧（出场用它确认「细线已经在画布上了」再撤掉 CSS 细线）
    this.pulse = 0;    // 点击表情 / 光冠合拢时让圆环涨亮一下
    this.pulseGoal = 0;
    this.glow = 1;     // 光晕强度（出场时她显形前后会短暂增强，用来勾出她的轮廓；睁眼后涨起来）
    this.breath = 0.5; // 她这一帧的呼吸（0..1），圆光跟着起伏
    this.hush = 0;     // 屏息（0..1）：睁眼之前星空暗下来一点
    this.gather = 0;   // 火星向她聚拢（0..1）
    this.gatherAt = [ring[0], ring[1] + 160]; // 光波的出发点（人物的模型坐标；出场时是两眼的中点）
    this.gatherScreen = [0, 0];               // 屏息时火星聚拢到哪里（屏幕坐标：两眼的中点）
    this.waves = [];   // 光波：见 emitWave
    this.lamp = { x: 0, y: 0, on: 0 }; // 光标那盏灯（屏幕坐标；on 0..1 由 main 平滑后写入）
    this.lantern = opts.lantern ?? 1;  // 灯照亮夜空的强度
    this.textRight = 0; // 左侧文字栏的右边界（像素）：星座与垂丝在它左边会淡掉，不干扰文字
    this.vis = {
      line: 0, open: 1, lineHalf: 220, // 出场的瞳缝：line = 细线本身的亮度，open = 睁开的程度
      ring: 1, disc: 1, halo: 1, stars: 1, nebula: 1, rays: 1, cons: 1, threads: 1, bokeh: 1, fog: 1, embers: 1, moon: 1, ground: 1,
    };
    this.figureRight = 0; // 首页时人物右缘的屏幕横坐标：月亮要让开她
    // 每颗星座星子「被点亮」的程度：首页常态全亮；第一次的完整出场里，要等睁眼的光波扫过才亮
    this.consLit = CONSTELLATIONS.map((c) => new Float32Array(c.pts.length).fill(1));
    const r = rng(20261205);
    this.rand = r;

    this.stars = [];
    for (let i = 0; i < 560; i++) {
      this.stars.push({
        x: lerp(-2800, 5000, r()),
        y: lerp(-1800, 4000, r()),
        d: lerp(0.1, 0.8, Math.pow(r(), 1.5)),
        size: lerp(0.7, 2.0, Math.pow(r(), 3)),
        ph: r() * TAU,
        sp: lerp(0.35, 1.5, r()),
        tint: r() < 0.62 ? 0 : r() < 0.6 ? 1 : 2,
      });
    }
    // 第 25 轮：星星按艾欧泽亚的日子换。上面那一片照旧算一遍，只是为了让后面火星、垂丝用到的随机数和以前一样（它们的摆放不变）
    this.starDay = this.bg.starsET ? eorzeaDay() : null;
    if (this.starDay !== null) this.stars = makeStars(starSeed(this.starDay));
    this.starsPrev = null; // 换星空时旧的那一片（慢慢淡出）
    this.starFade = 1;
    this.embers = Array.from({ length: 46 }, () => this.newEmber(true));

    // 垂丝：从顶端垂下，k 越大越近（更长、更亮、视差更大）
    this.threads = Array.from({ length: 40 }, () => {
      const k = lerp(0.35, 1.3, r());
      return {
        x: lerp(-1900, 3000, r()),
        k,
        len: lerp(90, 800, Math.pow(r(), 1.25)) * (0.72 + 0.45 * k),
        w: lerp(0.8, 1.7, k / 1.3),
        a: lerp(0.2, 0.52, r()),
        red: r() < 0.4,
        ph: r() * TAU,
        om: lerp(0.25, 0.6, r()),
        amp: lerp(2, 9, r()),
        bead: r() < 0.88,
        bs: lerp(2.2, 5.4, r()),
        stag: r() * 0.55,
        bend: 0,
        bv: 0,
      };
    });
    // 原始的摆放记下来：右侧的整理（layoutRightThreads）每次都从这里重新开始
    for (const th of this.threads) {
      th.charm = th.bead ? 'bead' : null;
      th.orig = { x: th.x, len: th.len, k: th.k, a: th.a, red: th.red, charm: th.charm, bs: th.bs };
      th.hidden = false;
    }
    this.homeFrame = null; // 背景的首页镜头（skyHome）与她头部的屏幕范围，main 写入
    this.headBox = null;
    // 左侧文字栏里的垂丝（v8）：挂在字的后面、更淡；屏幕上的位置在 layoutLeftThreads 里按文字的位置算。
    // 越靠左越短（像一排流苏），越靠近她越长；三根挂的不是菱形珠，而是一弯小月牙、两颗四角星。
    {
      const q = rng(5203);
      const n = 16;
      this.leftThreads = Array.from({ length: n }, (_, i) => {
        const sx = (i + 0.2 + 0.6 * q()) / n;
        const k = lerp(0.5, 1.15, q());
        const fringe = q() < 0.3;
        const lf = fringe ? lerp(0.035, 0.08, q()) : lerp(0.06, 0.18, q()) + 0.5 * Math.pow(sx, 1.15) * lerp(0.65, 1.15, q());
        return {
          sx, k, lf,
          up: q() < 0.45,        // 末端落在字上时：true = 挪到那段字上方，false = 挪到下方
          w: lerp(0.7, 1.3, k / 1.15),
          a: lerp(0.15, 0.28, q()),
          red: q() < 0.3,
          ph: q() * TAU,
          om: lerp(0.25, 0.55, q()),
          amp: lerp(1.5, 6, q()),
          bs: lerp(2.0, 4.0, q()),
          charm: q() < 0.9 ? 'bead' : null,
          jit: q(), // 挪到字的上方 / 下方时再错开一点，免得几颗珠子排成一条直线
          stag: q() * 0.55,
          bend: 0, bv: 0, px: 0, py: 0, on: false,
        };
      });
      // 小月牙挂在「屿」字的右边；一颗星落在状态行下方，一颗挂在标题上方
      for (const [i, c, lf, up] of [[14, 'moon', 0.27, false], [4, 'star', 0.5, false], [9, 'star', 0.07, true]]) {
        Object.assign(this.leftThreads[i], { charm: c, lf, up, red: false, bs: c === 'moon' ? 4.4 : 3.6, a: 0.27 });
      }
      this.leftLaidOut = false;
    }

    // 浮光：前景里虚焦的光斑——不是圆的，是一枚枚菱形的鳞片，慢慢翻转、上升
    this.bokeh = Array.from({ length: 16 }, () => ({
      x: lerp(-1400, 3300, r()),
      y: lerp(-300, 2600, r()),
      rad: lerp(28, 120, Math.pow(r(), 1.6)),
      a: lerp(0.05, 0.15, r()),
      k: lerp(1.3, 1.9, r()),
      tint: Math.floor(r() * 3),
      vy: lerp(-9, -3, r()),
      vx: lerp(-5, 5, r()),
      ph: r() * TAU,
      rot: lerp(-0.7, 0.7, r()),
      spin: lerp(-0.12, 0.12, r()),
    }));

    // 地面的雾
    this.fogs = Array.from({ length: 6 }, (_, i) => ({
      x: lerp(-1400, 3400, i / 5) + lerp(-200, 200, r()),
      y: lerp(1850, 2300, r()),
      w: lerp(1500, 2600, r()),
      h: lerp(380, 640, r()),
      a: lerp(0.07, 0.16, r()),
      k: lerp(0.55, 0.85, r()),
      vx: lerp(-18, 18, r()),
      warm: r() < 0.4,
    }));

    this.moon = this.buildMoon();
    this.raySprite = this.buildRays();
    this.bokehSprites = [[200, 150, 255], [255, 96, 134], [150, 190, 255]].map((c) => this.buildBokeh(c));
    this.fogSprites = [[120, 80, 170], [170, 36, 84]].map((c) => this.buildFog(c));
    this.starGlow = this.buildStarGlow();
    this.moonSprite = this.buildMoonSprite();
    this.cloudSprite = this.buildMoonCloud();
    // 飘过月亮的薄云：p 是走到哪儿了（0..1，从左到右），v 是每秒走多少，dy / h / w 以月亮半径为单位
    this.moonClouds = [
      { p: 0.18, v: 0.011, dy: 0.32, h: 1.3, w: 5.6, a: 0.85 },
      { p: 0.66, v: 0.0075, dy: -0.42, h: 0.9, w: 4.2, a: 0.6 },
    ];
    this.moonPlace = null; // 月亮这一帧在屏幕上的位置 { x, y, r }（垂丝、流星、蝙蝠要用）
    this.ringPlace = null; // 圆光这一帧在屏幕上的位置 { x, y, r }
    // 哥特的地面：远处的尖塔与城堡、她身后的石栏杆、蜡烛与黑猫（见 ground.js）
    this.ground = new Ground({
      gothic: this.bg.gothic, candles: this.bg.candles, cat: this.bg.cat,
      lighthouse: this.bg.lighthouse ?? 1, boats: this.bg.boats ?? 1,
    });
    this.doze = 0; // 她睡着的程度（main 写入）：烛火矮一点、猫也眯起眼
    this.ringSpin = 0; // 圆光那一圈转到的角度（v9.3 第 16 轮）：一直慢慢转；完整入场时从加载画面卷成的圆环接过这个角度
    this.dark = 0; // 熄灯的程度（main 写入）：城里的灯熄了，星星更亮一点
    // 小巧思：偶尔一只小蝙蝠从月亮前飞过（点一下月亮也会飞出一只）；偶尔一颗流星
    this.ambient = false; // 首页常态才放，出场时不放
    this.bats = [];
    this.nextBat = 16 + Math.random() * 18;
    this.meteors = [];
    this.nextMeteor = 8 + Math.random() * 12;

    // 星云：两层，冷（蓝紫的丝缕）与暖（绛红的团雾）
    const cold = noiseTile(11, 3, 6, 0.55);
    const warm = noiseTile(29, 3, 5, 0.5);
    this.nebCold = colorize(cold, (n) => {
      const ridge = Math.pow(1 - Math.abs(2 * n - 1), 2.4); // 脊状噪声 → 丝缕
      const t = sstep(0.35, 0.95, ridge);
      return [40 + 70 * t, 44 + 60 * t, 120 + 100 * t, 255 * t * 0.5];
    });
    this.nebWarm = colorize(warm, (n) => {
      const t = sstep(0.46, 0.8, n);
      return [112 + 80 * t, 18 + 16 * t, 66 + 34 * t, 255 * t * 0.5];
    });
  }

  newEmber(initial) {
    const r = this.rand;
    const life = lerp(7, 13, r());
    return {
      x: lerp(-900, 3000, r()),
      y: initial ? lerp(-200, 2800, r()) : lerp(2000, 3000, r()),
      vx: lerp(-8, 8, r()),
      vy: lerp(-34, -12, r()),
      pvx: 0, // 光波推开 / 屏息时聚拢带来的额外速度（会慢慢消散）
      pvy: 0,
      size: lerp(0.9, 2.5, r()),
      life,
      age: initial ? r() * life : 0,
      ph: r() * TAU,
      d: lerp(0.45, 0.9, r()),
      warm: r() < 0.5,
    };
  }

  resize(W, H, dpr) {
    this.W = W;
    this.H = H;
    this.dpr = Math.min(dpr, 1.5);
    this.canvas.width = Math.round(W * this.dpr);
    this.canvas.height = Math.round(H * this.dpr);
    this.ground.figureRight = this.figureRight;
    this.ground.resize(W, H, dpr);
    this.layoutLeftThreads();
    this.layoutRightThreads();
  }

  /**
   * 首页时人物左右缘的屏幕横坐标：月亮、蜡烛、黑猫、大教堂摆在她右边，灯塔摆在她左边（不压到她身上）。
   * labelsRight = 入口那几行字的右缘（灯塔放在字和她之间）。
   */
  setFigure(right, left, labelsRight, rebuild = true) {
    this.figureRight = right;
    this.ground.setFigure(right, left, labelsRight, rebuild);
    this.layoutRightThreads();
  }

  /** 背景的首页镜头（skyHome）与她头部在屏幕上的范围 [左, 上, 右, 下]：右侧的垂丝按它们整理 */
  setFrame(skyHome, head, marks) {
    this.homeFrame = { ...skyHome };
    this.headBox = head;
    this.headMarks = marks || null; // { eyeY, neckY }：她眼睛、脖子在屏幕上的高度
    this.layoutRightThreads();
  }

  /** 首页时月亮的位置（与 placeMoon 同一个规则，只是不算镜头与视差） */
  moonHome() {
    const { W, H } = this;
    const rm = H * 0.064;
    const x = Math.min(Math.max(W * 0.845, this.figureRight + rm * 1.35), W - rm * 1.15);
    return { x, y: H * 0.2, r: rm };
  }

  /**
   * 右侧垂丝的整理（v9）：
   *   · 她头部右半边后面挤着好几根线，大半被头发挡住——只留两根（最左、最右的），其余挪到她右边空着的夜空里：
   *     一根正对月亮（被月亮截短，挂一弯小月牙：月亮上方挂着一个小月亮），一根在月亮右边，一根在她与月亮之间，都挂四角星
   *   · 右边最靠外的那根也换成四角星
   *   · 窗口太窄、右边放不下时，多出来的线就不画
   */
  layoutRightThreads() {
    const { W, H } = this;
    const sh = this.homeFrame;
    const head = this.headBox;
    for (const th of this.threads) {
      Object.assign(th, th.orig);
      th.hidden = false;
    }
    if (!W || !sh || !head) return;
    const toScreen = (mx) => sh.ax + (mx - sh.fx) * sh.s;
    const toModel = (sx) => sh.fx + (sx - sh.ax) / sh.s;
    const floor = this.ground.seaTopHome() - 26;
    const end = (th) => Math.min(th.len, H * 0.8, floor) - 10;
    // 头部右半边后面、而且真的垂进头发里的线
    const mid = (head[0] + head[2]) / 2;
    const band = this.threads
      .filter((th) => {
        const X = toScreen(th.x);
        return X > mid && X < head[2] + 12 && end(th) > head[1] + 30;
      })
      .sort((a, b) => a.x - b.x);
    const movers = band.length > 2 ? band.slice(1, -1) : [];
    const M = this.moonHome();
    const lo = this.figureRight + 0.03 * W;
    const hi = W - 30;
    const slots = [
      { x: M.x + 2.4 * M.r, end: H * 0.36, charm: 'star', k: 1.0 },
      { x: lerp(lo, M.x - 2.3 * M.r, 0.85), end: H * 0.17, charm: 'star', k: 0.9 },
    ].filter((s) => s.x > lo && s.x < hi);
    movers.forEach((th, i) => {
      const s = slots[i];
      if (!s) {
        th.hidden = true;
        return;
      }
      Object.assign(th, { x: toModel(s.x), len: s.end + 10, k: s.k, charm: s.charm, red: false, a: Math.max(th.a, 0.36), bs: s.charm === 'moon' ? 4.6 : 3.8 });
    });
    // 右边最靠外、看得见的那根（不在角花底下）也换成四角星
    const outer = this.threads
      .filter((th) => !th.hidden && th.charm === 'bead' && !movers.includes(th))
      .map((th) => ({ th, X: toScreen(th.x) }))
      .filter((o) => o.X > M.x + 1.2 * M.r && o.X < W - 8)
      .sort((a, b) => b.X - a.X)[0];
    if (outer) Object.assign(outer.th, { charm: 'star', red: false, bs: 3.6, a: Math.max(outer.th.a, 0.32) });
    // 间距：她右边看得见的线之间至少留一点空，免得两根贴在一起像一根粗线
    const gap = Math.max(22, H * 0.024);
    const vis = this.threads
      .filter((th) => !th.hidden)
      .map((th) => ({ th, X: toScreen(th.x) }))
      .filter((o) => o.X > this.figureRight - 60 && o.X < W + 20)
      .sort((a, b) => a.X - b.X);
    for (let i = 1; i < vis.length; i++) {
      if (vis[i].X - vis[i - 1].X < gap) {
        vis[i].X = vis[i - 1].X + gap;
        vis[i].th.x = toModel(vis[i].X);
      }
    }
    // 月亮上方只留一根（离月亮正中最近的那根），挂一颗四角星；其余的不画
    const overMoon = this.threads
      .filter((th) => !th.hidden && Math.abs(toScreen(th.x) - M.x) < M.r * 1.9 + 12)
      .sort((a, b) => Math.abs(toScreen(a.x) - M.x) - Math.abs(toScreen(b.x) - M.x));
    overMoon.forEach((th, i) => {
      if (i === 0) Object.assign(th, { charm: 'star', red: false, bs: 3.8, a: Math.max(th.a, 0.34) });
      else th.hidden = true;
    });
    // 头部右侧这一带：线与线之间拉开距离（往左挪到她头后面去），不挤成一团
    const g2 = Math.max(48, H * 0.05);
    const zone = this.threads
      .filter((th) => !th.hidden)
      .map((th) => ({ th, X: toScreen(th.x) }))
      .filter((o) => o.X > mid - g2 && o.X < this.figureRight + 0.05 * W)
      .sort((a, b) => a.X - b.X);
    for (let i = zone.length - 2; i >= 0; i--) {
      if (zone[i + 1].X - zone[i].X < g2) {
        zone[i].X = zone[i + 1].X - g2;
        zone[i].th.x = toModel(zone[i].X);
      }
    }
    // 垂在她头后面的线：缩短到头顶上方，末端的坠饰露出来
    for (const o of zone) {
      if (o.X > head[0] + 10 && o.X < head[2] - 10) o.th.len = Math.max(40, head[1] - 6);
    }
    // v9.1：头上那几根短线太短了——伸长到她眼睛和脖子之间（每根长短不一）
    const marks = this.headMarks;
    if (marks) {
      this.threads
        .filter((th) => !th.hidden)
        .map((th) => ({ th, X: toScreen(th.x) }))
        .filter((o) => o.X > head[0] - 30 && o.X < head[2] + 70 && this.textFade(o.X) > 0.05 && o.th.len - 10 < head[1] + H * 0.12)
        .forEach((o) => {
          const f = ((o.th.ph / TAU) * 7.31) % 1; // 每根线自己的一个 0..1
          o.th.len = lerp(marks.eyeY, marks.neckY, 0.15 + 0.7 * f) + 10;
        });
    }
    // 每根看得见的线都挂一样坠饰
    for (const th of this.threads) if (!th.hidden && !th.charm) th.charm = 'bead';
  }

  /** 屏幕上的点是否落在月亮上（点一下月亮，会飞出一只小蝙蝠） */
  hitMoon(x, y) {
    const M = this.moonPlace;
    return !!M && this.bg.moon > 0 && this.vis.moon > 0.5 && Math.hypot(x - M.x, y - M.y) < M.r * 1.25;
  }

  setTextZone(right) {
    this.textRight = right;
    this.layoutLeftThreads();
  }

  /**
   * 左侧文字的位置（屏幕矩形 [左, 上, 右, 下]）：左侧垂丝的挂饰避开它们。
   * labels = 入口的字（线不从它们后面穿过）；spineX = 左边那根红线的横坐标。
   */
  setTextBoxes(boxes, labels, spineX) {
    this.textBoxes = boxes;
    this.labelBoxes = labels;
    this.spineX = spineX;
    this.layoutLeftThreads();
  }

  /** 圆环涨亮一下：先在约 0.2 秒内升上去，再缓缓落回（不是瞬间闪一下） */
  kick(v = 1) {
    this.pulseGoal = Math.max(this.pulseGoal || 0, v);
  }

  /** 星座全部熄灭（第一次的完整出场开始时）/ 全部点亮（首页常态） */
  sleepConstellations() {
    for (const l of this.consLit) l.fill(0);
  }

  wakeConstellations() {
    for (const l of this.consLit) l.fill(1);
  }

  /**
   * 放出一圈光波。
   * @param at     出发点（模型坐标，通常是两眼的中点）
   * @param Rmax   扩到多大（屏幕像素）
   * @param T      用多久扩到 Rmax（秒）
   * @param amp    强度 0..1
   * @param p      半径曲线 r = Rmax·(1 −（1 − t/T）^p)：出发时快、越走越慢
   * @param driven true = 由出场时间轴逐帧设定 wave.t（可以快进 / 拖动），false = 自己按真实时间走
   */
  emitWave({ at, Rmax, T = 1.8, amp = 1, p = 3, driven = false }) {
    const w = {
      ox: at[0], oy: at[1], Rmax, T, amp, p, driven,
      t: 0, r: 0, a: 0, w: 60, x: 0, y: 0,
      kicked: false, threadHit: new Set(), emberHit: new Set(),
    };
    this.waves.push(w);
    return w;
  }

  removeWave(w) {
    const i = this.waves.indexOf(w);
    if (i >= 0) this.waves.splice(i, 1);
  }

  stepWaves(dt, L1, to) {
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      if (!w.driven) w.t += dt;
      const crownDone = w.c0 == null ? w.t > w.T : w.t - w.c0 > CROWN_T + 1.05;
      if (w.t > w.T + 0.15 && crownDone) {
        this.waves.splice(i, 1);
        continue;
      }
      [w.x, w.y] = to(L1, w.ox, w.oy);
      const k = clamp(w.t / w.T);
      w.r = w.Rmax * (1 - Math.pow(1 - k, w.p));
      // 越扩越淡；最后 30% 的时间里慢慢消失；刚出发时还很小，不要一下就是满强度
      w.a = w.amp * (1 - 0.5 * k) * (1 - smooth(remap(k, 0.7, 1))) * clamp(w.r / 50);
      w.w = 55 + 0.09 * w.r; // 波前的宽度
    }
  }

  /** 光标那盏灯在屏幕上 (x,y) 处的亮度加成（0..1）：离灯越近越亮，约两百多像素以外就照不到了 */
  lampBoost(x, y) {
    const L = this.lamp;
    if (L.on < 0.01) return 0;
    const R = this.lampR;
    const d2 = (x - L.x) * (x - L.x) + (y - L.y) * (y - L.y);
    if (d2 > R * R) return 0;
    const f = 1 - Math.sqrt(d2) / R;
    return L.on * this.lantern * f * f;
  }

  /** 光波在屏幕上 (x,y) 处的亮度加成（0 = 不在波前上） */
  waveBoost(x, y) {
    let b = 0;
    for (const w of this.waves) {
      if (w.a < 0.003) continue;
      const d = Math.hypot(x - w.x, y - w.y) - w.r;
      if (d > w.w * 2.2 || d < -w.w * 2.2) continue;
      b += w.a * Math.exp(-(d * d) / (w.w * w.w));
    }
    return b;
  }

  /* ── 预渲染的精灵 ── */

  /** 暗月：月面（含鳞纹）与外圈光晕分成两张，出场时月面先在瞳缝里透出来，光晕等圆环合拢后才漫开 */
  buildMoon() {
    const S = 1280;
    const R = S / 2 / 1.65;
    const mk = () => {
      const c = document.createElement('canvas');
      c.width = c.height = S;
      const g = c.getContext('2d');
      g.translate(S / 2, S / 2);
      return [c, g];
    };
    const haloGrad = (g) => {
      const grad = g.createRadialGradient(0, 0, R * 0.9, 0, 0, R * 1.65);
      grad.addColorStop(0, 'rgba(200,28,78,0.0)');
      grad.addColorStop(0.1, 'rgba(206,30,82,0.30)');
      grad.addColorStop(0.28, 'rgba(150,22,84,0.16)');
      grad.addColorStop(0.62, 'rgba(90,24,110,0.06)');
      grad.addColorStop(1, 'rgba(60,20,90,0)');
      return grad;
    };
    // 外圈光晕：只留圆环以外的部分
    const [halo, h] = mk();
    h.fillStyle = haloGrad(h);
    h.beginPath();
    h.arc(0, 0, R * 1.65, 0, TAU);
    h.fill();
    h.globalCompositeOperation = 'destination-out';
    h.beginPath();
    h.arc(0, 0, R, 0, TAU);
    h.fill();
    // 月面：圆环以内（含光晕伸进来的那一点、月面本身、鳞纹）
    const [disc, g] = mk();
    g.save();
    g.beginPath();
    g.arc(0, 0, R, 0, TAU);
    g.clip();
    g.fillStyle = haloGrad(g);
    g.fillRect(-S / 2, -S / 2, S, S);
    g.restore();
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, R);
    grad.addColorStop(0, 'rgba(84,32,104,0.40)');
    grad.addColorStop(0.62, 'rgba(66,26,88,0.36)');
    grad.addColorStop(0.9, 'rgba(110,28,86,0.40)');
    grad.addColorStop(1, 'rgba(150,26,82,0.46)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(0, 0, R, 0, TAU);
    g.fill();
    const lat = document.createElement('canvas');
    lat.width = lat.height = S;
    const l = lat.getContext('2d');
    l.translate(S / 2, S / 2);
    l.strokeStyle = 'rgba(214,170,255,0.5)';
    l.lineWidth = 1.1;
    const w = 46;
    const hh = 80;
    l.beginPath();
    for (let i = -24; i <= 24; i++) {
      l.moveTo(i * w - 22 * w, -S / 2);
      l.lineTo(i * w - 22 * w + (S / 2 / hh) * w * 2, S / 2);
      l.moveTo(i * w + 22 * w, -S / 2);
      l.lineTo(i * w + 22 * w - (S / 2 / hh) * w * 2, S / 2);
    }
    l.stroke();
    l.globalCompositeOperation = 'destination-in';
    const fade = l.createRadialGradient(0, 0, R * 0.35, 0, 0, R);
    fade.addColorStop(0, 'rgba(0,0,0,0.0)');
    fade.addColorStop(0.7, 'rgba(0,0,0,0.5)');
    fade.addColorStop(1, 'rgba(0,0,0,1)');
    l.fillStyle = fade;
    l.fillRect(-S / 2, -S / 2, S, S);
    g.save();
    g.beginPath();
    g.arc(0, 0, R - 1, 0, TAU);
    g.clip();
    g.globalAlpha = 0.16;
    g.drawImage(lat, -S / 2, -S / 2);
    g.restore();
    return { disc, halo, R, S };
  }

  /** 圆光的射线：从圆心向外放射的细长光楔 */
  buildRays() {
    const S = 1024;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    g.translate(S / 2, S / 2);
    g.globalCompositeOperation = 'lighter';
    const r = rng(77);
    for (let i = 0; i < 44; i++) {
      const a = r() * TAU;
      const w = lerp(0.005, 0.034, Math.pow(r(), 2.4));
      const al = lerp(0.05, 0.16, r());
      const col = r() < 0.55 ? '255,76,116' : '186,150,255';
      const grad = g.createRadialGradient(0, 0, S * 0.06, 0, 0, S / 2);
      grad.addColorStop(0, `rgba(${col},${al})`);
      grad.addColorStop(0.45, `rgba(${col},${al * 0.45})`);
      grad.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, S / 2, a - w, a + w);
      g.closePath();
      g.fill();
    }
    return c;
  }

  /** 虚焦光斑：一枚中间淡、边缘略亮的菱形（她的鳞片），边缘柔化 */
  buildBokeh([r, gr, b]) {
    const S = 200;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S * 0.5);
    grad.addColorStop(0, `rgba(${r},${gr},${b},0.3)`);
    grad.addColorStop(0.75, `rgba(${r},${gr},${b},0.58)`);
    grad.addColorStop(1, `rgba(${r},${gr},${b},0.92)`);
    const path = () => {
      g.beginPath();
      g.moveTo(S / 2, S * 0.05);
      g.lineTo(S * 0.73, S / 2);
      g.lineTo(S / 2, S * 0.95);
      g.lineTo(S * 0.27, S / 2);
      g.closePath();
    };
    g.filter = 'blur(2.5px)'; // 不支持画布滤镜的浏览器会得到锐一点的边，也可以接受
    g.fillStyle = grad;
    path();
    g.fill();
    g.filter = 'none';
    g.strokeStyle = `rgba(${r},${gr},${b},0.5)`;
    g.lineWidth = 1.4;
    path();
    g.stroke();
    return c;
  }

  buildFog([r, gr, b]) {
    const W = 512;
    const H = 128;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d');
    g.translate(W / 2, H / 2);
    g.scale(1, H / W);
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, W / 2);
    grad.addColorStop(0, `rgba(${r},${gr},${b},0.9)`);
    grad.addColorStop(0.5, `rgba(${r},${gr},${b},0.38)`);
    grad.addColorStop(1, `rgba(${r},${gr},${b},0)`);
    g.fillStyle = grad;
    g.fillRect(-W / 2, -W / 2, W, W);
    return c;
  }

  buildStarGlow() {
    const S = 64;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grad.addColorStop(0, 'rgba(255,255,255,0.9)');
    grad.addColorStop(0.18, 'rgba(255,255,255,0.35)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, S, S);
    return c;
  }

  /**
   * 月亮：一弯新月。逐像素按球面打光——亮的一弯朝左下（朝向她），暗面靠「地照」隐约可见；
   * 表面有大片的暗斑（月海）和细碎的颗粒，越靠边越暗（临边昏暗），亮弯的外缘略亮。
   * 底色是不透明的深紫，所以星星不会从月亮后面透出来。
   */
  buildMoonSprite() {
    const S = 320;
    const r = S / 2 - 2;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    const img = g.createImageData(S, S);
    const big = noiseTile(53, 4, 5, 0.55); // 大片的「海」
    const fine = noiseTile(71, 24, 2, 0.5); // 细碎的颗粒
    const [Lx, Ly, Lz] = MOON_L;
    for (let py = 0; py < S; py++) {
      for (let px = 0; px < S; px++) {
        const x = (px + 0.5 - S / 2) / r;
        const y = (py + 0.5 - S / 2) / r;
        const d2 = x * x + y * y;
        if (d2 >= 1) continue;
        const d = Math.sqrt(d2);
        const nz = Math.sqrt(1 - d2);
        const q = 1 / (0.6 + 0.4 * nz); // 越靠边越被「压扁」，像球面
        const tx = Math.floor((x * q * 0.5 + 0.5) * 255) & 255;
        const ty = Math.floor((y * q * 0.5 + 0.5) * 255) & 255;
        const maria = sstep(0.5, 0.7, big[ty * TILE + tx]);
        const grain = fine[(py & 255) * TILE + (px & 255)] - 0.5;
        const albedo = 0.9 - 0.25 * maria + 0.12 * grain;
        const lit = sstep(-0.06, 0.15, x * Lx + y * Ly + nz * Lz);
        const b = lit * albedo * (0.6 + 0.4 * nz);
        // 地照：暗面不是黑洞，而是比夜空略亮一点的灰紫，月海的纹理隐约可见
        const e = (1 - lit) * albedo * (0.75 + 0.25 * nz);
        const rim = lit * sstep(0.86, 0.995, d) * 0.16;
        const i = (py * S + px) * 4;
        img.data[i] = Math.min(255, 56 * e + 230 * b + 255 * rim);
        img.data[i + 1] = Math.min(255, 47 * e + 218 * b + 236 * rim);
        img.data[i + 2] = Math.min(255, 92 * e + 232 * b + 248 * rim);
        img.data[i + 3] = Math.round(255 * lerp(0.9, 0.98, lit) * clamp((1 - d) * r * 0.9));
      }
    }
    g.putImageData(img, 0, 0);
    return { canvas: c, r, S };
  }

  /** 飘过月亮的薄云：十几团压扁的柔光叠成一条，深紫色，半透明 */
  buildMoonCloud() {
    const Wc = 512;
    const Hc = 128;
    const c = document.createElement('canvas');
    c.width = Wc;
    c.height = Hc;
    const g = c.getContext('2d');
    const r = rng(808);
    for (let i = 0; i < 16; i++) {
      const x = lerp(0.12, 0.88, r()) * Wc;
      const y = lerp(0.38, 0.62, r()) * Hc;
      const rx = lerp(0.07, 0.19, r()) * Wc;
      const ry = lerp(0.16, 0.34, r()) * Hc;
      g.save();
      g.translate(x, y);
      g.scale(1, ry / rx);
      const grad = g.createRadialGradient(0, 0, 0, 0, 0, rx);
      grad.addColorStop(0, 'rgba(24,14,42,0.4)');
      grad.addColorStop(1, 'rgba(24,14,42,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(0, 0, rx, 0, TAU);
      g.fill();
      g.restore();
    }
    return c;
  }

  /**
   * 月亮挂在右上方（窄窗口里贴着右边、让开她）。离得很远：镜头推、指针视差都只跟一点点。
   * 先画一圈偏向亮面的柔光，再画月面（它的底色会盖住身后的星星），最后是缓缓飘过的薄云。
   * 睁眼的光波经过时，月亮也微微亮一下；屏息时暗一点。
   */
  /** 月亮这一帧的位置：右上方（窄窗口里贴着右边、让开她）；很远，所以镜头和视差都只跟一点点 */
  placeMoon(cam, home, par) {
    const { W, H } = this;
    const rm0 = H * 0.064;
    // 很窄的窗口里右边放不下：月亮会压到她头上，那就让它淡下去
    const crowd = clamp((this.figureRight + rm0 * 1.35 - (W - rm0 * 1.15) - rm0) / (2 * rm0));
    let x = Math.min(Math.max(W * 0.845, this.figureRight + rm0 * 1.35), W - rm0 * 1.15);
    let y = H * 0.2;
    x += (cam.ax - home.ax) * 0.06 + par.x * 0.06;
    y += (cam.ay - home.ay) * 0.06 + par.y * 0.06;
    this.moonPlace = { x, y, r: rm0 * Math.pow(cam.s / home.s, 0.08), crowd };
    return this.moonPlace;
  }

  drawMoon(dt) {
    const { ctx, vis, bg } = this;
    const M = this.moonPlace;
    const a = smooth(clamp(vis.moon)) * bg.moon * (1 - 0.25 * this.hush) * (1 - M.crowd);
    if (a < 0.003) return;
    const mx = M.x;
    const my = M.y;
    const rm = M.r;
    const boost = this.waves.length ? this.waveBoost(mx, my) : 0;
    // 柔光
    const gx = mx + MOON_L[0] * rm * 0.3;
    const gy = my + MOON_L[1] * rm * 0.3;
    const R = rm * 4.2;
    const k = a * (1 + 1.4 * boost);
    const g = ctx.createRadialGradient(gx, gy, rm * 0.8, gx, gy, R);
    g.addColorStop(0, `rgba(228,214,255,${0.15 * k})`);
    g.addColorStop(0.3, `rgba(206,170,240,${0.055 * k})`);
    g.addColorStop(1, 'rgba(180,140,220,0)');
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = g;
    ctx.fillRect(gx - R, gy - R, R * 2, R * 2);
    ctx.globalCompositeOperation = 'source-over';
    // 月面
    const sp = this.moonSprite;
    const size = (sp.S / sp.r) * rm;
    ctx.globalAlpha = a;
    ctx.drawImage(sp.canvas, mx - size / 2, my - size / 2, size, size);
    if (boost > 0.01) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(1, a * boost * 0.35);
      ctx.drawImage(sp.canvas, mx - size / 2, my - size / 2, size, size);
      ctx.globalCompositeOperation = 'source-over';
    }
    // 薄云：从左往右慢慢飘过，两头淡入淡出
    const span = rm * 9;
    for (const c of this.moonClouds) {
      c.p = (c.p + c.v * dt) % 1;
      const ca = a * c.a * Math.sin(Math.PI * c.p);
      if (ca < 0.01) continue;
      const cw = c.w * rm;
      const ch = c.h * rm;
      const cx = mx + (c.p - 0.5) * span;
      ctx.globalAlpha = ca;
      ctx.drawImage(this.cloudSprite, cx - cw / 2, my + c.dy * rm - ch / 2, cw, ch);
    }
    ctx.globalAlpha = 1;
  }

  /** 左侧文字栏里的东西淡掉（0 = 完全不画） */
  textFade(x) {
    if (!this.textRight) return 1;
    return clamp((x - (this.textRight - 30)) / 150);
  }

  /**
   * @param cam  当前镜头 {fx,fy,ax,ay,s}
   * @param home 首页镜头（视差的基准）
   * @param par  指针视差（像素）
   * @param ptr  指针 {x,y,inside}
   */
  /**
   * @param skyHome 背景的参考镜头（v7 起星空不跟着人物缩小，按 v2 – v6 的构图摆放）；不给就和人物用同一个
   */
  draw(dt, cam, home, par, ptr, skyHome = home) {
    const { ctx, W, H, dpr, vis, bg } = this;
    if (!W) return;
    this.t += dt;
    this.ringSpin += RING_SPIN * dt * (1 - 0.45 * this.doze); // 她睡着时，圆光也转得慢一点
    // 过了 ET 0 点：换一片新的星空，旧的慢慢淡出、新的慢慢浮现
    if (this.starDay !== null && (this.frames & 31) === 0) {
      const day = eorzeaDay();
      if (day !== this.starDay) {
        this.starDay = day;
        this.starsPrev = this.stars;
        this.stars = makeStars(starSeed(day));
        this.starFade = 0;
      }
    }
    if (this.starsPrev) {
      this.starFade = Math.min(1, this.starFade + dt / STAR_FADE);
      if (this.starFade >= 1) this.starsPrev = null;
    }
    this.frames++;
    if (this.pulseGoal > 0) {
      this.pulse = Math.min(this.pulseGoal, this.pulse + dt * 5);
      if (this.pulse >= this.pulseGoal) this.pulseGoal = 0;
    } else {
      this.pulse = Math.max(0, this.pulse - dt * 0.9);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // 视差层：k=1 完全跟随镜头（与角色同步），k=0 固定在首页构图上，k>1 比角色动得更多（前景）
    const layer = (k) => ({
      s: home.s * Math.pow(cam.s / home.s, k),
      fx: lerp(home.fx, cam.fx, k),
      fy: lerp(home.fy, cam.fy, k),
      ax: lerp(home.ax, cam.ax, k) + par.x * k,
      ay: lerp(home.ay, cam.ay, k) + par.y * k,
    });
    const to = (L, x, y) => [L.ax + (x - L.fx) * L.s, L.ay + (y - L.fy) * L.s];
    // 背景各层：首页时按背景自己的参考镜头摆放；镜头相对首页怎么推、怎么移，背景按视差系数 k 跟一部分
    const dax = skyHome.ax - home.ax;
    const day = skyHome.ay - home.ay;
    const skyLayer = (k) => ({
      s: skyHome.s * Math.pow(cam.s / home.s, k),
      fx: lerp(skyHome.fx, cam.fx, k),
      fy: lerp(skyHome.fy, cam.fy, k),
      ax: lerp(skyHome.ax, cam.ax + dax, k) + par.x * k,
      ay: lerp(skyHome.ay, cam.ay + day, k) + par.y * k,
    });
    const unit = (L) => L.s / skyHome.s; // 背景元素相对首页的放大倍数
    this.stepWaves(dt, layer(1), to);
    const hushK = 1 - 0.3 * this.hush;
    // 呼吸只往暗里走：吸满时就是 v2 的亮度，呼气时暗一点点（圆光不能比 v2 更亮）
    const breathK = 1 - this.breathe * (1 - this.breath);
    this.lampR = 230 * (H / 1080);

    // ── 星云 ──
    if (bg.nebula > 0 && vis.nebula > 0.002) this.drawNebula(cam, home);
    // 光波经过星云：一道很淡的亮边，像光照进了尘雾里
    if (this.waves.length) this.drawWaveFronts();
    // 光标那盏灯：雾里浮起一团很淡的微光（画在她身后，所以不会落在她身上）
    if (this.lamp.on > 0.01 && this.lantern > 0) this.drawLanternGlow();

    // ── 圆光的射线（与 v2 相同，不随涨亮变化）──
    if (bg.rays > 0 && vis.rays > 0.002) {
      const L = layer(1);
      const [cx, cy] = to(L, this.ring[0], this.ring[1]);
      const size = this.ring[2] * L.s * 5.0;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(this.t * 0.011);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(1, smooth(vis.rays) * bg.rays * 0.3 * breathK);
      ctx.drawImage(this.raySprite, -size / 2, -size / 2, size, size);
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    // ── 星点（光波经过时亮一下；光标那盏灯照到的也亮起来）──
    if (vis.stars > 0.002) {
      const colors = ['255,238,244', '206,188,255', '255,172,192'];
      const waving = this.waves.length > 0;
      const lit = this.lamp.on > 0.01 && this.lantern > 0;
      const glows = []; // 灯照着的几颗星：循环结束后再叠一点柔光
      // 换星空的那十几秒里，新旧两片一起画：新的渐亮、旧的渐暗
      const fadeIn = this.starsPrev ? smooth(this.starFade) : 1;
      const sets = this.starsPrev ? [[this.stars, fadeIn], [this.starsPrev, 1 - fadeIn]] : [[this.stars, 1]];
      for (let tint = 0; tint < 3; tint++) {
        ctx.fillStyle = `rgb(${colors[tint]})`;
        for (const [list, mul] of sets) for (const st of list) {
          if (st.tint !== tint) continue;
          const L = skyLayer(st.d);
          const [x, y] = to(L, st.x, st.y);
          if (x < -4 || y < -4 || x > W + 4 || y > H + 4) continue;
          const tw = 0.55 + 0.45 * Math.sin(this.t * st.sp + st.ph);
          let a = (0.3 + st.size * 0.2) * tw * vis.stars * hushK * (1 + 0.55 * this.dark) * mul; // 熄灯以后星星更亮
          let z = st.size;
          let b = waving ? this.waveBoost(x, y) : 0;
          if (lit) {
            const lb = this.lampBoost(x, y);
            if (lb > 0.04 && st.size > 1.05) glows.push(x, y, lb * Math.min(1, st.size / 1.6));
            b += 0.9 * lb;
          }
          if (b > 0.01) {
            a = Math.min(1, a * (1 + 2.4 * b) + 0.3 * b);
            z *= 1 + 0.75 * b;
          }
          ctx.globalAlpha = a;
          ctx.fillRect(x - z / 2, y - z / 2, z, z);
          if (z > 1.65) {
            ctx.globalAlpha = a * 0.45;
            ctx.fillRect(x - z * 3.2, y - 0.4, z * 6.4, 0.8);
            ctx.fillRect(x - 0.4, y - z * 3.2, 0.8, z * 6.4);
          }
        }
      }
      if (glows.length) {
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < glows.length; i += 3) {
          const gs = 6 + 10 * glows[i + 2];
          ctx.globalAlpha = Math.min(1, 0.75 * glows[i + 2]);
          ctx.drawImage(this.starGlow, glows[i] - gs, glows[i + 1] - gs, gs * 2, gs * 2);
        }
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.globalAlpha = 1;
    }

    // ── 月亮（在星星前面、星座与垂丝后面）──
    this.placeMoon(cam, home, par);
    if (bg.moon > 0 && vis.moon > 0.002) this.drawMoon(dt);

    // ── 流星、蝙蝠（首页常态时偶尔出现）──
    this.drawAmbient(dt);

    // ── 星座 ──
    if (bg.constellations > 0 && vis.cons > 0.002) this.drawConstellations(skyLayer, to, unit);

    // ── 浅眠屿：海、远处的岛、灯塔、大教堂（倒影、碎光、月光铺出的路、涟漪），见 ground.js / sea.js ──
    const gOff = (k) => [(cam.ax - home.ax) * k + par.x * k, (cam.ay - home.ay) * k * 0.6 + par.y * k];
    const offPar = gOff(0.7);
    const ga = smooth(clamp(vis.ground));
    this.ground.doze = this.doze;
    this.ground.update(dt, this.waves, ptr, offPar, { ambient: this.ambient });
    const M = this.moonPlace;
    this.ground.drawScene(ctx, {
      off: { far: gOff(0.12), mid: gOff(0.19), near: gOff(0.26) },
      a: ga * (1 - 0.2 * this.hush),
      sky: this,
      moon: M,
      moonA: M && bg.moon > 0 ? smooth(clamp(vis.moon)) * bg.moon * (1 - M.crowd) * (1 - 0.25 * this.hush) : 0,
      lampOn: this.lamp.on > 0.01 && this.lantern > 0,
      waving: this.waves.length > 0,
      dark: this.dark,
    });

    // ── 垂丝：挂在近处的夜空里，所以画在岛与灯塔的前面（都停在海面之上）──
    if (bg.threads > 0 && vis.threads > 0.002) this.drawThreads(dt, skyLayer, skyHome, par, ptr);

    // ── 地面的雾（漫在塔楼脚下）──
    if (bg.fog > 0 && vis.fog > 0.002) {
      for (const f of this.fogs) {
        f.x += f.vx * dt;
        if (f.x > 3800) f.x = -1800;
        if (f.x < -1800) f.x = 3800;
        const L = skyLayer(f.k);
        const [x, y] = to(L, f.x, f.y);
        const w = f.w * L.s;
        const h = f.h * L.s;
        if (x + w / 2 < 0 || x - w / 2 > W || y + h / 2 < 0 || y - h / 2 > H) continue;
        ctx.globalAlpha = f.a * smooth(vis.fog) * bg.fog;
        ctx.drawImage(this.fogSprites[f.warm ? 1 : 0], x - w / 2, y - h / 2, w, h);
      }
      ctx.globalAlpha = 1;
    }

    // ── 她身后的石栏杆、蜡烛、黑猫 ──
    this.ground.drawParapet(ctx, offPar, ga);

    // ── 浮光 ──
    if (bg.bokeh > 0 && vis.bokeh > 0.002) {
      ctx.globalCompositeOperation = 'lighter';
      for (const b of this.bokeh) {
        b.x += (b.vx + Math.sin(this.t * 0.2 + b.ph) * 3) * dt;
        b.y += b.vy * dt;
        if (b.y < -500) b.y = 2900;
        const L = skyLayer(b.k);
        const [x, y] = to(L, b.x, b.y);
        const rad = b.rad * unit(L);
        if (x < -rad * 2 || y < -rad * 2 || x > W + rad * 2 || y > H + rad * 2) continue;
        const boost = this.waves.length ? this.waveBoost(x, y) : 0;
        ctx.globalAlpha = Math.min(1,
          b.a * (0.65 + 0.35 * Math.sin(this.t * 0.35 + b.ph)) * smooth(vis.bokeh) * bg.bokeh * hushK * (1 + 0.9 * boost));
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(b.rot + this.t * b.spin);
        ctx.drawImage(this.bokehSprites[b.tint], -rad * 0.62, -rad * 1.1, rad * 1.24, rad * 2.2);
        ctx.restore();
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }

    // ── 暗月（圆光）与出场的瞳缝 ──
    this.drawRing(layer, to, breathK);

    // ── 火星（屏息时向她聚拢；光波经过时被推开）──
    if (vis.embers > 0.002) this.drawEmbers(dt, skyLayer, to);
  }

  /* ── 小巧思：流星与蝙蝠（只在首页常态时出现，很稀疏） ── */
  drawAmbient(dt) {
    const { bg } = this;
    if (this.ambient) {
      if (bg.meteors > 0 && (this.nextMeteor -= dt) <= 0) {
        this.spawnMeteor();
        this.nextMeteor = 16 + Math.random() * 30;
      }
      if (bg.bats > 0 && this.moonPlace && (this.nextBat -= dt) <= 0) {
        this.spawnBat(false);
        this.nextBat = 40 + Math.random() * 45;
      }
    }
    if (this.meteors.length) this.drawMeteors(dt);
    if (this.bats.length) this.drawBats(dt);
  }

  /** 一颗流星：右上方天空里斜斜划过，不穿过月亮、圆光，也不划到左边的字上 */
  spawnMeteor() {
    const { W, H } = this;
    const M = this.moonPlace;
    const R = this.ringPlace;
    for (let i = 0; i < 8; i++) {
      const x0 = lerp(0.36, 0.98, Math.random()) * W;
      const y0 = lerp(0.03, 0.24, Math.random()) * H;
      const ang = lerp(2.6, 2.86, Math.random()); // 向左下方
      const len = lerp(0.09, 0.16, Math.random()) * W;
      const x1 = x0 + Math.cos(ang) * len;
      const y1 = y0 + Math.sin(ang) * len;
      if (x1 < this.textRight + 40) continue;
      if (M && segDist(M.x, M.y, x0, y0, x1, y1) < M.r * 2.4) continue;
      if (R && segDist(R.x, R.y, x0, y0, x1, y1) < R.r * 1.35) continue;
      this.meteors.push({ x0, y0, x1, y1, t: 0, T: lerp(0.7, 1.1, Math.random()) });
      return;
    }
  }

  drawMeteors(dt) {
    const { ctx } = this;
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.t += dt;
      const k = m.t / m.T;
      if (k >= 1) {
        this.meteors.splice(i, 1);
        continue;
      }
      const head = 1 - Math.pow(1 - k, 2);
      const tail = Math.max(0, head - 0.32);
      const hx = lerp(m.x0, m.x1, head);
      const hy = lerp(m.y0, m.y1, head);
      const tx = lerp(m.x0, m.x1, tail);
      const ty = lerp(m.y0, m.y1, tail);
      const a = Math.sin(Math.PI * k) * 0.75 * (1 - 0.6 * this.doze);
      const g = ctx.createLinearGradient(tx, ty, hx, hy);
      g.addColorStop(0, 'rgba(200,170,255,0)');
      g.addColorStop(0.7, `rgba(255,200,220,${0.45 * a})`);
      g.addColorStop(1, `rgba(255,246,250,${a})`);
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      ctx.globalAlpha = a;
      ctx.drawImage(this.starGlow, hx - 7, hy - 7, 14, 14);
      ctx.globalAlpha = 1;
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  /** 一只小蝙蝠：从右边飞来、掠过月亮前面；fromMoon = 从月亮里飞出来（点击月亮时） */
  spawnBat(fromMoon) {
    const M = this.moonPlace;
    if (!M) return;
    const k = this.H / 1080;
    const r = Math.random;
    if (fromMoon) {
      this.bats.push({ x: M.x + M.r * 0.15, y: M.y + M.r * 0.1, vx: -lerp(70, 95, r()) * k, vy: -lerp(18, 34, r()) * k, t: 0, ph: r() * TAU, size: lerp(0.55, 0.7, r()) * k, grow: 1 });
    } else {
      this.bats.push({ x: this.W + 30 * k, y: M.y + lerp(-0.7, 0.6, r()) * M.r, vx: -lerp(80, 115, r()) * k, vy: lerp(-10, 6, r()) * k, t: 0, ph: r() * TAU, size: lerp(0.85, 1.15, r()) * k, grow: 0 });
    }
  }

  drawBats(dt) {
    const { ctx } = this;
    for (let i = this.bats.length - 1; i >= 0; i--) {
      const b = this.bats[i];
      b.t += dt;
      b.x += b.vx * dt;
      b.y += (b.vy + Math.sin(b.t * 3.1 + b.ph) * 14 * (this.H / 1080)) * dt;
      if (b.x < -60 || b.y < -60 || b.t > 30) {
        this.bats.splice(i, 1);
        continue;
      }
      // 从月亮里飞出来的那只：一开始很小，像是从远处飞近
      const sz = b.size * (b.grow ? lerp(0.35, 1.5, smooth(clamp(b.t / 2.2))) : 1);
      const S = 22 * sz;
      const flap = Math.sin(b.t * 15 + b.ph);
      const a = clamp(b.t * 3) * (b.grow ? 1 : clamp((this.W + 30 - b.x) / 60));
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.fillStyle = `rgba(10,6,16,${0.92 * a})`;
      ctx.beginPath();
      for (const side of [-1, 1]) {
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(side * 0.25 * S, -0.32 * S * (0.4 + 0.6 * flap), side * 0.52 * S, -0.12 * S - flap * 0.3 * S);
        ctx.quadraticCurveTo(side * 0.44 * S, 0.02 * S, side * 0.36 * S, 0.06 * S);
        ctx.quadraticCurveTo(side * 0.29 * S, 0.0, side * 0.21 * S, 0.08 * S);
        ctx.quadraticCurveTo(side * 0.13 * S, 0.02 * S, 0, 0.07 * S);
      }
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(0, 0.03 * S, 0.07 * S, 0.11 * S, 0, 0, TAU);
      ctx.moveTo(-0.06 * S, -0.06 * S);
      ctx.lineTo(-0.045 * S, -0.15 * S);
      ctx.lineTo(-0.015 * S, -0.07 * S);
      ctx.moveTo(0.06 * S, -0.06 * S);
      ctx.lineTo(0.045 * S, -0.15 * S);
      ctx.lineTo(0.015 * S, -0.07 * S);
      ctx.fill();
      ctx.restore();
    }
  }

  drawEmbers(dt, layer, to) {
    const { ctx, W, H, vis } = this;
    ctx.globalCompositeOperation = 'lighter';
    const [gx, gy] = this.gatherScreen;
    const decay = Math.exp(-1.1 * dt);
    const lamp = this.lamp.on > 0.01 && this.lantern > 0 ? this.lamp : null;
    const reach = this.lampR * 1.6; // 火星从比灯光稍远一点的地方就开始被吸引
    for (let i = 0; i < this.embers.length; i++) {
      const e = this.embers[i];
      e.age += dt;
      if (e.age >= e.life || e.y < -400) {
        this.embers[i] = this.newEmber(false);
        continue;
      }
      e.pvx *= decay;
      e.pvy *= decay;
      e.x += (e.vx + e.pvx + Math.sin(this.t * 0.6 + e.ph) * 6) * dt;
      e.y += (e.vy + e.pvy) * dt;
      const L = layer(e.d);
      const [x, y] = to(L, e.x, e.y);
      // 屏息：慢慢向她两眼聚拢（按屏幕位置算，背景和人物用的不是同一套镜头）
      if (this.gather > 0.001) {
        const dx = gx - x;
        const dy = gy - y;
        const dd = Math.hypot(dx, dy) || 1;
        const pull = 50 * this.gather * Math.min(1, dd / 170);
        e.pvx += ((dx / dd) * pull * dt) / L.s;
        e.pvy += ((dy / dd) * pull * dt) / L.s;
      }
      // 光标那盏灯：近处的火星像飞蛾一样慢慢靠过去，绕着它，灯一灭又各自飘走
      if (lamp) {
        const dx = lamp.x - x;
        const dy = lamp.y - y;
        const dd = Math.hypot(dx, dy) || 1;
        if (dd < reach) {
          const pull = 46 * lamp.on * this.lantern * (1 - dd / reach) * Math.min(1, dd / 40);
          e.pvx += ((dx / dd) * pull * dt) / L.s;
          e.pvy += ((dy / dd) * pull * dt) / L.s;
        }
      }
      for (const w of this.waves) {
        if (w.emberHit.has(i) || w.a < 0.02) continue;
        if (Math.hypot(x - w.x, y - w.y) <= w.r) {
          w.emberHit.add(i);
          const ux = x - w.x;
          const uy = y - w.y;
          const ud = Math.hypot(ux, uy) || 1;
          e.pvx += ((ux / ud) * 85 * w.amp) / L.s;
          e.pvy += ((uy / ud) * 85 * w.amp - 11 * w.amp) / L.s;
        }
      }
      if (x < -4 || y < -4 || x > W + 4 || y > H + 4) continue;
      const f = e.age / e.life;
      const boost = (this.waves.length ? this.waveBoost(x, y) : 0) + (lamp ? 0.8 * this.lampBoost(x, y) : 0);
      const a = Math.min(1, Math.sin(Math.PI * f) * 0.85 * vis.embers * (1 + 1.2 * boost + 0.5 * this.gather));
      ctx.globalAlpha = a;
      ctx.fillStyle = e.warm ? 'rgb(255,150,110)' : 'rgb(255,70,110)';
      const z = e.size * (0.7 + 0.5 * Math.sin(this.t * 3 + e.ph));
      ctx.fillRect(x - z / 2, y - z / 2, z, z);
      ctx.globalAlpha = a * 0.22;
      ctx.fillRect(x - z * 1.6, y - z * 1.6, z * 3.2, z * 3.2);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  /* ── 光波的波前：画在背景里（在她身后），所以不会蒙在脸上；落在她身上的那一部分由 lumen.js 按她的轮廓画 ── */
  drawWaveFronts() {
    const { ctx } = this;
    ctx.globalCompositeOperation = 'lighter';
    for (const w of this.waves) {
      if (w.a < 0.01 || w.r < 16) continue;
      const inner = Math.max(0, w.r - w.w * 2.8);
      const outer = w.r + w.w * 0.55;
      const at = (d) => clamp((d - inner) / (outer - inner));
      const g = ctx.createRadialGradient(w.x, w.y, inner, w.x, w.y, outer);
      g.addColorStop(0, 'rgba(110,80,220,0)');
      g.addColorStop(at(w.r - w.w * 1.4), `rgba(140,90,230,${0.05 * w.a})`);
      g.addColorStop(at(w.r - w.w * 0.35), `rgba(255,96,140,${0.11 * w.a})`);
      g.addColorStop(at(w.r), `rgba(255,214,226,${0.12 * w.a})`);
      g.addColorStop(1, 'rgba(255,214,226,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(w.x, w.y, outer, 0, TAU);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  /* ── 光标那盏灯在雾里照出的一团微光：中间偏暖、外圈偏紫，很淡；画在她身后，靠近她时只在她轮廓外的夜空里看得见 ── */
  drawLanternGlow() {
    const { ctx } = this;
    const L = this.lamp;
    const k = L.on * this.lantern;
    const R = this.lampR * 1.25;
    const g = ctx.createRadialGradient(L.x, L.y, 0, L.x, L.y, R);
    g.addColorStop(0, `rgba(255,176,198,${0.1 * k})`);
    g.addColorStop(0.3, `rgba(236,104,150,${0.06 * k})`);
    g.addColorStop(0.65, `rgba(150,96,220,${0.028 * k})`);
    g.addColorStop(1, 'rgba(120,80,200,0)');
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = g;
    ctx.fillRect(L.x - R, L.y - R, R * 2, R * 2);
    ctx.globalCompositeOperation = 'source-over';
  }

  /* ── 星云：把平铺的噪声贴图放大成很柔的雾，缓慢漂移，随镜头有轻微视差与呼吸 ── */
  drawNebula(cam, home) {
    const { ctx, W, H, vis, bg } = this;
    const a = smooth(vis.nebula) * bg.nebula * (1 - 0.15 * this.hush);
    const zoom = Math.pow(cam.s / home.s, 0.22);
    const layers = [
      { img: this.nebCold, k: 0.22, size: Math.max(W, H) * 1.7, vx: 6, vy: -2, alpha: 0.62 },
      { img: this.nebWarm, k: 0.4, size: Math.max(W, H) * 1.35, vx: -4, vy: -3, alpha: 0.9 },
    ];
    ctx.imageSmoothingQuality = 'high';
    for (const l of layers) {
      const size = l.size * zoom;
      const breathe = 0.88 + 0.12 * Math.sin(this.t * 0.18 + l.k * 9);
      ctx.globalAlpha = l.alpha * a * breathe;
      const ox = W / 2 - size / 2 + (cam.ax - home.ax) * l.k + this.t * l.vx;
      const oy = H / 2 - size / 2 + (cam.ay - home.ay) * l.k + this.t * l.vy;
      const x0 = ((((ox % size) + size) % size) - size);
      const y0 = ((((oy % size) + size) % size) - size);
      for (let y = y0; y < H; y += size) for (let x = x0; x < W; x += size) ctx.drawImage(l.img, x, y, size, size);
    }
    ctx.globalAlpha = 1;
  }

  /* ── 星座：菱形的星子 + 细线；「线」座是红色的，并有一点光沿着它缓缓游走。
        第一次出场时星座是暗的，睁眼的光波扫到哪颗星，哪颗星才亮（亮起的那一下会闪一闪），连线随之接上。 ── */
  drawConstellations(layer, to, unit) {
    const { ctx, vis, bg, ring } = this;
    const master = smooth(vis.cons) * bg.constellations;
    ctx.lineCap = 'round';
    CONSTELLATIONS.forEach((c, ci) => {
      const L = layer(c.k);
      const lit = this.consLit[ci];
      const pts = c.pts.map(([dx, dy]) => to(L, ring[0] + dx, ring[1] + dy));
      if (this.waves.length) {
        pts.forEach((p, i) => {
          if (lit[i] >= 1) return;
          for (const w of this.waves) {
            if (w.amp < 0.5) continue; // 只有睁眼的那一圈光波会点亮星座（点击的涟漪不会）
            lit[i] = Math.max(lit[i], clamp((w.r - Math.hypot(p[0] - w.x, p[1] - w.y)) / 190));
          }
        });
      }
      const fade = pts.map((p, i) => this.textFade(p[0]) * master * smooth(lit[i]));
      for (const [a, b] of c.lines) {
        const al = Math.min(fade[a], fade[b]);
        if (al < 0.01) continue;
        if (c.red) {
          ctx.strokeStyle = `rgba(255,96,130,${0.11 * al})`;
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(pts[a][0], pts[a][1]);
          ctx.lineTo(pts[b][0], pts[b][1]);
          ctx.stroke();
          ctx.strokeStyle = `rgba(255,120,150,${0.5 * al})`;
          ctx.lineWidth = 1.1;
        } else {
          ctx.strokeStyle = `rgba(198,172,255,${0.2 * al})`;
          ctx.lineWidth = 0.9;
        }
        ctx.beginPath();
        ctx.moveTo(pts[a][0], pts[a][1]);
        ctx.lineTo(pts[b][0], pts[b][1]);
        ctx.stroke();
      }
      const sz = 4.4 * unit(L);
      pts.forEach((p, i) => {
        const al = fade[i];
        if (al < 0.01) return;
        const tw = 0.7 + 0.3 * Math.sin(this.t * 0.9 + i * 1.7);
        // 被点亮的那一下多闪一闪；光标那盏灯靠近时也亮起来（亮得轻一些、光晕小一些）
        const ignite = bump(lit[i]);
        const lampI = 0.6 * this.lampBoost(p[0], p[1]);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.min(1, al * 0.55 * tw + ignite * 0.8 + lampI * 0.5);
        const gs = sz * (5 + 7 * ignite + 2.5 * lampI);
        ctx.drawImage(this.starGlow, p[0] - gs, p[1] - gs, gs * 2, gs * 2);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = al * (0.55 + 0.4 * tw);
        ctx.fillStyle = c.red ? '#ffb4c4' : '#e6dcff';
        ctx.beginPath(); // 菱形：她颈上、眉心的鳞片
        ctx.moveTo(p[0], p[1] - sz * 1.35);
        ctx.lineTo(p[0] + sz * 0.8, p[1]);
        ctx.lineTo(p[0], p[1] + sz * 1.35);
        ctx.lineTo(p[0] - sz * 0.8, p[1]);
        ctx.closePath();
        ctx.fill();
      });
      ctx.globalAlpha = 1;
      if (c.red) {
        // 一点光沿红线缓缓游走
        const seg = [];
        let total = 0;
        for (const [a, b] of c.lines) {
          const d = Math.hypot(pts[b][0] - pts[a][0], pts[b][1] - pts[a][1]);
          seg.push({ a, b, d });
          total += d;
        }
        let at = ((this.t % 11) / 11) * total * 1.25 - total * 0.12;
        for (const s of seg) {
          if (at <= s.d) {
            if (at >= 0) {
              const f = at / s.d;
              const x = lerp(pts[s.a][0], pts[s.b][0], f);
              const y = lerp(pts[s.a][1], pts[s.b][1], f);
              const al = Math.min(fade[s.a], fade[s.b]);
              ctx.globalCompositeOperation = 'lighter';
              ctx.globalAlpha = al * 0.9;
              const gs = 15 * unit(L);
              ctx.drawImage(this.starGlow, x - gs, y - gs, gs * 2, gs * 2);
              ctx.globalCompositeOperation = 'source-over';
              ctx.globalAlpha = 1;
            }
            break;
          }
          at -= s.d;
        }
      }
    });
  }

  /* ── 垂丝：与左边脊线同一个母题，是它在整个背景里的回声。光波扫过时被吹开，再慢慢摆回来 ──
     v8：
       · 都停在海面之上；正好从月亮上方垂下来的线停在月亮（连同它那圈光）的上沿之上，末端一定有一颗菱形珠
       · 左侧文字栏里另有一组垂丝（leftThreads）：挂在字的后面、更淡，末端的珠子落在字与字之间的空白里，
         其中有一弯小月牙、两颗四角星——像摇篮上方挂着的那种安睡的挂饰 */
  drawThreads(dt, layer, home, par, ptr) {
    const { vis, bg } = this;
    const master = vis.threads * bg.threads;
    const live = ptr && ptr.inside && ptr.seen;
    const seaTop = this.ground.seaTop(); // 海平线：垂丝不垂进海里
    const M = this.moonPlace;
    const moonOn = M && bg.moon > 0 && vis.moon > 0.02 && M.crowd < 0.99;
    this.threads.forEach((th, ti) => {
      if (th.hidden) return;
      const grow = clamp(master * 1.7 - th.stag * 1.1);
      if (grow < 0.005) return;
      const L = layer(th.k);
      const x0 = L.ax + (th.x - L.fx) * L.s;
      const sc = L.s / home.s;
      let len = Math.min(th.len * sc, this.H * 0.8, seaTop - 26) * smooth(grow);
      // 不挡月亮：正好从月亮上方垂下来的线，停在月亮（连同它那圈光）的上沿之上；停在那里的线末端一定挂一样挂饰
      let charm = th.charm;
      if (moonOn) {
        const span = M.r * 1.9 + th.amp * sc + 6;
        const dx = Math.abs(x0 - M.x);
        if (dx < span) {
          const limit = Math.max(14, M.y - M.r * 1.6 - 10 * sc);
          const cut = Math.min(len, lerp(limit, len, sstep(span * 0.72, span, dx)));
          if (cut < len - 0.5) charm = th.charm || 'bead';
          len = cut;
        }
      }
      const fade = this.textFade(x0) * (0.35 + 0.65 * clamp(th.k / 0.9));
      if (fade < 0.02) return;
      this.drawThread(dt, th, ti, x0, len, th.a * fade, sc, grow > 0.9 ? charm : null, live, ptr);
    });
    // 左侧文字栏里的垂丝：按首页时的屏幕位置摆（见 layoutLeftThreads），镜头动时和其他垂丝一样跟着视差走
    if (this.leftLaidOut) {
      this.leftThreads.forEach((th, i) => {
        const grow = clamp(master * 1.7 - th.stag * 1.1);
        if (grow < 0.005 || !th.on) return;
        const L = layer(th.k);
        const mx = home.fx + (th.px - home.ax) / home.s;
        const x0 = L.ax + (mx - L.fx) * L.s;
        const sc = L.s / home.s;
        const len = Math.min((th.py + 10) * sc, seaTop - 26) * smooth(grow);
        this.drawThread(dt, th, 1000 + i, x0, len, th.a, sc, grow > 0.9 ? th.charm : null, live, ptr);
      });
    }
  }

  /** 一根垂丝（及末端的挂饰）。charm：'bead' 菱形珠 / 'moon' 小月牙 / 'star' 四角星 / null 不挂 */
  drawThread(dt, th, id, x0, len, a, sc, charm, live, ptr) {
    const { ctx, t } = this;
    // 光波扫过：从波心往外吹开
    for (const w of this.waves) {
      if (w.threadHit.has(id) || w.a < 0.02) continue;
      if (Math.hypot(x0 - w.x, len * 0.6 - w.y) <= w.r) {
        w.threadHit.add(id);
        th.bv += Math.sign(x0 - w.x || 1) * 190 * w.amp * clamp(th.k);
      }
    }
    // 光标把附近的线轻轻推开，松开后弹回
    let target = 0;
    if (live) {
      const dx = x0 - ptr.x;
      const near = Math.exp(-(dx * dx) / (2 * 80 * 80)) * Math.exp(-Math.pow(Math.max(0, ptr.y - len) / 220, 2));
      target = Math.sign(dx || 1) * 26 * near * clamp(th.k);
    }
    th.bv += ((target - th.bend) * 36 - th.bv * 5.2) * dt;
    th.bend += th.bv * dt;

    const N = 12;
    const pts = [];
    // 她睡着时，垂丝也摆得慢一点。摆动的相位一帧一帧累加（不是直接用 时间 × 速度）：
    // 这样她醒来、速度变回来的时候，线不会一下子跳到别的位置（v9 里醒来那一下所有垂丝「震一下」就是这个原因）
    const slow = 1 - 0.45 * this.doze;
    th.sw = (th.sw || 0) + dt * th.om * slow;
    for (let i = 0; i <= N; i++) {
      const f = i / N;
      const sway = Math.sin(th.sw + th.ph + f * 2.4) * th.amp * Math.pow(f, 1.3);
      pts.push([x0 + sway + th.bend * f * f, -10 + len * f]);
    }
    const col = th.red ? '255,98,132' : '204,184,255';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = `rgba(${col},${pass ? a : a * 0.22})`;
      ctx.lineWidth = pass ? th.w : th.w * 4.2;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i <= N; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.stroke();
    }
    if (!charm) return;
    const [bx, by] = pts[N];
    const z = th.bs * sc;
    const boost = (this.waves.length ? this.waveBoost(bx, by) : 0) + 0.6 * this.lampBoost(bx, by);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(1, a * 1.3 * (1 + 1.5 * boost));
    const gs = z * 4.5 * (1 + 0.6 * boost);
    ctx.drawImage(this.starGlow, bx - gs, by - gs, gs * 2, gs * 2);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = Math.min(1, a * 2.2 * (1 + 0.5 * boost));
    ctx.fillStyle = th.red ? '#ffc0cf' : charm === 'bead' ? '#ece4ff' : '#f6eeff';
    ctx.beginPath();
    if (charm === 'moon') {
      // 一弯小月牙（开口朝右，像天上那一弯），线系在它的顶上，慢慢左右摇
      const R = z * 1.55;
      const tilt = -0.35 + Math.sin(t * 0.7 + th.ph) * 0.12 + th.bend * 0.004; // 「缺口」朝向
      const cx = bx;
      const cy = by + R * 0.95;
      ctx.arc(cx, cy, R, tilt + 0.93, tilt + TAU - 0.93, false);
      ctx.arc(cx + Math.cos(tilt) * R * 0.42, cy + Math.sin(tilt) * R * 0.42, R * 0.82, tilt - 1.35, tilt + 1.35, true);
    } else if (charm === 'star') {
      // 四角星：和标题旁、页脚里的星星同一个形状
      const R = z * 1.9;
      const r = R * 0.26;
      const cy = by + R * 0.75;
      const spin = Math.sin(t * 0.5 + th.ph) * 0.18;
      for (let i = 0; i < 8; i++) {
        const ang = spin + (i * Math.PI) / 4 - Math.PI / 2;
        const rr = i % 2 ? r : R;
        const px = bx + Math.cos(ang) * rr;
        const py = cy + Math.sin(ang) * rr;
        if (i) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
      }
    } else {
      ctx.moveTo(bx, by - z * 1.5);
      ctx.lineTo(bx + z * 0.85, by);
      ctx.lineTo(bx, by + z * 1.5);
      ctx.lineTo(bx - z * 0.85, by);
    }
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  /**
   * 左侧垂丝的摆放（窗口大小、文字位置变了要重算）：
   *   · 越靠左越短、越靠近她越长，末端连起来是一道斜斜的弧，把视线引向她
   *   · 末端的挂饰不落在字上：落在字里就挪到那段字的上方或下方的空白里
   *   · 不穿过入口的字（只从标题后面穿过），也不贴着左边那根红线
   */
  layoutLeftThreads() {
    const { W, H } = this;
    const right = this.textRight;
    if (!W || !right) return;
    const boxes = this.textBoxes || [];
    const labels = this.labelBoxes || [];
    const spine = this.spineX;
    const floor = this.ground.seaTopHome() - 34; // 海平线之上
    const pad = 14;
    const hit = (x, y, list, p) => list.find((b) => x > b[0] - p && x < b[2] + p && y > b[1] - p && y < b[3] + p);
    for (const th of this.leftThreads) {
      let px = lerp(16, right - 18, th.sx);
      if (spine != null && Math.abs(px - spine) < 30) px = spine + (px < spine ? -30 : 30);
      th.on = px > 8;
      let y = Math.min(th.lf * H, floor);
      // 入口的字：线不从它们后面穿过——停在第一个被它穿过的入口上方
      for (const b of labels) {
        if (px > b[0] - 10 && px < b[2] + 10 && y > b[1] - pad) y = Math.min(y, b[1] - pad - 6);
      }
      // 挂饰不落在任何字上：挪到那段字上方或下方的空白里（在空白里再错开，免得几颗珠子排成一条直线）
      for (let pass = 0; pass < 4; pass++) {
        const b = hit(px, y, boxes, pad);
        if (!b) break;
        const upHi = b[1] - pad - 4;
        const upLo = Math.max(H * 0.035, upHi - H * 0.08);
        const downLo = b[3] + pad + 4;
        let downHi = Math.min(floor, downLo + H * 0.2);
        for (const l of labels) {
          if (px > l[0] - 10 && px < l[2] + 10 && l[1] > downLo - pad) downHi = Math.min(downHi, l[1] - pad - 6);
        }
        const canUp = upHi > H * 0.035;
        const canDown = downHi > downLo + 4;
        y = (th.up && canUp) || !canDown ? lerp(upHi, upLo, 0.8 * th.jit) : lerp(downLo, downHi, 0.08 + 0.88 * th.jit);
      }
      th.px = px;
      th.py = y;
      th.on = th.on && y > H * 0.03;
    }
    this.leftLaidOut = true;
  }

  /* ── 瞳缝的形状：两段圆弧夹成的「眼形」，a = 半高，b = 半宽；b 从 0 长到 a 时，眼形就成了正圆 ── */
  lensPoint(a, b, u, side) {
    if (b < 0.35) return [0, u * a];
    const rho = (a * a + b * b) / (2 * b);
    const g = Math.atan2(a, rho - b);
    const ph = u * g;
    return [side * (b - rho + rho * Math.cos(ph)), rho * Math.sin(ph)];
  }

  lensPath(cx, cy, a, b) {
    const { ctx } = this;
    const M = 48;
    ctx.beginPath();
    for (let i = 0; i <= M; i++) {
      const [x, y] = this.lensPoint(a, b, -1 + (2 * i) / M, 1);
      if (i === 0) ctx.moveTo(cx + x, cy + y);
      else ctx.lineTo(cx + x, cy + y);
    }
    for (let i = M; i >= 0; i--) {
      const [x, y] = this.lensPoint(a, b, -1 + (2 * i) / M, -1);
      ctx.lineTo(cx + x, cy + y);
    }
    ctx.closePath();
  }

  /* ── 暗月（圆光）：月面 + 外圈光晕 + 一圈一直慢慢转动的细环（亮的一段和两颗红菱跟着转，v9.3 第 16 轮）。 ── */
  drawRing(layer, to, breathK) {
    const { ctx, vis, moon } = this;
    const L = layer(1);
    const [cx, cy] = to(L, this.ring[0], this.ring[1]);
    const Rs = this.ring[2] * L.s;
    this.ringPlace = { x: cx, y: cy, r: Rs };
    const k = (1 + this.pulse * 0.55) * breathK;
    const open = clamp(vis.open);
    const slit = vis.line > 0.002 && open < 0.999;
    // 瞳缝：半高从加载细线的长度过渡到圆环半径，半宽从 0 睁开到半径
    const a = lerp(vis.lineHalf, Rs, easeInOutCubic(open));
    const b = Math.min(a, Rs * easeInOutSine(remap(open, 0.06, 1)));
    const size = (moon.S / moon.R) * Rs;
    // 光晕增强只在出场的剪影阶段用（与 v2 相同）；涨亮（pulse）只让细环本身亮一下，不让整轮圆光变亮
    const extra = Math.max(0, (this.glow - 1) * 0.55);

    // 月面：瞳缝睁开时只在缝里看得见
    const discA = clamp(vis.disc);
    if (discA > 0.002) {
      const drawDisc = () => {
        ctx.globalAlpha = discA;
        ctx.drawImage(moon.disc, cx - size / 2, cy - size / 2, size, size);
        if (extra > 0.003) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = Math.min(1, extra * discA);
          ctx.drawImage(moon.disc, cx - size / 2, cy - size / 2, size, size);
          ctx.globalCompositeOperation = 'source-over';
        }
      };
      if (slit) {
        ctx.save();
        this.lensPath(cx, cy, a, b);
        ctx.clip();
        drawDisc();
        ctx.restore();
      } else drawDisc();
      ctx.globalAlpha = 1;
    }

    // 外圈光晕：圆环合拢以后才漫开；随她的呼吸微微起伏
    const haloA = clamp(vis.halo);
    if (haloA > 0.002) {
      ctx.globalAlpha = Math.min(1, haloA * breathK);
      ctx.drawImage(moon.halo, cx - size / 2, cy - size / 2, size, size);
      if (extra > 0.003) {
        // 光晕增强：再叠一层，用来勾出她的轮廓 / 光冠合拢时整轮涨亮
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.min(1, extra * haloA);
        ctx.drawImage(moon.halo, cx - size / 2, cy - size / 2, size, size);
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.globalAlpha = 1;
    }

    // 细环（瞳缝快合成正圆时接手）
    const ringA = clamp(vis.ring) * (slit ? smooth(remap(open, 0.8, 1)) : 1);
    if (ringA > 0.002) {
      ctx.save();
      ctx.translate(cx, cy);
      // 亮的那一段跟着上面那颗红菱（和加载画面卷成的圆环同一个样子，交接时看不出接缝）
      ctx.strokeStyle = ringGradient(ctx, 0, 0, this.ringSpin - Math.PI / 2, k);
      ctx.globalAlpha = ringA;
      ctx.lineWidth = Math.max(1.1, Rs * 0.0032);
      ctx.beginPath();
      ctx.arc(0, 0, Rs, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = ringA * 0.35 * k;
      ctx.lineWidth = Math.max(4, Rs * 0.016);
      ctx.beginPath();
      ctx.arc(0, 0, Rs, 0, TAU);
      ctx.stroke();
      // 环上的两颗红菱（加载画面里两道花边正中的那两颗菱形）：跟着圆环一直慢慢转，看得出这一圈在转
      const bs = Math.max(5.5, Rs * 0.028);
      for (const side of [-1, 1]) {
        const th = this.ringSpin + (side * Math.PI) / 2;
        drawRingBead(ctx, Math.cos(th) * Rs, Math.sin(th) * Rs, th, bs, ringA * 0.85);
      }
      // 外面一圈很淡的星点（像一串念珠），跟着圆环一起转：圆环大半藏在她身后，只露出几段弧时也看得出它在转。
      // 圆环合拢、外圈光晕漫开以后才浮出来（交接那一刻还没有，接得上）
      const dotsA = ringA * clamp(vis.halo);
      if (dotsA > 0.01) {
        const Ro = Rs + Math.max(6, Rs * 0.04);
        const n = 72;
        ctx.fillStyle = '#f2e6ff';
        for (let i = 0; i < n; i++) {
          const th = this.ringSpin + (i / n) * TAU;
          const x = Math.cos(th) * Ro;
          const y = Math.sin(th) * Ro;
          if (i % 12 === 6) {
            // 每隔一段一颗小小的四角星
            const z = Math.max(2.4, Rs * 0.011);
            ctx.globalAlpha = dotsA * 0.5;
            ctx.beginPath();
            ctx.moveTo(x, y - z);
            ctx.lineTo(x + z * 0.22, y - z * 0.22);
            ctx.lineTo(x + z, y);
            ctx.lineTo(x + z * 0.22, y + z * 0.22);
            ctx.lineTo(x, y + z);
            ctx.lineTo(x - z * 0.22, y + z * 0.22);
            ctx.lineTo(x - z, y);
            ctx.lineTo(x - z * 0.22, y - z * 0.22);
            ctx.closePath();
            ctx.fill();
          } else {
            const z = i % 3 === 0 ? 1.5 : 1;
            ctx.globalAlpha = dotsA * (i % 3 === 0 ? 0.3 : 0.18);
            ctx.fillRect(x - z / 2, y - z / 2, z, z);
          }
        }
        ctx.globalAlpha = 1;
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    // 光冠：光波碰到圆环
    if (this.waves.length) this.drawCrown(cx, cy, Rs);

    // 瞳缝本身
    if (slit) this.drawSlit(cx, cy, a, b, open);
  }

  /**
   * 光冠：光波碰到圆环（离她最近的那一点，通常在肩后）以后，光沿着圆环向两侧跑，在顶上相遇——
   * 像一顶光冠合拢；合拢的那一刻整轮涨亮一下（kick），描边也跟着亮。
   * 光沿环跑的快慢自成一体（CROWN_T 秒跑完半圈），不跟光波的半径绑死，否则不到 0.1 秒就跑完了，看不清。
   */
  drawCrown(cx, cy, Rs) {
    const { ctx } = this;
    for (const w of this.waves) {
      const Dx = w.x - cx;
      const Dy = w.y - cy;
      const D = Math.hypot(Dx, Dy);
      // 光波碰到圆环的时刻：由半径曲线直接反推（不靠「哪一帧先看到」，快进、拖动时间轴都对得上）
      const dmin = Math.abs(Rs - D);
      w.c0 = dmin >= w.Rmax ? null : w.T * (1 - Math.pow(1 - dmin / w.Rmax, 1 / w.p));
      if (w.c0 == null || w.t < w.c0) continue;
      const tc = w.t - w.c0;
      const c = easeInOutSine(clamp(tc / CROWN_T)); // 跑了多少（跑完半圈 = 1）
      if (!w.kicked && c >= 0.999) {
        w.kicked = true;
        this.kick(0.25 + 0.55 * w.amp); // 细环微微一亮（与 v2 睁眼时那一下同一个量级，不让整轮圆光变亮）
      }
      const env = w.amp * (1 - smooth(remap(tc, CROWN_T + 0.05, CROWN_T + 1.0)));
      if (env < 0.004) continue;
      const phi = D > 0.5 ? Math.atan2(Dy, Dx) : Math.PI / 2; // 起点：圆环上离两眼最近的一点
      const span = Math.PI * c;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'butt';
      const N = 144;
      const seg = TAU / N;
      for (let i = 0; i < N; i++) {
        const th = (i + 0.5) * seg;
        let da = Math.abs(th - phi) % TAU;
        if (da > Math.PI) da = TAU - da;
        if (da > span) continue;
        const behind = (span - da) * Rs; // 离跑在最前面的那点光有多远（像素）
        const front = Math.exp(-behind / 50);
        const keep = 0.16 * (1 - Math.exp(-behind / 150)); // 跑过的地方只留一点点余光（圆光要保持淡）
        const I = env * (front * (c < 0.999 ? 1 : 1 - smooth(remap(tc, CROWN_T, CROWN_T + 0.35))) + keep);
        if (I < 0.008) continue;
        ctx.strokeStyle = `rgba(255,62,116,${Math.min(1, I * 0.22)})`;
        ctx.lineWidth = Math.max(4, Rs * 0.013) * (1 + 0.6 * front);
        ctx.beginPath();
        ctx.arc(0, 0, Rs, i * seg - 0.002, (i + 1) * seg + 0.002);
        ctx.stroke();
        ctx.strokeStyle = `rgba(255,${Math.round(150 + 92 * front)},${Math.round(176 + 68 * front)},${Math.min(1, I * 0.75)})`;
        ctx.lineWidth = Math.max(1.1, Rs * 0.0034) * (1 + 0.6 * front);
        ctx.beginPath();
        ctx.arc(0, 0, Rs, i * seg - 0.002, (i + 1) * seg + 0.002);
        ctx.stroke();
      }
      // 跑在最前面的两点光（各拖一小段彗尾）；在顶上相遇时合成一颗，轻轻一闪再散
      const meet = c >= 0.999 ? 1 - smooth(remap(tc, CROWN_T, CROWN_T + 0.6)) : 1;
      if (meet > 0.01) {
        const big = c >= 0.999 ? 1 + 0.5 * Math.sin(Math.PI * Math.min(1, (1 - meet) * 1.6)) : 1;
        const gs = Math.max(12, Rs * 0.045) * (0.7 + 0.5 * w.amp) * big;
        const al = Math.min(1, (0.2 + 0.6 * env) * meet);
        for (const s of c >= 0.999 ? [1] : [-1, 1]) {
          for (let k = 0; k < (c >= 0.999 ? 1 : 4); k++) {
            const th = phi + s * (span - k * 0.05);
            const px = Rs * Math.cos(th);
            const py = Rs * Math.sin(th);
            const z = gs * (1 - k * 0.2);
            ctx.globalAlpha = al * (1 - k * 0.22);
            ctx.drawImage(this.starGlow, px - z, py - z, z * 2, z * 2);
            if (k === 0) ctx.drawImage(this.starGlow, px - z * 0.35, py - z * 0.35, z * 0.7, z * 0.7);
          }
        }
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }
  }

  /** 加载的那道细线 = 竖着的瞳缝：先在原地亮一下，再像眼睛一样睁开；两个眼角各有一点光，睁成正圆时消失 */
  drawSlit(cx, cy, a, b, open) {
    const { ctx, vis } = this;
    const fade = vis.line * (1 - smooth(remap(open, 0.86, 1)));
    if (fade < 0.002) return;
    // 缝里透出来的一点光
    if (b > 1) {
      ctx.save();
      this.lensPath(cx, cy, a, b);
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(a, b));
      g.addColorStop(0, `rgba(255,96,140,${0.2 * bump(open) * fade})`);
      g.addColorStop(1, 'rgba(255,60,110,0)');
      ctx.fillStyle = g;
      ctx.globalCompositeOperation = 'lighter';
      ctx.fill();
      ctx.restore();
    }
    // 两道弧：亮度沿弧长中间亮、两端暗（与加载细线一致），睁成正圆时变得均匀
    const M = 56;
    const taperMix = smooth(remap(open, 0.5, 1));
    const sideK = b < 3 ? lerp(0.55, 1, b / 3) : 1; // 刚开始两道弧还叠在一起，各画一半亮度
    ctx.lineCap = 'round';
    const passes = [
      { w: 9, al: 0.16, col: '255,60,110' },
      { w: 1.7, al: 0.95, col: '255,110,146' },
      { w: 0.8, al: 0.95, col: '255,244,247' },
    ];
    for (const p of passes) {
      ctx.lineWidth = p.w;
      for (const side of [1, -1]) {
        let [px, py] = this.lensPoint(a, b, -1, side);
        for (let i = 1; i <= M; i++) {
          const u = -1 + (2 * i) / M;
          const [qx, qy] = this.lensPoint(a, b, u, side);
          const um = u - 1 / M;
          const taper = lerp(Math.pow(Math.cos((Math.PI / 2) * Math.abs(um)), 0.55), 1, taperMix);
          ctx.strokeStyle = `rgba(${p.col},${p.al * taper * fade * sideK})`;
          ctx.beginPath();
          ctx.moveTo(cx + px, cy + py);
          ctx.lineTo(cx + qx, cy + qy);
          ctx.stroke();
          px = qx;
          py = qy;
        }
      }
    }
    // 两个眼角的光
    const sp = bump(remap(open, 0.02, 0.95)) * fade;
    if (sp > 0.01) {
      ctx.globalCompositeOperation = 'lighter';
      for (const sy of [-1, 1]) {
        const gs = 18 * (0.6 + 0.4 * sp);
        ctx.globalAlpha = Math.min(1, 0.9 * sp);
        ctx.drawImage(this.starGlow, cx - gs, cy + sy * a - gs, gs * 2, gs * 2);
        ctx.globalAlpha = Math.min(1, 0.5 * sp);
        ctx.fillStyle = '#fff3f6';
        ctx.fillRect(cx - gs * 1.6, cy + sy * a - 0.5, gs * 3.2, 1);
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
  }
}
