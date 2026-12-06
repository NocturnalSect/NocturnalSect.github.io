// 入口：加载 → 出场（或直接进首页）→ 常态循环。
import { CONFIG } from './config.js';
import { $, clamp, damp, smooth, remap, prefersReducedMotion } from './util.js';
import { bindPointer, pointer, stepPointer } from './pointer.js';
import { Boot } from './boot.js';
import { loadPlayer } from './loader.js';
import { Life } from './life.js';
import { Stage } from './stage.js';
import { Sky } from './sky.js';
import { Cursor } from './cursor.js';
import { Spine } from './spine.js';
import { Clock } from './eorzea.js';
import { Intro } from './intro.js';
import { Lumen } from './lumen.js';
import { Status } from './status.js';
import { Bgm } from './bgm.js';
import { buildPosterTitle } from './title.js';

const cfg = CONFIG;
const reduced = prefersReducedMotion();
const qs = new URLSearchParams(location.search);
const PARALLAX = 7; // 指针视差幅度（像素）

// 浅眠：光标、键盘、滚轮、触摸都很久没有动静时，她会慢慢睡着；一有动静就醒（醒来时眼里轻轻一亮）
let lastInput = performance.now();
for (const ev of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart']) {
  addEventListener(ev, () => (lastInput = performance.now()), { passive: true });
}
let dozing = false;
// 熄灯（页脚的「灯火」开关）：城里的灯一盏盏熄掉，她也睡了；只有灯塔还亮着。再按一下，灯亮回来，她醒来
let lightsOn = true;
let lampWake = false; // 这一次醒来是因为掌灯（不是被光标吵醒）

/* ── 文字、颗粒 ─────────────────────────────────────────── */
function fillText() {
  const p = cfg.profile;
  document.title = p.documentTitle;
  title.ready = buildTitle($('#lockup'), p);
  $('#titleH1').setAttribute('aria-label', `${(p.title || []).join('')} ${(p.lines || []).join(' ')} ${p.script || ''}`.trim());
  const rd = $('#titleReading');
  rd.textContent = '';
  const piece = (cls, txt) => {
    const s = document.createElement('span');
    s.className = cls;
    s.textContent = txt;
    return s;
  };
  if (p.reading) rd.append(piece('rd-latin', p.reading));
  if (p.reading && p.kicker) rd.append(piece('rd-sep', '·'));
  if (p.kicker) rd.append(piece('rd-zh', p.kicker));
  rd.hidden = !(p.reading || p.kicker);
  $('#legal').textContent = p.legal || '';
  $('#legal').hidden = !p.legal;
}

/**
 * 标题（v10「海报」，第 24 轮定下）：整张是 SVG，由 js/title.js 按 config.js 的 profile 排出来——
 *   上   「凄煌的」（思源宋体）；右边一道竖线、顶上一颗红菱，两行小字 VESPER / LAMENTLIT'S，小月跟在 VESPER 后面
 *   下   「浅眠屿」放到最大（仙人掌古典宋）：「浅」右上那一点是一颗外白内红的菱形、最下面那一横去掉（中文两横的写法）；
 *        「屿」中间那一横整条换成一笔新画的线，出了字飞成流星的拖尾，尽头一颗小星
 *   Hypnagos（Pinyon Script，玫瑰红）像签名一样压在大字右下角，大字在签名四周让出一道缝
 * 字的位置要先量字形才排得出来，所以等字体到了再画（title.ready）。
 * 出场：中文逐字显现（光波扫到哪个字哪个字亮）、签名被「写」出来；光标移到标题上：字上泛起淡淡的光、两颗菱形亮起来、
 * 流星头闪一下，停一会儿她会浅浅一笑（titleHover）。v9.3 的对角线标题封存在原型项目的 versions/v9-3-journal。
 */
const title = {
  base: null, hover: null, view: [0, 0, 1, 1], sig: null, glyphs: [], parts: [], gems: [], ping: null, pingAt: null,
  lamp: null, lampGrad: null, grad: null, x0: 0, x1: 0, measured: false, w: -1, box: null, ready: null,
};
async function buildTitle(host, p) {
  try {
    Object.assign(title, await buildPosterTitle(host, p), { measured: false, w: -1, box: null });
    remeasureTitle();
  } catch (err) {
    console.error('[标题] 没排出来：', err);
  }
}

