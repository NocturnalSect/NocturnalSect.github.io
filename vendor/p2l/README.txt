PSD2Live Web 播放器（p2l.js + p2l_runtime.wasm）
================================================
来源：PSD2Live「导出 → web」(project_export_target, target=web, compiler 3.9.1)，p2l.js 文件头注明 MIT License。
没有修改过任何一个字节。

必须成套使用：p2l.js、p2l_runtime.wasm、assets/model/lamentlit.p2lrt 三者要来自同一次导出（同一个 compiler 版本）。
换模型 / 升级：在 PSD2Live 里重新「导出 → web」，把 p2l.js、p2l_runtime.wasm、*.p2lrt 一起覆盖进来，
然后核对 js/config.js 里的 model.landmarks（模型画布坐标）与 life.params（参数 ID）。

为什么不用 Cubism Core：本模型的 moc3 版本号是 6，Live2D 官方公开的 Cubism Core 5.1.0 只认到 5，
控制台会报 “The Core unsupport later than moc3 ver:[5]. This moc3 ver is [6].”。
