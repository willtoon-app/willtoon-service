// SPDX-License-Identifier: AGPL-3.0-only
// "No content in the Worker" (PRIVACY_DESIGN §1.3, §4): a whole project goes through the fakes with marker strings as the
// plain title, the file names, the page text, an edited line and a multi-page edit (its lines, a `was`, a name and its
// reading; edits / names also put in the clear beside the envelope), sealed by the page's own web/crypto.js. The test fails if
// a marker appears in any stored object, Supabase row, task sent to the pipeline, answer of the Worker or captured log
// line, outside sealed bytes. The same project is then opened with the user's keys to prove the markers were really there.
// Then the deletion path (credit history, dry run, a failed and a finished delete, the purge) under a token with an e-mail
// marker: the retention store holds no marker, e-mail, user id or project id.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, sendTask, sealFor, runLastTask, accountOf, WT, USER, OTHER } from "../testlib/world.mjs";
import { dailyJob } from "../src/index.js";

const M = {
  title: "MARKER-TITLE-7f3a",
  file: "MARKER-FILE-NAME-91c2",
  text: "MARKER-PAGE-TEXT-5d6e",
  edit: "MARKER-EDITED-LINE-0b4f",
  title2: "MARKER-RENAMED-22aa",
  mail: "marker-mail-3c9e@example.test",
  claim: "MARKER-CLAIM-ORDER-4b7a",   // an order number nobody bought: sent to the claim route, must be kept nowhere
  // the multi-page edit (find and replace, the names list): a new line, the text it replaces, a name and its reading
  many: "MARKER-REPLACED-LINE-6e1d",
  was: "MARKER-WAS-LINE-8c3f",
  name: "MARKER-NAME-1a9b",
  reading: "MARKER-READING-5f2c",
  clear: "MARKER-CLEAR-EDITS-3d7e",   // put in the clear beside the envelope: the Worker must keep and pass on none of it
};
const MARKERS = Object.values(M);

/** Every place a marker could leak to, as text (sealed objects are scanned too: their bytes must not show one). */
function leaks(w, answers, logs) {
  const found = [];
  const look = (where, text) => { for (const m of MARKERS) if (text.includes(m)) found.push(`${m} in ${where}`); };
  for (const [key, o] of w.r2.objects) {
    look(`R2 key ${key}`, key);
    look(`R2 object ${key} (utf8)`, new TextDecoder().decode(o.bytes));
    look(`R2 object ${key} (latin1)`, Buffer.from(o.bytes).toString("latin1"));
  }
  for (const [t, rows] of Object.entries(w.supa.tables)) look(`Supabase ${t}`, JSON.stringify(rows));
  look("Supabase calls", JSON.stringify(w.supa.calls));
  look("tasks to the pipeline", JSON.stringify(w.modal.tasks));
  look("fetch log", JSON.stringify(w.fetchLog));
  for (const a of answers) look("an answer", JSON.stringify(a));
  for (const l of logs) look("a log line", l);
  return found;
}

