// SPDX-License-Identifier: AGPL-3.0-only
// "Empty the bubbles" (web/en/tools/empty-bubbles.html), the work on the pixels: where is text, what of it is ink on plain
// paper (a bubble, a caption box), and the paper put back in its place. No network, no page: numbers in, numbers out, so that
// tests can call it. Lettering drawn on the art itself is left as it is: there is no paper under it to put back.
//   find(px, w, h, run)            -> Uint8Array, 1 where the finder sees text (run: the finder on one window of the picture)
//   emptyAll(px, w, h, text)       -> { done, left }: changes px; done = places emptied, left = text on the art
//   rub(px, w, h, mask, u)         -> true when something was changed: everything drawn under the mask goes, the paper stays
// px is RGBA as a canvas gives it.
"use strict";

const SIDE = 1280, STEP = 32, SEEN = 0.3;                        // the finder's window, what its size must divide by, its yes
const SURE = 0.6, SPECK = 12;                                    // a patch counts when it is this sure on average and this big (in the finder's pixels)

// ---------------------------------------------------------------- small helpers on masks
/** Every 1 of the mask grows to a square of side 2r + 1 (two passes, any r for the same time). */
export function grow(m, w, h, r) {
  if (r < 1) return Uint8Array.from(m);
  const a = new Uint8Array(m.length), b = new Uint8Array(m.length);
  for (let y = 0; y < h; y++) {
    const o = y * w; let last = -1e9;
    for (let x = 0; x < w; x++) { if (m[o + x]) last = x; if (x - last <= r) a[o + x] = 1; }
    last = 1e9;
    for (let x = w - 1; x >= 0; x--) { if (m[o + x]) last = x; if (last - x <= r) a[o + x] = 1; }
  }
  for (let x = 0; x < w; x++) {
    let last = -1e9;
    for (let y = 0; y < h; y++) { if (a[y * w + x]) last = y; if (y - last <= r) b[y * w + x] = 1; }
    last = 1e9;
    for (let y = h - 1; y >= 0; y--) { if (a[y * w + x]) last = y; if (last - y <= r) b[y * w + x] = 1; }
  }
  return b;
}

/** Connected pieces of the mask (touching at the corners too when `eight`): { lab, list: [{ n, x0, y0, x1, y1 }] }, lab 0 = none, i + 1 = list[i]. */
export function pieces(m, w, h, eight) {
  const lab = new Int32Array(m.length), list = [], stack = [];
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || lab[s]) continue;
    const id = list.length + 1, p = { n: 0, x0: w, y0: h, x1: 0, y1: 0 };
    lab[s] = id; stack.push(s);
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i - x) / w;
      p.n++; if (x < p.x0) p.x0 = x; if (x > p.x1) p.x1 = x; if (y < p.y0) p.y0 = y; if (y > p.y1) p.y1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy; if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if ((!dx && !dy) || (!eight && dx && dy)) continue;
          const xx = x + dx; if (xx < 0 || xx >= w) continue;
          const j = yy * w + xx;
          if (m[j] && !lab[j]) { lab[j] = id; stack.push(j); }
        }
      }
    }
    list.push(p);
  }
  return { lab, list };
}

// ---------------------------------------------------------------- where the text is
/** The windows a side of length n is cut into: [start, length], overlapping, so that no line is lost at a cut. */
export function windows(n, size, over) {
  if (n <= size) return [[0, n]];
  const k = Math.ceil((n - over) / (size - over)), out = [];
  for (let i = 0; i < k; i++) out.push([Math.round(i * (n - size) / (k - 1)), size]);
  return out;
}

