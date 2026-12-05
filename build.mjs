// Builds Hanzi Daoshi (the pixel game): its card type with assets, the daoshi scheduler and the pack.
//   node build.mjs [stages]     stages: how many stages to include (default: all of HSK 1)
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
const here = new URL(".", import.meta.url).pathname;
const read = (p) => readFileSync(here + p, "utf8");
const json = (p) => JSON.parse(read(p));
const b64 = (p) => readFileSync(here + p).toString("base64");
const STAGES = Number(process.argv[2]) || json("data/stages.json").filter((s) => s.level === 1).length;

const stages = json("data/stages.json").slice(0, STAGES);
const hanzi = json("data/hanzi.json");
const voice = existsSync(here + "audio/out/voice.json") ? json("audio/out/voice.json") : null;
const voiceRoles = existsSync(here + "audio/voices.json") ? (json("audio/voices.json").roles ?? {}) : {};

// ---------------------------------------------------------------- tones as spoken
// Citation tones become what the ear hears: 不 and 一 change before a 4th tone (and 一 before others),
// and in a run of 3rd tones all but the last are said as 2nd.
const spoken = (w, tones) => {
  const ch = Array.from(w), say = tones.slice();
  for (let i = 0; i < ch.length - 1; i++) {
    if (ch[i] === "不" && say[i + 1] === 4) say[i] = 2;
    if (ch[i] === "一" && tones[i] === 1) say[i] = say[i + 1] === 4 || say[i + 1] === 5 ? 2 : 4;
  }
  for (let i = say.length - 2; i >= 0; i--) if (tones[i] === 3 && say[i + 1] === 3 && (i + 1 < say.length - 1 || tones[i + 1] === 3)) say[i] = 2;
  return say.some((t, i) => t !== tones[i]) ? say : undefined;
};
// Readings the data extraction got wrong (data/fixes.json), corrected here so rebuilding data/ keeps them. The
// games show very short glosses (data/short.json, at most 14 characters); the full CC-CEDICT ones go along as
// `def`, for the 学堂.
const FIX = existsSync(here + "data/fixes.json") ? json("data/fixes.json") : { words: {}, chars: {} };
const SHORT = existsSync(here + "data/short.json") ? json("data/short.json") : { words: {}, chars: {} };
// A character said alone; where the voice can't say it alone in the reading taught (便 comes out biàn, taught pián),
// the word it is taught in.
const SOLO_WORD = { 便: "便宜" };
const charClip = (c) => voice?.[`w:${c}`] ? `w:${c}` : SOLO_WORD[c] && voice?.[`w:${SOLO_WORD[c]}`] ? `w:${SOLO_WORD[c]}` : voice?.[`c:${c}`] ? `c:${c}` : null;
const wordOut = (w0, t = w0.t) => {
  const w = { ...w0, ...(FIX.words[w0.w] ?? {}) };
  const out = { w: w.w, p: w.p, syl: w.syl, tones: w.tones, en: [SHORT.words[w.w] ?? w.en[0]], def: w.def ?? w.en.slice(0, 3), t };
  const say = spoken(w.w, w.tones);
  if (say) out.say = say;
  if (voice?.[`w:${w.w}`]) out.a = `w:${w.w}`;
  return out;
};