// The list deploy/verify_stored.py checks against. The same marker method: names and sizes only, no marker
// anywhere (answer, log line); every object of the project and the account's three files, nothing else of u/.
test("GET /api/projects/{id}/objects: every stored object's name and size, no marker; links only on ?links=1", async () => {
  const w = await makeWorld();
  const logs = [];
  const saved = {};
  for (const k of ["log", "error", "warn", "info", "debug"]) {
    saved[k] = console[k];
    console[k] = (...a) => logs.push(a.map(String).join(" "));
  }
  try {
    const files = [1, 2].map((n) => ({ name: `${M.file}-${n}.png`, bytes: new TextEncoder().encode(`${M.text} on page ${n}`) }));
    const ch = await newProject(w, { files, title: M.title });
    assert.equal((await sendTask(w, ch, "start", { title: M.title })).status, 200);
    await runLastTask(w);
    await w.call("GET", "/api/projects");   // settled now (objects would settle it first, changing jobs.json's size)
    const acct = await accountOf(w);
    const b = (n) => Buffer.alloc(n, 7).toString("base64url");   // a made-up key box: the Worker checks its shape only
    const box = { v: 1, kdf: "pbkdf2-sha256", iter: 600000, salt: b(16), nonce: b(12), id: acct.id, ct: b(48) };
    assert.equal((await w.call("PUT", "/api/keybox", { body: box })).status, 200);
    await w.r2.put(`u/${USER}/settings.json`, "{}");   // clear by the contract; not one of the listed account files

    const want = [];
    for (const [area, prefix] of [["in", `in/${USER}/${ch.id}/`], ["ch", `ch/${USER}/${ch.id}/`]])
      for (const k of w.r2.keys(prefix)) want.push([area, k.slice(prefix.length), w.r2.objects.get(k).bytes.length, k]);
    for (const n of ["jobs.json", "key.json", "keybox.json"]) want.push(["u", n, w.r2.objects.get(`u/${USER}/${n}`).bytes.length, `u/${USER}/${n}`]);
    const fmt = (o) => `${o[0]}:${o[1]}:${o[2]}`;

    const r = await w.call("GET", `/api/projects/${ch.id}/objects`);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.deepEqual(r.data.objects.map((o) => fmt([o.area, o.name, o.size])).sort(), want.map(fmt).sort());
    assert.equal(r.data.count, want.length);
    for (const o of r.data.objects) assert.deepEqual(Object.keys(o).sort(), ["area", "name", "size"]);
    const names = r.data.objects.map((o) => `${o.area}:${o.name}`);
    for (const n of ["in:f001", "in:f002", "in:manifest", "ch:key.json", "ch:meta.json", "ch:status.json", "ch:detail.enc",
      "ch:src/001.png", "ch:out/002.png", "u:key.json", "u:keybox.json", "u:jobs.json"]) assert.ok(names.includes(n), n);
    assert.ok(!names.includes("u:settings.json"));

    const l = await w.call("GET", `/api/projects/${ch.id}/objects?links=1`);
    assert.equal(l.status, 200);
    assert.equal(l.data.count, want.length);
    assert.ok(l.data.expires > 0);
    for (const o of l.data.objects) {
      const u = new URL(o.url);
      const key = want.find((x) => x[0] === o.area && x[1] === o.name)[3];
      assert.equal(u.host, "acct0.r2.cloudflarestorage.com");
      assert.equal(decodeURIComponent(u.pathname), `/bucket0/${key}`, "the link names exactly that stored object");
    }
    // another user's project: not found (the row is not in that user's list)
    const other = await w.call("GET", `/api/projects/${ch.id}/objects`, { user: OTHER });
    assert.equal(other.status, 404);
    assert.equal(other.data.code, "no_project");
    assert.deepEqual(leaks(w, [r.data, l.data, other.data], logs), []);
  } finally {
    for (const k of Object.keys(saved)) console[k] = saved[k];
  }
});