/** 字号变了、字体刚到：重新量一下签名的左右范围（保持当前写到的进度），以及整个标题占的范围 */
function remeasureTitle() {
  const w = title.w;
  title.measured = false;
  if (w >= 0) setWrite(w);
  title.box = null;
  try {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const t of title.parts) {
      const b = t.getBBox();
      if (!(b.width > 0)) continue;
      x0 = Math.min(x0, b.x);
      y0 = Math.min(y0, b.y);
      x1 = Math.max(x1, b.x + b.width);
      y1 = Math.max(y1, b.y + b.height);
    }
    if (x1 > x0) title.box = [x0, y0, x1, y1];
  } catch {
    /* 还没排版好 */
  }
}

/** 花体签名写到哪儿了（0 = 还没写，1 = 写完）：遮罩的边缘从最左边推到最右边，边缘是软的，像墨水洇开 */
function setWrite(w) {
  const s = title;
  if (!s.sig) return;
  if (!s.measured) {
    try {
      const b = s.sig.getBBox();
      if (b.width > 0) {
        s.x0 = b.x;
        s.x1 = b.x + b.width;
        s.measured = true;
        s.w = -1;
      }
    } catch {
      /* 还没排版好 */
    }
    if (!s.measured) return;
  }
  if (Math.abs(w - s.w) < 0.0005) return;
  s.w = w;
  const span = s.x1 - s.x0;
  const feather = span * 0.18 + 8;
  const front = s.x0 - feather + (span + 2 * feather) * clamp(w);
  s.grad.setAttribute('x1', (front - feather).toFixed(1));
  s.grad.setAttribute('x2', front.toFixed(1));
}

/**
 * 光标移到标题上（v9.3）——几处很轻、很慢的呼应：
 *   · 灯下的字：光标是夜里的那盏小灯，它照到哪几个字，哪几个字就泛起一圈淡淡的玫瑰色光晕；光圈慢慢跟着光标走，移开后慢慢暗下去
 *   · 两颗菱形（竖线顶上的红菱、「浅」上外白内红的那颗）：光标靠近时亮起来、微微放大
 *   · 「屿」飞出去的流星头：光标掠过时闪一下（隔几秒才会再闪）
 *   · 她：光标在标题上停一会儿，她会浅浅地笑（眼睛弯一点、嘴角上扬、头微微一歪）；移开就慢慢收回。她睡着、熄了灯时不笑
 * 出场期间不动；熄了灯，字上的光也暗一半。
 */