// ---------------------------------------------------------------- the type
const NUM = "零一二三四五六七八九";
const zhNum = (n) => (n < 10 ? NUM[n] : n < 20 ? "十" + (n % 10 ? NUM[n % 10] : "") : NUM[Math.floor(n / 10)] + "十" + (n % 10 ? NUM[n % 10] : ""));
const used = new Set(stages.flatMap((s) => Array.from(s.chars)));
const sprites = json("pixel/art/out/sprites.json");
const assets = {
  // parts: for the read mode's look-alike choices
  "hanzi.json": Buffer.from(JSON.stringify(hanzi.filter((h) => h.lv === 1 || used.has(h.c)).map(({ c, p, en, s, parts }) => ({ c, p: FIX.chars[c]?.p ?? p, en: [SHORT.chars[c] ?? en[0]], def: FIX.chars[c]?.def ?? en.slice(0, 3), a: charClip(c), s, parts })))).toString("base64"),
  "sprites.json": b64("pixel/art/out/sprites.json"),
  "pixel12.ttf": b64("pixel/art/out/pixel12.ttf"),
  "kai.woff2": b64("pixel/art/out/kai.woff2"), // the labels' hanzi (tools/kai_font.py)
};
// The book always covers all of region 1, even in a smaller test pack.
const bookStages = json("data/stages.json").filter((s) => s.level === 1);
const bookWords = json("data/words.json").filter((w) => w.lv === 1).map((w) => wordOut(w));
const bookTeach = existsSync(here + "data/teach.json") ? json("data/teach.json") : {};
const bookHanzi = new Map(hanzi.map((h) => [h.c, h]));
const book = Object.fromEntries(bookStages.flatMap((s) => Array.from(s.chars, (c) => {
  const h = bookHanzi.get(c), fix = FIX.chars[c] ?? {};
  const lines = bookTeach[c]?.say ?? [];
  const teaching = lines.filter((x) => x.k === "origin" || x.k === "part").map((x) => x.t);
  return [c, { a: charClip(c), p: fix.p ?? h.p, short: SHORT.chars[c] ?? h.en[0], def: fix.def ?? h.en.slice(0, 3), stage: s.index, strokes: h.s.length,
    ...(teaching.length ? { teaching } : {}), ...(bookTeach[c]?.like?.length ? { like: bookTeach[c].like } : {}), words: bookWords.filter((w) => w.w.includes(c)).map((w) => [w.w, w.p, w.en[0], w.a ?? null]) }];
})));
assets["dict.json"] = Buffer.from(JSON.stringify(book)).toString("base64");
for (const b of Object.values(sprites.bosses ?? {})) assets[b.file] = b64(`pixel/art/out/${b.file}`);
for (const h of Object.values(sprites.heroes ?? {})) assets[h.file] = b64(`pixel/art/out/${h.file}`);
for (const w of Object.values(sprites.worlds)) for (const f of [w.bg, ...Object.values(w.enemies).map((e) => e.file)]) assets[f] = b64(`pixel/art/out/${f}`);
// The 学堂's own scene and its master (tools/prep_pixel.py), and what the master says about each character's parts
// and origin (tools/build_teach.mjs), for the characters the pack has.
for (const f of ["hall-study.png", "hall-master.png"]) if (existsSync(here + `pixel/art/out/${f}`)) assets[f] = b64(`pixel/art/out/${f}`);
if (existsSync(here + "data/teach.json")) {
  const teach = json("data/teach.json"), have = new Set(hanzi.filter((h) => h.lv === 1 || used.has(h.c)).map((h) => h.c));
  assets["teach.json"] = Buffer.from(JSON.stringify(Object.fromEntries(Object.entries(teach).filter(([c]) => have.has(c))))).toString("base64");
}
// The shadow theatre: the characters' roles (tools/build_theatre.mjs), its art (theatre/art/out/th-*.webp) with one
// manifest merged from the art groups' (theatre/art/*.json), and its serif for English and pinyin. Shelved since
// 3 Dec 2026 (no write cards, no window in the 学堂), so the pack leaves it out; THEATRE=1 ships it again.
const THEATRE = process.env.THEATRE === "1";
if (THEATRE && existsSync(here + "data/theatre.json")) assets["theatre.json"] = b64("data/theatre.json");
const TH_ART = "theatre/art/";
if (THEATRE && existsSync(here + TH_ART + "out")) {
  const man = { screens: {}, puppets: {} };
  for (const f of readdirSync(here + TH_ART).filter((x) => x.endsWith(".json")).sort()) {
    const m = json(TH_ART + f);
    for (const k of ["screens", "puppets"]) for (const [name, e] of Object.entries(m[k] ?? {})) if (e?.file && existsSync(here + TH_ART + "out/" + e.file)) man[k][name] = e;
  }
  assets["th-assets.json"] = Buffer.from(JSON.stringify(man)).toString("base64");
  for (const f of readdirSync(here + TH_ART + "out").filter((x) => /^th-[\w.-]+\.webp$/.test(x)).sort()) assets[f] = b64(TH_ART + "out/" + f);
}
for (const f of ["th-serif-500.woff2", "th-serif-600.woff2", "th-serif-italic.woff2"]) if (THEATRE && existsSync(here + `pixel/art/out/${f}`)) assets[f] = b64(`pixel/art/out/${f}`);
// The sound effects are synthesized (pixel/src/chip.js), and there is no music.
// The voices: in pieces when tools/split_voice.mjs has cut them (audio/out/split/: a word only needs its own piece
// decoded before it plays), else whole.
const SPLIT = "audio/out/split/";
for (const f of (existsSync(here + "audio/out") ? readdirSync(here + "audio/out") : []).filter((f) => /^voice(-[A-Za-z0-9]+)?\.json$/.test(f)).sort()) {
  const base = f.slice(0, -5);
  if (existsSync(here + SPLIT + f)) {
    assets[f] = b64(SPLIT + f);
    for (const p of readdirSync(here + SPLIT).filter((p) => p.startsWith(base + ".") && p.endsWith(".m4a") && /^\d+$/.test(p.slice(base.length + 1, -4)))) assets[p] = b64(SPLIT + p);
  } else if (existsSync(here + `audio/out/${base}.m4a`)) { assets[f] = b64("audio/out/" + f); assets[`${base}.m4a`] = b64(`audio/out/${base}.m4a`); }
}

