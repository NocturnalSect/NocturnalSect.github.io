// 「生命」：把待机、眨眼、视线跟随、点击表情合成成每一帧的模型参数。
// 模型本身没有 motion / expression 文件，所有动作都靠参数驱动（映射表在 config.js → life）。
import { clamp, lerp, damp, easeOutCubic, easeInOutCubic, easeInQuad } from './util.js';

const rand = (a, b) => a + Math.random() * (b - a);

export class Life {
  constructor(cfg) {
    this.cfg = cfg;
    this.ids = cfg.params;
    this.t = 0;
    this.seed = Math.random() * 100;
    this.aim = { ex: 0, ey: 0, hx: 0, hy: 0 }; // 目标：眼 / 头（-1..1）
    this.eye = { x: 0, y: 0 };
    this.head = { x: 0, y: 0 };
    this.body = { x: 0, y: 0 };
    this.awake = 1; // 0 = 低头沉睡，1 = 正常（出场时由 intro 驱动）
    this.lids = 1;  // 0 = 闭眼，1 = 睁眼（出场时由 intro 驱动）
    this.hold = 0;  // 睁眼前屏住的那口气：0 = 正常呼吸，1 = 吸满停住（出场时由 intro 驱动）
    this.doze = 0;  // 浅眠：0 = 醒着，1 = 睡着了（光标很久不动时由 main 慢慢推上去；眼睛合上、头微微低下、呼吸变慢）
    this.bp = 0;    // 呼吸的相位（累加，所以呼吸变慢时不会跳）
    this.flare = 0; // 睁眼那一闪：头微微一抬、眉轻轻一扬，头发随物理带起来（0..1，由 intro 驱动）
    this.breath = 0.5; // 这一帧的呼吸值（0..1），圆光跟着它起伏
    this.fond = 0;  // 被注视时的浅笑：光标停在标题（她的名字）上时由 main 慢慢推上去（0..1，v9.3）
    this.eyeOpen = [1, 1]; // 这一帧两只眼睛睁开的程度（画面左、画面右）
    this.blink = { v: 1, phase: -1, next: 2.2, again: false };
    this.glance = { x: 0, y: 0, until: 0, next: 3.5 };
    this.react = null;
    this.reactIndex = -1;
    this.lastReactEnd = -999;
    this.out = {};
  }

  /** 光标在屏幕上的位置 → 眼睛与头的目标。face 是脸在屏幕上的位置。 */
  lookAt(px, py, face, W, H) {
    const g = this.cfg.gaze;
    const dx = px - face.x;
    const dy = face.y - py;
    const r = Math.hypot(dx, dy) || 1;
    const ux = dx / r;
    const uy = dy / r;
    const e = Math.pow(clamp(r / (g.eyeRange * H)), 0.75); // 眼睛很快转到位
    const h = Math.pow(clamp(r / (g.headRange * Math.min(W, H))), 0.9); // 头随距离渐进
    this.aim.ex = ux * e;
    this.aim.ey = uy * e;
    this.aim.hx = ux * h;
    this.aim.hy = uy * h;
  }

  /** 没有光标可看时：安静地向前看，偶尔扫一眼旁边 */
  idleAim(dt) {
    const gl = this.glance;
    if (this.doze > 0.25) {
      // 打盹时不再四处张望
      this.aim.ex = this.aim.ey = this.aim.hx = this.aim.hy = 0;
      return;
    }
    gl.next -= dt;
    if (gl.next <= 0) {
      gl.x = rand(-0.55, 0.55);
      gl.y = rand(-0.25, 0.3);
      gl.until = this.t + rand(1.1, 2.4);
      gl.next = rand(4.5, 9);
    }
    const on = this.t < gl.until;
    this.aim.ex = on ? gl.x : 0;
    this.aim.ey = on ? gl.y : 0;
    this.aim.hx = on ? gl.x * 0.35 : 0;
    this.aim.hy = on ? gl.y * 0.3 : 0;
  }

  /** 触发一次互动表情；连续点击会依次换下一种。返回表情名。 */
  poke() {
    const defs = this.cfg.reactions;
    // 上一次表情还没结束、或刚结束不久 → 算「连续点击」，换下一种；隔得久了从第一种重新开始
    const recent = this.react || this.t - this.lastReactEnd <= this.cfg.reactionMemory;
    this.reactIndex = recent && this.reactIndex >= 0 ? (this.reactIndex + 1) % defs.length : 0;
    this.react = { def: defs[this.reactIndex], age: 0 };
    return defs[this.reactIndex].name;
  }

  stepBlink(dt) {
    const b = this.blink;
    const c = this.cfg.blink;
    if (b.phase < 0) {
      b.v = 1;
      b.next -= dt;
      if (b.next <= 0) b.phase = 0;
      return;
    }
    b.phase += dt;
    const close = 0.07;
    const hold = 0.05;
    const open = 0.15;
    if (b.phase < close) b.v = 1 - easeInQuad(b.phase / close);
    else if (b.phase < close + hold) b.v = 0;
    else if (b.phase < close + hold + open) b.v = easeOutCubic((b.phase - close - hold) / open);
    else {
      b.v = 1;
      b.phase = -1;
      if (!b.again && Math.random() < c.doubleChance) {
        b.again = true;
        b.next = 0.14;
      } else {
        b.again = false;
        b.next = rand(c.min, c.max);
      }
    }
  }

