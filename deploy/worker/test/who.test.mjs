// SPDX-License-Identifier: AGPL-3.0-only
// Who translates, on the Worker (CONTRACT §5.2): the clear `who` option and its switch, the waiting state (at rest, edits
// taken, the hold settled from the project's own `bill`), the who change and "finish the rest" on /resume with their
// holds (price.js), and what never reaches the GPU job in the clear. The Worker sees numbers and codes only.
// Made-up projects only. Rates in most tests: an agent page 50 %, a "me" page 20 %, so an undecided Mix page 20 %.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, sendTask, sealFor, statusWrites, pics, USER } from "../testlib/world.mjs";

let seq = 7000;
const ON = { WHO_TRANSLATES: "1", AGENT_LETTERING: "1" };
const RATES = { ...ON, PRICE_AGENT_PCT: "50", PRICE_ME_PCT: "20" };
const job = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);
const held = (w, id) => (job(w, id) ? job(w, id).free_held + job(w, id).paid_held : 0);
const used = (w, id) => (job(w, id) ? job(w, id).free_used + job(w, id).paid_used : 0);
const row = (w, id) => w.r2.json(`u/${USER}/jobs.json`).find((r) => r.id === id);
const tasksToday = (w) => (w.r2.json(`u/${USER}/tasks.json`) || { n: 0 }).n;
const buy = (w, n) => w.supa.tables.credits_ledger.push({ id: ++seq, user_id: USER, delta: n, reason: "purchase:polar",
  ref: `polar:o${seq}`, job_id: null, created_at: new Date(w.now).toISOString() });
const TASK_KEYS = ["action", "envelope", "job", "max_pages", "options", "user"];

/** A project of n separate pictures (a source without strips: the page count is known), started. */
async function started(w, who, n = 10) {
  const ch = await newProject(w, { files: pics(n), options: { src: "ja", dst: "ko", ...(who ? { who } : {}) } });
  assert.ok(ch.id, JSON.stringify(ch.create.data));
  const s = await sendTask(w, ch, "start", { title: "Made-up project" });
  assert.equal(s.status, 200, JSON.stringify(s.data));
  return ch;
}
/** The GPU job's next clear status.json, a minute later. */
async function writes(w, ch, status) {
  w.advance(60);
  await statusWrites(w, ch.id, status);
}
const read = (w, ch) => w.call("GET", `/api/projects/${ch.id}`);
/** POST a task with clear fields beside its envelope. */
async function post(w, ch, action, fields = {}, clear = {}) {
  const envelope = await sealFor(w, ch, action, fields);
  const route = action === "continue" ? "resume" : action;
  return w.call("POST", `/api/projects/${ch.id}/${route}`, { body: { envelope, ...clear } });
}
const waiting = (n, bill, extra = {}) => ({ state: "awaiting", note_code: "await_agent", n_pages: n, n_done: bill.app || 0,
  who_n: { app: 0, agent: 0, me: 0, ...extra.who_n }, bill: { app: 0, agent: 0, me: 0, choose: 0, ...bill }, agent_done: 0, me_done: 0,
  ...Object.fromEntries(Object.entries(extra).filter(([k]) => k !== "who_n")) });

test("GET /api/info: features.who / letter / letter_svg only by the Worker's switches", async () => {
  const w = await makeWorld();
  const feats = async () => (await w.call("GET", "/api/info", { token: "" })).data.features;
  let f = await feats();
  assert.deepEqual([f.who, f.letter, f.letter_svg], [undefined, undefined, undefined]);
  Object.assign(w.env, { WHO_TRANSLATES: "1" });
  f = await feats();
  assert.deepEqual(f.who, { modes: ["app", "agent", "me", "mix"], rate: { app: 100, agent: 100, me: 100 }, bill_at: "prepared" });
  assert.deepEqual([f.letter, f.letter_svg], [undefined, undefined]);
  Object.assign(w.env, { AGENT_LETTERING: "1", PRICE_AGENT_PCT: "50", PRICE_ME_PCT: "20" });
  f = await feats();
  assert.deepEqual(f.who.rate, { app: 100, agent: 50, me: 20 });
  assert.deepEqual([f.letter, f.letter_svg], [true, undefined]);
  w.env.AGENT_SVG = "1";
  assert.equal((await feats()).letter_svg, true);
  assert.equal((await feats()).cloud, true);   // the other features stay as built
  // an info.json that would carry them does not switch them on
  const w2 = await makeWorld({ info: { ...w.info, features: { ...w.info.features, who: { modes: ["agent"] }, letter: true, letter_svg: true } } });
  f = (await w2.call("GET", "/api/info", { token: "" })).data.features;
  assert.deepEqual([f.who, f.letter, f.letter_svg], [undefined, undefined, undefined]);
});

