// Replays the strokes recorded in debug mode (`etude type prefs hanzi-pixel debug=true`) through the game's own
// writing path (src/judge.js) and reports how fingers fare: points per stroke, speed, strokes rejected, dots,
// and touches that ended in nothing. Collections are opened read-only.
//   node tools/test_touch_replay.cjs [ETUDE_HOME ...] [--all] [--since ISO]
// Default collection: ~/.etude. --all replays mouse strokes too (default: touch only).
// Runs recorded since faithful recording (each stroke's every point with its time) must replay exactly as the
// game judged them, and no touch in the scene may end without a stroke, a tap, a cancel or a reason: the test
// fails otherwise. Older runs kept 12 points per stroke; they're replayed and reported, not held to that.
const { DatabaseSync } = require("node:sqlite");
const { join } = require("node:path");
const { homedir } = require("node:os");
global.KM = require("../src/recog.js");
const JUDGE = require("../src/judge.js");
const DATA = Object.fromEntries(require("../data/hanzi.json").map((h) => [h.c, h]));

const args = process.argv.slice(2), all = args.includes("--all");
const si = args.indexOf("--since"), since = si >= 0 ? args[si + 1] : "";
const homes = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--since");
if (!homes.length) homes.push(join(homedir(), ".etude"));

const refs = new Map();
const refOf = (c) => { if (!refs.has(c) && DATA[c]) refs.set(c, KM.prep(DATA[c].s)); return refs.get(c); };
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(1)}%` : "-");

// A recorded stroke back as the game had it: every point with its time (new), or the 12 kept points (old).
const strokeOf = (ev) => {
  const d = ev[2];
  if (d.raw?.length) {
    const s = JUDGE.begin(d.raw[0][0], d.raw[0][1], d.raw[0][2], d.by);
    for (const [x, y, t] of d.raw.slice(1)) JUDGE.add(s, x, y, t);
    return d.dot ? JUDGE.asDot(s) : s;
  }
  const s = JUDGE.begin(d.pts[0][0], d.pts[0][1], 0, d.by);
  for (const [x, y] of d.pts.slice(1)) JUDGE.add(s, x, y, 0);
  return d.dot ? JUDGE.asDot(s) : s;
};

const tot = { runs: 0, faithful: 0, strokes: 0, pts: [], ms: [], speed: [], accepted: 0, wrong: 0, replaced: 0, dots: 0, dotsOk: 0, taps: 0, tapsAsDotsOk: 0, mismatch: 0, mismatchOld: 0, downs: 0, swallowed: 0 };
const problems = [];
for (const home of homes) {
  const db = new DatabaseSync(join(home, "etude.db"), { readOnly: true });
  const rows = db.prepare(`SELECT a.id, a.ts, a.answer FROM attempts a WHERE a.answer LIKE '%"debug"%' AND a.ts >= ? ORDER BY a.ts`).all(since);
  for (const r of rows) {
    const d = JSON.parse(r.answer).debug, env = d?.env;
    if (!env || (env.mode !== "write" && env.mode !== "listen") || env.game) continue;
    const ev = d.events;
    const faithful = ev.some((e) => e[1] === "stroke" && e[2].raw);
    let by = "mouse", strokes = [], fits = null, bar = 448, counted = false;
    const mark = () => { if (!counted) { tot.runs++; if (faithful) tot.faithful++; counted = true; } };
    for (let i = 0; i < ev.length; i++) {
      const [, type, x] = ev[i];
      if (type === "resize" && x.cw) bar = Math.floor((x.ch * 270) / x.cw) - 32;
      if (type === "down") {
        by = x.by ?? by;
        // A touch in the scene while playing must end in something the recording names.
        if (faithful && x.phase === "play" && !x.menu && x.y >= 22 && x.y < bar && (all || by === "touch")) {
          tot.downs++;
          const next = ev.slice(i + 1).find((e) => ["stroke", "tap", "cancel", "drop", "down", "end"].includes(e[1]));
          if (!next || next[1] === "down" || next[1] === "end") { tot.swallowed++; problems.push(`attempt ${r.id}: the touch at ${ev[i][0]} ms (${x.x}, ${x.y}) ended in nothing`); }
        }
      }
      if (type === "finished" || type === "clear" || type === "reset") { strokes = []; fits = null; }
      if (!faithful && (type === "hurt" || (type === "attack" && x.writing))) { strokes = []; fits = null; }
      if (type === "key" && x.k === "Backspace" && strokes.length) { strokes.pop(); fits = null; }
      const touch = (x?.by ?? by) === "touch";
      if (type === "tap" && !x.replay && (all || touch)) {
        // a short touch the game used to drop: what it does now, as a dot
        mark(); tot.taps++;
        const cands = new Map((ev.slice(0, i).reverse().find((e) => e[1] === "stroke")?.[2].cands ?? []).map((c) => [c, refOf(c)]).filter(([, v]) => v));
        const dot = JUDGE.asDot(JUDGE.begin(x.at[0], x.at[1], 0, "touch"));
        if (cands.size && JUDGE.judge(dot, strokes, fits, cands).kind === "accept") tot.tapsAsDotsOk++;
      }
      if (type !== "stroke" || !(all || touch)) continue;
      mark();
      const s = strokeOf(ev[i]);
      const cands = new Map(x.cands.map((c) => [c, refOf(c)]).filter(([, v]) => v));
      const after = ev.slice(i + 1).find((e) => ["replaced", "wrong", "stroke", "finished", "down"].includes(e[1]));
      const recorded = x.fits.length ? "accept" : after?.[1] === "replaced" ? "replace" : "wrong";
      const got = JUDGE.judge(s, strokes, fits, cands);
      tot.strokes++;
      if (x.raw?.length) {
        tot.pts.push(x.raw.length);
        const ms = x.raw.at(-1)[2] - x.raw[0][2];
        tot.ms.push(ms);
        if (ms > 0) tot.speed.push((JUDGE.length(s) / ms) * 1000);
      } else tot.pts.push(x.pts.length);
      if (s.dot) { tot.dots++; if (got.kind === "accept") tot.dotsOk++; }
      if (got.kind !== recorded) {
        if (faithful) { tot.mismatch++; problems.push(`attempt ${r.id}: stroke ${x.n} at ${ev[i][0]} ms was judged ${recorded} in the game, ${got.kind} now`); }
        else tot.mismatchOld++;
      }
      tot[recorded === "accept" ? "accepted" : recorded === "replace" ? "replaced" : "wrong"]++;
      // follow the game's own decision, so one disagreement doesn't snowball
      if (recorded === "accept") { strokes = [...strokes, s]; fits = got.kind === "accept" ? got.fits : new Set(x.fits); }
      else if (recorded === "replace") { const m = got.kind === "replace" ? got.from : 0; strokes = [...strokes.slice(0, m), s]; fits = got.fits ?? null; }
    }
  }
}

const few = tot.pts.filter((n) => n < 12).length;
console.log(`${all ? "all" : "finger"} strokes from ${tot.runs} write/listen runs (${tot.faithful} recorded with every point)`);
console.log(`  strokes ${tot.strokes} · accepted ${pct(tot.accepted, tot.strokes)} · rejected ${pct(tot.wrong + tot.replaced, tot.strokes)} (wrong ${tot.wrong}, replaced ${tot.replaced})`);
console.log(`  points per stroke: median ${median(tot.pts) ?? "-"}, under 12: ${pct(few, tot.pts.length)}`);
if (tot.speed.length) console.log(`  speed: median ${Math.round(median(tot.speed))} native px/s · duration median ${median(tot.ms)} ms`);
console.log(`  dots written ${tot.dots} (accepted ${pct(tot.dotsOk, tot.dots)}) · short touches the game used to drop ${tot.taps} (accepted now as dots: ${tot.tapsAsDotsOk})`);
console.log(`  replay agrees with the game: ${pct(tot.strokes - tot.mismatch - tot.mismatchOld, tot.strokes)}${tot.mismatchOld ? ` (${tot.mismatchOld} differences in older runs, which kept only 12 points per stroke)` : ""}`);
if (tot.faithful) console.log(`  touches in the scene ${tot.downs} · ended in nothing ${tot.swallowed}`);
for (const p of problems.slice(0, 20)) console.log("✖ " + p);
if (tot.mismatch || tot.swallowed) process.exit(1);
