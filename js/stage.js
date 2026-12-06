// 舞台：镜头（对准模型画布上的哪一点、放大多少）+ 把「生命」参数写进模型并绘制。
// 镜头用四个量描述：fx,fy = 模型画布上的焦点；ax,ay = 焦点落在屏幕的哪个像素；s = 每个模型像素对应多少 CSS 像素。
import { clamp, lerp } from './util.js';

export class Stage {
  constructor(canvas, player, cfg, life) {
    this.canvas = canvas;
    this.player = player;
    this.cfg = cfg;
    this.life = life;
    this.rig = { w: player.width, h: player.height };
    // 运行时自带的眨眼 / 呼吸 / 视线全部关掉，统一由 life.js 驱动（才能和出场、点击表情配合）
    player.behaviors(0);
    this.cam = { fx: 0, fy: 0, ax: 0, ay: 0, s: 1 };
    this.home = { fx: 0, fy: 0, ax: 0, ay: 0, s: 1 };
    this.par = { x: 0, y: 0 }; // 指针视差（像素），由 main 平滑后写入
    this._exposure = 1;
    this._bloom = 0;
    // 两只虹膜的网格：睁眼时的光要落在瞳孔上，并且跟着视线走（取网格的实时顶点）；找不到就退回到配置里的固定坐标
    const ids = player.meshIds || [];
    this.irisMesh = (cfg.model.irisMeshes || []).map((id) => ids.indexOf(id));
    this.scleraMesh = (cfg.model.scleraMeshes || []).map((id) => ids.indexOf(id));
    this.irisOut = [{ x: 0, y: 0, r: 1, mx: 0, my: 0 }, { x: 0, y: 0, r: 1, mx: 0, my: 0 }];
    this.textRight = 0; // 左侧文字栏的右边界（像素），由 main 写入：人物不会挤到字底下去
    this._masked = false;
    this.W = innerWidth;
    this.H = innerHeight;
    this.resize();
    this.setCam(this.home);
  }

  resize() {
    this.W = innerWidth;
    this.H = innerHeight;
    this.home = this.computeHome(this.W, this.H);
    this.skyHome = this.computeSkyHome(this.W, this.H);
  }

  /**
   * 首页常态的镜头（v7）：从发顶到画布底边（腰带）整段放进视口，画布底边压在视口底边下面一点点；
   * 她的中心在 centerX；窄窗口里按宽度收缩，并且往右让，不让身体挤到左侧的字底下。
   * 焦点仍是头部中心（视线、点击头部等都以它为准）。
   */
  computeHome(W, H) {
    const k = this.cfg.composition;
    const [hx0, hy0, hx1, hy1] = this.cfg.model.landmarks.headBox;
    const fx = (hx0 + hx1) / 2;
    const fy = (hy0 + hy1) / 2;
    const [y0, y1] = k.show;
    const [bx0, bx1] = k.bodyX;
    let s = (H * (k.bottom - k.top)) / (y1 - y0);
    s = Math.min(s, (W * k.maxWidth) / (bx1 - bx0));
    const minAx = this.textRight - k.textGap + (fx - bx0) * s; // 左缘不越过文字栏太多
    const maxAx = W - k.edgeMargin - (bx1 - fx) * s;           // 右缘留在视口里
    const ax = Math.min(Math.max(W * k.centerX, minAx), Math.max(maxAx, W * 0.5));
    // 纵向按底边对齐：宽度受限而缩小时，多出来的空间留在头顶，裁开的直边仍然压在视口底下
    const ay = H * k.bottom - (y1 - fy) * s;
    return { fx, fy, ax, ay, s };
  }

