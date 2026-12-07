# Face games

Each face of a stage card can play its own mini-game instead of the demon fight: one file here per game, built on the shared core in [`../core.js`](../core.js). The boss, the Tower and any face without a game play the fight in `../card.src.js`.

| Face | Game | File |
|---|---|---|
| `learn` | 学堂 xuétáng, lessons for a stage's new characters | `hall.js` |
| `write` | 皮影戏 the shadow theatre (HSK 1): sung lines and obstacles solved by meaning | `theatre.js` |
| `read` | 灯谜 lantern riddles | `lanterns.js` |
| `tones` | 仙鹤 crane flight | `crane.js` |
| `listen` | 代书 the scribe's stall | `scribe.js` |

## How a game is built in

`build.mjs` makes one classic script (no modules) out of `card.src.js`: the libraries, then `core.js`, then every `games/*.js` in name order, then the dispatch: `GAMES[view.mode]` runs when it exists and the item isn't a boss or the Tower, else the fight. So:

- A file does one thing at the top level: `GAMES.<face> = function () { ... };`. Everything else lives inside that function. Any other top-level name would share the script with the fight and the other games (a `const` declared twice is a syntax error that breaks every card).
- Inside, these globals are there: `etude` (the card runtime), `makeCore`, `KM` (stroke checker, `src/recog.js`), `JUDGE` (strokes from pointer samples, `src/judge.js`), `BRUSH` (ink), `TONE` (tone gestures, `src/tone.js`), `READ` (reading distractors, `src/read.js`), `makeAudio`, `makeChip`. Don't call `game()` (the fight).
- Don't write the build's placeholder words (two underscores, a capital name, two underscores) anywhere in a game file: the build replaces the first one it finds.
- `node build.mjs` writes `dist/pack.json`; `OUT=/path/pack.json node build.mjs` writes elsewhere. Check the card script parses: `node -e 'const p=require(process.argv[1]);new Function("etude",p.types[0].template.js)' /path/pack.json`.

## The shape of a game

```js
GAMES.read = function () {
  let cur = null; // the game's own state
  const core = makeCore({
    name: "lantern",               // in the debug recording and stage.dataset.game
    title: { zh: "灯谜", name: "LANTERN RIDDLES", how: "TAP THE MARKED CHARACTER'S READING", text: "Lanterns rise, each with a word. Tap the reading of its marked character before it floats away.", foot: "16 RIDDLES" },
    hud: () => ({ hearts: 3, tally: `${core.log.length}/${core.prompts.total}` }),
    start: () => { cur = next(); },  // the title was tapped
    update: (dt) => { /* move things; only while playing */ },
    draw: () => { core.drawBg(); /* the scene */ },
    drawUi: () => { /* the bottom bar, buttons */ },
  });
  const next = () => { /* ... */ };
};
```

`makeCore(opts)` sets up the canvas, loads the assets, and runs the loop; it returns `core`. It never calls a hook before it has returned, so hooks can use `core` and the game's own variables declared after it. Hooks are read from `opts` every time (`core.hooks` is `opts`), so they can also be set later: `core.hooks.draw = drawScene`.

### Phases

`core.phase` is one of `title` (until a tap or key, once assets are loaded), `play`, `paused` (blur or the page hidden; a tap or key resumes), `won` / `over` (the ending, after `core.end()`), `done` (submitted, waiting for the grade), `result` (the result screen). The settings menu can open over any of them but `result` (`core.menu`); `core.playing` is `phase === "play" && !menu`.

### A frame

1. `update(dt)` while `core.playing` (dt in seconds, at most 0.05). `core.t` counts seconds since the card opened, always; `core.playTime` only while playing.
2. The scene: `draw()`, under the screen shake; then the core's sparks and floating words.
3. The top bar: from `hud()` (see below), then the gear and the sound switch.
4. `drawUi()`: what stays still and sits over the scene (bottom bar, buttons, extra top-bar items).
5. The toast, then the title, pause or ending overlay, then the menu.
6. Up to the screen: the full-resolution layer first when there is one (`drawHi`, below), the pixel frame over it with hard edges, then the queued hanzi at full resolution.

