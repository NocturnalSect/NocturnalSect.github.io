// 出场（v6，沿用 v5「眸光」的编排）：眸 → 圆光 → 她 → 一眼
// v6 与 v5 的区别只在亮度：圆光回到 v2 那种淡淡的样子（剪影阶段不加描边、光冠很淡、睁眼后圆光不再涨亮）。
//
//  full（第一次来）
//    加载的那道红色细线是一道竖着的瞳缝。资源就绪后，它像眼睛一样睁开：两道弧向两侧张开，月面从缝里透出来，
//    合拢成一轮正圆——就是她背后的圆光。镜头缓缓推近，圆光滑向首页的位置，星云、星野、垂丝一层层浮现。
//    她先是圆光里逆光的剪影（外缘被圆光勾出一圈红边），再被慢慢照亮，抬头。
//    睁眼之前，整个画面屏住一口气：四周暗下来，光晕收一下，火星向她聚拢，她也吸了一口气。
//    眼皮张开到哪里，眼里的光就亮到哪里；睁开的那一刻光达到最亮，横着拉出一道细细的光芒，几粒鳞光从眼里飘出——
//    光从眼睛漫到脸与头发上，化成一圈光波：扫过她的身体、点亮圆环（从肩后沿两侧向上，合成一顶光冠，到顶时整轮涨亮）、
//    点亮星点与星座、吹开垂丝与火星。她的头微微一抬，头发随之一荡，红发与红瞳更艳一点。
//    光波到了哪里，哪里的字与入口才浮现：先是离她近的「煌」，再是「凄」，最后红线从左上垂下，入口依次亮起。
//  quick（再次来 / 减少动态）  不到一秒淡入，入口立刻可点
//
// 原则：所有动作都是连续的（没有「切」）；那一闪有「前因」（屏息、眼皮）也有「后果」（光波唤醒整个画面）。
// 随时可以跳过：跳过不是硬切，而是把时间轴快进（约 0.9 秒走完）。
import { clamp, lerp, remap, smooth, bump, easeInOutSine, easeInOutCubic, easeOutCubic } from './util.js';

const WAVE_P = 2.4; // 光波的半径曲线：r = Rmax ·（1 −（1 − k）^P），出发时快、越走越慢

export class Intro {
  constructor({ cfg, stage, sky, life, lumen, world, boot, ui, hush, flare }) {
    this.cfg = cfg;
    this.stage = stage;
    this.sky = sky;
    this.life = life;
    this.lumen = lumen;
    this.world = world;
    this.boot = boot;
    this.ui = ui;
    this.hushEl = hush;   // 屏息时四周暗下来的那层
    this.flareEl = flare; // 睁眼那一刻以眼睛为中心的一层柔光
    this.active = false;
    this.mode = 'full';
    this.t = 0;
    this.rate = 1;
    this.Rmax = 1500;
    this.tEnd = cfg.t.end;
  }

  /** 光波要扩多远、标题 / 红线 / 页脚离眼睛多远（窗口大小变了要重算） */
  relayout() {
    const { stage, ui, cfg } = this;
    const E = stage.cfg.model.landmarks.eyes;
    const [ax, ay] = stage.homeScreenOf(E[0][0], E[0][1]);
    const [bx, by] = stage.homeScreenOf(E[1][0], E[1][1]);
    const ex = (ax + bx) / 2;
    const ey = (ay + by) / 2;
    let far = 0;
    for (const [x, y] of [[0, 0], [innerWidth, 0], [0, innerHeight], [innerWidth, innerHeight]]) {
      far = Math.max(far, Math.hypot(x - ex, y - ey));
    }
    this.Rmax = far * 1.04;
    const p = ui.points();
    const d = ([x, y]) => Math.hypot(x - ex, y - ey);
    const T = cfg.t;
    const F = T.flash;
    this.tGlyph = p.glyphs.map((g) => F + this.reach(d(g)));
    this.tTitle = F + this.reach(d(p.title));
    this.tSpine = F + this.reach(d(p.spine));
    this.tFoot = this.tSpine + T.spine * 0.6; // 红线垂到页脚，时钟才亮
    this.tWrite = [this.tTitle - 0.05, this.tTitle + 1.45]; // 光波扫到花体，它从左到右被「写」出来
    const last = Math.max(this.tTitle + T.title, this.tWrite[1], ...this.tGlyph.map((x) => x + T.title), this.tSpine + T.spine, this.tFoot + T.foot, F + T.wave);
    this.tEnd = Math.min(T.end, last + 0.08);
  }

