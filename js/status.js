// 标题下面那一行小字：「● 清醒」/「● 浅眠」（v9.1 起只留状态这一个词，后面不再跟一句话）。
//
// 说明：这一行指的其实是站长本人——在不在站里、上一次来是多久以前；以后想扩展成「在不在游戏里」。
// 现在先用页面上的状态代替：她醒着 = 清醒，她睡着（光标很久不动、熄了灯、加载时）= 浅眠。
// 前面那颗小红点跟着她的呼吸明灭（main 每帧写入 --breath）；浅眠时变成暗紫色。
// 「上一次醒着的时刻」仍然记在浏览器里（lamentlit:last-awake），以后做「上一次进站是多久以前」时可以直接用。
const KEY = 'lamentlit:last-awake';

export class Status {
  constructor({ root }) {
    this.root = root;
    this.stateEl = root.querySelector('.st-state');
    this.state = '';
    this.show('asleep', true);
    addEventListener('pagehide', () => this.save());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.save();
    });
    setInterval(() => this.save(), 60000);
  }

  save() {
    if (this.state !== 'awake') return;
    try {
      localStorage.setItem(KEY, String(Date.now()));
    } catch {
      /* 隐私模式下写不进去也没关系 */
    }
  }

  /** 换成「清醒」或「浅眠」：旧的字先淡出，再换上新的淡入（instant = 直接换） */
  show(state, instant = false) {
    if (state === this.state) return;
    this.state = state;
    const apply = () => {
      this.root.dataset.state = state;
      this.stateEl.textContent = state === 'awake' ? '清醒' : '浅眠';
    };
    clearTimeout(this.swapTimer);
    if (instant) {
      this.root.classList.remove('is-swapping');
      apply();
      return;
    }
    this.root.classList.add('is-swapping');
    this.swapTimer = setTimeout(() => {
      apply();
      this.root.classList.remove('is-swapping');
    }, 420);
  }

  arrive() {
    this.show('awake');
    this.save();
  }

  doze() {
    this.show('asleep');
  }

  wakeUp() {
    this.show('awake');
    this.save();
  }

  lightsOut() {
    this.show('asleep');
  }

  lightsOn() {
    this.show('awake');
    this.save();
  }

  tick() {}
}
