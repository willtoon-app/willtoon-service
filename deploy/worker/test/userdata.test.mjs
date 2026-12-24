// SPDX-License-Identifier: AGPL-3.0-only
// ★ favorites, ✋ orders, settings: the shapes of CONTRACT §5 / §6 and transapp/store.py's rules.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, USER, OTHER, INFO } from "../testlib/world.mjs";
import SHIPPED from "../src/info_data.js";

test("favorites: whole object on every answer; set, unset, order, kind", async () => {
  const w = await makeWorld();
  assert.deepEqual((await w.call("GET", "/api/favorites")).data, { projects: {} });
  const a = await w.call("POST", "/api/favorites", { body: { id: "20261124-030000_aaaaaa", on: true } });
  assert.equal(a.status, 200);
  assert.equal(a.data.projects["20261124-030000_aaaaaa"], w.now / 1000);
  w.advance(5);
  const b = await w.call("POST", "/api/favorites", { body: { kind: "projects", id: "20261124-030000_bbbbbb" } });
  assert.deepEqual(Object.keys(b.data.projects).sort(), ["20261124-030000_aaaaaa", "20261124-030000_bbbbbb"]);
  const o = await w.call("POST", "/api/favorites/order", { body: { ids: ["20261124-030000_aaaaaa", "unknown"] } });
  const c = o.data.projects;
  assert.ok(c["20261124-030000_aaaaaa"] > c["20261124-030000_bbbbbb"]);
  assert.equal(c.unknown, undefined);
  const off = await w.call("POST", "/api/favorites", { body: { id: "20261124-030000_aaaaaa", on: false } });
  assert.deepEqual(Object.keys(off.data.projects), ["20261124-030000_bbbbbb"]);
  assert.equal((await w.call("POST", "/api/favorites", { body: { kind: "pictures", id: "x" } })).status, 400);
  assert.equal((await w.call("POST", "/api/favorites", { body: { id: "" } })).status, 400);
  assert.equal((await w.call("POST", "/api/favorites/order", { body: { ids: "x" } })).status, 400);
  assert.equal((await w.call("POST", "/api/favorites", { raw: "not json", headers: { "Content-Type": "application/json" } })).status, 400);
  // per user
  assert.deepEqual((await w.call("GET", "/api/favorites", { user: OTHER })).data, { projects: {} });
  assert.ok(w.r2.json(`u/${USER}/favorites.json`));
});

test("orders: duplicates and blanks dropped, whole list answered", async () => {
  const w = await makeWorld();
  assert.deepEqual((await w.call("GET", "/api/orders")).data, { projects: [] });
  const r = await w.call("POST", "/api/orders", { body: { ids: ["b", "a", "b", " ", " c "] } });
  assert.deepEqual(r.data, { projects: ["b", "a", "c"] });
  assert.deepEqual((await w.call("GET", "/api/orders")).data, { projects: ["b", "a", "c"] });
  assert.equal((await w.call("POST", "/api/orders", { body: { ids: {} } })).status, 400);
});

test("settings: the text finder's default, an off choice, and a bad value", async () => {
  // 🔍 the finder (transapp/worker/finder.py): on by default in the hosted app too; a person may
  // turn it off per project, and the project then carries finder:false into its task's options (src/projects.js).
  const w = await makeWorld();
  assert.equal((await w.call("GET", "/api/settings")).data.form.finder, true, "the project form defaults the finder on");
  let p = await w.call("PUT", "/api/settings", { body: { form: { finder: false } } });
  assert.equal(p.status, 200);
  assert.equal(p.data.form.finder, false, "the form keeps an off choice");
  assert.equal((await w.call("PUT", "/api/settings", { body: { form: { finder: "no" } } })).status, 400,
    "a non-boolean finder is refused");
  // what a project created now carries: create() resolves the form's finder into the row's options, and `start` puts
  // those options in the task unchanged (the GPU class hands them to the core's options.finder)
  const form = (await w.call("GET", "/api/settings")).data.form;
  assert.equal(form.finder, false);
  await w.call("PUT", "/api/settings", { body: { form: { finder: true } } });
  assert.equal((await w.call("GET", "/api/settings")).data.form.finder, true, "turned back on: the form says so");
});

