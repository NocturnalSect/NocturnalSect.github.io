// 子页面（留影、关于……）共用的外框（v9.2）。每个子页面的脚本先调用 setupPage('页面 id')：
//   · 左边一根红线：最上面是回首页的「Hypnagos / 凄煌的浅眠屿」，下面串着各个入口（和首页同样的位置，读的是 config.js 的 nav）
//   · 夜空：星星（会眨眼，偶尔一颗流星）、几根垂丝、颗粒——和首页是同一片夜
//   · 左下角艾欧泽亚时间、右下角背景音乐「夜曲」、首页那枚鳞片光标
//   · 点站内的链接：画面沉入暗红、音乐淡出，再跳过去
import { CONFIG } from './config.js';
import { $, clamp, prefersReducedMotion } from './util.js';
import { bindPointer, stepPointer } from './pointer.js';
import { Cursor } from './cursor.js';
import { Clock } from './eorzea.js';
import { Bgm } from './bgm.js';

export const ROOT = new URL('../', import.meta.url); // 站点根目录
export const reduced = prefersReducedMotion();

/** 小工具：建一个元素，带 class 和文字 */
export function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

export function setupPage(page) {
  const nav = CONFIG.nav.find((n) => n.id === page);
  buildRail(page);
  makeThreads();
  makeGrain();
  const stars = new Stars($('#stars'));
  new Clock($('#clock'));
  const bgm = new Bgm($('#dock'), { album: CONFIG.profile.documentTitle });
  bindPointer();
  const cursor = new Cursor(
    $('#fx'),
    $('#cur'),
    { face: () => ({ x: -9999, y: -9999, rx: 1, ry: 1 }), head: () => false },
    { trail: !reduced },
  );
  const resize = () => {
    const dpr = devicePixelRatio || 1;
    cursor.resize(innerWidth, innerHeight, dpr);
    stars.resize(innerWidth, innerHeight, dpr);
  };
  addEventListener('resize', resize);
  resize();
  let last = performance.now();
  const loop = (now) => {
    requestAnimationFrame(loop);
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    stepPointer(dt);
    stars.draw(dt);
    cursor.update(dt);
    cursor.draw();
  };
  requestAnimationFrame(loop);
  // 站内链接：先沉入暗红、音乐淡出，再跳
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (a.target && a.target !== '_self') return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || url.href === location.href) return;
    if (url.pathname === location.pathname && url.search === location.search) return; // 同一页里的跳转（手记的 #/…）：交给页面自己
    e.preventDefault();
    leave(url.href);
  });
  // 按「后退」从别的页面回来：把离开时盖上的暗幕揭掉
  addEventListener('pageshow', (e) => {
    if (e.persisted) document.body.classList.remove('is-leaving');
  });
  return { nav, bgm, cfg: CONFIG };
}

export function leave(href) {
  document.body.classList.add('is-leaving');
  dispatchEvent(new Event('lamentlit:leave'));
  setTimeout(() => {
    location.href = href;
  }, reduced ? 0 : 460);
}

/** 页首：小标、标题（中文 + 英文斜体）、饰线、一句话 */
export function fillHead({ kicker, zh, en, lead }) {
  $('#phKicker').textContent = kicker || '';
  $('#phZh').textContent = zh || '';
  $('#phEn').textContent = en || '';
  $('#phLead').textContent = lead || '';
}

/* ── 左边的红线与入口 ─────────────────────────────────── */
function buildRail(page) {
  const rail = $('#rail');
  const home = el('a', 'rail-home');
  home.href = ROOT.href;
  home.setAttribute('aria-label', `回到首页：${CONFIG.profile.title.join('')}`);
  home.setAttribute('data-hover', '');
  home.append(el('span', 'rh-script', CONFIG.profile.script || 'Hypnagos'), el('span', 'rh-zh', CONFIG.profile.title.join('')));
  const ol = el('ol', 'rail-beads');
  let sayTimer = 0;
  CONFIG.nav.forEach((it, i) => {
    const li = el('li');
    const a = el('a', 'rail-bead');
    a.href = new URL(it.href, ROOT).href;
    a.style.setProperty('--y', String(it.y));
    const here = it.id === page;
    a.dataset.state = here ? 'here' : it.open ? 'open' : 'closed';
    if (here) a.setAttribute('aria-current', 'page');
    a.setAttribute('aria-label', `${it.zh} ${it.en}${here ? '（当前页面）' : it.open ? '' : `（${CONFIG.navText.closed}）`}`);
    a.append(el('i', 'rb-gem'), el('span', 'rb-idx', String(i + 1).padStart(2, '0')), el('span', 'rb-zh', it.zh), el('span', 'rb-en', it.en));
    if (!it.open && !here) {
      const tag = el('span', 'rb-tag');
      tag.append(el('b', 'st', CONFIG.navText.closed), el('span', 'say', it.say));
      a.append(tag);
      a.addEventListener('click', (e) => {
        e.preventDefault();
        for (const o of ol.querySelectorAll('.says')) o.classList.remove('says');
        a.classList.add('says');
        clearTimeout(sayTimer);
        sayTimer = setTimeout(() => a.classList.remove('says'), 3200);
      });
    }
    if (here) a.addEventListener('click', (e) => e.preventDefault());
    li.append(a);
    ol.append(li);
  });
  rail.append(home, ol);
  // 数字键 1–4 直达（和首页一样）
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '')) return;
    if (document.querySelector('.lb.is-open')) return;
    const n = Number(e.key);
    const a = ol.querySelectorAll('.rail-bead')[n - 1];
    if (a) a.click();
  });
}

