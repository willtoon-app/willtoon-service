// SPDX-License-Identifier: AGPL-3.0-only
// An account with several keys: one per browser that began without the password. Projects under each of them (jobs.json
// `kid`), the key boxes of all under one password (PUT /api/keybox {boxes, was}), "Start fresh" (POST /api/key/fresh), and
// the page before several keys against this Worker: it loses no project and writes over no box of another key.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, startedProject, sendTask, runLastTask, accountOf, withCode, WT, USER, OTHER } from "../testlib/world.mjs";
import { cutAt } from "../testlib/cut.mjs";

const get = async (w, path) => (await w.call("GET", path)).data;
const put = (w, path, body) => w.call("PUT", path, { body });
const answer = (r) => [r.status, r.data.code];
const stored = (w) => w.r2.json(`u/${USER}/keybox.json`);
const nonces = (f) => (f ? [f, ...(f.more || [])].map((b) => b.nonce) : []);
const ids = (f) => (f ? [f, ...(f.more || [])].map((b) => b.id) : []);
const b64 = (n) => Buffer.from(crypto.getRandomValues(new Uint8Array(n))).toString("base64url");
const shape = (id) => ({ v: 1, kdf: "pbkdf2-sha256", iter: 600000, salt: b64(16), nonce: b64(12), id, ct: b64(48) });   // (never opened)
const titleOf = (acct, row) => WT.decryptText(acct.ak, row.title_enc, { user: USER, ctx: `title:${row.id}` });

test("a project under a second key: taken only when the page says so; the list names the key; it runs like any other", async () => {
  const w = await makeWorld();
  const first = await accountOf(w), second = await WT.makeAccountKey();
  const a = await startedProject(w, { title: "Made here" });
  await runLastTask(w);
  const bare = await newProject(w, { key: false });
  const { wrapped } = await WT.makeProjectKey(second.ak, { user: USER, job: bare.id });
  assert.deepEqual(answer(await put(w, `/api/projects/${bare.id}/key`, { key: wrapped })), [409, "wrong_account_key"]);
  for (const own of [1, "true", null]) assert.equal((await put(w, `/api/projects/${bare.id}/key`, { key: wrapped, own })).status, 409);
  assert.equal(w.r2.json(`ch/${USER}/${bare.id}/key.json`), null);
  const b = await startedProject(w, { title: "Made there", own: second });
  await runLastTask(w);
  const rows = (await get(w, "/api/projects")).jobs, row = (c) => rows.find((r) => r.id === c.id);
  assert.deepEqual([row(a).kid, row(b).kid, "kid" in row(bare)], [first.id, second.id, false]);
  assert.deepEqual([await titleOf(first, row(a)), await titleOf(second, row(b))], ["Made here", "Made there"]);
  assert.deepEqual([row(a).state, row(b).state], ["done", "done"]);
  const view = await get(w, `/api/projects/${b.id}`);
  assert.equal(view.key.id, second.id);
  await WT.openProjectKey(second.ak, view.key, { user: USER, job: b.id });
  assert.equal((await get(w, "/api/account")).key.id, first.id);   // the first key stays the first
});

test("the key boxes: one step for all, only over those the page read, the first key's box in front", async () => {
  const w = await makeWorld();
  const first = await accountOf(w), k2 = "2222222222222222", k3 = "3333333333333333";
  const two = [shape(k2), shape(first.id)];
  assert.deepEqual((await put(w, "/api/keybox", { boxes: two, was: [] })).data, { ok: true });
  assert.deepEqual(ids(stored(w)), [first.id, k2]);
  assert.deepEqual((await get(w, "/api/account")).key, { id: first.id, box: true, boxes: [first.id, k2] });
  assert.deepEqual(await get(w, "/api/keybox"), stored(w));
  const was = nonces(stored(w)), before = stored(w);
  assert.deepEqual((await put(w, "/api/keybox", { boxes: two, was: [] })).data, { ok: true });   // the same again: its answer was lost
  for (const wrong of [[], [...was].reverse(), was.slice(0, 1), [b64(12), b64(12)]])
    assert.deepEqual(answer(await put(w, "/api/keybox", { boxes: [shape(k3)], was: wrong })), [409, "keybox_changed"]);
  assert.deepEqual(stored(w), before);
  assert.equal((await put(w, "/api/keybox", { boxes: [shape(k3), ...two], was })).status, 200);
  assert.deepEqual(ids(stored(w)), [first.id, k3, k2]);
  const now = nonces(stored(w)), sound = stored(w);
  for (const bad of [{ boxes: [], was: now }, { boxes: two }, { boxes: two, was: "x" }, { boxes: two, was: ["short"] }, { boxes: two, was: now, extra: 1 },
    { boxes: [shape(k2), shape(k2)], was: now }, { boxes: [{ ...shape(k2), iter: 1000 }], was: now }, { boxes: [{ ...shape(k2), more: [] }], was: now },
    { boxes: [shape("nope")], was: now }])
    assert.deepEqual(answer(await put(w, "/api/keybox", bad)), [400, "bad_keybox"], JSON.stringify(bad).slice(0, 80));
  const nine = Array.from({ length: 9 }, (_, i) => shape(String(i).padStart(16, "0")));
  assert.deepEqual(answer(await put(w, "/api/keybox", { boxes: nine, was: now })), [409, "too_many_keys"]);
  assert.deepEqual(stored(w), sound);
  assert.equal((await put(w, "/api/keybox", { boxes: nine.slice(1), was: now })).status, 200);   // (no project under any: they may go)
});

test("a new password never leaves out a box whose key has a project, whoever sends it", async () => {
  const w = await makeWorld();
  const first = await accountOf(w), other = await WT.makeAccountKey();
  await newProject(w, { title: "Here" });
  const theirs = await newProject(w, { title: "There", own: other });
  await put(w, "/api/keybox", { boxes: [shape(first.id), shape(other.id)], was: [] });
  const before = stored(w), mine = [shape(first.id)];
  assert.deepEqual(answer(await put(w, "/api/keybox", { boxes: mine, was: nonces(before) })), [409, "box_needed"]);
  assert.deepEqual(stored(w), before);
  // sent along as it is: it stays as it was (the old password goes on opening it: many_keys_page.test.mjs)
  assert.equal((await put(w, "/api/keybox", { boxes: [...mine, before.more[0]], was: nonces(before) })).status, 200);
  assert.deepEqual([stored(w).nonce, stored(w).more], [mine[0].nonce, before.more]);
  // the first key's too: the rows from before `kid` are under it
  const rows = w.r2.json(`u/${USER}/jobs.json`).map(({ kid, ...r }) => (kid === first.id ? r : { ...r, kid }));
  await w.r2.put(`u/${USER}/jobs.json`, JSON.stringify(rows));
  assert.deepEqual(answer(await put(w, "/api/keybox", { boxes: [before.more[0]], was: nonces(stored(w)) })), [409, "box_needed"]);
  await w.call("POST", `/api/projects/${theirs.id}/delete`);
  assert.equal((await put(w, "/api/keybox", { boxes: mine, was: nonces(stored(w)) })).status, 200);   // (its project is gone)
  assert.deepEqual(ids(stored(w)), [first.id]);
});

