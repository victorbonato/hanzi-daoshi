// The shared core of the face games (pixel/src/games/*.js): everything the demon fight (card.src.js) has besides
// the fight itself. A game calls makeCore({ ...hooks }) once and draws its own scene; the core runs the loop and owns
// the canvas and its sizing, pixel drawing, assets, sound, input, the top bar and the settings menu, pause, debug
// recording, the answer and the result screen. The API is documented in pixel/src/games/README.md.
function makeCore(opts = {}) {
  const view = etude.view || {};
  const MODE = String(view.mode || "write");
  const KIND = view.kind === "boss" || view.kind === "tower" ? view.kind : "stage";
  const ENC = view.encounter || {};
  const GAME = String(opts.name || MODE);
  const prefs = etude.prefs ?? {};
  // Hooks are read from opts each time, so a game may also set them after makeCore returns (core.hooks.draw = ...).
  const hook = (name, ...a) => (typeof opts[name] === "function" ? opts[name](...a) : undefined);

  // ---------------------------------------------------------------- the screen
  // Drawn 270 pixels wide and scaled up with hard edges. The height is 480 (9:16), or in focus mode as much as the
  // screen has room for, up to 640. The top bar ends at TOP; the game's bottom bar (opts.bar pixels high, 32 by
  // default, 0 for none) starts at BAR. DY: how much taller than 480 the screen is.
  const NW = 270, S = 2, TOP = 23;
  const BAR_H = Math.max(0, Math.round(Number(opts.bar ?? 32)) || 0);
  // opts.sages: false for a game without the player's sage on screen (only the demon fight shows it): the sages
  // aren't loaded, the menu has no sage picker, the result screen doesn't draw one.
  const SAGES = opts.sages !== false;
  let NH = 480, DY = 0, BAR = NH - BAR_H, scale = 1, M = 22; // M: 44 CSS pixels, in native pixels
  const FONT = "Pixel12";
  const px = (size = 12) => `${size}px ${FONT}, ui-monospace, monospace`;
  const C = {
    ink: "#1b1714", paper: "#efe2c2", paperDark: "#d8c39a", red: "#c33a2c", gold: "#f3c45a", white: "#fff4dc",
    dim: "#8a7f9e", night: "#151032", panel: "#221a3d", panelEdge: "#5b4a8c", ok: "#7ee08a", danger: "#ff5a4e",
    soft: "#c9bfe6", pale: "#d9cff5", card: "#1a1436", cardOn: "#2e2357", off: "#3a2f55", well: "#0c0820", violet: "#b48cff",
  };

  // ---------------------------------------------------------------- state
  let phase = "title"; // title, play, paused, won, over, done, result
  let t = 0, playTime = 0, endT = 0, quietUntil = 0, shake = 0, menu = false, started = false, ending = null;
  let ready = false, loadErr = null, fontReady = false;
  const img = {}, DATA = {}, SHEETS = {};
  let WORLD = null, WORLD_ID = null, HEROES = {};
  const KINDS = { fly: [], walk: [], elite: [], rare: [] };
  // The sage: chosen in the settings menu and kept as a card preference, shared by every card of the type.
  let hero = prefs.hero || view.hero || "2-ribbon-sage";
  // The stroke being written comes from one pointer (penId); the canvas's place on screen (penRect) and the area
  // it may draw in (penBox) are fixed for it, and a resize waits until it's done (resizeLater).
  let pen = null, penId = null, penRect = null, penBox = null, resizeLater = false;
  // Hit areas: the ones drawn last frame answer taps; this frame's are collected while drawing.
  let buttons = [], drawing = [], coreUi = false;
  let toastMsg = null, hudNow = {};
  const bits = [], floats = [];
  const log = [];
  const learnedRun = new Set();
  const learnCharacter = (c) => { if (typeof c === "string" && Array.from(c).length === 1) learnedRun.add(c); };
  const saveLearned = () => meta.saveLearned(learnedRun);
  let died = null;

  // ---------------------------------------------------------------- debug recording
  // The `debug` card preference (`etude type prefs hanzi-pixel debug=true`): everything the run does, sent with
  // the answer as `debug` so it lands in the collection's attempts (tools/debug-report.mjs reads it).
  const T0 = performance.now();
  const REC = prefs.debug ? { v: 1, started: new Date().toISOString(), env: {}, events: [], errors: [], perf: [], dropped: 0 } : null;
  const trace = (type, data) => {
    if (!REC) return;
    if (REC.events.length >= 12000) { REC.dropped++; return; }
    REC.events.push(data === undefined ? [Math.round(performance.now() - T0), type] : [Math.round(performance.now() - T0), type, data]);
  };
  const thin = (s, n = 12) => { const pts = []; for (let i = 0; i + 1 < s.length; i += 2) pts.push([s[i], s[i + 1]]); if (pts.length <= n || n < 2) return pts.slice(0, Math.max(1, n === 1 ? 1 : pts.length)).map(([x, y]) => [Math.round(x), Math.round(y)]); return Array.from({ length: n }, (_, k) => pts[Math.round((k * (pts.length - 1)) / (n - 1))]).map(([x, y]) => [Math.round(x), Math.round(y)]); };
  // A stroke as debug mode records it: every point with its time (ms from the stroke's start), at most 160.
  const rawOf = (st) => {
    const n = st.length / 2, step = Math.max(1, n / 160), out = [], t0 = st.ts?.[0] ?? 0;
    for (let k = 0; k < n; k += step) { const i = Math.floor(k); out.push([st[2 * i], st[2 * i + 1], Math.round((st.ts?.[i] ?? t0) - t0)]); }
    if (out.length < n && out.length) { const i = n - 1; out.push([st[2 * i], st[2 * i + 1], Math.round((st.ts?.[i] ?? t0) - t0)]); }
    return out;
  };
  if (REC) {
    window.addEventListener("error", (e) => { REC.errors.push({ t: Math.round(performance.now() - T0), msg: String(e.message), at: `${e.filename ?? ""}:${e.lineno ?? ""}:${e.colno ?? ""}`, stack: String(e.error?.stack ?? "").slice(0, 800) }); });
    window.addEventListener("unhandledrejection", (e) => { REC.errors.push({ t: Math.round(performance.now() - T0), msg: `unhandled rejection: ${String(e.reason?.message ?? e.reason)}`, stack: String(e.reason?.stack ?? "").slice(0, 800) }); });
    const ce = console.error.bind(console);
    console.error = (...a) => { REC.errors.push({ t: Math.round(performance.now() - T0), msg: `console.error: ${a.map(String).join(" ").slice(0, 400)}` }); ce(...a); };
  }
  // A live snapshot while recording, so a run left in the middle isn't lost: the latest events and every error, as
  // the `debugLive` card preference (about 2 KB: all of a type's preferences share 4 KB). Every 4 seconds, at
  // once on an error, and when the card is left.
  let liveAt = 0, liveErrors = 0;
  const liveSnap = (force = false) => {
    if (!REC || !etude.setPref) return;
    const now = performance.now();
    if (!force && now - liveAt < 4000 && REC.errors.length === liveErrors) return;
    liveAt = now; liveErrors = REC.errors.length;
    const snap = { at: new Date().toISOString(), item: view.title, game: GAME, mode: MODE, kind: KIND, world: WORLD_ID, hero, errors: REC.errors.slice(-4).map((e) => ({ ...e, msg: String(e.msg ?? "").slice(0, 160), stack: (e.stack || "").slice(0, 200) })), events: [] };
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

  // ---------------------------------------------------------------- canvas
  const stage = etude.$(".hd-stage"), canvas = etude.$(".hd-canvas"), ctx = canvas.getContext("2d");
  const low = document.createElement("canvas"); low.width = NW; low.height = NH;
  const g = low.getContext("2d");
  stage.dataset.game = GAME;
  if (opts.label) stage.setAttribute("aria-label", opts.label);
  if (opts.help != null) { const h = etude.$(".hd-hint"); if (h) h.innerHTML = opts.help; }

  // ---------------------------------------------------------------- the prompts
  // view.queue: { c, w, r } each (the character, its word's index in view.words, or view.review when r is 1).
  const words = view.words || [], review = view.review || [];
  const wordOf = (q) => (q.r === 1 ? review : words)[q.w] || { w: q.c, p: "", syl: [], tones: [], en: [] };
  // What the log and the grader count: the word in tones mode, else the character.
  const unitOf = (q) => (MODE === "tones" ? wordOf(q).w : q.c);
  // The tones a syllable may be drawn with: as said (sandhi) and as written.
  const tonesOf = (word, i) => [word?.say?.[i], word?.tones?.[i]].filter((x, k, a) => x != null && a.indexOf(x) === k);
  const queue = (view.queue || []).map((q) => ({ ...q }));
  let qi = 0, served = 0, retries = 0;
  const later = [];
  const prompts = {
    // The next prompt, or null when none is left. A second look comes back once its turn is due.
    next() {
      const k = later.findIndex((x) => x.after <= served);
      let q = k >= 0 ? later.splice(k, 1)[0] : qi < queue.length ? queue[qi++] : later.length ? later.shift() : null;
      if (!q && KIND === "tower" && view.queue?.length) {
        const more = view.queue.map((x) => ({ ...x }));
        for (let i = more.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [more[i], more[j]] = [more[j], more[i]]; }
        queue.push(...more);
        q = queue[qi++];
      }
      if (q) served++;
      return q;
    },
    // A prompt missed or helped comes back once, `gap` prompts later, marked retry (logged as kind 2).
    again(q, gap = 2) {
      if (!q || q.retry) return false;
      later.push({ ...q, retry: true, after: served + gap });
      retries++;
      return true;
    },
    left: () => (KIND === "tower" ? 99 : queue.length - qi + later.length),
    get total() { return KIND === "tower" ? Number(view.planned) || queue.length : queue.length; },
    get served() { return served; },
    get retries() { return retries; },
    all: queue,
  };

  // ---------------------------------------------------------------- assets
  const glyphs = new Map(); // crisp text, cached per string, size and colour (see crisp())
  const ENEMY_FRAMES = ["idle-1", "idle-2", "idle-3", "idle-4", "attack", "hurt"];
  const has = (file) => (etude.assets || []).includes(file);
  // Every asset is read with fetch(): in Etude's phone apps and web edition the card frame answers fetch() for its
  // type's assets, but an image or font given the asset URL itself finds nothing there.
  const fetchAsset = (file) => {
    if (!has(file)) return Promise.reject(new Error(`no asset ${file}`));
    return fetch(etude.asset(file)).then((r) => { if (!r.ok) throw new Error(`couldn't load ${file} (${r.status})`); return r; });
  };
  const pic = (name, file) => fetchAsset(file).then((r) => r.blob()).then((b) => new Promise((ok, bad) => { const i = new Image(); i.onload = () => { img[name] = i; ok(i); }; i.onerror = () => bad(new Error(`couldn't load ${file}`)); i.src = URL.createObjectURL(b); }));
  const font = (family, file) => fetchAsset(file).then((r) => r.arrayBuffer()).then((buf) => new FontFace(family, buf).load()).then((f) => { document.fonts.add(f); return f; });
  // The world: opts.world names one (null or false: none); else the item's pinned world, else they take turns (the
  // turn is how often this card was played), starting from a different one per stage, among those for its level.
  const pickWorld = (all) => {
    const ids = Object.keys(all);
    if (typeof opts.world === "string" && all[opts.world]) return opts.world;
    if (view.world && view.world !== "cycle" && all[view.world]) return view.world;
    const fits = (id) => !all[id].levels || all[id].levels.includes(Number(view.level));
    const normal = ids.filter((id) => !all[id].boss), open = normal.filter(fits), pool = open.length ? open : normal;
    let h = 0;
    for (const ch of String(view.chars || "")) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    return pool.length ? pool[(h + (Number(view.turn) || 0)) % pool.length] : null;
  };
  const load = async () => {
    if (typeof etude.asset !== "function") throw new Error("This version of Etude can't load card type assets; update Etude.");
    // a game's own pictures: { name: "file.png" } or { name: { file, w, h, frames } } for a sprite strip
    const extra = Object.entries(opts.images || {}).map(([name, spec]) => {
      const s = typeof spec === "string" ? { file: spec } : spec || {};
      if (!s.file || !has(s.file)) { trace("asset-missing", { file: s.file ?? name }); return null; }
      if (s.w) SHEETS[name] = { w: s.w, h: s.h, frames: s.frames || [] };
      return pic(name, s.file);
    });
    await Promise.all([
      fetchAsset("sprites.json").then((r) => r.json()).then((d) => {
        const want = [];
        HEROES = SAGES ? d.heroes || {} : {};
        if (!HEROES[hero]) hero = Object.keys(HEROES)[0] ?? null;
        for (const [id, h] of Object.entries(HEROES)) { SHEETS[`hero:${id}`] = { w: h.w, h: h.h, frames: h.frames || [] }; want.push(pic(`hero:${id}`, h.file)); }
        if (opts.world !== null && opts.world !== false) {
          WORLD_ID = pickWorld(d.worlds || {});
          WORLD = WORLD_ID ? d.worlds[WORLD_ID] : null;
          if (WORLD) want.push(pic("bg", WORLD.bg));
          if (WORLD && opts.enemies) for (const [name, e] of Object.entries(WORLD.enemies || {})) {
            SHEETS[name] = { ...e, frames: ENEMY_FRAMES };
            (e.rare ? KINDS.rare : e.labels > 1 ? KINDS.elite : e.fly ? KINDS.fly : KINDS.walk).push(name);
            want.push(pic(name, e.file));
          }
        }
        return Promise.all(want);
      }),
      fetchAsset("hanzi.json").then((r) => r.json()).then((d) => { for (const h of d) DATA[h.c] = h; }),
      font(FONT, "pixel12.ttf").then(() => { fontReady = true; glyphs.clear(); }).catch(() => {}),
      has("kai.woff2") ? font("HD Kai", "kai.woff2").catch(() => {}) : null,
      ...extra,
      // opts.load: what the game itself must have before play (a promise), asked once makeCore has returned
      Promise.resolve().then(() => hook("load")),
    ]);
    ready = true;
    if (REC) REC.env = {
      ua: navigator.userAgent, dpr: window.devicePixelRatio, screen: [screen.width, screen.height], viewport: [innerWidth, innerHeight],
      etudeScreen: etude.screen?.height ?? null, root: etude.root.clientWidth, loadMs: Math.round(performance.now() - T0), fontReady,
      game: GAME, world: WORLD_ID, hero, mode: MODE, kind: KIND, encounter: ENC.id, speed: Number(view.speed) || 1, hints: view.hints !== false, sound: sfx.on,
      queue: queue.map((q) => q.c + (q.r ? "*" : "")).join(""), planned: view.planned, voice: sfx.hasVoice?.() ?? null,
      title: view.title, turn: view.turn, level: view.level,
    };
  };
  load().catch((e) => { loadErr = e.message; trace("load-error", { msg: e.message }); });
  // A character's strokes, prepared for the checker (KM.check, JUDGE.judge), cached.
  const refs = new Map();
  const ref = (c) => { if (!refs.has(c)) refs.set(c, DATA[c] ? KM.prep(DATA[c].s) : null); return refs.get(c); };
  // From the stroke data's 109-unit box to a square of `size` centred on (cx, cy).
  const toBox = (cx, cy, size) => (p) => [cx + (p[0] - 54.5) * (size / 109), cy + (p[1] - 54.5) * (size / 109)];
  const modelStrokes = (c, cx, cy, size, n = 20) => (DATA[c] ? DATA[c].s.map((st) => KM.resample(st, n).map(toBox(cx, cy, size))) : []);

  // ---------------------------------------------------------------- sound
  const sfx = makeAudio((n) => etude.asset(n), has);
  sfx.on = typeof prefs.sound === "boolean" ? prefs.sound : view.sound !== false;
  const chip = makeChip(sfx);
  // The pieces of a voice that hold this run's words (and its characters said alone), fetched and decoded while the
  // title shows, so the first word plays at once.
  const runClips = [...words, ...review].map((w) => w.a).filter(Boolean).concat(Array.from(String(view.chars || "")).flatMap((c) => [`w:${c}`, `c:${c}`]));
  const preloadVoice = (voiceId) => sfx.preload?.(voiceId, runClips);
  preloadVoice();
  let voiceFreeAt = 0;
  // A word's recording (word.a), after the one before has finished, in the requested voice. Resolves to
  // its length in seconds (0 when there's none or the sound is off).
  const say = (word, voiceId) => new Promise((done) => {
    if (!word?.a) return done(0);
    const wait = Math.max(0, voiceFreeAt - performance.now());
    voiceFreeAt = performance.now() + wait + 1100;
    setTimeout(() => {
      let playedVoice = null;
      sfx.say(word.a, voiceId, (v) => { playedVoice = v; }).then((d) => {
        trace("say", { w: word.w, key: d ? word.a : null, voice: playedVoice, dur: d ? Math.round(d * 100) / 100 : 0 });
        if (d) { voiceFreeAt = Math.max(voiceFreeAt, performance.now() + d * 1000); stage.dataset.said = word.w; stage.dataset.sayKey = word.a; stage.dataset.voice = playedVoice; }
        done(d || 0);
      }, () => done(0));
    }, wait);
  });
  const charClip = (c) => DATA[c]?.a ?? null;
  const charWord = (c) => ({ w: c, a: charClip(c) });
  const meta = makeMeta({ stage, view, prefs, sound: say, pause: () => { menu = true; dropPen("menu"); }, resume: () => { menu = false; }, setHero: SAGES ? (id) => { hero = id; } : null, heroArt: SAGES ? (id) => ({ ...HEROES[id], image: img[`hero:${id}`] }) : null });
  const setSound = (on) => {
    sfx.on = !!on; etude.setPref?.("sound", sfx.on);
    toast(sfx.on ? "SOUND ON" : "SOUND OFF");
  };
  // A short buzz where the device has one (not on an iPhone: Safari has no vibration).
  const buzz = (ms) => { try { navigator.vibrate?.(ms); } catch {} };

  // ---------------------------------------------------------------- drawing
  // Text is drawn crisp: each string is rendered once to its own small canvas, every pixel set fully on or off (the
  // browser's smoothing would turn into blur once scaled up), and cached. Colours are "#rrggbb".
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
  // y is the text's middle line.
  const text = (s, x, y, color = C.white, align = "center", size = 12) => {
    if (s == null || s === "") return;
    const c = crisp(String(s), size, color), w = c.width - 2;
    const x0 = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
    g.drawImage(c, Math.round(x0) - 1, Math.round(y - size * 0.68));
  };
  const textW = (s, size = 12) => { g.font = px(size); return g.measureText(String(s)).width; };
  // Cut to fit a width, with an ellipsis.
  const clip = (s, w, size = 12) => {
    s = String(s ?? "");
    if (textW(s, size) <= w) return s;
    let a = Array.from(s);
    while (a.length > 1 && textW(a.join("") + "…", size) > w) a.pop();
    return a.join("").trimEnd() + "…";
  };
  // Words into lines no wider than w.
  const wrap = (s, w, size = 12) => {
    const out = [];
    let line = "";
    for (const word of String(s ?? "").split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && textW(next, size) > w) { out.push(line); line = word; } else line = next;
    }
    if (line) out.push(line);
    return out;
  };
  // Pinyin: pixel letters with bold tone marks of the game's own (the pixel font's are a pixel or two, easy to
  // miss). A toned vowel is drawn bare (ı for i, ü keeps its dots) and its mark goes above it, two pixels thick
  // (scaled with the size: 24 draws everything twice as big).
  const TONE_MARKS = { "̄": ["XXXXX", "XXXXX"], "́": ["..XX", ".XX.", "XX.."], "̀": ["XX..", ".XX.", "..XX"], "̌": ["XX.XX", ".XXX.", "..X.."] };
  const pinyinParts = (s) => [...String(s).normalize("NFC")].map((ch) => {
    const d = ch.normalize("NFD"), mark = [...d].find((x) => TONE_MARKS[x]) ?? null;
    if (!mark) return { ch, mark };
    let base = d.replace(/[̀-ͯ]/g, "");
    if (d.includes("̈")) base = "ü";
    if (base === "i") base = "ı";
    return { ch: base, mark };
  });
  // where a glyph's ink is, so the mark sits centred above it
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
  const pinyin = (s, x, y, color = C.white, markColor = C.red, align = "center", size = 12) => {
    if (!s) return;
    const k = Math.max(1, Math.round(size / 12));
    const parts = pinyinParts(s).map((p) => ({ ...p, c: crisp(p.ch, size, color) }));
    const w = parts.reduce((a, p) => a + p.c.width - 2, 0);
    let x0 = Math.round(align === "center" ? x - w / 2 : align === "right" ? x - w : x);
    const top = Math.round(y - size * 0.68);
    for (const p of parts) {
      g.drawImage(p.c, x0 - 1, top);
      if (p.mark) {
        const b = inkOf(p.c), bm = TONE_MARKS[p.mark];
        const mx = x0 - 1 + Math.round((b.l + b.r) / 2 - (bm[0].length * k - 1) / 2), my = top + b.top - k - bm.length * k;
        g.fillStyle = markColor;
        bm.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] === "X") g.fillRect(mx + i * k, my + j * k, k, k); });
      }
      x0 += p.c.width - 2;
    }
  };
  const stripTone = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, (m) => (m === "̈" ? m : "")).normalize("NFC");
  // A panel: a one-pixel edge around a fill.
  const box = (x, y, w, h, fill, edge) => { g.fillStyle = edge; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); g.fillStyle = fill; g.fillRect(Math.round(x) + 1, Math.round(y) + 1, Math.round(w) - 2, Math.round(h) - 2); };
  // A crisp pixel line: square dots along the segments, no smoothing.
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
  // Brush ink (pixel/src/brush.js): a thick black stroke with a thin pale rim, wider where it lands and tapering off.
  // paths: point lists, or { pts, age, live, ts } (age: seconds since the stroke ended; ts: the points' times).
  // All the rims go down first, so one stroke's rim never covers another's ink.
  const RIM = "#efe6cf";
  const inkPaths = (paths, color = meta.ink, rim = RIM, base = 5) => {
    const dots = paths.map((p) => (Array.isArray(p) ? BRUSH.dots(p, base) : BRUSH.dots(p.pts, base, p.age, p.live, p.ts)));
    if (rim) { g.fillStyle = rim; for (const ds of dots) for (const [x, y, w] of ds) g.fillRect(Math.round(x - w / 2) - 1, Math.round(y - w / 2) - 1, w + 2, w + 2); }
    g.fillStyle = color; for (const ds of dots) for (const [x, y, w] of ds) g.fillRect(Math.round(x - w / 2), Math.round(y - w / 2), w, w);
  };
  // A stroke (a flat array with ts, as the pen and the stroke hook give) as an ink path.
  const inkOfStroke = (s, extra = {}) => ({ pts: flatPts(s), ts: s.ts, ...extra });
  const heart = (x, y, full) => {
    const P = [".XX.XX.", "XXXXXXX", "XXXXXXX", ".XXXXX.", "..XXX..", "...X..."];
    g.fillStyle = full ? C.danger : "#4a3f6b";
    P.forEach((r, j) => { for (let i = 0; i < r.length; i++) if (r[i] === "X") g.fillRect(x + i, y + j, 1, 1); });
  };
  // Hanzi are drawn at the screen's full resolution after the pixel frame (a 12-pixel glyph is too small for 边):
  // hz() queues one where the current transform puts it, with the current alpha; present() draws the queue.
  let HZ = [];
  const hz = (c, x, y, color = C.white, size = 15, alpha) => {
    const m = g.getTransform();
    HZ.push({ c, x: x * m.a + m.e, y: y * m.d + m.f, color, size: size * m.a, a: alpha ?? g.globalAlpha });
  };
  // A dark veil over part of the screen; the hanzi queued under it fade with it.
  const veil = (a, y0 = TOP, y1 = BAR) => {
    g.fillStyle = `rgba(12,8,32,${a})`; g.fillRect(0, y0, NW, y1 - y0);
    for (const h of HZ) if (h.y >= y0 && h.y <= y1) h.a *= 1 - a;
  };
  // Sprite strips: frames side by side, each w x h. The sages (hero:<id>), the world's demons (opts.enemies) and a
  // game's own (opts.images with w, h, frames). f: a frame's index or name; anchor: bottom (feet), center, topleft.
  const drawSheet = (name, f, x, y, o = {}) => {
    const m = SHEETS[name], pic = img[name];
    if (!m || !pic) return null;
    const fi = typeof f === "number" ? f : Math.max(0, (m.frames || []).indexOf(f));
    const k = o.scale ?? 1, w = Math.round(m.w * k), h = Math.round(m.h * k), anchor = o.anchor ?? "bottom";
    const x0 = Math.round(anchor === "topleft" ? x : x - w / 2), y0 = Math.round(anchor === "bottom" ? y - h : anchor === "center" ? y - h / 2 : y);
    g.save();
    if (o.alpha != null) g.globalAlpha *= o.alpha;
    if (o.flip) { g.translate(x0 + w, y0); g.scale(-1, 1); g.drawImage(pic, fi * m.w, 0, m.w, m.h, 0, 0, w, h); }
    else g.drawImage(pic, fi * m.w, 0, m.w, m.h, x0, y0, w, h);
    g.restore();
    return { x: x0, y: y0, w, h };
  };
  // The chosen sage, from behind: idling unless a frame is given (idle-1..4, cast-1, cast-2, attack-left,
  // attack-up, attack-right, hurt). x, y: where his feet are (default: the middle, just above the bottom bar).
  const drawHero = (o = {}) => {
    const name = `hero:${hero}`, m = SHEETS[name];
    if (!m || !img[name]) return null;
    const x = o.x ?? NW / 2, y = o.y ?? BAR - 6, k = o.scale ?? 1;
    if (o.shadow !== false) { g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(Math.round(x - m.w * k * 0.25), Math.round(y - 1), Math.round(m.w * k * 0.5), 2); }
    return drawSheet(name, o.frame ?? `idle-${1 + (Math.floor(t * 3) % 4)}`, x, y, { scale: k, alpha: o.alpha });
  };
  // The world's picture (9:16) stands on the ground. A taller screen has more sky above it: each column of the
  // picture's top rows carried up, fading into the night, made once per height.
  let sky = null;
  const drawBg = () => {
    if (!img.bg) { g.fillStyle = C.night; g.fillRect(0, 0, NW, NH); return; }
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
  // The bottom bar is an ink band: one black brushstroke across the bottom, ragged along its top, thinner at the
  // ends, with dry streaks. Its top is around y0 (BAR by default) and it runs to the bottom of the screen. Made
  // once per height, so it doesn't flicker.
  const INK_LIGHT = "#f4ead2", INK_DIM = "#5a5266";
  let band = null;
  const inkBand = (y0 = BAR) => {
    const h = NH - y0 + 10;
    if (!band || band.h !== h) {
      const c = document.createElement("canvas"); c.width = NW; c.height = Math.max(1, h);
      const m = c.getContext("2d");
      let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let x = 0; x < NW; x++) {
        const end = Math.min(x, NW - 1 - x), taper = end < 18 ? (18 - end) * 0.9 : 0;
        const top = Math.max(0, 4 + Math.round(Math.sin(x * 0.045) * 3 + Math.sin(x * 0.23 + 1) * 2 + rnd() * 3 + taper));
        m.fillStyle = "rgba(10,8,14,0.95)"; m.fillRect(x, top, 1, h - top);
        if (rnd() < 0.25) { m.fillStyle = "rgba(10,8,14,0.55)"; m.fillRect(x, Math.max(0, top - 1 - Math.floor(rnd() * 4)), 1, 2); }
      }
      // dry streaks where the brush ran out of ink
      for (let i = 0; i < 26; i++) { const y = 8 + Math.floor(rnd() * 12), x = Math.floor(rnd() * NW), w = 10 + Math.floor(rnd() * 50); m.fillStyle = "rgba(90,80,100,0.45)"; m.fillRect(x, y, w, 1); }
      band = { h, c };
    }
    g.drawImage(band.c, 0, y0 - 10);
  };
  // a thin brush stroke between two items on the band
  const inkDivider = (x, y0 = BAR + 8, y1 = NH - 6) => dotLine([[x, y0], [x - 1, (y0 + y1) / 2], [x, y1]], "rgba(244,234,210,0.25)", 1);
  // the clear icon: an eraser tilted 35 degrees, its rubber end red
  const eraser = (x, y, color = INK_LIGHT, s = 1.3) => {
    const ang = -0.6, L = 14 * s, W = 7 * s, ca = Math.cos(ang), sa = Math.sin(ang);
    for (let v = -W / 2 - s; v <= W / 2 + s; v += 0.5) for (let u = -L / 2 - s; u <= L / 2 + s; u += 0.5) {
      const edge = Math.abs(v) > W / 2 || Math.abs(u) > L / 2;
      g.fillStyle = edge ? "rgba(12,8,32,0.9)" : u < -L / 2 + 5 * s ? "#e2574a" : color;
      g.fillRect(Math.round(x + u * ca - v * sa), Math.round(y + u * sa + v * ca), 1, 1);
    }
  };
  // A button in the game's look: "ink" (on the ink band: no box, light letters, gold when on; off: dimmed and
  // struck through in red), "dark" (a panel, gold edged when on) or "paper" (cream, red edged, ink letters; off:
  // greyed and struck through). The label is pinyin-aware; style.hanzi draws it as hanzi instead.
  const drawButton = (b, label, st = {}) => {
    if ((st.look ?? "dark") === "ink") {
      const size = st.size ?? 24, cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      const color = st.color ?? (st.off ? INK_DIM : st.on ? C.gold : INK_LIGHT);
      if (st.hanzi) hz(String(label), cx, cy, color, st.hzSize ?? Math.min(b.h - 6, 24));
      else pinyin(String(label ?? ""), cx, cy, color, st.off ? INK_DIM : st.markColor ?? C.gold, "center", size);
      if (st.off) dotLine([[b.x + 8, cy + 6], [b.x + b.w - 8, cy - 6]], C.red, 3);
      return;
    }
    const look = st.look ?? "dark", size = st.size ?? 12;
    const fill = st.fill ?? (look === "paper" ? (st.off ? C.off : C.paper) : st.on ? C.cardOn : C.card);
    const edge = st.edge ?? (st.on ? C.gold : look === "paper" ? (st.off ? C.panelEdge : C.red) : C.panelEdge);
    const color = st.color ?? (st.off ? C.dim : look === "paper" ? C.ink : C.white);
    box(b.x, b.y, b.w, b.h, fill, edge);
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2 + 1;
    if (st.hanzi) hz(String(label), cx, cy, st.hzColor ?? (look === "paper" && !st.off ? "#1b1714" : color), st.hzSize ?? Math.min(b.h - 6, 24));
    else pinyin(String(label ?? ""), cx, cy, color, st.off ? C.dim : st.markColor ?? C.red, "center", size);
    if (st.note) text(st.note, b.x + 6, cy, st.off ? C.dim : st.noteColor ?? C.red, "left");
    if (st.off && look === "paper") { g.fillStyle = C.danger; for (let k = 0; k < b.w - 10; k++) g.fillRect(b.x + 5 + k, Math.round(b.y + b.h / 2 + 8 - (k * 16) / (b.w - 10)), 2, 1); }
  };

  // ---------------------------------------------------------------- effects: sparks, floating words, toast, shake
  const burst = (x, y, colors = [C.gold, C.white], n = 20) => {
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = 20 + Math.random() * 70; bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, t: 0, life: 0.4 + Math.random() * 0.5, c: colors[i % colors.length] }); }
  };
  // An accepted stroke: a few gold and white sparks along it.
  const sparkle = (st) => {
    const n = st.length / 2;
    for (let k = 0; k < 7; k++) {
      const i = Math.min(n - 1, Math.floor((k / 6) * (n - 1))), a = Math.random() * 6.283, v = 10 + Math.random() * 25;
      bits.push({ x: st[2 * i], y: st[2 * i + 1], vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20, t: 0, life: 0.25 + Math.random() * 0.2, c: k % 2 ? C.gold : C.white });
    }
  };
  const float = (s, x, y, color = C.gold) => floats.push({ s: String(s), x, y, color, t: 0 });
  const toast = (s, o = {}) => { toastMsg = { t: 0, text: String(s), color: o.color ?? C.danger, y: o.y ?? 26, time: o.time ?? 1.4 }; };
  const stepFx = (dt) => {
    shake = Math.max(0, shake - dt * 25);
    for (const b of bits) { b.t += dt; b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 120 * dt; }
    for (let i = bits.length - 1; i >= 0; i--) if (bits[i].t > bits[i].life) bits.splice(i, 1);
    for (const f of floats) f.t += dt;
    for (let i = floats.length - 1; i >= 0; i--) if (floats[i].t > 1) floats.splice(i, 1);
    if (toastMsg) { toastMsg.t += dt; if (toastMsg.t > toastMsg.time) toastMsg = null; }
  };
  const drawFx = () => {
    for (const b of bits) { g.globalAlpha = Math.max(0, 1 - b.t / b.life); g.fillStyle = b.c; g.fillRect(Math.round(b.x), Math.round(b.y), 2, 2); }
    g.globalAlpha = 1;
    for (const f of floats) { g.globalAlpha = Math.max(0, 1 - f.t); text(f.s, f.x, f.y - f.t * 16, f.color); }
    g.globalAlpha = 1;
  };
  // (a toast can carry a reading, as in "jī IS 机": its tone marks are drawn like everywhere else)
  const drawToast = () => {
    const m = toastMsg;
    if (!m) return;
    g.globalAlpha = Math.max(0, Math.min(1, 3 * (m.time - m.t)));
    const w = pinyinW(m.text) + 8;
    box(NW / 2 - w / 2, m.y, w, 14, "#2a1030", m.color); pinyin(m.text, NW / 2, m.y + 7, C.white, m.color);
    g.globalAlpha = 1;
  };

  // ---------------------------------------------------------------- buttons
  // Declared while drawing, every frame: core.button(rect, onTap, { id, key }). A tap goes to the topmost one
  // under it, else (a finger is bigger than a pixel) to the nearest one within 44 CSS pixels' reach. A game's
  // buttons only answer while it's playing; the core's (the top bar, the menu, the result) whenever drawn.
  const button = (r, onTap, o = {}) => { drawing.push({ x: r.x, y: r.y, w: r.w, h: r.h, onTap, id: o.id ?? null, key: o.key ?? null, game: !coreUi }); };
  const inBox = (p, b) => !!b && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
  const liveButtons = () => buttons.filter((b) => !b.game || (phase === "play" && !menu));
  const hitButton = (p) => {
    const live = liveButtons();
    for (let i = live.length - 1; i >= 0; i--) if (inBox(p, live[i])) return live[i];
    let best = null, bd = Infinity;
    for (const b of live) {
      const dx = Math.max(b.x - p.x, 0, p.x - (b.x + b.w)), dy = Math.max(b.y - p.y, 0, p.y - (b.y + b.h));
      if (dx <= Math.max(0, (M - b.w) / 2) && dy <= Math.max(0, (M - b.h) / 2) && Math.hypot(dx, dy) < bd) { bd = Math.hypot(dx, dy); best = b; }
    }
    return best;
  };

  // ---------------------------------------------------------------- phases
  // Play events (hdTrack, meta.js): a run's start, and its end or its abandonment, once each.
  let tracked = false;
  const runProps = () => ({ game: GAME, mode: MODE, kind: KIND, world: WORLD_ID || undefined, level: Number(view.level) || undefined, encounter: ENC.id || undefined });
  const start = () => {
    if (phase !== "title" || !ready) return;
    phase = "play";
    hdTrack("run.start", { ...runProps(), hero: SAGES ? hero : undefined, focus: !!etude.screen?.height });
    stage.focus({ preventScroll: true });
    chip.start();
    hook("start");
  };
  const pause = () => { if (phase === "play") { phase = "paused"; dropPen("paused"); } };
  const resume = () => { if (phase === "paused") phase = "play"; };
  const openMenu = () => meta.open("menu");
  window.addEventListener("blur", pause);
  document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });
  // The run is over: the game's ending shows (a veil with a title, unless overlay is false) for `delay` seconds,
  // then the answer goes to Etude, which grades it and calls back with the result.
  const end = (o = {}) => {
    if (phase !== "play" && phase !== "paused") return false;
    const won = o.won !== false;
    if (o.died !== undefined) died = o.died;
    ending = { won, title: o.title, color: o.color, lines: o.lines, delay: o.delay ?? 2.4, overlay: o.overlay !== false };
    phase = won ? "won" : "over"; endT = 0; menu = false;
    dropPen("end");
    if (o.sound !== false) { if (won) chip.win(); else chip.fall(); }
    return true;
  };
  // The answer, shaped for src/grade.js: { mode, log, ms, died, sealed, encounter } (opts.answer may change it).
  const build = () => {
    const a = { mode: MODE, log: log.map((e) => e.slice()), ms: Math.round(playTime * 1000), died, sealed: log.length, encounter: ENC.id ?? null };
    return hook("answer", a) ?? a;
  };
  const final = () => {
    const a = build();
    if (REC) { trace("end", { phase, hearts: hudNow.hearts ?? null, sealed: log.length, retries }); a.debug = REC; }
    return a;
  };
  const finish = () => {
    if (!tracked) {
      tracked = true;
      const stagePrompts = log.filter((e) => e[4] === 0);
      hdTrack("run.end", { ...runProps(), won: !!ending?.won, sealed: log.length, prompts: prompts.total ?? undefined, clean: stagePrompts.filter((e) => !e[2] && !e[3]).length, wrong: log.reduce((n, e) => n + (e[2] ? 1 : 0), 0), hinted: log.reduce((n, e) => n + (e[3] ? 1 : 0), 0), sec: Math.round(playTime) });
    }
    saveLearned(); phase = "done"; quietUntil = performance.now() + 1500; etude.submit(final());
  };
  // Left in the middle (the card closed, the app went to another card): the run counts as abandoned.
  window.addEventListener("pagehide", () => {
    if (tracked || phase === "title" || phase === "done" || phase === "result") return;
    tracked = true;
    hdTrack("run.abandon", { ...runProps(), at: phase, sealed: log.length, prompts: prompts.total ?? undefined, sec: Math.round(playTime) });
  });
  // One prompt answered: [unit, ms, wrong, hinted, kind] (kind 0 for a stage prompt, 1 for review, 2 for a second
  // look). ms: given, or from `since` (a playTime in seconds, when the prompt was shown).
  const record = (q, o = {}) => {
    const ms = o.ms ?? (o.since != null ? (playTime - o.since) * 1000 : 0);
    const e = [o.unit ?? unitOf(q), Math.max(0, Math.round(ms)), Math.max(0, Math.round(o.wrong ?? 0)), o.hinted ? 1 : 0, o.kind ?? (q.retry ? 2 : q.r ? 1 : 0)];
    log.push(e);
    learnCharacter(q.c);
    return e;
  };

  // ---------------------------------------------------------------- input
  const toNative = (ev, r = penRect ?? canvas.getBoundingClientRect()) => ({ x: ((ev.clientX - r.left) * NW) / r.width, y: ((ev.clientY - r.top) * NH) / r.height });
  // Where a stroke may be written: opts.penArea (a rect, or a function giving one), else the scene between the bars.
  const penArea = () => { const a = typeof opts.penArea === "function" ? opts.penArea() : opts.penArea; return a ?? { x: 0, y: TOP, w: NW, h: BAR - TOP }; };
  const clampTo = (q, b) => ({ x: Math.max(b.x, Math.min(b.x + b.w - 1, q.x)), y: Math.max(b.y, Math.min(b.y + b.h - 1, q.y)) });
  // A stroke is thrown away only for a reason the recording names.
  const dropPen = (why) => {
    if (pen) trace("drop", { why, pts: pen.length / 2 });
    pen = null; penId = null; penRect = null; penBox = null;
  };
  // A finished stroke. A dot (a short touch) is offered to tap() first; if tap doesn't return true, it goes on as a
  // one-point stroke marked dot (it can stand for a small stroke of a character).
  const endStroke = () => {
    if (!pen) return;
    let s = pen; pen = null;
    if (phase !== "play" || menu) { trace("drop", { why: phase, pts: s.length / 2 }); return; }
    if (JUDGE.isDot(s)) {
      if (hook("tap", { x: s[0], y: s[1] }) === true) { trace("tap", { at: [Math.round(s[0]), Math.round(s[1])] }); return; }
      s = JUDGE.asDot(s);
    }
    hook("stroke", s);
  };
  // Pointers down on the canvas: a second finger only counts when it's the first one down.
  const downs = new Set();
  for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, (ev) => downs.delete(ev.pointerId), true);
  // Browsers let sound start on the end of a touch (pointerup), not its start, so unlock there too.
  window.addEventListener("pointerup", () => sfx.unlock(), true);
  canvas.addEventListener("pointerdown", (ev) => {
    ev.preventDefault();
    downs.add(ev.pointerId);
    // One stroke at a time: another contact while one is written (a palm, the thumb holding the phone) waits.
    if (pen || (!ev.isPrimary && downs.size > 1)) { trace("down-other", { id: ev.pointerId, by: ev.pointerType, writing: !!pen }); return; }
    stage.focus({ preventScroll: true });
    sfx.unlock();
    const rect = canvas.getBoundingClientRect(), p = toNative(ev, rect);
    trace("down", { x: Math.round(p.x), y: Math.round(p.y), by: ev.pointerType, id: ev.pointerId, phase, menu });
    const b = hitButton(p);
    if (b) { if (b.id != null) trace("button", { id: b.id }); b.onTap(p, ev); return; }
    if (phase === "title") { if (ready) start(); return; }
    if (phase === "paused") { resume(); return; }
    if (phase !== "play" || menu || p.y < TOP) return;
    const area = penArea();
    if (typeof opts.stroke === "function" && inBox(p, area)) {
      const q = clampTo(p, area);
      pen = JUDGE.begin(q.x, q.y, ev.timeStamp, ev.pointerType); penId = ev.pointerId; penRect = rect; penBox = area;
      canvas.setPointerCapture(ev.pointerId);
      hook("penDown", q);
      return;
    }
    hook("tap", p);
  });
  canvas.addEventListener("pointermove", (ev) => {
    if (!pen || ev.pointerId !== penId) return;
    // every sample the browser has (coalesced events, where there are any), not only one per frame
    const all = ev.getCoalescedEvents?.() ?? [];
    for (const e of all.length ? all : [ev]) { const q = clampTo(toNative(e), penBox); JUDGE.add(pen, q.x, q.y, e.timeStamp); }
  });
  const lift = (ev, cancelled) => {
    downs.delete(ev.pointerId);
    if (ev.pointerId !== penId) return;
    try { canvas.releasePointerCapture(ev.pointerId); } catch {}
    if (cancelled) { trace("cancel", { pts: pen ? pen.length / 2 : 0 }); pen = null; }
    else {
      if (pen) { const q = clampTo(toNative(ev), penBox); JUDGE.add(pen, q.x, q.y, ev.timeStamp); }
      endStroke();
    }
    penId = null; penRect = null; penBox = null;
    if (resizeLater) { resizeLater = false; resize(); }
  };
  canvas.addEventListener("pointerup", (ev) => lift(ev, false));
  canvas.addEventListener("pointercancel", (ev) => lift(ev, true));
  window.addEventListener("keydown", (e) => {
    if (e.target?.isContentEditable || e.target?.closest?.("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.key === "Escape" || e.key === "Tab") return;
    if (!e.repeat && e.key.toLowerCase() === "b" && phase === "result") { e.preventDefault(); meta.open("book"); return; }
    if (!e.repeat && e.key.toLowerCase() === "m" && phase !== "done" && phase !== "result") { e.preventDefault(); openMenu(); return; }
    if (phase === "done" || phase === "result") { if (performance.now() < quietUntil) e.preventDefault(); return; }
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (k.length === 1 || k === "Enter" || k === "Backspace") e.preventDefault();
    if (e.repeat) return;
    trace("key", { k, phase });
    sfx.unlock();
    if (menu) { menu = false; return; }
    if (phase === "title") { if (ready && (k === " " || k === "Enter" || k.length === 1)) start(); return; }
    if (phase === "paused") { resume(); return; }
    if (phase !== "play") return;
    const b = liveButtons().find((x) => x.game && x.key != null && (String(x.key).length === 1 ? String(x.key).toLowerCase() : String(x.key)) === k);
    if (b) { b.onTap({ x: b.x + b.w / 2, y: b.y + b.h / 2 }, e); return; }
    hook("key", k, e);
  }, true);

  // ---------------------------------------------------------------- the top bar, the menu, the overlays
  const topBar = () => {
    const h = hudNow;
    // band: false leaves the bar's dark band out (a game that draws its own top), keeping the gear and the sound switch
    if (h.band !== false) { g.fillStyle = "rgba(12,8,32,0.85)"; g.fillRect(0, 0, NW, 22); g.fillStyle = C.panelEdge; g.fillRect(0, 22, NW, 1); }
    let x = 6;
    if (h.hearts != null) { const of = h.of ?? 3; for (let i = 0; i < of; i++) heart(x + i * 10, 8, i < h.hearts); x += of * 10 + 8; }
    if (h.icon) { text(h.icon, x, 11, h.iconColor ?? C.red, "left"); x += 14; }
    if (h.tally != null) { text(String(h.tally), x, 11, C.white, "left"); x += textW(String(h.tally)) + 4; }
    if (h.extra) text(String(h.extra), x, 11, C.dim, "left");
    if (h.progress != null) {
      const f = Math.max(0, Math.min(1, Number(h.progress) || 0));
      box(118, 8, 62, 7, C.well, C.panelEdge);
      g.fillStyle = h.progressColor ?? C.gold; g.fillRect(119, 9, Math.round(60 * f), 5);
    }
    if (REC) { if (Math.floor(t * 2) % 2 === 0) { g.fillStyle = C.danger; g.fillRect(184, 9, 5, 5); } text("REC", 192, 11, C.danger, "left"); }
    // the settings gear: a ring with eight teeth (when the menu has something to offer)
    const gx = NW - 46 + 11, col = menu ? C.gold : C.white;
    g.fillStyle = col;
    for (const [dx, dy] of [[0, -5], [0, 5], [-5, 0], [5, 0], [-4, -4], [4, -4], [-4, 4], [4, 4]]) g.fillRect(gx + dx - 1, 11 + dy - 1, 2, 2);
    for (let a = 0; a < 16; a++) g.fillRect(Math.round(gx + Math.cos((a / 16) * 6.283) * 3.2) - 0.5, Math.round(11 + Math.sin((a / 16) * 6.283) * 3.2) - 0.5, 1, 1);
    // the sound switch
    g.fillStyle = sfx.on ? C.white : C.dim; g.fillRect(NW - 20, 9, 2, 4); g.fillRect(NW - 18, 7, 2, 8); g.fillRect(NW - 16, 5, 1, 12);
    if (sfx.on) { g.fillRect(NW - 13, 8, 1, 6); g.fillRect(NW - 11, 6, 1, 10); } else { g.fillStyle = C.danger; for (let k = 0; k < 6; k++) { g.fillRect(NW - 14 + k, 8 + k, 1, 1); g.fillRect(NW - 14 + k, 13 - k, 1, 1); } }
    // On a touch screen they answer over at least 44 CSS px: a band as tall and as wide as that.
    const topH = Math.max(22, Math.min(M, 40)), sw = Math.max(22, M), gw = Math.max(24, M);
    button({ x: NW - sw, y: 0, w: sw, h: topH }, () => setSound(!sfx.on), { id: "sound" });
    button({ x: NW - sw - gw, y: 0, w: gw, h: topH }, openMenu, { id: "gear" });
  };
  // The settings menu: the five sages, two columns of cards; in focus mode, a sixth card leaves it.
  const heroCard = (i) => ({ x: 14 + (i % 2) * 124, y: 120 + Math.round(DY / 2) + Math.floor(i / 2) * 104, w: 118, h: 98 });
  const canLeave = () => !!etude.screen?.height && typeof etude.leaveFocus === "function";
  const pickHero = (id) => { hero = id; etude.setPref?.("hero", id); hdTrack("hero.pick", { hero: id }); };
  const drawMenu = () => {
    veil(0.9, TOP, NH);
    button({ x: 0, y: 0, w: NW, h: NH }, () => { trace("menu", { pick: null }); menu = false; }, { id: "menu-close" });
    const oy = Math.round(DY / 2);
    text(SAGES ? "CHOOSE YOUR SAGE" : "MENU", NW / 2, 80 + oy, C.gold, "center", 12);
    text(SAGES ? "Tap one; tap anywhere else to go back" : "Tap anywhere else to go back", NW / 2, 98 + oy, C.dim);
    const ids = Object.keys(HEROES);
    if (canLeave()) {
      // leave full screen: four corner arrows pointing in (after the sages, or alone in the middle)
      const c = SAGES ? heroCard(ids.length) : { x: NW / 2 - 59, y: 120 + oy, w: 118, h: 98 }, cx = c.x + c.w / 2, cy = c.y + 38;
      box(c.x, c.y, c.w, c.h, C.card, C.panelEdge);
      g.fillStyle = C.white;
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const tx = cx + sx * 4, ty = cy + sy * 4;
        for (let k = 0; k <= 7; k++) { g.fillRect(tx + sx * k - 1, ty - 1, 2, 2); g.fillRect(tx - 1, ty + sy * k - 1, 2, 2); }
        for (let k = 0; k <= 12; k++) g.fillRect(tx + sx * k - 1, ty + sy * k - 1, 2, 2);
      }
      text("LEAVE", cx, c.y + c.h - 21, C.white);
      text("FULL SCREEN", cx, c.y + c.h - 9, C.white);
      button(c, () => { trace("menu", { leave: true }); menu = false; pause(); etude.leaveFocus(); }, { id: "leave" });
    }
    ids.forEach((id, i) => {
      const h = HEROES[id], c = heroCard(i), on = id === hero, pic = img[`hero:${id}`];
      box(c.x, c.y, c.w, c.h, on ? C.cardOn : C.card, on ? C.gold : C.panelEdge);
      if (pic) { const k = Math.min(1, (c.h - 26) / h.h); g.drawImage(pic, 0, 0, h.w, h.h, Math.round(c.x + c.w / 2 - (h.w * k) / 2), Math.round(c.y + 6), Math.round(h.w * k), Math.round(h.h * k)); }
      text(String(h.name || id).toUpperCase(), c.x + c.w / 2, c.y + c.h - 9, on ? C.gold : C.white);
      button(c, () => { pickHero(id); chip.blip(i); trace("menu", { pick: id }); menu = false; }, { id: `hero-${i}` });
    });
  };
  // The title screen, the pause and the ending, over the game's scene (between the bars).
  const overlays = () => {
    const mid = () => g.translate(0, Math.round(DY / 2));
    const T0 = phase === "title" && opts.title !== false ? (typeof opts.title === "function" ? opts.title() : opts.title) || {} : null;
    // title.own: the game draws its title screen itself (a tap or key still starts the run)
    if (T0 && !T0.own) {
      const T = T0;
      veil(0.78); mid();
      text(T.zh ?? "汉字道士", NW / 2, 70, C.gold, "center", 24);
      text(T.name ?? "HANZI DAOSHI", NW / 2, 92, C.white);
      text(clip(view.title || "", 250), NW / 2, 112, C.white);
      if (WORLD && T.world !== false) text(String(WORLD.name || "").toUpperCase(), NW / 2, 128, C.soft);
      if (T.how) text(T.how, NW / 2, 146, C.gold);
      const lines = T.lines ?? wrap(T.text ?? "", 236);
      lines.slice(0, 4).forEach((l, i) => text(l, NW / 2, 168 + i * 14, C.soft));
      text(ENC.name || "", NW / 2, 238, C.gold);
      if (view.reason) text(clip(view.reason, 250), NW / 2, 252, C.dim);
      if (!ready) text(loadErr ? "COULDN'T LOAD" : "LOADING…", NW / 2, 290, loadErr ? C.danger : C.dim);
      else if (Math.floor(t * 2) % 2 === 0) text(T.tap ?? "TAP OR PRESS A KEY", NW / 2, 290, C.white);
      if (T.foot) text(T.foot, NW / 2, 312, C.dim);
    } else if (phase === "paused") {
      veil(0.7); mid();
      text("PAUSED", NW / 2, 160, C.white, "center", 24); text("TAP OR PRESS A KEY", NW / 2, 186, C.dim);
    } else if (ending && ending.overlay && (phase === "won" || phase === "over" || phase === "done")) {
      const won = ending.won;
      veil(Math.min(0.85, endT * 1.4)); mid();
      if (endT > 0.4) {
        const clean = log.filter((e) => !e[2] && !e[3]).length;
        text(ending.title ?? (won ? "完" : "YOU FELL"), NW / 2, 116, ending.color ?? (won ? C.gold : C.danger), "center", 24);
        const lines = ending.lines ?? (won ? [`${log.length} DONE · ${clean} CLEAN`] : [`${log.length} DONE`]);
        lines.forEach((l, i) => text(l, NW / 2, 146 + i * 16, i ? C.soft : C.white));
        if (!won && died) {
          text(died, NW / 2, 190, C.white, "center", 24);
          const d = Array.from(died).length === 1 && MODE !== "tones" ? DATA[died] : null, w = wordFor(died);
          pinyin(d ? (d.p || []).join(", ") : w?.p || "", NW / 2, 216, C.gold);
        }
      }
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
  };

  // ---------------------------------------------------------------- the result screen
  // Once the run is graded (or when a graded card is opened again), the result: how it ended, the score against the
  // pass mark, up to four numbers, and lists of characters or words; tap one for its reading and meaning, and to
  // hear its word. opts.result(R, spec) shapes it from the default spec (see resultSpec).
  let RES = null;
  const showResult = (r) => {
    const d = r?.grade?.details ?? {}, a = r?.answer ?? {};
    const rlog = Array.isArray(d.log) ? d.log : Array.isArray(a.log) ? a.log : [];
    const who = d.died ?? a.died ?? null;
    const pass = Math.min(1, Math.max(0.5, Number(view.pass) || 0.85)), score = Math.max(0, Math.min(1, Number(r?.grade?.score) || 0));
    const earned = phase === "done" ? meta.award(log, score, ending?.won) : null;
    meta.resultScreen(earned);
    if (earned != null && earned > 0) chip.coin();
    RES = { score, pass, passed: score >= pass, d, answer: a, grade: r?.grade ?? null, log: rlog, ms: Number(a.ms) || rlog.reduce((x, e) => x + e[1], 0), died: who, won: !who && rlog.length > 0, pick: null };
    dropPen("result"); menu = false; toastMsg = null;
    phase = "result"; quietUntil = Math.max(quietUntil, performance.now() + 600);
    trace("result", { score, sealed: rlog.length });
    Promise.resolve().then(() => hook("onResult", RES));
  };
  // The word for a unit: a character's word with a recording when there is one, or the word itself.
  const wordFor = (u) => {
    const all = [...words, ...review], whole = MODE === "tones" || Array.from(String(u)).length > 1;
    const hasIt = (w) => (whole ? w.w === u : Array.from(w.w).includes(u));
    return all.find((w) => hasIt(w) && w.a) ?? all.find(hasIt) ?? null;
  };
  // A unit's reading and meaning: a character's own when it's one character (not in tones mode), else its word's.
  const infoOf = (u) => {
    const one = Array.from(String(u)).length === 1 && MODE !== "tones" ? DATA[u] : null, w = wordFor(u);
    return { read: one ? (one.p || []).join(", ") : w?.p || "", first: one ? (one.p || [])[0] || "" : w?.p || "", gloss: (one?.en || w?.en || [])[0] || "", word: w };
  };
  const pickUnit = (it) => {
    RES.pick = it.u; chip.blip(1);
    const w = MODE === "tones" || Array.from(String(it.u)).length !== 1 ? (it.word ?? wordFor(it.u)) : charWord(it.u);
    if (w?.a && sfx.on) say(w);
    trace("pick", { u: it.u, said: !!w?.a });
  };
  const fmtTime = (ms) => { const s = Math.round(ms / 1000); return s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  const placeName = () => { const nm = String(WORLD?.name || "").toUpperCase(); return !nm || /^THE |,/.test(nm) ? nm : `THE ${nm}`; };
  // The default result, as the fight shows it: a game takes it and changes what it needs.
  const resultSpec = (R) => {
    const n = R.log.length, d = R.d;
    const per = d.perChar == null ? "–" : `${Number(d.perChar).toFixed(1)} s`, clean = d.clean == null ? "–" : `${Math.round(d.clean)}%`;
    const tiles = MODE === "tones"
      ? [["DONE", d.sealed ?? n], ["TONES OK", d.tones == null ? "–" : `${Math.round(d.tones)}%`], ["STREAK", d.maxCombo ?? "–"], ["TIME", fmtTime(R.ms)]]
      : [["DONE", d.sealed ?? n], [MODE === "read" ? "PER READ" : "PER CHAR", per], [MODE === "read" ? "1ST TRY" : "CLEAN", clean], ["TIME", fmtTime(R.ms)]];
    const seen = new Set(), hard = R.log.filter((e) => (e[2] > 0 || e[3]) && !seen.has(e[0]) && seen.add(e[0]));
    const trouble = new Set(hard.map((e) => e[0]));
    return {
      big: !n ? "NOTHING DONE" : R.died ? "YOU FELL" : "完",
      bigColor: !n ? C.dim : R.died ? C.danger : C.gold,
      sub: R.won ? "ALL DONE" : n ? "NOT THIS TIME" : "",
      verdict: null,
      tiles,
      line: [ENC.name ? String(ENC.name).toUpperCase() : "", placeName().replace(/^THE /, "")].filter(Boolean).join(" · "),
      lists: [
        R.died ? { title: "WHAT GOT YOU", style: "focus", items: [R.died] } : null,
        hard.length ? { title: "NEEDED A SECOND TRY OR A HINT", style: "chips", items: hard.map((e) => ({ u: e[0], note: e[3] ? "HINT" : `${e[2]}×`, noteColor: e[3] ? C.gold : C.danger })) } : null,
        n ? { title: "DONE", style: "mini", items: R.log.map((e) => ({ u: e[0], color: trouble.has(e[0]) ? "#ff8f80" : e[4] ? C.dim : C.white })) } : null,
      ].filter(Boolean),
      hero: SAGES,
      hint: null,
    };
  };
  const drawResult = () => {
    const R = RES, RB = NH - 32;
    const def = resultSpec(R), spec = { ...def, ...(hook("result", R, def) || {}) };
    if (typeof opts.resultBg === "function") scoped(() => hook("resultBg")); else drawBg();
    veil(0.8, 0, NH);
    // the top bar: the game and the item
    g.fillStyle = "rgba(12,8,32,0.9)"; g.fillRect(0, 0, NW, 22); g.fillStyle = C.panelEdge; g.fillRect(0, 22, NW, 1);
    text("汉字道士", 6, 11, C.gold, "left");
    text(clip(view.title || "", 150), NW - 6, 11, C.soft, "right");
    // how it ended
    text(spec.big, NW / 2, 44, spec.bigColor ?? C.gold, "center", 24);
    text(spec.sub, NW / 2, 64, C.white);
    // the score, with the pass mark
    const sc = R.score, ok = R.passed;
    text("SCORE", 14, 82, C.dim, "left");
    text(`${Math.round(sc * 100)}%`, NW - 14, 82, ok ? C.ok : C.white, "right");
    const bx = 14, bw = NW - 28, by = 90;
    box(bx, by, bw, 8, C.well, C.panelEdge);
    g.fillStyle = ok ? C.ok : sc >= R.pass * 0.6 ? C.gold : C.danger; g.fillRect(bx + 1, by + 1, Math.round((bw - 2) * sc), 6);
    g.fillStyle = C.white; g.fillRect(bx + Math.round(bw * R.pass), by - 2, 1, 12);
    text(spec.verdict ?? (ok ? "PASSED" : `UNDER THE ${Math.round(R.pass * 100)}% PASS MARK`), NW / 2, 108, ok ? C.ok : C.dim);
    // the numbers
    const tiles = (spec.tiles || []).slice(0, 4), tw = 60, x0 = Math.round((NW - (tiles.length * tw + (tiles.length - 1) * 4)) / 2);
    tiles.forEach(([k, v], i) => {
      const x = x0 + i * (tw + 4);
      box(x, 156, tw, 32, C.card, C.panelEdge);
      text(clip(k, tw - 4), x + tw / 2, 165, C.dim);
      text(clip(String(v ?? "–"), tw - 4), x + tw / 2, 179, C.white);
    });
    text(clip(spec.line || "", NW - 20), NW / 2, 200, C.soft);
    // the lists: a chip each, tappable
    const chipAt = (it, x, y, w, h, size, color, fill = C.card, edge = C.panelEdge) => {
      const on = R.pick === it.u;
      box(x, y, w, h, on ? C.cardOn : it.fill ?? fill, on ? C.gold : it.edge ?? edge);
      const cs = Array.from(it.u), step = size + 1;
      cs.forEach((c, j) => hz(c, x + w / 2 - ((cs.length - 1) * step) / 2 + j * step, y + Math.min(h, size + 8) / 2 + 1, it.color ?? color, size));
      button({ x, y, w, h }, () => pickUnit(it), { id: `res:${it.u}` });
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
    const LIMIT = spec.hero !== false ? RB - 104 : RB - 8; // the sage stands below
    let y = 220;
    const section = (title) => { text(title, 14, y, C.gold, "left"); y += 9; };
    for (const L of spec.lists || []) {
      const items = (L.items || []).map((x) => (typeof x === "string" ? { u: x } : x)).filter((x) => x && x.u);
      if (!items.length) continue;
      const len = (it) => Array.from(it.u).length;
      if (L.style === "focus") {
        if (y + 44 >= LIMIT) break;
        section(L.title);
        const it = items[0], w = 12 + len(it) * 25, info = infoOf(it.u);
        chipAt(it, 14, y, w, 32, 24, C.white, "#3a1430", C.danger);
        pinyin(it.read ?? info.read, 22 + w, y + 10, C.gold, C.red, "left");
        text(clip(it.gloss ?? info.gloss, NW - 36 - w), 22 + w, y + 24, C.soft, "left");
        y += 40;
      } else if (L.style === "chips") {
        if (y + 47 > LIMIT) break;
        section(L.title);
        const top = y;
        const r = flow(items, y, Math.min(LIMIT, y + (L.rows ?? 2) * 42 + 4), (it) => Math.max(30, 10 + len(it) * 19), 38, 4, (it, x, yy, w) => {
          chipAt(it, x, yy, w, 38, 18, C.white);
          if (it.note) text(it.note, x + w / 2, yy + 31, it.noteColor ?? C.danger);
        });
        if (r.shown < items.length) text(`+${items.length - r.shown}`, NW - 14, top - 9, C.dim, "right");
        y = r.bottom + 12;
      } else {
        if (y + 28 >= LIMIT) break;
        section(L.title);
        const top = y;
        const r = flow(items, y, LIMIT, (it) => 4 + len(it) * 13, 18, 2, (it, x, yy, w) => chipAt(it, x, yy, w, 18, 13, C.white));
        if (r.shown < items.length) text(`+${items.length - r.shown}`, NW - 14, top - 9, C.dim, "right");
        y = r.bottom + 12;
      }
    }
    if (spec.hero !== false) drawHero({ x: NW / 2, y: RB - 6 });
    // The tapped unit's reading and meaning (before a tap, how to use the screen), under the lists: in focus mode
    // Etude's Next and Go again cover the bottom of the screen.
    const py = Math.min(y - 4, LIMIT + 6);
    if (R.pick) {
      const info = infoOf(R.pick), cs = Array.from(R.pick);
      box(14, py, NW - 28, 34, C.panel, C.gold);
      cs.forEach((c, j) => hz(c, 26 + j * 17, py + 17, C.gold, 16));
      const x1 = 22 + cs.length * 17;
      pinyin(info.first, x1, py + 13, C.gold, C.red, "left");
      text(clip(info.gloss, NW - 20 - x1), x1, py + 25, C.white, "left");
    } else if (y > 182) text(spec.hint ?? (sfx.hasVoice?.() && sfx.on ? "TAP A CHARACTER TO HEAR IT" : "TAP A CHARACTER FOR ITS MEANING"), NW / 2, py + 6, C.dim);
  };

  // ---------------------------------------------------------------- a frame
  // A game's drawing can't leave the context changed for what comes after it.
  const scoped = (fn) => { g.save(); try { fn(); } finally { g.restore(); } };
  const draw = () => {
    drawing = []; HZ = [];
    g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = false; g.globalAlpha = 1;
    // with a full-resolution layer (opts.drawHi) the pixel layer starts transparent, so that layer shows through
    if (HI()) g.clearRect(0, 0, NW, NH);
    if (phase === "result") { coreUi = true; drawResult(); coreUi = false; }
    else {
      if (!HI()) { g.fillStyle = C.night; g.fillRect(0, 0, NW, NH); }
      // the scene shakes; the bars don't
      const sx = shake > 0.3 ? Math.round((Math.random() - 0.5) * shake) : 0, sy = shake > 0.3 ? Math.round((Math.random() - 0.5) * shake) : 0;
      scoped(() => { g.translate(sx, sy); hook("draw"); });
      scoped(() => { g.translate(sx, sy); drawFx(); });
      hudNow = hook("hud") || {};
      coreUi = true; topBar(); coreUi = false;
      scoped(() => hook("drawUi"));
      drawToast();
      coreUi = true;
      overlays();
      if (menu && !meta.isOpen) drawMenu();
      coreUi = false;
    }
    buttons = drawing;
    present();
  };
  // Up to the screen, hard-edged; then the hanzi at full resolution. opts.drawHi(ctx): a game's own layer at the
  // screen's full resolution, drawn first, in native units (ctx scaled by core.scale), under the pixel layer.
  const HI = () => typeof opts.drawHi === "function";
  const present = () => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    if (HI()) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save(); ctx.setTransform(scale, 0, 0, scale, 0, 0); ctx.imageSmoothingEnabled = true;
      try { opts.drawHi(ctx); } finally { ctx.restore(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; }
    }
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(low, 0, 0, canvas.width, canvas.height);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (const h of HZ) {
      if (h.a <= 0.02) continue;
      ctx.font = `${Math.round((h.size ?? 15) * scale)}px "HD Kai", "Kaiti SC", "KaiTi", "Noto Serif CJK SC", serif`;
      ctx.fillStyle = h.color; ctx.globalAlpha = Math.min(1, h.a); ctx.fillText(h.c, h.x * scale, h.y * scale + scale * 0.5);
    }
    ctx.globalAlpha = 1;
  };

  // ---------------------------------------------------------------- sizing
  // A new height: the game hears of it (opts.layout) with the bars' new places and how far things moved.
  const layoutInfo = (shift) => ({ NW, NH, TOP, BAR, DY, shift });
  const setHeight = (h) => {
    const shift = h - 480 - DY;
    NH = h; BAR = NH - BAR_H; DY = NH - 480;
    low.height = NH;
    if (started) hook("layout", layoutInfo(shift));
  };
  // The card's width. In focus mode (etude.screen.height) the game fills the screen: as tall as the screen's shape
  // allows (9:16 to about 9:21), then as wide as fits.
  const resize = () => {
    // Never while a stroke is written (a phone's browser bar can slide meanwhile): it's done when the stroke ends.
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
    if (nh !== NH) setHeight(nh);
    cw = Math.floor(cw);
    const ch = Math.floor((cw * NH) / NW), dpr = window.devicePixelRatio || 1;
    stage.style.maxWidth = `${cw}px`;
    canvas.style.width = `${cw}px`; canvas.style.height = `${ch}px`;
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    scale = canvas.width / NW;
    M = Math.ceil(44 / (cw / NW));
    trace("resize", { cw, ch, dpr, screen: etude.screen?.height ?? null });
    if (started) draw();
  };
  new ResizeObserver(resize).observe(etude.root);
  etude.onScreen?.(resize);
  resize();

  // ---------------------------------------------------------------- the loop
  // The game's hooks first run on the first frame, after makeCore has returned and the game has set itself up.
  let last = performance.now(), lastPhase = phase, perfAt = 0, frames = 0, longFrames = 0, worst = 0, snapAt = 0;
  const failed = new Set();
  const loop = (now) => {
    requestAnimationFrame(loop);
    const raw = now - last, dt = Math.min(0.05, Math.max(0, raw) / 1000); last = now;
    try {
      if (!started) { started = true; hook("layout", layoutInfo(0)); }
      if (REC) {
        // frame timing in 5-second windows, a snapshot of the game every 10 seconds, every phase change
        frames++; if (raw > 50) longFrames++; worst = Math.max(worst, raw);
        if (now - T0 - perfAt >= 5000) { REC.perf.push([Math.round(now - T0), frames, longFrames, Math.round(worst)]); perfAt = now - T0; frames = longFrames = worst = 0; }
        liveSnap();
        if (phase === "play" && now - T0 - snapAt >= 10000) { snapAt = now - T0; const s = hook("snapshot"); if (s) trace("snap", s); }
      }
      if (phase === "title" && opts.title === false && ready) start();
      if (!menu) { t += dt; stepFx(dt); }
      if ((phase === "won" || phase === "over") && !menu) { endT += dt; if (endT > ending.delay) finish(); }
      else if (phase === "done") endT += dt;
      if (phase === "play" && !menu) { playTime += dt; hook("update", dt); }
      if (phase !== lastPhase) { const from = lastPhase; lastPhase = phase; trace("phase", { from, to: phase }); if (REC) liveSnap(true); hook("phase", phase, from); }
      draw();
    } catch (err) {
      // keep the loop alive; say each distinct error once
      const msg = String(err?.stack ?? err);
      if (!failed.has(msg)) { failed.add(msg); console.error(err); }
    }
    const ds = stage.dataset;
    ds.phase = phase; ds.ready = ready ? "1" : ""; ds.mode = MODE; ds.hero = hero ?? ""; ds.menu = menu ? "1" : "";
    ds.sound = sfx.on ? "1" : ""; ds.sealed = log.length; ds.hearts = hudNow.hearts ?? "";
    try { const extra = hook("dataset"); if (extra) for (const [k, v] of Object.entries(extra)) ds[k] = v ?? ""; } catch {}
  };
  requestAnimationFrame(loop);

  // ---------------------------------------------------------------- test hooks
  // In the 540-wide space the tools use (native x 2). A game adds its own: core.hd.options = () => ...
  const at = (b) => ({ x: (b.x + b.w / 2) * S, y: (b.y + b.h / 2) * S });
  const hd = (stage.hd = {
    W: NW * S, get H() { return NH * S; }, S,
    phase: () => phase,
    clock: () => playTime,
    // every button drawn last frame that would answer a tap now: { id, x, y (its middle), w, h }
    buttons: () => liveButtons().map((b) => ({ id: b.id, ...at(b), w: b.w * S, h: b.h * S })),
    button: (id) => { const b = liveButtons().find((x) => x.id === id); return b ? at(b) : null; },
    // the middle of the settings menu's card i (the sages, then leaving full screen)
    heroCard: (i) => at(heroCard(i)),
    gear: () => ({ x: (NW - 35) * S, y: 11 * S }),
    // what would be submitted now (without the debug recording)
    answer: () => build(),
    // the result screen's tapped unit
    pick: () => RES?.pick ?? null,
  });

  etude.setReady(false);
  etude.getAnswer(final);
  // Graded: the result screen (at once, when a graded card is opened again).
  etude.onResult(showResult);

  const core = {
    hooks: opts,
    // the screen
    NW, S, TOP, get NH() { return NH; }, get BAR() { return BAR; }, get DY() { return DY; }, get scale() { return scale; }, get minHit() { return M; },
    canvas, stage, g, C, view, MODE, KIND, ENC, GAME,
    // time and phase
    get t() { return t; }, get playTime() { return playTime; }, get phase() { return phase; }, get menu() { return menu; }, get playing() { return phase === "play" && !menu; },
    start, pause, resume, end,
    // assets
    get ready() { return ready; }, get loadErr() { return loadErr; }, img, DATA, SHEETS, KINDS, get WORLD() { return WORLD; }, get WORLD_ID() { return WORLD_ID; },
    get HEROES() { return HEROES; }, get hero() { return hero; }, has, fetchAsset, ref, toBox, modelStrokes,
    // drawing
    text, textW, clip, wrap, pinyin, pinyinW, stripTone, box, dotLine, heart, hz, veil, flatPts, inkPaths, inkOfStroke, get INK() { return meta.ink; }, RIM, learnCharacter,
    drawSheet, drawHero, drawBg, drawButton, button, inBox, inkBand, inkDivider, eraser, INK_LIGHT, INK_DIM,
    burst, sparkle, float, toast, shake: (n) => { shake = Math.max(shake, n); }, buzz,
    // sound
    sfx, chip, say, preloadVoice, charClip, charWord, get quietAt() { return voiceFreeAt; }, get sound() { return sfx.on; }, set sound(v) { setSound(v); },
    // input
    get pen() { return pen; }, dropPen,
    // prompts, the log, the answer
    words, review, wordOf, unitOf, tonesOf, wordFor, infoOf, prompts, log, record, answer: build,
    get died() { return died; }, set died(v) { died = v; },
    resultSpec, fmtTime,
    // debug
    REC, trace, thin, rawOf,
    traceStroke: (s, extra = {}) => trace("stroke", { n: extra.n ?? 1, pts: thin(s), raw: REC ? rawOf(s) : null, by: s.by, dot: !!s.dot, fits: extra.fits ?? [], cands: extra.cands ?? [], ...extra }),
    hd,
  };
  return core;
}
