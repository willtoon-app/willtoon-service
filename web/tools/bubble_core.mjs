// SPDX-License-Identifier: AGPL-3.0-only
// The bubbles that "Put text into bubbles" draws itself (web/tools/letter.js): five shapes and a tail. Only arithmetic, no page and no
// canvas, so that it can be tested alone (tests/test_bubble_core.mjs). Lengths are the picture's own pixels.
export const KINDS = ["speech", "thought", "shout", "whisper", "box"];

const TURN = 2 * Math.PI, ROW = { speech: 1.42, thought: 1.42, whisper: 1.42, shout: 1.5, box: 2.1 };   // how much wider than high
const SPIKES = 18, CLOUDS = 11, INNER = 0.8;                       // a shout's points and how deep they are cut; a thought's round pieces
/** The part of a shape that words may fill, of its half width and half height (1 = all of it; a box: of its sides). */
const FREE = { speech: 0.97, thought: 0.86, shout: INNER * 0.97, whisper: 0.97, box: 0.97 };

/** The room for words as a small mask (1 = free): { S, W, H }, for shapeOf() of letter_core.mjs. up: for words that stand upright, higher than wide. */
export function mask(kind, up) {
  const a = 72, b = Math.round(a * ROW[kind]), H = up ? b : a, W = up ? a : b, S = new Uint8Array(W * H), f = FREE[kind];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = Math.abs((x + 0.5) / W * 2 - 1) / f, v = Math.abs((y + 0.5) / H * 2 - 1) / f;
    if (kind === "box" ? u < 1 && v < 1 : u * u + v * v < 1) S[y * W + x] = 1;
  }
  return { S, W, H };
}

const angle = (cx, cy, rx, ry, [x, y]) => Math.atan2((y - cy) / ry, (x - cx) / rx), apart = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
/** Is the tip of the tail so near that there is nothing to draw? */
export const tucked = (kind, cx, cy, rx, ry, tip) => kind === "box" || !tip || Math.hypot((tip[0] - cx) / rx, (tip[1] - cy) / ry) < 1.12;

/** The line around a bubble with the middle cx, cy and the half width and height rx, ry; tip: where its tail ends, or null.
 *  -> { body: [[x, y], ...] one closed line with the tail in it, dots: [[x, y, r], ...] a thought's little circles, dash: a whisper's line } */
export function outline(kind, cx, cy, rx, ry, tip) {
  const none = tucked(kind, cx, cy, rx, ry, tip), at = none ? 0 : angle(cx, cy, rx, ry, tip), body = [], dots = [], put = (t, k = 1) => body.push([cx + rx * k * Math.cos(t), cy + ry * k * Math.sin(t)]);
  if (kind === "box") return { body: [[cx - rx, cy - ry], [cx + rx, cy - ry], [cx + rx, cy + ry], [cx - rx, cy + ry]], dots, dash: false };
  if (kind === "shout") {                                         // the point next to the tail becomes the tail
    let tail = -1, best = 9; for (let i = 0; !none && i < SPIKES; i++) { const d = apart(TURN * i / SPIKES, at); if (d < best) { best = d; tail = i; } }
    for (let i = 0; i < SPIKES; i++) { if (i === tail) body.push([...tip]); else put(TURN * i / SPIKES, 0.95 + 0.05 * Math.sin(i * 2.4)); put(TURN * (i + 0.5) / SPIKES, INNER); }
    return { body, dots, dash: false };
  }
  if (kind === "thought") {
    const p = [...Array(CLOUDS)].map((_, i) => { const t = TURN * (i + 0.5) / CLOUDS; return [cx + 0.87 * rx * Math.cos(t), cy + 0.87 * ry * Math.sin(t)]; });
    p.forEach((a, i) => {                                         // from piece to piece an arc that bulges outwards
      const b = p[(i + 1) % CLOUDS], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, half = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2, from = Math.atan2(a[1] - my, a[0] - mx), out = [];
      for (let k = 0; k < 12; k++) { const t = from + Math.PI * k / 12, u = [half * Math.cos(t), half * Math.sin(t)], n = [(b[1] - a[1]) / (2 * half), -(b[0] - a[0]) / (2 * half)], high = u[0] * n[0] + u[1] * n[1]; out.push([mx + u[0] - 0.3 * high * n[0], my + u[1] - 0.3 * high * n[1]]); }
      body.push(...out);
    });
    if (!none) {
      const e = [cx + rx * Math.cos(at), cy + ry * Math.sin(at)], d = Math.hypot(tip[0] - e[0], tip[1] - e[1]), big = Math.min(0.17 * Math.min(rx, ry), 0.3 * d);
      for (const [k, r] of [[0.24, 1], [0.62, 0.68], [1, 0.42]]) dots.push([e[0] + (tip[0] - e[0]) * k - (k === 1 ? (tip[0] - e[0]) / d * r * big : 0), e[1] + (tip[1] - e[1]) * k - (k === 1 ? (tip[1] - e[1]) / d * r * big : 0), r * big]);
    }
    return { body, dots, dash: false };
  }
  const open = none ? 0 : 0.17, N = 96;                           // an oval that opens where the tail begins
  for (let i = 0; i < (none ? N : N + 1); i++) put(at + open + (TURN - 2 * open) * i / N);
  if (!none) body.push([...tip]);
  return { body, dots, dash: kind === "whisper" };
}

/** What a bubble covers, its line included: [x0, y0, x1, y1]. line: how thick the line is (a shout's points reach a little farther). */
export function covers({ body, dots }, line) {
  const x = [...body.map((p) => p[0]), ...dots.flatMap((d) => [d[0] - d[2], d[0] + d[2]])], y = [...body.map((p) => p[1]), ...dots.flatMap((d) => [d[1] - d[2], d[1] + d[2]])], m = 0.8 * line + 1;
  return [Math.min(...x) - m, Math.min(...y) - m, Math.max(...x) + m, Math.max(...y) + m];
}

/** Half width and half height for words that were fitted into mask(kind) with cells of this size. */
export const half = (kind, cell) => { const { W, H } = mask(kind); return [W * cell / 2, H * cell / 2]; };

/** Where a new bubble's tail ends: down from it and a little towards the middle of the picture, on the picture. */
export function firstTip(kind, cx, cy, rx, ry, W, H) {
  if (kind === "box") return null;
  const down = cy + ry * 1.9 < H || cy < H / 2 ? 1 : -1, x = cx + Math.sign(W / 2 - cx || -1) * 0.45 * rx, y = cy + down * 1.75 * ry;
  return [Math.max(2, Math.min(W - 2, x)), Math.max(2, Math.min(H - 2, y))];
}

/** Where the tail of a ready bubble ends (the page with bubbles to take, tools/make_bubble_pictures.cjs): "left" or "right" below it, or
 *  "none": so near the edge that no tail is drawn, but the ring to pull one out stands there. */
export const sideTip = (side, cx, cy, rx, ry) => (side === "none" ? [cx, cy + 1.06 * ry] : [cx + (side === "left" ? -0.6 : 0.6) * rx, cy + ry + 0.75 * Math.min(rx, ry)]);
/** A ready bubble's name, "speech-tall-left" -> { kind, tall, side }, or null. A box has no tail: "box-tall", "box-wide". */
export function named(t) {
  const [, kind, high, , side] = /^(\w+)-(tall|wide)(-(left|right|none))?$/.exec(t) || [];
  return KINDS.includes(kind) && (kind === "box") === !side ? { kind, tall: high === "tall", side: side || null } : null;
}