  /** 背景的「参考镜头」：仍是 v2 – v6 的构图（头部占视口高度 64.5%、偏右），星空、星座、垂丝按它摆放，不跟着人物缩小 */
  computeSkyHome(W, H) {
    const k = this.cfg.skyFrame;
    const [x0, y0, x1, y1] = this.cfg.model.landmarks.headBox;
    const headW = x1 - x0;
    const headH = y1 - y0;
    let s = (H * k.headFraction) / headH;
    s = Math.min(s, (W * k.maxHeadWidth) / headW);
    const half = (headW * s) / 2 + k.edgeMargin;
    const ax = clamp(W * k.centerX, Math.min(half, W / 2), Math.max(W - half, W / 2));
    const fx = (x0 + x1) / 2;
    const fy = (y0 + y1) / 2;
    return { fx, fy, ax, ay: H * k.top + (fy - y0) * s, s };
  }

  /** 首页时她右缘（含头发）在屏幕上的横坐标：月亮要让开她 */
  figureRight() {
    const h = this.home;
    return h.ax + (this.cfg.composition.bodyX[1] - h.fx) * h.s;
  }

  /** 首页时她左缘（含头发）在屏幕上的横坐标：海上的灯塔摆在她左边 */
  figureLeft() {
    const h = this.home;
    return h.ax + (this.cfg.composition.bodyX[0] - h.fx) * h.s;
  }

  setCam(c) {
    Object.assign(this.cam, c);
  }

  /**
   * 出场时她从暗处显形：e = 0 全黑不可见，1 = 正常（用画布的 CSS 滤镜实现，不碰模型本身）。
   * bloom（0..1）是睁眼那一闪之后「血色回到她身上」：红发、红瞳短暂更艳一点，再慢慢回落。
   */
  setExposure(e, bloom = 0) {
    e = clamp(e);
    bloom = clamp(bloom);
    if (e === this._exposure && bloom === this._bloom) return;
    this._exposure = e;
    this._bloom = bloom;
    const c = this.canvas;
    if (e >= 0.999 && bloom < 0.002) {
      c.style.filter = '';
      c.style.opacity = '';
      return;
    }
    const b = (0.04 + 0.96 * e * e) * (1 + 0.05 * bloom);
    const sat = (0.55 + 0.45 * e) * (1 + 0.24 * bloom);
    c.style.filter = `brightness(${b.toFixed(3)}) saturate(${sat.toFixed(3)})`;
    c.style.opacity = e >= 0.999 ? '' : clamp(e * 6).toFixed(3);
  }

  /**
   * 两只虹膜此刻在屏幕上的位置与半径（画面左边那只在前）：{ x, y, r（屏幕像素）, mx, my（模型坐标）}。
   * 取自模型里虹膜网格这一帧的顶点，所以眼珠转到哪、头偏到哪，光就跟到哪。
   */
  irisScreen() {
    const E = this.cfg.model.landmarks.eyes;
    for (let i = 0; i < 2; i++) {
      const o = this.irisOut[i];
      const m = this.irisMesh[i];
      let x = E[i][0];
      let y = E[i][1];
      let r = 56;
      if (m >= 0) {
        const v = this.player.meshVertices(m);
        let x0 = Infinity;
        let y0 = Infinity;
        let x1 = -Infinity;
        let y1 = -Infinity;
        for (let k = 0; k < v.length; k += 2) {
          if (v[k] < x0) x0 = v[k];
          if (v[k] > x1) x1 = v[k];
          if (v[k + 1] < y0) y0 = v[k + 1];
          if (v[k + 1] > y1) y1 = v[k + 1];
        }
        if (x1 > x0) {
          x = (x0 + x1) / 2;
          y = (y0 + y1) / 2;
          r = (x1 - x0) / 2;
        }
      }
      const [sx, sy] = this.screenOf(x, y);
      o.x = sx;
      o.y = sy;
      o.r = r * this.cam.s;
      o.mx = x;
      o.my = y;
    }
    return this.irisOut;
  }