test("create: `who` is one of app / agent / me / mix, needs the switch, and is kept only when it is not this app", async () => {
  const off = await makeWorld();
  const mk = (w, who, n = 2) => newProject(w, { files: pics(n), options: { src: "ja", dst: "ko", who } });
  for (const who of ["agent", "me", "mix"]) {
    const r = (await mk(off, who)).create;
    assert.deepEqual([r.status, r.data.code], [400, "who_off"], who);
  }
  const plain = await mk(off, "app");
  assert.equal(plain.create.status, 200);
  assert.equal("who" in row(off, plain.id).options, false);   // a plain project's options are what they were
  for (const who of ["Agent", "both", 3, true, ["agent"], { a: 1 }]) {
    const r = (await mk(off, who)).create;
    assert.deepEqual([r.status, r.data.code], [400, "bad_who"], JSON.stringify(who));
  }
  const w = await makeWorld({ env: ON });
  for (const who of ["agent", "me", "mix"]) {
    const ch = await mk(w, who);
    assert.equal(ch.create.status, 200, who);
    assert.equal(row(w, ch.id).options.who, who);
    assert.equal((await w.call("GET", "/api/projects")).data.jobs.find((j) => j.id === ch.id).options.who, who);
  }
  assert.equal("who" in row(w, (await mk(w, undefined)).id).options, false);
  // the pages a start will need are counted at the kind's rate: 10 pages with 5 left
  const few = await makeWorld({ env: { ...RATES, FREE_PAGES_PER_MONTH: "5" } });
  const app = (await mk(few, "app", 10)).create;
  assert.deepEqual([app.status, app.data.code, app.data.pages, app.data.available], [402, "not_enough_pages", 10, 5]);
  for (const who of ["agent", "me", "mix"]) assert.equal((await mk(few, who, 10)).create.status, 200, who);
  const six = await makeWorld({ env: { ...RATES, FREE_PAGES_PER_MONTH: "4" } });
  const ag = (await mk(six, "agent", 10)).create;
  assert.deepEqual([ag.status, ag.data.code, ag.data.pages, ag.data.available], [402, "not_enough_pages", 5, 4]);
});

test("start: the hold is the pages at the rate of who translates them; max_pages stays the page count", async () => {
  for (const [who, want] of [[undefined, 10], ["agent", 5], ["me", 2], ["mix", 2]]) {
    const w = await makeWorld({ env: RATES });
    const ch = await started(w, who);
    assert.equal(held(w, ch.id), want, String(who));
    const t = w.modal.tasks.at(-1);
    assert.deepEqual(Object.keys(t).sort(), TASK_KEYS);
    assert.equal(t.max_pages, 10);
    assert.equal(t.options.who, who);
    assert.equal(row(w, ch.id).held, true);
  }
  // the placeholder rates (nothing set): every kind holds what a start holds today
  for (const who of ["agent", "me", "mix"]) {
    const w = await makeWorld({ env: ON });
    assert.equal(held(w, (await started(w, who)).id), 10, who);
  }
  // a rate of 0: one page is held all the same, and comes back when the bill stays at nothing
  const w = await makeWorld({ env: { ...ON, PRICE_AGENT_PCT: "0" } });
  const ch = await started(w, "agent");
  assert.equal(held(w, ch.id), 1);
  await writes(w, ch, waiting(10, { agent: 10 }, { who_n: { agent: 10 } }));
  await read(w, ch);
  assert.deepEqual([job(w, ch.id).status, used(w, ch.id), held(w, ch.id)], ["settled", 0, 0]);
  // an account with nothing left starts nothing, whatever the rate
  const none = await makeWorld({ env: { ...ON, PRICE_AGENT_PCT: "0", FREE_PAGES_PER_MONTH: "0" } });
  const r = (await newProject(none, { files: pics(2), options: { src: "ja", dst: "ko", who: "agent" } })).create;
  assert.deepEqual([r.status, r.data.code], [402, "no_pages_left"]);
});

