// SPDX-License-Identifier: AGPL-3.0-only
// Per-user small files in R2 (u/<user>/…): ★ favorites, ✋ orders, settings, and a project's options resolved from them.
// A port of transapp/store.py (Favorites, Orders, Settings, validate) and transapp/jobs.py resolve_options, with the
// language profiles taken from info.json (= transapp.langs.describe(), built at deploy time) so the rules stay in one place.
import { err } from "./http.js";
import { checkWho, checkTranslator, WHO_MODES } from "./price.js";
import { QUOTE_LIMIT_MAX } from "./box.js";

export const MAX_IDS = 5000;
export const KIND = "projects";
export const SIZE_RANGE = [0.6, 1.6];
export const MODEL_KEYS = ["", "default"];

// every refusal of a setting is "bad_setting"; the sentence names the setting and its allowed values (never what was sent)
const bad = (msg, code = "bad_setting", nums) => err(400, code, msg, nums);

export function checkKind(kind) {
  if (kind !== undefined && kind !== null && kind !== KIND) throw bad("unknown list (only projects)", "bad_list_kind");
}

// ---------------------------------------------------------------- ★ favorites
export function favRead(d) {
  const src = (d && d[KIND]) || {};
  const out = {};
  if (src && typeof src === "object" && !Array.isArray(src))
    for (const [i, t] of Object.entries(src)) if (Number.isFinite(+t) && t !== null && t !== "") out[String(i)] = +t;
  return { [KIND]: out };
}

export function favSet(d, id, on, nowS) {
  const itemId = String(id ?? "").trim();
  if (!itemId || itemId.length > 200) throw bad("bad item id", "bad_item_id");
  d = favRead(d);
  if (on) d[KIND][itemId] = nowS;
  else delete d[KIND][itemId];
  return d;
}

export function favReorder(d, ids, nowS) {
  if (!Array.isArray(ids) || ids.length > MAX_IDS) throw bad(`send ids as a list (at most ${MAX_IDS})`, "bad_ids", { max: MAX_IDS });
  d = favRead(d);
  const cur = d[KIND];
  const seen = new Set();
  const order = [];
  for (let i of ids) {
    i = String(i);
    if (i in cur && !seen.has(i)) {
      seen.add(i);
      order.push(i);
    }
  }
  for (const i of Object.keys(cur).sort((a, b) => cur[b] - cur[a])) if (!seen.has(i)) order.push(i);
  return { [KIND]: Object.fromEntries(order.map((i, n) => [i, nowS - n * 0.001])) };
}

// ---------------------------------------------------------------- ✋ orders
export function ordRead(d) {
  const l = (d && d[KIND]) || [];
  return { [KIND]: Array.isArray(l) ? l.filter((i) => typeof i === "string") : [] };
}

export function ordSet(ids) {
  if (!Array.isArray(ids) || ids.length > MAX_IDS) throw bad(`send ids as a list (at most ${MAX_IDS})`, "bad_ids", { max: MAX_IDS });
  const seen = new Set();
  const order = [];
  for (let i of ids) {
    i = String(i).trim();
    if (i && i.length <= 200 && !seen.has(i)) {
      seen.add(i);
      order.push(i);
    }
  }
  return { [KIND]: order };
}

// ---------------------------------------------------------------- settings (CONTRACT §6)
const LANGS = (info) => Object.keys(info.langs || {});
// the languages a project is READ in (a source profile): the new target-only languages have no source (null)
const SRCS = (info) => (info.sources || LANGS(info).filter((c) => info.langs[c].source));
const T = (info, c) => info.langs[c].target;
const S = (info, c) => info.langs[c].source;
const NAME = (info, c) => (info.langs[c] && info.langs[c].name) || c;
const fontKeys = (info, c) => Object.keys(T(info, c).fonts || {});

export function defaultDirection(info, c) {
  const d = T(info, c).directions || ["horizontal"];
  return d.includes("auto") ? "auto" : d[0];
}

export function defaults(info) {
  const targets = {};
  const sources = {};
  for (const c of LANGS(info)) {
    const t = T(info, c);
    targets[c] = { font: t.default_font, size: t.size_factor, direction: defaultDirection(info, c), caps: t.caps, honorifics: "drop" };
  }
  for (const c of SRCS(info)) sources[c] = { rtl: S(info, c).page_rtl, ocr: "" };
  const def = info.default || { src: "ja", dst: "ko" };
  return { targets, sources, form: { src: def.src, dst: def.dst, sfx: false, picture: true, finder: true, art_text: "all", model: "" } };
}

