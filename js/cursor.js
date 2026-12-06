// 光标与拖尾。
// 形状：一枚细长的菱形（她颈上、眉心的鳞片）；拖尾：一缕会拖尾、会断的红发（Verlet 链）。
// 移动时拖出红线与细小的鳞片碎光；停下来 0.3 秒内收回、散尽；经过脸时拖尾自动淡掉，不遮脸。
// 两张画布：fx（拖尾与碎光，屏幕混合模式，浅色的脸上几乎不留痕）、cur（光标本体，正常混合）。
import { TAU, clamp, lerp, damp } from './util.js';
import { pointer, onPointer } from './pointer.js';

const N = 30; // 拖尾节点数

export class Cursor {
  /**
   * @param fx  拖尾画布
   * @param cur 光标画布
   * @param hooks { face: () => {x,y,rx,ry}, head: (x,y) => boolean }
   */
  constructor(fx, cur, hooks, { trail = true } = {}) {
    this.fx = fx;
    this.cur = cur;
    this.fctx = fx.getContext('2d');
    this.cctx = cur.getContext('2d');
    this.hooks = hooks;
    this.trailOn = trail;
    this.dpr = 1;
    this.W = 0;
    this.H = 0;
    this.enabled = matchMedia('(pointer: fine)').matches;
    this.ring = { x: -100, y: -100 };
    this.chain = Array.from({ length: N }, () => ({ x: -100, y: -100 }));
    this.shards = [];
    this.ripples = [];
    this.energy = 0;  // 0..1，由移动速度决定，停下来后很快归零
    this.dim = 1;     // 经过脸时拖尾的衰减
    this.hoverT = 0;  // 悬停在可点击元素上的程度
    this.pressT = 0;
    this.dwell = 0;   // 在头部停留的时间
    this.travel = 0;
    this.spin = 0;
    this.t = 0;
    this.primed = false;
    if (this.enabled) {
      document.documentElement.classList.add('has-cursor');
      onPointer('down', () => {
        this.ripples.push({ age: 0 });
      });
    }
  }

  resize(W, H, dpr) {
    this.W = W;
    this.H = H;
    this.dpr = Math.min(dpr, 2);
    for (const c of [this.fx, this.cur]) {
      c.width = Math.round(W * this.dpr);
      c.height = Math.round(H * this.dpr);
    }
  }

