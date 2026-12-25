// SPDX-License-Identifier: AGPL-3.0-only
// "Start over" (POST /api/key/reset) and the deletion of a project beside another device that goes on working: at every step
// of the one call something of the other happens. Nothing that begins meanwhile loses its files or its hold, no hold stays
// open for a project that is gone, nothing is written or sent for one, and the key is changed once or not at all.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { makeWorld, newProject, startedProject, sendTask, sealFor, runLastTask, accountOf, WT, USER } from "../testlib/world.mjs";
import { cutAt } from "../testlib/cut.mjs";

const KEY = `u/${USER}/key.json`, LIST = `u/${USER}/jobs.json`, BOXES = `u/${USER}/keybox.json`;
const NEW = "fedcba9876543210", OTHER_NEW = "0123456789abcdef";
const PAGES = ["pages", {}], TEXT = ["text boxes", { env: { BOX_BILLING: "1", FREE_CREDITS_PER_MONTH: "1000" } }];
const LINE1 = { page: "001", units: [{ id: 1, tr: "made-up" }] };
const get = async (w, path) => (await w.call("GET", path)).data;
const answer = (r) => [r.status, r.data.code];
const left = async (w) => (await get(w, "/api/account")).available;
const listed = async (w) => (await get(w, "/api/projects")).jobs.map((r) => r.id).sort();
const rowOf = (w, c) => (w.r2.json(LIST) || []).find((r) => r.id === c.id);
const filesOf = (w, c) => w.r2.keys("").filter((k) => k.includes(`/${c.id}/`));
const held = (w) => w.supa.tables.jobs.filter((j) => j.status === "held").length;
const over = (w, id = NEW) => w.call("POST", "/api/key/reset", { body: { id } });
const drop = (w, c) => w.call("POST", `/api/projects/${c.id}/delete`);
const b64 = (n) => Buffer.from(crypto.getRandomValues(new Uint8Array(n))).toString("base64url");
const box = (id) => ({ v: 1, kdf: "pbkdf2-sha256", iter: 600000, salt: b64(16), nonce: b64(12), id, ct: b64(48) });   // (never opened)

/** An account whose first key may have a recovery code, its password and one project that never started. */
async function account(opts = {}) {
  const w = await makeWorld(opts), F = await accountOf(w);
  await w.r2.put(KEY, JSON.stringify({ v: 1, id: F.id }));
  await w.call("PUT", "/api/keybox", { body: box(F.id) });
  return { w, F, old: await newProject(w, { title: "Old" }) };
}

/** act() once, at the n-th step (a call to the file store or the ledger) of what runs next: before it, or after it and
 *  before its answer is there. at: did it get there? r: act's answer. */
function atStep(w, n, when, act) {
  const out = { at: 0, steps: 0 }, back = [];
  const hook = (o, name) => {
    const real = o[name];
    back.push(() => { o[name] = real; });
    o[name] = async function (...a) {
      const here = !out.at && ++out.steps === n;
      if (here) out.at = 1;
      if (here && when === "before") out.r = await act();
      const r = await real.apply(this, a);
      if (here && when === "after") out.r = await act();
      return r;
    };
  };
  for (const k of ["get", "put", "delete", "list"]) hook(w.r2, k);
  hook(w.supa, "handle");
  out.off = () => back.forEach((f) => f());
  return out;
}
async function everyStep(fn) {
  let ran = 0;
  for (const when of ["before", "after"]) for (let n = 1; ; n++, ran++) if (!(await fn(n, when, `${when} ${n}`))) break;
  assert.ok(ran > 20, String(ran));
}
const quiet = async (fn) => {
  const log = [console.error, console.log];
  console.error = console.log = () => {};
  try { return await fn(); } finally { [console.error, console.log] = log; }
};
/** A start that is cut short right after its hold: no status.json, no task, the row knows of nothing. */
async function cutStart(w, title) {
  const c = await newProject(w, { title }), cut = cutAt(w, (what) => what === `put ch/${USER}/${c.id}/status.json`, "before");
  try { await quiet(() => sendTask(w, c, "start", { title }).catch(() => {})); } finally { cut.end(); }
  assert.ok(cut.fired);
  return c;
}