// 🖼 text on the artwork (transapp/art_text.py MODES): translate everything, or speech bubbles and narration only
export const ART_TEXT = ["all", "narration"];
const ART_TEXT_BAD = "all (translate everything) or narration (speech bubbles and narration only)";

const isBool = (v, w) => {
  if (typeof v !== "boolean") throw bad(`${w}: true or false`);
  return v;
};
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const round2 = (x) => Math.round(x * 100) / 100;

function checkTarget(info, code, key, v) {
  const t = T(info, code);
  const w = `targets.${code}.${key}`;
  if (key === "font") {
    if (!fontKeys(info, code).includes(v)) throw bad(`${w}: not a ${NAME(info, code)} font (one of ${fontKeys(info, code).join(", ")})`);
    return v;
  }
  if (key === "size") {
    if (!isNum(v) || v < SIZE_RANGE[0] || v > SIZE_RANGE[1])
      throw bad(`${w}: a number from ${SIZE_RANGE[0]} to ${SIZE_RANGE[1]}`, "bad_setting", { min: SIZE_RANGE[0], max: SIZE_RANGE[1] });
    return round2(v);
  }
  if (key === "direction") {
    if (!(t.directions || []).includes(v)) throw bad(`${w}: one of ${(t.directions || []).join(", ")}`);
    return v;
  }
  if (key === "caps") return isBool(v, w);
  if (key === "honorifics") {
    if (!(info.honorifics || []).includes(v)) throw bad(`${w}: one of ${(info.honorifics || []).join(", ")}`);
    // "drop" is a no-op where the target has no honorifics option: every target's default carries it, so GET -> PUT must
    // work. Only "keep" asks for something such a target cannot do.
    if (t.honorifics === false && v !== "drop") throw bad(`${w}: ${NAME(info, code)} has no honorific suffixes of this kind to keep`);
    return v;
  }
  throw bad("unknown setting");
}

function checkSource(info, code, key, v) {
  const w = `sources.${code}.${key}`;
  if (key === "rtl") return isBool(v, w);
  if (key === "ocr") {
    const o = S(info, code).ocr || [];
    if (v !== "" && !o.includes(v)) throw bad(`${w}: "" or one of ${o.join(", ")}`);
    return v;
  }
  throw bad("unknown setting");
}

function checkForm(info, key, v) {
  const w = `form.${key}`;
  if (key === "src") {
    if (!SRCS(info).includes(v)) throw bad(`${w}: one of ${SRCS(info).join(", ")} (a project is read in these languages)`);
    return v;
  }
  if (key === "dst") {
    if (!LANGS(info).includes(v)) throw bad(`${w}: one of ${LANGS(info).join(", ")}`);
    return v;
  }
  if (key === "sfx" || key === "picture" || key === "finder") return isBool(v, w);
  if (key === "art_text") {
    if (!ART_TEXT.includes(v)) throw bad(`${w}: ${ART_TEXT_BAD}`);
    return v;
  }
  // the translator of new projects (price.js): taken where it is offered, kept as a default otherwise
  if (key === "translator") {
    try {
      return checkTranslator(v);
    } catch (e) {
      throw bad(`${w}: gemma or hy4`);
    }
  }
  if (key === "model") {
    if (!MODEL_KEYS.includes(v)) throw bad(`${w}: one of ${JSON.stringify(MODEL_KEYS)}`);
    return v;
  }
  // who translates new projects (web/who.js whoSetValue sends it with every Settings save where the row is
  // shown): kept as the page's default; a new project's `who` is always the form's own (resolveOptions)
  if (key === "who") {
    if (!WHO_MODES.includes(v)) throw bad(`${w}: one of ${WHO_MODES.join(", ")}`);
    return v;
  }
  // the box rule's limit (box.js "the limit"): a start may go on past its quote without asking, up to this many credits
  // for the boxes (0 = always ask; left out = 0). Kept whatever the switch says; read only where the box rule is on
  if (key === "quote_limit") {
    if (!Number.isSafeInteger(v) || v < 0 || v > QUOTE_LIMIT_MAX) throw bad(`${w}: a whole number from 0 to ${QUOTE_LIMIT_MAX}`);
    return v;
  }
  throw bad("unknown setting");
}

/** The saved limit of settings as settingsGet gives them (0 = always ask). */
export const quoteLimitOf = (settings) => {
  const v = ((settings || {}).form || {}).quote_limit;
  return Number.isSafeInteger(v) && v > 0 && v <= QUOTE_LIMIT_MAX ? v : 0;
};