const titleHover = {
  k: 0, // 光标离标题有多近（0 = 远，1 = 就在字上）
  lx: 0, // 灯照在标题上的位置（画布坐标，慢慢跟着光标）
  ly: 0,
  gems: [], // 每颗菱形各自亮到什么程度
  dwell: 0, // 光标在标题上停了多久（秒）
  fond: 0, // 她的笑意（写进 life.fond）
  cool: 0, // 星星闪过以后的冷却（秒）
  quiet: true, // 上一帧已经全部归零：不再碰页面
  update(dt, on) {
    if (!title.hover) return;
    const [vx, vy, vw, vh] = title.view;
    let ux = -1e4;
    let uy = -1e4;
    if (on) {
      const r = title.hover.getBoundingClientRect();
      if (r.width > 0) {
        ux = vx + ((pointer.x - r.left) / r.width) * vw;
        uy = vy + ((pointer.y - r.top) / r.height) * vh;
      } else on = false;
    }
    // 离字有多近：在字占的范围里 = 1，往外 70 个单位（约半个花体字高）慢慢降到 0
    const b = title.box;
    let near = 0;
    if (on && b) {
      const dx = Math.max(b[0] - ux, 0, ux - b[2]);
      const dy = Math.max(b[1] - uy, 0, uy - b[3]);
      near = 1 - smooth(clamp(Math.hypot(dx, dy) / 70));
    }
    if (near > 0) {
      if (this.k < 0.01) {
        // 刚移过来：光直接落在光标那里，不从上一次的位置滑过来
        this.lx = ux;
        this.ly = uy;
      } else {
        this.lx = damp(this.lx, ux, reduced ? 30 : 7, dt);
        this.ly = damp(this.ly, uy, reduced ? 30 : 7, dt);
      }
    }
    this.k = damp(this.k, near, near > this.k ? 3.2 : 1.8, dt);
    title.gems.forEach((g, i) => {
      const t = on ? 1 - smooth(clamp((Math.hypot(ux - g.x, uy - g.y) - 14) / 80)) : 0;
      const k = this.gems[i] || 0;
      this.gems[i] = damp(k, t, t > k ? 6 : 2.2, dt);
    });
    // 星星：光标从它旁边掠过时闪一下
    this.cool = Math.max(0, this.cool - dt);
    if (on && !reduced && this.cool <= 0 && title.pingAt && title.ping && title.ping.animate && Math.hypot(ux - title.pingAt[0], uy - title.pingAt[1]) < 58) {
      this.cool = 4;
      title.ping.animate(
        [
          { opacity: 0, transform: 'scale(0.2) rotate(0deg)' },
          { opacity: 1, transform: 'scale(1.1) rotate(40deg)', offset: 0.28 },
          { opacity: 0, transform: 'scale(0.35) rotate(95deg)' },
        ],
        { duration: 1500, easing: 'ease-out' },
      );
    }
    // 她：光标在字上停 0.6 秒以后浅浅一笑
    this.dwell = on && near > 0.95 ? this.dwell + dt : 0;
    const want = this.dwell > 0.6 && lightsOn && life && life.doze < 0.3 ? 1 : 0;
    this.fond = damp(this.fond, want, want ? 2.2 : 1.3, dt);
    if (life) life.fond = this.fond;

    const settled = this.k < 0.002 && near === 0 && this.gems.every((v) => v < 0.002);
    if (settled) {
      if (!this.quiet) {
        this.quiet = true;
        this.k = 0;
        this.gems = this.gems.map(() => 0);
        title.lamp.style.opacity = '0';
        for (const g of title.gems) g.el.style.removeProperty('--k');
      }
      return;
    }
    this.quiet = false;
    title.lampGrad.setAttribute('cx', this.lx.toFixed(1));
    title.lampGrad.setAttribute('cy', this.ly.toFixed(1));
    title.lamp.style.opacity = (this.k * 0.72 * (lightsOn ? 1 : 0.45)).toFixed(3); // 最亮也只是淡淡一层（想再淡一点就把 0.72 调小）
    title.gems.forEach((g, i) => g.el.style.setProperty('--k', (this.gems[i] || 0).toFixed(3)));
  },
};

function makeGrain() {
  const c = document.createElement('canvas');
  c.width = c.height = 180;
  const g = c.getContext('2d');
  const img = g.createImageData(180, 180);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() * 255;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  $('#grain').style.backgroundImage = `url(${c.toDataURL('image/png')})`;
}

/* ── 搭起所有部件（舞台部分要等模型加载好） ─────────────── */
fillText();
makeGrain();
bindPointer();

const boot = new Boot($('#boot'));
const world = $('#world');
let stage = null;
let sky = null;
let life = null;
let lumen = null;
let intro = null;

const spine = new Spine({
  list: $('#beads'),
  svg: $('#spineSvg'),
  path: $('#spinePath'),
  glow: $('#spineGlow'),
  gradient: $('#spineGrad'),
  items: cfg.nav,
  text: cfg.navText,
  toast: $('#toast'),
  reduced,
});
$('#keyHint').textContent = cfg.navText.keyHint;
const clock = new Clock($('#clock'));
// 右下角的背景音乐「夜曲」（曲目在 assets/music/playlist.js）
const bgm = new Bgm($('.dock'), { album: cfg.profile.documentTitle });
// 标题下面那一行「浅眠中 · 上次醒来 三日前」（加载时写在细线下方，出场后在标题下面）
const status = new Status({ root: $('#status') });
const statusEl = $('#status');

