// A run: which encounter (difficulty) to play and the queue of prompts. Three kinds of item: a stage
// (each of its characters twice), a region's boss (a sample of the region's characters, once each, against
// one big demon: the level check) and the Tower (every character of the region, endlessly, until you fall).
// On an adaptive deck the encounter is the one whose predicted success is closest to the target
// (goal "practice", since the daoshi scheduler has no memory model); without a learner, "road".
// A stage's `learn` face is the 学堂 lesson instead: no encounter to pick, its own plan (see the end).
const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const ENC = {
  trail: { name: "Mountain trail", pinyin: true, hanzi: true, audio: "auto", ghostAfter: 1, pace: 0.75, mix: 0, elites: 0 },
  road: { name: "Night road", pinyin: true, hanzi: true, audio: "button", ghostAfter: 2, pace: 1, mix: 0.2, elites: 0.12 },
  night: { name: "Deep night", pinyin: false, hanzi: true, audio: "auto", ghostAfter: 2, pace: 1.25, mix: 0.3, elites: 0.25 },
  storm: { name: "Ink storm", pinyin: false, hanzi: false, audio: "button", ghostAfter: 0, pace: 1.5, mix: 0.5, elites: 0.35 },
};
const REASON = {
  trail: "a gentle path: pinyin and an early hint",
  road: "the usual road",
  night: "the fog thickens: you've been getting most of it right",
  storm: "an ink storm: you're ready for it",
};
const MODES = ["learn", "write", "tones", "read", "listen"];
// The lesson's own variants (lesson, refresher) sit in the same list for their prior difficulty; the games skip them.
const LESSON = ["lesson", "refresher"];
const games = (Array.isArray(fields.encounters) ? fields.encounters : []).filter((e) => e && !LESSON.includes(e.id));
const list = games.length ? games : [{ id: "road" }];
let pick = list.find((e) => e.id === "road") ?? list[0], reason;
if (learner) {
  const best = Math.max(...list.map((e) => e._known ?? 1));
  const cost = (e) => Math.abs((e._p ?? 0.5) - learner.target) + 0.05 * (e._seen ?? 0);
  pick = list.filter((e) => (e._known ?? 1) >= best).sort((a, b) => cost(a) - cost(b))[0];
  reason = REASON[pick.id];
}
const enc = { id: pick.id, ...(ENC[pick.id] ?? ENC.road) };

const kind = ["boss", "tower"].includes(fields.kind) ? fields.kind : "stage";
// Only a stage has a lesson; a leftover learn card on anything else plays the fight.
const mode = MODES.includes(face) && (face !== "learn" || kind === "stage") ? face : "write";
const BOSS_SIZE = 12;
const allChars = Array.from(String(fields.chars ?? ""));
const chars = kind === "boss" ? rng.shuffle(allChars).slice(0, BOSS_SIZE) : allChars;
const words = (Array.isArray(fields.words) ? fields.words : []).filter((w) => w && w.w);
const review = (Array.isArray(fields.review) ? fields.review : []).filter((w) => w && w.w);
const hasAudio = words.some((w) => w.a);
// Without recordings the tones mode can't be heard: show the characters and pinyin to read the tones from.
if (mode === "tones" && !hasAudio) { enc.hanzi = true; enc.pinyin = true; enc.audio = "none"; }
// Reading is the answer in read mode, and the word is only heard in listen mode.
if (mode === "read") enc.pinyin = false;
if (mode === "listen") enc.pinyin = !hasAudio;

if (mode === "learn") return lesson();

