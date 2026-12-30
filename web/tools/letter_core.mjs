// SPDX-License-Identifier: AGPL-3.0-only
// "Put text into bubbles" (web/en/tools/text-into-bubbles.html), the thinking part: which bubble lies under a finger, and how
// words sit best in it. No network, no page: numbers in, numbers out, so that tests can call it.
//   bubbleAt(px, w, h, x, y, ref)  -> null, or { paper, x0, y0, g, W, H, S }: S = the bubble's inside, a mask of W x H, one
//                                     cell of it g pixels wide, its corner at x0, y0; ink = the pixels of the words in it
//                                     (px is RGBA as a canvas gives it)
//   anyBubble(px, w, h, ref)       -> is there a bubble anywhere? A quick look at a small copy: a photo has none
//   sure(b, told)                  -> is that find a bubble without anybody pointing at it? (a sky or a wall in a photo is not); told = somebody did
//   wipe(px, w, h, ink, all, soft) -> takes the pixels of ink out of px and puts the paper back; the mask of what it changed
//   shapeOf(S, W, H)               -> the same inside made ready for fit()
//   BOX                            -> such a shape for words without a bubble: a lying box
//   split(text)                    -> the pieces a line may be broken between: [{ t, gap, br }]
//   fit(words, shape, cap)         -> { size, most, lines: [{ words, y }] } in the shape's own cells, from its middle
"use strict";
import { grow, pieces } from "./empty_core.mjs";

const FAR = 36;                                                   // a channel may differ this much and still be the same paper

/** Distance of every 1 to the nearest 0 (outside the mask counts as 0), in cells. */
function depth(m, w, h, out = 0) {
  const d = new Float32Array(m.length), at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? out : d[y * w + x]), D = 1.4;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (m[i]) d[i] = Math.min(at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + D, at(x + 1, y - 1) + D); }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (m[i]) d[i] = Math.min(d[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + D, at(x - 1, y + 1) + D); }
  return d;
}

/** The connected piece of the cells with yes(i), from cell s on (4 neighbours); it stops when it has more than `most`. */
function flood(yes, w, h, s, most = 1e9) {
  const on = new Uint8Array(w * h); let stack = new Int32Array(4096), k = 1, n = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
  on[s] = 1; stack[0] = s;
  while (k && n <= most) {
    if (k + 4 > stack.length) { const more = new Int32Array(stack.length * 2); more.set(stack); stack = more; }
    const i = stack[--k], x = i % w, y = (i - x) / w;
    n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    if (x > 0 && !on[i - 1] && yes(i - 1, i)) { on[i - 1] = 1; stack[k++] = i - 1; }
    if (x < w - 1 && !on[i + 1] && yes(i + 1, i)) { on[i + 1] = 1; stack[k++] = i + 1; }
    if (y > 0 && !on[i - w] && yes(i - w, i)) { on[i - w] = 1; stack[k++] = i - w; }
    if (y < h - 1 && !on[i + w] && yes(i + w, i)) { on[i + w] = 1; stack[k++] = i + w; }
  }
  return { on, n, x0, y0, x1, y1 };
}

/** The cell nearest to x, y with yes(i), at most r away; -1 = none. */
function nearest(yes, w, h, x, y, r) {
  x = Math.max(0, Math.min(w - 1, Math.round(x))); y = Math.max(0, Math.min(h - 1, Math.round(y)));
  if (yes(y * w + x)) return y * w + x;
  let best = -1, far = r * r + 1;
  for (let b = Math.max(0, Math.floor(y - r)); b <= Math.min(h - 1, y + r); b++) for (let a = Math.max(0, Math.floor(x - r)); a <= Math.min(w - 1, x + r); a++) {
    const d = (a - x) ** 2 + (b - y) ** 2; if (d < far && yes(b * w + a)) { far = d; best = b * w + a; }
  }
  return best;
}

/** How much of the smallest bulging outline around the mask is filled: 1 for an ellipse or a box, less for anything ragged. */
function solid(on, w, b, n) {
  const L = [], R = [], turn = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const add = (list, p, s) => { while (list.length > 1 && s * turn(list.at(-2), list.at(-1), p) >= 0) list.pop(); list.push(p); };
  for (let y = b.y0; y <= b.y1; y++) {
    let l = b.x0, r = b.x1; while (l <= r && !on[y * w + l]) l++; while (r >= l && !on[y * w + r]) r--;
    if (l > r) continue;
    for (const e of [y, y + 1]) { add(L, [l, e], 1); add(R, [r + 1, e], -1); }
  }
  let a = 0; const all = [...L, ...R.reverse()];
  all.forEach((p, i) => { const q = all[(i + 1) % all.length]; a += p[0] * q[1] - q[0] * p[1]; });
  return n / Math.max(1, Math.abs(a) / 2);
}

/** Every cell of `m` made of k x k cells of the finer mask: 1 only when all of them are, so that no thin line is lost. */
function coarser(m, w, h, k) {
  const W = Math.ceil(w / k), H = Math.ceil(h / k), out = new Uint8Array(W * H).fill(1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!m[y * w + x]) out[Math.floor(y / k) * W + Math.floor(x / k)] = 0;
  return { m: out, W, H };
}

/** The commonest colour of the pixels that each(add) hands over. */
function commonest(px, each) {
  const count = new Map(); let best = null;
  each((q) => { q *= 4; const k = (px[q] + 8 >> 4) << 10 | (px[q + 1] + 8 >> 4) << 5 | (px[q + 2] + 8 >> 4), c = count.get(k) || [0, 0, 0, 0]; c[0]++; c[1] += px[q]; c[2] += px[q + 1]; c[3] += px[q + 2]; count.set(k, c); });
  for (const c of count.values()) if (!best || c[0] > best[0]) best = c;
  return best && [1, 2, 3].map((i) => best[i] / best[0]);
}
const alike = (px, c, d) => (i) => { i *= 4; return Math.abs(px[i] - c[0]) <= d && Math.abs(px[i + 1] - c[1]) <= d && Math.abs(px[i + 2] - c[2]) <= d; };

/** The colours the paper under the finger may have: the pixel's own, then the commonest around it (the finger may be on a letter). */
function papers(px, w, h, x, y, u) {
  const out = [];
  for (const r of [2, 9 * u, 26 * u]) {
    const R = Math.max(2, Math.round(r)), p = commonest(px, (add) => { for (let b = Math.max(0, y - R); b <= Math.min(h - 1, y + R); b++) for (let a = Math.max(0, x - R); a <= Math.min(w - 1, x + R); a++) if ((a - x) ** 2 + (b - y) ** 2 <= R * R + 1) add(b * w + a); });
    if (!out.some((o) => o.every((v, i) => Math.abs(v - p[i]) < 14))) out.push(p);
  }
  return out;
}

