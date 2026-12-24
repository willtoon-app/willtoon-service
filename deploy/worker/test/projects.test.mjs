// SPDX-License-Identifier: AGPL-3.0-only
// The project routes of the encrypted dialect (CONTRACT §5.2) end to end against the in-memory fakes: create (sealed
// sizes, object names) -> key -> sealed uploads -> start {envelope} -> the task JSON; status.json; the fake pipeline
// opening what the page sealed; file links; tasks refused while active; replays; other users; "..".
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, startedProject, sendTask, sealFor, runLastTask, statusWrites, accountOf, pics, WT, USER, OTHER, ORIGIN }
  from "../testlib/world.mjs";
import { ID_RE } from "../src/projects.js";
import { limitsFrom } from "../src/limits.js";

const done = async (w, ch, extra = {}) => {
  w.advance(60);
  await statusWrites(w, ch.id, { state: "done", n_pages: 2, n_done: 2, ...extra });
};

test("GET /api/info: public, CORS for the page's origin only, limits laid over, the pipeline key", async () => {
  const w = await makeWorld();
  const r = await w.call("GET", "/api/info", { token: "" });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.deepEqual(Object.keys(r.data.langs), ["ja", "ko", "en", "zh-hans"]);
  assert.equal(r.data.limits.pages_per_job, 20);
  assert.deepEqual(r.data.features.crypto, { v: 1, pipeline: { kid: w.pipeKey.kid, pub: w.pipeKey.pub }, build: "test" });
  // the keep length the page's "deleted on" date is made from: the Worker's own (14 days), never one built into info.json
  assert.equal(r.data.features.keep_days, 14);
  assert.equal(limitsFrom({}).keepDays, 14);
  const wk = await makeWorld({ info: { ...w.info, features: { ...w.info.features, keep_days: 99 } } });
  assert.equal((await wk.call("GET", "/api/info", { token: "" })).data.features.keep_days, 14);
  const pre = await w.handle(new Request("https://api.example.test/api/projects", { method: "OPTIONS",
    headers: { Origin: ORIGIN, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "authorization, content-type" } }), w.env);
  assert.equal(pre.status, 204);
  assert.match(pre.headers.get("Access-Control-Allow-Methods"), /DELETE/);
  const evil = await w.call("GET", "/api/info", { headers: { Origin: "https://evil.example.test" } });
  assert.equal(evil.status, 403);
  assert.equal(evil.data.code, "origin_refused");
  assert.equal(evil.headers.get("Access-Control-Allow-Origin"), null);
});

test("GET /api/info: features.agent only when RELAY_URL is set (an https origin, or it + /mcp)", async () => {
  const w = await makeWorld();
  assert.equal((await w.call("GET", "/api/info", { token: "" })).data.features.agent, undefined);
  for (const [v, want] of [["https://relay.example.test", "https://relay.example.test/mcp"],
    ["https://relay.example.test/mcp/", "https://relay.example.test/mcp"], ["https://relay.example.test:8443", "https://relay.example.test:8443/mcp"],
    ["http://relay.example.test", undefined], ["http://127.0.0.1:8790", "http://127.0.0.1:8790/mcp"], ["https://relay.example.test/other", undefined], ["", undefined]]) {
    w.env.RELAY_URL = v;
    const r = await w.call("GET", "/api/info", { token: "" });
    assert.equal(r.status, 200);
    assert.deepEqual(r.data.features.agent, want === undefined ? undefined : { url: want }, v);
    assert.equal(r.data.features.cloud, true);   // the other features stay as built
  }
});