const cursor = new Cursor(
  $('#fx'),
  $('#cur'),
  {
    face: () => (stage ? stage.faceScreen() : { x: -9999, y: -9999, rx: 1, ry: 1 }),
    head: (x, y) => (stage ? stage.inHeadZone(x, y) : false),
  },
  { trail: !reduced },
);

const brandEl = $('#brand');
const lockupEl = $('#lockup');
const footEl = $('#foot');
const skipEl = $('#skip');
skipEl.hidden = !cfg.intro.skipButton; // 「跳过」按钮默认不显示（第 21 轮）：按钮、样式、点击都原样留着，config.js 的 intro.skipButton 改成 true 就回来
const glyphEls = () => [...document.querySelectorAll('#lockup .gl')];
const center = (el) => {
  const r = el.getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
};
const ui = {
  /**
   * title / spine / foot：各部分的显现进度（0..1）。
   * glyphs / hits（可选）：标题每个字各自的显现进度、被光波扫过时那一下的辉光——出场时由光波逐字驱动；
   * 不给时由 CSS 按 title 进度错开显现（再次来访的快速淡入、首页常态）。
   * write：花体大字写到哪儿了（不给时跟着 title）；latinHit：光波扫过花体时，轮廓上那一下亮光。
   */
  reveal({ title, spine: sp, foot, glyphs, hits, latinHit = 0, write }) {
    brandEl.style.setProperty('--r', title.toFixed(4));
    lockupEl.style.setProperty('--lhit', latinHit.toFixed(3));
    setWrite(write == null ? title : write);
    footEl.style.setProperty('--r', foot.toFixed(4));
    spine.setReveal(sp);
    glyphEls().forEach((el, i) => {
      if (glyphs) el.style.setProperty('--p', glyphs[i] == null ? '1' : glyphs[i].toFixed(4));
      else el.style.removeProperty('--p');
      if (hits && hits[i] > 0.001) el.style.setProperty('--hit', hits[i].toFixed(3));
      else el.style.removeProperty('--hit');
    });
  },
  showSkip(on) {
    skipEl.classList.toggle('is-on', on);
    skipEl.tabIndex = on ? 0 : -1;
  },
  /** 出场时她睁开眼的那一刻：标题下的那行字从「浅眠中」换成「醒着」 */
  wake() {
    status.arrive();
  },
  /** 标题每个字、花体大字、红线上端、页脚时钟在屏幕上的位置：出场时用来算光波何时到达 */
  points() {
    const H = innerHeight;
    const svg = $('#spineSvg').getBoundingClientRect();
    return {
      glyphs: glyphEls().map(center),
      title: center(title.sig || $('#lockup')),
      spine: [svg.left + 30, H * 0.2],
      foot: center($('#clock')),
    };
  },
};
ui.reveal({ title: 0, spine: 0, foot: 0 });

// 左侧文字栏的右边界：背景里的星座、垂丝到这里就淡掉，不干扰文字
function textZoneRight() {
  const r = brandEl.getBoundingClientRect();
  return Math.max(0, r.right + 24);
}

/**
 * 左侧文字在屏幕上的位置（[左, 上, 右, 下]）：
 *   · 左侧的垂丝：末端的挂饰不落在字上，线也不从入口的字后面穿过
 *   · 海上的灯塔：摆在入口那几行字与她之间
 */
function textLayout() {
  const rect = (el, p = 0) => {
    const r = el.getBoundingClientRect();
    return [r.left - p, r.top - p, r.right + p, r.bottom + p];
  };
  const boxes = [];
  // 标题里每个字（中文一个字一个框）、签名、两行小字、流星拖尾、装饰各算一个框
  for (const el of title.parts) {
    if (el && el.getBoundingClientRect().width > 0) boxes.push(rect(el, 6));
  }
  for (const el of [$('#brandRule'), $('#status .st-state')]) {
    if (el.getBoundingClientRect().width <= 0) continue;
    const b = rect(el, 2);
    if (el.classList.contains('st-state')) b[0] = rect($('#status'), 2)[0]; // 状态行：从小红点到字
    b[2] += 60; // 饰线与状态行右边留一段空白，别让挂饰贴上去
    boxes.push(b);
  }
  const labels = [...document.querySelectorAll('#beads .bead')].map((el) => rect(el, 2));
  const labelsRight = labels.reduce((m, b) => Math.max(m, b[2]), 0);
  const spineX = $('#spineSvg').getBoundingClientRect().left + 30;
  return { boxes: [...boxes, ...labels], labels, labelsRight, spineX };
}

