// Hanzi Daoshi, pixel edition: demons gather in the scene at different depths (flyers hover, walkers stand
// and breathe), each with a label: the word it brings, one character left blank, and a timer. Your sage
// stands at the bottom; write a character anywhere on the scene and he strikes the demon it belongs to. A
// demon whose time runs out attacks him. The stroke checker, tone reader and sound are inlined at build time.
__RECOG__
__JUDGE__
__BRUSH__
__TONE__
__AUDIO__
__READ__
__CHIP__
__META__

// Each face of a stage can have its own game (pixel/src/games/<name>.js, built on pixel/src/core.js): a file
// registers it as GAMES[<face>]. The boss, the Tower and every face without one play the demon fight below.
const GAMES = {};
__CORE__
__GAMES__

const { view } = etude;
const ownGame = view.kind !== "boss" && view.kind !== "tower" ? GAMES[view.mode] : null;
if (ownGame) ownGame(); else game();

function game() {
  // Everything is drawn 270 pixels wide and scaled up with hard edges. The height is 480 (a 9:16 screen), or as
  // much as the screen has room for in focus mode (up to 640): the world stands on the ground and the sky goes
  // higher. DY is how much higher than 480 it is.
  const NW = 270, S = 2; // S: test hooks and taps use a space twice as big
  const TOP = 23; // the scene runs between the top bar and the bottom bar
  let NH = 480, BAR = 448, DY = 0;
  const FONT = "Pixel12";
  const px = (size = 12) => `${size}px ${FONT}, ui-monospace, monospace`;
  const C = {
    ink: "#1b1714", paper: "#efe2c2", paperDark: "#d8c39a", red: "#c33a2c", gold: "#f3c45a", white: "#fff4dc",
    dim: "#8a7f9e", night: "#151032", panel: "#221a3d", panelEdge: "#5b4a8c", ok: "#7ee08a", danger: "#ff5a4e",
  };
  const MODE = ["tones", "read", "listen"].includes(view.mode) ? view.mode : "write";
  const WRITES = MODE === "write" || MODE === "listen"; // modes where you write the character
  const ENC = view.encounter || {};
  const prefs = etude.prefs ?? {}; // what this card type saved: the chosen sage, sound on or off
  // Debug recording (the `debug` card preference: `etude type prefs hanzi-pixel debug=true`): everything the
  // run does, sent with the answer as `debug` so it lands in the collection's attempts.
  const T0 = performance.now();
  const REC = prefs.debug ? { v: 1, started: new Date().toISOString(), env: {}, events: [], errors: [], perf: [], dropped: 0 } : null;
  const trace = (type, data) => {
    if (!REC) return;
    if (REC.events.length >= 12000) { REC.dropped++; return; }
    REC.events.push(data === undefined ? [Math.round(performance.now() - T0), type] : [Math.round(performance.now() - T0), type, data]);
  };
  const thin = (s, n = 12) => { const pts = []; for (let i = 0; i + 1 < s.length; i += 2) pts.push([s[i], s[i + 1]]); if (pts.length <= n || n < 2) return pts.slice(0, Math.max(1, n === 1 ? 1 : pts.length)).map(([x, y]) => [Math.round(x), Math.round(y)]); return Array.from({ length: n }, (_, k) => pts[Math.round((k * (pts.length - 1)) / (n - 1))]).map(([x, y]) => [Math.round(x), Math.round(y)]); };
  if (REC) {
    window.addEventListener("error", (e) => { REC.errors.push({ t: Math.round(performance.now() - T0), msg: String(e.message), at: `${e.filename ?? ""}:${e.lineno ?? ""}:${e.colno ?? ""}`, stack: String(e.error?.stack ?? "").slice(0, 800) }); });
    window.addEventListener("unhandledrejection", (e) => { REC.errors.push({ t: Math.round(performance.now() - T0), msg: `unhandled rejection: ${String(e.reason?.message ?? e.reason)}`, stack: String(e.reason?.stack ?? "").slice(0, 800) }); });
    const ce = console.error.bind(console);
    console.error = (...a) => { REC.errors.push({ t: Math.round(performance.now() - T0), msg: `console.error: ${a.map(String).join(" ").slice(0, 400)}` }); ce(...a); };
  }
  // A live snapshot while recording, so a run left in the middle (often the one with the bug) isn't lost:
  // the latest events and recent errors, kept as the `debugLive` card preference (about 2 KB, since all of a
  // type's preferences share 4 KB). Written every 4 seconds, at once on an error, and when the card is left.
  let liveAt = 0, liveErrors = 0;
  const liveSnap = (force = false) => {
    if (!REC || !etude.setPref) return;
    const now = performance.now();
    if (!force && now - liveAt < 4000 && REC.errors.length === liveErrors) return;
    liveAt = now; liveErrors = REC.errors.length;
    const snap = { at: new Date().toISOString(), item: view.title, mode: MODE, kind: KIND, world: WORLD_ID, hero, errors: REC.errors.slice(-4).map((e) => ({ ...e, msg: String(e.msg ?? "").slice(0, 160), stack: (e.stack || "").slice(0, 200) })), events: [] };
    const fitsPrefs = () => new TextEncoder().encode(JSON.stringify({ ...etude.prefs, debugLive: snap })).length <= 4096;
    while (snap.errors.length && !fitsPrefs()) snap.errors.shift();
    if (!fitsPrefs()) return;
    for (let i = REC.events.length - 1; i >= 0; i--) {
      snap.events.unshift(REC.events[i]);
      if (new TextEncoder().encode(JSON.stringify(snap)).length > 2000 || !fitsPrefs()) { snap.events.shift(); break; }
    }
    while (snap.errors.length > 1 && new TextEncoder().encode(JSON.stringify(snap)).length > 2000) snap.errors.shift();
    try { etude.setPref("debugLive", snap); } catch {}
  };
  if (REC) {
    document.addEventListener("visibilitychange", () => { if (document.hidden) liveSnap(true); });
    window.addEventListener("pagehide", () => liveSnap(true));
  }
  const KIND = view.kind === "boss" || view.kind === "tower" ? view.kind : "stage"; // a stage, the region's boss, or the endless Tower
  const SPEED = Number(view.speed) || 1;
  const HINTS = view.hints !== false;
  const GHOST_AFTER = ENC.ghostAfter ?? 2;
  // How many demons wait at once, and how long each waits before it attacks, by encounter.
  // (Raised after the first recorded runs: a beginner needed 5 to 8 s per character on the trail.)
  const TUNE = { trail: [2, 20], road: [3, 15], night: [3, 12], storm: [4, 10] }[ENC.id] ?? [3, 15];
  // Listening needs room to hear: one demon at a time on the easier roads, two on the harder ones, and the next
  // only arrives once the last word has been heard (recorded runs: three words in four seconds was unplayable).
  const MAX_ON = MODE === "listen" ? (ENC.id === "night" || ENC.id === "storm" ? 2 : 1) : TUNE[0], WAIT = TUNE[1] / SPEED;
  const HEAR_GAP = 3; // seconds after a word ends before the next demon may come (listen mode)
  // You write anywhere on the scene; hints and the model character use this square in its middle.
  const SLATE = { x: 135, y: 236, size: 150 };
  // The bottom bar: clear, the marked demon's meaning, the hint button (read mode: its three readings).
  const CLEAR = { x: 4, y: BAR + 4, w: 48, h: 25 }, HINT = { x: NW - 40, y: BAR + 4, w: 36, h: 25 };
  const MEANING = { x: 56, y: BAR + 4, w: NW - 100, h: 25 };
  // Your sage stands at the bottom centre, feet just above the bar.
  const HERO = { x: NW / 2, y: BAR - 6 };
  // Read mode: the marked demon's three readings, as buttons in the bottom bar.
  const OPTS = [52, 120, 188].map((x) => ({ x, y: BAR + 16, w: 64, h: 25 }));
  // A new height: the bars, the sage and the slate move with it, and so does everything standing in the world.
  const layout = (h) => {
    const shift = h - 480 - DY;
    NH = h; BAR = NH - 32; DY = NH - 480;
    CLEAR.y = HINT.y = MEANING.y = BAR + 4; HERO.y = BAR - 6; SLATE.y = Math.round((TOP + BAR) / 2);
    for (const o of OPTS) o.y = BAR + 16;
    for (const e of enemies) { e.y += shift; e.ty += shift; for (const p of e.parts) if (p.labelBox) p.labelBox.y += shift; }
    low.height = NH;
  };
  // Where demons wait, [x, y (feet, or centre for flyers), scale]: set by the world (sprites.json).
  let SLOTS = { fly: [[50, 90, 0.85], [220, 90, 0.85], [100, 150, 1], [170, 150, 1]], walk: [[70, 260, 0.7], [200, 260, 0.7], [45, 330, 0.9], [225, 330, 0.9]] };

  const stage = etude.$(".hd-stage"), canvas = etude.$(".hd-canvas"), ctx = canvas.getContext("2d");
  const low = document.createElement("canvas"); low.width = NW; low.height = NH;
  const g = low.getContext("2d");
  const sfx = makeAudio((n) => etude.asset(n), (n) => (etude.assets || []).includes(n));
  sfx.on = typeof prefs.sound === "boolean" ? prefs.sound : view.sound !== false;
  const chip = makeChip(sfx);
  // the pieces of the voice that hold this run's words, fetched and decoded while the title shows
  sfx.preload?.(null, [...(view.words || []), ...(view.review || [])].map((w) => w.a).filter(Boolean));
  etude.$(".hd-hint").innerHTML = {
    write: "Demons gather, each with a word missing one character. Write a missing character anywhere on the scene, in stroke order: your sage strikes the demon it belongs to. The marked demon is the most urgent; hints are for it. <kbd>H</kbd> or <b>?</b> shows its character, <kbd>⌫</kbd> undoes a stroke, <kbd>Del</kbd> or CLEAR clears it.",
    tones: "Draw the tones of the marked demon's word, one syllable at a time: flat, up, down and up, down, or a tap for the neutral tone. <kbd>Space</kbd> plays the word again.",
    read: "Each demon brings a word with one character marked. Pick the marked demon's reading from the three buttons at the bottom (tap, or <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd>). <kbd>H</kbd> or <b>?</b> shows the answer.",
    listen: "Each demon calls out its word as it lands. Write the marked character of any demon anywhere on the scene: your sage strikes the one it belongs to. Tap a demon (or press <kbd>Space</kbd> for the marked one) to hear its word again.",
  }[MODE];

  // ---------------------------------------------------------------- assets
  let ready = false, loadErr = null, fontReady = false;
  const glyphs = new Map(); // crisp text, cached per string, size and colour (see text())
  const img = {};
  let SPR = {}, DATA = {}, WORLD = null, WORLD_ID = null, HEROES = {};
  // Your sage: chosen in the settings menu (the gear) and kept as a card preference, so every card of the
  // deck (and every device the collection syncs to) has it. Older Etude versions keep it for this card only.
  let hero = prefs.hero || view.hero || "2-ribbon-sage";
  const pickHero = (id) => { hero = id; etude.setPref?.("hero", id); hdTrack("hero.pick", { hero: id }); };
  const KINDS = { fly: [], walk: [], elite: [], rare: [] };
  // Each round is set in one world. They take turns (the turn is how often this card was played, when
  // Etude says so, or random), starting from a different one per stage; a world can be kept to some
  // levels (`levels` in sprites.json), and the item's `world` field can pin one. Boss fights have their
  // own world (`boss`), which stages never use.
  const pickWorld = (all) => {
    const ids = Object.keys(all);
    if (view.world && view.world !== "cycle" && all[view.world]) return view.world;
    const arenas = ids.filter((id) => all[id].boss);
    const fits = (id) => !all[id].levels || all[id].levels.includes(Number(view.level));
    if (KIND === "boss" && arenas.length) return arenas.find(fits) ?? arenas[0];
    const normal = ids.filter((id) => !all[id].boss);
    // (sprites.json lists only the worlds drawn for this layout)
    const open = normal.filter(fits);
    const pool = open.length ? open : normal;
    let h = 0;
    for (const ch of String(view.chars || "")) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    return pool[(h + (Number(view.turn) || 0)) % pool.length];
  };
  const load = async () => {
    if (typeof etude.asset !== "function") throw new Error("This version of Etude can't load card type assets; update Etude.");
    // Every asset is read with fetch(). In Etude's phone apps and web edition there is no server: the card frame
    // answers fetch() for its type's assets, but an image or font given the asset URL itself finds nothing there.
    const bytes = (file) => fetch(etude.asset(file)).then((r) => { if (!r.ok) throw new Error(`couldn't load ${file} (${r.status})`); return r; });
    const pic = (n, file) => bytes(file).then((r) => r.blob()).then((b) => new Promise((ok, bad) => { const i = new Image(); i.onload = () => { img[n] = i; ok(); }; i.onerror = () => bad(new Error(`couldn't load ${file}`)); i.src = URL.createObjectURL(b); }));
    const font = (family, file) => bytes(file).then((r) => r.arrayBuffer()).then((buf) => new FontFace(family, buf).load()).then((f) => { document.fonts.add(f); return f; });
    await Promise.all([
      // This round's world, and only its pictures.
      fetch(etude.asset("sprites.json")).then((r) => r.json()).then((d) => {
        WORLD_ID = pickWorld(d.worlds);
        WORLD = d.worlds[WORLD_ID];
        SPR = { ...WORLD.enemies };
        // The boss walks into whichever world this is.
        if (KIND === "boss" && d.bosses?.bear) { SPR.bear = d.bosses.bear; }
        if (WORLD.slots) SLOTS = WORLD.slots;
        for (const [name, e] of Object.entries(SPR)) if (name !== "bear") (e.rare ? KINDS.rare : e.labels > 1 ? KINDS.elite : e.fly ? KINDS.fly : KINDS.walk).push(name);
        HEROES = d.heroes || {};
        if (!HEROES[hero]) hero = Object.keys(HEROES)[0] ?? null;
        return Promise.all([pic("bg", WORLD.bg), ...Object.entries(SPR).map(([name, e]) => pic(name, e.file)), ...Object.entries(HEROES).map(([id, h]) => pic(`hero:${id}`, h.file))]);
      }),
      fetch(etude.asset("hanzi.json")).then((r) => r.json()).then((d) => { for (const h of d) DATA[h.c] = h; }),
      font(FONT, "pixel12.ttf").then(() => { fontReady = true; glyphs.clear(); }).catch(() => {}),
      (etude.assets || []).includes("kai.woff2") ? font("HD Kai", "kai.woff2").catch(() => {}) : null,
    ]);
    ready = true;
    if (REC) REC.env = {
      ua: navigator.userAgent, dpr: window.devicePixelRatio, screen: [screen.width, screen.height], viewport: [innerWidth, innerHeight],
      etudeScreen: etude.screen?.height ?? null, root: etude.root.clientWidth, loadMs: Math.round(performance.now() - T0), fontReady,
      world: WORLD_ID, hero, mode: MODE, kind: KIND, encounter: ENC.id, speed: SPEED, hints: HINTS, sound: sfx.on,
      queue: queue.map((q) => q.c + (q.r ? "*" : "")).join(""), planned: view.planned, voice: sfx.hasVoice?.() ?? null,
      title: view.title, turn: view.turn, level: view.level,
    };
  };
  load().catch((e) => { loadErr = e.message; trace("load-error", { msg: e.message }); });

  // ---------------------------------------------------------------- state
  let phase = "title"; // title, play, paused, over, won, done
  let t = 0, playTime = 0, hearts = 3, shake = 0, redFlash = 0, endT = 0, quietUntil = 0, nextSpawn = 0.6;
  const words = view.words || [], review = view.review || [];
  const queue = (view.queue || []).map((q) => ({ ...q }));
  let qi = 0, retries = 0, uid = 0, done = 0, voiceFreeAt = 0;
  const later = [];
  // Qi (法力): clean characters in a row fill it; full, it gives a thunder talisman that stuns every demon
  // waiting (their timers start over). The score doesn't change.
  const QI_FULL = 5;
  let qiBar = 0, bolt = 0;
  const enemies = [], talis = [], bits = [], floats = [], embers = [];
  const log = [];
  const learnedRun = new Set();
  let died = null, strokes = [], pen = null, fails = [], ghost = null, toast = null, clearFlash = 0, menu = false;
  // What the sage is doing beyond idling and writing: striking toward a demon, or reeling from a hit.
  let act = null; // { frame, t, dur }
  // The stroke being written comes from one pointer (penId); the canvas's place on screen is fixed for it
  // (penRect), and a resize waits until it's done (resizeLater).
  let penId = null, penRect = null, resizeLater = false;
  const wordOf = (q) => (q.r === 1 ? review : words)[q.w] || { w: q.c, p: "", syl: [], tones: [], en: [] };
  const remaining = () => (KIND === "tower" ? 99 : queue.length - qi + later.length);
  const DEFAULT_INV = (p) => [SLATE.x + (p[0] - 54.5) * (SLATE.size / 109), SLATE.y + (p[1] - 54.5) * (SLATE.size / 109)];

  const nextQ = () => {
    const k = later.findIndex((x) => x.after <= done);
    if (k >= 0) return later.splice(k, 1)[0];
    if (qi < queue.length) return queue[qi++];
    if (later.length) return later.shift();
    // The Tower: once every character has come, they all come again, shuffled.
    if (KIND === "tower" && view.queue?.length) {
      const more = view.queue.map((q) => ({ ...q }));
      for (let i = more.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [more[i], more[j]] = [more[j], more[i]]; }
      queue.push(...more);
      return queue[qi++];
    }
    return null;
  };
  const say = (word) => {
    if (!word?.a) return;
    const wait = Math.max(0, voiceFreeAt - performance.now());
    voiceFreeAt = performance.now() + wait + 1100;
    setTimeout(() => { sfx.say(word.a).then((d) => { trace("say", { w: word.w, key: d ? word.a : null, dur: d ? Math.round(d * 100) / 100 : 0 }); if (d) { voiceFreeAt = Math.max(voiceFreeAt, performance.now() + d * 1000); stage.dataset.said = word.w; stage.dataset.sayKey = word.a; } }); }, wait);
  };
  const meta = makeMeta({ stage, view, prefs, sound: say, pause: () => { menu = true; dropPen("menu"); }, resume: () => { menu = false; }, setHero: (id) => { hero = id; }, heroArt: (id) => ({ ...HEROES[id], image: img[`hero:${id}`] }) });

  // ---------------------------------------------------------------- demons
  // A demon (a body in the scene) carries prompts, each with its own label: one for most demons, two or more
  // for an elite, which falls once every one is sealed and shares one timer between them. The boss carries
  // one at a time.
  const ELITE_LABELS = 2;
  // A special spirit (`rare` in worlds.json): about one demon in forty, when the scene has room for its labels.
  const RARE = 0.025;
  const waitFor = (e) => (e.boss ? WAIT * 1.4 : WAIT * (1 + 0.75 * (e.parts.length - 1)));
  const spawn = () => {
    // Elites: on the harder encounters (the encounter's `elites` chance), never while listening, and only
    // when the scene has room for all their labels. A world's own elites (`labels` in worlds.json) when it has
    // them, else one of its walkers, bigger and with a red aura. Now and then a special spirit instead.
    const pickOf = (list) => list[Math.floor(Math.random() * list.length)];
    const room = (n) => remaining() >= n && liveParts().length + n <= MAX_ON;
    let elite = 0, kind = null;
    if (MODE !== "listen" && KINDS.rare.length && Math.random() < RARE) {
      const k = pickOf(KINDS.rare), n = SPR[k].labels > 1 ? SPR[k].labels : 3;
      if (room(n)) { kind = k; elite = n; }
    }
    if (!kind && KINDS.walk.length + KINDS.elite.length && MODE !== "listen" && Math.random() < (ENC.elites ?? 0)) {
      const k = KINDS.elite.length ? pickOf(KINDS.elite) : pickOf(KINDS.walk), n = SPR[k].labels > 1 ? SPR[k].labels : ELITE_LABELS;
      if (room(n)) { kind = k; elite = n; }
    }
    const fly = elite ? false : KINDS.walk.length ? KINDS.fly.length ? Math.random() < 0.5 : false : true;
    kind ??= pickOf(KINDS[fly ? "fly" : "walk"]);
    const aura = !!elite && !(SPR[kind].labels > 1);
    const taken = new Set(enemies.filter((e) => e.fly === fly).map((e) => e.slot));
    const free = SLOTS[fly ? "fly" : "walk"].map((_, i) => i).filter((i) => !taken.has(i));
    if (!free.length) return;
    const qs = [];
    for (let n = 0; n < (elite || 1); n++) { const q = nextQ(); if (q) qs.push(q); }
    if (!qs.length) return;
    // an elite takes the nearest free spot, where it looms largest
    const slot = elite ? free.reduce((a, i) => (SLOTS.walk[i][1] > SLOTS.walk[a][1] ? i : a)) : free[Math.floor(Math.random() * free.length)];
    const [sx, sy0, sc = 1] = SLOTS[fly ? "fly" : "walk"][slot], sy = sy0 + DY;
    const e = { id: ++uid, kind, fly, slot, x: sx, y: -30, tx: sx, ty: sy, sc: aura ? sc * 1.3 : sc, aura, rare: !!SPR[kind].rare, state: "enter", st: 0, ph: Math.random() * 6, tick: null, struck: false, parts: [] };
    e.parts = qs.map((q) => carry(e, q));
    e.left = e.total = waitFor(e);
    enemies.push(e);
    trace("spawn", { id: uid, kind, fly, slot, unit: e.parts.map((p) => p.unit).join("|"), word: e.parts.map((p) => p.word.w).join("|"), retry: qs.some((q) => q.retry), review: qs.some((q) => q.r), elite: qs.length > 1, rare: e.rare });
    chip.spawn(fly);
    if (e.rare) { toast = { t: 0, text: "A RARE SPIRIT APPEARS" }; chip.full(); }
  };
  // A prompt for a demon to carry (the boss gets a new one after each talisman).
  const carry = (e, q) => {
    const word = wordOf(q), chars = Array.from(word.w), target = Math.max(0, chars.indexOf(q.c));
    return {
      e, q, word, chars, target,
      unit: MODE === "tones" ? word.w : q.c,
      ref: WRITES && DATA[q.c] ? KM.prep(DATA[q.c].s) : null,
      opts: MODE === "read" ? READ.options(word, target, DATA) : null,
      born: playTime, wrong: 0, wrongHere: 0, helped: 0, syl: 0, done: false,
    };
  };
  // The boss: one big demon in the middle carrying every prompt in turn; it falls with the last one.
  let boss = null, bossTotal = 0;
  const bossNext = (e) => {
    const q = nextQ();
    if (!q) { e.state = "dying"; e.st = 0; shake = 8; return; }
    e.parts = [carry(e, q)]; e.left = e.total = waitFor(e); e.tick = null; e.struck = false;
    e.state = "wait"; e.st = 0;
    if (MODE === "tones" || MODE === "listen") say(e.parts[0].word);
  };
  const live = () => enemies.filter((e) => e.state === "enter" || e.state === "wait");
  // the prompts still waiting to be answered, over every demon in the scene
  const liveParts = () => live().flatMap((e) => e.parts.filter((p) => !p.done));
  const urgent = (list) => list.slice().sort((a, b) => a.e.left - b.e.left)[0] ?? null;

  // ---------------------------------------------------------------- writing: which demon does it fit?
  // Every waiting demon's character is a candidate; a stroke is good if it fits at least one of them.
  const candidates = () => {
    const out = new Map();
    for (const p of liveParts()) if (p.ref && !out.has(p.q.c)) out.set(p.q.c, p.ref);
    return out;
  };
  let fits = null; // characters the strokes so far still fit
  // The checker at the game's tolerance (src/judge.js).
  const check = JUDGE.check;
  // A finished character: your strokes slide into the model character, which blinks before the talisman flies.
  // The talisman leaves while the model character still shows, and flies in a third of a second: the hit comes
  // under half a second after the last stroke.
  const MORPH = { slide: 0.16, hold: 0.14 }, TALIS_WAIT = 0.1, FLIGHT = 0.32;
  let morph = null;
  // Cut a finished character's moment short (a new stroke started): its talisman flies at once.
  const hurry = () => { if (!morph) return; trace("hurry", { at: Math.round(morph.t * 1000) }); morph = null; for (const x of talis) if (x.wait > 0) x.wait = 0; };
  // A hint belongs to one prompt: it goes as soon as that prompt is sealed or its demon attacks or leaves
  // (the boss's prompt changes after each talisman).
  const hintFor = (p, extra, why) => { trace("hint-on", { id: p.e.id, unit: p.unit, why }); return { p, t: 0, ...extra }; };
  const hintLive = (h) => !!h && !!h.p && !h.p.done && enemies.includes(h.p.e) && h.p.e.parts.includes(h.p) && (h.p.e.state === "wait" || h.p.e.state === "enter");
  // The marked prompt: the most urgent one, among those your strokes still fit.
  const focus = () => {
    const all = liveParts();
    if (MODE === "tones") return urgent(all);
    const pool = fits ? all.filter((p) => fits.has(p.q.c)) : all;
    return urgent(pool.length ? pool : all);
  };
  // A stroke as debug mode records it: every point with its time (ms from the stroke's start), at most 160.
  const rawOf = (st) => {
    const n = st.length / 2, step = Math.max(1, n / 160), out = [], t0 = st.ts?.[0] ?? 0;
    for (let k = 0; k < n; k += step) { const i = Math.floor(k); out.push([st[2 * i], st[2 * i + 1], Math.round((st.ts?.[i] ?? t0) - t0)]); }
    if (out.length < n && out.length) { const i = n - 1; out.push([st[2 * i], st[2 * i + 1], Math.round((st.ts?.[i] ?? t0) - t0)]); }
    return out;
  };
  // A short buzz where the device has one (not on an iPhone: Safari has no vibration).
  const buzz = (ms) => { try { navigator.vibrate?.(ms); } catch {} };
  // A stroke is thrown away only for a reason the recording names (the slate cleared, a fall, a pause).
  const dropPen = (why) => {
    if (pen) trace("drop", { why, pts: pen.length / 2 });
    pen = null; penId = null; penRect = null;
  };
  const endStroke = () => {
    if (!pen) return;
    let s = pen; pen = null;
    if (phase !== "play") { trace("drop", { why: phase, pts: s.length / 2 }); return; }
    if (MODE === "tones") return endTone(s);
    if (MODE === "read") return;
    if (JUDGE.isDot(s)) {
      // Listening: a tap on a demon or its label plays its word again. Anywhere else, a short touch is a dot.
      if (MODE === "listen") { const p = demonAt(s[0], s[1]); if (p) { trace("tap", { at: [s[0], s[1]], replay: p.e.id }); say(p.word); return; } }
      s = JUDGE.asDot(s);
    }
    const all = candidates(), r = JUDGE.judge(s, strokes, fits, all);
    trace("stroke", { n: strokes.length + 1, pts: thin(s), raw: REC ? rawOf(s) : null, by: s.by, dot: !!s.dot, fits: r.kind === "accept" ? [...r.fits] : [], cands: [...all.keys()] });
    if (r.kind === "accept") {
      s.endedAt = performance.now();
      strokes.push(s); fits = r.fits; ghost = null;
      for (const p of liveParts()) if (fits.has(p.q.c)) p.wrongHere = 0;
      chip.blip(strokes.length - 1); buzz(8); sparkle(s);
      // A character finished: the most urgent prompt asking for it is sealed.
      if (r.finished.length) {
        const p = urgent(liveParts().filter((x) => r.finished.includes(x.q.c)));
        trace("finished", { chars: r.finished, to: p?.e.id ?? null });
        if (p) return seal(p);
      }
      return;
    }
    if (r.kind === "replace") {
      const m = r.from;
      for (const old of strokes.splice(m)) fails.push({ s: old, t: 0 });
      s.endedAt = performance.now();
      strokes.push(s); fits = r.fits;
      trace("replaced", { from: m + 1, fits: [...r.fits] });
      const w = urgent(liveParts().filter((p) => r.fits.has(p.q.c)));
      if (w) w.wrong++;
      toast = { t: 0, text: `THAT WASN'T STROKE ${m + 1}` };
      chip.wrong();
      return;
    }
    // Fits nobody: a wrong stroke, counted against the demon the strokes were heading for.
    const f = focus();
    trace("wrong", { n: strokes.length + 1, against: f?.e.id ?? null, unit: f?.unit ?? null });
    fails.push({ s, t: 0 });
    toast = { t: 0, text: strokes.length ? `NOT STROKE ${strokes.length + 1}` : "NO DEMON HAS THAT STROKE" };
    chip.wrong();
    if (f) {
      f.wrong++; f.wrongHere++;
      if (HINTS && GHOST_AFTER && f.wrongHere >= GHOST_AFTER) { ghost = hintFor(f, { idx: strokes.length }, "after mistakes"); f.helped = 1; }
    }
  };
  const TONE_NAME = { 1: "1ST TONE", 2: "2ND TONE", 3: "3RD TONE", 4: "4TH TONE", 5: "NEUTRAL" };
  const endTone = (s) => {
    const e = focus();
    if (!e) return;
    const { tone } = TONE.classify(s, 7);
    // A tap on a demon or its label plays its word again; a tap anywhere else is the neutral tone.
    if (tone === 5) { const d = demonAt(s[0], s[1]); if (d) { trace("replay", { id: d.e.id }); say(d.word); return; } }
    trace("tone", { pts: thin(s), got: tone, want: [e.word.say?.[e.syl], e.word.tones?.[e.syl]].filter((x) => x != null), id: e.e.id, syl: e.syl });
    if (!tone) { fails.push({ s, t: 0 }); toast = { t: 0, text: "DRAW IT AGAIN" }; return; }
    const want = [e.word.say?.[e.syl], e.word.tones?.[e.syl]].filter((x) => x != null);
    if (want.includes(tone)) {
      e.syl++; e.wrongHere = 0; ghost = null; chip.blip(e.syl * 2 + tone);
      if (e.syl >= (e.word.syl || []).length) seal(e);
      return;
    }
    fails.push({ s, t: 0 });
    e.wrong++; e.wrongHere++;
    toast = { t: 0, text: `THAT'S THE ${TONE_NAME[tone]}` };
    chip.wrong();
    if (HINTS && e.wrongHere >= Math.max(1, GHOST_AFTER || 2)) { ghost = hintFor(e, { idx: e.syl }, "after mistakes"); e.helped = 1; }
  };
  const showAll = () => {
    const e = focus();
    if (!e || phase !== "play" || !HINTS) return;
    e.helped = 1; chip.hint();
    trace("hint", { id: e.e.id, unit: e.unit });
    ghost = hintFor(e, { idx: WRITES ? strokes.length : e.syl, all: WRITES ? performance.now() : 0 }, "asked");
  };
  const optHit = (p) => (p.y >= BAR ? OPTS.findIndex((o) => Math.abs(p.x - o.x) <= 34) : -1);
  const choose = (i) => {
    const e = focus(), o = e?.opts?.[i];
    trace("choose", { i, id: e?.e.id ?? null, p: o?.p ?? null, ok: o?.ok ?? null, out: !!o?.out });
    if (!o || o.out || phase !== "play") return;
    if (o.ok) return seal(e);
    o.out = true;
    e.wrong++; e.wrongHere++;
    toast = { t: 0, text: o.of ? `${o.p} IS ${o.of}` : `NOT ${o.p}` };
    chip.wrong();
  };
  const spriteBox = (e) => { const m = SPR[e.kind], w = m.w * (e.sc ?? 1), h = m.h * (e.sc ?? 1); return { x: e.x - w / 2, y: e.fly ? e.y - h / 2 : e.y - h, w, h }; };
  const inRect = (x, y, r) => r && x >= r.x - 2 && x <= r.x + r.w + 2 && y >= r.y - 2 && y <= r.y + r.h + 4;
  // The prompt under a tap: its label, or its demon's body (an elite's first open prompt).
  const demonAt = (x, y) => {
    const byLabel = liveParts().find((p) => inRect(x, y, p.labelBox));
    if (byLabel) return byLabel;
    return live().find((e) => inRect(x, y, spriteBox(e)))?.parts.find((p) => !p.done) ?? null;
  };
  // The sage turns toward the demon he strikes: left, ahead or right of him.
  const aim = (e) => (e.x < HERO.x - 30 ? "attack-left" : e.x > HERO.x + 30 ? "attack-right" : "attack-up");

  const seal = (p) => {
    const e = p.e, q = p.q;
    if (q.c) learnedRun.add(q.c);
    log.push([p.unit, Math.round((playTime - p.born) * 1000), p.wrong, p.helped, q.retry ? 2 : q.r ? 1 : 0]);
    p.done = true;
    const last = e.parts.every((x) => x.done);
    trace("seal", { id: e.id, unit: p.unit, ms: log.at(-1)[1], wrong: p.wrong, helped: p.helped, left: Math.round(e.left * 10) / 10, aim: aim(e), boss: !!e.boss, rest: e.parts.filter((x) => !x.done).length });
    const was = qiBar;
    qiBar = p.wrong || p.helped ? 0 : Math.min(QI_FULL, qiBar + 1);
    if (qiBar === QI_FULL && was < QI_FULL) { toast = { t: 0, text: "QI FULL: TAP 雷 OR PRESS Q" }; chip.full(); }
    if ((p.wrong || p.helped) && !q.retry) { later.push({ ...q, retry: true, after: done + 3 }); retries++; }
    done++;
    if (MODE !== "tones") say(p.word);
    // an elite stays until its last prompt is sealed
    if (last) { e.state = "sealed"; e.st = 0; }
    if (WRITES && strokes.length && DATA[q.c] && p.ref) {
      // the model character where and as big as you wrote it
      const r = check(p.ref, strokes, false);
      const inv = r.inv && !(strokes.length === 1 && p.ref[0].span < 22) ? r.inv : DEFAULT_INV;
      morph = { from: strokes.map((st) => KM.resample(st, 24)), to: DATA[q.c].s.map((st) => KM.resample(st, 24).map(inv)), t: 0 };
      chip.done();
    }
    // After the model character has shown, the sage strikes toward the demon and the talisman flies from his hand.
    talis.push({ x: HERO.x, y: HERO.y - 50, sx: HERO.x, sy: HERO.y - 50, t: 0, e, last, text: MODE === "tones" ? p.word.w : q.c, wait: morph ? TALIS_WAIT : 0, frame: aim(e) });
    // the demon flinches at once; the talisman's hit follows
    e.flash = Math.max(e.flash || 0, 0.18); buzz(15);
    strokes = []; fits = null; ghost = ghost?.p === p ? null : ghost;
  };
  const clearSlate = (why) => {
    if (!strokes.length && !pen) return;
    trace("clear", { strokes: strokes.length, why: why ?? "button" });
    dropPen("clear");
    strokes = []; fits = null; ghost = null;
    if (why) toast = { t: 0, text: why };
  };
  // Time ran out: the demon rushes the sage, and each prompt it still carried comes back for a second look.
  const attack = (e) => {
    const open = e.parts.filter((p) => !p.done), writing = !!fits && open.some((p) => fits.has(p.q.c));
    trace("attack", { id: e.id, unit: open.map((p) => p.unit).join("|"), writing });
    if (writing) clearSlate("TOO LATE: SLATE CLEARED");
    e.state = "attack"; e.st = 0;
    for (const p of open) if (!p.q.retry) { later.push({ ...p.q, retry: true, after: done + 2 }); retries++; }
  };
  const hurt = (e) => {
    hearts--; redFlash = 1; shake = 6; chip.hurt(); buzz([60, 40, 60]);
    trace("hurt", { id: e.id, hearts });
    act = { frame: "hurt", t: 0, dur: 0.6 };
    burst(HERO.x, HERO.y - 30, [C.danger, C.white], 26);
    if (fits && !liveParts().some((p) => p.e !== e && fits.has(p.q.c))) { trace("reset", { why: "hurt", strokes: strokes.length }); strokes = []; fits = null; }
    if (hearts <= 0) { phase = "over"; endT = 0; died = (e.parts.find((p) => !p.done) ?? e.parts[0]).unit; dropPen("fell"); chip.fall(); }
  };
  // An accepted stroke: a few gold and white sparks along it.
  const sparkle = (st) => {
    const n = st.length / 2;
    for (let k = 0; k < 7; k++) {
      const i = Math.min(n - 1, Math.floor((k / 6) * (n - 1))), a = Math.random() * 6.283, v = 10 + Math.random() * 25;
      bits.push({ x: st[2 * i], y: st[2 * i + 1], vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20, t: 0, life: 0.25 + Math.random() * 0.2, c: k % 2 ? C.gold : C.white });
    }
  };
  const burst = (x, y, colors, n = 20) => {
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = 20 + Math.random() * 70; bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, t: 0, life: 0.4 + Math.random() * 0.5, c: colors[i % colors.length] }); }
  };

  // ---------------------------------------------------------------- input
  const toNative = (ev, r = penRect ?? canvas.getBoundingClientRect()) => ({ x: ((ev.clientX - r.left) * NW) / r.width, y: ((ev.clientY - r.top) * NH) / r.height });
  const replay = () => { const e = focus(); if (e) say(e.word); };
  const thunder = () => {
    if (qiBar < QI_FULL || phase !== "play") return;
    qiBar = 0; bolt = 0.5; shake = 6; chip.thunder();
    trace("thunder", { demons: live().length });
    for (const e of live()) { e.left = e.total; e.flash = 0.3; burst(e.x, e.y - 10, [C.white, C.gold], 12); }
  };
  const QI = { x: 118, w: 62 }; // the qi meter and thunder button, in the top bar
  const GEAR = { x: NW - 46, w: 22 }; // the settings button, left of the sound button
  const inBox = (p, b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
  // The settings menu: the five sages, two columns of cards; in focus mode, a sixth card leaves it.
  const heroCard = (i) => ({ x: 14 + (i % 2) * 124, y: 120 + Math.round(DY / 2) + Math.floor(i / 2) * 104, w: 118, h: 98 });
  const canLeave = () => !!etude.screen?.height && typeof etude.leaveFocus === "function";
  // Pointers down on the canvas: a second finger only writes when it's the first one down.
  const downs = new Set();
  for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, (ev) => downs.delete(ev.pointerId), true);
  // Browsers let sound start on the end of a touch (pointerup), not its start, so unlock there too.
  window.addEventListener("pointerup", () => sfx.unlock(), true);
  canvas.addEventListener("pointerdown", (ev) => {
    ev.preventDefault();
    downs.add(ev.pointerId);
    // One stroke at a time: another contact while one is being written (a palm, the thumb holding the phone)
    // is left alone until it lifts.
    if (pen || (!ev.isPrimary && downs.size > 1)) { trace("down-other", { id: ev.pointerId, by: ev.pointerType, writing: !!pen }); return; }
    stage.focus({ preventScroll: true });
    sfx.unlock();
    const rect = canvas.getBoundingClientRect(), p = toNative(ev, rect);
    // On a touch screen the buttons answer over at least 44 CSS px, more than they draw: the bottom bar's
    // whole height, and in the top bar a band as tall and wide as that.
    const M = Math.ceil(44 / (rect.width / NW)), topH = Math.max(22, Math.min(M, 40)), sw = Math.max(22, M), gw = Math.max(24, M);
    trace("down", { x: Math.round(p.x), y: Math.round(p.y), by: ev.pointerType, id: ev.pointerId, phase, menu });
    if (phase === "result") { const h = RES?.hits.find((b) => inBox(p, b)); if (h) pickUnit(h.u); return; }
    if (menu) {
      if (canLeave() && inBox(p, heroCard(Object.keys(HEROES).length))) { trace("menu", { leave: true }); menu = false; pause(); etude.leaveFocus(); return; }
      const i = Object.keys(HEROES).findIndex((_, k) => inBox(p, heroCard(k)));
      if (i >= 0) { pickHero(Object.keys(HEROES)[i]); chip.blip(i); }
      trace("menu", { pick: i >= 0 ? Object.keys(HEROES)[i] : null });
      menu = false; return;
    }
    if (p.y < topH && p.x >= NW - sw) { sfx.on = !sfx.on; etude.setPref?.("sound", sfx.on); toast = { t: 0, text: sfx.on ? "SOUND ON" : "SOUND OFF" }; return; }
    if (p.y < topH && p.x >= NW - sw - gw) { meta.open("menu"); return; }
    if (p.y < topH && p.x > QI.x - 4 && p.x < QI.x + QI.w + 4 && phase === "play") return thunder();
    if (phase === "title") { if (ready) start(); return; }
    if (phase === "paused") { phase = "play"; return; }
    if (phase !== "play") return;
    if (p.y < 22) return;
    if (p.y >= BAR) {
      if (p.x >= HINT.x - 4) return showAll();
      if (MODE === "read") { const i = optHit(p); if (i >= 0) choose(i); return; }
      if (WRITES && p.x < CLEAR.x + CLEAR.w + 2) { clearSlate(); chip.blip(0); clearFlash = 0.25; }
      return;
    }
    if (MODE === "read") return;
    // A finished character still showing goes at once, its talisman flying, and the new stroke starts.
    if (morph && WRITES) hurry();
    pen = JUDGE.begin(p.x, Math.min(p.y, BAR - 1), ev.timeStamp, ev.pointerType); penId = ev.pointerId; penRect = rect;
    canvas.setPointerCapture(ev.pointerId);
  });
  canvas.addEventListener("pointermove", (ev) => {
    if (!pen || ev.pointerId !== penId) return;
    // every sample the browser has (coalesced events, where there are any), not only one per frame
    const all = ev.getCoalescedEvents?.() ?? [];
    for (const e of all.length ? all : [ev]) { const q = toNative(e); JUDGE.add(pen, q.x, Math.min(q.y, BAR - 1), e.timeStamp); }
  });
  const lift = (ev, cancelled) => {
    downs.delete(ev.pointerId);
    if (ev.pointerId !== penId) return;
    try { canvas.releasePointerCapture(ev.pointerId); } catch {}
    if (cancelled) { trace("cancel", { pts: pen ? pen.length / 2 : 0 }); pen = null; }
    else {
      if (pen) { const q = toNative(ev); JUDGE.add(pen, q.x, Math.min(q.y, BAR - 1), ev.timeStamp); }
      endStroke();
    }
    penId = null; penRect = null;
    if (resizeLater) { resizeLater = false; resize(); }
  };
  canvas.addEventListener("pointerup", (ev) => lift(ev, false));
  canvas.addEventListener("pointercancel", (ev) => lift(ev, true));
  window.addEventListener("keydown", (e) => {
    if (e.target?.isContentEditable || e.target?.closest?.("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.key === "Escape" || e.key === "Tab") return;
    if (!e.repeat && e.key.toLowerCase() === "b" && phase === "result") { e.preventDefault(); meta.open("book"); return; }
    if (!e.repeat && e.key.toLowerCase() === "m" && phase !== "done" && phase !== "result") { e.preventDefault(); meta.open("menu"); return; }
    if (phase === "done" || phase === "result") { if (performance.now() < quietUntil) e.preventDefault(); return; }
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (k.length === 1 || k === "Enter" || k === "Backspace") e.preventDefault();
    if (e.repeat) return;
    trace("key", { k, phase });
    sfx.unlock();
    if (menu) { menu = false; return; }
    if (phase === "title") { if (ready && (k === " " || k === "Enter" || k.length === 1)) start(); return; }
    if (phase === "paused") { phase = "play"; return; }
    if (phase !== "play") return;
    if (k === "h" || k === "?") showAll();
    if (k === "q") thunder();
    if (k === " " && MODE !== "read") replay();
    if (MODE === "read" && "123".includes(k)) choose(Number(k) - 1);
    if (k === "Delete" && WRITES) { clearSlate(); clearFlash = 0.25; }
    if (k === "Backspace" && WRITES && strokes.length) {
      strokes.pop(); ghost = null;
      fits = strokes.length ? new Set([...candidates()].filter(([, ref]) => check(ref, strokes, false).ok).map(([c]) => c)) : null;
    }
  }, true);
  const pause = () => { if (phase === "play") { phase = "paused"; dropPen("paused"); } };
  window.addEventListener("blur", pause);
  document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });

  // Play events (hdTrack, meta.js): a run's start, and its end or its abandonment, once each.
  let tracked = false;
  const runProps = () => ({ game: "fight", mode: MODE, kind: KIND, world: WORLD_ID || undefined, level: Number(view.level) || undefined, encounter: ENC.id || undefined });
  const start = () => {
    phase = "play"; nextSpawn = 0.3;
    hdTrack("run.start", { ...runProps(), hero, focus: !!etude.screen?.height });
    if (KIND === "boss" && SPR.bear) {
      const q = nextQ();
      bossTotal = remaining() + 1;
      const [bx, by, bs] = WORLD.boss ?? [NW / 2, 330, 1];
      boss = { id: ++uid, kind: "bear", boss: true, fly: false, slot: -1, x: bx, y: -60, tx: bx, ty: by + DY, sc: bs, state: "enter", st: 0, ph: 0, tick: null, struck: false, parts: [] };
      boss.parts = [carry(boss, q)]; boss.left = boss.total = waitFor(boss);
      enemies.push(boss);
    }
    chip.start();
  };
  const answer = () => {
    const a = { mode: MODE, log: log.slice(), ms: Math.round(playTime * 1000), died, sealed: log.length, encounter: ENC.id };
    if (REC) { trace("end", { phase, hearts, sealed: log.length, retries, qi: qiBar }); a.debug = REC; }
    return a;
  };
  const finish = () => {
    if (!tracked) {
      tracked = true;
      const stagePrompts = log.filter((e) => e[4] === 0);
      hdTrack("run.end", { ...runProps(), won: !died, sealed: log.length, clean: stagePrompts.filter((e) => !e[2] && !e[3]).length, wrong: log.reduce((n, e) => n + (e[2] ? 1 : 0), 0), hinted: log.reduce((n, e) => n + (e[3] ? 1 : 0), 0), hearts, sec: Math.round(playTime) });
    }
    meta.saveLearned(learnedRun);
    phase = "done"; quietUntil = performance.now() + 1500; etude.submit(answer());
  };
  // Left in the middle (the card closed, the app went to another card): the run counts as abandoned.
  window.addEventListener("pagehide", () => {
    if (tracked || phase === "title" || phase === "done" || phase === "result") return;
    tracked = true;
    hdTrack("run.abandon", { ...runProps(), at: phase, sealed: log.length, hearts, sec: Math.round(playTime) });
  });

  // ---------------------------------------------------------------- update
  const update = (dt) => {
    t += dt;
    shake = Math.max(0, shake - dt * 25);
    bolt = Math.max(0, bolt - dt);
    redFlash = Math.max(0, redFlash - dt * 1.8);
    for (const b of bits) { b.t += dt; b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 120 * dt; }
    // A burning world: embers rise from the floor and drift, flickering out.
    if (WORLD?.embers) {
      if (embers.length < 60 && Math.random() < dt * 16) embers.push({ x: Math.random() * NW, y: BAR - Math.random() * 60, vy: -(8 + Math.random() * 18), ph: Math.random() * 6, t: 0, life: 2.5 + Math.random() * 3, c: ["#ffb347", "#ff7a2e", "#ffd27a", "#e8643a"][Math.floor(Math.random() * 4)] });
      for (const m of embers) { m.t += dt; m.y += m.vy * dt; m.x += Math.sin(m.t * 2 + m.ph) * 8 * dt; }
      for (let i = embers.length - 1; i >= 0; i--) if (embers[i].t > embers[i].life || embers[i].y < 24) embers.splice(i, 1);
    }
    for (let i = bits.length - 1; i >= 0; i--) if (bits[i].t > bits[i].life) bits.splice(i, 1);
    for (const f of floats) f.t += dt;
    for (let i = floats.length - 1; i >= 0; i--) if (floats[i].t > 1) floats.splice(i, 1);
    for (const f of fails) f.t += dt;
    fails = fails.filter((f) => f.t < 0.6);
    if (toast) { toast.t += dt; if (toast.t > 1.4) toast = null; }
    clearFlash = Math.max(0, clearFlash - dt);
    if (ghost) { ghost.t += dt; if (!hintLive(ghost)) { trace("hint-off", { id: ghost.p?.e.id ?? null, state: ghost.p?.e.state ?? null }); ghost = null; } }
    if (phase === "over" || phase === "won") { endT += dt; if (endT > 2.4) finish(); }
    if (act) { act.t += dt; if (act.t > act.dur) act = null; }
    if (phase !== "play" || menu) return;
    playTime += dt;

    if (morph) { morph.t += dt; if (morph.t > MORPH.slide + MORPH.hold) morph = null; }
    for (const s of talis) {
      if (s.wait > 0) { s.wait -= dt; continue; }
      if (!s.launched) { s.launched = true; chip.launch(); act = { frame: s.frame, t: 0, dur: 0.4 }; }
      s.t += dt / FLIGHT;
      const e = s.e, tx = e.x, ty = e.y - (e.fly ? 0 : SPR[e.kind].h * e.sc * 0.5);
      const u = Math.min(1, s.t), k = u * u * (3 - 2 * u);
      s.x = s.sx + (tx - s.sx) * k; s.y = s.sy + (ty - s.sy) * k - Math.sin(u * Math.PI) * 30;
      if (s.t >= 1 && !s.hit) {
        s.hit = true;
        if (e.boss) { e.flash = 0.35; shake = 4; bossNext(e); }
        else if (s.last) { e.state = "dying"; e.st = 0; }
        else { e.flash = 0.35; shake = Math.max(shake, 3); } // an elite staggers, its other labels still up
        burst(tx, ty, [C.gold, C.red, C.white], 24);
        floats.push({ x: tx, y: ty - 18, t: 0, text: "封" });
        chip.seal(); buzz(35);
      }
    }
    for (let i = talis.length - 1; i >= 0; i--) if (talis[i].hit) talis.splice(i, 1);

    for (const e of enemies) {
      e.st += dt;
      if (e.flash) e.flash = Math.max(0, e.flash - dt);
      if (e.state === "enter") {
        // Flyers swoop down to their spot; walkers drop in and land.
        const u = Math.min(1, e.st / (e.fly ? 1.1 : 0.8));
        e.y = -30 + (e.ty + 30) * (e.fly ? 1 - (1 - u) ** 3 : u * u);
        if (u >= 1) { e.state = "wait"; e.st = 0; for (const p of e.parts) p.born = playTime; if (!e.fly) { shake = Math.max(shake, 2); burst(e.x, e.ty, ["#8b7e6a", "#5d5446"], 10); chip.land(); } if (MODE === "tones" || MODE === "listen") for (const p of e.parts) say(p.word); }
      } else if (e.state === "wait") {
        e.left -= dt;
        if (e.left <= 0) attack(e);
      } else if (e.state === "attack") {
        if (e.st > 0.45 && !e.struck) { e.struck = true; hurt(e); }
      }
    }
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.boss && e.state === "attack" && e.st > 0.6) { bossNext(e); continue; }
      if ((e.state === "dying" && e.st > (e.boss ? 1.2 : 0.5)) || (e.state === "attack" && e.st > 0.6)) enemies.splice(i, 1);
    }
    if (phase !== "play") return;
    if (fits && ![...fits].some((c) => liveParts().some((p) => p.q.c === c))) { trace("reset", { why: "gone", strokes: strokes.length }); strokes = []; fits = null; }
    // Keep the courtyard filled up to the encounter's number of demons.
    nextSpawn -= dt;
    if (KIND === "boss") nextSpawn = Infinity;
    const heard = MODE !== "listen" || performance.now() > voiceFreeAt + HEAR_GAP * 1000;
    if (nextSpawn <= 0 && heard && liveParts().length < MAX_ON && remaining() > 0) { spawn(); nextSpawn = (1.2 + Math.random() * 1.4) / SPEED; }
    if (!remaining() && !enemies.length && !talis.length) {
      phase = "won"; endT = 0; chip.win();
    }
    const u = urgent(liveParts())?.e;
    if (u && u.left < 3 && Math.floor(u.left * 2) !== u.tick) { u.tick = Math.floor(u.left * 2); chip.tick(1 - u.left / 3); }
  };

  // ---------------------------------------------------------------- draw helpers
  // Text is drawn crisp: each string is rendered once to its own small canvas, every pixel set fully on
  // or off (the browser's smoothing would turn into blur once the game is scaled up), and cached.
  const crisp = (s, size, color) => {
    const key = `${size}|${color}|${s}`;
    let c = glyphs.get(key);
    if (c) return c;
    c = document.createElement("canvas");
    const m = c.getContext("2d");
    m.font = px(size);
    c.width = Math.max(1, Math.ceil(m.measureText(s).width) + 2); c.height = Math.ceil(size * 1.5) + 2;
    m.font = px(size); m.textBaseline = "alphabetic"; m.fillStyle = "#fff";
    m.fillText(s, 1, Math.round(size * 1.1));
    const d = m.getImageData(0, 0, c.width, c.height), a = d.data;
    const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
    for (let i = 0; i < a.length; i += 4) { const on = a[i + 3] >= 100; a[i] = rgb[0]; a[i + 1] = rgb[1]; a[i + 2] = rgb[2]; a[i + 3] = on ? 255 : 0; }
    m.putImageData(d, 0, 0);
    // Until the pixel font has loaded, text is drawn in a fallback font: don't keep that.
    if (!fontReady) return c;
    if (glyphs.size > 800) glyphs.clear();
    glyphs.set(key, c);
    return c;
  };
  const text = (s, x, y, color, align = "center", size = 12) => {
    if (s == null || s === "") return;
    const c = crisp(String(s), size, color), w = c.width - 2;
    const x0 = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
    g.drawImage(c, Math.round(x0) - 1, Math.round(y - size * 0.68));
  };
  const textW = (s, size = 12) => { g.font = px(size); return g.measureText(s).width; };
  // Pinyin: pixel letters with bold tone marks of the game's own (the pixel font's are a pixel or two, easy to
  // miss). A toned vowel is drawn bare (ı for i, ü keeps its dots) and its mark goes above it, two pixels thick.
  const TONE_MARKS = { "\u0304": ["XXXXX", "XXXXX"], "\u0301": ["..XX", ".XX.", "XX.."], "\u0300": ["XX..", ".XX.", "..XX"], "\u030C": ["XX.XX", ".XXX.", "..X.."] };
  const pinyinParts = (s) => [...String(s).normalize("NFC")].map((ch) => {
    const d = ch.normalize("NFD"), mark = [...d].find((x) => TONE_MARKS[x]) ?? null;
    if (!mark) return { ch, mark };
    let base = d.replace(/[\u0300-\u036f]/g, "");
    if (d.includes("\u0308")) base = "ü";
    if (base === "i") base = "ı";
    return { ch: base, mark };
  });
  // where a glyph's ink is, so the mark sits centred one pixel above it
  const inks = new WeakMap();
  const inkOf = (c) => {
    if (inks.has(c)) return inks.get(c);
    const a = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let top = c.height, l = c.width, r = 0;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (a[(y * c.width + x) * 4 + 3]) { top = Math.min(top, y); l = Math.min(l, x); r = Math.max(r, x); }
    const b = { top, l, r };
    inks.set(c, b);
    return b;
  };
  const pinyinW = (s, size = 12) => pinyinParts(s).reduce((w, p) => w + crisp(p.ch, size, C.white).width - 2, 0);
  const pinyin = (s, x, y, color, markColor = C.red, align = "center", size = 12) => {
    if (!s) return;
    const k = Math.max(1, Math.round(size / 12));
    const parts = pinyinParts(s).map((p) => ({ ...p, c: crisp(p.ch, size, color) }));
    const w = parts.reduce((t, p) => t + p.c.width - 2, 0);
    let x0 = Math.round(align === "center" ? x - w / 2 : align === "right" ? x - w : x);
    const top = Math.round(y - size * 0.68);
    for (const p of parts) {
      g.drawImage(p.c, x0 - 1, top);
      if (p.mark) {
        const b = inkOf(p.c), bm = TONE_MARKS[p.mark];
        const mx = x0 - 1 + Math.round((b.l + b.r) / 2 - ((bm[0].length - 1) * k) / 2), my = top + b.top - k - bm.length * k;
        g.fillStyle = markColor;
        bm.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] === "X") g.fillRect(mx + i * k, my + j * k, k, k); });
      }
      x0 += p.c.width - 2;
    }
  };
  // The ink band under the scene: one black brushstroke across the bottom, ragged along its top (around BAR),
  // thinner at the ends, with dry streaks. Made once per height, so it doesn't flicker.
  const INK_LIGHT = "#f4ead2", INK_DIM = "#5a5266";
  let band = null;
  const inkBand = () => {
    const h = NH - BAR + 10;
    if (!band || band.h !== h) {
      const c = document.createElement("canvas"); c.width = NW; c.height = h;
      const m = c.getContext("2d");
      let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let x = 0; x < NW; x++) {
        const end = Math.min(x, NW - 1 - x), taper = end < 18 ? (18 - end) * 0.9 : 0;
        const top = Math.max(0, 4 + Math.round(Math.sin(x * 0.045) * 3 + Math.sin(x * 0.23 + 1) * 2 + rnd() * 3 + taper));
        m.fillStyle = "rgba(10,8,14,0.95)"; m.fillRect(x, top, 1, h - top);
        if (rnd() < 0.25) { m.fillStyle = "rgba(10,8,14,0.55)"; m.fillRect(x, Math.max(0, top - 1 - Math.floor(rnd() * 4)), 1, 2); }
      }
      for (let i = 0; i < 26; i++) { const y = 8 + Math.floor(rnd() * 12), x = Math.floor(rnd() * NW), w = 10 + Math.floor(rnd() * 50); m.fillStyle = "rgba(90,80,100,0.45)"; m.fillRect(x, y, w, 1); }
      band = { h, c };
    }
    g.drawImage(band.c, 0, BAR - 10);
  };
  // the clear icon: an eraser tilted 35 degrees, its rubber end red
  const eraser = (x, y, color, s = 1.3) => {
    const L = 14 * s, W = 7 * s, ca = Math.cos(-0.6), sa = Math.sin(-0.6);
    for (let v = -W / 2 - s; v <= W / 2 + s; v += 0.5) for (let u = -L / 2 - s; u <= L / 2 + s; u += 0.5) {
      const edge = Math.abs(v) > W / 2 || Math.abs(u) > L / 2;
      g.fillStyle = edge ? "rgba(12,8,32,0.9)" : u < -L / 2 + 5 * s ? "#e2574a" : color;
      g.fillRect(Math.round(x + u * ca - v * sa), Math.round(y + u * sa + v * ca), 1, 1);
    }
  };
  const box = (x, y, w, h, fill, edge) => { g.fillStyle = edge; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); g.fillStyle = fill; g.fillRect(Math.round(x) + 1, Math.round(y) + 1, Math.round(w) - 2, Math.round(h) - 2); };
  // A crisp pixel line: square dots along the segment, no smoothing.
  const dotLine = (pts, color, size = 2) => {
    g.fillStyle = color;
    const dot = (x, y) => g.fillRect(Math.round(x - size / 2), Math.round(y - size / 2), size, size);
    if (pts.length === 1) return dot(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
      for (let k = 0; k <= n; k++) dot(x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n);
    }
  };
  const flatPts = (s) => { const o = []; for (let i = 0; i + 1 < s.length; i += 2) o.push([s[i], s[i + 1]]); return o; };
  // Brush ink, as in the mockups: a thick black stroke with a thin pale rim, wider where it lands and
  // tapering at the end. All the rims go down first, so one stroke's rim never covers another's ink.
  const RIM = "#efe6cf", PULSE = 0.2;
  // The brush (pixel/src/brush.js): ink width from the brush's real speed.
  const brushDots = BRUSH.dots;
  // paths: point lists, or { pts, age, live, ts } (age: seconds since the stroke was finished; ts: the
  // points' times)
  const inkPaths = (paths, color = meta.ink, rim = RIM, base = 5) => {
    const dots = paths.map((p) => (Array.isArray(p) ? brushDots(p, base) : brushDots(p.pts, base, p.age, p.live, p.ts)));
    if (rim) { g.fillStyle = rim; for (const ds of dots) for (const [x, y, w] of ds) g.fillRect(Math.round(x - w / 2) - 1, Math.round(y - w / 2) - 1, w + 2, w + 2); }
    g.fillStyle = color; for (const ds of dots) for (const [x, y, w] of ds) g.fillRect(Math.round(x - w / 2), Math.round(y - w / 2), w, w);
  };
  const heart = (x, y, full) => {
    const P = [".XX.XX.", "XXXXXXX", "XXXXXXX", ".XXXXX.", "..XXX..", "...X..."];
    g.fillStyle = full ? C.danger : "#4a3f6b";
    P.forEach((r, j) => { for (let i = 0; i < r.length; i++) if (r[i] === "X") g.fillRect(x + i, y + j, 1, 1); });
  };
  // A sprite strip filled with one colour (outlines), made once per demon kind.
  const tinted = new Map();
  const tint = (kind, color) => {
    const key = `${kind}|${color}`;
    if (!tinted.has(key)) {
      const pic = img[kind], c = document.createElement("canvas");
      c.width = pic.width; c.height = pic.height;
      const m = c.getContext("2d");
      m.drawImage(pic, 0, 0); m.globalCompositeOperation = "source-in"; m.fillStyle = color; m.fillRect(0, 0, c.width, c.height);
      tinted.set(key, c);
    }
    return tinted.get(key);
  };
  const sprite = (e) => {
    const m = SPR[e.kind], pic = img[e.kind];
    if (!m || !pic) return;
    let f = Math.floor(t * (e.fly ? 8 : 3) + e.ph) % 4;
    if (e.state === "attack" || (e.state === "wait" && e.left < 1.2 && Math.floor(t * 8) % 2)) f = 4;
    if (e.state === "dying" || e.flash > 0) f = 5;
    let dx = 0, dy = 0, k = e.sc ?? 1;
    if (e.state === "wait" || e.state === "enter") dy = e.fly ? Math.round(Math.sin(t * 2.4 + e.ph) * 2) : 0;
    // The attack: the demon rushes the sage, growing as it comes close.
    if (e.state === "attack") { const u = Math.min(1, e.st / 0.45), ease = u * u; k = (e.sc ?? 1) * (1 + ease * (e.boss ? 0.2 : 0.5)); dy = ease * (HERO.y - 24 - e.y); dx = ease * (HERO.x - e.x) * 0.85; }
    // Walkers breathe: the upper body rises a pixel now and then, the feet stay on the ground.
    const breathe = !e.fly && e.state === "wait" && Math.sin(t * 2 + e.ph) > 0.3;
    const w = Math.round(m.w * k), h = Math.round(m.h * k);
    const x = Math.round(e.x + dx - w / 2), y = Math.round(e.fly ? e.y + dy - h / 2 : e.y + dy - h);
    g.save();
    if (e.state === "dying") g.globalAlpha = Math.max(0, 1 - e.st / 0.5);
    if (!e.fly && e.state !== "attack") { g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(Math.round(e.x - w * 0.3), Math.round(e.y - 1), Math.round(w * 0.6), 2); }
    if (e.aura && e.state !== "dying") {
      // an ordinary demon raised to an elite: a pulsing red outline
      const halo = tint(e.kind, C.danger);
      g.globalAlpha = 0.55 + 0.35 * Math.sin(t * 5 + e.ph);
      for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) g.drawImage(halo, f * m.w, 0, m.w, m.h, x + ox, y + oy, w, h);
      g.globalAlpha = 1;
    }
    g.drawImage(pic, f * m.w, 0, m.w, m.h, x, y, w, h);
    if (breathe) { const top = Math.round(m.h * 0.55); g.drawImage(pic, f * m.w, 0, m.w, top, x, y - 1, w, Math.round(top * k)); }
    g.restore();
  };
  // The label: the word (one character blank, or marked) or, for tones, the syllables; the time left as a
  // bar. Hanzi are drawn at the screen's full resolution after the pixel frame (HZ, see draw), since a
  // 12-pixel glyph is too small for characters like 边.
  const CELL = 17;
  let HZ = [], shakeOff = [0, 0], hzAlpha = 1;
  const hz = (c, x, y, color, size) => HZ.push({ c, x: x + shakeOff[0], y: y + shakeOff[1], color, size, a: hzAlpha });
  const label = (p, isFocus) => {
    // Only a demon that has landed has labels (none while it falls), each placed once and then left alone.
    const e = p.e;
    if (e.state !== "wait" || p.done) return;
    const m = SPR[e.kind], mh = m.h * (e.sc ?? 1);
    const lines = [];
    if (MODE !== "tones") {
      lines.push({ kind: "word" });
      if (ENC.pinyin) lines.push({ kind: "pinyin", s: p.word.p || "" });
      else if (!ENC.hanzi || ENC.id === "storm") lines.push({ kind: "text", s: (p.word.en || [])[0] || "" });
    } else {
      if (ENC.hanzi) lines.push({ kind: "hanzi" });
      lines.push({ kind: "syl" });
    }
    const sylText = (p.word.syl || []).map((s, i) => (i < p.syl ? s : ENC.pinyin ? stripTone(s) : "?")).join(" ");
    const lineH = (l) => (l.kind === "word" || l.kind === "hanzi" ? 19 : 13);
    const widths = lines.map((l) => (l.kind === "word" || l.kind === "hanzi" ? p.chars.length * CELL : l.kind === "syl" ? pinyinW(sylText) : l.kind === "pinyin" ? pinyinW(l.s) : textW(l.s)));
    const w = Math.min(NW - 4, Math.max(28, ...widths) + 8), h = lines.reduce((a, l) => a + lineH(l), 0) + 4;
    // Where the label goes, chosen when the demon lands (or the boss takes a new prompt) and then kept: next to
    // its own demon, the first of a few nearby spots (an elite's next label stacked on the one before; its usual
    // place, nudged a little, then beside the demon, then on its other side) that covers no other label and no
    // other demon (one still falling counts where it will land); if none is clear, the one that covers least.
    // Labels already placed never move.
    const own = spriteBox(e);
    const clampX = (x) => Math.max(2, Math.min(NW - 2 - w, Math.round(x))), clampY = (y) => Math.max(TOP + 2, Math.min(BAR - h - 6, Math.round(y)));
    if (!p.labelBox) {
      const others = enemies.filter((o) => o !== e && (o.state === "wait" || o.state === "enter"));
      const labels = liveParts().filter((x) => x !== p && x.labelBox).map((x) => x.labelBox);
      const bodies = others.map((o) => spriteBox(o.state === "enter" ? { ...o, y: o.ty } : o));
      const usual = e.fly ? own.y + own.h + 3 : own.y - h - 6;
      const spots = [];
      const sibs = e.parts.filter((x) => x !== p && !x.done && x.labelBox).map((x) => x.labelBox);
      if (sibs.length) spots.push([e.x - w / 2, e.fly ? Math.max(...sibs.map((b) => b.y + b.h)) + 2 : Math.min(...sibs.map((b) => b.y)) - h - 4]);
      for (const dy of [0, -4, -8, -12]) spots.push([e.x - w / 2, usual + (e.fly ? -dy : dy)]);
      spots.push([own.x + own.w + 2, own.y + own.h / 2 - h / 2], [own.x - w - 2, own.y + own.h / 2 - h / 2]);
      spots.push(e.fly ? [e.x - w / 2, own.y - h - 6] : [e.x - w / 2, own.y + own.h + 4]);
      const area = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) + 2) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) + 2);
      let best = null, bestCost = Infinity;
      for (const [sx, sy] of spots) {
        const r = { x: clampX(sx), y: clampY(sy), w, h: h + 2 };
        const cost = labels.reduce((c, b) => c + area(r, b) * 2, 0) + bodies.reduce((c, b) => c + area(r, b), 0) + area(r, own) * 3;
        if (cost < bestCost) { best = r; bestCost = cost; }
        if (cost === 0) break;
      }
      p.labelBox = best;
      trace("label", { id: e.id, unit: p.unit, x: best.x, y: best.y, cost: bestCost });
    }
    // The content can change size (tones fill in syllables): keep the label centred where it was placed.
    const x = clampX(p.labelBox.x + p.labelBox.w / 2 - w / 2);
    const top = p.labelBox.y;
    p.labelBox = { x, y: top, w, h: h + 2 };
    // While a character is being written, the labels it can still be have a green edge (the marked one stays
    // gold) and the others dim. Otherwise an elite's labels have a red edge until marked, a special spirit's a
    // violet one.
    const writing = WRITES && !!fits, still = writing && fits.has(p.q.c);
    hzAlpha = writing && !still ? 0.35 : 1;
    g.globalAlpha = hzAlpha;
    box(x, top, w, h, isFocus ? "#2e2357" : "#1a1436", isFocus ? C.gold : still ? C.ok : e.rare ? "#b48cff" : e.parts.length > 1 ? C.red : C.panelEdge);
    let cy = top + 2;
    for (const l of lines) {
      const lh = lineH(l), mid = cy + lh / 2;
      if (l.kind === "word" || l.kind === "hanzi") {
        const x0 = Math.round(x + w / 2 - (p.chars.length * CELL) / 2);
        p.chars.forEach((c, j) => {
          const cx = x0 + j * CELL + CELL / 2;
          if (l.kind === "hanzi") hz(c, cx, mid, C.white);
          else if (j === p.target && MODE === "read") { g.fillStyle = "#6b2a2a"; g.fillRect(cx - 8, mid - 8, 16, 16); hz(c, cx, mid, C.gold); }
          else if (j === p.target) { g.strokeStyle = C.gold; g.lineWidth = 1; g.strokeRect(Math.round(cx - 7) + 0.5, Math.round(mid - 7) + 0.5, 14, 14); }
          else if (MODE === "listen" && p.word.a) { g.fillStyle = "#4a3f6b"; g.fillRect(Math.round(cx - 5), Math.round(mid - 5), 11, 11); }
          else hz(c, cx, mid, C.white);
        });
      } else if (l.kind === "syl") pinyin(sylText, x + w / 2, mid, C.white);
      else if (l.kind === "pinyin") pinyin(l.s, x + w / 2, mid, "#c9bfe6");
      else text(l.s, x + w / 2, mid, "#c9bfe6");
      cy += lh;
    }
    // time left (an elite's labels share one timer)
    const frac = Math.max(0, Math.min(1, e.left / e.total));
    g.fillStyle = "#0c0820"; g.fillRect(x, top + h, w, 2);
    g.fillStyle = frac < 0.3 ? C.danger : frac < 0.6 ? C.gold : C.ok; g.fillRect(x, top + h, Math.round(w * frac), 2);
    g.globalAlpha = 1; hzAlpha = 1;
    // the marker over the demon; an elite's marked label is told by its gold edge alone
    if (isFocus && e.parts.length === 1) { g.fillStyle = C.gold; const ax = Math.round(e.x), ay = e.fly ? Math.round(e.y - mh / 2 - 6) : top - 6; g.fillRect(ax - 2, ay, 5, 1); g.fillRect(ax - 1, ay + 1, 3, 1); g.fillRect(ax, ay + 2, 1, 1); }
  };
  const stripTone = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, (m) => (m === "̈" ? m : "")).normalize("NFC");

  // The sage, from behind: idle and breathing; arm up while you write; striking toward a demon; reeling.
  const drawHero = () => {
    const h = HEROES[hero], pic = img[`hero:${hero}`];
    if (!h || !pic) return;
    let name = `idle-${1 + (Math.floor(t * 3) % 4)}`;
    if (phase === "play" && (MODE === "tones" ? pen : WRITES && (pen || strokes.length))) name = pen ? "cast-2" : "cast-1";
    if (morph) name = "cast-2";
    if (act) name = act.frame;
    const fi = Math.max(0, h.frames.indexOf(name));
    const x = Math.round(HERO.x - h.w / 2), y = Math.round(HERO.y - h.h + (act?.frame === "hurt" ? 2 : 0));
    g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(Math.round(HERO.x - h.w * 0.25), HERO.y - 1, Math.round(h.w * 0.5), 2);
    g.drawImage(pic, fi * h.w, 0, h.w, h.h, x, y, h.w, h.h);
  };
  const drawMenu = () => {
    g.fillStyle = "rgba(12,8,32,0.9)"; g.fillRect(0, TOP, NW, NH - TOP);
    const oy = Math.round(DY / 2);
    text("CHOOSE YOUR SAGE", NW / 2, 80 + oy, C.gold, "center", 12);
    text("Tap one; tap anywhere else to go back", NW / 2, 98 + oy, C.dim);
    if (canLeave()) {
      // leave full screen: four corner arrows pointing in
      const c = heroCard(Object.keys(HEROES).length), cx = c.x + c.w / 2, cy = c.y + 38;
      box(c.x, c.y, c.w, c.h, "#1a1436", C.panelEdge);
      g.fillStyle = C.white;
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        // the arrow's tip near the middle, its head's two arms and its shaft going out to the corner
        const tx = cx + sx * 4, ty = cy + sy * 4;
        for (let k = 0; k <= 7; k++) { g.fillRect(tx + sx * k - 1, ty - 1, 2, 2); g.fillRect(tx - 1, ty + sy * k - 1, 2, 2); }
        for (let k = 0; k <= 12; k++) g.fillRect(tx + sx * k - 1, ty + sy * k - 1, 2, 2);
      }
      text("LEAVE", cx, c.y + c.h - 21, C.white);
      text("FULL SCREEN", cx, c.y + c.h - 9, C.white);
    }
    Object.entries(HEROES).forEach(([id, h], i) => {
      const c = heroCard(i), on = id === hero, pic = img[`hero:${id}`];
      box(c.x, c.y, c.w, c.h, on ? "#2e2357" : "#1a1436", on ? C.gold : C.panelEdge);
      if (pic) { const k = Math.min(1, (c.h - 26) / h.h); g.drawImage(pic, 0, 0, h.w, h.h, Math.round(c.x + c.w / 2 - (h.w * k) / 2), Math.round(c.y + 6), Math.round(h.w * k), Math.round(h.h * k)); }
      text(h.name.toUpperCase(), c.x + c.w / 2, c.y + c.h - 9, on ? C.gold : C.white);
    });
  };

  // The world's picture (9:16) stands on the ground. A taller screen has more sky above it: each column of the
  // picture's top rows carried up, fading into the night, made once per height.
  let sky = null;
  const drawBg = () => {
    if (!img.bg) return;
    if (DY > 0) {
      if (!sky || sky.h !== DY || sky.bg !== img.bg) {
        const c = document.createElement("canvas"); c.width = NW; c.height = DY;
        const m = c.getContext("2d"), probe = document.createElement("canvas"); probe.width = NW; probe.height = 4;
        const pm = probe.getContext("2d"); pm.drawImage(img.bg, 0, 0, NW, 480);
        const top = pm.getImageData(0, 0, NW, 4).data, night = [0x15, 0x10, 0x32], col = [];
        for (let x = 0; x < NW; x++) {
          const sum = [0, 0, 0]; let n = 0;
          for (let dx = -5; dx <= 5; dx++) { const xx = Math.max(0, Math.min(NW - 1, x + dx)); for (let y = 0; y < 4; y++) { const i = (y * NW + xx) * 4; sum[0] += top[i]; sum[1] += top[i + 1]; sum[2] += top[i + 2]; n++; } }
          col.push(sum.map((v) => v / n));
        }
        // Higher up, each column blends into the row's average colour, so a bright stalk or roof edge at the
        // picture's top doesn't become a stripe across the sky.
        const avg = [0, 1, 2].map((k) => col.reduce((s, c) => s + c[k], 0) / NW);
        const d = m.createImageData(NW, DY), a = d.data, BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
        for (let y = 0; y < DY; y++) for (let x = 0; x < NW; x++) {
          const s = Math.min(1, (DY - y) / 24);
          // a little dithering, so the fade has pixel steps like the art
          const f = Math.min(1, Math.pow((DY - y) / Math.max(DY, 60), 0.8) + (BAYER[(y % 4) * 4 + (x % 4)] / 16 - 0.5) * 0.08), i = (y * NW + x) * 4;
          for (let k = 0; k < 3; k++) { const b = col[x][k] + (avg[k] - col[x][k]) * s; a[i + k] = Math.round(b + (night[k] - b) * Math.max(0, f)); }
          a[i + 3] = 255;
        }
        m.putImageData(d, 0, 0);
        sky = { h: DY, bg: img.bg, c };
      }
      g.drawImage(sky.c, 0, 0);
    }
    g.drawImage(img.bg, 0, DY, NW, 480);
  };

  // ---------------------------------------------------------------- draw
  let scale = 1;
  const draw = () => {
    if (phase === "result") return drawResult();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = false;
    g.fillStyle = C.night; g.fillRect(0, 0, NW, NH);
    shakeOff = [0, 0]; HZ = [];
    if (shake > 0.3) { shakeOff = [Math.round((Math.random() - 0.5) * shake), Math.round((Math.random() - 0.5) * shake)]; g.translate(shakeOff[0], shakeOff[1]); }
    drawBg();
    const f = phase === "play" ? focus() : null;
    // far to near: walkers by depth, flyers above them; a demon rushing the sage comes over him
    const order = enemies.slice().sort((a, b) => (a.fly === b.fly ? a.y - b.y : a.fly ? 1 : -1));
    for (const e of order) if (e.state !== "attack") sprite(e);
    drawHero();
    for (const e of order) if (e.state === "attack") sprite(e);
    for (const e of enemies.slice().sort((a, b) => a.id - b.id)) for (const p of e.parts) label(p, p === f);
    for (const m of embers) { const a = Math.min(1, m.t * 2) * Math.max(0, 1 - m.t / m.life); g.globalAlpha = a * (Math.sin(m.t * 9 + m.ph) > -0.6 ? 1 : 0.3); g.fillStyle = m.c; g.fillRect(Math.round(m.x), Math.round(m.y), 1, 1); }
    g.globalAlpha = 1;
    for (const b of bits) { g.globalAlpha = Math.max(0, 1 - b.t / b.life); g.fillStyle = b.c; g.fillRect(Math.round(b.x), Math.round(b.y), 2, 2); }
    g.globalAlpha = 1;
    for (const s of talis) if (!(s.wait > 0)) { box(s.x - 4, s.y - 7, 9, 14, C.gold, C.red); text(Array.from(s.text)[0], s.x + 0.5, s.y + 0.5, C.ink, "center", 12); }
    for (const fl of floats) { g.globalAlpha = Math.max(0, 1 - fl.t); text(fl.text, fl.x, fl.y - fl.t * 16, C.gold); g.globalAlpha = 1; }

    // ink over the scene: hints, rejected strokes, your strokes, the pen
    if (phase === "play" && !menu) {
      if (WRITES && hintLive(ghost) && DATA[ghost.p.q.c]) {
        // Hints: the strokes still to come in pale chalk, the one being shown in solid red with a gold brush
        // tip. The full character starts at once with your next stroke (not the ones already written).
        const S2 = DATA[ghost.p.q.c].s, HINT_PER = 0.6;
        // a dark band under every hint line, so it reads on any world (red on the lava, chalk on the clouds)
        const line = (pts, color) => { dotLine(pts, "rgba(20,16,28,0.6)", 6); dotLine(pts, color, 4); };
        const shown = (pts, u) => {
          const k = Math.max(2, Math.round(u * pts.length)), part = pts.slice(0, k);
          line(part, C.danger);
          const tip = part[part.length - 1]; g.fillStyle = C.gold; g.fillRect(Math.round(tip[0]) - 2, Math.round(tip[1]) - 2, 5, 5);
        };
        if (ghost.all) {
          const left = S2.length - strokes.length, el = (performance.now() - ghost.all) / 1000;
          const cyc = (el % (left * HINT_PER + 1)) / HINT_PER;
          S2.forEach((st, i) => {
            if (i < strokes.length) return;
            const pts = KM.resample(st, 20).map(DEFAULT_INV), u = cyc - (i - strokes.length);
            if (u >= 1) line(pts, "rgba(255,90,78,0.8)");
            else if (u > 0) shown(pts, u);
            else line(pts, "rgba(255,244,220,0.5)");
          });
        } else if (ghost.idx < S2.length) {
          const pts = KM.resample(S2[ghost.idx], 20).map(DEFAULT_INV), u = Math.min(1, (ghost.t % 1.6) / 0.6);
          line(pts, "rgba(255,244,220,0.5)");
          shown(pts, u);
        }
      }
      if (MODE === "tones" && hintLive(ghost) && ghost.p === f) {
        const want = ghost.p.word.say?.[ghost.p.syl] ?? ghost.p.word.tones?.[ghost.p.syl];
        const sx0 = SLATE.x - SLATE.size / 2, sy0 = SLATE.y - SLATE.size / 2;
        const pts = TONE.shape(want).map(([u, v]) => [sx0 + 20 + u * (SLATE.size - 40), sy0 + 35 + v * 70]);
        if (pts.length) dotLine(pts.length > 1 ? pts : [pts[0]], `rgba(195,58,44,${0.45 + 0.3 * Math.sin(ghost.t * 5)})`, 4);
      }
      for (const fl of fails) { g.globalAlpha = Math.max(0, 1 - fl.t / 0.6); inkPaths([flatPts(fl.s)], C.danger, "#2a1030"); g.globalAlpha = 1; }
      // Your strokes; one just accepted glows cinnabar with a gold rim for a moment.
      const mine = [], fresh = [], nowMs = performance.now();
      if (WRITES) for (const st of strokes) { const age = st.endedAt ? (nowMs - st.endedAt) / 1000 : 1; (age < PULSE ? fresh : mine).push({ pts: flatPts(st), age, ts: st.ts }); }
      if (pen && MODE !== "read") mine.push({ pts: flatPts(pen), live: true, ts: pen.ts });
      if (mine.length) inkPaths(mine);
      if (fresh.length) inkPaths(fresh, C.red, C.gold);
      if (morph) {
        const u = Math.min(1, morph.t / MORPH.slide), k = u * u * (3 - 2 * u);
        const blink = morph.t > MORPH.slide && Math.floor((morph.t - MORPH.slide) / 0.06) % 2 === 0;
        inkPaths(morph.to.map((to, i) => { const from = morph.from[i] ?? to; return to.map((p, j) => [from[j][0] + (p[0] - from[j][0]) * k, from[j][1] + (p[1] - from[j][1]) * k]); }), blink ? C.red : meta.ink);
      }
    }

    // The bottom bar is an ink band: one black brushstroke, light words and icons on it, no boxes. Clear (an
    // eraser), the marked demon's meaning, the hint; in read mode its three readings between thin strokes.
    g.setTransform(1, 0, 0, 1, 0, 0);
    inkBand();
    const mid = BAR + 17;
    if (MODE === "read") {
      const opts = f && phase === "play" ? f.opts || [] : [];
      const size = opts.length && opts.every((o) => pinyinW(o.p, 24) <= 62) ? 24 : 12;
      OPTS.forEach((b, i) => {
        if (i) dotLine([[b.x - 34, BAR + 8], [b.x - 35, mid], [b.x - 34, NH - 6]], "rgba(244,234,210,0.25)", 1);
        const o = opts[i];
        if (!o) return;
        const glow = ghost && ghost.p === f && o.ok && Math.floor(ghost.t * 4) % 2 === 0;
        pinyin(o.p, b.x, mid, o.out ? INK_DIM : glow ? C.gold : INK_LIGHT, o.out ? INK_DIM : C.gold, "center", size);
        if (o.out) dotLine([[b.x - 22, mid + 6], [b.x + 22, mid - 6]], C.red, 3);
      });
    } else {
      if (WRITES) eraser(22, mid, clearFlash > 0 ? C.gold : strokes.length ? INK_LIGHT : INK_DIM);
      // what the marked demon's word means
      if (f && phase === "play") {
        const gloss = MODE === "listen" && f.word.a && ENC.id !== "trail" && ENC.id !== "road" ? "" : (f.word.en || [])[0] || "";
        const room = NW - 2 * 48, big = textW(gloss, 24) <= room;
        const max = Math.floor(room / 6), shown = big || gloss.length <= max ? gloss : gloss.slice(0, max - 1) + "…";
        text(shown, NW / 2, mid, INK_LIGHT, "center", big ? 24 : 12);
      }
    }
    text("?", NW - 20, mid, HINTS ? INK_LIGHT : INK_DIM, "center", 24);

    // HUD
    g.fillStyle = "rgba(12,8,32,0.85)"; g.fillRect(0, 0, NW, 22); g.fillStyle = C.panelEdge; g.fillRect(0, 22, NW, 1);
    for (let i = 0; i < 3; i++) heart(6 + i * 10, 8, i < hearts);
    text("封", 44, 11, C.red, "left");
    const tally = `${log.filter((e) => e[4] !== 2).length}/${KIND === "tower" ? view.planned : queue.length}`;
    text(tally, 58, 11, C.white, "left");
    if (retries) text(`+${retries}`, 62 + textW(tally), 11, C.dim, "left");
    for (let i = 0; i < QI_FULL; i++) { g.fillStyle = i < qiBar ? C.gold : "#3a2f55"; g.fillRect(QI.x + i * 7, 9, 5, 5); }
    const full = qiBar >= QI_FULL;
    if (full && Math.floor(t * 4) % 2 === 0) { g.fillStyle = C.gold; g.fillRect(QI.x + 38, 3, 16, 17); }
    text("雷", QI.x + 46, 11, full ? C.red : "#3a2f55");
    if (REC) { if (Math.floor(t * 2) % 2 === 0) { g.fillStyle = C.danger; g.fillRect(QI.x + 66, 9, 5, 5); } text("REC", QI.x + 74, 11, C.danger, "left"); }
    // the settings gear: a ring with eight teeth
    { const cx = GEAR.x + GEAR.w / 2, cy = 11, col = menu ? C.gold : C.white; g.fillStyle = col;
      for (const [dx, dy] of [[0, -5], [0, 5], [-5, 0], [5, 0], [-4, -4], [4, -4], [-4, 4], [4, 4]]) g.fillRect(cx + dx - 1, cy + dy - 1, 2, 2);
      for (let a = 0; a < 16; a++) { const r = 3.2; g.fillRect(Math.round(cx + Math.cos(a / 16 * 6.283) * r) - 0.5, Math.round(cy + Math.sin(a / 16 * 6.283) * r) - 0.5, 1, 1); } }
    g.fillStyle = sfx.on ? C.white : C.dim; g.fillRect(NW - 20, 9, 2, 4); g.fillRect(NW - 18, 7, 2, 8); g.fillRect(NW - 16, 5, 1, 12);
    if (sfx.on) { g.fillRect(NW - 13, 8, 1, 6); g.fillRect(NW - 11, 6, 1, 10); } else { g.fillStyle = C.danger; for (let k = 0; k < 6; k++) { g.fillRect(NW - 14 + k, 8 + k, 1, 1); g.fillRect(NW - 14 + k, 13 - k, 1, 1); } }
    if (boss && boss.state !== "dying" && (phase === "play" || phase === "paused")) {
      // the boss's strength: what's left of the run
      const frac = Math.min(1, (remaining() + (boss.state === "sealed" ? 0 : 1)) / Math.max(1, bossTotal));
      text("黑熊精", 6, 31, C.danger, "left");
      box(44, 27, NW - 50, 7, "#0c0820", C.panelEdge);
      g.fillStyle = frac < 1 / 3 ? C.danger : frac < 2 / 3 ? C.gold : C.ok; g.fillRect(45, 28, Math.round((NW - 52) * frac), 5);
    }
    // (a toast can carry a reading, as in "jī IS 机": its tone marks are drawn like everywhere else)
    if (toast) { g.globalAlpha = Math.min(1, 3 * (1.4 - toast.t)); const w = pinyinW(toast.text) + 8; const ty = boss ? 38 : 26; box(NW / 2 - w / 2, ty, w, 14, "#2a1030", C.danger); pinyin(toast.text, NW / 2, ty + 7, C.white, C.danger); g.globalAlpha = 1; }
    if (redFlash > 0) { g.fillStyle = `rgba(255,40,40,${redFlash * 0.3})`; g.fillRect(0, 0, NW, NH); }
    if (bolt > 0) {
      g.fillStyle = `rgba(255,250,220,${Math.min(0.6, bolt * 1.4)})`; g.fillRect(0, TOP, NW, BAR - TOP);
      for (const e of live()) { let x = e.x, y = TOP; while (y < e.y - 10) { const nx = x + Math.round((Math.random() - 0.5) * 10); dotLine([[x, y], [nx, y + 8]], C.white, 2); x = nx; y += 8; } }
    }
    overlays();
    if (menu && !meta.isOpen) drawMenu();

    present(phase === "play" && !menu);
  };
  // Up to the screen, hard-edged; then the hanzi (labels, result chips) at full resolution.
  const present = (sharp) => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(low, 0, 0, canvas.width, canvas.height);
    if (!sharp) return;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (const h of HZ) { ctx.font = `${Math.round((h.size ?? 15) * scale)}px "HD Kai", "Kaiti SC", "KaiTi", "Noto Serif CJK SC", serif`; ctx.fillStyle = h.color; ctx.globalAlpha = h.a ?? 1; ctx.fillText(h.c, h.x * scale, h.y * scale + scale * 0.5); }
    ctx.globalAlpha = 1;
  };

  const overlays = () => {
    // the veil over the scene, then the words in its middle
    const veil = (a) => { g.fillStyle = `rgba(12,8,32,${a})`; g.fillRect(0, TOP, NW, BAR - TOP); g.translate(0, Math.round(DY / 2)); };
    if (phase === "title") {
      veil(0.78);
      text("汉字道士", NW / 2, 70, C.gold, "center", 24);
      text("HANZI DAOSHI", NW / 2, 92, C.white);
      text(view.title || "", NW / 2, 112, C.white);
      if (WORLD) text(WORLD.name.toUpperCase(), NW / 2, 128, "#c9bfe6");
      text({ write: "WRITE THE MISSING CHARACTERS", tones: "DRAW THE TONES YOU HEAR", read: "READ THE MARKED CHARACTERS", listen: "WRITE WHAT YOU HEAR" }[MODE], NW / 2, 146, C.gold);
      const lines = {
        write: ["Demons gather, each with a word", "missing one character. Write it", "anywhere: your sage strikes its", "demon. Don't let the timers run out."],
        tones: ["Each demon calls out a word. Draw", "the tone of each syllable of the", "marked one before its time runs out."],
        read: ["Each demon brings a word with one", "character marked. Pick the marked", "demon's reading at the bottom", "before its time runs out."],
        listen: ["Each demon calls out its word as", "it lands. Write the marked character", "anywhere: your sage strikes its", "demon. Tap a demon to hear it again."],
      }[MODE];
      if (KIND === "boss") lines.splice(0, lines.length, "The Black Bear Spirit carries the", "words one at a time. Answer each", "before its time runs out: the last", "talisman brings it down.");
      lines.forEach((l, i) => text(l, NW / 2, 168 + i * 14, "#c9bfe6"));
      text(ENC.name || "", NW / 2, 238, C.gold);
      if (view.reason) text(view.reason.length > 40 ? view.reason.slice(0, 39) + "…" : view.reason, NW / 2, 252, C.dim);
      if (!ready) text(loadErr ? "COULDN'T LOAD" : "LOADING…", NW / 2, 290, loadErr ? C.danger : C.dim);
      else if (Math.floor(t * 2) % 2 === 0) text("TAP OR PRESS A KEY", NW / 2, 290, C.white);
      text(KIND === "boss" ? `THE BLACK BEAR SPIRIT · ${queue.length} TALISMANS` : KIND === "tower" ? `THE TOWER · AIM FOR ${view.planned}` : `${queue.length} DEMONS · ${MAX_ON} AT A TIME`, NW / 2, 312, C.dim);
    } else if (phase === "paused") {
      veil(0.7); text("PAUSED", NW / 2, 160, C.white, "center", 24); text("TAP OR PRESS A KEY", NW / 2, 186, C.dim);
    } else if (phase === "over" || (phase === "done" && died)) {
      veil(Math.min(0.88, endT * 1.4));
      if (endT > 0.5) {
        text("YOU FELL", NW / 2, 110, C.danger, "center", 24);
        text(`${log.length} SEALED`, NW / 2, 136, C.white);
        if (died) { text(died, NW / 2, 176, C.white, "center", 24); const d = MODE !== "tones" ? DATA[died] : null; if (d) text(`${(d.p || []).join(", ")}`, NW / 2, 200, C.gold); }
      }
    } else if (phase === "won" || phase === "done") {
      veil(Math.min(0.85, endT * 1.4));
      if (endT > 0.4) { text("封", NW / 2, 120, C.gold, "center", 24); text("THE COURTYARD IS SEALED", NW / 2, 150, C.white); text(`${log.length} TALISMANS · ${log.filter((e) => !e[2] && !e[3]).length} CLEAN`, NW / 2, 168, "#c9bfe6"); }
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
  };

  // ---------------------------------------------------------------- the result screen
  // Once the run is graded (or when a graded card is opened again), the scene shows how it went: the score
  // against the pass mark, the numbers, what got you, the characters that gave trouble and everything sealed.
  // Tap a character for its reading and meaning, and to hear its word. Etude's Next and Go again sit outside.
  let RES = null;
  const showResult = (r) => {
    const d = r?.grade?.details ?? {}, a = r?.answer ?? {};
    const rlog = Array.isArray(d.log) ? d.log : Array.isArray(a.log) ? a.log : [];
    const died = d.died ?? a.died ?? null;
    const earned = phase === "done" ? meta.award(log, Number(r?.grade?.score) || 0, !died) : null;
    meta.resultScreen(earned);
    if (earned != null && earned > 0) chip.coin();
    RES = { score: Number(r?.grade?.score) || 0, d, log: rlog, ms: Number(a.ms) || rlog.reduce((x, e) => x + e[1], 0), died, won: !died && rlog.length > 0, hits: [], pick: null };
    enemies.length = 0; talis.length = 0; ghost = null; strokes = []; fits = null; dropPen("result"); menu = false; act = null; morph = null; toast = null;
    phase = "result"; quietUntil = Math.max(quietUntil, performance.now() + 600);
    trace("result", { score: RES.score, sealed: rlog.length });
  };
  // The word to say for a character (or, in tones mode, the word itself): one with a recording when there is one.
  const wordFor = (u) => {
    const all = [...words, ...review], has = (w) => (MODE === "tones" ? w.w === u : Array.from(w.w).includes(u));
    return all.find((w) => has(w) && w.a) ?? all.find(has) ?? null;
  };
  const pickUnit = (u) => {
    RES.pick = u; chip.blip(1);
    const w = MODE === "tones" || Array.from(String(u)).length !== 1 ? wordFor(u) : { w: u, a: DATA[u]?.a ?? null };
    if (w?.a && sfx.on) say(w);
    trace("pick", { u, said: !!w?.a });
  };
  const fmtTime = (ms) => { const s = Math.round(ms / 1000); return s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  const drawResult = () => {
    const R = RES, d = R.d, hits = (R.hits = []);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = false;
    HZ = []; shakeOff = [0, 0];
    g.fillStyle = C.night; g.fillRect(0, 0, NW, NH);
    drawBg();
    for (const m of embers) { g.globalAlpha = Math.min(1, m.t * 2) * Math.max(0, 1 - m.t / m.life); g.fillStyle = m.c; g.fillRect(Math.round(m.x), Math.round(m.y), 1, 1); }
    g.globalAlpha = 1;
    g.fillStyle = "rgba(12,8,32,0.8)"; g.fillRect(0, 0, NW, NH);
    // the top bar: the game and the item
    g.fillStyle = "rgba(12,8,32,0.9)"; g.fillRect(0, 0, NW, 22); g.fillStyle = C.panelEdge; g.fillRect(0, 22, NW, 1);
    text("汉字道士", 6, 11, C.gold, "left");
    const title = view.title || "";
    text(title.length > 24 ? title.slice(0, 23) + "…" : title, NW - 6, 11, "#c9bfe6", "right");

    // how it ended
    const n = R.log.length;
    if (!n) text("NOTHING SEALED", NW / 2, 44, C.dim, "center", 24);
    else if (R.died) text("YOU FELL", NW / 2, 44, C.danger, "center", 24);
    else text("封", NW / 2, 44, C.gold, "center", 24);
    const nm = (WORLD?.name || "Temple Courtyard").toUpperCase(), place = /^THE |,/.test(nm) ? nm : `THE ${nm}`;
    const sub = KIND === "tower" ? `THE TOWER · ${n} SEALED`
      : KIND === "boss" ? (R.won ? "THE BLACK BEAR SPIRIT FALLS" : "THE BLACK BEAR SPIRIT STANDS")
      : R.won ? `${place} IS SEALED` : n ? "THE DEMONS BROKE THROUGH" : "THE DEMONS GOT THROUGH";
    text(sub, NW / 2, 64, C.white);

    // the score, with the pass mark
    const pass = Math.min(1, Math.max(0.5, Number(view.pass) || 0.85)), sc = Math.max(0, Math.min(1, R.score)), ok = sc >= pass;
    text("SCORE", 14, 82, C.dim, "left");
    text(`${Math.round(sc * 100)}%`, NW - 14, 82, ok ? C.ok : C.white, "right");
    const bx = 14, bw = NW - 28, by = 90;
    box(bx, by, bw, 8, "#0c0820", C.panelEdge);
    g.fillStyle = ok ? C.ok : sc >= pass * 0.6 ? C.gold : C.danger; g.fillRect(bx + 1, by + 1, Math.round((bw - 2) * sc), 6);
    g.fillStyle = C.white; g.fillRect(bx + Math.round(bw * pass), by - 2, 1, 12);
    const reached = R.log.filter((e) => e[4] !== 2).length;
    text(KIND === "tower" ? `REACHED ${reached} · AIMING FOR ${view.planned}` : ok ? (KIND === "boss" ? "LEVEL CHECK PASSED" : "PASSED") : `UNDER THE ${Math.round(pass * 100)}% PASS MARK`, NW / 2, 108, ok ? C.ok : C.dim);

    // the numbers
    const per = d.perChar == null ? "–" : `${Number(d.perChar).toFixed(1)} s`, clean = d.clean == null ? "–" : `${Math.round(d.clean)}%`;
    const tiles = MODE === "tones"
      ? [["SEALED", d.sealed ?? n], ["TONES OK", d.tones == null ? "–" : `${Math.round(d.tones)}%`], ["STREAK", d.maxCombo ?? "–"], ["TIME", fmtTime(R.ms)]]
      : [["SEALED", d.sealed ?? n], [MODE === "read" ? "PER READ" : "PER CHAR", per], [MODE === "read" ? "1ST TRY" : "CLEAN", clean], ["TIME", fmtTime(R.ms)]];
    tiles.forEach(([k, v], i) => {
      const x = 9 + i * 64;
      box(x, 156, 60, 32, "#1a1436", C.panelEdge);
      text(k, x + 30, 165, C.dim);
      text(String(v), x + 30, 179, C.white);
    });
    const encName = ENC.name ? ENC.name.toUpperCase() : "";
    text([encName, KIND === "boss" ? "" : place.replace(/^THE /, "")].filter(Boolean).join(" · "), NW / 2, 200, "#c9bfe6");

    // characters: a chip each, tappable
    const chipAt = (u, x, y, w, h, size, color, fill = "#1a1436", edge = C.panelEdge) => {
      const on = R.pick === u;
      box(x, y, w, h, on ? "#2e2357" : fill, on ? C.gold : edge);
      const cs = Array.from(u), step = size + 1;
      cs.forEach((c, j) => hz(c, x + w / 2 - ((cs.length - 1) * step) / 2 + j * step, y + Math.min(h, size + 8) / 2 + 1, color, size));
      hits.push({ x, y, w, h, u });
    };
    const flow = (list, y0, maxY, w1, h, gap, draw) => {
      let x = 14, y = y0, shown = 0;
      for (const it of list) {
        const w = w1(it);
        if (x + w > NW - 14) { x = 14; y += h + gap; }
        if (y + h > maxY) break;
        draw(it, x, y, w); x += w + gap; shown++;
      }
      return { shown, bottom: y + h };
    };
    const LIMIT = BAR - 104; // the sage stands below
    let y = 220;
    const section = (title) => { text(title, 14, y, C.gold, "left"); y += 9; };
    if (R.died) {
      section("WHAT GOT YOU");
      const w = 12 + Array.from(R.died).length * 25;
      chipAt(R.died, 14, y, w, 32, 24, C.white, "#3a1430", C.danger);
      const info = DATA[R.died] && MODE !== "tones" ? DATA[R.died] : null;
      const wd = wordFor(R.died);
      pinyin(info ? (info.p || []).join(", ") : wd?.p || "", 22 + w, y + 10, C.gold, C.red, "left");
      const gloss = (info?.en || wd?.en || [])[0] || "";
      const max = Math.floor((NW - 30 - w) / 6);
      text(gloss.length > max ? gloss.slice(0, max - 1) + "…" : gloss, 22 + w, y + 24, "#c9bfe6", "left");
      y += 40;
    }
    const seen = new Set(), hard = R.log.filter((e) => (e[2] > 0 || e[3]) && !seen.has(e[0]) && seen.add(e[0]));
    if (hard.length && y + 47 <= LIMIT) {
      section("NEEDED A SECOND TRY OR A HINT");
      const cw = (e) => 10 + Array.from(e[0]).length * 19;
      const r = flow(hard, y, Math.min(LIMIT, y + 2 * 42 + 4), (e) => Math.max(30, cw(e)), 38, 4, (e, x, yy, w) => {
        chipAt(e[0], x, yy, w, 38, 18, C.white);
        text(e[3] ? "HINT" : `${e[2]}×`, x + w / 2, yy + 31, e[3] ? C.gold : C.danger);
      });
      if (r.shown < hard.length) text(`+${hard.length - r.shown}`, NW - 14, y - 5, C.dim, "right");
      y = r.bottom + 12;
    }
    if (n && y + 28 < LIMIT) {
      section("SEALED WITH");
      const trouble = new Set(hard.map((e) => e[0]));
      const cw = (e) => 4 + Array.from(e[0]).length * 13;
      const r = flow(R.log, y, LIMIT, cw, 18, 2, (e, x, yy, w) => chipAt(e[0], x, yy, w, 18, 13, trouble.has(e[0]) ? "#ff8f80" : e[4] ? C.dim : C.white));
      if (r.shown < n) text(`+${n - r.shown}`, NW - 14, y - 5, C.dim, "right");
    }

    drawHero();

    // the bottom bar: the tapped character, or how to use the screen
    box(0, BAR, NW, NH - BAR, "#221a3d", C.panelEdge);
    if (R.pick) {
      const info = MODE !== "tones" ? DATA[R.pick] : null, wd = wordFor(R.pick);
      const cs = Array.from(R.pick);
      cs.forEach((c, j) => hz(c, 14 + j * 17, BAR + 16, C.gold, 16));
      const read = info ? (info.p || [])[0] || "" : wd?.p || "";
      const gloss = (info?.en || wd?.en || [])[0] || "";
      const x0 = 10 + cs.length * 17;
      pinyin(read, x0, BAR + 12, C.gold, C.red, "left");
      const max = Math.floor((NW - x0 - 8) / 6);
      text(gloss.length > max ? gloss.slice(0, max - 1) + "…" : gloss, x0, BAR + 24, C.white, "left");
    } else if (n) text(sfx.hasVoice?.() && sfx.on ? "TAP A CHARACTER TO HEAR IT" : "TAP A CHARACTER FOR ITS MEANING", NW / 2, BAR + 16, C.dim);
    present(true);
  };

  // ---------------------------------------------------------------- loop, sizing
  // The card's width. In focus mode (etude.screen.height) the game fills the screen: as tall as the screen's
  // shape allows (9:16 to about 9:21), then as wide as fits.
  const resize = () => {
    // Never while a stroke is being written (the toolbar of a phone's browser can slide meanwhile): the
    // coordinates would move under the finger. It's done when the stroke ends.
    if (pen) { resizeLater = true; return; }
    // Fitting the screen (focus mode): only the game, no heading or help text around it.
    document.body.classList.toggle("hd-fit", !!etude.screen?.height);
    const rw = etude.root.clientWidth || NW * S, sh = etude.screen?.height;
    let cw, nh = 480;
    if (sh) {
      const other = document.body.getBoundingClientRect().height - stage.getBoundingClientRect().height;
      const room = Math.max(240, sh - other);
      nh = Math.max(480, Math.min(640, Math.floor((NW * room) / rw)));
      cw = Math.min(rw, (room * NW) / nh);
    } else cw = Math.min(rw, NW * S);
    if (nh !== NH) layout(nh);
    cw = Math.floor(cw);
    const ch = Math.floor((cw * NH) / NW), dpr = window.devicePixelRatio || 1;
    stage.style.maxWidth = `${cw}px`;
    canvas.style.width = `${cw}px`; canvas.style.height = `${ch}px`;
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    scale = canvas.width / NW;
    trace("resize", { cw, ch, dpr, screen: etude.screen?.height ?? null });
    draw();
  };
  new ResizeObserver(resize).observe(etude.root);
  etude.onScreen?.(resize);
  resize();
  let last = performance.now(), running = true;
  let lastPhase = phase, perfAt = 0, frames = 0, longFrames = 0, worst = 0, snapAt = 0;
  const loop = (now) => {
    if (!running) return;
    const raw = now - last;
    const dt = Math.min(0.05, raw / 1000); last = now;
    if (REC) {
      // frame timing in 5-second windows, a snapshot of the game every 10 seconds, every phase change
      frames++; if (raw > 50) longFrames++; worst = Math.max(worst, raw);
      if (now - T0 - perfAt >= 5000) { REC.perf.push([Math.round(now - T0), frames, longFrames, Math.round(worst)]); perfAt = now - T0; frames = longFrames = worst = 0; }
      if (phase !== lastPhase) { trace("phase", { from: lastPhase, to: phase }); lastPhase = phase; liveSnap(true); }
      liveSnap();
      if (phase === "play" && now - T0 - snapAt >= 10000) {
        snapAt = now - T0;
        trace("state", { demons: enemies.map((e) => [e.id, e.parts.filter((p) => !p.done).map((p) => p.unit).join("|"), e.state, Math.round(e.left * 10) / 10]), strokes: strokes.length, fits: fits ? [...fits] : null, hearts, qi: qiBar, talis: talis.length, sound: sfx.on, hint: ghost ? { id: ghost.p?.e.id ?? null, idx: ghost.idx, all: !!ghost.all, t: Math.round(ghost.t) } : null });
      }
    }
    if (!meta.isOpen) update(dt);
    draw();
    const f = phase === "play" ? focus() : null;
    stage.dataset.phase = phase; stage.dataset.sealed = log.length; stage.dataset.hearts = hearts; stage.dataset.mode = MODE;
    stage.dataset.unit = f ? f.unit : ""; stage.dataset.strokes = WRITES ? strokes.length : f ? f.syl : 0;
    stage.dataset.ready = ready ? "1" : ""; stage.dataset.qi = qiBar; stage.dataset.hero = hero ?? ""; stage.dataset.menu = menu ? "1" : "";
    stage.dataset.nearest = f ? (1 + f.e.left / 2).toFixed(2) : "";
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  // Test hooks (in the 540x720 space the tools use): the marked demon's strokes, and the tones it wants.
  stage.hd = {
    clock: () => playTime,
    // read mode: the marked demon's choices, with where to tap them
    options: () => { const f = focus(); return f?.opts ? f.opts.map((o, i) => ({ p: o.p, ok: o.ok, out: !!o.out, x: OPTS[i].x * S, y: OPTS[i].y * S })) : null; },
    ref: () => { const f = focus(); return f && WRITES && DATA[f.q.c] ? DATA[f.q.c].s.map((s) => KM.resample(s, 16).map(DEFAULT_INV).map(([x, y]) => [x * S, y * S])) : null; },
    tones: () => { const f = focus(); return f ? [f.word.say?.[f.syl], f.word.tones?.[f.syl]].filter((x) => x != null) : []; },
    W: NW * S, get H() { return NH * S; },
    // the middle of the settings menu's card i (the sages, then leaving full screen)
    heroCard: (i) => { const c = heroCard(i); return { x: (c.x + c.w / 2) * S, y: (c.y + c.h / 2) * S }; },
  };
  etude.setReady(false);
  etude.getAnswer(answer);
  // Graded: the result screen (at once, when a graded card is opened again).
  etude.onResult(showResult);
}
