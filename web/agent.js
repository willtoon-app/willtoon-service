// SPDX-License-Identifier: AGPL-3.0-only
// The user's own AI agent, route C (deploy/PRIVACY_DESIGN.md §7b, deploy/relay/DESIGN.md §5, and the agent-links spec
// that replaced its sign-in part: an agent app does not sign in; the person's signed-in tab makes a connection address).
// This tab is the only place where an agent's request is carried out. This file
//   - makes the links in the 🤖 box (making one is the consent: a name, one project by default or all projects, pictures
//     off by default, a life of 1 day / 30 days / 1 year); the address is shown once, then only
//     the link's hash and its choices are kept (IndexedDB, beside the key; never the secret);
//   - attaches the tab to the relay with a one-time pairing ticket the API gives this signed-in tab (POST /api/agent/pair,
//     in the sub-protocol list; the relay never sees the page's sign-in, deploy/relay/DESIGN.md §5); reconnect with
//     back-off; one tab executes, the others watch; "work in this tab" takes over; a refreshed sign-in moves to a new
//     socket with a new ticket) and registers the hashes of its live links (`links` frame) after every welcome and every
//     change;
//   - checks every request against its link (unknown, paused, outside the project, pictures off) and runs the tool through
//     mcp/tools.mjs (copy in web/mcp/) over the tab's back end (web/agent_backend.js = the page's own functions);
//   - shows every request live (a slim line; the touched project, page and line highlighted) and lists it (memory only);
//   - drops everything on sign-out, account switch and key forget (window.agentWipe from cloud.js cloudWipe,
//     window.agentForget before those reload the page; the account's epoch is watched as well).
// Words: web/agent_i18n.js; the sentences sent to an agent: REFUSE below (English, ≤ 300 characters).
import { makeTools, errorResult } from "./mcp/tools.mjs";
import { tabBackend, toolErr } from "./agent_backend.js";
import { encodePNG } from "./agent_backend_who.js";
import { at, agentLang } from "./agent_i18n.js";

const TAB_PROTOCOL = "willtoon-tab.1";
const DB_NAME = "willtoon_agent_v1";
const BACKOFF_S = [1, 2, 5, 10];   // then every 30 s (DESIGN §5 rule 5)
const ACTS_MAX = 200;
const HI_LINGER_MS = 2500;
const GONE_GRACE_MS = 60000;   // the socket stays this long after the last link was deleted
const DAYS = [1, 30, 365];

// The tab's refusals (`error` frames): code -> the sentence the agent must show its user.
export const REFUSE = {
  unknown_link: "This connection address is not known to your open Willtoon tab. Open Willtoon in the browser where you made it, or make a new address there. Nothing was changed.",
  disconnected: "This connection address was deleted in the Willtoon tab; nothing was changed. The person can make a new one in the tab's 🤖 box.",
  paused: "Your Willtoon tab is paused for this agent; nothing was changed. The person can press ▶ Resume in the tab's 🤖 box.",
  out_of_scope: "This project is not shared with your agent (its address does not include it); nothing was changed. The person can add it in the tab's 🤖 box.",
  pictures_off: "The person has not allowed this agent to see the page pictures; nothing was sent. Work with get_page_lines, or ask them to switch pictures on in the tab.",
  locked: "The Willtoon tab is not ready; the person must sign in there. Nothing was changed.",
  not_signed_in: "The Willtoon tab is signed out; the person must sign in there. Nothing was changed.",
  unknown_tool: "This tool does not exist on Willtoon's hosted service; nothing was changed.",
  unknown_method: "The Willtoon tab does not answer this kind of request; nothing was changed.",
  too_big: "The answer is too large to pass through the relay; ask for less (one page, one picture).",
  tab_error: "The Willtoon tab failed while doing this; look at the tab's activity list to see what was done.",
};

// sock: the socket in use {ws, token (the sign-in it was paired with: in this tab only, never sent to the relay), role,
// welcomed, inflight, ping}; old: the one a refreshed sign-in replaces
const A = {
  defs: null, url: "", tabUrl: "", sock: null, old: null, connecting: false, state: "off", tries: 0, retryAt: 0,
  epoch: null, user: "", room: "", relayRoom: "", loaded: false, loading: false, maxLinks: 16, sentSig: null, linksOk: null,
  limits: { call_timeout_ms: 120000, max_frame_chars: 8 * 1024 * 1024 }, paused: false,
  // lid -> {lid, hash, label, scope ("*" | a project id | a list of project ids), pictures (false | "agent_pages" |
  // "all"; an older row: true = all), created, expires, paused}; `seen` (when it was last used) lives in memory only
  links: new Map(),
  gone: new Set(),     // lids deleted in this visit (their requests still in flight answer "disconnected")
  acts: [], running: new Map(), cancelled: new Set(), hi: [], made: null, copied: "",
};

const $q = (s, r = document) => r.querySelector(s);
const escH = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const pageOn = () => typeof CLOUD !== "undefined" && CLOUD.on;
const ready = () => pageOn() && !!CLOUD.sess && typeof KEYS !== "undefined" && !!KEYS.ak && typeof APP !== "undefined" && !!APP.started;
const short = (s, n = 60) => { const t = [...String(s ?? "")]; return t.length > n ? t.slice(0, n - 1).join("") + "…" : t.join(""); };
const liveLinks = () => [...A.links.values()].filter((l) => l.expires > Date.now());
const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
const sha256hex = async (text) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const projectTitle = (id) => {
  if (id === "*") return at("make.all");
  const j = typeof MG !== "undefined" ? (MG.job?.id === id ? MG.job : MG.jobs.find((x) => x.id === id)) : null;
  try { return j ? mgName(j) : String(id); } catch (e) { return String(id); }
};
const projectRows = () => { if (typeof MG === "undefined") return []; try { return mgOrdered(); } catch (e) { return MG.jobs || []; } };
// 🤖 who translates (web/who_core.js): a link's projects ("*", or a list; an older link holds one id) and its
// picture right (false, "agent_pages" = only the pages this agent translates, "all")
const WC = () => window.WhoCore;
const scopeOf = (l) => WC().scopeIds(l.scope);
const picsOf = (l) => WC().picLevel(l.pictures);
const covers = (l, id) => WC().inScope(l.scope, id);