  /** 光波从眼睛出发后，多久到达距离 d（像素） */
  reach(d) {
    const f = clamp(d / this.Rmax, 0, 0.9999);
    return this.cfg.t.wave * (1 - Math.pow(1 - f, 1 / WAVE_P));
  }

  start(mode) {
    this.mode = mode;
    this.t = 0;
    this.rate = 1;
    this.active = true;
    this.handed = false;
    this.bursted = false;
    this.woke = false; // 她睁开眼了吗（标题下那行字从「浅眠中」换成「醒着」）
    this.wave = null;
    this.skyFrames0 = this.sky.frames;
    const { world, ui, stage, sky } = this;
    this.relayout();
    if (mode !== 'full') ui.showSkip(false); // 完整入场时「跳过」从标题卡一路留着，交接时不闪
    document.body.classList.remove('is-home');
    document.body.classList.add('is-booting');
    world.style.opacity = '1'; // 世界一开始就是亮着的，只是空的：只有那道细线
    stage.setExposure(0, 0);
    for (const w of [...sky.waves]) sky.removeWave(w);
    sky.ambient = false; // 出场时不放流星和蝙蝠
    if (mode === 'full') {
      // 加载画面卷成的圆环转到了哪个角度，背景画布上的圆光就从这个角度接着转（环上的两颗红菱不会跳）
      if (this.boot && Number.isFinite(this.boot.spin)) sky.ringSpin = this.boot.spin;
      sky.sleepConstellations();
      sky.ground.sleep(); // 远处的窗、栏杆上的蜡烛都先暗着，等睁眼的光波来点亮
    } else {
      sky.wakeConstellations();
      sky.ground.wake();
    }
    this.apply(0);
  }

  /** 快进到结尾（不是硬切） */
  skip() {
    if (this.active) this.rate = this.mode === 'full' ? 7 : 4;
  }

  update(dt) {
    if (!this.active) return;
    this.t += Math.min(dt, 0.05) * this.rate;
    this.apply(this.t);
  }

  apply(t) {
    if (this.mode === 'full') this.applyFull(t);
    else this.applyQuick(t);
  }

