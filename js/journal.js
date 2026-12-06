// 「手记」页（v9.3）：一条时间线串起来的目录 + 读一篇的页面。手记都写在 journal/entries.js（那里有写法说明）。
// 地址栏里的 #/… 记着正在读哪一篇：可以收藏、分享；浏览器的「后退」会回到目录。
// 还没有手记时，是一本摊开的本子，墨水慢慢写出几行。
import { setupPage, fillHead, el } from './sub.js';
import { $ } from './util.js';
import { CONFIG } from './config.js';
import { JOURNAL } from '../journal/entries.js';

const { nav } = setupPage('journal');
const BASE = new URL('../journal/', import.meta.url);
const J = JOURNAL || {};
const idx = CONFIG.nav.findIndex((n) => n.id === 'journal');
const pad = (n) => String(n).padStart(2, '0');

const raw = (J.entries || []).filter((e) => e && (e.title || e.body));

/** 「2026.12.06」「2026-12-6」「2026年12月6日」都认得 */
function parseDate(s) {
  const m = /(\d{4})\D{1,3}(\d{1,2})\D{1,3}(\d{1,2})/.exec(String(s || ''));
  if (!m) return null;
  const y = +m[1];
  const mo = +m[2];
  const d = +m[3];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return { y, mo, d, key: y * 10000 + mo * 100 + d };
}

const items = raw.map((e, i) => ({
  i,
  title: String(e.title || '无题'),
  date: String(e.date || ''),
  d: parseDate(e.date),
  place: String(e.place || ''),
  tags: Array.isArray(e.tags) ? e.tags.map(String).filter(Boolean) : [],
  cover: typeof e.cover === 'string' && e.cover.trim() ? new URL(e.cover.trim(), BASE).href : '',
  coverBg: e.coverBg || '',
  body: String(e.body || ''),
  id: e.id ? String(e.id) : '',
}));
// 日期都写清楚了：从新到旧排；同一天的按写的顺序
if (items.length && items.every((x) => x.d)) items.sort((a, b) => b.d.key - a.d.key || a.i - b.i);
const used = new Set();
for (const it of items) {
  const base = it.id || (it.d ? `${it.d.y}${pad(it.d.mo)}${pad(it.d.d)}` : `p${it.i + 1}`);
  let id = base;
  for (let k = 2; used.has(id); k++) id = `${base}-${k}`;
  used.add(id);
  it.id = id;
}
const fullDate = (it) => (it.d ? `${it.d.y}.${pad(it.d.mo)}.${pad(it.d.d)}` : it.date);
const meta = (it) => [it.place, it.tags.join(' / ')].filter(Boolean).join(' · ');

fillHead({
  kicker: `${pad(idx + 1)} · ${nav ? nav.en : 'JOURNAL'}`,
  zh: nav ? nav.zh : '手记',
  en: 'Journal',
  lead: J.lead || (items.length ? '' : nav ? nav.say : ''),
});

/* ── 正文：几种简单的写法（见 journal/entries.js 开头） ───── */
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const inline = (s) =>
  esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
const blocksOf = (src) =>
  src
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t　]*\n/)
    .map((b) => b.split('\n').map((l) => l.trim()).filter(Boolean))
    .filter((b) => b.length);
const isRule = (l) => /^(-{3,}|—{2,}|\*{3,})$/.test(l);
const imgOf = (l) => /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(l);
const headOf = (l) => /^#{1,3}\s+(.+)$/.exec(l);

function renderBody(src, host) {
  for (const lines of blocksOf(src)) {
    if (lines.length === 1 && isRule(lines[0])) {
      const o = el('p', 'jr-orn');
      o.setAttribute('aria-hidden', 'true');
      o.append(el('i'));
      host.append(o);
      continue;
    }
    const img = lines.length === 1 && imgOf(lines[0]);
    if (img) {
      const fig = el('figure', 'jr-fig');
      const im = new Image();
      im.alt = img[1];
      im.loading = 'lazy';
      im.decoding = 'async';
      im.src = new URL(img[2], BASE).href;
      fig.append(im);
      if (img[1]) fig.append(el('figcaption', null, img[1]));
      host.append(fig);
      continue;
    }
    if (lines.every((l) => l.startsWith('>'))) {
      const q = el('blockquote', 'jr-quote');
      q.innerHTML = lines.map((l) => inline(l.replace(/^>\s?/, ''))).join('<br>');
      host.append(q);
      continue;
    }
    const h = headOf(lines[0]);
    if (h) {
      host.append(el('h3', 'jr-h', h[1]));
      lines.shift();
      if (!lines.length) continue;
    }
    const p = el('p');
    p.innerHTML = lines.map(inline).join('<br>');
    host.append(p);
  }
}