test("the waiting state: at rest, its numbers pass, the hold is settled from `bill` (prepared pages are charged)", async () => {
  const w = await makeWorld({ env: RATES });
  const ch = await started(w, "agent");
  assert.equal(held(w, ch.id), 5);
  await writes(w, ch, { ...waiting(10, { agent: 10 }, { who_n: { agent: 10 } }), title: "never", pages: { "003": "agent" }, lines: 77 });
  const d = (await read(w, ch)).data;
  assert.deepEqual([d.state, d.note_code, d.n_pages, d.n_done], ["awaiting", "await_agent", 10, 0]);
  assert.deepEqual(d.who_n, { app: 0, agent: 10, me: 0 });
  assert.deepEqual(d.bill, { app: 0, agent: 10, me: 0, choose: 0 });
  assert.deepEqual([d.agent_done, d.me_done], [0, 0]);
  for (const k of ["title", "pages", "lines"]) assert.equal(k in d, false, k);   // nothing else of a status passes
  assert.deepEqual([job(w, ch.id).status, used(w, ch.id), held(w, ch.id)], ["settled", 5, 0]);
  assert.equal(row(w, ch.id).held, false);
  assert.equal(row(w, ch.id).state, "awaiting");
  // every device's list says so too
  const l = (await w.call("GET", "/api/projects")).data.jobs.find((j) => j.id === ch.id);
  assert.deepEqual([l.state, l.note_code], ["awaiting", "await_agent"]);
  // a prepared page that is never lettered stays charged: weeks later nothing has come back
  w.advance(10 * 86400);
  await w.call("GET", "/api/projects");
  assert.equal(used(w, ch.id), 5);
  // lettered by the agent later: nothing more is charged
  await writes(w, ch, { state: "done", n_pages: 10, n_done: 10, who_n: { app: 0, agent: 10, me: 0 }, bill: { app: 0, agent: 10, me: 0, choose: 0 },
    agent_done: 10, me_done: 0 });
  await read(w, ch);
  assert.equal(used(w, ch.id), 5);
});

test("a start that prepares only some pages: the unprepared ones come back", async () => {
  const w = await makeWorld({ env: RATES });
  const ch = await started(w, "agent");
  await writes(w, ch, { state: "failed", error_code: "fault", n_pages: 10, n_done: 0, who_n: { app: 0, agent: 10, me: 0 },
    bill: { app: 0, agent: 4, me: 0, choose: 0 }, agent_done: 0, me_done: 0 });
  await read(w, ch);
  assert.deepEqual([job(w, ch.id).status, used(w, ch.id)], ["settled", 2]);
  // an edit is refused as before (the project is not finished and does not wait); a plain continue holds the rest
  const e = await post(w, ch, "edit", { page: "001", units: [] });
  assert.deepEqual([e.status, e.data.code], [409, "not_finished"]);
  const c = await post(w, ch, "continue");
  assert.equal(c.status, 200);
  assert.equal(held(w, ch.id), 3);   // 10 agent pages cost 5; 2 are paid
  assert.equal(w.modal.tasks.at(-1).max_pages, 10);
  assert.deepEqual(Object.keys(w.modal.tasks.at(-1)).sort(), TASK_KEYS);
  await writes(w, ch, waiting(10, { agent: 10 }, { who_n: { agent: 10 } }));
  await read(w, ch);
  assert.equal(used(w, ch.id), 5);
});

test("while a project waits: edits and redos are taken (no pages held), a plain continue is refused", async () => {
  const w = await makeWorld({ env: RATES });
  const ch = await started(w, "agent");
  await writes(w, ch, waiting(10, { agent: 10 }, { who_n: { agent: 10 } }));
  const c = await post(w, ch, "continue");
  assert.deepEqual([c.status, c.data.code], [409, "nothing_to_continue"]);
  assert.equal(w.modal.tasks.length, 1);
  // a letter task: one edit, one of the day's tasks; the clear body is the envelope and nothing of its fields
  const letter = { pages: [{ page: "003", lines: [{ id: 7, tr: "made-up line" }] }] };
  const e = await post(w, ch, "edit", { letter, who: "agent" });
  assert.deepEqual(e.data, { queued: 1, tasks_left_today: 98 });
  const t = w.modal.tasks.at(-1);
  assert.deepEqual(Object.keys(t).sort(), TASK_KEYS);
  assert.deepEqual([t.action, t.max_pages], ["edit", 10]);   // every page is prepared (and paid for as prepared)
  assert.equal(JSON.stringify(t).includes("made-up line"), false);
  assert.deepEqual([job(w, ch.id).status, used(w, ch.id), held(w, ch.id)], ["settled", 5, 0]);
  // busy until the GPU job has written; then a redo, and a style note edit without a page
  assert.equal((await post(w, ch, "edit", { letter })).data.code, "busy");
  await writes(w, ch, waiting(10, { agent: 10 }, { who_n: { agent: 10 }, agent_done: 1, n_done: 1 }));
  assert.equal((await post(w, ch, "redo", { page: "003", what: "read" })).status, 200);
  await writes(w, ch, waiting(10, { agent: 10 }, { who_n: { agent: 10 }, agent_done: 1, n_done: 1 }));
  assert.equal((await post(w, ch, "edit", { style_note: "made-up note" })).status, 200);
  assert.equal(used(w, ch.id), 5);
  assert.equal(tasksToday(w), 4);
});