export function bubbleAt(px, w, h, x, y, ref) {
  x = Math.max(0, Math.min(w - 1, Math.floor(x))); y = Math.max(0, Math.min(h - 1, Math.floor(y)));
  const u = ref / 1000;
  let b = null; for (const paper of papers(px, w, h, x, y, u)) if ((b = inside(px, w, h, x, y, u, ref, paper))) break;
  // nothing, or something that could be a letter itself (or several that touch, or the hole of an O): is it one of a heavy word?
  return !b || (!b.heavy && b.area < 0.08 * ref * ref && (b.full < 0.98 || Math.max(b.W, b.H) * b.g < 0.2 * ref) && !written(b, u)) ? around(px, w, h, x, y, u, ref, b) || b : b;
}

/** Is there a bubble anywhere on the picture? Asked with the colour right there: first in the middle of every closed light patch of a bubble's size (its line
 *  closes it), the fullest first, then at points not further apart than a bubble is wide (points on letters miss, the ones beside them do not).
 *  Stricter than a tap, for nobody pointed at it: see sure(). px: a small copy, ref about 500. When the time is up nobody knows: then it is a page, as always. */
export function anyBubble(px, w, h, ref, most = 700) {
  const step = 0.055 * ref, u = ref / 1000, seen = new Uint8Array(w * h), end = Date.now() + most, asked = (i) => {   // seen: a coloured patch that was none; a second point in it need not ask again
    const q = i * 4; if (seen[i]) return false;
    const b = inside(px, w, h, i % w, Math.floor(i / w), u, ref, [px[q], px[q + 1], px[q + 2]], false, seen); return !!b && b.area > 0.0025 * ref * ref && Math.min(...b.paper) >= 100 && sure(b);   // light paper: a night sky with stars or a pinboard is no page (a tap in a dark bubble still finds it)
  };
  const light = new Uint8Array(w * h); for (let i = 0; i < light.length; i++) light[i] = Math.min(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]) >= 196 ? 1 : 0;
  const { lab, list } = pieces(light, w, h), full = (o) => o.n / ((o.x1 - o.x0 + 1) * (o.y1 - o.y0 + 1)), first = list.map((o, k) => ({ ...o, k: k + 1 })).filter((o) => o.n > 0.002 * ref * ref && o.n < 0.14 * w * Math.min(h, 1.5 * w) && full(o) > 0.4).sort((a, b) => full(b) - full(a)).slice(0, 40);
  for (const o of first) {
    const y = (o.y0 + o.y1) >> 1, c = (o.x0 + o.x1) >> 1; let i = -1; for (let d = 0; d <= o.x1 - o.x0 && i < 0; d++) for (const x of [c - d, c + d]) if (x >= 0 && x < w && lab[y * w + x] === o.k) i = y * w + x;
    if (i >= 0 && asked(i)) return true; if (Date.now() > end) return true;
  }
  for (let y = step / 2, row = 0; y < h; y += step, row++) for (let x = row % 2 ? step : step / 2; x < w; x += step) { if (Date.now() > end) return true; if (asked(Math.floor(y) * w + Math.floor(x))) return true; }
  return false;
}
/** Is what bubbleAt() found a bubble even if nobody says so: a line around it, and in it a few letters or clean white paper?
 *  told: a finger is on it. Then a looser line will do, but only around a word. */
export function sure(b, told) {
  if (b.heavy) return true; const ink = b.ink.reduce((n, v) => n + v, 0) / b.area, bits = (more) => pieces(b.ink, b.W * b.g, b.H * b.g, true).list.filter((o) => o.n > more).length;
  if (told && b.full >= 0.85 && b.line >= 0.6 && Math.min(...b.paper) >= 100 && ink > 0.03 && ink < 0.45 && bits(6) > 4) return true;
  if (b.full < 0.93 || b.line < 0.85) return false; if (ink < 0.005) return Math.min(...b.paper) >= 245;
  return ink > 0.06 && ink < 0.4 && bits(3) > 3;
}

/** Is there writing in the bubble? A letter has a hole or two (O, B), a few that touch have a big one among them. */
function written(b, u) {
  const L = pieces(b.ink, b.W * b.g, b.H * b.g, true).list.filter((o) => o.n > 8 * u * u), size = Math.min(b.W, b.H) * b.g;
  return L.length > (b.full >= 0.98 ? 2 : 4) && !L.some((o) => Math.max(o.x1 - o.x0, o.y1 - o.y0) >= 0.35 * size && b.full < 0.98);
}

/** From the even patch under the finger outwards (the hole of a letter, the letter, the paper): the bubble whose words these are, or null. */
function around(px, w, h, x, y, u, ref, was) {
  let s = y * w + x, c = commonest(px, (add) => { for (let b = Math.max(0, y - 2); b <= Math.min(h - 1, y + 2); b++) for (let a = Math.max(0, x - 2); a <= Math.min(w - 1, x + 2); a++) add(b * w + a); });
  for (let step = 0; step < 3; step++) {
    const yes = alike(px, c, FAR), from = nearest(yes, w, h, s % w, Math.floor(s / w), 3 * u + 2); if (from < 0) return null;
    const P = flood(yes, w, h, from, 0.08 * ref * ref), a = P.x1 - P.x0 + 1, b = P.y1 - P.y0 + 1;
    if (P.n > 0.08 * ref * ref || Math.min(a, b) > 0.25 * ref || Math.max(a, b) > 0.6 * ref) return null;   // more than a word
    const e = Math.ceil(3 * u) + 2, X = Math.max(0, P.x0 - e), Y = Math.max(0, P.y0 - e), W = Math.min(w, P.x1 + e + 1) - X, H = Math.min(h, P.y1 + e + 1) - Y, on = new Uint8Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) on[j * W + i] = P.on[(Y + j) * w + X + i];
    const far = grow(on, W, H, e), close = grow(on, W, H, e - 2), ring = []; for (let q = 0; q < far.length; q++) if (far[q] && !close[q]) ring.push((Y + Math.floor(q / W)) * w + X + q % W);
    const own = alike(px, c, 90); c = commonest(px, (add) => ring.forEach((q) => { if (!own(q)) add(q); })); if (!c) return null;   // (the letters beside it stand close)
    s = ring.find(alike(px, c, FAR)); if (s === undefined) return null;
    const r = inside(px, w, h, s % w, Math.floor(s / w), u, ref, c, true), i = r && Math.floor((x - r.x0) / r.g), j = r && Math.floor((y - r.y0) / r.g);
    if (r && i >= 0 && j >= 0 && i < r.W && j < r.H && r.S[j * r.W + i] && r.area > 1.25 * a * b && (r.heavy || (!was && Math.min(...c) >= 196))) return r;
  }
  return null;
}

