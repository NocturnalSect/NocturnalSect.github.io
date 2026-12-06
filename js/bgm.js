// 背景音乐播放器（v9.2）：首页与子页面右下角的「夜曲」。曲目登记在 assets/music/playlist.js（那里有说明）。
//
// · 换页时浏览器会把声音停掉：新页面打开后从同一首、同一个位置接着放，声音慢慢淡入（位置记在浏览器里）。
// · 浏览器不允许网页一打开就出声：被拦下时，等访客第一次点击或按键再开始。
// · 访客按了暂停，就记住「想要安静」，之后换页、再来都不会自己响，直到他再按播放。
// · 离开页面前淡出（'lamentlit:leave' 事件，由首页的红线、子页面的链接发出）；首页熄灯时压低一些（dim）。
import { PLAYLIST } from '../assets/music/playlist.js';

const KEY = 'lamentlit:bgm';
const DIR = new URL('../assets/music/', import.meta.url);
const MODES = ['list', 'one', 'shuffle'];
const MODE_TEXT = { list: '列表循环', one: '单曲循环', shuffle: '随机播放' };
const clamp01 = (v) => Math.min(1, Math.max(0, Number(v) || 0));
const fmt = (s) => {
  if (!Number.isFinite(s) || s < 0) return '--:--';
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
};
function readState() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch {
    return {};
  }
}

const ICON = {
  play: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.2 3.1 12.8 8l-7.6 4.9Z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.6 3.3h2.2v9.4H4.6zM9.2 3.3h2.2v9.4H9.2z" fill="currentColor"/></svg>',
  prev: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.8 3.4h1.5v9.2H3.8zM12.6 3.4 6.2 8l6.4 4.6Z" fill="currentColor"/></svg>',
  next: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10.7 3.4h1.5v9.2h-1.5zM3.4 3.4 9.8 8l-6.4 4.6Z" fill="currentColor"/></svg>',
  list: '<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round"><path d="M2.8 7.4V6.2a2 2 0 0 1 2-2h7.6"/><path d="M10.6 2.3l1.9 1.9-1.9 1.9"/><path d="M13.2 8.6v1.2a2 2 0 0 1-2 2H3.6"/><path d="M5.4 13.7l-1.9-1.9 1.9-1.9"/></svg>',
  one: '<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round"><path d="M2.8 7.4V6.2a2 2 0 0 1 2-2h7.6"/><path d="M10.6 2.3l1.9 1.9-1.9 1.9"/><path d="M13.2 8.6v1.2a2 2 0 0 1-2 2H3.6"/><path d="M5.4 13.7l-1.9-1.9 1.9-1.9"/><path d="M7.3 7.1 8.4 6.5v3.4"/></svg>',
  shuffle: '<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round"><path d="M2.4 4.6h2.1c1.5 0 2.3.7 3.1 2l1.2 1.9c.8 1.3 1.6 2 3.1 2h1.5"/><path d="M2.4 11.4h2.1c.9 0 1.6-.3 2.2-.8"/><path d="M9.4 5.4c.6-.5 1.3-.8 2.2-.8h1.9"/><path d="M12.1 2.9l1.7 1.7-1.7 1.7"/><path d="M12.1 8.8l1.7 1.7-1.7 1.7"/></svg>',
  vol: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.4 6.1h2.5L8.4 3.2v9.6L4.9 9.9H2.4Z" fill="currentColor"/><path d="M10.5 5.7a3.3 3.3 0 0 1 0 4.6M12.3 3.9a5.8 5.8 0 0 1 0 8.2" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/></svg>',
  close: '<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>',
};