test("settings + resolveOptions: 🖼 text on the artwork (art_text: all | narration)", async () => {
  // transapp/art_text.py: "all" by default; the Settings default is taken by a project that does not say; a project's own
  // value wins; anything but the two modes is refused (settings: 400; a project: bad_art_text, like jobs.py's ValueError)
  const w = await makeWorld();
  assert.equal((await w.call("GET", "/api/settings")).data.form.art_text, "all", "the default is translate everything");
  const p = await w.call("PUT", "/api/settings", { body: { form: { art_text: "narration" } } });
  assert.equal(p.status, 200);
  assert.equal(p.data.form.art_text, "narration");
  for (const bad of ["none", "", "NARRATION", true, 1, ["all"], { all: 1 }]) {
    const r = await w.call("PUT", "/api/settings", { body: { form: { art_text: bad } } });
    assert.equal(r.status, 400, `settings art_text ${JSON.stringify(bad)} refused`);
    assert.equal(r.data.code, "bad_setting");
  }
  assert.equal((await w.call("GET", "/api/settings")).data.form.art_text, "narration", "a refused PUT stores nothing");
  const { resolveOptions } = await import("../src/userdata.js");
  assert.equal(resolveOptions(INFO, {}, { src: "ja", dst: "ko" }).art_text, "all");
  assert.equal(resolveOptions(INFO, { form: { art_text: "narration" } }, { src: "ja", dst: "ko" }).art_text, "narration");
  assert.equal(resolveOptions(INFO, { form: { art_text: "narration" } }, { src: "ja", dst: "ko", art_text: null }).art_text, "narration",
    "null = the saved default");
  assert.equal(resolveOptions(INFO, { form: { art_text: "narration" } }, { src: "ja", dst: "ko", art_text: "all" }).art_text, "all");
  assert.equal(resolveOptions(INFO, { form: { art_text: "junk" } }, { src: "ja", dst: "ko" }).art_text, "all",
    "a stored value no longer valid falls back to the default");
  for (const bad of ["none", "", "Narration", false, 0, ["narration"], {}])
    assert.throws(() => resolveOptions(INFO, {}, { src: "ja", dst: "ko", art_text: bad }),
      (e) => e.code === "bad_art_text" && /^art_text: all \(translate everything\) or narration/.test(e.message),
      `option art_text ${JSON.stringify(bad)} refused`);
});

test("settings: defaults, partial PUT merged, bad values refused", async () => {
  const w = await makeWorld();
  const d = (await w.call("GET", "/api/settings")).data;
  assert.deepEqual(d.targets.ko, { font: "round", size: 1, direction: "horizontal", caps: false, honorifics: "drop" });
  assert.deepEqual(d.targets.ja.direction, "auto");
  assert.deepEqual(d.targets.en.caps, true);
  assert.deepEqual(d.sources.ja, { rtl: true, ocr: "" });
  assert.deepEqual(d.form, { src: "ja", dst: "ko", sfx: false, picture: true, finder: true, art_text: "all", model: "" });
  const p = await w.call("PUT", "/api/settings", { body: { targets: { ko: { font: "gothic", size: 1.234 } }, form: { sfx: true } } });
  assert.equal(p.status, 200);
  assert.equal(p.data.targets.ko.font, "gothic");
  assert.equal(p.data.targets.ko.size, 1.23);
  assert.equal(p.data.form.sfx, true);
  assert.equal(p.data.targets.ja.font, "ja_antique");
  const p2 = await w.call("PUT", "/api/settings", { body: { sources: { ja: { rtl: false } } } });
  assert.equal(p2.data.targets.ko.font, "gothic");   // merged, not replaced
  assert.equal(p2.data.sources.ja.rtl, false);
  for (const bad of [
    { targets: { ko: { font: "ja_antique" } } }, { targets: { ko: { size: 3 } } }, { targets: { ko: { direction: "vertical" } } },
    { targets: { xx: {} } }, { colour: {} }, { form: { src: "ko", dst: "ko" } }, { sources: { ko: { ocr: "manga-ocr" } } },
    { form: { model: "big" } }, { targets: { en: { honorifics: "maybe" } } }, [1, 2],
  ]) {
    const r = await w.call("PUT", "/api/settings", { body: bad });
    assert.equal(r.status, 400, JSON.stringify(bad));
    assert.ok(r.data.error);
  }
  // a new project takes its defaults from these settings (resolve_options)
  const files = [{ obj: "f001", size: 100, kind: "page" }, { obj: "manifest", size: 100 }];
  const c = await w.call("POST", "/api/projects", { body: { options: { src: "ja" }, pages: 1, files } });
  assert.equal(c.status, 200);
  const row = w.r2.json(`u/${USER}/jobs.json`)[0];
  assert.equal(row.options.font, "gothic");
  assert.equal(row.options.rtl, false);
  assert.equal(row.options.sfx, true);
  const bad = await w.call("POST", "/api/projects", { body: { options: { src: "ja", dst: "ko", font: "en_comic" }, pages: 1, files } });
  assert.equal(bad.status, 400);
  assert.equal(bad.data.code, "bad_font");
  assert.match(bad.data.error, /not a Korean font/);
  assert.doesNotMatch(bad.data.error, /en_comic/);   // what was sent is not echoed
});