// ---------------------------------------------------------------- the links table (IndexedDB; never the secret)
// store "links": the fields of the spec §1 only; store "owner": {k: "room", room}: a table of another account is emptied;
// {k: "paused", on}: ⏸ Pause all, kept over a reload (the box says the agent is refused until ▶ Resume)
const idbReq = (r) => new Promise((ok, bad) => { r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); });
function idbOpen() {
  const r = indexedDB.open(DB_NAME, 1);
  r.onupgradeneeded = () => { r.result.createObjectStore("links", { keyPath: "lid" }); r.result.createObjectStore("owner", { keyPath: "k" }); };
  return idbReq(r);
}
async function idbDo(mode, fn) {
  const db = await idbOpen();
  try {
    const t = db.transaction(["links", "owner"], mode), out = await fn(t);
    await new Promise((ok, bad) => { t.oncomplete = ok; t.onerror = () => bad(t.error); t.onabort = () => bad(t.error); });
    return out;
  } finally { db.close(); }
}
const linkFields = (l) => ({ lid: l.lid, hash: l.hash, label: l.label, scope: l.scope, pictures: picsOf(l), created: l.created, expires: l.expires, paused: !!l.paused });
async function linksLoad(room) {
  return idbDo("readwrite", async (t) => {
    const own = await idbReq(t.objectStore("owner").get("room"));
    if (!own || own.room !== room) {
      t.objectStore("links").clear(); t.objectStore("owner").clear();
      t.objectStore("owner").put({ k: "room", room });
      return { list: [], paused: false };
    }
    const p = await idbReq(t.objectStore("owner").get("paused"));
    return { list: await idbReq(t.objectStore("links").getAll()), paused: !!p?.on };
  });
}
const pausedSave = (on) => idbDo("readwrite", (t) => { t.objectStore("owner").put({ k: "paused", on: !!on }); }).catch(() => { /* this visit only */ });
// ⏸ Pause all / ▶ Resume all (the box and the slim live line)
function pauseAll(on) { A.paused = !!on; if (A.room) pausedSave(A.paused); presenceTold(); render(); }
// ☑ marked lines (agent_presence.js): "my agent is connected" for a project = an address that covers it is live here
// and not paused; told again whenever the addresses change
const presenceTold = () => { try { window.AgentPresence?.changed(); } catch (e) { /* not loaded */ } };
// (a link may list several projects; a project not made yet, pid "", is covered by any live link: the consent step
// adds it to the link the person picks, who_cloud.js; agent_presence.js get("") asks this for each seen scope, "*" or
// a project id, so a "*" sighting counts only while a live link for all projects exists)
try { window.AgentPresence?.setCover((pid) => !A.paused && liveLinks().some((l) => !l.paused && (pid ? covers(l, pid) : true))); } catch (e) { /* not loaded */ }
/** This link's agent was seen just now: for every project it may work on. */
function presenceSeen(link) {
  link.seen = Date.now();
  try {
    const P = window.AgentPresence, s = scopeOf(link);
    if (typeof P?.seen !== "function") return;
    if (s === "*") P.seen("*", link.seen); else for (const id of s) P.seen(id, link.seen);
  } catch (e) { /* not loaded */ }
}
const linkSave = (l) => idbDo("readwrite", (t) => { t.objectStore("links").put(linkFields(l)); });
const linkDrop = (lid) => idbDo("readwrite", (t) => { t.objectStore("links").delete(lid); });
const linksClear = () => idbDo("readwrite", (t) => { t.objectStore("links").clear(); t.objectStore("owner").clear(); }).catch(() => {});

// ---------------------------------------------------------------- the relay's address
// GET /api/info features.agent.url ("https://<relay host>/mcp", once the Worker sends it), else
// <meta name="willtoon-relay" content="https://<relay host>">. Only https (http on this machine, for the stand).
function relayUrl() {
  const f = (typeof APP !== "undefined" && APP.info?.features?.agent) || null;
  let u = f && typeof f.url === "string" ? f.url.trim() : "";
  if (!u) u = ($q('meta[name="willtoon-relay"]')?.content || "").trim();
  if (!u || /^YOUR-/i.test(u)) return "";
  try {
    const x = new URL(u), local = ["127.0.0.1", "localhost", "[::1]"].includes(x.hostname);
    if (x.protocol !== "https:" && !(x.protocol === "http:" && local)) return "";
    return `${x.origin}/mcp`;
  } catch (e) { return ""; }
}
const tabUrlOf = (mcp) => mcp.replace(/^http/, "ws").replace(/\/mcp$/, "/tab");

