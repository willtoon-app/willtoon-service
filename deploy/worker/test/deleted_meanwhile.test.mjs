// SPDX-License-Identifier: AGPL-3.0-only
// The account is deleted in one tab while another tab's request is under way: at every step of that request the whole
// deletion happens. Nothing of the account stays in the file store, no upload link is given out afterwards, and what a request
// that was cut off left behind goes with the daily clean-up (src/sweep.js), by the deletion's mark alone: no answer of the
// database deletes anything, folders without an account are only counted. Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, startedProject, sendTask, runLastTask, accountOf, WT, USER, OTHER } from "../testlib/world.mjs";
import { cutAt } from "../testlib/cut.mjs";
import { Store } from "../src/r2.js";
import { Ledger } from "../src/ledger.js";
import { limitsFrom } from "../src/limits.js";
import { sweepExpired, sweepDaily } from "../src/sweep.js";

const DAY = 86400, MARK = `gone/${USER}.json`;
const own = (w, user = USER) => ["u/", "in/", "ch/"].flatMap((p) => w.r2.keys(`${p}${user}/`));
const answer = (r) => [r.status, r.data.code];
const remove = (w, user = USER) => w.call("POST", "/api/account/delete", { body: {}, user });
const b64 = (n) => Buffer.from(crypto.getRandomValues(new Uint8Array(n))).toString("base64url");
const box = (id) => ({ v: 1, kdf: "pbkdf2-sha256", iter: 600000, salt: b64(16), nonce: b64(12), id, ct: b64(48) });   // (never opened)
const deps = (w, env = {}) => ({ store: new Store(w.r2), ledger: new Ledger(w.env, w.fetch), now: () => w.now, L: limitsFrom({ ...w.env, ...env }) });
const sweep = (w, env) => sweepExpired(w.env, deps(w, env));
const logged = async (fn) => {
  const log = [console.error, console.log], lines = [];
  console.error = console.log = (...x) => lines.push(x.join(" "));
  try { return { r: await fn(), lines }; } finally { [console.error, console.log] = log; }
};
const NEW = await WT.makeAccountKey();

/** act() once, at the n-th step (a call to the file store or the accounts) of what runs next. what: the name of that step. */
function atStep(w, n, when, act) {
  const out = { what: "", steps: 0 }, back = [];
  const hook = (o, name) => {
    const real = o[name];
    back.push(() => { o[name] = real; });
    o[name] = async function (...a) {
      const here = !out.what && ++out.steps === n;
      if (here) out.what = `${name} ${typeof a[0] === "string" ? a[0] : ""}`;
      if (here && when === "before") out.r = await act();
      const r = await real.apply(this, a);
      if (here && when === "after") out.r = await act();
      return r;
    };
  };
  for (const k of ["get", "head", "put", "delete", "list"]) hook(w.r2, k);
  hook(w.supa, "handle");
  out.off = () => back.forEach((f) => f());
  return out;
}

const WRITES = {
  "a project is added": (w) => newProject(w, { title: "New", upload: false, key: false }).then((c) => c.create),
  "a project is started": (w, o) => sendTask(w, o.p, "start", { title: "Old" }),
  "the key is kept": (w, o) => w.call("PUT", "/api/key", { body: { id: o.F.id } }),
  "the password is set": (w, o) => w.call("PUT", "/api/keybox", { body: box(o.F.id) }),
  "start over": (w) => w.call("POST", "/api/key/reset", { body: { id: NEW.id } }),
  "the settings are saved": (w) => w.call("PUT", "/api/settings", { body: { form: { sfx: true } } }),
  "the list is read": (w) => w.call("GET", "/api/projects"),
  "the deletion's own question": (w) => w.call("POST", "/api/account/delete?dry=1", { body: {} }),
};
for (const [name, write] of Object.entries(WRITES)) test(`deleted meanwhile, ${name}: nothing stays, whatever the step`, async () => {
  let ran = 0, refused = 0;
  for (const when of ["before", "after"]) for (let n = 1; ; n++) {
    const w = await makeWorld(), F = await accountOf(w), p = await newProject(w, { title: "Old" });
    const s = atStep(w, n, when, () => remove(w));
    const { r } = await logged(() => write(w, { F, p }));
    s.off();
    if (!s.what) break;
    ran++;
    const what = `${when} ${n} (${s.what})`;
    if (s.r.status !== 200) {   // (refused: a project is worked on; then nothing is deleted)
      refused++;
      assert.deepEqual(answer(s.r), [409, "account_busy"], what);
      assert.ok(own(w).length && !w.r2.objects.has(MARK), what);
      continue;
    }
    assert.deepEqual(own(w), [], what);
    assert.equal(w.r2.json(MARK).done, true, what);
    assert.equal(w.modal.tasks.length, 0, what);
    // a yes only where the deletion came after the request's last look, or where nothing was stored at all
    if (r.status === 200 && name !== "the list is read" && !name.startsWith("the deletion")) assert.equal(`${when} ${s.what}`, `after head ${MARK}`, what);
    if (r.status !== 200) assert.equal(r.data.uploads, undefined, what);
  }
  assert.ok(ran >= 6 && refused < ran, `${ran} ${refused}`);
});

