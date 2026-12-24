// SPDX-License-Identifier: AGPL-3.0-only
// src/netkey.js: a client address as its network and its rate-limit key, used by every per-address count of both
// Workers; and no route builds a per-address key from the raw address. Made-up documentation addresses only.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { ipNetwork, rateKeyOf } from "../src/netkey.js";
import * as FG from "../src/freeguard.js";

const SRC = new URL("../src/", import.meta.url);
const RELAY_SRC = new URL("../../relay/src/", import.meta.url);

test("rateKeyOf: IPv4 as it is, IPv6 by its /64, IPv4-mapped IPv6 as its IPv4; none or unreadable = '-'", () => {
  const table = [
    ["203.0.113.7", "203.0.113.7"], [" 203.0.113.7 ", "203.0.113.7"], ["::ffff:203.0.113.7", "203.0.113.7"],
    ["::ffff:cb00:7107", "203.0.113.7"],
    ["2001:db8:1:2::1", "2001:0db8:0001:0002::/64"], ["2001:DB8:1:2:ffff:ffff:ffff:ffff", "2001:0db8:0001:0002::/64"],
    ["[2001:db8:1:2::1]", "2001:0db8:0001:0002::/64"], ["fe80::1%eth0", "fe80:0000:0000:0000::/64"],
    ["::1", "0000:0000:0000:0000::/64"],
    ["", "-"], [null, "-"], [undefined, "-"], ["not-an-address", "-"], ["256.1.1.1", "-"], ["1.2.3", "-"],
    ["2001:db8::1::2", "-"], ["12345::", "-"], ["1:2:3:4:5:6:7:8:9", "-"],
  ];
  for (const [raw, want] of table) assert.equal(rateKeyOf(raw), want, String(raw));
  assert.equal(ipNetwork("203.0.113.7"), "203.0.113.7/32");
  assert.equal(ipNetwork("2001:db8:1:2::1"), "2001:0db8:0001:0002::/64");
});

test("one implementation: freeguard.js re-exports netkey.js's; netkey.js imports nothing (the relay Worker imports it)", () => {
  assert.equal(FG.ipNetwork, ipNetwork);
  assert.equal(FG.rateKeyOf, rateKeyOf);
  assert.ok(!/^\s*import\b/m.test(fs.readFileSync(new URL("netkey.js", SRC), "utf8")));
  assert.match(fs.readFileSync(new URL("index.js", RELAY_SRC), "utf8"), /^import \{[^}]*\brateKeyOf\b[^}]*\} from "\.\.\/\.\.\/worker\/src\/netkey\.js";$/m);
});

test("no per-address key from the raw address: every key built from an address goes through rateKeyOf", () => {
  const files = [...fs.readdirSync(SRC).filter((f) => f.endsWith(".js")).map((f) => new URL(f, SRC)),
    ...fs.readdirSync(RELAY_SRC).filter((f) => f.endsWith(".js")).map((f) => new URL(f, RELAY_SRC))];
  let keyed = 0;
  for (const f of files) {
    const text = fs.readFileSync(f, "utf8");
    // a key template whose value is the address: `<word>:${ip…}`
    for (const m of text.matchAll(/`[a-z]+:\$\{([^}]*)\}`/g)) {
      if (!/\bip\b/.test(m[1])) continue;
      keyed++;
      assert.match(m[1], /^rateKeyOf\(ip\)$/, `${f.pathname.split("/").slice(-3).join("/")}: ${m[0]}`);
    }
  }
  assert.equal(keyed, 9, "ip / claim / seller / waitlist-link RATE_IP and RATE_WEBHOOK in index.js, RATE_SELLER, RATE_CONTACT, "
    + "RATE_WAITLIST, the relay's RATE_IP");
});
