// SPDX-License-Identifier: AGPL-3.0-only
// The two-week keep at the Worker's own edges: the list's expiry boundary to the second, `held` projects, a missing or
// broken `created`, and the one number the page is allowed to trust (features.keep_days).
//
// Cases G1–G8, H4/H7 of the keep-edge checks. The client half of the same checks
// is tests/ui_keep_edges.js; this file is the server's truth, where a clock step is exact and no browser is involved.
//
// Usage: node --test deploy/worker/test/keep_edges.test.mjs
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, startedProject, runLastTask, pics, USER, OTHER } from "../testlib/world.mjs";
import { limitsFrom } from "../src/limits.js";

const DAY = 86400;
const has = (w, p) => [...w.r2.objects.keys()].some((k) => k.startsWith(p));
// edit the user's rows file the way the app stores it (u/<user>/jobs.json, a JSON list)
async function editRow(w, user, id, fn) {
  const key = `u/${user}/jobs.json`;
  const o = await w.r2.get(key);
  const rows = o ? JSON.parse(await o.text()) : [];
  await w.r2.put(key, JSON.stringify(rows.map((r) => (r.id === id ? fn(r) : r))));
}


// a finished project of the given user, made at the world's current time
async function doneProject(w, user = USER) {
  const ch = await startedProject(w, { user });
  await runLastTask(w);
  const d = await w.call("GET", `/api/projects/${ch.id}`, { user });
  assert.equal(d.data.state, "done");
  return ch;
}

test("keep: the list drops a project after exactly 14+1 days, to the second, and takes its files with it", async () => {
  const w = await makeWorld();
  const ch = await doneProject(w);
  const ids = async () => (await w.call("GET", "/api/projects")).data.jobs.map((j) => j.id);
  // keep = (keepDays + 1) days = 15 days, and the test is `now - created > keep` (strictly greater)
  w.advance(15 * DAY - 1);
  assert.deepEqual(await ids(), [ch.id], "1 s before 15 days: still listed");
  assert.ok(has(w, `ch/${USER}/${ch.id}/`), "and its files are still there");
  w.advance(1);
  assert.deepEqual(await ids(), [], "exactly 15 days: the project is gone (a > b at b - a = 0s)");
  assert.ok(!has(w, `ch/${USER}/${ch.id}/`), "and ch/ is deleted with the row");
  assert.ok(!has(w, `in/${USER}/${ch.id}/`), "and in/ too");
});

test("keep: 1 s past the boundary is gone, 1 s under is there (the strict edge both ways)", async () => {
  const w = await makeWorld();
  const a = await doneProject(w);
  w.advance(15 * DAY + 1);
  assert.deepEqual((await w.call("GET", "/api/projects")).data.jobs.map((j) => j.id), [], "15 days + 1 s: gone");

  const w2 = await makeWorld();
  const b = await doneProject(w2);
  w2.advance(15 * DAY - 1);
  assert.deepEqual((await w2.call("GET", "/api/projects")).data.jobs.map((j) => j.id), [b.id], "15 days − 1 s: still there");
});

test("keep: a held project is never expired, however old", async () => {
  const w = await makeWorld();
  const ch = await doneProject(w);
  // a held row: what the Worker marks while something is held for a project (list() skips these)
  await editRow(w, USER, ch.id, (r) => ({ ...r, held: true }));
  w.advance(30 * DAY);
  const l = await w.call("GET", "/api/projects");
  assert.ok(l.data.jobs.some((j) => j.id === ch.id), "a held project 30 days old: still listed");
  assert.ok(has(w, `ch/${USER}/${ch.id}/`), "and its files stay");
});

test("keep: another user's old project goes; this user's young one stays", async () => {
  const w = await makeWorld();
  const mineOld = await doneProject(w);
  const theirs = await doneProject(w, OTHER);
  w.advance(10 * DAY);
  const mineYoung = await doneProject(w);
  w.advance(5 * DAY + 1);
  const l = await w.call("GET", "/api/projects");
  const ids = l.data.jobs.map((j) => j.id);
  assert.ok(!ids.includes(mineOld.id), "mine, 15 days + 1 s: gone");
  assert.ok(ids.includes(mineYoung.id), "mine, 5 days: still there");
  assert.ok(has(w, `ch/${OTHER}/${theirs.id}/`), "the other user's project is untouched by my expiry");
  assert.ok(has(w, `ch/${USER}/${mineYoung.id}/`), "the young one's files stay");
});

test("keep: features.keep_days is the Worker's own number, never the one info.json carries", async () => {
  const w = await makeWorld();
  assert.equal((await w.call("GET", "/api/info", { token: "" })).data.features.keep_days, 14);
  // a spoofed info.json is overridden by the Worker's limits: the page cannot be handed a number the expiry does not use
  for (const spoof of [99, 0, -5, "14", null, undefined]) {
    const wk = await makeWorld({ info: { ...w.info, features: { ...w.info.features, keep_days: spoof } } });
    assert.equal((await wk.call("GET", "/api/info", { token: "" })).data.features.keep_days, 14,
      `info.json keep_days ${JSON.stringify(spoof)} does not reach the page`);
  }
});