function inside(px, w, h, x, y, u, ref, c, quick, seen) {
  const near = (i) => { i *= 4; return Math.abs(px[i] - c[0]) <= FAR && Math.abs(px[i + 1] - c[1]) <= FAR && Math.abs(px[i + 2] - c[2]) <= FAR; };
  const s = nearest(near, w, h, x, y, 24 * u); if (s < 0) return null;
  const like = (i, j, d) => Math.abs(px[i] - px[j]) <= d && Math.abs(px[i + 1] - px[j + 1]) <= d && Math.abs(px[i + 2] - px[j + 2]) <= d;
  const shade = (i) => { i *= 4; return Math.abs(px[i] - c[0]) <= 2.2 * FAR && Math.abs(px[i + 1] - c[1]) <= 2.2 * FAR && Math.abs(px[i + 2] - c[2]) <= 2.2 * FAR; };
  // the same colour, or a shade that comes so softly that neither the pixel before nor the four before it differ much
  const P = flood((i, from) => near(i) || (shade(i) && like(i * 4, from * 4, 5) && like(i * 4, (from + 4 * (from - i)) * 4, 9)), w, h, s);
  if (P.n < 500 * u * u) return null;
  const page = w * Math.min(h, 1.5 * w), light = Math.min(...c) >= 196 && Math.max(...c) - Math.min(...c) <= 44, own = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11, dark = own < 90;
  if (seen && !light) for (let i = 0; i < seen.length; i++) if (P.on[i]) seen[i] = 1;
  if (!light && P.n > 0.09 * page) return null;                   // a sky, a road: speech() would say no after a long look
  const loud = shout(); if (loud || (quick && !light)) return loud;
  const wide = look(0); if (!light || quick) return wide;
  // nothing, or a big place (a white panel?): is there a bubble in it whose line is drawn in dashes, or has a gap?
  return P.n > 0.03 * page && (!wide || wide.area > 0.03 * page) && (look(1) || look(2)) || wide;

  /** Words as heavy as in "STOP!!": one by one their letters are too big and too full to pass for words (see bulge). So the bubble is
   *  judged as a whole: a closed form with a line around it, and all that stands in it is of one even colour, in the middle,
   *  and nowhere thicker than a stroke is (a head, a cat, a black box is). */
  function shout() {
    const p = { x0: P.x0, y0: P.y0, w: P.x1 - P.x0 + 1, h: P.y1 - P.y0 + 1 }, most = (light ? 0.14 : 0.07) * page;
    if (Math.min(p.w, p.h) < 40 * u || P.n > most || p.w * p.h > 2 * most) return null;
    const g = Math.max(1, Math.ceil(Math.max(p.w, p.h) / 420)), { m, W, H } = coarse(p, g), { lab, list } = pieces(m.map((v) => v ^ 1), W, H, true);
    const holes = list.map((o) => o.x0 > 0 && o.y0 > 0 && o.x1 < W - 1 && o.y1 < H - 1); if (list.length > 600 || !list.some((o, i) => holes[i] && (quick || !small(o, g)))) return null;
    const S = m.slice(), ink = new Uint8Array(W * H), at = (q) => (p.y0 + Math.min(p.h - 1, Math.floor(q / W) * g + (g >> 1))) * w + p.x0 + Math.min(p.w - 1, (q % W) * g + (g >> 1)), not = []; let n = 0, x0 = W, x1 = 0, y0 = H, y1 = 0, size = 0, all = 0;
    for (let q = 0; q < S.length; q++) { if (lab[q] && holes[lab[q] - 1]) { S[q] = 1; if (!near(at(q))) not.push(q); } n += S[q]; }
    const full = solid(S, W, { x0: 0, y0: 0, x1: W - 1, y1: H - 1 }, n); if (full < 0.86 || n * g * g > most || P.n < 0.25 * n * g * g || !not.length) return null;   // (little paper: a frame, not a bubble)
    const one = commonest(px, (add) => not.forEach((q) => add(at(q)))), same = alike(px, one, 48); let even = 0; for (const q of not) if (same(at(q))) { ink[q] = 1; even++; }
    list.forEach((o, i) => { if (!holes[i] || Math.max(o.x1 - o.x0, o.y1 - o.y0) * g < 0.012 * ref) return; x0 = Math.min(x0, o.x0); x1 = Math.max(x1, o.x1); y0 = Math.min(y0, o.y0); y1 = Math.max(y1, o.y1); size = Math.max(size, Math.min(o.x1 - o.x0, o.y1 - o.y0) + 1); all += o.n; });
    const big = list.map((o, i) => i + 1).filter((k) => holes[k - 1] && Math.max(list[k - 1].x1 - list[k - 1].x0, list[k - 1].y1 - list[k - 1].y0) >= 0.4 * size), lone = big.length === 1 && list[big[0] - 1];
    const smooth = lone ? solid(lab.map((k) => (k === big[0] ? 1 : 0)), W, lone, lone.n) : 0, inner = lone ? pieces(lab.map((k, q) => (k === big[0] && !ink[q] ? 1 : 0)), W, H).list.filter((o) => o.n > 8).length : 0;
    let thick = 0; for (const d of depth(ink, W, H)) if (d > thick) thick = d;
    const b = { paper: c, x0: p.x0, y0: p.y0, g, W, H, S, area: n * g * g, ink: new Uint8Array(W * g * H * g), full, heavy: true }, off = [Math.abs(x0 + x1 + 1 - W) / 2 / W, Math.abs(y0 + y1 + 1 - H) / 2 / H];
    if (even < 0.7 * not.length || Math.max(...one.map((v, i) => Math.abs(v - c[i]))) < 90 || even < 0.3 * (x1 - x0 + 1) * (y1 - y0 + 1) || thick > 0.3 * size || Math.max(...off) > 0.1
      || even < 0.65 * all || (lone && even < 0.6 * (x1 - x0 + 1) * (y1 - y0 + 1)) || (smooth > 0.96 && inner > 1)) return null;   // (a face in its outline; a car; a bubble that stands in a dark panel)
    for (let j = 0; j < H * g && p.y0 + j < h; j++) for (let i = 0; i < W * g && p.x0 + i < w; i++) if (S[(j / g | 0) * W + (i / g | 0)] && !P.on[(p.y0 + j) * w + p.x0 + i]) b.ink[j * W * g + i] = 1;
    return lined(b) >= (dark ? 0.6 : 0.85) ? b : null;
  }

  function look(how) {
   let at = { x0: P.x0, y0: P.y0, w: P.x1 - P.x0 + 1, h: P.y1 - P.y0 + 1 };
   // much of the page: first a coarse look, then once more, closer, at what was found
   for (let side = 380, round = 0, closer = 1; ; side = 640, round++) {
    const g = Math.max(1, Math.ceil(Math.max(at.w, at.h) / side)), r = bulge(at, g, how, round > 0);
    if (!r) return null;
    const x0 = at.x0 + r.x0 * g, y0 = at.y0 + r.y0 * g, W = r.x1 - r.x0 + 1, H = r.y1 - r.y0 + 1;
    if (g > 1 && round < 2) {
      const pad = Math.round(8 * u) + g, X = Math.max(at.x0, x0 - pad), Y = Math.max(at.y0, y0 - pad), next = { x0: X, y0: Y, w: Math.min(at.x0 + at.w, x0 + W * g + pad) - X, h: Math.min(at.y0 + at.h, y0 + H * g + pad) - Y };
      if (Math.ceil(Math.max(next.w, next.h) / 640) < g) { at = next; closer = r.part; continue; }
    }
    const S = new Uint8Array(W * H); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) S[j * W + i] = r.on[(r.y0 + j) * r.w + r.x0 + i];
    const b = { paper: c, x0, y0, g, W, H, S, area: r.n * g * g, ink: new Uint8Array(W * g * H * g) };   // ink: pixel by pixel, what stands on the paper in there
    for (let j = 0; j < H * g && y0 + j < h; j++) for (let i = 0; i < W * g && x0 + i < w; i++) if (S[(j / g | 0) * W + (i / g | 0)] && !P.on[(y0 + j) * w + x0 + i]) b.ink[j * W * g + i] = 1;
    b.full = r.full; return speech(b, r.full, closer * r.part) ? b : null;
   }
  }

  /** The piece around the finger that stays together when everything narrow is cut off: the bubble's tail, a gap in its line
   *  that lets the paper run out into the page, the neck to a second bubble. how: 0 = the first good one; 1 and 2 = only a
   *  piece of the whole (1: letters and dashes count as walls until it is found; 2: only long lines do). closer: p is a cut
   *  round such a piece; what reaches its rim is the paper outside. */
  function bulge(p, g, how, closer) {
    const { m, W, H } = coarse(p, g), k = u / g, tx = (x - p.x0) / g, ty = (y - p.y0) / g;
    // the letters on the paper: a hole of a word's size is a word and is filled in, a bigger one is a drawing and stays a hole
    const not = new Uint8Array(W * H);
    const fill = (on) => {
      for (let q = 0; q < on.length; q++) not[q] = on[q] ^ 1;
      const holes = pieces(not, W, H, true); let n = 0;
      if (holes.list.length > 600) return -1;                     // a dotted tone, not paper
      const word = holes.list.map((o) => o.x0 > 0 && o.y0 > 0 && o.x1 < W - 1 && o.y1 < H - 1 && small(o, g));
      for (let q = 0; q < on.length; q++) if (holes.lab[q] && word[holes.lab[q] - 1]) { on[q] = 1; n++; }
      return n;
    };
    const tight = how === 1; if (!tight && fill(m) < 0) return null;
    const D = depth(m, W, H), most = 0.14 * page / (g * g); let whole = 0, best = null;
    for (const [i, a] of (tight ? [0, 1.5, 3, 5, 8] : [0, 1.5, 3, 5, 8, 12, 17, 23, 30]).entries()) {
      const r = a * k, deep = (q) => D[q] > r, from = nearest(deep, W, H, tx, ty, r + 14 * k);
      if (from < 0) break;
      if (i && r < 0.7) continue;                                 // less than a cell: the same as before
      const C = flood(deep, W, H, from); let S = C; if (!i) whole = C.n;
      if (how && !i) continue;
      if (C.n > most) continue;
      if (r) {                                                    // and grown back by what was cut off all around
        for (let q = 0; q < not.length; q++) not[q] = C.on[q] ^ 1;
        const back = depth(not, W, H, 1e9), on = new Uint8Array(W * H); S = { on, n: 0, x0: W, y0: H, x1: 0, y1: 0 };
        for (let y2 = Math.max(0, Math.floor(C.y0 - r - 1)); y2 <= Math.min(H - 1, C.y1 + r + 1); y2++) for (let x2 = Math.max(0, Math.floor(C.x0 - r - 1)); x2 <= Math.min(W - 1, C.x1 + r + 1); x2++) {
          const q = y2 * W + x2; if (!m[q] || !(C.on[q] || back[q] <= r)) continue;
          on[q] = 1; S.n++; if (x2 < S.x0) S.x0 = x2; if (x2 > S.x1) S.x1 = x2; if (y2 < S.y0) S.y0 = y2; if (y2 > S.y1) S.y1 = y2;
        }
      }
      if (tight) { const n = fill(S.on); if (n < 0) return null; S.n += n; }
      const sides = (p.x0 + S.x0 * g <= 1) + (p.y0 + S.y0 * g <= 1) + (p.x0 + (S.x1 + 1) * g >= w - 1) + (p.y0 + (S.y1 + 1) * g >= h - 1);
      if (S.n > most || sides > 2 || S.n < 500 * k * k || Math.min(S.x1 - S.x0, S.y1 - S.y0) < (how ? 55 : 14) * k || (how && (closer ? S.x0 < 2 || S.y0 < 2 || S.x1 > W - 3 || S.y1 > H - 3 : S.n > 0.7 * whole))) continue;
      const full = solid(S.on, W, S, S.n), score = full - 0.008 * i;
      if (!best || score > best.score) best = { ...S, w: W, score, full, part: S.n / whole };
      if (full > 0.94) break;
    }
    return best && best.full > (how ? 0.9 : 0.78) ? best : null;
  }

  /** Is a hole of a letter's or a word's size and form: not a thin arc, a full box, a drawing? */
  function small(o, g) {
    const a = o.x1 - o.x0 + 1, b = o.y1 - o.y0 + 1, big = Math.max(a, b) * g;
    return big < 0.2 * ref && (big < 0.05 * ref || (o.n > 0.1 * a * b && o.n < 0.85 * a * b && Math.min(a, b) * g < 0.075 * ref));
  }

  /** The paper of the part p of the picture, a cell g pixels wide: 1 only when all of them are paper, so that no thin line is lost. */
  function coarse(p, g) {
    const W = Math.ceil(p.w / g), H = Math.ceil(p.h / g), m = new Uint8Array(W * H).fill(1);
    for (let j = 0; j < p.h; j++) { const o = Math.floor(j / g) * W, l = (p.y0 + j) * w + p.x0; for (let i = 0; i < p.w; i++) if (!P.on[l + i]) m[o + (i / g | 0)] = 0; }
    return { m, W, H };
  }

  /** How much of the rim has a line, or something dark, along it (0..1); around dark paper something light. */
  function lined(b) {
    const edge = []; for (let j = 0; j < b.H; j++) for (let i = 0; i < b.W; i++) if (b.S[j * b.W + i] && (!i || !j || i === b.W - 1 || j === b.H - 1 || !b.S[j * b.W + i - 1] || !b.S[j * b.W + i + 1] || !b.S[(j - 1) * b.W + i] || !b.S[(j + 1) * b.W + i])) edge.push([i, j]);
    const R = Math.ceil(3.5 * u) + b.g, step = Math.max(1, Math.floor(edge.length / 160)); let line = 0, all = 0;
    for (let e = 0; e < edge.length; e += step) {
      const X = Math.round(b.x0 + (edge[e][0] + 0.5) * b.g), Y = Math.round(b.y0 + (edge[e][1] + 0.5) * b.g); let far = X - R < 0 || Y - R < 0 || X + R >= w || Y + R >= h ? 1e3 : 0; all++;
      for (let y2 = Math.max(0, Y - R); y2 <= Math.min(h - 1, Y + R) && far < 80; y2++) for (let x2 = Math.max(0, X - R); x2 <= Math.min(w - 1, X + R); x2++) { const q = (y2 * w + x2) * 4, d = own - (px[q] * 0.3 + px[q + 1] * 0.59 + px[q + 2] * 0.11); far = Math.max(far, dark ? -d : d); }
      if (far >= 80) line++;
    }
    return line / Math.max(1, all);
  }

  /** A bubble or a caption box, not a flat part of the drawing (a sky, a shirt)? By its form, its paper and the line around it. */
  function speech(b, full, part) {
    let ink = 0; for (const i of b.ink) ink += i;
    if (ink > 0.7 * b.area) return false;                          // hardly any paper: the finger is on the line around a small bubble, and all of its inside would be one big word
    const line = b.line = lined(b);
    if (light) return part < 0.6 ? line >= 0.6 && full >= 0.84 : full >= 0.9 || (full >= 0.84 && line >= 0.6) || line >= 0.85;
    return part >= 0.8 && (b.area > 2500 * u * u || ink > 0.08 * b.area) && b.area < 0.07 * page && full >= (dark ? 0.95 : 0.93) && line >= (dark ? 0.6 : 0.85);   // (a small one has to have writing in it)
  }
}