test("GET /api/info: features.edits only when MULTI_PAGE_EDITS is \"1\", \"2\" or \"3\", edits_full from \"2\", redo_pages with \"3\" (off by default; built-in ones are not passed on)", async () => {
  const w = await makeWorld();
  const get = async () => (await w.call("GET", "/api/info", { token: "" })).data;
  assert.equal((await get()).features.edits, undefined);
  for (const [v, want, full, redo] of [["1", true], [" 1 ", true], ["2", true, true], [" 2 ", true, true], ["3", true, true, true],
    [" 3 ", true, true, true], ["0"], [""], ["true"], ["yes"], ["4"], ["12"], ["23"]]) {
    w.env.MULTI_PAGE_EDITS = v;
    const d = await get();
    assert.equal(d.features.edits, want, JSON.stringify(v));
    assert.equal(d.features.edits_full, full, JSON.stringify(v));
    assert.equal(d.features.redo_pages, redo, JSON.stringify(v));
    assert.equal(d.features.cloud, true);   // the other features stay as built
  }
  // an info.json that would carry its own edits does not switch it on: only the Worker's setting does
  const w2 = await makeWorld({ info: { ...w.info, features: { ...w.info.features, edits: true, edits_full: true, redo_pages: true } } });
  assert.equal((await w2.call("GET", "/api/info", { token: "" })).data.features.edits, undefined);
  assert.equal((await w2.call("GET", "/api/info", { token: "" })).data.features.edits_full, undefined);
  assert.equal((await w2.call("GET", "/api/info", { token: "" })).data.features.redo_pages, undefined);
  w2.env.MULTI_PAGE_EDITS = "1";
  assert.equal((await w2.call("GET", "/api/info", { token: "" })).data.features.edits, true);
  // the switch tells the page which task it may send; the Worker's routes stay the same either way (no new route)
  w.env.MULTI_PAGE_EDITS = "1";
  assert.equal((await w.call("POST", "/api/projects/c-none/edits", { body: {} })).status, 404);
});

test("GET /api/time: the Worker's clock in Unix seconds", async () => {
  const w = await makeWorld();
  const r = await w.call("GET", "/api/time", { token: "" });
  assert.deepEqual(r.data, { now: Math.floor(w.now / 1000) });
});

test("every /api route but info and time needs a valid sign-in; errors are {error, code}", async () => {
  const w = await makeWorld();
  const r = await w.call("GET", "/api/projects", { token: "" });
  assert.equal(r.status, 401);
  assert.equal(r.data.code, "signin_missing");
  assert.match(r.data.error, /sign in/);
  assert.equal((await w.call("GET", "/api/projects", { token: "a.b.c" })).data.code, "signin_invalid");
  const nf = await w.call("GET", "/api/nothing");
  assert.equal(nf.status, 404);
  assert.deepEqual(nf.data, { error: "no such address", code: "not_found" });
});

test("create -> presigned PUTs per object name; key once; list and detail before the start", async () => {
  const w = await makeWorld();
  const ch = await newProject(w, { upload: false });
  const c = ch.create.data;
  assert.match(c.id, ID_RE);
  assert.deepEqual(c.uploads.map((u) => u.obj), ["f001", "f002", "manifest"]);
  const u = new URL(c.uploads[0].url);
  assert.equal(u.host, "acct0.r2.cloudflarestorage.com");
  assert.equal(u.pathname, `/bucket0/in/${USER}/${c.id}/f001`);
  assert.equal(u.searchParams.get("X-Amz-SignedHeaders"), "content-length;content-type;host");   // the announced size is signed
  assert.equal(u.searchParams.get("X-Amz-Expires"), "900");
  assert.deepEqual(c.uploads[2].headers, { "Content-Type": "application/octet-stream" });
  // the key is stored once; the row carries the sealed title
  const again = await w.call("PUT", `/api/projects/${c.id}/key`, { body: { key: ch.wrapped } });
  assert.equal(again.status, 409);
  assert.equal(again.data.code, "key_exists");
  assert.deepEqual(w.r2.json(`ch/${USER}/${c.id}/key.json`), ch.wrapped);
  const l = await w.call("GET", "/api/projects");
  assert.deepEqual(Object.keys(l.data).sort(), ["current", "jobs", "queue"]);
  const j = l.data.jobs[0];
  assert.equal(j.id, c.id);
  assert.equal(typeof j.title_enc, "string");
  assert.equal(j.title, undefined);
  const acct = w.accounts.get(USER);
  assert.equal(await WT.decryptText(acct.ak, j.title_enc, { user: USER, ctx: `title:${c.id}` }), "Made-up project");
  assert.equal(j.n_pages, 2);
  assert.equal(j.n_done, 0);
  for (const k of ["files", "keyed", "seen", "task_at", "held", "started"]) assert.equal(j[k], undefined, k);
  const d = await w.call("GET", `/api/projects/${c.id}`);
  assert.equal(d.data.state, "queued");
  assert.equal(d.data.note_code, "waiting_uploads");
  assert.deepEqual(d.data.key, ch.wrapped);
  assert.equal(d.data.detail, null);
  assert.equal(d.data.title_enc, j.title_enc);
  // the start before the uploads are there
  const s = await sendTask(w, ch, "start", { title: "Made-up project" });
  assert.equal(s.status, 400);
  assert.deepEqual([s.data.code, s.data.missing], ["uploads_missing", 3]);
  assert.equal(w.modal.tasks.length, 0);
});

