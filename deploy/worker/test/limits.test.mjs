// SPDX-License-Identifier: AGPL-3.0-only
// Limits on sealed uploads: pages per project (the page's count), sealed size per kind, each stored upload exactly its
// announced size, jobs at once, monthly free pages /
// credits, rate limit. The Worker cannot look inside a sealed file: the pipeline's max_pages is the last guard.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, startedProject, sendTask, statusWrites, pics, PAID_PAGES, USER } from "../testlib/world.mjs";
import { sealedSize, sealedMax, limitsFrom } from "../src/limits.js";

const MB = 1024 * 1024;
const create = (w, files, pages, extra = {}) =>
  w.call("POST", "/api/projects", { body: { options: { src: "ko", dst: "en" }, pages, files, ...extra } });
const list = (n, size = 100, kind = "page") => [...Array.from({ length: n }, (_, i) => ({ obj: `f${String(i + 1).padStart(3, "0")}`, size, kind })),
  { obj: "manifest", size: 200 }];

test("sealed sizes: the format's overhead (CRYPTO_FORMAT §8) on top of the plaintext limits", () => {
  assert.equal(sealedSize(0), 36);
  assert.equal(sealedSize(1), 37);
  assert.equal(sealedSize(MB), 20 + MB + 16);
  assert.equal(sealedSize(MB + 1), 20 + MB + 1 + 32);
  const L = limitsFrom({});
  assert.equal(sealedMax("page", L), 20 + 10 * MB + 160);
  assert.equal(sealedMax("archive", L), 20 + 300 * MB + 300 * 16);
});

test(`pages per project: 20 free, ${PAID_PAGES} with credits (the page's own count and the pictures listed)`, async () => {
  const w = await makeWorld();
  assert.equal((await create(w, list(20), 20)).status, 200);
  const r = await create(w, list(21), 21);
  assert.deepEqual([r.status, r.data.code, r.data.pages, r.data.max], [413, "too_many_pages", 21, 20]);
  const z = await create(w, list(1, 1000, "archive"), 25);
  assert.deepEqual([z.status, z.data.code, z.data.pages], [413, "too_many_pages", 25]);
  assert.equal((await create(w, list(3), 2)).data.code, "bad_pages");   // fewer pages than pictures listed
  w.supa.tables.credits_ledger.push({ user_id: USER, delta: 500, reason: "purchase:test", ref: "t1" });
  assert.equal((await create(w, list(PAID_PAGES), PAID_PAGES)).status, 200);
  const over = await create(w, list(PAID_PAGES + 1), PAID_PAGES + 1);
  assert.deepEqual([over.status, over.data.code, over.data.max], [413, "too_many_pages", PAID_PAGES]);
});

test("file size by kind, on the sealed size", async () => {
  const w = await makeWorld();
  const L = limitsFrom({});
  const at = (size, kind) => create(w, [{ obj: "f001", size, kind }, { obj: "manifest", size: 100 }], 1);
  assert.equal((await at(sealedMax("page", L), "page")).status, 200);
  const big = await at(sealedMax("page", L) + 1, "page");
  assert.deepEqual([big.status, big.data.code, big.data.max_mb], [413, "file_too_large", 10]);
  assert.equal((await at(50 * MB, "archive")).status, 200);
  assert.equal((await at(sealedMax("archive", L) + 1, "pdf")).data.max_mb, 300);
  const man = await create(w, [{ obj: "f001", size: 100, kind: "page" }, { obj: "manifest", size: sealedMax("manifest", L) + 1 }], 1);
  assert.deepEqual([man.data.code, man.data.max_mb], ["file_too_large", 1]);
});

test("an upload larger than its kind allows is refused at the start and removed", async () => {
  const w = await makeWorld();
  const ch = await newProject(w, { files: pics(1) });
  await w.r2.put(`in/${USER}/${ch.id}/f001`, new Uint8Array(sealedMax("page", limitsFrom({})) + 1));
  const s = await sendTask(w, ch, "start", {});
  assert.deepEqual([s.status, s.data.code, s.data.max_mb], [413, "upload_too_large", 10]);
  assert.deepEqual(w.r2.keys(`in/${USER}/${ch.id}/`), [`in/${USER}/${ch.id}/manifest`]);
});

test("an upload larger than its announced size (within its kind's limit) is refused at the start and removed", async () => {
  const w = await makeWorld();
  const ch = await newProject(w, { files: pics(1) });
  const f001 = `in/${USER}/${ch.id}/f001`;
  const announced = sealedSize(pics(1)[0].bytes.length);   // what create listed for f001 (as the page announces it)
  assert.equal((await w.r2.head(f001)).size, announced);
  assert.ok(announced + 1 < sealedMax("page", limitsFrom({})));
  await w.r2.put(f001, new Uint8Array(announced + 1));
  const s = await sendTask(w, ch, "start", {});
  assert.deepEqual([s.status, s.data.code], [413, "upload_too_large"]);
  assert.deepEqual(w.r2.keys(`in/${USER}/${ch.id}/`), [`in/${USER}/${ch.id}/manifest`]);
  assert.equal(w.modal.tasks.length, 0);
});