// ---------------------------------------------------------------- the socket (DESIGN §5 + spec §3)
// The relay never gets the page's sign-in (the API takes it for everything): the API gives this tab a one-time pairing
// ticket (wtp1.<room>.<secret>, good for one attach within a minute) and tells the relay its hash; the tab shows the
// relay the ticket only. A ticket opens nothing at the API.
const TICKET_RE = /^wtp1\.[0-9a-f]{32}\.[A-Za-z0-9_-]{43}$/;
async function connect() {
  if (A.connecting || A.sock) return;
  A.connecting = true;
  try {
    await cloudFresh();   // a sign-in about to run out is refreshed first (the relay closes a tab at its end with 4401)
    if (!wanted()) return;
    const token = cloudToken(), epoch = CLOUD.epoch;
    const r = await api("/api/agent/pair", { method: "POST" });
    const ticket = String(r?.ticket || "");
    if (!TICKET_RE.test(ticket)) throw new Error("no ticket");
    // the account changed, or the link set emptied, while the ticket was asked for: nothing attaches
    if (CLOUD.epoch !== epoch || !wanted() || A.sock) return;
    const ws = new WebSocket(A.tabUrl, [TAB_PROTOCOL, "ticket." + ticket]);
    const s = { ws, token, role: "", welcomed: false, inflight: new Set(), ping: null };
    ws.onmessage = (ev) => onFrame(s, ev.data);
    ws.onclose = (ev) => onClose(s, ev);
    ws.onerror = () => { /* the close event follows */ };
    A.sock = s; A.state = "connecting"; render();
  } catch (e) {
    // no ticket (the API or the relay down, a service without the relay): the same back-off as a socket that closed
    const wait = BACKOFF_S[A.tries] ?? 30;
    A.tries++; A.state = "retry"; A.retryAt = Date.now() + wait * 1000; render();
  }
  finally { A.connecting = false; }
}
function send(s, obj) {
  try { s.ws.send(JSON.stringify(obj)); return true; } catch (e) { return false; }
}
function closeSock(s, code = 1000) {
  if (!s) return;
  clearInterval(s.ping); s.dead = true;
  try { s.ws.close(code, "bye"); } catch (e) { /* closed */ }
}
// the whole set of this tab's live links, by hash; again after each change, welcome and expiry
function sendLinks(s = A.sock) {
  if (!s?.welcomed) return;
  const hashes = liveLinks().map((l) => l.hash).slice(0, A.maxLinks);
  if (send(s, { t: "links", hashes }) && s === A.sock) A.sentSig = hashes.join(",");
}
function onFrame(s, data) {
  if (s.dead || typeof data !== "string") return;
  let m; try { m = JSON.parse(data); } catch (e) { return; }
  if (!m || typeof m !== "object") return;
  if (m.t === "welcome") {
    s.welcomed = true; s.role = m.role === "exec" ? "exec" : "watch";
    if (m.limits && typeof m.limits === "object") A.limits = { ...A.limits, ...m.limits };
    if (Number(m.max_links) > 0) A.maxLinks = Number(m.max_links);
    if (typeof m.room === "string") A.relayRoom = m.room;
    A.tries = 0;
    clearInterval(s.ping); s.ping = setInterval(() => send(s, { t: "ping" }), 30000);
    sendLinks(s);
    // a refreshed token: the new socket registers the links, then takes the work over; the old one closes once idle
    if (s === A.sock && A.old) { if (A.old.role === "exec") send(s, { t: "take" }); oldIdle(); }
    if (s === A.sock) A.state = s.role;
    render();
  } else if (m.t === "role") {
    s.role = m.role === "exec" ? "exec" : "watch";
    if (s === A.sock) { A.state = s.role; render(); }
  } else if (m.t === "links_ok") {
    if (s === A.sock) A.linksOk = Number(m.n);
  } else if (m.t === "call" && typeof m.id === "string") {
    if (s === A.sock || s === A.old) onCall(s, m);
  } else if (m.t === "cancel") {
    A.cancelled.add(m.id);
  } else if (m.t === "seen") {   // a watching tab: what the executing tab did, without arguments or results
    const l = A.links.get(String(m.grant || ""));
    addAct({ name: l ? l.label : at("agent.unknown"), tool: m.tool || m.method || "", touch: null,
      state: m.ok ? "done" : "refused", code: m.ok ? "" : String(m.reason || ""), elsewhere: true });
  }
}
function onClose(s, ev) {
  clearInterval(s.ping);
  if (s === A.old) { A.old = null; return; }
  if (s !== A.sock) return;
  A.sock = null; A.sentSig = null; A.linksOk = null;
  if (s.dead || !wanted()) { A.state = "off"; render(); return; }
  const code = ev?.code || 0;
  if (code === 4429) { A.state = "wait60"; A.retryAt = Date.now() + 60000; }
  else {
    const wait = code === 4401 ? 1 : BACKOFF_S[A.tries] ?? 30;
    A.tries++;
    A.state = "retry"; A.retryAt = Date.now() + wait * 1000;
    // the sign-in ran out (4401): a fresh one first (the next attach asks the API for a new ticket either way; a refused
    // ticket looks like 1006 to a page)
    if (code === 4401 || (!s.welcomed && CLOUD.sess && CLOUD.sess.expires_at - Date.now() / 1000 < 300)) cloudRefresh();
  }
  render();
}
function oldIdle() {
  if (A.old && !A.old.inflight.size) { const o = A.old; A.old = null; closeSock(o, 1000); }
}
const wanted = () => ready() && !!A.tabUrl && A.defs !== null && A.loaded && liveLinks().length > 0;

// ---------------------------------------------------------------- one request of an agent
async function onCall(s, m) {
  const id = m.id, lid = String(m.grant || "");
  const params = m.params && typeof m.params === "object" ? m.params : {};
  const tool = m.method === "tools/call" ? String(params.name || "") : "";
  const args = params.arguments && typeof params.arguments === "object" && !Array.isArray(params.arguments) ? params.arguments : {};
  const link = A.links.get(lid);
  const act = addAct({ name: link ? link.label : at("agent.unknown"), tool: tool || String(m.method || ""), touch: touchOf(tool, args), state: "running" });
  s.inflight.add(id);
  let out;
  try { out = await run(m.method, id, lid, tool, args, act); }
  catch (e) { out = { error: "tab_error" }; }
  s.inflight.delete(id);
  A.running.delete(id); live(); hiEnd(act);
  // ✕ while it ran: the link is gone, so is the answer
  if (!out.error && A.gone.has(lid)) out = { error: "disconnected" };
  if (out.error) { act.state = "refused"; act.code = out.error; }
  else if (out.result?.isError) { act.state = "failed"; act.code = out.result.structuredContent?.error?.code || ""; }
  else act.state = "done";
  renderActs();
  const dropped = A.cancelled.delete(id);
  if (!dropped && !(s.dead && s !== A.old)) {
    let text = JSON.stringify(out.error ? { t: "error", id, code: out.error, message: REFUSE[out.error] || REFUSE.tab_error }
      : { t: "result", id, result: out.result });
    if (text.length > (A.limits.max_frame_chars || 8 * 1024 * 1024)) {
      text = JSON.stringify({ t: "error", id, code: "too_big", message: REFUSE.too_big });
      act.state = "refused"; act.code = "too_big"; renderActs();
    }
    try { s.ws.send(text); } catch (e) { /* the socket closed: the relay told the agent tab_left */ }
  }
  if (s === A.old) oldIdle();
}

