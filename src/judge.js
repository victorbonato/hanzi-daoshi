// Writing, from the pointer's samples to a decision. The game (pixel/src/card.src.js) and the touch replay
// (tools/test_touch_replay.cjs) both go through here, so a recorded stroke is judged again exactly as the game
// judged it. Needs KM (src/recog.js). Coordinates are the game's native pixels.
const JUDGE = (() => {
  // Writing over the whole scene is bigger and looser than in a small square: each stroke gets 25% more room,
  // and a new stroke may land further from where the earlier ones put it (real proportions vary). Tuned on
  // recorded runs; tools/test_recog.cjs holds the checker to its bars at this tolerance.
  const SLACK = 1.25, PIN = 1.9;
  // Samples closer than DEDUP to the last one are dropped. A stroke shorter than DOT is a dot: a finger's jab
  // (or a click), which stands for a small stroke of the character.
  const DEDUP = 0.8, DOT = 3;
  const check = (ref, drawn, final = false) => KM.check(ref, drawn, final, SLACK, PIN);
  const r1 = (v) => Math.round(v * 10) / 10;

  // A stroke is a flat array [x0, y0, x1, y1, ...] with ts (each sample's time, ms) and by (the pointer type).
  const begin = (x, y, t, by = "mouse") => { const s = [r1(x), r1(y)]; s.ts = [t]; s.by = by; return s; };
  const add = (s, x, y, t) => {
    if (Math.hypot(x - s[s.length - 2], y - s[s.length - 1]) < DEDUP) return false;
    s.push(r1(x), r1(y)); s.ts.push(t);
    return true;
  };
  const length = (s) => { let L = 0; for (let i = 2; i + 1 < s.length; i += 2) L += Math.hypot(s[i] - s[i - 2], s[i + 1] - s[i - 1]); return L; };
  const isDot = (s) => length(s) < DOT;
  // A short touch becomes a minimal stroke where it landed, marked as a dot.
  const asDot = (s) => { const d = [s[0], s[1]]; d.dot = true; d.ts = [s.ts?.[0] ?? 0]; d.by = s.by; return d; };

  // A finished stroke against the characters waiting. cands: Map character → prepared reference strokes;
  // fits: the characters the strokes so far still fit (null before the first); strokes: those accepted so far.
  //   { kind: "accept", fits, finished: characters it completes }
  //   { kind: "replace", from, fits }: it fits as stroke `from` + 1, replacing what was written from there
  //   { kind: "wrong" }
  const judge = (s, strokes, fits, cands) => {
    const next = new Set();
    for (const [c, ref] of cands) {
      if (fits && !fits.has(c)) continue;
      if (check(ref, [...strokes, s], false).ok) next.add(c);
    }
    if (next.size) {
      const all = [...strokes, s];
      return { kind: "accept", fits: next, finished: [...next].filter((c) => cands.get(c).length === all.length && check(cands.get(c), all, true).ok) };
    }
    // A short first stroke can pass alone (it fixes no scale) and only show it was wrong at the second: if
    // this stroke fits as stroke 1, it replaces it. Once two strokes are down the scale is known, and a
    // stroke that fits nothing is just wrong (replacing then threw away good strokes).
    for (let m = strokes.length === 1 ? 0 : -1; m >= 0; m--) {
      const keep = [...strokes.slice(0, m), s], ok = new Set();
      for (const [c, ref] of cands) if (check(ref, keep, false).ok) ok.add(c);
      if (ok.size) return { kind: "replace", from: m, fits: ok };
    }
    return { kind: "wrong" };
  };

  return { SLACK, PIN, DEDUP, DOT, check, begin, add, length, isDot, asDot, judge };
})();
if (typeof module !== "undefined") module.exports = JUDGE;
