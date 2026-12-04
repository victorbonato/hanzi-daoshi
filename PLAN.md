# Hanzi Daoshi (汉字道士): plan

Status, 29 Oct 2026: the game is now the **pixel edition** only (card type `hanzi-pixel`, DESIGN.md). The first-person ink-wash edition this plan was written for was shelved. What the plan says about learning (sections 1, 4, 5, 9–12) holds for the pixel game; sections 3, 6 and 7 describe the ink game's presentation and are kept for reference. What's missing is in the roadmap (13).

Contents: 1 Purpose · 3 The game · 4 Using Etude's drill and practice features · 5 Content · 6 Art · 7 Sound · 8 Code · 9 Tests · 10 Phases · 11 Engine constraints · 12 Decisions · 13 Roadmap

## 1. Purpose

Hanzi Daoshi takes an English speaker (Portuguese later) from no Chinese to reading, hearing and writing the simplified characters of HSK 1–3 with the right tones, until it's automatic.

It's a game because the target is speed and automaticity: writing 友 in three seconds without thinking about it, or hearing *xuésheng* and knowing it's 学生 before the demon reaches you. It's a drill rather than an FSRS deck because what we train is a skill measured on every run (accuracy, seconds per character, clean strokes), not an isolated fact whose forgetting FSRS should predict.

By the end of HSK 3 the learner can:

- write the 655 characters in stroke order from a word, its pinyin and its meaning, with ≥ 85% clean (no wrong stroke, no hint) and under 6 s per character;
- name the tones of single syllables and two-syllable words they hear, ≥ 90% right;
- read every character aloud in their head (pick its pinyin with tone), ≥ 90% right;
- write words from dictation, with only the audio.

Etude measures all of this itself: `etude stats skills` (one skill per game mode, with its `typical` success against `targetSuccess`), the per-card metrics, and the rank histogram (4.1).

First public version: region 1 (HSK 1) complete. HSK 4–6 could be a "second journey" later.

## 3. The game

### 3.1 Fantasy

You are a 道士, a Taoist priest, on a mountain road from *Journey to the West*, at night. Yaoguai (demons) come out of the fog. Your left hand holds a ritual bell (三清铃) or a peachwood sword (桃木剑); your right hand holds a brush loaded with cinnabar ink. In the middle of the screen hangs a strip of yellow talisman paper (符纸). Writing a character on it *is* painting a talisman (符). When the character is complete, the paper's edges catch fire, it flies, and it sticks to the demon's forehead. A hopping jiangshi freezes mid-jump; the demon breaks apart into ink and embers. Your lives are three sticks of incense (香) that go out one by one.

### 3.2 Modes (the card's faces)

Each stage item makes four cards, one per face. Each face is a different combat verb and a different skill.

| Face | Skill | The demon brings | You | Checked by |
|---|---|---|---|---|
| `write` 写符 | writing | a word with the target character blanked | write the character in stroke order | `recog.js` |
| `tones` 辨声 | tones | a shouted syllable or word (audio) | draw the contour of each tone | `tone.js` (new) |
| `read` 识妖 | reading | a character on its forehead | slash the one talisman (of three) with the right pinyin | tap |
| `listen` 听写 | listening | only the audio of a word | write its character(s) | `recog.js` |

Examples:

- **write**: the banner reads **朋＿ · péngyou · friend** (and the word is spoken). You write 友: 一, then 丿, then ㇇, then ㇏. If your third stroke goes the wrong way, it flashes red and the toast says "OTHER WAY". Two wrong strokes in a row and the next stroke is drawn for you as a gold ghost.
- **tones**: a demon shrieks *māma* (妈妈). You draw a flat line (first tone) and then tap (neutral tone). For 你好 you hear *ní hǎo* (third-tone sandhi): you draw what you *hear*, rising then dipping, and the result screen notes "written nǐ, said ní: two third tones in a row".
- **read**: 那 burns on a wolf's forehead. Three talismans float in: **nà**, **nǎ**, **nā**. The wrong ones are chosen to confuse: the same syllable with another tone, or the reading of a look-alike (哪 *nǎ*).
- **listen**: you only hear *xuésheng*. You write 学, then 生. On a phone, this is the hardest mode.

Why words and not bare characters: many characters are bound (友 lives almost only in 朋友), and Mandarin is full of homophones (*shì*: 是 事 市 试 室). A word with a blank removes the ambiguity and teaches real vocabulary at the same time.

### 3.3 A stage run, step by step

Take stage 7, "口" (new characters 口 吃 喝 叫 号 … 11 in all; the review pool holds the characters of stages 1–6).