test("private fields put beside the envelope never reach the GPU job, and a continue's kind is not taken with an edit", async () => {
  const w = await makeWorld({ env: RATES });
  const ch = await started(w, "agent");
  await writes(w, ch, waiting(10, { agent: 10 }, { who_n: { agent: 10 } }));
  const clear = { letter: { pages: [{ page: "003", lines: [{ id: 1, tr: "CANARY-LINE" }] }] }, who_pages: { "003": "app" },
    style_note: "CANARY-NOTE", finish: "app", who: "agent" };
  const e = await post(w, ch, "edit", { page: "003", units: [] }, clear);
  assert.equal(e.status, 200);
  const t = w.modal.tasks.at(-1);
  assert.deepEqual(Object.keys(t).sort(), TASK_KEYS);
  assert.equal(JSON.stringify(t).includes("CANARY"), false);
  assert.equal(JSON.stringify(w.r2.json(`u/${USER}/jobs.json`)).includes("CANARY"), false);
  await writes(w, ch, waiting(10, { agent: 10 }, { who_n: { agent: 10 } }));
  for (const [action, extra] of [["edit", { who_n: { app: 10, agent: 0, me: 0 } }], ["redo", { who_n: { app: 10, agent: 0, me: 0 } }],
    ["edit", { finish_rest: true }], ["redo", { finish_rest: true }]]) {
    const r = await post(w, ch, action, { page: "003", what: "translate" }, extra);
    assert.deepEqual([r.status, r.data.code], [400, "bad_task_kind"], action);
  }
  assert.equal(w.modal.tasks.length, 2);
  assert.equal(tasksToday(w), 2);
});

test("a Mix project: the start holds the preparation, the grid's confirm holds the rest", async () => {
  const w = await makeWorld({ env: RATES });
  const ch = await started(w, "mix");
  assert.equal(held(w, ch.id), 2);   // 10 undecided pages at 20 %
  await writes(w, ch, waiting(10, { choose: 10 }, { note_code: "await_choose" }));
  await read(w, ch);
  assert.deepEqual([job(w, ch.id).status, used(w, ch.id)], ["settled", 2]);   // prepared and never confirmed: not free
  const plain = await post(w, ch, "continue");
  assert.deepEqual([plain.status, plain.data.code], [409, "nothing_to_continue"]);
  // the clear counts: numbers only, checked before anything is taken
  for (const bad of [{ app: 6, agent: 3 }, { app: 6, agent: 3, me: 2 }, { app: -1, agent: 3, me: 1 }, { app: 6.5, agent: 3, me: 0 },
    { app: "6", agent: 3, me: 1 }, [6, 3, 1], "6,3,1", { app: 6, agent: 3, me: 1, pages: { "003": "agent" } }]) {
    const r = await post(w, ch, "continue", { who_pages: {} }, { who_n: bad });
    assert.deepEqual([r.status, r.data.code], [400, "bad_who_n"], JSON.stringify(bad));
  }
  assert.equal(tasksToday(w), 1);
  const whoN = { app: 6, agent: 3, me: 1 };
  const c = await post(w, ch, "continue", { who_pages: { "001": "app" } }, { who_n: whoN });
  assert.deepEqual(c.data, { queued: 1, tasks_left_today: 98 });
  assert.equal(held(w, ch.id), 6);   // 6 + 3 x 0.5 + 1 x 0.2 = 7.7 -> 8 pages, 2 paid
  const t = w.modal.tasks.at(-1);
  assert.deepEqual(Object.keys(t).sort(), [...TASK_KEYS, "who_n"].sort());
  assert.deepEqual([t.action, t.max_pages, t.who_n], ["continue", 10, whoN]);
  // which page is whose stays sealed: no clear field names it, and the envelope is opaque (its random sealed bytes may
  // hold "001" by chance, 1 run in about 60: so the envelope is checked for the field's name, not for the page's)
  const { envelope: sealedT, ...clearT } = t;
  assert.equal(JSON.stringify(clearT).includes("001"), false);
  assert.equal(JSON.stringify(sealedT).includes("who_pages"), false);
  await writes(w, ch, waiting(10, { app: 6, agent: 3, me: 1 }, { note_code: "await_both", who_n: whoN }));
  await read(w, ch);
  assert.deepEqual([job(w, ch.id).status, used(w, ch.id), held(w, ch.id)], ["settled", 8, 0]);
  // a part of the grid only: the undecided rest stays at the choose rate
  const w2 = await makeWorld({ env: RATES });
  const c2 = await started(w2, "mix");
  await writes(w2, c2, waiting(10, { choose: 10 }, { note_code: "await_choose" }));
  assert.equal((await post(w2, c2, "continue", {}, { who_n: { app: 2, agent: 0, me: 0 } })).status, 200);
  assert.equal(held(w2, c2.id), 2);   // 2 + 8 x 0.2 = 3.6 -> 4 pages, 2 paid
});