for (const [name, make, [rule, opts]] of [
  ["added", (w) => newProject(w, { title: "Meanwhile" }), PAGES],
  ["started", (w) => startedProject(w, { title: "Meanwhile" }), PAGES], ["started", (w) => startedProject(w, { title: "Meanwhile" }), TEXT],
  ["started and cut short", (w) => cutStart(w, "Meanwhile"), PAGES], ["started and cut short", (w) => cutStart(w, "Meanwhile"), TEXT],
]) {
  test(`start over, and at each of its steps a project is ${name} on another device (priced by ${rule}): it stays whole and the key stays, or it goes before anything is held`, async () => {
    const seen = { kept: 0, gone: 0, refused: 0 };
    await everyStep(async (n, when, what) => {
      const { w, F } = await account(opts), before = await left(w), boxes = w.r2.json(BOXES);
      const g = atStep(w, n, when, () => make(w).catch((e) => e)), r = await over(w);
      g.off();
      if (!g.at) return false;
      const c = g.r, made = !(c instanceof Error);
      if (!made) assert.match(c.message, /wrong_account_key/, what);   // (the key was changed already: its page is told so)
      if (r.status === 200) {
        assert.deepEqual([w.r2.json(KEY).id, w.r2.json(BOXES), held(w), await left(w)], [NEW, null, 0, before], what);
        assert.ok((w.r2.json(LIST) || []).every((x) => !x.keyed), what);
        seen[made ? "gone" : "refused"]++;
        if (made) assert.deepEqual(filesOf(w, c), [], what);
        return true;
      }
      const { next, ...key } = w.r2.json(KEY);   // (next: the start over may be asked again)
      assert.deepEqual([answer(r), key, w.r2.json(BOXES)], [[409, "account_busy"], { v: 1, id: F.id }, boxes], what);
      if (!made) return true;   // (its row, without a key, was in the way)
      seen.kept++;
      assert.ok(rowOf(w, c) && !rowOf(w, c).deleting, what);
      assert.equal(filesOf(w, c).filter((k) => k.startsWith("in/")).length, 3, what);
      assert.ok(w.r2.json(`ch/${USER}/${c.id}/key.json`), what);
      if (name === "added") return true;
      assert.equal(held(w), 1, what);
      const now = await left(w);
      assert.ok(now < before, what);
      if (name !== "started") return true;
      assert.equal(w.modal.tasks.length, 1, what);
      await runLastTask(w);
      await listed(w);
      assert.deepEqual([held(w), await left(w)], [0, now], what);   // (its pages, or their reading, are paid)
      return true;
    });
    assert.ok(seen.kept > 0 && seen.refused > 0, JSON.stringify(seen));
  });
}

test("start over asked again: the same id (its answer was lost) takes nothing away, an id that was put out of use is refused", async () => {
  const { w, F } = await account(), own = await WT.makeAccountKey();
  assert.deepEqual((await over(w, own.id)).data, { ok: true });
  assert.deepEqual(w.r2.json(KEY), { v: 1, id: own.id, was: [F.id] });
  // the new key's own project and password
  w.accounts.set(USER, own);
  const c = await newProject(w, { title: "New" });
  assert.equal((await w.call("PUT", "/api/keybox", { body: box(own.id) })).status, 200);
  const all = () => JSON.stringify([w.r2.keys(""), w.r2.json(LIST), w.r2.json(KEY), w.r2.json(BOXES)]), now = all();
  assert.deepEqual((await over(w, own.id)).data, { ok: true });
  assert.equal(all(), now);
  assert.deepEqual(answer(await over(w, F.id)), [409, "account_key_exists"]);
  assert.equal(all(), now);
  // once more, with an id of its own: everything goes, and both former ids stay out of use
  assert.deepEqual((await over(w, OTHER_NEW)).data, { ok: true });
  assert.deepEqual([w.r2.json(KEY), w.r2.json(BOXES), await listed(w), filesOf(w, c)], [{ v: 1, id: OTHER_NEW, was: [F.id, own.id] }, null, [], []]);
  for (const id of [F.id, own.id]) assert.deepEqual(answer(await over(w, id)), [409, "account_key_exists"]);
  // an account that has no key yet
  const v = await makeWorld();
  assert.deepEqual((await over(v)).data, { ok: true });
  assert.deepEqual(v.r2.json(KEY), { v: 1, id: NEW });
});