test("projects under at most 8 keys: the ninth is told so before anything is uploaded; a key without a project does not count", async () => {
  const w = await makeWorld();
  const first = await accountOf(w), keys = await Promise.all(Array.from({ length: 9 }, () => WT.makeAccountKey()));
  const of = [];
  for (const k of keys.slice(0, 8)) of.push(await newProject(w, { own: k, upload: false }));
  const bare = await newProject(w, { key: false, upload: false });
  const send = async (k) => put(w, `/api/projects/${bare.id}/key`, { key: (await WT.makeProjectKey(k.ak, { user: USER, job: bare.id })).wrapped, own: true });
  const no = await send(keys[8]);
  assert.deepEqual([...answer(no), no.data.max], [409, "too_many_keys", 8]);
  assert.equal(w.r2.json(`ch/${USER}/${bare.id}/key.json`), null);
  assert.deepEqual(answer(await send(first)), [409, "too_many_keys"]);
  assert.equal((await newProject(w, { own: keys[3], upload: false })).acct.id, keys[3].id);   // (one of the eight goes on)
  await w.call("POST", `/api/projects/${of[0].id}/delete`);
  assert.equal((await send(keys[8])).status, 200);
});

test("the page before several keys sets its box where there is no room: one without a project goes, or nothing does", async () => {
  const w = await makeWorld();
  const first = await accountOf(w), eight = await Promise.all(Array.from({ length: 8 }, () => WT.makeAccountKey()));
  for (const k of eight.filter((_, i) => i !== 5)) await newProject(w, { own: k, upload: false });
  await put(w, "/api/keybox", { boxes: eight.map((k) => shape(k.id)), was: [] });
  const last = await newProject(w, { own: eight[5], upload: false }), before = stored(w), mine = shape(first.id);
  assert.deepEqual(answer(await put(w, "/api/keybox", mine)), [409, "too_many_keys"]);
  assert.deepEqual(stored(w), before);
  await w.call("POST", `/api/projects/${last.id}/delete`);
  assert.equal((await put(w, "/api/keybox", mine)).status, 200);
  assert.deepEqual(ids(stored(w)), [first.id, ...eight.map((k) => k.id).filter((_, i) => i !== 5)]);
  assert.deepEqual(stored(w).more.map((b) => b.nonce), nonces(before).filter((_, i) => i !== 5));
});

test("the same page's \"remove the passphrase\": only the one box it knows, and only where a recovery code opens the rest", async () => {
  const w = await makeWorld(), code = await WT.makeAccountKey(), other = await WT.makeAccountKey();
  const drop = () => w.call("DELETE", "/api/keybox");
  assert.equal((await drop()).status, 200);
  assert.equal(w.r2.objects.has(`u/${USER}/keybox.json`), false);
  await put(w, "/api/key", { id: code.id });   // (as that page did: its key was shown with a code)
  const set = (list) => put(w, "/api/keybox", { boxes: list.map((k) => shape(k.id)), was: nonces(stored(w)) });
  await set([code, other]);
  const two = stored(w);
  assert.deepEqual(answer(await drop()), [409, "keybox_changed"]);
  assert.deepEqual(stored(w), two);
  await set([code]);
  assert.deepEqual((await drop()).data, { ok: true });
  assert.equal((await w.call("GET", "/api/keybox")).status, 404);
  assert.deepEqual((await get(w, "/api/account")).key, { id: code.id, box: false, code: true });
  assert.equal((await drop()).status, 200);
  // a password again, from either page
  assert.equal((await put(w, "/api/keybox", { boxes: [shape(code.id)], was: [] })).status, 200);
  await drop();
  assert.equal((await put(w, "/api/keybox", shape(code.id))).status, 200);
  assert.deepEqual(ids(stored(w)), [code.id]);
  // a box put while it is asked for stays
  const real = w.r2.put.bind(w.r2);
  let once = true;
  w.r2.put = async (k, v, o) => {
    if (once && k.endsWith("/keybox.json") && v === "null") { once = false; await set([code, other]); }
    return real(k, v, o);
  };
  assert.deepEqual(answer(await drop()), [409, "keybox_changed"]);
  w.r2.put = real;
  assert.deepEqual([once, ids(stored(w))], [false, [code.id, other.id]]);
  // a first key made without a code: its box is the only way on another device
  const v = await makeWorld(), silent = await accountOf(v);
  await put(v, "/api/keybox", { boxes: [shape(silent.id)], was: [] });
  assert.deepEqual(answer(await v.call("DELETE", "/api/keybox")), [409, "keybox_changed"]);
  assert.deepEqual(ids(stored(v)), [silent.id]);
});

test("two browsers at the first sign-in at the same moment: one key is the first, the other browser is told so", async () => {
  for (let k = 0; k < 4; k++) {
    const w = await makeWorld(), a = await WT.makeAccountKey(), b = await WT.makeAccountKey();
    const real = w.r2.get.bind(w.r2);
    let n = 0, open;
    const both = new Promise((ok) => { open = ok; });
    w.r2.get = async (key) => { const o = await real(key); if (key.endsWith("/key.json") && n < 2) { if (++n === 2) open(); await Promise.race([both, new Promise((ok) => setTimeout(ok, 50))]); } return o; };
    const rs = await Promise.all([a, b].map((x) => put(w, "/api/key", { id: x.id, nocode: true })));
    w.r2.get = real;
    assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409]);
    assert.equal((await get(w, "/api/account")).key.id, rs[0].status === 200 ? a.id : b.id);
  }
});