  applyFull(t) {
    const { cfg, stage, sky, life, lumen, boot, ui } = this;
    const T = cfg.t;
    const F = T.flash;
    const W = innerWidth;
    const H = innerHeight;
    const home = stage.home;
    const ring = stage.cfg.model.landmarks.ring;
    const sStart = home.s * cfg.startScale;
    const at = (a, b) => smooth(remap(t, a, b));

    // ── 镜头：缓缓推近（按几何比例，所以放大的速度是匀的）；圆光从中央滑向首页的位置 ──
    const u = easeInOutSine(remap(t, T.dolly[0], T.dolly[1]));
    const us = easeInOutSine(remap(t, T.slide[0], T.slide[1]));
    stage.setCam({
      s: sStart * Math.pow(home.s / sStart, u),
      fx: lerp(ring[0], home.fx, u),
      fy: lerp(ring[1], home.fy, u),
      ax: lerp(W / 2, home.ax, us),
      ay: lerp(H / 2, home.ay, us),
    });

    // 交接：等画布上的细线已经画出来了，再撤掉 CSS 的细线（同一帧，位置粗细一致，看不出接缝）
    if (!this.handed && sky.frames > this.skyFrames0) {
      this.handed = true;
      boot.ignite();
      boot.threadAlpha(0);
    }

    // 底色（右侧紫红的光晕）等圆环合拢、外圈光晕漫开时才淡入：瞳缝还在画面正中时，不能在旁边先冒出一团紫色
    this.world.style.setProperty('--bg', at(T.halo[0], T.sky[1]).toFixed(3));

    // ── 瞳缝 → 圆环 → 月面、光晕；其余层次一层层浮现（星座要等光波来点亮） ──
    const v = sky.vis;
    // v9.1：加载画面的两道花边已经合成了一个圆环（正好在这里），所以入场从完整的圆环开始，不再有瞳缝睁开
    v.lineHalf = (cfg.lineHeight * H) / 2;
    v.line = 0;
    v.ring = 1;
    v.open = 1;
    v.disc = easeOutCubic(remap(t, T.moon[0], T.moon[1]));
    v.halo = at(T.halo[0], T.halo[1]);
    const s0 = T.sky[0];
    const s1 = T.sky[1];
    v.stars = at(s0 - 0.2, s0 + 1.8);
    v.nebula = at(s0, s1);
    v.fog = at(s0 + 0.1, s1 - 0.4);
    v.bokeh = at(s0 + 0.4, s1);
    v.rays = at(s0 + 0.5, s1);
    v.threads = remap(t, s0 + 0.6, s1 + 0.6);
    v.cons = 1;
    v.embers = at(s0 + 1.2, s1 + 0.6);
    v.moon = at(s0 + 0.3, s1 + 0.2);
    v.ground = at(s0 + 0.2, s1 + 0.1); // 远处的塔楼、身后的栏杆随星空一起浮现

    // ── 屏息：睁眼之前，四周暗下来、光晕收一下、火星向她聚拢、她吸一口气 ──
    const hush = at(T.hush[0], F - 0.06) * (1 - at(F, F + 0.5));
    sky.hush = hush;
    sky.gather = at(T.hush[0] - 0.3, F) * (1 - at(F - 0.05, F + 0.15));
    life.hold = at(T.hush[0], F - 0.1) * (1 - at(F + 0.05, F + 0.9));
    const irises = stage.irisScreen();
    const ex = (irises[0].x + irises[1].x) / 2;
    const ey = (irises[0].y + irises[1].y) / 2;
    sky.gatherAt = [(irises[0].mx + irises[1].mx) / 2, (irises[0].my + irises[1].my) / 2];
    sky.gatherScreen = [ex, ey];
    if (hush > 0.002) {
      this.hushEl.style.setProperty('--hx', `${ex.toFixed(1)}px`);
      this.hushEl.style.setProperty('--hy', `${ey.toFixed(1)}px`);
    }
    this.hushEl.style.opacity = (0.8 * hush).toFixed(3);

    // ── 她：逆光的剪影 → 被照亮 → 抬头 → 半睁 → 睁眼 ──
    // 光晕：剪影阶段增强（与 v2 相同，靠身后的光勾出她的轮廓）；屏息时收一下；睁眼之后只是回到原样，不再涨亮
    const outline = bump(remap(t, T.figure[0] - 0.3, T.figure[1] + 0.5));
    const after = bump(remap(t, F - 0.05, F + 1.8));
    sky.glow = Math.max(0.7, 1 + 0.9 * outline - 0.22 * hush + 0.08 * after);
    stage.setExposure(easeInOutSine(remap(t, T.figure[0], T.figure[1])), bump(remap(t, F - 0.1, F + 2.0)));
    life.awake = easeInOutCubic(remap(t, T.wake[0], T.wake[1]));
    const e = remap(t, T.eyes[0], T.eyes[1]);
    life.lids = e < 0.5 ? lerp(0, 0.5, easeOutCubic(e / 0.5)) : lerp(0.5, 1, easeInOutCubic((e - 0.5) / 0.5));
    life.flare = t < F + 0.15 ? easeOutCubic(remap(t, F - 0.12, F + 0.15)) : 1 - easeInOutSine(remap(t, F + 0.15, F + 1.4));

    // 逆光描边（v6 默认关掉，config.js → light.rim = 0；打开时剪影阶段最亮、屏息时暗一点）
    lumen.rim = at(T.figure[0] - 0.15, T.figure[0] + 0.55);
    lumen.rimBoost = 1.5 * outline - 0.35 * hush;

    // ── 那一闪：亮度跟着眼皮走，到 F 时最亮，再慢慢散去（长尾，不是突然消失） ──
    const lidK = smooth(remap(life.lids, 0.22, 0.97));
    const rise = t < F ? Math.pow(remap(t, F - 0.55, F), 1.5) : 1;
    const tail = t < F ? 1 : Math.exp(-(t - F) * 1.8);
    lumen.glint = lidK * rise * tail;
    lumen.streak = easeOutCubic(remap(t, F - 0.3, F + 0.6));
    if (!this.bursted && t >= F - 0.03) {
      this.bursted = true;
      lumen.burst(irises, 1);
    }
    if (!this.woke && t >= F) {
      this.woke = true;
      if (ui.wake) ui.wake();
    }
    if (t < F - 0.5) this.bursted = false; // 往回拖时间轴（调试）时可以再放一次
    // 光从眼睛漫到脸与头发上
    lumen.faceGlow = t < F ? 0.35 * at(F - 0.3, F) : Math.exp(-(t - F) * 2.4) * (0.35 + 0.65 * smooth(remap(t, F, F + 0.08)));
    lumen.faceSpread = easeOutCubic(remap(t, F - 0.15, F + 1.1));
    // 整个画面以眼睛为中心亮一下（很淡）
    const fl = t < F ? 0 : smooth(remap(t, F, F + 0.14)) * Math.exp(-Math.max(0, t - F - 0.14) * 2.2);
    if (fl > 0.002) {
      this.flareEl.style.setProperty('--fx', `${ex.toFixed(1)}px`);
      this.flareEl.style.setProperty('--fy', `${ey.toFixed(1)}px`);
    }
    this.flareEl.style.opacity = (0.5 * fl).toFixed(3);

    // ── 光波：从两眼之间出发（时间由时间轴驱动，所以快进、拖动都对得上） ──
    if (t >= F) {
      if (!this.wave) {
        this.wave = sky.emitWave({ at: sky.gatherAt, Rmax: this.Rmax, T: T.wave, amp: 1, p: WAVE_P, driven: true });
      }
      this.wave.t = t - F;
    } else if (this.wave) {
      sky.removeWave(this.wave);
      this.wave = null;
    }

    // ── 字与入口：光波到了哪里，哪里才浮现 ──
    const glyphs = this.tGlyph.map((g) => easeOutCubic(remap(t, g - 0.04, g - 0.04 + T.title * 0.8)));
    const hits = this.tGlyph.map((g) => bump(remap(t, g - 0.08, g + 0.85)));
    ui.reveal({
      title: easeOutCubic(remap(t, this.tTitle, this.tTitle + T.title)),
      spine: easeInOutCubic(remap(t, this.tSpine, this.tSpine + T.spine)),
      foot: smooth(remap(t, this.tFoot, this.tFoot + T.foot)),
      glyphs,
      hits,
      latinHit: bump(remap(t, this.tTitle + 0.1, this.tTitle + 1.6)), // 光波扫过花体：轮廓上的流光亮一下
      write: easeInOutSine(remap(t, this.tWrite[0], this.tWrite[1])),
    });
    ui.showSkip(t < this.tEnd - 0.7 && this.rate === 1);
    if (t >= this.tEnd) this.finish();
  }

