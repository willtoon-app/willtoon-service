// SPDX-License-Identifier: AGPL-3.0-only
// Reproduction: the quote dialog's lines do not add up to its total. web/box_cloud.js boxQuoteRender 315-318
// shows "{pages} pages read · {credits} credits (already charged)" (b.credits), "{q.new} text boxes (1 credit each)",
// "{q.new_a} signs or sound effects in the art (2 credits each)" and "At most {q.credits} credits"
// (web/box_cloud_i18n.js 18-25: the unit prices are fixed words). But q.new counts the signs too (box.js quoteOf: q.app
// = every box), a sign costs BOX x ART in all (2), not 1 + 2; an Hy4 project's box costs pct.hy4 % of a credit; and the
// total holds parts no line shows. This test reads the view the page renders and adds the lines as a person would.
// Fixed: the view's quote carries `parts`, the dialog's lines in whole credits ({k, n, credits}; the text
// boxes without the signs, the signs at BOX x ART each, the pages read now, the failed pages read again), which add up
// to the total exactly; `pct` names the Hy4 rate every line is at; the dialog shows only those lines (box_cloud.js).
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, sendTask, pics } from "../testlib/world.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";

const detail = async (w, ch) => (await w.call("GET", `/api/projects/${ch.id}`)).data;
// what the dialog's lines add up to for a person reading them (the "already charged" line is not in the total)
const linesSay = (q) => q.parts.reduce((s, p) => s + p.credits, 0);

async function quoteOf(env, pages, options = {}) {
  const w = await makeWorld({ env });
  const ch = await newProject(w, { files: pics(pages.length), options: { src: "ja", dst: "ko", ...options } });
  assert.equal((await sendTask(w, ch, "start", { title: "made-up" })).status, 200);
  await new BoxGpu(w, ch, pages, { hy4: options.translator === "hy4" }).run();
  return (await detail(w, ch)).box;
}

test("B4a: signs - the lines' prices add up to the total (list 2: 2 credits a box, a sign too): 13 text + 3 signs = 32", async () => {
  const b = await quoteOf({ BOX_BILLING: "1" }, [{ t: 8, s: 1 }, { t: 5, s: 0 }, { t: 0, s: 2 }]);
  console.log("B4a quote:", JSON.stringify(b.quote), "lines add up to", linesSay(b.quote));
  assert.equal(linesSay(b.quote), b.quote.credits, "the dialog's lines must add up to its total");
  // 16 boxes x 2 = 32 (the 3 signs at 1 art box each, so 2 too); the reading and the setup were the start's
  assert.deepEqual(b.quote.parts, [{ k: "text", n: 13, credits: 26 }, { k: "art", n: 3, credits: 6 }]);
  assert.equal(b.quote.credits, 32);
  assert.equal(b.quote.pct, undefined);
  assert.equal(b.quote.round, undefined);
});

test("B4b: an Hy4 project at 45 % - '13 text boxes', the line carries the one rounding and the total says 12", async () => {
  const b = await quoteOf({ BOX_BILLING: "1", HY4_TRANSLATOR: "1", PRICE_HY4_PCT: "45" }, [{ t: 8, s: 0 }, { t: 5, s: 0 }], { translator: "hy4" });
  console.log("B4b quote:", JSON.stringify(b.quote), "lines add up to", linesSay(b.quote));
  assert.equal(linesSay(b.quote), b.quote.credits, "the dialog's lines must add up to its total");
  // (45 %, not 50 %: under list 2 a box is 2 credits, so at 50 % every line is whole and the rounding is never shown)
  // 2 pages read at 45 %: ceil(2.7) = 3, + 80 setup = 83 paid; the target ceil(45 % x (6 + 26)) = ceil(14.4) = 15, + 80
  // = 95; the line 12 (11.7 before the one rounding): round 1
  assert.deepEqual(b.quote.parts, [{ k: "text", n: 13, credits: 12 }]);
  assert.equal(b.quote.pct, 45);
  assert.equal(b.quote.round, 1);
});