test("create refuses what is not §5.2: names, kinds, sizes, no manifest, no page count, links", async () => {
  const w = await makeWorld();
  const ok = [{ obj: "f001", size: 100, kind: "page" }, { obj: "manifest", size: 100 }];
  const create = (files, extra = {}) => w.call("POST", "/api/projects", { body: { options: { src: "ja", dst: "ko" }, pages: 1, files, ...extra } });
  assert.equal((await create(ok)).status, 200);
  for (const [files, code, extra] of [
    [[{ obj: "001.png", size: 100, kind: "page" }, ok[1]], "bad_object_name"],
    [[{ obj: "../x", size: 100, kind: "page" }, ok[1]], "bad_object_name"],
    [[{ obj: "f001", size: 100, kind: "picture" }, ok[1]], "bad_kind"],
    [[{ obj: "f001", size: 10, kind: "page" }, ok[1]], "bad_file_size"],
    [[{ obj: "f001", size: 100, kind: "page" }, { obj: "f001", size: 100, kind: "page" }, ok[1]], "duplicate_object"],
    [[ok[0]], "no_manifest"],
    [[ok[1]], "no_files"],
    [[], "no_files"],
    [ok, "bad_pages", { pages: 0 }],
    [ok, "bad_pages", { pages: "2" }],
    [ok, "links_off", { urls: "https://example.test/project" }],
    [ok, "bad_options", { options: [1] }],
  ]) {
    const r = await create(files, extra);
    assert.equal(r.data.code, code, JSON.stringify([files, extra, r.data]));
    assert.ok(r.status >= 400 && r.status < 500);
  }
});

test("the text finder: the form's off choice reaches the task's options", async () => {
  // 🔍 options.finder (transapp/worker/finder.py; on by default). The hosted page has the same switch as the local app,
  // and a task's options are what the GPU class hands to the core. Made-up material only, one project (a second start
  // while one runs is refused 429 jobs_at_once, by design).
  const w = await makeWorld();
  assert.equal((await w.call("GET", "/api/settings")).data.form.finder, true, "default on, as in the local app");
  await w.call("PUT", "/api/settings", { body: { form: { finder: false } } });
  const ch = await newProject(w);
  assert.equal((await sendTask(w, ch, "start", { title: "Made-up project" })).status, 200);
  assert.equal(w.modal.tasks.at(-1).options.finder, false, "a project made while the form is off sends finder:false");
  assert.equal(w.modal.tasks.at(-1).options.sfx, false, "…and the other options still travel beside it");
});

test("start -> the task JSON of §5.2, the envelope passed on untouched; first status.json; pages held", async () => {
  const w = await makeWorld();
  const ch = await newProject(w);
  const s = await sendTask(w, ch, "start", { title: "Made-up project" });
  assert.equal(s.status, 200, JSON.stringify(s.data));
  assert.equal(w.modal.tasks.length, 1);
  const t = w.modal.tasks[0];
  assert.deepEqual(Object.keys(t).sort(), ["action", "envelope", "job", "max_pages", "options", "user"]);
  assert.deepEqual({ ...t, envelope: undefined }, {
    user: USER, job: ch.id, action: "start", envelope: undefined,
    options: { src: "ja", dst: "ko", rtl: true, font: "round", direction: "horizontal", size: 1, caps: false,
      honorifics: "drop", sfx: false, picture: true, finder: true, art_text: "all", model: "", ocr: "" },
    max_pages: 2,   // two pictures of a source without strips: two pages, the 2 held
  });
  assert.deepEqual(t.envelope, s.envelope);
  assert.equal(w.modal.headers[0]["Modal-Key"], "wk-test");
  assert.equal(w.r2.json(`ch/${USER}/${ch.id}/status.json`).state, "queued");
  const row = w.supa.tables.jobs[0];
  assert.equal(row.status, "held");
  assert.equal(row.free_held, 2);
  assert.equal(row.engine, "a");
  const again = await sendTask(w, ch, "start", { title: "x" });
  assert.equal(again.data.code, "started_already");
  // before the pipeline's first write: busy
  const e = await sendTask(w, ch, "edit", { page: "001", units: [] });
  assert.equal(e.status, 409);
  assert.equal(e.data.code, "busy");
  const d = await w.call("GET", `/api/projects/${ch.id}`);
  assert.equal(d.data.state, "queued");
  assert.equal(d.data.note_code, "starting");
});

