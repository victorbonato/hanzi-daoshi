// Replays PLAN.md 4.1's worked example (stage 7's first two weeks) through scheduler/schedule.js.
//   node tools/test_schedule.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const here = new URL("..", import.meta.url).pathname;
const code = readFileSync(here + "scheduler/schedule.js", "utf8");
const meta = JSON.parse(readFileSync(here + "scheduler/scheduler.json", "utf8"));
const options = Object.fromEntries(meta.options.map((o) => [o.name, o.default]));
const schedule = new Function("card", "attempt", "options", "ctx", code);

const DAY = 86400000, start = Date.UTC(2026, 10, 1, 4);
const iso = (d) => new Date(start + d * DAY).toISOString();
// [day, score, rank after, back on day (null = right away)]
const steps = [[1, 0.62, 0, null], [1, 0.79, 0, 2], [2, 0.88, 1, 3], [3, 0.9, 2, 6], [6, 0.86, 3, 13], [13, 0.41, 1, null], [13, 0.87, 2, 16]];

let state = null, lastDay = 0, today = 0;
for (const [day, score, rank, back] of steps) {
  today = day === lastDay ? today + 1 : 0;
  lastDay = day;
  const ctx = { now: iso(day), day: Array.from({ length: 400 }, (_, i) => iso(day + i)), doneToday: today, history: [] };
  const r = schedule({ state }, { score, rating: null }, options, ctx);
  state = r.state;
  assert.equal(state.rank, rank, `day ${day} score ${score}: rank`);
  assert.equal(r.due, back == null ? ctx.now : iso(back), `day ${day} score ${score}: due`);
}
assert.equal(state.runs, 7);
assert.equal(state.best, 0.9);
console.log("schedule: PLAN 4.1 example replays exactly");

// Go again after a pass: the extra runs that day don't move the rank, up or down.
{
  let st = null;
  const ctx = { now: iso(20), day: Array.from({ length: 400 }, (_, i) => iso(20 + i)), doneToday: 0, history: [] };
  const a = schedule({ state: st }, { score: 0.9 }, options, ctx); st = a.state;
  const b = schedule({ state: st }, { score: 0.95 }, options, { ...ctx, doneToday: 1 }); st = b.state;
  const c = schedule({ state: st }, { score: 0.3 }, options, { ...ctx, doneToday: 2 });
  assert.equal(a.state.rank, 1); assert.equal(b.state.rank, 1); assert.equal(c.state.rank, 1);
  assert.equal(b.due, a.due); assert.equal(c.due, a.due);
  // The next day counts again.
  const next = { now: iso(21), day: Array.from({ length: 400 }, (_, i) => iso(21 + i)), doneToday: 0, history: [] };
  assert.equal(schedule({ state: c.state }, { score: 0.9 }, options, next).state.rank, 2);
  console.log("schedule: Go again after a pass leaves the rank alone");
}
