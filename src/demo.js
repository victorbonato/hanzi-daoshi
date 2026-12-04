// An example run for watch mode: a decent learner who gets most prompts clean, needs a hint once,
// and sometimes falls near the end.
const queue = Array.isArray(view.queue) ? view.queue : [];
const unitOf = (q) => (view.mode === "tones" ? ((q.r ? view.review : view.words)[q.w] ?? {}).w : q.c);
const fall = rng.bool(0.3) ? rng.int(Math.floor(queue.length * 0.7), queue.length - 1) : queue.length;
const log = [];
let ms = 1500;
for (let i = 0; i < Math.min(fall, queue.length); i++) {
  const wrong = rng.bool(0.22) ? rng.int(1, 2) : 0;
  const hint = wrong > 1 && rng.bool(0.4) ? 1 : 0;
  const t = 2200 + rng.int(0, 3000) + wrong * 1400;
  log.push([unitOf(queue[i]), t, wrong, hint, queue[i].r ? 1 : 0]);
  ms += t + rng.int(300, 900);
}
return { mode: view.mode, log, ms, died: fall < queue.length ? unitOf(queue[fall]) : null, sealed: log.length, encounter: view.encounter?.id };