test("two start over at once, the one at each step of the other: the key is the one's that was told yes, the other is refused", async () => {
  const one = { first: 0, second: 0, both: 0 };
  await everyStep(async (n, when, what) => {
    const { w, F } = await account();
    const g = atStep(w, n, when, () => over(w, OTHER_NEW)), r = await over(w);
    g.off();
    if (!g.at) return false;
    const yes = [[OTHER_NEW, g.r], [NEW, r]].filter(([, x]) => x.status === 200).map(([id]) => id), key = w.r2.json(KEY);
    for (const x of [r, g.r]) if (x.status !== 200) assert.deepEqual(answer(x), [409, "account_key_exists"], what);
    assert.ok(yes.length && yes.includes(key.id), `${what} ${JSON.stringify([yes, key])}`);
    // both: the one was finished when the other began, whose id is the account's key then. The refused one's id is out of use
    // too, if it had begun
    const { was, ...rest } = key, other = key.id === NEW ? OTHER_NEW : NEW;
    assert.deepEqual([rest, was.filter((id) => id !== other)], [{ v: 1, id: key.id }, [F.id]], what);
    if (yes.length === 2) assert.deepEqual(was, [F.id, other], what);
    one[yes.length === 2 ? "both" : yes[0] === NEW ? "first" : "second"]++;
    assert.deepEqual([await listed(w), w.r2.json(BOXES), w.r2.keys("ch/"), w.r2.keys("in/")], [[], null, [], []], what);
    return true;
  });
  assert.ok(one.second > 0 && one.both > 0, JSON.stringify(one));
});

test("the same start over twice at once: both are told yes, and what the page did after the first yes stays", async () => {
  await everyStep(async (n, when, what) => {
    const { w, F } = await account(), own = await WT.makeAccountKey();
    const g = atStep(w, n, when, async () => {
      const r = await over(w, own.id);
      w.accounts.set(USER, own);
      const c = await newProject(w, { title: "After the answer" });
      assert.equal((await w.call("PUT", "/api/keybox", { body: box(own.id) })).status, 200, what);
      const { more, ...boxes } = w.r2.json(BOXES);   // (more: the box of the key before, while it has not gone)
      return { r, c, boxes, files: filesOf(w, c) };
    });
    const r = await over(w, own.id);
    g.off();
    if (!g.at) return false;
    assert.deepEqual([r.status, g.r.r.status, w.r2.json(KEY)], [200, 200, { v: 1, id: own.id, was: [F.id] }], what);
    assert.deepEqual([await listed(w), filesOf(w, g.r.c), w.r2.json(BOXES)], [[g.r.c.id], g.r.files, g.r.boxes], what);
    return true;
  });
});

test("start over cut short at each of its writes: asked again, with the same id or another one, it is finished", async () => {
  for (const [rule, opts] of [PAGES, TEXT]) for (const id of [NEW, OTHER_NEW]) for (const when of ["before", "after"]) for (let n = 1; ; n++) {
    const { w, F } = await account(opts), what = `${rule} ${id} ${when} ${n}`;
    const c = await startedProject(w, { title: "Read" });
    await runLastTask(w);   // (its hold is open: nobody has read the list since)
    const cut = cutAt(w, (_, k) => k === n, when);
    let r;
    try { r = await quiet(() => over(w)); } finally { cut.end(); }
    if (!cut.fired) { assert.equal(r.status, 200, what); assert.ok(n > 5, what); break; }
    assert.ok(r.status === 200 || r.status >= 500, what);
    assert.deepEqual((await over(w, id)).data, { ok: true }, what);
    const key = w.r2.json(KEY);
    assert.deepEqual([key.id, key.next, key.was.filter((x) => x !== NEW)], [id, undefined, [F.id]], what);
    assert.deepEqual([await listed(w), held(w), filesOf(w, c)], [[], 0, []], what);
    assert.equal(w.r2.json(BOXES), null, what);
  }
});