export class Bgm {
  /**
   * @param mount 放播放器的元素（首页右下角的 .dock、子页面页脚的 .dock）
   * @param opts.album 系统媒体面板上显示的「专辑」名
   */
  constructor(mount, { album = '' } = {}) {
    this.album = album;
    this.tracks = (PLAYLIST.tracks || [])
      .filter((t) => t && typeof t.src === 'string' && t.src.trim())
      .map((t) => {
        const src = t.src.trim();
        let url = '';
        try {
          url = new URL(src, DIR).href;
        } catch {
          /* 写错的地址：当成放不了 */
        }
        let file = src.split(/[\\/]/).pop() || src;
        try {
          file = decodeURIComponent(file);
        } catch {
          /* 保持原样 */
        }
        return { src, url, title: String(t.title || file.replace(/\.[a-z0-9]+$/i, '')), artist: String(t.artist || ''), bad: !url };
      });
    const saved = readState();
    this.vol = saved.vol != null ? clamp01(saved.vol) : clamp01(PLAYLIST.volume ?? 0.45);
    this.mode = MODES.includes(saved.mode) ? saved.mode : MODES.includes(PLAYLIST.mode) ? PLAYLIST.mode : 'list';
    this.on = typeof saved.on === 'boolean' ? saved.on : null; // true 想听 / false 想要安静 / null 还没表过态
    this.i = 0;
    this.resumeAt = 0;
    this.restore(saved);
    this.want = false; // 此刻是不是「应该在响」
    this.blocked = false; // 想响，但浏览器拦下了：等访客点一下
    this.dimK = 1; // 熄灯时压低
    this.fadeK = 0; // 淡入淡出
    this.timers = {};
    this.loadedUrl = '';
    this.lastSave = 0;
    this.seeking = false;
    this.armed = null;
    this.audio = new Audio();
    this.audio.preload = 'metadata';
    this.build(mount);
    this.bindAudio();
    this.bindPage();
    this.start();
  }

  /** 从记下的状态里找回上次那一首、放到哪儿了（曲目单改过顺序也认得出来） */
  restore(saved) {
    if (!this.tracks.length) return;
    let i = this.tracks.findIndex((t) => t.src === saved.src);
    if (i < 0) i = 0;
    this.i = i;
    const fresh = Date.now() - (Number(saved.at) || 0) < 12 * 3600 * 1000;
    this.resumeAt = saved.src === this.tracks[i].src && fresh ? Math.max(0, Number(saved.t) || 0) : 0;
  }