test("a whole project through the fake pipeline: it opens the envelope and the uploads; the page opens what it wrote", async () => {
  const w = await makeWorld();
  const ch = await startedProject(w);
  await runLastTask(w);
  assert.deepEqual(w.pipe.runs.at(-1), { job: ch.id, action: "start", ok: true });
  const d = await w.call("GET", `/api/projects/${ch.id}`);
  assert.equal(d.data.state, "done");
  assert.equal(d.data.n_pages, 2);
  assert.equal(d.data.n_done, 2);
  assert.ok(d.data.rev >= 3);
  const u = new URL(d.data.detail.url);
  assert.equal(u.pathname, `/bucket0/ch/${USER}/${ch.id}/detail.enc`);
  const acct = await accountOf(w);
  const ck = await WT.openProjectKey(acct.ak, d.data.key, { user: USER, job: ch.id });
  const det = await WT.decryptJSON(ck, w.r2.objects.get(`ch/${USER}/${ch.id}/detail.enc`).bytes, { job: ch.id, name: "detail.enc" });
  assert.equal(det.title, "Made-up project");
  assert.deepEqual(det.pages.map((p) => p.src), ["001.png", "002.png"]);
  const src = await WT.decryptBytes(ck, w.r2.objects.get(`ch/${USER}/${ch.id}/src/001.png`).bytes, { job: ch.id, name: "src/001.png" });
  assert.deepEqual(src, pics(2)[0].bytes);
  // settled once when first seen final
  assert.equal(w.supa.tables.jobs[0].status, "settled");
  assert.equal(w.supa.tables.jobs[0].free_used, 2);
  // an edit: the lines ride in the envelope only
  w.advance(5);
  const e = await sendTask(w, ch, "edit", { page: "001", units: [{ id: 1, tr: "a new made-up line" }] });
  assert.equal(e.status, 200, JSON.stringify(e.data));
  assert.deepEqual(e.data, { queued: 1, tasks_left_today: 98 });   // (the day's tasks left: the start and this one of 100)
  assert.equal(JSON.stringify(w.modal.tasks.at(-1)).includes("a new made-up line"), false);
  assert.equal((await w.call("GET", `/api/projects/${ch.id}`)).data.state, "queued");
  w.advance(5);
  await runLastTask(w);
  const d2 = await w.call("GET", `/api/projects/${ch.id}`);
  assert.equal(d2.data.state, "done");
  assert.ok(d2.data.rev > d.data.rev);
  const det2 = await WT.decryptJSON(ck, w.r2.objects.get(`ch/${USER}/${ch.id}/detail.enc`).bytes, { job: ch.id, name: "detail.enc" });
  assert.equal(det2.pages[0].units[0].tr, "a new made-up line");
});