test("settings: a body over 64 KiB is refused like every JSON body, nothing stored", async () => {
  const w = await makeWorld();
  const big = await w.call("PUT", "/api/settings", { raw: JSON.stringify({ form: { pad: "x".repeat(70 * 1024) } }),
    headers: { "Content-Type": "application/json" } });
  assert.deepEqual([big.status, big.data.code, big.data.max_kb], [413, "body_too_large", 64]);
  assert.equal(w.r2.json(`u/${USER}/settings.json`), null);
  const notJson = await w.call("PUT", "/api/settings", { raw: "{not json", headers: { "Content-Type": "application/json" } });
  assert.deepEqual([notJson.status, notJson.data.code], [400, "bad_json"]);
});

test("settings: a target-only language is a target but no source (the six new languages)", async () => {
  const w = await makeWorld();
  const d = (await w.call("GET", "/api/settings")).data;
  assert.ok(d.targets["zh-hans"] && d.targets["zh-hans"].font === "zhs_round");
  assert.equal(d.sources["zh-hans"], undefined);
  const ok = await w.call("PUT", "/api/settings", { body: { targets: { "zh-hans": { direction: "vertical" } },
    form: { src: "en", dst: "zh-hans" } } });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.data.targets["zh-hans"].direction, "vertical");
  assert.deepEqual([ok.data.form.src, ok.data.form.dst], ["en", "zh-hans"]);
  const asSrc = await w.call("PUT", "/api/settings", { body: { form: { src: "zh-hans" } } });
  assert.equal(asSrc.status, 400);
  assert.match(asSrc.data.error, /read in these languages/);
  const source = await w.call("PUT", "/api/settings", { body: { sources: { "zh-hans": { rtl: false } } } });
  assert.equal(source.status, 400);
  const font = await w.call("PUT", "/api/settings", { body: { targets: { "zh-hans": { font: "en_comic" } } } });
  assert.equal(font.status, 400);
});

test("the Worker's settings GET saves back unchanged; drop is a no-op, keep is refused", async () => {
  const { settingsGet, settingsPut } = await import("../src/userdata.js");
  const { INFO, makeWorld } = await import("../testlib/world.mjs");
  const d = settingsGet(INFO, null);
  // every target carries honorifics "drop", the three without the option included
  for (const c of ["ja", "ko", "zh-hans"]) assert.equal(d.targets[c].honorifics, "drop");
  // the whole answer, sent back as a PUT, is accepted and unchanged
  const back = settingsPut(INFO, d, { targets: d.targets });
  for (const c of Object.keys(d.targets)) assert.deepEqual(back.whole.targets[c], d.targets[c]);
  // and a plain "drop" to a PUT is not refused
  for (const c of ["ja", "ko", "zh-hans"]) {
    const r = settingsPut(INFO, d, { targets: { [c]: { honorifics: "drop" } } });
    assert.equal(r.whole.targets[c].honorifics, "drop");
  }
  const w = await makeWorld();
  const r = await w.call("PUT", "/api/settings", { body: { targets: { ja: { honorifics: "drop" } } } });
  assert.equal(r.status, 200);
  assert.equal(r.data.targets.ja.honorifics, "drop");
  const bad = await w.call("PUT", "/api/settings", { body: { targets: { ja: { honorifics: "keep" } } } });
  assert.equal(bad.status, 400);
  assert.match(bad.data.error, /honorific/);
});

