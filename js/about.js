// 「关于」页（v9.2）：拱形的立绘（没有图时是一枚纹章：月牙、星星、她额上那样的鳞）、名字、档案、正文、联络方式。
// 内容都在 about/profile.js（那里有说明）。
import { setupPage, fillHead, el } from './sub.js';
import { $ } from './util.js';
import { CONFIG } from './config.js';
import { PROFILE } from '../about/profile.js';

const { nav } = setupPage('about');
const BASE = new URL('../about/', import.meta.url);
const idx = CONFIG.nav.findIndex((n) => n.id === 'about');
const P = PROFILE || {};
const name = P.name || {};

fillHead({
  kicker: `${String(idx + 1).padStart(2, '0')} · ${nav ? nav.en : 'ABOUT'}`,
  zh: nav ? nav.zh : '关于',
  en: 'About',
  lead: P.lead || (nav ? nav.say : ''),
});

/* ── 拱形的立绘 / 纹章 ─────────────────────────────────── */
const NS = 'http://www.w3.org/2000/svg';
const ARCH = 'M14 420V160C14 84 78 32 150 12C222 32 286 84 286 160V420Z';
const OUTER = 'M4 420V158C4 76 72 20 150 -1C228 20 296 76 296 158V420';
const fig = $('#portrait');
const svg = document.createElementNS(NS, 'svg');
svg.setAttribute('viewBox', '-10 -16 320 446');
svg.setAttribute('role', 'img');
svg.setAttribute('aria-label', P.portrait ? `${name.zh || ''}的立绘` : `${name.zh || ''}的纹章`);
const stars = [
  [64, 120, 1.2], [96, 76, 0.9], [232, 168, 1], [82, 196, 0.8], [250, 300, 1.1], [52, 318, 0.9], [118, 356, 0.7], [210, 74, 0.8], [262, 228, 0.7],
]
  .map(([x, y, r]) => `<circle class="ab-star" cx="${x}" cy="${y}" r="${r}" opacity="${(0.45 + r * 0.4).toFixed(2)}"/>`)
  .join('');
svg.innerHTML = `
  <defs>
    <clipPath id="abArch"><path d="${ARCH}"/></clipPath>
    <radialGradient id="abSky" cx="50%" cy="42%" r="78%">
      <stop offset="0" stop-color="#4a2a66"/><stop offset=".55" stop-color="#1b0e29"/><stop offset="1" stop-color="#07040c"/>
    </radialGradient>
    <linearGradient id="abGem" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ff8aa2"/><stop offset=".45" stop-color="#e0214b"/><stop offset="1" stop-color="#5e0c26"/>
    </linearGradient>
    <mask id="abMoon"><rect x="0" y="0" width="300" height="420" fill="#fff"/><circle cx="216" cy="104" r="19" fill="#000"/></mask>
  </defs>
  <g clip-path="url(#abArch)" class="ab-fill">
    <rect x="0" y="0" width="300" height="420" fill="url(#abSky)"/>
  </g>
  <path class="ab-arch-line" d="${ARCH}"/>
  <path class="ab-arch-line thin" d="${OUTER}"/>
  <path class="ab-apex" d="M150 -13L155.5 -1L150 11L144.5 -1Z"/>
  <path class="ab-arch-line thin" d="M-6 420H306"/>`;
const fill = svg.querySelector('.ab-fill');
if (P.portrait) {
  const img = document.createElementNS(NS, 'image');
  img.setAttribute('href', new URL(P.portrait, BASE).href);
  img.setAttribute('x', '14');
  img.setAttribute('y', '10');
  img.setAttribute('width', '272');
  img.setAttribute('height', '410');
  img.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  fill.append(img);
} else {
  // 纹章：夜空里一弯月牙、几颗星，中间一枚细长的鳞（和首页入口上的鳞片同一个形状），底下签着她的名字
  const g = document.createElementNS(NS, 'g');
  g.innerHTML = `
    ${stars}
    <circle cx="206" cy="108" r="21" fill="#fff1f6" mask="url(#abMoon)" opacity=".92"/>
    <path class="ab-emblem-ring" d="M150 160L196 252L150 344L104 252Z"/>
    <path class="ab-emblem-ring" d="M150 146L206 252L150 358L94 252Z" opacity=".35"/>
    <path class="ab-emblem-gem" d="M150 176L186 252L150 328L114 252Z"/>
    <path d="M150 190L172 252" stroke="rgba(255,226,234,.55)" stroke-width="1.2" fill="none"/>
    <text class="ab-sign" x="150" y="398" text-anchor="middle"></text>`;
  g.querySelector('.ab-sign').textContent = name.en || '';
  fill.append(g);
}
fig.append(svg);

/* ── 名字、档案 ─────────────────────────────────────────── */
$('#abZh').textContent = name.zh || '';
$('#abEn').textContent = name.en || '';
$('#abEpithet').textContent = P.epithet || '';
const dl = $('#facts');
for (const f of P.facts || []) {
  if (!f || !(f.k || f.en)) continue;
  const dt = el('dt');
  dt.append(document.createTextNode(f.k || ''));
  if (f.en) dt.append(el('small', null, f.en));
  const v = f.v == null ? '' : String(f.v).trim();
  dl.append(dt, el('dd', v ? '' : 'is-blank', v || '——'));
}
dl.hidden = !dl.children.length;

/* ── 正文、联络 ─────────────────────────────────────────── */
const secs = $('#secs');
const section = (title, en, d) => {
  const sec = el('section', 'ab-sec rise');
  sec.style.setProperty('--d', d.toFixed(2));
  const h = el('h2');
  h.append(document.createTextNode(title || ''));
  if (en) h.append(el('em', null, en));
  const body = el('div', 'ab-body');
  sec.append(h, body);
  secs.append(sec);
  return body;
};
(P.sections || []).forEach((s, i) => {
  if (!s) return;
  const body = section(s.title, s.en, 0.42 + i * 0.08);
  const paras = (s.body || []).map((x) => String(x || '').trim()).filter(Boolean);
  if (paras.length) for (const p of paras) body.append(el('p', null, p));
  else body.append(el('p', 'is-blank', '还没有落笔。'));
});
const links = (P.links || []).filter((l) => l && l.href);
if (links.length) {
  const body = section('联络', 'Contact', 0.42 + (P.sections || []).length * 0.08);
  const row = el('div', 'ab-links');
  for (const l of links) {
    const a = el('a', 'ab-link', l.label || l.href);
    a.href = l.href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.setAttribute('data-hover', '');
    a.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3.5 8.5 8.5 3.5M4.2 3.5h4.3v4.3" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/></svg>');
    row.append(a);
  }
  body.append(row);
}