test("envelopes: passed on once; another project's, another action's, an old one, an unknown key: refused", async () => {
  const w = await makeWorld();
  const ch = await startedProject(w);
  await runLastTask(w);
  w.advance(5);
  await w.call("GET", `/api/projects/${ch.id}`);
  const env = await sealFor(w, ch, "redo", { page: "001", what: "read" });
  const r1 = await sendTask(w, ch, "redo", {}, { envelope: env });
  assert.equal(r1.status, 200);
  await runLastTask(w);
  w.advance(5);
  const r2 = await sendTask(w, ch, "redo", {}, { envelope: env });
  assert.equal(r2.status, 409);
  assert.equal(r2.data.code, "envelope_reused");
  assert.equal(w.modal.tasks.length, 2);
  const other = await newProject(w);
  const wrongJob = await sealFor(w, other, "redo", { page: "001", what: "read" });   // sealed for the other project
  assert.equal((await sendTask(w, ch, "redo", {}, { envelope: wrongJob })).data.code, "envelope_mismatch");
  const wrongAction = await sealFor(w, ch, "edit", { page: "001", units: [] });
  assert.equal((await sendTask(w, ch, "redo", {}, { envelope: wrongAction })).data.code, "envelope_mismatch");
  const old = await sealFor(w, ch, "redo", { page: "001", what: "read" }, { t: Math.floor(w.now / 1000) - 601 });
  const ro = await sendTask(w, ch, "redo", {}, { envelope: old });
  assert.deepEqual([ro.data.code, ro.data.max_age_s], ["envelope_expired", 600]);
  const ahead = await sealFor(w, ch, "redo", { page: "001", what: "read" }, { t: Math.floor(w.now / 1000) + 61 });
  assert.equal((await sendTask(w, ch, "redo", {}, { envelope: ahead })).data.code, "envelope_future");
  const fresh = await sealFor(w, ch, "redo", { page: "001", what: "read" });
  const r3 = await w.call("POST", `/api/projects/${ch.id}/redo`, { body: { envelope: { ...fresh, kid: "0123456789abcdef" } } });
  assert.equal(r3.data.code, "envelope_key");
  // (one that was sent is known first, also when its key has gone since: the page must not seal it anew)
  assert.equal((await w.call("POST", `/api/projects/${ch.id}/redo`, { body: { envelope: { ...env, kid: "0123456789abcdef" } } })).data.code, "envelope_reused");
  assert.equal((await w.call("POST", `/api/projects/${ch.id}/redo`, { body: { page: "001" } })).data.code, "bad_envelope");
  // one that was never sent is too old after 10 minutes; a sent one is still known then (a day: test/lost_answer.test.mjs)
  w.advance(11 * 60);
  assert.equal((await sendTask(w, ch, "redo", {}, { envelope: fresh })).data.code, "envelope_expired");
  assert.equal((await sendTask(w, ch, "redo", {}, { envelope: env })).data.code, "envelope_reused");
  assert.equal(w.modal.tasks.length, 2);
});

test("the envelope a pipeline cannot open ends as failed with a code (no content)", async () => {
  const w = await makeWorld();
  const ch = await newProject(w);
  const env = await sealFor(w, ch, "start", { title: "x" });
  const s = await sendTask(w, ch, "start", {}, { envelope: env });
  assert.equal(s.status, 200);
  w.advance(601);   // the GPU was busy: the task waited too long before the job opened it
  await runLastTask(w);
  const d = await w.call("GET", `/api/projects/${ch.id}`);
  assert.equal(d.data.state, "failed");
  assert.equal(d.data.error_code, "envelope_expired");
});

test("a start without the project key, or after 20 minutes: refused; never-finished uploads show as failed", async () => {
  const w = await makeWorld();
  const ch = await newProject(w, { key: false });
  assert.equal((await sendTask(w, ch, "start", {})).data.code, "no_key");
  const ch2 = await newProject(w, { upload: false });
  w.advance(19 * 60);
  assert.equal((await w.call("GET", `/api/projects/${ch2.id}`)).data.state, "queued");
  w.advance(2 * 60);
  const d = await w.call("GET", `/api/projects/${ch2.id}`);
  assert.deepEqual([d.data.state, d.data.error_code], ["failed", "upload_incomplete"]);
  assert.equal((await sendTask(w, ch2, "start", {})).data.code, "upload_incomplete");
  const l = await w.call("GET", "/api/projects");
  assert.equal(l.data.jobs.find((j) => j.id === ch2.id).state, "failed");
  assert.equal(w.modal.tasks.length, 0);
});

test("a stale active status.json shows as failed (no_news); a task never picked up (not_picked_up)", async () => {
  const w = await makeWorld();
  const ch = await startedProject(w);
  w.advance(31 * 60);                                     // the GPU job may wait 1800 s for a free card: still starting
  const dw = await w.call("GET", `/api/projects/${ch.id}`);
  assert.equal(dw.data.state, "queued");
  w.advance(5 * 60);
  const d0 = await w.call("GET", `/api/projects/${ch.id}`);
  assert.deepEqual([d0.data.state, d0.data.error_code], ["failed", "not_picked_up"]);
  await statusWrites(w, ch.id, { state: "translating", n_pages: 2 });
  w.advance(31 * 60);
  const d = await w.call("GET", `/api/projects/${ch.id}`);
  assert.deepEqual([d.data.state, d.data.error_code], ["failed", "no_news"]);
});

