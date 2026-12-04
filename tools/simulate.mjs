// A simulated player studies Hanzi Daoshi for N days in a throwaway collection, through Etude's own
// engine: real scheduling (daoshi ranks), real adaptive encounter choice, real grading. The player's
// chance of writing a prompt cleanly comes from a hidden skill that grows with practice and from the
// encounter's difficulty. Reports runs per day, ranks, encounters chosen, levels and the pace.
//   node tools/simulate.mjs <pack.json> [days]
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [PACK, DAYS = "60"] = process.argv.slice(2);
const ETUDE = process.env.ETUDE ?? join(process.env.HOME, "OptProjects/etude");
const RealDate = Date;
let clock = new RealDate(RealDate.UTC(2027, 0, 4, 9, 0));
globalThis.Date = class extends RealDate {
  constructor(...a) { super(...(a.length ? a : [clock.getTime()])); }
  static now() { return clock.getTime(); }
};
const advance = (ms) => (clock = new RealDate(clock.getTime() + ms));

const { Etude } = await import(join(ETUDE, "src/core/engine.ts"));
const dir = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "hd-sim-"));
const e = await Etude.open(join(dir, "etude.db"));
e.importPack(JSON.parse(readFileSync(PACK, "utf8")));
const DECK = "Hanzi Daoshi Pixel";

let seed = 3;
const random = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const sigmoid = (x) => 1 / (1 + Math.exp(-x));
const toLogit = (d) => 4 * (Math.min(1, Math.max(0, d)) - 0.5);
// Hidden skill per mode, on the same logit scale Etude uses; each run of a stage also builds that
// stage's own familiarity.
const skill = { writing: 0.6, tones: 0.9 };
const familiar = new Map();

const runOf = (prep, card) => {
  const v = prep.view, enc = (prep.fields.encounters ?? []).find((x) => x.id === v.encounter.id) ?? { difficulty: 0.45 };
  const sk = card.face === "tones" ? "tones" : "writing";
  const f = familiar.get(card.cardId) ?? -1.2;
  const p = sigmoid(skill[sk] + f - toLogit(enc.difficulty));
  const log = [];
  let hearts = 3;
  for (const q of v.queue) {
    const unit = v.mode === "tones" ? ((q.r ? v.review : v.words)[q.w] ?? {}).w : q.c;
    const r = random();
    const wrong = r < p ? 0 : r < p + (1 - p) * 0.6 ? 1 : 2;
    const hint = wrong === 2 && random() < 0.5 ? 1 : 0;
    if (wrong === 2 && random() < 0.35) hearts--;
    if (hearts <= 0) return { mode: v.mode, log, ms: log.length * 4500, died: unit, sealed: log.length, encounter: v.encounter.id };
    log.push([unit, 3000 + wrong * 1500, wrong, hint, q.r ? 1 : 0]);
  }
  familiar.set(card.cardId, Math.min(2.5, f + 0.45));
  skill[sk] = Math.min(3, skill[sk] + 0.012);
  return { mode: v.mode, log, ms: log.length * 4500, died: null, sealed: log.length, encounter: v.encounter.id };
};

const days = [], encCount = {}, errors = [];
for (let day = 1; day <= Number(DAYS); day++) {
  let runs = 0, passed = 0, fresh = 0, minutes = 0;
  for (let n = 0; n < 40; n++) {
    const { card } = e.next({ deck: DECK });
    if (!card) break;
    try {
      const adapt = e.adaptContext(card.cardId, card.asOf ?? new Date().toISOString());
      const prep = e.prepare(card.itemId, card.face, card.seed, adapt);
      const ans = runOf(prep, card);
      const r = await e.submit(card.cardId, card.seed, ans, { asOf: card.asOf });
      e.rate(card.cardId, 0, { attemptId: r.attemptId, durationMs: ans.ms });
      runs++; minutes += ans.ms / 60000; if (card.state === "new" || card.state === 0) fresh++;
      if ((r.grade?.score ?? 0) >= 0.85) passed++;
      encCount[prep.view.encounter.id] = (encCount[prep.view.encounter.id] ?? 0) + 1;
    } catch (err) { errors.push(`day ${day}: ${err.message}`); break; }
    advance(3 * 60000);
  }
  days.push({ day, runs, fresh, passed, minutes: Math.round(minutes) });
  clock = new RealDate(RealDate.UTC(2027, 0, 4 + day, 9, 0));
}

const ranks = {};
for (const c of e.db.all("SELECT sched_state AS state FROM cards")) {
  const st = (() => { try { return JSON.parse(c.state); } catch { return null; } })();
  const k = st?.rank ?? "new";
  ranks[k] = (ranks[k] ?? 0) + 1;
}
const sum = e.learnerSummary(DECK);
const avg = (a, k) => (a.reduce((s, x) => s + x[k], 0) / a.length).toFixed(1);
console.log(`days 1-7:   ${avg(days.slice(0, 7), "runs")} runs/day, ${avg(days.slice(0, 7), "minutes")} min/day, ${avg(days.slice(0, 7), "fresh")} new/day`);
console.log(`days 22-28: ${avg(days.slice(21, 28), "runs")} runs/day, ${avg(days.slice(21, 28), "minutes")} min/day, ${avg(days.slice(21, 28), "fresh")} new/day`);
console.log(`last week:  ${avg(days.slice(-7), "runs")} runs/day, ${avg(days.slice(-7), "minutes")} min/day, ${avg(days.slice(-7), "fresh")} new/day`);
console.log("cards by rank:", JSON.stringify(ranks));
console.log("encounters chosen:", JSON.stringify(encCount));
for (const s of sum.skills ?? []) console.log(`skill ${s.skill}: ${s.answers} runs, success ${Math.round((s.success ?? 0) * 100)}%, level ${s.level ? `${s.level.tag} ${Math.round(s.level.progress * 100)}%` : "–"}`);
if (sum.pace) console.log("pace:", JSON.stringify(sum.pace));
console.log(errors.length ? `ERRORS:\n${errors.slice(0, 5).join("\n")}` : "no errors");
rmSync(dir, { recursive: true, force: true });