  applyQuick(t) {
    const { stage, sky, life, lumen, boot, ui } = this;
    const home = stage.home;
    const k = easeOutCubic(remap(t, 0, 1.0));
    stage.setCam({ ...home, s: home.s * lerp(0.94, 1, k) });
    boot.ignite();
    boot.threadAlpha(1 - remap(t, 0, 0.2));
    this.world.style.setProperty('--bg', smooth(remap(t, 0, 0.8)).toFixed(3));
    stage.setExposure(easeOutCubic(remap(t, 0.05, 0.8)), 0);
    life.awake = smooth(remap(t, 0.1, 0.8));
    life.lids = easeOutCubic(remap(t, 0.25, 0.7));
    life.hold = 0;
    life.flare = 0;
    const v = sky.vis;
    v.line = 0;
    v.open = 1;
    v.ring = 1;
    v.disc = easeOutCubic(remap(t, 0, 0.7));
    v.halo = easeOutCubic(remap(t, 0.05, 0.8));
    const at = (a, b) => smooth(remap(t, a, b));
    v.stars = at(0, 0.8);
    v.nebula = at(0, 0.9);
    v.fog = at(0.1, 0.9);
    v.bokeh = at(0.1, 0.9);
    v.rays = at(0.1, 0.9);
    v.cons = at(0.2, 1.0);
    v.threads = remap(t, 0.1, 1.0);
    v.embers = at(0.3, 1.0);
    v.moon = at(0.05, 0.85);
    v.ground = at(0.05, 0.85);
    sky.glow = 1;
    sky.hush = 0;
    sky.gather = 0;
    lumen.rim = at(0.15, 0.9);
    lumen.rimBoost = 0;
    lumen.glint = 0;
    lumen.faceGlow = 0;
    this.hushEl.style.opacity = '0';
    this.flareEl.style.opacity = '0';
    ui.reveal({
      title: easeOutCubic(remap(t, 0.1, 0.7)),
      spine: easeOutCubic(remap(t, 0.15, 0.75)),
      foot: smooth(remap(t, 0.35, 0.85)),
      write: easeInOutSine(remap(t, 0.12, 0.9)),
    });
    if (!this.woke && t >= 0.45) {
      this.woke = true;
      if (ui.wake) ui.wake();
    }
    if (t >= 1.0) this.finish();
  }

