// Daoshi ranks: a drill that spaces out. The run's score moves the card's rank, and the rank sets
// how long until it comes back. A pass (score ≥ passAt) climbs one rank; a poor run (< failBelow)
// falls two; anything between keeps the rank. A card not passed today stays available until its
// tries for the day are used up. Once a card has passed today, more runs that day (Go again) are
// practice: they're recorded but leave the rank where it is.
const DAYS = [0, 1, 3, 7, 14, 30, 60];
const prev = card.state ?? { rank: 0, runs: 0, best: null };
const s = attempt.score;
const today = ctx.day[0];
const extra = prev.passedOn === today;
const pass = s != null && s >= options.passAt;
const fail = s == null || s < options.failBelow;
const rank = extra ? prev.rank : pass ? Math.min(DAYS.length - 1, prev.rank + 1) : fail ? Math.max(0, prev.rank - 2) : prev.rank;
const state = { rank, runs: (prev.runs ?? 0) + 1, best: s == null ? (prev.best ?? null) : Math.max(prev.best ?? 0, s), last: s, passedOn: pass && !extra ? today : (prev.passedOn ?? null) };
if (!extra && !pass && ctx.doneToday + 1 < options.triesPerDay) return { due: ctx.now, state };
return { due: ctx.day[Math.min(Math.max(1, DAYS[rank]), options.maxDays, ctx.day.length - 1)], state };