test("two devices at the same moment: one write goes through, the other is told and repeats; nobody's box is lost", async () => {
  const w = await makeWorld();
  const first = await accountOf(w), k2 = "2222222222222222", k3 = "3333333333333333";
  const made = await Promise.all([put(w, "/api/keybox", { boxes: [shape(first.id)], was: [] }), put(w, "/api/keybox", { boxes: [shape(k2)], was: [] })]);
  assert.deepEqual(made.map((r) => r.status).sort(), [200, 409]);
  assert.equal(ids(stored(w)).length, 1);
  await put(w, "/api/keybox", { boxes: [shape(first.id)], was: nonces(stored(w)) });
  const add = async (id) => {   // as the page does it: read, add its own, repeat when told so
    for (let n = 1; ; n++) {
      const f = await get(w, "/api/keybox"), { more = [], ...one } = f;
      const r = await put(w, "/api/keybox", { boxes: [one, ...more, shape(id)], was: nonces(f) });
      if (r.status === 200) return n;
      assert.deepEqual(answer(r), [409, "keybox_changed"]);
    }
  };
  const tries = await Promise.all([add(k2), add(k3)]);
  assert.deepEqual(ids(stored(w)).sort(), [first.id, k2, k3].sort());
  assert.ok(Math.max(...tries) <= 3, String(tries));
});