/** One window of px, made W x H, as the finder wants it: three planes, blue first, each channel evened out. */
function planes(px, w, x0, y0, cw, ch, W, H) {
  const out = new Float32Array(3 * W * H), n = W * H, mean = [0.485, 0.456, 0.406], dev = [0.229, 0.224, 0.225], sx = cw / W, sy = ch / H;
  // averaged over what one new pixel covers (a page is mostly made smaller here; plain picking would break thin strokes)
  const kx = Math.max(1, Math.round(sx)), ky = Math.max(1, Math.round(sy)), all = kx * ky * 255;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0;
    for (let j = 0; j < ky; j++) {
      const yy = y0 + Math.min(ch - 1, Math.floor((y + (j + 0.5) / ky) * sy));
      for (let i = 0; i < kx; i++) {
        const q = (yy * w + x0 + Math.min(cw - 1, Math.floor((x + (i + 0.5) / kx) * sx))) * 4;
        r += px[q]; g += px[q + 1]; b += px[q + 2];
      }
    }
    const o = y * W + x;
    out[o] = (b / all - mean[0]) / dev[0]; out[n + o] = (g / all - mean[1]) / dev[1]; out[2 * n + o] = (r / all - mean[2]) / dev[2];
  }
  return out;
}

/** The whole picture through the finder. A long strip goes window by window at its own width, never squeezed into one. */
export async function find(px, w, h, run, tick) {
  const seen = new Uint8Array(w * h), short = Math.min(w, h), long = Math.max(w, h);
  // a page: its long side becomes the window; a strip: its short side stays readable
  const k = Math.min(2, long / short <= 2.2 ? SIDE / long : Math.max(SIDE / long, Math.min(1, 960 / short)));
  const size = Math.round(SIDE / k), over = Math.round(200 / k);
  const all = windows(h, size, over).flatMap((r) => windows(w, size, over).map((c) => [r, c]));
  let i = 0;
  for (const [[y0, ch], [x0, cw]] of all) {
    const W = Math.max(STEP, Math.round(cw * k / STEP) * STEP), H = Math.max(STEP, Math.round(ch * k / STEP) * STEP);
    const p = await run(planes(px, w, x0, y0, cw, ch, W, H), W, H);
    for (let y = 0; y < ch; y++) {
      const fy = Math.min(H - 1, Math.max(0, (y + 0.5) * H / ch - 0.5)), a = Math.floor(fy), b = Math.min(H - 1, a + 1), ty = fy - a;
      for (let x = 0; x < cw; x++) {
        const fx = Math.min(W - 1, Math.max(0, (x + 0.5) * W / cw - 0.5)), c = Math.floor(fx), d = Math.min(W - 1, c + 1), tx = fx - c;
        const v = (p[a * W + c] * (1 - tx) + p[a * W + d] * tx) * (1 - ty) + (p[b * W + c] * (1 - tx) + p[b * W + d] * tx) * ty;
        if (v > SEEN) { const o = (y0 + y) * w + x0 + x; seen[o] = Math.max(seen[o], v * 100); }
      }
    }
    tick?.(++i / all.length);
  }
  // a speck or a doubtful patch is a face or a tuft of grass far more often than a word
  const { lab, list } = pieces(seen, w, h, true), sum = new Float64Array(list.length + 1);
  for (let o = 0; o < seen.length; o++) sum[lab[o]] += seen[o];
  for (let o = 0; o < seen.length; o++) if (lab[o]) { const n = list[lab[o] - 1].n; seen[o] = sum[lab[o]] / n >= SURE * 100 && n * k * k >= SPECK ? 1 : 0; }
  return seen;
}

// ---------------------------------------------------------------- the paper back in place of the ink
const FAR = 34;                                                   // a channel may differ this much and still be the same paper

/** The commonest colour of the pixels where `on` is 1 (in steps of 12, then the middle value of that step's pixels). */
function common(px, w, box, on) {
  const { x0, y0, W, H } = box, count = new Map();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (on[y * W + x]) {
    const q = ((y0 + y) * w + x0 + x) * 4, c = (px[q] / 12 | 0) << 10 | (px[q + 1] / 12 | 0) << 5 | (px[q + 2] / 12 | 0);
    count.set(c, (count.get(c) || 0) + 1);
  }
  let best = -1, n = 0;
  for (const [c, k] of count) if (k > n) { n = k; best = c; }
  if (best < 0) return null;
  const v = [[], [], []];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (on[y * W + x]) {
    const q = ((y0 + y) * w + x0 + x) * 4;
    if (((px[q] / 12 | 0) << 10 | (px[q + 1] / 12 | 0) << 5 | (px[q + 2] / 12 | 0)) === best) for (let i = 0; i < 3; i++) v[i].push(px[q + i]);
  }
  return v.map((a) => a.sort((s, t) => s - t)[a.length >> 1]);
}