In `result` the core draws the whole result screen instead (see below). The context is saved and restored around each hook, so a game can translate, change alpha and so on freely.

## The screen

Native pixels: `core.NW` (270) wide, `core.NH` tall (480, or up to 640 in focus mode on a tall phone). `core.TOP` (23) is where the top bar ends. `core.BAR` is where the game's bottom bar starts: `NH - opts.bar` (32 by default; `bar: 0` for none). `core.DY = NH - 480` is the extra height: the world's picture stands on the ground and more sky shows above it, so things placed on the ground or the bar keep their distance from the bottom. Compute positions from `NH`, `BAR` and `DY` every frame where you can; for things placed once, `layout({ NW, NH, TOP, BAR, DY, shift })` is called on the first frame and after every change (`shift`: how far the bottom moved). The canvas is resized only between strokes.

`core.scale` is CSS-to-backing pixels per native pixel (for the hanzi pass); `core.minHit` is 44 CSS pixels in native pixels (about 31 on a 390-wide phone, 22 at 540 wide).

## Drawing

All in native pixels, on `core.g` (the low-resolution 2D context). Colours for text are `"#rrggbb"`.

- `core.C`: the palette. `ink paper paperDark red gold white dim night panel panelEdge ok danger`, and the fight's panel shades `soft` (label text), `pale`, `card`, `cardOn` (a highlighted panel), `off`, `well` (an empty bar), `violet`.
- `text(s, x, y, color, align = "center", size = 12)`: crisp pixel text; y is its middle. `textW(s, size)`, `clip(s, width, size)` (with an ellipsis), `wrap(s, width, size)` (into lines).
- `pinyin(s, x, y, color, markColor = C.red, align, size = 12)`, `pinyinW(s, size)`: pinyin with the game's own bold tone marks (size 24 doubles everything). `stripTone(s)` drops the marks.
- `hz(c, x, y, color, size = 15, alpha)`: a hanzi (or any string) at the screen's full resolution, in the Kai font, centred on (x, y) through the current transform and alpha. Use it for every hanzi bigger than a word in a sentence: the pixel font (12 px) is too small for most. The pixel font only has HSK 1 to 3 characters, the stage words, and a few more (`tools/pixel_font.py`): a title like 灯谜 may need `hz` or a font rebuild.
- `box(x, y, w, h, fill, edge)`: a panel with a one-pixel edge. `dotLine(points, color, size = 2)`: a crisp line. `heart(x, y, full)`. `veil(alpha, y0 = TOP, y1 = BAR)`: darken an area (queued hanzi under it fade too).
- `drawButton(rect, label, style)`: the game's buttons. `style.look`: `"dark"` (a panel, gold edge when `on`) or `"paper"` (cream with a red edge, ink letters); `off` greys it out (paper: struck through); `note` a small mark at its left ("1"); `hanzi: true` draws the label as hanzi; `size` 24 for big pinyin; `fill`, `edge`, `color`, `markColor` override. It only draws: see `button()` for taps.
- `drawBg()`: the world's picture with the sky above it (or the night colour without a world). `drawHero({ x, y, frame, scale, alpha, shadow })`: the chosen sage from behind, feet at (x, y) (default: the middle, just above the bar); frames `idle-1..4` (default, cycling), `cast-1`, `cast-2`, `attack-left`, `attack-up`, `attack-right`, `hurt`.
- `drawSheet(name, frame, x, y, { scale, anchor: "bottom" | "center" | "topleft", alpha, flip })`: any sprite strip: `hero:<id>`, the world's demons (with `opts.enemies`; frames `idle-1..4`, `attack`, `hurt`; `core.KINDS.fly/walk/elite/rare` list them), or your own (`opts.images`). Returns the rect it drew.
- Ink: `inkPaths(paths, color = core.INK, rim = core.RIM, base = 5)`; a path is a point list or `{ pts, ts, age, live }`. `inkOfStroke(stroke, { live, age })` turns a stroke (from the pen or the stroke hook) into one: `core.inkPaths([core.inkOfStroke(core.pen, { live: true })])` draws the live pen. `flatPts(stroke)`: its points.
- Effects (the core moves and draws them over the scene): `burst(x, y, colors, n)`, `sparkle(stroke)` (sparks along an accepted stroke), `float(text, x, y, color)` (rises and fades), `shake(amount)`, `toast(text, { color, y, time })` (a message under the top bar; pinyin-aware), `buzz(ms)`.