/** The old words away: out of px (RGBA, w x h) goes `ink` with the soft edge around it, as far as the bubble's inside
 *  `all` reaches; soft = how wide that edge is. -> the mask of what was changed. Even paper gets its own colour back, and the
 *  smudges that a JPEG leaves around letters go, too; a shaded bubble gets the colour of the paper to the left, right, above
 *  and below, the nearer the stronger, so that it stays shaded. */
export function wipe(px, w, h, ink, all, soft) {
  const near = grow(ink, w, h, soft + 8), v = [[], [], []]; let n = 0, even = 0;
  for (let i = 0; i < all.length; i++) if (all[i] && !near[i] && !(n++ % 7)) for (let c = 0; c < 3; c++) v[c].push(px[i * 4 + c]);
  if (v[0].length > 40) {
    const mid = v.map((a) => Float32Array.from(a).sort()[a.length >> 1]);
    for (let k = 0; k < v[0].length; k++) if (v.every((a, c) => Math.abs(a[k] - mid[c]) <= 6)) even++;
    if (even > 0.93 * v[0].length) { for (let i = 0; i < all.length; i++) { near[i] &= all[i]; if (near[i]) for (let c = 0; c < 3; c++) px[i * 4 + c] = mid[c]; } return near; }
  }
  const out = grow(ink, w, h, soft + 1), paper = new Uint8Array(all.length); for (let i = 0; i < all.length; i++) { out[i] &= all[i]; paper[i] = all[i] & (out[i] ^ 1); }
  blend(px, w, h, out, paper); return out;
}

