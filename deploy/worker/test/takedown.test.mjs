// SPDX-License-Identifier: AGPL-3.0-only
// The operator's takedown of one project (deploy/tools/project_takedown.mjs), run against the test world: the Worker
// makes, letters and lists the projects, the tool reaches the same store through a stand-in for R2's S3 API (it checks
// each call's signature and keeps a list of them) and the same database. Looking changes nothing and says ID, dates and
// sizes only; nothing sealed is ever read; only the one project goes, its credits settled as a user's own delete does;
// one record line, one mail, however often the run is cut short.
//
// Usage: node --test deploy/worker/test/takedown.test.mjs
import "../testlib/webcrypto.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { makeWorld, startedProject, newProject, runLastTask, sendTask, sealFor, pics, USER, OTHER } from "../testlib/world.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";
import { presign } from "../src/sigv4.js";
import { run, S3Bucket, SECRETS, WORDS } from "../../tools/project_takedown.mjs";

const dirs = [];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const HOST = "acct0.r2.cloudflarestorage.com";
const VALUES = { account: "acct0", keyId: "AKTEST", secret: "SKTEST", supa: "https://proj.supabase.test", supaKey: "eyJ.test.service", resend: "re_test_key" };
const MAIL = "reader@example.test";
const xml = (s) => encodeURIComponent(s).replace(/%2F/g, "/").replace(/&/g, "&amp;");

