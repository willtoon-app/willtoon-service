// SPDX-License-Identifier: AGPL-3.0-only
// Willtoon cloud: the account's keys in the page (deploy/PRIVACY_DESIGN.md §2 and §5 "Page"; formats docs/CRYPTO_FORMAT.md;
// the library web/crypto.js = WTCrypto, used as it is). Nobody meets a key: this browser makes one at the first sign-in
// and keeps it. What a person may meet is a password, when they want their comics on another device: ⚙ Settings, one line
// after a finished comic (Safari: from the first project on), one line on the shelf of a browser that cannot open some. An account may so have several
// keys, one per browser that began without the password; every project names the one it was made with.
// Also here: the deletion of the account (⚙ Settings), and the helpers the projects use: project keys, sealed titles,
// sealed tasks. The keys are non-extractable CryptoKeys: in IndexedDB per user (WTCrypto) and in KEYS while the account is
// on the page; project keys live in memory only. No key, recovery code or password ever goes into localStorage, an
// address, a log line or a message. Loaded after cloud.js; on a local server nothing here runs.
"use strict";
// ring: the keys this browser holds [{ak, id, hold?}] (crypto.js loadKeys); ak / id: the one new projects take (null until
// the account is on the page); acct: what GET /api/account says {id: the first key's, box: is there a password, boxes: the
// keys it opens, code: a recovery code may exist}; kids: job -> the id of its key; shut: the list's rows this browser
// cannot open; going: those of them whose deletion was cut short (cloud.js cloudGoing); gone: ids of keys forgotten here since (crypto.js ringOf),
// what this tab opened with one stays open in it; noStore: this browser keeps nothing; cks: job -> {ck, wrapped}; titles: "job|title_enc" -> {title} | {locked}
// revs: job -> the highest detail rev opened in this browser (loadRevs; null until read); pins: web/pipeline_keys.json
const KEYS = { ring: [], gone: [], ak: null, id: "", user: "", acct: null, kids: new Map(), shut: [], going: [], fresh: [], noStore: false, wait: null, closed: null, seen: false,
  cks: new Map(), titles: new Map(), busy: false, mode: "", look: null, revs: null, pins: null };
// whoever gets the key boxes (storage, a break-in at the sign-in service, the user's e-mail) can try passwords on
// them offline, as fast as PBKDF2 allows: at least 12 characters, and the page's own "weak" verdict is refused
const KEY_PASS_MIN = 12;
const KEYS_MAX = 8;   // an account's projects are under at most so many keys, and as many boxes are kept (the Worker refuses more)

// everything of the account's keys leaves the page's memory (cloud.js cloudWipe: sign-out, another account)
function keysWipe() {
  Object.assign(KEYS, { ring: [], gone: [], ak: null, id: "", user: "", acct: null, shut: [], going: [], noStore: false, wait: null, closed: null, seen: false, del: null, revs: null });
  KEYS.kids.clear(); KEYS.cks.clear(); KEYS.titles.clear();
  ovClose("pw", false); pwEmpty();
  ovClose("sk-del", false); $("#sk-del-body").textContent = $("#sk-del-details").textContent = "";
  keysShelf();
}
window.keysWipe = keysWipe;

// a crypto failure in the page's words (CryptError.code); one without words of its own: a plain sentence, its code in the
// console alone
function cryptText(e) {
  const c = e?.code;
  if (e?.task && c === "too_large") return t("code.envelope_too_large");   // (keySeal: a change with too much in it, no project to split)
  if (e instanceof WTCrypto.CryptError) {
    if (tHas("crypt." + c)) return t("crypt." + c);
    if (!e.told) { e.told = true; console.warn("willtoon: " + c); }   // (once: the sentence is asked for again with each language)
    return t("crypt.other");
  }
  return e?.message || String(e);
}
const cryptErr = (code) => new WTCrypto.CryptError(code);