test("settings: the merged form must be a real pair (each field valid is not enough)", async () => {
  const { settingsPut } = await import("../src/userdata.js");
  const { INFO } = await import("../testlib/world.mjs");
  // each value passes its own check, but ja -> ja is one language twice: only the merge check sees it
  assert.throws(() => settingsPut(INFO, {}, { form: { src: "ja", dst: "ja" } }),
    (e) => /a source of ja, k|different target/.test(e.message));
  // a target-only Into is fine, and so is a readable From
  const ok = settingsPut(INFO, {}, { form: { src: "ja", dst: "zh-hans" } });
  assert.deepEqual([ok.whole.form.src, ok.whole.form.dst], ["ja", "zh-hans"]);
  // a stored file naming a target-only language as src: that value is dropped, and the default fills in
  const dropped = settingsPut(INFO, { form: { src: "zh-hans", dst: "en" } }, {});
  assert.equal(dropped.whole.form.src, INFO.default.src);   // the bad value is dropped, the default answers
});

test("resolveOptions: a target-only language is no source; honorifics refused where the target has none", async () => {
  const { resolveOptions } = await import("../src/userdata.js");
  const { INFO } = await import("../testlib/world.mjs");
  assert.throws(() => resolveOptions(INFO, {}, { src: "zh-hans", dst: "en" }),
    (e) => e.code === "bad_language_pair" && /a source of ja, ko, en/.test(e.message));
  assert.throws(() => resolveOptions(INFO, {}, { src: "ja", dst: "ja" }), (e) => e.code === "bad_language_pair");
  assert.equal(resolveOptions(INFO, {}, { src: "ja", dst: "zh-hans" }).dst, "zh-hans");
  assert.throws(() => resolveOptions(INFO, {}, { src: "ja", dst: "zh-hans", honorifics: "keep" }),
    (e) => e.code === "bad_honorifics" && /no honorific suffixes/.test(e.message));
  assert.equal(resolveOptions(INFO, {}, { src: "ja", dst: "zh-hans", honorifics: undefined }).honorifics, "drop");
  // "drop" is a no-op where the target has no option, so a project that carries the default is taken again
  assert.equal(resolveOptions(INFO, {}, { src: "ja", dst: "zh-hans", honorifics: "drop" }).honorifics, "drop");
  assert.equal(resolveOptions(INFO, {}, { src: "ja", dst: "ko", honorifics: "drop" }).honorifics, "drop");
  assert.equal(resolveOptions(INFO, {}, { src: "ko", dst: "ja", honorifics: "drop" }).honorifics, "drop");
  assert.throws(() => resolveOptions(INFO, {}, { src: "ja", dst: "ko", honorifics: "keep" }),
    (e) => e.code === "bad_honorifics" && /no honorific suffixes of this kind to keep/.test(e.message));
  assert.equal(resolveOptions(INFO, {}, { src: "ja", dst: "en", honorifics: "keep" }).honorifics, "keep");
  // a stored settings value for a target without the option falls back to drop, like jobs.py
  assert.equal(resolveOptions(INFO, { targets: { "zh-hans": { honorifics: "keep" } } }, { src: "ja", dst: "zh-hans" }).honorifics, "drop");
});