async function run(method, id, lid, tool, args, act) {
  const epoch = CLOUD.epoch;
  const still = () => ready() && CLOUD.epoch === epoch;
  if (!pageOn() || !CLOUD.sess) return { error: "not_signed_in" };
  if (!ready()) return { error: "locked" };
  const link = A.links.get(lid);
  if (!link || link.expires <= Date.now()) return { error: A.gone.has(lid) ? "disconnected" : "unknown_link" };
  if (A.paused || link.paused) return { error: "paused" };
  // ☑ marked lines: an agent that may work here was seen (agent_presence.js: the dot of "Let my AI agent do these")
  presenceSeen(link);
  let set = toolset(link);
  if (method === "tools/list") return { result: { tools: set.list() } };
  if (method !== "tools/call") return { error: "unknown_method" };
  if (!set.has(tool)) return { error: "unknown_tool" };
  // the link's projects and its picture right, checked on every request
  if ("project_id" in args && !covers(link, args.project_id)) return { error: "out_of_scope" };
  const pics = await picsFor(link, tool, args);
  if (!still()) return { error: "not_signed_in" };
  if (pics.refuse) return { error: "pictures_off" };
  set = toolset(link, !!pics.allowed);
  A.running.set(id, { name: link.label, touch: act.touch }); live(); hiStart(act);
  const a = { ...args };
  if (tool === "wait_for_project") {   // the relay gives up after call_timeout_ms: answer "still working" before that
    const most = Math.max(5, Math.floor((A.limits.call_timeout_ms || 120000) / 1000) - 10);
    a.timeout_seconds = Math.min(Number(a.timeout_seconds) || 60, most);
  }
  let r;
  try { r = await set.call(tool, a, { cancelled: () => A.cancelled.has(id) || !still() || A.gone.has(lid) }); }
  catch (e) { const t = toolErr(e); r = errorResult(t.code, t.message); }
  if (!still()) return { error: "not_signed_in" };
  return { result: r };
}
// pics: may this very call see page pictures (picsFor); the list of tools and a call that names no page: only a link
// that sees every page
const toolset = (link, pics = picsOf(link) === "all") => makeTools(A.defs, tabBackend({ scope: scopeOf(link), pictures: pics, level: picsOf(link) || "off" }),
  { route: "hosted", picturesAllowed: pics, picturesLevel: picsOf(link) || "off", encodePNG, lettering: A.lettering || null });
/** The picture right of one call (who_core.js picGate). A tool says in tools.json whether it hands out page pictures
 * ("pictures": "required" | "optional"; get_page_picture always did). A link that sees only the pages its agent
 * translates: the pages the call names are looked up in the opened project, and every one of them must be the agent's.
 * -> {refuse: true} | {allowed: bool} */
async function picsFor(link, tool, args) {
  const W = WC(), level = picsOf(link);
  const flag = A.defs.find((d) => d.name === tool)?.pictures || (tool === "get_page_picture" ? "required" : "");
  let job = null;
  if (level === "agent_pages" && flag) {
    const pid = W.projectOf(args);
    if (typeof pid === "string") { try { job = await cloudJob(pid); } catch (e) { job = null; } }
    if (job?.lock) job = null;
  }
  return W.picGate(flag, level, W.pagesOf(args), job);
}

// ---------------------------------------------------------------- making, changing, deleting a link
async function makeLink() {
  const msg = $q("#agent-make-msg");
  if (liveLinks().length >= A.maxLinks) { A.makeSay = () => at("make.max", { n: A.maxLinks }); if (msg) tSay(msg, A.makeSay); return; }
  A.makeSay = "";
  if (!A.room || !A.url) return;
  const label = short(($q("#agent-name")?.value || "").replace(/\s+/g, " ").trim(), 60) || `${at("agent.unknown")} ${A.links.size + 1}`;
  const scope = $q("#agent-scope")?.value || "*";
  const days = DAYS.includes(Number($q("#agent-life")?.value)) ? Number($q("#agent-life").value) : 30;
  const secret = b64url(crypto.getRandomValues(new Uint8Array(32)));   // 43 characters
  const hash = await sha256hex(secret), now = Date.now();
  const link = { lid: hash.slice(0, 16), hash, label, scope, pictures: !!$q("#agent-pics")?.checked, created: now, expires: now + days * 86400000, paused: false };
  await linkSave(link);
  A.links.set(link.lid, link);
  const token = `wtl1.${A.room}.${secret}`;
  // shown once, kept in memory only until the box closes or "Done"
  A.made = { lid: link.lid, label, address: `${A.url}/${token}` };
  sendLinks();
  tick();
  const nm = $q("#agent-name"); if (nm) nm.value = "";   // the next link starts with an empty name
  boxBuild();
}
async function linkChange(lid, patch) {
  const l = A.links.get(lid); if (!l) return;
  Object.assign(l, patch);
  try { await linkSave(l); } catch (e) { /* kept for this visit */ }
  renderLinks();
}
// 🤖 who translates (who_cloud.js: the consent step, the waiting project's line). Never a hash or a secret.
//   list()                      the live links: {lid, label, scope ("*" | ids), pictures (false | level), paused}
//   grant(lid, projectId, level) the person allowed it: the project joins the link's projects (a link for all projects
//                               stays as it is; nothing is ever widened to all) and its picture right becomes at least
//                               `level` ("agent_pages": only the pages its agent translates)
//   open()                      the 🤖 box
window.AgentLinks = {
  list: () => liveLinks().map((l) => ({ lid: l.lid, label: l.label, scope: scopeOf(l), pictures: picsOf(l), paused: !!(l.paused || A.paused) })),
  async grant(lid, projectId, level = "agent_pages") {
    const l = A.links.get(lid);
    if (!l || l.expires <= Date.now() || !ready()) throw new Error("no such link");
    const had = picsOf(l), want = level === "all" ? "all" : "agent_pages";
    const was = l.seen || 0;
    await linkChange(lid, { scope: WC().scopeAdd(l.scope, projectId), pictures: had === "all" || want === "all" ? "all" : "agent_pages" });
    // (the agent of this link was seen before: the project it may now work on knows it too)
    if (was && scopeOf(l) !== "*") { try { window.AgentPresence?.seen(projectId, was); } catch (e) { /* not loaded */ } }
  },
  open: () => boxOpen(),
};
async function linkDelete(lid) {
  const l = A.links.get(lid); if (!l) return;
  A.links.delete(lid); A.gone.add(lid); A.goneAt = Date.now();
  if (A.made?.lid === lid) A.made = null;
  sendLinks();   // the relay refuses that address from the next request on
  try { await linkDrop(lid); } catch (e) { /* gone from memory anyway */ }
  try { toast(tLater(at, "toast.deleted", { name: l.label })); } catch (e) { /* no toast area */ }
  boxBuild();
}