/** The world with the S3 stand-in and the mail service; `t` = the tool's settings folder, log and knobs. */
async function world(opts = {}) {
  const t = { calls: [], mails: [], lines: [], storeDown: () => false, mailAnswer: () => new Response("{}", { status: 200 }) };
  let w;
  const s3 = async (u, init) => {
    const url = new URL(u), method = init.method, q = Object.fromEntries(url.searchParams);
    const key = decodeURIComponent(url.pathname.slice("/bucket0".length + 1));
    t.calls.push(`${method} ${key || `list ${q.prefix}`}`);
    if (t.storeDown(method, key)) return new Response("", { status: 503 });
    // the call is signed over exactly what was sent
    const signed = Object.fromEntries(q["X-Amz-SignedHeaders"].split(";").filter((n) => n !== "host").map((n) =>
      [n, Object.entries(init.headers).find(([k]) => k.toLowerCase() === n)[1]]));
    const m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/.exec(q["X-Amz-Date"]).slice(1).map(Number);
    const query = Object.fromEntries(Object.entries(q).filter(([k]) => !k.startsWith("X-Amz-")));
    assert.equal(u, await presign({ method, host: HOST, path: decodeURIComponent(url.pathname), region: "auto", service: "s3", accessKeyId: VALUES.keyId,
      secretAccessKey: VALUES.secret, date: new Date(Date.UTC(m[0], m[1] - 1, ...m.slice(2))), expires: Number(q["X-Amz-Expires"]), headers: signed, query }));
    if (method === "GET" && !key) {
      const r = await w.r2.list({ prefix: q.prefix, delimiter: q.delimiter, limit: Number(q["max-keys"]), cursor: q["continuation-token"] });
      return new Response(`<?xml version="1.0"?><ListBucketResult><IsTruncated>${r.truncated}</IsTruncated>`
        + r.objects.map((o) => `<Contents><Key>${xml(o.key)}</Key><Size>${o.size}</Size></Contents>`).join("")
        + r.delimitedPrefixes.map((p) => `<CommonPrefixes><Prefix>${xml(p)}</Prefix></CommonPrefixes>`).join("")
        + (r.truncated ? `<NextContinuationToken>${r.cursor}</NextContinuationToken>` : "") + "</ListBucketResult>");
    }
    if (method === "GET") {
      const o = await w.r2.get(key);
      return o ? new Response(await o.text(), { headers: { ETag: o.httpEtag } }) : new Response("", { status: 404 });
    }
    if (method === "PUT") {
      const r = await w.r2.put(key, init.body, { onlyIf: { etagMatches: init.headers["If-Match"].replace(/"/g, "") } });
      return new Response("", { status: r ? 200 : 412 });
    }
    await w.r2.delete(key);
    return new Response(null, { status: 204 });
  };
  w = await makeWorld({ ...opts, fetch: async (u, init) => {
    if (u.startsWith(`https://${HOST}/`)) return s3(u, init);
    if (u !== "https://api.resend.com/emails") return undefined;
    t.mails.push({ ...JSON.parse(init.body), idem: init.headers["Idempotency-Key"] });
    return t.mailAnswer(t.mails.length);
  } });
  t.dir = fs.mkdtempSync(path.join(os.tmpdir(), "takedown-"));
  dirs.push(t.dir);
  fs.mkdirSync(path.join(t.dir, "secrets"));
  for (const [k, file] of Object.entries(SECRETS)) fs.writeFileSync(path.join(t.dir, "secrets", file), `${VALUES[k]}\n`);
  t.records = path.join(t.dir, "records");
  t.record = () => (fs.existsSync(path.join(t.records, "takedowns.tsv")) ? fs.readFileSync(path.join(t.records, "takedowns.tsv"), "utf8") : "");
  t.unfinished = () => (fs.existsSync(t.records) ? fs.readdirSync(t.records).filter((n) => n.startsWith("unfinished_")) : []);
  t.run = async (...argv) => {
    t.lines = [];
    try {
      return await run(argv, { secretsDir: path.join(t.dir, "secrets"), recordsDir: t.records, from: "Willtoon <no-reply@willtoon.example>",
        vars: { R2_BUCKET_NAME: "bucket0", CONTACT_TO: "contact@willtoon.example" }, fetch: w.fetch, now: () => w.now, sleep: async () => {}, log: (l) => t.lines.push(l) });
    } catch (e) {
      if (!e.exit && !e.code) throw e;
      t.lines.push(e.message);
      return e.exit || 1;
    }
  };
  for (const u of [USER, OTHER]) w.supa.authUser(u, { email: u === USER ? MAIL : "other@example.test", email_confirmed_at: "2026-11-01T00:00:00Z", lang: "ko" });
  return { w, t };
}
const all = (w) => new Map([...w.r2.objects].map(([k, o]) => [k, o.etag]));
const LISTS = /\/(?:jobs|favorites)\.json$/;
const GO = ["--delete", "--reason", "copyright"];
const names = (w, id) => w.r2.keys().filter((k) => k.includes(id));

test("arguments and settings: anything not known is refused before any call goes out", async () => {
  const { w, t } = await world();
  const ch = await startedProject(w);
  t.calls.length = 0;
  for (const argv of [[], ["--delete"], ["../etc"], [`${ch.id}x`], [ch.id, "--delete"], [ch.id, "--reason", "copyright"], [ch.id, "--delete", "--reason", "other"],
    [ch.id, "--delete", "--reason"], [ch.id, "--force"], [ch.id, ...GO, "more"]]) assert.equal(await t.run(...argv), 2, argv.join(" "));
  fs.rmSync(path.join(t.dir, "secrets", SECRETS.secret));
  assert.equal(await t.run(ch.id, ...GO), 2);
  assert.match(t.lines.at(-1), /^missing in the secrets folder: r2_worker_secret$/);
  assert.deepEqual([t.calls.length, t.mails.length, t.unfinished().length], [0, 0, 0]);
});

test("looking: ID, dates and sizes only; nothing written, nothing sealed read, no mail", async () => {
  const { w, t } = await world();
  const ch = await startedProject(w);
  await runLastTask(w);
  const before = all(w), credits = JSON.stringify(w.supa.tables.credits_ledger);
  t.calls.length = 0;
  assert.equal(await t.run(ch.id), 0);
  assert.deepEqual(all(w), before);
  assert.equal(JSON.stringify(w.supa.tables.credits_ledger), credits);
  assert.ok(t.calls.every((c) => /^GET (list |u\/[^/]+\/jobs\.json$)/.test(c)), t.calls.join("\n"));
  const said = t.lines.join("\n");
  for (const secret of [USER, MAIL, ch.title, ...Object.values(VALUES)]) assert.ok(!said.includes(secret), said);
  assert.match(said, new RegExp(`project ${ch.id}\\n {2}added .*KST\\)\\n {2}last run .*KST\\)\\n {2}would go by itself .*KST\\)\\n {2}files +${names(w, ch.id).length} \\([\\d.]+ MB\\)\\nnothing was changed`));
  assert.ok(!fs.existsSync(t.records) && !t.mails.length);
  assert.equal(await t.run("20200101-000000_abcdef"), 2, "an ID nobody has");
});

test("deleting: this project alone, unopened, settled as a user's own delete; one record line, one mail, once", async () => {
  // the same project in two worlds: deleted by its user there, by the tool here
  const ends = [];
  for (const byTool of [false, true]) {
    const { w, t } = await world();
    const ch = await startedProject(w);
    await runLastTask(w);   // done, its hold still open (nobody read it)
    const kept = await newProject(w);
    const other = await startedProject(w, { user: OTHER });
    const rest = [...all(w)].filter(([k]) => !k.includes(ch.id) && !LISTS.test(k));
    t.calls.length = 0;
    if (byTool) {
      assert.equal(await t.run(ch.id, ...GO), 0, t.lines.join("\n"));
      assert.ok(t.calls.filter((c) => c.startsWith("GET ") && !c.startsWith("GET list")).every((c) => /\/(jobs|favorites|status)\.json$/.test(c)), "nothing sealed was read");
      assert.ok(t.calls.filter((c) => c.startsWith("DELETE ")).every((c) => c.includes(`/${USER}/${ch.id}/`)));
      assert.equal(t.record(), `${ch.id}\t${new Date(w.now + 9 * 3600000).toISOString().slice(0, 16).replace("T", " ")} KST\tcopyright notice\n`);
      assert.deepEqual(t.unfinished(), []);
      const m = t.mails[0];
      assert.deepEqual([t.mails.length, m.to, m.reply_to, m.subject], [1, [MAIL], "contact@willtoon.example", WORDS.ko.subject]);
      assert.ok(m.text.includes(ch.id) && m.text.includes("https://willtoon.com/legal/terms") && !m.text.includes(ch.title));
      assert.ok(!t.lines.join("\n").includes(USER) && !t.lines.join("\n").includes(MAIL));
      assert.equal(await t.run(ch.id, ...GO), 0, "again: it is in the record");
      assert.deepEqual([t.mails.length, t.record().split("\n").length], [1, 2]);
    } else assert.equal((await w.call("POST", `/api/projects/${ch.id}/delete`, { body: {} })).status, 200);
    assert.deepEqual(names(w, ch.id), []);
    assert.deepEqual((await w.call("GET", "/api/projects")).data.jobs.map((p) => p.id), [kept.id]);
    assert.deepEqual([...all(w)].filter(([k]) => !LISTS.test(k)), rest, "every other file as it was");
    assert.equal(w.r2.json(`u/${OTHER}/jobs.json`)[0].id, other.id);
    ends.push(moneyOf(w));
  }
  assert.deepEqual(ends[1], ends[0]);
});

/** Every credit and page as the ledger has it: each account's paid rows, and what each project holds and has used. */
const moneyOf = (w) => [w.supa.tables.credits_ledger.map((r) => [r.user_id, r.delta, r.reason]),
  w.supa.tables.jobs.map((j) => [j.user_id, j.status, j.free_held, j.paid_held, j.free_used, j.paid_used])];

test("credits set aside: settled by the project's own price list, whatever the repository's switches say", async () => {
  // The tool runs with wrangler.toml's switches (BOX_BILLING "0" there, "1" on the service). 2 pages with 3 text boxes, 20 free
  // credits and 100 bought; the hold is still open when the project goes. [what the GPU job did, credits it held, used at the end]
  for (const [what, held, used] of [["read", 86, 86], ["failed", 86, 0], ["lettered", 6, 92]]) {
    const ends = [];
    for (const byTool of [false, true]) {
      const { w, t } = await world({ env: { BOX_BILLING: "1", PRICE_LIST: "2", FREE_CREDITS_PER_MONTH: "20" } });
      w.supa._ledgerAdd(USER, 100, "purchase", null, "stand:1");
      const ch = await newProject(w, { files: pics(2), options: { src: "ja", dst: "ko" } });
      assert.equal((await sendTask(w, ch, "start", { title: "made-up" })).status, 200);
      const gpu = new BoxGpu(w, ch, [{ t: 2, s: 0 }, { t: 1, s: 0 }]);
      await gpu.run(undefined, what === "failed" ? { failRead: 0 } : {});
      if (what === "lettered") {
        const q = (await w.call("GET", `/api/projects/${ch.id}`)).data.box.quote, quote = { n: q.n, a: q.a, credits: q.credits };
        const envelope = await sealFor(w, ch, "continue", { quote: { n: q.n, a: q.a } });
        assert.equal((await w.call("POST", `/api/projects/${ch.id}/resume`, { body: { envelope, quote } })).status, 200);
        await gpu.run();
      }
      const j = () => w.supa.tables.jobs.find((x) => x.id === ch.id);
      assert.equal(j().free_held + j().paid_held, held, `${what}: the hold is open`);
      if (byTool) assert.equal(await t.run(ch.id, ...GO), 0, t.lines.join("\n"));
      else assert.equal((await w.call("POST", `/api/projects/${ch.id}/delete`, { body: {} })).status, 200);
      assert.deepEqual([j().free_held + j().paid_held, j().free_used + j().paid_used], [0, used], what);
      assert.deepEqual(names(w, ch.id), []);
      ends.push(moneyOf(w));
    }
    assert.deepEqual(ends[1], ends[0], what);
  }
});

test("a task is running: refused, nothing changed, no mail", async () => {
  const { w, t } = await world();
  const ch = await startedProject(w);
  const before = all(w);
  assert.equal(await t.run(ch.id, ...GO), 2);
  assert.match(t.lines.at(-1), /a task is running/);
  assert.deepEqual([all(w), t.mails.length, t.unfinished(), t.record()], [before, 0, [], ""]);
});

test("a deletion cut short, then a new task of the same project: refused while it runs, whole once it ended", async () => {
  const { w, t } = await world();
  const ch = await startedProject(w);   // (its task is under way)
  const rows = w.r2.json(`u/${USER}/jobs.json`).map((r) => (r.id === ch.id ? { ...r, deleting: Math.floor(w.now / 1000) - 600 } : r));
  await w.r2.put(`u/${USER}/jobs.json`, JSON.stringify(rows));
  const before = all(w);
  assert.equal(await t.run(ch.id, ...GO), 2);
  assert.match(t.lines.at(-1), /a task is running/);
  assert.deepEqual([all(w), t.mails.length, t.unfinished(), t.record()], [before, 0, [], ""]);
  await runLastTask(w);
  assert.equal(await t.run(ch.id, ...GO), 0, t.lines.join("\n"));
  assert.deepEqual([names(w, ch.id), t.mails.length, t.record().split("\n").length], [[], 1, 2]);
});

test("the account's project list does not read as one: nothing is deleted, and the list is never written over", async () => {
  for (const from of [1, 2, 3, 4]) {   // (from the first read of the list on, the second, ...)
    const { w, t } = await world();
    const ch = await startedProject(w);
    await runLastTask(w);
    const kept = await newProject(w);
    const key = `u/${USER}/jobs.json`, get = w.r2.get.bind(w.r2);
    let n = 0;
    w.r2.get = async (k, ...a) => {
      const o = await get(k, ...a);
      return k === key && o && ++n >= from ? Object.assign(Object.create(o), { text: async () => "[{\"id\": " }) : o;
    };
    const before = names(w, ch.id).length;
    assert.equal(await t.run(ch.id, ...GO), 1, `${from}: ${t.lines.join("\n")}`);
    assert.match(t.lines.at(-1), /project list cannot be read/);
    w.r2.get = get;
    assert.ok(w.r2.json(key).some((r) => r.id === kept.id), "the other project stays in the list");
    if (from < 3) assert.equal(names(w, ch.id).length, before, `${from}: nothing deleted`);
    assert.deepEqual([t.mails.length, t.record()], [0, ""]);
    assert.equal(await t.run(ch.id, ...GO), 0, t.lines.join("\n"));
    assert.deepEqual([names(w, ch.id), t.mails.length, w.r2.json(key).map((r) => r.id)], [[], 1, [kept.id]]);
  }
});

test("another account's damaged project list stops no deletion and stays as it is", async () => {
  const { w, t } = await world();
  const ch = await startedProject(w);
  await runLastTask(w);
  const key = "u/00000000-1111-4222-8333-444444444444/jobs.json", bad = "[{\"id\": \"2026";
  await w.r2.put(key, bad);
  assert.equal(await t.run(ch.id, ...GO), 0, t.lines.join("\n"));
  assert.deepEqual([names(w, ch.id), t.mails.length, await (await w.r2.get(key)).text()], [[], 1, bad]);
});

test("cut short: the store or the mail service fails, the same command finishes it with one line and one key", async () => {
  const { w, t } = await world();
  const ch = await startedProject(w);
  await runLastTask(w);
  let deletes = 0;
  t.storeDown = (m) => m === "DELETE" && ++deletes > 3;   // the store goes away in the middle of the files
  assert.equal(await t.run(ch.id, ...GO), 1);
  assert.ok(names(w, ch.id).length > 0);
  assert.deepEqual([t.unfinished().length, t.record(), t.mails.length], [1, "", 0]);
  t.storeDown = () => false;
  t.mailAnswer = () => new Response("{}", { status: 500 });
  assert.equal(await t.run(ch.id, ...GO), 1);
  assert.deepEqual([names(w, ch.id), t.mails.length, t.unfinished().length], [[], 3, 1]);
  assert.match(t.lines.at(-1), /the mail did not go/);
  assert.ok(!fs.readFileSync(path.join(t.records, t.unfinished()[0]), "utf8").includes(MAIL), "never the address");
  t.mailAnswer = () => new Response("{}", { status: 200 });
  assert.equal(await t.run(ch.id, ...GO), 0, t.lines.join("\n"));
  assert.deepEqual([new Set(t.mails.map((m) => m.idem)).size, t.mails.length, t.unfinished(), t.record().split("\n").length], [1, 4, [], 2]);
});

test("the address cannot be asked: nothing is deleted; the mail service refuses its key: one try, said; no address: deleted without a mail", async () => {
  const { w, t } = await world();
  const ch = await startedProject(w);
  await runLastTask(w);
  const before = all(w);
  w.supa.failRpc = (fn) => fn === "rpc/notice_to" || fn === "notice_to";
  assert.equal(await t.run(ch.id, ...GO), 1);
  assert.deepEqual([all(w), t.mails.length, t.unfinished(), t.record()], [before, 0, [], ""]);
  w.supa.failRpc = null;
  t.mailAnswer = () => new Response(JSON.stringify({ name: "invalid_api_key" }), { status: 403 });
  assert.equal(await t.run(ch.id, ...GO), 1);
  assert.equal(t.mails.length, 1);
  w.supa.authUser(USER, { deleted_at: "2026-11-24T00:00:00Z" });
  assert.equal(await t.run(ch.id, ...GO), 0);
  assert.equal(t.mails.length, 1);
  assert.match(t.lines.join("\n"), /mail: none \(closed account/);
});

test("files left behind by a project its user deleted: they go, no mail; two accounts with one ID: refused", async () => {
  const { w, t } = await world();
  const ch = await startedProject(w);
  await runLastTask(w);
  assert.equal((await w.call("POST", `/api/projects/${ch.id}/delete`, { body: {} })).status, 200);
  await w.r2.put(`ch/${USER}/${ch.id}/draw/late`, "a late upload");
  assert.equal(await t.run(ch.id, ...GO), 0, t.lines.join("\n"));
  assert.deepEqual([names(w, ch.id), t.mails.length], [[], 0]);
  const two = await startedProject(w);
  await runLastTask(w);
  await w.r2.put(`u/${OTHER}/jobs.json`, JSON.stringify([{ id: two.id, created: 1 }]));
  const before = all(w);
  assert.equal(await t.run(two.id, ...GO), 2);
  assert.deepEqual(all(w), before);
});

test("the store client itself: no sealed file is opened, nothing outside the project is written or deleted", async () => {
  const { w, t } = await world();
  const b = new S3Bucket({ account: "acct0", bucket: "bucket0", keyId: "AKTEST", secret: "SKTEST" }, { fetch: w.fetch, now: () => w.now, sleep: async () => {} });
  const at = `${USER}/20261124-030000_abcdef`;
  const guard = { onlyIf: { etagMatches: "e1" } };
  const no = (p) => assert.rejects(p, /this tool does not/);
  for (const k of [`ch/${at}/detail.enc`, `ch/${at}/out/001.png`, `ch/${at}/key.json`, `in/${at}/f001`, `u/${USER}/keybox.json`, `u/${USER}/settings.json`]) await no(b.get(k));
  await no(b.put(`u/${USER}/jobs.json`, "[]", guard));   // (no project found yet)
  await no(b.delete(`ch/${at}/out/001.png`));
  b.scope = { user: USER, id: "20261124-030000_abcdef" };
  await no(b.put(`u/${USER}/jobs.json`, "[]"));           // (not on top of a version it read)
  await no(b.put(`u/${OTHER}/jobs.json`, "[]", guard));
  await no(b.put(`ch/${at}/status.json`, "{}", guard));
  for (const k of [`ch/${at}x/a`, `ch/${OTHER}/20261124-030000_abcdef/a`, `u/${USER}/jobs.json`]) await no(b.delete([`ch/${at}/a`, k]));
  assert.equal(t.calls.length, 0);
});
