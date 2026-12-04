// Stroke checker, from Kanji Mage (unchanged algorithm). The target character is known, so this verifies
// instead of classifying: every drawn stroke is compared, in order, with the reference stroke of the same
// index after one fitted scale + translation for the whole drawing so far. Units: a 109-unit box.
// Strokes are flat arrays [x0, y0, x1, y1, ...]. One marked `dot` (a short touch, a finger's jab: the game
// sets it) has no shape or direction, only a place: it can stand only for a small reference stroke.
const KM = (() => {
  const N = 20;
  const TOL = { stroke: 15, mean: 10.5, dir: 0.62, ratio: 1.45, cos: 0.5, dot: 22 };

  const resample = (flat, n = N) => {
    const p = [];
    for (let i = 0; i + 1 < flat.length; i += 2) p.push([flat[i], flat[i + 1]]);
    if (p.length === 1) p.push([p[0][0] + 0.01, p[0][1]]);
    const seg = [0];
    for (let i = 1; i < p.length; i++) seg.push(seg[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    const L = seg[seg.length - 1] || 1e-6, out = [];
    let j = 1;
    for (let k = 0; k < n; k++) {
      const t = (L * k) / (n - 1);
      while (j < p.length - 1 && seg[j] < t) j++;
      const a = p[j - 1], b = p[j], u = seg[j] - seg[j - 1] ? (t - seg[j - 1]) / (seg[j] - seg[j - 1]) : 0;
      out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
    }
    return out;
  };
  const length = (pts) => { let s = 0; for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return s; };

  // Fit drawn → reference: per-axis scale where the axis has real extent, else uniform; ratio clamped.
  const fit = (D, R) => {
    let mdx = 0, mdy = 0, mrx = 0, mry = 0;
    const n = D.length;
    for (let i = 0; i < n; i++) { mdx += D[i][0]; mdy += D[i][1]; mrx += R[i][0]; mry += R[i][1]; }
    mdx /= n; mdy /= n; mrx /= n; mry /= n;
    let dxx = 0, dyy = 0, rxx = 0, ryy = 0;
    for (let i = 0; i < n; i++) {
      dxx += (D[i][0] - mdx) ** 2; dyy += (D[i][1] - mdy) ** 2;
      rxx += (R[i][0] - mrx) ** 2; ryy += (R[i][1] - mry) ** 2;
    }
    const s = Math.sqrt((rxx + ryy) / Math.max(1e-9, dxx + dyy));
    const dm = Math.max(dxx, dyy), rm = Math.max(rxx, ryy);
    let sx = dxx > 0.06 * dm && rxx > 0.06 * rm ? Math.sqrt(rxx / dxx) : s;
    let sy = dyy > 0.06 * dm && ryy > 0.06 * rm ? Math.sqrt(ryy / dyy) : s;
    const lim = (v) => Math.min(s * TOL.ratio, Math.max(s / TOL.ratio, v));
    sx = lim(sx); sy = lim(sy);
    const T = (p) => [(p[0] - mdx) * sx + mrx, (p[1] - mdy) * sy + mry];
    // Reference → drawn space, to put hints and the perfect glyph where the player is writing.
    T.inv = (p) => [(p[0] - mrx) / sx + mdx, (p[1] - mry) / sy + mdy];
    return T;
  };

  const meanDist = (A, B) => { let s = 0; for (let i = 0; i < A.length; i++) s += Math.hypot(A[i][0] - B[i][0], A[i][1] - B[i][1]); return s / A.length; };

  // ref: resampled reference strokes (from prep()), drawn: flat strokes so far.
  // Returns { ok, done, bad: index of the first wrong stroke or -1, why, errs }.
  // slack > 1 allows more error per stroke and on average (the full-screen game, where writing is big and
  // loose); a short stroke then gets the same room as a long one. pin: how far (in strokes' tolerance) a new
  // stroke may land from where the earlier strokes put it.
  const check = (ref, drawn, final = false, slack = 1, pin = 1.35 * slack) => {
    const k = drawn.length;
    if (k > ref.length) return { ok: false, done: true, bad: ref.length, why: "extra", errs: [] };
    const D = drawn.map((s) => resample(s));
    // One stroke whose reference is tiny (a dot or tick) can't fix the scale yet: wait for the next.
    if (!final && k === 1 && ref[0].span < TOL.dot) return { ok: true, done: false, bad: -1, why: "", errs: [] };
    if (k === 1 && drawn[0].dot && ref[0].span >= TOL.dot) return { ok: false, done: true, bad: 0, why: "shape", errs: [99] };
    const allD = [], allR = [];
    for (let i = 0; i < k; i++) for (let j = 0; j < N; j++) { allD.push(D[i][j]); allR.push(ref[i].pts[j]); }
    const T = fit(allD, allR);
    const errs = [];
    let bad = -1, why = "";
    for (let i = 0; i < k; i++) {
      // a dot where the reference stroke is a long one is the wrong stroke, wherever it lands
      if (drawn[i].dot && ref[i].span >= TOL.dot) { errs.push(99); if (bad < 0) { bad = i; why = "shape"; } continue; }
      const P = D[i].map(T), e = meanDist(P, ref[i].pts), er = meanDist([...P].reverse(), ref[i].pts);
      // Short strokes get a little less room: a dot that lands somewhere else is a different kanji.
      // With slack, an earlier long stroke (a hook, a sweeping curve) gets 15% more: it drifts as later strokes
      // move the fit. The stroke just drawn still has to meet the usual room.
      const tol = TOL.stroke * slack * (ref[i].len < 18 && slack <= 1 ? 0.85 : 1) * (slack > 1 && ref[i].len > 60 && i < k - 1 ? 1.15 : 1);
      errs.push(Math.round(e * 10) / 10);
      // Where the stroke heads: start → end must point roughly the same way as the reference.
      // The fit can't mirror, but a lenient distance alone lets ㇏ pass for ㇒ when it's alone.
      const R = ref[i].pts, rx = R[N - 1][0] - R[0][0], ry = R[N - 1][1] - R[0][1], rc = Math.hypot(rx, ry);
      const dx = P[N - 1][0] - P[0][0], dy = P[N - 1][1] - P[0][1], dc = Math.hypot(dx, dy);
      const cos = !drawn[i].dot && rc > 9 && rc > 0.3 * ref[i].len && dc > 1e-6 ? (rx * dx + ry * dy) / (rc * dc) : 1;
      if (bad < 0 && cos < TOL.cos) { bad = i; why = cos < -0.6 ? "direction" : "shape"; }
      if (bad < 0 && e > tol) { bad = i; why = er < e * TOL.dir && er < tol ? "direction" : "shape"; }
    }
    // A lone first stroke can be stretched onto stroke 1 whatever it is. If, fitted on its own, it
    // is a much better match for a later stroke, it's that one drawn too early.
    if (bad < 0 && k === 1) {
      const e0 = meanDist(D[0].map(fit(D[0], ref[0].pts)), ref[0].pts);
      for (let j = 1; j < ref.length; j++) {
        const ej = meanDist(D[0].map(fit(D[0], ref[j].pts)), ref[j].pts);
        if (ej < e0 * 0.5 && e0 > 3) { bad = 0; why = "order"; break; }
      }
    }
    // The joint fit can bend toward a wrong new stroke. When the strokes before it already pin the
    // scale down, the new one must also fit where those strokes say the kanji is.
    if (bad < 0 && k >= 3) {
      const pD = allD.slice(0, (k - 1) * N), pR = allR.slice(0, (k - 1) * N);
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const [x, y] of pR) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      if (x1 - x0 > 30 && y1 - y0 > 30) {
        const T2 = fit(pD, pR), P = D[k - 1].map(T2), e = meanDist(P, ref[k - 1].pts);
        if (e > TOL.stroke * pin) { bad = k - 1; why = "shape"; }
      }
    }
    const inv = T.inv;
    if (bad >= 0) return { ok: false, done: true, bad, why, errs, inv };
    const done = k === ref.length;
    if (done && errs.reduce((a, b) => a + b, 0) / k > TOL.mean * slack) return { ok: false, done, bad: errs.indexOf(Math.max(...errs)), why: "shape", errs, inv };
    if (final && !done) return { ok: false, done: true, bad: k, why: "missing", errs, inv };
    return { ok: true, done, bad: -1, why: "", errs, inv };
  };

  const prep = (strokes) => strokes.map((s) => {
    const pts = resample(s);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    return { pts, len: length(pts), span: Math.max(x1 - x0, y1 - y0) };
  });

  return { check, prep, resample, TOL };
})();
if (typeof module !== "undefined") module.exports = KM;
