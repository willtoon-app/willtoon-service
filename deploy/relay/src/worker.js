// SPDX-License-Identifier: AGPL-3.0-only
// The relay's entry for Cloudflare (wrangler.toml `main`): the public handler of index.js (/mcp, /mcp/<token>, /tab) as
// the default export, the TabRoom class (Durable Object), and Pairing: a named entrypoint (Cloudflare "Service bindings",
// named WorkerEntrypoint classes) that only a Worker with a service binding naming it can call. No address of the relay
// leads to it; the API Worker's binding RELAY_PAIR (deploy/worker/wrangler.toml [[services]], entrypoint = "Pairing") is
// the one that does. Through it the API Worker announces a tab's one-time pairing ticket (index.js pairTab: the user id,
// the sign-in's end and the ticket's SHA-256), so the relay never receives the page's sign-in (DESIGN.md §5).
// The tests import index.js (plain Node has no "cloudflare:workers"); this file adds nothing but the entrypoint.
import { WorkerEntrypoint } from "cloudflare:workers";
import handler, { TabRoom, pairTab } from "./index.js";

export { TabRoom };

export class Pairing extends WorkerEntrypoint {
  /** {user, exp, hash} -> {room} (index.js pairTab). */
  async pair(p) {
    return pairTab(this.env, p);
  }
}

export default handler;
