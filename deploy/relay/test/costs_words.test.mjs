// SPDX-License-Identifier: AGPL-3.0-only
// What an agent is told about the price of its calls on the hosted service: a task that letters pages is one paid fix with
// a fixed setup, however many pages and lines it holds, so an agent must know to collect its changes and send them
// together. Every tool whose call letters pages says so, and no other; undo / redo are named free, not one of the day's
// tasks; the ready-made requests and the page's own request (15 languages) ask for one call for all new texts, one per page for more. No text an agent
// gets sends it to a tool the deployed service refuses.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { makeWorld } from "../testlib/world.mjs";

const read = (rel) => fs.readFileSync(fileURLToPath(new URL("../../../" + rel, import.meta.url)), "utf8");
const TOOLS = JSON.parse(read("mcp/tools.json")).tools;
const PROMPTS = JSON.parse(read("mcp/prompts.json")).prompts;
const by = Object.fromEntries(TOOLS.map((t) => [t.name, t]));
const FIX = " On willtoon.com every call that letters pages is one paid fix with a fixed setup, its price shown to the person in their tab before it runs";
// tools whose call letters pages on the hosted service, and what they say after the sentence
const TOGETHER = ["edit_line", "set_line_keep", "set_line_style", "set_line_frame", "move_line", "set_panel_frames", "correct_source",
  "translate_line_again"];
const MANY = ["replace_in_project", "set_name"];
const ONE_CALL = ["hand_in_translations", "letter_lines"];
const PLAIN = ["translate_page_again", "read_page_again"];

test("every tool that letters pages names the fixed setup, and the way to pay it once", () => {
  for (const n of TOGETHER) assert.ok(by[n].description.endsWith(FIX
    + ": look at all pages first, then send everything together: new texts of all pages in one hand_in_translations, a page that needs more in one apply_page_edits."), n);
  for (const n of MANY) assert.ok(by[n].description.endsWith(FIX + ": one call over many pages is one fix."), n);
  assert.ok(by.apply_page_edits.description.endsWith(FIX + ": look at all pages first, then send all changes of this page in one call, its new texts too; pages with new texts alone go together in one hand_in_translations."));
  for (const n of ONE_CALL) assert.ok(by[n].description.endsWith(FIX + ": look at all pages first, then send the lines of all pages in one call."), n);
  for (const n of PLAIN) assert.ok(by[n].description.endsWith(FIX + "."), n);
  const said = TOOLS.filter((t) => t.description.includes(FIX)).map((t) => t.name).sort();
  assert.deepEqual(said, [...TOGETHER, ...MANY, "apply_page_edits", ...ONE_CALL, ...PLAIN].sort());
  // a new tool that changes something on the hosted service is looked at here: it letters pages (above) or it does not
  const free = ["fill_area", "draw_strokes", "set_frame_shape", "remove_frame_shape", "undo_drawing", "clear_page_drawing", "undo", "redo", "reply_to_mark",
    "rename_project", "set_reading_direction", "set_strip_view", "page_action", "add_text_box"];
  assert.deepEqual(TOOLS.filter((t) => t.routes.includes("hosted") && !t.annotations.readOnlyHint && !said.includes(t.name)).map((t) => t.name).sort(), free.sort());
  assert.ok(!TOOLS.some((t) => t.description.includes("this can be a paid fix")));
});

test("the free places for added boxes are the GPU job's number", () => {
  const n = /^BOX_FREE_ADD = (\d+)/m.exec(read("deploy/pipeline.py"))[1];
  assert.ok(by.add_text_box.description.includes(` On willtoon.com a page has ${n} free places for added boxes; a further box is one paid fix with a fixed setup, `));
});

test("undo / redo: free, always, not tasks of the day", () => {
  for (const n of ["undo", "redo"]) {
    assert.ok(by[n].description.includes("it is one of the day's free moves, not one of its tasks."), n);
    assert.ok(by[n].description.includes(" On willtoon.com undo and redo are free: "), n);
    assert.ok(!/one edit task of the day|paid|price|\bfix\b/.test(by[n].description), n);
  }
});

/** The page's own request about marked lines in its 15 languages (English first). */
function requests() {
  const req = (s) => [...s.matchAll(/^\s*"?request"?: "(.*)",?$/gm)].map((m) => m[1]).filter((v) => v.includes("list_marked_lines"));
  const langs = req(read("web/marks_i18n.js"));
  assert.equal(langs.length, 3);
  for (const f of fs.readdirSync(fileURLToPath(new URL("../../../web/i18n/", import.meta.url))).filter((x) => x.endsWith(".js"))) langs.push(...req(read("web/i18n/" + f)));
  assert.equal(langs.length, 15);
  return langs;
}

