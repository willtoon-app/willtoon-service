// SPDX-License-Identifier: AGPL-3.0-only
// Willtoon cloud: the account key in the page (deploy/PRIVACY_DESIGN.md §2 and §5 "Page"; formats docs/CRYPTO_FORMAT.md;
// the library web/crypto.js = WTCrypto, used as it is). The first run (the recovery code shown once, an optional
// passphrase), unlock on a new device (passphrase or recovery code), "start over with a new key", the 🔑 part of
// ⚙ Settings, and the helpers the projects use: project keys, sealed titles, sealed tasks.
// The account key is a non-extractable CryptoKey: in IndexedDB per user (WTCrypto) and in KEYS.ak while the account is on
// the page; project keys live in memory only. No key, recovery code or passphrase ever goes into localStorage, an address,
// a log line or a message. Loaded after cloud.js; on a local server nothing here runs.
"use strict";
// ak / id: the account key of the signed-in user (null until unlocked); acct: what GET /api/account says {id, box};
// cks: job -> {ck, wrapped}; titles: "job|title_enc" -> {title} | {locked}; made: the new key while its code is shown
// revs: job -> the highest detail rev opened in this browser (loadRevs; null until read); pins: web/pipeline_keys.json
// files: the addresses of the saved key file (kSaveFile)
const KEYS = { ak: null, id: "", user: "", acct: null, cks: new Map(), titles: new Map(), made: null, mode: "", done: null, busy: false,
  revs: null, pins: null, files: [] };
// whoever gets the key box (storage, a break-in at the sign-in service, the user's e-mail) can try passphrases on
// it offline, as fast as PBKDF2 allows: at least 12 characters, and the page's own "weak" verdict is refused
const KEY_PASS_MIN = 12;

// everything of the account's keys leaves the page's memory (cloud.js cloudWipe: sign-out, another account)
function keysWipe() {
  KEYS.ak = null; KEYS.id = ""; KEYS.user = ""; KEYS.acct = null; KEYS.made = null; KEYS.mode = ""; KEYS.del = null; KEYS.revs = null;
  KEYS.cks.clear(); KEYS.titles.clear();
  if ($("#sk-del")) $("#sk-del").hidden = true;
  ["#k-code", "#sk-id", "#sk-box", "#sk-del-body"].forEach((s) => { const el = $(s); if (el) el.textContent = ""; });
  ["#k-pass1", "#k-pass2", "#k-upass", "#k-ucode", "#sk-code", "#sk-pass1", "#sk-pass2"].forEach((s) => { const el = $(s); if (el) el.value = ""; });
  KEYS.files.splice(0).forEach((u) => URL.revokeObjectURL(u));   // (the saved key file)
  const d = KEYS.done; KEYS.done = null;
  if (d) { keysHide(); d(false); }
}
window.keysWipe = keysWipe;

// a crypto failure in the page's words (CryptError.code), never a raw code alone
function cryptText(e) {
  const c = e?.code;
  if (e?.task && c === "too_large") return t("code.envelope_too_large");   // (keySeal: a change with too much in it, no project to split)
  if (e instanceof WTCrypto.CryptError) return tHas("crypt." + c) ? t("crypt." + c) : t("crypt.other", { code: c });
  return e?.message || String(e);
}
const cryptErr = (code) => new WTCrypto.CryptError(code);

