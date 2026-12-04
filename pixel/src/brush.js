// The brush, in pixels: the ink is wider where the brush moves slowly, it lands with a blob and leaves with a
// tapering flick, the fast parts dry out at the edges, and the ink spreads a little once it is down. Speed comes
// from each sample's time, so a finger (which moves faster and sends fewer samples than a mouse) writes with the
// same body of ink. A stroke without times counts one sample per frame.
const BRUSH = (() => {
  // How much of the brush's width a brush moving at v native px per ms lays down: wide when it lingers, the
  // same body at a mouse's usual writing speed (about 0.19) and a finger's (about 0.32), thinner on a flick.
  const body = (v) => (v < 0.18 ? 1.25 - (v / 0.18) * 0.27 : v < 0.34 ? 0.98 : Math.max(0.5, 0.98 - (v - 0.34) * 1.2));
  const FRAME = 1000 / 60;
  // pts: [[x, y], ...]; ts: each point's time in ms (or null); age: seconds since the stroke was finished;
  // live: still being written. Returns [x, y, width] squares to fill.
  const dots = (pts, base, age = 1, live = false, ts = null) => {
    const n = pts.length;
    if (!n) return [];
    if (n === 1) return [[pts[0][0], pts[0][1], Math.round(base * 1.2)]];
    const dist = pts.map((p, i) => (i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0));
    const v = dist.map((d, i) => (i ? d / Math.max(1, ts && ts.length === n ? ts[i] - ts[i - 1] : FRAME) : 0)); v[0] = v[1];
    // smoothed over a few samples, so one late event doesn't pinch the line
    const sm = v.map((_, i) => { let s = 0, k = 0; for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) { s += v[j]; k++; } return s / k; });
    const seg = [0]; for (let i = 1; i < n; i++) seg.push(seg[i - 1] + dist[i]);
    const L = seg[n - 1] || 1, grow = 1 + 0.1 * Math.min(1, age / 0.35);
    const out = [];
    let i = 1;
    for (let d = 0; d <= L; d += 0.6) {
      while (i < n - 1 && seg[i] < d) i++;
      const a = pts[i - 1], b = pts[i], u = seg[i] - seg[i - 1] ? (d - seg[i - 1]) / (seg[i] - seg[i - 1]) : 0;
      const speed = sm[i - 1] + (sm[i] - sm[i - 1]) * u, f = d / L;
      let w = base * body(speed);
      if (d < 3) w *= 1.15; // the brush lands
      if (f > 0.78) w *= Math.max(0.3, 1 - ((f - 0.78) / 0.22) * 0.75); // and lifts off
      w *= live ? 1 + 0.08 * Math.min(1, (L - d) / 25) : grow; // ink already down has spread
      if (speed > 0.45 && w > 4 && ((Math.sin(d * 12.9898) * 43758.5453) % 1 + 1) % 1 < 0.35) w -= 1; // dry edges
      out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, Math.max(1, Math.round(w))]);
    }
    return out;
  };
  return { dots, body };
})();
if (typeof module !== "undefined") module.exports = BRUSH;