test("no text sends an agent to a tool the deployed service refuses", async () => {
  // which switch of the Worker lets a tool through (off: the tab answers not_available, tests/test_letter_tools.mjs)
  // (hand_in_translations: new texts alone go as a many-page edit where the service takes no lettering, web/agent_backend_who.js)
  const NEEDS = { AGENT_LETTERING: ["letter_lines"], MULTI_PAGE_EDITS: ["replace_in_project", "set_name", "hand_in_translations"], ADD_TEXT_BOX: ["add_text_box"] };
  assert.match(read("deploy/worker/src/price.js"), /letterOn = \(env\) => whoOn\(env\) && on\(env && env\.AGENT_LETTERING\)/);
  // a deploy sets the switches that have a line in the Worker's [vars]; one without a line is off
  const vars = read("deploy/worker/wrangler.toml").split("\n[vars]\n")[1];
  const off = Object.entries(NEEDS).filter(([k]) => !new RegExp("^" + k + " = ", "m").test(vars)).flatMap(([, tools]) => tools);
  assert.ok(!off.includes("replace_in_project") && !off.includes("hand_in_translations") && !off.includes("add_text_box"));
  for (const n of off) assert.ok(by[n], n);
  const clean = (what, text) => { for (const n of off) assert.ok(!new RegExp("\\b" + n + "\\b").test(text), `${what} names ${n}`); };
  // (the lettering tools and their guide are about each other; translate_project is for pages an agent translates, which
  // exist only where these tools do: WHO_TRANSLATES)
  const family = ["hand_in_translations", "letter_lines", "get_lettering_guide"];
  for (const t of TOOLS) if (t.routes.includes("hosted") && !family.includes(t.name)) clean(t.name, JSON.stringify([t.title, t.description, t.inputSchema]));
  for (const p of PROMPTS) if (p.name !== "translate_project") clean(p.name, JSON.stringify(p));
  requests().forEach((r, i) => clean("request " + i, r));
  const w = await makeWorld();
  const { link } = await w.linkedTab();
  clean("the relay", (await w.agent(link.token, "server/discover")).body.result.instructions);
  // the answers of list_marked_lines (the only ones that name the next call)
  const src = read("mcp/tools.mjs");
  const said = src.split("\n").filter((l) => /waiting line as its comment asks/.test(l));
  assert.equal(said.length, 2);
  for (const l of said) { assert.match(l, /all new texts together in one hand_in_translations call/); assert.match(l, /all its changes together in one apply_page_edits call/); clean("list_marked_lines", l); }
});

test("the ready-made requests ask for one call; the page's request does in every language", () => {
  const p = Object.fromEntries(PROMPTS.map((x) => [x.name, x.text]));
  assert.match(p.do_my_marked_lines, /send all new texts together in one hand_in_translations call \(a page where more than the text changes: all its changes together in one apply_page_edits call\)/);
  assert.match(p.translate_project, /On the hosted service send all pages in one call, as far as 500 lines and 200 KB allow/);
  assert.match(p.translate_project, /one more letter_lines call for those lines only; at most two such correction rounds/);
  assert.doesNotMatch(p.translate_project, /a few at a time|per page\./);
  const langs = requests();
  for (const r of langs) assert.ok(r.split("apply_page_edits").length === 2 && r.split("hand_in_translations").length === 2 && r.includes("reply_to_mark") && r.includes("{id}")
    && r.indexOf("list_marked_lines") < r.indexOf("hand_in_translations") && r.indexOf("hand_in_translations") < r.indexOf("apply_page_edits"), r);
  assert.equal(langs[0], p.do_my_marked_lines.replace("{project_id}", "Willtoon project {id}"));
});

test("the relay says it when an agent app connects (both eras)", async () => {
  const w = await makeWorld();
  const { link } = await w.linkedTab();
  const d = await w.agent(link.token, "server/discover");
  const i = await w.agent(link.token, "initialize", { protocolVersion: "2025-11-25", capabilities: {} }, { era: "legacy" });
  for (const r of [d, i]) {
    assert.match(r.body.result.instructions, /Every call that letters pages is one paid fix with a fixed setup, its price shown to the user in the tab before it runs \(the first (\d+) added text boxes of a page are free\)\. So look at all pages first and change nothing while you read; then send everything in as few calls as you can: new texts of all pages in one hand_in_translations call, and a page that needs more than new texts \(keep, source, size, font, frame\) with all its changes in one apply_page_edits call\. Look at the result once and send all corrections together too; never send a line or a page as soon as you have it\. One word or name on many pages is one replace_in_project or set_name call\./);
    assert.match(r.body.result.instructions, /undo and redo are free\.$/);
    for (const n of ["apply_page_edits", "hand_in_translations", "replace_in_project", "set_name"]) assert.ok(r.body.result.instructions.includes(n) && by[n], n);
  }
  // the number of free places is the GPU job's own
  const free = /^BOX_FREE_ADD = (\d+)/m.exec(read("deploy/pipeline.py"))[1];
  assert.ok(d.body.result.instructions.includes(`the first ${free} added text boxes of a page are free`));
});