1. **Title screen**: "第七难 · 口". It shows the encounter Etude picked for this run ("Night road: no pinyin, faster") and the reason ("you've been getting almost everything right"). Tap to start.
2. **Waves**: wolves and rats walk out of the fog. The nearest one carries the prompt: **＿饭 · chīfàn · to eat (a meal)**. You write 吃 (6 strokes). The talisman flies, the wolf burns. Next prompt: **喝＿ · hē shuǐ · drink water**, so you write 水, a review character from stage 2.
3. **An elite** (a wolf captain) carries a whole two-character word, **号码 · hàomǎ · number**, behind a shield: you have to write both 号 and 码 before it reaches you. (码 isn't a stage-7 character; it's shown filled in unless the encounter asks for it.)
4. **Mistakes**: you start 喝 with the wrong stroke; it flashes red. You press `?` and the whole character plays stroke by stroke. That counts as a hint for 喝 in this run, and 喝 comes back two prompts later.
5. **Qi** (法力): five clean characters in a row fill the bar. Full bar: a thunder talisman appears, and writing 雷 clears every demon on screen. It rewards fluency without touching the score.
6. **End**: after sealing N = 22 demons (each of the 11 new characters at least twice) you win; if the third incense goes out first, you fall. Either way the card submits the log.
7. **Result screen** (like Kanji Mage's): demons sealed, seconds per character, % clean, tones right, "what got you" (the character on screen when you fell), and the characters that needed a hint or a second try.

### 3.4 Regions and enemies

All designs are original, drawn from *Journey to the West* (public domain) and Chinese folklore. Each enemy carries a mechanic that serves the learning:

| Region (level) | Setting | Enemies | Mechanic |
|---|---|---|---|
| 1 · 黑松林, Black Pine Forest (HSK 1) | stone path, lanterns, fireflies, blue fog | 狼妖 armoured wolf (basic), 鼠精 fast rat, 僵尸 jiangshi (hops in bursts); boss 黑熊精, the Black Bear Spirit | the jiangshi tests timing; the boss is two-character words in three phases |
| 2 · 黄沙岭, Yellow Sand Ridge (HSK 2) | broken Buddha statues, sandstorm, ochre | 沙鼠兵 rat spearmen, 蝎子精 scorpion spirit (her poison blurs the pinyin), 石妖 stone guardian (takes two talismans); boss 黄风怪, the Yellow Wind Demon | wind blows the pinyin away: recall from meaning + audio only |
| 3 · 白骨岭, White Bone Ridge (HSK 3) | snowed-in temple, webs, red moon | 骷髅兵 skeleton soldiers, 蜘蛛精 spider spirits (a web locks your brush for a second), 白骨精 the shapeshifter (shows a look-alike character as a decoy); boss 白骨夫人, the White Bone Lady, in three disguises (三打白骨精, "Sun Wukong strikes the White Bone Demon three times") | decoys are look-alikes: 买/卖, 人/入, 己/已 |

Example of a decoy: the White Bone Spirit's banner reads **＿东西 · mǎi dōngxi · to buy things**, but its forehead flickers 卖 (*mài*, to sell). If you copy what you see instead of recalling 买, your second stroke (the vertical of 十) doesn't match 买's second stroke (a dot), the checker rejects it and the spirit laughs. Pairs written with the same strokes, like 己/已, can't be told apart by the checker, so they're decoys in `read` instead (*jǐ* or *yǐ*?).

### 3.5 Scoring

Etude's rule is "grade what the card schedules". A stage card schedules its own ~8 characters (11 in this example), so the run's score counts only those. Review characters are logged in `details.log` but don't move the score.

Points per appearance of a stage character:

| Outcome | Points |
|---|---|
| clean (no wrong stroke, no hint) | 1 |
| one wrong stroke | 0.7 (−0.15 per extra wrong stroke, minimum 0.3) |
| hinted (`?` or the automatic ghost) | 0.25 |
| never written (you fell first) | 0 |

`score = Σ points / N`, where N is the number of stage-character appearances the run planned (22 in stage 7).

Worked example: 15 clean (15), 4 with one wrong stroke (4 × 0.7 = 2.8), 2 hinted (2 × 0.25 = 0.5), 1 never reached (0): (15 + 2.8 + 0.5) / 22 = **0.83**. That's just under a pass at 0.85.

For `tones`: right on the first try = 1, on the second = 0.4. For `read`: right = 1.

What the grader returns for that run (abridged):

```json
{
  "score": 0.83,
  "details": {
    "sealed": 21, "perChar": 4.6, "clean": 68, "tones": null, "maxCombo": 6,
    "died": "叫", "encounter": "night",
    "log": [["吃", 3900, 0, 0, 0], ["水", 2100, 0, 0, 1], ["喝", 9800, 1, 1, 0], ["号", 4400, 0, 0, 0]]
  }
}
```

Each log entry is `[character, ms, wrong strokes, hinted, review]`.

## 4. Using Etude's drill and practice features

This section maps each Etude feature to its job in the game. Settings are in 4.8.

### 4.1 The `daoshi` scheduler: a drill that spaces out

Built-in `drill` brings a card back on every practice day, forever. That's right for one typing test, wrong for 83 stages. `daoshi` is a script scheduler shipped in the pack (`"schedulers": [...]`) and named by the type (`"scheduler": "daoshi"`). It has `ratings: false`, so the learner never sees Again/Hard/Good/Easy, only **Next** and **Go again**, and the score is what's recorded. But it keeps a **rank** per stage: a run at or above `passAt` raises it, a run under `failBelow` drops it by two, and the rank sets how long until the stage comes back.

```js
// scheduler/schedule.js
const DAYS = [0, 1, 3, 7, 14, 30, 60]; // days until the stage comes back, by rank
const prev = card.state ?? { rank: 0, runs: 0, best: null };
const s = attempt.score;
const pass = s != null && s >= options.passAt;
const fail = s == null || s < options.failBelow;
const rank = pass ? Math.min(DAYS.length - 1, prev.rank + 1) : fail ? Math.max(0, prev.rank - 2) : prev.rank;
const state = { rank, runs: prev.runs + 1, best: s == null ? prev.best : Math.max(prev.best ?? 0, s), last: s };
// Not passed and tries left today: the stage stays available right away.
if (!pass && ctx.doneToday + 1 < options.triesPerDay) return { due: ctx.now, state };
return { due: ctx.day[Math.min(Math.max(1, DAYS[rank]), options.maxDays)], state };
```

Options: `passAt` 0.85 (the same as the deck's `targetSuccess`), `failBelow` 0.5, `triesPerDay` 2, `maxDays` 90.

Example: stage 7's first two weeks.

| Day | Run score | What happens | Rank | Back |
|---|---|---|---|---|
| 1 | 0.62 | not a pass, one try left today | 0 | right away |
| 1 | 0.79 | not a pass, tries used up | 0 | day 2 |
| 2 | 0.88 | pass | 1 | day 3 |
| 3 | 0.90 | pass | 2 | day 6 |
| 6 | 0.86 | pass | 3 | day 13 |
| 13 | 0.41 | fail: rank drops by two, retry today | 1 | right away |
| 13 | 0.87 | pass | 2 | day 16 |

With `"stats": { "groupBy": "rank", "label": "Rank" }` in `scheduler.json`, the deck's Stats page draws a "stages by rank" histogram. The ranks get names in the game: 凡人 mortal → 道童 acolyte → 道士 priest → 法师 master → 真人 adept → 天师 celestial master → 仙 immortal.

### 4.2 Adaptive challenge: Etude picks the encounter (goal `practice`)

On an adaptive deck, Etude hands each card's prepare script a `learner` object. On a scheduler with `ratings: false`, `learner.goal` is always `practice`, which means: adapt the challenge freely, aiming at `learner.target` (the deck's `targetSuccess`). Nothing is being measured for a memory model, so moving the difficulty is safe.

Every stage has four **encounters**, listed in a json field that the type declares as its variants (`"variants": { "field": "encounters" }`):

| id | Prior difficulty | Prompt | Stroke ghost | Pace | Review mix |
|---|---|---|---|---|---|
| `trail` | 0.2 | word + pinyin + meaning + audio | after 1 mistake | slow | none |
| `road` | 0.45 | word + pinyin + meaning | after 2 mistakes | normal | 20% |
| `night` | 0.65 | word + meaning + audio, no pinyin | after 2 mistakes | fast | 30% |
| `storm` | 0.85 | meaning only (or audio only) | never automatic | very fast, more elites | 50% |

Before prepare runs, Etude annotates each encounter with numbers from the learner's history:

- `_p`: the predicted chance this learner scores a pass on it (from their ability in this face's skill and the encounter's estimated difficulty, Elo-style);
- `_known`: the share of the stages it `requires` that the learner currently holds;
- `_seen`: how often this card has shown it;
- `_difficulty`: its difficulty estimate, recalibrated after every run.

Prepare then keeps the encounters with the best `_known` and picks the one whose `_p` is closest to the target:

```js
// src/prepare.js (excerpt)
const list = fields.encounters;
if (!learner) return run(list.find((e) => e.id === "road")); // adaptive off: a sensible default
const best = Math.max(...list.map((e) => e._known));
const cost = (e) => Math.abs(e._p - learner.target) + 0.05 * e._seen;
const pick = list.filter((e) => e._known >= best).sort((a, b) => cost(a) - cost(b))[0];
return { ...run(pick), variant: pick.id, reason: REASON[pick.id] };
```

Example, target 0.85, writing skill:

| Encounter | `_p` | `_known` | `_seen` | cost |
|---|---|---|---|---|
| trail | 0.97 | 1 | 2 | 0.12 + 0.10 = 0.22 |
| road | 0.91 | 1 | 3 | 0.06 + 0.15 = 0.21 |
| night | 0.83 | 1 | 1 | 0.02 + 0.05 = **0.07** |
| storm | 0.64 | 0.67 | 0 | excluded: it mixes in stage 6, which isn't held yet |

So this run is a `night` encounter, and the title screen says why. If the learner then scores 0.95, their writing ability goes up, `night`'s difficulty estimate goes down a little, and once stage 6 is held, `storm` becomes eligible. The game never needs its own difficulty logic: Etude's estimates do it, from real results, and `etude stats skills` shows them.

Faces map to skills: `"skills": { "write": "writing", "tones": "tones", "read": "reading", "listen": "listening" }`. A learner can be fast at reading and slow at writing, and each mode adapts on its own. With the adaptive challenge off, `learner` is `null` and prepare falls back to `road`; `etude pack check` runs prepare both ways.

### 4.3 Regions as levels, bosses as level checks

The deck's `levels` setting gates new material by tag:

```json
"levels": [
  { "tag": "hsk::1", "check": "boss::1" },
  { "tag": "hsk::2", "check": "boss::2" },
  { "tag": "hsk::3", "check": "boss::3" }
],
"levelAdvanceAt": 0.8,
"levelMix": 0.2
```

New cards come from region 1 first. On a scheduler without a memory model, a stage counts as **held** once its last three runs passed. When 80% of region 1's stages are held (22 of 27), region 2 opens, and 20% of new cards come from it from then on. Each region's boss is an item tagged with the level's `check` tag. Its last score against the target counts as the level check. The boss item has all four faces, so each skill faces its own boss.

### 4.4 Placement: the sect exam (宗门考核)

A learner who already knows some Chinese shouldn't sit through region 1. "Find my level" (custom study menu in the app, `etude study next --placement <session>` in the CLI) serves placement probes: real stage runs, three per band, bisecting the bands.

Example: the learner took a semester of Chinese. Three HSK 1 probes score 0.90, 0.88 and 0.92 (passed). Three HSK 2 probes score 0.40, 0.55 and 0.30 (failed). They're placed at HSK 2. Region 1's stages now count as known and come up as **quick checks**, mixed in with the new HSK 2 stages (up to `quickChecksPerDay`). If fewer than 60% of at least 10 quick checks in HSK 1 pass, the placement drops back to HSK 1.

### 4.5 Pace: how many new stages a day

`adaptivePace: true` sets each day's new-card limit from two signals: how well recently learned stages held (on a drill, a run passes at the target) and study time against `minutesPerDay`.

Example: with `minutesPerDay: 15` and runs of about 2.5 minutes, a day is about six runs. If young stages are holding, the pace allows up to `newPerDayMax: 4` new cards; if they're slipping, it drops to `newPerDayMin: 1`. `newPerFace` keeps the faces in a sensible order inside that limit: `{ "read": 2, "tones": 2, "write": 1, "listen": 1 }` lets reading and tones of a stage arrive before its writing. Placement probes and quick checks don't count as taught.

A typical day: open the deck, play the 3–4 stage runs that are due (a mix of faces), then 1–2 new ones. About 15 minutes.

### 4.6 Stats

- **Metrics** on the type, charted per card over time: Sealed, Seconds per character (`"better": "lower"`), Clean %, Tones %, Best combo.
- **Stages by rank** histogram, from the scheduler's `stats.groupBy`.
- **Skills** (`etude stats skills` and the app's skills panel): the four skills, each with its ability, success rate, current region and placement.

### 4.7 Everything else

- **Go again** is the rematch. It records the run (it moves the rank and the estimates) and starts another run of the same stage at once; prepare runs again, so the new encounter already reflects the run you just played.
- **Another variant** (shown as "practice, not scheduled") is free play: the run is logged but doesn't move the rank or feed the estimates. The result screen should make the difference between the two obvious.
- **The Tower (无尽塔)**: one item per region, in a separate top-level deck on built-in `drill` with `perDay: 0`. It's Kanji Mage's endless run over every character you already hold; score = sealed ÷ target. It stays outside the adaptive deck so its runs don't mix with the stage signals.
- **Watch mode**: `demo.js` returns a plausible run (a log with a few mistakes and a hint), for the deck tour and for recording the Market clip.
- **Tags** for custom study: `hsk::1`, `stage::07`, `radical::口`, `theme::family`. Example: "only stages with 氵" is the search `tag:radical::氵`.
- **`facesWhen`** creates the `tones` and `listen` cards only once a stage has audio. A region can ship before all its audio exists, and those cards appear when the audio does, with nothing lost.

### 4.8 Deck settings

The scheduler comes from the type, so only the Tower deck overrides it (`"scheduler": "drill"`, `"schedulerOptions": { "perDay": 0 }`). The main deck's preset:

```json
{
  "adaptiveChallenge": true,
  "adaptivePace": true,
  "targetSuccess": 0.85,
  "minutesPerDay": 15,
  "newPerDayMin": 1,
  "newPerDayMax": 4,
  "newPerFace": { "read": 2, "tones": 2, "write": 1, "listen": 1 },
  "levels": [{ "tag": "hsk::1", "check": "boss::1" }, { "tag": "hsk::2", "check": "boss::2" }, { "tag": "hsk::3", "check": "boss::3" }],
  "levelAdvanceAt": 0.8,
  "levelMix": 0.2,
  "quickChecksPerDay": 12,
  "schedulerOptions": { "passAt": 0.85, "failBelow": 0.5, "triesPerDay": 2, "maxDays": 90 }
}
```

Deck tree:

```
Hanzi Daoshi                         adaptive preset above
├── 1 · Black Pine Forest (HSK 1)    stages 1–31 + boss
├── 2 · Yellow Sand Ridge (HSK 2)    stages 32–47 + boss
└── 3 · White Bone Ridge (HSK 3)     stages 48–83 + boss
Hanzi Daoshi · Tower                 drill, perDay 0, one item per region
```

## 5. Content

### 5.1 The stages

The syllabus is the HSK 2025 revision, levels 1–3 (decision 1), from the lists extracted from the official syllabus (PyPI `hsk30` 0.2.1). Levels 1–3 have **655 characters** (246 + 125 + 284) and 988 words: fewer than the 900 the first draft assumed. They split into **83 stages of about 8 characters** (31 + 16 + 36). The 81 tribulations stay as the story's frame (the 九九八十一难 of *Journey to the West*); the last two stages of region 3 can be the final trial.

Ordering inside a level:

1. Components before the characters built from them: 口 before 吃 喝 叫 号; 女 before 好 妈 她.
2. Then frequency.
3. Each character gets 1–3 words from its level (or earlier ones) that use it. 友 gets 朋友; 号 gets 号码 and 几号.

### 5.2 One item = one stage

| Field | Kind | Example |
|---|---|---|
| `title` | text | 第七难 · 口 |
| `chars` | text | 口吃喝叫号… (the new characters) |
| `words` | json | see below |
| `reviewChars` | text | characters of earlier stages, filled in by the build (prepare can't read other items) |
| `encounters` | json | the four encounters (4.2) |
| `lang`, `speed`, `sound`, `hints` | settings | `both`, 1, true, true |

A full item (abridged):

```json
{
  "id": "hanzi-daoshi.s07",
  "type": "hanzi-daoshi",
  "deck": "Hanzi Daoshi::1 · Black Pine Forest (HSK 1)",
  "tags": ["hsk::1", "stage::07", "radical::口"],
  "fields": {
    "title": "第七难 · 口",
    "chars": "口吃喝叫号",
    "words": [
      { "w": "吃饭", "p": "chīfàn", "en": "to eat (a meal)", "pt": "comer, fazer uma refeição", "a": "w0118", "t": [0] },
      { "w": "喝水", "p": "hē shuǐ", "en": "to drink water", "pt": "beber água", "a": "w0204", "t": [0] },
      { "w": "号码", "p": "hàomǎ", "en": "number", "pt": "número", "a": "w0233", "t": [0] }
    ],
    "reviewChars": "一二三人大小水火山日月女好妈她…",
    "encounters": [
      { "id": "trail", "difficulty": 0.2, "requires": [] },
      { "id": "road", "difficulty": 0.45, "requires": ["hanzi-daoshi.s06"] },
      { "id": "night", "difficulty": 0.65, "requires": ["hanzi-daoshi.s05", "hanzi-daoshi.s06"] },
      { "id": "storm", "difficulty": 0.85, "requires": ["hanzi-daoshi.s04", "hanzi-daoshi.s05", "hanzi-daoshi.s06"] }
    ],
    "lang": "both", "speed": 1, "sound": true, "hints": true
  }
}
```

In `words`, `t` holds the indexes of the target characters inside the word (the ones this stage teaches), and `a` is the audio clip id in the region's sprite. Boss ids: `hanzi-daoshi.boss1`; Tower: `hanzi-daoshi.tower1`.

### 5.3 Data (what works now)

- **Strokes and stroke order**: Make Me a Hanzi `graphics.txt`, which has per-stroke medians in mainland stroke order. KanjiVG can't be reused: Japanese order differs for a number of characters. Medians live in a 1024 box with y pointing up; convert to `recog.js`'s 109 box with `x · 109/1024` and `(900 − y) · 109/1024`.
- **Components and radicals**: Make Me a Hanzi `dictionary.txt`, for the component-first ordering, `radical::` tags and look-alike pairs.
- **Meanings and pinyin**: CC-CEDICT plus the HSK list, English only at first. Portuguese glosses come later (generated and reviewed: there's no good open source).
- **`read` distractors**: the same syllable with other tones (CC-CEDICT), and readings of characters sharing a component (decomposition). Example for 那 *nà*: *nǎ* (哪), *nā*.
- **Audio**: the full deck needs ~2,200 words (HSK 1–3) and ~1,300 toned syllables. The prototype needs a few dozen clips, made with ElevenLabs, voice Martin Li (`WuLq5z7nEcrhppO0ZQJw`), by `tools/tts.mjs` at build time and cached so a rebuild doesn't pay twice. Every clip gets listened to once: TTS can misread a polyphonic character (行 *xíng* or *háng*), so words are sent as characters, and isolated syllables for the tones mode as a common character with that reading (妈 for *mā*, 麻 for *má*), checked by ear. The full deck's voice is decided after hearing the prototype (more ElevenLabs, or a native speaker).
- **Packing**: one audio sprite per region (mono AAC .m4a at ~32 kbps, plus a json of clip offsets), decoded with WebAudio on demand. About 3–5 MB per region.

One entry of `data/hanzi.json` (the shape only: coordinates are illustrative and shortened):

```json
{ "c": "友", "p": ["yǒu"], "en": ["friend"], "pt": ["amigo"], "parts": ["𠂇", "又"], "hsk": 1,
  "s": [[18.2, 38.5, 90.1, 35.0], [55.3, 12.0, 49.8, 52.6, 20.4, 96.1], [38.0, 60.2, 74.5, 58.9, 50.2, 88.0], [44.1, 70.3, 92.6, 97.4]] }
```

## 6. Art

### 6.1 Direction: dark ink wash (chosen 28 Oct)

On 28 Oct the same scene and enemy were generated in four styles (painted, pixel art, dark pixel art, ink wash; drafts in `art/style-tests/`). Ink wash won by far. It keeps Black Myth: Wukong's mood (menacing yaoguai, night, fog, firelight) but draws it the way the game is played: with a brush.

- black ink brushwork: wet washes, dry-brush texture, bold expressive strokes on the creatures;
- aged paper tones as the ground; fog and snow are blank paper;
- mostly monochrome, with colour only as accents: cinnabar red (cords, banners, blood, the player's talismans) and lantern gold (lights, eyes);
- menacing and elegant: large creatures with a clear silhouette against pale fog.

`art/style-tests/d-ink.png` is the style reference: every later prompt attaches it, so the 15 enemies and 3 regions stay one style (the same way the pixel test used Kanji Mage's art). The designs are our own: no characters or bosses copied from Black Myth. Prompts describe these traits instead of naming the game.

Example prompt (armoured wolf, wind-up pose, attached reference `d-ink.png`):

> Same style as the attached image: Chinese ink-wash painting (shuimo), black ink brushwork with wet washes and dry-brush texture, mostly monochrome with accents of cinnabar red and lantern gold only. A wolf demon warrior from Chinese mythology, full body, facing the viewer, raising a notched guandao polearm over its right shoulder to strike. Tall and lean, grey-black fur, rusted lamellar armour with frayed red cords, eyes glowing faint amber. Alone on plain, flat, untextured warm paper (#E9DFC9), no background scenery, no ground shadow, no text, no seal stamps.

### 6.2 Technique

**Compositing like ink on paper.** Enemies are generated alone on flat paper colour, not on green. The game draws them with canvas `multiply` blending: paper × paper is unchanged, ink darkens what's under it, red and gold stay red and gold. Soft washes and dry-brush edges come out right with no cutout step, which a green-screen key would ruin. One prep step is needed: generated "plain paper" is never perfectly flat, and its grain would show as a faint box around the sprite. `prep_art.py` divides each image by its paper colour (sampled from the borders) so the paper becomes pure white, snaps near-white to white, trims and writes webp. White multiplies to nothing, so only the ink lands on the scene. Two rules follow:

- The path and the fog where enemies walk stay pale (light paper) and the night lives at the edges, as in the reference. Ink on a dark area would vanish.
- Anything that should glow (lanterns, amber eyes, the burning talisman, hit flashes) is added by the engine with `lighter` blending, not drawn into the sprite.

**Motion.** Loose brushwork hides small differences between frames, so:

- **Three generated poses per enemy** (advance, wind-up, hit), each in two slightly different takes. Swapping takes at ~6 fps gives the "line boil" of hand-drawn ink animation, so a pose never looks frozen. The engine adds scale by depth, sway and shake on hit. Example: the wolf walks in on its advance takes with a slow sway; at d < 2 it switches to the wind-up; a talisman hit swaps in the hit pose for 0.2 s.
- **Death** is ink bleeding out: the sprite is sampled into ink splashes that spread, thin and fade into the paper, with a few cinnabar sparks. Procedural, no death sprite.
- **Bosses** are generated whole, then cut into 3–5 layers (body, head, weapon arm, cape) with a simple rotation rig in canvas. Example: the Black Bear Spirit's arm swings its staff on a 1.2 s wind-up the player can read.

**The player's ink.** The strokes you write are drawn as a brush, not a glowing line: wide where the stroke starts, thinner when you move fast, tapering at the end, in black ink that turns cinnabar when the character completes. The stroke checker is unchanged; only the rendering differs.

**Regions in ink.** 1, Black Pine Forest: moonlit pines in black washes, blue-grey fog. 2, Yellow Sand Ridge: ochre washes, the sandstorm as dry brush sweeping across. 3, White Bone Ridge: snow as blank paper, the red moon as a single cinnabar disc.

### 6.3 Region 1 asset list

- background, 540×720, vanishing point at (270, 395) like Kanji Mage, with the road and fog pale;
- hands: left with the bell or sword, right with the brush;
- talisman paper texture, burning talisman (3 frames), red seal stamp (印章) for the score;
- four enemies × three poses × two takes; the boss in layers;
- ink splash and wash textures for deaths and transitions;
- HUD icons in brush style: incense, qi bar, bell (hint);
- `cover.webp` and a short clip for the Market;
- fonts: a brush (楷 or 行) font subset to the 655 characters plus titles, for the talisman and title; a display serif for the Latin UI.

Estimated size: 15 enemies × 6 images × ~45 KB (ink on flat paper compresses well), 3 backgrounds, hands and UI: about 5 MB of webp.

## 7. Sound

### 7.1 Direction

Heavy percussion (low 大鼓 drums), temple gongs and bells, Chinese strings (pipa, guqin, erhu), suona for bosses, low throat chant, scraping metal, fire, wind, and deep pitched-down growls for the demons. The same register as Black Myth: Wukong, with our own pieces.

### 7.2 Adaptive music

Three synchronized loops, mixed live:

| Layer | Plays when | Example |
|---|---|---|
| exploration | always | low drone + sparse guqin |
| danger | gain follows the nearest demon's distance (∝ 1/d) | drums enter as the wolf closes in, peak when it's a step away |
| boss | boss fights | suona line + gong hits on each phase change |

When you fall, everything cuts to silence and a single temple bell.

### 7.3 Sound effects (~30)

| Event | Sound |
|---|---|
| each correct stroke | a brush swish plus a plucked note that rises with the stroke number (like Kanji Mage's chime) |
| wrong stroke | a detuned string |
| talisman complete / flies / sticks | paper catching fire, a whoosh, a wet slap |
| seal | short gong + ember crackle |
| jiangshi hop, heavy footsteps | wood knock, thud |
| each enemy | its own growl or shriek |
| incense goes out | a hiss and a low drum |
| thunder talisman | thunder crack |
| hint (bell) | 三清铃 ring |
| win / fall | rising drum roll / the bell |

### 7.4 Pipeline

- Start with free sound libraries (CC0 sounds from Freesound and similar), layered and pitched to fit (decision 6). Paid generators (ElevenLabs SFX, Stable Audio) only later, if something can't be found.
- Mix and normalize to about −16 LUFS; SFX as mono .m4a, music as stereo; one SFX sprite + three loops.
- **Fallback**: Kanji Mage's WebAudio synthesis, extended (Karplus-Strong plucks for strings, filtered noise for drums, inharmonic partials for gongs), so the game works with no audio files at all.
- **Learning audio** (words, syllables) runs on its own channel, above the music (the music ducks), and never gets effects: the tones must stay clean.

Estimated size: SFX ~1 MB, music ~3 MB.

## 8. Code

```
hanzi-daoshi/
  README.md  DESIGN.md  PLAN.md
  build.mjs                 type + scheduler + pack + Market entry
  data/                     hanzi.json, words.json, stages.json
  audio/raw, audio/out      sprites + offsets
  art/raw, art/out
  scheduler/                scheduler.json, schedule.js
  src/
    card.src.js             loop, phases, input
    engine/                 world.js (projection, spawning, enemies), fx.js (particles, ink), audio.js (layers, sprites, synthesis), hud.js
    modes/                  write.js, tones.js, read.js, listen.js
    recog.js                from Kanji Mage, same algorithm
    tone.js                 tone gesture classifier
    prepare.js  grade.js  demo.js  template.html  style.css
  tools/                    build_data.py (HSK + Make Me a Hanzi + CC-CEDICT → data/), stages (in build_data.py),
                            tts.mjs, prep_art.py (paper → white, trim, webp), play.mjs, simulate.mjs, test_*.cjs
```

`build.mjs` concatenates the modules into one `template.js` with no dependencies, the way Kanji Mage inlines `recog.js` at `__RECOG__`.

`tone.js` resamples a gesture to 16 points, normalizes it to its bounding box, and decides by shape:

| Tone | Shape | Rule (sketch) |
|---|---|---|
| 1st ˉ | flat | total rise small (\|Δy\| < 0.25 of the width) |
| 2nd ˊ | up to the right | ends clearly higher than it starts, lowest point near the start |
| 3rd ˇ | down then up | lowest point in the middle third, both ends above it |
| 4th ˋ | down to the right | ends clearly lower than it starts |
| neutral | tap | gesture shorter than ~12 px |

## 9. Tests and acceptance

- **Stroke checker**: `test_recog` and `test_recover` rebuilt on Make Me a Hanzi medians, with Kanji Mage's bars: ≥ 99% of honest sloppy writing accepted, ≥ 99% of wrong characters with the same stroke count rejected.
- **Tones**: `test_tone` with sloppy synthetic gestures: ≥ 98% right; 2nd/3rd confusion under 2%.
- **Scripts**: `grade.js`, `prepare.js` and `schedule.js` against fixtures (including the worked examples in 3.5, 4.1 and 4.2), plus `etude pack check` (prepare with and without a learner, in every goal).
- **Simulated learner** (`simulate.mjs`, like the German deck's): a model learner plays 90 days against a temporary collection. Check that a day is about 15 minutes of runs, region 2 opens around when 80% of region 1 is held, ranks climb, and the chosen encounters settle where `_p ≈ 0.85`.
- **Browser**: `play.mjs` extended to write with real drags, draw tones and let demons through, at 1280 with a mouse and 390 with touch; 0 console errors; audio unlocks on the first tap in the iPhone app.
- **Size**: the Market entry stays under 32 MiB, base64 included.

## 10. Phases

- **F0, decisions**: answer section 12, fix the HSK list, split it into stages for review (done: 83 stages).
- **F1, vertical slice (the prototype)**: three region-1 stages (~30 characters) with the `write` and `tones` faces, the `daoshi` scheduler, adaptive encounters, two ink-wash enemies + background + hands, free SFX + synthesis, and a few dozen ElevenLabs clips. Playable in a local Etude, with `simulate` and `play` passing.
- **F2, region 1 complete**: 27 stages + boss + Tower, all four faces, final art and sound, watch-mode demo, Stats checked, phone tested. First public version.
- **F3**: regions 2 and 3, placement tuning, Market entry (cover, clip).
- **F4, app changes** (upstream, general): whichever items in section 11 are worth it.

## 11. Engine constraints that shape the plan

- **A type's assets are replaced as a set.** Importing a pack whose type carries `assets` replaces all of that type's assets. If regions shipped as separate packs sharing one type, installing region 2 would delete region 1's audio. So either one type holds everything (as long as the Market entry fits in 32 MiB) or each region gets its own type (`hanzi-daoshi-1`, …). Start with one type.
- **Prepare can't see history** beyond `learner.card.scores` (the last five scores), and can't read other items. Hence `reviewChars` is filled in at build time. Remembering *which characters* you miss across runs isn't possible today. Upstream proposal (general, not game-specific): pass the scheduler's `state` to prepare. `daoshi` would keep `weak: { "喝": 2, "号": 1 }` from `attempt.details`, and the next run would open with those characters. The same change helps any drill: weak keys in a typing test, weak facts in mental math.
- **Stats and dated drills.** Stats treats any `ratings: false` scheduler as a drill: "always ready", left out of the forecast and the due count. `daoshi` has real due dates, so check how it shows up; it may need a small app change.
- **Stats charts at most 60 cards** (the most played) in the practice charts. With ~340 cards, the per-card charts are partial; the rank histogram and the skills cover the whole deck.
- **Practice vs Go again**: "Another variant" is recorded as practice and doesn't feed the estimates; "Go again" does.
- **`learner` is `null`** when the adaptive challenge is off: every prepare path needs a default.

## 12. Decisions

Decided 28 Oct:

1. **HSK list**: the 2025 revision.
2. **Writing scope**: all 655 characters in the full deck; the prototype uses far fewer (F1).
3. **Glosses**: English only at first. The `pt` keys stay in the data format for later.
4. **Audio**: ElevenLabs, voice Martin Li (`WuLq5z7nEcrhppO0ZQJw`), for the prototype's few dozen clips. The full deck's voice is decided after hearing these.
5. **Art style**: dark ink wash (6.1).
6. **SFX and music**: free sound libraries (CC0) plus synthesis at first.

Still open:

7. **Art generator**: Codex image generation (used for the style tests, automatable) or ArtCraft's desktop app (3D posing and character identity transfer, hand-operated), depending on how well the poses match. In practice settled for Codex: with a monster's first pose attached as the reference, its other poses keep the same design (wolf, jiangshi, rat, bear).

## 13. Roadmap

What the pixel game still lacks, by phase. DESIGN.md describes what it does now.

Done by 29 Oct:

- F1, and the pixel game: multi-demon courtyard, seven worlds, chiptune sound, crisp pixel text.
- All 31 HSK 1 stages in the pack (the build's default).
- The `read` (识妖) and `listen` (听写) faces, with `skills`, `facesWhen` (a stage's listen card waits for its first clip) and `newPerFace` in the preset. Read mode's wrong choices are a tone trap and a look-alike's reading (`src/read.js`).
- The Black Bear Spirit, region 1's boss: an item tagged `boss::1` with every face. It is the level check.
- The Tower: one endless item per region, in its own deck on `drill` with `perDay: 0`.
- The qi meter and thunder (a tap or <kbd>Q</kbd>; it starts every waiting demon's timer over, since the demons carry the prompts).
- The scheduler: once a stage has passed on a day, more runs that day (Go again) leave its rank alone.
- The voice moved to Eleven v4; stages 1–3 re-recorded.
- The chosen sage and the sound switch are kept across cards as card preferences, a general Etude feature added for this (Zibhelina/etude#16).
- A wrong first stroke accepted for a moment (a short first stroke fixes no scale) is replaced by the right one instead of blocking the slate.
- Elites (30 Oct): a demon with two labels under one timer, on the harder encounters (README).
- The result screen in the game's own pixel style (30 Oct): score against the pass mark, the numbers, what got you, trouble characters, everything sealed; tap one to hear it.
- Region 1's own demons (30 Oct): 16 walkers and elites plus 2 special spirits from the user's ideas, in the three HSK 1 worlds; the other four worlds kept for HSK 2 and 3 (README, Worlds).
- Per-level world sets: `levels` filled in `pixel/worlds.json` (30 Oct).

The full-screen layout (29 Oct, from the user's sketch and four approved mockups in `art/style-tests/layout2/`): the whole scene is the writing area, demons stand at depths with labels and timers and rush the sage when time runs out, the bottom bar holds CLEAR, the meaning and ?, five playable sages are picked from a gear in the top bar. All seven worlds and the Burning Pagoda are drawn for it (`pixel/art/raw/deep/`), each with its demon positions and its monsters at 1.4x their old size.

### F2, region 1 complete (first public version)

**Content and voice**

- The words and glosses of stages 4–31 need a check.
- Voice clips for every HSK 1 word: all 293 recorded (Eleven v4, the last 239 on 30 Oct). Each one gets listened to once for misread polyphonic characters (5.3), the single-character words with two readings first (README, Known).

**Game**


- The old walkers of the three HSK 1 worlds (courtyard wolf and jiangshi, fox and monkey, water ghost and ink wolf) are out of play; reuse them in a region 2 or 3 world or drop them.
- Decide whether write mode keeps the speaker button, now that the word plays when a character is sealed.
- Trim `src/audio.js` to what the pixel game uses (the voice and the shared AudioContext); the ink edition's sampled effects are still in it.

**Market**

- A cover and a short clip, and the deck's final name: it is still "Hanzi Daoshi Pixel" so existing collections carry on.

**Checks before release**

- `simulate.mjs` over 90 days with all 31 stages (9): about 15 minutes a day, ranks climbing, encounters settling near `_p ≈ 0.85`, and region 2 opening at the right point (4.3).
- Placement (4.4), tried with real HSK 1 and HSK 2 stages.
- How Stats shows `daoshi`'s due dates (11).
- Phones: the audio unlock in the iPhone app (touch writing at 390 px passes in the browser tests).
- The Market entry under 32 MiB with all of region 1's audio. The pack is 15 MB now (as JSON), with all 293 clips and no music.
- Licences: done, see [NOTICE.md](NOTICE.md).

### F3, regions 2 and 3

- Stages 32–83, with voice clips for HSK 2 and 3.
- Each region's worlds, enemies and boss: the Yellow Wind Demon (HSK 2) and the White Bone Lady (HSK 3), with their mechanics from 3.4 adapted to the courtyard (wind that blows labels' pinyin away, look-alike decoys).
- Placement tuned across the three levels.
- Portuguese glosses (decision 3).
- The full deck's voice, decided after hearing the prototype (5.3).

### F4, upstream Etude changes (general)

- Pass the scheduler's `state` to prepare, so a run can open with the characters missed last time (11).
- Stats support for ratings-less schedulers that have due dates, if the check in F2 shows it's needed.