/** 首页时她头部（含龙角）在屏幕上的范围 [左, 上, 右, 下]：右侧挤在她头后面的垂丝要挪开 */
function headScreenBox() {
  const h = stage.home;
  const b = cfg.model.landmarks.headBox;
  return [h.ax + (b[0] - h.fx) * h.s, h.ay + (b[1] - h.fy) * h.s, h.ax + (b[2] - h.fx) * h.s, h.ay + (b[3] - h.fy) * h.s];
}

/** 人物、文字的位置定下来以后（窗口大小变了、字体到了）：月亮、灯塔、大教堂、左右两侧的垂丝都按它们重新摆 */
function placeScene(rebuild = true) {
  const t = textLayout();
  // 她眼睛、脖子在屏幕上的高度：头顶上那几根短垂丝伸长到这两者之间
  const h = stage.home;
  const lm = cfg.model.landmarks;
  const eyeY = h.ay + ((lm.eyes[0][1] + lm.eyes[1][1]) / 2 - h.fy) * h.s;
  const neckY = h.ay + (lm.headBox[3] - h.fy) * h.s;
  sky.setFrame(stage.skyHome, headScreenBox(), { eyeY, neckY });
  sky.setFigure(stage.figureRight(), stage.figureLeft(), t.labelsRight, rebuild);
  return t;
}

function resizeAll() {
  const W = innerWidth;
  const H = innerHeight;
  const dpr = devicePixelRatio || 1;
  cursor.resize(W, H, dpr);
  spine.layout();
  remeasureTitle();
  if (stage) {
    stage.textRight = textZoneRight();
    stage.resize();
    const t = placeScene(false); // 先记下位置，下面 resize 时只重建一次
    sky.resize(W, H, dpr);
    lumen.resize(W, H, dpr);
    sky.setTextZone(textZoneRight());
    sky.setTextBoxes(t.boxes, t.labels, t.spineX);
    if (intro && intro.active) intro.relayout();
  }
}
addEventListener('resize', resizeAll);
resizeAll();