test("a request cut off after it stored its file, the account deleted meanwhile: the daily clean-up takes it, and then the mark", async () => {
  const w = await makeWorld(), F = await accountOf(w);
  await newProject(w, { title: "Old" });
  const other = await startedProject(w, { user: OTHER });
  const kept = own(w, OTHER);
  const BOX = `u/${USER}/keybox.json`, { put, head } = w.r2;
  let del;
  w.r2.put = async function (key, ...a) {
    if (key !== BOX) return put.call(this, key, ...a);
    w.r2.put = put;
    del = await remove(w);
    await put.call(this, key, ...a);
    w.r2.head = async () => { throw new Error("made-up cut: the call is gone"); };
    throw new Error("made-up cut: the call is gone");
  };
  await logged(() => w.call("PUT", "/api/keybox", { body: box(F.id) }));
  w.r2.head = head;
  assert.deepEqual([del.status, own(w)], [200, [BOX]]);
  await w.r2.put(`in/${USER}/20261124-030000_abcdef/f001`, new Uint8Array(9));   // (by a link given out before)
  w.advance(3600);
  assert.deepEqual([(await sweep(w)).closed, own(w).length, w.r2.objects.has(MARK)], [0, 2, true], "a link or a token may still be good");
  w.advance(DAY);
  const day1 = await logged(() => sweepDaily(w.env, deps(w)));
  assert.deepEqual([day1.r.closed, day1.r.failed, own(w)], [1, 0, []]);
  assert.match(day1.lines.find((l) => l.startsWith("sweep ")), /^sweep users 1 .* ops \d+ closed 1$/);
  for (const l of day1.lines) assert.ok(!l.includes(USER), l);
  assert.deepEqual(w.r2.keys("gone/"), []);
  assert.deepEqual(own(w, OTHER), kept, "another account keeps every file");
  assert.equal((await w.call("GET", "/api/projects", { user: OTHER })).data.jobs[0].id, other.id);
});

test("a deletion cut off at any step after the account was closed is finished by the daily clean-up", async () => {
  let ran = 0;
  for (let n = 1; ; n++) {
    const w = await makeWorld();
    await startedProject(w);
    await runLastTask(w);
    await newProject(w, { user: OTHER });
    let k = 0, closed = false;
    const cut = cutAt(w, (what) => { closed ||= what === "rpc/retire_account"; return closed && ++k === n; }, "after");
    try { await logged(() => remove(w).catch(() => {})); } finally { cut.end(); }
    if (!cut.fired) break;
    ran++;
    if (n === 1) {   // (cut right after the account was closed: no mark yet, the sign-in user is there; asking again finishes it)
      assert.ok(!w.r2.objects.has(MARK));
      assert.equal((await remove(w)).status, 200);
    }
    w.advance(DAY);
    await logged(() => sweep(w));
    assert.deepEqual([n, own(w), w.supa.deletedUsers, w.r2.keys("gone/")], [n, [], [USER], []]);
  }
  assert.ok(ran >= 6, String(ran));
});

test("a start's hold that comes in after the account was closed stops the sign-in user's deletion: the daily clean-up finishes it", async () => {
  const w = await makeWorld();
  await newProject(w, { title: "Old" });
  const admin = w.supa.handleAdmin;
  w.supa.handleAdmin = async function (u, init) {
    w.supa.handleAdmin = admin;
    assert.equal(w.supa.holdNamed({ p_user: USER, p_job: "20261124-030000_abcdef", p_credits: 9, p_free_per_month: 100, p_since: "2026-11-01" }).ok, true);
    return admin.call(this, u, init);
  };
  const { r } = await logged(() => remove(w));
  assert.deepEqual([answer(r), own(w), w.supa.deletedUsers || [], w.supa.tables.jobs.length], [[503, "accounts_error"], [], [], 1]);
  w.advance(DAY);
  const day1 = await logged(() => sweep(w));
  assert.deepEqual([day1.r.failed, w.supa.deletedUsers, w.supa.tables.jobs, w.r2.keys("gone/")], [0, [USER], [], []]);
});

