// SPDX-License-Identifier: AGPL-3.0-only
// A client address (Cloudflare's CF-Connecting-IP) as the network it counts for. One line usually gets a whole IPv6 /64,
// so every per-address count keys an IPv6 address by its /64 (changing the last 64 bits gives nothing): the free
// allowance's network cap (freeguard.js) and every per-address rate limit (src/index.js RATE_IP, RATE_CLAIM and
// RATE_WEBHOOK, contact.js RATE_CONTACT, seller.js RATE_SELLER, deploy/relay RATE_IP). No imports: the relay Worker
// imports it too.

/** The 8 groups of an IPv6 address as numbers, or null (an IPv4 tail is taken in). */
function v6Groups(s) {
  let t = s.toLowerCase().replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  const v4 = /(\d{1,3}(?:\.\d{1,3}){3})$/.exec(t);
  if (v4) {
    const b = v4[1].split(".").map(Number);
    if (b.some((x) => x > 255)) return null;
    t = t.slice(0, -v4[1].length) + ((b[0] << 8) | b[1]).toString(16) + ":" + ((b[2] << 8) | b[3]).toString(16);
  }
  if (!/^[0-9a-f:]+$/.test(t) || (t.match(/::/g) || []).length > 1) return null;
  const [head, tail] = t.includes("::") ? t.split("::") : [t, null];
  const h = head ? head.split(":") : [];
  const tl = tail === null ? [] : tail ? tail.split(":") : [];
  const fill = tail === null ? 0 : 8 - h.length - tl.length;
  if (fill < (tail === null ? 0 : 1) || h.length + tl.length + fill !== 8) return null;
  const all = [...h, ...Array(fill).fill("0"), ...tl];
  if (all.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return all.map((g) => parseInt(g, 16));
}

/**
 * The network a client address counts for: IPv4 -> "a.b.c.d/32"; IPv6 -> its first 64 bits "xxxx:xxxx:xxxx:xxxx::/64"
 * (one subscriber's line usually gets a whole /64, so changing the last 64 bits gives nothing); an IPv4-mapped IPv6
 * address counts as its IPv4 address. -> null for anything else.
 */
export function ipNetwork(ip) {
  const s = String(ip || "").trim();
  const m4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  if (m4) {
    const b = m4.slice(1).map(Number);
    return b.some((x) => x > 255) ? null : `${b.join(".")}/32`;
  }
  if (!s.includes(":")) return null;
  const g = v6Groups(s);
  if (!g) return null;
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff)   // ::ffff:a.b.c.d
    return `${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}/32`;
  return g.slice(0, 4).map((x) => x.toString(16).padStart(4, "0")).join(":") + "::/64";
}

/**
 * A client address's rate-limit key: an IPv4 address as it is, an IPv6 address as its /64 (ipNetwork: changing the last
 * 64 bits gives nothing), an IPv4-mapped one as its IPv4 address; "-" when there is none or it is unreadable.
 */
export function rateKeyOf(ip) {
  const n = ipNetwork(ip);
  return n ? n.replace(/\/32$/, "") : "-";
}