const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);

export function validateSettings(info, partial) {
  if (!isObj(partial)) throw bad("send the settings as a JSON object");
  const out = {};
  for (const [sec, val] of Object.entries(partial)) {
    if (!["targets", "sources", "form"].includes(sec)) throw bad("unknown setting");
    if (!isObj(val)) throw bad(`${sec}: an object`);
    if (sec === "form") {
      out.form = {};
      for (const [k, v] of Object.entries(val)) out.form[k] = checkForm(info, k, v);
      continue;
    }
    out[sec] = {};
    for (const [code, keys] of Object.entries(val)) {
      const known = sec === "sources" ? SRCS(info) : LANGS(info);
      if (!known.includes(code)) throw bad(`${sec}: unknown language (one of ${known.join(", ")})`);
      if (!isObj(keys)) throw bad(`${sec}.${code}: an object`);
      const chk = sec === "targets" ? checkTarget : checkSource;
      out[sec][code] = {};
      for (const [k, v] of Object.entries(keys)) out[sec][code][k] = chk(info, code, k, v);
    }
  }
  return out;
}

export function merge(base, over) {
  const out = JSON.parse(JSON.stringify(base || {}));
  for (const [k, v] of Object.entries(over || {}))
    out[k] = isObj(v) && isObj(out[k]) ? merge(out[k], v) : v;
  return out;
}

/** What the user changed, checked again key by key (a value no longer valid is dropped, so its default applies). */
export function savedSettings(info, raw) {
  let good = {};
  if (!isObj(raw)) return good;
  for (const [sec, val] of Object.entries(raw)) {
    if (!isObj(val)) continue;
    for (const [code, keys] of Object.entries(val)) {
      try {
        good = merge(good, validateSettings(info, { [sec]: { [code]: keys } }));
      } catch (e) {
        if (isObj(keys))
          for (const [k, v] of Object.entries(keys)) {
            try {
              good = merge(good, validateSettings(info, { [sec]: { [code]: { [k]: v } } }));
            } catch (e2) { /* dropped */ }
          }
      }
    }
  }
  return good;
}

export const settingsGet = (info, raw) => merge(defaults(info), savedSettings(info, raw));

/** PUT: -> {saved (to write), whole (to answer)}. */
export function settingsPut(info, raw, partial) {
  const part = validateSettings(info, partial);
  const saved = merge(savedSettings(info, raw), part);
  const f = saved.form || {};
  const def = info.default || {};
  const src = f.src ?? def.src;
  const dst = f.dst ?? def.dst;
  // the form's From must be a language the app can READ (info.sources: all fifteen since 2026-12-17), its Into any other
  if (!(SRCS(info).includes(src) && LANGS(info).includes(dst) && src !== dst))
    throw bad(`form: a source of ${SRCS(info).join(", ")} and a different target of ${LANGS(info).join(", ")}`);
  return { saved, whole: merge(defaults(info), saved) };
}

