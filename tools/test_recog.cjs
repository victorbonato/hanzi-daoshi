// Simulates sloppy human writing of every character and measures the stroke checker: accept rate for
// honest attempts, reject rate for wrong characters, swapped order and reversed strokes, and a finger's dots
// (a short touch, marked `dot`) where the character has a small stroke. Runs at the checker's own tolerance
// and at the game's (slack 1.25, pin 1.9), and fails below the bars: 99% of honest writing (and of writing
// with dots) accepted, 99% of wrong characters rejected, every swapped order and reversed stroke rejected.
//   node tools/test_recog.cjs
const KM = require("../src/recog.js");
const data = require("../data/hanzi.json").map((h) => ({ k: h.c, s: h.s }));
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const g = () => { let s = 0; for (let i = 0; i < 6; i++) s += rnd(); return s - 3; };

// A "human" version of a kanji: global scale/aspect/shear/offset, per-stroke jitter, wobble, sloppy ends.
function human(strokes, sloppy = 1) {
  const sc = 0.6 + rnd() * 1.6, ax = 1 + g() * 0.08 * sloppy, sh = g() * 0.06 * sloppy, ox = rnd() * 300, oy = rnd() * 300;
  return strokes.map((s) => {
    const dx = g() * 2.6 * sloppy, dy = g() * 2.6 * sloppy, ds = 1 + g() * 0.07 * sloppy;
    const pts = KM.resample(s, 30);
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    const ph = rnd() * 6, amp = 0.9 * sloppy;
    const out = [];
    pts.forEach((p, i) => {
      let x = cx + (p[0] - cx) * ds + dx + Math.sin(i * 0.7 + ph) * amp;
      let y = cy + (p[1] - cy) * ds + dy + Math.cos(i * 0.6 + ph) * amp;
      x = x * ax + y * sh;
      out.push(ox + x * sc, oy + y * sc);
    });
    return out;
  });
}

const byCount = {};
for (const d of data) (byCount[d.s.length] ??= []).push(d);

// A finger's dot for a drawn stroke: where it lands (a quarter of the way along), as one point or a tiny
// segment (`size` of the character's extent), marked as a dot the way the game marks a short touch.
const extent = (strokes) => {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const st of strokes) for (let i = 0; i + 1 < st.length; i += 2) { x0 = Math.min(x0, st[i]); y0 = Math.min(y0, st[i + 1]); x1 = Math.max(x1, st[i]); y1 = Math.max(y1, st[i + 1]); }
  return Math.max(x1 - x0, y1 - y0);
};
const dotOf = (st, size = 0) => {
  const p = KM.resample(st, 9)[2], a = rnd() * 6.283;
  const d = size ? [p[0], p[1], p[0] + Math.cos(a) * size, p[1] + Math.sin(a) * size] : [p[0], p[1]];
  d.dot = true;
  return d;
};
// the character's small strokes (dots and ticks) drawn as dots
const withDots = (ref, strokes, size) => { const ext = extent(strokes); return strokes.map((st, i) => (ref[i].span < KM.TOL.dot ? dotOf(st, size * ext) : st)); };

