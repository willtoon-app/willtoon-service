// SPDX-License-Identifier: AGPL-3.0-only
// The Contact entries and the contact box (the Worker side: deploy/worker/src/contact.js; docs/CONTRACT.md "Contact").
// One code base: what shows is what GET /api/info says under features.contact. Nothing there (the local app, a copy of
// the app without that setting) = no Contact entry anywhere: a copy never sends its users to someone else's address.
// {to, box: false} = each entry is a mailto: link to that address. {to, box: true} = the entries open this box.
// The box sends with a plain fetch (no sign-in token, no cookie): the reply address, the name if given, the topic, the
// message, the page's language and release, and the spam check's token; the answer echoes none of it. The spam check is a
// frame of the Worker's origin (Turnstile's script runs there, never in this page), never of this page's own origin (an
// API on the site's host gets no frame: the box then points to the mailto: link); its token comes by postMessage, taken
// only from that frame and that origin, and is good for one try (the frame loads again after each). Nothing of the box
// is stored in this browser: no storage; the fields are emptied once the message is sent.
(function () {
  "use strict";
  // the Worker's own checks (the same rules; the Worker decides)
  const EMAIL_RE = /^(?=.{3,254}$)(?=[^@]{1,64}@)(?!.*=\?)[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+(?:[A-Za-z]{2,63}|xn--[A-Za-z0-9-]{1,59})$/;
  // our own address (from the service's settings), as a mailto: target: the plain letters only, so it can hold no ?, & or #
  const TO_RE = /^[A-Za-z0-9._+-]{1,64}@[A-Za-z0-9.-]{3,190}$/;
  const CTRL_NAME = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
  const CTRL_TEXT = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
  const LONE_HALF = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
  const TOKEN_RE = /^[\x21-\x7e]{1,2048}$/;
  const TOPICS = ["general", "account", "bug", "privacy", "legal"];
  const NAME_MAX = 100, MESSAGE_MAX = 5000;
  const FIELD = { email: "ct-email", name: "ct-name", msg: "ct-msg", check: "ct-check" };
  const S = { token: "", ready: false, busy: false, origin: "", off: false, timer: 0 };
  const $id = (id) => document.getElementById(id);

  /** -> null (no Contact entry), or {to, box}: from GET /api/info features.contact, in the online service only */
  function state() {
    if (typeof inCloud !== "function" || !inCloud() || typeof CLOUD === "undefined") return null;
    const c = CLOUD.f && CLOUD.f.contact;
    if (!c || typeof c !== "object" || typeof c.to !== "string" || !TO_RE.test(c.to) || !EMAIL_RE.test(c.to)) return null;
    return { to: c.to, box: c.box === true };
  }
  const mailHref = (to) => "mailto:" + to;

  /** Every Contact entry as the state says: hidden, a mailto: link, or a link that opens the box. */
  function render() {
    const s = state();
    document.querySelectorAll(".ct-entry").forEach((el) => { el.hidden = !s; });
    document.querySelectorAll("[data-contact]").forEach((a) => {
      if (!s) { a.setAttribute("href", "#"); a.removeAttribute("aria-haspopup"); return; }
      a.setAttribute("href", mailHref(s.to));
      // the bottom bar's button keeps its icon: only its word changes ("Contact us", data-ct-word="h"; web/about.js)
      const w = a.querySelector("[data-ct-word]");
      if (w) w.textContent = cT(w.getAttribute("data-ct-word")); else a.textContent = cT("entry");
      if (s.box) a.setAttribute("aria-haspopup", "dialog"); else a.removeAttribute("aria-haspopup");
    });
  }
  /** The sign-in box's link line (web/cloud.js legalLinks): " · Contact", or "" without the setting. */
  function linkHtml() {
    const s = state();
    if (!s) return "";
    return ` · <a href="${esc(mailHref(s.to))}" data-contact${s.box ? ' aria-haspopup="dialog"' : ""}>${esc(cT("entry"))}</a>`;
  }

  // ---------------------------------------------------------------- the box's words
  function texts() {
    const set = (id, key) => { const el = $id(id); if (el) el.textContent = cT(key); };
    [["ct-h2", "h"], ["ct-intro", "intro"], ["ct-email-l", "email"], ["ct-name-l", "name"], ["ct-topic-l", "topic"],
      ["ct-msg-l", "msg"], ["ct-check-l", "check"], ["ct-send", "send"], ["ct-kept", "kept"], ["ct-alt-l", "alt"],
      ["ct-check-wait", "checkWait"]].forEach(([id, key]) => set(id, key));
    $id("ct-check").title = cT("checkTitle");
    document.querySelectorAll("#ct-topic option").forEach((o) => { o.textContent = cT("t." + o.value); });
    count();
  }
  function count() {
    const l = contactLang(), n = $id("ct-msg").value.length;
    $id("ct-msg-n").textContent = cT("count", { n: n.toLocaleString(l), max: MESSAGE_MAX.toLocaleString(l) });
  }
  function empty() {
    ["ct-email", "ct-name", "ct-msg"].forEach((id) => { $id(id).value = ""; });
    $id("ct-topic").value = "general";
    count();
  }
  function fieldErr(k, key, vars) {
    const box = $id(`ct-${k}-err`), input = $id(FIELD[k]);
    if (key) {
      tSay(box, () => cT(key, vars));
      box.hidden = false;
      if (k !== "check") input.setAttribute("aria-invalid", "true");
    } else {
      box.textContent = ""; box.hidden = true;
      input.removeAttribute("aria-invalid");
    }
  }
  function status(key, vars, bad) {
    const el = $id("ct-status");
    if (!key) { el.hidden = true; el.textContent = ""; el.className = "ct-status"; return; }
    tSay(el, () => cT(key, vars));
    el.hidden = false;
    el.className = "ct-status" + (bad ? " ct-bad" : key === "sent" ? " ct-ok" : "");
  }

  // ---------------------------------------------------------------- the spam check (a frame of the Worker's origin)
  const checkUrl = (q) => apiUrl("/api/contact/check") + (q ? "?" + q : "");
  function frameLoad() {
    const f = $id("ct-check");
    S.token = ""; S.ready = false;
    clearTimeout(S.timer);
    let o = "";
    try { o = new URL(checkUrl(""), location.href).origin; } catch (e) { o = ""; }
    // never a check frame of this page's own origin (an API served on the site's host): the frame keeps allow-same-origin
    // for Turnstile, so Cloudflare's script would run in this origin, beside the keys. Then no frame: the check's line
    // says to write by e-mail, and the box's mailto: link is the way (the Worker refuses such a frame too)
    S.off = !o || o === "null" || o === location.origin;
    S.origin = S.off ? "" : o;
    f.parentElement.hidden = S.off;
    if (S.off) {
      f.setAttribute("src", "about:blank");
      $id("ct-check-wait").hidden = true;
      fieldErr("check", "e.checkLoad");
      return;
    }
    const root = document.documentElement;
    const theme = root.getAttribute("data-theme") || (typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    f.style.height = "";
    $id("ct-check-wait").hidden = false;
    f.src = checkUrl(new URLSearchParams({ origin: location.origin, lang: contactLang(), theme }).toString());
    S.timer = setTimeout(() => { if (!S.ready && !$id("contact").hidden) { $id("ct-check-wait").hidden = true; fieldErr("check", "e.checkLoad"); } }, 20000);
  }
  function frameStop() {
    clearTimeout(S.timer);
    S.token = ""; S.ready = false;
    $id("ct-check").setAttribute("src", "about:blank");
  }
  window.addEventListener("message", (e) => {
    const f = $id("ct-check");
    if (!f || !S.origin || e.source !== f.contentWindow || e.origin !== S.origin) return;
    const d = e.data;
    if (!d || typeof d !== "object" || d.wt !== "contact-check") return;
    if (typeof d.token === "string") {
      if (TOKEN_RE.test(d.token)) { S.token = d.token; fieldErr("check", ""); }
      return;
    }
    if (d.state === "ready") {
      S.ready = true; clearTimeout(S.timer);
      $id("ct-check-wait").hidden = true;
      const h = Number(d.h);
      if (h >= 50 && h <= 200) f.style.height = h + "px";
    } else if (d.state === "expired") {
      S.token = "";
    } else if (d.state === "error") {
      S.token = ""; $id("ct-check-wait").hidden = true;
      fieldErr("check", S.ready ? "e.checkFail" : "e.checkLoad");
    }
  });

  // ---------------------------------------------------------------- open, check, send
  function open() {
    const s = state();
    if (!s || !s.box) return;
    // at this page's first opening only the browser can have put anything in (a reload, Back), maybe what another person wrote;
    // later the words of somebody who isn't signed in any more go (the sign-in box over their page has a Contact link too)
    const who = CLOUD.sess ? CLOUD.user : "";
    if (!S.opened || (S.who && S.who !== who)) empty();
    S.opened = true; S.who = who;
    texts();
    Object.keys(FIELD).forEach((k) => fieldErr(k, ""));
    status("");
    $id("ct-mail").setAttribute("href", mailHref(s.to));
    $id("ct-mail").textContent = s.to;
    const em = $id("ct-email");
    if (!em.value && CLOUD.sess && typeof CLOUD.sess.email === "string") em.value = CLOUD.sess.email;
    ovOpen("contact", !!OV.open);
    frameLoad();
  }
  function fields() {
    const email = $id("ct-email").value.trim(), name = $id("ct-name").value.trim(), topic = $id("ct-topic").value;
    const message = $id("ct-msg").value.replace(/\r\n?/g, "\n").trim();
    const errs = [];
    if (!EMAIL_RE.test(email)) errs.push(["email", "e.email"]);
    if (name.length > NAME_MAX || CTRL_NAME.test(name) || LONE_HALF.test(name)) errs.push(["name", "e.name", { max: NAME_MAX }]);
    if (!message) errs.push(["msg", "e.msg"]);
    else if (message.length > MESSAGE_MAX) errs.push(["msg", "e.long", { max: MESSAGE_MAX.toLocaleString(contactLang()) }]);
    else if (CTRL_TEXT.test(message) || LONE_HALF.test(message)) errs.push(["msg", "e.text"]);
    if (!S.token) errs.push(["check", S.off ? "e.checkLoad" : "e.check"]);
    return { email, name, message, topic: TOPICS.includes(topic) ? topic : "general", errs };
  }
  // the Worker's refusals: the field it names, or the box's line
  const REFUSED = { contact_bad_email: ["email", "e.email"], contact_bad_name: ["name", "e.name", { max: NAME_MAX }],
    contact_no_message: ["msg", "e.msg"], contact_too_long: ["msg", "e.long", { max: MESSAGE_MAX }],
    body_too_large: ["msg", "e.long", { max: MESSAGE_MAX }], contact_bad_text: ["msg", "e.text"],
    contact_no_check: ["check", "e.check"], contact_check_failed: ["check", "e.checkFail"] };
  function build() {
    if (typeof CLOUD === "undefined") return "";
    const b = CLOUD.release || (CLOUD.f && CLOUD.f.crypto && CLOUD.f.crypto.build) || "";
    return typeof b === "string" ? b.slice(0, 80) : "";
  }
  async function send(ev) {
    ev.preventDefault();
    if (S.busy || !state()?.box) return;
    const f = fields();
    Object.keys(FIELD).forEach((k) => fieldErr(k, ""));
    status("");
    if (f.errs.length) {
      f.errs.forEach(([k, key, vars]) => fieldErr(k, key, vars));
      $id(FIELD[f.errs[0][0]]).focus();
      return;
    }
    const body = { email: f.email, name: f.name, topic: f.topic, message: f.message, lang: contactLang(), build: build(), token: S.token };
    S.token = ""; S.busy = true;
    $id("ct-send").disabled = true;
    status("sending");
    let r = null, d = null;
    try {
      r = await fetch(apiUrl("/api/contact"), { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body), credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer" });
      d = await r.json().catch(() => null);
    } catch (e) {
      r = null;
    }
    S.busy = false;
    $id("ct-send").disabled = false;
    frameLoad();   // a token is good for one try: a new check for the next message
    if (r && r.ok && d && d.ok === true) {
      empty();
      status("sent", { email: f.email });
      return;
    }
    const code = d && typeof d.code === "string" ? d.code : "";
    if (Object.hasOwn(REFUSED, code)) {
      const [k, key, vars] = REFUSED[code];
      status("");
      fieldErr(k, key, key === "e.long" ? { max: MESSAGE_MAX.toLocaleString(contactLang()) } : vars);
      $id(FIELD[k]).focus();
      return;
    }
    status(code === "rate_limited_contact" || code === "rate_limited" ? "e.busy" : "e.down", null, true);
  }

  // ---------------------------------------------------------------- wiring
  document.addEventListener("click", (e) => {
    const a = e.target && e.target.closest ? e.target.closest("[data-contact]") : null;
    if (!a) return;
    const s = state();
    if (!s) { e.preventDefault(); return; }
    if (!s.box) return;   // the mailto: link opens the mail program
    e.preventDefault();
    open();
  });
  $id("ct-form").addEventListener("submit", send);
  $id("ct-msg").addEventListener("input", () => { count(); fieldErr("msg", ""); });
  $id("ct-email").addEventListener("input", () => fieldErr("email", ""));
  $id("ct-name").addEventListener("input", () => fieldErr("name", ""));
  $id("ct-close").onclick = () => ovClose("contact");
  $id("contact").onclick = (e) => { if (e.target.id === "contact") ovClose("contact"); };
  OV.onClose.contact = frameStop;   // (app.js: closing the box stops the check; what was typed stays until the page closes)
  window.contactRender = render;
  window.contactLinkHtml = linkHtml;
  window.contactTo = () => state()?.to || "";   // the bottom bar's "Or write to:" line (web/about.js)
  // the person changed (cloud.js cloudWipe). Somebody who writes at this moment keeps their words: the sign-in box closes this one
  // (siShow), the same person finds them again; they go when another person signs in, or opens the box before that (open)
  window.contactWipe = () => { if ($id("contact").hidden) { empty(); status(""); } };
  window.contactRelang = () => { render(); if (!$id("contact").hidden) texts(); };
  render();
})();