test("start over cut short at each of its writes, and another device works on: its key stays the account's, whoever asks again", async () => {
  for (const when of ["before", "after"]) for (let n = 1; ; n++) {
    const { w, F } = await account(), what = `${when} ${n}`;
    const cut = cutAt(w, (_, k) => k === n, when);
    try { await quiet(() => over(w)); } finally { cut.end(); }
    if (!cut.fired) { assert.ok(n > 5, what); break; }
    if (w.r2.json(KEY).id === NEW) continue;   // (its last write is behind it)
    assert.equal(w.r2.json(KEY).id, F.id, what);
    const c = await startedProject(w, { title: "Going on" });
    for (const id of [NEW, OTHER_NEW]) {
      assert.deepEqual(answer(await over(w, id)), [409, "account_busy"], what);
      assert.equal(w.r2.json(KEY).id, F.id, what);
    }
    assert.equal((await w.call("PUT", "/api/keybox", { body: box(F.id) })).status, 200, what);
    assert.deepEqual([rowOf(w, c).deleting, held(w), filesOf(w, c).includes(`ch/${USER}/${c.id}/key.json`)], [undefined, 1, true], what);
    await runLastTask(w);
    assert.equal((await get(w, `/api/projects/${c.id}`)).state, "done", what);
    assert.equal((await newProject(w, { title: "One more" })).id.length > 0, true, what);
    assert.deepEqual((await over(w, OTHER_NEW)).data, { ok: true }, what);
    assert.deepEqual([w.r2.json(KEY).id, await listed(w), held(w), w.r2.json(BOXES)], [OTHER_NEW, [], 0, null], what);
  }
});

test("start over cut short right after its last write: the new key stays the account's, with no box of the old one", async () => {
  let cuts = 0;
  for (const [rule, opts] of [PAGES, TEXT]) for (const when of ["before", "after"]) for (let n = 1; ; n++) {
    const { w, F } = await account(opts), own = await WT.makeAccountKey(), what = `${rule} ${when} ${n}`;
    assert.equal((await w.call("PUT", "/api/keybox", { body: box(F.id) })).status, 200, what);
    const cut = cutAt(w, (_, k) => k === n, when);
    try { await quiet(() => over(w, own.id)); } finally { cut.end(); }
    if (!cut.fired) break;
    const at = w.r2.json(KEY).id, old = w.r2.json(BOXES);
    const said = (await get(w, "/api/account")).key, r = await w.call("GET", "/api/keybox");
    if (at === F.id) {   // (nothing has changed yet: the old key with its password)
      assert.deepEqual([said, r.status, r.data.id], [{ id: F.id, box: true }, 200, F.id], what);
      continue;
    }
    cuts++;
    assert.deepEqual([at, said, answer(r)], [own.id, { id: own.id, box: false }, [404, "no_keybox"]], what);
    // the page goes on with it on another device: a project runs, and whoever starts over now is refused and changes nothing
    w.accounts.set(USER, own);
    const c = await startedProject(w, { title: "Under the new key" }), key = JSON.stringify(w.r2.json(KEY));
    assert.deepEqual(answer(await over(w, OTHER_NEW)), [409, "account_busy"], what);
    assert.equal(w.r2.json(KEY).id, own.id, what);
    assert.deepEqual(answer(await over(w, F.id)), [409, "account_key_exists"], what);
    // the first page's press again: told yes, the project stays, and the old box goes for good
    assert.deepEqual((await over(w, own.id)).data, { ok: true }, what);
    assert.equal(w.r2.json(BOXES), null, `${what} ${JSON.stringify(old)?.length}`);
    assert.deepEqual([w.r2.json(KEY).id, w.r2.json(KEY).was, JSON.parse(key).was], [own.id, [F.id], [F.id]], what);
    assert.deepEqual([await listed(w), held(w)], [[c.id], 1], what);
    assert.equal((await w.call("PUT", "/api/keybox", { body: box(own.id) })).status, 200, what);
    assert.deepEqual([(await get(w, "/api/keybox")).id, (await get(w, "/api/account")).key.box], [own.id, true], what);
    await runLastTask(w);
    assert.equal((await get(w, `/api/projects/${c.id}`)).state, rule === "pages" ? "done" : "awaiting", what);
  }
  assert.ok(cuts >= 4, String(cuts));
});

