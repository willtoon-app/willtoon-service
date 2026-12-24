// SPDX-License-Identifier: AGPL-3.0-only
// Rule (c) of the Hy4 -> Gemma 4 switch (src/box.js hy4Confirmed, src/projects.js boxTask): a text box a person
// confirmed while the project translated with Hy4 keeps Hy4's rate, whoever letters it, so the confirmed quote's "at
// most" holds across the switch: an Hy4 project confirmed, Hy4 out after some pages, switched to Gemma 4 and lettered
// to the end is charged the start and the confirmed quote, never more, and the Worker's own reckoning after it (the
// view's charge, the paid edit's terms) is that charge. Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, sendTask, sealFor, shownNext, pics, USER } from "../testlib/world.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";
import { hy4Confirmed, cleanBx } from "../src/box.js";

const job = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);
const used = (w, id) => (job(w, id) ? job(w, id).free_used + job(w, id).paid_used : 0);
const row = (w, id) => w.r2.json(`u/${USER}/jobs.json`).find((r) => r.id === id);
const detail = async (w, ch) => (await w.call("GET", `/api/projects/${ch.id}`)).data;
const check = (w, free) => w.supa._billingCheck({ p_free_per_month: free, p_since: "2026-11-01T00:00:00.000Z", p_keep_days: 14, p_read: 3, p_box: 2 });
function rng(seed) {   // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("hy4Confirmed: all of ok / oka while the project translates with Hy4, the row's count (bounded) after the switch, else none", () => {
  const z = (o) => ({ app: o, agent: 0, me: 0, choose: 0 });
  const bx = cleanBx({ v: 1, rd: z(3), q: z(12), qa: z(2), ok: z(12), oka: z(2), n: z(7), a: z(1), hy4: { rd: 3, n: 7, a: 1 } }, 3);
  assert.deepEqual([hy4Confirmed(bx, true).hy4.ok, hy4Confirmed(bx, true).hy4.oka], [12, 2]);
  assert.deepEqual([hy4Confirmed(bx, { n: 9, a: 1 }).hy4.ok, hy4Confirmed(bx, { n: 9, a: 1 }).hy4.oka], [9, 1]);
  assert.deepEqual([hy4Confirmed(bx, { n: 99, a: 99 }).hy4.ok, hy4Confirmed(bx, { n: 99, a: 99 }).hy4.oka], [12, 2], "never above ok / oka");
  assert.deepEqual([hy4Confirmed(bx, { n: 1, a: 5 }).hy4.ok, hy4Confirmed(bx, { n: 1, a: 5 }).hy4.oka], [1, 1], "oka never above ok");
  for (const k of [undefined, null, false, 0, "12", [12], { n: -1, a: 1.5 }]) {
    const h = hy4Confirmed(bx, k).hy4;
    assert.deepEqual([h.ok, h.oka], [0, 0], JSON.stringify(k));
  }
  assert.equal(hy4Confirmed(null, true), null);
  assert.equal(bx.hy4.ok, undefined, "a fresh object: the clean bx is not changed");
});

test("random Hy4 projects: confirmed, Hy4 out after some pages, switched, lettered to the end: charged the start + the confirmed quote, never more", async () => {
  let switched = 0, withSigns = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const R = rng(seed);
    const pct = [0, 30, 50, 70, 100][Math.floor(R() * 5)];
    const pages = Array.from({ length: 2 + Math.floor(R() * 4) }, () => ({ t: Math.floor(R() * 9), s: Math.floor(R() * 3) }));
    pages.forEach((p) => { p.s = Math.min(p.s, p.t); });
    const where = `seed ${seed} pct ${pct} pages ${JSON.stringify(pages)}`;
    const w = await makeWorld({ env: { BOX_BILLING: "1", HY4_TRANSLATOR: "1", PRICE_HY4_PCT: String(pct), FREE_CREDITS_PER_MONTH: "1000" } });
    const ch = await newProject(w, { files: pics(pages.length), options: { src: "ja", dst: "ko", translator: "hy4" } });
    assert.equal((await sendTask(w, ch, "start", {})).status, 200, where);
    const gpu = new BoxGpu(w, ch, pages, { hy4: true });
    await gpu.run();
    let d = await detail(w, ch);
    const read = d.box.credits;
    const q = d.box.quote;
    if (!q) continue;   // no text box to confirm: nothing of rule (c)
    const c = await w.call("POST", `/api/projects/${ch.id}/resume`, { body: { envelope: await sealFor(w, ch, "continue", { quote: { n: q.n, a: q.a } }),
      quote: { n: q.n, a: q.a, credits: q.credits } } });
    assert.equal(c.status, 200, `${where}: ${JSON.stringify(c.data)}`);
    await gpu.run(undefined, { failAfter: Math.floor(R() * pages.length) });
    d = await detail(w, ch);
    if (d.state === "done") continue;   // every page lettered before Hy4 went out
    const shown = await shownNext(w, ch, undefined, "next_switch");
    assert.deepEqual(shown, d.box.next, `${where}: the reading was Hy4's and every box left was confirmed at its rate`);
    const s = await w.call("POST", `/api/projects/${ch.id}/resume`, { body: { envelope: await sealFor(w, ch, "continue", {}), translator: "gemma", next: shown } });
    assert.equal(s.status, 200, `${where}: ${JSON.stringify(s.data)}`);
    assert.equal(row(w, ch.id).hy4_ok.n, q.n, where);
    switched++;
    await gpu.run();
    d = await detail(w, ch);
    assert.equal(d.state, "done", where);
    assert.ok(used(w, ch.id) <= read + q.credits, `${where}: charged ${used(w, ch.id)} > ${read} + ${q.credits}`);
    // (a settle never charges past its hold, so the Worker's own reckoning after the switch is checked too: the paid
    // edit's terms start from what the billed counts cost, at the rates rule (c) gives them)
    assert.equal(d.box.credits, used(w, ch.id), `${where}: the view's charge ${d.box.credits} is the ledger's ${used(w, ch.id)}`);
    assert.ok(d.box.extra && Math.ceil(d.box.extra.base / 100) === used(w, ch.id),
      `${where}: the paid edit's base ${JSON.stringify(d.box.extra)} reckons the charge ${used(w, ch.id)}`);
    if (pages.some((p) => p.s > 0)) withSigns++;
    if (pages.every((p) => p.s === 0)) assert.equal(used(w, ch.id), read + q.credits, `${where}: no art step: exactly the quote`);
    assert.equal(check(w, 1000).ok, true, `${where}: ${JSON.stringify(check(w, 1000))}`);
  }
  assert.ok(switched >= 15 && withSigns >= 8, `the switch ran in ${switched} of 40 seeds (${withSigns} with signs)`);
  console.log(`switched in ${switched} of 40 seeds, ${withSigns} with signs`);
});
