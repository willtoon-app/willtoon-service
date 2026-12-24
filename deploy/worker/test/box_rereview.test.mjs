// SPDX-License-Identifier: AGPL-3.0-only
// The box rule's rework (N1 – N3), as Worker cases. N1: an idle give-back that meets an open hold does
// nothing, and the row's record is then left as it was, so the next read gives the reading back. N2: the
// Start / ▶ Continue numbers of an unknown page count are the ones the click takes (up_to 0 where the click refuses).
// N3: a known page count shows the reading the start holds (the pictures), not the page's count. Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, sendTask, pics, USER } from "../testlib/world.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";

const ON = { BOX_BILLING: "1" };
const job = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);
const held = (w, id) => (job(w, id) ? job(w, id).free_held + job(w, id).paid_held : 0);
const used = (w, id) => (job(w, id) ? job(w, id).free_used + job(w, id).paid_used : 0);
const detail = async (w, ch) => (await w.call("GET", `/api/projects/${ch.id}`)).data;
const check = (w, free = 100) => w.supa._billingCheck({ p_free_per_month: free, p_since: "2026-11-01T00:00:00.000Z", p_keep_days: 14, p_read: 3, p_box: 2 });
const arch = (s) => [{ name: "c.cbz", bytes: new TextEncoder().encode(`made-up archive ${s}`), kind: "archive" }];
const quiet = async (fn) => {
  const saved = console.error;
  console.error = () => {};
  try { return await fn(); } finally { console.error = saved; }
};
const PAGES3 = [{ t: 8, s: 1 }, { t: 5, s: 0 }, { t: 0, s: 2 }];

/** The probe: a project at its quote whose two pages a free task then marks failed; race = a hold opened meanwhile
 *  that is closed with nothing used (a continue whose send failed). */
async function atRestWithFailedPages(race) {
  const w = await makeWorld({ env: ON });
  const ch = await newProject(w, { files: pics(3), options: { src: "ja", dst: "ko" } });
  assert.equal((await sendTask(w, ch, "start", { title: "made-up" })).status, 200);
  const gpu = new BoxGpu(w, ch, PAGES3);
  await gpu.run();
  await detail(w, ch);   // settled at the quote: the reading of 3 pages (9)
  if (race) w.supa.holdNamed({ p_user: USER, p_job: ch.id, p_credits: 19, p_free_per_month: 100, p_since: "2026-11-01T00:00:00.000Z", p_engine: "a" });
  gpu.pages[0].failed = gpu.pages[1].failed = true;
  await gpu.write("failed", { error_code: "fault" });
  await quiet(() => detail(w, ch));   // the idle give-back (meets the open hold when race)
  if (race) await w.supa._settleCredits({ p_user: USER, p_job: ch.id, p_used: 0, p_pages: null, p_boxes: null, p_back: false });
  const d = await quiet(() => detail(w, ch));
  return { w, used: used(w, ch.id), held: held(w, ch.id), shown: d.box.credits };
}

test("N1: an idle give-back that meets an open hold leaves the record as it was; once that hold closed unused, the reading comes back", async () => {
  const control = await atRestWithFailedPages(false);
  assert.deepEqual([control.used, control.held, control.shown], [83, 0, 83]);
  const race = await atRestWithFailedPages(true);
  assert.deepEqual([race.used, race.held, race.shown], [83, 0, 83], "the ledger and the page say the same: 83");
  assert.equal(check(race.w).ok, true, JSON.stringify(check(race.w)));
});

test("N2: an unknown page count: Start and ▶ Continue show up_to 0 with what the click needs where the click refuses", async () => {
  // Start: an archive of 3 pages by the page's hint (89 credits); 172 free credits read 30 pages (30 x 3 + 80 = 170),
  // the free plan's 20 a project of them (140); then another project holds 86: 86 left, one page (83) would fit
  const w = await makeWorld({ env: { ...ON, FREE_CREDITS_PER_MONTH: "172" } });
  const ch = await newProject(w, { files: arch("a"), pages: 3 });
  assert.deepEqual(ch.create.data.start, { credits: 140, up_to: 20 });
  const other = await newProject(w, { files: pics(2) });
  assert.equal((await sendTask(w, other, "start", {})).status, 200);
  assert.equal(held(w, other.id), 86);
  assert.deepEqual((await detail(w, ch)).box.next, { credits: 89, up_to: 0 }, "1 page would fit (83 of the 86 left), but the click needs the hint's 89");
  const s = await sendTask(w, ch, "start", {});
  assert.deepEqual([s.status, s.data.code, s.data.credits], [402, "not_enough_credits", 89]);
  // ▶ Continue: the same project shape, started, never picked up, then the account is short in the same way
  const v = await makeWorld({ env: { ...ON, FREE_CREDITS_PER_MONTH: "172" } });
  const c = await newProject(v, { files: arch("b"), pages: 3 });
  assert.equal((await sendTask(v, c, "start", {})).status, 200);
  v.advance(36 * 60);
  assert.deepEqual([(await detail(v, c)).state, used(v, c.id), (await detail(v, c)).box.next], ["failed", 0, { credits: 140, up_to: 20 }]);
  const o2 = await newProject(v, { files: pics(2) });
  assert.equal((await sendTask(v, o2, "start", {})).status, 200);
  assert.deepEqual((await detail(v, c)).box.next, { credits: 89, up_to: 0 });
  const r = await sendTask(v, c, "continue");
  assert.deepEqual([r.status, r.data.code, r.data.credits], [402, "not_enough_credits", 89]);
});

test("N3: a known page count shows the reading of its pictures, what the start holds, whatever page count the page sent", async () => {
  const w = await makeWorld({ env: ON });
  const ch = await newProject(w, { files: pics(2), pages: 3 });
  assert.deepEqual(ch.create.data.start, { credits: 86, up_to: null });
  assert.deepEqual((await detail(w, ch)).box.next, { credits: 86, up_to: null });
  assert.equal((await sendTask(w, ch, "start", {})).status, 200);
  assert.equal(held(w, ch.id), 86);
});