test("list rows carry error_code and note_code: a failed project's reason without opening it; old rows read once", async () => {
  const w = await makeWorld();
  const ch = await startedProject(w);
  w.advance(60);
  await statusWrites(w, ch.id, { state: "failed", n_pages: 2, n_done: 1, error_code: "translator_failed", note_code: "Not A Code" });
  const l = await w.call("GET", "/api/projects");
  const row = l.data.jobs.find((j) => j.id === ch.id);
  assert.deepEqual([row.state, row.error_code, row.note_code, row.n_done], ["failed", "translator_failed", "", 1]);
  // kept in jobs.json: a later list (the row is final, not read again) still has it
  const again = (await w.call("GET", "/api/projects")).data.jobs.find((j) => j.id === ch.id);
  assert.equal(again.error_code, "translator_failed");
  // a failed row written before the rows carried codes: the list reads its status.json once and fills them in
  const key = `u/${USER}/jobs.json`;
  const rows = JSON.parse(await (await w.r2.get(key)).text()).map((r) => {
    const { error_code, note_code, ...rest } = r;
    return rest;
  });
  await w.r2.put(key, JSON.stringify(rows));
  const old = (await w.call("GET", "/api/projects")).data.jobs.find((j) => j.id === ch.id);
  assert.equal(old.error_code, "translator_failed");
  const stored = JSON.parse(await (await w.r2.get(key)).text()).find((r) => r.id === ch.id);
  assert.equal(stored.error_code, "translator_failed");
  // a done project: empty codes
  const ch2 = await startedProject(w);
  await done(w, ch2);
  const r2 = (await w.call("GET", "/api/projects")).data.jobs.find((j) => j.id === ch2.id);
  assert.deepEqual([r2.state, r2.error_code, r2.note_code], ["done", "", ""]);
});

test("status.json passes only its clear fields, each checked", async () => {
  const w = await makeWorld();
  const ch = await startedProject(w);
  w.advance(60);
  await statusWrites(w, ch.id, { state: "done", n_pages: 2, n_done: 2, note_code: "A sentence with Words", error: "a sentence", title: "x" });
  const d = await w.call("GET", `/api/projects/${ch.id}`);
  assert.equal(d.data.note_code, "");
  assert.equal(d.data.error, undefined);
  assert.equal(d.data.title, undefined);
});

test("file route: {url, expires} with Accept: application/json, else 302; names of the pipeline only; ?token= nowhere", async () => {
  const w = await makeWorld();
  const ch = await startedProject(w);
  const r = await w.call("GET", `/api/projects/${ch.id}/file/out/001.png?v=5`, { headers: { Accept: "application/json" } });
  assert.equal(r.status, 200);
  assert.equal(r.data.expires, 3600);
  assert.equal(new URL(r.data.url).pathname, `/bucket0/ch/${USER}/${ch.id}/out/001.png`);
  const s = await w.call("GET", `/api/projects/${ch.id}/file/src/002.jpg`);
  assert.equal(s.status, 302);
  assert.equal(new URL(s.headers.get("Location")).pathname, `/bucket0/ch/${USER}/${ch.id}/src/002.jpg`);
  assert.equal((await w.call("GET", `/api/projects/${ch.id}/file/src/002`)).data.code, "no_file");
  assert.equal((await w.call("GET", `/api/projects/${ch.id}/file/masks/001.png`)).status, 404);
  const tok = await w.tokenFor(USER);
  for (const p of [`/api/projects/${ch.id}/file/src/002.jpg`, `/api/projects/${ch.id}/download`, `/api/projects/${ch.id}`]) {
    const q = await w.call("GET", `${p}?token=${encodeURIComponent(tok)}`, { token: "" });
    assert.equal(q.status, 401, p);
  }
});

test("paths with .. are refused", async () => {
  const w = await makeWorld();
  const ch = await startedProject(w);
  for (const p of [
    `/api/projects/${ch.id}/file/src/..%2F..%2F..%2Fu%2F${OTHER}%2Fsettings.json`,
    `/api/projects/${ch.id}/file/out/%2e%2e`,
    `/api/projects/${ch.id}/file/out/a..b.png`,
    `/api/projects/..%2F${ch.id}`,
    `/api/projects/${ch.id}/file/src/.hidden.png`,
  ]) {
    const r = await w.call("GET", p);
    assert.ok([404, 401].includes(r.status), `${p} -> ${r.status}`);
    assert.ok(r.data.code);
  }
});

