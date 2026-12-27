// SPDX-License-Identifier: AGPL-3.0-only
// "Empty the bubbles", off the page's own thread. The text finder (web/tools/find_text.onnx) runs right here on the visitor's
// device, by onnxruntime-web (web/tools/ort/); the picture is sent nowhere. This file alone is allowed to start it: web/_headers
// gives it its own policy, the page's stays as strict as every page's.
// In: { id, do: "ready" } · { id, do: "bubbles", px, w, h, ref } ("Translate one page": where the bubbles with words are, translate_core.mjs) · { id, do: "empty", px, w, h } · { id, do: "rub", px, w, h, mask, whole: [w, h] } (a cut-out of the page)
// Out: { load } while its own files come · { id, part } while it works · { id, ok: true, px, ... } · { id, ok: false, why }
import * as ort from "./ort/ort.wasm.min.mjs";
import { find, emptyAll, rub, unit } from "./empty_core.mjs";

const at = (f) => new URL(f, import.meta.url).href;
ort.env.wasm.numThreads = 1;                                      // more would need headers that the other parts of the site don't want
ort.env.wasm.wasmPaths = { mjs: at("./ort/ort-wasm-simd-threaded.mjs"), wasm: at("./ort/ort-wasm-simd-threaded.wasm") };
// their sizes, and how much of the bar each one is: what it weighs on the line, in MB (the first one comes packed)
const BIG = { "./ort/ort-wasm-simd-threaded.wasm": [14848852, 3.6], "./find_text.onnx": [4826518, 4.8] }, SUM = Object.values(BIG).reduce((a, [, b]) => a + b, 0);
let made = null, had = 0;
async function big(f) {
  const r = await fetch(at(f)); if (!r.ok) throw new Error("load " + r.status);
  const parts = [], rd = r.body.getReader();
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); had += value.length / BIG[f][0] * BIG[f][1]; self.postMessage({ load: Math.min(0.999, had / SUM) }); }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}
const finder = () => (made ||= (async () => {
  had = 0; const [wasm, net] = await Promise.all(Object.keys(BIG).map(big)); self.postMessage({ load: 1 }); ort.env.wasm.wasmBinary = wasm;
  return ort.InferenceSession.create(net, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
})().catch((e) => { made = null; throw e; }));

async function run(data, W, H) {
  const s = await finder(), out = await s.run({ [s.inputNames[0]]: new ort.Tensor("float32", data, [1, 3, H, W]) });
  return out[s.outputNames[0]].data;
}

let queue = Promise.resolve();
self.onmessage = ({ data: m }) => { queue = queue.then(() => work(m)); };

async function work(m) {
  try {
    if (m.do === "ready") { await finder(); return self.postMessage({ id: m.id, ok: true }); }
    const px = new Uint8ClampedArray(m.px);
    if (m.do === "rub") {
      const any = rub(px, m.w, m.h, new Uint8Array(m.mask), unit(...m.whole));
      return self.postMessage({ id: m.id, ok: true, any, px: px.buffer }, [px.buffer]);
    }
    await finder(); self.postMessage({ id: m.id, part: 0.1 });
    const text = await find(px, m.w, m.h, run, (p) => self.postMessage({ id: m.id, part: 0.1 + 0.7 * p }));
    if (m.do === "bubbles") { const { bubbles } = await import("./translate_core.mjs"); return self.postMessage({ id: m.id, ok: true, ...bubbles(px, m.w, m.h, text, m.ref) }); }
    const r = emptyAll(px, m.w, m.h, text);
    self.postMessage({ id: m.id, ok: true, ...r, px: px.buffer }, [px.buffer]);
  } catch (e) {
    self.postMessage({ id: m.id, ok: false, why: String(e?.message || e).slice(0, 200) });
  }
}