// ---------------------------------------------------------------- after sign-in: -> true once the account and a key are here
function keysEnsure() {
  const user = cloudUser(), epoch = CLOUD.epoch;
  if (KEYS.ak && KEYS.user === user) return Promise.resolve(true);
  if (KEYS.wait?.epoch !== epoch) KEYS.wait = { epoch, p: keysBegin(user, epoch).finally(() => { if (KEYS.wait?.epoch === epoch) KEYS.wait = null; }) };
  return KEYS.wait.p;
}
window.keysEnsure = keysEnsure;
async function keysBegin(user, epoch) {
  const gone = () => CLOUD.epoch !== epoch;
  KEYS.user = user;
  let a;
  for (;;) {
    try { a = await api("/api/account"); break; }
    catch (e) {
      if (e.stale || gone()) return false;
      // the service did not answer: said, and asked again after a pause (nothing of the page shows without the account)
      document.body.classList.add("key-wait"); toast(e.message, true, 5000); await new Promise((r) => setTimeout(r, 5000));
      if (gone()) return false;
    }
  }
  document.body.classList.remove("key-wait");
  CLOUD.acct = a; keyAcct(a);
  let ring = await keyLoad(user);
  if (gone()) return false;
  if (!ring.keys.length) {
    try { const made = await WTCrypto.makeAccountKey(); ring = await keyKeep([made], { use: made.id, first: true }); }
    catch (e) { toast(() => cryptText(e), true, 9000); return false; }
  }
  if (gone()) return false;
  keysTake(ring);
  keyTell();   // (nothing waits for it: the next project tells it if this fails)
  // storage that is not cleared when the disk runs full, where the browser grants it without a question (Firefox asks)
  try { if (!/Firefox/.test(navigator.userAgent)) navigator.storage?.persist?.().catch(() => {}); } catch (e) { /* as it is */ }
  return true;
}
// the keys this browser holds. Storage that does not answer is asked twice more; then the page says so (keysShelf) and goes
// on with a key for this visit: nothing it cannot read is taken for "none" and written over (crypto.js keepKeys `first`)
async function keyLoad(user) {
  for (let k = 1; ; k++) {
    try { return await WTCrypto.loadKeys({ user }); }
    catch (e) {
      if (k === 3) { KEYS.noStore = true; return { keys: [], use: null }; }
      await new Promise((r) => setTimeout(r, 400 * k));
    }
  }
}
// what the account says of its keys (an id once known stays: an answer that was on its way before it was told has none)
function keyAcct(a) {
  const k = a?.key || {};
  KEYS.acct = { id: k.id || KEYS.acct?.id || null, box: !!k.box, boxes: k.boxes || (k.box && k.id ? [k.id] : []), code: !!k.code };
}
async function keyAcctLoad() {
  const epoch = CLOUD.epoch, a = await api("/api/account");
  if (CLOUD.epoch === epoch) { CLOUD.acct = a; keyAcct(a); }
}
const keyHas = (id) => KEYS.ring.find((e) => e.id === id) || null;
// (a key this tab has open and the browser no longer holds stays in the tab: a project open with it can still be saved)
function keysTake({ keys, use, gone = KEYS.gone }) {
  KEYS.ring = [...keys, ...KEYS.ring.filter((e) => !keys.some((x) => x.id === e.id))]; KEYS.gone = gone;
  const e = keyHas(use) || keys[0] || null;
  KEYS.ak = e?.ak || null; KEYS.id = e?.id || "";
  KEYS.titles.forEach((v, k) => { if (v.locked) KEYS.titles.delete(k); });   // (a name that did not open is tried again)
}
// keys for this browser to keep -> all it holds {keys, use}. Where it keeps none (site data switched off): for this visit
async function keyKeep(entries, o = {}) {
  // (back: storage that did not answer, or was cleared under the open page: what this visit used so far is kept too)
  try { const r = await WTCrypto.keepKeys(entries, { user: KEYS.user, main: KEYS.acct?.id || undefined, back: KEYS.ring, ...o }); KEYS.noStore = false; return r; }
  catch (e) {
    if (e.code !== "no_storage") throw e;
    KEYS.noStore = true;
    const keys = KEYS.ring.map((x) => (x.hold ? x : entries.find((y) => y.id === x.id) || x));
    return { keys: [...keys, ...entries.filter((y) => !keys.some((x) => x.id === y.id))], use: o.use || KEYS.id };
  }
}
// The account learns the id of its first key (it names the key and opens nothing). nocode: made here, so nobody holds a
// recovery code of it. Another browser was first: this one's key stays its own, and its projects say so (keyOwn)
async function keyTell() {
  if (!KEYS.ak || KEYS.acct?.id) return;
  const { id, user } = KEYS;
  try {
    await putJSON("/api/key", { id, ...(keyHas(id)?.hold ? { nocode: true } : {}) });
    if (KEYS.user === user && KEYS.acct && !KEYS.acct.id) KEYS.acct.id = id;
  } catch (e) {
    if (!e.stale && e.body?.code === "account_key_exists") await keyAcctLoad().catch(() => {});
  }
}
// A new project's calls: the account's first key changed on another device a moment ago (409 wrong_account_key: nothing was
// made) -> the account is read again and the call made once more, now with `own` where that key is not this one (keyOwn)
async function keyAgain(call) {
  try { return await call(); }
  catch (e) { if (e.stale || e.body?.code !== "wrong_account_key") throw e; }
  await keyAcctLoad();
  return call();
}
// Another tab of this browser may have opened or made a key meanwhile. The key in use is put back where the browser's
// storage was cleared under the open page: a project made now would be lost with the tab. Not a forgotten one (crypto.js
// ringOf): then the next project gets another key, one that stays
async function keysSync() {
  const { user } = KEYS;
  if (KEYS.noStore || !KEYS.ak) return;
  let r;
  try {
    r = await WTCrypto.loadKeys({ user });
    if (KEYS.ring.some((e) => !r.keys.some((x) => x.id === e.id) && !r.gone.includes(e.id))) r = await keyKeep([], { use: KEYS.id });
    if (!r.keys.length) { const made = await WTCrypto.makeAccountKey(); r = await keyKeep([made], { use: made.id, first: true }); }
  } catch (e) { return; }
  if (KEYS.user === user && KEYS.ak) keysTake(r);
}
// the keys the account's projects were made with
const keysUsed = () => new Set([...MG.jobs, ...KEYS.shut].map((j) => keyIdOf(j.id)));
// before a new project: the key it takes is kept in this browser, and the account knows its first key. No room for one more
// key: one of this browser's that has projects is taken; without such a one it is said before anything is uploaded (the
// list is read first: other browsers may have made projects since)
async function keyReady() {
  await keysSync(); await keyTell();
  if (!keysUsed().has(KEYS.id)) await mgLoad();
  const used = keysUsed();
  if (used.has(KEYS.id) || used.size < KEYS_MAX) return;
  const e = KEYS.ring.find((x) => used.has(x.id) && !KEYS.gone.includes(x.id));
  if (!e) throw new Error(t("code.too_many_keys"));
  KEYS.ak = e.ak; KEYS.id = e.id;
}

// ---------------------------------------------------------------- the password: how strong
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
// under the first box: how strong the password is while it is typed; pressed Save, in red, why it does not do (said there only)
const pwStr = (text, err = false) => { const el = $("#pw-str"); tSay(el, text); el.classList.toggle("err", err); };
// the two new-password fields -> the password, or null (said why)
function pwNew() {
  const a = $("#pw-1"), b = $("#pw-2"), level = kLevel(a.value);
  pwMsg("");
  if (level === "short" || level === "weak") { pwStr(() => t(level === "short" ? "pw.short" : "pw.weak", { n: KEY_PASS_MIN }), true); a.focus(); return null; }
  if (a.value === b.value) return a.value;
  pwMsg(() => t("pw.differ"), true); b.focus(); return null;
}

