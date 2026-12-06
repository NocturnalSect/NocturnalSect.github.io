// 艾欧泽亚时间（ET）：1 艾欧泽亚分钟 = 35/12 真实秒（即真实时间 × 3600/175），
// 1 日 = 70 真实分钟，1 月 = 32 日，1 年 = 12 月；星月与灵月交替。
const RATIO = 3600 / 175;
const NTH = ['1st', '2nd', '3rd', '4th', '5th', '6th'];

function ordinal(n) {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10 > 3 ? 0 : n % 10]}`;
}

export function eorzeaNow(ms = Date.now()) {
  const e = ms * RATIO; // 艾欧泽亚毫秒
  const minutes = Math.floor(e / 60000);
  const hour = Math.floor(minutes / 60) % 24;
  const minute = minutes % 60;
  const days = Math.floor(e / 86400000);
  const sun = (days % 32) + 1;
  const moonIndex = Math.floor(days / 32) % 12; // 0..11：1星月, 1灵月, 2星月 …
  const umbral = moonIndex % 2 === 1;
  const nth = NTH[Math.floor(moonIndex / 2)];
  return {
    hour,
    minute,
    night: hour >= 18 || hour < 6,
    time: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    date: `${nth} ${umbral ? 'Umbral' : 'Astral'} Moon · ${ordinal(sun)} Sun`,
  };
}

/** 艾欧泽亚纪元以来的第几天（整数）：星空按它换（第 25 轮），过了 ET 0 点加一 */
export function eorzeaDay(ms = Date.now()) {
  return Math.floor((ms * RATIO) / 86400000);
}

/** 页脚的 ET 时钟 */
export class Clock {
  constructor(root) {
    this.timeEl = root.querySelector('[data-et-time]');
    this.dateEl = root.querySelector('[data-et-date]');
    this.root = root;
    this.last = '';
    this.tick();
    this.timer = setInterval(() => this.tick(), 1000);
  }

  tick() {
    const et = eorzeaNow();
    if (et.time !== this.last) {
      this.last = et.time;
      this.timeEl.textContent = et.time;
      this.dateEl.textContent = et.date;
      this.root.dataset.night = et.night ? '1' : '0';
      this.root.title = `艾欧泽亚时间 · ${et.date}`;
    }
  }
}
