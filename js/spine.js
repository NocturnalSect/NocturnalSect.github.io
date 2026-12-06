// 红线与入口：一根从屏幕顶端垂下的红线，入口是串在线上的菱形鳞片。
// 线是有重量的：光标划过会让它摆动；点击未开放的入口，线会颤一下并给出提示；已开放的入口则把线「拉紧」后跳转。
import { clamp, lerp } from './util.js';
import { pointer } from './pointer.js';

const N = 46;      // 线的节点数
const K = 24;      // 回复力
const C = 3.0;     // 阻尼
const KN = 240;    // 相邻节点的牵连（张力）
const MAX = 30;    // 最大摆幅（像素）

export class Spine {
  constructor({ list, svg, path, glow, gradient, items, text, toast, reduced }) {
    this.list = list;
    this.svg = svg;
    this.path = path;
    this.glow = glow;
    this.gradient = gradient;
    this.items = items;
    this.text = text;
    this.toast = toast;
    this.reduced = reduced;
    this.off = new Float32Array(N);
    this.vel = new Float32Array(N);
    this.ys = new Float32Array(N);
    this.H = 0;
    this.Hs = 0;
    this.x0 = 30; // 线在 SVG 里的横坐标
    this.reveal = 0;
    this.prevPx = 0;
    this.sayTimer = null;
    this.beads = [];
    this.build();
    this.layout();
  }