test("an id that a start over began with and another one overtook never comes back", async () => {
  let begun = 0;
  for (const when of ["before", "after"]) for (let n = 1; ; n++) {
    const { w, F } = await account(), what = `${when} ${n}`, own = await WT.makeAccountKey();
    const cut = cutAt(w, (_, k) => k === n, when);
    try { await quiet(() => over(w)); } finally { cut.end(); }
    if (!cut.fired) break;
    const touched = JSON.stringify(w.r2.json(KEY)) !== JSON.stringify({ v: 1, id: F.id });
    assert.deepEqual((await over(w, own.id)).data, { ok: true }, what);
    w.accounts.set(USER, own);
    const c = await newProject(w, { title: "New" });
    assert.equal((await w.call("PUT", "/api/keybox", { body: box(own.id) })).status, 200, what);
    const all = () => JSON.stringify([w.r2.keys(""), w.r2.json(LIST), w.r2.json(KEY), w.r2.json(BOXES)]), now = all();
    for (const id of [F.id, ...(touched ? [NEW] : [])]) assert.deepEqual(answer(await over(w, id)), [409, "account_key_exists"], what);
    assert.equal(all(), now, what);
    assert.deepEqual(await listed(w), [c.id], what);
    if (touched) begun++;
  }
  assert.ok(begun > 5, String(begun));
});

test("a project is added, and at each step of it a start over runs on another device, and the other way round: it stays with the key it was added under, or it goes", async () => {
  const asks = new AsyncLocalStorage();   // (whose call it is: the steps of the two are mixed)
  const add = (w) => asks.run("project", () => w.call("POST", "/api/projects",
    { body: { pages: 1, files: [{ obj: "f001", kind: "page", size: 100 }, { obj: "manifest", kind: "manifest", size: 100 }] } }));
  const reset = (w) => asks.run("start over", () => over(w));
  const seen = { refused: 0, kept: 0, gone: 0, after: 0 };
  for (const inside of ["start over", "project"]) await everyStep(async (n, when, what) => {
    const { w, F } = await account(), get0 = w.r2.get.bind(w.r2);
    let under = null;   // (the account's key when the project's request looked)
    w.r2.get = (k, o) => { if (k === KEY && asks.getStore() === "project") under ||= w.r2.json(KEY).id; return get0(k, o); };
    const g = atStep(w, n, when, () => (inside === "start over" ? reset(w) : add(w)));
    const r = await (inside === "start over" ? add(w) : reset(w));
    g.off();
    if (!g.at) return false;
    const [made, done] = inside === "start over" ? [r, g.r] : [g.r, r], id = w.r2.json(KEY).id;
    const rows = (w.r2.json(LIST) || []), row = rows.find((x) => x.id === made.data.id), at = `${inside} ${what}`;
    assert.ok([F.id, NEW].includes(under), at);
    if (made.status !== 200) {
      assert.deepEqual([answer(made), done.status, under, id, rows.length], [[409, "wrong_account_key"], 200, F.id, NEW, 0], at);
      seen.refused++;
    } else if (done.status !== 200) {
      assert.deepEqual([answer(done), id, row && !row.deleting], [[409, "account_busy"], F.id, true], at);
      seen.kept++;
    } else {
      assert.equal(id, NEW, at);
      assert.equal(!!row, under === NEW, at);   // (asked for after the start over: its page is told so with the project's key)
      seen[row ? "after" : "gone"]++;
    }
    return true;
  });
  assert.ok(Object.values(seen).every((x) => x > 0), JSON.stringify(seen));
});