  /**
   * 第 i 只眼（0 = 画面左，1 = 画面右）此刻露在外面的那一段：取模型横坐标 mx 左右 half 以内的眼白网格顶点，
   * 返回它们的上沿、下沿（模型坐标 y）与整只眼白的左右边界。眼睛半闭时眼白网格会跟着变窄，所以这也是「此刻」的开口。
   * 找不到网格时返回 null。
   */
  eyeOpening(i, mx, half) {
    const m = this.scleraMesh ? this.scleraMesh[i] : -1;
    if (m == null || m < 0) return null;
    const v = this.player.meshVertices(m);
    let top = Infinity;
    let bottom = -Infinity;
    let left = Infinity;
    let right = -Infinity;
    for (let k = 0; k < v.length; k += 2) {
      const x = v[k];
      const y = v[k + 1];
      if (x < left) left = x;
      if (x > right) right = x;
      if (Math.abs(x - mx) <= half) {
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
    return bottom > top ? { top, bottom, left, right } : null;
  }

  /** 两眼的中点（屏幕像素）：睁眼那一闪、光波都从这里出发 */
  eyeCenter() {
    const [l, r] = this.irisScreen();
    return [(l.x + r.x) / 2, (l.y + r.y) / 2];
  }

  /** 首页镜头下，模型坐标 → 屏幕像素（不含视差）：用来预先算好光波到达各处的时间 */
  homeScreenOf(x, y) {
    const h = this.home;
    return [h.ax + (x - h.fx) * h.s, h.ay + (y - h.fy) * h.s];
  }

  /** 把当前镜头写进 p2l 播放器的 view（缩放 + 平移） */
  applyCam() {
    const { cam, rig, par } = this;
    const W = this.canvas.clientWidth || this.W;
    const H = this.canvas.clientHeight || this.H;
    const fit0 = Math.min(W / rig.w, H / rig.h);
    const v = this.player.view;
    v.zoom = cam.s / fit0;
    v.x = cam.ax + par.x - W / 2 - (cam.fx - rig.w / 2) * cam.s;
    v.y = cam.ay + par.y - H / 2 - (cam.fy - rig.h / 2) * cam.s;
    this.maskCut(H);
  }

  /**
   * 立绘在画布底边被直直裁开。首页时这条边压在视口底下看不见；出场推镜头时如果它升进了画面，
   * 就让她的下半截在这条边之前柔和地淡出去（CSS 遮罩），不露出一道生硬的直线。
   */
  maskCut(H) {
    const { cam, rig, par } = this;
    const cut = cam.ay + par.y + (rig.h - cam.fy) * cam.s; // 画布底边在屏幕上的 y
    const show = H + 2 - cut;
    const st = this.canvas.style;
    if (show > 0.5) {
      const fade = Math.min(180, 60 + show);
      const m = `linear-gradient(to bottom, #000 ${(cut - fade).toFixed(1)}px, transparent ${cut.toFixed(1)}px)`;
      st.maskImage = m;
      st.webkitMaskImage = m;
      this._masked = true;
    } else if (this._masked) {
      st.maskImage = '';
      st.webkitMaskImage = '';
      this._masked = false;
    }
  }

  /** 模型画布坐标 → 屏幕 CSS 像素（含指针视差） */
  screenOf(x, y) {
    const { cam, par } = this;
    return [cam.ax + par.x + (x - cam.fx) * cam.s, cam.ay + par.y + (y - cam.fy) * cam.s];
  }

  /** 脸在屏幕上的位置与椭圆半径 */
  faceScreen() {
    const L = this.cfg.model.landmarks;
    const [x, y] = this.screenOf(L.face[0], L.face[1]);
    return { x, y, rx: L.faceZone[0] * this.cam.s, ry: L.faceZone[1] * this.cam.s };
  }

  /** 屏幕上的点是否落在「头部」（点击可触发表情）里 */
  inHeadZone(px, py) {
    const [rx, ry, cx, cy] = this.cfg.model.landmarks.headZone;
    const [sx, sy] = this.screenOf(cx, cy);
    const dx = (px - sx) / (rx * this.cam.s);
    const dy = (py - sy) / (ry * this.cam.s);
    return dx * dx + dy * dy <= 1;
  }

  /** 每帧：写参数 → 更新（含物理）→ 绘制 */
  frame(dt) {
    const params = this.life.update(dt);
    for (const id in params) this.player.setParameter(id, params[id]);
    this.player.update(dt);
    this.applyCam();
    this.player.draw();
  }
}