## A full-resolution layer

A game that isn't pixel art (the shadow theatre) draws at the screen's full resolution with `opts.drawHi(ctx)`: `present()` calls it on the visible canvas's context in native units (the context is scaled by `core.scale`, so a 270-wide drawing fills the width; scale it again for units of your own), before the pixel layer is drawn over it. With it the pixel layer starts each frame transparent instead of filled, so what the game draws there (the top bar's gear and sound switch, the pause and menu veils, toasts, the result screen) lies over the full-resolution picture. It's called in every phase, the title and the result included, and its context is saved and restored around it. Taps and strokes still come in native pixels, and buttons are still declared on the pixel layer (`core.button` in `draw` or `drawUi`).

Three options go with it, each usable alone:

- `title: { own: true }`: the core draws no title screen; the game draws its own while `core.phase` is `title` (a tap or key still starts the run and unlocks the sound).
- `hud()` returning `band: false`: the top bar without its dark band; only what `hud()` gives (nothing, if it gives nothing) and the gear and sound switch, which stay where they are (the right 46 native pixels of the top 22).
- `load()`: a promise the core waits for before it's `ready`, asked once `makeCore` has returned (the game's own data and pictures from `core.fetchAsset`).

For the ending, `core.end({ overlay: false })` leaves it to the game; for the result screen, a `resultBg` that draws nothing keeps the full-resolution layer under the result's veil.

## The top bar, the title, the menu

- `hud()` returns what the bar's left side shows: `{ hearts, of = 3, icon, iconColor, tally, extra, progress, progressColor }`. Hearts (`of` of them, `hearts` full), then `icon` (a pixel-font character, red by default, like the fight's 封), `tally` ("5/16"), `extra` (dim, "+2"), and `progress` (0 to 1) as a small bar at x 118 to 180. Leave out what you don't need. The gear and the sound switch are always on the right; REC shows while recording (x 184 to 210). x 110 to 180 is free when there's no `progress`.
- `title`: an object (or a function returning one) for the title screen over the scene: `zh` (big, gold), `name`, `how` (one gold line), `text` (wrapped, up to four lines) or `lines`, `foot`, `tap` (the blinking prompt), `world: false` to hide the world's name. The item's title, the encounter and its reason come from the view. `title: false`: no title screen, play starts as soon as the assets are in (no tap, so no sound until one).
- The menu (the gear): the character book and shop, and LEAVE FULL SCREEN in focus mode when Etude has `leaveFocus`. It pauses `update` while open. The fight also offers its sage picker. `core.hero` is the chosen sage.
- `help`: HTML for the line under the card outside focus mode (`.hd-hint`). `label`: the stage's aria-label.

## Input

One pointer writes at a time: a second finger only counts when it's the first one down, the canvas's place is fixed while a stroke is written, every coalesced sample is kept with its time, and pointer capture is released on up or cancel. On a press:

1. A button under it (or the nearest within 44 CSS pixels) fires. Buttons are declared while drawing, every frame: `core.button(rect, onTap, { id, key })` (usually right after `drawButton`). Only the ones drawn on the last frame answer; a game's buttons only while playing. `key` makes a key press it too ("1"); `id` names it for the tools.
2. On the title, a tap starts; paused, a tap resumes; otherwise nothing happens outside play.
3. With a `stroke` hook, a press inside the pen area starts a stroke: `penArea` (a rect, or a function giving one; default the scene between the bars). Its samples are clamped to that area. `penDown(point)` is told; `core.pen` is the live stroke (or null) for drawing. When it lifts, a stroke too short to be one (a dot, under 3 px) is first offered to `tap(point)`: return `true` if the tap was yours (a replay button drawn in the scene, a label). Otherwise `stroke(s)` gets it, a dot as a one-point stroke marked `s.dot`.
4. Anywhere else (or always, without a `stroke` hook) `tap(point)` fires at once, on the press.

A stroke is a flat array `[x0, y0, x1, y1, ...]` in native pixels with `s.ts` (each sample's time, ms) and `s.by` (`mouse`, `touch` or `pen`). Judge writing with `JUDGE.judge(s, strokes, fits, candidates)` against `new Map([[c, core.ref(c)]])` (see `src/judge.js`), tones with `TONE.classify(s, 7)` (a tap is the neutral tone, 5). `core.dropPen(why)` throws the live stroke away.

Keys: `key(k, event)` while playing, after the buttons' own keys. `k` is a lower-cased character (`" "`, `"h"`, `"1"`) or a key name (`Enter`, `Backspace`, `Delete`, `ArrowLeft`, ...). The core handles the title, pause and menu keys, and keeps Escape and Tab for Etude.

## Sound

- `core.say(word, voiceId)`: plays `word.a` (its recording) after the one before has finished. An optional voice ID selects its sprite, falling back to the default when the sprite or word is missing. Resolves to its length in seconds (0 without a clip or with the sound off). `core.quietAt` is when the voice is free (`performance.now()` ms). Tones and listening need recordings: those faces only exist for stages whose words all have one.
- `core.chip`: chiptune effects (`blip(k)` climbing a scale, `wrong`, `launch`, `seal`, `spawn(fly)`, `land`, `tick(urgency)`, `hurt`, `thunder`, `done`, `full`, `hint`, `start`, `win`, `fall`). `core.sfx`: the synthesized sounds of `src/audio.js`. Both are silent when the sound is off. `core.sound` reads or sets the switch (kept as the `sound` card preference).

## Assets

`makeCore` fetches `sprites.json`, `hanzi.json` and the fonts, the sages' sheets, and the world's picture (always with `fetch()`: phone apps have no server). `core.ready` turns true when they're in (`core.loadErr` says why not).

- `opts.world`: a world id from `pixel/worlds.json` (`courtyard`, `gbc` the Bamboo Forest, `inkpixel` the Misty River, ...); `null` or `false` for none. Without it: the item's pinned world, else the fight's turn-taking among the worlds for the stage's level. `core.WORLD` (its entry: `name`, `bg`, `slots`, `enemies`), `core.WORLD_ID`.
- `opts.enemies: true` also loads the world's demons (`drawSheet(kind, ...)`).
- `opts.images: { name: "file.png" }` or `{ name: { file, w, h, frames } }` for a strip: your own pictures, from the type's assets (add them in `build.mjs`). A missing one is skipped (traced as `asset-missing`), so code for art that isn't there yet. `core.img[name]` is the picture; `core.has(file)`, `core.fetchAsset(file)` for anything else.
- `core.DATA[c]`: a character's `{ c, p: [readings], en: [glosses], s: [strokes in a 109 box], parts }`. `core.ref(c)`: its strokes prepared for the checker (cached). `core.modelStrokes(c, cx, cy, size, n = 20)`: its strokes as point lists in a square (for models, tracing, hints). `core.toBox(cx, cy, size)`: the 109-box to that square.

## Prompts and the view

`etude.view` (also `core.view`), from `src/prepare.js`:

| Field | What |
|---|---|
| `mode` | the face: `write`, `tones`, `read`, `listen` (`core.MODE`) |
| `kind` | `stage` (games only run on stages) |
| `title`, `chars` | the stage's name and its new characters |
| `words`, `review` | `{ w, p, syl, tones, say?, en, t, a? }`: the word, its pinyin, syllables, tones (5 neutral), tones as said when sandhi changes them, glosses, the indexes of the stage's characters in it, its recording |
| `queue` | the run's prompts, shuffled: `{ c, w, r }`: the character, its word's index in `words` (in `review` when `r` is 1) |
| `planned` | how many stage prompts the score is out of (`queue` without review) |
| `encounter` | `{ id: trail / road / night / storm, name, pinyin, hanzi, audio, ghostAfter, pace, mix, elites }`: the difficulty Etude picked (`core.ENC`) |
| `reason`, `pass`, `turn`, `level`, `world`, `speed`, `hints`, `sound` | why this encounter; the pass mark (0.85); how often the card was played; HSK level; pinned world; speed (1); hints allowed; sound default |

- `core.prompts.next()`: the next prompt (a copy of a queue entry), or null when all are done. `core.prompts.again(q, gap = 2)`: a missed or helped prompt comes back once, `gap` prompts later, marked `retry` (it returns false for a prompt that is already a second look). `left()`, `total` (planned), `served`, `retries`.
- `core.wordOf(q)`: its word. `core.unitOf(q)`: what the log counts (the word in tones mode, else the character). `core.tonesOf(word, i)`: the tones syllable i may be drawn with (as said, as written). `core.wordFor(unit)`, `core.infoOf(unit)` (`{ read, first, gloss, word }`): what the result screen shows for a unit.
- `READ.options(word, target, core.DATA)`: three readings for a marked character (`{ p, ok, of }`; `of` names a character read that way).

## The answer

Each prompt answered goes in the log with `core.record(q, { since, ms, wrong, hinted })`: `since` is the `core.playTime` it was shown at (or give `ms`), `wrong` the mistakes before getting it right, `hinted` whether it was shown or helped. It appends `[unit, ms, wrong, hinted, kind]` to `core.log`, with kind 0 for a stage prompt, 1 for review, 2 for a second look (from `q`). When the run is over, `core.end({ won, died, title, color, lines, delay = 2.4, overlay, sound })`: the ending shows (a veil and a title over the scene, `overlay: false` to draw your own), then the answer goes to Etude. `died`: the unit on screen when the run was lost.

The answer is `{ mode, log, ms, died, sealed, encounter }` (`opts.answer(a)` may return a changed one; `core.answer()` builds it without submitting). `src/grade.js` grades it unchanged for write, tones, read and listen:

- Only entries whose unit is one of the run's: a character of `view.chars` or of a review word (tones: a word of `words` or `review`). Anything else is dropped. `died` counts only when it is such a unit.
- The score counts kind 0 entries only, the first `planned` of them, divided by `planned`: a planned prompt never answered counts 0, so a game must get through the queue (or fall) for a fair score. Review (1) and second looks (2) are shown but don't score.
- Points: read and tones, 1 right first time (`wrong` 0), 0.4 with one mistake, 0 with more or a hint. Write and listen, 1 clean, 0.7 with one wrong stroke (0.15 less per extra one, at least 0.3), 0.25 with a hint.
- `ms` is the run's play time (`core.playTime`); `details` gets `sealed`, `perChar` and `clean` (not tones), `tones` (tones: % right first time), `maxCombo`, `died`, `encounter`, `log`.
- Per face: read logs the marked character with the wrong readings tapped; tones logs the word with the wrong contours over all its syllables; listen logs the character written (another character of the word may be written too, but log only the prompt's, from `q`).
- `learn` (学堂) isn't a face yet: it needs `build.mjs` (`faces`, `facesWhen`, `skills`), `src/prepare.js` (which maps unknown faces to `write`) and `src/grade.js`. Until then `view.mode` is never `learn`.

## The result screen

When Etude has graded the answer (or a graded card is opened again), the core shows the result in the game's style: the background (`resultBg()`, else the world under a veil), how it ended, the score bar against the pass mark, up to four number tiles, a line, then lists of tappable characters or words (a tap shows its reading and meaning and says its word), and the sage. `result(R, spec)` returns the spec to draw, starting from the default one (`core.resultSpec(R)`, the fight's):

```js
result: (R, spec) => ({ ...spec, big: R.won ? "灯" : spec.big, sub: R.won ? "EVERY LANTERN SOLVED" : "THE LANTERNS DRIFTED AWAY",
  tiles: [["READ", R.log.length], ["1ST TRY", `${Math.round(R.d.clean ?? 0)}%`], ["TIME", core.fmtTime(R.ms)]] }),
```

- `R`: `{ score, pass, passed, d (grade details), answer, grade, log, ms, died, won, pick }`.
- The spec: `big` and `bigColor` (24 px, the pixel font), `sub`, `verdict` (under the bar; default PASSED or UNDER THE 85% PASS MARK), `tiles` (up to four `[label, value]`), `line`, `lists`, `hero` (false hides the sage), `hint` (before a tap).
- `lists`: `{ title, style, items, rows }`, drawn while they fit. `style`: `"focus"` (one big chip with its reading and meaning beside it, like WHAT GOT YOU), `"chips"` (medium chips with a note under each, `rows` 2), `"mini"` (small chips). An item is a unit string or `{ u, note, noteColor, color, fill, edge, read, gloss, word }`.
- `onResult(R)` is called once after it shows. The HTML copy for screen readers (`src/result.js`) is filled in from the grade by itself.

## Debug recording

With the `debug` card preference (`etude type prefs hanzi-pixel debug=true`) the core records the run and sends it with the answer as `debug`, in the fight's format, so `node tools/debug-report.mjs <ETUDE_HOME>` reads it: environment, errors, frame timing, phase changes, a live snapshot in the `debugLive` preference. The core traces `down`, `down-other`, `button`, `tap`, `drop`, `cancel`, `key`, `menu`, `say`, `resize`, `phase`, `result`, `pick`, `end`. `core.trace(type, data)` adds your own; the report counts `stroke`, `wrong`, `replaced`, `hint`, `clear`, `seal`, `choose` (`{ ok }`), `tone` (`{ got, want }`), `spawn`, `attack`, `hurt`. Trace a judged stroke with `core.traceStroke(s, { n, fits, cands })` (`fits` and `cands` as arrays). `snapshot()` returns the game's state, traced as `snap` every 10 s of play.

## Play stats and reports

`hdTrack(action, props)` (in `meta.js`) passes anonymous play events to Etude's usage stats through `etude.track`, which Etude drops when the learner turned usage stats off (and apps before 3.6.1 don't have). Props are numbers, booleans and short tokens only, never what was written. The core and the fight send `run.start` (`game`, `mode`, `kind`, `world`, `level`, `encounter`, `hero`, `focus`), then once either `run.end` (`won`, `sealed`, `prompts`, `clean`, `wrong`, `hinted`, `sec`, and `hearts` in the fight) or `run.abandon` when the card closes mid-run (`at`, `sealed`, `sec`); `meta.js` sends `menu.open` (`view`), `menu.report`, `menu.leave`, `shop.buy` (`item`, `kind`, `price`, `left`), `run.reward` (`coins`, `purse`, `capped`) and `hero.pick` (`hero`). Etude takes at most 30 per card, so keep new ones to moments that matter. The menu's 报错 REPORT A PROBLEM calls `etude.reportProblem("content")`, which opens Etude's report dialog with this card attached.