/** Fills `ink` with the paper around it: each pixel the mean of the nearest paper, looked for in a growing square, so a
 *  shaded bubble stays shaded. `paper` marks the pixels that may be looked at. */
function fill(px, w, box, ink, paper, reach) {
  const { x0, y0, W, H } = box, S = W + 1, sum = [0, 1, 2, 3].map(() => new Float64Array(S * (H + 1)));
  for (let y = 0; y < H; y++) {
    const run = [0, 0, 0, 0];
    for (let x = 0; x < W; x++) {
      const i = y * W + x, q = ((y0 + y) * w + x0 + x) * 4;
      if (paper[i] && !ink[i]) { run[0]++; run[1] += px[q]; run[2] += px[q + 1]; run[3] += px[q + 2]; }
      for (let c = 0; c < 4; c++) sum[c][(y + 1) * S + x + 1] = sum[c][y * S + x + 1] + run[c];
    }
  }
  const at = (c, a, b, d, e) => sum[c][e * S + d] - sum[c][b * S + d] - sum[c][e * S + a] + sum[c][b * S + a];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!ink[y * W + x]) continue;
    for (let r = reach; ; r *= 2) {
      const a = Math.max(0, x - r), b = Math.max(0, y - r), d = Math.min(W, x + r + 1), e = Math.min(H, y + r + 1), n = at(0, a, b, d, e);
      if (n >= 12 || (n > 0 && r > W + H)) {
        const q = ((y0 + y) * w + x0 + x) * 4;
        for (let c = 0; c < 3; c++) px[q + c] = Math.round(at(c + 1, a, b, d, e) / n);
        break;
      }
      if (r > W + H) break;                                       // no paper in reach at all: the pixel stays
    }
  }
}

/** Sound words are often filled in one colour and outlined in another, one of them lighter than what they stand on and one
 *  darker. Printed text in a bubble or a box is only ever one of the two. -> true for such lettering: it stays whole. */
function drawn(px, w, box, rest, R, letter, zone, col, plain) {
  const { x0, y0, W, H } = box, lum = (a, b, c) => 0.3 * a + 0.59 * b + 0.11 * c, l0 = lum(...col); let light = 0, dark = 0, all = 0, ink = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (!rest[i] || !zone[i]) continue;
    ink++; if (!letter[R.lab[i]]) continue;
    const q = ((y0 + y) * w + x0 + x) * 4, l = lum(px[q], px[q + 1], px[q + 2]) - l0, a = px[q] - col[0], b = px[q + 1] - col[1], c = px[q + 2] - col[2]; all++;
    if (l > 22 || (Math.max(a, b, c) > 35 && Math.min(a, b, c) > -20)) light++; else if (l < -45) dark++;   // (white on yellow differs in the blue only)
  }
  // hardly a letter that stands free on the paper is no print either (sound words 0.03 of the ink, print 0.3 and more).
  // Old, spotted paper has light grains round its print (up to 0.18), but
  // much paper too (0.72 and more of the zone; sound words 0.58 and less)
  return all <= 0.1 * ink || (dark > 0.1 * all && light > (plain < 0.65 ? 0.1 : 0.25) * all);
}

/** The areas of the colour `col` that the text's zone lies on. -> near: its pixels; P: its pieces; hit: how much of each lies in
 *  the zone, and the most; plain: its share of the zone; open: how much of that lies in areas that go on outside the zone. */
function areas(px, w, box, zone, col) {
  const { x0, y0, W, H } = box, N = W * H, near = new Uint8Array(N); let inZone = 0, plain = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, q = ((y0 + y) * w + x0 + x) * 4;
    if (Math.max(Math.abs(px[q] - col[0]), Math.abs(px[q + 1] - col[1]), Math.abs(px[q + 2] - col[2])) <= FAR) near[i] = 1;
    if (zone[i]) { inZone++; plain += near[i]; }
  }
  const P = pieces(near, W, H, false), hit = new Int32Array(P.list.length + 1);
  for (let i = 0; i < N; i++) if (near[i] && zone[i]) hit[P.lab[i]]++;
  let most = 0, open = 0; for (const n of hit) most = Math.max(most, n);
  P.list.forEach((p, k) => { if (hit[k + 1] < 0.8 * p.n) open += hit[k + 1]; });
  return { near, P, hit, most, plain: plain / inZone, open: open / plain };
}