function blend(px, w, h, ink, paper) {
  const sum = new Float32Array(w * h * 4), take = (i, q, d) => { const k = 1 / (d * d), o = i * 4; sum[o] += px[q * 4] * k; sum[o + 1] += px[q * 4 + 1] * k; sum[o + 2] += px[q * 4 + 2] * k; sum[o + 3] += k; };
  const run = (from, step, n) => { let q = -1, d = 0; for (let k = 0, i = from; k < n; k++, i += step) { d++; if (ink[i]) { if (q >= 0) take(i, q, d); } else if (paper[i]) { q = i; d = 0; } else q = -1; } };
  for (let y = 0; y < h; y++) { run(y * w, 1, w); run(y * w + w - 1, -1, w); }
  for (let x = 0; x < w; x++) { run(x, w, h); run((h - 1) * w + x, -w, h); }
  for (let i = 0; i < ink.length; i++) { const k = sum[i * 4 + 3]; if (ink[i] && k) for (let c = 0; c < 3; c++) px[i * 4 + c] = Math.round(sum[i * 4 + c] / k); }
}

// ---------------------------------------------------------------- words into a shape
export function shapeOf(S, W, H) {
  const k = Math.max(1, Math.ceil(Math.max(W, H) / 260)), c = coarser(S, W, H, k), D = depth(c.m, c.W, c.H);
  let top = 0, n = 0, mx = 0, my = 0, a = 0, px = 0, py = 0;
  for (const d of D) if (d > top) top = d;
  for (let y = 0; y < c.H; y++) for (let x = 0; x < c.W; x++) { const d = D[y * c.W + x]; if (d) { n++; mx += x; my += y; } if (d > 0.94 * top) { a++; px += x; py += y; } }
  if (!n) return null;
  // the middle: the widest place, a little towards the middle of the whole
  return { D, W: c.W, H: c.H, k, cx: 0.75 * px / a + 0.25 * mx / n + 0.5, cy: 0.75 * py / a + 0.25 * my / n + 0.5 };
}
const LYING = [250, 100];
export const BOX = shapeOf(new Uint8Array(LYING[0] * LYING[1]).fill(1), ...LYING), POST = shapeOf(new Uint8Array(LYING[0] * LYING[1]).fill(1), LYING[1], LYING[0]);