  update(dt) {
    dt = Math.min(dt, 0.1);
    this.t += dt;
    const c = this.cfg;
    const g = c.gaze;
    const P = this.ids;
    const o = this.out;

    this.eye.x = damp(this.eye.x, this.aim.ex, g.eyeLambda, dt);
    this.eye.y = damp(this.eye.y, this.aim.ey, g.eyeLambda, dt);
    this.head.x = damp(this.head.x, this.aim.hx, g.headLambda, dt);
    this.head.y = damp(this.head.y, this.aim.hy, g.headLambda, dt);
    this.body.x = damp(this.body.x, this.aim.hx, g.bodyLambda, dt);
    this.body.y = damp(this.body.y, this.aim.hy, g.bodyLambda, dt);
    this.stepBlink(dt);

    // 点击表情的包络：起（缓出）→ 停 → 落（缓入缓出）
    let w = 0;
    let rd = null;
    if (this.react) {
      const r = this.react;
      r.age += dt;
      const { attack, hold, release } = r.def;
      if (r.age < attack) w = easeOutCubic(r.age / attack);
      else if (r.age < attack + hold) w = 1;
      else if (r.age < attack + hold + release) w = 1 - easeInOutCubic((r.age - attack - hold) / release);
      else {
        this.react = null;
        this.lastReactEnd = this.t;
      }
      if (this.react) rd = r.def;
    }
    const add = (key) => (rd && rd.add && rd.add[key] ? rd.add[key] * w : 0);
    const mul = (key) => (rd && rd.mul && rd.mul[key] != null ? lerp(1, rd.mul[key], w) : 1);

    // 待机：几条互不同步的慢正弦叠在一起，看起来像在呼吸而不是在循环
    const t = this.t + this.seed;
    const k = c.idle.sway;
    const sw = (a, f, ph) => Math.sin(t * f + ph) * a * k;
    const swayX = sw(1.9, 0.53, 0) + sw(1.1, 0.91, 1.3);
    const swayY = sw(1.1, 0.41, 0.6) + sw(0.6, 1.13, 0);
    const swayZ = sw(1.5, 0.37, 2.1) + sw(0.8, 0.79, 0);
    const bodyX = sw(0.9, 0.29, 0.4);
    const bodyY = sw(0.7, 0.47, 0);
    const bodyZ = sw(1.2, 0.33, 1.7);
    const dz = this.doze * this.doze * (3 - 2 * this.doze);
    const slump = 1 - this.awake + 0.4 * dz; // 打盹时头也微微低下去
    const fl = this.flare;
    const fd = this.fond * (1 - dz); // 浅笑：眼睛弯一点、嘴角上扬、头微微一歪（睡着时没有）

    o[P.angleX] = clamp(this.head.x * g.headX + swayX + add('angleX'), -30, 30);
    o[P.angleY] = clamp(this.head.y * g.headY + swayY - slump * c.wake.headDown + fl * 2.6 + add('angleY') - fd * 1.2, -30, 30);
    o[P.angleZ] = clamp(-this.head.x * g.headRoll + swayZ + slump * c.wake.headRoll + add('angleZ') + fd * 2.4, -30, 30);
    o[P.bodyX] = clamp(this.body.x * g.bodyX + bodyX, -10, 10);
    o[P.bodyY] = clamp(this.body.y * g.bodyY + bodyY - slump * 3, -10, 10);
    o[P.bodyZ] = clamp(-this.body.x * g.bodyRoll + bodyZ, -10, 10);
    o[P.eyeBallX] = clamp(this.eye.x * g.eyeX, -1, 1);
    o[P.eyeBallY] = clamp(this.eye.y * g.eyeY - slump * c.wake.eyeDown + add('eyeBallY'), -1, 1);

    const open = this.blink.v * this.lids * (1 - 0.97 * dz);
    o[P.eyeLOpen] = clamp(open * mul('eyeL'), 0, 1);
    o[P.eyeROpen] = clamp(open * mul('eyeR'), 0, 1);
    // 两只眼睛各自睁开的程度，按「画面左、画面右」排（角色的左眼在画面右侧）：瞳孔里映出的光要跟着眼皮开合
    this.eyeOpen[0] = o[P.eyeROpen];
    this.eyeOpen[1] = o[P.eyeLOpen];
    o[P.eyeLSmile] = clamp(add('eyeLSmile') + fd * 0.3, 0, 1);
    o[P.eyeRSmile] = clamp(add('eyeRSmile') + fd * 0.3, 0, 1);
    o[P.browL] = clamp(add('browL') + fl * 0.32 + fd * 0.15, -1, 1);
    o[P.browR] = clamp(add('browR') + fl * 0.32 + fd * 0.15, -1, 1);
    o[P.mouthForm] = clamp(add('mouthForm') + fd * 0.6, -1, 1);
    o[P.mouthOpen] = 0;
    // 呼吸；屏息时停在「吸满」上，松开后自然接回原来的节奏
    this.bp += (dt * Math.PI * 2) / (c.idle.breathSeconds * (1 + 0.55 * dz)); // 睡着时呼吸慢一些
    const free = 0.5 + 0.5 * Math.sin(this.bp);
    this.breath = lerp(free, 0.9, clamp(this.hold));
    o[P.breath] = this.breath;
    return o;
  }
}