// ---------------------------------------------------------------- the gate after sign-in: -> true once the key is here
async function keysEnsure() {
  const user = cloudUser(), epoch = CLOUD.epoch;
  if (KEYS.ak && KEYS.user === user) return true;
  if (KEYS.done) return new Promise((ok) => { const d = KEYS.done; KEYS.done = (v) => { d(v); ok(v); }; });   // already asked
  KEYS.user = user;
  let a;
  for (;;) {
    try { a = await api("/api/account"); break; }
    catch (e) {
      if (e.stale || CLOUD.epoch !== epoch) return false;
      // the service did not answer: said, and asked again after a pause (nothing of the page shows without the key)
      document.body.classList.add("key-wait"); toast(e.message, true, 5000); await new Promise((r) => setTimeout(r, 5000));
      if (CLOUD.epoch !== epoch) return false;
    }
  }
  CLOUD.acct = a; KEYS.acct = { id: a.key?.id || null, box: !!a.key?.box, code: !!a.key?.code };
  let local = null, noStore = false;
  try { local = await WTCrypto.loadAccountKey({ user }); } catch (e) { noStore = true; }
  if (CLOUD.epoch !== epoch) return false;
  if (KEYS.acct.id && local && local.id === KEYS.acct.id) { KEYS.ak = local.ak; KEYS.id = local.id; keysHide(); return true; }
  return new Promise((done) => {
    KEYS.done = done;
    if (KEYS.acct.id) keysShow("unlock", { other: !!local, noStore });
    else keysNew("new", noStore);
  });
}
window.keysEnsure = keysEnsure;
function keysShow(mode, o = {}) {
  KEYS.mode = mode;
  $("#signin").hidden = true;
  document.body.classList.add("key-wait");
  $("#keys").hidden = false;
  $("#k-new").hidden = mode === "unlock"; $("#k-unlock").hidden = mode !== "unlock";
  if (mode === "unlock") {
    $("#k-pass-part").hidden = !KEYS.acct?.box; $("#k-code-part").open = false;
    KEYS.why = o.other ? "key.unlockOther" : "key.unlockIntro";
    $("#k-unlock-why").textContent = t(KEYS.why);
    kMsg("unlock", o.msg || (o.exists ? () => t("key.exists") : o.noStore ? () => t("crypt.no_storage") : ""), !!(o.msg || o.noStore));
    keyFocus(KEYS.acct?.box ? "#k-upass" : "#k-ufile-btn");
  } else {
    kNewWords(); kMsg("new", o.noStore ? () => t("crypt.no_storage") : "", !!o.noStore);
  }
}
// the first page's title and sentence; after "start over" its own
function kNewWords() {
  const again = KEYS.mode === "reset";
  $("#k-new-h2").textContent = t(again ? "key.resetH2" : "key.newH2"); $("#k-new-why").textContent = t(again ? "key.resetIntro" : "key.newIntro");
}
// (not while the release window lies over the step: it has the keyboard, cloud.js aboutAt)
const keyFocus = (s) => { setTimeout(() => { if ($("#about").hidden) $(s).focus(); }, 0); };
function keysHide() { $("#keys").hidden = true; document.body.classList.remove("key-wait"); }
function keysFinish(ak, id) {
  KEYS.ak = ak; KEYS.id = id; KEYS.made = null;
  $("#k-code").textContent = ""; ["#k-pass1", "#k-pass2", "#k-upass", "#k-ucode"].forEach((s) => { $(s).value = ""; });
  $("#k-saved").checked = false; $("#k-strength").textContent = "";
  keysHide();
  // the focus goes to the page's first step (the drop area), not back to the top of the document
  setTimeout(() => { const dz = $("#mg-drop"); if (dz && (!document.activeElement || document.activeElement === document.body)) dz.focus(); }, 0);
  const d = KEYS.done; KEYS.done = null; d?.(true);
}
// text: a recipe (web/i18n.js tSay: a new page language words it again), or a sentence that stays as it came
function kMsg(which, text, err = false) {
  const m = $(which === "new" ? "#k-new-msg" : which === "set" ? "#sk-msg" : "#k-unlock-msg");
  m.hidden = !tSay(m, text || ""); m.classList.toggle("err", !!err);
  if (which === "unlock" && !m.hidden) m.scrollIntoView({ block: "nearest" });   // (it stands under the first button, the code below it)
}

// ---------------------------------------------------------------- first run (and "start over"): the recovery code, once
async function keysNew(mode, noStore = false) {
  try { KEYS.made = await WTCrypto.makeAccountKey(); }
  catch (e) { keysShow(mode, { noStore }); kMsg("new", () => cryptText(e), true); return; }
  $("#k-code").textContent = KEYS.made.code;
  kSavedSet(""); $("#k-more").open = false; $("#k-pass1").value = ""; $("#k-pass2").value = ""; $("#k-strength").textContent = "";
  keysShow(mode, { noStore });
  keyFocus("#k-save");
}
// Guessers try these first: the most common passwords and words in them, the app's own name, keyboard and counting runs.
const KEY_COMMON = ["password", "passwort", "passw0rd", "passphrase", "qwerty", "qwertz", "azerty", "iloveyou", "letmein",
  "welcome", "admin", "monkey", "dragon", "sunshine", "princess", "football", "baseball", "master", "superman", "batman",
  "trustno", "shadow", "michael", "secret", "hello", "login", "changeme", "freedom", "whatever", "starwars", "pokemon", "naruto",
  "willtoon", "webtoon", "manga", "manhwa", "comic", "love", "god", "abc", "qazwsx", "1q2w3e4r", "zaq1", "asdf", "zxcv"];