test("keep: keep_days and the list's expiry are the same number (no drift between the page's date and the deletion)", async () => {
  const w = await makeWorld();
  const info = (await w.call("GET", "/api/info", { token: "" })).data;
  const kd = info.features.keep_days;
  assert.equal(kd, limitsFrom({}).keepDays);
  const ch = await doneProject(w);
  const created = (await w.call("GET", "/api/projects")).data.jobs.find((j) => j.id === ch.id).created;
  // the page formats created + keep_days; the Worker deletes at created + keepDays + 1 day. So the page's date is always
  // EARLIER than the real deletion (never later) — the rule, checked arithmetically here and in the browser test.
  const pageDate = created + kd * DAY;
  const realDeletion = created + (limitsFrom({}).keepDays + 1) * DAY;
  assert.ok(pageDate <= realDeletion, `the page's date (${pageDate}) is not later than the real deletion (${realDeletion})`);
});

test("keep: a row with created missing or 0 is treated as unageable — immediately expired, never a crash", async () => {
  const w = await makeWorld();
  const ch = await doneProject(w);
  // Number(r.created || 0) === 0 -> now - 0 is enormous -> expired on the very next list
  for (const bad of [undefined, 0, null, "", "x", NaN]) {
    await editRow(w, USER, ch.id, (r) => ({ ...r, created: bad }));
    const l = await w.call("GET", "/api/projects");
    assert.ok(!l.data.jobs.some((j) => j.id === ch.id),
      `created ${JSON.stringify(bad)}: the row is dropped (no crash, no NaN leak into the list)`);
    const d = await w.call("GET", `/api/projects/${ch.id}`);
    assert.ok(d.status === 404 || d.status === 403 || d.status === 200, `a detail read of it answers, not throws (${d.status})`);
  }
});

test("keep: a project created in the future is not expired by the age rule (a negative age is not > keep)", async () => {
  const w = await makeWorld();
  const ch = await doneProject(w);
  await editRow(w, USER, ch.id, (r) => ({ ...r, created: r.created + 5 * DAY }));
  assert.deepEqual((await w.call("GET", "/api/projects")).data.jobs.map((j) => j.id), [ch.id],
    "created 5 days in the future: still listed (the page must not show a date past the real deletion for it)");
});

test("keep: pendingProjects / the upload wait still work with the longer keep (the two rules do not collide)", async () => {
  const w = await makeWorld();
  // a project added and not started: failed after uploadWaitSeconds, which is unrelated to keepDays
  const l = limitsFrom({});
  assert.ok(l.uploadWaitSeconds < l.keepDays * DAY, "an upload wait is far shorter than the keep (no overlap)");
  const w2 = await makeWorld();
  const ch = await doneProject(w2);
  w2.advance(l.uploadWaitSeconds + 1);
  assert.ok((await w2.call("GET", "/api/projects")).data.jobs.some((j) => j.id === ch.id),
    "a finished project is not mistaken for a stalled upload");
});

test("keep: the ch/ lifecycle note is 14 days, and the list drops the row a day later (the documented pair)", async () => {
  // RUNBOOK / limits.js comment: the lifecycle rule deletes ch/ at 14 days; the row goes at keepDays + 1 = 15.
  // A file written again later resets its own lifecycle clock, which is why the row's own deletion also clears ch/.
  const l = limitsFrom({});
  assert.equal(l.keepDays, 14);
  const w = await makeWorld();
  const ch = await doneProject(w);
  w.advance(14 * DAY + 1);
  assert.ok(has(w, `ch/${USER}/${ch.id}/`), "at 14 days + 1 s the row (and so its files) is still there: the lifecycle is the backstop");
  assert.ok((await w.call("GET", "/api/projects")).data.jobs.some((j) => j.id === ch.id), "and it is still listed");
});

test("keep: a project's created does not move when it is edited (the date the page shows stays put)", async () => {
  const w = await makeWorld();
  const ch = await doneProject(w);
  const before = (await w.call("GET", "/api/projects")).data.jobs.find((j) => j.id === ch.id).created;
  w.advance(3 * DAY);
  // a rename edits the row, not its creation
  const r = await w.call("PATCH", `/api/projects/${ch.id}`, { body: { title_enc: "AAAA" } });
  assert.ok(r.status === 200 || r.status === 204 || r.status === 404, `the edit answered (${r.status})`);
  const after = (await w.call("GET", "/api/projects")).data.jobs.find((j) => j.id === ch.id)?.created;
  assert.equal(after, before, "created is the project's creation, not its last edit");
});