test("a who change that the account cannot pay: 402, nothing held, nothing sent, no task counted", async () => {
  const w = await makeWorld({ env: { ...RATES, FREE_PAGES_PER_MONTH: "5" } });
  const ch = await started(w, "mix");
  await writes(w, ch, waiting(10, { choose: 10 }, { note_code: "await_choose" }));
  const r = await post(w, ch, "continue", {}, { who_n: { app: 6, agent: 3, me: 1 } });
  assert.deepEqual([r.status, r.data.code, r.data.pages, r.data.available], [402, "not_enough_pages", 6, 3]);
  assert.deepEqual([w.modal.tasks.length, tasksToday(w), held(w, ch.id), used(w, ch.id)], [1, 1, 0, 2]);
  // what it can pay goes through
  assert.equal((await post(w, ch, "continue", {}, { who_n: { app: 1, agent: 3, me: 6 } })).status, 200);
  assert.equal(held(w, ch.id), 2);   // 1 + 1.5 + 1.2 = 3.7 -> 4 pages, 2 paid
});

test("this app's model never at the agent / me price: giving pages to this app is a who change with its hold (T17)", async () => {
  const w = await makeWorld({ env: RATES });
  const ch = await started(w, "me");
  assert.equal(held(w, ch.id), 2);
  await writes(w, ch, waiting(10, { me: 10 }, { note_code: "await_me", who_n: { me: 10 } }));
  await read(w, ch);
  assert.equal(used(w, ch.id), 2);
  // every page to this app: the difference to ten app pages is held
  const c = await post(w, ch, "continue", { who_pages: {} }, { who_n: { app: 10, agent: 0, me: 0 } });
  assert.equal(c.status, 200);
  assert.equal(held(w, ch.id), 8);
  await writes(w, ch, { state: "done", n_pages: 10, n_done: 10, who_n: { app: 10, agent: 0, me: 0 }, bill: { app: 10, agent: 0, me: 0, choose: 0 },
    agent_done: 0, me_done: 0 });
  await read(w, ch);
  assert.deepEqual([job(w, ch.id).status, used(w, ch.id)], ["settled", 10]);   // ten app pages in total, never more
  // back to "me" for five pages: taken in a finished project, nothing held, nothing given back
  const back = await post(w, ch, "continue", { who_pages: {} }, { who_n: { app: 5, agent: 0, me: 5 } });
  assert.equal(back.status, 200);
  assert.deepEqual([job(w, ch.id).status, used(w, ch.id), held(w, ch.id)], ["settled", 10, 0]);
  assert.deepEqual(w.modal.tasks.at(-1).who_n, { app: 5, agent: 0, me: 5 });
  await writes(w, ch, { state: "awaiting", note_code: "await_me", n_pages: 10, n_done: 5, who_n: { app: 5, agent: 0, me: 5 },
    bill: { app: 5, agent: 0, me: 5, choose: 0 }, agent_done: 0, me_done: 0 });
  await read(w, ch);
  // and to this app again: the pages were paid as app pages once; what is held for them comes back at the settle
  assert.equal((await post(w, ch, "continue", { who_pages: {} }, { who_n: { app: 10, agent: 0, me: 0 } })).status, 200);
  assert.equal(held(w, ch.id), 4);   // 10 pages against 5 + 5 x 0.2 = 6
  await writes(w, ch, { state: "done", n_pages: 10, n_done: 10, who_n: { app: 10, agent: 0, me: 0 }, bill: { app: 10, agent: 0, me: 0, choose: 0 } });
  await read(w, ch);
  assert.deepEqual([used(w, ch.id), held(w, ch.id)], [10, 0]);
});