const KEY_RUNS = ["qwertyuiop", "asdfghjkl", "zxcvbnm", "1234567890", "abcdefghijklmnopqrstuvwxyz", "1qaz2wsx3edc4rfv", "zaq12wsx"];
// p in lower case without common words, keyboard / counting runs of 4 or more (either way) and digits: what is left to guess
function kRest(p) {
  let s = p.toLowerCase();
  KEY_COMMON.forEach((w) => { s = s.split(w).join(" "); });
  const runs = KEY_RUNS.flatMap((r) => [r, [...r].reverse().join("")]);
  for (let i = 0; i < s.length; i++) {
    let j = i + 1;
    while (j < s.length && runs.some((r) => r.includes(s.slice(i, j + 1)))) j++;
    if (j - i >= 4) { s = s.slice(0, i) + " " + s.slice(j); }
  }
  return s.replace(/[\s\d]+/g, "");
}
// A rough strength verdict -> short | weak | fair | strong. Weak: few different characters ("abababababab"), what is mostly
// common words, keyboard runs and digits ("Password1234", "qwerty123456"), or letters followed by digits or signs only
// ("willtoon2026", "Password123!"). Strong only from 16 characters or several words; the rest is fair when it mixes kinds
// of characters (any script counts as letters) or has two words.
function kLevel(p) {
  const chars = [...p], n = chars.length, kinds = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(p)).length;
  if (n < KEY_PASS_MIN) return "short";
  if (new Set(chars).size < 6) return "weak";
  if (/^\p{L}+[^\p{L}\s]+$/u.test(p) || [...kRest(p)].length < 5) return "weak";
  const words = p.trim().split(/[\s\-_.,·・、]+/u).filter((w) => [...w].length >= 2).length;
  if (n >= 16 || words >= 3) return "strong";
  return kinds >= 2 || words >= 2 ? "fair" : "weak";
}
const kStrength = (p) => (p ? t("key.str_" + kLevel(p), { n: KEY_PASS_MIN }) : "");
// the two passphrase boxes -> the passphrase, "" for none, or null (said why)
function kPassOf(which, a, b) {
  const p1 = $(a).value, p2 = $(b).value;
  if (!p1 && !p2) return "";
  if ([...p1].length < KEY_PASS_MIN) { kMsg(which, () => t("key.passShort", { n: KEY_PASS_MIN }), true); $(a).focus(); return null; }
  if (kLevel(p1) === "weak") { kMsg(which, () => t("key.passWeak"), true); $(a).focus(); return null; }
  if (p1 !== p2) { kMsg(which, () => t("key.passDiffer"), true); $(b).focus(); return null; }
  return p1;
}
// The first page still stands in this tab, and another tab of the browser has made the account's key meanwhile: this tab goes
// on with that key. Asked when the person comes back to the tab, so that no second key file is saved here, one that opens nothing
async function kNewHere() {
  const user = KEYS.user, m = KEYS.made; if (KEYS.mode !== "new" || !m || KEYS.busy || $("#keys").hidden) return;
  try {
    const own = await WTCrypto.loadAccountKey({ user }); if (!own) return;
    const a = await api("/api/account");
    if (a.key?.id !== own.id || KEYS.user !== user || KEYS.made !== m || KEYS.busy) return;
    KEYS.acct = { id: own.id, box: !!a.key.box, code: !!a.key.code }; keysFinish(own.ak, own.id);
  } catch (e) { /* the page stays as it is; Continue finds it out */ }
}
async function kNewGo() {
  const m = KEYS.made; if (!m || KEYS.busy) return;
  if (!$("#k-saved").checked) { kMsg("new", () => t("key.needTick"), true); $("#k-save").focus(); return; }
  if ($("#k-pass1").value || $("#k-pass2").value) $("#k-more").open = true;
  const pass = kPassOf("new", "#k-pass1", "#k-pass2"); if (pass === null) return;
  const user = KEYS.user, btn = $("#k-new-go");
  KEYS.busy = true; btn.disabled = true; kMsg("new", () => t("key.working"));
  try {
    // the account learns the key's id (a reset deletes every project and the key box first), then the optional box
    if (KEYS.mode === "reset") await postJSON("/api/key/reset", { id: m.id }); else await putJSON("/api/key", { id: m.id });
    if (pass) await putJSON("/api/keybox", await WTCrypto.sealKeyBox(m.code, pass, { user }));
    KEYS.acct = { id: m.id, box: !!pass, code: true };
    let kept = true;
    try { await WTCrypto.saveAccountKey(m.ak, { user }); } catch (e) { kept = false; toast(tLater(t, "crypt.no_storage"), true, 9000); }
    keysFinish(m.ak, m.id);   // (the recovery code leaves the page's memory here)
    if (kept) toast(tLater(t, "key.ready"), false, 5000);   // (never beside "This browser keeps no keys")
  } catch (e) {
    if (e.stale) return;
    if (e.body?.code === "account_key_exists") {   // another device, or another tab, made the account's key meanwhile
      KEYS.made = null; $("#k-code").textContent = "";
      let own = null;
      try { const a = await api("/api/account"); KEYS.acct = { id: a.key?.id || null, box: !!a.key?.box, code: !!a.key?.code }; own = await WTCrypto.loadAccountKey({ user }); } catch (err) { /* shown below */ }
      if (KEYS.user !== user) return;
      if (own && own.id === KEYS.acct.id) { keysFinish(own.ak, own.id); return; }   // (a tab of this browser: the key is here)
      keysShow("unlock", { exists: true }); return;
    }
    kMsg("new", e instanceof WTCrypto.CryptError ? () => cryptText(e) : e.message, true);
  } finally { KEYS.busy = false; btn.disabled = false; }
}
// the key was saved (how: the sentence's name) or not yet (""): only then the way on shows. The keyboard goes to Continue,
// which has the sentence as its description: a screen reader says both
function kSavedSet(how) {
  KEYS.how = how; $("#k-saved").checked = !!how;
  $("#k-done").hidden = !how; $("#k-done").textContent = how ? t(how) : "";
  $("#k-new-go").hidden = !how;
  $("#k-save").classList.toggle("primary", !how); $("#k-save").classList.toggle("ghost", !!how);
  if (how) { kMsg("new", ""); $("#k-new-go").focus(); }
}
function kCopy() {
  const code = KEYS.made?.code; if (!code) return;
  // (a refused copy saved nothing: the code is shown and selected, and counts once it was copied by hand: keysWire)
  Promise.resolve().then(() => navigator.clipboard.writeText(code)).then(() => kSavedSet("key.copied"), () => {
    $("#k-more").open = true; kMsg("new", () => t("key.pressCopy"));
    const r = document.createRange(); r.selectNodeContents($("#k-code")); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  });
}
function kSaveFile() {
  const m = KEYS.made; if (!m) return;
  const a = document.createElement("a"), url = URL.createObjectURL(new Blob([t("key.fileText", { code: m.code, id: m.id }).replace(/\n/g, "\r\n") + "\r\n"], { type: "text/plain" }));
  a.href = url; a.download = `willtoon-recovery-code-${m.id}.txt`;
  document.body.appendChild(a); a.click(); a.remove();
  KEYS.files.push(url);   // (kept until the page is left or the account signs out: Safari on a phone asks first and reads the file after the answer)
  kSavedSet("key.savedMsg");
}