// ---------------------------------------------------------------- live line, highlight, activity
function touchOf(tool, a) {
  if (!tool) return { kind: "tools" };
  if (tool === "list_projects") return { kind: "list" };
  if (tool === "get_app_info") return { kind: "app" };
  if (typeof a.project_id !== "string") return null;
  return { kind: "project", project: a.project_id, page: a.page ?? null, line: Number.isInteger(a.line) ? a.line : null,
    lines: Array.isArray(a.lines) ? a.lines.map((x) => (x && typeof x === "object" ? x.line : x)).filter(Number.isInteger) : [] };
}
function touchText(t) {
  if (!t) return "";
  if (t.kind !== "project") return at({ tools: "what.tools", list: "what.list", app: "what.app" }[t.kind]);
  const title = projectTitle(t.project);   // the whole name (it wraps; the name cap keeps it bounded)
  if (t.page == null) return title;
  return t.line != null ? at("what.line", { title, page: t.page, line: t.line }) : at("what.page", { title, page: t.page });
}
function addAct(a) {
  const e = { at: new Date(), ...a };
  A.acts.unshift(e);
  if (A.acts.length > ACTS_MAX) A.acts.length = ACTS_MAX;
  renderActs();
  return e;
}
function live() {
  if (pressEnd()) { afterPress(live); return; }   // (web/app.js: its Pause button)
  let bar = $q("#agent-live");
  if (!bar) {
    bar = document.createElement("div"); bar.id = "agent-live"; bar.className = "agent-live"; bar.hidden = true;
    bar.setAttribute("role", "status");
    document.body.appendChild(bar);
  }
  const all = [...A.running.values()], r = all[all.length - 1];
  if (!r) { bar.hidden = true; bar.innerHTML = ""; return; }
  bar.innerHTML = `<span>${escH(r.name)} · ${escH(touchText(r.touch) || "…")}${all.length > 1 ? ` (+${all.length - 1})` : ""}</span>` +
    `<button class="ghost sm" id="agent-live-pause" title="${escH(at("tab.pauseAll"))}" aria-label="${escH(at("tab.pauseAll"))}"><svg class="ico" aria-hidden="true"><use href="#i-pause"/></svg></button>`;
  bar.hidden = false;
  $q("#agent-live-pause").onclick = () => pauseAll(true);
}
function hiStart(act) {
  if (act.touch?.kind !== "project") return;
  act.hi = { ...act.touch, until: Infinity };
  A.hi.push(act.hi); hiApply();
}
function hiEnd(act) {
  if (!act.hi) return;
  act.hi.until = Date.now() + HI_LINGER_MS;
  setTimeout(hiApply, HI_LINGER_MS + 50);
}
// the touched project's row; when it is the open project's shown page: the page and the touched lines (applied again on a
// short timer while something is highlighted, because the page redraws itself)
function hiApply() {
  const now = Date.now();
  A.hi = A.hi.filter((h) => h.until > now);
  document.querySelectorAll(".agent-hi").forEach((el) => el.classList.remove("agent-hi"));
  if (typeof MG === "undefined") return;
  for (const h of A.hi) {
    document.querySelectorAll("#mg-jobs li[data-id]").forEach((li) => { if (li.dataset.id === h.project) li.classList.add("agent-hi"); });
    if (MG.job?.id !== h.project || h.page == null) continue;
    const pages = MG.job.pages || [];
    const i = typeof h.page === "number" ? h.page - 1 : pages.findIndex((p) => p.name === String(h.page));
    if (i !== MG.page) continue;
    $q("#mg-stage")?.classList.add("agent-hi");
    for (const n of [h.line, ...(h.lines || [])].filter((x) => x != null))
      document.querySelectorAll(`#mg-units .mg-unit[data-u="${n}"], #mg-stage .mg-box[data-u="${n}"], #mg-stage .fr-box[data-u="${n}"]`).forEach((el) => el.classList.add("agent-hi"));
  }
}
setInterval(() => { if (A.hi.length) hiApply(); }, 300);

// ---------------------------------------------------------------- the wipe
/** Everything of the account leaves memory: sockets, links, the activity list; the links table is emptied. */
function agentWipe() {
  const s = A.sock, o = A.old;
  A.sock = null; A.old = null;
  for (const x of [s, o]) if (x?.welcomed && !x.dead) send(x, { t: "links", hashes: [] });   // the relay forgets the links now, not when its short memory of a closed tab runs out
  closeSock(s); closeSock(o);
  A.links.clear(); A.gone.clear(); A.acts = []; A.running.clear(); A.cancelled.clear(); A.hi = []; A.made = null;
  A.loaded = false; A.room = ""; A.relayRoom = ""; A.sentSig = null; A.paused = false;
  presenceTold();
  try { window.whoCloudWipe?.(); } catch (e) { /* not loaded */ }   // (the consent step names the links: closed with them)
  A.state = "off"; A.tries = 0; A.retryAt = 0;
  live(); hiApply();
  if (!$q("#agent-box")?.hidden) { try { ovClose("agent-box", false); } catch (e) { /* closed */ } }
  render();
  return linksClear();
}
window.agentWipe = agentWipe;
/** Before the page reloads after sign-out or "forget the key": the links table is emptied first. */
window.agentForget = () => agentWipe();

