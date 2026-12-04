// Reads the runs recorded in debug mode (`etude type prefs hanzi-pixel debug=true`) out of a collection and
// reports each one: what was played, what went wrong, and anything that looks off. Writes every run's raw
// recording to <out>/run-<attempt>.json for a closer look.
//   node tools/debug-report.mjs <ETUDE_HOME> [out-dir] [--since ISO]
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [home, outDir = "debug-runs", ...rest] = process.argv.slice(2);
if (!home) { console.error("usage: node tools/debug-report.mjs <ETUDE_HOME> [out-dir] [--since ISO]"); process.exit(1); }
const si = rest.indexOf("--since"), since = si >= 0 ? rest[si + 1] ?? "" : "";
const db = new DatabaseSync(join(home, "etude.db"), { readOnly: true });
const rows = db.prepare(`SELECT a.id, a.ts, a.answer, a.grade, a.practice, c.item_id, c.face FROM attempts a JOIN cards c ON c.id = a.card_id
  WHERE a.answer LIKE '%"debug"%' AND a.ts >= ? ORDER BY a.ts`).all(since);
mkdirSync(outDir, { recursive: true });
const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : "-");

for (const r of rows) {
  const ans = JSON.parse(r.answer), d = ans.debug, g = JSON.parse(r.grade);
  writeFileSync(join(outDir, `run-${r.id}.json`), JSON.stringify({ attempt: r.id, ts: r.ts, item: r.item_id, face: r.face, grade: g, answer: { ...ans, debug: undefined }, debug: d }, null, 1));
  const ev = d.events, by = {};
  for (const e of ev) (by[e[1]] ??= []).push(e);
  const n = (t) => by[t]?.length ?? 0;
  const issues = [];
  const e = d.env;
  console.log(`\n=== attempt ${r.id} · ${r.ts} · ${r.item_id} / ${r.face}${r.practice ? " (practice)" : ""} · score ${g.score?.toFixed?.(2) ?? g.score}`);
  console.log(`    ${e.mode} · ${e.kind} · ${e.encounter} · world ${e.world} · sage ${e.hero} · ${e.title}`);
  console.log(`    device: ${e.ua}`);
  console.log(`    screen ${e.screen?.join("x")} · viewport ${e.viewport?.join("x")} · dpr ${e.dpr} · focus height ${e.etudeScreen ?? "off"} · loaded in ${e.loadMs} ms · font ${e.fontReady ? "ok" : "NOT loaded"}`);
  console.log(`    queue ${e.queue} (${[...e.queue.replace(/\*/g, "")].length} prompts) · voice ${e.voice} · sound ${e.sound ? "on" : "off"}`);
  const end = by.end?.[0]?.[2];
  console.log(`    ${end ? `ended ${end.phase}, ${end.hearts} hearts, ${end.sealed} sealed, ${end.retries} back for a second look` : "no end event"} · ${ev.length} events${d.dropped ? `, ${d.dropped} DROPPED` : ""}`);

  const strokes = by.stroke ?? [];
  const wrong = by.wrong ?? [], replaced = by.replaced ?? [];
  console.log(`    strokes ${strokes.length} · fitted ${strokes.filter((s) => s[2].fits.length).length} · wrong ${wrong.length} · replaced ${replaced.length} · taps ${n("tap")} · clears ${n("clear")} · hints ${n("hint")} · cancels ${n("cancel")}`);
  console.log(`    demons ${n("spawn")} · sealed ${n("seal")} · attacks ${n("attack")} · hurt ${n("hurt")} · thunder ${n("thunder")} · menu ${n("menu")} · keys ${n("key")} · resizes ${n("resize")}`);
  const tones = by.tone ?? [];
  if (tones.length) {
    const right = tones.filter((x) => x[2].got && x[2].want.includes(x[2].got)).length, unread = tones.filter((x) => !x[2].got).length;
    console.log(`    tones drawn ${tones.length} · right ${right} · unreadable ${unread} · wrong ${tones.length - right - unread}`);
    if (unread >= 3) issues.push(`${unread} tone gestures couldn't be read: look at their shapes in the raw recording`);
  }
  const reads = by.choose ?? [];
  if (reads.length) console.log(`    readings picked ${reads.length} · right ${reads.filter((x) => x[2].ok).length}`);
  const seals = by.seal ?? [];
  if (seals.length) {
    const ms = seals.map((s) => s[2].ms).sort((a, b) => a - b);
    console.log(`    seconds per seal: median ${(ms[Math.floor(ms.length / 2)] / 1000).toFixed(1)}, slowest ${(ms.at(-1) / 1000).toFixed(1)} · clean ${pct(seals.filter((s) => !s[2].wrong && !s[2].helped).length, seals.length)}`);
  }

  // things to look at
  for (const err of d.errors) issues.push(`ERROR at ${err.t} ms: ${err.msg}${err.at ? ` (${err.at})` : ""}`);
  for (const x of by["load-error"] ?? []) issues.push(`load error: ${x[2].msg}`);
  if (!e.fontReady) issues.push("the pixel font hadn't loaded when the game was ready");
  const silent = (by.say ?? []).filter((x) => !x[2].dur);
  if (silent.length) issues.push(`${silent.length} word(s) had no recording or didn't play: ${[...new Set(silent.map((x) => x[2].w))].join(" ")}`);
  // Frame timing while paused (the tab in the background) isn't the game's: windows that overlap a pause are left out.
  const pauses = []; let pausedAt = null;
  for (const x of by.phase ?? []) { if (x[2].to === "paused") pausedAt = x[0]; else if (x[2].from === "paused" && pausedAt != null) { pauses.push([pausedAt, x[0]]); pausedAt = null; } }
  if (pausedAt != null) pauses.push([pausedAt, Infinity]);
  d.perf = d.perf.filter((p) => !pauses.some(([a, b]) => p[0] - 5000 < b && p[0] > a));
  const longF = d.perf.reduce((s, p) => s + p[2], 0), allF = d.perf.reduce((s, p) => s + p[1], 0), worstF = Math.max(0, ...d.perf.map((p) => p[3]));
  if (allF && longF / allF > 0.02) issues.push(`slow frames: ${longF} of ${allF} over 50 ms (${pct(longF, allF)}), worst ${worstF} ms`);
  else if (worstF > 250) issues.push(`a frame took ${worstF} ms`);
  const lowFps = d.perf.filter((p) => p[1] / 5 < 40);
  if (lowFps.length) issues.push(`under 40 fps in ${lowFps.length} of ${d.perf.length} five-second windows (lowest ${Math.min(...lowFps.map((p) => Math.round(p[1] / 5)))} fps)`);
  const noFit = strokes.filter((s) => !s[2].fits.length && !s[2].cands.length);
  if (noFit.length) issues.push(`${noFit.length} stroke(s) drawn while no demon was waiting`);
  const firstWrong = wrong.filter((w) => w[2].n === 1);
  if (firstWrong.length >= 3) issues.push(`${firstWrong.length} first strokes fitted no demon: check the stroke checker on ${[...new Set(firstWrong.map((w) => w[2].unit))].join(" ")}`);
  const attackWriting = (by.attack ?? []).filter((a) => a[2].writing);
  if (attackWriting.length) issues.push(`${attackWriting.length} demon(s) attacked while their character was being written`);
  if (n("cancel")) issues.push(`${n("cancel")} pointer cancel(s): the browser took over a touch (scroll or gesture)`);
  if (n("resize") > 4) issues.push(`${n("resize")} resizes during the run`);
  const stuck = (by.state ?? []).filter((x) => x[2].demons.length === 0 && x[2].talis === 0);
  if (stuck.length >= 2) issues.push(`${stuck.length} snapshots with no demon on screen during play`);
  if (d.dropped) issues.push(`${d.dropped} events dropped (over the cap)`);
  if (!end) issues.push("the run has no end event");
  console.log(issues.length ? `    LOOK AT:\n${issues.map((i) => `      - ${i}`).join("\n")}` : "    nothing unusual");
}
console.log(`\n${rows.length} recorded run(s); raw recordings in ${outDir}/`);