const lib = (p) => read(p).replace(/^if \(typeof module.*$/m, "");
const js = read("pixel/src/card.src.js")
  .replace("__RECOG__", lib("src/recog.js"))
  .replace("__JUDGE__", lib("src/judge.js"))
  .replace("__BRUSH__", lib("pixel/src/brush.js"))
  .replace("__TONE__", lib("src/tone.js"))
  .replace("__AUDIO__", read("src/audio.js"))
  .replace("__READ__", lib("src/read.js"))
  .replace("__CHIP__", read("pixel/src/chip.js"))
  .replace("__META__", read("pixel/src/meta.js"))
  // the shared core and each face's own game (pixel/src/games/*.js, in name order)
  .replace("__CORE__", () => `const HD_VOICES = ${JSON.stringify(voiceRoles)};\n` + (existsSync(here + "pixel/src/core.js") ? read("pixel/src/core.js") : ""))
  .replace("__GAMES__", () => (existsSync(here + "pixel/src/games") ? readdirSync(here + "pixel/src/games").filter((f) => f.endsWith(".js")).sort().map((f) => read(`pixel/src/games/${f}`)).join("\n") : "")) + "\n" + read("src/result.js");
const scheduler = { ...json("scheduler/scheduler.json"), schedule: read("scheduler/schedule.js") };
const schedulerDefaults = Object.fromEntries(scheduler.options.map((o) => [o.name, o.default]));

const type = {
  id: "hanzi-pixel",
  name: "Hanzi Daoshi Pixel",
  description: "A 16-bit game for Chinese characters. Each stage starts with a lesson in the schoolhouse (学堂): its new characters met, watched, traced over red models, copied and written from memory, untimed. Then the games: reading, tones and listening each have a game of their own. The region's boss and its Tower are demon fights: demons wait with a word missing a character, and the talisman of the character you write finds its demon. One card per stage and mode; Etude picks each run's difficulty from how you've been doing.",
  faces: ["learn", "write", "tones", "read", "listen"],
  // A stage's lesson comes first: Etude brings an item's new cards in the order its faces are listed here (the cards'
  // creation order), so the 学堂 is met before the stage's games. The boss and the Tower have no lesson. Tones and
  // listening need recordings: a stage gets those cards once its words have clips.
  facesWhen: `const words = Array.isArray(fields.words) ? fields.words : [];
const heard = (c) => words.some((w) => w && w.a && (w.t ?? []).some((k) => Array.from(w.w)[k] === c));
const chars = Array.from(String(fields.chars ?? ""));
const games = chars.length && chars.every(heard) ? ["write", "tones", "read", "listen"] : ["write", "read"];
// A stage's writing is its lesson: the shadow theatre's write cards are out until it comes back inside the 学堂.
return String(fields.kind ?? "stage") === "stage" && chars.length ? ["learn", ...games.filter((f) => f !== "write")] : games;`,
  // The lesson is scored on writing from memory, so it trains (and is measured as) writing: it shares that skill's
  // level frontier, so a region's lessons open with its writing, and adds no skill of its own to placement.
  skills: { learn: "writing", write: "writing", tones: "tones", read: "reading", listen: "listening" },
  variants: { field: "encounters" },
  scheduler: "daoshi",
  schedulerOptions: schedulerDefaults,
  titleField: "title",
  fields: [
    { name: "title", kind: "text", description: "The stage's name, e.g. 第一难 · 一." },
    { name: "chars", kind: "text", description: "The characters this stage teaches." },
    { name: "words", kind: "json", description: "Words that carry them: { w, p, syl, tones, say?, en, t (indexes of the stage's characters), a? (voice clip) }." },
    { name: "review", kind: "json", description: "Words from earlier stages mixed into harder encounters, same shape, with t naming the reviewed character." },
    { name: "encounters", kind: "json", description: "The run's difficulty versions: { id: trail | road | night | storm, difficulty 0–1, requires: earlier stage ids }; lesson and refresher are the 学堂's (the learn face), there for their prior difficulty." },
    { name: "kind", kind: "text", default: "stage", description: "stage (each character twice), boss (a sample of the region's characters against its boss: the level check) or tower (the region's characters, endlessly)." },
    { name: "target", kind: "number", default: 30, description: "The Tower: how many characters make a full score." },
    { name: "level", kind: "number", default: 1, description: "The stage's HSK level." },
    { name: "world", kind: "text", default: "cycle", description: "The world to play in (courtyard, diyu, celestial, flaming, neon, gbc, inkpixel, or pagoda, the boss arena), or cycle to take turns (boss fights take the pagoda)." },
    { name: "speed", kind: "number", default: 1, description: "How fast demons come. 1 is normal." },
    { name: "hints", kind: "boolean", default: true, description: "Show the next stroke (or tone) after mistakes; ? shows the whole character." },
    { name: "sound", kind: "boolean", default: true, description: "Sound and voice (can also be toggled in the game)." },
  ],
  prepare: read("src/prepare.js"),
  template: { html: read("src/template.html"), css: read("src/style.css") + read("pixel/src/style.css"), js },
  grader: { kind: "script", code: read("src/grade.js") },
  demo: read("src/demo.js"),
  showVerdict: false,
  // A game made for one screen: Etude shows it in focus mode, the whole screen on a phone (Etude after 3.2.0).
  fitScreen: true,
  // A stage's games wait for its lesson: while the stage's learn card is new, its other new cards stay out of the
  // queue (Etude's leadFaces, after 3.2.0; older versions ignore it and go by the order the faces were created).
  leadFaces: ["learn"],
  metrics: [
    { key: "sealed", label: "Demons sealed", better: "higher", digits: 0 },
    { key: "perChar", label: "Seconds per character", unit: "s", better: "lower", digits: 1 },
    { key: "clean", label: "Clean characters", unit: "%", better: "higher", digits: 0 },
    { key: "tones", label: "Tones right", unit: "%", better: "higher", digits: 0 },
    { key: "maxCombo", label: "Best streak", better: "higher", digits: 0 },
  ],
  assets,
};

// ---------------------------------------------------------------- items
// The deck keeps the name it had beside the ink edition (now on the hanzi-daoshi-ink-backup branch),
// so collections that already study it carry on.
const DECK = "Hanzi Daoshi Pixel";
const REGION = { 1: "1 · Temple Night (HSK 1)", 2: "2 · Sand Ridge (HSK 2)", 3: "3 · Bone Ridge (HSK 3)" };
const all = json("data/stages.json");
const itemsFor = (typeId, deck, region) => stages.map((st) => {
  const idOf = (s) => `${typeId}.s${String(s.index).padStart(2, "0")}`;
  const before = all.filter((s) => s.index < st.index);
  // One review word per earlier character: the first word of its own stage that carries it.
  const review = [];
  for (const s of before) {
    for (const c of s.chars) {
      const w = s.words.find((x) => x.t.some((k) => Array.from(x.w)[k] === c));
      if (w) review.push(wordOut(w, [Array.from(w.w).indexOf(c)]));
    }
  }
  const prev = (n) => before.slice(-n).map(idOf);
  return {
    id: idOf(st),
    type: typeId,
    deck: `${deck}::${region[st.level]}`,
    tags: ["chinese", "hanzi", `hsk::${st.level}`, `stage::${String(st.index).padStart(2, "0")}`],
    fields: {
      title: `第${zhNum(st.index)}难 · ${Array.from(st.chars)[0]}`,
      chars: st.chars,
      words: st.words.map((w) => wordOut(w)),
      review,
      encounters: [
        { id: "trail", difficulty: 0.2, requires: [] },
        { id: "road", difficulty: 0.45, requires: prev(1) },
        { id: "night", difficulty: 0.65, requires: prev(2) },
        { id: "storm", difficulty: 0.85, requires: prev(3) },
        // the 学堂: a first lesson writes each character right after teaching it; a refresher asks first
        { id: "lesson", difficulty: 0.15, requires: [] },
        { id: "refresher", difficulty: 0.35, requires: [] },
      ],
      kind: "stage", level: st.level, world: "cycle", speed: 1, hints: true, sound: true,
    },
    source: "Characters and words: HSK 2025 syllabus. Strokes: Make Me a Hanzi. Glosses: CC-CEDICT.",
    notes: "",
  };
});
const LEVELS = [...new Set(stages.map((s) => s.level))];
// Each region's boss (its level check, after its stages) and its floor of the Tower, from the included stages.
const BOSS = { 1: "黑熊精 · The Black Bear Spirit", 2: "黄风怪 · The Yellow Wind Demon", 3: "白骨夫人 · The White Bone Lady" };
const TOWER = { 1: "无尽塔 · 黑松林", 2: "无尽塔 · 黄沙岭", 3: "无尽塔 · 白骨岭" };
const regionItems = (typeId, deck, region, towerDeck) => LEVELS.flatMap((lv) => {
  const sts = stages.filter((s) => s.level === lv);
  const fields = {
    chars: sts.map((s) => s.chars).join(""),
    words: sts.flatMap((s) => s.words.map((w) => wordOut(w))),
    review: [],
    encounters: ["trail", "road", "night", "storm"].map((id, i) => ({ id, difficulty: [0.2, 0.45, 0.65, 0.85][i], requires: [] })),
    level: lv, world: "cycle", speed: 1, hints: true, sound: true,
  };
  const source = "Characters and words: HSK 2025 syllabus. Strokes: Make Me a Hanzi. Glosses: CC-CEDICT.";
  return [
    { id: `${typeId}.boss${lv}`, type: typeId, deck: `${deck}::${region[lv]}`, tags: ["chinese", "hanzi", `hsk::${lv}`, `boss::${lv}`], fields: { ...fields, title: BOSS[lv], kind: "boss" }, source, notes: "" },
    { id: `${typeId}.tower${lv}`, type: typeId, deck: towerDeck, tags: ["chinese", "hanzi", "tower", `hsk::${lv}`], fields: { ...fields, title: TOWER[lv], kind: "tower", target: 30 }, source, notes: "" },
  ];
});
const TOWER_DECK = `${DECK} · Tower`;
const items = [...itemsFor(type.id, DECK, REGION), ...regionItems(type.id, DECK, REGION, TOWER_DECK)];

const pack = {
  etude: "pack/1",
  name: "Hanzi Daoshi",
  description: "Write Chinese characters to seal the demons waiting in the courtyard.",
  schedulers: [scheduler],
  presets: [{
    id: "hanzi-daoshi",
    name: "Hanzi Daoshi",
    config: {
      adaptiveChallenge: true, adaptivePace: true, targetSuccess: 0.85, minutesPerDay: 15,
      newPerDayMin: 1, newPerDayMax: 8, // two stages of four on a good day (a stage is a lesson and three games)
      // Caps per face, inside the day's new cards: at most two lessons a day. A stage's games wait for its lesson
      // (leadFaces on the type) and come right after it, the same day: burySiblings off, so a new player reaches the
      // games on day one instead of only meeting the master.
      newPerFace: { learn: 2, read: 2, tones: 2, write: 1, listen: 1 },
      burySiblings: false,
      levels: [{ tag: "hsk::1", check: "boss::1" }, { tag: "hsk::2", check: "boss::2" }, { tag: "hsk::3", check: "boss::3" }],
      levelAdvanceAt: 0.8, levelMix: 0.2, quickChecksPerDay: 12,
      schedulerOptions: schedulerDefaults,
    },
  }, {
    // The Tower is endless play over what you know: always there, outside the adaptive deck's signals.
    id: "hanzi-daoshi-tower",
    name: "Hanzi Daoshi · Tower",
    config: { scheduler: "drill", schedulerOptions: { perDay: 0 } },
  }],
  decks: [
    { name: DECK, preset: "hanzi-daoshi", description: "Mandarin characters as a 16-bit game. Each stage teaches four characters of the HSK 2025 syllabus, first in a lesson, then in the games; each card is one stage in one mode (the lesson, writing, reading, listening or tones). Demons drop in and wait with their words; seal them before their timers run out. Stages you master come back less often, and Etude picks each run's difficulty from how you've been doing.", instructions: "" },
    ...LEVELS.map((lv) => ({ name: `${DECK}::${REGION[lv]}`, description: "", instructions: "" })),
    { name: TOWER_DECK, preset: "hanzi-daoshi-tower", description: "The endless Tower: every character of a region, again and again, until your hearts run out. Score: how far you climb.", instructions: "" },
  ],
  types: [type],
  items,
};
// OUT: where the pack goes (default dist/pack.json), so builds side by side don't overwrite each other.
const OUT = process.env.OUT ?? here + "dist/pack.json";
mkdirSync(OUT.replace(/[^/]*$/, ""), { recursive: true });
writeFileSync(OUT, JSON.stringify(pack));
const kb = (s) => (Buffer.byteLength(s) / 1024).toFixed(0) + " KB";
console.log(`${stages.length} stages (${items.length} items), card.js ${kb(js)}, assets ${kb(Object.values(assets).join(""))} b64, pack ${kb(JSON.stringify(pack))}${voice ? ", with voice" : ", no voice yet"}`);
