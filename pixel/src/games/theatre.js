// 皮影戏 the shadow theatre (the write face): a traveller crosses a red-lacquer puppet stage, one beat per prompt. A line
// character (particles, pronouns, numbers…) is the gap in a puppet's sung line: write it in. Any other character solves
// an obstacle (data/theatre.json, from tools/build_theatre.mjs): the run's characters hang as red diamonds, tap the one
// that helps and 召 to summon it, write it from its word, and it comes on stage (a thing as its puppet, an action or a
// quality as its glowing character) and does what it means. The lamp's three flames are the hearts: the first wrong
// stroke on a character puts one out and the stage dims. A miss (a wrong stroke or pick, a hint) comes back at the end
// as one of the river demon's seals. Drawn at the screen's full resolution (the core's drawHi) on a stage 390 units
// wide; the art is theatre/art (one manifest, th-assets.json), with fallbacks for what isn't there.
GAMES.write = function () {
  const view = etude.view || {};
  const LW = 390; // the stage's width in its own units; its height follows the screen
  const KAI = '"HD Kai", "Kaiti SC", "STKaiti", "KaiTi", serif', EN = '"TH Serif", Georgia, serif';
  const INK = "#1d120b";
  const DIM = [0.62, 0.44, 0.27, 0]; // the stage's dimming by lamp flames left
  // how long each timed step of a beat lasts (s); pick, write and the after-line wait for the player
  const STEP = { curtain: 1.2, leave: 0.8, swap: 0.6, enter: 0.9, summon: 1.3, effect: 2.8, after: 2.6, rise: 1.8, break: 0.8, gone: 1.8 };
  const PLACE = { river: ["渡口", "the ferry"], marsh: ["沼泽", "the marsh"], cave: ["山洞", "the cave"], mountain: ["山路", "the mountain road"], forest: ["树林", "the woods"], village: ["村口", "the village gate"] };
  // where people and props stand: the screen's named spots, in order of preference
  const SPOT = { ferryman: ["boat", "water", "right"], guard: ["guard", "gate", "right"], child: ["npc", "right"], oldwoman: ["npc", "right"], porter: ["npc", "right"], firewall: ["mid", "fire"], signpost: ["mid", "sign", "right"], boulder: ["mid", "path", "right"], wolf: ["mid", "right"], spirit: ["mid", "right"], causeway: ["causeway"] };
  const POSE = { happy: ["happy", "joy", "glad", "pleased"], sad: ["sad", "needy", "tired", "hungry", "cry"], asleep: ["asleep", "sleep", "sleeping"], standing: ["standing", "awake", "stand", "block"], aside: ["aside", "asleep"] };
  const DIAMONDS = { trail: 4, road: 5, night: 6, storm: 6 };
  const ACT = (() => { const m = /第(.+?)难/.exec(String(view.title || "")); return `第${m ? m[1] : "一"}幕`; })();
  const NOPEN = { x: 0, y: 0, w: 0, h: 0 };

  // ---------------------------------------------------------------- state
  let TH = { tags: {}, scenes: {}, names: {}, chars: {} }, MAN = { screens: {}, puppets: {} };
  let now = 0, lastT = null; // the stage's clock: stops while paused or in the menu
  let scene = null; // { name, from, at }
  const trav = { from: null, on: false };
  let cast = []; // people and props on stage: { key, name, kind, x, feet, pose, in, out }
  let B = null, W = null, lamp = 3, flick = -9, demon = null, ending = null;
  const missed = [], summoned = [], fx = [];
  const act = { done: 0, tags: {}, turns: {}, seen: {} };
  let g = null, L = null; // the full-resolution context and the layout, while painting

  const core = makeCore({
    name: "theatre",
    world: null,
    sages: false,
    bar: 42,
    label: "皮影戏, the shadow theatre: summon characters by their meaning and write them",
    help: "The shadow theatre: write the missing character of a puppet's line; when something blocks the way, tap the character that helps, then 召, and write it from its word. A wrong stroke puts out a lamp flame. <kbd>H</kbd> hint, <kbd>Del</kbd> clear, <kbd>1</kbd>–<kbd>6</kbd> pick, <kbd>Enter</kbd> summon or go on.",
    title: { own: true },
    load: () => loadAll(),
    hud: () => ({ band: false }),
    start: () => begin(),
    penArea: () => (writing() ? { x: 0, y: core.TOP, w: core.NW, h: core.BAR - core.TOP } : NOPEN),
    update: () => tick(),
    draw: () => sceneButtons(),
    drawUi: () => barButtons(),
    drawHi: (ctx) => paint(ctx),
    tap: (p) => tapAt(p),
    stroke: (s) => onStroke(s),
    key: (k) => onKey(k),
    resultBg: () => {},
    result: (R, spec) => resultOf(R, spec),
    dataset: () => ({ unit: W && !W.done ? W.c : "", strokes: W?.strokes.length ?? 0, beat: B?.kind ?? "", step: B?.step ?? "", lamp, scene: scene?.name ?? "", song: B?.song ?? "", songVoice: B?.songVoice ?? "", songPlaying: core.sfx.songPlaying }),
    snapshot: () => ({ c: B?.c ?? null, beat: B?.kind ?? null, step: B?.step ?? null, scene: scene?.name ?? null, lamp, missed: missed.map((q) => q.c).join("") }),
  });

  // ---------------------------------------------------------------- assets
  const PIC = {}, LOADS = new Map();
  const fetchJson = (f) => (core.has(f) ? core.fetchAsset(f).then((r) => r.json()).catch(() => null) : Promise.resolve(null));
  const loadPic = (file) => {
    if (!file || !core.has(file)) return Promise.resolve(null);
    if (!LOADS.has(file)) LOADS.set(file, core.fetchAsset(file).then((r) => r.blob()).then((b) => new Promise((ok) => { const i = new Image(); i.onload = () => { PIC[file] = i; ok(i); }; i.onerror = () => ok(null); i.src = URL.createObjectURL(b); })).catch(() => null));
    return LOADS.get(file);
  };
  const serif = (file, desc) => (core.has(file) ? core.fetchAsset(file).then((r) => r.arrayBuffer()).then((buf) => new FontFace("TH Serif", buf, desc).load()).then((f) => { document.fonts.add(f); }).catch(() => {}) : null);
  const loadAll = async () => {
    const [th, man] = await Promise.all([fetchJson("theatre.json"), fetchJson("th-assets.json"), serif("th-serif-500.woff2", { weight: "500" }), serif("th-serif-600.woff2", { weight: "600" }), serif("th-serif-italic.woff2", { style: "italic", weight: "400" })]);
    if (th?.chars) TH = th;
    if (man) MAN = { screens: man.screens ?? {}, puppets: man.puppets ?? {} };
    // what an act needs at once (the screens, the frame, the traveller); the rest comes in the background
    await Promise.all([...Object.values(MAN.screens).map((e) => e.file), ...["frame", "npc:traveller", "npc:demon"].map((k) => MAN.puppets[k]?.file)].map(loadPic));
    for (const e of Object.values(MAN.puppets)) loadPic(e.file);
  };
  const has = (key) => !!MAN.puppets[key] && core.has(MAN.puppets[key].file);
  const pic = (key) => { const e = MAN.puppets[key]; return e ? PIC[e.file] ?? null : null; };
  // a missing screen uses the river (the woods and the mountain the cave, when there is one)
  const sceneOf = (name) => {
    const ok = (n) => MAN.screens[n] && core.has(MAN.screens[n].file);
    if (ok(name)) return name;
    return (name === "forest" || name === "mountain") && ok("cave") ? "cave" : "river";
  };
  const poseOf = (e, want) => {
    if (typeof want === "number") return want;
    if (!e?.poses || want == null) return 0;
    for (const n of POSE[want] ?? [want]) if (e.poses[n] != null) return e.poses[n];
    return 0;
  };

  // ---------------------------------------------------------------- helpers
  const ease = (t) => (t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t));
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp01 = (t) => Math.max(0, Math.min(1, t));
  const rnd = (seed) => { let s = seed * 9301 + 49297; return () => ((s = (s * 9301 + 49297) % 233280) / 233280); };
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const K = () => LW / core.NW; // stage units per native pixel
  const toStage = (p) => ({ x: p.x * K(), y: p.y * K() });
  const flatToStage = (s) => { const k = K(), o = new Array(s.length); for (let i = 0; i < s.length; i++) o[i] = s[i] * k; return o; };
  const ptsToStage = (pts) => { const k = K(); return pts.map(([x, y]) => [x * k, y * k]); };
  const nat = (r) => { const k = K(); return { x: r.x / k, y: r.y / k, w: r.w / k, h: r.h / k }; };
  const py0 = (c) => TH.chars[c]?.py ?? (core.DATA[c]?.p || [])[0] ?? "";
  const gloss = (c) => (core.DATA[c]?.en || [])[0] ?? "";
  const wordGloss = (w) => (w?.en || [])[0] ?? "";
  const nameOf = (n) => TH.names?.[n] ?? n;
  const cap = (s) => String(s || "").replace(/^./, (m) => m.toUpperCase());

  // The layout from the screen's height: the screens stand on the ledge; the paper and the writing square share
  // what's above the puppets.
  const lay = () => {
    const k = K(), H = core.NH * k, BARL = core.BAR * k, dy = Math.max(0, H - 844);
    const GS = Math.round(Math.max(170, Math.min(214, H * 0.255)));
    return { H, BARL, dy, GS, GX: LW / 2, GY: Math.round((250 + dy * 0.3 + BARL - 150) / 2), slipY: 50 + dy * 0.25, stripY: 128 + dy * 0.4, diaY: 206 + dy * 0.5 };
  };
  // A screen as it stands: its top, its scale and floor, and its named spots in stage units.
  const screenBox = (name) => {
    const e = MAN.screens[name], w = e?.w ?? 780, h = e?.h ?? 1386, s = LW / w, hh = h * s, top = (L ?? lay()).BARL + 4 - hh;
    return { e, s, top, hh, floor: top + (e?.floor ?? 0.885) * hh, spot: (k) => { const p = e?.spots?.[k]; return p ? [p[0] * s, top + p[1] * s] : null; } };
  };
  const floorY = () => screenBox(scene?.name ?? "river").floor;
  const homeX = () => { const sp = screenBox(scene?.name ?? "river").spot("left"); return sp ? Math.max(56, Math.min(120, sp[0])) : 76; };
  const spotFor = (name, kind) => {
    const b = screenBox(scene?.name ?? "river");
    for (const k of SPOT[name] ?? []) { const p = b.spot(k); if (p) return p; }
    if (name === "stormcloud") return [250, b.floor - 175];
    const p = b.spot("right");
    return kind === "prop" ? [p ? Math.min(p[0], 250) : 240, b.floor] : [p ? p[0] : 292, p ? Math.max(p[1], b.floor - 10) : b.floor];
  };

  // ---------------------------------------------------------------- the act
  const runChars = () => { const s = new Set(Array.from(String(view.chars || ""))); for (const q of core.prompts.all) s.add(q.c); return [...s]; };
  const stageNow = () => Math.max(1, ...Array.from(String(view.chars || "")).map((c) => TH.chars[c]?.stage ?? 0));
  const begin = () => nextBeat(true);
  const nextBeat = (first = false) => {
    core.sfx.stopSong();
    W = null;
    const q = core.prompts.next();
    if (!q) return demon && !demon.gone ? demonGone() : curtainCall();
    if (q.retry) return sealBeat(q, first);
    const info = TH.chars[q.c];
    if (!info || !core.DATA[q.c]) return plainBeat(q, first);
    if (info.role === "line") return lineBeat(q, info, first);
    return obstacleBeat(q, info, first);
  };
  // the steps before a beat's own: the traveller leaves, the screen changes, he comes back on
  const travelTo = (name, first) => {
    if (first) { scene = { name, from: null, at: now }; trav.on = false; return ["curtain", "enter"]; }
    const change = !scene || scene.name !== name, plan = [];
    if (change && trav.on) plan.push("leave");
    if (change) plan.push("swap");
    if (change || !trav.on) plan.push("enter");
    return plan;
  };
  const newBeat = (o, plan) => {
    B = { wrongStrokes: 0, wrongPicks: 0, hinted: false, since: core.playTime, word: core.wordOf(o.q), c: o.q.c, ...o, plan, step: null, at: now };
    advance();
  };
  const go = (step) => {
    B.step = step; B.at = now;
    if (step === "leave") { trav.from = homeX(); for (const m of cast) if (!m.out) m.out = now; }
    else if (step === "swap") { scene = { name: B.sc, from: scene?.name ?? null, at: now }; cast = []; trav.on = false; }
    else if (step === "enter") { trav.on = false; setCast(B.cast ?? []); }
    else if (step === "pick" || step === "write") {
      if (B.since == null || !B.started) { B.since = core.playTime; B.started = true; }
      if (step === "write") startWrite(B.c, B.word);
    } else if (step === "rise") { core.chip.thunder(); core.shake(2); }
    else if (step === "effect") effectStart();
  };
  // to the next step of the beat; at the end of its plan, the next beat
  const advance = () => {
    const i = B.step == null ? 0 : B.plan.indexOf(B.step) + 1;
    if (i >= B.plan.length) return nextBeat();
    const step = B.plan[i];
    // with nothing to change, the cast comes on as the beat starts
    if (i === 0 && !["leave", "swap", "enter", "curtain"].includes(step)) setCast(B.cast ?? []);
    if (step === "enter" && i === 0) setCast(B.cast ?? []);
    go(step);
  };
  const tick = () => {
    if (!B) return;
    const dur = STEP[B.step];
    // a written character slides into its model during the next step (the summons, the line filled, the seal breaking)
    if (B.step === "write" && W?.done && now - W.doneAt > (B.kind === "line" || B.kind === "plain" ? 0.5 : 0.15)) return advance();
    if (B.step === "curtain" && now - B.at >= dur) { setCast(B.cast ?? []); return advance(); }
    if (B.step === "enter" && now - B.at >= dur) trav.on = true;
    if (dur != null && !["pick", "write"].includes(B.step) && now - B.at >= dur) {
      if (B.kind === "line" && B.step === "after" && core.sound && now < (B.songAt ?? 0) + 7 && (B.song === "loading" || now < (B.songUntil ?? 0))) return;
      if (B.step === "effect") trav.on = false;
      if (B.step === "break") { demon.at++; }
      return advance();
    }
    if (B.step === "write") maybeHint();
  };

  // People and props on stage: those no longer wanted slide off, new ones slide on.
  const setCast = (want) => {
    for (const m of cast) if (!m.out && !want.some((w) => w.key === m.key)) m.out = now;
    for (const w of want) {
      if (!has(w.key)) continue;
      const m = cast.find((x) => x.key === w.key && !x.out);
      if (m) { Object.assign(m, { pose: w.pose ?? m.pose, role: w.role }); continue; }
      cast.push(place({ ...w, in: now, out: null }));
    }
  };
  // where someone stands, from the screen as it is now (it follows the screen's height)
  const place = (m) => {
    let [x, feet] = spotFor(m.name, m.kind), k = 1;
    // a prop as wide as the stage (the wall of fire) starts to the right of the traveller, made to fit
    const e = MAN.puppets[m.key], wide = e ? (e.w * (e.height ?? 100)) / e.h : 0, room = LW - homeX() - 34;
    if (m.kind === "prop" && wide > 220 && m.name !== "causeway") { k = Math.min(1, room / wide); x = LW + 14 - (wide * k) / 2; }
    return Object.assign(m, { x, feet, k });
  };
  const castOf = (role) => cast.find((m) => m.role === role && !m.out) ?? null;
  // whose turn it is among those who could do something: the first with a puppet, taking turns
  const turn = (list, what) => {
    if (!list?.length) return null;
    const there = list.filter((n) => has(`npc:${n}`)), pool = there.length ? there : list;
    const k = (act.turns[what] = (act.turns[what] ?? -1) + 1);
    return pool[k % pool.length];
  };

  // A line: the singer is someone who fits the scene (the traveller himself when no one does).
  const lineBeat = (q, info, first) => {
    const sc = sceneOf(scene?.name ?? "river");
    const singers = (TH.scenes?.[sc]?.singers ?? []).filter((n) => has(`npc:${n}`));
    const who = singers.length ? singers[(act.turns[`sing:${sc}`] = (act.turns[`sing:${sc}`] ?? -1) + 1) % singers.length] : null;
    const plan = travelTo(sc, first);
    newBeat({ kind: "line", q, info, sc, who, cast: who ? [{ key: `npc:${who}`, name: who, kind: "npc", role: "singer", pose: who === "guard" ? "standing" : "happy" }] : [] }, [...plan, "write", "after"]);
  };
  // An obstacle: one of the character's tags with a scene (the current one first), what's in the way, the diamonds.
  const pickTag = (info) => {
    const tags = (info.solves ?? []).filter((t) => TH.tags[t]);
    const here = tags.filter((t) => scene && sceneOf(TH.tags[t].scene) === scene.name);
    return (here.length ? here : tags).slice().sort((a, b) => (act.tags[a] ?? 0) - (act.tags[b] ?? 0))[0];
  };
  const diamondsFor = (c, tag) => {
    const n = DIAMONDS[core.ENC.id] ?? 5;
    const fits = (x) => x !== c && TH.chars[x] && core.DATA[x] && !(TH.chars[x].solves ?? []).includes(tag);
    const acts = (x) => TH.chars[x].role !== "line";
    const st = stageNow(), all = Object.keys(TH.chars).filter(fits), run = runChars().filter(fits);
    const earlier = all.filter((x) => TH.chars[x].stage < st);
    const out = [];
    for (const pool of [run.filter(acts), earlier.filter(acts), run, all.filter(acts), all]) for (const x of shuffle(pool.slice())) if (out.length < n - 1 && !out.includes(x)) out.push(x);
    return shuffle([c, ...out]).map((x) => ({ c: x, out: false }));
  };
  const obstacleBeat = (q, info, first) => {
    const tag = pickTag(info);
    if (!tag) return plainBeat(q, first);
    const T = TH.tags[tag], sc = sceneOf(T.scene);
    act.tags[tag] = (act.tags[tag] ?? 0) + 1;
    const who = T.who ? turn(T.who, tag) : null;
    const want = [];
    if (who) want.push({ key: `npc:${who}`, name: who, kind: "npc", role: "who", pose: T.pose });
    if (T.prop) want.push({ key: `prop:${T.prop}`, name: T.prop, kind: "prop", role: "prop" });
    const plan = travelTo(sc, first);
    newBeat({ kind: "ob", q, info, tag, T, sc, who, cast: want, dia: diamondsFor(q.c, tag), sel: null, card: null }, [...plan, "pick", "write", "summon", "effect"]);
  };
  // A character with no role (outside HSK 1): written from its word where the traveller stands.
  const plainBeat = (q, first) => {
    const sc = sceneOf(scene?.name ?? "river");
    newBeat({ kind: "plain", q, sc, cast: [] }, [...travelTo(sc, first), "write", "after"]);
  };
  // The misses come back as the river demon's seals: it rises at the first, one seal for each still to write.
  const sealBeat = (q, first) => {
    if (!demon) {
      const seals = missed.map((m) => ({ q: m, c: m.c, word: core.wordOf(m), state: "wait" }));
      if (!seals.length || seals[0].c !== q.c) seals.unshift({ q, c: q.c, word: core.wordOf(q), state: "wait" });
      demon = { seals, at: 0, rose: null, gone: null };
      const plan = travelTo(sceneOf("river"), first);
      newBeat({ kind: "seal", q, sc: sceneOf("river"), cast: [] }, [...plan, "rise", "write", "break"]);
    } else newBeat({ kind: "seal", q, sc: scene.name, cast: [] }, ["write", "break"]);
    const s = demon.seals[demon.at];
    if (s) s.state = "now";
  };
  const demonGone = () => { W = null; demon.gone = now; B = { kind: "gone", plan: ["gone"], step: "gone", at: now, cast: [] }; };
  const curtainCall = () => {
    W = null;
    const first = core.log.filter((e) => e[4] !== 2), clean = first.filter((e) => !e[2] && !e[3]).length;
    ending = { won: true, at: now, n: first.length, clean };
    B = { kind: "call", step: "call", at: now, plan: [], cast: [] };
    core.end({ won: true, overlay: false, delay: 4.4 });
  };
  const fall = () => {
    const c = W?.c ?? B?.c ?? null;
    ending = { won: false, at: now, died: c };
    B = { ...B, kind: "fall", step: "fall", at: now };
    core.end({ won: false, died: c, overlay: false, delay: 3.4 });
  };

  // ---------------------------------------------------------------- picking
  const selectDia = (i) => {
    const d = B?.dia?.[i];
    if (!d || d.out || B.step !== "pick") return;
    B.card = null;
    B.sel = B.sel === d.c ? null : d.c;
    core.chip.blip(i);
  };
  const summon = () => {
    if (!B || B.step !== "pick" || !B.sel) return;
    const c = B.sel;
    core.trace("choose", { ok: c === B.c, c, tag: B.tag });
    if (c === B.c) { B.sel = null; B.card = null; return advance(); }
    B.wrongPicks++;
    const d = B.dia.find((x) => x.c === c);
    if (d) d.out = true;
    B.card = { c, at: now };
    B.sel = null;
    core.chip.wrong(); core.buzz(30);
  };

  // ---------------------------------------------------------------- writing
  const startWrite = (c, word) => {
    W = { c, word, strokes: [], fits: null, wrongHere: 0, t0: now, incense: Math.max(10, 2.2 * (core.DATA[c]?.s.length ?? 5)), done: false, doneAt: 0, morph: null, hint: null, fail: null, toast: null };
  };
  const writing = () => !!W && !W.done && !!B && B.step === "write" && lamp > 0;
  const onStroke = (s) => {
    if (!writing()) return;
    const c = W.c, ref = core.ref(c);
    if (!ref) return;
    const r = JUDGE.judge(s, W.strokes, W.fits, new Map([[c, ref]]));
    core.traceStroke(s, { n: W.strokes.length + 1, fits: r.kind === "accept" ? [...r.fits] : [], cands: [c] });
    if (r.kind === "accept") {
      s.at = now; W.strokes.push(s); W.fits = r.fits; W.hint = null;
      core.chip.blip(W.strokes.length - 1); core.buzz(8); sparks(flatToStage(s));
      if (r.finished.length) finishWrite();
    } else if (r.kind === "replace") {
      W.strokes.splice(r.from); s.at = now; W.strokes.push(s); W.fits = r.fits;
      W.toast = { text: `That was stroke ${r.from + 1}`, at: now };
      core.trace("replaced", { from: r.from + 1, fits: [...r.fits] });
    } else wrongStroke(s);
  };
  const wrongStroke = (s) => {
    W.fail = { s: flatToStage(s), at: now };
    W.toast = { text: W.strokes.length ? `Not stroke ${W.strokes.length + 1}` : "Not the first stroke", at: now };
    W.wrongHere++; B.wrongStrokes++;
    core.chip.wrong(); core.buzz(30);
    core.trace("wrong", { n: W.strokes.length + 1, unit: W.c });
    if (W.wrongHere === 1) {
      lamp--; flick = now; core.chip.hurt(); core.trace("hurt", { lamp });
      if (lamp <= 0) return fall();
    }
    if (W.wrongHere >= 2) showHint("after mistakes");
  };
  const showHint = (why) => {
    if (!writing()) return;
    W.hint = { idx: W.strokes.length, at: now };
    if (!B.hinted) core.trace("hint", { unit: W.c, why });
    B.hinted = true;
  };
  const maybeHint = () => { if (W && !W.done && !W.hint && now - W.t0 > W.incense) showHint("incense"); };
  const clearWrite = () => {
    if (!writing() || (!W.strokes.length && !core.pen)) return;
    core.trace("clear", { strokes: W.strokes.length, why: "button" });
    core.dropPen("clear");
    W.strokes = []; W.fits = null; W.hint = W.hint ? { idx: 0, at: now } : null;
  };
  const voiceOf = (speaker) => ({ ferryman: HD_VOICES.olderMan, oldwoman: HD_VOICES.olderWoman, child: HD_VOICES.childGirl ?? HD_VOICES.youngWoman,
    guard: HD_VOICES.olderMan, porter: HD_VOICES.youngMan, traveller: HD_VOICES.youngMan })[speaker];
  const singLine = (beat) => {
    const voice = ["oldwoman", "child"].includes(beat.who) ? HD_VOICES.olderWoman : HD_VOICES.olderMan;
    const request = beat.songRequest = (beat.songRequest ?? 0) + 1;
    beat.song = "loading"; beat.songAt = now; beat.songUntil = now;
    core.sfx.sing(beat.c, voice).then((dur) => {
      if (B !== beat || beat.songRequest !== request) return;
      beat.song = dur ? beat.c : "";
      beat.songVoice = dur ? voice : "";
      beat.songUntil = now + dur;
      core.trace("song", { c: beat.c, speaker: beat.who ?? "traveller", voice: dur ? voice : null, dur: Math.round(dur * 100) / 100 });
      if (!dur && core.sound) core.say(beat.word, voiceOf(beat.who ?? "traveller"));
    });
  };
  const finishWrite = () => {
    W.done = true; W.doneAt = now;
    const r = JUDGE.check(core.ref(W.c), W.strokes, true);
    if (r.inv) W.morph = { from: W.strokes.map((st) => ptsToStage(KM.resample(st, 24))), to: core.DATA[W.c].s.map((st) => ptsToStage(KM.resample(st, 24).map(r.inv))) };
    core.chip.seal(); core.buzz(15);
    const speaker = B.kind === "seal" ? "narrator" : B.kind === "line" ? (B.who ?? "traveller") : "traveller";
    core.trace("speaker", { speaker, voice: voiceOf(speaker) ?? null });
    if (B.kind === "line") singLine(B);
    else core.say(B.word, voiceOf(speaker));
    const wrong = B.wrongStrokes + B.wrongPicks;
    core.record(B.q, { since: B.since ?? core.playTime, wrong, hinted: B.hinted });
    core.trace("seal", { unit: W.c, wrong, helped: B.hinted ? 1 : 0 });
    if ((wrong || B.hinted) && core.prompts.again(B.q, 999)) missed.push(B.q);
    if (!B.q.retry) act.done++;
    if (B.kind === "seal" && demon.seals[demon.at]) demon.seals[demon.at].state = "done";
    if (B.kind === "ob" && B.info.role === "thing" && !summoned.includes(B.c)) summoned.push(B.c);
  };

  // ---------------------------------------------------------------- summoning and what it does
  // What comes on stage: a thing as its puppet (or its character on a golden talisman); an action or a quality as
  // its glowing character. Things that cross, ride or climb carry the traveller.
  const effectStart = () => {
    const e = B.T.effect, thing = B.info.role === "thing";
    B.carry = thing && has(`thing:${B.c}`) && ["cross", "ride", "climb"].includes(e) && !(e === "cross" && B.c === "冷");
    B.ice = e === "cross" && B.c === "冷" && MAN.screens["river-ice"] && scene?.name === "river";
  };
  const SKY = "日月星雨雪电";
  const sumPos = () => [LW / 2 + 20, floorY() - (SKY.includes(B.c) ? 150 : 4)];
  const thingH = (c) => Math.min(150, MAN.puppets[`thing:${c}`]?.height ?? 90);
  // the traveller's place and pose during the effect (t: seconds into it)
  const effTrav = (t, home) => {
    const e = B.T.effect, u = (t0, d) => ease((t - t0) / d);
    if (e === "pay") {
      const fm = castOf("who"), fx0 = fm ? fm.x - 36 : 250, hop = u(0.7, 0.5), away = u(1.3, 1.4);
      return { x: lerp(home, fx0, hop) + away * (LW + 160 - fx0), lift: Math.sin(hop * Math.PI) * 26 + (hop >= 1 ? 6 : 0) };
    }
    if (B.carry && e !== "climb") { const k = u(0.6, e === "ride" ? 1.3 : 2.0); return { x: lerp(home, LW + 110, k), lift: 0, still: true }; }
    if (e === "climb") {
      // up to the cliff top (the screen's cliff spot), then away
      const cl = screenBox(scene.name).spot("cliff") ?? [300, floorY() - 220], up = u(0.8, 1.1), away = u(2.0, 0.7);
      return { x: lerp(home, cl[0], up) + away * (LW + 60 - cl[0]), lift: Math.sin(up * Math.PI / 2) * (floorY() - cl[1]), still: B.carry };
    }
    if (e === "ride") { const k = u(0.8, 1.0); return { x: lerp(home, LW + 90, k), fast: k > 0 && k < 1 }; }
    if (e === "cross") { const k = u(0.9, 1.8); return { x: lerp(home, LW + 70, k), lift: Math.sin(k * Math.PI) * (B.ice ? 4 : 20) }; }
    const k = u(1.15, 1.55);
    return { x: lerp(home, LW + 70, k), pose: t > 0.45 && t < 1.15 ? "joy" : "walk" };
  };
  // how the people and props answer during the effect
  const castFx = (m, t) => {
    const e = B?.T?.effect, u = (t0, d) => ease((t - t0) / d), o = {};
    if (m.role === "prop") {
      if (e === "flee") { const k = u(0.25, 0.7); Object.assign(o, { flip: true, dx: k * 380, alpha: 1 - u(0.55, 0.4) }); }
      else if (e === "clear") { const k = u(0.2, 0.9); Object.assign(o, { dx: k * 220, dy: k * 40, rot: k * 1.4, alpha: 1 - u(0.6, 0.4) }); }
      else if (e === "douse") { const k = u(0.2, 0.9); Object.assign(o, { sy: 1 - k * 0.95, alpha: 1 - k }); }
      else if (e === "shelter") { const k = u(0.2, 1.0); Object.assign(o, { dy: -k * 90, alpha: 1 - k }); }
      else if (e === "way") o.glow = u(0.2, 0.4);
    } else if (m.role === "who") {
      if (e === "wake" && t > 0.35) o.pose = t > 1.2 ? "aside" : "standing";
      else if (e === "pass" && t > 0.35) o.pose = "aside";
      else if (["help", "lift", "send"].includes(e) && t > 0.6) o.pose = "happy";
      else if (e === "pay") o.dx = u(1.3, 1.4) * (LW + 160 - m.x);
    }
    return o;
  };

  // ---------------------------------------------------------------- input
  const tapAt = (p) => {
    if (!core.playing || !B) return false;
    if (B.kind === "line" && B.step === "write" && W?.done) { core.sfx.stopSong(); nextBeat(); return true; }
    if (B.step === "after" && (B.kind === "line" || now - B.at > 0.5)) {
      const pos = toStage(p), singer = castOf("singer"), x = singer?.x ?? homeX(), feet = singer?.feet ?? floorY();
      if (B.kind === "line" && Math.abs(pos.x - x) < 55 && pos.y > feet - 160 && pos.y < feet + 15) { singLine(B); return true; }
      core.sfx.stopSong(); advance(); return true;
    }
    if (B.step === "effect" && now - B.at > 1.0) { trav.on = false; advance(); return true; }
    if (B.step === "pick") { B.card = null; return true; }
    return false;
  };
  const onKey = (k) => {
    if (!B) return;
    if (k === "h" || k === "?") { if (writing()) showHint("asked"); return; }
    if (k === "Backspace" || k === "Delete") return clearWrite();
    if (B.step === "pick" && /^[1-6]$/.test(k)) return selectDia(Number(k) - 1);
    if (k === "Enter" || k === " ") {
      if (B.step === "pick") return summon();
      if (B.step === "after" || B.step === "effect") tapAt({ x: 0, y: 0 });
    }
  };
  // buttons are declared on the pixel layer, in native pixels
  const sceneButtons = () => {
    if (!B || core.phase !== "play") return;
    L = lay();
    if (B.step === "pick") {
      B.dia.forEach((d, i) => { if (!d.out) core.button(nat({ x: diaX(i, B.dia.length) - 27, y: L.diaY - 30, w: 54, h: 60 }), () => selectDia(i), { id: `dia-${i}`, key: String(i + 1) }); });
      if (B.sel) core.button(nat({ x: LW / 2 - 32, y: L.diaY + 88 - 32, w: 64, h: 64 }), summon, { id: "summon", key: "Enter" });
    }
  };
  const barButtons = () => {
    if (!writing()) return;
    L = lay();
    core.button(nat({ x: 0, y: L.BARL, w: 80, h: L.H - L.BARL }), clearWrite, { id: "clear", key: "Delete" });
    core.button(nat({ x: LW - 80, y: L.BARL, w: 80, h: L.H - L.BARL }), () => showHint("asked"), { id: "hint", key: "h" });
  };

  // ---------------------------------------------------------------- drawing helpers (the demo's, on g in stage units)
  const txt = (t, x, y, font, color, align = "center", alpha = 1) => { g.save(); g.globalAlpha *= alpha; g.font = font; g.fillStyle = color; g.textAlign = align; g.textBaseline = "middle"; g.fillText(t, x, y); g.restore(); };
  const tw = (t, font) => { g.font = font; return g.measureText(t).width; };
  const blur = (n) => n * core.scale / K(); // a blur in device pixels for n stage units
  const fit = (t, font, size, maxW, min = 11) => { let s = size; while (s > min && tw(t, font.replace("{s}", s)) > maxW) s -= 1; return font.replace("{s}", s); };
  const dark = (a, color = "20,10,4") => { if (a <= 0) return; g.save(); g.fillStyle = `rgba(${color},${a})`; g.fillRect(0, 0, LW, L.BARL + 4); g.restore(); };
  const glow = (cx, cy, r, rgb, a) => { if (a <= 0 || r <= 0) return; g.save(); const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r); gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = gr; g.globalCompositeOperation = "screen"; g.fillRect(cx - r, cy - r, r * 2, r * 2); g.restore(); };
  const paperBox = (x, y, w, h, edge = "#b0302a", fill = "rgba(250,242,224,0.96)") => {
    g.save(); g.fillStyle = fill; g.shadowColor = "rgba(60,20,0,0.32)"; g.shadowBlur = blur(8); g.fillRect(x, y, w, h); g.restore();
    g.strokeStyle = edge; g.lineWidth = 1; g.strokeRect(x + 3.5, y + 3.5, w - 7, h - 7);
  };
  const wrapLines = (t, maxW, font) => {
    g.font = font; const out = []; let line = "";
    for (const w of String(t).split(" ")) { const test = line ? `${line} ${w}` : w; if (g.measureText(test).width > maxW && line) { out.push(line); line = w; } else line = test; }
    if (line) out.push(line);
    return out;
  };
  const banner = (lines, y, color = "#3a2414", alpha = 1) => {
    const font = `italic 19px ${EN}`, w = Math.min(LW - 60, Math.max(200, ...lines.map((l) => tw(l, font) + 40))), h = 16 + lines.length * 24, x = LW / 2 - w / 2;
    g.save(); g.globalAlpha *= alpha; paperBox(x, y, w, h);
    lines.forEach((l, i) => txt(l, LW / 2, y + 20 + i * 24, font, color));
    g.restore();
    return y + h;
  };
  // a line mixing a character in Kai and words in the serif, centred
  const kaiLine = (parts, y, alpha = 1) => {
    const ws = parts.map((p) => tw(p.t, p.font)), total = ws.reduce((a, b) => a + b, 0);
    let x = LW / 2 - total / 2;
    parts.forEach((p, i) => { txt(p.t, x, y, p.font, p.color, "left", alpha); x += ws[i]; });
  };
  const summonBanner = (y, alpha) => {
    const c = B.c, what = B.info.what ? cap(B.info.what) : gloss(c);
    const rest = ` ${py0(c)} · ${what}`, font = fit(rest, `italic {s}px ${EN}`, 18, LW - 114, 11);
    const w = Math.min(LW - 50, tw(rest, font) + 64), x = LW / 2 - w / 2;
    g.save(); g.globalAlpha *= alpha; paperBox(x, y, w, 40);
    g.restore();
    kaiLine([{ t: c, font: `24px ${KAI}`, color: "#8a1f18" }, { t: rest, font, color: "#3a2414" }], y + 21, alpha);
  };
  const coach = (t, y) => {
    const font = `italic 16px ${EN}`, w = Math.min(LW - 40, tw(t, font) + 28), x = LW / 2 - w / 2;
    g.save(); g.fillStyle = "rgba(26,15,10,0.9)"; g.beginPath(); g.roundRect(x, y - 15, w, 30, 15); g.fill(); g.strokeStyle = "#d9a441"; g.lineWidth = 1; g.stroke(); g.restore();
    txt(t, LW / 2, y + 1, font, "#f6dc95");
  };
  const grid = (cx, cy, s, color = "rgba(150,60,30,0.5)") => {
    g.save(); g.strokeStyle = color; g.lineWidth = 1.2; g.strokeRect(cx - s / 2, cy - s / 2, s, s);
    g.setLineDash([4, 4]); g.lineWidth = 0.8; g.globalAlpha = 0.7; g.beginPath();
    g.moveTo(cx - s / 2, cy); g.lineTo(cx + s / 2, cy); g.moveTo(cx, cy - s / 2); g.lineTo(cx, cy + s / 2);
    g.moveTo(cx - s / 2, cy - s / 2); g.lineTo(cx + s / 2, cy + s / 2); g.moveTo(cx + s / 2, cy - s / 2); g.lineTo(cx - s / 2, cy + s / 2); g.stroke(); g.restore();
  };
  const flame = (x, y, lit) => {
    g.save();
    if (lit) { g.shadowColor = "#ffb347"; g.shadowBlur = blur(8); g.fillStyle = "#ffc857"; } else g.fillStyle = "rgba(243,210,122,0.22)";
    g.beginPath(); g.moveTo(x, y - 15); g.quadraticCurveTo(x + 7, y - 4, x, y); g.quadraticCurveTo(x - 7, y - 4, x, y - 15); g.fill();
    if (lit) { g.shadowBlur = 0; g.fillStyle = "#fff1c2"; g.beginPath(); g.moveTo(x, y - 8); g.quadraticCurveTo(x + 3, y - 2, x, y); g.quadraticCurveTo(x - 3, y - 2, x, y - 8); g.fill(); }
    g.restore();
  };
  // the plaque at the top: the act and where it is, the lamp's flames; a dark tab at the right under the core's gear
  // and sound switch
  const plaque = (t, oil) => {
    const w = 258, h = 36, x = 191 - w / 2, y = 6;
    g.save(); g.fillStyle = "#1a0f0a"; g.shadowColor = "rgba(0,0,0,0.45)"; g.shadowBlur = blur(8); g.fillRect(x, y, w, h); g.restore();
    g.strokeStyle = "#d9a441"; g.lineWidth = 1.5; g.strokeRect(x + 3, y + 3, w - 6, h - 6);
    if (oil == null) txt(t, x + w / 2, y + h / 2 + 1, fit(t, `{s}px ${KAI}`, 20, w - 24), "#f3d27a");
    else {
      txt(t, x + 14, y + h / 2 + 1, fit(t, `{s}px ${KAI}`, 20, w - 80), "#f3d27a", "left");
      const fl = flick > 0 && now - flick < 0.6 ? Math.sin((now - flick) * 40) : 0;
      for (let i = 0; i < 3; i++) flame(x + w - 50 + i * 16, y + 25 + (i === oil ? fl : 0), i < oil);
    }
    g.save(); g.fillStyle = "rgba(26,15,10,0.92)"; g.beginPath(); g.roundRect(327, 3, 60, 28, 6); g.fill(); g.strokeStyle = "#8a6a2a"; g.lineWidth = 1; g.stroke(); g.restore();
  };
  const ledge = (meaning, icons) => {
    const { BARL, H } = L;
    const gr = g.createLinearGradient(0, BARL, 0, H); gr.addColorStop(0, "#7e1d18"); gr.addColorStop(0.5, "#5e1310"); gr.addColorStop(1, "#3a0b09");
    g.fillStyle = gr; g.fillRect(0, BARL, LW, H - BARL);
    g.fillStyle = "#d9a441"; g.fillRect(0, BARL, LW, 2); g.fillRect(0, BARL + 5, LW, 0.8);
    const y = BARL + (H - BARL) / 2 + 2;
    if (icons) {
      const on = W && (W.strokes.length || core.pen) ? "#f0c868" : "rgba(240,200,104,0.4)";
      g.save(); g.strokeStyle = on; g.lineWidth = 2; g.lineCap = "round";
      g.beginPath(); g.arc(36, y, 9, Math.PI * 0.95, Math.PI * 2.35); g.stroke();
      g.beginPath(); g.moveTo(25, y - 6); g.lineTo(27, y + 1); g.lineTo(33, y - 3); g.stroke();
      g.strokeStyle = W?.hint ? "#ffe9a8" : "#f0c868"; g.lineWidth = 1.5; g.beginPath(); g.arc(LW - 36, y, 11, 0, 6.2832); g.stroke(); g.restore();
      txt("?", LW - 36, y + 1, `600 16px ${EN}`, W?.hint ? "#ffe9a8" : "#f0c868");
    }
    if (meaning) txt(meaning, LW / 2, y, fit(meaning, `italic {s}px ${EN}`, 23, icons ? LW - 150 : LW - 40, 13), "#f7dc95");
  };
  // the word slip: the word with a square where the character goes, the pinyin, the incense under it
  const slip = (word, c, frac) => {
    const chars = Array.from(word?.w || c), blank = chars.indexOf(c), n = chars.length, cw = 40, w = Math.max(150, n * cw + 60), h = 78, x = LW / 2 - w / 2, y = L.slipY;
    g.save(); g.shadowColor = "rgba(0,0,0,0.25)"; g.shadowBlur = blur(6); g.shadowOffsetY = 2; g.fillStyle = "#a8261f"; g.fillRect(x, y, w, h); g.restore();
    g.strokeStyle = "#e8b94f"; g.lineWidth = 1.5; g.strokeRect(x + 4, y + 4, w - 8, h - 8); g.lineWidth = 0.7; g.strokeRect(x + 7, y + 7, w - 14, h - 14);
    const x0 = LW / 2 - (n * cw) / 2;
    chars.forEach((ch, j) => { const cx = x0 + j * cw + cw / 2, cy = y + 32; if (j === blank && !W?.done) grid(cx, cy, 30, "rgba(240,200,110,0.9)"); else txt(ch, cx, cy + 1, `34px ${KAI}`, j === blank ? "#ffe9a8" : "#f6dc8e"); });
    txt(word?.p || py0(c), LW / 2, y + 62, fit(word?.p || "", `italic {s}px ${EN}`, 17, w - 20), "#f7e7c6");
    if (frac != null) incense(LW / 2 - 80, y + h + 12, 160, frac);
  };
  const incense = (x, y, w, frac) => {
    frac = clamp01(frac); g.save();
    g.strokeStyle = "rgba(120,110,100,0.35)"; g.setLineDash([1, 3]); g.lineWidth = 1.5; g.beginPath(); g.moveTo(x + w * frac, y); g.lineTo(x + w, y); g.stroke(); g.setLineDash([]);
    g.strokeStyle = "#8a5a2e"; g.lineWidth = 2.4; g.lineCap = "round"; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w * frac, y); g.stroke();
    const tx = x + w * frac; g.shadowColor = "#ffd27a"; g.shadowBlur = blur(8); g.fillStyle = frac > 0 ? "#ffd27a" : "rgba(120,110,100,0.5)"; g.beginPath(); g.arc(tx, y, 2.2, 0, 6.2832); g.fill(); g.restore();
  };
  // a puppet's sung line on a paper strip, the gap as a square with its pinyin, a tail toward the singer
  const lineStrip = (zh, blank, y, py, toward, who, filled, alpha = 1) => {
    const chars = Array.from(zh), cw = 27, w = chars.length * cw + 30, h = py ? 70 : 50, x = LW / 2 - w / 2;
    g.save(); g.globalAlpha *= alpha;
    g.save(); g.fillStyle = "rgba(250,242,224,0.96)"; g.shadowColor = "rgba(60,20,0,0.3)"; g.shadowBlur = blur(8); g.beginPath(); g.rect(x, y, w, h);
    if (toward != null) { const tx = Math.max(x + 24, Math.min(x + w - 24, toward)); g.moveTo(tx - 9, y + h); g.lineTo(tx + Math.sign(toward - tx || 1) * 16, y + h + 20); g.lineTo(tx + 9, y + h); }
    g.fill(); g.restore();
    g.strokeStyle = "#b0302a"; g.lineWidth = 1; g.strokeRect(x + 3.5, y + 3.5, w - 7, h - 7);
    chars.forEach((ch, j) => {
      const cx = x + 15 + j * cw + cw / 2, cy = y + 25;
      if (j === blank && !filled) { grid(cx, cy, 24, "rgba(176,48,42,0.9)"); if (py) txt(py, cx, y + 53, `italic 15px ${EN}`, "#8a2a20"); }
      else txt(ch, cx, cy + 1, `23px ${KAI}`, j === blank ? "#b0302a" : INK);
    });
    if (who) { const tw0 = tw(who, `italic 14px ${EN}`) + 22; g.fillStyle = "#1a0f0a"; g.fillRect(x + 8, y - 18, tw0, 20); txt(who, x + 8 + tw0 / 2, y - 7, `italic 14px ${EN}`, "#f3d27a"); }
    g.restore();
    return y + h;
  };
  const meaningCard = (y, c, alpha = 1) => {
    const x = 30, w = LW - 60, info = TH.chars[c], what = info?.what ? cap(info.what) : info?.role === "line" ? "A word for lines, not for the stage." : "";
    const lines = what ? wrapLines(what, w - 96, `italic 15px ${EN}`).slice(0, 2) : [];
    const h = Math.max(96, 70 + lines.length * 18);
    g.save(); g.globalAlpha *= alpha;
    paperBox(x, y, w, h, "#6a5a4a");
    txt(c, x + 42, y + h / 2, `46px ${KAI}`, INK);
    txt(py0(c), x + 80, y + 24, `italic 18px ${EN}`, "#8a2a20", "left");
    txt(gloss(c), x + 80, y + 46, fit(gloss(c), `600 {s}px ${EN}`, 18, w - 96), "#2a221c", "left");
    lines.forEach((l, i) => txt(l, x + 80, y + 68 + i * 18, `italic 15px ${EN}`, "#5b4a3a", "left"));
    g.restore();
  };
  // the characters to pick from, hanging as 斗方 diamonds
  const diaX = (i, n) => LW / 2 - ((n - 1) * 54) / 2 + i * 54;
  const diamonds = (list, sel, t) => {
    const s = 20, top = Math.max(60, L.diaY - 118);
    list.forEach((d, i) => {
      const on = sel === d.c, x = diaX(i, list.length), sway = Math.sin(t * 1.3 + i) * 1.5, drop = ease((now - B.at) / 0.5 - i * 0.08), yy = lerp(top, L.diaY, drop) + (on ? 14 : 0);
      g.save(); g.globalAlpha = d.out ? 0.3 : 1;
      g.strokeStyle = "#c9a35a"; g.lineWidth = 1; g.beginPath(); g.moveTo(x, top - 30); g.lineTo(x + sway, yy - s * 1.41); g.stroke();
      g.translate(x + sway, yy); g.rotate(Math.PI / 4 + sway * 0.02);
      if (on) { g.shadowColor = "#ffd27a"; g.shadowBlur = blur(16); }
      g.fillStyle = on ? "#c8322a" : "#9e2a22"; g.fillRect(-s, -s, s * 2, s * 2); g.shadowBlur = 0;
      g.strokeStyle = "#e8b94f"; g.lineWidth = 1.2; g.strokeRect(-s + 3, -s + 3, s * 2 - 6, s * 2 - 6); g.restore();
      txt(d.c, x + sway, yy + 1, `25px ${KAI}`, on ? "#ffe9a8" : "#f1cf7c", "center", d.out ? 0.3 : 1);
    });
  };
  const summonButton = (y, t) => {
    const r = 27, x = LW / 2; g.save(); g.shadowColor = "#ffd27a"; g.shadowBlur = blur(12 + Math.sin(t * 4) * 6); g.fillStyle = "#b8281f"; g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill(); g.restore();
    g.strokeStyle = "#e8b94f"; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, r - 4, 0, 6.2832); g.stroke();
    txt("召", x, y, `28px ${KAI}`, "#ffe9a8");
    txt("summon", x, y + r + 12, `italic 15px ${EN}`, "#3a1a0a");
  };
  const seal = (x, y, en, py, rot, state, t, k = 1) => {
    g.save(); g.translate(x, y); g.rotate(rot + (state === "now" ? Math.sin(t * 3) * 0.03 : 0)); g.scale(k, k);
    if (state === "done") g.globalAlpha *= 0.35;
    if (state === "now") { g.shadowColor = "#ffd27a"; g.shadowBlur = blur(18); }
    g.fillStyle = "#e8c35a"; g.fillRect(-32, -44, 64, 88); g.shadowBlur = 0;
    g.strokeStyle = "#b0302a"; g.lineWidth = 1.5; g.strokeRect(-28, -40, 56, 80);
    const ls = wrapLines(en, 54, `600 13px ${EN}`).slice(0, 3);
    ls.forEach((l, i) => txt(l, 0, -10 - (ls.length - 1) * 7.5 + i * 15, fit(l, `600 {s}px ${EN}`, 14, 56, 9), "#8a1f18"));
    txt(py, 0, 24, fit(py, `italic {s}px ${EN}`, 14, 56, 9), "#8a1f18");
    if (state === "done") { g.strokeStyle = "#8a1f18"; g.lineWidth = 2; g.beginPath(); g.moveTo(-26, 32); g.lineTo(26, -32); g.stroke(); }
    g.restore();
  };
  // the curtains, closed when `o` is 0, open (gathered at the sides) at 1
  const curtains = (o) => {
    const half = LW / 2, off = ease(o) * (half + 10), H = L.BARL;
    for (const side of [-1, 1]) {
      g.save(); const x0 = side < 0 ? -off : half + off;
      const gr = g.createLinearGradient(x0, 0, x0 + half, 0);
      for (let k = 0; k <= 10; k++) gr.addColorStop(k / 10, k % 2 ? "#8e1a14" : "#b8261c");
      g.fillStyle = gr; g.fillRect(x0, 0, half, H);
      g.fillStyle = "rgba(0,0,0,0.18)"; g.fillRect(side < 0 ? x0 + half - 14 : x0, 0, 14, H);
      g.fillStyle = "#d9a441"; g.fillRect(side < 0 ? x0 + half - 4 : x0, 0, 4, H); g.fillRect(x0, H - 16, half, 3);
      g.restore();
    }
  };
  // the brush: the deck's ink edition's, as you write it and kept as is (a bulb where it lands, wider where it went
  // slowly, tapering at both ends)
  const inkStroke = (flat, base, color = core.INK, alpha = 1, rim = true) => {
    const n = flat.length / 2; if (n < 1) return;
    if (rim) inkStroke(flat, base + 2, "#efe6cf", alpha, false);
    g.save(); g.globalAlpha *= alpha; g.fillStyle = color; g.strokeStyle = color; g.lineCap = "round"; g.lineJoin = "round";
    g.beginPath(); g.arc(flat[0], flat[1], base * 0.48, 0, 6.2832); g.fill();
    if (n > 1) {
      const seg = [0];
      for (let i = 1; i < n; i++) seg.push(seg[i - 1] + Math.hypot(flat[2 * i] - flat[2 * i - 2], flat[2 * i + 1] - flat[2 * i - 1]));
      const Lt = seg[n - 1] || 1;
      for (let i = 1; i < n; i++) {
        const u = seg[i] / Lt, d = seg[i] - seg[i - 1];
        const press = 0.55 + 0.45 * Math.min(1, 3.6 / Math.max(1, d));
        const taper = Math.min(1, 0.7 + u * 3) * Math.min(1, 0.2 + (1 - u) * 3.2);
        g.lineWidth = Math.max(1, base * press * taper);
        g.beginPath(); g.moveTo(flat[2 * i - 2], flat[2 * i - 1]); g.lineTo(flat[2 * i], flat[2 * i + 1]); g.stroke();
      }
    }
    g.restore();
  };
  // a puppet by its centre-bottom; height in stage units (the manifest's, unless given)
  const puppet = (key, cx, feet, o = {}) => {
    const e = MAN.puppets[key], im = e ? PIC[e.file] : null;
    if (!im) return null;
    const fw = e.w || im.width, fh = e.h || im.height, hh = (o.height ?? e.height ?? 100) * (o.k ?? 1), ww = (fw * hh) / fh, f = poseOf(e, o.pose);
    g.save(); g.globalAlpha *= o.alpha ?? 1;
    if (o.glow) { g.shadowColor = `rgba(255,214,120,${o.glow})`; g.shadowBlur = blur(24 * o.glow); } else { g.shadowColor = "rgba(34,14,4,0.6)"; g.shadowBlur = blur(4); }
    g.translate(cx, feet - (hh * (o.sy ?? 1)) / 2 + (o.bob ?? 0));
    if (o.rot) g.rotate(o.rot);
    const flip = (o.flip ? -1 : 1) * (o.faceLeft && e.faces === "right" ? -1 : 1);
    g.scale(flip, o.sy ?? 1);
    g.drawImage(im, f * fw, 0, fw, fh, -ww / 2, -hh / 2, ww, hh);
    g.restore();
    return { x: cx - ww / 2, y: feet - hh, w: ww, h: hh };
  };
  // the traveller, or a simple shadow figure when his puppet isn't there
  const traveller = (x, feet, o = {}) => {
    if (puppet("npc:traveller", x, feet, { pose: o.pose ?? "walk", bob: o.still ? 0 : Math.sin(now * (o.walking ? 9 : 2)) * (o.walking ? 2 : 1.2), alpha: o.alpha })) return;
    g.save(); g.globalAlpha *= o.alpha ?? 1; g.fillStyle = "#2b3f6e"; g.strokeStyle = "#160a04"; g.lineWidth = 3;
    g.beginPath(); g.moveTo(x - 22, feet); g.lineTo(x - 12, feet - 92); g.lineTo(x + 12, feet - 92); g.lineTo(x + 22, feet); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = "#f0d9b5"; g.beginPath(); g.arc(x, feet - 108, 15, 0, 6.2832); g.fill(); g.stroke(); g.restore();
  };
  const talisman = (c, x, y, a, k = 1) => {
    g.save(); g.globalAlpha *= a; g.translate(x, y); g.scale(k, k); g.rotate(Math.sin(now * 2) * 0.04);
    g.shadowColor = "#ffd27a"; g.shadowBlur = blur(22); g.fillStyle = "#efc75e"; g.fillRect(-36, -52, 72, 104); g.shadowBlur = 0;
    g.strokeStyle = "#b0302a"; g.lineWidth = 2; g.strokeRect(-31, -47, 62, 94); g.lineWidth = 0.8; g.strokeRect(-27, -43, 54, 86);
    txt(c, 0, 2, `52px ${KAI}`, "#a01e16"); g.restore();
  };
  // the frame: its top and bottom as drawn, its pillars cut or stretched to the stage's height
  const frame = () => {
    const e = MAN.puppets.frame, im = e ? PIC[e.file] : null, H = L.H;
    if (!im) {
      g.save(); g.strokeStyle = "#8e1a14"; g.lineWidth = 22; g.strokeRect(0, 0, LW, H); g.strokeStyle = "#d9a441"; g.lineWidth = 2; g.strokeRect(11, 11, LW - 22, H - 22); g.restore();
      return;
    }
    const k = im.width / LW, top = 250, bot = 100, mid = 844 - top - bot, room = H - top - bot;
    g.drawImage(im, 0, 0, im.width, top * k, 0, 0, LW, top);
    if (room <= mid) g.drawImage(im, 0, top * k, im.width, room * k, 0, top, LW, room);
    else g.drawImage(im, 0, top * k, im.width, mid * k, 0, top, LW, room);
    g.drawImage(im, 0, (844 - bot) * k, im.width, bot * k, 0, H - bot, LW, bot);
  };
  // a lit screen standing on the ledge, the sky above filled from its top rows
  const screen = (name, alpha = 1) => {
    const b = screenBox(name), im = b.e ? PIC[b.e.file] : null;
    g.save(); g.globalAlpha *= alpha;
    if (!im) {
      const gr = g.createRadialGradient(LW / 2, L.BARL * 0.45, 20, LW / 2, L.BARL * 0.45, L.BARL * 0.8);
      gr.addColorStop(0, "#fff0b0"); gr.addColorStop(0.6, "#f0b860"); gr.addColorStop(1, "#c9772e");
      g.fillStyle = gr; g.fillRect(0, 0, LW, L.BARL + 4);
    } else {
      if (b.top > 0) g.drawImage(im, 0, 0, im.width, 6, 0, 0, LW, b.top + 2);
      g.drawImage(im, 0, b.top, LW, b.hh);
    }
    g.restore();
  };

  // ---------------------------------------------------------------- effects
  const sparks = (flat) => {
    const n = flat.length / 2;
    for (let k = 0; k < 7; k++) { const i = Math.min(n - 1, Math.floor((k / 6) * (n - 1))), a = Math.random() * 6.283, v = 14 + Math.random() * 30; fx.push({ x: flat[2 * i], y: flat[2 * i + 1], vx: Math.cos(a) * v, vy: Math.sin(a) * v - 24, at: now, life: 0.35 + Math.random() * 0.25, color: k % 2 ? "#ffd27a" : "#fff4d0", r: 1.6 }); }
  };
  const burst = (x, y, colors, n = 18, speed = 60) => { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = speed * (0.4 + Math.random()); fx.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, at: now, life: 0.6 + Math.random() * 0.5, color: colors[i % colors.length], r: 2 }); } };
  let fxAt = null;
  const drawFx = () => {
    const dt = fxAt == null ? 0 : Math.max(0, Math.min(0.05, now - fxAt)); fxAt = now;
    for (const p of fx) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 90 * dt; }
    for (let i = fx.length - 1; i >= 0; i--) if (now - fx[i].at > fx[i].life) fx.splice(i, 1);
    g.save();
    for (const p of fx) { g.globalAlpha = clamp01(1 - (now - p.at) / p.life); g.fillStyle = p.color; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.2832); g.fill(); }
    g.restore();
  };
  const weather = (kind, a) => {
    if (a <= 0) return;
    const R = rnd(kind === "snow" ? 3 : 7), H = L.BARL;
    g.save(); g.globalAlpha = a;
    if (kind === "snow") { g.fillStyle = "rgba(255,255,255,0.9)"; for (let i = 0; i < 70; i++) { const x = (R() * LW + Math.sin(now * 0.8 + i) * 10) % LW, y = (R() * H + now * 34 * (0.6 + R())) % H; g.beginPath(); g.arc(x, y, 0.9 + R() * 1.7, 0, 6.2832); g.fill(); } }
    else { g.strokeStyle = "rgba(200,220,255,0.55)"; g.lineWidth = 1; g.beginPath(); for (let i = 0; i < 80; i++) { const x = (R() * LW * 1.3 + now * 60) % (LW * 1.3) - 40, y = (R() * H + now * 420 * (0.8 + R() * 0.4)) % H; g.moveTo(x, y); g.lineTo(x - 6, y + 16); } g.stroke(); }
    g.restore();
  };

  // ---------------------------------------------------------------- the writing on stage
  const drawWriting = () => {
    const w = W; if (!w) return;
    const { GX, GY, GS } = L, base = GS * 0.045;
    if (!w.done) grid(GX, GY, GS);
    // the hint: the next stroke as gold dots, where the strokes so far put the character (else in the square)
    if (w.hint && !w.done) {
      const st = core.DATA[w.c]?.s[w.hint.idx];
      if (st) {
        let map = (p) => [GX - GS / 2 + (p[0] * GS) / 109, GY - GS / 2 + (p[1] * GS) / 109];
        if (w.strokes.length >= 2) { const r = JUDGE.check(core.ref(w.c), w.strokes, false); if (r.ok && r.inv) map = (p) => { const q = r.inv(p); return [q[0] * K(), q[1] * K()]; }; }
        const P = KM.resample(st, 16).map(map), a = 0.75 + Math.sin((now - w.hint.at) * 5) * 0.2;
        g.save(); g.globalAlpha = a; g.fillStyle = "#e8a92a"; g.shadowColor = "rgba(255,210,120,0.9)"; g.shadowBlur = blur(5);
        P.forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 3.2, 0, 6.2832); g.fill(); });
        g.fillStyle = "#c0281e"; g.beginPath(); g.arc(P[0][0], P[0][1], 6.5, 0, 6.2832); g.fill(); g.restore();
      }
    }
    if (w.done && w.morph) {
      // the strokes slide into the model character where they were written, hold, then fade
      const k = now - w.doneAt, u = ease(k / 0.28), fade = Math.max(0, 1 - Math.max(0, k - 0.6) * 2.5);
      glow(GX, GY, 150, "255,214,130", Math.max(0, 0.5 - k * 0.6));
      w.morph.to.forEach((to, i) => { const from = w.morph.from[i] ?? to; inkStroke(to.map((p, j) => [lerp(from[j][0], p[0], u), lerp(from[j][1], p[1], u)]).flat(), base, core.INK, fade); });
    } else for (const s of w.strokes) inkStroke(flatToStage(s), base, core.INK, w.done ? Math.max(0, 1 - (now - w.doneAt) * 2.2) : 1);
    if (core.pen && core.pen.length >= 2 && !w.done) inkStroke(flatToStage(core.pen), base);
    if (w.fail && now - w.fail.at < 0.7) inkStroke(w.fail.s, base, "#c0281e", 0.85 * (1 - (now - w.fail.at) / 0.7));
    if (w.toast && now - w.toast.at < 1.4) txt(w.toast.text, GX, GY - GS / 2 - 14, `italic 19px ${EN}`, "#b0281e", "center", Math.min(1, (1.4 - (now - w.toast.at)) * 3));
  };
  const incenseFrac = () => (W && !W.done ? 1 - (now - W.t0) / W.incense : 0);

  // ---------------------------------------------------------------- painting a frame
  const paint = (ctx) => {
    if (lastT != null && !core.menu && core.phase !== "paused") now += Math.max(0, Math.min(0.05, core.t - lastT));
    lastT = core.t;
    g = ctx; L = lay();
    g.save(); g.scale(1 / K(), 1 / K());
    g.fillStyle = "#140a08"; g.fillRect(0, 0, LW, L.H);
    if (core.phase === "result") { screen(scene?.name ?? "river"); dark(0.3); curtains(0); frame(); ledge("", false); g.restore(); return; }
    if (core.phase === "title" || !B) { drawTitle(); g.restore(); return; }
    drawStage();
    g.restore();
  };
  const drawTitle = () => {
    screen(sceneOf("river")); curtains(0); frame();
    plaque(`${ACT} · 皮影戏`);
    const y0 = Math.max(64, (L.BARL - 520) / 2 + 30), x = 34, w = LW - 68;
    paperBox(x, y0, w, 470);
    txt("汉字道士", LW / 2, y0 + 40, `34px ${KAI}`, "#8a1f18");
    txt(`Shadow theatre · ${String(view.title || "")}`, LW / 2, y0 + 76, fit(`Shadow theatre · ${view.title || ""}`, `italic {s}px ${EN}`, 19, w - 30), "#3a2414");
    const rules = [["A puppet sings a line with a gap:", "write the missing character."], ["Something blocks the way: tap the", "character that helps, then 召."], ["Write it from its word.", "Stroke order counts."], ["A wrong stroke puts out a lamp", "flame. Three, and the curtain falls."]];
    rules.forEach(([a, b], i) => { const y = y0 + 120 + i * 66; g.fillStyle = "#b8281f"; g.beginPath(); g.arc(x + 34, y + 10, 13, 0, 6.2832); g.fill(); txt(String(i + 1), x + 34, y + 11, `600 15px ${EN}`, "#ffe9a8"); txt(a, x + 58, y, `17px ${EN}`, "#2a1a10", "left"); txt(b, x + 58, y + 22, `17px ${EN}`, "#2a1a10", "left"); });
    txt("Misses come back as the river demon's seals.", LW / 2, y0 + 392, `italic 15px ${EN}`, "#6b4a30");
    const enc = [core.ENC.name, view.reason].filter(Boolean).join(" · ");
    if (enc) txt(enc, LW / 2, y0 + 414, fit(enc, `italic {s}px ${EN}`, 14, w - 30, 10), "#8a6a50");
    const by = y0 + 488;
    if (!core.ready) txt(core.loadErr ? "Couldn't load the theatre" : "Loading…", LW / 2, by + 27, `italic 20px ${EN}`, "#f3d27a");
    else {
      g.save(); g.fillStyle = "#b8281f"; g.shadowColor = "#ffd27a"; g.shadowBlur = blur(10 + Math.sin(now * 3) * 5); g.fillRect(LW / 2 - 130, by, 260, 54); g.restore();
      g.strokeStyle = "#e8b94f"; g.lineWidth = 1; g.strokeRect(LW / 2 - 125.5, by + 4.5, 251, 45);
      txt("Tap to raise the curtain", LW / 2, by + 28, `600 20px ${EN}`, "#ffe9a8");
    }
    ledge(PLACE.river[1], false);
  };
  const drawStage = () => {
    const t = now - B.at, step = B.step, kind = B.kind;
    // the screen, crossfading from the last one; the weather; the lamp's dimming
    const sw = step === "swap" && scene.from ? ease(t / STEP.swap) : 1;
    if (sw < 1) screen(scene.from, 1);
    if (B.ice) { screen(scene.name, sw); if (step === "effect") screen("river-ice", ease((t - 0.2) / 0.9)); }
    else screen(scene.name, sw);
    if (step === "swap") dark(0.5 * Math.sin(Math.PI * clamp01(t / STEP.swap)));
    if (kind === "seal" || kind === "gone") { g.save(); g.globalCompositeOperation = "multiply"; g.fillStyle = "rgba(120,150,190,0.35)"; g.fillRect(0, 0, LW, L.BARL + 4); g.restore(); }
    const T = kind === "ob" ? B.T : null, onObstacle = T && ["pick", "write", "summon", "enter", "effect"].includes(step);
    if (onObstacle && B.tag === "dark") dark(step === "effect" ? 0.45 * (1 - ease(t / 1.2)) : 0.45);
    if (onObstacle && T.fx) weather(T.fx, step === "effect" ? 1 - ease((t - 0.2) / 0.8) : 1);
    dark(DIM[Math.max(0, lamp)] + (flick > 0 && now - flick < 0.6 ? Math.sin((now - flick) * 40) * 0.12 : 0));
    if (step === "effect") effectBack(t);
    // the people, the props and the traveller, back to front
    for (const m of cast) place(m);
    const items = [];
    for (const m of cast) items.push({ feet: m.feet, draw: () => drawMember(m) });
    const tv = travPos(t);
    if (tv) items.push({ feet: tv.feet + 0.5, draw: () => { if (tv.carry) drawCarrier(tv); traveller(tv.x, tv.feet - (tv.lift ?? 0) - (tv.carry ? thingH(B.c) * 0.42 : 0), tv); if (tv.fast) streaks(tv); } });
    // the demon rises out of the river behind the traveller
    if (kind === "seal" || kind === "gone") items.push({ feet: -1, draw: drawDemon });
    items.sort((a, b) => a.feet - b.feet).forEach((it) => it.draw());
    drawSeals();
    cast = cast.filter((m) => !m.out || now - m.out < 0.6);
    if (kind === "ob" && (step === "summon" || step === "effect")) drawSummoned(step === "summon" ? t : STEP.summon + t);
    if (step === "effect") effectFront(t);
    drawFx();
    if (kind === "seal" && W && !W.done) { g.save(); g.fillStyle = "rgba(246,230,180,0.84)"; g.shadowColor = "rgba(0,0,0,0.35)"; g.shadowBlur = blur(10); g.fillRect(L.GX - L.GS / 2 - 12, L.GY - L.GS / 2 - 12, L.GS + 24, L.GS + 24); g.restore(); }
    if (step === "write" || (W?.done && now - W.doneAt < 1.1)) drawWriting();
    if (kind === "call" || kind === "fall") drawEnding();
    else if (step === "curtain") curtains(t / STEP.curtain);
    frame();
    drawPaper(t);
    ledge(ledgeText(), writing());
  };
  const travPos = (t) => {
    const home = homeX(), feet = floorY();
    const step = B.step;
    if (step === "leave") return { x: lerp(trav.from ?? home, LW + 70, ease(t / STEP.leave)), feet, walking: true };
    if (step === "swap") return null;
    if (step === "enter") return { x: lerp(-70, home, ease(t / STEP.enter)), feet, walking: true };
    if (step === "curtain") return null;
    if (step === "effect") { const e = effTrav(t, home); return { ...e, feet, carry: B.carry, walking: !e.still && t > 0.6 }; }
    if (B.kind === "call") return { x: home + 30, feet, pose: "joy" };
    if (!trav.on && step !== "pick" && step !== "write" && step !== "summon" && step !== "after" && step !== "rise" && step !== "break" && step !== "gone" && step !== "fall") return null;
    return { x: home, feet, pose: step === "after" && B.kind !== "line" ? "joy" : "walk" };
  };
  const drawMember = (m) => {
    const k = m.out ? ease((now - m.out) / 0.5) : 0, kin = ease((now - m.in) / 0.5), side = m.x > LW / 2 ? 1 : -1;
    const o = B?.step === "effect" && !m.out ? castFx(m, now - B.at) : {};
    const x = m.x + (1 - kin) * side * 180 + k * side * 180 + (o.dx ?? 0), alpha = Math.min(kin, 1 - k) * (o.alpha ?? 1);
    if (alpha <= 0) return;
    const bob = m.role === "singer" && B?.kind === "line" ? Math.sin(now * 1.7) * 1.5 : 0;
    if (o.glow) glow(x, m.feet - 60, 90, "255,220,140", 0.6 * o.glow);
    puppet(m.key, x, m.feet + (o.dy ?? 0), { pose: o.pose ?? m.pose, alpha, rot: o.rot, sy: o.sy, flip: o.flip, faceLeft: m.kind === "npc", bob, k: m.k });
    if (m.name === "guard" && (o.pose ?? m.pose) === "asleep") { g.save(); g.shadowColor = "rgba(20,10,4,0.9)"; g.shadowBlur = blur(4); txt("z", x + 20, m.feet - 168 - Math.sin(now * 2) * 3, `italic 600 20px ${EN}`, "#fff4d0", "center", alpha); txt("z", x + 34, m.feet - 184 - Math.sin(now * 2 + 1) * 3, `italic 600 26px ${EN}`, "#fff4d0", "center", alpha); g.restore(); }
    if (m.role === "who" && B?.T?.effect === "wake" && B.step === "effect" && now - B.at > 0.35 && now - B.at < 1.2) txt("!", x + 30, m.feet - 186, `600 26px ${EN}`, "#b0302a");
  };
  const drawCarrier = (tv) => {
    const hh = thingH(B.c);
    puppet(`thing:${B.c}`, tv.x + 6, tv.feet - (tv.lift ?? 0) + 12 + Math.sin(now * 3) * 2, { height: hh, rot: B.T.effect === "climb" ? -0.25 : -0.06 });
  };
  const streaks = (tv) => { g.save(); g.strokeStyle = "rgba(255,220,140,0.7)"; g.lineWidth = 2; for (let i = 0; i < 5; i++) { const y = tv.feet - 20 - i * 22; g.beginPath(); g.moveTo(tv.x - 40 - i * 6, y); g.lineTo(tv.x - 100 - i * 10, y); g.stroke(); } g.restore(); };
  // the summoned on stage: a thing as its puppet (or a golden talisman), an action or a quality as its character
  const drawSummoned = (k) => {
    const c = B.c, [sx, feet] = sumPos(), appear = ease((k - 0.45) / 0.6);
    if (appear <= 0) return;
    const e = B.T.effect, te = k - STEP.summon;
    if (B.info.role === "thing" && has(`thing:${c}`)) {
      if (B.carry && te > 0) return;
      // after the summons it goes to whom or what it helps, and fades into it
      const tgt = castOf("who") ?? castOf("prop"), mv = tgt && !["light", "warm", "cross"].includes(e) ? ease((te - 0.1) / 0.7) : 0;
      const fade = te > 0 ? 1 - ease((te - (e === "light" ? 1.8 : 0.9)) / 0.5) : 1;
      const x = lerp(sx, tgt ? tgt.x - 30 : sx, mv);
      if (k < 1.4) glow(x, feet - 60, 130 * appear, "255,214,130", 0.55 * (1 - ease((k - 0.9) / 0.6)));
      if (e === "light" && te > 0) glow(x, feet - 70, 280 * ease(te / 1.2), "255,200,110", 0.6 * fade);
      puppet(`thing:${c}`, x, feet, { height: thingH(c), k: (0.5 + 0.5 * appear) * (1 - mv * 0.4), alpha: appear * fade, glow: 1 - ease((k - 1.0) / 0.6) });
    } else if (B.info.role === "thing") {
      const fade = te > 0 ? 1 - ease((te - 0.9) / 0.5) : 1;
      if (e === "light" && te > 0) glow(sx, feet - 140, 280 * ease(te / 1.2), "255,200,110", 0.6 * fade);
      talisman(c, sx, feet - 140, appear * fade, 0.7 + 0.3 * appear);
    } else {
      const fade = te > 0 ? 1 - ease((te - 0.7) / 0.6) : 1, y = Math.min(L.GY, floorY() - 170);
      glow(LW / 2, y, 170 * appear, "255,214,130", 0.6 * fade);
      if (e === "light" && te > 0) glow(LW / 2, y + 60, 300 * ease(te / 1.2), "255,200,110", 0.6);
      g.save(); g.shadowColor = "#ffd27a"; g.shadowBlur = blur(26); txt(c, LW / 2, y, `${Math.round(110 + 10 * appear)}px ${KAI}`, B.c === "冷" ? "#25476a" : "#3a1a0a", "center", appear * fade); g.restore();
    }
  };
  // what the effect shows behind the people (a bridge of light, the causeway, the way) and in front (coins, a letter)
  const effectBack = (t) => {
    const e = B.T.effect, f = floorY(), u = (t0, d) => ease((t - t0) / d);
    if (e === "cross" && !B.carry && !B.ice) {
      if (scene.name === "marsh" && has("prop:causeway")) { const [cx, cy] = spotFor("causeway", "prop"); puppet("prop:causeway", cx, cy + 30 * (1 - u(0.2, 0.6)), { alpha: u(0.2, 0.6) }); }
      else { const a = u(0.2, 0.6) * (1 - u(2.2, 0.5)); g.save(); g.globalAlpha = a; g.strokeStyle = "rgba(255,226,140,0.85)"; g.lineWidth = 7; g.shadowColor = "#ffd27a"; g.shadowBlur = blur(14); g.beginPath(); g.moveTo(homeX() - 10, f + 2); g.quadraticCurveTo(LW / 2 + 20, f - 46, LW + 20, f + 2); g.stroke(); g.restore(); }
    }
    if (e === "way") {
      // the way shows: a trail of light from his feet off to the right
      g.save(); g.fillStyle = "#ffe08a"; g.shadowColor = "#ffb347"; g.shadowBlur = blur(8);
      for (let i = 0; i < 11; i++) { const a = clamp01((t - 0.2 - i * 0.06) / 0.3); if (a <= 0) continue; g.globalAlpha = a; g.beginPath(); g.arc(homeX() + 44 + i * 30, f - 14 - Math.sin(i * 0.7) * 5, 4.5, 0, 6.2832); g.fill(); }
      g.restore();
    }
    if (e === "open") { const [gx, gy] = screenBox(scene.name).spot("gate") ?? [300, f]; glow(gx, gy - 80, 160, "255,220,140", 0.7 * u(0.2, 0.5) * (1 - u(2.0, 0.6))); }
    if (e === "warm") glow(homeX(), f - 70, 150, "255,170,90", 0.6 * u(0.2, 0.5) * (1 - u(1.6, 0.8)));
  };
  const effectFront = (t) => {
    const e = B.T.effect, f = floorY(), u = (t0, d) => ease((t - t0) / d);
    if (e === "pay" && t > 0.15 && t < 1.0) { const tgt = castOf("who"), k = u(0.15, 0.7); for (let i = 0; i < 4; i++) { const kk = clamp01(k - i * 0.08), x = lerp(homeX() + 20, tgt ? tgt.x - 10 : 290, kk), y = lerp(f - 70, f - 110, kk) - Math.sin(kk * Math.PI) * 50; g.save(); g.fillStyle = "#f2c447"; g.strokeStyle = "#7a5410"; g.lineWidth = 1; g.beginPath(); g.arc(x, y, 6, 0, 6.2832); g.fill(); g.stroke(); g.fillStyle = "#7a5410"; g.fillRect(x - 2, y - 2, 4, 4); g.restore(); } }
    if (e === "send" && t > 0.4) { const k = u(0.4, 1.4), x = lerp(250, LW + 30, k), y = lerp(f - 120, 120, k); g.save(); g.translate(x, y); g.rotate(-0.3 + Math.sin(now * 6) * 0.15); g.fillStyle = "#f6ead0"; g.strokeStyle = "#8a1f18"; g.lineWidth = 1.2; g.fillRect(-14, -9, 28, 18); g.strokeRect(-14, -9, 28, 18); g.beginPath(); g.moveTo(-14, -9); g.lineTo(0, 2); g.lineTo(14, -9); g.stroke(); g.restore(); }
    if (e === "douse" && t > 0.2 && t < 1.6) for (let i = 0; i < 8; i++) glow(200 + Math.sin(i * 2.1) * 70, f - 40 - (t - 0.2) * 90 - i * 10, 28, "255,255,255", 0.35 * (1 - (t - 0.2) / 1.4));
    if (["help", "lift", "wake"].includes(e) && t > 0.6 && t < 0.7) { const w = castOf("who"); if (w) burst(w.x, w.feet - 110, ["#ffd27a", "#ff8f80", "#fff4d0"], 16, 50); }
  };
  // the river demon, made of the misses: it rises with its seals, each one written breaks
  const drawDemon = () => {
    const d = demon; if (!d) return;
    const rise = B.kind === "seal" && B.step === "rise" ? ease((now - B.at) / 1.4) : 1, gone = d.gone ? ease((now - d.gone) / 1.6) : 0;
    if (B.kind === "call" || (B.plan.includes("rise") && B.plan.indexOf(B.step) < B.plan.indexOf("rise"))) return;
    const feet = L.BARL + 52 + (1 - rise) * 520 + gone * 120, shake = W?.fail && now - W.fail.at < 0.4 ? Math.sin(now * 60) * 3 : 0;
    if (!puppet("npc:demon", LW / 2 + 6 + shake, feet, { alpha: 1 - gone, k: 1 - gone * 0.3 })) {
      g.save(); g.shadowColor = "#3a0606"; g.shadowBlur = blur(30); txt("妖", LW / 2, feet - 260, `220px ${KAI}`, "#5a1010", "center", 0.85 * (1 - gone)); g.restore();
    }
  };
  // its seals, in front of everyone: one row, or two smaller ones; a long list shows the ones still to write
  const drawSeals = () => {
    const d = demon;
    if (!d || d.gone || B.kind !== "seal" || B.step === "rise" || (B.plan.includes("rise") && B.plan.indexOf(B.step) < B.plan.indexOf("rise"))) return;
    const list = d.seals.filter((s, i) => s.state !== "done" || i >= d.at - 3).slice(0, 8);
    const two = list.length > 4, k = two ? 0.72 : 1, per = two ? Math.ceil(list.length / 2) : list.length, gap = two ? 64 : 92;
    list.forEach((s, i) => {
      const row = two ? Math.floor(i / per) : 0, col = i - row * per, n = two ? (row ? list.length - per : per) : list.length;
      const x = LW / 2 - ((n - 1) * gap) / 2 + col * gap, y = L.BARL - (two ? 160 - row * 70 : 134) + (col % 2 ? 10 : 0);
      seal(x, y, wordGloss(s.word) || gloss(s.c), s.word?.p || py0(s.c), (col - (n - 1) / 2) * 0.05, s.state, now, k);
    });
    const left = d.seals.filter((s) => s.state !== "done").length - list.filter((s) => s.state !== "done").length;
    if (left > 0) txt(`+${left}`, LW - 40, L.BARL - 200, `600 18px ${EN}`, "#f3d27a");
  };
  // the paper over the stage: the line, the word slip, the diamonds, banners and the coach
  const drawPaper = (t) => {
    const step = B.step, kind = B.kind;
    plaque(kind === "seal" || kind === "gone" ? `${ACT} · 河妖` : kind === "call" ? `${ACT} · 完` : kind === "fall" ? `${ACT} · 灯灭` : `${ACT} · ${Math.min(core.prompts.total, act.done + (W && !W.done ? 1 : 0)) || 1}/${core.prompts.total}`, lamp);
    if (kind === "call" || kind === "fall") return;
    if (step === "enter" && scene && t < 1.4 && (B.plan[0] === "swap" || B.plan[1] === "swap" || B.plan[0] === "curtain")) {
      const p = PLACE[scene.name]; if (p) kaiLine([{ t: p[0], font: `30px ${KAI}`, color: "#3a1a0a" }, { t: `  ${p[1]}`, font: `italic 20px ${EN}`, color: "#3a2414" }], L.stripY + 20, Math.sin(Math.PI * clamp01(t / 1.4)));
    }
    if (kind === "line" && ["write", "after"].includes(step)) {
      const line = B.info.line, zh = line.zh, blank = Array.from(zh).indexOf(B.c), singer = castOf("singer");
      const who = `the ${nameOf(singer ? singer.name : "traveller")}`, toward = singer ? singer.x : homeX();
      const bottom = lineStrip(zh, blank, L.stripY, step === "write" ? py0(B.c) : null, toward, who, step === "after" || W?.done);
      if (step === "write" && !W?.done) {
        incense(LW / 2 - 80, bottom + 26, 160, incenseFrac());
        if (!act.seen.line && t < 7 && !W.strokes.length && !W.fail) coach("Write the missing character in the square", Math.max(bottom + 52, L.GY - L.GS / 2 - 26));
      }
      if (step === "after") banner(wrapLines(`“${line.en}”`, LW - 110, `italic 19px ${EN}`), bottom + 36, "#3a2414", ease(t / 0.4));
    }
    if (kind === "ob" && step === "pick") {
      diamonds(B.dia, B.sel, now);
      const y1 = L.diaY + 88;
      if (B.sel) summonButton(y1, now);
      const by = B.sel ? y1 + 58 : y1 - 20;
      if (B.card) meaningCard(by, B.card.c, Math.min(1, (now - B.card.at) * 5));
      else banner([askOf(), B.T.q], by);
      if (!act.seen.pick && !B.sel && !B.card) coach("Tap the character that helps, then 召", by + 92);
    }
    if ((kind === "ob" || kind === "seal" || kind === "plain") && step === "write") {
      slip(W?.word, B.c, W && !W.done ? incenseFrac() : null);
      if (!act.seen.write && t < 6 && W && !W.done && !W.strokes.length && !W.fail) coach(`Write ${B.c} stroke by stroke`, L.slipY + 118);
    }
    if (kind === "ob" && (step === "summon" || step === "effect")) summonBanner(L.slipY + 10, ease((step === "summon" ? t - 0.3 : 1) / 0.4));
    if (kind === "seal" && step === "rise" && t > 0.4) banner(["The river demon is made of", "tonight's misses. Write each", "one again to break its seal."], L.slipY + 6, "#3a2414", ease((t - 0.4) / 0.4));
    if (kind === "gone") banner(["The seals break.", "The river demon dissolves."], L.slipY + 10);
    if (kind === "plain" && step === "after") banner([`${B.c} ${py0(B.c)} · ${gloss(B.c)}`], L.slipY + 10);
    if (step === "write" && W?.done) { if (kind === "line") act.seen.line = 1; else act.seen.write = 1; if (kind === "ob") act.seen.pick = 1; }
  };
  const askOf = () => {
    const ask = B.T.ask || "", who = B.who ? nameOf(B.who) : "";
    return ask.replace("{who}", who || "traveller");
  };
  const ledgeText = () => {
    const step = B.step, kind = B.kind;
    if (kind === "call") return "the curtain call";
    if (kind === "fall") return "the curtain falls";
    if (step === "write" && W) return kind === "line" ? gloss(B.c) : wordGloss(W.word) || gloss(B.c);
    if (kind === "ob" && step === "pick") return B.sel ? `${py0(B.sel)}` : PLACE[scene.name]?.[1] ?? "";
    if (kind === "ob" && (step === "summon" || step === "effect")) return gloss(B.c);
    if (kind === "line" && step === "after") return gloss(B.c);
    return PLACE[scene?.name]?.[1] ?? "";
  };
  // the curtain call (the summoned bow with the traveller, the curtains close) and the fall (the lamp goes out)
  const drawEnding = () => {
    const e = ending, t = now - e.at;
    if (e.won) {
      const list = summoned.filter((c) => has(`thing:${c}`)).slice(-4), f = floorY();
      // the act's things line up beside the traveller and bow
      const x0 = homeX() + 90, step = list.length > 1 ? Math.min(70, (LW - 40 - x0) / (list.length - 1)) : 0;
      list.forEach((c, i) => { const k = ease((t - i * 0.15) / 0.8), x = lerp(LW + 80, x0 + i * step, k); puppet(`thing:${c}`, x, f - (SKY.includes(c) ? 90 : 0), { height: Math.min(64, thingH(c)), alpha: k, rot: t > 1.0 && t < 1.5 ? Math.sin((t - 1.0) * Math.PI / 0.5) * 0.15 : 0 }); });
      glow(LW / 2, f - 80, 220, "255,214,130", 0.4 * ease(t / 0.8));
      // the drapes come down at the sides, then the curtains close
      const cu = pic("curtains"), da = ease(t / 0.6) * (1 - ease((t - 2.2) / 0.4));
      if (cu && da > 0) { g.save(); g.globalAlpha = da; g.drawImage(cu, 0, 0, LW, L.H); g.restore(); }
      curtains(1 - ease((t - 1.5) / 1.2));
      if (t > 2.4) {
        const a = ease((t - 2.4) / 0.4), y = Math.max(120, L.BARL / 2 - 120);
        g.save(); g.globalAlpha = a; paperBox(50, y, LW - 100, 210); g.restore();
        txt("完", LW / 2, y + 60, `64px ${KAI}`, "#a01e16", "center", a);
        txt("The act is over", LW / 2, y + 116, `italic 21px ${EN}`, "#3a2414", "center", a);
        txt(`${e.n} written · ${e.clean} clean`, LW / 2, y + 150, `17px ${EN}`, "#2a1a10", "center", a);
        txt(`${lamp} of 3 lamp flames still lit`, LW / 2, y + 178, `italic 15px ${EN}`, "#6b4a30", "center", a);
      }
    } else {
      dark(0.7 * ease(t / 0.6));
      curtains(1 - ease((t - 0.5) / 0.9));
      if (t > 1.2 && e.died) {
        const a = ease((t - 1.2) / 0.4), y = Math.max(120, L.BARL / 2 - 120);
        g.save(); g.globalAlpha = a; paperBox(50, y, LW - 100, 220, "#6a5a4a"); g.restore();
        txt("The lamp went out", LW / 2, y + 34, `italic 21px ${EN}`, "#3a2414", "center", a);
        txt(e.died, LW / 2, y + 96, `64px ${KAI}`, INK, "center", a);
        txt(py0(e.died), LW / 2, y + 146, `italic 18px ${EN}`, "#8a2a20", "center", a);
        txt(gloss(e.died), LW / 2, y + 170, fit(gloss(e.died), `600 {s}px ${EN}`, 17, LW - 140), "#2a221c", "center", a);
        txt("What's left stays due for the next act.", LW / 2, y + 198, `italic 14px ${EN}`, "#6b4a30", "center", a);
      }
    }
  };

  // ---------------------------------------------------------------- the result
  const resultOf = (R, spec) => ({
    ...spec,
    big: R.died ? "LAMP OUT" : R.log.length ? "完" : spec.big,
    bigColor: R.died ? core.C.danger : spec.bigColor,
    sub: R.died ? "THE LAMP WENT OUT: THE CURTAIN FALLS" : R.log.length ? "THE ACT IS OVER" : spec.sub,
    line: [core.ENC.name ? String(core.ENC.name).toUpperCase() : "", "SHADOW THEATRE"].filter(Boolean).join(" · "),
    hero: false,
  });

  // ---------------------------------------------------------------- test hooks (the 540-wide space)
  core.hd.theatre = () => {
    const Ly = lay(), k = 540 / LW;
    return {
      beat: B?.kind ?? null, step: B?.step ?? null, c: B?.c ?? null, tag: B?.tag ?? null, effect: B?.T?.effect ?? null, scene: scene?.name ?? null, who: B?.who ?? null,
      cast: cast.filter((m) => !m.out).map((m) => m.key), lamp, writing: writing(), done: !!W?.done, songLeft: Math.max(0, (B?.songUntil ?? 0) - now),
      strokes: W?.strokes.length ?? 0, of: W ? core.DATA[W.c]?.s.length ?? 0 : 0, wrongStrokes: B?.wrongStrokes ?? 0, wrongPicks: B?.wrongPicks ?? 0, hinted: !!B?.hinted, hint: !!W?.hint,
      model: W ? core.modelStrokes(W.c, Ly.GX * k, Ly.GY * k, Ly.GS * 0.8 * k, 24) : null,
      diamonds: B?.dia ? B.dia.map((d, i) => ({ c: d.c, ok: d.c === B.c, out: d.out, at: core.hd.button(`dia-${i}`) })) : null,
      summon: core.hd.button("summon"), card: B?.card?.c ?? null, sel: B?.sel ?? null,
      seals: demon ? demon.seals.map((s) => `${s.c}:${s.state}`) : null, missed: missed.map((q) => q.c), served: act.done, total: core.prompts.total, retry: !!B?.q?.retry,
      ending: ending ? { won: ending.won, died: ending.died ?? null } : null, summoned: summoned.slice(), line: B?.info?.line?.zh ?? null,
    };
  };
};
