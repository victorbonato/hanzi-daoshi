// 学堂 xuétáng, the schoolhouse (the learn face): a stage's new characters taught by the master in his study, untimed
// and without hearts. He presents each one (its reading, a fuller meaning, its words to hear), shows its parts and
// where it comes from (data/teach.json, from open etymology data), demonstrates its strokes with his brush, has you
// trace it over a pale red model (描红) and then write it from memory. A wrong stroke: he shows that stroke again and
// encourages you; a step written with mistakes is taught again once you've finished it. A final round asks each
// character once more from memory, shuffled: only that round is logged for the score. A card seen before
// (view.lesson.again, from src/prepare.js) starts with that round and teaches again only what was forgotten.
GAMES.learn = function () {
  const view = etude.view || {};
  const LES = view.lesson || {};
  const AGAIN = !!LES.again;
  const words = view.words || [];
  const HINTS = view.hints !== false;
  const STEPS = ["meet", "origin", "watch", "trace", "recall"]; // step 5: learned
  const ZH = { meet: "认字", origin: "字源", watch: "笔顺", trace: "描红", recall: "默写", test: "考试", break: "考试" };
  const NAME = { meet: "MEET", origin: "ORIGIN", watch: "WATCH", trace: "TRACE", recall: "FROM MEMORY", test: "TEST", break: "FINAL ROUND" };
  // After a clean step, how many other exercises come before that character's next one: the trace follows the
  // demonstration at once, the recall comes after one other character's lesson. WINDOW: characters under way at once.
  const GAP = { 3: 0, 4: 1 };
  // A finished character stays on the paper HOLD seconds (HOLD_MISS after a mistake, to see it and what he says) before
  // the lesson moves on; starting to write after GRACE skips the rest, a touch before it is ignored.
  const WINDOW = 3, MAX_BACKS = 3, HOLD = 2.0, HOLD_MISS = 2.8, GRACE = 0.6, PER_STROKE = 0.62;
  const WRITES = new Set(["trace", "recall", "test"]);
  const PALE = "#e7a495", GUIDE = "#e0b9a4", STAMP = "#b8261c";
  // On the paper: ink, a softer brown, the red of tone marks and seals, the slip's paper and edge.
  const P = { ink: "#1b1714", soft: "#6e5b47", red: "#a8321f", blue: "#2c4f86", green: "#3d6b35", slip: "#f3e7c9", edge: "#7a4a2c", pale: "#d8c8a8" };
  // The art (tools/prep_pixel.py makes it to fit): the study's desk edge is row `desk` of its 270x480 picture; the
  // master's poses are `w` x `h` cells, standing on their bottom edge (his waist, hidden behind the desk).
  const ART = { desk: 228, w: 100, h: 104, poses: ["idle", "blink", "talk", "point", "pleased", "brush-up", "brush-down", "encourage"] };
  // the traditional name of each kind of character (六书), from the etymology type
  const KIND = { pictographic: ["象形", "A PICTURE"], ideographic: ["会意", "AN IDEA"], pictophonetic: ["形声", "MEANING + SOUND"] };
  // a part's colour, on the character and in its label: by its role (meaning red, sound blue), else by its place
  // (red, green, then blue, so blue mostly means sound)
  const PART_C = [P.red, P.green, P.blue];

  // ---------------------------------------------------------------- the lesson's plan
  const plan = Array.isArray(LES.plan) && LES.plan.length ? LES.plan : Array.from(String(view.chars || "")).map((c) => ({ c, words: [] }));
  const chars = plan.map((p, i) => ({ c: p.c, i, words: (p.words || []).filter((k) => words[k]), step: 0, best: 0, ready: 0, backs: 0, started: false, fix: false, testW: null }));
  const N = chars.length;
  const finals = (view.queue || []).map((q) => ({ ...q }));
  let ending = null;
  let phase = AGAIN ? "test" : "teach", cur = null, turn = 0, fi = 0, tested = 0, steps = 0, backs = 0, breakShown = AGAIN, met = 0;
  // what the master says about each character's parts and origin (data/teach.json; none: he says less)
  let TEACH = {}, TH = { chars: {}, tags: {} }, MAN = { screens: {}, puppets: {} };
  const windowPics = {};

  const charOf = (c) => chars.find((x) => x.c === c);
  const fallbackWord = (c) => ({ w: c, p: (core.DATA[c]?.p || [])[0] || "", syl: [(core.DATA[c]?.p || [])[0] || ""], tones: [], en: [(core.DATA[c]?.en || [])[0] || ""], t: [0] });
  const wordAt = (ch, k = 0) => words[ch.words[k]] ?? words[ch.words[0]] ?? fallbackWord(ch.c);
  const spots = (w, c) => Array.from(w.w).map((x, k) => (x === c ? k : -1)).filter((k) => k >= 0);
  const short = (g) => { const s = String(g || "").replace(/\s*\([^)]*\)/g, "").split(";").map((x) => x.trim()).filter(Boolean).slice(0, 2).join("; "); return s || String(g || ""); };
  // The character's reading as its word says it, unless the word says it in the neutral tone (那边 nàbian: 边 is biān)
  // or as an erhua r.
  const readingOf = (ch) => {
    const w = wordAt(ch), k = spots(w, ch.c)[0] ?? 0, s = w.syl?.[k] ?? "", own = core.DATA[ch.c]?.p || [];
    if (own.includes(s)) return s;
    const bare = core.stripTone(s);
    return (bare && bare !== "r" && own.find((p) => core.stripTone(p) === bare)) || (s && s !== "r" ? s : own[0] || w.p || "");
  };
  // The fuller meaning (CC-CEDICT's glosses, as `def`), a few senses, where the master explains: when he presents the
  // character, and in the prompt to write it from memory.
  const full = (x, max = 64) => {
    const d = x?.def ?? x?.en ?? [], out = [];
    for (const g of (Array.isArray(d) ? d : [d]).map((s) => String(s).trim()).filter(Boolean)) { if (out.length && [...out, g].join("; ").length > max) break; out.push(g); }
    return out.join("; ");
  };
  const defOf = (ch) => full(core.DATA[ch.c]) || full(wordAt(ch));
  // the origin step's lines: only when there are parts or an origin to tell (a look-alike alone is said on meeting it)
  const teachOf = (c) => (TEACH[c]?.say?.some((s) => s.k !== "like") ? TEACH[c] : null);
  const likeOf = (c) => (teachOf(c) ? [] : (TEACH[c]?.say ?? []).filter((s) => s.k === "like").map((s) => s.t));

  // ---------------------------------------------------------------- layout
  // From the bottom: the ink band, the practice sheet on the desk (up to 252 px square), the desk's far edge, the
  // master behind it (in the moon window), and his slip of paper under the top bar. A taller screen shows more of
  // the study between the slip and the master.
  const lay = () => {
    const { NW, NH, TOP, BAR, DY } = core;
    const S = Math.max(200, Math.min(252, Math.round(NH * 0.44)));
    const sheet = { x: Math.round((NW - S) / 2), y: BAR - 6 - S, w: S, h: S };
    const deskY = sheet.y - 7, mBottom = deskY + 8, mTop = mBottom - ART.h;
    // the slip fits what he says (all of it, so it doesn't grow while he speaks): two to four lines, five on a tall
    // screen; with the prompt to write from memory under them, two
    const prompt = SP.prompt && !!cur?.word, most = prompt ? 2 : DY >= 60 ? 5 : 4;
    const rows = Math.max(prompt ? 1 : 2, Math.min(most, SP.segs.reduce((n, sg) => n + richWrap(sg.t, NW - 24).length, 0)));
    const slip = { x: 4, y: TOP + 9, w: NW - 8, h: Math.min(10 + rows * 15 + (prompt ? 40 : 0), mTop - 6 - (TOP + 9)), rows, prompt };
    return { sheet, deskY, slip, master: { x: Math.round(NW / 2), y: mBottom, top: mTop }, box: { cx: sheet.x + S / 2, cy: sheet.y + S / 2, size: Math.round(S * 0.8) } };
  };
  let LY = null;

  // A character's reference strokes as point lists in a square, cached (the model, the watch animation, the trace).
  const models = new Map();
  const modelAt = (c, cx, cy, size, n = 24) => {
    const key = `${c}|${Math.round(cx)}|${Math.round(cy)}|${Math.round(size)}|${n}`;
    if (!models.has(key)) { if (models.size > 60) models.clear(); models.set(key, core.modelStrokes(c, cx, cy, size, n)); }
    return models.get(key);
  };
  // Ink paths for a model with an even brush speed, so it lands and lifts like a written stroke.
  const brushOf = (pts) => { let t = 0; const ts = pts.map((p, i) => (i ? (t += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) / 0.25) : 0)); return { pts, ts }; };
  const boxModel = (c) => modelAt(c, LY.box.cx, LY.box.cy, LY.box.size);
  const brushBase = () => Math.max(6, Math.round(LY.box.size / 15));
  // the player's brush on the sheet: tracing, a little under the model's, so it fills the red like a brush would;
  // writing freely, a little finer
  const inkBase = () => Math.max(5, Math.round(brushBase() * (cur?.kind === "trace" ? 0.62 : 0.5)));

  // ---------------------------------------------------------------- the core
  const core = makeCore({
    name: "hall",
    world: null, // the study is the hall's own scene
    images: { study: "hall-study.png", master: { file: "hall-master.png", w: ART.w, h: ART.h, frames: ART.poses } },
    sages: false, // only the demon fight shows the player's sage
    bar: 40,
    label: "学堂, the schoolhouse: the master teaches this stage's characters",
    help: "The schoolhouse: the master shows you each new character, its parts and its strokes; you trace it over the red model, then write it from memory. A wrong stroke: he shows it again. The last round, from memory, is the score. <kbd>H</kbd> hint, <kbd>Del</kbd> clear, <kbd>Space</kbd> hear the word, <kbd>Enter</kbd> next.",
    title: () => ({
      zh: "", // drawn in the Kai font below: the pixel font has no 堂
      name: "THE SCHOOLHOUSE",
      how: AGAIN ? "REVIEW THIS STAGE'S CHARACTERS" : "LEARN THIS STAGE'S CHARACTERS",
      text: AGAIN
        ? "Write each character from memory first. Whatever you have forgotten, the master teaches again."
        : "Meet each new character and trace it, then write them all from memory: that round is your score. Next come the demons, the crane, the lanterns and the letter writer.",
      foot: `${N} ${AGAIN ? "" : "NEW "}CHARACTERS`,
      world: false,
    }),
    hud: () => ({
      icon: phase === "test" ? "考" : "学", iconColor: C().gold,
      tally: phase === "test" ? `${tested}/${finals.length}` : `${chars.filter((x) => x.step >= 5).length}/${N}`,
      progress: progress(), progressColor: C().gold,
    }),
    load: () => loadWindow(),
    start: () => next(),
    penArea: () => (LY ? LY.sheet : null),
    penDown: () => { if (cur && cur.doneAt != null) { if (core.playTime - cur.doneAt < GRACE) core.dropPen("hold"); else settle(); } },
    update: (dt) => {
      if (!cur) return;
      cur.t += dt;
      if (cur.window && (cur.window.t += dt) >= 4.5) finishWindow();
      if (cur.ghost) cur.ghost.t += dt;
      for (const f of cur.fails) f.age += dt;
      cur.fails = cur.fails.filter((f) => f.age < 0.7);
      if (cur.kind === "watch" && !cur.watched && cur.t / PER_STROKE >= (core.DATA[cur.ch.c]?.s.length ?? 0) + 0.4) watched();
      if (cur.doneAt != null && core.playTime - cur.doneAt >= (cur.clean ? HOLD : HOLD_MISS) && !core.pen) settle();
    },
    draw: () => drawScene(),
    drawHi: (ctx) => drawWindow(ctx),
    drawUi: () => drawBar(),
    resultBg: () => { LY = lay(); drawRoom(); drawMaster("pleased"); drawDeskFront(); },
    tap: (p) => tapAt(p),
    stroke: (s) => onStroke(s),
    key: (k) => {
      if (k === "?" || k === "h") hint();
      else if (k === "Backspace" || k === "Delete") clear();
      else if (k === " ") say();
      else if (k === "Enter" || k === "ArrowRight" || k === "n") goNext();
    },
    answer: (a) => ({ ...a, lesson: { again: AGAIN, steps, backs } }),
    dataset: () => ({ unit: cur?.ch?.c ?? "", strokes: cur?.strokes?.length ?? 0, step: cur?.kind ?? "", lesson: phase, pose: poseNow() }),
    snapshot: () => ({ c: cur?.ch?.c ?? null, kind: cur?.kind ?? null, phase, turn, tested, steps, backs }),
    result: (R, spec) => resultOf(R, spec),
  });
  const C = () => core.C;
  const g = core.g;
  if (core.has("teach.json")) core.fetchAsset("teach.json").then((r) => r.json()).then((d) => { TEACH = d && typeof d === "object" ? d : {}; }).catch(() => {});
  const loadWindow = async () => {
    // The master's window (a character's theatre scene in the round window, the theatre's line as an example) is
    // shelved with the theatre: without its roles (theatre.json, left out of the pack) he teaches as before.
    if (!core.has("theatre.json")) return;
    const json = (f) => core.has(f) ? core.fetchAsset(f).then((r) => r.json()) : Promise.resolve(null);
    const [th, man] = await Promise.all([json("theatre.json"), json("th-assets.json")]);
    if (th) TH = th;
    if (man) MAN = man;
    const files = new Set();
    for (const ch of chars) {
      const role = TH.chars[ch.c], tag = TH.tags[role?.solves?.[0]];
      if (!role || role.role === "line" || !tag) continue;
      for (const e of [MAN.screens[tag.scene], ch.c === "冷" ? MAN.screens["river-ice"] : null, MAN.puppets[`thing:${ch.c}`], MAN.puppets[`npc:${tag.who?.[0] || "traveller"}`], MAN.puppets["npc:traveller"], MAN.puppets[`prop:${tag.prop}`]]) if (e?.file) files.add(e.file);
    }
    await Promise.all([...files].map(async (file) => {
      if (!core.has(file)) return;
      try {
        const blob = await (await core.fetchAsset(file)).blob();
        const url = URL.createObjectURL(blob), img = new Image();
        await new Promise((resolve) => { img.onload = resolve; img.onerror = resolve; img.src = url; });
        URL.revokeObjectURL(url);
        if (img.naturalWidth) windowPics[file] = img;
      } catch {}
    }));
  };
  const progress = () => {
    const done = (AGAIN ? 0 : chars.reduce((s, x) => s + Math.min(5, x.best), 0)) + tested;
    return done / Math.max(1, (AGAIN ? 0 : 5 * N) + finals.length);
  };

  // ---------------------------------------------------------------- the master's words
  // What he says goes on his slip a little at a time, as if spoken: one or more lines, each typed out after the one
  // before (a pause between, longer after a longer line). His pose follows: talking (or the pose the words ask for)
  // while he speaks, a moment more, then the step's own. A tap on the slip shows everything at once.
  const CPS = 46;
  let SP = { segs: [], t: 0, pose: null, prompt: false };
  const units = (s) => Array.from(String(s)).length;
  const timeline = () => {
    let at = 0;
    for (const s of SP.segs) { s.at = at; at += units(s.t) / CPS + 0.55 + units(s.t) * 0.022; }
  };
  const speak = (texts, o = {}) => {
    SP = { segs: (Array.isArray(texts) ? texts : [texts]).filter(Boolean).map((x) => (typeof x === "string" ? { t: x } : { ...x })), t: 0, pose: o.pose ?? "talk", prompt: !!o.prompt };
    timeline();
    core.trace("say", { t: SP.segs.map((s) => s.t).join(" ") });
  };
  // one more line after what he is saying now
  const addLine = (t) => { const last = SP.segs.at(-1); SP.segs.push({ t, at: last ? Math.max(SP.t, last.at + units(last.t) / CPS + 0.4) : SP.t }); };
  const typedTo = () => { const last = SP.segs.at(-1); return last ? last.at + units(last.t) / CPS : 0; };
  const typing = () => SP.t < typedTo();
  const idle = () => Math.max(0, SP.t - typedTo());
  const hurry = () => { const end = typedTo(); if (SP.t < end) { const shift = end - SP.t; SP.t = end; return shift > 0.05; } return false; };
  // the line being spoken, or the last one
  const segNow = () => { let k = -1; SP.segs.forEach((s, i) => { if (SP.t >= s.at) k = i; }); return k; };
  // Rotating choices, so he doesn't say the same thing twice in a row.
  const turns = {};
  const pick = (name, list) => { const i = (turns[name] = ((turns[name] ?? -1) + 1) % list.length); return list[i]; };
  const plural = (n) => (n === 1 ? "one stroke" : `${n} strokes`);
  const LINE = {
    trace: ["Your turn. Trace over the red, stroke by stroke.", "Now you: follow the red, in order.", "Your brush now. Over the red, one stroke at a time."],
    recall: ["Now from memory. You know this one.", "From memory now: no model.", "Let's see if you remember it."],
    test: ["From memory: this one?", "And this one?", "Next, from memory.", "This one now."],
    wrong: ["Not quite. Watch this stroke.", "Almost. Like this.", "Gently: it goes like this.", "Let me show you that one again."],
    testWrong: ["Take your time.", "Not that one. Think of how it starts.", "Easy. Try that stroke again."],
    good: ["Beautiful.", "Well done.", "Lovely brushwork.", "That's it!", "很好! Very good."],
    learned: ["You remember it. 学会了!", "From memory, and well done.", "Yes! That's the one."],
    present: ["Next, {c}, {p}.", "Here is {c}, {p}.", "Now {c}, {p}."],
  };
  // The master: the pose of the moment, else the step's; he blinks now and then.
  let ACT = { pose: null, until: 0 };
  const act = (pose, sec) => { ACT = { pose, until: core.t + sec }; };
  const poseNow = () => {
    if (ACT.pose && core.t < ACT.until) return ACT.pose;
    if (cur?.kind === "watch" && !cur.watched) return cur.t / PER_STROKE - Math.floor(cur.t / PER_STROKE) < 0.8 ? "brush-down" : "brush-up";
    if (SP.segs.length && SP.t < typedTo() + 0.5) return SP.pose;
    if (cur?.kind === "origin") return "point";
    return core.t % 3.7 < 0.14 ? "blink" : "idle";
  };

  // ---------------------------------------------------------------- the flow
  // The characters being taught take turns: a new one is met, shown, demonstrated and traced in one go; its recall
  // comes after one other character's lesson. At most WINDOW are under way; when none is due, the next one is met.
  const next = () => {
    cur = null;
    if (phase === "teach") {
      const live = chars.filter((x) => x.started && x.step < 5);
      const due = live.filter((x) => x.ready <= turn).sort((a, b) => a.ready - b.ready || b.step - a.step || a.i - b.i)[0];
      if (due) return begin(due);
      const fresh = chars.find((x) => !x.started);
      if (fresh && live.length < WINDOW) return begin(fresh);
      const soon = live.sort((a, b) => a.ready - b.ready || a.i - b.i)[0];
      if (soon) return begin(soon);
      if (fresh) return begin(fresh);
      phase = "test";
    }
    if (!breakShown && finals.length) { breakShown = true; return show({ kind: "break" }); }
    // A character missed in the final round is taught again (traced, then recalled).
    const fix = chars.filter((x) => x.fix && x.step < 5);
    const due = fix.filter((x) => x.ready <= turn).sort((a, b) => a.ready - b.ready || a.i - b.i)[0];
    if (due) return begin(due);
    if (fi < finals.length) { const q = finals[fi++]; return show({ kind: "test", q, ch: charOf(q.c) ?? chars[0], word: words[q.w] ?? null }); }
    const soon = fix.sort((a, b) => a.ready - b.ready)[0];
    if (soon) return begin(soon);
    finishLesson();
  };
  const begin = (ch) => {
    ch.started = true;
    const kind = STEPS[Math.max(0, Math.min(4, ch.step))];
    show({ kind, ch, word: ch.fix && ch.testW != null && kind === "recall" ? words[ch.testW] : null });
  };
  const show = (o) => {
    const ch = o.ch ?? null;
    cur = { kind: o.kind, ch, q: o.q ?? null, word: o.word ?? (ch ? wordAt(ch) : null), since: core.playTime, t: 0, strokes: [], fits: null, wrong: 0, wrongHere: 0, hinted: false, ghost: null, fails: [], doneAt: null, morph: null, watched: false, clean: false };
    core.trace("step", { c: ch?.c ?? null, kind: o.kind, fix: !!ch?.fix });
    ACT = { pose: null, until: 0 };
    if (o.kind === "meet" && ch) core.say(core.charWord(ch.c));
    else if (cur.word && (o.kind === "recall" || o.kind === "test")) core.say(cur.word, HD_VOICES.olderMan);
    if (o.kind === "break") core.chip.full();
    introduce();
  };
  // What the master says as a step begins.
  const introduce = () => {
    const k = cur.kind, ch = cur.ch, c = ch?.c, p = ch ? readingOf(ch) : "";
    if (k === "meet") {
      const d = defOf(ch), first = met++ === 0;
      const hello = first ? `Welcome to my study. Our first character: ${c}, ${p}.` : pick("present", LINE.present).replace("{c}", c).replace("{p}", p);
      const role = TH.chars[c];
      const example = role?.role === "line" && role.line ? `You’ll hear it in songs: ${role.line.zh} “${role.line.en}”` : null;
      const intro = role && role.role !== "line" && TH.tags[role.solves?.[0]] ? "This one is better shown than told. Watch the window." : null;
      speak([hello, d ? `Meaning: ${d}.` : null, ...likeOf(c), example, intro], { pose: first ? "encourage" : "talk" });
    } else if (k === "origin") {
      const T = teachOf(c);
      speak(T.say.map((s) => ({ t: s.t, h: s.h })), { pose: "point" });
    } else if (k === "watch") {
      const n = core.DATA[c]?.s.length ?? 0;
      speak(ch.backs ? `Watch once more: ${plural(n)}.` : `Watch my brush: ${plural(n)}.`, { pose: "brush-up" });
    } else if (k === "trace") {
      speak(ch.fix ? `Let's go over ${c} once more. Trace it over the red.` : ch.backs ? "Once more over the red. Slowly." : pick("trace", LINE.trace), { pose: "point" });
    } else if (k === "recall") {
      speak(pick("recall", LINE.recall), { pose: "talk", prompt: true });
    } else if (k === "test") {
      speak(AGAIN && tested === 0 ? "Welcome back. Let's see what you remember." : pick("test", LINE.test), { pose: "talk", prompt: true });
    } else if (k === "break") {
      speak(AGAIN ? ["Each character once, from memory.", "What you've forgotten, we go over again."] : ["Well done. Now each character once more, from memory and in a new order.", "Take your time: there's no timer. This round is your score."], { pose: "encourage" });
    }
  };
  // The exercise just finished (after its moment on screen): where its character goes next.
  const settle = () => {
    const x = cur;
    if (!x) return next();
    const ch = x.ch;
    steps++;
    if (x.kind === "break") return next();
    if (x.kind === "meet") { ch.step = teachOf(ch.c) ? 1 : 2; ch.best = Math.max(ch.best, ch.step); return begin(ch); }
    if (x.kind === "origin") { ch.step = 2; ch.best = Math.max(ch.best, 2); return begin(ch); }
    if (x.kind === "watch") { ch.step = 3; ch.best = Math.max(ch.best, 3); return begin(ch); }
    turn++;
    if (x.kind === "test") {
      tested++;
      if (!x.clean) { ch.fix = true; ch.testW = x.q.w; ch.step = 3; ch.backs = 0; ch.ready = turn + 1; }
      return next();
    }
    // after MAX_BACKS steps back it moves on anyway (the final round still asks it), so no one is stuck on one
    // a clean trace is learned: the final round asks each one from memory (only a character taught again after it,
    // a second look, is written from memory before it)
    if (x.clean || ch.backs >= MAX_BACKS) { ch.step = x.kind === "trace" && !ch.fix ? 5 : ch.step + 1; ch.ready = turn + (GAP[ch.step] ?? 0); }
    else { ch.step = Math.max(2, ch.step - 1); ch.backs++; backs++; ch.ready = turn + (ch.step === 2 ? 0 : 1); }
    ch.best = Math.max(ch.best, ch.step);
    next();
  };
  const finishLesson = () => {
    cur = null;
    const first = core.log.filter((e) => e[4] === 0), clean = first.filter((e) => !e[2] && !e[3]).length;
    speak(["下课! Class is over.", clean === first.length ? "Every one from memory. Well done today." : "Well done today. What slipped, we'll see again.", AGAIN ? null : "Now try them in the games: the demons, the crane, the lanterns and the letter writer."], { pose: "pleased" });
    act("pleased", 6);
    ending = { clean, of: first.length };
    // the ending is the study itself: the master's farewell on his slip, the result on the sheet
    core.end({ won: true, overlay: false, delay: 3.4 });
  };
  // A character written in full: the strokes slide into the model where they were written, then its moment.
  const complete = () => {
    const x = cur, c = x.ch.c;
    if (x.kind === "recall" || x.kind === "test") core.learnCharacter(c);
    x.clean = !x.wrong && !x.hinted;
    x.doneAt = core.playTime;
    x.ghost = null;
    let to;
    if (x.kind === "trace") to = boxModel(c);
    else {
      const ref = core.ref(c), r = JUDGE.check(ref, x.strokes, false);
      const inv = r.inv && !(x.strokes.length === 1 && ref[0].span < 22) ? r.inv : core.toBox(LY.box.cx, LY.box.cy, LY.box.size);
      to = core.DATA[c].s.map((st) => KM.resample(st, 24).map(inv));
    }
    x.morph = { from: x.strokes.map((st) => KM.resample(st, 24)), to };
    const { sheet } = LY;
    if (x.kind === "test" || (x.kind === "recall" && x.ch.fix)) {
      // the final round is the score; a second look after it is shown but doesn't count
      core.record(x.kind === "test" ? x.q : { c, w: x.ch.testW ?? 0, r: 0, retry: true }, { since: x.since, wrong: x.wrong, hinted: x.hinted });
    }
    core.trace("seal", { unit: c, kind: x.kind, wrong: x.wrong, helped: x.hinted ? 1 : 0 });
    if (x.clean) {
      core.chip.seal(); core.buzz(15);
      core.burst(sheet.x + sheet.w / 2, sheet.y + sheet.h / 2, [C().gold, C().red, C().white], 18);
      speak(x.kind === "recall" ? pick("learned", LINE.learned) : pick("good", LINE.good), { pose: "pleased", prompt: x.kind !== "trace" });
      act("pleased", 1.4);
    } else {
      core.chip.done();
      const kept = x.kind === "test" ? "We'll go over this one again, after the round." : x.ch.backs >= MAX_BACKS ? "Nearly. We'll meet it again in the last round." : x.kind === "trace" ? "Good. Let's watch it once more." : "Good. Let's trace it once more, then try again.";
      speak(kept, { pose: "encourage", prompt: x.kind !== "trace" });
    }
  };

  // ---------------------------------------------------------------- writing
  const meanDist = (A, B) => { let s = 0; for (let i = 0; i < A.length; i++) s += Math.hypot(A[i][0] - B[i][0], A[i][1] - B[i][1]); return s / A.length; };
  const span = (pts) => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return Math.max(x1 - x0, y1 - y0); };
  const onStroke = (s) => {
    if (!cur || !WRITES.has(cur.kind) || cur.doneAt != null || !core.DATA[cur.ch.c]) return;
    if (cur.kind === "trace") traceStroke(s); else freeStroke(s);
  };
  // Tracing: the stroke must lie on the model's next stroke, where it is drawn.
  const traceStroke = (s) => {
    const M = boxModel(cur.ch.c), k = cur.strokes.length, want = M[k], tol = LY.box.size * 0.13;
    let ok = false, why = "";
    if (s.dot) {
      const mid = want[Math.floor(want.length / 2)];
      ok = span(want) < LY.box.size * 0.2 && Math.hypot(s[0] - mid[0], s[1] - mid[1]) <= tol;
      if (!ok && span(want) >= LY.box.size * 0.2) why = "dot";
    } else {
      const D = KM.resample(s, want.length), e = meanDist(D, want), er = meanDist([...D].reverse(), want);
      const dx = D.at(-1)[0] - D[0][0], dy = D.at(-1)[1] - D[0][1], wx = want.at(-1)[0] - want[0][0], wy = want.at(-1)[1] - want[0][1];
      const cos = Math.hypot(dx, dy) > 4 && Math.hypot(wx, wy) > 6 ? (dx * wx + dy * wy) / (Math.hypot(dx, dy) * Math.hypot(wx, wy)) : 1;
      ok = e <= tol && cos > 0.3;
      if (!ok) why = er <= tol || (e <= tol && cos <= 0.3) ? "direction" : M.some((m, j) => j > k && meanDist(D, m) <= tol) ? "order" : "";
    }
    core.traceStroke(s, { n: k + 1, fits: ok ? [cur.ch.c] : [], cands: [cur.ch.c], trace: true });
    if (ok) return accept(s, null);
    wrong(s, why);
  };
  // Writing from memory: the stroke checker, wherever and however big it is written (src/judge.js).
  const freeStroke = (s) => {
    const c = cur.ch.c, ref = core.ref(c), cands = new Map([[c, ref]]), k = cur.strokes.length;
    const r = JUDGE.judge(s, cur.strokes, cur.fits, cands);
    core.traceStroke(s, { n: k + 1, fits: r.kind === "accept" ? [...r.fits] : [], cands: [c] });
    if (r.kind === "accept") return accept(s, r.fits, r.finished.length > 0);
    if (r.kind === "replace") {
      for (const old of cur.strokes.splice(r.from)) cur.fails.push({ s: old, age: 0 });
      s.endedAt = performance.now(); cur.strokes.push(s); cur.fits = r.fits;
      cur.wrong++; core.chip.wrong();
      core.trace("replaced", { from: r.from + 1, fits: [...r.fits] });
      return gentle(`That wasn't stroke ${r.from + 1}. Watch.`);
    }
    const why = JUDGE.check(ref, [...cur.strokes, s], false).why;
    wrong(s, why === "direction" ? "direction" : why === "order" ? "order" : "");
  };
  const accept = (s, fits, finished) => {
    s.endedAt = performance.now();
    cur.strokes.push(s); cur.fits = fits; cur.wrongHere = 0;
    if (cur.ghost && !cur.ghost.all) cur.ghost = null;
    core.sparkle(s); core.chip.blip(cur.strokes.length - 1); core.buzz(8);
    const n = core.DATA[cur.ch.c].s.length;
    if (finished || (cur.kind === "trace" && cur.strokes.length >= n)) complete();
  };
  // A wrong stroke. While teaching, the master shows the stroke that was due at once and says why, kindly. In the
  // final round (the score) he only encourages; after two misses on one stroke he shows it, and that is a hint.
  const wrong = (s, why) => {
    cur.wrong++; cur.wrongHere++;
    cur.fails.push({ s, age: 0 });
    core.chip.wrong(); core.shake(1);
    core.trace("wrong", { n: cur.strokes.length + 1, unit: cur.ch.c, kind: cur.kind });
    const k = cur.strokes.length + 1;
    const said = why === "direction" ? "It goes the other way. Watch." : why === "order" ? `Stroke ${k} comes first. Watch.` : why === "dot" ? "That one is longer than a dot. Watch." : pick("wrong", LINE.wrong);
    if (cur.kind !== "test") {
      // three misses on one stroke with strokes already down (one of them taken wrongly, maybe): a fresh start
      if (cur.wrongHere >= 3 && cur.strokes.length) {
        for (const old of cur.strokes.splice(0)) cur.fails.push({ s: old, age: 0 });
        cur.fits = null; cur.wrongHere = 0;
        if (cur.ghost) cur.ghost = { ...cur.ghost, t: 0 };
        core.trace("clear", { strokes: 0, why: "master" });
        return gentle("Let's start this one afresh. From the first stroke, like this.");
      }
      return gentle(said);
    }
    if (HINTS && cur.wrongHere >= 2 && !cur.ghost) {
      cur.ghost = { all: false, t: 0 }; cur.hinted = true;
      core.trace("hint", { unit: cur.ch.c, why: "after mistakes" });
      return speak(["Here, let me help.", `Stroke ${k} goes like this.`], { pose: "encourage", prompt: true });
    }
    speak(pick("testWrong", LINE.testWrong), { pose: "encourage", prompt: true });
  };
  // He shows the stroke that was due (on the model while tracing, where you write it otherwise) and says so.
  const gentle = (said) => {
    if (!cur.ghost || !cur.ghost.all) cur.ghost = { all: false, t: 0 };
    speak(said, { pose: "encourage", prompt: cur.kind === "recall" || cur.kind === "test" });
    act("encourage", 0.9);
  };
  const watched = () => {
    cur.watched = true;
    addLine("Tap the paper to see it again.");
  };

  // ---------------------------------------------------------------- the buttons
  const canNext = () => !!cur && (cur.kind === "meet" || cur.kind === "origin" || cur.kind === "break" || (cur.kind === "watch" && cur.watched) || cur.doneAt != null);
  // Next: while he's still speaking (meeting a character, its parts), the first tap shows all he has to say.
  const goNext = () => {
    if (!canNext()) return;
    if (cur.window) { finishWindow(); return; }
    if ((cur.kind === "meet" || cur.kind === "origin") && hurry()) return;
    if (cur.kind === "meet" && !cur.windowSeen) {
      const role = TH.chars[cur.ch.c], tag = TH.tags[role?.solves?.[0]];
      if (!AGAIN && role && role.role !== "line" && tag) {
        cur.windowSeen = true; cur.window = { t: 0, role, tag };
        core.trace("window", { c: cur.ch.c, scene: tag.scene });
        speak(`${cur.ch.c}, ${readingOf(cur.ch)}: ${role.what}.`, { pose: "point" });
        return;
      }
    }
    core.chip.blip(3); settle();
  };
  const finishWindow = () => { if (!cur?.window) return; cur.window = null; settle(); };
  const hint = () => {
    if (!cur || !WRITES.has(cur.kind) || cur.doneAt != null) return;
    cur.hinted = true; cur.ghost = { all: true, t: 0, from: cur.strokes.length };
    core.chip.hint(); core.trace("hint", { unit: cur.ch.c, why: "asked" });
    speak("Here is the whole character. Watch, then write.", { pose: "brush-up", prompt: cur.kind !== "trace" });
  };
  const clear = () => {
    if (!cur || !WRITES.has(cur.kind) || cur.doneAt != null || (!cur.strokes.length && !core.pen)) return;
    core.trace("clear", { strokes: cur.strokes.length, why: "button" });
    core.dropPen("clear");
    cur.strokes = []; cur.fits = null;
    if (cur.ghost) cur.ghost = { ...cur.ghost, from: 0, t: 0 };
  };
  const say = () => { if (!cur?.ch) return; if (cur.kind === "recall" || cur.kind === "test") core.say(cur.word, HD_VOICES.olderMan); else core.say(core.charWord(cur.ch.c)); };
  let wordHits = [];
  const tapAt = (p) => {
    if (cur?.window) { finishWindow(); return true; }
    const w = wordHits.find((h) => core.inBox(p, h));
    if (w) { core.say(w.word, HD_VOICES.olderMan); core.chip.blip(1); return true; }
    if (!LY) return false;
    // the slip: everything he has to say at once, then (once he's said it all) next; the master: the word again
    if (core.inBox(p, LY.slip)) { if (!hurry() && canNext()) goNext(); return true; }
    const m = LY.master;
    if (p.x > m.x - ART.w / 2 && p.x < m.x + ART.w / 2 && p.y > m.top && p.y < LY.deskY) { say(); act("talk", 0.8); return true; }
    if (!cur || !core.inBox(p, LY.sheet)) return false;
    if (cur.kind === "watch") { cur.t = 0; cur.watched = false; act("brush-up", 0.3); return true; }
    if (cur.kind === "meet") { say(); return true; }
    if (cur.kind === "origin") { hurry(); return true; }
    return !WRITES.has(cur.kind);
  };

  // ---------------------------------------------------------------- rich text: pixel letters and Kai hanzi on one line
  const HZ_ONE = /[⺀-⿟㐀-鿿豈-﫿]|[\ud840-\ud87f][\udc00-\udfff]/;
  const HZW = 13;
  const runsOf = (s) => {
    const out = []; let buf = "";
    for (const ch of Array.from(String(s))) { if (HZ_ONE.test(ch)) { if (buf) out.push({ s: buf }); buf = ""; out.push({ hz: true, s: ch }); } else buf += ch; }
    if (buf) out.push({ s: buf });
    return out;
  };
  const richW = (s) => runsOf(s).reduce((a, r) => a + (r.hz ? HZW : core.pinyinW(r.s)), 0);
  const richWrap = (s, w) => {
    const out = []; let line = "";
    for (const word of String(s).split(" ")) { const nx = line ? `${line} ${word}` : word; if (line && richW(nx) > w) { out.push(line); line = word; } else line = nx; }
    if (line) out.push(line);
    return out;
  };
  // draws the first `limit` characters of a line
  const richDraw = (s, x, y, color, limit = Infinity, mark = P.red) => {
    let left = limit, cx = x;
    for (const r of runsOf(s)) {
      if (left <= 0) break;
      if (r.hz) { core.hz(r.s, cx + HZW / 2, y, color, 12); cx += HZW; left--; continue; }
      const cs = Array.from(r.s);
      core.pinyin(left >= cs.length ? r.s : cs.slice(0, left).join(""), cx, y, color, mark, "left");
      cx += core.pinyinW(r.s); left -= cs.length;
    }
  };

  // ---------------------------------------------------------------- drawing
  const dashed = (x0, y0, x1, y1, color) => {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0)); g.fillStyle = color;
    for (let k = 0; k <= n; k++) if (k % 6 < 3) g.fillRect(Math.round(x0 + ((x1 - x0) * k) / n), Math.round(y0 + ((y1 - y0) * k) / n), 1, 1);
  };
  // the study: its picture stands on the desk's far edge, the ceiling carried up into the dark on a taller screen and
  // the desk's wood carried down under the ink band
  const drawRoom = () => {
    const bg = core.img.study, { NW, NH } = core;
    if (!bg) { g.fillStyle = "#2a1418"; g.fillRect(0, 0, NW, NH); return; }
    const y0 = LY.deskY - ART.desk;
    for (let y = y0; y > 0; y -= 40) { const h = Math.min(40, y); g.drawImage(bg, 0, 40 - h, NW, h, 0, y - h, NW, h); }
    for (let y = y0; y > 0; y -= 4) { g.fillStyle = `rgba(10,6,14,${Math.min(0.85, 0.3 + (0.55 * (y0 - y)) / Math.max(40, y0)).toFixed(2)})`; g.fillRect(0, Math.max(0, y - 4), NW, Math.min(4, y)); }
    g.drawImage(bg, 0, y0);
    for (let y = y0 + 480; y < NH; y += 60) g.drawImage(bg, 0, 330, NW, 60, 0, y, NW, 60);
  };
  // the desk's near part again, over the master's waist: he sits behind it
  const drawDeskFront = () => { const bg = core.img.study; if (bg) g.drawImage(bg, 0, ART.desk, core.NW, 480 - ART.desk, 0, LY.deskY, core.NW, 480 - ART.desk); };
  const drawMaster = (pose) => {
    const m = LY.master, bob = Math.floor(core.t / 1.15) % 2;
    if (!core.drawSheet("master", pose ?? poseNow(), m.x, m.y + bob, { anchor: "bottom" })) {
      // without the art (an older pack): a seated silhouette, so the lesson still has its master
      g.fillStyle = "#3e5a44"; g.fillRect(m.x - 34, m.y - 60, 68, 60); g.fillStyle = "#e9d2b0"; g.fillRect(m.x - 12, m.y - 88, 24, 26); g.fillStyle = "#1b1714"; g.fillRect(m.x - 14, m.y - 96, 28, 10);
    }
  };
  // the practice sheet: cream paper, a red edge, and the 米字格 guides
  const drawPaper = (S, guides = true) => {
    g.fillStyle = "rgba(20,8,10,0.45)"; g.fillRect(S.x + 3, S.y + 3, S.w, S.h);
    core.box(S.x - 1, S.y - 1, S.w + 2, S.h + 2, C().paper, C().red);
    g.fillStyle = C().red; g.fillRect(S.x + 2, S.y + 2, S.w - 4, 1); g.fillRect(S.x + 2, S.y + S.h - 3, S.w - 4, 1); g.fillRect(S.x + 2, S.y + 2, 1, S.h - 4); g.fillRect(S.x + S.w - 3, S.y + 2, 1, S.h - 4);
    if (!guides) return;
    const mx = S.x + S.w / 2, my = S.y + S.h / 2;
    dashed(mx, S.y + 4, mx, S.y + S.h - 4, GUIDE); dashed(S.x + 4, my, S.x + S.w - 4, my, GUIDE);
    dashed(S.x + 4, S.y + 4, S.x + S.w - 4, S.y + S.h - 4, GUIDE); dashed(S.x + S.w - 4, S.y + 4, S.x + 4, S.y + S.h - 4, GUIDE);
  };
  // a small speaker (k: its scale), 8 by 8 at 1
  const speaker = (x, y, color, k = 1) => {
    g.fillStyle = color;
    for (const [a, b, w, h] of [[0, 2, 2, 4], [2, 1, 1, 6], [3, 0, 1, 8], [5, 2, 1, 4], [7, 1, 1, 6]]) g.fillRect(Math.round(x + a * k), Math.round(y + b * k), Math.ceil(w * k), Math.ceil(h * k));
  };
  // a word on the paper: the word, its pinyin and short meaning, and its speaker; tap it to hear it
  const paperWord = (w, x, y, wMax) => {
    let cx = x;
    for (const c of Array.from(w.w)) { core.hz(c, cx + 7, y, P.ink, 14); cx += 15; }
    cx += 4;
    core.pinyin(w.p, cx, y, P.red, P.red, "left");
    cx += core.pinyinW(w.p) + 6;
    const right = x + wMax - (w.a ? 13 : 0);
    const gloss = short(w.en?.[0]), room = Math.max(10, right - cx);
    let size = 12;
    while (size > 9 && core.textW(gloss, size) > room) size--;
    const below = core.textW(gloss, size) > room;
    core.text(below ? core.clip(gloss, wMax) : gloss, below ? x : cx, y + (below ? 12 : 0), P.soft, "left", below ? 12 : size);
    if (w.a) speaker(x + wMax - 9, y - 4, P.soft);
    wordHits.push({ x: x - 2, y: y - 9, w: wMax + 4, h: below ? 30 : 18, word: w });
    return below ? 29 : 17;
  };

  // The master's slip: what he says, line after line (the oldest scroll away), with the step's name on a red tab; in
  // the writing steps from memory, the prompt under his words: the word with a blank, its pinyin, its meaning.
  const drawSlip = () => {
    const B = LY.slip;
    if (!cur && !SP.segs.length) return;
    g.fillStyle = "rgba(10,6,14,0.5)"; g.fillRect(B.x + 2, B.y + 2, B.w, B.h);
    core.box(B.x, B.y, B.w, B.h, P.slip, P.edge);
    g.fillStyle = C().paperDark; g.fillRect(B.x + 2, B.y + B.h - 3, B.w - 4, 1);
    // a short tail toward the master, when he's close below
    const m = LY.master;
    if (m.top - (B.y + B.h) < 26) { g.fillStyle = P.edge; for (let i = 0; i < 6; i++) g.fillRect(m.x - 6 + i, B.y + B.h - 1 + i, 12 - 2 * i, 1); g.fillStyle = P.slip; for (let i = 0; i < 5; i++) g.fillRect(m.x - 5 + i, B.y + B.h - 1 + i, 10 - 2 * i, 1); }
    // the step's name on a red tab at the left; at the right, the character's five steps (or the round's count)
    if (cur) {
      const k = cur.kind, tw = core.textW(NAME[k]) + 34;
      core.box(B.x + 6, B.y - 8, tw, 15, C().red, "#7a1810");
      core.hz(ZH[k], B.x + 18, B.y - 0.5, C().paper, 10);
      core.text(NAME[k], B.x + 32, B.y, C().paper, "left");
      core.box(B.x + B.w - 48, B.y - 8, 42, 15, P.slip, P.edge);
      if (k === "test" || k === "break") core.text(`${Math.min(finals.length, tested + (k === "test" ? 1 : 0))}/${finals.length}`, B.x + B.w - 27, B.y, P.soft);
      else if (cur.ch) for (let i = 0; i < 5; i++) { const on = i < cur.ch.step, now = i === cur.ch.step; g.fillStyle = now ? STAMP : on ? "#5f8f4e" : P.pale; g.fillRect(B.x + B.w - 43 + i * 7, B.y - 3, 5, 5); }
    } else if (core.phase !== "play") {
      core.box(B.x + 6, B.y - 8, 40, 15, C().red, "#7a1810");
      core.hz("下课", B.x + 26, B.y - 0.5, C().paper, 10);
    }
    const x0 = B.x + 8, w = B.w - 16, top = B.y + 12, LH = 15;
    const promptH = B.prompt ? 40 : 0, rows = B.rows;
    // the lines said so far, the one being said typed up to now; the oldest scroll away
    const lines = [], now = segNow();
    SP.segs.forEach((sg, i) => {
      if (i > now) return;
      let left = Math.max(0, Math.floor((SP.t - sg.at) * CPS));
      for (const l of richWrap(sg.t, w)) { lines.push({ t: l, n: Math.min(units(l), left) }); left -= units(l) + 1; }
    });
    let last = lines.length - 1;
    while (last > 0 && lines[last].n <= 0) last--;
    lines.slice(Math.max(0, last + 1 - rows), last + 1).forEach((l, i) => richDraw(l.t, x0, top + i * LH, P.ink, l.n));
    // a small blinking mark when he has said all and it's yours to go on
    if (!typing() && cur && canNext() && Math.floor(core.t * 2) % 2 === 0) { g.fillStyle = P.red; for (let i = 0; i < 3; i++) g.fillRect(B.x + B.w - 12 + i, B.y + B.h - 8 + i, 5 - 2 * i, 1); }
    if (promptH) drawPrompt(B, B.y + B.h - promptH - 2, promptH);
  };
  // the word to write from memory: the character to write a dashed blank, then its pinyin and meaning
  const drawPrompt = (B, y, h) => {
    const w = cur.word ?? wordAt(cur.ch), cs = Array.from(w.w), size = 20, step = size + 3;
    const total = cs.length * step, x = B.x + B.w / 2 - total / 2, cy = y + size / 2 + 2;
    cs.forEach((c, j) => {
      const cx = x + j * step + step / 2;
      if (c === cur.ch.c && cur.doneAt != null) core.hz(c, cx, cy, STAMP, size);
      else if (c === cur.ch.c) { core.box(cx - size / 2, cy - size / 2, size, size, "#fffaf0", STAMP); dashed(cx - size / 2 + 3, cy, cx + size / 2 - 3, cy, PALE); }
      else core.hz(c, cx, cy, P.ink, size);
    });
    if (w.a) speaker(Math.round(x + total + 6), Math.round(cy - 4), P.soft);
    wordHits.push({ x: x - 6, y: cy - size / 2 - 3, w: total + 22, h: size + 6, word: w });
    const gloss = full(w, 40) || short(w.en?.[0]);
    const pw = core.pinyinW(w.p), room = B.w - 30 - pw;
    const line = core.textW(gloss) <= room ? gloss : core.clip(short(w.en?.[0]) || gloss, room);
    const lx = B.x + B.w / 2 - (pw + 8 + core.textW(line)) / 2;
    core.pinyin(w.p, lx, y + h - 9, P.red, P.red, "left");
    core.text(line, lx + pw + 8, y + h - 9, P.soft, "left");
  };

  // The sheet: the character presented (meet), its parts (origin), the stroke order (watch), the red model (trace),
  // and the writing.
  const drawSheetFor = (S) => {
    drawPaper(S, !cur || !["meet", "origin"].includes(cur.kind));
    if (!cur && ending) {
      // the lesson's end: 下课 on a red seal, and how many were written from memory
      const s2 = Math.round(S.w * 0.4), x = S.x + S.w / 2 - s2 / 2, y = S.y + 22;
      core.box(x, y, s2, s2, STAMP, "#7a1810"); core.box(x + 4, y + 4, s2 - 8, s2 - 8, STAMP, C().paper);
      core.hz("下", S.x + S.w / 2, y + s2 * 0.3, C().paper, s2 * 0.38); core.hz("课", S.x + S.w / 2, y + s2 * 0.72, C().paper, s2 * 0.38);
      core.text(`${ending.clean} OF ${ending.of} FROM MEMORY`, S.x + S.w / 2, y + s2 + 22, P.ink);
      core.text(AGAIN ? "REVIEW DONE" : "LESSON DONE", S.x + S.w / 2, y + s2 + 38, P.soft);
      return;
    }
    if (!cur) return;
    const k = cur.kind, c = cur.ch?.c;
    if (k === "break") {
      // the exam's seal on the empty sheet
      const s2 = Math.round(S.w * 0.36), x = S.x + S.w / 2 - s2 / 2, y = S.y + S.h / 2 - s2 / 2;
      core.box(x, y, s2, s2, STAMP, "#7a1810"); core.box(x + 4, y + 4, s2 - 8, s2 - 8, STAMP, C().paper);
      core.hz("考", S.x + S.w / 2, S.y + S.h / 2 + 2, C().paper, s2 - 22);
      return;
    }
    if (!c || !core.DATA[c]) return;
    if (k === "meet") return drawMeet(S, cur.ch);
    if (k === "origin") return drawOrigin(S, cur.ch);
    const M = boxModel(c), base = brushBase();
    if (k === "watch") return drawWatch(M, base);
    if (k === "trace") core.inkPaths(M.map(brushOf), PALE, null, base);
    drawGhost(c);
    const ib = inkBase();
    for (const f of cur.fails) { g.globalAlpha = Math.max(0, 1 - f.age / 0.7); core.inkPaths([core.flatPts(f.s)], C().danger, "#2a1030", ib); g.globalAlpha = 1; }
    if (cur.morph) {
      const u = Math.min(1, (core.playTime - cur.doneAt) / 0.32), e = u * u * (3 - 2 * u);
      const blink = u >= 1 && Math.floor((core.playTime - cur.doneAt - 0.32) / 0.08) % 2 === 0 && core.playTime - cur.doneAt < 0.6;
      const paths = cur.morph.to.map((to, i) => { const fr = cur.morph.from[i] ?? to; return to.map((p, j) => [fr[j][0] + (p[0] - fr[j][0]) * e, fr[j][1] + (p[1] - fr[j][1]) * e]); });
      core.inkPaths(paths, blink ? C().red : core.INK, core.RIM, ib);
      if (cur.clean && u >= 1) seal(S, Math.min(1, (core.playTime - cur.doneAt - 0.32) / 0.15));
      return;
    }
    const mine = [], fresh = [], now = performance.now();
    for (const st of cur.strokes) (now - (st.endedAt ?? 0) < 260 ? fresh : mine).push(core.inkOfStroke(st, { age: 1 }));
    if (core.pen) mine.push(core.inkOfStroke(core.pen, { live: true }));
    if (mine.length) core.inkPaths(mine, core.INK, core.RIM, ib);
    if (fresh.length) core.inkPaths(fresh, C().red, C().gold, ib);
    // tracing: where the next stroke starts, and its number, over the ink
    const nx = k === "trace" && !core.pen ? M[cur.strokes.length] : null;
    if (nx) {
      const [sx, sy] = nx[0], on = Math.floor(cur.t * 3) % 2 === 0;
      g.fillStyle = on ? C().red : STAMP; g.fillRect(Math.round(sx) - 3, Math.round(sy) - 3, 6, 6);
      badge(cur.strokes.length + 1, sx, sy);
    }
  };
  // Meeting a character: big, with its reading, and its words below (tap one to hear it).
  const drawMeet = (S, ch) => {
    const size = Math.round(S.w * 0.54), cy = S.y + 10 + size / 2;
    core.hz(ch.c, S.x + S.w / 2, cy + 2, P.ink, size);
    core.pinyin(readingOf(ch), S.x + S.w / 2, S.y + 22 + size, P.ink, P.red, "center", 24);
    const ws = [0, 1].map((i) => ch.words[i]).filter((i, j, a) => i != null && a.indexOf(i) === j).map((i) => words[i]);
    if (!ws.length) ws.push(wordAt(ch));
    let y = S.y + 48 + size;
    for (const w of ws) { if (y + 6 > S.y + S.h - 6) break; y += paperWord(w, S.x + 10, y, S.w - 20); }
  };
  // Its parts: the character in brush strokes, each part in its colour as the master names it (the parts still to
  // come pale, those named in ink), and a label for each part under it; the kind of character on a red seal.
  const drawOrigin = (S, ch) => {
    const T = teachOf(ch.c);
    if (!T) return drawMeet(S, ch);
    const size = Math.round(S.w * 0.58), cx = S.x + S.w / 2, cy = S.y + 12 + size / 2;
    const M = modelAt(ch.c, cx, cy, size), base = Math.max(5, Math.round(size / 14));
    const now = segNow(), seg = SP.segs[now] ?? null;
    // which parts have been named so far, and which are named now
    const named = new Set(), lit = new Set(seg?.h ?? []);
    SP.segs.forEach((s, i) => { if (i <= now) for (const j of s.h ?? []) named.add(j); });
    const partOf = new Map();
    (T.parts || []).forEach((p, j) => p.s.forEach((i) => partOf.set(i, j)));
    const colorOf = (j) => (T.parts[j].role === "meaning" ? P.red : T.parts[j].role === "sound" ? P.blue : PART_C[j % PART_C.length]);
    const groups = new Map();
    M.forEach((pts, i) => {
      const j = partOf.get(i);
      const col = j == null || !T.parts.length ? P.ink : lit.has(j) ? colorOf(j) : named.has(j) ? P.ink : P.pale;
      if (!groups.has(col)) groups.set(col, []);
      groups.get(col).push(brushOf(pts));
    });
    for (const [col, paths] of groups) core.inkPaths(paths, col, null, base);
    // the kind of character, on a small seal at the top left
    const kind = KIND[T.type];
    if (kind) { core.box(S.x + 6, S.y + 6, 30, 16, STAMP, "#7a1810"); core.hz(kind[0], S.x + 21, S.y + 14, C().paper, 11); core.text(kind[1], S.x + 40, S.y + 14, P.soft, "left"); }
    // the parts' labels: 女 nǚ woman + 子 zǐ child, each as it's named
    const parts = T.parts || [];
    if (!parts.length) { core.pinyin(readingOf(ch), cx, S.y + 30 + size, P.ink, P.red, "center", 24); return; }
    const labels = parts.map((p, j) => ({ p, j, t: `${p.m ? ` ${short(p.m)}` : ""}` }));
    const lw = (L, withP) => HZW + (withP && L.p.p ? core.pinyinW(` ${L.p.p}`) : 0) + core.textW(L.t);
    const plus = 14, room = S.w - 16;
    const withP = labels.reduce((a, L) => a + lw(L, true), 0) + plus * (labels.length - 1) <= room;
    let x = cx - (labels.reduce((a, L) => a + lw(L, withP), 0) + plus * (labels.length - 1)) / 2;
    const y = S.y + 30 + size;
    labels.forEach((L, i) => {
      const on = named.has(L.j), col = on ? colorOf(L.j) : P.pale;
      if (i) { core.text("+", x + plus / 2, y, P.soft); x += plus; }
      core.hz(L.p.g, x + HZW / 2, y, col, 13); x += HZW;
      if (withP && L.p.p) { core.pinyin(` ${L.p.p}`, x, y, on ? P.ink : P.pale, on ? P.red : P.pale, "left"); x += core.pinyinW(` ${L.p.p}`); }
      core.text(L.t, x, y, on ? P.soft : P.pale, "left"); x += core.textW(L.t);
    });
    if (lit.size && parts.some((p, j) => lit.has(j) && p.role)) {
      const roles = parts.filter((p, j) => lit.has(j) && p.role).map((p) => (p.role === "meaning" ? "RED: MEANING" : "BLUE: SOUND"));
      if (roles.length === 2 || seg?.h?.length > 1) core.text(roles.join(" · "), cx, y + 16, P.soft);
    }
  };
  // the stroke order: each stroke drawn in turn with a red brush tip, its number at its start; those still to come faint
  const drawWatch = (M, base) => {
    const n = M.length, at = cur.watched ? n + 1 : cur.t / PER_STROKE;
    const done = [], ahead = [];
    M.forEach((pts, i) => (i < Math.floor(at) ? done : i > Math.floor(at) ? ahead : null)?.push(brushOf(pts)));
    if (ahead.length) core.inkPaths(ahead, "#e3d3b4", null, base);
    if (done.length) core.inkPaths(done, core.INK, null, base);
    const i = Math.floor(at);
    if (i < n) {
      const u = Math.min(1, (at - i) / 0.8), pts = M[i], part = pts.slice(0, Math.max(2, Math.round(u * pts.length)));
      core.inkPaths([brushOf(part)], core.INK, null, base);
      const tip = part.at(-1); g.fillStyle = C().red; g.fillRect(Math.round(tip[0]) - 3, Math.round(tip[1]) - 3, 6, 6);
    }
    M.forEach((pts, j) => { if (j <= i && j < n) badge(j + 1, pts[0][0], pts[0][1]); });
  };
  // The master's help: the next stroke drawn in red with a gold tip, or (the hint button) every stroke left in turn.
  // Placed where the strokes so far say the character is, else in the middle of the sheet.
  const drawGhost = (c) => {
    const G = cur.ghost;
    if (!G) return;
    const S2 = core.DATA[c].s, k = cur.strokes.length;
    let inv = core.toBox(LY.box.cx, LY.box.cy, LY.box.size);
    if (cur.kind !== "trace" && k >= 2) { const r = JUDGE.check(core.ref(c), cur.strokes, false); if (r.ok && r.inv) inv = r.inv; }
    const line = (pts, color) => { core.dotLine(pts, "rgba(20,16,28,0.35)", 6); core.dotLine(pts, color, 4); };
    const shown = (pts, u) => { const part = pts.slice(0, Math.max(2, Math.round(u * pts.length))); line(part, C().danger); const tip = part.at(-1); g.fillStyle = C().gold; g.fillRect(Math.round(tip[0]) - 2, Math.round(tip[1]) - 2, 5, 5); };
    if (G.all) {
      const left = S2.length - k, cyc = (G.t % (left * 0.6 + 1)) / 0.6;
      S2.forEach((st, i) => {
        if (i < k) return;
        const pts = KM.resample(st, 20).map(inv), u = cyc - (i - k);
        if (u >= 1) line(pts, "rgba(255,90,78,0.8)"); else if (u > 0) shown(pts, u); else line(pts, "rgba(120,100,90,0.35)");
      });
    } else if (k < S2.length) {
      const pts = KM.resample(S2[k], 20).map(inv);
      line(pts, "rgba(120,100,90,0.35)"); shown(pts, Math.min(1, (G.t % 1.6) / 0.6));
      badge(k + 1, pts[0][0], pts[0][1]);
    }
  };
  // a seal on a clean character
  const seal = (S, u) => {
    const s = Math.round(20 + 6 * (1 - u)), x = S.x + S.w - 12 - s, y = S.y + S.h - 12 - s;
    g.globalAlpha = 0.9; core.box(x, y, s, s, STAMP, "#7a1810"); g.globalAlpha = 1;
    core.text("好", x + s / 2, y + s / 2 + 1, C().paper);
  };
  // a stroke's number by where it starts: a small red tab, kept inside the sheet
  const badge = (n, x, y) => {
    const S = LY.sheet, t = String(n), w = core.textW(t) + 5, bx = Math.max(S.x + 3, Math.min(S.x + S.w - w - 3, Math.round(x - w - 3))), by = Math.max(S.y + 3, Math.round(y - 15));
    core.box(bx, by, w, 12, C().red, "#7a1810"); core.text(t, bx + w / 2, by + 6, C().paper);
  };
  let clock = null;
  const drawScene = () => {
    // his words are typed out on every frame, the ending's too (update only runs while playing)
    if (clock != null) SP.t += Math.min(0.05, Math.max(0, core.t - clock));
    clock = core.t;
    LY = lay();
    wordHits = [];
    drawRoom();
    if (cur?.window) {
      g.fillStyle = "rgba(15,7,13,0.48)"; g.fillRect(0, 0, core.NW, core.NH);
      const y = LY.deskY - ART.desk + 141;
      g.save(); g.globalCompositeOperation = "destination-out"; g.beginPath(); g.arc(135, y, 47, 0, Math.PI * 2); g.fill(); g.restore();
    }
    if (cur?.window) LY.master.x = 47;
    drawMaster(core.phase === "title" ? (core.t % 3.7 < 0.14 ? "blink" : "idle") : null);
    drawDeskFront();
    if (core.phase === "title") {
      // the title's name in the Kai font, over the core's veil (it dims what was queued under it: 0.78)
      core.hz("学堂", core.NW / 2, 70 + Math.round(core.DY / 2), C().gold, 28, 1 / (1 - 0.78));
      return;
    }
    drawSheetFor(LY.sheet);
    drawSlip();
  };
  // The same screens and puppets as the theatre, viewed through the study's paper window.
  const drawWindow = (ctx) => {
    if (!cur?.window || !LY) return;
    const { t, role, tag } = cur.window, x = 135, y = LY.deskY - ART.desk + 141, r = 47;
    ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = "#e7b66d"; ctx.fillRect(x-r, y-r, 2*r, 2*r);
    const u = Math.max(0, Math.min(1, (t - 1.0) / 1.8));
    const screen = MAN.screens[tag.scene], bg = windowPics[screen?.file];
    if (bg) {
      const sw = bg.width, sh = Math.min(bg.height, sw), sy = Math.max(0, bg.height - sh);
      ctx.globalAlpha = 0.82; ctx.drawImage(bg, 0, sy, sw, sh, x-r, y-r, 2*r, 2*r); ctx.globalAlpha = 1;
      const ice = cur.ch.c === "冷" && windowPics[MAN.screens["river-ice"]?.file];
      if (ice) { const h = Math.min(ice.height, ice.width); ctx.globalAlpha = u; ctx.drawImage(ice, 0, ice.height-h, ice.width, h, x-r, y-r, 2*r, 2*r); ctx.globalAlpha = 1; }
      if (tag.effect === "light") { ctx.fillStyle = `rgba(20,12,17,${0.7 * (1-u)})`; ctx.fillRect(x-r, y-r, 2*r, 2*r); }
    }
    const puppet = (key, px, py, h, pose = 0) => {
      const e = MAN.puppets[key], img = windowPics[e?.file]; if (!img) return;
      const w = h * e.w / e.h, frames = Math.max(1, Math.round(img.width / e.w));
      ctx.drawImage(img, Math.min(frames - 1, pose) * e.w, 0, e.w, e.h, px - w/2, py - h, w, h);
    };
    puppet(`prop:${tag.prop}`, x+20, y+32, 28);
    const effect = tag.effect;
    const moves = ["cross", "ride", "climb", "pass", "clear"].includes(effect);
    const px = x - 25 + (moves ? u * 40 : 0), py = y + 32 - (effect === "climb" ? (cur.ch.c === "下" ? 1-u : u) * 23 : 0);
    puppet(`npc:${tag.who?.[0] || "traveller"}`, px, py, 32, u > 0.65 ? 1 : 0);
    if (u > 0 && ["light", "warm", "douse", "help", "shelter"].includes(effect)) {
      ctx.globalAlpha = u * 0.32; ctx.fillStyle = effect === "douse" ? "#72b7d0" : "#ffcf6c";
      ctx.beginPath(); ctx.arc(x, y, 46 * u, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
    }
    if (role.role === "thing" && windowPics[MAN.puppets[`thing:${cur.ch.c}`]?.file]) {
      ctx.globalAlpha = Math.min(1, u * 3);
      puppet(`thing:${cur.ch.c}`, effect === "ride" ? px : x+35-u*24, y+29, 31);
      ctx.globalAlpha = 1;
    }
    else {
      ctx.globalAlpha = 0.45 + 0.55*u; ctx.fillStyle = "#b62e1d"; ctx.font = 'bold 30px "HD Kai", serif'; ctx.textAlign = "center"; ctx.fillText(cur.ch.c, x+20, y+10-u*12); ctx.globalAlpha = 1;
    }
    if (u > 0.65) { ctx.fillStyle = "rgba(255,225,134,0.32)"; ctx.fillRect(x-r, y-r, 2*r, 2*r); }
    if (t > 3) { ctx.fillStyle = "#8d2018"; ctx.font = 'bold 25px "HD Kai", serif'; ctx.textAlign = "center"; ctx.fillText(cur.ch.c, x, y+12); }
    ctx.restore();
  };
  // The bottom bar is the ink band: the hint (?), the eraser (clear), the word's sound and next, each a quarter of it
  // to tap. What doesn't apply to this step isn't drawn; what will apply soon is dimmed.
  const drawBar = () => {
    const { BAR, NW, NH } = core;
    core.inkBand();
    if (!core.playing || !cur) return;
    const n = 4, w = NW / n, cy = BAR + (NH - BAR) / 2 + 2, writes = WRITES.has(cur.kind) && cur.doneAt == null;
    const B = Array.from({ length: n }, (_, i) => ({ x: Math.round(i * w), y: BAR, w: Math.round(w), h: NH - BAR }));
    for (let i = 1; i < n; i++) core.inkDivider(Math.round(i * w));
    if (writes) {
      core.drawButton(B[0], "?", { look: "ink", size: 24, on: !!cur.ghost?.all });
      core.button(B[0], hint, { id: "hint", key: "h" });
      core.eraser(B[1].x + w / 2, cy, cur.strokes.length || core.pen ? core.INK_LIGHT : core.INK_DIM);
      core.button(B[1], clear, { id: "clear", key: "Delete" });
    }
    const w2 = cur.word ?? (cur.ch ? wordAt(cur.ch) : null);
    if (w2) {
      speaker(B[2].x + w / 2 - 8, cy - 8, w2.a && core.sound ? core.INK_LIGHT : core.INK_DIM, 2);
      core.button(B[2], say, { id: "say", key: " " });
    }
    // next: gold when it's yours to tap, dim while the stroke order still plays; none while you write
    const nx = canNext();
    if (nx || cur.kind === "watch") {
      const ax = B[3].x + w / 2 - 5, k = 2;
      // once he has said all, the arrow calls: a soft gold glow that breathes behind it, and a small bob
      const call = nx && cur.doneAt == null && !typing() && idle() > 0.6;
      const bob = call ? Math.round(Math.sin(core.t * 7) * 2) : 0;
      if (call) {
        const a = 0.18 + 0.14 * Math.sin(core.t * 5);
        for (let r = 3; r >= 1; r--) { g.fillStyle = `rgba(240,195,99,${(a / r).toFixed(3)})`; g.fillRect(ax - 4 - r * 3, cy - 14 - r * 3, 20 + r * 6, 28 + r * 6); }
      }
      g.fillStyle = nx ? C().gold : core.INK_DIM;
      for (let i = 0; i < 6; i++) g.fillRect(ax + bob + i * k, cy - (6 - i) * k, k, (6 - i) * 2 * k);
      if (nx) core.button(B[3], goNext, { id: "next", key: "Enter" });
    }
  };

  // ---------------------------------------------------------------- the result
  const resultOf = (R, spec) => {
    const first = R.log.filter((e) => e[4] === 0);
    if (!first.length) return { ...spec, hero: false };
    const clean = first.filter((e) => !e[2] && !e[3]).length, trouble = new Set(first.filter((e) => e[2] || e[3]).map((e) => e[0]));
    const per = R.d.perChar == null ? "–" : `${Number(R.d.perChar).toFixed(1)} s`;
    return {
      ...spec,
      big: "下课",
      bigColor: C().gold,
      hero: false,
      sub: R.passed ? "CLASS DISMISSED" : "CLASS DISMISSED: WE'LL GO OVER IT AGAIN",
      tiles: [["LEARNED", N], ["MEMORY", `${clean}/${first.length}`], ["PER CHAR", per], ["TIME", core.fmtTime(R.ms)]],
      line: AGAIN ? "REVIEW LESSON · THE SCHOOLHOUSE" : "FIRST LESSON · THE SCHOOLHOUSE",
      lists: [
        trouble.size ? { title: "NEEDED ANOTHER LOOK", style: "chips", items: first.filter((e) => trouble.has(e[0])).map((e) => ({ u: e[0], note: e[3] ? "HINT" : `${e[2]}×`, noteColor: e[3] ? C().gold : C().danger })) } : null,
        { title: "TODAY'S CHARACTERS", style: "mini", items: chars.map((x) => ({ u: x.c, color: trouble.has(x.c) ? "#ff8f80" : C().white })) },
      ].filter(Boolean),
    };
  };

  // ---------------------------------------------------------------- test hooks (the 540-wide space)
  // the current exercise, and the model strokes to write it with: where the trace wants them (recall and the final
  // round take them anywhere on the sheet); what the master is saying and his pose
  core.hd.lesson = () => {
    if (!cur) return { phase, kind: null, again: AGAIN, said: SP.segs.map((s) => s.t), pose: poseNow() };
    const c = cur.ch?.c ?? null, M = c && LY && core.DATA[c] ? boxModel(c) : [];
    return { phase, again: AGAIN, kind: cur.kind, c, strokes: cur.strokes.length, wrong: cur.wrong, hinted: cur.hinted, done: cur.doneAt != null, next: canNext(), tested, steps, backs,
      model: M.map((st) => st.map(([x, y]) => [x * 2, y * 2])), sheet: LY ? { x: LY.sheet.x * 2, y: LY.sheet.y * 2, w: LY.sheet.w * 2, h: LY.sheet.h * 2 } : null,
      word: cur.word?.w ?? null, words: wordHits.map((h) => ({ w: h.word.w, x: (h.x + h.w / 2) * 2, y: (h.y + h.h / 2) * 2 })),
      said: SP.segs.map((s) => s.t), window: !!cur.window, windowSeen: !!cur.windowSeen, role: TH.chars[c]?.role ?? null, typing: typing(), pose: poseNow(), ghost: !!cur.ghost, teach: c ? !!teachOf(c) : false };
  };
};