// ---------------------------------------------------------------- the password: the boxes it opens (docs/CRYPTO_FORMAT.md §5)
// the stored boxes, [] without a password
async function pwBoxes() {
  let f; try { f = await api("/api/keybox"); } catch (e) { if (e.status === 404) return []; throw e; }
  const { more, ...one } = f || {};
  return [one, ...(Array.isArray(more) ? more : [])];
}
// All boxes are written in one step, and only over the ones just read (`was`): make(boxes) -> the new list. Another device
// wrote meanwhile, or made a project this page's list does not have yet (409): read and made again.
async function pwPut(make) {
  for (let k = 0; ; k++) {
    const was = await pwBoxes(), boxes = pwFit(await make(was));
    try { await putJSON("/api/keybox", { boxes, was: was.map((b) => b.nonce) }); }
    catch (e) {
      const c = e.body?.code;
      if (k === 3 || (c !== "keybox_changed" && c !== "box_needed")) throw e;
      if (c === "box_needed") await mgLoad();
      continue;
    }
    KEYS.acct = { ...KEYS.acct, box: true, boxes: boxes.map((b) => b.id) };
    return;
  }
}
// at most KEYS_MAX boxes: one whose key has no project goes first, never the one of the key new projects take here
function pwFit(boxes) {
  const used = keysUsed(), list = [...boxes];
  while (list.length > KEYS_MAX) {
    const k = list.map((b) => !used.has(b.id) && b.id !== KEYS.id).lastIndexOf(true);
    if (k < 0) throw new Error(t("code.too_many_keys"));
    list.splice(k, 1);
  }
  return list;
}
// the key new projects take once others were opened: this browser's own when it has projects, else one that has some, the
// account's first before others (so an account comes to few keys, and the password opens new projects at once). Never one
// without its sealed copy (kept by the page before this one): no password can open what is made with it
function pwUse(got) {
  const own = keyHas(KEYS.id), used = keysUsed(), all = [...got, ...KEYS.ring.filter((e) => e.hold)], first = (e) => e.id === KEYS.acct.id;
  if (own?.hold && used.has(own.id)) return own.id;
  return (all.find((e) => first(e) && used.has(e.id)) || got.find((e) => used.has(e.id)) || all.find(first) || got[0]).id;
}
// the keys of this browser a password is to open: the one new projects take, the ones its projects were made with, and
// those a password opened before
function pwMine() {
  const jobs = keysUsed();
  return KEYS.ring.filter((e) => e.id === KEYS.id || jobs.has(e.id) || KEYS.acct.boxes.includes(e.id)).sort((a, b) => (b.id === KEYS.id) - (a.id === KEYS.id));
}
// "" no password yet; "type": there is one, but it does not open all this browser uses (it was never typed here); "set"
const pwState = () => (!KEYS.acct?.box ? "" : pwMine().some((e) => (e.hold || e.id === KEYS.id) && !KEYS.acct.boxes.includes(e.id)) ? "type" : "set");
// projects made here before the password, under a key without its sealed copy: only the key file takes them along
const pwBare = () => pwMine().some((e) => !e.hold && e.id !== KEYS.id && !KEYS.acct.boxes.includes(e.id));