  build() {
    this.list.textContent = '';
    this.beads = this.items.map((it, i) => {
      const li = document.createElement('li');
      li.className = 'bead-item';
      li.style.setProperty('--y', String(it.y));
      const a = document.createElement('a');
      a.className = 'bead';
      a.href = it.href;
      a.dataset.id = it.id;
      a.dataset.state = it.open ? 'open' : 'closed';
      a.setAttribute('aria-label', `${it.zh} ${it.en}${it.open ? '' : `（${this.text.closed}）`}`);
      const el = (tag, cls, txt) => {
        const n = document.createElement(tag);
        n.className = cls;
        if (txt != null) n.textContent = txt;
        return n;
      };
      const gem = el('span', 'bead-gem');
      gem.setAttribute('aria-hidden', 'true');
      const idx = el('span', 'bead-idx', String(i + 1).padStart(2, '0'));
      idx.setAttribute('aria-hidden', 'true');
      const zh = el('span', 'bead-zh', it.zh);
      const en = el('span', 'bead-en', it.en);
      en.setAttribute('aria-hidden', 'true');
      const tag = el('span', 'bead-tag');
      tag.setAttribute('aria-hidden', 'true');
      tag.append(el('b', 'st', this.text.closed), el('span', 'say', it.say));
      a.append(gem, idx, zh, en, tag);
      li.append(a);
      this.list.append(li);
      a.addEventListener('click', (e) => this.activate(i, e));
      return { li, a, it, y: 0 };
    });
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (!this.enabled) return;
      const n = Number(e.key);
      if (n >= 1 && n <= this.beads.length) this.activate(n - 1, e);
    });
    // 从入口页按「后退」回来时，浏览器可能直接还原这一页（带着「正在离开」的暗红）：回来就该是亮的首页
    addEventListener('pageshow', (e) => {
      if (e.persisted) document.body.classList.remove('is-leaving');
    });
  }

  /** 视口尺寸变化时重新计算线的长度与各入口的位置 */
  layout() {
    const H = innerHeight;
    this.H = H;
    this.Hs = H * 0.94; // 线停在页脚的时钟处
    for (let i = 0; i < N; i++) this.ys[i] = (i / (N - 1)) * this.Hs;
    this.gradient.setAttribute('y2', String(this.Hs));
    for (const b of this.beads) b.y = b.it.y * H;
    this.setReveal(this.reveal);
  }

  get enabled() {
    return this.reveal > 0.98 && !document.body.classList.contains('is-leaving');
  }

  /** 出场时线从上往下「垂下来」，入口在线经过时依次出现 */
  setReveal(r) {
    this.reveal = clamp(r);
    const off = String(1 - this.reveal);
    this.path.setAttribute('stroke-dashoffset', off);
    this.glow.setAttribute('stroke-dashoffset', off);
    const reach = this.reveal * this.Hs;
    for (const b of this.beads) b.li.classList.toggle('is-in', reach >= b.y - 6);
  }

  sample(y) {
    const f = clamp(y / this.Hs) * (N - 1);
    const i = Math.min(N - 2, Math.floor(f));
    return lerp(this.off[i], this.off[i + 1], f - i);
  }

  pluck(y, strength) {
    for (let i = 1; i < N; i++) {
      const d = this.ys[i] - y;
      this.vel[i] += strength * Math.exp(-(d * d) / (2 * 70 * 70));
    }
  }

  update(dt) {
    if (innerHeight !== this.H) this.layout();
    const steps = 2;
    const h = Math.min(dt, 1 / 30) / steps;
    const rx = this.svg.getBoundingClientRect().left + this.x0;
    const px = pointer.x - rx;
    const live = pointer.seen && pointer.inside && !this.reduced;
    // 光标横穿这根线时，给附近一段线一个与速度成正比的冲量
    if (live && this.reveal > 0.5 && this.prevPx * px < 0 && Math.abs(px - this.prevPx) < 240) {
      const v = clamp(pointer.vx, -1600, 1600);
      for (let i = 1; i < N; i++) {
        const d = this.ys[i] - pointer.y;
        this.vel[i] += v * 0.06 * Math.exp(-(d * d) / (2 * 110 * 110));
      }
    }
    this.prevPx = px;
    for (let s = 0; s < steps; s++) {
      for (let i = 1; i < N; i++) {
        const x = this.off[i];
        const l = this.off[i - 1];
        const r = i < N - 1 ? this.off[i + 1] : x;
        const a = -K * x - C * this.vel[i] + KN * (l + r - 2 * x);
        this.vel[i] += a * h;
      }
      for (let i = 1; i < N; i++) {
        this.off[i] = clamp(this.off[i] + this.vel[i] * h, -MAX, MAX);
      }
    }
    // 画线
    let d = `M${this.x0 + this.off[0]} ${this.ys[0]}`;
    for (let i = 1; i < N; i++) d += ` L${(this.x0 + this.off[i]).toFixed(2)} ${this.ys[i].toFixed(1)}`;
    this.path.setAttribute('d', d);
    this.glow.setAttribute('d', d);
    // 入口跟着线摆
    for (const b of this.beads) b.li.style.transform = `translate3d(${this.sample(b.y).toFixed(2)}px,0,0)`;
  }

  /** 点击一个入口：开放 → 拉紧后跳转；未开放 → 线颤一下，给出提示（不跳 404） */
  activate(i, e) {
    const b = this.beads[i];
    if (!b) return;
    if (b.it.open) {
      if (e.type === 'click' && (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) return; // 让浏览器自己处理新标签页
      e.preventDefault();
      this.pluck(b.y, -420);
      document.body.classList.add('is-leaving');
      dispatchEvent(new Event('lamentlit:leave')); // 背景音乐先记下放到哪儿、淡出
      setTimeout(() => {
        location.href = b.it.href;
      }, 520);
      return;
    }
    e.preventDefault();
    this.pluck(b.y, 520);
    this.say(i);
  }

  say(i) {
    const b = this.beads[i];
    for (const o of this.beads) o.li.classList.remove('says');
    // 重新触发进入动画
    void b.li.offsetWidth;
    b.li.classList.add('says');
    this.toast.textContent = `${b.it.zh}：${this.text.closed}。${b.it.say}`;
    clearTimeout(this.sayTimer);
    this.sayTimer = setTimeout(() => b.li.classList.remove('says'), 3200);
  }
}