// Every language is a source now (the real info.json lists all fifteen since 2026-12-17; the test below runs on it): a
// settings PUT for one is accepted, a project read in one resolves its options, and a same-language pair is still refused.
// A nine-source info (the step of 2026-12-03) stands in for the real one here.
test("settings: the six newer languages are sources too (nine sources, 72 directions)", async () => {
  const src = (rtl) => ({ page_rtl: rtl, strip_ratio: 3, ocr: ["paddle-en", "vlm"] });
  const target = (fonts) => ({ direction: "horizontal", directions: ["horizontal"], fonts, default_font: Object.keys(fonts)[0],
    css: {}, size_factor: 0.9, caps: true, honorifics: true });
  const nine = ["en", "ja", "ko", "es", "pt", "de", "ru", "zh-hans", "zh-hant"];
  const fonts = { comic: "Comic" };
  const info = { ...INFO,
    langs: Object.fromEntries(nine.map((c) => [c, { name: c, native: c, source: src(c === "ja"),
      target: target(c === "ja" || c === "zh-hant" ? { ...fonts, round: "Round" } : fonts) }])),
    sources: nine,
    pairs: nine.flatMap((a) => nine.filter((b) => b !== a).map((b) => [a, b])),
    form: { src: "es", dst: "en" } };
  const w = await makeWorld({ info });
  const d = (await w.call("GET", "/api/settings")).data;
  assert.deepEqual(Object.keys(d.sources).sort(), [...nine].sort(), "settings: a source entry for all nine");
  for (const c of ["es", "pt", "de", "ru", "zh-hans", "zh-hant"]) {
    const r = await w.call("PUT", "/api/settings", { body: { sources: { [c]: { rtl: false } }, form: { src: c, dst: "en" } } });
    assert.equal(r.status, 200, `sources.${c} accepted: ${JSON.stringify(r.data)}`);
    assert.equal(r.data.sources[c].rtl, false);
    assert.equal(r.data.form.src, c);
    const bad = await w.call("PUT", "/api/settings", { body: { form: { src: c, dst: c } } });
    assert.equal(bad.status, 400, `form ${c}->${c} refused`);
    const ok = await w.call("PUT", "/api/settings", { body: { form: { src: c, dst: "en" } } });
    assert.equal(ok.status, 200, `form ${c}->en accepted`);
  }
  // an unknown language is still refused
  const bad = await w.call("PUT", "/api/settings", { body: { sources: { xx: { rtl: false } } } });
  assert.equal(bad.status, 400);
});

// The shipped info (deploy/worker/build_info.py, 2026-12-17): all fifteen languages read and written, 210 directions; the
// six last ones (fr id it pl uk vi) are accepted as a project's From, their Polish / Ukrainian readers are listed.
test("settings: the shipped info reads all fifteen (210 directions), the last six as From too", async () => {
  const all = ["en", "de", "es", "fr", "id", "it", "ja", "ko", "pl", "pt", "ru", "uk", "vi", "zh-hans", "zh-hant"];
  assert.deepEqual(SHIPPED.sources, all);
  assert.equal(SHIPPED.pairs.length, 210);
  assert.ok(all.every((c) => SHIPPED.langs[c].source && SHIPPED.langs[c].source.ocr.at(-1) === "vlm"), "a source profile each");
  assert.deepEqual(SHIPPED.langs.pl.source.ocr, ["paddle-latin", "paddle-en", "vlm"]);
  assert.deepEqual(SHIPPED.langs.uk.source.ocr, ["paddle-cyr", "paddle-ru", "vlm"]);
  assert.equal(SHIPPED.installed.ocr["paddle-latin"] && SHIPPED.installed.ocr["paddle-cyr"], true);
  const w = await makeWorld({ info: { ...INFO, ...SHIPPED, features: INFO.features, limits: INFO.limits, models: INFO.models } });
  const d = (await w.call("GET", "/api/settings")).data;
  assert.deepEqual(Object.keys(d.sources).sort(), [...all].sort(), "settings: a source entry for all fifteen");
  for (const c of ["fr", "id", "it", "pl", "uk", "vi"]) {
    const r = await w.call("PUT", "/api/settings", { body: { sources: { [c]: { rtl: false } }, form: { src: c, dst: "ja" } } });
    assert.equal(r.status, 200, `sources.${c} accepted: ${JSON.stringify(r.data)}`);
    assert.equal(r.data.form.src, c);
    const same = await w.call("PUT", "/api/settings", { body: { form: { src: c, dst: c } } });
    assert.equal(same.status, 400, `form ${c}->${c} refused`);
  }
});