/* ── 主循环（加载期间也在跑：光标与拖尾从第一帧就在） ──── */
let last = performance.now();
let parX = 0;
let parY = 0;
function loop(now) {
  requestAnimationFrame(loop); // 先约好下一帧：万一这一帧出了错，画面也不会就此停住
  frame(now);
}
function frame(now) {
  const dt = Math.max(0, Math.min((now - last) / 1000, 0.05)); // 时间不会倒着走（手动步进之后的第一帧）
  last = now;
  stepPointer(dt);

  if (stage) {
    const W = innerWidth;
    const H = innerHeight;

    // 指针视差：角色微微逆着光标移动，背景各层幅度不同
    const nx = pointer.seen && pointer.inside ? (pointer.x / W - 0.5) * 2 : 0;
    const ny = pointer.seen && pointer.inside ? (pointer.y / H - 0.5) * 2 : 0;
    parX = damp(parX, reduced ? 0 : -nx * PARALLAX, 3.2, dt);
    parY = damp(parY, reduced ? 0 : -ny * PARALLAX * 0.6, 3.2, dt);
    // 完整入场的前半段，视差从 0 慢慢加回来（v9.3 第 18 轮）：加载画面卷成的圆环画在屏幕正中，背景的圆光要在正中接手，
    // 否则光标不在正中时，交接那一下圆环会跳几个像素（看起来像「卡一下」）；视差在镜头推近、滑开的时候才回来，看不出来
    const parK = intro.active && intro.mode === 'full' ? smooth(remap(intro.t, 0.3, 2.4)) : 1;
    stage.par.x = parX * parK;
    stage.par.y = parY * parK;

    // 视线：出场期间只看前方；之后看光标，光标久不动就自己四处看看
    const pointerActive =
      pointer.seen && pointer.inside && now - pointer.lastMove < cfg.life.gaze.idleAfter * 1000;
    // 浅眠：入睡慢（约五秒合上眼），醒得快。熄了灯就睡（快一点），光标怎么动都不醒，等灯再亮
    const dozeAfter = (cfg.life.doze && cfg.life.doze.after) || 0;
    const idle = dozeAfter > 0 && !reduced && now - lastInput > dozeAfter * 1000;
    const wantDoze = !intro.active && (!lightsOn || idle);
    // 醒来要慢慢地（约一秒）：v9.1 起不再「一下子惊醒」，眼里也不再迸出鳞光——那种震一下的效果只留给第一次入场
    life.doze = damp(life.doze, wantDoze ? 1 : 0, wantDoze ? (lightsOn ? 0.55 : 1.1) : 1.8, dt);
    if (!dozing && life.doze > 0.7) {
      dozing = true;
      if (lightsOn) status.doze();
    }
    if (dozing && life.doze < 0.45) {
      dozing = false;
      if (!lampWake) status.wakeUp();
      lampWake = false;
    }
    // 她睡着时星空也暗一点；熄了灯则相反——城里的灯熄了，星星更亮
    sky.dark = damp(sky.dark, lightsOn ? 0 : 1, 1.4, dt);
    if (!intro.active) sky.hush = 0.28 * life.doze * life.doze * (1 - sky.dark);
    sky.doze = life.doze;
    statusEl.style.setProperty('--breath', clamp(life.breath).toFixed(3)); // 标题下那颗小红点跟着她呼吸

    if (!intro.active && pointerActive && lightsOn) life.lookAt(pointer.x, pointer.y, stage.faceScreen(), W, H);
    else life.idleAim(dt);

    intro.update(dt);
    if (!intro.active) {
      // 窗口大小变化时，镜头平滑地跟上新的首页构图
      const c = stage.cam;
      const h = stage.home;
      stage.setCam({
        fx: damp(c.fx, h.fx, 14, dt),
        fy: damp(c.fy, h.fy, 14, dt),
        ax: damp(c.ax, h.ax, 14, dt),
        ay: damp(c.ay, h.ay, 14, dt),
        s: damp(c.s, h.s, 14, dt),
      });
    }
    // 光标移到标题上：字上的光、红菱、星星，还有她的浅笑（life.fond，要在 stage.frame 之前写好）
    titleHover.update(dt, !intro.active && pointer.seen && pointer.inside && title.w >= 0.999);
    stage.frame(dt);
    // 圆光随她的呼吸起伏；光标是夜里的一盏小灯（出场期间不亮）
    sky.breath = life.breath;
    lumen.breath = life.breath;
    lumen.setLamp(pointer.x, pointer.y, !reduced && !intro.active && pointerActive && lightsOn, dt);
    sky.draw(dt, stage.cam, stage.home, stage.par, pointer, stage.skyHome);
    lumen.draw(dt); // 必须紧跟在角色画完之后（同一帧里从角色画布取轮廓）
  }
  spine.update(dt);
  cursor.update(dt);
  cursor.draw();
}
requestAnimationFrame(loop);

/* ── 交互 ───────────────────────────────────────────────── */
// 点击头部：触发表情（连续点击会换下一种）
addEventListener('pointerdown', (e) => {
  if (!stage || intro.active || e.button !== 0) return;
  if (e.target.closest && e.target.closest('a, button, .bgm')) return;
  if (stage.inHeadZone(e.clientX, e.clientY)) {
    if (!lightsOn) {
      setLights(true); // 熄灯时点她：把灯点亮，叫醒她
      return;
    }
    life.poke();
    sky.kick(1);
    // 圆光与星空跟着回应一下：一圈很淡的涟漪从她两眼之间出发（同一个光冠，只是轻得多）
    if (cfg.light.echo && !reduced) {
      const [l, r] = stage.irisScreen();
      sky.emitWave({
        at: [(l.mx + r.mx) / 2, (l.my + r.my) / 2],
        Rmax: Math.hypot(innerWidth, innerHeight) * 0.5,
        T: 1.6,
        amp: 0.38,
      });
    }
  } else if (sky.hitMoon(e.clientX, e.clientY)) {
    sky.spawnBat(true); // 小彩蛋：点一下月亮，飞出一只小蝙蝠
  } else {
    sky.ground.sea.poke(e.clientX, e.clientY); // 点一下海面：一圈大的涟漪，倒影晃一阵
  }
});