// ---------------------------------------------------------------- a new browser: the key file, a passphrase or the typed code
async function kKeep(r) {   // the opened key: kept in this browser (if it can keep keys), then the page goes on
  try { await WTCrypto.saveAccountKey(r.ak, { user: KEYS.user }); } catch (e) { toast(tLater(t, "crypt.no_storage"), true, 9000); }
  keysFinish(r.ak, r.id);
  toast(tLater(t, "key.unlocked"), false, 4000);
}
async function kUnlockPass() {
  const pass = $("#k-upass").value; if (!pass) { $("#k-upass").focus(); return; }
  if (KEYS.busy) return;
  KEYS.busy = true; $("#k-upass-go").disabled = true; kMsg("unlock", () => t("key.working"));
  try {
    let box;
    try { box = await api("/api/keybox"); }
    catch (e) { if (e.stale) return; kMsg("unlock", e.status === 404 ? () => t("key.noBox") : e.message, true); return; }
    let r;
    try { r = await WTCrypto.openKeyBox(box, pass, { user: KEYS.user }); }
    catch (e) { const k = e.code === "auth" ? "key.badPass" : "key.boxBad"; kMsg("unlock", () => t(k), true); $("#k-upass").select(); return; }
    if (r.id !== KEYS.acct?.id) { kMsg("unlock", () => t("key.boxBad"), true); return; }
    await kKeep(r);
  } finally { KEYS.busy = false; $("#k-upass-go").disabled = false; }
}
// why a typed code does not read, letter-exact (CRYPTO_FORMAT §4 reading: case, spaces, dashes, O/I/L forgiven)
function kCodeWhy(text) {
  const s = String(text || "").normalize("NFKC").toUpperCase().replace(/[\s\-‐-―ー]+/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  if (s.length !== 60) return t("key.codeLen", { n: s.length });
  if (/[^0-9A-HJKMNP-TV-Z]/.test(s)) return t("key.codeChar");
  if (!s.startsWith("W1")) return t("key.codeNot");
  return t("key.codeSlip");
}
// a code checked against the account: -> {ak, id} or null (said why in `which`'s message line; `file`: it came in a file)
async function kReadCode(text, which, file = false) {
  let r;
  try { r = await WTCrypto.readRecoveryCode(text); } catch (e) { kMsg(which, e.code === "bad_code" ? () => (file ? t("key.noFile") : kCodeWhy(text)) : () => cryptText(e), true); return null; }
  if (r.id !== (which === "set" ? KEYS.id : KEYS.acct?.id)) { kMsg(which, () => t(file ? "key.fileOther" : "key.codeOther"), true); return null; }
  return r;
}
async function kUnlockCode() {
  const text = $("#k-ucode").value; if (!text.trim()) { $("#k-ucode").focus(); return; }
  if (KEYS.busy) return;
  KEYS.busy = true;
  try { const r = await kReadCode(text, "unlock"); if (r) await kKeep(r); else $("#k-ucode").focus(); }
  finally { KEYS.busy = false; }
}
// the saved file: the first thing in it shaped like a code (the rest of the file is our own explanation)
async function kCodeFile(f) {
  if (!f) return;
  let s = ""; try { s = await f.text(); } catch (e) { s = ""; }
  const m = s.match(/W1[0-9A-Za-z]{2}(?:[-\s]?[0-9A-Za-z]{4}){14}/);
  if (!m) { kMsg("unlock", () => t("key.noFile"), true); return; }
  if (KEYS.busy) return;
  KEYS.busy = true;
  try { const r = await kReadCode(m[0], "unlock", true); if (r) await kKeep(r); }
  finally { KEYS.busy = false; }
}
// "start over with a new key": far from the main path, asked twice, and nothing is deleted before the new code was saved
async function kReset() {
  if (!confirm(t("key.reset1")) || !confirm(t("key.reset2"))) return;
  $("#k-reset-part").open = false;
  await keysNew("reset");
}

// ---------------------------------------------------------------- ⚙ Settings: 🔑 your key
function keysSetRender() {
  const box = $("#set-key"); if (!box) return;
  box.hidden = !inCloud() || !KEYS.ak;
  if (box.hidden) return;
  $("#sk-id").textContent = t("key.setId", { id: KEYS.id });
  $("#sk-box").textContent = t(KEYS.acct?.box ? "key.setBox" : "key.setNoBox");
  $("#sk-pass-del").hidden = !KEYS.acct?.box;
  $("#sk-pass-save").textContent = t(KEYS.acct?.box ? "key.setPassChange" : "key.setPassSave");
  // an account whose key was made without a recovery code (release 118's page): forgotten here, it could be gone for good
  $("#sk-forget").hidden = !KEYS.acct?.code;
}
window.keysSetRender = keysSetRender;
async function kSetPass() {
  if (KEYS.busy) return;
  const code = $("#sk-code").value;
  if (!code.trim()) { kMsg("set", () => t("key.setNeedCode"), true); $("#sk-code").focus(); return; }
  const r = await kReadCode(code, "set"); if (!r) return;
  const pass = kPassOf("set", "#sk-pass1", "#sk-pass2"); if (pass === null) return;
  if (!pass) { kMsg("set", () => t("key.passShort", { n: KEY_PASS_MIN }), true); $("#sk-pass1").focus(); return; }
  KEYS.busy = true; kMsg("set", () => t("key.working"));
  try {
    await putJSON("/api/keybox", await WTCrypto.sealKeyBox(code, pass, { user: KEYS.user }));
    KEYS.acct = { ...(KEYS.acct || {}), box: true };
    ["#sk-code", "#sk-pass1", "#sk-pass2"].forEach((s) => { $(s).value = ""; }); $("#sk-strength").textContent = "";
    kMsg("set", ""); keysSetRender(); toast(tLater(t, "key.passSaved"));
  } catch (e) { if (!e.stale) kMsg("set", e instanceof WTCrypto.CryptError ? () => cryptText(e) : e.message, true); }
  finally { KEYS.busy = false; }
}
async function kDelPass() {
  if (!confirm(t("key.setPassDel1"))) return;
  try { await api("/api/keybox", { method: "DELETE" }); KEYS.acct = { ...(KEYS.acct || {}), box: false }; keysSetRender(); toast(tLater(t, "key.passRemoved")); }
  catch (e) { if (!e.stale) kMsg("set", e.message, true); }
}
async function kForget() {
  if (!confirm(t("key.forget1")) || !cloudLeaveOk()) return;
  try { await WTCrypto.forgetAccountKey({ user: KEYS.user }); } catch (e) { /* nothing kept here */ }
  try { await window.agentForget?.(); } catch (e) { /* (agent.js) no agent links kept */ }
  location.reload();   // a clean page that asks for the key again
}
// 🗑 first asks the Worker what a deletion would do (?dry=1 changes nothing) and shows it in the 🔑 box: what goes at
// once, what the law keeps and how long (web/legal/privacy.html §6), the unused bought pages per purchase with what each
// gives back (refund.html items 3 and 5), the free credits (deleted, never refunded), the credit-history download; a
// running project makes the deletion wait. With refundable bought pages: "refund and delete" or "delete without refund"
// (the same amounts stay claimable with the order number: until 120 days after the purchase, a Korean one until its
// credits expire, 5 years after it); else one delete button. Bought pages past 120 days (not Korean) are forfeited by a
// deletion: a red warning line
// (del.forfeit). Then the two questions.
async function kDelAsk() {
  if (KEYS.busy) return;
  KEYS.busy = true;
  try { KEYS.del = await postJSON("/api/account/delete?dry=1", {}); }
  catch (e) { if (!e.stale) kMsg("set", e.message, true); return; }
  finally { KEYS.busy = false; }
  kMsg("set", "");
  kDelRender();
  $("#sk-del").hidden = false;
  $("#sk-del").scrollIntoView({ block: "nearest" });
  $("#sk-del-keep").focus();
  kDelWatch();
}
// while a project runs the deletion has to wait: asked again until it has ended (cloud.js busyWatch); asked anew = a new watch
function kDelWatch() {
  const me = KEYS.delWatch = {};
  window.busyWatch(() => KEYS.delWatch === me && !!KEYS.del?.busy, async () => {
    const had = KEYS.del; if (KEYS.busy) return;
    let d; try { d = await postJSON("/api/account/delete?dry=1", {}); } catch (e) { return; }
    if (KEYS.del === had && !d.busy) { KEYS.del = d; kMsg("set", ""); kDelRender(); }
  });
}
const REFUNDS_MARK = "\u0001refunds\u0001";
// the dry call's purchases that give money back (not the ones Japan's law holds back, nor the ones past 120 days)
const kDelRefundable = (d) => Number(d?.paid_credits || 0) > 0 && (d.lots || []).some((l) => l && !window.LOT_NO_MONEY.includes(l.code));
function kDelRender() {
  const d = KEYS.del; if (!d) return;
  const n = (v) => Number(v || 0).toLocaleString(uiLang());
  const w = (code) => (d.warnings || []).find((x) => x && x.code === code);
  const kept = w("records_kept"), lots = Array.isArray(d.lots) ? d.lots : [], two = kDelRefundable(d);
  const R = window.REFUND_DEFAULTS, rdays = n(d.refund_days ?? R.refund_days);
  // purchases not made in Korea and more than 120 days old: deleting forfeits them (the Worker's warning, else the list)
  const gone = Number(w("paid_credits_forfeited")?.credits ?? lots.filter((l) => l && l.code === "past_12_months").reduce((s, l) => s + Number(l.unused || 0), 0));
  // each part: plain text lines, or the list of purchases (html built from escaped parts)
  const parts = [{ s: t("del.now") },
    { s: kept ? t("del.kept", { purchases: n(kept.purchases), projects: n(kept.projects), years: n(kept.years || d.keep_years) })
      : t("del.keptNone", { years: n(d.keep_years) }) }];
  if (Number(d.paid_credits || 0) > 0) {
    parts.push({ s: tCount(two ? "del.paid" : "del.paidNone", { n: n(d.paid_credits) }, { n: d.paid_credits }) });
    if (lots.length) parts.push({ html: `<ul class="lots">${lots.map((l) => lotHtml(l)).join("")}</ul>` });
    lotNotes(lots, d.totals || lotsTotals(lots), false).forEach((s) => parts.push({ s, cls: "del-total" }));
    if (gone > 0) parts.push({ s: tCount("del.forfeit", { n: n(gone), rdays }, { n: gone }), cls: "err del-forfeit" });
    if (two) {
      parts.push({ s: t("del.refundMeans", { days: n(d.payout_business_days ?? 3) }) });
      parts.push({ s: t("del.noRefundMeans", { rdays, years: n(d.kr_refund_years ?? d.claim_years ?? R.kr_refund_years), refunds: REFUNDS_MARK }) });
    }
  } else parts.push({ s: t("del.noCredits") });
  const freeCr = Number(d.free_credits ?? w("free_credits_deleted")?.credits ?? 0);
  parts.push({ s: freeCr > 0 ? tCount("del.freeN", { n: n(freeCr) }, { n: freeCr }) : t("del.free") });
  parts.push({ s: t("del.hist") });
  if (d.busy) parts.push({ s: t("del.busy"), cls: "err" });
  // the refunds page a line names is a link (the rest of every line is text)
  const link = `<a href="legal/refund.html" target="_blank" rel="noopener">${esc(t("del.refundsLink"))}</a>`;
  $("#sk-del-body").innerHTML = parts.map((p) => (p.html ? p.html
    : `<div class="acct-line${p.cls ? " " + p.cls : ""}">${esc(p.s).split(REFUNDS_MARK).join(link)}</div>`)).join("");
  $("#sk-del-one").hidden = two; $("#sk-del-two").hidden = !two;
  ["#sk-del-go", "#sk-del-refund", "#sk-del-norefund"].forEach((s) => { $(s).disabled = !!d.busy; });
}
// refund: true = the unused bought pages are refunded now; false = they stay claimable (one button: nothing to refund)
async function kDelAccount(refund = false) {
  if (!KEYS.del || KEYS.del.busy) return;
  if (!confirm(t("key.delAcct1")) || !confirm(t("key.delAcct2"))) return;
  const user = KEYS.user;
  try { await postJSON("/api/account/delete", { refund: !!refund }); }
  catch (e) {
    if (e.stale) return;
    if (e.body?.code === "account_busy") { KEYS.del = { ...KEYS.del, busy: true }; kDelRender(); kDelWatch(); }
    kMsg("set", e.message, true); return;
  }
  try { await WTCrypto.forgetAccountKey({ user }); } catch (e) { /* nothing kept here */ }
  try { await window.agentForget?.(); } catch (e) { /* (agent.js) no agent links kept */ }
  // the ids this browser kept for the account: its "download offered" marks (cloud.js) and its agent's last-seen times
  // (agent_presence.js); display choices stay (Privacy Policy §8)
  try { window.cloudKeepForget?.(user); } catch (e) { /* cloud.js not loaded */ }
  try { window.AgentPresence?.wipe(); } catch (e) { /* agent_presence.js not loaded */ }
  sessClear();
  if (typeof MG !== "undefined") { MG.dirty.clear(); CLOUD.upLeft = true; }   // (the account is gone: nothing to ask about)
  try { sessionStorage.setItem("transapp_deleted", "1"); } catch (e) { /* storage blocked: no word after the reload */ }
  location.reload();
}

// ---------------------------------------------------------------- what the projects use (cloud.js, projects.js)
// the project key from its wrapped form (GET /api/projects/{id} key) -> {ck, wrapped}; CryptError wrong_key / auth
async function keyCk(job, wrapped) {
  const c = KEYS.cks.get(job); if (c) return c;
  if (!KEYS.ak) throw cryptErr("bad_args");
  if (!wrapped) throw cryptErr("bad_format");
  const ck = await WTCrypto.openProjectKey(KEYS.ak, wrapped, { user: KEYS.user, job });
  const r = { ck, wrapped }; KEYS.cks.set(job, r);
  return r;
}
// a sealed title -> {title} or {locked: true} (never an error: the list shows the lock icon and "Locked · <id>")
async function keyTitle(job, enc) {
  if (!enc) return { title: "" };
  const k = job + "|" + enc;
  if (KEYS.titles.has(k)) return KEYS.titles.get(k);
  let r;
  try { r = KEYS.ak ? { title: await WTCrypto.decryptText(KEYS.ak, enc, { user: KEYS.user, ctx: "title:" + job }) } : { locked: true }; }
  catch (e) { r = { locked: true }; }
  if (KEYS.ak) KEYS.titles.set(k, r);
  return r;
}
const keySealTitle = (job, title) => WTCrypto.encryptText(KEYS.ak, title, { user: KEYS.user, ctx: "title:" + job });
// 🈯 the page language a project goes on with after the question on it (web/lang_ask.js), sealed on its row as its title is
// (CRYPTO_FORMAT §7), so that the list, which opens no detail, names it in every browser of the account. Every code is
// filled up to one length: the service sees neither the language nor which of the two answers it was
const keySealSrc = (job, code) => WTCrypto.encryptText(KEYS.ak, String(code).padEnd(12), { user: KEYS.user, ctx: "src:" + job });
async function keySrc(job, enc) {
  if (!enc || !KEYS.ak) return "";
  let code = "";
  try { code = (await WTCrypto.decryptText(KEYS.ak, enc, { user: KEYS.user, ctx: "src:" + job })).trim(); } catch (e) { return ""; }
  return Object.keys(APP.info?.langs || {}).includes(code) ? code : "";
}
// the GPU job's public keys pinned in this page's own release (web/pipeline_keys.json, served from this site and
// listed in release.json like the scripts), read once per page load. GET /api/info only names which of them is current.
async function keyPins() {
  if (KEYS.pins) return KEYS.pins;
  let r;
  try { r = await fetch("/static/pipeline_keys.json", { cache: "no-cache", credentials: "omit" }); }
  catch (e) { throw new Error(t("toast.netFail")); }
  if (!r.ok) throw new Error(t("cloud.fileFail", { status: r.status }));
  let doc; try { doc = await r.json(); } catch (e) { throw cryptErr("bad_format"); }
  KEYS.pins = doc;
  return doc;
}
// the pinned key the service names as current -> {kid, pub}; a key this page does not pin: CryptError unpinned_key ("this
// page is older than the service: reload"), and nothing is sealed or sent
async function keyPipe() {
  const cur = APP.info?.features?.crypto?.pipeline;
  if (!cur) { const e = new Error(t("code.crypto_not_set_up")); e.body = { code: "crypto_not_set_up" }; throw e; }
  return WTCrypto.pinnedKey(await keyPins(), cur);
}
// for the release window (cloud.js aboutRender): the id of the pinned key tasks are sealed to now, "" when none is (never an error)
const keyPinNow = () => keyPipe().then((k) => k.kid, () => "");
// a task's envelope (start, continue, edit, redo) with the server's clock (GET /api/time), only ever to a pinned key
async function keySeal(job, wrapped, action, fields = {}) {
  const pk = await keyPipe();
  const { now } = await api("/api/time");
  try { return await WTCrypto.sealTask(pk, { ak: KEYS.ak, wrapped, user: KEYS.user, job, action, fields, time: Math.floor(Number(now)) }); }
  catch (e) { if (e?.code === "too_large") e.task = true; throw e; }
}
// a sealed detail whose rev is lower than the highest this browser opened for the project is an older version
// served again: CryptError stale (the page keeps what it showed and asks again at the next poll). A higher one is kept
// (numbers only, in IndexedDB beside the key; wiped with it). A detail without rev counts as 0.
async function keyRevs() {
  const user = KEYS.user;
  if (!KEYS.revs) { let r = {}; try { r = await WTCrypto.loadRevs({ user }); } catch (e) { r = {}; } if (KEYS.user !== user) throw cryptErr("bad_args"); KEYS.revs = r; }
  return user;
}
async function keyRevCheck(job, rev) {
  const user = await keyRevs();
  const have = Number(KEYS.revs[job] || 0), got = Number.isSafeInteger(rev) && rev >= 0 ? rev : 0;
  if (got < have) throw cryptErr("stale");
  if (got > have) {
    KEYS.revs[job] = got;
    try { await WTCrypto.saveRevs(KEYS.revs, { user }); } catch (e) { /* a browser that keeps nothing: this visit only */ }
  }
}

// ---------------------------------------------------------------- wiring (once, from cloud.js cloudWire)
function keysWire() {
  $("#k-new-go").onclick = kNewGo;
  $("#k-copy").onclick = kCopy;
  $("#k-save").onclick = kSaveFile;
  document.addEventListener("visibilitychange", () => { if (!document.hidden) kNewHere(); });
  window.addEventListener("focus", kNewHere);   // (two windows side by side)
  document.addEventListener("copy", () => { const code = KEYS.made?.code; if (code && String(getSelection()).includes(code)) setTimeout(() => kSavedSet("key.copied"), 0); });
  // beside 📋, one line on what the clipboard keeps (its history, its sync to other devices); translated with the
  // page's static texts (data-i18n)
  const copyRow = $("#k-code");
  if (copyRow && !$("#k-copy-note")) {
    const n = document.createElement("div");
    n.id = "k-copy-note"; n.className = "hint"; n.setAttribute("data-i18n", "key.copyNote"); n.textContent = t("key.copyNote");
    copyRow.after(n);
  }
  const strength = (inp, out) => { $(inp).oninput = () => { $(out).textContent = kStrength($(inp).value); }; };
  strength("#k-pass1", "#k-strength"); strength("#sk-pass1", "#sk-strength");
  $("#k-pass2").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); kNewGo(); } };
  $("#k-upass-go").onclick = kUnlockPass;
  $("#k-upass").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); kUnlockPass(); } };
  $("#k-ucode-go").onclick = kUnlockCode;
  $("#k-ucode").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); kUnlockCode(); } };
  $("#k-ufile-btn").onclick = () => $("#k-ufile").click();
  $("#k-ufile").onchange = () => { const f = $("#k-ufile").files[0]; $("#k-ufile").value = ""; kCodeFile(f); };
  $("#k-reset").onclick = kReset;
  // the key step and the unlock step have a way out: the wrong e-mail, or a shared computer without the code
  $$("#keys [data-k-out]").forEach((b) => { b.onclick = () => cloudSignOut(); });
  $("#sk-pass-save").onclick = kSetPass;
  $("#sk-pass-del").onclick = kDelPass;
  $("#sk-forget").onclick = kForget;
  $("#sk-del-acct").onclick = kDelAsk;
  $("#sk-del-go").onclick = () => kDelAccount(false);
  $("#sk-del-refund").onclick = () => kDelAccount(true);
  $("#sk-del-norefund").onclick = () => kDelAccount(false);
  $("#sk-del-keep").onclick = () => { $("#sk-del").hidden = true; KEYS.del = null; $("#sk-del-acct").focus(); };
  $("#sk-del-hist").onclick = () => window.cloudHistory?.();
  const closed = OV.onClose.settings;   // the settings box closed: the question goes with it
  OV.onClose.settings = () => { closed?.(); $("#sk-del").hidden = true; KEYS.del = null; };
}
window.keysWire = keysWire;
window.keysRelang = () => {
  if (!$("#keys").hidden) {
    kNewWords(); if (KEYS.how) $("#k-done").textContent = t(KEYS.how);
    if (!$("#k-unlock").hidden) $("#k-unlock-why").textContent = t(KEYS.why || "key.unlockIntro");
    if ($("#k-pass1").value) $("#k-strength").textContent = kStrength($("#k-pass1").value);
  }
  if (!$("#settings").hidden) keysSetRender();
  if (!$("#sk-del").hidden) kDelRender();
};