function suite(slack, pin) {
  const run = (ref, strokes) => {
    let r;
    for (let k = 1; k <= strokes.length; k++) { r = KM.check(ref, strokes.slice(0, k), false, slack, pin); if (!r.ok) return r; }
    return KM.check(ref, strokes, true, slack, pin);
  };
  seed = 7;
  const n = { tot: 0, acc: 0, sloppy: 0, wrongK: 0, wrongRej: 0, swap: 0, swapRej: 0, rev: 0, revRej: 0, imm: 0, immRej: 0,
    dot: 0, dotAcc: 0, tiny: 0, tinyAcc: 0, dotLong: 0, dotLongRej: 0, dotWrong: 0, dotWrongRej: 0 };
  const fails = [], immMiss = [], dotMiss = [];
  for (const d of data) {
    const ref = KM.prep(d.s);
    // honest, normal sloppiness
    for (let t = 0; t < 3; t++) { n.tot++; const r = run(ref, human(d.s, 1)); if (r.ok) n.acc++; else if (fails.length < 25) fails.push(`${d.k} ${r.why}@${r.bad} ${r.errs}`); }
    // very sloppy
    { const r = run(ref, human(d.s, 1.7)); if (r.ok) n.sloppy++; }
    // another kanji with the same stroke count
    const pool = byCount[d.s.length].filter((x) => x.k !== d.k);
    let other = null;
    if (pool.length) { n.wrongK++; other = pool[Math.floor(rnd() * pool.length)]; if (!run(ref, human(other.s, 1)).ok) n.wrongRej++; }
    // two adjacent strokes swapped (only when they differ enough to matter)
    if (d.s.length >= 2) {
      const i = Math.floor(rnd() * (d.s.length - 1));
      const a = KM.resample(d.s[i]), b = KM.resample(d.s[i + 1]);
      let dd = 0; for (let j = 0; j < a.length; j++) dd += Math.hypot(a[j][0] - b[j][0], a[j][1] - b[j][1]);
      if (dd / a.length > 20) { n.swap++; const s = d.s.slice(); [s[i], s[i + 1]] = [s[i + 1], s[i]]; if (!run(ref, human(s, 1)).ok) n.swapRej++; }
    }
    // A wrong stroke right after a correct prefix must be refused on the spot (else the player is stuck).
    if (d.s.length >= 2) {
      const i = Math.floor(rnd() * d.s.length);
      const cands = d.s.map((s, j) => j).filter((j) => {
        if (j === i) return false;
        const a = KM.resample(d.s[i]), b = KM.resample(d.s[j]);
        let dd = 0; for (let q = 0; q < a.length; q++) dd += Math.hypot(a[q][0] - b[q][0], a[q][1] - b[q][1]);
        return dd / a.length > 20;
      });
      if (cands.length) {
        const j = cands[Math.floor(rnd() * cands.length)];
        const h = human(d.s, 1);
        // Same hand-transform for prefix and the wrong stroke: re-draw it in the prefix's frame.
        const hs = h.slice(0, i); hs.push(h[j]);
        n.imm++; const r = KM.check(ref, hs, false, slack, pin); if (!r.ok) n.immRej++; else if (immMiss.length < 15) immMiss.push(`${d.k} s${i + 1}←s${j + 1}`);
      }
    }
    // one long stroke drawn backwards
    const li = d.s.map((s, i) => [KM.prep([s])[0].len, i]).sort((a, b) => b[0] - a[0])[0][1];
    if (KM.prep([d.s[li]])[0].len > 30) {
      n.rev++; const s = d.s.slice(); const f = s[li], r2 = [];
      for (let j = f.length - 2; j >= 0; j -= 2) r2.push(f[j], f[j + 1]);
      s[li] = r2; if (!run(ref, human(s, 1)).ok) n.revRej++;
    }
    // Dots: the small strokes jabbed as a point, or as a tiny segment (2% of the character), are accepted...
    if (ref.some((r) => r.span < KM.TOL.dot)) {
      n.dot++; { const r = run(ref, withDots(ref, human(d.s, 1), 0)); if (r.ok) n.dotAcc++; else if (dotMiss.length < 15) dotMiss.push(`${d.k} ${r.why}@${r.bad}`); }
      n.tiny++; if (run(ref, withDots(ref, human(d.s, 1), 0.02)).ok) n.tinyAcc++;
    }
    // ...but a dot never stands for a long stroke, and another character written with dots is still wrong.
    const longs = ref.map((r, i) => i).filter((i) => ref[i].span >= KM.TOL.dot);
    if (longs.length) {
      const h = human(d.s, 1), i = longs[Math.floor(rnd() * longs.length)];
      h[i] = dotOf(h[i], 0);
      n.dotLong++; if (!run(ref, h).ok) n.dotLongRej++;
    }
    if (other) { const oref = KM.prep(other.s); n.dotWrong++; if (!run(ref, withDots(oref, human(other.s, 1), 0)).ok) n.dotWrongRej++; }
  }
  return { n, fails, immMiss, dotMiss };
}

const pc = (a, b) => `${(100 * a / b).toFixed(1)}% (${a}/${b})`;
let failed = false;
for (const [name, slack, pin, bars] of [["the checker's own tolerance", 1, undefined, true], ["the game's tolerance (slack 1.25, pin 1.9)", 1.25, 1.9, true]]) {
  const { n, fails, immMiss, dotMiss } = suite(slack, pin);
  const bar = (label, a, b, min) => {
    const ok = !bars || !b || a / b >= min;
    if (!ok) failed = true;
    console.log(`${ok ? "  " : "✖ "}${label.padEnd(36)}${pc(a, b)}${min < 1 ? ` (bar ${min * 100}%)` : min === 1 ? " (bar: all)" : ""}`);
  };
  console.log(`\n${name}`);
  bar("honest accepted", n.acc, n.tot, 0.99);
  bar("very sloppy accepted", n.sloppy, data.length, 0);
  bar("wrong char rejected", n.wrongRej, n.wrongK, 0.99);
  bar("swapped order rejected", n.swapRej, n.swap, 1);
  bar("reversed rejected", n.revRej, n.rev, 1);
  bar("wrong next stroke rejected at once", n.immRej, n.imm, 0);
  bar("dots (one point) accepted", n.dotAcc, n.dot, 0.99);
  bar("dots (a tiny segment) accepted", n.tinyAcc, n.tiny, 0.99);
  bar("a dot for a long stroke rejected", n.dotLongRej, n.dotLong, 0.99);
  bar("wrong char written with dots rej.", n.dotWrongRej, n.dotWrong, 0.99);
  if (immMiss.length) console.log("  not refused at once:", immMiss.join(" "));
  if (dotMiss.length) console.log("  dots missed:", dotMiss.join(" "));
  if (fails.length) console.log("  honest misses:", fails.slice(0, 10).join(" | "));
}
if (failed) { console.log("\nBELOW THE BARS"); process.exit(1); }