// ---------------------------------------------------------------- the password: its one small window (#pw)
// mode "set": choose or change it. mode "open": type it here (or, for an account made before, its recovery code).
// mode "fresh": the question before the comics that don't open here are deleted
function pwShow(mode) {
  KEYS.mode = mode; pwEmpty(); $("#pw-code-part").dataset.open = "";
  $("#pw-user").value = CLOUD.sess?.email || "";   // (what a password manager saves it under)
  pwRender();
  ovOpen("pw", !!OV.open);
  pwFocus();
  // the account as it is now: another device may have set the password a moment ago (looked for while it is waited for)
  const again = () => keyAcctLoad().then(pressEnd).then(() => {
    if ($("#pw").hidden || KEYS.busy) return;
    const was = $("#pw-old-part").hidden; pwRender();
    if (was && !$("#pw-old-part").hidden) pwFocus();
  }, () => {});
  again();
  clearInterval(KEYS.look);
  KEYS.look = setInterval(() => { if (!document.hidden && KEYS.mode === "open" && !KEYS.busy && $("#pw-go").hidden) again(); }, 5000);
}
window.pwShow = pwShow;
const pwFocus = () => ["#pw-old", "#pw-file-btn", "#pw-1"].map((s) => $(s)).find((el) => el.getClientRects().length)?.focus();
function pwEmpty() {
  ["#pw-old", "#pw-code", "#pw-1", "#pw-2"].forEach((s) => { $(s).value = ""; });
  pwStr(""); $("#pw-code-more").open = false; pwMsg("");
}
// text: a recipe (web/i18n.js tSay: a new page language words it again), or a sentence that stays as it came
const keyMsg = (s, text, err) => { const m = $(s); m.hidden = !tSay(m, text || ""); m.classList.toggle("err", !!err); };
const pwMsg = (text, err = false) => keyMsg("#pw-msg", text, err);
const skMsg = (text, err = false) => keyMsg("#sk-msg", text, err);
function pwRender() {
  const box = !!KEYS.acct?.box, boxes = KEYS.acct?.boxes || [], used = keysUsed(), show = (s, on) => { $(s).hidden = !on; };
  const before = !!KEYS.acct?.code;   // (an account made before: its password was called a passphrase)
  const ask = KEYS.mode === "fresh"; show("#pw-form", !ask); show("#pw-ask", ask);
  if (ask) {
    const n = KEYS.fresh.length;
    $("#pw-h2").textContent = t("pw.freshH"); $("#pw-why").textContent = tn("pw.fresh1", n); $("#pw-keep").textContent = tn("pw.keep", n); $("#pw-del").textContent = tn("pw.del", n);
    show("#pw-more", false); return;
  }
  if (KEYS.mode === "set") {
    // A key kept by the page before this one has no sealed copy, and a key of another device is not here: the password
    // until now opens both, a recovery code the first. Either may be left out (pw.skip says what that means)
    const bare = pwMine().filter((e) => !e.hold), code = bare.some((e) => !boxes.includes(e.id));
    const old = box && (bare.some((e) => boxes.includes(e.id)) || boxes.some((id) => !keyHas(id) && used.has(id)));
    $("#pw-h2").textContent = t("pw.h"); $("#pw-why").textContent = t("pw.notSignIn") + "\n\n" + t("pw.why"); $("#pw-old-l").textContent = t(before ? "pw.oldLP" : "pw.oldL");
    $("#pw-skip").textContent = t(bare.length ? "pw.skip" : "pw.skipOther");
    $("#pw-file-btn").className = "ghost";
    show("#pw-old-part", old); show("#pw-code-part", code); show("#pw-skip", old || code); show("#pw-new-part", true);
    show("#pw-forgot", false); show("#pw-more", false);
    $("#pw-go").textContent = t("pw.save"); show("#pw-go", true);
    return;
  }
  const shut = KEYS.shut.length > 0, link = $("#pw-code-part").dataset.open === "1";
  const type = box && (boxes.some((id) => !keyHas(id)) || pwState() === "type");
  // the shut comics: the ones a key file opens (accounts made before); the ones no password and no key file opens: only the
  // browser that made them does, and that may be this one, cleared since
  const first = KEYS.acct?.id, ids = KEYS.shut.map((j) => keyIdOf(j.id)), filed = pwFile(), alone = ids.some((id) => !boxes.includes(id) && !(before && id === first));
  const file = filed && !boxes.includes(first), rest = !file || ids.some((id) => id !== first), lost = pwLost();
  const why = lost ? ["pw.goneWhy", "pw.goneWeek"] : [...(file ? ["pw.thereFile"] : []), ...(rest ? [box ? "pw.there" : "pw.none"] : [])];
  $("#pw-h2").textContent = t("pw.openH"); $("#pw-old-l").textContent = t(before ? "pw.typeLP" : "pw.typeL");
  $("#pw-why").textContent = type || link ? "" : why.map((k) => t(k)).join("\n\n");
  $("#pw-forgot").textContent = t(filed ? "pw.codeForgot" : "pw.forgot"); $("#pw-file-btn").className = "primary";
  show("#pw-old-part", type && !link); show("#pw-forgot", type && shut && !link); show("#pw-code-part", link);
  show("#pw-new-part", false); show("#pw-skip", false);
  // the quiet ways on: the key file (only where one can open something), a new password where nothing is shut here, and
  // "Start fresh" (never while this browser cannot read what it saved: a reload may open everything)
  const have = filed && !link;
  const fresh = shut && !KEYS.noStore, other = type && !shut;
  show("#pw-have", have); show("#pw-other", other); show("#pw-cleared", fresh && alone && !lost && !type && !link); show("#pw-fresh", fresh); show("#pw-more", have || other || fresh);
  // (a key file opens at once; the button is for what is typed)
  $("#pw-go").textContent = t("pw.open"); show("#pw-go", link ? $("#pw-code-more").open : type);
}
async function pwGo() {
  if (KEYS.busy) return;
  KEYS.busy = true; $("#pw-go").disabled = true; KEYS.gen = mgOpenGen;
  const { user } = KEYS;
  try { await (KEYS.mode === "set" ? pwSave() : pwOpen()); }
  catch (e) { if (!e.stale && KEYS.user === user) pwMsg(e instanceof WTCrypto.CryptError ? () => cryptText(e) : e.message, true); }
  finally { KEYS.busy = false; $("#pw-go").disabled = false; }
}
// Keys a password or a key file opened are this browser's now. "Download this project now?" (cloud.js keepCheck) does not come
// over the comics that open with them: they were finished before. A day old or more: not asked in this browser at all (their
// card says when they are deleted); younger: at the next visit
async function pwTake(got) {
  keysTake(await keyKeep(got, { use: pwUse(got) }));
  const now = KEYS.shut.filter((j) => j.state === "done" && keyHas(keyIdOf(j.id)));
  now.forEach((j) => CLOUD.keepSeen.add(KEYS.user + "|" + j.id));
  const old = now.filter((j) => Date.now() / 1000 - Number(j.created) > 86400);
  if (old.length) keepMark(...old.map((j) => j.id));
}
// the stored boxes opened with what was typed -> their keys, or null (said why)
async function pwTry(boxes, pass) {
  try { return (await WTCrypto.openKeyBoxes(boxes, pass, { user: KEYS.user })).keys; }
  catch (e) { const k = e.code === "auth" ? "pw.bad" : "pw.boxBad"; pwMsg(() => t(k), true); $("#pw-old").select(); return null; }
}
async function pwSave() {
  const pass = pwNew(); if (pass === null) return;
  const typed = (part, field) => ($(part).hidden ? "" : $(field).value), old = typed("#pw-old-part", "#pw-old"), code = typed("#pw-code-part", "#pw-code");
  pwMsg(() => t("key.working"));
  if (!MG.jobs.length) await mgLoad();   // (which keys have projects)
  const got = [];
  if (old) { const r = await pwTry(await pwBoxes(), old); if (!r) return; got.push(...r); }
  if (code.trim()) { const r = await pwReadCode(code); if (!r) return; got.push(r); }
  if (got.length) await pwTake(got);
  // neither at hand: from now on another key, one the password can open; the old one stays in this browser
  if (!keyHas(KEYS.id).hold) { const made = await WTCrypto.makeAccountKey(); keysTake(await keyKeep([made], { use: made.id })); }
  await keyTell();
  await pwPut(async (was) => {
    const mine = pwMine().filter((e) => e.hold), left = was.filter((b) => !mine.some((e) => e.id === b.id));   // (boxes of keys that are not here stay as they are)
    return [...await WTCrypto.sealKeyBoxes(mine, pass, { user: KEYS.user }), ...left];
  });
  toast(tLater(t, "pw.saved"), false, 7000);
  ovClose("pw");
  await pwDone(got.length > 0);
}
async function pwOpen() {
  let late = null;   // (the comics opened, and then this browser's key could not be stored under the password)
  if (!$("#pw-code-part").hidden) {
    if (!$("#pw-code").value.trim()) { $("#pw-code").focus(); return; }
    const r = await pwReadCode($("#pw-code").value); if (!r) return;
    await pwTake([r]);
  } else {
    const pass = $("#pw-old").value; if (!pass) { $("#pw-old").focus(); return; }
    pwMsg(() => t("key.working"));
    const boxes = await pwBoxes();
    if (!boxes.length) { await keyAcctLoad(); pwMsg(""); pwRender(); return; }
    const keys = await pwTry(boxes, pass); if (!keys) return;
    await pwTake(keys);
    // the key of the projects made here before goes into the password's boxes too: they then open on the other devices as well
    const mine = (was) => pwMine().filter((e) => e.hold && !was.some((b) => b.id === e.id));
    if (mine(boxes).length) await pwPut(async (was) => {
      const opened = await WTCrypto.openKeyBoxes(was, pass, { user: KEYS.user }).catch(() => { throw new Error(t("pw.changed")); });
      const add = mine(was), like = was.find((b) => opened.keys.some((e) => e.id === b.id));
      return add.length ? [...was, ...await WTCrypto.sealKeyBoxes(add, pass, { user: KEYS.user, like })] : was;
    }).catch((e) => { if (e.stale) throw e; late = e; });
  }
  const before = KEYS.shut.length;
  await pwDone(true);
  // the window stays with what was typed: Open tries it again (a refusal with words of its own says what helps)
  if (late) {
    pwRender(); if (!KEYS.shut.length) toast(tLater(t, "pw.opened"), false, 5000);
    pwMsg(late.status || late.net ? () => t("pw.later") : late instanceof WTCrypto.CryptError ? () => cryptText(late) : late.message, true); return;
  }
  // some are still shut (another password, or a browser where it was never typed): the window stays and says the next step
  if (KEYS.shut.length) { pwEmpty(); $("#pw-code-part").dataset.open = ""; pwRender(); if (KEYS.shut.length < before) { const k = $("#pw-old-part").hidden ? "pw.partly" : "pw.partlyType"; pwMsg(() => t(k)); } pwFocus(); return; }
  ovClose("pw"); toast(tLater(t, "pw.opened"), false, 5000);
}
// with keys that were not here before the list is read again, and an empty page opens its top project
async function pwDone(list) {
  if (list) await (MG.job || MG.files.length ? mgLoad() : mgShow());
  // The open one was shut. Not where another one was pressed since (it is on its way and owns the screen)
  const j = MG.job, form = mgHiddenBehind();
  if (list && j?.lock === "wrong_key" && KEYS.gen === mgOpenGen) {
    if (keyHas(keyIdOf(j.id))) {   // its key is here now: read again, at the page last looked at, behind the New project form where that is in front
      if (!j.pages.length) MG.page = mgpAt(j.id);
      const open = mgOpen(j.id, true); if (form) window.ncShow(true, true);
      await open;
    } else if (![...MG.jobs, ...KEYS.shut].some((x) => x.id === j.id)) {   // deleted ("Start fresh"): it leaves the screen, too
      kpDrop(j.id); MG.job = null; MG.dirty.clear(); mgRender(); await mgShow();
    }
  }
  keysSetRender(); keysShelf();
}
// "Start fresh": the projects this browser cannot open are deleted, asked once with their number (the same window; the
// harmless button first, the keyboard on it); the ones it opens stay. The Worker deletes only what the question named:
// another one there meanwhile (409 list_changed) -> nothing went, the list is read again and the question can be asked again
function pwAsk(on) {
  if (KEYS.busy || (on && !KEYS.shut.length)) return;
  KEYS.mode = on ? "fresh" : "open"; KEYS.fresh = on ? KEYS.shut.map((j) => j.id) : [];
  pwMsg(""); pwRender(); $(on ? "#pw-keep" : "#pw-fresh").focus();
}
async function pwFresh() {
  const jobs = KEYS.fresh;
  if (KEYS.busy || !jobs.length) return;
  KEYS.busy = true; $("#pw-del").disabled = $("#pw-keep").disabled = true; KEYS.gen = mgOpenGen;
  try {
    await keysSync();
    await postJSON("/api/key/fresh", { keep: KEYS.ring.map((e) => e.id), jobs: [...jobs, ...KEYS.going] });
    await pwDone(true);
    ovClose("pw"); toast(tLater(t, "pw.freshed"), false, 5000);
  } catch (e) {
    if (e.stale) return;
    KEYS.mode = "open"; pwRender();
    // (no answer came: it may have been done all the same)
    if (e.body?.code === "list_changed" || !e.body) { await pwDone(true); if (!KEYS.shut.length) { ovClose("pw"); return; } pwRender(); }
    pwMsg(e.message, true);
  } finally { KEYS.busy = false; $("#pw-del").disabled = $("#pw-keep").disabled = false; }
}