  finish() {
    const { cfg, stage, sky, life, lumen, world, boot, ui } = this;
    this.active = false;
    stage.setCam(stage.home);
    stage.setExposure(1, 0);
    life.awake = 1;
    life.lids = 1;
    life.hold = 0;
    life.flare = 0;
    world.style.opacity = '1';
    world.style.setProperty('--bg', '1');
    Object.assign(sky.vis, {
      line: 0, open: 1, ring: 1, disc: 1, halo: 1, stars: 1, nebula: 1, rays: 1, cons: 1, threads: 1, bokeh: 1, fog: 1, embers: 1, moon: 1, ground: 1,
    });
    sky.ground.wake();
    sky.ambient = true; // 首页常态：偶尔有流星、蝙蝠
    sky.glow = 1;
    sky.hush = 0;
    sky.gather = 0;
    sky.wakeConstellations();
    if (this.wave) sky.removeWave(this.wave);
    this.wave = null;
    lumen.rim = 1;
    lumen.rimBoost = 0;
    lumen.glint = 0;
    lumen.faceGlow = 0;
    this.hushEl.style.opacity = '0';
    this.flareEl.style.opacity = '0';
    ui.reveal({ title: 1, spine: 1, foot: 1 });
    ui.showSkip(false);
    if (!this.woke) {
      this.woke = true;
      if (ui.wake) ui.wake();
    }
    boot.hide();
    document.body.classList.remove('is-booting');
    document.body.classList.add('is-home');
    try {
      localStorage.setItem(cfg.seenKey, String(Date.now()));
    } catch {
      /* 隐私模式下写不进去也没关系 */
    }
  }
}