test("another user's project = 404 everywhere", async () => {
  const w = await makeWorld();
  const ch = await startedProject(w);
  for (const [m, p, body] of [
    ["GET", `/api/projects/${ch.id}`], ["GET", `/api/projects/${ch.id}/file/out/001.png`],
    ["POST", `/api/projects/${ch.id}/edit`, { envelope: {} }], ["POST", `/api/projects/${ch.id}/rename`, { title_enc: "AQ" }],
    ["POST", `/api/projects/${ch.id}/delete`, {}], ["POST", `/api/projects/${ch.id}/start`, { envelope: {} }],
    ["PUT", `/api/projects/${ch.id}/key`, { key: ch.wrapped }],
  ]) {
    const r = await w.call(m, p, { user: OTHER, body });
    assert.equal(r.status, 404, `${m} ${p} ${JSON.stringify(r.data)}`);
    assert.equal(r.data.code, "no_project");
  }
  assert.deepEqual((await w.call("GET", "/api/projects", { user: OTHER })).data.jobs, []);
});

test("resume of a failed project holds the pages left again and settles them later", async () => {
  const w = await makeWorld();
  const ch = await startedProject(w);
  w.advance(60);
  await statusWrites(w, ch.id, { state: "failed", error_code: "fault", n_pages: 2, n_done: 1 });
  await w.call("GET", `/api/projects/${ch.id}`);
  let row = w.supa.tables.jobs[0];
  assert.deepEqual([row.status, row.free_used], ["settled", 1]);
  w.advance(5);
  const res = await sendTask(w, ch, "continue");
  assert.equal(res.status, 200, JSON.stringify(res.data));
  assert.equal(w.modal.tasks.at(-1).action, "continue");
  row = w.supa.tables.jobs[0];
  assert.deepEqual([row.status, row.holds, row.free_held], ["held", 2, 1]);
  w.advance(120);
  await statusWrites(w, ch.id, { state: "done", n_pages: 2, n_done: 2 });
  await w.call("GET", "/api/projects");
  row = w.supa.tables.jobs[0];
  assert.deepEqual([row.status, row.free_used], ["settled", 2]);
  // the route names are the old ones; a resume before any start is refused
  const fresh = await newProject(w);
  assert.equal((await sendTask(w, fresh, "continue")).data.code, "not_started");
});

test("stop / download / links / events / llm in the cloud", async () => {
  const w = await makeWorld();
  const ch = await startedProject(w);
  const stop = (await w.call("POST", `/api/projects/${ch.id}/stop`, { body: {} })).data;
  assert.deepEqual([stop.code, stop.error], ["no_stop", "stopping is not available here: the project ends by itself"]);   // (no time: a run may last hours)
  assert.equal((await w.call("GET", `/api/projects/${ch.id}/download`)).data.code, "no_download");
  assert.equal((await w.call("POST", `/api/projects/${ch.id}/links`, { body: { urls: ["https://example.test/a"] } })).data.code, "links_off");
  assert.equal((await w.call("GET", "/api/events")).data.code, "no_events");
  assert.equal((await w.call("GET", "/api/llm")).data.loaded, true);
  assert.equal((await w.call("POST", "/api/llm/stop", { body: {} })).data.code, "llm_auto");
});

