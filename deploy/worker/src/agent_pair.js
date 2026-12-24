// SPDX-License-Identifier: AGPL-3.0-only
// POST /api/agent/pair (deploy/relay/DESIGN.md §5): before its tab attaches to the agent relay, the signed-in page asks
// here for a one-time pairing ticket. The relay never sees the page's sign-in, which this Worker takes for every route:
//   - the Worker makes the ticket wtp1.<room>.<secret> (32 random bytes) and tells the user's room at the relay, through
//     the service binding RELAY_PAIR (the relay's Pairing entrypoint, deploy/relay/src/worker.js, which no address leads
//     to), the user id, the sign-in's end (the token's exp) and the SHA-256 of the secret, never the sign-in or the secret;
//   - the tab gets the ticket and shows it to the relay once, in its WebSocket sub-protocol list; the room takes the user
//     and the sign-in's end from what this Worker announced for that hash, for one attach within a minute.
// A ticket is no sign-in: no route of this Worker takes one (auth.js verifyJwt reads only a signed JWT), so nothing the
// relay receives (the ticket, its hash, the user id, the end time) lets anyone call this API as the user.
import { err, json, logLine, NO_CACHE } from "./http.js";

export const TICKET_S = 60;   // the relay's room keeps a ticket this long (deploy/relay/src/room.js LIMITS.ticketMs)
const ROOM_RE = /^[0-9a-f]{32}$/;
const LEFT_MIN_S = 30;        // a sign-in that ends sooner gets no ticket: the page refreshes it first (401, as any route)

const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function sha256Hex(text) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * The ticket for the signed-in user (cx.user, cx.exp: the checked sign-in's sub and exp).
 * -> 200 {ticket: "wtp1.<room>.<secret>", expires_in: TICKET_S} (no-store) |
 *    401 signin_invalid (the sign-in ends within LEFT_MIN_S) | 503 agent_unpaired (no binding) | 503 relay_down
 */
export async function pairTicket(cx) {
  const bind = cx.env.RELAY_PAIR;
  if (!bind || typeof bind.pair !== "function") {
    logLine("alarm: agent pairing asked without the RELAY_PAIR binding (deploy/worker/wrangler.toml [[services]])");
    throw err(503, "agent_unpaired", "the agent relay is not connected to this service yet");
  }
  if (!(Number(cx.exp) - cx.nowS() > LEFT_MIN_S)) throw err(401, "signin_invalid", "please sign in again (the sign-in is about to end)");
  const secret = b64url(crypto.getRandomValues(new Uint8Array(32)));
  let r;
  try {
    r = await bind.pair({ user: cx.user, exp: Number(cx.exp), hash: await sha256Hex(secret) });
  } catch (e) {
    logLine("agent pairing failed", (e && e.name) || "error");
    throw err(503, "relay_down", "the agent relay did not answer; try again in a minute");
  }
  if (!r || typeof r.room !== "string" || !ROOM_RE.test(r.room)) {
    logLine("agent pairing failed", "answer");
    throw err(503, "relay_down", "the agent relay did not answer; try again in a minute");
  }
  return json({ ticket: `wtp1.${r.room}.${secret}`, expires_in: TICKET_S }, 200, NO_CACHE);
}