// ---------------------------------------------------------------- the 🤖 box
function projectOptions(sel) {
  const rows = projectRows();
  // a link whose project was deleted: said so (selected, not choosable), never shown as another project
  const gone = sel && sel !== "*" && rows.length > 0 && !rows.some((j) => j.id === sel)
    ? `<option value="${escH(sel)}" selected disabled>${escH(at("make.deleted"))}</option>` : "";
  return gone + rows.map((j) => `<option value="${escH(j.id)}"${j.id === sel ? " selected" : ""}>${escH(projectTitle(j.id))}</option>`).join("")
    + (rows.length ? "" : `<option value="" disabled>${escH(at("make.none"))}</option>`)
    + `<option value="*"${sel === "*" ? " selected" : ""}>${escH(at("make.all"))}</option>`;
}
/** A link's projects in its row: one project or all as before; several (added where the person gave pages to this
 * agent) as a count: choosing one project or all replaces the list. */
function scopeOptions(l) {
  const s = scopeOf(l);
  if (s === "*" || s.length === 1) return projectOptions(s === "*" ? "*" : s[0]);
  return `<option value="" selected disabled>${escH(tn("whoc.nProjects", s.length))}</option>` + projectOptions(null);
}
// the whole box: on opening, on a new language, after a link was made or deleted (the form keeps what was typed)
function boxBuild() {
  const box = $q("#agent-box");
  if (!box || box.hidden) return;
  const keep = { name: $q("#agent-name")?.value || "", scope: $q("#agent-scope")?.value, pics: !!$q("#agent-pics")?.checked, life: $q("#agent-life")?.value || "30" };
  const url = A.url, mk = A.made;
  const shown = box.querySelector(".ac-fold");   // the fold as left (its "toggle" event comes a task after the click)
  if (shown) A.acOpen = shown.open;
  const cur = keep.scope || (typeof MG !== "undefined" && MG.job ? MG.job.id : projectRows()[0]?.id || "*");
  const copy = at("made.copy");
  // the lines of "Set it up by hand": the new address once made, else its form (the secret part never shown again)
  const ex = mk ? mk.address : "<address>";
  // the address: a text to copy (wraps; on a phone its first two lines, tap to show all) and the main Copy under it
  const field = (id, lab, v) => `<div class="agent-addr ac-line"><span class="ac-addr-lab" id="${id}-lab">${escH(lab)}</span>${window.acClip ? window.acClip(v, id) : `<code id="${id}">${escH(v)}</code>`}<button type="button" class="ac-main ghost sm" data-ac-copy aria-describedby="${id}-lab">${escH(copy)}</button></div>`;
  const acT = window.acT || ((k) => k);   // (web/who_i18n.js; the page always loads it before this module starts)
  const fold = !url || !window.acFold ? "" : window.acFold(`<h4 class="ac-h">${escH(acT("ac.chatH"))}</h4>
      <ul class="ac-apps"><li><b>Claude</b> ${escH(acT("ac.chat.claude"))}</li><li><b>ChatGPT</b> ${escH(acT("ac.chat.gpt"))}</li>
        <li><b>${escH(acT("ac.gptDesk"))}</b>: ${escH(acT("ac.chat.gptDesk"))}</li></ul>
      <h4 class="ac-h">${escH(acT("ac.cmdH"))}</h4>
      ${window.acRows(window.acCmds({ address: ex }), copy)}
      <p class="ac-other">${escH(acT("ac.other"))}</p>`, A.acOpen);
  box.innerHTML = `<div class="overlay-box agent-box-in" role="dialog" aria-modal="true" aria-labelledby="agent-h2">
    <div class="overlay-head"><h2 id="agent-h2">${escH(at("box.h2"))}</h2><button class="ghost sm" id="agent-close">${escH(at("box.close"))}</button></div>
    <section class="agent-sec agent-connect"><h3>${escH(at("make.h3"))}</h3>
      ${url ? `<p class="ac-lead"><span aria-hidden="true">💬 </span>${escH(acT("ac.lead"))}</p>` : ""}
      ${mk ? `<div class="agent-made" id="agent-made"><h4>${escH(at("made.h3"))} · ${escH(mk.label)}</h4>
        ${field("agent-made-addr", at("made.addr"), mk.address)}
        <p class="agent-warn">${escH(at("made.warn"))}</p>
        <p class="ac-intro">${escH(acT("ac.sayIntro"))}</p>
        ${window.acLine ? window.acLine(acT("ac.say", { address: mk.address }), copy, "agent-made-say") : ""}
        <p class="agent-dim">${escH(at("how.s1"))}</p>
        <button class="ghost sm" id="agent-made-done">${escH(at("made.done"))}</button></div>${fold}` : ""}
      ${!url ? `<p class="agent-dim">${escH(at("make.noRelay"))}</p>` : `<div class="agent-form">
        <label>${escH(at("make.name"))} <input type="text" id="agent-name" maxlength="60" placeholder="${escH(at("make.namePh"))}" value="${escH(keep.name)}"></label>
        <label>${escH(at("make.project"))} <select id="agent-scope">${projectOptions(cur)}</select></label>
        <label class="inline"><input type="checkbox" id="agent-pics"${keep.pics ? " checked" : ""}> ${escH(at("make.pics"))}</label>
        <label>${escH(at("make.life"))} <select id="agent-life">${DAYS.map((d) => `<option value="${d}"${String(d) === keep.life ? " selected" : ""}>${escH(at("make.d" + d))}</option>`).join("")}</select></label>
        <button class="primary" id="agent-make">${escH(at("make.go"))}</button> <span class="agent-dim" id="agent-make-msg"></span></div>`}
      ${mk ? "" : fold}
    </section>
    <section class="agent-sec agent-see"><h3>${escH(at("see.h3"))}</h3><p>${escH(at("see.p1"))}</p><p>${escH(at("see.p2"))}</p>
      <p><b>${escH(at("see.p3"))}</b></p><p class="agent-dim">${escH(at("see.can"))}</p><p class="agent-dim">${escH(at("see.p4"))}</p></section>
    <section class="agent-sec"><h3>${escH(at("tab.h3"))}</h3><div id="agent-tabsec"></div></section>
    <section class="agent-sec"><h3>${escH(at("links.h3"))}</h3><div id="agent-links"></div></section>
    <section class="agent-sec"><h3>${escH(at("act.h3"))}</h3><div id="agent-actsec"></div></section>
  </div>`;
  $q("#agent-close").onclick = () => ovClose("agent-box");
  const mkb = $q("#agent-make"); if (mkb) mkb.onclick = () => { makeLink().catch(() => {}); };
  const dn = $q("#agent-made-done"); if (dn) dn.onclick = () => { A.made = null; boxBuild(); };
  // the Copy buttons (the address, the sentence, each line; web/who.js acCopyWire) and the fold's state while the box is open
  window.acCopyWire?.(box, (open) => { A.acOpen = open; }, at("made.copied"));
  tSay($q("#agent-make-msg"), A.makeSay || "");   // (the box drawn again: its last sentence in the page's language)
  renderLinks(); render();
}
function renderLinks() {
  presenceTold();
  const el = $q("#agent-links"); if (!el) return;
  const day = (ms) => { try { return new Date(ms).toLocaleDateString(agentLang()); } catch (e) { return new Date(ms).toISOString().slice(0, 10); } };
  const rows = [...A.links.values()].sort((a, b) => b.created - a.created).map((l) => `<li class="agent-link" data-lid="${escH(l.lid)}">
      <b>${escH(l.label)}</b> <span class="agent-dim">· ${escH(l.expires > Date.now() ? at("links.until", { date: day(l.expires) }) : at("links.expired"))}</span>
      ${l.paused ? `<span class="agent-tag">${escH(at("links.paused"))}</span>` : ""}
      <div class="agent-link-tools"><label class="inline">${escH(at("links.project"))} <select data-scope="${escH(l.lid)}">${scopeOptions(l)}</select></label>
      <label class="inline"><input type="checkbox" data-pics="${escH(l.lid)}"${picsOf(l) === "all" ? " checked" : ""}> ${escH(at("links.pics"))}</label>
      ${picsOf(l) === "agent_pages" ? `<span class="agent-tag agent-pics-some">${escH(t("whoc.picsTag"))} <button class="ghost sm" data-picsoff="${escH(l.lid)}" title="${escH(t("whoc.picsStop"))}" aria-label="${escH(t("whoc.picsStop"))}">✕</button></span>` : ""}
      <button class="ghost sm" data-pause="${escH(l.lid)}">${escH(at(l.paused ? "links.resume" : "links.pause"))}</button>
      <button class="ghost sm danger" data-del="${escH(l.lid)}">${escH(at("links.delete"))}</button></div></li>`).join("");
  el.innerHTML = rows ? `<ul class="agent-links">${rows}</ul>` : `<p class="agent-dim">${escH(at("links.none"))}</p>`;
  // (an empty value is a note row — "no project", "{n} projects" — never a choice: nothing changes, nothing widens)
  el.querySelectorAll("[data-scope]").forEach((s) => s.onchange = () => { if (s.value) linkChange(s.dataset.scope, { scope: s.value }); });
  el.querySelectorAll("[data-pics]").forEach((c) => c.onchange = () => linkChange(c.dataset.pics, { pictures: c.checked ? "all" : false }));
  el.querySelectorAll("[data-picsoff]").forEach((b) => b.onclick = () => linkChange(b.dataset.picsoff, { pictures: false }));
  el.querySelectorAll("[data-pause]").forEach((b) => b.onclick = () => { const l = A.links.get(b.dataset.pause); if (l) linkChange(l.lid, { paused: !l.paused }); });
  el.querySelectorAll("[data-del]").forEach((b) => b.onclick = () => linkDelete(b.dataset.del));
}
function renderActs() {
  const el = $q("#agent-actsec"); if (!el) return;
  const word = { done: "act.done", refused: "act.refused", running: "act.running", failed: "act.failed" };
  const rows = A.acts.map((a) => `<li class="agent-act s-${escH(a.state)}"><time>${a.at.toTimeString().slice(0, 8)}</time> <b>${escH(a.name)}</b> · <code>${escH(a.tool)}</code>` +
    `${a.touch ? ` · ${escH(touchText(a.touch))}` : ""} · <span class="agent-state">${escH(at(word[a.state] || "act.done"))}${a.code ? ` (${escH(a.code)})` : ""}</span>` +
    `${a.elsewhere ? ` <span class="agent-dim">· ${escH(at("act.elsewhere"))}</span>` : ""}</li>`).join("");
  el.innerHTML = rows ? `<ul class="agent-acts" id="agent-acts">${rows}</ul>` : `<p class="agent-dim">${escH(at("act.none"))}</p>`;
}
// the parts that change while the box is open: the button, this tab's state, the activity
function render() {
  if (pressEnd()) { afterPress(render); return; }   // (web/app.js)
  // the top bar's "My AI Agent" button (web/agent_status.js) reads this tab's state through window.agentState
  try { window.agentStatusPaint?.(); } catch (e) { /* agent_status.js not loaded */ }
  const el = $q("#agent-tabsec");
  if (el) {
    const has = liveLinks().length > 0;
    const st = !has ? at("tab.off") : A.state === "exec" ? at("tab.exec") : A.state === "watch" ? at("tab.watch")
      : A.state === "wait60" ? at("tab.wait60") : A.state === "retry" ? at("tab.retry", { s: Math.max(1, Math.round((A.retryAt - Date.now()) / 1000)) })
      : at("tab.connecting");
    el.innerHTML = `<p id="agent-tab-state" data-state="${escH(has ? A.state : "off")}">${escH(st)}</p>` +
      (A.paused ? `<p class="agent-warn">${escH(at("tab.paused"))}</p>` : "") +
      `<button class="ghost sm" id="agent-pause-all">${escH(at(A.paused ? "tab.resumeAll" : "tab.pauseAll"))}</button>` +
      (A.state === "watch" && has ? ` <button class="ghost sm" id="agent-take">${escH(at("tab.take"))}</button>` : "");
    $q("#agent-pause-all").onclick = () => pauseAll(!A.paused);
    const tk = $q("#agent-take"); if (tk) tk.onclick = () => { if (A.sock) send(A.sock, { t: "take" }); };
  }
  renderActs();
}
function boxOpen() {
  const box = $q("#agent-box"); if (!box) return;
  ovOpen("agent-box");
  boxBuild();
  ovFocusables(box)[0]?.focus();
}