/** 目录里那一行摘要：正文开头第一段（去掉写法记号），最多 64 个字 */
function excerpt(src, n = 64) {
  for (const lines of blocksOf(src)) {
    if (lines.length === 1 && (isRule(lines[0]) || imgOf(lines[0]))) continue;
    const t = (headOf(lines[0]) ? lines.slice(1) : lines)
      .map((l) => l.replace(/^>\s?/, ''))
      .join('')
      .replace(/\*\*|\*/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
    if (!t) continue;
    const ch = [...t];
    return ch.length > n ? `${ch.slice(0, n).join('')}……` : t;
  }
  return '';
}

/* ── 目录 ───────────────────────────────────────────────── */
const list = $('#jrList');
const years = new Set(items.filter((x) => x.d).map((x) => x.d.y));
const rows = [];
let lastY = null;
items.forEach((it, k) => {
  const d = (0.3 + Math.min(k, 10) * 0.06).toFixed(2);
  if (years.size > 1 && it.d && it.d.y !== lastY) {
    lastY = it.d.y;
    const yr = el('li', 'jr-year rise', String(it.d.y));
    yr.style.setProperty('--d', d);
    list.append(yr);
    rows.push({ year: it.d.y, li: yr });
  }
  const li = el('li', 'jr-item rise');
  li.style.setProperty('--d', d);
  const a = el('a', 'jr-link');
  a.href = `#/${encodeURIComponent(it.id)}`;
  a.setAttribute('data-hover', '');
  const date = el('span', 'jr-date');
  if (it.d) date.append(el('b', 'jr-day', pad(it.d.d)), el('span', 'jr-ym', `${it.d.y} · ${pad(it.d.mo)}`));
  else date.append(el('span', 'jr-ym', it.date));
  const main = el('span', 'jr-main');
  main.append(el('span', 'jr-title', it.title), el('span', 'jr-meta', meta(it)), el('span', 'jr-ex', excerpt(it.body)));
  a.append(date, el('i', 'jr-dot'), main);
  if (it.cover || it.coverBg) {
    const th = el('span', 'jr-thumb');
    if (it.cover) {
      const im = new Image();
      im.alt = '';
      im.loading = 'lazy';
      im.decoding = 'async';
      im.src = it.cover;
      th.append(im);
    } else th.style.background = it.coverBg;
    a.append(th);
  }
  li.append(a);
  list.append(li);
  rows.push({ it, li });
});

if (items.length) {
  $('#bar').hidden = false;
  const count = $('#count');
  const setCount = () => {
    count.textContent = `共 ${rows.filter((r) => r.it && !r.li.hidden).length} 篇`;
  };
  setCount();
  const tags = [...new Set(items.flatMap((x) => x.tags))];
  if (tags.length) {
    const box = $('#tags');
    const chips = ['', ...tags].map((t) => {
      const c = el('button', 'tag', t || '全部');
      c.type = 'button';
      c.setAttribute('aria-pressed', String(!t));
      c.setAttribute('data-hover', '');
      c.addEventListener('click', () => {
        for (const o of chips) o.setAttribute('aria-pressed', String(o === c));
        for (const r of rows) if (r.it) r.li.hidden = !!t && !r.it.tags.includes(t);
        // 年份那一行：这一年一篇都不剩就藏起来
        for (const r of rows) {
          if (!r.year) continue;
          r.li.hidden = !rows.some((x) => x.it && !x.li.hidden && x.it.d && x.it.d.y === r.year);
        }
        setCount();
      });
      box.append(c);
      return c;
    });
  }
} else {
  $('#empty').hidden = false;
}

/* ── 读一篇 ─────────────────────────────────────────────── */
const read = $('#jrRead');
const index = $('#jrIndex');
const baseTitle = document.title;
let listY = 0;

function link(a, it, label) {
  a.hidden = !it;
  a.textContent = '';
  if (!it) return;
  a.href = `#/${encodeURIComponent(it.id)}`;
  a.append(el('span', 'jr-pn-k', label), el('span', 'jr-pn-t', it.title));
}

function showEntry(it) {
  if (!read.hidden && read.dataset.id === it.id) return;
  if (read.hidden) listY = scrollY;
  read.dataset.id = it.id;
  document.body.classList.add('is-reading');
  index.hidden = true;
  read.hidden = false;
  $('#jrDate').textContent = fullDate(it);
  $('#jrPlace').textContent = it.place;
  $('#jrTitle').textContent = it.title;
  $('#jrTags').textContent = it.tags.join(' / ');
  const cover = $('#jrCover');
  cover.textContent = '';
  cover.hidden = !(it.cover || it.coverBg);
  if (it.cover) {
    const im = new Image();
    im.alt = '';
    im.decoding = 'async';
    im.src = it.cover;
    cover.append(im);
  } else if (it.coverBg) {
    const ph = el('span', 'jr-cover-ph');
    ph.style.background = it.coverBg;
    cover.append(ph);
  }
  const body = $('#jrBody');
  body.textContent = '';
  renderBody(it.body, body);
  if (!body.children.length) body.append(el('p', 'is-blank', '这一页还空着。'));
  const k = items.indexOf(it);
  link($('#jrPrev'), items[k + 1], '上一篇'); // 更早写的
  link($('#jrNext'), items[k - 1], '下一篇'); // 更晚写的
  document.title = `${it.title} · ${nav ? nav.zh : '手记'} ✦ ${CONFIG.profile.title.join('')}`;
  // 重新播一遍浮上来的进场
  read.classList.remove('is-in');
  void read.offsetWidth;
  read.classList.add('is-in');
  scrollTo(0, 0);
  $('#jrTitle').focus({ preventScroll: true });
}

function showIndex() {
  const was = !read.hidden;
  document.body.classList.remove('is-reading');
  read.hidden = true;
  read.dataset.id = '';
  index.hidden = false;
  document.title = baseTitle;
  if (was) scrollTo(0, listY);
}

function route() {
  const m = /^#\/(.+)$/.exec(location.hash);
  let id = '';
  try {
    id = m ? decodeURIComponent(m[1]) : '';
  } catch {
    /* 地址写坏了：回目录 */
  }
  const it = id && items.find((x) => x.id === id);
  if (it) showEntry(it);
  else showIndex();
}
addEventListener('hashchange', route);
route();