/* ── 垂丝：屏幕右边挂下来几根，末端是菱形、星星、月牙 ───── */
function makeThreads() {
  const box = $('.threads');
  if (!box) return;
  const spec = [
    // [左边的位置（占宽度）, 长度（占高度）, 挂饰, 透明度]
    [0.6, 0.13, '', 0.5],
    [0.665, 0.27, 'star', 0.75],
    [0.72, 0.08, '', 0.45],
    [0.775, 0.36, '', 0.8],
    [0.83, 0.2, 'moon', 0.7],
    [0.885, 0.3, 'star', 0.65],
    [0.94, 0.15, '', 0.55],
  ];
  spec.forEach(([x, len, kind, o], i) => {
    const t = el('i', `thread ${kind}`.trim());
    t.style.setProperty('--x', `${(x * 100).toFixed(1)}%`);
    t.style.setProperty('--len', `${(len * 100).toFixed(1)}vh`);
    t.style.setProperty('--o', String(o));
    t.style.setProperty('--dur', `${(7 + ((i * 2.3) % 5)).toFixed(1)}s`);
    t.style.setProperty('--delay', `${(-i * 1.7).toFixed(1)}s`);
    box.append(t);
  });
}

function makeGrain() {
  const g = $('#grain');
  if (!g) return;
  const c = document.createElement('canvas');
  c.width = c.height = 180;
  const x = c.getContext('2d');
  const img = x.createImageData(180, 180);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() * 255;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  g.style.backgroundImage = `url(${c.toDataURL('image/png')})`;
}

/* ── 星星：慢慢眨眼，偶尔划过一颗流星 ───────────────────── */
class Stars {
  constructor(canvas) {
    this.c = canvas;
    this.x = canvas.getContext('2d');
    this.t = 0;
    this.list = [];
    this.shoot = null;
    this.nextShoot = 6 + Math.random() * 8;
  }

  resize(W, H, dpr) {
    this.W = W;
    this.H = H;
    this.dpr = Math.min(dpr, 2);
    this.c.width = Math.round(W * this.dpr);
    this.c.height = Math.round(H * this.dpr);
    // 星星的密度跟着面积走；上半部多一些
    const n = Math.round((W * H) / 9000);
    this.list = Array.from({ length: n }, () => {
      const y = Math.pow(Math.random(), 1.5);
      return {
        x: Math.random(),
        y,
        r: Math.random() < 0.06 ? 1.3 + Math.random() * 0.6 : 0.4 + Math.random() * 0.7,
        a: 0.25 + Math.random() * 0.6,
        w: 0.4 + Math.random() * 1.6, // 眨眼的快慢
        p: Math.random() * Math.PI * 2,
        hue: Math.random() < 0.15 ? 'rose' : Math.random() < 0.3 ? 'violet' : 'white',
      };
    });
    if (reduced) this.draw(0);
  }

  draw(dt) {
    const { x, W, H, dpr } = this;
    if (!W) return;
    this.t += dt;
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, W, H);
    for (const s of this.list) {
      const tw = reduced ? 1 : 0.55 + 0.45 * Math.sin(this.t * s.w + s.p);
      const a = s.a * tw * (1 - s.y * 0.55);
      x.fillStyle = s.hue === 'rose' ? `rgba(255,190,210,${a})` : s.hue === 'violet' ? `rgba(206,190,255,${a})` : `rgba(246,240,255,${a})`;
      x.beginPath();
      x.arc(s.x * W, s.y * H, s.r, 0, Math.PI * 2);
      x.fill();
      if (s.r > 1.2) {
        // 亮一点的星：一个小小的十字光芒
        x.fillRect(s.x * W - s.r * 3, s.y * H - 0.3, s.r * 6, 0.6);
        x.fillRect(s.x * W - 0.3, s.y * H - s.r * 3, 0.6, s.r * 6);
      }
    }
    if (reduced) return;
    // 流星：从右上往左下划过，拖着一道渐隐的尾巴
    this.nextShoot -= dt;
    if (!this.shoot && this.nextShoot <= 0) {
      this.shoot = { x: (0.45 + Math.random() * 0.5) * W, y: Math.random() * H * 0.3, t: 0, T: 0.9 + Math.random() * 0.5, len: 120 + Math.random() * 120 };
      this.nextShoot = 9 + Math.random() * 14;
    }
    const s = this.shoot;
    if (s) {
      s.t += dt;
      const k = s.t / s.T;
      if (k >= 1) this.shoot = null;
      else {
        const dx = -0.86;
        const dy = 0.5;
        const hx = s.x + dx * k * s.len * 2.4;
        const hy = s.y + dy * k * s.len * 2.4;
        const fade = Math.sin(Math.PI * k);
        const g = x.createLinearGradient(hx, hy, hx - dx * s.len, hy - dy * s.len);
        g.addColorStop(0, `rgba(255,236,244,${0.85 * fade})`);
        g.addColorStop(1, 'rgba(255,150,190,0)');
        x.strokeStyle = g;
        x.lineWidth = 1.1;
        x.beginPath();
        x.moveTo(hx, hy);
        x.lineTo(hx - dx * s.len, hy - dy * s.len);
        x.stroke();
      }
    }
  }
}
