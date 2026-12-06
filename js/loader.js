// 加载：真实字节进度，没有任何假进度、没有最短等待。
// 流程：并行下载 wasm + rig（按字节上报）→ 实例化 wasm → 解析 rig、解码贴图并上传 GPU → 完成。
import { P2LPlayer } from '../vendor/p2l/p2l.js';

async function readAll(response, onBytes) {
  if (!response.body) {
    const buf = new Uint8Array(await response.arrayBuffer());
    onBytes(buf.length);
    return buf;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
    onBytes(value.length);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/**
 * @param {HTMLCanvasElement} canvas 角色画布
 * @param {object} model CONFIG.model
 * @param {(p:number)=>void} onProgress 0..1，单调不回退
 */
export async function loadPlayer(canvas, model, onProgress = () => {}) {
  const urls = [model.wasm, model.rig];
  const responses = await Promise.all(urls.map((u) => fetch(u)));
  for (const r of responses) if (!r.ok) throw new Error(`${r.url} → HTTP ${r.status}`);

  let total = responses.reduce((a, r) => a + (Number(r.headers.get('content-length')) || 0), 0);
  if (!total) total = model.approxBytes;

  const DOWNLOAD = 0.9; // 下载占 90%；其余是真实的「实例化 + 贴图解码上传」
  let got = 0;
  let shown = 0;
  const report = (p) => {
    shown = Math.max(shown, Math.min(p, 1));
    onProgress(shown);
  };
  const [wasm, rig] = await Promise.all(
    responses.map((r) =>
      readAll(r, (n) => {
        got += n;
        report(Math.min(got / total, 0.999) * DOWNLOAD);
      }),
    ),
  );
  report(DOWNLOAD);
  const { instance } = await WebAssembly.instantiate(wasm, {});
  report(DOWNLOAD + 0.03);
  const player = await P2LPlayer.fromBytes(canvas, instance.exports, rig); // 解析 rig + 解码贴图 + 上传 GPU
  report(1);
  return player;
}
