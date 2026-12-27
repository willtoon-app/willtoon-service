// SPDX-License-Identifier: AGPL-3.0-only
// "Translate one page": which bubbles of a page have words in them, and in which order one reads them. Runs in
// web/tools/empty_worker.mjs, on the visitor's device. The words come from the finder (empty_core.mjs find), the bubble around
// them from "Put text into bubbles" (letter_core.mjs bubbleAt). Words with no bubble around them, drawn into the art, stay out.
import { grow, pieces, unit } from "./empty_core.mjs";
import { bubbleAt } from "./letter_core.mjs";

export const MOST = 40;                                           // bubbles of one page (deploy/onepage.py CUTS)

/** px: the page, w x h; text: the finder's mask; ref: the page's measure (letter.js). -> { list, more }: list = the bubbles in
 *  reading order, each { b: what bubbleAt says, top: the row its own numbers start at, box: [x0, y0, x1, y1] around its words };
 *  more: how many the page has beyond MOST */
export function bubbles(px, w, h, text, ref) {
  const G = pieces(grow(text, w, h, 7 * unit(w, h)), w, h, true), rows = Math.min(h, 1600), out = [], spots = G.list.map(() => []);
  for (let q = 0; q < text.length; q++) if (text[q]) spots[G.lab[q] - 1].push(q);
  const holds = (o, q) => { const { b, top } = o, i = Math.floor((q % w - b.x0) / b.g), j = Math.floor((Math.floor(q / w) - top - b.y0) / b.g); return i >= 0 && j >= 0 && i < b.W && j < b.H && !!b.S[j * b.W + i]; };
  const wider = (o, qs) => { for (const q of qs) { const x = q % w, y = Math.floor(q / w), a = o.box; if (x < a[0]) a[0] = x; if (y < a[1]) a[1] = y; if (x >= a[2]) a[2] = x + 1; if (y >= a[3]) a[3] = y + 1; } };
  for (const all of spots) {
    let left = all;
    for (const o of out) { const mine = left.filter((q) => holds(o, q)); if (mine.length > 0.1 * all.length) { wider(o, mine); left = left.filter((q) => !holds(o, q)); } }
    // words of two bubbles that touch are one patch: what the first bubble does not hold is asked again
    for (let go = 0; go < 4 && left.length > 0.2 * all.length; go++) {
      const o = around(left); if (!o) break;
      const mine = left.filter((q) => holds(o, q)); wider(o, mine); out.push(o); left = left.filter((q) => !holds(o, q));
    }
    // letters left over among a bubble's own words: that "bubble" is a light place in the drawing and holds half a text. It stays, whole
    if (left.length) for (const o of out) {
      const own = all.reduce((n, q) => n + holds(o, q), 0), [x0, y0, x1, y1] = o.box, g = 0.1 * Math.min(x1 - x0, y1 - y0);
      if (own && left.filter((q) => { const x = q % w, y = Math.floor(q / w); return x > x0 - g && x < x1 + g && y > y0 - g && y < y1 + g; }).length > 0.04 * own) o.half = true;
    }
  }
  /** The bubble around these spots: asked in their middle, then at three places among them. */
  function around(qs) {
    let sx = 0, sy = 0; for (const q of qs) { sx += q % w; sy += Math.floor(q / w); }
    const mid = [sx / qs.length, sy / qs.length], at = [mid, ...[0.5, 0.2, 0.8].map((k) => { const q = qs[Math.floor(k * qs.length)]; return [q % w, Math.floor(q / w)]; })];
    for (const [x, y] of at) {
      const top = Math.max(0, Math.min(h - rows, Math.round(y - rows / 2))), b = bubbleAt(px.subarray(top * w * 4, (top + rows) * w * 4), w, rows, x, y - top, ref); if (!b) continue;
      const o = { b, top, box: [w, h, 0, 0] }; let within = 0, held = 0;
      for (const q of qs) { const X = q % w - b.x0, Y = Math.floor(q / w) - top - b.y0; if (X >= 0 && Y >= 0 && X < b.W * b.g && Y < b.H * b.g) { within++; if (holds(o, q)) held++; } }
      if (held > 0.2 * qs.length && held > 0.7 * within) return o;    // (else: a letter's own hole, or a place beside the words)
    }
    return null;
  }
  for (const o of out) {                                          // a letter the finder did not see belongs to them, too: all the ink near them
    o.ink = 0; const { b, top, box } = o, W = b.W * b.g, near = 0.6 * Math.min(box[2] - box[0], box[3] - box[1]) + 4, [x0, y0, x1, y1] = box;
    for (let q = 0; q < b.ink.length; q++) if (b.ink[q]) { const x = b.x0 + q % W, y = top + b.y0 + Math.floor(q / W); if (x > x0 - near && x < x1 + near && y > y0 - near && y < y1 + near) { wider(o, [y * w + x]); o.ink++; } }
  }
  const full = out.filter((o) => o.ink > 20 && !o.half);                      // (the finder takes an empty bubble for words now and then)
  // a plain reading order: rows from the top; in a row from the right where the words stand upright (Japanese), else from the left
  const tall = full.filter(({ box: a }) => a[3] - a[1] > 1.2 * (a[2] - a[0])).length > full.length / 2, row = Math.min(h, 1.5 * w) / 6;
  const key = ({ box: a }) => Math.floor((a[1] + a[3]) / 2 / row) * 1e6 + (tall ? w - a[2] : a[0]);
  full.sort((a, b) => key(a) - key(b)); return { list: full.slice(0, MOST).map(({ b, top, box }) => ({ b, top, box })), more: Math.max(0, full.length - MOST) };
}
