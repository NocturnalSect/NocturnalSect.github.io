// 「留影」页（v9.2）：照片墙 + 看大图。照片登记在 gpose/gallery.js（那里有说明）。
// 还没有照片时显示一条正在显影的底片。
import { setupPage, fillHead, el } from './sub.js';
import { $ } from './util.js';
import { CONFIG } from './config.js';
import { GALLERY } from '../gpose/gallery.js';

const { nav } = setupPage('gpose');
const BASE = new URL('../gpose/', import.meta.url);
const idx = CONFIG.nav.findIndex((n) => n.id === 'gpose');

fillHead({
  kicker: `${String(idx + 1).padStart(2, '0')} · ${nav ? nav.en : 'GPOSE'}`,
  zh: nav ? nav.zh : '留影',
  en: 'Gpose',
  lead: GALLERY.lead || (nav ? nav.say : ''),
});

const photos = (GALLERY.photos || [])
  .filter((p) => p && typeof p.src === 'string' && p.src.trim())
  .map((p) => ({
    src: new URL(p.src.trim(), BASE).href,
    title: String(p.title || ''),
    date: String(p.date || ''),
    place: String(p.place || ''),
    note: String(p.note || ''),
    tags: Array.isArray(p.tags) ? p.tags.map(String).filter(Boolean) : [],
  }));
const items = photos;
const meta = (p) => [p.date, p.place].filter(Boolean).join(' · ');

/* ── 照片墙 ─────────────────────────────────────────────── */
const list = $('#shots');
const lis = items.map((p, i) => {
  const li = el('li', 'shot rise');
  li.style.setProperty('--d', (0.3 + Math.min(i, 12) * 0.06).toFixed(2));
  const b = el('button', 'shot-btn');
  b.type = 'button';
  b.dataset.i = String(i);
  b.setAttribute('aria-label', `看大图：${p.title || `第 ${i + 1} 张`}`);
  const frame = el('span', 'shot-frame');
  const img = new Image();
  img.alt = p.title || '';
  img.loading = 'lazy';
  img.decoding = 'async';
  img.src = p.src;
  img.addEventListener('error', () => li.classList.add('is-broken'));
  frame.append(img);
  const cap = el('span', 'shot-cap');
  cap.append(el('span', 'shot-title', p.title), el('span', 'shot-meta', meta(p)));
  b.append(frame, cap);
  b.addEventListener('click', () => open(i));
  li.append(b);
  list.append(li);
  return li;
});

if (items.length) {
  $('#bar').hidden = false;
  const count = $('#count');
  const setCount = () => {
    const n = lis.filter((li) => !li.hidden).length;
    count.textContent = `共 ${n} 张`;
  };
  setCount();
  // 分类：有照片写了 tags 才出现
  const tags = [...new Set(items.flatMap((p) => p.tags || []))];
  if (tags.length) {
    const box = $('#tags');
    const chips = ['', ...tags].map((t) => {
      const c = el('button', 'tag', t || '全部');
      c.type = 'button';
      c.setAttribute('aria-pressed', String(!t));
      c.setAttribute('data-hover', '');
      c.addEventListener('click', () => {
        for (const o of chips) o.setAttribute('aria-pressed', String(o === c));
        lis.forEach((li, i) => (li.hidden = !!t && !(items[i].tags || []).includes(t)));
        setCount();
      });
      box.append(c);
      return c;
    });
  }
  if (GALLERY.notice) {
    $('#notice').textContent = GALLERY.notice;
    $('#notice').hidden = false;
  }
} else {
  $('#empty').hidden = false;
}

/* ── 看大图：← → 换一张，Esc 或点空白处关掉 ──────────────── */
const lb = $('#lb');
const lbImg = $('#lbImg');
let cur = -1;
let lastFocus = null;
const shown = () => lis.map((li, i) => (li.hidden ? -1 : i)).filter((i) => i >= 0);
const others = ['#page', '#rail', '#dock', '#clock'].map((s) => $(s)).filter(Boolean);

function show(i) {
  const p = items[i];
  if (!p) return;
  cur = i;
  lbImg.src = p.src;
  lbImg.alt = p.title || '';
  // 重新播放进场的那一下
  lbImg.style.animation = 'none';
  void lbImg.offsetWidth;
  lbImg.style.animation = '';
  $('#lbTitle').textContent = p.title;
  $('#lbMeta').textContent = meta(p);
  $('#lbNote').textContent = p.note || '';
  const vis = shown();
  const k = vis.indexOf(i);
  $('#lbCount').textContent = `${k + 1} / ${vis.length}`;
  $('#lbPrev').hidden = $('#lbNext').hidden = vis.length < 2;
}

function open(i) {
  lastFocus = document.activeElement;
  show(i);
  lb.classList.add('is-open');
  lb.setAttribute('aria-hidden', 'false');
  for (const o of others) o.inert = true;
  $('#lbClose').focus();
}

function close() {
  if (!lb.classList.contains('is-open')) return;
  lb.classList.remove('is-open');
  lb.setAttribute('aria-hidden', 'true');
  for (const o of others) o.inert = false;
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}

function step(d) {
  const vis = shown();
  if (vis.length < 2) return;
  const k = vis.indexOf(cur);
  show(vis[(k + d + vis.length) % vis.length]);
}

$('#lbPrev').addEventListener('click', () => step(-1));
$('#lbNext').addEventListener('click', () => step(1));
$('#lbClose').addEventListener('click', close);
lb.addEventListener('click', (e) => {
  if (e.target === lb || e.target === $('#lbStage')) close();
});
addEventListener('keydown', (e) => {
  if (!lb.classList.contains('is-open')) return;
  if (e.key === 'Escape') close();
  else if (e.key === 'ArrowLeft') step(-1);
  else if (e.key === 'ArrowRight') step(1);
  else return;
  e.preventDefault();
});