/** Is the biggest area of A one sheet with the words cut out of it (a small box or bubble), and not a letter? Then the words are
 *  islands in it: two or more, and together more than the loops of an "O" or a "B"; and it fills
 *  its rectangle as a box or an oval does (0.71 and more; a sky with leaves between trees 0.64 and less). */
function sheet({ P, hit }, W, u) {
  let k = 0, all = 0; for (let i = 1; i < hit.length; i++) { all += hit[i]; if (hit[i] > hit[k]) k = i; }
  if (!k || hit[k] < 0.7 * all) return false;                     // heavy letters are several areas, a sheet is one
  const p = P.list[k - 1], w = p.x1 - p.x0 + 3, h = p.y1 - p.y0 + 3, not = new Uint8Array(w * h).fill(1);
  for (let y = p.y0; y <= p.y1; y++) for (let x = p.x0; x <= p.x1; x++) if (P.lab[y * W + x] === k) not[(y - p.y0 + 1) * w + x - p.x0 + 1] = 0;
  const Q = pieces(not, w, h, true); let n = 0, islands = 0;      // the first piece is what lies round the sheet
  for (const q of Q.list.slice(1)) { n += q.n; if (q.n > 6 * u * u) islands++; }
  return islands > 1 && n > 0.08 * (p.n + n) && p.n + n > 0.7 * (w - 2) * (h - 2);
}

/** One place with text. `zone` (box-sized mask) = where the finder saw it, a little grown. -> true when emptied. */
function place(px, w, box, zone, u, byHand) {
  const { W, H } = box, N = W * H; let col = common(px, w, box, zone);
  if (!col) return false;
  // the paper = the plain areas that the text's zone lies on; the loops of an "o" are paper too, but small: they go with the letter
  let A = areas(px, w, box, zone, col), share = A.plain;
  // heavy letters cover more than the paper between them, and the commonest colour is the ink's. So: does it lie round the words
  // too? If not, the next colour may be the paper: one that goes on outside the zone and does lie round it
  const wide = grow(zone, W, H, 20 * u), round = (near) => { let n = 0, on = 0; for (let i = 0; i < N; i++) if (wide[i] && !zone[i]) { n++; on += near[i]; } return on > 0.5 * n; };
  if (!round(A.near) && !sheet(A, W, u)) {
    const other = common(px, w, box, zone.map((z, i) => (z && !A.near[i] ? 1 : 0))), B = other && areas(px, w, box, zone, other);
    if (B && B.open > 0.5) {
      share += B.plain;
      if (round(B.near) && (byHand || share > 0.75)) { col = other; A = B; }   // print is ink and paper, hardly a third colour
      else if (!byHand) return false;                             // a word filled in one colour and outlined in another, on the drawing
    }
  }
  if (!byHand && share < 0.42) return false;                      // more art than paper there: lettering on the art
  const { near, P, hit, most } = A;
  const paper = new Uint8Array(N), rest = new Uint8Array(N);
  for (let i = 0; i < N; i++) { if (near[i] && hit[P.lab[i]] > 0.15 * most) paper[i] = 1; else rest[i] = 1; }
  // what stands on the paper, piece by piece: a piece that lies in the zone is a letter and goes as a whole; one that only
  // passes through is the bubble's own line or the art, and stays
  const R = pieces(rest, W, H, true), inside = new Int32Array(R.list.length + 1), ink = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (rest[i] && zone[i]) inside[R.lab[i]]++;
  const letter = new Uint8Array(R.list.length + 1), tall = [];
  R.list.forEach((p, k) => {
    const n = inside[k + 1], edge = p.x0 === 0 || p.y0 === 0 || p.x1 === W - 1 || p.y1 === H - 1;
    if (n && (byHand ? n / p.n > 0.5 : n / p.n > (edge ? 0.8 : 0.34))) { letter[k + 1] = 1; if (p.n > 3 * u) tall.push(Math.max(p.x1 - p.x0, p.y1 - p.y0) + 1); }
  });
  tall.sort((a, b) => a - b);
  const em = tall.length ? tall[Math.floor(tall.length * 0.7)] : 0;
  if (!byHand) {
    // a dot, a small reading or a last letter the finder did not see: of the letters' size, on the same paper, right beside them
    for (let round = 0; round < 2; round++) {
      const seen = new Uint8Array(N);
      for (let i = 0; i < N; i++) if (rest[i] && letter[R.lab[i]]) seen[i] = 1;
      const close = grow(seen, W, H, Math.max(2, Math.round(em * 0.6))), by = new Int32Array(R.list.length + 1);
      for (let i = 0; i < N; i++) if (rest[i] && close[i]) by[R.lab[i]]++;
      R.list.forEach((p, k) => {
        const size = Math.max(p.x1 - p.x0, p.y1 - p.y0) + 1, edge = p.x0 === 0 || p.y0 === 0 || p.x1 === W - 1 || p.y1 === H - 1;
        if (!letter[k + 1] && !edge && by[k + 1] > 0.5 * p.n && size <= 1.5 * em) letter[k + 1] = 1;
      });
    }
  }
  if (!byHand && drawn(px, w, box, rest, R, letter, zone, col, A.plain)) return false;
  // a letter that touches the bubble's line is one piece with it: of such a piece goes what has paper on both sides (the
  // paper, closed over strokes of a letter's thickness, covers it), and the line itself, with the art behind it, stays
  const r = Math.max(2 * u, Math.round((em || 20 * u) * 0.3)), off = grow(paper, W, H, r);
  for (let i = 0; i < N; i++) off[i] ^= 1;
  const beyond = grow(off, W, H, r);
  for (let i = 0; i < N; i++) if (rest[i] && (letter[R.lab[i]] || (zone[i] && (byHand || !beyond[i])))) ink[i] = 1;
  // the soft edge of every letter goes too, but never the line of the bubble next to it
  const soft = grow(ink, W, H, u + 1);
  let any = false;
  for (let i = 0; i < N; i++) { if (soft[i] && (paper[i] || ink[i])) { soft[i] = 1; any = true; } else soft[i] = 0; }
  if (any) fill(px, w, box, soft, paper, Math.max(3, 2 * u + 2));
  return any;
}