// 页脚的「灯火」开关：熄灯 → 城里的灯一盏盏熄掉、蜡烛灭了冒一缕烟，她睡了（只有灯塔还亮着）；掌灯 → 都亮回来，她醒来
const lampEl = $('#lamp');
function setLights(on) {
  if (on === lightsOn) return;
  lightsOn = on;
  lampEl.setAttribute('aria-checked', String(on));
  lampEl.classList.toggle('is-off', !on);
  document.body.classList.toggle('is-dark', !on);
  if (sky) sky.ground.setLights(on);
  bgm.dim(!on); // 熄了灯，音乐也压低一些
  if (on) {
    lampWake = true;
    status.lightsOn();
  } else {
    status.lightsOut();
  }
  lastInput = performance.now();
}
lampEl.addEventListener('click', () => {
  if (!stage || (intro && intro.active)) return;
  setLights(!lightsOn);
});
setInterval(() => status.tick(), 5000);
// 从子页面按「后退」回来时，浏览器可能直接拿出离开前的这一页：把离开时盖上的暗幕揭掉
addEventListener('pageshow', (e) => {
  if (e.persisted) document.body.classList.remove('is-leaving');
});

// 跳过出场：按 Enter / Space / Esc；右上角的「跳过」按钮默认藏着（第 21 轮，config.js → intro.skipButton），打开以后也能点。
// 一次就把剩下的开场都跳过（v9.3 第 20 轮）：标题卡的收尾快进，入场一开始也跟着快进（都是快进，不是硬切）
let skipQueued = false;
function skipOpening() {
  if (boot.running) {
    boot.skip();
    skipQueued = true; // 入场一开始就接着快进
  } else if (intro && intro.active && intro.mode === 'full') {
    intro.skip();
  } else {
    return false;
  }
  ui.showSkip(false);
  return true;
}
/** 开始入场；如果刚才在标题卡上按过跳过，入场也直接快进 */
function startIntro(mode) {
  intro.start(mode);
  if (skipQueued && mode === 'full') intro.skip();
  skipQueued = false;
}
skipEl.addEventListener('click', () => skipOpening());
addEventListener('keydown', (e) => {
  if (!(e.key === 'Enter' || e.key === ' ' || e.key === 'Escape')) return;
  if (skipOpening()) e.preventDefault();
});

/** 入场第一帧那轮圆光在屏幕上的位置与大小：加载画面的两道花边要合成正好这么一个圆环 */
function ringAtStart() {
  return { x: innerWidth / 2, y: innerHeight / 2, r: cfg.model.landmarks.ring[2] * stage.home.s * cfg.intro.startScale };
}

let replaying = false;
// 重看出场：重新铺上标题卡，字被擦去化成光尘、花边卷成圆环，再入场
$('#replay').addEventListener('click', async () => {
  if (!intro || intro.active || replaying) return;
  replaying = true;
  setLights(true);
  boot.rearm();
  // 黑幕已经铺上了：首页上的标题、入口、页脚先藏好，入场时再随光波一起出来
  // （不然入口要等入场开始才淡出，圆环刚卷成时它们还挂在左边）
  ui.reveal({ title: 0, spine: 0, foot: 0 });
  if (!reduced) ui.showSkip(true);
  await boot.outro({ mode: 'full', ring: ringAtStart(), reduced });
  startIntro(reduced ? 'quick' : 'full');
  replaying = false;
});