test("an upload shorter than its announced size counts as not arrived and is removed; the exact size then starts", async () => {
  const w = await makeWorld();
  const ch = await newProject(w, { files: pics(2) });
  const f002 = `in/${USER}/${ch.id}/f002`;
  const whole = new Uint8Array(await (await w.r2.get(f002)).arrayBuffer());
  await w.r2.put(f002, whole.slice(0, whole.length - 1));
  const s = await sendTask(w, ch, "start", {});
  assert.deepEqual([s.status, s.data.code, s.data.missing], [400, "uploads_missing", 1]);
  assert.deepEqual(w.r2.keys(`in/${USER}/${ch.id}/`), [`in/${USER}/${ch.id}/f001`, `in/${USER}/${ch.id}/manifest`]);
  assert.equal(w.modal.tasks.length, 0);
  await w.r2.put(f002, whole);   // the file sent again, whole (its link signs exactly this size)
  assert.equal((await sendTask(w, ch, "start", {})).status, 200);
  assert.equal(w.modal.tasks.length, 1);
});

test("the stored size must be the announced size: the manifest too", async () => {
  const w = await makeWorld();
  const ch = await newProject(w, { files: pics(1) });
  const man = `in/${USER}/${ch.id}/manifest`;
  const whole = new Uint8Array(await (await w.r2.get(man)).arrayBuffer());
  await w.r2.put(man, new Uint8Array([...whole, 0]));
  const s = await sendTask(w, ch, "start", {});
  assert.deepEqual([s.status, s.data.code], [413, "upload_too_large"]);
  assert.deepEqual(w.r2.keys(`in/${USER}/${ch.id}/`), [`in/${USER}/${ch.id}/f001`]);
});

test("jobs at once: 1 on the free plan", async () => {
  const w = await makeWorld();
  const a = await newProject(w);
  const b = await newProject(w);
  assert.equal((await sendTask(w, a, "start", {})).status, 200);
  const r = await sendTask(w, b, "start", {});
  assert.deepEqual([r.status, r.data.code, r.data.running, r.data.max], [429, "jobs_at_once", 1, 1]);
  w.advance(60);
  await statusWrites(w, a.id, { state: "done", n_pages: 2, n_done: 2 });
  assert.equal((await sendTask(w, b, "start", {})).status, 200);
});

test("monthly free pages, then credits; none left -> 402", async () => {
  const w = await makeWorld();
  for (const n of [20, 10]) {   // 30 free pages a month
    const ch = await startedProject(w, { files: pics(n), options: { src: "ko", dst: "en" } });
    w.advance(60);
    await statusWrites(w, ch.id, { state: "done", n_pages: n, n_done: n });
    await w.call("GET", `/api/projects/${ch.id}`);
  }
  const none = await create(w, list(1), 1);
  assert.deepEqual([none.status, none.data.code], [402, "no_pages_left"]);
  w.supa.tables.credits_ledger.push({ user_id: USER, delta: 5, reason: "purchase:test", ref: "t2" });
  await startedProject(w, { files: pics(3), options: { src: "ko", dst: "en", strip: false } });
  assert.equal(w.supa.balance(USER), 2);   // 3 credits held (3 separate pictures: 3 pages)
  const tooMany = await create(w, list(3), 3);
  assert.deepEqual([tooMany.status, tooMany.data.code, tooMany.data.pages, tooMany.data.available], [402, "not_enough_pages", 3, 2]);
  w.now = Date.UTC(2026, 11, 2, 0, 0, 0);   // next month: free pages again
  assert.equal((await create(w, list(3), 3)).status, 200);
});

test("credits held at start come back for pages not lettered", async () => {
  const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0" } });
  w.supa.tables.credits_ledger.push({ user_id: USER, delta: 10, reason: "purchase:test", ref: "t3" });
  const ch = await startedProject(w, { files: pics(4) });
  assert.equal(w.supa.balance(USER), 6);
  w.advance(60);
  await statusWrites(w, ch.id, { state: "failed", error_code: "fault", n_pages: 4, n_done: 1 });
  await w.call("GET", `/api/projects/${ch.id}`);
  assert.equal(w.supa.balance(USER), 9);   // 1 page lettered, 3 back
  await w.call("GET", `/api/projects/${ch.id}`);
  assert.equal(w.supa.balance(USER), 9);
});

test("an archive or a PDF: the whole allowance held, max_pages = the hold; the settle gives back the rest", async () => {
  const w = await makeWorld();
  const ch = await newProject(w, { files: [{ name: "vol.pdf", bytes: new Uint8Array(500), kind: "pdf" }], pages: 12 });
  assert.equal((await sendTask(w, ch, "start", {})).status, 200);
  assert.equal(w.supa.tables.jobs[0].free_held, 20);   // the page's 12 is a hint only: the Worker cannot count a PDF
  assert.equal(w.modal.tasks[0].max_pages, 20);
  w.advance(60);
  await statusWrites(w, ch.id, { state: "done", n_pages: 12, n_done: 12 });
  await w.call("GET", "/api/projects");
  assert.deepEqual([w.supa.tables.jobs[0].free_used, w.supa.tables.jobs[0].free_held], [12, 0]);
});

test("rate limit on project creates and starts (Rate Limiting binding, key = user)", async () => {
  const w = await makeWorld({ taskLimit: 2 });
  assert.equal((await create(w, list(1), 1)).status, 200);
  assert.equal((await create(w, list(1), 1)).status, 200);
  const r = await create(w, list(1), 1);
  assert.deepEqual([r.status, r.data.code], [429, "rate_limited_starts"]);
  assert.equal((await w.call("GET", "/api/projects")).status, 200);   // reading is not a start
});

test("bodies are limited: 64 KiB for every JSON body but a task's", async () => {
  const w = await makeWorld();
  const r = await w.call("PUT", "/api/keybox", { raw: JSON.stringify({ pad: "x".repeat(70 * 1024) }), headers: { "Content-Type": "application/json" } });
  assert.deepEqual([r.status, r.data.code, r.data.max_kb], [413, "body_too_large", 64]);
});