const around = (p, pad, w, h) => {
  const x0 = Math.max(0, p.x0 - pad), y0 = Math.max(0, p.y0 - pad);
  return { x0, y0, W: Math.min(w, p.x1 + pad + 1) - x0, H: Math.min(h, p.y1 + pad + 1) - y0 };
};

/** One unit of the picture: a pixel for a page about 1,000 high or wide, more for a bigger scan. */
export const unit = (w, h) => Math.max(1, Math.round(Math.min(Math.max(w, h), 2.2 * Math.min(w, h)) / 1000));

export function emptyAll(px, w, h, text) {
  const u = unit(w, h), wide = grow(text, w, h, 3 * u), G = pieces(grow(wide, w, h, 4 * u), w, h, true);
  let done = 0, left = 0;
  G.list.forEach((p, k) => {
    const box = around(p, 6 * u + Math.min(160 * u, Math.max(p.x1 - p.x0, p.y1 - p.y0) >> 1), w, h), zone = new Uint8Array(box.W * box.H);
    for (let y = 0; y < box.H; y++) for (let x = 0; x < box.W; x++) if (G.lab[(box.y0 + y) * w + box.x0 + x] === k + 1) zone[y * box.W + x] = 1;
    if (place(px, w, box, zone, u, false)) done++; else left++;
  });
  return { done, left };
}

export function rub(px, w, h, mask, u = unit(w, h)) {
  let any = false;
  for (const p of pieces(mask, w, h, true).list) {
    const box = around(p, 10 * u + 12, w, h), zone = new Uint8Array(box.W * box.H);
    for (let y = 0; y < box.H; y++) for (let x = 0; x < box.W; x++) zone[y * box.W + x] = mask[(box.y0 + y) * w + box.x0 + x];
    if (place(px, w, box, zone, u, true)) any = true;
  }
  return any;
}