// ---------------------------------------------------------------- a project's options (jobs.py resolve_options)
/** `hy4`: the service offers Hy4 (price.js hy4On); only then does the saved default "hy4" apply (else Gemma 4). */
export function resolveOptions(info, settings, options, { hy4 = false } = {}) {
  const o = isObj(options) ? options : {};
  const s = settings || {};
  const form = s.form || {};
  const def = info.default || {};
  const src = o.src || form.src || def.src;
  const dst = o.dst || form.dst || def.dst;
  const langs = LANGS(info), srcs = SRCS(info);
  if (!(srcs.includes(src) && langs.includes(dst) && src !== dst))
    throw bad(`unknown language pair: ${src} -> ${dst} (a source of ${srcs.join(", ")} and a different target of ${langs.join(", ")})`,
      "bad_language_pair");
  const t = T(info, dst);
  const sp = S(info, src);
  const ts = (s.targets || {})[dst] || {};
  const ss = (s.sources || {})[src] || {};
  const dn = NAME(info, dst);
  const fonts = fontKeys(info, dst);
  let font = o.font;
  if (font) {
    if (!fonts.includes(font)) throw bad(`that font is not a ${dn} font (one of ${fonts.join(", ")})`, "bad_font");
  } else font = fonts.includes(ts.font) ? ts.font : t.default_font;
  let direction = o.direction;
  const dirs = t.directions || ["horizontal"];
  if (direction) {
    if (!dirs.includes(direction)) throw bad(`${dn} is lettered ${dirs.join(" / ")} only`, "bad_direction");
  } else direction = dirs.includes(ts.direction) ? ts.direction : defaultDirection(info, dst);
  let size = o.size;
  if (size !== undefined && size !== null && size !== "") {
    size = typeof size === "boolean" ? NaN : Number(size);
    if (!Number.isFinite(size) || size < SIZE_RANGE[0] || size > SIZE_RANGE[1]) throw bad("size: a number from 0.6 to 1.6", "bad_size", { min: SIZE_RANGE[0], max: SIZE_RANGE[1] });
  } else size = ts.size ?? t.size_factor;
  const hons = info.honorifics || ["drop", "keep"];
  let hon = o.honorifics;
  if (hon) {
    if (!hons.includes(hon)) throw bad(`honorifics: one of ${hons.join(", ")}`, "bad_honorifics");
    if (t.honorifics === false && hon !== "drop") throw bad(`honorifics: ${dn} has no honorific suffixes of this kind to keep`, "bad_honorifics");
  } else hon = (hons.includes(ts.honorifics) && t.honorifics !== false) ? ts.honorifics : "drop";
  const engines = sp.ocr || [];
  let ocr = o.ocr || "";
  if (ocr && !engines.includes(ocr)) throw bad(`that OCR engine does not read ${NAME(info, src)} (one of ${engines.join(", ")})`, "bad_ocr");
  if (!ocr) ocr = engines.includes(ss.ocr) ? ss.ocr : "";
  const model = o.model || form.model || "";
  let rtl = o.rtl;
  if (rtl !== undefined && rtl !== null && typeof rtl !== "boolean") throw bad("rtl: true (pages read right to left) or false", "bad_rtl");
  if (rtl === undefined || rtl === null) rtl = typeof ss.rtl === "boolean" ? ss.rtl : sp.page_rtl;
  // strip (one scroll strip): only when the user said so; left out = the pipeline decides from the pictures' shape
  const strip = o.strip;
  if (strip !== undefined && strip !== null && typeof strip !== "boolean")
    throw bad("strip: true (one long strip), false (separate pages) or left out (decided from the pictures)", "bad_strip");
  // who translates (price.js): this app (left out), the user's own AI agent, the user by hand, or chosen per page
  const who = checkWho(o.who);
  // which model translates this app's pages (price.js): Gemma 4 (left out) or Hy4 — what the page sent, else
  // the saved default where Hy4 is offered (a request for Hy4 where it is not: projects.js refuses translator_off)
  const tr = checkTranslator(o.translator !== undefined && o.translator !== null && o.translator !== "" ? o.translator
    : hy4 ? form.translator : undefined);
  // 🖼 text on the artwork (jobs.py resolve_options): given = checked, left out or null = the saved default, then "all"
  let artText = o.art_text;
  if (artText !== undefined && artText !== null) {
    if (!ART_TEXT.includes(artText)) throw bad(`art_text: ${ART_TEXT_BAD}`, "bad_art_text");
  } else artText = ART_TEXT.includes(form.art_text) ? form.art_text : "all";
  // first: the project takes only the first N pages of its files (jobs.py resolve_options); first_out: the pages of files
  // that were not sent, counted for the project's own line only. Neither is in a project without them
  const { first, first_out: out } = o;
  if (first !== undefined && !(Number.isSafeInteger(first) && first >= 1 && first <= 5000))
    throw bad("first: a whole number of pages from 1", "bad_options");
  if (out !== undefined && !(first !== undefined && Number.isSafeInteger(out) && out >= 0 && out <= 99999))
    throw bad("first_out: a whole number of pages, with first only", "bad_options");
  return {
    src, dst, rtl, ...(typeof strip === "boolean" ? { strip } : {}), font, direction, size: round2(Number(size)),
    caps: "caps" in o ? !!o.caps : !!(ts.caps ?? t.caps), honorifics: hon,
    sfx: "sfx" in o ? !!o.sfx : !!(form.sfx ?? false),
    picture: "picture" in o ? o.picture !== false : (form.picture ?? true) !== false,
    // 🔍 the text finder (transapp/worker/finder.py): on unless the person turned it off, as in the local app
    finder: "finder" in o && o.finder !== null ? o.finder !== false : (form.finder ?? true) !== false,
    art_text: artText,
    model: MODEL_KEYS.includes(model) ? model : "", ocr, ...(who !== "app" ? { who } : {}),
    ...(tr === "hy4" ? { translator: tr } : {}), ...(first ? { first, ...(out ? { first_out: out } : {}) } : {}),
  };
}