## Testing

- Test hooks on the stage element (`document.querySelector(".hd-stage").hd`), in a space twice the native one (540 wide): `W`, `H`, `S` (2), `phase()`, `buttons()` (every button that would answer now: `{ id, x, y, w, h }`, x and y its middle), `button(id)`, `heroCard(i)`, `gear()`, `answer()`, `pick()`. Add your own: `core.hd.options = () => ...`.
- `stage.dataset`: `phase`, `ready`, `mode`, `game`, `hero`, `menu`, `sound`, `said` (the last word spoken), `voice` (the ID actually played, after fallback), `sealed` (log length), `hearts` (from `hud`); `dataset()` returns more (`{ unit, strokes }`, as `tools/play.mjs` reads them).
- A scratch collection: `ETUDE_HOME=$(mktemp -d)`, `node <etude>/src/cli/main.ts pack import <pack>`, then `serve --port <port>`. The study page for one face: `/study?deck=Hanzi%20Daoshi%20Pixel&q=face:read&ahead=1`. Drive it with headless Chromium over CDP as `tools/play.mjs` does, at 390x844 with touch (a `fitScreen` card opens in focus mode there) and 1280x800 with a mouse; look at screenshots and check the console for errors.
- Before shipping, play the fight too (`node tools/play.mjs <url> <out> 390 write 3`): every face shares one script.