const CJK = /[\u2e80-\u303f\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef]/, NOSPACE = /[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff]/;
const NOTFIRST = /^[\u301c\u2014\u2015\u3001\u3002\uff0c\uff0e\u30fb\uff1a\uff1b\uff1f\uff01\u30fc\u2026\u2025\u300d\u300f\uff09\u3011\u3009\u300b\u3015\u3041\u3043\u3045\u3047\u3049\u3063\u3083\u3085\u3087\u30a1\u30a3\u30a5\u30a7\u30a9\u30c3\u30e3\u30e5\u30e7!?.,:;)\]}'"\u2019\u201d~\uff5e]/, NOTLAST = /[\u300c\u300e\uff08\u3010\u3008\u300a\u3014([{\u2018\u201c]$/;
// a particle or an ending (written in the round letters) stays with its word
const ENDING = (last, c) => /^[\u3041-\u309f]/.test(c) && !/[\u3001\u3002\uff01\uff1f\u2026!?]$/.test(last) && (last.length < 7 || c.length < 2);
const wordsOf = (t, lang) => (typeof Intl !== "undefined" && Intl.Segmenter ? [...new Intl.Segmenter(lang, { granularity: "word" }).segment(t)].map((s) => s.segment) : [...t]);
const letters = (t) => (typeof Intl !== "undefined" && Intl.Segmenter ? [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(t)].map((s) => s.segment) : [...t]);

/** Where a long word written in Latin letters may break: before a consonant that a vowel follows, three letters or more on
 *  both sides ("unbe-lie-vably"); a cry like "AAARGH" anywhere. */
function pieces2(w) {
  if (!/^[^\p{L}]*[A-Za-z\u00c0-\u024f]+[^\p{L}]*$/u.test(w)) return letters(w);
  const c = letters(w), v = c.map((x) => /[aeiouy]/i.test(x.normalize("NFD")[0])), l = c.map((x) => /\p{L}/u.test(x)), a = l.indexOf(true), z = l.lastIndexOf(true), out = [""];
  for (let i = 0; i < c.length; i++) {
    const next = w.slice(i), two = /^([cstpwg]h|[bcdfgpt][lr]|qu)/i;   // (sounds written with two or three letters stay together)
    if (i - a >= 3 && z - i >= 2 && !v[i] && !two.test(w.slice(i - 1)) && !/^sch/i.test(w.slice(i - 1)) && (v[i + 1] || (v[i + 2] && two.test(next)) || (v[i + 3] && /^sch/i.test(next)))) out.push("");
    out[out.length - 1] += c[i];
  }
  return out.some((p) => p.length > 8) ? c : out;
}

