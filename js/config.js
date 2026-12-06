// ═════════════════════════════════════════════════════════════
//  Lamentlit · 站点配置 —— 想改什么，基本都在这一个文件里
//  保存后刷新页面即可看到效果（不需要构建）。
//  ① 站点文字  ② 模型与坐标  ③ 角色在页面里的位置  ④ 动作映射  ⑤ 入口  ⑥ 出场  ⑦ 光  ⑧ 背景
// ═════════════════════════════════════════════════════════════
export const CONFIG = {
  /* ① 站点文字 ───────────────────────────────────────────── */
  profile: {
    documentTitle: '凄煌的浅眠屿 ✦ Lamentlit', // 标签页上的名字（中间是一颗四角星）
    // 标题（v10「海报」，第 24 轮定下；怎么排的见 js/title.js）：
    //   上   title[0] + title[1]：「凄煌」「的」（思源宋体）；右边两行小字 lines（Cormorant Garamond），小月跟在第一行后面
    //   下   title[2]：「浅眠屿」（仙人掌古典宋）放到最大；script：Hypnagos（Pinyon Script，玫瑰红）像签名一样压在右下角
    //   「浅」右上那一点是外白内红的菱形、最下面那一横去掉；「屿」中间那一横飞成流星的拖尾（这几处只认「浅」「屿」这两个字）
    // 光标移到标题上时：字上泛起淡淡的光、两颗菱形亮起来、流星头闪一下，停一会儿她会浅浅一笑（main.js 的 titleHover）。
    // 改了中文以后要重新生成字体子集（原型项目里的 tools/make-display-font.mjs）；不然新字会用系统字体显示。
    title: ['凄煌', '的', '浅眠屿'],
    script: 'Hypnagos',              // 浅眠屿的英文名：签名（Pinyon Script）
    lines: ['VESPER', 'LAMENTLIT’S'], // 「凄煌的」右边的两行小字
    nameZh: '凄煌',                  // 角色名
    nameLatin: 'LAMENTLIT',          // 角色的英文名
    reading: '',                     // 读音（v8 去掉了）；留空则不显示
    kicker: '',                      // 副标（v8 去掉了）；留空则不显示
    legal: '让时间停在这个无烛的夜晚吧', // 页脚小字；留空则不显示
  },

  /* ② 模型与坐标 ─────────────────────────────────────────── */
  // 换模型：重新用 PSD2Live「导出 → web」，把得到的 .p2lrt 覆盖下面的 rig 文件即可
  // （同时更新 vendor/p2l 里的 p2l.js 与 p2l_runtime.wasm，三者必须同一版本）。
  model: {
    wasm: 'vendor/p2l/p2l_runtime.wasm',
    rig: 'assets/model/lamentlit.p2lrt',
    approxBytes: 17013712, // 两个文件的大致体积，仅在服务器不返回 Content-Length 时用来估算进度
    // 以下坐标都是「模型画布像素」（本模型画布为 2112 × 3092，原点在左上）。
    landmarks: {
      headBox: [337, 87, 1755, 1315], // 含龙角的头部包围盒 [左, 上, 右, 下]：构图以它为准
      face: [1075, 930],              // 视线的参考点（双眼与鼻梁之间）
      eyes: [[894, 928], [1257, 907]],// 两只眼睛的中心（画面左、画面右）：出场睁眼时的那一闪光落在这里
      faceZone: [330, 470],           // 脸部椭圆半径 [rx, ry]：光标拖尾经过这里会自动淡掉
      headZone: [740, 660, 1046, 700],// 点击可触发表情的区域：椭圆 [rx, ry, 中心x, 中心y]
      ring: [1046, 760, 716],         // 背后那轮暗月：[中心x, 中心y, 半径]
    },
    // 两只虹膜的网格名（画面左、画面右）：睁眼时的光落在这里，并跟着视线走。换了模型找不到时，退回到上面的 eyes 坐标。
    irisMeshes: ['IrisFullL', 'IrisFullR'],
    // 两只眼白的网格名（画面左、画面右）：它的上下沿就是眼睛此刻露在外面的那一段。
    // 瞳孔里映出的小光不会越过它（不会跑到睫毛、眼皮上）。找不到时就不做这层限制。
    scleraMeshes: ['ScleraL', 'ScleraR'],
  },

  /* ③ 角色在页面里的位置与大小 ───────────────────────────── */
  // v7：露出整张立绘——从发顶一直到腰间的系带（手臂也在画面里），人物更靠近画面中间。
  composition: {
    show: [20, 2850],    // 要露出的纵向范围（模型画布的 y）：从发顶到画布底边（腰带就在底边上）
    top: 0.035,          // 发顶落在视口高度的这个位置
    bottom: 1.006,       // 画布底边落在这里：略低于视口底边，立绘被裁开的那条直边永远不会露出来
    centerX: 0.51,       // 她的中心（头部中心）落在视口宽度的这个位置（v2 – v6 是 0.655）
    bodyX: [200, 1900],  // 她（连同散开的头发）在模型画布上的左右范围，用来判断会不会撞到左侧的字
    maxWidth: 0.72,      // 窄窗口保护：她最多占视口宽度的这个比例
    textGap: 60,         // 头发最多可以伸到左侧文字栏下面多少像素（再多就把她往右让）
    edgeMargin: 20,      // 右侧至少留出的边距（像素）
  },
  // 背景（星空、星座、垂丝、浮光、地面的雾）仍按 v2 – v6 的构图摆放，不跟着人物缩小：否则星星会挤在一起、垂丝变短。
  skyFrame: { headFraction: 0.645, top: 0.04, centerX: 0.655, maxHeadWidth: 0.58, edgeMargin: 28 },

  /* ④ 动作映射 ───────────────────────────────────────────── */
  // 该模型没有 motion / expression 文件，所有动作都由下面的「参数」驱动。
  // 换了模型只要改这张 ID 对照表。
  life: {
    params: {
      angleX: 'ParamAngleX', angleY: 'ParamAngleY', angleZ: 'ParamAngleZ',
      eyeLOpen: 'ParamEyeLOpen', eyeROpen: 'ParamEyeROpen',
      eyeLSmile: 'ParamEyeLSmile', eyeRSmile: 'ParamEyeRSmile',
      eyeBallX: 'ParamEyeBallX', eyeBallY: 'ParamEyeBallY',
      browL: 'ParamBrowLY', browR: 'ParamBrowRY',
      mouthForm: 'ParamMouthForm', mouthOpen: 'ParamMouthOpenY',
      bodyX: 'ParamBodyAngleX', bodyY: 'ParamBodyAngleY', bodyZ: 'ParamBodyAngleZ',
      breath: 'ParamBreath',
    },
    gaze: {
      eyeX: 0.88, eyeY: 0.72,          // 眼球最大偏转（-1..1 范围内的比例）
      headX: 25, headY: 15, headRoll: 4.5, // 头部最大转角（度）
      bodyX: 6, bodyY: 3, bodyRoll: 1.6,   // 身体最大转角（度）
      eyeLambda: 15, headLambda: 4.2, bodyLambda: 2.3, // 跟随速度：眼 > 头 > 身体
      eyeRange: 0.16,   // 光标离脸多远（占视口高度）时眼睛转到极限
      headRange: 0.58,  // 光标离脸多远（占视口短边）时头转到极限
      idleAfter: 5.5,   // 光标静止多少秒后她开始自己看向别处
    },
    idle: { breathSeconds: 3.9, sway: 1 }, // sway：待机摇摆强度倍率（0 = 完全静止）
    blink: { min: 2.3, max: 6.0, doubleChance: 0.14 },
    wake: { headDown: 11, headRoll: 5, eyeDown: 0.55 }, // 出场时「低头初醒」的幅度
    reactionMemory: 8, // 点击间隔小于多少秒算「连续点击」，会切换到下一种表情
    doze: { after: 28 }, // 浅眠：光标、键盘多久没有动静（秒），她就慢慢睡着；一有动静就醒。0 = 关
    // 点击头部触发的表情。add = 在当下姿态上叠加；mul = 把某只眼的睁开程度乘以系数。
    // eyeL = 角色的左眼（画面右侧那只）。
    reactions: [
      { name: '浅笑', attack: 0.26, hold: 1.7, release: 0.9,
        add: { mouthForm: 0.95, eyeLSmile: 0.5, eyeRSmile: 0.5, browL: 0.25, browR: 0.25, angleY: -3, angleZ: 3.2, eyeBallY: 0.1 } },
      { name: '眨眼', attack: 0.16, hold: 1.5, release: 0.7,
        add: { mouthForm: 0.9, browL: 0.4, angleZ: -3.6, angleY: 1.5 }, mul: { eyeL: 0 } },
      { name: '阖目', attack: 0.34, hold: 2.1, release: 1.0,
        add: { mouthForm: 0.8, eyeLSmile: 1, eyeRSmile: 1, angleY: -5.5, angleZ: 2 }, mul: { eyeL: 0.04, eyeR: 0.04 } },
    ],
  },

  /* ⑤ 入口 ───────────────────────────────────────────────── */
  // 名称、目标路径、开放状态都在这里。
  //   open: true  → 点击后（淡出）跳转到 href
  //   open: false → 点击后线会颤动，并显示 say 里的提示；不会跳 404
  // y 是入口在屏幕上的纵向位置（占视口高度）。
  nav: [
    { id: 'inventory', zh: '背包', en: 'INVENTORY', href: 'inventory/', open: false, y: 0.535, say: '都塞给雇员了。' },
    { id: 'journal',   zh: '笔记', en: 'JOURNAL',   href: 'journal/',   open: true,  y: 0.625, say: '笔记尚未写下。' },       // v9.3 开放：手记写在 journal/entries.js
    { id: 'gpose',     zh: '留影', en: 'GPOSE',     href: 'gpose/',     open: true,  y: 0.715, say: '底片仍在显影。' },        // v9.2 开放：照片登记在 gpose/gallery.js
    { id: 'about',     zh: '关于', en: 'ABOUT',     href: 'about/',     open: true,  y: 0.805, say: '还在慢慢写。' }, // v9.2 开放：内容在 about/profile.js
  ],
  navText: { closed: '尚未开放', keyHint: '按 1 – 4 直达' },

  /* ⑥ 出场 ───────────────────────────────────────────────── */
  // 眸 → 圆光 → 她 → 一眼：加载的细线是一道竖着的瞳缝，载满后像眼睛一样睁开成圆光；
  // 她在圆光里从逆光剪影被照亮、抬头、睁眼——那一闪之前整个画面先屏住一口气，
  // 之后光从眼里漫过她的脸与头发，化成一圈光波：点亮圆环（从肩后向上合成一顶光冠）、星空、星座、垂丝，
  // 光波到了哪里，哪里的标题与入口才浮现。
  intro: {
    seenKey: 'lamentlit:intro-seen:v10', // 记在浏览器里：第一次来看完整出场，之后直接进首页（index.html 开头的小脚本里也写着这个键名，改的时候一起改）
    skipButton: false, // 右上角的「跳过」按钮：false = 不显示（v9.3 第 21 轮），按 Enter / Space / Esc 照样能跳过；改成 true 它就回来
    startScale: 0.6,  // 起始镜头：圆光只有首页时的这么大（缓缓推近到 1）
    lineHeight: 0.40, // 加载细线的长度（占视口高度），与 index.html 里的 --slit-h 一致
    t: {              // 时间轴（秒）；每一段都和前后重叠，没有「切」
      open: [0.1, 1.6],    // 瞳缝睁开成圆环（月面从缝里透出来）
      dolly: [0.0, 4.2],   // 镜头缓缓推近（圆环一卷成就开始，中间不停顿）
      slide: [1.4, 4.2],   // 圆光从画面中央滑向首页的位置
      moon: [0.05, 2.4],   // 月面：圆环一卷成就开始在环里慢慢显出来（原来要等 0.35 秒，接手时会停一下）
      halo: [1.35, 2.9],   // 圆光外圈的光晕
      sky: [1.0, 3.8],     // 星野、星云、射线、垂丝…依次浮现（星座要等光波来点亮）
      figure: [1.4, 3.5],  // 她从逆光的剪影被照亮
      wake: [2.65, 4.05],  // 抬头
      hush: [3.1, 3.95],   // 睁眼之前：画面四周暗下来、光晕收一下、火星向她聚拢——屏住一口气
      eyes: [3.3, 4.15],   // 睁眼（先半睁，再睁开）
      flash: 4.0,          // 眼中那一闪的峰值；光波从这一刻出发
      wave: 1.9,           // 光波扩散到画面最远的角要多久
      title: 0.95,         // 光波到达标题以后，标题显现用多久
      spine: 1.1,          // 光波到达左侧以后，红线垂下用多久
      foot: 0.6,           // 时钟、页脚
      end: 6.4,            // 最晚在这一刻落定（光波没到的也直接就位）
    },
  },

  /* ⑦ 光 ─────────────────────────────────────────────────── */
  // 圆光保持 v2 那种淡淡的亮度：这里的效果只会让它更暗一点（呼吸），不会更亮。0 = 关掉。
  light: {
    breathe: 0.06,    // 圆光随她的呼吸起伏：呼气时暗下去一点点，吸满时回到 v2 的亮度
    // 光标是夜里的一盏小灯（不碰她的轮廓）：
    reflect: 1,       //   · 她看向光标时，两只瞳孔里各映出一点菱形的小光（光标本身也是一枚菱形）
    lantern: 1,       //   · 光标周围的夜空被淡淡照亮：雾里浮起一团微光，近处的星星亮起来，火星慢慢向它聚拢
    echo: true,       // 点击头部时，圆光与星空跟着「回应」一下（一圈很淡的涟漪）
    rim: 0,           // 逆光描边（v5 用的是 1.8）：0 = 关；想要回来就改成 1 – 2
    rimWidth: 5,      // 逆光描边的宽度（像素，按 1080p 计）
  },

  /* ⑧ 背景 ───────────────────────────────────────────────── */
  // 各层的强度倍率，0 = 关掉。圆光（背后的暗月）本身不在这里，它始终存在。
  background: {
    nebula: 1,         // 星云：缓慢漂移的冷、暖两层雾
    rays: 1,           // 从圆光向外的射线
    starsET: 1,        // 星空按艾欧泽亚的日子换（第 25 轮）：每个 ET 日（现实约 70 分钟）一片新的星空，同一天里所有人看到的都一样；
                       // 过了 ET 0 点，旧的慢慢淡出、新的慢慢浮现。0 = 永远是同一片（星座、月亮、垂丝不管这个开关，一直不变）
    constellations: 1, // 三组星座：鳞（菱形串）、线（一道红线）、羽
    threads: 1,        // 垂丝：从顶端垂下的细线，光标掠过会被推开（左侧文字后面也有一组，挂着小月牙和四角星）
    bokeh: 1,          // 前景虚焦的浮光
    fog: 1,            // 地面的雾
    moon: 1,           // 月亮：右上方的一弯新月（暗面隐约可见），偶尔有薄云飘过；海面上铺着它的碎光
    gothic: 1,         // 浅眠屿：海、海平线上的小岛与尖塔、右边岛上的大教堂（窗里有灯）、倒影与涟漪、她身后的石栏杆
    lighthouse: 1,     // 左边礁石上的灯塔：光束慢慢扫过海面，正对着你时亮一闪
    boats: 1,          // 偶尔一只挑着灯的小船，慢慢划过远处的海面
    candles: 1,        // 栏杆上的蜡烛（光标划过时火苗会歪一下）
    cat: 1,            // 栏杆上的黑猫（会眨眼、会看光标；她睡着时它也眯眼）
    bats: 1,           // 偶尔一只小蝙蝠从月亮前飞过（点一下月亮也会飞出一只）
    meteors: 1,        // 偶尔划过的流星
  },
};