## A complete small game

Three readings for each prompt's marked character; a wrong one costs a heart. It runs, submits an answer `grade.js` accepts, and gets the result screen.

```js
GAMES.read = function () {
  let cur = null, hearts = 3;
  const core = makeCore({
    name: "riddles",
    bar: 44,
    title: { zh: "猜字", name: "READINGS", how: "TAP THE READING", text: "Each word has one character marked. Tap its reading." },
    hud: () => ({ hearts, tally: `${core.log.length}/${core.prompts.total}` }),
    start: () => next(),
    draw: () => {
      core.drawBg();
      core.drawHero();
      if (!cur) return;
      const chars = Array.from(cur.word.w), y = 140 + core.DY;
      chars.forEach((c, j) => core.hz(c, core.NW / 2 + (j - (chars.length - 1) / 2) * 24, y, j === cur.target ? core.C.gold : core.C.white, 20));
    },
    drawUi: () => {
      core.box(0, core.BAR, core.NW, core.NH - core.BAR, core.C.panel, core.C.panelEdge);
      cur?.opts.forEach((o, i) => {
        const b = { x: 8 + i * 86, y: core.BAR + 7, w: 82, h: 30 };
        core.drawButton(b, o.p, { look: "paper", off: o.out, note: String(i + 1) });
        if (!o.out) core.button(b, () => choose(i), { id: `opt-${i}`, key: String(i + 1) });
      });
    },
    key: (k) => { if (k === " " && cur) core.say(cur.word); },
    result: (R, spec) => ({ ...spec, big: R.won ? "对" : spec.big }),
  });
  const next = () => {
    const q = core.prompts.next();
    if (!q) { cur = null; return core.end({ won: true, lines: [`${core.log.length} READ`] }); }
    const word = core.wordOf(q), target = Math.max(0, Array.from(word.w).indexOf(q.c));
    cur = { q, word, target, opts: READ.options(word, target, core.DATA), wrong: 0, since: core.playTime };
    core.say(word);
  };
  const choose = (i) => {
    const o = cur.opts[i];
    core.trace("choose", { i, ok: o.ok });
    if (o.ok) { core.record(cur.q, { since: cur.since, wrong: cur.wrong }); core.chip.seal(); return next(); }
    o.out = true; cur.wrong++; hearts--; core.chip.wrong(); core.toast(o.of ? `${o.p} IS ${o.of}` : `NOT ${o.p}`);
    if (cur.wrong === 1) core.prompts.again(cur.q);
    if (hearts <= 0) { core.end({ won: false, died: cur.q.c }); cur = null; }
  };
  core.hd.options = () => cur?.opts.map((o, i) => ({ p: o.p, ok: o.ok, ...core.hd.button(`opt-${i}`) })) ?? null;
};
```