// a mark with a space before it (French: Quoi ? « Oui ! ») stays with the word it closes, « with the word behind it
const CLOSES = /^[^\p{L}\p{N}\u00ab\u2039\u00bf\u00a1([]*[!?:;\u00bb\u203a][^\p{L}\p{N}]*$/u, OPENS = /^[^\p{L}\p{N}]*[\u00ab\u2039]$/u, FIXED = /[\u00a0\u202f][^\p{L}\p{N}]+$/u;
/** The words of a row: [what stands before the word, the word, the marks behind it]. A text of marks alone ("! ! !") may stand in several lines. */
function held(row, text) {
  const all = row.split(/[ \t\u3000]+/).filter(Boolean), out = []; if (CJK.test(row) || !/[\p{L}\p{N}]/u.test(text)) return all.map((w) => ["", w, ""]);
  let open = "";
  all.forEach((w, i) => {
    if (!open && out.length && CLOSES.test(w)) out.at(-1)[2] += " " + w;
    else if (OPENS.test(w) && i < all.length - 1) open += w + " ";
    else { const m = w.search(FIXED), at = m > 0 ? m : w.length; out.push([open, w.slice(0, at), w.slice(at)]); open = ""; }
  });
  return out;
}

/** gap: a space stands before the piece; br: the visitor began a new line here; mid: it goes on with the word before it.
 *  Chinese, Japanese and Thai have no spaces: they break between words (never before a comma, never after an opening
 *  bracket). every: true = break inside words, too, for one endless word; "words" = also before the endings of a
 *  Japanese word; "signs" = between any two signs; both with the same care for commas and brackets. */
export function split(text, every) {
  const out = [];
  text.replace(/\r/g, "").split("\n").forEach((row, r) => {
    let first = true;
    for (const [open, w, marks] of held(row, text)) {
      let parts = [w];
      if (every || CJK.test(w)) {
        parts = [];
        for (const c of every === true ? pieces2(w) : every === "signs" ? letters(w) : wordsOf(w, /[\u3040-\u30ff]/.test(text) ? "ja" : "zh")) {
          const last = parts.at(-1);
          if (last !== undefined && (every === true ? false : NOTFIRST.test(c) || NOTLAST.test(last) || (every !== "signs" && ENDING(last, c) && (!every || c.length < 2)) || !(CJK.test(c[0]) || CJK.test(last.slice(-1))))) parts[parts.length - 1] += c; else parts.push(c);
        }
      } else if (NOSPACE.test(w)) parts = wordsOf(w, "th");
      parts[0] = open + parts[0]; parts[parts.length - 1] += marks;
      parts.forEach((t, i) => { out.push({ t, gap: !i && !first, br: first && !i && r > 0 && out.length > 0, mid: !!every && i > 0 }); }); first = false;
    }
  });
  return out;
}

const CAP = 0.7, LOW = 0.1, SMALL = /^(a|an|the|i|to|of|in|on|at|is|my|or|and|but|if|so|no|we|he|it|le|la|un|de|el|o|e|y)$/i;

/** words: from split(), each with w = its width and sp = the width of a space, both at letter size 1. cap: the size the
 *  letters should have when there is room. free: the size may be a little under what fits, for better lines. most: the biggest size that still fits. line: the distance of two lines. */
export function fit(words, shape, cap, line = 1.14, free = false) {
  const { D, W, H } = shape, n = words.length; if (!n) return null;
  const edge = 1.2, memo = new Map();
  const reach = (cx, pad) => {                                    // how far each row is free to both sides of the middle
    const key = cx + "/" + pad.toFixed(1); let out = memo.get(key); if (out) return out;
    out = new Float32Array(H); const c = Math.floor(cx);
    for (let y = 0; y < H; y++) { if (!(D[y * W + c] > pad)) continue; let l = c, r = c; while (l > 0 && D[y * W + l - 1] > pad) l--; while (r < W - 1 && D[y * W + r + 1] > pad) r++; out[y] = Math.min(cx - l, r + 1 - cx); }
    memo.set(key, out); return out;
  };
  const room = (size, k, shift) => {                              // the width each of k lines has, or null
    const free = reach(shape.cx, Math.max(edge, 0.55 * size)), all = (CAP + (k - 1) * line) * size, top = shape.cy + shift * H - all / 2, out = [];
    for (let i = 0; i < k; i++) {
      const a = Math.floor(top + i * line * size), b = Math.ceil(top + (i * line + CAP + LOW) * size); if (a < 0 || b > H) return null;
      let m = 1e9; for (let y = a; y < b; y++) m = Math.min(m, free[y]);
      if (!(m > 0)) return null; out.push(2 * m / size);
    }
    return out;
  };
  const wide = (i, j) => { let s = 0; for (let q = i; q < j; q++) s += words[q].w + (q > i && words[q].gap ? words[q].sp : 0); return s; };
  const pours = (R) => { let i = 0; for (const r of R) { if (i >= n) break; let s = words[i].w; if (s > r) return false; i++; while (i < n && !words[i].br) { const t = s + words[i].w + (words[i].gap ? words[i].sp : 0); if (t > r) break; s = t; i++; } } return i >= n; };
  const SHIFT = [0, -0.03, 0.03, -0.07, 0.07], rows = (size) => Math.min(n, Math.floor((H / size - CAP) / line) + 1);
  const goes = (size) => { for (let k = 1; k <= rows(size); k++) for (const s of SHIFT) { const R = room(size, k, s); if (R && pours(R)) return true; } return false; };
  let lo = 0, hi = H / CAP; for (let i = 0; i < 16; i++) { const mid = (lo + hi) / 2; if (goes(mid)) lo = mid; else hi = mid; }
  if (!(lo > 0.5)) return null;
  // the breaks: at a size a little under the biggest one, or smaller when nobody sees it or when the lines are nicer then, those
  // that follow the bubble's own form best, end with a sentence, and leave no little word alone in the last line
  let best = null; const size = 0.92 * lo;
  const one = !words.some((q) => q.br) && wide(0, n) <= 6.5 && room(Math.min(size, cap), 1, 0);
  if (one && wide(0, n) <= 0.8 * one[0]) best = { cuts: [0, n], k: 1, s: 0, z: size };
  else for (const z of [size, 0.92 * size, 0.85 * size, 0.76 * size]) for (let k = 1, few = 1e9; k <= Math.min(rows(z), few + 2); k++) for (const s of SHIFT) {
    if (z < size && z < cap && !free) continue;
    const R = room(z, k, s); if (!R || !pours(R)) continue;
    few = Math.min(few, k);
    // cost[i] = the best way to fill the lines so far with the first i words
    let cost = new Float64Array(n + 1).fill(1e9); cost[0] = 0; const from = [];
    for (let q = 0; q < k; q++) {
      const next = new Float64Array(n + 1).fill(1e9), f = new Int32Array(n + 1);
      for (let i = 0; i < n; i++) {
        if (cost[i] >= 1e9) continue;
        for (let j = i + 1, t = words[i].w; j <= n; t += j < n ? words[j].w + (words[j].gap ? words[j].sp : 0) : 0, j++) {
          if (t > R[q]) break;
          const c = cost[i] + ((R[q] - t) / R[q]) ** 2 + (j < n && !words[j].br && SMALL.test(words[j - 1].t) ? 0.05 : 0) - (j < n && /[.!?\u2026\u3002\uff01\uff1f]["\u201d\u300d]?$/.test(words[j - 1].t) ? 0.04 : 0) + (j === n && q && t < 0.4 * Math.max(...R) ? 0.3 : 0);
          if (c < next[j]) { next[j] = c; f[j] = i; }
          if (j < n && words[j].br) break;
        }
      }
      cost = next; from.push(f);
    }
    if (cost[n] >= 1e9) continue;
    const c = cost[n] / k + Math.abs(s) * 0.4 + 1.1 * Math.max(0, 1 - z / Math.min(cap, size)); if (best && best.c <= c) continue;
    const cuts = [n]; for (let q = k - 1, i = n; q >= 0; q--) { i = from[q][i]; cuts.unshift(i); }
    best = { c, cuts, k, s, z };
  }
  if (!best) return null;
  const real = Math.min(cap, best.z), top = -(CAP + (best.k - 1) * line) * real / 2 + CAP * real, lines = [];
  for (let q = 0; q < best.k; q++) lines.push({ words: words.slice(best.cuts[q], best.cuts[q + 1]), y: top + q * line * real });
  // smaller letters than the room allows stand in the middle; letters that fill it keep the place they were fitted to
  return { size: real, most: size, shift: best.s * H * (real / best.z) ** 2, lines };
}

// ---------------------------------------------------------------- upright: columns from right to left, as in a Japanese comic
const TINY = /^[\u3041\u3043\u3045\u3047\u3049\u3063\u3083\u3085\u3087\u308e\u3095\u3096\u30a1\u30a3\u30a5\u30a7\u30a9\u30c3\u30e3\u30e5\u30e7\u30ee\u30f5\u30f6]$/, COMMA = /^[\u3001\u3002\uff0c\uff0e]$/;
const STROKE = /^[\u30fc\u2010-\u2015\uff0d\u301c\uff5e\u2025\u2026\u22ef\uff1d\uff1a\uff1b]$/, BRACKET = /^[\u3008-\u3011\u3014-\u301b\uff08\uff09\uff3b\uff3d\uff5b\uff5d\uff1c\uff1e\u2018\u2019\u201c\u201d]$/;
const full = (c) => (/^[!-~]$/.test(c) ? String.fromCharCode(c.charCodeAt(0) + 0xfee0) : c);

/** A piece of text as signs one under the other: { t, how, len }. how: "" as it is; "tiny" a small kana, a little up and to
 *  the right; "comma" in the upper right; "stroke" and "bracket" turned; "pair" two digits or !? side by side in one place; "side" a
 *  Latin word lying on its side, len long (long(t) = its length); every other sign is 1 long. */
export function stand(word, long) {
  const out = [], put = (c) => { c = full(c); out.push({ t: c, how: TINY.test(c) ? "tiny" : COMMA.test(c) ? "comma" : STROKE.test(c) ? "stroke" : BRACKET.test(c) ? "bracket" : "", len: 1 }); };
  const t = word.replace(/[\uff10-\uff19\uff21-\uff3a\uff41-\uff5a\uff01\uff1f]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\.{3,}/g, "\u2026");
  for (const run of t.match(/[!?]+|(?:(?![!?])[!-~\u00c0-\u024f])+|[^!-~\u00c0-\u024f]+/gu) || []) {
    if (/^([!?]{2}|\d\d)$/.test(run)) out.push({ t: [...run].map(full).join(""), how: "pair", len: 1 });
    else if (run.length > 2 && /^[!-~\u00c0-\u024f]/.test(run) && !/^[!?]/.test(run) && (/[A-Za-z\u00c0-\u024f]/.test(run) || run.length > 4)) out.push({ t: run, how: "side", len: long(run) + 0.15 });
    else for (const c of letters(run)) put(c);
  }
  return out;
}

/** words: from split(), each with cells = its signs from stand() and w = their length. The columns begin at one height. */
export function upright(words, shape, cap, free = false) {
  const { D, W, H } = shape, n = words.length; if (!n) return null;
  const PITCH = 1.2, GAP = 0.5, many = n > 90, SHIFT = many ? [0] : [0, -0.03, 0.03, -0.07, 0.07], cy = Math.max(0, Math.min(H - 1, Math.floor(shape.cy))), memo = new Map();
  const runs = (pad) => {                                         // how far each upright row of points is free, up and down from the middle
    const key = pad.toFixed(1); let r = memo.get(key); if (r) return r; r = { a: new Int16Array(W).fill(H), b: new Int16Array(W) };
    for (let x = 0; x < W; x++) { if (!(D[cy * W + x] > pad)) continue; let a = cy, b = cy; while (a > 0 && D[(a - 1) * W + x] > pad) a--; while (b < H - 1 && D[(b + 1) * W + x] > pad) b++; r.a[x] = a; r.b[x] = b + 1; }
    memo.set(key, r); return r;
  };
  const room = (size, k, s) => {                                  // from where to where k columns can go, or null
    const half = (1 + (k - 1) * PITCH) * size / 2, cx = shape.cx + s * W, x0 = Math.floor(cx - half), x1 = Math.ceil(cx + half); if (x0 < 0 || x1 > W) return null;
    const r = runs(Math.max(1.2, 0.35 * size)); let a = 0, b = H; for (let x = x0; x < x1; x++) { if (r.a[x] > a) a = r.a[x]; if (r.b[x] < b) b = r.b[x]; } return b > a ? [a, b] : null;
  };
  const add = (i) => words[i].w + (words[i].gap ? GAP : 0), E = 1e-6;
  const needs = (m) => { let k = 0, i = 0; while (i < n) { let t = words[i].w; if (t > m + E) return 1e9; i++; while (i < n && !words[i].br && t + add(i) <= m + E) t += add(i++); k++; } return k; };
  const cols = (size) => Math.min(n, Math.floor((W / size - 1) / PITCH) + 1);
  const goes = (size) => { for (let k = 1; k <= cols(size); k++) for (const s of SHIFT) { const r = room(size, k, s); if (r && needs((r[1] - r[0]) / size) <= k) return true; } return false; };
  let lo = 0, hi = W; for (let i = 0; i < 16; i++) { const mid = (lo + hi) / 2; if (goes(mid)) lo = mid; else hi = mid; }
  if (!(lo > 0.5)) return null;
  const size = 0.95 * lo, usual = Math.min(cap, size); let best = null;
  for (const z of free && !many ? [usual, 0.92 * usual, 0.85 * usual, 0.76 * usual] : [usual]) for (let k = 1, few = 1e9; k <= Math.min(cols(z), few + (many ? 0 : 3)); k++) for (const s of SHIFT) {
    const r = room(z, k, s), m = r ? (r[1] - r[0]) / z : 0; if (!r || needs(m) > k) continue;
    few = Math.min(few, k); let a = 0, b = m; for (let i = 0; i < 14; i++) { const q = (a + b) / 2; if (needs(q) <= k) b = q; else a = q; }
    const R = Math.min(m, b + 1.05); let cost = new Float64Array(n + 1).fill(1e9); cost[0] = 0; const from = [];
    for (let q = 0; q < k; q++) {
      const next = new Float64Array(n + 1).fill(1e9), f = new Int32Array(n + 1);
      for (let i = 0; i < n; i++) {
        if (cost[i] >= 1e9) continue;
        for (let j = i + 1, t = words[i].w; j <= n && t <= R + E; t += j < n ? add(j) : 0, j++) {
          const e = (R - t) / R, c = cost[i] + (j < n && !words[j].br ? e * e - (/[\u3001\u3002\uff0c\uff01\uff1f!?\u2026]["\u201d\u300d]?$/.test(words[j - 1].t) ? 0.08 : 0) : 0.15 * e * e + (q && t < 0.34 * R ? 0.3 : 0));
          if (c < next[j]) { next[j] = c; f[j] = i; }
          if (j < n && words[j].br) break;
        }
      }
      cost = next; from.push(f);
    }
    if (cost[n] >= 1e9) continue;
    const c = cost[n] / k + Math.abs(s) * 0.4 + 1.1 * (1 - z / usual) + 0.1 * Math.abs(Math.log(PITCH * k * H / (R * W))); if (best && best.c <= c) continue;
    const cuts = [n]; for (let q = k - 1, i = n; q >= 0; q--) { i = from[q][i]; cuts.unshift(i); }
    best = { c, cuts, k, s, z, r };
  }
  if (!best) return null;
  const { k, z: real, r } = best, cells = []; let tall = 0;
  for (let q = 0; q < k; q++) { let y = 0; for (let i = best.cuts[q]; i < best.cuts[q + 1]; i++) { if (i > best.cuts[q] && words[i].gap) y += GAP; for (const c of words[i].cells) { cells.push({ ...c, x: ((k - 1) / 2 - q) * PITCH * real, y: (y + c.len / 2) * real }); y += c.len; } } tall = Math.max(tall, y * real); }
  for (const c of cells) c.y -= tall / 2;
  const less = (real / size) ** 2, mid = shape.cy + ((r[0] + r[1]) / 2 - shape.cy) * less;   // small words stand in the middle; words that fill the bubble keep the place they were fitted to
  return { size: real, most: size, cells, wide: (1 + (k - 1) * PITCH) * real, tall, cx: shape.cx + best.s * W, cy: Math.max(r[0] + tall / 2, Math.min(r[1] - tall / 2, mid)) };
}