// ---------------------------------------------------------------- a recovery code (accounts made before the password)
// why a typed code does not read, letter-exact (CRYPTO_FORMAT §4 reading: case, spaces, dashes, O/I/L forgiven)
function kCodeWhy(text) {
  const s = String(text || "").normalize("NFKC").toUpperCase().replace(/[\s\-‐-―ー]+/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  if (s.length !== 60) return t("key.codeLen", { n: s.length });
  if (/[^0-9A-HJKMNP-TV-Z]/.test(s)) return t("key.codeChar");
  if (!s.startsWith("W1")) return t("key.codeNot");
  return t("key.codeSlip");
}
// a code checked against the account -> its key, or null (said why; `file`: it came in a file)
async function pwReadCode(text, file = false) {
  const no = (f) => { pwMsg(f, true); $(file ? "#pw-file-btn" : "#pw-code").focus(); return null; };
  let r; try { r = await WTCrypto.readRecoveryCode(text); } catch (e) { return no(e.code === "bad_code" ? () => (file ? t("key.noFile") : kCodeWhy(text)) : () => cryptText(e)); }
  return r.id === KEYS.acct?.id ? r : no(() => t(file ? "key.fileOther" : "key.codeOther"));
}
// the saved file: the first thing in it shaped like a code (the rest of the file is our own explanation)
async function kCodeFile(f) {
  if (!f) return;
  let s = ""; try { s = await f.text(); } catch (e) { s = ""; }
  const m = s.match(/W1[0-9A-Za-z]{2}(?:[-\s]?[0-9A-Za-z]{4}){14}/);
  if (!m) { pwMsg(() => t("key.noFile"), true); return; }
  if (KEYS.busy || !(await pwReadCode(m[0], true))) return;
  $("#pw-code").value = m[0];
  if (KEYS.mode === "open") pwGo(); else $("#pw-code-more").open = true;
}

// ---------------------------------------------------------------- the one line above the shelf (#pw-line), the first that applies:
// comics made here in a browser that keeps nothing; comics this browser cannot open; after the first finished comic the
// offer to open it elsewhere, closable, once per account and browser. WebKit clears a site's storage after 7 days of use without a
// visit; persist() does not change that, only an app on the Home Screen is left out, and that one has a storage of its own
// (webkit.org/blog/10218, /tracking-prevention). There the offer says so, from the first project on (it may run while
// the week does), and comes back with each new project until a password is set; comics as old as that without one may be
// the lost ones, and the line leads to what helps.
// localStorage willtoon.pwline.v1 = {<user id>: [the projects it spoke of when it was closed]}
const PWLINE_KEY = "willtoon.pwline.v1";
function pwLineStore(change) {
  try {
    const o = JSON.parse(localStorage.getItem(PWLINE_KEY) || "{}"), all = o && typeof o === "object" && !Array.isArray(o) ? o : {};
    if (change) {
      const was = JSON.stringify(all); change(all); const now = JSON.stringify(all);
      if (now === "{}") localStorage.removeItem(PWLINE_KEY); else if (now !== was) localStorage.setItem(PWLINE_KEY, now);
    }
    return all;
  } catch (e) { return {}; }   // (storage blocked or damaged: KEYS.closed holds it for this visit)
}
const pwForgets = () => /AppleWebKit\/6/.test(navigator.userAgent) && !navigator.standalone && !matchMedia("(display-mode: standalone)").matches;
// comics here that don't open and that the account's key file opens (accounts made before)
const pwFile = () => !!KEYS.acct?.code && !keyHas(KEYS.acct.id) && KEYS.shut.some((j) => keyIdOf(j.id) === KEYS.acct.id);
const pwLost = () => pwForgets() && !KEYS.acct?.box && KEYS.shut.length > 0 && !pwFile() && KEYS.shut.every((j) => Date.now() / 1000 - Number(j.created) > 7 * 86400);
const pwOfferIds = () => MG.jobs.filter((j) => j.state === "done" || pwForgets()).map((j) => j.id);
function pwLineKind() {
  if (!CLOUD.on || !KEYS.ak || !KEYS.acct) return "";
  const set = pwState() === "set";
  if (KEYS.noStore && !set && keysUsed().has(KEYS.id)) return "none";
  if (KEYS.shut.length) return "shut";
  if (set) return "";
  if (KEYS.noStore) return "none";
  const of = pwOfferIds(), s = pwLineStore()[KEYS.user], closed = Array.isArray(s) ? s : KEYS.closed;
  return of.length && (!closed || (pwForgets() && of.some((id) => !closed.includes(id)))) ? "offer" : "";
}
// everything this browser uses opens with the account's first key, and that one is in a key file (accounts made before)
const pwFiled = () => !!KEYS.acct?.code && pwMine().every((e) => e.id === KEYS.acct.id);
// The line's words, true wherever it stands: a password there is already is typed, not chosen; one that opens none of the
// shut comics is not asked for; what a key file opens too is not bound to this browser; and whether comics that don't open
// were made in another browser, or here before its data was cleared, nobody can tell. Where this browser keeps nothing, a
// reload may help; what surely does comes first: the password, or (none there) the key file
function pwLineSay(kind) {
  if (kind === "none") return "pw.noStore";
  if (kind === "shut") return KEYS.noStore ? (KEYS.acct.box ? "pw.shutStore" : pwFile() ? "pw.thereFile" : "pw.shutReload") : pwLost() ? "pw.gone" : KEYS.shut.some((j) => KEYS.acct.boxes.includes(keyIdOf(j.id))) ? "pw.shutType" : "pw.shut";
  if (pwState() === "type") return "pw.typeWhy";
  if (pwForgets()) return /Version\//.test(navigator.userAgent) ? "pw.week" : "pw.weekThis";
  return pwFiled() ? "pw.codeOnly" : "pw.offer";
}
const pwLineGo = (kind) => (kind === "shut" ? (pwLost() ? "pw.help" : "pw.openHere") : pwState() === "type" ? "pw.type" : "pw.choose");
// the open project is one of those that don't open here (come back to by its address, or its key left this browser): its
// head says the line's words with the same button, in the place of its price
const pwShutHere = (j) => j?.lock === "wrong_key" && KEYS.shut.some((x) => x.id === j.id) && pwLineKind() === "shut";
window.pwShutHere = pwShutHere;
window.pwHeadBanner = (j) => (pwShutHere(j) ? `<div class="box-banner"><span>${esc(t(pwLineSay("shut")))}</span>
      <button type="button" class="primary sm" id="box-open-here">${esc(t(pwLineGo("shut")))}</button></div>` : "");
function keysShelf() {
  const el = $("#pw-line"), kind = pwLineKind();
  if (kind) {
    const week = pwForgets(), say = t(pwLineSay(kind));
    if ($("#pw-line-t").textContent !== say) $("#pw-line-t").textContent = say;
    btnText($("#pw-line-go"), t(pwLineGo(kind)));
    const x = $("#pw-line-x"); x.hidden = kind !== "offer"; btnText(x, week ? t("keep.later") : "✕");
    x.setAttribute("aria-label", t(week ? "keep.later" : "set.close"));
  }
  el.dataset.kind = kind; el.hidden = !kind;
  // (the open one's head says the same: drawn again when it does not; mgRenderHead never comes back here)
  const here = $("#box-open-here"), says = here ? here.previousElementSibling.textContent + here.textContent : "";
  if (MG.job?.lock && says !== (pwShutHere(MG.job) ? t(pwLineSay("shut")) + t(pwLineGo("shut")) : "")) mgRenderHead();
}
window.keysShelf = keysShelf;
// the empty list's words; while comics of another browser are there: their number and when the first of them is deleted
// (nothing where the line itself says what happened)
function keysFar(none) {   // none: what an empty list says else (signed out: another sentence)
  const n = KEYS.shut.length;
  if (!n) return t(none);
  if (KEYS.noStore || pwLost()) return "";
  const at = KEYS.shut.map((j) => keepUntil(j)).filter(Boolean).sort((a, b) => a - b)[0], date = at ? keepFmt(at) : "";
  return tn("pw.far", n) + (date ? " · " + t(n > 1 ? "pw.farFirst" : "keep.card", { date }) : "");
}
// The first finished comic: the view is on its pages, the line far above them. Its "download it now?" window closed
// (cloud.js), the offer is brought into view, once; it stays above the shelf after that. Not on a phone: there the page would
// leave the finished comic for it
function pwLineSeen() {
  const el = $("#pw-line"); if (matchMedia("(max-width: 520px)").matches) return;
  if (KEYS.seen || OV.open || pwLineKind() !== "offer" || !el.getClientRects().length || MG.jobs.filter((j) => j.state === "done").length !== 1) return;
  KEYS.seen = true;
  el.scrollIntoView({ block: "nearest" });
}
window.pwLineSeen = pwLineSeen;
function pwLineClose() {
  KEYS.closed = pwOfferIds(); pwLineStore((all) => { all[KEYS.user] = KEYS.closed; });
  keysShelf();
}

// ---------------------------------------------------------------- ⚙ Settings: your comics on another device; delete my account
function keysSetRender() {
  const on = inCloud() && !!KEYS.ak && !!KEYS.acct, st = on ? pwState() : "";
  $("#set-key").hidden = $("#set-del").hidden = !on;
  if (!on) return;
  $("#sk-why").textContent = t(st === "" ? "pw.setWhy" : st === "type" ? "pw.typeWhy" : pwBare() ? "pw.setBare" : "pw.setDone");
  $("#sk-only").hidden = st !== ""; $("#sk-only").textContent = t(pwFiled() ? "pw.codeOnly" : "pw.setOnly");
  $("#sk-pass").textContent = t(st === "" ? "pw.choose" : st === "type" ? "pw.type" : "pw.change");
  $("#sk-pass-new").hidden = st !== "type";
}
window.keysSetRender = keysSetRender;
// 🗑 first asks the Worker what a deletion would do (?dry=1 changes nothing) and shows it there: what goes at
// once, what the law keeps and how long (web/legal/privacy.html §6), the unused bought pages per purchase with what each
// gives back (refund.html items 3 and 5), the free credits (deleted, never refunded), the credit-history download; a
// running project makes the deletion wait. With refundable bought pages: "refund and delete" or "delete without refund"
// (the same amounts stay claimable with the order number: until 120 days after the purchase, a Korean one until its
// credits expire, 5 years after it); else one delete button. Bought pages past 120 days (not Korean) are forfeited by a
// deletion: a red warning line
// (del.forfeit). Then one question.
async function kDelAsk() {
  if (KEYS.busy) return;
  KEYS.busy = true;
  const from = OV.open;
  let d;
  try { d = await postJSON("/api/account/delete?dry=1", {}); }
  catch (e) { if (!e.stale) toast(e.message, true); return; }
  finally { KEYS.busy = false; }
  if (OV.open !== from && !OV.below.some((b) => b.open === from)) return;   // (closed meanwhile: nothing opens by itself)
  KEYS.del = d;
  skMsg("");
  kDelRender();
  $("#sk-del-more").open = false;
  ovOpen("sk-del", true);   // (over Settings or the account page: that one comes back when this one closes)
  $("#sk-del-keep").focus();
  kDelWatch();
}
// while a project runs the deletion has to wait: asked again until it has ended (cloud.js busyWatch); asked anew = a new watch
function kDelWatch() {
  const me = KEYS.delWatch = {};
  window.busyWatch(() => KEYS.delWatch === me && !!KEYS.del?.busy, async () => {
    const had = KEYS.del; if (KEYS.busy) return;
    let d; try { d = await postJSON("/api/account/delete?dry=1", {}); } catch (e) { return; }
    if (KEYS.del === had && !d.busy) { KEYS.del = d; skMsg(""); kDelRender(); }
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
  // each part: plain text lines, or the list of purchases (html built from escaped parts). parts: always in view (money and
  // what is lost); more: under Details
  const parts = [], more = [{ s: t("del.now") },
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
  } else more.push({ s: t("del.noCredits") });
  const freeCr = Number(d.free_credits ?? w("free_credits_deleted")?.credits ?? 0);
  if (freeCr > 0) parts.push({ s: tCount("del.freeN", { n: n(freeCr) }, { n: freeCr }) }); else more.push({ s: t("del.free") });
  more.push({ s: t("del.hist") });
  if (d.busy) parts.push({ s: t("del.busy"), cls: "err" });
  // the refunds page a line names is a link (the rest of every line is text)
  const link = `<a href="legal/refund.html" target="_blank" rel="noopener">${esc(t("del.refundsLink"))}</a>`;
  const draw = (l) => l.map((p) => (p.html ? p.html
    : `<div class="acct-line${p.cls ? " " + p.cls : ""}">${esc(p.s).split(REFUNDS_MARK).join(link)}</div>`)).join("");
  $("#sk-del-body").innerHTML = draw(parts); $("#sk-del-details").innerHTML = draw(more);
  $("#sk-del-one").hidden = two; $("#sk-del-two").hidden = !two;
  ["#sk-del-go", "#sk-del-refund", "#sk-del-norefund"].forEach((s) => { $(s).disabled = !!d.busy; });
}
// refund: true = the unused bought pages are refunded now; false = they stay claimable (one button: nothing to refund)
async function kDelAccount(refund = false) {
  if (!KEYS.del || KEYS.del.busy) return;
  if (!confirm(t("key.delAcct2"))) return;
  const user = KEYS.user;
  try { await postJSON("/api/account/delete", { refund: !!refund }); }
  catch (e) {
    if (e.stale) return;
    if (e.body?.code === "account_busy") { KEYS.del = { ...KEYS.del, busy: true }; kDelRender(); kDelWatch(); }
    skMsg(e.message, true); return;
  }
  try { await WTCrypto.forgetAccountKey({ user }); } catch (e) { /* nothing kept here */ }
  try { await window.agentForget?.(); } catch (e) { /* (agent.js) no agent links kept */ }
  try { await window.kcForget?.(user); } catch (e) { /* (kept_cloud.js) no changes kept */ }
  // the ids this browser kept for the account: its "download offered" marks (cloud.js) and its agent's last-seen times
  // (agent_presence.js); display choices stay (Privacy Policy §8)
  try { window.cloudKeepForget?.(user); } catch (e) { /* cloud.js not loaded */ }
  pwLineStore((all) => { delete all[user]; });
  try { window.AgentPresence?.wipe(); } catch (e) { /* agent_presence.js not loaded */ }
  sessClear();
  if (typeof MG !== "undefined") { MG.dirty.clear(); CLOUD.upLeft = true; }   // (the account is gone: nothing to ask about)
  try { sessionStorage.setItem("transapp_deleted", "1"); } catch (e) { /* storage blocked: no word after the reload */ }
  location.reload();
}

// ---------------------------------------------------------------- what the projects use (cloud.js, projects.js)
// the key a project was made with: its row's `kid`; a row without one is from before several keys, under the account's first
const keyIdOf = (job) => KEYS.kids.get(job) || KEYS.acct?.id || KEYS.id;
const keyOf = (job) => { const e = keyHas(keyIdOf(job)); if (!e) throw cryptErr("wrong_key"); return e.ak; };
// a new project's key goes with `own` when it is not the account's first one
const keyOwn = (job) => (keyIdOf(job) === KEYS.acct?.id ? {} : { own: true });
// the list's rows as they came: which key each was made with; -> the ones this browser cannot open
async function keysRows(rows) {
  rows.forEach((j) => { if (j.kid) KEYS.kids.set(j.id, j.kid); });
  const shut = () => rows.filter((j) => j.title_enc && !keyHas(keyIdOf(j.id)));
  const n = shut().length;
  if (n) await keysSync();   // (opened in another tab meanwhile? then a password was typed there: the account says so)
  if (shut().length < n) await keyAcctLoad().catch(() => {});
  return shut();
}
// the project key from its wrapped form (GET /api/projects/{id} key) -> {ck, wrapped}; CryptError wrong_key / auth
async function keyCk(job, wrapped) {
  const c = KEYS.cks.get(job); if (c) return c;
  if (!KEYS.ak) throw cryptErr("bad_args");
  if (!wrapped) throw cryptErr("bad_format");
  if (typeof wrapped.id === "string") KEYS.kids.set(job, wrapped.id);
  const ck = await WTCrypto.openProjectKey(keyOf(job), wrapped, { user: KEYS.user, job });
  const r = { ck, wrapped }; KEYS.cks.set(job, r);
  return r;
}
// a sealed title -> {title} or {locked: true} (never an error: the list shows its id)
async function keyTitle(job, enc) {
  if (!enc) return { title: "" };
  const k = job + "|" + enc;
  if (KEYS.titles.has(k)) return KEYS.titles.get(k);
  let r;
  try { r = KEYS.ak ? { title: await WTCrypto.decryptText(keyOf(job), enc, { user: KEYS.user, ctx: "title:" + job }) } : { locked: true }; }
  catch (e) { r = { locked: true }; }
  if (KEYS.ak) KEYS.titles.set(k, r);
  return r;
}
const keySealTitle = async (job, title) => WTCrypto.encryptText(keyOf(job), title, { user: KEYS.user, ctx: "title:" + job });
// 🈯 the page language a project goes on with after the question on it (web/lang_ask.js), sealed on its row as its title is
// (CRYPTO_FORMAT §7), so that the list, which opens no detail, names it in every browser of the account. Every code is
// filled up to one length: the service sees neither the language nor which of the two answers it was
const keySealSrc = async (job, code) => WTCrypto.encryptText(keyOf(job), String(code).padEnd(12), { user: KEYS.user, ctx: "src:" + job });
async function keySrc(job, enc) {
  if (!enc || !KEYS.ak) return "";
  let code = "";
  try { code = (await WTCrypto.decryptText(keyOf(job), enc, { user: KEYS.user, ctx: "src:" + job })).trim(); } catch (e) { return ""; }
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
  try { return await WTCrypto.sealTask(pk, { ak: keyOf(job), wrapped, user: KEYS.user, job, action, fields, time: Math.floor(Number(now)) }); }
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
  $("#pw-form").onsubmit = (e) => { e.preventDefault(); pwGo(); };
  // what a page before this one leaves behind: the keys it forgot, and the closed lines of an account it deleted (this
  // browser holds no key of it any more)
  WTCrypto.sweepKeys().then((users) => pwLineStore((all) => { Object.keys(all).forEach((u) => { if (!users.includes(u)) delete all[u]; }); }), () => {});
  $("#pw-close").onclick = () => ovClose("pw");
  // (beside the window: closed, unless something is typed in it)
  $("#pw").onclick = (e) => { if (e.target.id === "pw" && !["#pw-old", "#pw-code", "#pw-1", "#pw-2"].some((s) => $(s).value)) ovClose("pw"); };
  OV.onClose.pw = () => { clearInterval(KEYS.look); pwEmpty(); };
  $("#pw-1").oninput = () => pwStr(kStrength($("#pw-1").value));
  $("#pw-have").onclick = () => { $("#pw-code-part").dataset.open = "1"; pwMsg(""); pwRender(); pwFocus(); };
  $("#pw-code-more").ontoggle = () => { if ($("#pw").hidden || KEYS.mode === "fresh") return; pwRender(); if ($("#pw-code-more").open && !$("#pw-code").value) $("#pw-code").focus(); };
  $("#pw-file-btn").onclick = () => $("#pw-file").click();
  $("#pw-file").onchange = () => { const f = $("#pw-file").files[0]; $("#pw-file").value = ""; kCodeFile(f); };
  $("#pw-other").onclick = () => pwShow("set");
  $("#pw-fresh").onclick = () => pwAsk(true); $("#pw-keep").onclick = () => pwAsk(false); $("#pw-del").onclick = pwFresh;
  $("#pw-line-go").onclick = () => pwShow(pwLineKind() === "shut" ? "open" : "set");
  $("#pw-line-x").onclick = pwLineClose;
  $("#sk-pass").onclick = () => pwShow(pwState() === "type" ? "open" : "set");
  $("#sk-pass-new").onclick = () => pwShow("set");
  $("#sk-del-acct").onclick = kDelAsk;
  $("#sk-del-go").onclick = () => kDelAccount(false);
  $("#sk-del-refund").onclick = () => kDelAccount(true);
  $("#sk-del-norefund").onclick = () => kDelAccount(false);
  $("#sk-del-keep").onclick = $("#sk-del-x").onclick = () => ovClose("sk-del");
  $("#sk-del").onclick = (e) => { if (e.target.id === "sk-del") ovClose("sk-del"); };
  OV.onClose["sk-del"] = () => { KEYS.del = KEYS.delWatch = null; };
  $("#sk-del-hist").onclick = () => window.cloudHistory?.();
}
window.keysWire = keysWire;
window.keysRelang = () => {
  if (!$("#pw").hidden) { pwRender(); if (!$("#pw-str").classList.contains("err")) pwStr(kStrength($("#pw-1").value)); }
  if (!$("#settings").hidden) keysSetRender();
  if (!$("#sk-del").hidden) kDelRender();
  keysShelf();
};