/* ── 加载，然后出场 ─────────────────────────────────────── */
async function run() {
  // 来过的访客（index.html 开头那段小脚本给 <html> 加上了 lam-direct）：不铺开场的标题卡，载完直接淡入首页。
  // 只有载得慢（超过 1.5 秒：缓存被清掉了、网速慢）才把标题卡亮出来当进度条，免得对着一片黑干等。
  const root = document.documentElement;
  const slow = root.classList.contains('lam-direct') ? setTimeout(() => root.classList.remove('lam-direct'), 1500) : 0;
  if (location.protocol === 'file:') {
    boot.fail('请通过本地服务器打开（双击「启动预览.bat」）');
    ui.reveal({ title: 1, spine: 1, foot: 1 });
    return;
  }
  let player;
  try {
    player = await loadPlayer($('#stage'), cfg.model, (p) => boot.progress(p));
  } catch (err) {
    console.error(err);
    boot.fail('角色没能载入（需要支持 WebGL 的浏览器）');
    ui.reveal({ title: 1, spine: 1, foot: 1 });
    boot.root.classList.add('is-fallback');
    return;
  }
  life = new Life(cfg.life);
  stage = new Stage($('#stage'), player, cfg, life);
  sky = new Sky($('#sky'), cfg.model.landmarks.ring, cfg.background, {
    breathe: cfg.light.breathe,
    lantern: cfg.light.lantern,
  });
  placeScene(false);
  sky.resize(innerWidth, innerHeight, devicePixelRatio || 1);
  sky.setTextZone(textZoneRight());
  lumen = new Lumen($('#lumen'), { stage, sky, cfg });
  lumen.resize(innerWidth, innerHeight, devicePixelRatio || 1);
  sky.lamp = lumen.lamp;        // 同一盏灯：映在她瞳孔里，也照亮身后的夜空
  lumen.eyeOpen = life.eyeOpen; // 瞳孔里的光跟着眼皮开合
  intro = new Intro({
    cfg: cfg.intro, stage, sky, life, lumen, world, boot, ui,
    hush: $('#hush'),
    flare: $('#flare'),
  });

  // 模式：?intro=1 强制完整出场；?intro=0 直接进首页；减少动态偏好 / 来过 → 快速就位
  let seen = false;
  try {
    seen = !!localStorage.getItem(cfg.intro.seenKey);
  } catch {
    /* ignore */
  }
  let mode = seen || reduced ? 'quick' : 'full';
  if (qs.get('intro') === '1') mode = 'full';
  if (qs.get('intro') === '0') mode = 'quick';
  if (reduced) mode = 'quick';

  // 字体要在揭幕前就位（最多等 1.2 秒，不会为了字体拖慢出场）
  if (document.fonts && document.fonts.ready) {
    await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1200))]);
  }

  // 标题要量字形才排得出来：等它排好（字体到了很快就好；最多再等 2.5 秒）
  if (title.ready) await Promise.race([title.ready, new Promise((r) => setTimeout(r, 2500))]);
  // 字体就位后文字栏的宽度才是最终的：人物的位置（不挤到字底下）、月亮、灯塔、大教堂的位置都按它重算
  remeasureTitle();
  stage.textRight = textZoneRight();
  stage.resize();
  const t = placeScene();

  sky.setTextZone(textZoneRight()); // 字体就位后文字栏的宽度才是最终的
  sky.setTextBoxes(t.boxes, t.labels, t.spineX);
  // 加载画面收尾：花边亮满 → 字被擦去、化成光尘 → 花边和光尘一起卷成圆环（落在入场第一帧圆光的位置上）→ 入场。
  // 直接进首页时（标题卡一直藏着）不播收尾：黑幕退去，首页在一秒里淡进来（intro 的 quick）
  clearTimeout(slow);
  const direct = mode === 'quick' && root.classList.contains('lam-direct');
  if (!direct) root.classList.remove('lam-direct');
  boot.progress(1);
  if (!direct && mode === 'full') ui.showSkip(true); // 标题卡收尾时就能点「跳过」（按钮默认藏着，见 config.js → intro.skipButton）
  if (!direct) await boot.outro({ mode, ring: ringAtStart(), reduced });
  startIntro(mode);
  stage.frame(0.016);
}
run();
