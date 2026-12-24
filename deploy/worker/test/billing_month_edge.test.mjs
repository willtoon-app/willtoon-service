// SPDX-License-Identifier: AGPL-3.0-only
// Reproduction: the month edge. A box project started on the last day of a month and confirmed on the first of
// the next takes no free credits of the new month (design §6, projects.js boxMeans 735-740: available = bought only), so the
// confirm is paid from bought credits while the account box shows the new month's free credits in full. The page says so
// only when it refuses (402 continue_needs_credits, box_cloud.js 208); when bought credits cover it, nothing in the view or
// the quote dialog says the confirm takes bought credits instead of the free ones shown. Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, sendTask, sealFor, pics, USER } from "../testlib/world.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";

const job = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);

test("B5: started 30 Nov 23:30 UTC, confirmed 1 Dec 00:30 - the account shows 100 free credits, the confirm takes 100 bought ones, and the view says so (box.old)", async () => {
  const w = await makeWorld({ env: { BOX_BILLING: "1" }, now: Date.UTC(2026, 10, 30, 23, 30, 0), onSale: true });
  w.supa.tables.credits_ledger.push({ id: 9901, user_id: USER, delta: 200, reason: "purchase:polar", job_id: null,
    ref: "polar:ord_9901", created_at: new Date(w.now - 86400000).toISOString() });
  const b = await newProject(w, { files: pics(10) });
  assert.equal(b.create.status, 200, JSON.stringify(b.create.data));
  assert.equal((await sendTask(w, b, "start", {})).status, 200);
  const gpu = new BoxGpu(w, b, Array.from({ length: 10 }, () => ({ t: 5, s: 0 })));
  await gpu.run();   // the reading (110 credits, November's free ones), then the rest at the quote
  w.advance(3600);   // 1 December 00:30 UTC
  const a = (await w.call("GET", "/api/account")).data;
  const view = (await w.call("GET", `/api/projects/${b.id}`)).data;
  const q = view.box.quote;
  console.log("1 Dec: account", JSON.stringify({ free_left: a.free_left, available: a.available }), "quote", JSON.stringify(q));
  const c = await w.call("POST", `/api/projects/${b.id}/resume`, { body: { envelope: await sealFor(w, b, "continue", { quote: { n: q.n, a: q.a } }),
    quote: { n: q.n, a: q.a, credits: q.credits } } });
  assert.equal(c.status, 200, JSON.stringify(c.data));
  const j = job(w, b.id);
  console.log("the confirm's hold:", JSON.stringify({ free_held: j.free_held, paid_held: j.paid_held }), "view box keys:", Object.keys(view.box).join(","));
  assert.ok(j.paid_held === 0 || view.box.old === true,
    `the account showed ${a.free_left} free credits; the confirm held ${j.paid_held} bought credits and the view had no word of it`);
});