  /* ── 界面 ─────────────────────────────────────────────── */
  build(mount) {
    const root = document.createElement('div');
    root.className = 'bgm';
    root.innerHTML = `
      <button type="button" class="bgm-toggle" data-hover>
        <span class="bgm-bars" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
      </button>
      <button type="button" class="bgm-label" data-hover aria-haspopup="dialog" aria-expanded="false">
        <span class="bgm-name"></span>
      </button>
      <div class="bgm-panel" role="dialog" aria-label="背景音乐" hidden>
        <div class="bgm-head">
          <span class="bgm-kicker">NOCTURNE<i aria-hidden="true"></i>夜曲</span>
          <button type="button" class="bgm-x" data-hover aria-label="收起">${ICON.close}</button>
        </div>
        <div class="bgm-now">
          <p class="bgm-title"></p>
          <p class="bgm-artist"></p>
        </div>
        <div class="bgm-seek">
          <span class="bgm-t0">0:00</span>
          <input class="bgm-range bgm-pos" type="range" min="0" max="1000" step="1" value="0" aria-label="播放进度">
          <span class="bgm-t1">--:--</span>
        </div>
        <div class="bgm-ctrl">
          <button type="button" class="bgm-btn bgm-mode" data-hover></button>
          <button type="button" class="bgm-btn bgm-prev" data-hover aria-label="上一首">${ICON.prev}</button>
          <button type="button" class="bgm-btn bgm-play" data-hover></button>
          <button type="button" class="bgm-btn bgm-next" data-hover aria-label="下一首">${ICON.next}</button>
          <label class="bgm-vol" data-hover title="音量">${ICON.vol}<input class="bgm-range bgm-volr" type="range" min="0" max="100" step="1" aria-label="音量"></label>
        </div>
        <ol class="bgm-list"></ol>
        <p class="bgm-empty">还没有放上曲子。</p>
      </div>`;
    const q = (s) => root.querySelector(s);
    this.el = {
      root,
      toggle: q('.bgm-toggle'),
      label: q('.bgm-label'),
      name: q('.bgm-name'),
      panel: q('.bgm-panel'),
      title: q('.bgm-title'),
      artist: q('.bgm-artist'),
      t0: q('.bgm-t0'),
      t1: q('.bgm-t1'),
      pos: q('.bgm-pos'),
      mode: q('.bgm-mode'),
      prev: q('.bgm-prev'),
      play: q('.bgm-play'),
      next: q('.bgm-next'),
      volr: q('.bgm-volr'),
      list: q('.bgm-list'),
      close: q('.bgm-x'),
    };
    const E = this.el;
    E.toggle.addEventListener('click', () => this.toggle());
    E.label.addEventListener('click', () => this.setOpen(E.panel.hidden));
    E.close.addEventListener('click', () => this.setOpen(false, true));
    E.play.addEventListener('click', () => this.toggle());
    E.prev.addEventListener('click', () => this.step(-1));
    E.next.addEventListener('click', () => this.step(1));
    E.mode.addEventListener('click', () => this.cycleMode());
    E.volr.addEventListener('input', () => {
      this.vol = clamp01(E.volr.value / 100);
      this.applyVol();
      this.renderVol();
      this.save();
    });
    E.pos.addEventListener('input', () => {
      this.seeking = true;
      E.t0.textContent = fmt((E.pos.value / 1000) * (this.audio.duration || 0));
      this.renderSeek();
    });
    E.pos.addEventListener('change', () => {
      const d = this.audio.duration;
      if (Number.isFinite(d) && d > 0) {
        try {
          this.audio.currentTime = (E.pos.value / 1000) * d;
        } catch {
          /* 还不能跳 */
        }
      }
      this.seeking = false;
      this.save();
    });
    E.list.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('.bgm-item');
      if (b) this.go(Number(b.dataset.i), { play: true });
    });
    mount.prepend(root);
    this.render();
  }

  setOpen(open, focusBack = false) {
    const E = this.el;
    if (open === !E.panel.hidden) return;
    E.panel.hidden = !open;
    E.label.setAttribute('aria-expanded', String(open));
    E.root.classList.toggle('is-open', open);
    if (open && this.tracks.length) this.ensureSrc(); // 要显示时长
    this.render();
    if (!open && focusBack) E.label.focus();
  }

  state() {
    if (!this.tracks.length) return 'empty';
    if (this.tracks.every((t) => t.bad)) return 'error';
    if (this.want && !this.audio.paused) return 'playing';
    if (this.blocked) return 'blocked';
    return 'paused';
  }

  render() {
    const E = this.el;
    const st = this.state();
    const t = this.tracks[this.i];
    E.root.dataset.state = st;
    E.root.dataset.mode = this.mode;
    const playing = st === 'playing';
    const say = st === 'empty' ? '背景音乐：还没有曲子' : playing ? '暂停背景音乐' : '播放背景音乐';
    E.toggle.setAttribute('aria-label', say);
    E.toggle.title = st === 'blocked' ? '点一下继续播放' : say;
    E.toggle.setAttribute('aria-pressed', String(playing));
    E.name.textContent = t ? t.title : '夜曲';
    E.label.title = t ? (t.artist ? `${t.title} · ${t.artist}` : t.title) : '背景音乐';
    E.title.textContent = st === 'error' ? '曲子没能载入' : t ? t.title : '夜曲';
    E.artist.textContent = st === 'error' ? '检查一下 assets/music 里的文件名' : t ? t.artist : '';
    E.artist.hidden = !E.artist.textContent;
    E.play.innerHTML = playing ? ICON.pause : ICON.play;
    E.play.setAttribute('aria-label', playing ? '暂停' : '播放');
    E.mode.innerHTML = ICON[this.mode];
    E.mode.setAttribute('aria-label', `播放顺序：${MODE_TEXT[this.mode]}`);
    E.mode.title = MODE_TEXT[this.mode];
    for (const b of [E.prev, E.next, E.play, E.mode, E.pos]) b.disabled = st === 'empty' || st === 'error';
    this.renderVol();
    this.renderList();
    this.renderTime();
  }

  renderVol() {
    const E = this.el;
    E.volr.value = String(Math.round(this.vol * 100));
    E.volr.style.setProperty('--v', this.vol.toFixed(3));
  }

  renderSeek() {
    this.el.pos.style.setProperty('--v', (this.el.pos.value / 1000).toFixed(4));
  }

  renderTime() {
    const E = this.el;
    if (E.panel.hidden || this.seeking) return;
    const t = this.tracks[this.i];
    const here = t && this.loadedUrl === t.url;
    const cur = here ? this.audio.currentTime : this.resumeAt;
    const d = here ? this.audio.duration : NaN;
    E.t0.textContent = fmt(cur || 0);
    E.t1.textContent = fmt(d);
    E.pos.value = String(Number.isFinite(d) && d > 0 ? Math.round((cur / d) * 1000) : 0);
    this.renderSeek();
  }

  renderList() {
    const ol = this.el.list;
    if (ol.children.length !== this.tracks.length) {
      ol.textContent = '';
      this.tracks.forEach((t, i) => {
        const li = document.createElement('li');
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'bgm-item';
        b.dataset.i = String(i);
        b.setAttribute('data-hover', '');
        const no = document.createElement('span');
        no.className = 'bgm-no';
        no.textContent = String(i + 1).padStart(2, '0');
        const ti = document.createElement('span');
        ti.className = 'bgm-it';
        ti.textContent = t.title;
        const ar = document.createElement('span');
        ar.className = 'bgm-ia';
        ar.textContent = t.artist;
        b.append(no, ti, ar);
        li.append(b);
        ol.append(li);
      });
    }
    [...ol.querySelectorAll('.bgm-item')].forEach((b, i) => {
      const cur = i === this.i;
      b.classList.toggle('is-cur', cur);
      b.classList.toggle('is-bad', this.tracks[i].bad);
      if (cur) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    });
  }

  /* ── 播放 ─────────────────────────────────────────────── */
  start() {
    if (!this.tracks.length) return;
    if (this.on === true) {
      this.play({ fade: 1600 }); // 上一页还在响：接着放
    } else if (this.on === null && PLAYLIST.autoplay) {
      this.want = true; // 第一次来：等访客第一次点击或按键
      this.arm();
    }
  }

  toggle() {
    if (!this.tracks.length) {
      this.setOpen(true);
      return;
    }
    if (this.state() === 'playing') {
      this.on = false;
      this.pause();
    } else {
      this.on = true;
      this.play({ fade: 700 });
    }
    this.save();
  }

  ensureSrc() {
    const t = this.tracks[this.i];
    if (!t || !t.url || this.loadedUrl === t.url) return;
    const url = t.url;
    this.loadedUrl = url;
    this.audio.loop = this.mode === 'one';
    this.audio.src = url;
    const at = this.resumeAt;
    this.resumeAt = 0;
    if (at > 0) {
      const seek = () => {
        if (this.loadedUrl !== url) return;
        const d = this.audio.duration;
        if (Number.isFinite(d) && at < d - 1.5) {
          try {
            this.audio.currentTime = at;
          } catch {
            /* 不能跳就从头放 */
          }
        }
      };
      this.audio.addEventListener('loadedmetadata', seek, { once: true });
    }
  }

  async play({ fade = 900 } = {}) {
    let t = this.tracks[this.i];
    if (!t) return false;
    if (t.bad) {
      const j = this.pick(1);
      if (j < 0) return false;
      this.i = j;
      t = this.tracks[j];
    }
    this.want = true;
    this.ensureSrc();
    if (this.audio.paused) {
      clearInterval(this.timers.fadeK); // 上一次的淡出还没走完：不要了，从静音开始淡入
      this.fadeK = 0;
      this.applyVol();
    }
    try {
      await this.audio.play();
    } catch (e) {
      if (e && e.name === 'NotAllowedError' && this.want) {
        this.blocked = true;
        this.arm();
      }
      this.render();
      return false;
    }
    if (!this.want) return false; // 等待期间被暂停了
    this.blocked = false;
    this.disarm();
    this.on = true;
    this.fadeTo(1, fade);
    this.mediaSession();
    this.save();
    this.render();
    return true;
  }

  pause({ fade = 420 } = {}) {
    this.want = false;
    this.blocked = false;
    this.disarm();
    this.fadeTo(0, fade, () => {
      if (!this.want) this.audio.pause();
      this.save();
      this.render();
    });
    this.render();
  }

  /** 换到第 i 首；play：换完就放（否则保持原来在放 / 没在放） */
  go(i, { play = false } = {}) {
    if (!this.tracks[i]) return;
    const keep = this.want;
    if (i !== this.i || this.tracks[i].bad) {
      this.i = i;
      this.resumeAt = 0;
      this.loadedUrl = ''; // 下次 ensureSrc 换成这一首
      this.tracks[i].bad = false; // 点名要这一首：再试一次
    }
    if (play || keep) {
      this.on = true;
      this.play({ fade: 500 });
    } else {
      this.render();
    }
    this.save();
  }

  step(dir) {
    if (!this.tracks.length) return;
    if (dir < 0 && this.loadedUrl && this.audio.currentTime > 3) {
      this.audio.currentTime = 0; // 放了一会儿再按「上一首」：先回到这一首的开头
      return;
    }
    const j = this.pick(dir);
    if (j >= 0) this.go(j);
  }

  /** 下一首放哪一首（跳过放不了的）；没有可放的返回 -1 */
  pick(dir) {
    const n = this.tracks.length;
    if (this.mode === 'shuffle' && n > 1) {
      const pool = this.tracks.map((_, i) => i).filter((i) => i !== this.i && !this.tracks[i].bad);
      if (pool.length) return pool[Math.floor(Math.random() * pool.length)];
    }
    for (let k = 1; k <= n; k++) {
      const j = (((this.i + dir * k) % n) + n) % n;
      if (!this.tracks[j].bad) return j;
    }
    return -1;
  }

  cycleMode() {
    this.mode = MODES[(MODES.indexOf(this.mode) + 1) % MODES.length];
    this.audio.loop = this.mode === 'one';
    this.save();
    this.render();
  }

  /** 首页熄灯：声音压低一些；掌灯：回来 */
  dim(on) {
    const k = PLAYLIST.dimWhenDark == null ? 0.55 : clamp01(PLAYLIST.dimWhenDark);
    this.tween('dimK', on ? k : 1, 1400);
  }

  /* ── 浏览器拦下自动播放：等访客第一次点击 / 按键 ───────── */
  arm() {
    if (this.armed) return;
    const go = (e) => {
      if (this.el.root.contains(e.target)) return; // 点在播放器上：交给播放器自己
      this.disarm();
      if (this.want) this.play({ fade: 1400 });
    };
    this.armed = go;
    addEventListener('pointerdown', go, true);
    addEventListener('keydown', go, true);
  }

  disarm() {
    if (!this.armed) return;
    removeEventListener('pointerdown', this.armed, true);
    removeEventListener('keydown', this.armed, true);
    this.armed = null;
  }

  /* ── 音量：访客的音量 × 熄灯压低 × 淡入淡出 ─────────────── */
  applyVol() {
    this.audio.volume = clamp01(this.vol * this.dimK * this.fadeK);
  }

  fadeTo(to, ms, done) {
    this.tween('fadeK', to, ms, done);
  }

  tween(key, to, ms, done) {
    clearInterval(this.timers[key]);
    const from = this[key];
    const t0 = performance.now();
    const tick = () => {
      const k = ms > 0 ? Math.min(1, (performance.now() - t0) / ms) : 1;
      this[key] = from + (to - from) * k * k * (3 - 2 * k);
      this.applyVol();
      if (k >= 1) {
        clearInterval(this.timers[key]);
        if (done) done();
      }
    };
    this.timers[key] = setInterval(tick, 30); // 不用动画帧：页面在后台时也要淡完
    tick();
  }

  /* ── 记住放到哪儿了（换页后接着放） ─────────────────────── */
  save() {
    const t = this.tracks[this.i];
    const s = { on: this.on, vol: Math.round(this.vol * 1000) / 1000, mode: this.mode, at: Date.now() };
    if (t) {
      s.src = t.src;
      const cur = this.loadedUrl === t.url ? this.audio.currentTime : this.resumeAt;
      s.t = Math.round((cur || 0) * 10) / 10;
    }
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {
      /* 隐私模式等：记不住就算了 */
    }
  }

  bindAudio() {
    const a = this.audio;
    for (const ev of ['play', 'pause', 'playing', 'waiting']) a.addEventListener(ev, () => this.render());
    a.addEventListener('durationchange', () => this.renderTime());
    a.addEventListener('timeupdate', () => {
      this.renderTime();
      const now = performance.now();
      if (now - this.lastSave > 1000) {
        this.lastSave = now;
        this.save();
      }
    });
    a.addEventListener('ended', () => {
      const j = this.pick(1);
      if (j >= 0) this.go(j, { play: true });
    });
    a.addEventListener('error', () => {
      const t = this.tracks[this.i];
      if (!t || !this.loadedUrl || a.src !== t.url) return;
      t.bad = true;
      console.warn(`[背景音乐] 放不了：${t.src}（检查 assets/music 里有没有这个文件、playlist.js 里的文件名对不对）`);
      const j = this.pick(1);
      if (this.want && j >= 0) this.go(j, { play: true });
      else {
        this.want = false;
        this.render();
      }
    });
  }

  bindPage() {
    addEventListener('pagehide', () => this.save());
    // 离开页面（红线拉紧、子页面的链接）：先存好位置，再淡出；万一没走成，过一会儿淡回来
    addEventListener('lamentlit:leave', () => {
      this.save();
      if (!this.want) return;
      this.fadeTo(0, 420);
      clearTimeout(this.leaveTimer);
      this.leaveTimer = setTimeout(() => this.want && this.fadeTo(1, 800), 2000);
    });
    // 从浏览器的「后退」缓存里回来：别的页面可能已经放到后面去了，按记下的状态重新对齐
    addEventListener('pageshow', (e) => {
      if (!e.persisted || !this.tracks.length) return;
      const s = readState();
      this.on = typeof s.on === 'boolean' ? s.on : this.on;
      this.restore(s);
      this.loadedUrl = '';
      if (this.on) this.play({ fade: 900 });
      else {
        this.want = false;
        this.audio.pause();
        this.render();
      }
    });
    // 面板：点外面收起，Esc 收起
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (!this.el.panel.hidden && !this.el.root.contains(e.target)) this.setOpen(false);
      },
      true,
    );
    addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape' && !this.el.panel.hidden) {
          e.stopPropagation();
          this.setOpen(false, true);
        }
      },
      true,
    );
  }

  /** 系统的媒体控制（键盘上的播放键、系统音量面板）也能控制它 */
  mediaSession() {
    if (!('mediaSession' in navigator)) return;
    const t = this.tracks[this.i];
    if (!t) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, album: this.album });
      if (this.msBound) return;
      this.msBound = true;
      const ms = navigator.mediaSession;
      ms.setActionHandler('play', () => {
        this.on = true;
        this.play();
      });
      ms.setActionHandler('pause', () => {
        this.on = false;
        this.pause();
      });
      ms.setActionHandler('previoustrack', () => this.step(-1));
      ms.setActionHandler('nexttrack', () => this.step(1));
    } catch {
      /* 有的浏览器不支持其中某个动作 */
    }
  }
}