for (const [rule, opts] of [PAGES, TEXT]) {
  test(`a start cut short at each of its writes, then the project is deleted (priced by ${rule}): nothing stays held`, async () => {
    for (const ask of [drop, (w) => over(w)]) for (const when of ["before", "after"]) {
      let gone = 0;
      for (let n = 1; ; n++) {
        const { w } = await account(opts), what = `${ask === drop ? "deleted" : "over"} ${when} ${n}`;
        const c = await newProject(w, { title: "Cut" }), before = await left(w);
        const envelope = await sealFor(w, c, "start", { title: "Cut" });
        const cut = cutAt(w, (_, k) => k === n, when);
        try { await quiet(() => sendTask(w, c, "start", {}, { envelope, next: null }).catch(() => {})); } finally { cut.end(); }
        if (!cut.fired) break;
        w.advance(600);
        const r = await ask(w, c);
        if (rowOf(w, c)?.started) { assert.equal(r.status, 409, what); continue; }   // (its last write is behind it: it runs)
        assert.equal(r.status, 200, `${what} ${cut.what} ${JSON.stringify(r.data)}`);
        assert.deepEqual([held(w), await left(w), filesOf(w, c)], [0, before, []], `${what} ${cut.what}`);
        gone++;
      }
      assert.ok(gone >= 3, String(gone));
    }
  });

  test(`a start that takes longer than a deletion waits for one (priced by ${rule}): no file and no hold stay, and no task is sent after it`, async () => {
    const asks = { one: drop, over: (w) => over(w) };
    let ran = 0;
    for (const [name, ask] of Object.entries(asks)) for (const whole of [true, false]) for (let at = 1; at <= 9; at++) {
      // five minutes pass at the start's `at`-th write after it took its place; whole: the deletion runs from beginning to
      // end then, else it has marked the project and its files go after the start has ended
      const { w } = await account(opts), what = `${name} ${whole} ${at}`;
      const c = await newProject(w, { title: "Slow" }), before = await left(w);
      const real = w.r2.put.bind(w.r2), list = w.r2.list.bind(w.r2);
      let n = 0, placed = false, d = null, sent = 0, marked, ended;
      const mark = new Promise((ok) => { marked = ok; }), end = new Promise((ok) => { ended = ok; });
      w.r2.put = async (k, v, o) => {
        if (placed && !d && ++n === at) {
          w.advance(301);
          if (!whole) w.r2.list = async (o2) => { if (/^ch\//.test(o2?.prefix || "")) { marked(); await end; } return list(o2); };
          d = ask(w, c);
          await (whole ? d : Promise.race([mark, d]));
          sent = w.modal.tasks.length;
        }
        const done = await real(k, v, o);
        if (done && k === LIST && String(v).includes("\"ao\":{")) placed = true;
        return done;
      };
      const s = await sendTask(w, c, "start", { title: "Slow" });
      ended();
      d = await d;
      w.r2.put = real;
      w.r2.list = list;
      if (!d) break;   // (this start wrote fewer times)
      ran++;
      if (rowOf(w, c)) { assert.deepEqual([s.status, d.status], [200, 409], what); continue; }   // (its last write was behind it)
      assert.equal(d.status, 200, `${what} ${JSON.stringify(d.data)}`);
      assert.ok([[409, "deleting"], [404, "no_project"]].some((x) => x.join() === answer(s).join()), `${what} ${answer(s).join()}`);
      assert.deepEqual([filesOf(w, c), w.modal.tasks.length], [[], sent], what);
      w.advance(3 * 86400);
      await listed(w);
      assert.deepEqual([held(w), await left(w)], [0, before], what);
    }
    assert.ok(ran >= 8, String(ran));
  });
}

test("a start that is slow but goes on: a deletion waits for it anew before the task is sent", async () => {
  const { w } = await account(), c = await newProject(w, { title: "Slow" });
  const put = w.r2.put.bind(w.r2), send = w.modal.handle.bind(w.modal);
  let d;
  w.r2.put = (k, ...a) => { if (k === `ch/${USER}/${c.id}/status.json`) w.advance(200); return put(k, ...a); };
  w.modal.handle = async (...a) => { w.advance(200); d = await drop(w, c); return send(...a); };
  const s = await sendTask(w, c, "start", { title: "Slow" });
  w.r2.put = put;
  w.modal.handle = send;
  assert.deepEqual([s.status, answer(d)], [200, [409, "busy"]]);
  await runLastTask(w);
  assert.equal((await get(w, `/api/projects/${c.id}`)).state, "done");
});

test("an edit or a confirm that takes longer than a deletion waits for one: no task is sent after it, and nothing stays held", async () => {
  const confirm = async (w, c) => {
    const q = (await get(w, `/api/projects/${c.id}`)).box.quote;
    return w.call("POST", `/api/projects/${c.id}/resume`, { body: { envelope: await sealFor(w, c, "continue", { quote: { n: q.n, a: q.a } }), quote: { n: q.n, a: q.a, credits: q.credits } } });
  };
  for (const [name, opts, act] of [["edit", {}, (w, c) => sendTask(w, c, "edit", LINE1)], ["confirm", TEXT[1], confirm]]) for (const ask of [drop, (w) => over(w)]) {
    let ran = 0;
    for (let at = 1; at <= 9; at++) {
      const { w } = await account(opts), what = `${name} ${ask === drop} ${at}`;
      const c = await startedProject(w, { title: "Slow" });
      await runLastTask(w);
      await listed(w);
      const real = w.r2.put.bind(w.r2), before = await left(w);
      let n = 0, placed = false, d = null, sent = 0;
      w.r2.put = async (k, v, o) => {
        if (placed && !d && ++n === at) { w.advance(301); d = ask(w, c); await d; sent = w.modal.tasks.length; }
        const done = await real(k, v, o);
        if (done && k === LIST && String(v).includes("\"ao\":{")) placed = true;
        return done;
      };
      const s = await act(w, c);
      w.r2.put = real;
      d = await d;
      if (!d) break;
      ran++;
      if (rowOf(w, c)) { assert.deepEqual([s.status, d.status], [200, 409], what); continue; }
      assert.equal(d.status, 200, `${what} ${JSON.stringify(d.data)}`);
      assert.deepEqual([filesOf(w, c), w.modal.tasks.length], [[], sent], what);
      assert.deepEqual([held(w), await left(w)], [0, before], what);
      if (sent === 1) assert.ok([[409, "deleting"], [404, "no_project"]].some((x) => x.join() === answer(s).join()), `${what} ${answer(s).join()}`);
    }
    assert.ok(ran >= 2, `${name} ${ran}`);
  }
});

test("a project marked for its deletion takes no name, no reading direction and no key; one that goes meanwhile keeps no file of them", async () => {
  const asks = {
    rename: async (w, F, c) => ["POST", "rename", { title_enc: await WT.encryptText(F.ak, "changed", { user: USER, ctx: `title:${c.id}` }) }],
    reader: async () => ["POST", "reader", { rtl: true }],
    key: async (w, F, c) => ["PUT", "key", { key: (await WT.makeProjectKey(F.ak, { user: USER, job: c.id })).wrapped,
      title_enc: await WT.encryptText(F.ak, "its name", { user: USER, ctx: `title:${c.id}` }) }],
  };
  for (const [name, ask] of Object.entries(asks)) {
    const make = async () => {
      const { w, F } = await account(), c = await newProject(w, { key: name !== "key" }), [method, route, body] = await ask(w, F, c);
      return { w, c, go: () => w.call(method, `/api/projects/${c.id}/${route}`, { body }) };
    };
    const { w, c, go } = await make();
    await w.r2.put(LIST, JSON.stringify(w.r2.json(LIST).map((r) => (r.id === c.id ? { ...r, deleting: Math.floor(w.now / 1000) } : r))));
    const all = () => JSON.stringify(w.r2.keys("").map((k) => [k, w.r2.objects.get(k).etag])), before = all();
    assert.deepEqual(answer(await go()), [409, "deleting"], name);
    assert.equal(all(), before, name);
    for (const when of ["before", "after"]) for (let n = 1; ; n++) {
      const m = await make(), what = `${name} ${when} ${n}`;
      const g = atStep(m.w, n, when, () => drop(m.w, m.c)), r = await m.go();
      g.off();
      if (!g.at) { assert.equal(r.status, 200, what); assert.ok(n > 5, what); break; }
      assert.equal(g.r.status, 200, what);
      assert.ok(r.status === 200 || r.status === 404 || (r.status === 409 && r.data.code === "deleting"), `${what} ${answer(r).join()}`);
      assert.deepEqual([rowOf(m.w, m.c), filesOf(m.w, m.c)], [undefined, []], what);
    }
  }
});