// ---------------------------------------------------------------- the watch: page state -> button, links, socket, wipe
async function loadLinks() {
  if (A.loading || A.loaded) return;
  A.loading = true;
  const epoch = CLOUD.epoch;
  try {
    const room = (await sha256hex("willtoon-room.1:" + cloudUser())).slice(0, 32);   // spec §1
    const { list, paused } = await linksLoad(room);
    if (CLOUD.epoch !== epoch || !ready()) return;
    A.room = room; A.links = new Map(list.map((l) => [l.lid, l])); A.loaded = true;
    if (paused) A.paused = true; else if (A.paused) pausedSave(true);   // (a ⏸ pressed before the table was read stays)
    renderLinks(); render();
  } catch (e) { /* no IndexedDB here (a private window may refuse it): links work for this visit only */
    if (CLOUD.epoch === epoch) { A.room = (await sha256hex("willtoon-room.1:" + cloudUser())).slice(0, 32); A.loaded = true; }
  } finally { A.loading = false; }
}
function tick() {
  const btn = $q("#agent-btn");
  // the local app: the button always shows once the page has started (web/agent_status.js; its click opens Settings)
  if (!pageOn()) {
    if (btn && btn.hidden && typeof APP !== "undefined" && APP.started) { btn.hidden = false; try { window.agentStatusPaint?.(); } catch (e) { /* not loaded */ } }
    return;
  }
  // another account, or this one left (cloudWipe raised the epoch): nothing of the last one stays
  if (A.epoch !== null && (A.epoch !== CLOUD.epoch || (A.user && A.user !== CLOUD.user))) agentWipe();
  A.epoch = CLOUD.epoch; A.user = CLOUD.user;
  const ok = ready();
  if (btn) btn.hidden = !ok;
  if (!ok) {
    if (A.sock || A.old) { closeSock(A.sock); closeSock(A.old); A.sock = A.old = null; A.state = "off"; }
    if (!$q("#agent-box")?.hidden) { try { ovClose("agent-box", false); } catch (e) { /* closed */ } }
    return;
  }
  if (!A.loaded) { loadLinks(); return; }
  const url = relayUrl();
  if (url !== A.url) { A.url = url; A.tabUrl = url ? tabUrlOf(url) : ""; if (A.sock) { closeSock(A.sock); A.sock = null; } boxBuild(); }
  if (!wanted()) {
    // the last link went: the socket stays a minute (the relay tells that agent its address is not known here, not "open a
    // tab"), then closes once nothing of it is in flight
    if (A.sock && ready() && A.goneAt && Date.now() - A.goneAt < GONE_GRACE_MS) return;
    if ((A.sock && !A.sock.inflight.size) || A.old) { closeSock(A.sock); closeSock(A.old); A.sock = A.old = null; A.state = "off"; render(); }
    return;
  }
  // a link ran out: the relay learns the smaller set
  if (A.sock?.welcomed && A.sentSig !== null && A.sentSig !== liveLinks().map((l) => l.hash).join(",")) sendLinks();
  // a refreshed sign-in (Supabase TOKEN_REFRESHED): a new socket with a new ticket (its end is the new sign-in's); the
  // old one hands over and closes
  if (A.sock && A.sock.welcomed && !A.old && A.sock.token !== cloudToken()) { A.old = A.sock; A.sock = null; }
  if (!A.sock && Date.now() >= A.retryAt) connect();
  else if (A.state === "retry") render();
}