test("a who change needs the switch, a project whose pages are known, and no other kind beside it", async () => {
  const w = await makeWorld({ env: RATES });
  const ch = await started(w, "agent");
  await writes(w, ch, waiting(10, { agent: 10 }, { who_n: { agent: 10 } }));
  const both = await post(w, ch, "continue", {}, { who_n: { app: 10, agent: 0, me: 0 }, finish_rest: true });
  assert.deepEqual([both.status, both.data.code], [400, "bad_task_kind"]);
  for (const v of ["app", 1, "true", {}, false]) {
    const r = await post(w, ch, "continue", {}, { finish_rest: v });
    assert.deepEqual([r.status, r.data.code], [400, "bad_task_kind"], JSON.stringify(v));
  }
  const over = await post(w, ch, "continue", {}, { who_n: { app: 10, agent: 1, me: 0 } });
  assert.deepEqual([over.status, over.data.code, over.data.pages], [400, "bad_who_n", 10]);
  delete w.env.WHO_TRANSLATES;
  for (const extra of [{ who_n: { app: 10, agent: 0, me: 0 } }, { finish_rest: true }]) {
    const r = await post(w, ch, "continue", {}, extra);
    assert.deepEqual([r.status, r.data.code], [400, "bad_task_kind"]);
  }
  assert.equal(w.modal.tasks.length, 1);
  // null = not said: a plain continue (refused here because the project waits)
  w.env.WHO_TRANSLATES = "1";
  const plain = await post(w, ch, "continue", {}, { who_n: null, finish_rest: null });
  assert.deepEqual([plain.status, plain.data.code], [409, "nothing_to_continue"]);
  // a plain project that is finished takes a who change too (a status without `bill`: its lettered pages)
  const w2 = await makeWorld({ env: RATES });
  const c2 = await started(w2, undefined, 4);
  await writes(w2, c2, { state: "done", n_pages: 4, n_done: 4 });
  await read(w2, c2);
  assert.equal(used(w2, c2.id), 4);
  assert.equal((await post(w2, c2, "continue", {}, { who_n: { app: 3, agent: 1, me: 0 } })).status, 200);
  assert.deepEqual([held(w2, c2.id), used(w2, c2.id)], [0, 4]);
  // while a task runs: busy, as every task
  const busy = await post(w2, c2, "continue", {}, { who_n: { app: 4, agent: 0, me: 0 } });
  assert.deepEqual([busy.status, busy.data.code], [409, "busy"]);
});

