// A stage run. Every prompt is logged as [unit, ms, wrong, hinted 0/1, kind] where kind is 0 for a stage
// prompt, 1 for review and 2 for a missed prompt coming back. Only stage prompts count toward the score
// (the card schedules this stage's characters); each one planned and never reached counts 0. Writing and
// listening: 1 clean, less per wrong stroke, 0.25 with a hint. Reading and tones: 1 right first time, 0.4
// on the second try. The Tower's "planned" is its target, so its score is how far you got. A lesson (learn) is
// scored like writing on its final round only: each character once, from memory (kind 0); what the lesson taught
// before it isn't logged, and a character missed in the final round comes back taught again (kind 2).
const mode = ["learn", "tones", "read", "listen"].includes(view.mode) ? view.mode : "write";
const units = new Set(mode === "tones" ? (view.words ?? []).map((w) => w.w).concat((view.review ?? []).map((w) => w.w)) : Array.from(String(view.chars ?? "")).concat((view.review ?? []).flatMap((w) => Array.from(w.w))));
const log = (Array.isArray(answer?.log) ? answer.log : [])
  .slice(0, 2000)
  .filter((e) => Array.isArray(e) && e.length >= 5 && typeof e[0] === "string" && units.has(e[0]))
  .map((e) => [e[0], Math.max(0, Math.round(Number(e[1]) || 0)), Math.max(0, Math.round(Number(e[2]) || 0)), e[3] ? 1 : 0, [0, 1, 2].includes(e[4]) ? e[4] : 2]);
const ms = Math.min(3600000, Math.max(0, Math.round(Number(answer?.ms) || 0)));
const planned = Math.max(1, Number(view.planned) || 1);
const died = typeof answer?.died === "string" && units.has(answer.died) ? answer.died : null;
const r1 = (x) => Math.round(x * 10) / 10;
if (!log.length && ms < 1000) return { score: 0, details: { sealed: 0, perChar: null, clean: null, tones: null, maxCombo: 0, died, encounter: view.encounter?.id ?? null, log: [] } };

const points = (e) => {
  if (mode === "tones" || mode === "read") return e[3] ? 0 : e[2] === 0 ? 1 : e[2] === 1 ? 0.4 : 0;
  if (e[3]) return 0.25;
  if (e[2] === 0) return 1;
  return Math.max(0.3, 0.7 - 0.15 * (e[2] - 1));
};
const stage = log.filter((e) => e[4] === 0).slice(0, planned);
const score = Math.min(1, stage.reduce((s, e) => s + points(e), 0) / planned);
let combo = 0, maxCombo = 0;
for (const e of log) { combo = !e[2] && !e[3] ? combo + 1 : 0; maxCombo = Math.max(maxCombo, combo); }
// A lesson's numbers are its final round's: what was written from memory.
const counted = mode === "learn" ? stage : log;
const cleanN = counted.filter((e) => !e[2] && !e[3]).length;
const lesson = answer?.lesson && typeof answer.lesson === "object" ? answer.lesson : {};
const count = (v) => Math.max(0, Math.min(10000, Math.round(Number(v) || 0)));
return {
  score,
  details: {
    sealed: counted.length,
    perChar: mode !== "tones" && counted.length ? Math.round(counted.reduce((s, e) => s + e[1], 0) / counted.length / 100) / 10 : null,
    clean: mode !== "tones" && counted.length ? r1((100 * cleanN) / counted.length) : null,
    tones: mode === "tones" && log.length ? r1((100 * cleanN) / log.length) : null,
    maxCombo,
    died,
    encounter: view.encounter?.id ?? null,
    log,
    // the lesson: a review visit or the first, how many exercises it took, how often a mistake sent a character back a step
    ...(mode === "learn" ? { lesson: { again: !!lesson.again, steps: count(lesson.steps), backs: count(lesson.backs) } } : {}),
  },
};