async function start() {
  try {
    const r = await fetch(new URL("./mcp/tools.json", import.meta.url));
    const j = await r.json();
    A.defs = Array.isArray(j) ? j : j.tools || [];
  } catch (e) { A.defs = null; }
  // 🤖 the lettering guide the agent's lettering tools hand out (web/mcp/lettering.json; a release without it: none)
  try { const r = await fetch(new URL("./mcp/lettering.json", import.meta.url)); A.lettering = r.ok ? await r.json() : null; } catch (e) { A.lettering = null; }
  const btn = $q("#agent-btn");
  if (btn) btn.onclick = () => { if (pageOn()) boxOpen(); };
  const box = $q("#agent-box");
  if (box) box.onclick = (e) => { if (e.target === box) ovClose("agent-box"); };
  // the secret leaves memory when the box closes (app.js OV.onClose)
  if (typeof OV !== "undefined") OV.onClose["agent-box"] = () => { A.made = null; A.copied = ""; };
  // the page's language changed (web/i18n.js setUiLang sets <html lang>): every built word again
  new MutationObserver(() => { boxBuild(); render(); live(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  tick();
  setInterval(tick, 500);
}
// a read-only look for tests and the person's own console: states and counts, never a secret, a line or a name
window.agentState = () => ({ state: A.state, role: A.sock?.role || "", url: A.url, room: A.room, relayRoom: A.relayRoom, links: liveLinks().length,
  linksOk: A.linksOk, acts: A.acts.length, running: A.running.size, paused: A.paused, loaded: A.loaded });
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