test("finish the rest with this app's model: only while pages wait for the agent; the price difference is held", async () => {
  const w = await makeWorld({ env: RATES });
  const ch = await started(w, "agent");
  await writes(w, ch, waiting(10, { agent: 10 }, { who_n: { agent: 10 }, agent_done: 2, n_done: 2 }));
  await read(w, ch);
  assert.equal(used(w, ch.id), 5);
  const f = await post(w, ch, "continue", { finish: "app" }, { finish_rest: true });
  assert.deepEqual(f.data, { queued: 1, tasks_left_today: 98 });
  assert.equal(held(w, ch.id), 4);   // 8 waiting pages become app pages: 8 + 2 x 0.5 = 9 pages, 5 paid
  const t = w.modal.tasks.at(-1);
  assert.deepEqual(Object.keys(t).sort(), [...TASK_KEYS, "finish_rest"].sort());
  assert.deepEqual([t.action, t.finish_rest, t.max_pages], ["continue", true, 10]);
  // three of the waiting pages only needed their lettering and stay agent pages: their part of the hold comes back
  await writes(w, ch, { state: "done", n_pages: 10, n_done: 10, who_n: { app: 5, agent: 5, me: 0 }, bill: { app: 5, agent: 5, me: 0, choose: 0 },
    agent_done: 5, me_done: 0 });
  await read(w, ch);
  assert.deepEqual([job(w, ch.id).status, used(w, ch.id), held(w, ch.id)], ["settled", 8, 0]);   // 5 + 2.5 -> 8
  // nothing to finish in a finished project, or when no agent page waits
  const again = await post(w, ch, "continue", { finish: "app" }, { finish_rest: true });
  assert.deepEqual([again.status, again.data.code], [409, "nothing_to_continue"]);
  const w2 = await makeWorld({ env: RATES });
  const c2 = await started(w2, "me");
  await writes(w2, c2, waiting(10, { me: 10 }, { note_code: "await_me", who_n: { me: 10 } }));
  const none = await post(w2, c2, "continue", { finish: "app" }, { finish_rest: true });
  assert.deepEqual([none.status, none.data.code], [409, "nothing_to_continue"]);
  assert.equal(w2.modal.tasks.length, 1);
  // not enough pages for the difference: 402, nothing sent
  const w3 = await makeWorld({ env: { ...RATES, FREE_PAGES_PER_MONTH: "7" } });
  const c3 = await started(w3, "agent");
  await writes(w3, c3, waiting(10, { agent: 10 }, { who_n: { agent: 10 } }));
  const short = await post(w3, c3, "continue", { finish: "app" }, { finish_rest: true });
  assert.deepEqual([short.status, short.data.code, short.data.pages, short.data.available], [402, "not_enough_pages", 5, 2]);
  assert.deepEqual([w3.modal.tasks.length, held(w3, c3.id), used(w3, c3.id)], [1, 0, 5]);
  // with the placeholder rates the difference is nothing: taken, nothing held
  const w4 = await makeWorld({ env: ON });
  const c4 = await started(w4, "agent");
  await writes(w4, c4, waiting(10, { agent: 10 }, { who_n: { agent: 10 } }));
  assert.equal((await post(w4, c4, "continue", { finish: "app" }, { finish_rest: true })).status, 200);
  assert.deepEqual([held(w4, c4.id), used(w4, c4.id)], [0, 10]);
});

test("a task that cannot be sent gives its hold and its count back", async () => {
  const w = await makeWorld({ env: RATES });
  const ch = await started(w, "mix");
  await writes(w, ch, waiting(10, { choose: 10 }, { note_code: "await_choose" }));
  w.modal.fail = true;
  const saved = console.error;
  console.error = () => {};
  let r;
  try {
    r = await post(w, ch, "continue", {}, { who_n: { app: 6, agent: 3, me: 1 } });
  } finally {
    console.error = saved;
  }
  assert.deepEqual([r.status, r.data.code], [502, "translator_refused"]);
  assert.deepEqual([job(w, ch.id).status, used(w, ch.id), held(w, ch.id), tasksToday(w)], ["settled", 2, 0, 1]);
  w.modal.fail = false;
  assert.equal((await post(w, ch, "continue", {}, { who_n: { app: 6, agent: 3, me: 1 } })).status, 200);
  assert.equal(held(w, ch.id), 6);
});

test("a status without `bill` is settled from its lettered pages as before, whatever the rates", async () => {
  const w = await makeWorld({ env: { ...ON, PRICE_AGENT_PCT: "0", PRICE_ME_PCT: "0" } });
  const ch = await started(w, undefined, 3);
  assert.equal(held(w, ch.id), 3);
  await writes(w, ch, { state: "done", n_pages: 3, n_done: 3 });
  const d = (await read(w, ch)).data;
  for (const k of ["who_n", "bill", "agent_done", "me_done"]) assert.equal(k in d, false, k);
  assert.deepEqual([job(w, ch.id).status, used(w, ch.id)], ["settled", 3]);
  // and with the switch off a waiting status still is at rest and settled (the GPU job is deployed first)
  const off = await makeWorld();
  const c2 = await started(off, undefined, 3);
  await writes(off, c2, waiting(3, { app: 1, agent: 2 }, { who_n: { app: 1, agent: 2 }, n_done: 1 }));
  await read(off, c2);
  assert.deepEqual([job(off, c2.id).status, used(off, c2.id)], ["settled", 3]);
});