// The pipeline here is the JS stand-in (testlib/pipeline.mjs), not deploy/pipeline.py (that one: tests/test_deploy_nolog.py).
test("Worker + JS stand-in pipeline: markers of title, file names, page text and edits stay inside sealed bytes", async () => {
  const w = await makeWorld();
  // the pipeline reads each page's "text" from the picture's bytes (here the made-up picture is that text)
  w.pipe.readText = (bytes, n, id) => `${new TextDecoder().decode(bytes).slice(0, 60)} #${id}`;
  const logs = [];
  const saved = {};
  for (const k of ["log", "error", "warn", "info", "debug"]) {
    saved[k] = console[k];
    console[k] = (...a) => logs.push(a.map(String).join(" "));
  }
  const answers = [];
  const keep = (r) => { answers.push(r.data); return r; };
  try {
    const files = [1, 2].map((n) => ({ name: `${M.file}-${n}.png`, bytes: new TextEncoder().encode(`${M.text} on page ${n}`) }));
    const ch = await newProject(w, { files, title: M.title });
    answers.push(ch.create.data);
    const s = keep(await sendTask(w, ch, "start", { title: M.title }));
    assert.equal(s.status, 200, JSON.stringify(s.data));
    await runLastTask(w);
    const d = keep(await w.call("GET", `/api/projects/${ch.id}`));
    assert.equal(d.data.state, "done");
    w.advance(5);
    keep(await sendTask(w, ch, "edit", { page: "001", units: [{ id: 1, tr: M.edit }] }));
    await runLastTask(w);
    // the multi-page edit: lines of both pages, a was that no longer matches (skipped), a name and its reading
    w.env.MULTI_PAGE_EDITS = "1";
    keep(await w.call("GET", "/api/info", { token: "" }));
    w.advance(5);
    const many = keep(await sendTask(w, ch, "edit", { what: "replace", who: "agent",
      edits: [{ page: "001", units: [{ id: 2, tr: M.many, was: "Made-up line 1.2" }, { id: 1, tr: `${M.many} 2`, was: M.was }] },
        { page: "002", units: [{ id: 1, tr: M.many }] }],
      names: { set: { [M.name]: M.reading }, done: [] } }));
    assert.equal(many.status, 200, JSON.stringify(many.data));
    await runLastTask(w);
    assert.deepEqual(w.pipe.runs.at(-1), { job: ch.id, action: "edit", ok: true });
    // edits / names in the clear beside the envelope: not read, not kept, not passed on (the task carries the envelope)
    w.advance(5);
    const env2 = await sealFor(w, ch, "edit", { edits: [], what: "names", names: { set: { [M.name]: "" } } });
    const clear = keep(await w.call("POST", `/api/projects/${ch.id}/edit`, { body: { envelope: env2,
      edits: [{ page: "001", units: [{ id: 1, tr: M.clear }] }], names: { set: { [M.clear]: M.clear } }, what: M.clear } }));
    assert.equal(clear.status, 200, JSON.stringify(clear.data));
    assert.deepEqual(Object.keys(w.modal.tasks.at(-1)).sort(), ["action", "envelope", "job", "max_pages", "options", "user"]);
    await runLastTask(w);
    const acct = await accountOf(w);
    const t2 = await WT.encryptText(acct.ak, M.title2, { user: USER, ctx: `title:${ch.id}` });
    keep(await w.call("POST", `/api/projects/${ch.id}/rename`, { body: { title_enc: t2 } }));
    keep(await w.call("GET", "/api/projects"));
    keep(await w.call("GET", `/api/projects/${ch.id}`));
    keep(await w.call("GET", `/api/projects/${ch.id}/file/out/001.png`, { headers: { Accept: "application/json" } }));
    keep(await w.call("GET", "/api/account"));
    // error paths log: a refused task, a replay, a translator fault, an accounts fault
    const replay = keep(await sendTask(w, ch, "edit", {}, { envelope: w.modal.tasks.at(-1).envelope }));
    assert.equal(replay.data.code, "envelope_reused");
    w.modal.fail = true;
    w.advance(5);
    keep(await sendTask(w, ch, "redo", { page: "001", what: "read", note: M.edit }));
    w.modal.fail = false;
    const realHandle = w.supa.handle.bind(w.supa);
    w.supa.handle = async (u, i) => (String(u).includes("credit_balances") ? new Response(JSON.stringify({ code: "XX000", message: `${M.title} row` }), { status: 500 }) : realHandle(u, i));
    keep(await w.call("GET", "/api/account"));
    w.supa.handle = realHandle;

    assert.ok(logs.length >= 2, "the error paths wrote log lines");
    assert.deepEqual(leaks(w, answers, logs), []);

    // the markers are really in the project: the user's keys open them
    const ck = await WT.openProjectKey(acct.ak, w.r2.json(`ch/${USER}/${ch.id}/key.json`), { user: USER, job: ch.id });
    const det = await WT.decryptJSON(ck, w.r2.objects.get(`ch/${USER}/${ch.id}/detail.enc`).bytes, { job: ch.id, name: "detail.enc" });
    assert.equal(det.title, M.title);
    assert.ok(det.uploads.every((n) => n.startsWith(M.file)));
    assert.ok(det.pages[1].units[0].src.includes(M.text));
    assert.equal(det.pages[0].units[0].tr, M.edit);   // the multi-page edit's `was` did not match: kept
    assert.equal(det.pages[0].units[1].tr, M.many);
    assert.equal(det.pages[1].units[0].tr, M.many);
    // the name was given back to the model by the second (names-only) task: out of the person's set, the reading stays
    assert.equal(det.glossary[M.name], M.reading);
    assert.deepEqual(det.names.set, {});
    assert.ok(!JSON.stringify(det).includes(M.clear), "nothing sent in the clear reached the project");
    const man = await WT.decryptJSON(ck, w.r2.objects.get(`in/${USER}/${ch.id}/manifest`).bytes, { job: ch.id, name: "manifest" });
    assert.equal(man.title, M.title);
    const row = (await w.call("GET", "/api/projects")).data.jobs[0];
    assert.equal(await WT.decryptText(acct.ak, row.title_enc, { user: USER, ctx: `title:${ch.id}` }), M.title2);

    // the deletion path: credit history (JSON, CSV), the dry run, a delete cut short, the delete, the daily purge. The
    // sign-in token carries an e-mail marker; nothing kept may hold a marker, the e-mail, the user id or a project id.
    w.supa.tables.credits_ledger.push({ id: 900, user_id: USER, delta: 30, reason: "purchase:polar", job_id: null,
      ref: "polar:ord_made_up_1", created_at: new Date(w.now).toISOString(), amount_minor: 3000, currency: "USD" });
    w.supa.tables.credits_ledger.push({ id: 901, user_id: USER, delta: 20, reason: "purchase:polar", job_id: null,
      ref: "polar:ord_made_up_2", created_at: new Date(w.now).toISOString(), amount_minor: 2000, currency: "USD" });
    const token = await w.tokenFor(USER, { email: M.mail });
    // what the sign-in left with the provider (audit rows with the e-mail, a session with an IP): gone with the account
    w.supa.signInTrace(USER, M.mail);
    const asUser = (method, path, body) => w.call(method, path, { token, body: method === "POST" ? body || {} : undefined });
    keep(await asUser("GET", "/api/account/history"));
    keep(await asUser("GET", "/api/account/history?format=csv"));
    // the refund line's routes: the account's paid / free credits, a refund without deleting, its dry call
    keep(await asUser("GET", "/api/account"));
    keep(await asUser("POST", "/api/account/refund?dry=1"));
    const rf = keep(await asUser("POST", "/api/account/refund", { orders: ["ord_made_up_2", M.claim] }));
    assert.equal(rf.data.credits_taken, 20);
    keep(await asUser("POST", "/api/account/delete?dry=1"));
    w.supa.failAdmin = () => true;
    keep(await asUser("POST", "/api/account/delete"));
    w.supa.failAdmin = null;
    const del = keep(await asUser("POST", "/api/account/delete", { refund: false }));
    assert.equal(del.data.ok, true);
    // the claim after deletion (no sign-in), a known order and a made-up one: the same answer
    const claims = [];
    for (const order of ["ord_made_up_1", M.claim])
      claims.push(await w.call("POST", "/api/refund/claim", { body: { order }, token: "", headers: { "CF-Connecting-IP": "198.51.100.4" } }));
    assert.deepEqual(claims[0].data, claims[1].data);
    claims.forEach((c) => answers.push(c.data));
    await dailyJob(w.env, { fetch: w.fetch });
    // the skipped made-up order is echoed to its sender only; the rest must hold no marker
    assert.deepEqual(rf.data.skipped, [{ order: M.claim, code: "not_found" }]);
    answers.splice(answers.indexOf(rf.data), 1);
    assert.deepEqual(leaks(w, answers, logs), []);
    const store = JSON.stringify([w.supa.tables["retention.records"], w.supa.tables["retention.pending"]]);
    assert.ok(w.supa.tables["retention.records"].length >= 2);
    for (const bad of [USER, M.mail, ch.id, "@"]) assert.ok(!store.includes(bad), bad);
    assert.ok(!logs.join("\n").includes(M.mail));
    // no order number and no amount tied to a user in any log line
    for (const o of ["ord_made_up_1", "ord_made_up_2", M.claim, " 3000", " 2000"])
      assert.ok(!logs.join("\n").includes(o), logs.filter((l) => l.includes(o)).join(" | "));
  } finally {
    for (const k of Object.keys(saved)) console[k] = saved[k];
  }
});