const freshWith = (w, keep, jobs) => w.call("POST", "/api/key/fresh", { body: { keep: keep.map((k) => k.id), jobs: jobs.map((c) => c.id) } });
const listed = async (w) => (await get(w, "/api/projects")).jobs.map((r) => r.id).sort();
const held = (w) => w.supa.tables.jobs.filter((j) => j.status === "held").length;
const BOX = { env: { BOX_BILLING: "1", FREE_CREDITS_PER_MONTH: "1000" } };
// act() once, just before the list is written with a project marked `deleting`
function beforeMark(w, act) {
  const real = w.r2.put.bind(w.r2), out = {};
  w.r2.put = async (k, v, o) => {
    if (!out.at && k.endsWith("/jobs.json") && String(v).includes("\"deleting\"")) { out.at = 1; out.r = await act(); }
    return real(k, v, o);
  };
  out.off = () => { w.r2.put = real; };
  return out;
}
// act() once, when the first files of a marked project are about to go
function whileFilesGo(w, act) {
  const real = w.r2.list.bind(w.r2), out = {};
  w.r2.list = async (o) => {
    if (!out.at && /^ch\//.test(o?.prefix || "")) { out.at = 1; out.r = await act(); }
    return real(o);
  };
  out.off = () => { w.r2.list = real; };
  return out;
}

test("Start fresh: only the projects this device cannot open go; no key box and not the first key", async () => {
  const w = await makeWorld();
  const lost = await accountOf(w), here = await WT.makeAccountKey(), third = await WT.makeAccountKey();
  const old = await startedProject(w, { title: "Old" });
  await runLastTask(w);
  const mine = await startedProject(w, { title: "Mine", own: here });
  await runLastTask(w);
  const other = await newProject(w, { title: "Third", own: third });
  // a row from before `kid`: it is under the first key
  const rows = w.r2.json(`u/${USER}/jobs.json`).map(({ kid, ...r }) => (r.id === old.id ? r : { ...r, kid }));
  await w.r2.put(`u/${USER}/jobs.json`, JSON.stringify(rows));
  const bare = await newProject(w, { key: false });
  const theirs = await newProject(w, { user: OTHER });
  await w.call("POST", "/api/favorites", { body: { id: old.id, on: true } });
  await put(w, "/api/keybox", { boxes: [shape(lost.id), shape(here.id), shape(third.id)], was: [] });
  const boxes = stored(w), all = w.r2.keys("").length;
  for (const bad of [{}, { keep: [] }, { keep: here.id, jobs: [] }, { keep: ["nope"], jobs: [] }, { keep: [], jobs: [old.id] }, { keep: [here.id] },
    { keep: Array(65).fill(here.id), jobs: [] }, { keep: [here.id], jobs: [1] }, { keep: [here.id], jobs: old.id }, { keep: [here.id], jobs: [], all: true }])
    assert.deepEqual(answer(await w.call("POST", "/api/key/fresh", { body: bad })), [400, "bad_fresh"], JSON.stringify(bad).slice(0, 80));
  // one the question did not name: nothing goes
  for (const some of [[], [old], [other], [mine, bare, theirs]]) assert.deepEqual(answer(await freshWith(w, [here], some)), [409, "list_changed"]);
  assert.equal(w.r2.keys("").length, all);
  const left = (await get(w, "/api/account")).available;
  const r = await freshWith(w, [here], [old, other, mine, theirs]);   // (one this device opens is never deleted, named or not)
  assert.deepEqual(r.data, { ok: true, deleted: 2 });
  assert.deepEqual(await listed(w), [mine.id, bare.id].sort());
  for (const gone of [old, other]) for (const p of ["ch", "in"]) assert.deepEqual(w.r2.keys(`${p}/${USER}/${gone.id}/`), []);
  assert.ok(w.r2.keys(`ch/${USER}/${mine.id}/`).length > 2);
  assert.ok(w.r2.keys(`in/${OTHER}/${theirs.id}/`).length > 0);
  assert.deepEqual(stored(w), boxes);
  assert.deepEqual((await get(w, "/api/account")).key, { id: lost.id, box: true, boxes: [lost.id, here.id, third.id] });
  assert.equal((await get(w, "/api/account")).available, left);   // no credit or page moves by it
  assert.deepEqual((await freshWith(w, [here], [old, other])).data, { ok: true, deleted: 0 });
  // the device whose comics went goes on under its key, also with the page before several keys (no `own`)
  const again = await newProject(w, { title: "Once more" });
  assert.equal((await get(w, "/api/projects")).jobs.find((x) => x.id === again.id).kid, lost.id);
});

test("Start fresh asked with an old picture of the account, or sent again later: refused, nothing is deleted", async () => {
  const w = await makeWorld();
  const F = await accountOf(w), B = await WT.makeAccountKey();
  const f = await newProject(w, { title: "F's" }), b = await newProject(w, { title: "B's", own: B });
  await put(w, "/api/keybox", { boxes: [shape(F.id), shape(B.id)], was: [] });
  // F's device asked before B's project was there
  assert.deepEqual(answer(await freshWith(w, [F], [])), [409, "list_changed"]);
  // B's device starts fresh; F's goes on, with a box anew; the very same call comes again
  assert.equal((await freshWith(w, [B], [f])).data.deleted, 1);
  const later = await newProject(w, { title: "F's later one" });
  await put(w, "/api/keybox", { boxes: [shape(F.id), stored(w).more[0]], was: nonces(stored(w)) });
  const boxes = stored(w);
  assert.deepEqual(answer(await freshWith(w, [B], [f])), [409, "list_changed"]);
  assert.deepEqual(await listed(w), [b.id, later.id].sort());
  assert.deepEqual(stored(w), boxes);
  // a box put while it runs stays
  const gap = whileFilesGo(w, () => put(w, "/api/keybox", { boxes: [shape(F.id), shape(B.id)], was: nonces(boxes) }));
  assert.equal((await freshWith(w, [B], [later])).data.deleted, 1);
  gap.off();
  assert.equal(gap.r.status, 200);
  assert.deepEqual([ids(stored(w)), stored(w).nonce === boxes.nonce], [[F.id, B.id], false]);
  // a project made while it runs, or between the question and the mark: it stays
  const one = await newProject(w, { title: "One" });
  const during = whileFilesGo(w, () => newProject(w, { title: "During" }));
  assert.equal((await freshWith(w, [B], [one])).data.deleted, 1);
  during.off();
  const between = beforeMark(w, () => newProject(w, { title: "Between" }));
  assert.deepEqual(answer(await freshWith(w, [B], [during.r])), [409, "list_changed"]);
  between.off();
  assert.deepEqual(await listed(w), [b.id, during.r.id, between.r.id].sort());
});

test("Start fresh while one of those projects is worked on: refused, nothing deleted; one of this device's own does not matter", async () => {
  const w = await makeWorld();
  await accountOf(w);
  const here = await WT.makeAccountKey();
  const done = await startedProject(w, { title: "Done" });
  await runLastTask(w);
  const busy = await startedProject(w, { title: "Busy" });
  const keys = w.r2.keys("").length;
  assert.deepEqual(answer(await freshWith(w, [here], [done, busy])), [409, "account_busy"]);
  assert.equal(w.r2.keys("").length, keys);
  assert.ok(w.r2.json(`u/${USER}/jobs.json`).every((r) => !r.deleting));
  await runLastTask(w);
  const mine = await startedProject(w, { title: "Mine", own: here });
  assert.deepEqual((await freshWith(w, [here], [done, busy])).data, { ok: true, deleted: 2 });
  await runLastTask(w);
  assert.deepEqual((await get(w, "/api/projects")).jobs.map((r) => [r.id, r.state]), [[mine.id, "done"]]);
});

for (const [rule, opts] of [["pages", {}], ["text boxes", BOX]]) {
  test(`a start on another device while Start fresh runs (priced by ${rule}): one of the two is refused, and nothing stays held`, async () => {
    // first the mark, then the start: refused, the project goes
    const w = await makeWorld(opts), here = await WT.makeAccountKey();
    const one = await startedProject(w, { title: "One" });
    await runLastTask(w);
    const two = await newProject(w, { title: "Two" });
    await get(w, "/api/projects");
    const left = (await get(w, "/api/account")).available, sent = w.modal.tasks.length;
    const late = whileFilesGo(w, () => sendTask(w, two, "start", { title: "Two" }));
    assert.deepEqual((await freshWith(w, [here], [one, two])).data, { ok: true, deleted: 2 });
    late.off();
    assert.ok([[409, "deleting"], [404, "no_project"]].some((x) => x.join() === answer(late.r).join()), answer(late.r).join());
    assert.equal(w.modal.tasks.length, sent);
    assert.deepEqual([held(w), (await get(w, "/api/account")).available, await listed(w)], [0, left, []]);
    // first the start, then the mark: Start fresh is refused, the project runs and is charged as ever
    const three = await startedProject(w, { title: "Three" });
    await runLastTask(w);
    const four = await newProject(w, { title: "Four" });
    await get(w, "/api/projects");
    const early = beforeMark(w, () => sendTask(w, four, "start", { title: "Four" }));
    assert.deepEqual(answer(await freshWith(w, [here], [three, four])), [409, "account_busy"]);
    early.off();
    assert.equal(early.r.status, 200);
    assert.deepEqual(await listed(w), [three.id, four.id].sort());
    await runLastTask(w);
    assert.equal((await get(w, "/api/projects")).jobs.find((r) => r.id === four.id).state, opts.env ? "awaiting" : "done");
    assert.equal(held(w), 0);
    assert.deepEqual((await freshWith(w, [here], [three, four])).data, { ok: true, deleted: 2 });
    w.advance(3 * 86400);
    await get(w, "/api/projects");
    assert.equal(held(w), 0);
  });

  test(`Start fresh in the middle of a start, at each of its writes of the list (priced by ${rule}): never a task or a hold without its project`, async () => {
    // whole: Start fresh runs from beginning to end in the gap; else it has marked the project and waits before its files
    for (const whole of [true, false]) {
    const ends = [];
    for (let at = 1; at <= 6; at++) {
      const w = await makeWorld(opts), here = await WT.makeAccountKey();
      const c = await newProject(w, { title: "C" }), real = w.r2.put.bind(w.r2), list = w.r2.list.bind(w.r2);
      const left = (await get(w, "/api/account")).available;
      let n = 0, f = null, marked, started;
      const mark = new Promise((ok) => { marked = ok; }), over = new Promise((ok) => { started = ok; });
      w.r2.put = async (k, v, o) => {
        if (k.endsWith("/jobs.json") && ++n === at) {
          w.r2.put = real;
          if (!whole) w.r2.list = async (o2) => { if (/^ch\//.test(o2?.prefix || "")) { marked(); await over; } return list(o2); };
          f = freshWith(w, [here], [c]);
          await (whole ? f : Promise.race([mark, f]));
        }
        return real(k, v, o);
      };
      const s = await sendTask(w, c, "start", { title: "C" });
      started();
      f = await f;
      w.r2.put = real;
      w.r2.list = list;
      const there = (await listed(w)).includes(c.id);
      if (!f) break;   // (this start wrote the list fewer times)
      ends.push(`${f.status} ${s.status}`);
      assert.ok([whole ? "200 404" : "200 409", "409 200"].includes(ends.at(-1)), `${at}: ${ends.at(-1)} ${JSON.stringify([f.data, s.data])}`);
      if (s.status === 409) assert.equal(s.data.code, "deleting");
      assert.equal(there, f.status === 409, `write ${at}`);
      assert.equal(w.modal.tasks.length, there ? 1 : 0, `write ${at}`);
      if (there) await runLastTask(w);
      await get(w, "/api/projects");
      assert.equal(held(w), 0, `write ${at}`);
      if (!there) assert.equal((await get(w, "/api/account")).available, left, `write ${at}`);
    }
    assert.ok(ends.length >= 3 && ends[0].startsWith("200") && ends.at(-1) === "409 200", ends.join(", "));
    }
  });
}

test("a task on another device in the same gap: refused for a marked project; one that came first is seen and nothing goes", async () => {
  const w = await makeWorld(), here = await WT.makeAccountKey();
  const a = await startedProject(w, { title: "A" });
  await runLastTask(w);
  const b = await startedProject(w, { title: "B" });
  await runLastTask(w);
  await get(w, "/api/projects");
  const edit = () => sendTask(w, a, "edit", { page: "001", lines: [{ id: "b1", tr: "x" }] });
  const first = beforeMark(w, edit);
  assert.deepEqual(answer(await freshWith(w, [here], [a, b])), [409, "account_busy"]);
  first.off();
  assert.equal(first.r.status, 200, JSON.stringify(first.r.data));
  await runLastTask(w);
  const rows = w.r2.json(`u/${USER}/jobs.json`).map((r) => ({ ...r, deleting: Math.floor(w.now / 1000) }));
  await w.r2.put(`u/${USER}/jobs.json`, JSON.stringify(rows));
  const sent = w.modal.tasks.length;
  assert.deepEqual(answer(await edit()), [409, "deleting"]);
  for (const action of ["continue", "redo"]) assert.deepEqual(answer(await sendTask(w, a, action, action === "redo" ? { page: "001" } : {}, { next: null })), [409, "deleting"], action);
  const c = await newProject(w, { title: "C" });
  await w.r2.put(`u/${USER}/jobs.json`, JSON.stringify(w.r2.json(`u/${USER}/jobs.json`).map((r) => ({ ...r, deleting: 1 }))));
  assert.deepEqual(answer(await sendTask(w, c, "start", { title: "C" })), [409, "deleting"]);
  assert.deepEqual([w.modal.tasks.length, held(w)], [sent, 0]);
});

test("one project deleted while it is started on another device: the same guard", async () => {
  const w = await makeWorld(BOX);
  const a = await newProject(w, { title: "A" });
  const del = (c) => w.call("POST", `/api/projects/${c.id}/delete`);
  const first = beforeMark(w, () => sendTask(w, a, "start", { title: "A" }));
  assert.deepEqual(answer(await del(a)), [409, "busy"]);
  first.off();
  assert.equal(first.r.status, 200);
  await runLastTask(w);
  assert.equal((await del(a)).status, 200);
  const b = await newProject(w, { title: "B" }), left = (await get(w, "/api/account")).available;
  const late = whileFilesGo(w, () => sendTask(w, b, "start", { title: "B" }));
  assert.equal((await del(b)).status, 200);
  late.off();
  assert.deepEqual(answer(late.r), [409, "deleting"]);
  assert.deepEqual([held(w), (await get(w, "/api/account")).available, await listed(w)], [0, left, []]);
});

test("Start fresh cut off in the middle: the rest stays marked, and the same call finishes it", async () => {
  const w = await makeWorld();
  const lost = await accountOf(w), here = await WT.makeAccountKey(), made = [];
  for (const title of ["One", "Two", "Three"]) made.push(await newProject(w, { title }));
  const mine = await newProject(w, { title: "Mine", own: here });
  const list = w.r2.list.bind(w.r2);
  let n = 0;
  w.r2.list = (o) => { if (/^(ch|in)\//.test(o?.prefix || "") && ++n > 2) throw new Error("the storage is away"); return list(o); };
  assert.ok((await freshWith(w, [here], made)).status >= 500);
  w.r2.list = list;
  const rest = (await listed(w)).length;
  assert.ok(rest > 1 && rest < 4, String(rest));
  const open = made.find((c) => w.r2.json(`u/${USER}/jobs.json`).some((r) => r.id === c.id));
  assert.deepEqual(answer(await sendTask(w, open, "start", { title: "x" })), [409, "deleting"]);
  assert.equal((await freshWith(w, [here], made)).data.deleted, rest - 1);
  assert.deepEqual(await listed(w), [mine.id]);
  assert.equal((await get(w, "/api/account")).key.id, lost.id);
});

// act() once, right after the n-th read of the list of projects
function afterRead(w, act, n = 1) {
  const real = w.r2.get.bind(w.r2), out = {};
  let k = 0;
  w.r2.get = async (key, o) => {
    const got = await real(key, o);
    if (!out.at && key.endsWith("/jobs.json") && ++k === n) { out.at = 1; out.r = await act(); }
    return got;
  };
  out.off = () => { w.r2.get = real; };
  return out;
}
// act() once, just before the key boxes are written
function beforeBoxes(w, act) {
  const real = w.r2.put.bind(w.r2), out = {};
  w.r2.put = async (k, v, o) => {
    if (!out.at && k.endsWith("/keybox.json")) { out.at = 1; out.r = await act(); }
    return real(k, v, o);
  };
  out.off = () => { w.r2.put = real; };
  return out;
}

test("a project made on another device while the boxes are written without its key's box: the write is refused, the boxes stay as they were", async () => {
  for (const [gap, name] of [[afterRead, "after the list was read"], [beforeBoxes, "just before the write"]]) {
    const w = await makeWorld(), F = await accountOf(w), B = await WT.makeAccountKey();
    await newProject(w, { title: "F's" });
    await put(w, "/api/keybox", { boxes: [shape(F.id), shape(B.id)], was: [] });
    const before = stored(w), mine = [shape(F.id)];
    const g = gap(w, () => newProject(w, { title: "B's", own: B }));
    const r = await put(w, "/api/keybox", { boxes: mine, was: nonces(before) });
    g.off();
    assert.ok(g.r.id, name);
    assert.deepEqual([answer(r), stored(w)], [[409, "box_needed"], before], name);
    // sent along, as the page then does
    assert.equal((await put(w, "/api/keybox", { boxes: [...mine, before.more[0]], was: nonces(before) })).status, 200, name);
    // and where a third device wrote in the moment between: what it wrote stays, the needed box joins it
    const v = await makeWorld(), G = await accountOf(v), C = await WT.makeAccountKey(), k3 = shape("3333333333333333");
    await put(v, "/api/keybox", { boxes: [shape(G.id), shape(C.id)], was: [] });
    const two = stored(v), one = shape(G.id);
    let after = null;
    const p = gap(v, () => newProject(v, { title: "C's", own: C })), h = v.r2.put.bind(v.r2);
    v.r2.put = async (k, x, o) => {
      const done = await h(k, x, o);
      if (!after && done && k.endsWith("/keybox.json") && !String(x).includes("\"more\"")) { after = k3; await h(k, JSON.stringify({ ...one, more: [k3] })); }
      return done;
    };
    assert.deepEqual(answer(await put(v, "/api/keybox", { boxes: [one], was: nonces(two) })), [409, "box_needed"], name);
    p.off();
    assert.deepEqual([stored(v).nonce, stored(v).more], [one.nonce, [k3, two.more[0]]], name);
  }
});

test("the page before several keys sets its box where there is no room while one comes to need its own: nothing is lost", async () => {
  for (const gap of [afterRead, beforeBoxes]) {
    const w = await makeWorld(), first = await accountOf(w);
    const eight = await Promise.all(Array.from({ length: 8 }, () => WT.makeAccountKey()));
    for (const k of eight.slice(0, 7)) await newProject(w, { own: k, upload: false });
    await put(w, "/api/keybox", { boxes: eight.map((k) => shape(k.id)), was: [] });
    const before = stored(w), g = gap(w, () => newProject(w, { own: eight[7], upload: false }));
    const r = await put(w, "/api/keybox", shape(first.id));
    g.off();
    assert.ok(g.r.id);
    assert.deepEqual([answer(r), stored(w)], [[409, "too_many_keys"], before]);
  }
});

test("a project whose key could not be stored is under no key: it takes no place of one, and Start fresh leaves it alone", async () => {
  const w = await makeWorld(), F = await accountOf(w), seven = await Promise.all(Array.from({ length: 7 }, () => WT.makeAccountKey()));
  const eighth = await WT.makeAccountKey(), real = w.r2.put.bind(w.r2);
  for (const k of seven) await newProject(w, { own: k, upload: false });
  const p = await newProject(w, { key: false, upload: false }), q = await newProject(w, { key: false, upload: false });
  const send = async (c, k) => put(w, `/api/projects/${c.id}/key`, { key: (await WT.makeProjectKey(k.ak, { user: USER, job: c.id })).wrapped, own: true });
  w.r2.put = async (k, v, o) => { if (k.endsWith(`/${p.id}/key.json`)) throw new Error("the storage is away"); return real(k, v, o); };
  const log = [console.error, console.log];
  console.error = console.log = () => {};
  const no = await send(p, eighth).finally(() => { [console.error, console.log] = log; });
  w.r2.put = real;
  assert.ok(no.status >= 500);
  const row = () => w.r2.json(`u/${USER}/jobs.json`).find((r) => r.id === p.id);
  assert.deepEqual([row().keyed, "kid" in row()], [false, false]);
  assert.equal((await send(q, await WT.makeAccountKey())).status, 200, "the eighth key");
  // (also one that a Worker before this left with the key's name)
  await real(`u/${USER}/jobs.json`, JSON.stringify(w.r2.json(`u/${USER}/jobs.json`).map((r) => (r.id === p.id ? { ...r, kid: eighth.id } : r))));
  assert.deepEqual(answer(await freshWith(w, [F, ...seven], [p])), [409, "list_changed"]);   // (the eighth key's own one was not named)
  assert.deepEqual((await freshWith(w, [F, ...seven], [p, q])).data, { ok: true, deleted: 1 });
  assert.ok(row(), "it was in no question that a person was asked: nobody's key opens it");
  assert.equal((await send(p, eighth)).status, 200, "its key again, now stored");
});

const again = (w, id = "fedcba9876543210") => w.call("POST", "/api/key/reset", { body: { id } });

test("the older page's \"start over\": refused while another browser's projects would go with it, or those of a key without a code", async () => {
  const refused = [409, "account_key_exists"], w = await makeWorld(), B = await WT.makeAccountKey();
  await accountOf(w);
  assert.deepEqual((await again(w)).data, { ok: true });   // (nothing there: as ever)
  const v = await makeWorld(), key = await accountOf(v), a = await newProject(v, { title: "Made without a code" });
  await put(v, "/api/keybox", { boxes: [shape(key.id)], was: [] });
  const files = () => v.r2.keys("").filter((k) => !k.endsWith("/favorites.json")).join();   // (written when a project goes)
  const all = files(), rows = JSON.stringify(v.r2.json(`u/${USER}/jobs.json`));
  assert.deepEqual(answer(await again(v)), refused);
  await withCode(v);
  const b = await newProject(v, { title: "Another browser's", own: B });
  assert.deepEqual(answer(await again(v)), refused);
  await v.call("POST", `/api/projects/${b.id}/delete`);
  assert.deepEqual([files(), JSON.stringify(v.r2.json(`u/${USER}/jobs.json`))], [all, rows]);
  // all of them another browser's: refused as well
  const c = await newProject(v, { title: "Again another browser's", own: B });
  await v.call("POST", `/api/projects/${a.id}/delete`);
  assert.deepEqual(answer(await again(v)), refused);
  // one that comes while it is looked at
  await v.call("POST", `/api/projects/${c.id}/delete`);
  await newProject(v, { title: "Mine" });
  const g = beforeMark(v, () => newProject(v, { title: "Meanwhile", own: B }));
  assert.deepEqual(answer(await again(v)), refused);
  g.off();
  assert.equal((await listed(v)).length, 2);
  assert.ok(v.r2.json(`u/${USER}/jobs.json`).every((r) => !r.deleting));
  assert.equal(v.r2.json(`u/${USER}/key.json`).id, key.id);
  // an account from before, all under its one key: as it is today
  await v.call("POST", `/api/projects/${g.r.id}/delete`);
  assert.deepEqual((await again(v)).data, { ok: true });
  assert.deepEqual([await listed(v), stored(v), v.r2.json(`u/${USER}/key.json`)], [[], null, { v: 1, id: "fedcba9876543210", was: [key.id] }]);
});

for (const [rule, opts] of [["pages", {}], ["text boxes", BOX]]) {
  test(`a start on another device while the older page starts over (priced by ${rule}): one of the two is refused, and nothing stays held`, async () => {
    const w = await makeWorld(opts);
    await accountOf(w);
    await withCode(w);
    const one = await startedProject(w, { title: "One" });
    await runLastTask(w);
    const two = await newProject(w, { title: "Two" });
    await get(w, "/api/projects");
    const left = (await get(w, "/api/account")).available, sent = w.modal.tasks.length;
    // first the start, then the mark: refused, everything stays
    const early = beforeMark(w, () => sendTask(w, two, "start", { title: "Two" }));
    assert.deepEqual(answer(await again(w)), [409, "account_busy"]);
    early.off();
    assert.equal(early.r.status, 200, JSON.stringify(early.r.data));
    assert.deepEqual(await listed(w), [one.id, two.id].sort());
    await runLastTask(w);
    const three = await newProject(w, { title: "Three" });
    await get(w, "/api/projects");
    const now = (await get(w, "/api/account")).available;
    assert.ok(now < left);
    // first the mark, then the start: refused, the projects go
    const late = whileFilesGo(w, () => sendTask(w, three, "start", { title: "Three" }));
    assert.deepEqual((await again(w)).data, { ok: true });
    late.off();
    assert.deepEqual(answer(late.r), [409, "deleting"]);
    assert.equal(w.modal.tasks.length, sent + 1);
    assert.deepEqual([held(w), (await get(w, "/api/account")).available, await listed(w)], [0, now, []]);
    // a new project of another device meanwhile: it stays with its files, its hold is not touched, and the key is not changed
    await withCode(w);
    const keyNow = () => { const { next, ...k } = w.r2.json(`u/${USER}/key.json`); return k; };   // (next: what has begun)
    const key = keyNow(), B = await WT.makeAccountKey();
    const during = whileFilesGo(w, () => startedProject(w, { title: "Five", own: B }));
    assert.deepEqual(answer(await again(w, "0123456789abcdef")), [409, "account_busy"]);
    during.off();
    assert.deepEqual([await listed(w), keyNow(), held(w)], [[during.r.id], key, 1]);
    assert.ok(w.r2.keys(`in/${USER}/${during.r.id}/`).length > 1);
    await runLastTask(w);
    await get(w, "/api/projects");
    assert.equal(held(w), 0);
  });

  test(`a start that takes longer than a deletion waits for one (priced by ${rule}): the project goes, the start says so, nothing stays held`, async () => {
    const asks = { one: (w, c) => w.call("POST", `/api/projects/${c.id}/delete`), fresh: (w, c, here) => freshWith(w, [here], [c]), over: (w) => again(w) };
    let ran = 0;
    for (const [name, ask] of Object.entries(asks)) for (const whole of [true, false]) for (let at = 1; at <= 8; at++) {
      // five minutes pass at the start's `at`-th write after it took its place; whole: the deletion runs from beginning to
      // end then, else it has marked the project and its files go after the start has ended
      const w = await makeWorld(opts), here = await WT.makeAccountKey(), what = `${name} ${whole} ${at}`;
      await accountOf(w);
      await withCode(w);
      const c = await newProject(w, { title: "Slow" }), left = (await get(w, "/api/account")).available;
      const real = w.r2.put.bind(w.r2), list = w.r2.list.bind(w.r2);
      let n = 0, placed = false, d = null, marked, ended;
      const mark = new Promise((ok) => { marked = ok; }), end = new Promise((ok) => { ended = ok; });
      w.r2.put = async (k, v, o) => {
        if (placed && !d && ++n === at) {
          w.advance(301);
          if (!whole) w.r2.list = async (o2) => { if (/^ch\//.test(o2?.prefix || "")) { marked(); await end; } return list(o2); };
          d = ask(w, c, here);
          await (whole ? d : Promise.race([mark, d]));
        }
        const done = await real(k, v, o);
        if (done && k.endsWith("/jobs.json") && String(v).includes("\"ao\":{")) placed = true;
        return done;
      };
      const s = await sendTask(w, c, "start", { title: "Slow" });
      ended();
      d = await d;
      w.r2.put = real;
      w.r2.list = list;
      if (!d) break;   // (this start wrote fewer times)
      ran++;
      const there = (await listed(w)).includes(c.id);
      if (there) {   // (the start had its last write behind it: its project runs)
        assert.deepEqual([s.status, d.status], [200, 409], what);
        continue;
      }
      assert.equal(d.status, 200, `${what} ${JSON.stringify(d.data)}`);
      assert.ok([[409, "deleting"], [404, "no_project"]].some((x) => x.join() === answer(s).join()), `${what} ${answer(s).join()}`);
      w.advance(3 * 86400);
      await get(w, "/api/projects");
      assert.deepEqual([held(w), (await get(w, "/api/account")).available], [0, left], what);
    }
    assert.ok(ran >= 12, String(ran));
  });
}

test("a start that was cut short: Start fresh and the older page wait five minutes for it, as the deletion of one project does", async () => {
  for (const ask of [(w, c, here) => freshWith(w, [here], [c]), (w) => again(w)]) {
    const w = await makeWorld(BOX), here = await WT.makeAccountKey();
    await accountOf(w);
    await withCode(w);
    const c = await newProject(w, { title: "Cut" });
    await w.r2.put(`u/${USER}/jobs.json`, JSON.stringify(w.r2.json(`u/${USER}/jobs.json`).map((r) => ({ ...r, ao: { at: Math.floor(w.now / 1000), w: "0123456789abcdef" } }))));
    w.advance(295);
    assert.deepEqual(answer(await ask(w, c, here)), [409, "account_busy"]);
    w.advance(10);
    assert.equal((await ask(w, c, here)).status, 200);
    assert.deepEqual(await listed(w), []);
  }
});

test("a deletion cut off after the project's status was gone: the same call finishes it at once, and nothing else is in its way", async () => {
  const asks = { one: (w, c) => w.call("POST", `/api/projects/${c.id}/delete`), fresh: (w, c, here) => freshWith(w, [here], [c]), over: (w) => again(w),
    account: (w) => w.call("POST", "/api/account/delete", { body: {} }) };
  for (const [name, ask] of Object.entries(asks)) {
    const w = await makeWorld(BOX), here = await WT.makeAccountKey();
    await accountOf(w);
    await withCode(w);
    const c = await startedProject(w, { title: "A" });
    await runLastTask(w);
    const says = async () => [(await get(w, "/api/projects")).jobs[0], await get(w, `/api/projects/${c.id}`)].map((x) => x.deleting);
    assert.deepEqual(await says(), [undefined, undefined], name);
    const left = (await get(w, "/api/account")).available, del = w.r2.delete.bind(w.r2);
    // its status goes first, then the storage is away
    let gone = false;
    w.r2.delete = async (keys) => {
      if (gone) throw new Error("the storage is away");
      gone = true;
      await del(`ch/${USER}/${c.id}/status.json`);
      throw new Error("the storage is away");
    };
    const log = [console.error, console.log];
    console.error = console.log = () => {};
    const cut = await (name === "account" ? asks.one : ask)(w, c, here).finally(() => { [console.error, console.log] = log; });
    w.r2.delete = del;
    assert.ok(cut.status >= 500, name);
    assert.deepEqual([w.r2.json(`ch/${USER}/${c.id}/status.json`), await listed(w)], [null, [c.id]], name);
    assert.deepEqual(await says(), [1, 1], name);   // (the page can say it, and ask once more)
    assert.equal((await w.call("POST", "/api/account/delete?dry=1", { body: {} })).data.busy, false, name);
    assert.equal((await ask(w, c, here)).status, 200, name);
    if (name === "account") continue;
    assert.deepEqual([held(w), (await get(w, "/api/account")).available, await listed(w)], [0, left, []], name);
    assert.deepEqual(w.r2.keys("").filter((k) => k.includes(c.id)), [], name);
  }
  // a mark from a Worker before this one, which still took a task for a marked project: that task runs, its status or not
  for (const status of [true, false]) for (const [name, ask] of Object.entries(asks)) {
    const w = await makeWorld(BOX), here = await WT.makeAccountKey();
    await accountOf(w);
    await withCode(w);
    const c = await startedProject(w, { title: "A" }), key = `u/${USER}/jobs.json`;
    await w.r2.put(key, JSON.stringify(w.r2.json(key).map((r) => ({ ...r, deleting: Math.floor(w.now / 1000) - 600 }))));
    if (!status) await w.r2.delete(`ch/${USER}/${c.id}/status.json`);
    assert.equal((await ask(w, c, here)).status, 409, `${name} ${status}`);
    assert.deepEqual(await listed(w), [c.id], name);
  }
});

test("the page before several keys against this Worker: its own box anew, the others' boxes and projects stay", async () => {
  const w = await makeWorld();
  const first = await accountOf(w), second = await WT.makeAccountKey();
  const a = await newProject(w, { title: "First" }), b = await newProject(w, { title: "Second", own: second });
  await put(w, "/api/keybox", { boxes: [shape(first.id), shape(second.id)], was: [] });
  const file = await get(w, "/api/keybox"), other = file.more[0];
  assert.equal(file.id, first.id);   // it reads the first box and nothing else of the file
  const anew = shape(first.id);
  assert.deepEqual((await put(w, "/api/keybox", anew)).data, { ok: true });
  assert.deepEqual(stored(w), { ...anew, more: [other] });
  assert.deepEqual(answer(await put(w, "/api/keybox", shape(second.id))), [409, "keybox_wrong_key"]);
  assert.deepEqual(answer(await put(w, "/api/key", { id: second.id })), [409, "account_key_exists"]);
  assert.deepEqual(stored(w), { ...anew, more: [other] });
  assert.deepEqual((await get(w, "/api/projects")).jobs.map((r) => r.id).sort(), [a.id, b.id].sort());
  // the page of several keys then writes both anew
  assert.equal((await put(w, "/api/keybox", { boxes: [shape(first.id), shape(second.id)], was: nonces(stored(w)) })).status, 200);
  assert.deepEqual(ids(stored(w)), [first.id, second.id]);
});

test("the older page's \"start over\" asked again much later: every box and project made since stays, also another browser's", async () => {
  const w = await makeWorld(), first = await accountOf(w), mine = await WT.makeAccountKey(), other = await WT.makeAccountKey();
  await withCode(w);
  await newProject(w, { title: "Before" });
  await put(w, "/api/keybox", { boxes: [shape(first.id)], was: [] });
  assert.deepEqual((await again(w, mine.id)).data, { ok: true });
  assert.equal(stored(w), null);
  w.accounts.set(USER, mine);
  await newProject(w, { title: "Since" });
  await newProject(w, { title: "Another browser's", own: other });
  const third = await WT.makeAccountKey();   // (a password was set there, no project yet)
  assert.equal((await put(w, "/api/keybox", { boxes: [mine, other, third].map((k) => shape(k.id)), was: [] })).status, 200);
  const all = () => JSON.stringify([w.r2.keys(""), w.r2.json(`u/${USER}/key.json`), w.r2.json(`u/${USER}/jobs.json`), stored(w)]), now = all();
  assert.deepEqual((await again(w, mine.id)).data, { ok: true });
  assert.equal(all(), now);
  assert.deepEqual(answer(await again(w, first.id)), [409, "account_key_exists"]);
  assert.equal(all(), now);
});

test("the older page's \"start over\" cut short right before the boxes went: the old key's box is none for every page, unless a project needs it", async () => {
  const cut = async () => {
    const w = await makeWorld(), first = await accountOf(w), mine = await WT.makeAccountKey();
    await withCode(w);
    await newProject(w, { title: "Before" });
    await put(w, "/api/keybox", { boxes: [shape(first.id)], was: [] });
    const c = cutAt(w, (what) => what === `put u/${USER}/keybox.json`, "before"), log = [console.error, console.log];
    console.error = console.log = () => {};
    try { await again(w, mine.id); } finally { c.end(); [console.error, console.log] = log; }
    assert.deepEqual([c.fired, w.r2.json(`u/${USER}/key.json`).id, ids(stored(w))], [true, mine.id, [first.id]]);
    assert.deepEqual((await get(w, "/api/account")).key, { id: mine.id, box: false, code: true });
    assert.deepEqual(answer(await w.call("GET", "/api/keybox")), [404, "no_keybox"]);
    w.accounts.set(USER, mine);
    return { w, first, mine };
  };
  for (const [send, left] of [[(w, k) => put(w, "/api/keybox", shape(k.id)), true], [(w, k) => put(w, "/api/keybox", { boxes: [shape(k.id)], was: [] }), true],
    [(w) => w.call("DELETE", "/api/keybox"), false], [(w, k) => again(w, k.id), false]]) {
    const { w, mine } = await cut();
    assert.equal((await send(w, mine)).status, 200);
    assert.deepEqual(ids(stored(w)), left ? [mine.id] : []);
    assert.equal((await get(w, "/api/account")).key.box, left);
  }
  // a browser that still has the old key goes on under it: its box is one like any other
  const { w, first, mine } = await cut();
  await newProject(w, { title: "Under the old key", own: first });
  assert.deepEqual((await get(w, "/api/account")).key.boxes, [first.id]);
  const was = nonces(await get(w, "/api/keybox"));
  assert.deepEqual(answer(await put(w, "/api/keybox", { boxes: [shape(mine.id)], was })), [409, "box_needed"]);
  assert.equal((await put(w, "/api/keybox", { boxes: [shape(first.id), shape(mine.id)], was })).status, 200);
  const both = stored(w);
  assert.deepEqual((await again(w, mine.id)).data, { ok: true });
  assert.deepEqual([stored(w), ids(both)], [both, [mine.id, first.id]]);
});