// ---- no answer of the database deletes anything: files go by the mark alone
const id = (n) => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;   // (the first eight: a mailbox of its own, world.mjs)
const LOST = /^folders without an account/;
/** Six accounts with a project each; the profile question of the clean-up is answered by `reply(rows)`. */
async function six(reply) {
  const w = await makeWorld(), users = [1, 2, 3, 4, 5, 6].map(id);
  for (const user of users) assert.equal((await newProject(w, { user })).create.status, 200);
  const all = w.r2.keys("").filter((k) => /^(u|in|ch)\//.test(k)), real = w.supa.handle;
  w.supa.handle = async function (u, init) {
    const r = await real.call(this, u, init);
    return String(u).includes("/profiles?id=in.") ? reply(await r.json()) : r;
  };
  return { w, users, all, left: () => w.r2.keys("").filter((k) => /^(u|in|ch)\//.test(k)) };
}
const says = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
for (const [name, reply, line] of [
  ["the database is down", () => { throw new TypeError("made-up outage"); }, /^folders without an account not counted$/],
  ["the database answers with an error", () => says({ message: "made-up" }, 500), /^folders without an account not counted$/],
  ["an answer that is no list", () => says({}), /^folders without an account not counted$/],
  ["an empty list", () => says([]), /^folders without an account 6 of 6 bytes [1-9]\d* in 6$/],
  ["half a page of accounts", (rows) => says(rows.slice(0, 3)), /^folders without an account 3 of 6 bytes [1-9]\d* in 3$/],
]) test(`living accounts, ${name}: the clean-up deletes nothing and says so`, async () => {
  const { w, users, all, left } = await six(reply);
  for (let day = 0; day < 3; day++) {
    const { r, lines } = await logged(() => sweepDaily(w.env, deps(w)));
    assert.deepEqual([r.closed, r.deleted, r.users, r.pass], [0, 0, 6, 1]);
    assert.match(lines.find((l) => LOST.test(l)), line);
    for (const l of lines) assert.ok(!users.some((u) => l.includes(u)), l);
    w.advance(DAY);
  }
  assert.deepEqual(left(), all);
});

test("an account made a moment ago, not in the database's answer yet: it is counted and keeps everything", async () => {
  const NEWCOMER = id(7);
  const { w, all, left } = await six((rows) => says(rows.filter((r) => r.id !== NEWCOMER)));
  assert.equal((await newProject(w, { user: NEWCOMER })).create.status, 200);
  const now = left();
  assert.ok(now.length > all.length);
  const { r, lines } = await logged(() => sweepDaily(w.env, deps(w)));
  assert.deepEqual([r.closed, r.lost.folders, r.lost.asked, left()], [0, 1, 7, now]);
  assert.match(lines.find((l) => LOST.test(l)), /^folders without an account 1 of 7 bytes [1-9]\d* in 1$/);
  assert.equal((await w.call("GET", "/api/projects", { user: NEWCOMER })).data.jobs.length, 1);
});

test("what an older version left of a deleted account (no mark): counted with its bytes, not deleted; living accounts are not counted", async () => {
  const w = await makeWorld();
  await newProject(w, { user: OTHER });
  await accountOf(w);
  assert.equal((await sweep(w)).lost.folders, 0);
  assert.equal((await remove(w)).status, 200);
  await w.r2.delete(MARK);
  await w.r2.put(`u/${USER}/added.json`, "12345");
  await w.r2.put(`in/${USER}/20261124-030000_abcdef/f001`, new Uint8Array(9));
  const r = await sweep(w);
  assert.deepEqual([r.closed, r.lost, own(w).length], [0, { folders: 1, asked: 2, sized: 1, bytes: 14 }, 2]);
});

test("a wrong database, 100 folders to a page: the count stays small in calls, and the marks go on as before", async () => {
  const w = await makeWorld();
  for (let n = 0; n < 100; n++) await w.r2.put(`u/${id(n)}/key.json`, "{}");
  w.supa.deletedUsers = Array.from({ length: 100 }, (_, n) => id(n));
  await w.r2.put(`gone/${id(200)}.json`, JSON.stringify({ v: 1, at: 1, done: true }));
  await w.r2.put(`u/${id(200)}/key.json`, "{}");
  const r = await sweep(w);
  assert.deepEqual([r.lost.folders, r.lost.sized, r.closed, w.r2.keys("u/").length, w.r2.keys("gone/").length], [100, 10, 1, 100, 0]);
  assert.ok(r.ops < 150, String(r.ops));
});

test("a mark that cannot be read as one is no sign: the account's files stay, the run counts it as failed", async () => {
  for (const bad of ["", "{", "null", "{}", "[]", '{"v":1}', '{"v":1,"at":0}', '{"v":1,"at":"soon"}', '{"v":2,"at":1}']) {
    const w = await makeWorld();
    await newProject(w);
    const all = own(w);
    await w.r2.put(MARK, bad);
    const { r, lines } = await logged(() => sweepDaily(w.env, deps(w)));
    assert.deepEqual([bad, r.closed, r.failed, own(w), w.supa.deletedUsers || [], w.r2.objects.has(MARK)], [bad, 0, 1, all, [], true]);
    for (const l of lines) assert.ok(!l.includes(USER), l);
  }
});

test("an account that is there: one look per request that stored something, none for a read; an unreadable look changes no answer", async () => {
  const w = await makeWorld();
  await accountOf(w);
  let looks = 0;
  const real = w.r2.head;
  w.r2.head = async function (key) { if (key === MARK) looks++; return real.call(this, key); };
  const save = () => w.call("PUT", "/api/settings", { body: { form: { sfx: true } } });
  assert.deepEqual([(await save()).status, looks], [200, 1]);
  assert.deepEqual([(await w.call("GET", "/api/settings")).status, looks], [200, 1]);
  w.r2.head = async () => { throw new Error("made-up store outage"); };
  assert.equal((await save()).status, 200);
  assert.ok(own(w).length);
});
