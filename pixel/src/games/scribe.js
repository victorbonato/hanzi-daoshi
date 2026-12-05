// 代书 dàishū, the scribe's stall: the listen face. The player keeps a letter writer's stall at a market. Villagers
// step up one at a time and dictate their letters a word at a time (only heard); write each word's marked
// character on the big sheet, in stroke order, before their patience runs out. A finished character drops into
// its place in the letter at the top; a finished letter is folded and handed over, and the next villager comes.
// A villager who runs out of patience walks off (a heart) and the word comes back for a second look.
GAMES.listen = function () {
  const view = etude.view || {};
  const ENC = view.encounter || {};
  const HINTS = view.hints !== false, GHOST_AFTER = ENC.ghostAfter ?? 2, SPEED = Number(view.speed) || 1;
  // A villager's patience for one word, by encounter (the fight's attack timers), a little more for long characters.
  const WAIT = ({ trail: 20, road: 15, night: 12, storm: 10 }[ENC.id] ?? 15) / SPEED;
  // Words per letter: three on the easier roads, four on the harder ones.
  const PER_LETTER = ENC.id === "night" || ENC.id === "storm" ? 4 : 3;
  // The meaning is shown where the fight shows it in listen mode: on the trail and the road (the bottom bar) and in
  // the storm (the label); the night gives only the sound.
  const glossOn = (w) => !w?.a || ENC.id === "trail" || ENC.id === "road" || ENC.id === "storm";
  // The world: the Night Market or the Temple Courtyard (a temple fair), in turns from a different one per stage,
  // unless the item pins one.
  const pinned = view.world && view.world !== "cycle";
  const WORLD = pinned ? undefined : (Array.from(String(view.chars || "")).reduce((h, c) => h + c.codePointAt(0), 0) + (Number(view.turn) || 0)) % 2 ? "courtyard" : "neon";
  // Where the street meets the ground in each world's picture: it's drawn so that line sits at the desk.
  const GROUND = { neon: 218, courtyard: 238, gbc: 250, inkpixel: 250 };

  let hearts = 3, strokes = [], fits = null, fails = [], ghost = null, fly = null, boxPulse = 0;
  let vil = null, cur = null, fold = null, crumple = null, nextAt = 0.4, letters = 0, soundWarned = false, ended = false, replays = 0, lastResult = null;
  const gone = []; // villagers walking away
  const FOLD = { shrink: 0.45, fly: 0.85, thank: 1.3 };
  const MORPH = { slide: 0.16, hold: 0.1 }, FLY_AT = 0.2, LAND = 0.48, PULSE = 0.2;

  const core = makeCore({
    name: "scribe",
    sages: false, // only the demon fight shows the player's sage
    world: WORLD,
    label: "代书, the scribe's stall: villagers dictate their letters; write the marked character of each word you hear on the sheet.",
    help: "Villagers dictate their letters one word at a time. Write the marked character of each word on the sheet, in stroke order, before they lose patience. Tap the villager or AGAIN (<kbd>Space</kbd>) to hear the word again; <kbd>H</kbd> or <b>?</b> shows the character, <kbd>⌫</kbd> undoes a stroke, <kbd>Del</kbd> or CLEAR clears the sheet.",
    title: () => {
      // 代 isn't in the pixel font: the name goes in as hanzi, bright enough to come through the title's veil
      core.hz("代书", core.NW / 2, 70 + Math.round(core.DY / 2), core.C.gold, 26, 1 / 0.22);
      return {
        zh: "", name: "THE SCRIBE'S STALL", how: "WRITE THE MARKED CHARACTER YOU HEAR",
        text: "Villagers come to your stall and dictate their letters, one word at a time. Write each word's marked character on the sheet before they lose patience.",
        foot: `${core.prompts.total} WORDS`,
      };
    },
    hud: () => ({ hearts, icon: "书", tally: `${core.log.filter((e) => e[4] !== 2).length}/${core.prompts.total}`, extra: core.prompts.retries ? `+${core.prompts.retries}` : "" }),
    penArea: () => { const G = geo(); return { x: 0, y: G.sheetTop, w: core.NW, h: core.BAR - G.sheetTop }; },
    layout: () => {
      // a new height moves the sheet: what's written on it moves along
      const c = geo().sq.cy;
      if (sheetY != null && c !== sheetY) for (const s of [...strokes, ...fails.map((f) => f.s)]) for (let i = 1; i < s.length; i += 2) s[i] += c - sheetY;
      sheetY = c;
    },
    // the first villager's voice is decoded while the title shows; they come in at once, and a little faster
    load: () => { upcoming = nextLook(); core.preloadVoice(upcoming.voice); },
    start: () => { nextAt = 0.15; },
    update: (dt) => update(dt),
    draw: () => drawScene(),
    drawUi: () => drawBar(),
    penDown: () => { if (fly) land(); },
    tap: (p) => {
      // A touch above the sheet (the villager, the letter, the street) plays the word again. On the sheet, a short
      // touch is a dot of the character.
      if (p.y >= geo().sheetTop) return false;
      core.trace("tap", { at: [Math.round(p.x), Math.round(p.y)], replay: !!cur });
      if (cur) replay();
      return true;
    },
    stroke: (s) => onStroke(s),
    key: (k) => {
      if (k === "?") hint();
      else if (k === "Backspace" && strokes.length) { strokes.pop(); ghost = null; fits = strokes.length && cur ? new Set([cur.q.c].filter((c) => JUDGE.check(core.ref(c), strokes, false).ok)) : null; }
    },
    answer: (a) => ({ ...a, letters }),
    onResult: (R) => { lastResult = R; },
    dataset: () => ({ unit: cur ? cur.q.c : "", strokes: strokes.length, villager: vil ? `${vil.look.id}:${vil.state}` : "", patience: cur ? cur.left.toFixed(1) : "", letters }),
    snapshot: () => ({ unit: cur?.q.c ?? null, hearts, villager: vil?.look.id ?? null, state: vil?.state ?? null, left: cur ? Math.round(cur.left * 10) / 10 : null, strokes: strokes.length, letters, hint: ghost ? (ghost.all ? "all" : ghost.idx) : null }),
    result: (R, spec) => {
      const n = R.log.length, d = R.d, sent = Number(R.answer?.letters);
      return {
        ...spec,
        big: !n ? spec.big : R.died ? "STALL CLOSED" : "谢谢",
        sub: R.won ? (sent ? `${sent} LETTER${sent === 1 ? "" : "S"} SENT` : "EVERY LETTER SENT") : n ? "THE VILLAGERS WALKED AWAY" : "",
        tiles: [["WRITTEN", d.sealed ?? n], ["PER CHAR", d.perChar == null ? "–" : `${Number(d.perChar).toFixed(1)} s`], ["CLEAN", d.clean == null ? "–" : `${Math.round(d.clean)}%`], ["LETTERS", Number.isFinite(sent) ? sent : "–"]],
        lists: (spec.lists || []).map((L) => (L.title === "DONE" ? { ...L, title: "WRITTEN" } : L)),
      };
    },
  });
  const C = core.C, g = core.g, NW = core.NW;
  let sheetY = null;

  // ---------------------------------------------------------------- layout
  // From the top: the stall's beam with the letter pinned on it (and the meaning under it), the street with the
  // villager, the desk, the sheet (the lower 60%), the bottom bar. Computed every frame from the height.
  const geo = () => {
    const TOP = core.TOP, BAR = core.BAR, sheetTop = Math.round(core.NH * 0.4);
    const letter = { x: 5, y: TOP + 3, w: NW - 10, h: 32 };
    const glossY = letter.y + letter.h + 2, beam = glossY + 26;
    const sheet = { x: 4, y: sheetTop, w: NW - 8, h: BAR - sheetTop - 3 };
    const size = Math.min(sheet.w, sheet.h) - 24;
    return { TOP, BAR, sheetTop, deskTop: sheetTop - 9, letter, glossY, beam, sheet, sq: { cx: NW / 2, cy: Math.round(sheet.y + sheet.h / 2), size } };
  };
  // the 109 box of the stroke data → the guide square on the sheet
  const sqInv = () => { const q = geo().sq; return core.toBox(q.cx, q.cy, q.size); };
  const VX = () => Math.round(NW / 2); // where a villager stands
  // how big villagers are drawn: as big as the street has room for
  const figK = () => { const G = geo(); return Math.round(10 * Math.max(1.4, Math.min(2, (G.deskTop - G.beam - 24) / 55))) / 10; };

  // ---------------------------------------------------------------- the villagers
  // Small front-facing figures drawn in code (placeholders for real art): a few trades and ages, each with its
  // clothes, hair and hat, and a face for each mood. Each is drawn once per pose into a small canvas.
  const FOLK = [
    { id: "farmer", name: "A FARMER", to: "TO HIS SON IN THE ARMY", hair: "short", hat: "straw", mustache: true, robe: "#8a6638", trim: "#e6d2a4", hairC: "#2a2028", hatC: "#d8b25c" },
    { id: "granny", name: "GRANNY", to: "TO HER GRANDSON", hair: "bun", hat: "scarf", robe: "#7a3442", trim: "#dcc49a", hairC: "#dcd8d2", hatC: "#3a4c8c", old: true },
    { id: "elder", name: "AN OLD MAN", to: "TO AN OLD FRIEND", hair: "bald", beard: true, robe: "#566a80", trim: "#ddd4c2", hairC: "#ece8e0", old: true },
    { id: "lady", name: "A YOUNG WOMAN", to: "TO HER BELOVED", hair: "bun", pin: true, robe: "#c46478", trim: "#f6e2cc", hairC: "#22161e", blush: true },
    { id: "merchant", name: "A MERCHANT", to: "TO HIS PARTNER IN CANTON", hair: "short", hat: "cap", mustache: true, robe: "#2f4f8f", trim: "#f3c45a", hairC: "#241a20", hatC: "#2a2238" },
    { id: "boy", name: "A BOY", to: "TO HIS FATHER", hair: "short", robe: "#4f8a4a", trim: "#f0e0b0", hairC: "#241a20", child: true, blush: true },
    { id: "scholar", name: "A SCHOLAR", to: "TO THE MAGISTRATE", hair: "short", hat: "scholar", mustache: true, robe: "#d6cdb4", trim: "#2c3448", hairC: "#241a20", hatC: "#1e1a26" },
    { id: "porter", name: "A PORTER", to: "TO HIS MOTHER", hair: "short", hat: "band", mustache: true, robe: "#a4582c", trim: "#ead2a2", hairC: "#2a2028" },
    { id: "girl", name: "A GIRL", to: "TO HER BIG SISTER", hair: "twin", robe: "#d27a3c", trim: "#fbe6c4", hairC: "#2a1a1e", child: true, blush: true, pin: true },
  ];
  const folkVoices = { farmer: HD_VOICES.youngMan, granny: HD_VOICES.olderWoman, elder: HD_VOICES.olderMan,
    lady: HD_VOICES.youngWoman, merchant: HD_VOICES.olderMan, boy: HD_VOICES.childBoy ?? HD_VOICES.youngMan,
    scholar: HD_VOICES.youngMan, porter: HD_VOICES.youngMan, girl: HD_VOICES.childGirl ?? HD_VOICES.youngWoman };
  for (const f of FOLK) f.voice = folkVoices[f.id];
  const SKIN = [["#f3cba2", "#d9a77e"], ["#e2b088", "#c38c64"], ["#c99470", "#a6714e"]];
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const tint = (h, f) => hex(h).map((v) => Math.max(0, Math.min(255, Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f))));
  const shuffled = (a) => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
  let folkOrder = shuffled(FOLK), lastVoice = null;
  const nextLook = () => {
    if (!folkOrder.some((f) => f.voice !== lastVoice)) folkOrder = shuffled(FOLK);
    const index = Math.max(0, folkOrder.findIndex((f) => f.voice !== lastVoice));
    const f = folkOrder.splice(index, 1)[0];
    lastVoice = f.voice;
    return lookOf(f);
  };
  // The next villager is picked one ahead, so their voice is ready by the time they speak.
  let upcoming = null, served = 0;
  const take = () => { const look = upcoming ?? nextLook(); upcoming = nextLook(); core.preloadVoice(upcoming.voice); return look; };
  // a villager's palette, with a skin tone of its own
  const lookOf = (f) => {
    const [sk, sks] = SKIN[Math.floor(Math.random() * SKIN.length)];
    const pal = [null, [32, 22, 38], hex(sk), hex(sks), hex(f.hairC), tint(f.hairC, f.old ? -0.25 : 0.25), hex(f.robe), tint(f.robe, -0.3), tint(f.robe, 0.22), hex(f.trim),
      hex(f.hatC ?? f.hairC), tint(f.hatC ?? f.hairC, -0.3), [36, 24, 34], [150, 44, 52], [232, 120, 120], [255, 248, 232], hex(f.id === "porter" ? "#c33a2c" : f.pin ? "#f3c45a" : "#c33a2c"), hex(f.hairC), [120, 190, 240], [255, 70, 60]];
    return { ...f, pal, key: `${f.id}${sk}` };
  };
  // palette slots
  const O = 1, SK = 2, SKS = 3, HR = 4, HRS = 5, RB = 6, RBS = 7, RBL = 8, TR = 9, HT = 10, HTS = 11, EY = 12, MO = 13, BL = 14, WH = 15, AC = 16, BD = 17, SW = 18, VN = 19;
  // A figure is designed 48 x 66 units (its hands rest on the desk at row 57) and drawn K pixels to the unit, as big
  // as the street has room for: its shapes are filled at that resolution, its face drawn pixel by pixel.
  const figs = new Map();
  const figure = (look, pose, mood, talk, K) => {
    const key = `${look.key}|${pose}|${mood}|${talk ? 1 : 0}|${K}`;
    if (figs.has(key)) return figs.get(key);
    if (figs.size > 160) figs.clear();
    const FW = Math.round(48 * K), FH = Math.round(66 * K), cx = Math.round(FW / 2), buf = new Uint8Array(FW * FH);
    const top = look.child ? 9 : look.old ? 2 : 0, hy = 19 + top, sh = 30 + top, HAND = 57, nar = look.child ? 3 : 0;
    const set = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < FW && y < FH) buf[y * FW + x] = c; };
    const fill = (x, y, w, h, c) => { const x0 = Math.round(x), y0 = Math.round(y), x1 = Math.round(x + w), y1 = Math.round(y + h); for (let j = y0; j < Math.max(y1, y0 + 1); j++) for (let i = x0; i < Math.max(x1, x0 + 1); i++) set(i, j, c); };
    // in units, from the figure's middle: rects, ellipses (keep: which units to keep), thick lines
    const U = (x, y, w, h, c) => fill(cx + x * K, y * K, w * K, h * K, c);
    const E = (x, y, rx, ry, c, keep) => {
      const ex = cx + x * K, ey = y * K, ax = rx * K, ay = ry * K;
      for (let j = Math.floor(ey - ay - 1); j <= ey + ay + 1; j++) for (let i = Math.floor(ex - ax - 1); i <= ex + ax + 1; i++) {
        const dx = (i + 0.5 - ex) / ax, dy = (j + 0.5 - ey) / ay;
        if (dx * dx + dy * dy <= 1 && (!keep || keep((i + 0.5 - cx) / K, (j + 0.5) / K))) set(i, j, c);
      }
    };
    const L = (x0, y0, x1, y1, w, c) => { const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * K) || 1; for (let k = 0; k <= n; k++) fill(cx + (x0 + ((x1 - x0) * k) / n) * K, (y0 + ((y1 - y0) * k) / n) * K, Math.max(1, w * K), 1, c); };
    // the face, in single pixels at a place given in units
    const F = (x, y, w, h, c) => fill(cx + Math.round(x * K), Math.round(y * K), w, h, c);
    const FP = (x, y, pts, c) => { const x0 = cx + Math.round(x * K), y0 = Math.round(y * K); for (const [i, j] of pts) set(x0 + i, y0 + j, c); };
    // long hair falls behind the shoulders
    if (look.hair === "long") { U(-10, hy - 2, 4, 20, HR); U(7, hy - 2, 4, 20, HR); }
    // the robe: rounded shoulders, a cross collar (the right panel over the left, a "y"), sleeves, a sash
    for (let j = Math.round(sh * K); j < FH; j++) {
      const d = j / K - sh, half = ((d < 1 ? 7 : d < 2 ? 11 : d < 3 ? 13 : d < 4 ? 14 : Math.min(17, 15 + (d - 4) / 10)) - nar) * K;
      for (let i = Math.round(cx - half); i < Math.round(cx + half); i++) set(i, j, i >= cx + half - 3 * K ? RBS : i < cx - half + 2 * K && d < 14 ? RBL : RB);
    }
    U(-2.5, sh - 3, 5, 4, SKS);
    U(-2.5, sh, 5, 3, WH);
    L(2.5, sh, -7 + nar, sh + 14 - nar, 2, TR);
    L(-3.5, sh, -0.5, sh + 4, 2, TR);
    L(-9 + nar, sh + 4, -11 + nar, HAND - 7, 0.6, RBS);
    L(8.5 - nar, sh + 4, 10.5 - nar, HAND - 7, 0.6, RBS);
    U(-15 + nar, HAND - 9, 30 - 2 * nar, 2, RBS);
    if (pose === "desk") {
      U(-17 + nar, HAND - 5, 8, 4, TR); U(9 - nar, HAND - 5, 8, 4, TR);
      E(-13 + nar, HAND + 0.5, 3.2, 2.4, SK); E(13 - nar, HAND + 0.5, 3.2, 2.4, SK);
      U(-15.5 + nar, HAND + 2, 5, 0.6, SKS); U(10.5 - nar, HAND + 2, 5, 0.6, SKS);
    } else if (pose === "hold") {
      // both hands at the chest, holding the letter (drawn over them)
      L(-10 + nar, sh + 6, -7, sh + 14, 0.6, RBS); L(9 - nar, sh + 6, 6, sh + 14, 0.6, RBS);
      U(-12, sh + 13, 6, 4, TR); U(6, sh + 13, 6, 4, TR);
      E(-6, sh + 18, 2.8, 2.3, SK); E(6, sh + 18, 2.8, 2.3, SK);
    }
    // the head
    E(0, hy, 7.6, 8.4, SK);
    E(-8, hy + 0.5, 1.4, 2, SK); E(8, hy + 0.5, 1.4, 2, SK);
    E(0, hy, 7.6, 8.4, SKS, (x, y) => y > hy + 6.2 && x > -2);
    F(0, hy + 3, 1, Math.max(1, Math.round(K * 0.7)), SKS);
    // hair
    const cap = () => {
      E(0, hy - 2, 8.3, 8, HR, (x, y) => y <= hy - 4); U(-8.3, hy - 4.5, 2, 5, HR); U(6.3, hy - 4.5, 2, 5, HR);
      for (let x = -6; x <= 5; x++) if ((x + 60) % 3) U(x, hy - 4, 1, 1, HR);
      E(-3, hy - 7.5, 2.4, 0.9, HRS);
    };
    if (look.hair === "short" || look.hair === "long") cap();
    if (look.hair === "bun") { cap(); E(0, hy - 10.5, 4.3, 3.5, HR); E(-1.2, hy - 11.6, 1.6, 0.8, HRS); if (look.pin) { U(-7, hy - 10.4, 15, 0.8, AC); U(7.2, hy - 11, 1.4, 1.6, AC); } }
    if (look.hair === "twin") { cap(); E(-7, hy - 8, 3.4, 3.4, HR); E(7, hy - 8, 3.4, 3.4, HR); E(-7.8, hy - 9, 1.2, 0.8, HRS); E(6.2, hy - 9, 1.2, 0.8, HRS); U(-8.5, hy - 5.2, 3, 1, AC); U(5.5, hy - 5.2, 3, 1, AC); }
    if (look.hair === "bald") { E(-8, hy, 1.9, 3.3, HR); E(8, hy, 1.9, 3.3, HR); E(-3, hy - 5.8, 1.6, 1, WH); }
    if (look.hair === "long") { U(-8.3, hy - 4.5, 2, 10, HR); U(6.3, hy - 4.5, 2, 10, HR); }
    // hats
    if (look.hat === "straw") {
      for (let j = Math.round((hy - 15) * K); j <= Math.round((hy - 6) * K); j++) {
        const u = j / K - (hy - 15), half = (1 + u * 1.95) * K;
        for (let i = Math.round(cx - half); i < Math.round(cx + half); i++) set(i, j, Math.floor((i - cx + 400) / (2 * K)) % 2 && u > 1 ? HTS : HT);
      }
      U(-19.5, hy - 6, 39, 1.2, HTS);
      E(0, hy, 7.6, 8.4, SKS, (x, y) => y < hy - 3.4);
    }
    if (look.hat === "cap") { E(0, hy - 3, 8.4, 7.6, HT, (x, y) => y <= hy - 3.6); U(-0.4, hy - 10.5, 0.8, 7, HTS); U(-8.4, hy - 4.6, 17, 1, HTS); E(0, hy - 11, 1.4, 1.2, AC); }
    if (look.hat === "scarf") {
      E(0, hy - 1, 9.3, 9.2, HT, (x, y) => y <= hy - 2.6); U(-10.2, hy - 3, 2.4, 10, HT); U(7.8, hy - 3, 2.4, 10, HT);
      for (let y = hy - 9; y <= hy - 3; y += 3) for (let x = -7 + (y % 2) * 2; x <= 7; x += 4) U(x, y, 1, 1, HTS);
      E(9.2, hy + 7.2, 2.3, 2, HTS);
    }
    if (look.hat === "scholar") { U(-7, hy - 16, 14, 10, HT); U(-8, hy - 7, 16, 3, HTS); U(-6, hy - 15, 4, 1, RBL); }
    if (look.hat === "band") { U(-8.4, hy - 6.2, 17, 2, AC); L(8.4, hy - 5.4, 12, hy - 2, 0.8, AC); L(8.4, hy - 4.5, 11, hy + 0.5, 0.8, AC); }
    // the face
    const ey = hy + 0.6, my = hy + 4.8, brow = look.old ? BD : HR, big = K >= 1.7;
    if (mood === "happy") {
      for (const ex of [-4.6, 2.6]) FP(ex, ey + 0.4, big ? [[0, 2], [1, 1], [2, 1], [3, 2]] : [[0, 1], [1, 0], [2, 1]], EY);
      FP(-2, my, big ? [[0, 0], [1, 1], [2, 1], [3, 1], [4, 0]] : [[0, 0], [1, 1], [2, 1], [3, 0]], MO);
    } else {
      for (const ex of [-4, 3]) { F(ex, ey, big ? 2 : 1, big ? 3 : 2, EY); if (big) F(ex + 0.6, ey, 1, 1, WH); }
      if (mood === "angry") {
        FP(-5.2, ey - 2.2, [[0, 0], [1, 0], [2, 1], [3, 1], [4, 2]], EY); FP(1.6, ey - 2.2, [[4, 0], [3, 0], [2, 1], [1, 1], [0, 2]], EY);
        FP(-2, my, [[0, 1], [1, 0], [2, 0], [3, 0], [4, 1]], MO);
        F(-6.6, ey + 2.4, 3, 2, BL); F(4.6, ey + 2.4, 3, 2, BL);
        // the cross-shaped mark of a temper, by the head
        FP(8.2, hy - 9.5, [[1, 0], [0, 1], [3, 0], [4, 1], [0, 3], [1, 4], [4, 3], [3, 4]], VN);
      } else if (mood === "cross") {
        F(-5.2, ey - 1.2, big ? 4 : 3, 1, brow); F(2.4, ey - 1.2, big ? 4 : 3, 1, brow);
        FP(-2, my, [[0, 1], [1, 0], [2, 1], [3, 0], [4, 1]], MO);
        FP(8.4, hy - 7, big ? [[1, 0], [1, 1], [0, 2], [1, 2], [2, 2], [0, 3], [1, 3], [2, 3], [1, 4]] : [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]], SW);
      } else {
        F(-5.2, ey - 2, big ? 4 : 3, 1, brow); F(2.4, ey - 2, big ? 4 : 3, 1, brow);
        if (talk) { F(-1.4, my - 0.4, big ? 4 : 3, big ? 3 : 2, MO); } else F(-1, my, big ? 3 : 2, 1, MO);
      }
    }
    if ((look.blush || mood === "happy") && mood !== "angry") { F(-6.4, ey + 2.6, big ? 3 : 2, 1 + (big ? 1 : 0), BL); F(4.4, ey + 2.6, big ? 3 : 2, 1 + (big ? 1 : 0), BL); }
    if (look.beard) { E(0, hy + 10, 4.8, 6.6, BD, (x, y) => y >= hy + 6); U(-4.5, hy + 3.8, 3.5, 1, BD); U(1, hy + 3.8, 3.5, 1, BD); if (talk) F(-1, hy + 5.8, 3, 2, MO); }
    if (look.mustache) { U(-4.5, hy + 3.6, 3.5, 1, HR); U(1, hy + 3.6, 3.5, 1, HR); U(-0.5, hy + 7, 1, 1.2, HR); }
    // a dark outline round the whole figure
    const out = buf.slice();
    for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
      if (buf[y * FW + x]) continue;
      if ((x > 0 && buf[y * FW + x - 1]) || (x < FW - 1 && buf[y * FW + x + 1]) || (y > 0 && buf[(y - 1) * FW + x]) || (y < FH - 1 && buf[(y + 1) * FW + x])) out[y * FW + x] = O;
    }
    const cv = document.createElement("canvas"); cv.width = FW; cv.height = FH;
    const m = cv.getContext("2d"), id = m.createImageData(FW, FH);
    for (let i = 0; i < out.length; i++) { const p = look.pal[out[i]]; if (!p) continue; id.data[i * 4] = p[0]; id.data[i * 4 + 1] = p[1]; id.data[i * 4 + 2] = p[2]; id.data[i * 4 + 3] = 255; }
    m.putImageData(id, 0, 0);
    const crown = look.hat === "straw" || look.hat === "scholar" ? 3 : look.hair === "bun" || look.hair === "twin" || look.hat === "cap" ? 6.5 : 10;
    const res = { cv, w: FW, hand: Math.round(HAND * K), top: Math.round((top + crown) * K), chest: Math.round((sh + 16) * K), head: Math.round(hy * K), K };
    figs.set(key, res);
    return res;
  };

  // ---------------------------------------------------------------- the run
  const say = (word, voice) => core.say(word, voice);
  const comeIn = () => {
    const look = take(), left = core.prompts.left();
    let n = Math.min(PER_LETTER, left);
    if (left - n === 1) n++;
    vil = { look, x: NW + 30, state: "enter", st: 0, mood: "calm", moodT: 0, talkUntil: 0, first: served++ === 0, letter: { n, words: [] } };
    core.trace("spawn", { kind: look.id, voice: look.voice, words: n });
    core.chip.spawn(true);
  };
  const dictate = () => {
    const q = core.prompts.next();
    if (!q) return startFold();
    const word = core.wordOf(q), chars = Array.from(word.w), target = Math.max(0, chars.indexOf(q.c));
    const n = core.DATA[q.c]?.s.length ?? 6, total = WAIT * Math.max(0.9, Math.min(1.3, 0.85 + 0.03 * n));
    cur = { q, word, chars, target, since: core.playTime, wrong: 0, wrongHere: 0, hinted: 0, total, left: total, heard: false, done: false, landed: false, glow: 0 };
    vil.letter.words.push(cur);
    core.trace("dictate", { unit: q.c, word: word.w, retry: !!q.retry, review: !!q.r, patience: Math.round(total * 10) / 10 });
    const mine = cur;
    const v = vil;
    say(word, v.look.voice).then((d) => {
      v.talkUntil = performance.now() + d * 1000;
      setTimeout(() => { mine.heard = true; }, d * 1000 + 150);
    });
    if (!core.sound && !soundWarned) { soundWarned = true; toast("TURN THE SOUND ON TO HEAR THEM", C.gold); }
  };
  const replay = () => {
    if (!cur || performance.now() < core.quietAt - 200) return;
    core.trace("replay", { unit: cur.q.c });
    replays++;
    const v = vil;
    say(cur.word, v?.look.voice).then((d) => { if (v) v.talkUntil = performance.now() + d * 1000; });
  };
  const toast = (s, color, time) => core.toast(s, { y: geo().sheetTop + 4, color, time });
  const clearSheet = (why) => {
    if (!strokes.length && !core.pen) return;
    core.trace("clear", { strokes: strokes.length, why });
    core.dropPen("clear");
    strokes = []; fits = null; ghost = null;
  };
  const hint = () => {
    if (!cur || !HINTS || !core.playing) return;
    cur.hinted = 1; core.chip.hint();
    core.trace("hint", { unit: cur.q.c });
    ghost = { all: performance.now(), idx: strokes.length, t: 0 };
  };
  const onStroke = (s) => {
    if (!cur || !vil || vil.state !== "wait") { core.trace("drop", { why: "no word", pts: s.length / 2 }); toast("LISTEN FIRST", C.panelEdge); return; }
    const c = cur.q.c, ref = core.ref(c);
    if (!ref) { core.trace("drop", { why: "no data", pts: s.length / 2 }); return; }
    if (fly) land();
    const r = JUDGE.judge(s, strokes, fits, new Map([[c, ref]]));
    core.traceStroke(s, { n: strokes.length + 1, fits: r.kind === "accept" ? [...r.fits] : [], cands: [c] });
    if (r.kind === "accept") {
      s.endedAt = performance.now();
      strokes.push(s); fits = r.fits; ghost = null; cur.wrongHere = 0; boxPulse = 0.35;
      core.chip.blip(strokes.length - 1); core.buzz(8); core.sparkle(s);
      if (r.finished.length) finish();
      return;
    }
    if (r.kind === "replace") {
      for (const old of strokes.splice(r.from)) fails.push({ s: old, t: 0 });
      s.endedAt = performance.now();
      strokes.push(s); fits = r.fits; cur.wrong++;
      core.trace("replaced", { from: r.from + 1, fits: [...r.fits] });
      toast(`THAT WASN'T STROKE ${r.from + 1}`); core.chip.wrong();
      return;
    }
    core.trace("wrong", { n: strokes.length + 1, unit: c });
    fails.push({ s, t: 0 });
    cur.wrong++; cur.wrongHere++;
    toast(`NOT STROKE ${strokes.length + 1}`); core.chip.wrong();
    if (HINTS && GHOST_AFTER && cur.wrongHere >= GHOST_AFTER) { ghost = { idx: strokes.length, t: 0 }; cur.hinted = 1; core.trace("hint-on", { unit: c, why: "after mistakes" }); }
  };
  // A character finished: logged, then your strokes slide into the model character, which flies up into its box in
  // the letter (it lands under half a second after the last stroke; a new stroke cuts that short).
  const finish = () => {
    const c = cur.q.c, slot = cur, ref = core.ref(c);
    core.trace("finished", { chars: [c] });
    const e = core.record(cur.q, { since: cur.since, wrong: cur.wrong, hinted: cur.hinted });
    core.trace("seal", { unit: c, ms: e[1], wrong: cur.wrong, helped: cur.hinted, left: Math.round(cur.left * 10) / 10 });
    if ((cur.wrong || cur.hinted) && !cur.q.retry) core.prompts.again(cur.q, 3);
    const r = JUDGE.check(ref, strokes, false);
    const inv = r.inv && !(strokes.length === 1 && ref[0].span < 22) ? r.inv : sqInv();
    fly = { slot, c, from: strokes.map((st) => KM.resample(st, 24)), to: core.DATA[c].s.map((st) => KM.resample(st, 24).map(inv)), t: 0 };
    slot.done = true; cur = null; strokes = []; fits = null; ghost = null;
    core.chip.done(); core.buzz(15);
  };
  const land = () => {
    if (!fly) return;
    const slot = fly.slot, b = boxOf(slot);
    slot.landed = true; slot.glow = 1.4; fly = null;
    if (b) core.burst(b.x + b.s / 2, b.y + b.s / 2, [C.gold, C.red, C.white], 14);
    core.chip.seal();
    if (vil) { vil.mood = "happy"; vil.moodT = 0.9; }
    // the scribe reads the word back while it shows whole in the letter
    say(slot.word);
    nextAt = core.playTime + 0.3;
  };
  const startFold = () => {
    if (!vil || fold) return;
    if (!vil.letter.words.some((w) => w.done)) { leave(vil, "calm"); vil = null; nextAt = core.playTime + 0.4; return; }
    fold = { t: 0, v: vil, words: vil.letter.words.slice() };
    core.chip.launch();
    core.trace("fold", { words: fold.words.length });
  };
  const leave = (v, mood) => {
    gone.push({ look: v.look, x: v.x, mood, pose: mood === "happy" ? "hold" : "walk", vx: mood === "angry" ? -190 : -140, t: 0 });
  };
  // Out of patience: the villager walks off (a heart), the letter is screwed up, the word comes back later.
  const timeout = () => {
    const q = cur.q;
    core.trace("attack", { unit: q.c, writing: strokes.length > 0 });
    clearSheet("patience");
    hearts--;
    core.trace("hurt", { hearts });
    core.prompts.again(q, 2);
    core.chip.hurt(); core.shake(5); core.buzz([60, 40, 60]);
    vil.mood = "angry"; vil.state = "angry"; vil.st = 0;
    crumple = { t: 0 };
    cur = null;
    if (hearts <= 0) { ended = true; core.end({ won: false, died: q.c, title: "STALL CLOSED", lines: [`${core.log.length} WRITTEN · ${letters} LETTER${letters === 1 ? "" : "S"}`] }); return; }
    toast("OUT OF PATIENCE");
  };
  const win = () => {
    ended = true;
    const clean = core.log.filter((e) => !e[2] && !e[3]).length;
    core.end({ won: true, title: "谢谢", lines: [`${letters} LETTER${letters === 1 ? "" : "S"} · ${core.log.length} WRITTEN`, `${clean} CLEAN`] });
  };

  const update = (dt) => {
    boxPulse = Math.max(0, boxPulse - dt);
    for (const f of fails) f.t += dt;
    fails = fails.filter((f) => f.t < 0.6);
    if (ghost) ghost.t += dt;
    for (const v of gone) { v.t += dt; v.x += v.vx * dt; }
    for (let i = gone.length - 1; i >= 0; i--) if (gone[i].x < -40) gone.splice(i, 1);
    if (fly) { fly.t += dt; if (fly.t >= LAND) land(); }
    if (vil) {
      for (const w of vil.letter.words) w.glow = Math.max(0, w.glow - dt);
      vil.st += dt;
      if (vil.moodT > 0) { vil.moodT -= dt; if (vil.moodT <= 0) vil.mood = "calm"; }
      if (vil.state === "enter") {
        vil.x = Math.max(VX(), vil.x - (vil.first ? 240 : 150) * dt);
        if (vil.x <= VX()) { vil.state = "wait"; vil.st = 0; nextAt = core.playTime + 0.25; toast(`${vil.look.name} · ${vil.look.to}`, C.gold, 2.4); }
      } else if (vil.state === "wait") {
        if (cur && cur.heard && !fly) {
          cur.left -= dt;
          if (cur.left < 3 && Math.floor(cur.left * 2) !== cur.tick) { cur.tick = Math.floor(cur.left * 2); core.chip.tick(1 - Math.max(0, cur.left) / 3); }
          if (vil.moodT <= 0) vil.mood = cur.left / cur.total < 0.22 ? "angry" : cur.left / cur.total < 0.5 ? "cross" : "calm";
          if (cur.left <= 0) timeout();
        } else if (!cur && !fly && !fold && core.playTime >= nextAt && performance.now() >= core.quietAt + 500) {
          if (vil.letter.words.length < vil.letter.n && core.prompts.left() > 0) dictate(); else startFold();
        }
      } else if (vil.state === "angry" && vil.st > 0.7) {
        leave(vil, "angry"); vil = null; crumple = null; nextAt = core.playTime + 0.5;
      }
    }
    if (crumple) crumple.t += dt;
    if (fold) {
      const before = fold.t;
      fold.t += dt;
      if (before < FOLD.fly && fold.t >= FOLD.fly) {
        fold.v.mood = "happy"; fold.v.moodT = 9; fold.v.holding = true;
        core.float("谢谢", fold.v.x, geo().deskTop - 58 * figK(), C.gold); core.chip.full();
      }
      if (fold.t >= FOLD.thank) {
        letters++;
        core.trace("letter", { letters, words: fold.words.length });
        leave(fold.v, "happy");
        if (vil === fold.v) vil = null;
        fold = null; nextAt = core.playTime + 0.45;
      }
    }
    if (!vil && !fold && !ended && core.playTime >= nextAt) { if (core.prompts.left() > 0) comeIn(); else if (!fly) win(); }
  };

  // ---------------------------------------------------------------- drawing
  const box = core.box;
  // the letter's layout: each dictated word's boxes, and a short dotted line for each word still to come
  const letterItems = (v) => {
    const L = geo().letter, Ls = v?.letter;
    if (!Ls) return [];
    const items = Ls.words.map((w) => ({ w, n: w.chars.length }));
    for (let k = Ls.words.length; k < Ls.n; k++) items.push({ w: null, n: 2 });
    const cells = items.reduce((a, it) => a + it.n, 0), gaps = Math.max(0, items.length - 1);
    const cell = Math.max(12, Math.min(24, Math.floor((L.w - 12 - gaps * 9) / Math.max(1, cells))));
    const total = cells * cell + gaps * 9;
    let x = Math.round(L.x + L.w / 2 - total / 2);
    const y = L.y + Math.round((L.h - cell) / 2);
    for (const it of items) { it.x = x; it.y = y; it.cell = cell; x += it.n * cell + 9; }
    return items;
  };
  const boxOf = (slot) => {
    const it = letterItems(vil).find((x) => x.w === slot);
    return it ? { x: it.x + slot.target * it.cell, y: it.y, s: it.cell } : null;
  };
  const INK_SOFT = "#5e4c3c";
  const drawLetterBody = (v, alpha = 1) => {
    const items = letterItems(v);
    items.forEach((it, k) => {
      const { cell: s, y } = it;
      if (k) { g.fillStyle = C.ink; g.fillRect(it.x - 6, y + s - 4, 2, 2); g.fillRect(it.x - 7, y + s - 2, 1, 2); } // a comma between words
      if (!it.w) {
        g.fillStyle = "#c9b089";
        for (let x = it.x + 2; x < it.x + it.n * s - 2; x += 3) g.fillRect(x, y + s - 3, 2, 1);
        return;
      }
      const w = it.w, live = w === cur;
      w.chars.forEach((c, j) => {
        const x = it.x + j * s, mark = j === w.target;
        if (w.landed) {
          // the word whole: your character in ink, the rest filled in by the scribe; glowing while read back
          if (w.glow > 0 && Math.floor(w.glow * 6) % 2 === 0) { g.fillStyle = "#f6d77e"; g.fillRect(x + 1, y + 1, s - 2, s - 2); }
          g.fillStyle = "#d9a89a"; g.fillRect(x, y + s - 1, s, 1);
          core.hz(c, x + s / 2, y + s / 2 + 0.5, mark ? C.ink : INK_SOFT, s - 5, alpha);
        } else if (mark) {
          const fit = live && strokes.length > 0, on = boxPulse > 0 && live;
          const edge = on || fit ? "#3f9a4a" : w.done ? C.gold : Math.floor(core.t * 2.5) % 2 ? C.red : "#e0574a";
          box(x, y, s, s, w.done ? "#fbf1d8" : "#fff8e6", edge);
          if (!w.done) { g.strokeStyle = edge; g.lineWidth = 1; g.strokeRect(x + 1.5, y + 1.5, s - 3, s - 3); }
        } else {
          g.fillStyle = "#d8c39a"; g.fillRect(x + 2, y + 2, s - 4, s - 4);
          g.fillStyle = "#c4ab80"; g.fillRect(x + 2, y + s - 3, s - 4, 1);
        }
      });
    });
    const last = items[items.length - 1];
    if (last && last.w && items.every((it) => it.w?.landed)) { g.fillStyle = C.ink; const px = last.x + last.n * last.cell + 2, py = last.y + last.cell - 5; g.fillRect(px + 1, py, 2, 1); g.fillRect(px, py + 1, 1, 2); g.fillRect(px + 3, py + 1, 1, 2); g.fillRect(px + 1, py + 3, 2, 1); } // 。
  };
  const drawLetter = () => {
    const G = geo(), L = G.letter;
    // the stall's beam, the letter pinned to it, the meaning under it, a cloth valance
    g.fillStyle = "#2c1a14"; g.fillRect(0, G.TOP, NW, G.beam - G.TOP);
    g.fillStyle = "#3e261a"; for (let y = G.TOP + 4; y < G.beam; y += 7) g.fillRect(0, y, NW, 1);
    for (let x = 0; x < NW; x += 10) {
      g.fillStyle = "#a8322a"; g.fillRect(x, G.beam, 10, 4); g.fillRect(x + 1, G.beam + 4, 8, 2); g.fillRect(x + 3, G.beam + 6, 4, 1);
      g.fillStyle = "#6e1c18"; g.fillRect(x + 8, G.beam + 1, 2, 4);
    }
    g.fillStyle = C.gold; g.fillRect(0, G.beam, NW, 1);
    const paper = () => { box(L.x, L.y, L.w, L.h, C.paper, "#8a6a44"); g.fillStyle = "#e3c2a6"; g.fillRect(L.x + 2, L.y + 2, L.w - 4, 1); g.fillRect(L.x + 2, L.y + L.h - 3, L.w - 4, 1); };
    if (crumple || fold || !vil) paper();
    if (crumple) {
      // screwed up and thrown away
      const t = crumple.t, k = Math.min(1, t / 0.3), w = Math.max(10, L.w * (1 - k)), h = Math.max(9, L.h * (1 - 0.6 * k));
      const x = NW / 2 - w / 2 + (t > 0.3 ? (t - 0.3) * 120 : 0), y = L.y + (t > 0.3 ? 200 * (t - 0.3) * (t - 0.3) + 30 * (t - 0.3) : 0);
      if (y < G.sheetTop) { box(x, y, w, h, "#e4d3ad", "#8a6a44"); g.fillStyle = "#b9a074"; for (let i = 0; i < 4; i++) g.fillRect(Math.round(x + ((i * 7) % Math.max(1, w - 2)) + 1), Math.round(y + 1 + ((i * 5) % Math.max(1, h - 2))), 3, 1); }
      return;
    }
    if (fold) {
      const t = fold.t, v = fold.v;
      if (t < FOLD.shrink) {
        // folded in three, then into an envelope
        const k = t / FOLD.shrink, w = Math.round(L.w * (1 - 0.88 * k)), h = Math.round(L.h * (1 - 0.45 * Math.max(0, k - 0.5) * 2));
        g.fillStyle = "rgba(20,12,8,0.35)"; g.fillRect(Math.round(NW / 2 - w / 2) + 2, Math.round(L.y + (L.h - h) / 2) + 2, w, h);
        box(NW / 2 - w / 2, L.y + (L.h - h) / 2, w, h, "#f6ead0", "#8a6a44");
        if (k < 0.35) drawLetterBody(v, 1 - k / 0.35);
        else { g.fillStyle = "#cdb88f"; g.fillRect(Math.round(NW / 2 - w / 6), L.y + 2, 1, L.h - 4); g.fillRect(Math.round(NW / 2 + w / 6), L.y + 2, 1, L.h - 4); }
      } else if (t < FOLD.fly) {
        const u = (t - FOLD.shrink) / (FOLD.fly - FOLD.shrink), k = u * u * (3 - 2 * u);
        const ty = held ? held.y : G.deskTop - 40, fx = NW / 2 + (v.x - NW / 2) * k, fy = L.y + L.h / 2 + (ty - L.y - L.h / 2) * k - Math.sin(u * Math.PI) * 18;
        envelope(fx, fy);
      }
      return;
    }
    if (!vil) return;
    paper();
    drawLetterBody(vil);
    // what the word means, on the easier roads
    if (cur && glossOn(cur.word)) {
      const gl = (cur.word.en || [])[0] || "";
      // big when it fits (meanings are short), else in the small letters
      if (gl) { const big = core.textW(gl, 24) <= L.w - 12; core.text(big ? gl : core.clip(gl, L.w - 12), NW / 2, G.glossY + 12, core.INK_LIGHT, "center", big ? 24 : 12); }
    }
  };
  const envelope = (x, y) => {
    box(Math.round(x - 11), Math.round(y - 7), 22, 14, "#f4e8cc", "#8a6a44");
    g.strokeStyle = C.red; g.lineWidth = 1; g.strokeRect(Math.round(x - 3) + 0.5, Math.round(y - 5) + 0.5, 6, 10);
  };
  // a villager: drawn from the waist up behind the desk, hands on it
  const drawFolk = (v, x, deskTop, pose, mood, talk, bob = 0) => {
    const f = figure(v.look ?? v, pose, mood, talk, figK());
    const y0 = deskTop + 1 - f.hand + bob;
    g.save();
    g.beginPath(); g.rect(0, 0, NW, deskTop + 3); g.clip();
    g.drawImage(f.cv, Math.round(x - f.w / 2), y0);
    g.restore();
    return { x, y: y0, f, top: y0 + f.top, head: y0 + f.head, chest: Math.min(deskTop - 6, y0 + f.chest) };
  };
  let held = null; // where the villager at the stall holds a letter
  const drawStall = (G) => {
    // the posts holding up the beam
    g.fillStyle = "#4a2e1e"; g.fillRect(0, G.beam + 7, 5, G.deskTop - G.beam - 7); g.fillRect(NW - 5, G.beam + 7, 5, G.deskTop - G.beam - 7);
    g.fillStyle = "#6a4430"; g.fillRect(1, G.beam + 7, 1, G.deskTop - G.beam - 7); g.fillRect(NW - 4, G.beam + 7, 1, G.deskTop - G.beam - 7);
  };
  const drawSign = (G) => {
    const x = NW - 30, y = G.beam + 9, w = 17, h = 36;
    g.fillStyle = "#2c1a14"; g.fillRect(x + 3, G.beam + 6, 1, 4); g.fillRect(x + w - 4, G.beam + 6, 1, 4);
    box(x, y, w, h, "#f2e6c8", C.red);
    g.fillStyle = "#d9c9a2"; g.fillRect(x + 1, y + h - 3, w - 2, 1);
    core.hz("代", x + w / 2, y + 10, C.ink, 12);
    core.hz("书", x + w / 2, y + 25, C.ink, 12);
  };
  const drawDesk = (G) => {
    g.fillStyle = "#5c3a24"; g.fillRect(0, G.deskTop, NW, G.sheetTop - G.deskTop);
    g.fillStyle = "#7a5034"; g.fillRect(0, G.deskTop, NW, 1);
    g.fillStyle = "#3e2618"; g.fillRect(0, G.sheetTop - 2, NW, 2);
    // an inkstone and a brush on its rest
    box(12, G.deskTop - 3, 20, 7, "#2a2630", "#121016"); g.fillStyle = "#0c0a10"; g.fillRect(15, G.deskTop - 1, 8, 3);
    g.fillStyle = "#8a6a44"; g.fillRect(NW - 38, G.deskTop + 1, 22, 2);
    g.fillStyle = "#c9a46a"; g.fillRect(NW - 36, G.deskTop - 2, 18, 1); g.fillStyle = C.ink; g.fillRect(NW - 18, G.deskTop - 3, 4, 3);
  };
  const drawSheet = (G) => {
    const S = G.sheet, q = G.sq;
    box(S.x, S.y, S.w, S.h, C.paper, "#a88a5a");
    g.fillStyle = "#cf7464"; g.fillRect(S.x + 4, S.y + 4, S.w - 8, 1); g.fillRect(S.x + 4, S.y + S.h - 5, S.w - 8, 1); g.fillRect(S.x + 4, S.y + 4, 1, S.h - 8); g.fillRect(S.x + S.w - 5, S.y + 4, 1, S.h - 8);
    // the guide square (米字格): a frame, its middle lines and its diagonals, faint and dashed
    const x0 = Math.round(q.cx - q.size / 2), y0 = Math.round(q.cy - q.size / 2), n = Math.round(q.size);
    g.fillStyle = "#e6b4a4";
    for (let k = 0; k < n; k += 2) { g.fillRect(x0 + k, y0, 1, 1); g.fillRect(x0 + k, y0 + n, 1, 1); g.fillRect(x0, y0 + k, 1, 1); g.fillRect(x0 + n, y0 + k, 1, 1); }
    g.fillStyle = "#ead0bf";
    for (let k = 0; k < n; k += 4) { g.fillRect(x0 + k, Math.round(q.cy), 2, 1); g.fillRect(Math.round(q.cx), y0 + k, 1, 2); g.fillRect(x0 + k, y0 + k, 1, 1); g.fillRect(x0 + n - k, y0 + k, 1, 1); }
  };
  // hints on the paper: the strokes still to come in pale ink, the one being shown in cinnabar with a gold tip
  const drawHint = (G) => {
    if (!ghost || !cur || !core.DATA[cur.q.c]) return;
    const S2 = core.DATA[cur.q.c].s, HINT_PER = 0.6;
    let map = sqInv();
    if (strokes.length >= 2) { const r = JUDGE.check(core.ref(cur.q.c), strokes, false); if (r.inv) map = r.inv; }
    const line = (pts, color) => core.dotLine(pts, color, 4);
    const shown = (pts, u) => {
      const k = Math.max(2, Math.round(u * pts.length)), part = pts.slice(0, k);
      line(part, C.red);
      const tip = part[part.length - 1]; g.fillStyle = C.gold; g.fillRect(Math.round(tip[0]) - 2, Math.round(tip[1]) - 2, 5, 5);
    };
    if (ghost.all) {
      const left = S2.length - strokes.length, el = (performance.now() - ghost.all) / 1000, cyc = (el % (left * HINT_PER + 1)) / HINT_PER;
      S2.forEach((st, i) => {
        if (i < strokes.length) return;
        const pts = KM.resample(st, 20).map(map), u = cyc - (i - strokes.length);
        if (u >= 1) line(pts, "rgba(195,58,44,0.55)"); else if (u > 0) shown(pts, u); else line(pts, "rgba(40,30,24,0.16)");
      });
    } else if (ghost.idx < S2.length) {
      const pts = KM.resample(S2[ghost.idx], 20).map(map), u = Math.min(1, (ghost.t % 1.6) / 0.6);
      line(pts, "rgba(40,30,24,0.16)");
      shown(pts, u);
    }
  };
  const drawInk = () => {
    for (const f of fails) { g.globalAlpha = Math.max(0, 1 - f.t / 0.6); core.inkPaths([core.flatPts(f.s)], C.danger, "#f6dccb"); g.globalAlpha = 1; }
    // your strokes; one just accepted glows cinnabar with a gold rim for a moment
    const mine = [], fresh = [], now = performance.now();
    for (const st of strokes) { const age = st.endedAt ? (now - st.endedAt) / 1000 : 1; (age < PULSE ? fresh : mine).push({ pts: core.flatPts(st), age, ts: st.ts }); }
    if (core.pen) mine.push({ pts: core.flatPts(core.pen), live: true, ts: core.pen.ts });
    if (mine.length) core.inkPaths(mine, core.INK, core.RIM, 6);
    if (fresh.length) core.inkPaths(fresh, C.red, C.gold, 6);
  };
  // the finished character: your strokes slide into the model, which blinks, shrinks and flies up into the letter
  const drawFly = () => {
    if (!fly) return;
    const t = fly.t;
    if (t < FLY_AT) {
      const u = Math.min(1, t / MORPH.slide), k = u * u * (3 - 2 * u);
      const blink = t > MORPH.slide && Math.floor((t - MORPH.slide) / 0.05) % 2 === 0;
      core.inkPaths(fly.to.map((to, i) => { const from = fly.from[i] ?? to; return to.map((p, j) => [from[j][0] + (p[0] - from[j][0]) * k, from[j][1] + (p[1] - from[j][1]) * k]); }), blink ? C.red : core.INK, core.RIM, 6);
      return;
    }
    const b = boxOf(fly.slot);
    if (!b) return;
    const all = fly.to.flat(), xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
    const c0 = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2], s0 = Math.max(8, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const u = Math.min(1, (t - FLY_AT) / (LAND - FLY_AT)), k = u * u * (3 - 2 * u);
    const c1 = [b.x + b.s / 2, b.y + b.s / 2], s1 = b.s - 6, sc = (s0 + (s1 - s0) * k) / s0;
    const cx = c0[0] + (c1[0] - c0[0]) * k, cy = c0[1] + (c1[1] - c0[1]) * k - Math.sin(u * Math.PI) * 26;
    core.inkPaths(fly.to.map((st) => st.map((p) => [cx + (p[0] - c0[0]) * sc, cy + (p[1] - c0[1]) * sc])), C.red, C.gold, Math.max(1, Math.round(6 - 5 * k)));
  };
  // the patience meter over the villager, and a speech bubble while it talks (or a faint one: tap to hear again)
  const drawVillagerUi = (G, d) => {
    if (!vil || vil.state === "enter") return;
    const talking = performance.now() < vil.talkUntil;
    if (cur && vil.state === "wait") {
      const frac = cur.heard ? Math.max(0, cur.left / cur.total) : 1, w = 36, x = Math.round(vil.x - w / 2), y = Math.max(G.beam + 10, d.top - 8);
      box(x - 1, y - 1, w + 2, 5, C.well, C.panelEdge);
      g.fillStyle = frac < 0.3 ? C.danger : frac < 0.6 ? C.gold : C.ok; g.fillRect(x, y, Math.round(w * frac), 3);
    }
    if (cur || talking) {
      const bx = Math.round(vil.x - 9 * d.f.K - 21), by = Math.round(d.head - 12);
      g.globalAlpha = talking ? 1 : 0.75;
      box(bx, by, 17, 13, "#fff4dc", "#5a4a6a");
      g.fillStyle = "#fff4dc"; g.fillRect(bx + 15, by + 8, 3, 2); g.fillStyle = "#5a4a6a"; g.fillRect(bx + 17, by + 9, 2, 1);
      // a speaker with waves, which move while the word is said
      g.fillStyle = "#3a2a44"; g.fillRect(bx + 3, by + 5, 2, 3); g.fillRect(bx + 5, by + 4, 1, 5); g.fillRect(bx + 6, by + 3, 1, 7);
      const ph = talking ? Math.floor(core.t * 8) % 3 : 2;
      for (let k = 0; k <= ph; k++) { g.fillRect(bx + 8 + k * 2, by + 6 - k, 1, 3 + 2 * k); }
      g.globalAlpha = 1;
    }
    if (vil.mood === "angry" && (vil.state === "angry" || (cur && cur.left / cur.total < 0.22))) {
      // steam
      g.fillStyle = "rgba(255,255,255,0.7)";
      const ox = 8 * d.f.K;
      for (let k = 0; k < 3; k++) { const p = (core.t * 1.6 + k / 3) % 1; g.fillRect(Math.round(vil.x + ox + p * 6), Math.round(d.top + 4 - p * 12), 2, 2); g.fillRect(Math.round(vil.x - ox - 2 - p * 6), Math.round(d.top + 4 - p * 12), 2, 2); }
    }
  };
  const drawScene = () => {
    const G = geo();
    // the market (or the courtyard) behind the stall, its street level at the desk
    const ground = GROUND[core.WORLD_ID] ?? 236, shift = G.deskTop - ground - core.DY;
    g.save(); g.translate(0, shift); core.drawBg(); g.restore();
    if (shift > 0) { g.fillStyle = C.night; g.fillRect(0, 0, NW, shift); }
    drawStall(G);
    drawSign(G);
    // the villagers: those walking away, then the one at the stall
    for (const v of gone) { const dd = drawFolk(v, v.x, G.deskTop, v.pose, v.mood, false, Math.floor(v.t * 8) % 2); if (v.pose === "hold") envelope(v.x, dd.chest); }
    let d = null;
    held = null;
    if (vil) {
      const talking = performance.now() < vil.talkUntil && Math.floor(core.t * 7) % 2 === 0;
      const pose = vil.holding ? "hold" : vil.state === "enter" || vil.state === "angry" ? "walk" : "desk";
      d = drawFolk(vil, vil.x, G.deskTop, pose, vil.state === "enter" ? "calm" : vil.mood, talking, vil.state === "enter" ? Math.floor(vil.st * 8) % 2 : 0);
      held = { y: d.chest };
      if (vil.holding) envelope(vil.x, d.chest);
    }
    drawDesk(G);
    drawSheet(G);
    if (core.playing || core.phase === "paused") { drawHint(G); drawInk(); drawFly(); }
    drawLetter();
    if (d) drawVillagerUi(G, d);
  };
  // the bottom bar, an ink band: the eraser (clear), a speaker (hear it again), ? (the hint); no boxes, and each
  // answers over a third of the band
  const drawBar = () => {
    const BAR = core.BAR, h = core.NH - BAR - 2, third = Math.floor(NW / 3);
    const clr = { x: 0, y: BAR + 1, w: third, h }, again = { x: third, y: BAR + 1, w: NW - 2 * third, h }, help = { x: NW - third, y: BAR + 1, w: third, h };
    const cy = BAR + Math.round((core.NH - BAR) / 2) + 1;
    core.inkBand();
    core.inkDivider(third); core.inkDivider(NW - third);
    core.eraser(clr.x + clr.w / 2, cy, strokes.length ? core.INK_LIGHT : core.INK_DIM);
    core.button(clr, () => { clearSheet("button"); core.chip.blip(0); }, { id: "clear", key: "Delete" });
    // the speaker: its waves move while a word is said
    const talking = !!vil && performance.now() < vil.talkUntil;
    g.fillStyle = talking ? C.gold : cur ? core.INK_LIGHT : core.INK_DIM;
    const sx = Math.round(again.x + again.w / 2 - 10), sy = cy - 7;
    g.fillRect(sx, sy + 5, 4, 5); g.fillRect(sx + 4, sy + 4, 2, 7); g.fillRect(sx + 6, sy + 2, 2, 11); g.fillRect(sx + 8, sy, 2, 15);
    const waves = talking ? 1 + (Math.floor(core.t * 8) % 3) : 3;
    for (let k = 0; k < waves; k++) { const x = sx + 13 + k * 4, r = 3 + k * 2; g.fillRect(x, cy - r, 2, 2 * r + 1); }
    core.button(again, () => replay(), { id: "again", key: " " });
    core.drawButton(help, "?", { look: "ink", size: 24, off: !HINTS, on: !!ghost });
    core.button(help, () => hint(), { id: "hint", key: "h" });
  };

  // ---------------------------------------------------------------- test hooks (the 540-wide space)
  core.hd.ref = () => { if (!cur || !core.DATA[cur.q.c]) return null; const q = geo().sq; return core.modelStrokes(cur.q.c, q.cx, q.cy, q.size, 16).map((st) => st.map(([x, y]) => [x * 2, y * 2])); };
  core.hd.villager = () => (vil ? { x: vil.x * 2, y: (geo().deskTop - 30) * 2, state: vil.state, look: vil.look.id, voice: vil.look.voice ?? "default", words: vil.letter.words.length, of: vil.letter.n } : null);
  core.hd.word = () => (cur ? { c: cur.q.c, w: cur.word.w, target: cur.target, heard: cur.heard, left: cur.left, total: cur.total, retry: !!cur.q.retry } : null);
  core.hd.state = () => ({ hearts, letters, replays, hinted: cur?.hinted ?? null, fold: !!fold, fly: !!fly, busy: performance.now() < core.quietAt - 200 });
  core.hd.view = () => core.view;
  core.hd.result = () => (lastResult ? { score: lastResult.score, won: lastResult.won, died: lastResult.died, letters: lastResult.answer?.letters ?? null, log: lastResult.log.length } : null);
  // every villager in every mood and pose, as a picture (for looking them over)
  core.hd.folk = (K = 2) => {
    const looks = FOLK.map(lookOf), moods = [["desk", "calm", false], ["desk", "calm", true], ["desk", "happy", false], ["desk", "cross", false], ["desk", "angry", false], ["hold", "happy", false], ["walk", "calm", false]];
    const f0 = figure(looks[0], "desk", "calm", false, K), cv = document.createElement("canvas");
    cv.width = f0.w * moods.length; cv.height = f0.hand * looks.length;
    const m = cv.getContext("2d");
    m.fillStyle = "#3a2a5a"; m.fillRect(0, 0, cv.width, cv.height);
    looks.forEach((lk, j) => moods.forEach(([pose, mood, talk], i) => m.drawImage(figure(lk, pose, mood, talk, K).cv, i * f0.w, j * f0.hand)));
    return cv.toDataURL();
  };
  core.hd.sheet = () => { const S = geo().sheet; return { x: S.x * 2, y: S.y * 2, w: S.w * 2, h: S.h * 2 }; };
};