// Each stage character twice (each time in a different word when there is one), plus review.
const queue = [];
for (const c of chars) {
  let ws = words.map((w, i) => ({ w, i })).filter(({ w }) => (w.t ?? []).some((k) => Array.from(w.w)[k] === c));
  // Listening and tones need a recording: use the words that have one, when any do.
  if ((mode === "listen" || mode === "tones") && ws.some(({ w }) => w.a)) ws = ws.filter(({ w }) => w.a);
  const order = rng.shuffle(ws);
  for (let n = 0; n < (kind === "stage" ? 2 : 1); n++) {
    const hit = order[n % Math.max(1, order.length)];
    if (!hit) continue;
    queue.push({ c, w: hit.i, r: 0 });
  }
}
// The Tower has no end: its score is how far you get against a target.
const planned = kind === "tower" ? Math.max(1, Number(fields.target) || 30) : queue.length;
// Stage demon fights (write) stay strictly on that stage's own characters; the other stage games mix in earlier ones.
const reviewN = kind === "stage" && mode !== "write" && enc.mix > 0 && review.length ? Math.round((planned * enc.mix) / (1 - enc.mix)) : 0;
const reviewPool = rng.shuffle(review.map((w, i) => i));
for (let n = 0; n < reviewN; n++) {
  const i = reviewPool[n % reviewPool.length], w = review[i];
  const t = (w.t ?? [0])[0];
  queue.push({ c: Array.from(w.w)[t], w: i, r: 1 });
}
// Shuffle, then pull apart any prompt that repeats the one just before it.
const q = rng.shuffle(queue);
for (let i = 1; i < q.length; i++) {
  if (q[i].c === q[i - 1].c) {
    const j = q.findIndex((x, k) => k > i && x.c !== q[i].c);
    if (j > 0) [q[i], q[j]] = [q[j], q[i]];
  }
}

return {
  view: {
    mode,
    kind,
    title: String(fields.title ?? ""),
    chars: chars.join(""),
    words,
    review: reviewN ? review : [],
    queue: q,
    planned,
    encounter: enc,
    reason: reason ?? "",
    // the pass mark the result screen shows: the deck's target success (the daoshi scheduler's passAt matches it)
    pass: learner?.target ?? 0.85,
    // For editions that vary the setting: how many times this card has been played (or a random number),
    // the stage's level, and a pinned world if any.
    turn: learner?.card?.reps ?? rng.int(0, 9999),
    level: Number(fields.level) || 1,
    world: String(fields.world ?? "cycle"),
    speed: num(fields.speed, 0.25, 4, 1),
    hints: fields.hints !== false,
    sound: fields.sound !== false,
  },
  key: {},
  variant: pick.id,
  reason,
};

// The 学堂 lesson (the learn face): each character met, watched, traced, copied and recalled, then a final round
// from memory that the score counts (queue: each character once, shuffled). A first visit teaches everything; a
// card seen before (or a placement probe or quick check) starts with the final round and teaches again only
// what was forgotten. The game plays the steps; this says what each character is and the words it lives in.
function lesson() {
  const again = !!learner && ((learner.card?.reps ?? 0) > 0 || !!learner.placement || !!learner.quickCheck);
  const multi = (w) => Array.from(w.w).length > 1;
  const plan = chars.map((c) => {
    const ws = words.map((w, i) => ({ w, i })).filter(({ w }) => (w.t ?? []).some((k) => Array.from(w.w)[k] === c));
    // a recorded word first, and a word of two or more characters before the character alone (context)
    ws.sort((a, b) => Number(!!b.w.a) - Number(!!a.w.a) || Number(multi(b.w)) - Number(multi(a.w)) || a.i - b.i);
    return { c, words: ws.map((x) => x.i) };
  });
  // The final round asks each character in another word than the one it was recalled in, when it has one.
  const queue = rng.shuffle(plan.map((p) => ({ c: p.c, w: p.words.length > 1 ? p.words[1] : (p.words[0] ?? 0), r: 0 })));
  for (let i = 1; i < queue.length; i++) if (queue[i].c === queue[i - 1].c) { const j = (i + 1) % queue.length; [queue[i], queue[j]] = [queue[j], queue[i]]; }
  const id = again ? "refresher" : "lesson";
  const reason = again ? "what you remember first; what you forgot is taught again" : "new characters, one step at a time";
  return {
    view: {
      mode: "learn",
      kind,
      title: String(fields.title ?? ""),
      chars: chars.join(""),
      words,
      review: [],
      queue,
      planned: queue.length,
      // no timer and no hearts: the gentlest encounter, always
      encounter: { id, name: again ? "Review lesson" : "First lesson", pinyin: true, hanzi: true, audio: "auto", ghostAfter: 2, pace: 1, mix: 0, elites: 0 },
      reason,
      lesson: { again, plan },
      pass: learner?.target ?? 0.85,
      turn: learner?.card?.reps ?? rng.int(0, 9999),
      level: Number(fields.level) || 1,
      world: String(fields.world ?? "cycle"),
      speed: 1,
      hints: fields.hints !== false,
      sound: fields.sound !== false,
    },
    key: {},
    variant: id,
    reason,
  };
}