test("PRICE_BILL_AT = lettered: the hold stays through the wait, a who change settles it first, the keep time ends it", async () => {
  const env = { ...RATES, PRICE_BILL_AT: "lettered" };
  const w = await makeWorld({ env });
  const ch = await started(w, "agent");
  assert.equal(held(w, ch.id), 5);
  await writes(w, ch, waiting(10, { agent: 10 }, { who_n: { agent: 10 } }));
  await read(w, ch);
  await w.call("GET", "/api/projects");
  assert.deepEqual([job(w, ch.id).status, held(w, ch.id), row(w, ch.id).held], ["held", 5, true]);
  // a letter task holds nothing and leaves the hold
  assert.equal((await post(w, ch, "edit", { letter: { pages: [] } })).status, 200);
  await writes(w, ch, waiting(10, { agent: 10 }, { who_n: { agent: 10 }, agent_done: 4, n_done: 4 }));
  // two pages to this app: the open hold is settled from the lettered pages (4 x 0.5), then the rest is held again
  assert.equal((await post(w, ch, "continue", {}, { who_n: { app: 2, agent: 8, me: 0 } })).status, 200);
  assert.deepEqual([used(w, ch.id), held(w, ch.id)], [2, 4]);   // 2 + 8 x 0.5 = 6 pages, 2 paid
  await writes(w, ch, { state: "done", n_pages: 10, n_done: 10, who_n: { app: 2, agent: 8, me: 0 }, bill: { app: 2, agent: 8, me: 0, choose: 0 },
    agent_done: 8, me_done: 0 });
  await read(w, ch);
  assert.deepEqual([job(w, ch.id).status, used(w, ch.id), held(w, ch.id)], ["settled", 6, 0]);
  // a project left waiting: when its keep time is over the unlettered pages come back
  const w2 = await makeWorld({ env });
  const c2 = await started(w2, "agent");
  await writes(w2, c2, waiting(10, { agent: 10 }, { who_n: { agent: 10 }, agent_done: 3, n_done: 3 }));
  w2.advance(10 * 86400);
  await w2.call("GET", "/api/projects");
  assert.equal(job(w2, c2.id).status, "held");
  w2.advance(6 * 86400);
  await w2.call("GET", "/api/projects");
  assert.deepEqual([job(w2, c2.id).status, used(w2, c2.id), held(w2, c2.id)], ["settled", 2, 0]);   // 3 x 0.5 -> 2
});

test("an open hold is settled before any continue, also before one that holds nothing (the page rule)", async () => {
  // a continue that holds nothing (every page lettered, the last step failed) after a read that found the project at
  // work: the hold of the earlier task is settled before the new task is sent, not left for the new task's end
  const w = await makeWorld();
  const ch = await started(w, undefined, 3);
  assert.equal(held(w, ch.id), 3);
  await writes(w, ch, { state: "lettering", n_pages: 3, n_done: 2 });
  const key = `ch/${USER}/${ch.id}/status.json`;
  const get = w.r2.get.bind(w.r2);
  let reads = 0;
  w.r2.get = async (k, o) => {   // the GPU job's last write lands between the task's two reads of the status
    if (k === key && ++reads === 2) {
      w.advance(5);
      await statusWrites(w, ch.id, { state: "failed", error_code: "fault", n_pages: 3, n_done: 3 });
    }
    return get(k, o);
  };
  const r = await post(w, ch, "continue");
  w.r2.get = get;
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.ok(reads >= 2, "the status was read twice");
  assert.deepEqual([job(w, ch.id).status, used(w, ch.id), held(w, ch.id), row(w, ch.id).held], ["settled", 3, 0, false]);
  assert.equal(w.modal.tasks.at(-1).action, "continue");
});

test("paid credits: a who change holds credits like a start, and the settle gives back what the bill does not reach", async () => {
  const w = await makeWorld({ env: { ...RATES, FREE_PAGES_PER_MONTH: "0" } });
  buy(w, 20);
  const ch = await started(w, "mix");
  assert.deepEqual([job(w, ch.id).paid_held, w.supa.balance(USER)], [2, 18]);
  await writes(w, ch, waiting(10, { choose: 10 }, { note_code: "await_choose" }));
  await read(w, ch);
  assert.equal((await post(w, ch, "continue", {}, { who_n: { app: 10, agent: 0, me: 0 } })).status, 200);
  assert.deepEqual([job(w, ch.id).paid_held, w.supa.balance(USER)], [8, 10]);
  // the run fails after 3 app pages: 3 + 7 x 0.2 = 4.4 -> 5 pages in all; 5 of the 8 held come back
  await writes(w, ch, { state: "failed", error_code: "fault", n_pages: 10, n_done: 3, who_n: { app: 10, agent: 0, me: 0 },
    bill: { app: 3, agent: 0, me: 0, choose: 7 }, agent_done: 0, me_done: 0 });
  await read(w, ch);
  assert.deepEqual([job(w, ch.id).status, job(w, ch.id).paid_used, w.supa.balance(USER)], ["settled", 5, 15]);
});