test("rename takes title_enc only; reader; delete removes every object (more than 1000) at once", async () => {
  const w = await makeWorld();
  const ch = await startedProject(w);
  await done(w, ch);
  const acct = await accountOf(w);
  const t2 = await WT.encryptText(acct.ak, "Another made-up name", { user: USER, ctx: `title:${ch.id}` });
  assert.equal((await w.call("POST", `/api/projects/${ch.id}/rename`, { body: { title: "plain" } })).data.code, "bad_title");
  const rn = await w.call("POST", `/api/projects/${ch.id}/rename`, { body: { title_enc: t2 } });
  assert.deepEqual(rn.data, { title_enc: t2 });
  assert.equal(w.r2.json(`ch/${USER}/${ch.id}/meta.json`).title_enc, t2);
  assert.equal((await w.call("GET", `/api/projects/${ch.id}`)).data.title_enc, t2);
  const r = await w.call("POST", `/api/projects/${ch.id}/reader`, { body: { strip: true } });
  assert.deepEqual(r.data, { reader: { rtl: true, strip: true } });
  assert.equal((await w.call("POST", `/api/projects/${ch.id}/reader`, { body: { rtl: "yes" } })).data.code, "bad_reader");
  assert.deepEqual((await w.call("POST", `/api/projects/${ch.id}/reader`, { body: { rtl: false } })).data,
    { reader: { rtl: false, strip: true, turned: true } }, "a direction a person chose is marked as chosen");
  assert.deepEqual((await w.call("POST", `/api/projects/${ch.id}/reader`, { body: { strip: false } })).data, { reader: { rtl: false, strip: false, turned: true } });
  for (let i = 0; i < 1200; i++) await w.r2.put(`ch/${USER}/${ch.id}/out/${String(i).padStart(4, "0")}.png`, new Uint8Array(1));
  await w.call("POST", "/api/favorites", { body: { id: ch.id, on: true } });
  const keep = await newProject(w);
  const del = await w.call("POST", `/api/projects/${ch.id}/delete`, { body: {} });
  assert.deepEqual(del.data, { ok: true });
  assert.deepEqual(w.r2.keys(`ch/${USER}/${ch.id}/`), []);
  assert.deepEqual(w.r2.keys(`in/${USER}/${ch.id}/`), []);
  assert.ok(w.r2.keys(`in/${USER}/${keep.id}/`).length === 3);
  assert.deepEqual((await w.call("GET", "/api/projects")).data.jobs.map((j) => j.id), [keep.id]);
  assert.deepEqual((await w.call("GET", "/api/favorites")).data, { projects: {} });
  assert.equal((await w.call("GET", `/api/projects/${ch.id}`)).status, 404);
});

test("the translator service down: 502 with a code, the pages come back, the first status.json is removed", async () => {
  const w = await makeWorld();
  const ch = await newProject(w);
  w.modal.fail = true;
  const s = await sendTask(w, ch, "start", { title: "x" });
  assert.equal(s.status, 502);
  assert.equal(s.data.code, "translator_refused");
  assert.equal(w.supa.tables.jobs[0].status, "settled");
  assert.equal(w.supa.tables.jobs[0].free_used, 0);
  assert.equal(w.r2.json(`ch/${USER}/${ch.id}/status.json`), null);
});

test("no pipeline key configured: tasks refused with crypto_not_set_up", async () => {
  const w = await makeWorld({ noPipelineKey: true });
  const ch = await newProject(w);
  const r = await w.call("POST", `/api/projects/${ch.id}/start`, { body: { envelope: {} } });
  assert.equal(r.data.code, "crypto_not_set_up");
});

test("a project past its keep time (keep_days + 1, to the second) leaves the list and its files go with it; a younger one and another user's stay", async () => {
  const w = await makeWorld();
  const kd = (await w.call("GET", "/api/info")).data.features.keep_days;   // the boundary comes from what the page is told
  assert.equal(kd, 14);
  const old = await startedProject(w);
  await runLastTask(w);
  assert.equal((await w.call("GET", `/api/projects/${old.id}`)).data.state, "done");
  const others = await startedProject(w, { user: OTHER });
  w.advance(86400);
  const young = await startedProject(w);
  await runLastTask(w);
  assert.equal((await w.call("GET", `/api/projects/${young.id}`)).data.state, "done");
  const created = Number((await w.call("GET", "/api/projects")).data.jobs.find((j) => j.id === old.id).created);
  assert.ok(Number.isFinite(created) && created > 0);
  const edge = (created + (kd + 1) * 86400) * 1000;   // exactly 15 days after the old one's creation
  const has = (p) => [...w.r2.objects.keys()].some((k) => k.startsWith(p));
  const ids = async () => (await w.call("GET", "/api/projects")).data.jobs.map((j) => j.id).sort();
  w.now = edge - 1000;
  assert.deepEqual(await ids(), [old.id, young.id].sort(), "15 days less one second: both stay");
  w.now = edge;
  assert.deepEqual(await ids(), [old.id, young.id].sort(), "exactly 15 days: both stay");
  assert.ok(has(`ch/${USER}/${old.id}/`), "the old project's files are there before");
  w.now = edge + 1000;
  assert.deepEqual(await ids(), [young.id], "15 days and one second: the old one is gone");
  assert.ok(!has(`ch/${USER}/${old.id}/`) && !has(`in/${USER}/${old.id}/`), "no file of the expired project is left");
  assert.ok(has(`ch/${USER}/${young.id}/`) && has(`ch/${OTHER}/${others.id}/`), "the others' files stay");
});