  update(dt) {
    if (!this.enabled) return;
    this.t += dt;
    const p = pointer;
    if (!p.seen) return;
    if (!this.primed) {
      // 第一次出现：节点全部落在光标上，避免从屏幕角落飞过来
      this.ring.x = p.x;
      this.ring.y = p.y;
      for (const n of this.chain) {
        n.x = p.x;
        n.y = p.y;
      }
      this.primed = true;
    }
    this.ring.x = damp(this.ring.x, p.x, 20, dt);
    this.ring.y = damp(this.ring.y, p.y, 20, dt);
    this.hoverT = damp(this.hoverT, p.hover ? 1 : 0, 14, dt);
    this.pressT = damp(this.pressT, p.down ? 1 : 0, 22, dt);

    // 能量：移动速度 → 0..1；快速上升、很快回落
    const target = clamp((p.speed - 40) / 520);
    this.energy = damp(this.energy, target, target > this.energy ? 14 : 9, dt);

    // 发链：头钉在光标上，后面的节点依次追赶（越靠后越慢 → 拖出一条尾巴）
    const head = this.chain[0];
    head.x = p.x;
    head.y = p.y;
    for (let i = 1; i < N; i++) {
      const lam = lerp(34, 13, i / N);
      const a = this.chain[i - 1];
      const b = this.chain[i];
      b.x = damp(b.x, a.x, lam, dt);
      b.y = damp(b.y, a.y, lam, dt);
    }

    // 经过脸部：拖尾淡到 30%，且不再产生碎光
    const f = this.hooks.face();
    const fx = (p.x - f.x) / (f.rx * 1.15);
    const fy = (p.y - f.y) / (f.ry * 1.1);
    const onFace = fx * fx + fy * fy < 1;
    this.dim = damp(this.dim, onFace ? 0.28 : 1, 9, dt);

    // 在头部停留：给一个很轻的提示（光标环呼吸一次），暗示这里可以点
    const onHead = this.hooks.head(p.x, p.y);
    this.dwell = onHead && p.speed < 60 ? this.dwell + dt : 0;

    // 碎光：沿路径每隔一段距离洒一枚
    this.travel += p.speed * dt;
    if (this.trailOn && !onFace && this.energy > 0.2 && this.travel > 22) {
      this.travel = 0;
      if (this.shards.length < 60) {
        const dot = Math.random() < 0.4; // 一部分是细小的光点，一部分是鳞片
        const sz = dot ? lerp(1.2, 2.2, Math.random()) : lerp(4, 10, Math.random());
        this.shards.push({
          x: p.x + (Math.random() - 0.5) * 8,
          y: p.y + (Math.random() - 0.5) * 8,
          vx: (Math.random() - 0.5) * 70 + p.vx * 0.05,
          vy: (Math.random() - 0.5) * 70 + p.vy * 0.05 + 10,
          rot: Math.random() * TAU,
          spin: (Math.random() - 0.5) * 7,
          age: 0,
          life: lerp(0.55, 1.1, Math.random()),
          w: dot ? sz : sz * 0.42,
          h: sz,
          dot,
          violet: Math.random() < 0.38,
        });
      }
    }
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.age += dt;
      if (s.age >= s.life) {
        this.shards.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= 1 - 2.2 * dt;
      s.vy *= 1 - 2.2 * dt;
      s.rot += s.spin * dt;
    }
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      this.ripples[i].age += dt;
      if (this.ripples[i].age > 0.55) this.ripples.splice(i, 1);
    }
    this.spin += dt * (0.5 + this.hoverT * 1.4);
  }

  draw() {
    if (!this.enabled) return;
    const { fctx: f, cctx: c, dpr, W, H } = this;
    f.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    f.clearRect(0, 0, W, H);
    c.clearRect(0, 0, W, H);
    const p = pointer;
    if (!p.seen || !this.primed) return;
    const visible = p.inside;
    if (!visible) return;

    // ── 拖尾：一缕红发 ──
    if (this.trailOn && this.energy > 0.015) {
      const e = this.energy * this.dim;
      f.lineCap = 'round';
      f.lineJoin = 'round';
      // 三层：宽而淡的辉光 → 红色的发丝 → 窄而亮的芯
      for (let pass = 0; pass < 3; pass++) {
        for (let i = N - 1; i >= 1; i--) {
          const a = this.chain[i - 1];
          const b = this.chain[i];
          const k = i / N;
          const base = lerp(3.4, 0.3, k) * (0.55 + 0.45 * this.energy);
          let w;
          let al;
          let r;
          let g;
          let bl;
          if (pass === 0) {
            w = base * 4.6;
            al = Math.pow(1 - k, 1.25) * e * 0.2;
          } else if (pass === 1) {
            w = base;
            al = Math.pow(1 - k, 1.25) * e;
          } else {
            w = base * 0.42;
            al = Math.pow(1 - k, 1.7) * e * 0.95;
          }
          if (pass === 2) {
            r = 255;
            g = 236;
            bl = 242;
          } else {
            r = Math.round(lerp(255, 143, k));
            g = Math.round(lerp(92, 123, k));
            bl = Math.round(lerp(126, 224, k));
          }
          f.strokeStyle = `rgba(${r},${g},${bl},${al})`;
          f.lineWidth = w;
          f.beginPath();
          f.moveTo(a.x, a.y);
          f.lineTo(b.x, b.y);
          f.stroke();
        }
      }
    }

    // ── 碎光：细小的鳞片 ──
    for (const s of this.shards) {
      const k = s.age / s.life;
      const al = (1 - k) * (1 - k) * 0.95 * this.dim;
      f.save();
      f.translate(s.x, s.y);
      f.rotate(s.rot);
      f.globalAlpha = al;
      f.fillStyle = s.violet ? 'rgb(172,150,255)' : 'rgb(255,98,132)';
      const sc = 1 - k * 0.5;
      f.beginPath();
      if (s.dot) {
        f.arc(0, 0, s.h * sc, 0, TAU);
      } else {
        f.moveTo(0, -s.h * sc);
        f.lineTo(s.w * sc, 0);
        f.lineTo(0, s.h * sc);
        f.lineTo(-s.w * sc, 0);
        f.closePath();
      }
      f.fill();
      f.restore();
    }
    f.globalAlpha = 1;

    // ── 光标环 ──
    const rx = this.ring.x;
    const ry = this.ring.y;
    const breathe = this.dwell > 1.1 ? 1 + 0.16 * Math.sin((this.dwell - 1.1) * 3.4) * Math.min(1, (this.dwell - 1.1) * 1.5) : 1;
    // 圆环（平时）
    const circleA = (1 - this.hoverT) * 0.42;
    if (circleA > 0.01) {
      c.strokeStyle = `rgba(255,112,142,${circleA})`;
      c.lineWidth = 1;
      c.beginPath();
      c.arc(rx, ry, (13 - this.pressT * 3) * breathe, 0, TAU);
      c.stroke();
    }
    // 菱形框（悬停在入口上时）
    if (this.hoverT > 0.01) {
      const R = lerp(14, 21, this.hoverT) - this.pressT * 4;
      c.save();
      c.translate(rx, ry);
      c.rotate(this.spin);
      c.strokeStyle = `rgba(255,102,136,${0.85 * this.hoverT})`;
      c.lineWidth = 1.2;
      c.shadowColor = 'rgba(255,40,92,0.8)';
      c.shadowBlur = 10 * this.hoverT;
      c.beginPath();
      c.moveTo(0, -R);
      c.lineTo(R, 0);
      c.lineTo(0, R);
      c.lineTo(-R, 0);
      c.closePath();
      c.stroke();
      c.restore();
    }
    // 点击涟漪
    for (const r of this.ripples) {
      const k = r.age / 0.55;
      c.strokeStyle = `rgba(255,98,132,${(1 - k) * 0.7})`;
      c.lineWidth = 1.2;
      c.beginPath();
      c.arc(p.x, p.y, 8 + k * 34, 0, TAU);
      c.stroke();
    }
    // 菱形本体：平时是细长的鳞片，悬停时转 90° 变宽
    const hw = lerp(3.6, 6.2, this.hoverT) * (1 - this.pressT * 0.25);
    const hh = lerp(7.6, 6.2, this.hoverT) * (1 - this.pressT * 0.25);
    c.save();
    c.translate(p.x, p.y);
    c.beginPath();
    c.moveTo(0, -hh);
    c.lineTo(hw, 0);
    c.lineTo(0, hh);
    c.lineTo(-hw, 0);
    c.closePath();
    c.lineWidth = 3;
    c.strokeStyle = 'rgba(10,4,16,0.55)'; // 深色外描边：在浅色的脸上也读得出来
    c.stroke();
    c.fillStyle = '#f7e9e6';
    c.fill();
    c.lineWidth = 1;
    c.strokeStyle = '#e0214b';
    c.stroke();
    c.restore();
  }
}
