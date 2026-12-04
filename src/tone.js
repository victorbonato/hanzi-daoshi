// Tone gestures: the player draws a tone's contour and this says which tone it is.
//   1 ˉ flat, 2 ˊ rising, 3 ˇ dipping (down then up), 4 ˋ falling, 5 neutral (a tap).
// Strokes are flat arrays [x0, y0, x1, y1, ...] in screen coordinates (y down). The decision uses the
// shape relative to the gesture's own width, so size and position don't matter.
const TONE = (() => {
  const N = 16;
  const resample = (flat) => {
    const p = [];
    for (let i = 0; i + 1 < flat.length; i += 2) p.push([flat[i], flat[i + 1]]);
    if (p.length < 2) return null;
    const seg = [0];
    for (let i = 1; i < p.length; i++) seg.push(seg[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    const L = seg[seg.length - 1];
    if (L < 1e-6) return null;
    const out = [];
    let j = 1;
    for (let k = 0; k < N; k++) {
      const t = (L * k) / (N - 1);
      while (j < p.length - 1 && seg[j] < t) j++;
      const a = p[j - 1], b = p[j], u = seg[j] - seg[j - 1] ? (t - seg[j - 1]) / (seg[j] - seg[j - 1]) : 0;
      out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
    }
    return { pts: out, len: L };
  };

  // Returns { tone, why } where why explains a rejection ("tap" is a valid neutral tone).
  const classify = (flat, tapPx = 14) => {
    const r = resample(flat);
    if (!r || r.len < tapPx) return { tone: 5, why: "tap" };
    const P = r.pts;
    const x0 = P[0][0], xN = P[N - 1][0];
    const ys = P.map((p) => -p[1]); // y up
    const w = Math.max(...P.map((p) => p[0])) - Math.min(...P.map((p) => p[0]));
    const h = Math.max(...ys) - Math.min(...ys);
    const span = Math.max(w, h, 1e-6);
    const rise = (ys[N - 1] - ys[0]) / span;
    // How far the lowest point dips under both ends, relative to the gesture's size.
    let lo = 0;
    for (let i = 1; i < N; i++) if (ys[i] < ys[lo]) lo = i;
    const dip = Math.min(ys[0], ys[N - 1]) - ys[lo];
    const mid = lo >= 3 && lo <= N - 4;
    // Drawn right to left still reads by its vertical shape; `why` notes it.
    const level = h < 0.28 * w && Math.abs(rise) < 0.3;
    if (level) return { tone: 1, why: xN < x0 ? "mirrored" : "" };
    if (mid && dip > 0.22 * span && ys[N - 1] - ys[lo] > 0.2 * span) return { tone: 3, why: "" };
    if (rise > 0.35) return { tone: 2, why: "" };
    if (rise < -0.35) return { tone: 4, why: "" };
    return { tone: 0, why: "unclear" };
  };

  // The contour of a tone in a 0..1 box (y down), for hints and for the drawn reveal.
  const shape = (tone) => ({
    1: [[0, 0.3], [1, 0.3]],
    2: [[0, 0.85], [1, 0.1]],
    3: [[0, 0.45], [0.45, 0.95], [1, 0.15]],
    4: [[0, 0.1], [1, 0.9]],
    5: [[0.5, 0.55], [0.52, 0.56]],
  })[tone] ?? [];

  return { classify, shape, resample };
})();
if (typeof module !== "undefined") module.exports = TONE;
