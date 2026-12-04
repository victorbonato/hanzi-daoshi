// 灯谜 dēngmí, lantern riddles: the read face of a stage. The Lantern Festival (元宵节) in the Night Market: paper
// lanterns rise from the bottom of the street, each carrying a word with one character marked. The three buttons at
// the bottom hold readings for the lantern nearest the night (the most urgent). A right reading lights it: it floats
// up to the string of lanterns across the sky and its word is spoken. A wrong one is crossed out and counts as a
// mistake. A lantern that reaches the night escapes, costs a heart and comes back later for a second look. Right
// answers in a row light the lamps along the street; a finished run ends in fireworks. The lanterns, lamps and
// fireworks are drawn in code, as placeholders for real art.
GAMES.read = function () {
  const view = etude.view || {}, ENC = view.encounter || {};
  const SPEED = Number(view.speed) || 1, HINTS = view.hints !== false;
  // The fight's pace by encounter: how many lanterns rise at once, and the seconds one takes to reach the night.
  const TUNE = { trail: [2, 20], road: [3, 15], night: [3, 12], storm: [4, 10] }[ENC.id] ?? [3, 15];
  const MAX_ON = TUNE[0], RISE = TUNE[1] / SPEED;
  // A new lantern waits until the last one has risen this share of the way, so they don't bunch up.
  const GAP = Math.min(0.42, 0.85 / MAX_ON);
  // On the easier encounters a riddle slip hangs under each lantern: the word's other syllables (never the
  // answer's); on the trail a one-character word gets its meaning instead.
  const CLUE = ENC.id === "trail" || ENC.id === "road";
  const CELL = 18, HZS = 17, BH = 30, MINI = 8;
  const LANES = [50, 135, 220];
  // Lamps along the stalls, one lit per right answer in a row: [x, y on the 480-high picture, scale], nearest first.
  const LAMPS = [[14, 356, 1], [256, 356, 1], [38, 304, 0.82], [232, 304, 0.82], [62, 272, 0.66], [208, 272, 0.66], [84, 249, 0.52], [186, 249, 0.52]];
  // The lit lantern: a spark from the tapped reading reaches it, it flares, then it floats up to the string.
  const SPARK = 0.16, FLARE = 0.3, FLY = 0.95;
  const KEYS = !matchMedia?.("(pointer: coarse)")?.matches; // number notes on the buttons only where there's a keyboard

  let hearts = 3, streak = 0, best = 0, uid = 0, nextSpawn = 0.8, focusId = null, focusAt = 0;
  let btnSize = null, redFlash = 0, lastT = 0, cap = 16, ending = null, litAll = false;
  const lanterns = [], flying = [], gone = [], hung = [], notes = [], rockets = [], embers = [];
  const lamps = LAMPS.map(() => ({ on: 0, offAt: 0 }));

  const core = makeCore({
    name: "lanterns",
    sages: false, // only the demon fight shows the player's sage
    world: "neon",
    bar: 56,
    label: "Lantern riddles: tap the reading of each lantern's marked character before it rises into the night.",
    help: "Lanterns rise through the Night Market, each with a word and one character marked. Tap that character's reading at the bottom (or <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd>) for the marked lantern, the one nearest the night, before it gets away. <kbd>H</kbd> or <b>?</b> shows the answer.",
    // the title's 灯谜 is drawn as hanzi in draw(): the pixel font has no 谜
    title: () => ({ zh: "", name: "LANTERN RIDDLES", how: "TAP THE MARKED CHARACTER'S READING", text: "Lanterns rise through the Night Market, each with a word. Tap the reading of its marked character before it floats away into the night.", foot: `${core.prompts.total} RIDDLES` }),
    hud: () => ({ hearts, icon: "灯", iconColor: "#f3c45a", tally: `${litCount()}/${core.prompts.total}`, extra: core.prompts.retries ? `+${core.prompts.retries}` : "" }),
    start: () => { nextSpawn = 0.7; cap = Math.max(12, core.prompts.total + 4); },
    update: (dt) => update(dt),
    draw: () => draw(),
    drawUi: () => drawUi(),
    key: (k) => { if (k === "?") hint(); },
    result: (R, spec) => result(R, spec),
    dataset: () => ({ unit: asked()?.q.c ?? "", lanterns: lanterns.length, streak, lamps: Math.min(LAMPS.length, streak) }),
    snapshot: () => ({ hearts, streak, lit: hung.length + flying.length, lanterns: lanterns.map((L) => [L.q.c, Math.round(L.p * 100)]) }),
  });
  const { C, g, NW } = core;
  const litCount = () => core.log.filter((e) => e[4] !== 2).length;

  // ---------------------------------------------------------------- drawing helpers
  const mix = (a, b, t) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join("");
  // A filled oval in whole pixels (a glow is a few of them, faint).
  const oval = (cx, cy, rx, ry, color, a = 1) => {
    if (a <= 0.01 || rx < 1 || ry < 1) return;
    g.save(); g.globalAlpha *= Math.min(1, a); g.fillStyle = color;
    const R = Math.round(ry);
    for (let dy = -R; dy <= R; dy++) { const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy / (R + 0.5)) ** 2))); if (w > 0) g.fillRect(Math.round(cx - w), Math.round(cy + dy), w * 2, 1); }
    g.restore();
  };
  // The lantern's palettes: rising (a candle inside), lit, and out (escaped into the night).
  const PAL = {
    dim: { edge: "#3e0d12", dark: "#701a1a", body: "#962620", core: "#ab3326", hi: "#c8563a", rib: "#7e1f1a", cap: "#e0b04a", capHi: "#ffe08a", capDk: "#9a6a1c", glow: "#ff7a3a" },
    lit: { edge: "#8a2a10", dark: "#d4421e", body: "#f06a2c", core: "#ffcf70", hi: "#fff0b8", rib: "#dc5424", cap: "#ffd25e", capHi: "#fff2b0", capDk: "#c08a26", glow: "#ffd27a" },
    out: { edge: "#160a14", dark: "#2c1220", body: "#3c1826", core: "#45202e", hi: "#55283a", rib: "#301420", cap: "#6a5432", capHi: "#867048", capDk: "#45361f", glow: "#000000" },
  };
  // A lantern's picture (placeholder art), made once per width and palette: a loop on top, a gold cap, the paper body
  // with its ribs, a cap below. The body's middle is at (bw / 2, 6 + bh / 2). flat: one colour (the outline).
  const sprites = new Map();
  const sprite = (bw, bh, pal, flat) => {
    const key = `${bw}|${bh}|${pal}|${flat ?? ""}`;
    if (sprites.has(key)) return sprites.get(key);
    const c = document.createElement("canvas"); c.width = bw; c.height = bh + 9;
    const m = c.getContext("2d"), P = PAL[pal] ?? PAL.dim, cx = bw / 2, top = 6, small = bw < 16;
    const row = (x, y, w, col) => { m.fillStyle = flat ?? col; m.fillRect(Math.round(x), y, Math.round(w), 1); };
    const capW = Math.max(4, Math.round(bw / 4) * 2);
    if (!small) { row(cx - 2, 0, 4, P.cap); row(cx - 3, 1, 1, P.cap); row(cx + 2, 1, 1, P.cap); row(cx - 3, 2, 1, P.capDk); row(cx + 2, 2, 1, P.capDk); }
    if (small) row(cx - capW / 2, top - 1, capW, P.cap);
    else { row(cx - capW / 2 + 2, top - 3, capW - 4, P.capHi); row(cx - capW / 2, top - 2, capW, P.cap); row(cx - capW / 2 - 1, top - 1, capW + 2, P.capDk); }
    for (let r = 0; r < bh; r++) {
      const ny = (r + 0.5 - bh / 2) / (bh / 2);
      const hw = Math.max(2, Math.round((bw / 2) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(ny), 2.4)), 1 / 2.4)));
      if (flat) { row(cx - hw, top + r, hw * 2, flat); continue; }
      for (let x = cx - hw; x < cx + hw; x++) {
        const u = (x + 0.5 - cx) / hw;
        let col = Math.abs(u) > 0.72 ? P.dark : Math.abs(u) < 0.42 && Math.abs(ny) < 0.62 ? P.core : P.body;
        if (!small) for (const k of [-0.84, -0.5, 0.5, 0.84]) if (Math.abs(u - k) * hw < 0.5) col = P.rib;
        if (!small && u > -0.66 && u < -0.52 && ny > -0.72 && ny < 0.3) col = P.hi;
        if (x === cx - hw || x === cx + hw - 1 || r === 0 || r === bh - 1) col = P.edge;
        row(x, top + r, 1, col);
      }
    }
    const b = top + bh;
    if (small) row(cx - capW / 2, b, capW, P.cap);
    else { row(cx - capW / 2 - 1, b, capW + 2, P.capDk); row(cx - capW / 2, b + 1, capW, P.cap); row(cx - capW / 2 + 2, b + 2, capW - 4, P.capDk); }
    sprites.set(key, c);
    return c;
  };
  const tassel = (x, y, len, sway, P) => {
    g.fillStyle = P.cap; g.fillRect(x - 1, y, 3, 2);
    for (let k = 0; k < len; k++) {
      const off = Math.round((sway * k) / len), tip = k >= len - 2;
      g.fillStyle = tip ? P.cap : P.body; g.fillRect(x + off, y + 2 + k, 1, 1);
      g.fillStyle = tip ? P.capDk : P.dark; g.fillRect(x - 1 + off, y + 2 + k, 1, 1); g.fillRect(x + 1 + off, y + 2 + k, 1, 1);
    }
  };
  // A lantern at (x, y), the middle of its body. o: { bw, pal, sx, sy, glow, ring, L (its word), textA, clue, sway }.
  const drawLantern = (x, y, o) => {
    const P = PAL[o.pal] ?? PAL.dim, sx = o.sx ?? 1, sy = o.sy ?? 1, spr = sprite(o.bw, BH, o.pal);
    const w = Math.max(1, Math.round(spr.width * sx)), h = Math.max(1, Math.round(spr.height * sy));
    const x0 = Math.round(x - (o.bw / 2) * sx), y0 = Math.round(y - (6 + BH / 2) * sy);
    if (o.glow) {
      oval(x, y, (o.bw / 2 + 11) * sx, (BH / 2 + 11) * sy, P.glow, 0.08 * o.glow);
      oval(x, y, (o.bw / 2 + 5) * sx, (BH / 2 + 5) * sy, P.glow, 0.13 * o.glow);
    }
    if (o.ring) { const ol = sprite(o.bw, BH, o.pal, o.ring); for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) g.drawImage(ol, x0 + dx, y0 + dy, w, h); }
    g.drawImage(spr, x0, y0, w, h);
    let below = Math.round(y + (BH / 2 + 3) * sy);
    if (sx > 0.9 && o.clue) {
      // the riddle slip, on a short string
      const s = o.clue.s, tw = (o.clue.py ? core.pinyinW(s) : core.textW(s)) + 8;
      g.fillStyle = P.capDk; g.fillRect(Math.round(x), below, 1, 3);
      core.box(Math.round(x - tw / 2), below + 3, Math.round(tw), 14, "#efe2c2", "#b0302a");
      if (o.clue.py) core.pinyin(s, x, below + 11, C.ink, C.red); else core.text(s, x, below + 11, C.ink);
      below += 17;
    }
    if (sx > 0.9) tassel(Math.round(x), below, 9, o.sway ?? 0, P);
    // the word, with the asked character marked (as the fight's read labels): emerging from under the bar, it fades in
    const L = o.L, a = (o.textA ?? 1) * g.globalAlpha;
    if (!L || a <= 0.02) return;
    const lit = o.pal === "lit", n = L.chars.length, step = CELL * sx;
    L.chars.forEach((c, j) => {
      const cx = Math.round(x + (j - (n - 1) / 2) * step), cy = Math.round(y);
      if (j === L.target) {
        const s = Math.round(9 * sx);
        g.save(); g.globalAlpha = a; g.fillStyle = lit ? "#fff3c4" : "#2b0b12"; g.fillRect(cx - s, cy - s, s * 2, s * 2);
        g.fillStyle = lit ? C.red : "#f3c45a"; for (const [px, py] of [[-s, -s], [s - 1, -s], [-s, s - 1], [s - 1, s - 1]]) g.fillRect(cx + px, cy + py, 1, 1);
        g.restore();
        core.hz(c, cx, cy, lit ? C.red : "#f3c45a", HZS * sx, a);
      } else core.hz(c, cx, cy, lit ? "#3a0d0a" : C.white, HZS * sx, a);
    });
  };

  // ---------------------------------------------------------------- the string of lit lanterns across the sky
  // Two ropes sagging across the top; a lantern's place is fixed by its order, filled from the middle outwards.
  const ropeY = (r, x) => core.TOP + 9 + r * 17 + 6 * (1 - ((x - NW / 2) / (NW / 2)) ** 2);
  const slotPos = (k) => {
    const per = Math.ceil(cap / 2), r = k % 2, j = Math.floor(k / 2);
    const d = Math.ceil(j / 2) * (j % 2 ? -1 : 1), idx = Math.max(0, Math.min(per - 1, Math.floor((per - 1) / 2) + d));
    const x = (NW * (idx + 0.5 + (r ? 0.25 : -0.25))) / per;
    return { x, y: ropeY(r, x) };
  };
  // where a lantern hung at slot k has its body's middle (the mini lantern hangs 2 pixels under the rope)
  const hangAt = (k) => { const s = slotPos(k); return { x: s.x, y: s.y + 6.5 }; };
  const drawString = () => {
    for (let r = 0; r < 2; r++) {
      g.fillStyle = "#6e5236";
      for (let x = 0; x < NW; x++) g.fillRect(x, Math.round(ropeY(r, x)), 1, 1);
    }
    for (const h of hung) {
      const x = Math.round(h.x), y = Math.round(h.y), tw = 0.5 + 0.5 * Math.sin(core.t * 2.2 + h.k * 1.7);
      oval(x, y + 6, 7, 6, "#ffb347", 0.14 + 0.08 * tw + (h.t < 0.4 ? 0.4 * (1 - h.t / 0.4) : 0));
      g.fillStyle = "#6e5236"; g.fillRect(x, y, 1, 2);
      const spr = sprite(MINI, 7, "lit");
      g.drawImage(spr, Math.round(x - MINI / 2), y - 3);
      g.fillStyle = "#ffd25e"; g.fillRect(x, y + 11, 1, 1); g.fillStyle = "#d4421e"; g.fillRect(x, y + 12, 1, 2);
    }
  };

  // ---------------------------------------------------------------- the lamps along the street
  const drawLamp = (i) => {
    const [lx, ly0, s] = LAMPS[i], ly = ly0 + core.DY, on = lamps[i].on * (0.92 + 0.08 * Math.sin(core.t * 9 + i * 2.1));
    const ph = Math.round(24 * s), pw = Math.max(2, Math.round(3 * s)), hw = Math.max(5, Math.round(9 * s)) | 1, hh = Math.max(5, Math.round(10 * s));
    const hx = Math.round(lx - hw / 2), hy = ly - ph - hh;
    oval(lx, ly + 2, 34 * s, 8 * s, "#ff9a3a", 0.14 * on);
    oval(lx, ly, 22 * s, 5 * s, "#ffd27a", 0.22 * on);
    oval(lx, hy + hh / 2, 20 * s, 17 * s, "#ff9a3a", 0.14 * on);
    oval(lx, hy + hh / 2, 11 * s, 10 * s, "#ffd27a", 0.26 * on);
    g.fillStyle = "#1c1628"; g.fillRect(Math.round(lx - pw / 2), ly - ph, pw, ph); g.fillRect(Math.round(lx - pw / 2) - 1, ly - 2, pw + 2, 2);
    g.fillStyle = "#3a3052"; g.fillRect(Math.round(lx - pw / 2), ly - ph, 1, ph - 2);
    g.fillStyle = "#1b1626"; g.fillRect(hx, hy, hw, hh);
    g.fillStyle = mix("#2e2642", "#ffcf6a", on); g.fillRect(hx + 1, hy + 1, hw - 2, hh - 2);
    if (on > 0.3) { g.fillStyle = mix("#ffcf6a", "#fff3c4", on); g.fillRect(hx + 2, hy + 2, hw - 4, hh - 4); }
    g.fillStyle = "#1b1626"; g.fillRect(Math.round(lx), hy + 1, 1, hh - 2);
    g.fillStyle = "#2a2238"; g.fillRect(hx - 1, hy - 2, hw + 2, 2); g.fillRect(hx + 1, hy - 3, hw - 2, 1);
  };

  // ---------------------------------------------------------------- the run
  const focus = () => { let F = null; for (const L of lanterns) if (!F || L.p > F.p) F = L; return F; };
  // How much of a lantern's word shows: it fades in as the lantern comes out from under the bar.
  const shows = (L) => Math.max(0, Math.min(1, (core.BAR - 12 - posOf(L).y) / 10));
  // The lantern the buttons answer: the marked one, once its word can be read.
  const asked = () => { const F = focus(); return F && shows(F) >= 0.6 ? F : null; };
  const yStart = () => core.BAR + 24, yEnd = () => core.TOP + 74;
  // A lantern comes out from under the bar quickly, then rises steadily: the share of the way at p of its time.
  const rise = (p) => p + 0.1 * (1 - Math.exp(-p * 30)) * (1 - p);
  // A lantern comes up a little off its lane and drifts into it.
  const posOf = (L) => {
    const k = Math.min(1, rise(L.p) / 0.3), e = k * k * (3 - 2 * k);
    const x = L.x0 + (LANES[L.lane] - L.x0) * e + Math.sin(core.t * 0.8 + L.ph) * 4;
    return { x: Math.round(Math.max(L.bw / 2 + 3, Math.min(NW - L.bw / 2 - 3, x))), y: Math.round(yStart() + (yEnd() - yStart()) * rise(L.p)) };
  };
  // A lane away from the two lowest lanterns, so a new one never rises right under another.
  const pickLane = () => {
    const low = lanterns.slice().sort((a, b) => a.p - b.p).slice(0, 2).map((L) => L.lane);
    let pool = [0, 1, 2].filter((i) => !low.includes(i));
    if (!pool.length) pool = [0, 1, 2].filter((i) => i !== low[0]);
    return pool[Math.floor(Math.random() * pool.length)];
  };
  const clueOf = (L) => {
    if (!CLUE) return null;
    const syl = L.word.syl || [];
    if (syl.length > 1) return { s: syl.map((s, i) => (i === L.target ? "?" : s)).join(" "), py: true };
    const en = (L.word.en || [])[0];
    return ENC.id === "trail" && en ? { s: core.clip(en, 90), py: false } : null;
  };
  const spawn = () => {
    const q = core.prompts.next();
    if (!q) return;
    const word = core.wordOf(q), chars = Array.from(word.w), target = Math.max(0, chars.indexOf(q.c));
    const L = { id: ++uid, q, word, chars, target, opts: READ.options(word, target, core.DATA), lane: pickLane(), p: 0, born: core.playTime, shown: null, wrong: 0, helped: 0, flick: 0, tick: null, ph: Math.random() * 6.283, bw: chars.length * CELL + 12 };
    L.x0 = LANES[L.lane] + (Math.random() - 0.5) * 16;
    L.clue = clueOf(L);
    lanterns.push(L);
    core.chip.spawn(true);
    core.trace("spawn", { id: L.id, unit: q.c, word: word.w, lane: L.lane, retry: !!q.retry, review: !!q.r });
  };
  const breakStreak = () => {
    if (!streak) return;
    streak = 0; litAll = false;
    // the lamps go out from the far end
    lamps.forEach((m, i) => { m.offAt = core.t + (LAMPS.length - i) * 0.05; });
  };
  // A tap on a reading: only for the lantern the buttons showed, and not in the moment the marked lantern changes
  // (a tap meant for one that just got away).
  const choose = (L, i) => {
    if (!core.playing || !L || !lanterns.includes(L)) return;
    if (core.playTime - focusAt < 0.15) { core.trace("ignored", { why: "switch", id: L.id }); return; }
    const o = L.opts[i];
    if (!o || o.out) return;
    core.trace("choose", { i, p: o.p, ok: !!o.ok, unit: L.q.c, id: L.id });
    if (o.ok) return light(L, i);
    o.out = true; L.wrong++; L.flick = 0.6;
    breakStreak();
    core.chip.wrong(); core.shake(2); core.buzz(30);
    core.toast(o.of ? `${o.p} IS ${o.of}` : `NOT ${o.p}`);
  };
  const hint = () => {
    const L = asked();
    if (!core.playing || !L || !HINTS || L.helped) return;
    L.helped = 1; breakStreak();
    core.chip.hint();
    core.trace("hint", { unit: L.q.c, id: L.id });
  };
  // (i: the reading's button, where the spark leaves from)
  const light = (L, i = 1) => {
    const { x, y } = posOf(L);
    core.record(L.q, { since: L.shown ?? L.born, wrong: L.wrong, hinted: !!L.helped });
    // a mistake or a hint brings it back once, a few lanterns later
    if (L.wrong || L.helped) core.prompts.again(L.q, 3);
    lanterns.splice(lanterns.indexOf(L), 1);
    const k = hung.length + flying.length;
    if (k >= cap) cap += 8;
    const from = SLOT(i);
    flying.push({ L, k, x, y, t: -SPARK, hx: from.x + from.w / 2, hy: from.y + from.h / 2 });
    if (!L.wrong && !L.helped) { streak++; best = Math.max(best, streak); if (streak === LAMPS.length && !litAll) { litAll = true; core.toast("THE WHOLE STREET IS LIT", { color: "#f3c45a" }); } }
    nextSpawn = Math.max(nextSpawn, 0.45 / SPEED);
    for (const n of notes) n.t = Math.max(n.t, 1.6);
    // The note goes where it covers the other lanterns least (their words are drawn over everything, so a note
    // on top of one would mix with it): above the lit one, beside it, or below.
    const ns = L.word.p || "", nen = (L.word.en || [])[0] || "";
    const nw = Math.max(core.pinyinW(ns), Math.min(150, core.textW(nen))) + 10, nh = nen ? 28 : 16;
    const others = lanterns.map((o) => { const q = posOf(o); return { x: q.x - o.bw / 2 - 2, y: q.y - BH / 2 - 8, w: o.bw + 4, h: BH + 34 }; });
    const over = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    let spot = null;
    for (const [cx, cy] of [[x, y - BH / 2 - 26], [x - nw / 2 - 26, y], [x + nw / 2 + 26, y], [x, y + BH / 2 + 30]]) {
      const nx = Math.max(nw / 2 + 2, Math.min(NW - nw / 2 - 2, cx)), ny = Math.max(core.TOP + 52, cy);
      const cost = others.reduce((c, b) => c + over({ x: nx - nw / 2, y: ny - 9 - 25, w: nw, h: nh + 25 }, b), 0);
      if (!spot || cost < spot.cost) spot = { x: nx, y: ny, cost };
      if (!cost) break;
    }
    notes.push({ s: ns, en: nen, x: spot.x, y: spot.y, t: 0 });
    core.say(L.word);
    core.chip.seal(); core.buzz(15);
    core.trace("lit", { id: L.id, unit: L.q.c, wrong: L.wrong, hinted: L.helped, streak });
  };
  const escape = (L) => {
    const { x, y } = posOf(L), right = L.opts.find((o) => o.ok);
    lanterns.splice(lanterns.indexOf(L), 1);
    gone.push({ L, x, y, t: 0 });
    hearts--; breakStreak();
    redFlash = 1;
    core.shake(6); core.chip.hurt(); core.buzz([60, 40, 60]);
    core.trace("hurt", { id: L.id, unit: L.q.c, hearts });
    core.prompts.again(L.q, 2);
    core.toast(`GOT AWAY: ${L.q.c} ${right?.p ?? ""}`);
    if (hearts <= 0) lose(L);
  };
  const lose = (L) => {
    // every lantern still rising drifts off with it
    for (const o of lanterns.splice(0)) { const p = posOf(o); gone.push({ L: o, x: p.x, y: p.y, t: -Math.random() * 0.3 }); }
    ending = { won: false, at: core.t, died: L.q.c, L };
    core.end({ won: false, died: L.q.c, overlay: false, delay: 2.8 });
  };
  const win = () => {
    ending = { won: true, at: core.t };
    core.end({ won: true, overlay: false, delay: 4.8 });
    for (let i = 0; i < 9; i++) rockets.push({ x: 40 + ((i * 97) % 190) + Math.random() * 20, y0: core.BAR - 6, ty: core.TOP + 70 + Math.random() * (80 + core.DY * 0.6), t: -0.2 - i * 0.36 - Math.random() * 0.15, dur: 0.7 + Math.random() * 0.25, col: FW[i % FW.length] });
  };

  // ---------------------------------------------------------------- moving things
  const FW = [["#ffd27a", "#fff3c4"], ["#ff5a4e", "#ffb0a0"], ["#ff7ad9", "#ffd6f2"], ["#7ae0ff", "#e2f8ff"], ["#b48cff", "#ece2ff"]];
  const update = (dt) => {
    step(dt);
    for (const L of lanterns) { L.p += dt / RISE; L.flick = Math.max(0, L.flick - dt); }
    for (const L of lanterns.slice()) if (L.p >= 1 && core.phase === "play") escape(L);
    if (core.phase !== "play") return;
    const F = focus(), A = asked();
    if ((A?.id ?? null) !== focusId) { focusId = A?.id ?? null; focusAt = core.playTime; if (A && A.shown == null) A.shown = core.playTime; }
    if (F) {
      const left = (1 - F.p) * RISE, k = Math.floor(left * 2);
      if (left < 3 && k !== F.tick) { F.tick = k; core.chip.tick(1 - left / 3); }
    }
    nextSpawn -= dt;
    const low = lanterns.reduce((m, L) => Math.min(m, L.p), 1);
    if (nextSpawn <= 0 && lanterns.length < MAX_ON && core.prompts.left() > 0 && low >= GAP) { spawn(); nextSpawn = (0.5 + Math.random() * 0.7) / SPEED; }
    if (!core.prompts.left() && !lanterns.length && !flying.length) win();
  };
  // Everything that only looks: it also runs during the ending, when update doesn't.
  const step = (dt) => {
    redFlash = Math.max(0, redFlash - dt * 2);
    for (const f of flying) {
      f.t += dt;
      if (f.t >= 0 && !f.flared) { f.flared = true; core.burst(f.x, f.y, ["#f3c45a", "#fff4dc", "#ffd27a"], 18); }
    }
    for (const f of flying.slice()) if (f.t >= FLARE + FLY) {
      flying.splice(flying.indexOf(f), 1);
      const at = hangAt(f.k);
      hung.push({ k: f.k, x: at.x, y: slotPos(f.k).y, t: 0 });
      core.chip.blip(hung.length % 10);
    }
    for (const h of hung) { h.t += dt; const s = slotPos(h.k); h.x += (s.x - h.x) * Math.min(1, dt * 6); h.y += (s.y - h.y) * Math.min(1, dt * 6); }
    for (const o of gone) o.t += dt;
    for (let i = gone.length - 1; i >= 0; i--) if (gone[i].t > 1.5) gone.splice(i, 1);
    for (const n of notes) n.t += dt;
    for (let i = notes.length - 1; i >= 0; i--) if (notes[i].t > 1.8) notes.splice(i, 1);
    const want = Math.min(LAMPS.length, streak);
    lamps.forEach((m, i) => {
      if (i < want) {
        if (m.on === 0) { const [lx, ly, s] = LAMPS[i]; core.burst(lx, ly + core.DY - 24 * s - 6, ["#ffd27a", "#fff3c4"], 6); }
        m.on = Math.min(1, m.on + dt * 5);
      } else if (m.on > 0 && core.t >= m.offAt) m.on = Math.max(0, m.on - dt * 4);
    });
    for (const r of rockets) {
      r.t += dt;
      if (r.flash) r.flash.t += dt;
      if (r.t >= 0 && !r.up) { r.up = true; core.chip.launch(); }
      if (r.t >= 0 && r.t < r.dur) { const p = rocketAt(r); embers.push({ x: p.x, y: p.y + 2, vx: 0, vy: 8, t: 0, life: 0.3, c: "#ffd27a" }); }
      if (r.t >= r.dur && !r.done) {
        r.done = true; core.chip.seal();
        const p = rocketAt(r), n = 40 + Math.floor(Math.random() * 12);
        r.flash = { x: p.x, y: p.y, t: 0 };
        for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + Math.random() * 0.2, v = 52 + Math.random() * 26; embers.push({ x: p.x, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: 1.2 + Math.random() * 0.6, c: r.col[i % 2], tail: r.col[0] }); }
        for (let i = 0; i < 14; i++) { const a = Math.random() * 6.283, v = 14 + Math.random() * 22; embers.push({ x: p.x, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: 0.9, c: i % 2 ? "#fff4dc" : r.col[0] }); }
      }
    }
    for (const e of embers) { e.t += dt; const k = Math.max(0, 1 - dt * 1.6); e.vx *= k; e.vy = e.vy * k + 26 * dt; e.x += e.vx * dt; e.y += e.vy * dt; }
    for (let i = embers.length - 1; i >= 0; i--) if (embers[i].t > embers[i].life) embers.splice(i, 1);
  };
  const rocketAt = (r) => { const u = Math.min(1, Math.max(0, r.t / r.dur)); return { x: r.x + Math.sin(u * 5 + r.x) * 2, y: r.y0 + (r.ty - r.y0) * (1 - (1 - u) ** 2) }; };

  // ---------------------------------------------------------------- a frame
  const draw = () => {
    const dt = Math.min(0.05, Math.max(0, core.t - lastT)); lastT = core.t;
    if (ending) step(dt);
    const { BAR, DY, TOP } = core;
    core.drawBg();
    // the street is dark until right answers light its lamps
    const litFrac = lamps.reduce((s, m) => s + m.on, 0) / LAMPS.length;
    g.fillStyle = `rgba(8,4,24,${0.36 * (1 - litFrac)})`; g.fillRect(0, 0, NW, core.NH);
    if (litFrac > 0) { g.fillStyle = `rgba(255,150,70,${0.07 * litFrac})`; g.fillRect(0, DY + 200, NW, BAR - DY - 200); }
    for (let i = LAMPS.length - 1; i >= 0; i--) drawLamp(i);
    drawString();
    if (core.phase === "title") {
      // a few lanterns drifting behind the title, and its 灯谜 (boosted: the title's veil fades hanzi under it)
      for (let i = 0; i < 3; i++) {
        const p = (core.t * 0.04 + i / 3) % 1;
        drawLantern(LANES[i] + Math.sin(core.t + i) * 4, Math.round(yStart() + (yEnd() - yStart()) * p), { bw: 30, pal: "dim", glow: 1, sway: Math.round(Math.sin(core.t * 2 + i)) });
      }
      core.hz("灯谜", NW / 2, 68 + Math.round(DY / 2), "#f3c45a", 28, 1 / (1 - 0.78));
    }
    for (const o of gone) {
      if (o.t < 0) { drawLantern(o.x, o.y, { bw: o.L.bw, pal: "dim", L: o.L, glow: 1 }); continue; }
      const u = Math.min(1, o.t / 1.5);
      g.save(); g.globalAlpha = 1 - u;
      const y = o.y - 46 * (1 - (1 - u) ** 2), pal = o.t < 0.3 && Math.floor(o.t * 20) % 2 ? "dim" : "out";
      drawLantern(o.x, y, { bw: o.L.bw, pal, L: o.L, textA: Math.max(0, 1 - o.t * 2.5), sx: 1 - u * 0.25, sy: 1 - u * 0.25 });
      g.fillStyle = "#6a6080"; for (let k = 0; k < 4; k++) g.fillRect(Math.round(o.x - 4 + k * 3 + Math.sin(o.t * 6 + k) * 2), Math.round(y - 24 - o.t * 14 - k * 3), 1, 1);
      g.restore();
    }
    const F = focus();
    for (const L of lanterns.slice().sort((a, b) => a.p - b.p)) {
      const { x, y } = posOf(L), isF = L === F;
      const danger = isF && L.p > 0.78 && Math.floor(core.t * 5) % 2 === 0;
      const fl = L.flick > 0 && Math.floor(L.flick * 22) % 2 === 0;
      drawLantern(x + (L.flick > 0 ? Math.round(Math.sin(L.flick * 60)) : 0), y, {
        bw: L.bw, pal: fl ? "out" : "dim", L, glow: fl ? 0.3 : isF ? 1.4 : 1, ring: isF ? (danger ? "#ff5a4e" : "#f3c45a") : null,
        clue: L.clue, textA: shows(L), sway: Math.round(Math.sin(core.t * 2.2 + L.ph) * 1.5),
      });
      if (isF) {
        // the marker: a small gold arrow over the lantern
        const ay = y - BH / 2 - 13 + Math.round(Math.sin(core.t * 6));
        g.fillStyle = danger ? "#ff5a4e" : "#f3c45a"; g.fillRect(x - 2, ay, 5, 1); g.fillRect(x - 1, ay + 1, 3, 1); g.fillRect(x, ay + 2, 1, 1);
      }
    }
    // lit lanterns: the spark from the tapped reading, the flare, the flight to the string
    for (const f of flying) {
      const hand = { x: f.hx, y: f.hy };
      if (f.t < 0) {
        drawLantern(f.x, f.y, { bw: f.L.bw, pal: "dim", L: f.L, glow: 1.4 });
        const u = 1 + f.t / SPARK, sx = hand.x + (f.x - hand.x) * u, sy = hand.y + (f.y - hand.y) * u;
        for (let k = 0; k < 4; k++) { g.fillStyle = k ? "#ffd27a" : "#fff4dc"; const b = k ? 1 : 2; g.fillRect(Math.round(sx - (f.x - hand.x) * 0.06 * k) - 1, Math.round(sy - (f.y - hand.y) * 0.06 * k) - 1, b + 1, b + 1); }
        continue;
      }
      if (f.t < FLARE) {
        const k = 1 + 0.1 * Math.sin((Math.PI * f.t) / FLARE);
        drawLantern(f.x, f.y, { bw: f.L.bw, pal: "lit", L: f.L, glow: 2.6, sx: k, sy: k });
        continue;
      }
      const u = Math.min(1, (f.t - FLARE) / FLY), e = u * u * (3 - 2 * u), to = hangAt(f.k);
      const x = f.x + (to.x - f.x) * e, y = f.y + (to.y - f.y) * e - Math.sin(Math.PI * u) * 18;
      drawLantern(x, y, { bw: f.L.bw, pal: "lit", L: f.L, glow: 2 - u, sx: 1 + (MINI / f.L.bw - 1) * e, sy: 1 + (7 / BH - 1) * e, textA: Math.max(0, 1 - u * 2.5) });
    }
    // a lit word's reading and meaning, where it lit
    for (const n of notes) {
      g.save(); g.globalAlpha = Math.max(0, Math.min(1, (1.8 - n.t) * 2.5));
      const y = Math.max(TOP + 52, Math.round(n.y - n.t * 5)), w = Math.max(core.pinyinW(n.s), Math.min(150, core.textW(n.en))) + 10;
      const x = Math.max(w / 2 + 2, Math.min(NW - w / 2 - 2, n.x));
      core.box(Math.round(x - w / 2), y - 9, Math.round(w), n.en ? 28 : 16, "#1a1436", "#5b4a8c");
      core.pinyin(n.s, x, y, "#f3c45a", C.red);
      if (n.en) core.text(core.clip(n.en, 150), x, y + 12, "#c9bfe6");
      g.restore();
    }
    if (redFlash > 0) { g.fillStyle = `rgba(255,70,60,${0.2 * redFlash})`; g.fillRect(0, TOP, NW, 70); }
    for (const r of rockets) {
      if (r.t >= 0 && r.t < r.dur) { const p = rocketAt(r); g.fillStyle = "#fff4dc"; g.fillRect(Math.round(p.x) - 1, Math.round(p.y) - 1, 2, 3); }
      if (r.flash && r.flash.t < 0.35) {
        // a faint light in the sky, and a white star for a moment
        const k = 1 - r.flash.t / 0.35, fx = Math.round(r.flash.x), fy = Math.round(r.flash.y);
        oval(fx, fy, 34, 30, r.col[0], 0.09 * k);
        if (r.flash.t < 0.12) { g.fillStyle = "#fff4dc"; g.fillRect(fx - 1, fy - 1, 3, 3); g.fillRect(fx - 4, fy, 9, 1); g.fillRect(fx, fy - 4, 1, 9); }
      }
    }
    for (const e of embers) {
      if (e.t > e.life * 0.65 && Math.random() < 0.3) continue;
      g.globalAlpha = Math.max(0, 1 - e.t / e.life);
      if (e.tail) { g.fillStyle = e.tail; g.fillRect(Math.round(e.x - e.vx * 0.05), Math.round(e.y - e.vy * 0.05), 1, 1); }
      g.fillStyle = e.c; const s = e.t < e.life * 0.5 ? 2 : 1; g.fillRect(Math.round(e.x), Math.round(e.y), s, s);
    }
    g.globalAlpha = 1;
  };

  // The bottom bar is the ink band: the marked lantern's three readings in big light pinyin, thin strokes between
  // them, and the hint at the right end. Each one answers over its whole slot (72 x 44, at least 44 CSS px).
  const SLOT = (i) => ({ x: 4 + i * 76, y: core.BAR + 6, w: i < 3 ? 72 : NW - 8 - 3 * 76, h: 44 });
  const drawUi = () => {
    core.inkBand();
    const F = core.playing ? asked() : null;
    const size = F && F.opts.every((o) => core.pinyinW(o.p, 24) <= 62) ? 24 : 12;
    if (F) btnSize = size;
    for (let i = 1; i <= 3; i++) core.inkDivider(2 + i * 76);
    for (let i = 0; i < 3; i++) {
      const b = SLOT(i), o = F?.opts[i];
      if (!o) continue;
      core.drawButton(b, o.p, { look: "ink", size, off: o.out, on: !!F.helped && o.ok });
      if (KEYS) core.text(String(i + 1), b.x + 3, b.y + 6, core.INK_DIM, "left");
      if (!o.out) core.button(b, () => choose(F, i), { id: `opt-${i}`, key: String(i + 1) });
    }
    const hb = SLOT(3);
    // dim while no lantern is asked; struck through only when the deck turns hints off
    core.drawButton(hb, "?", { look: "ink", size: 24, off: !HINTS, on: !!F?.helped, color: HINTS && !F ? core.INK_DIM : undefined });
    if (HINTS && F) core.button(hb, hint, { id: "hint", key: "h" });
    if (ending && ["won", "over", "done"].includes(core.phase)) drawEnding();
  };
  // The ending, drawn by the game: fireworks over the street for a won run, the lights going out for a lost one.
  const drawEnding = () => {
    const e = core.t - ending.at, mid = Math.round((core.TOP + core.BAR) / 2) + 24, n = core.log.length;
    if (ending.won) {
      if (e < 0.6) return;
      const a = Math.min(1, (e - 0.6) * 2), clean = core.log.filter((x) => !x[2] && !x[3]).length;
      core.veil(0.66 * a, mid - 34, mid + 38);
      g.globalAlpha = a;
      core.hz("元宵快乐", NW / 2, mid - 14, "#f3c45a", 24);
      core.text("HAPPY LANTERN FESTIVAL", NW / 2, mid + 10, C.white);
      core.text(`${n} LIT · ${clean} FIRST TRY`, NW / 2, mid + 25, "#c9bfe6");
      return;
    }
    core.veil(Math.min(0.82, e * 1.4), core.TOP, core.BAR);
    if (e < 0.4) return;
    core.text("LIGHTS OUT", NW / 2, mid - 62, C.danger, "center", 24);
    core.text(`${n} LIT`, NW / 2, mid - 38, C.white);
    if (!ending.died) return;
    core.text("THIS ONE GOT AWAY", NW / 2, mid - 12, "#c9bfe6");
    // its word, the asked character in gold, with the word's reading and meaning
    const L = ending.L, n2 = L.chars.length, en = (L.word.en || [])[0] || "";
    L.chars.forEach((c, j) => core.hz(c, NW / 2 + (j - (n2 - 1) / 2) * 32, mid + 18, j === L.target ? "#f3c45a" : C.white, 30));
    core.pinyin(L.word.p || "", NW / 2, mid + 46, "#f3c45a", C.red);
    if (en) core.text(core.clip(en, 220), NW / 2, mid + 62, "#c9bfe6");
  };
  const result = (R, spec) => {
    const lists = (spec.lists || []).map((L) => (L.title === "WHAT GOT YOU" ? { ...L, title: "WHAT GOT AWAY" } : L.title === "DONE" ? { ...L, title: "LIT" } : L));
    const tiles = spec.tiles.map(([k, v], i) => (i === 0 ? ["LIT", v] : [k, v]));
    return { ...spec, big: !R.log.length ? spec.big : R.died ? "LIGHTS OUT" : "灯", sub: R.won ? "EVERY LANTERN LIT" : R.log.length ? "THE LANTERNS DRIFTED AWAY" : spec.sub, tiles, lists };
  };

  // test hooks: the marked lantern's readings with where to tap them, and every lantern in the air
  core.hd.options = () => { const F = asked(); return F ? F.opts.map((o, i) => ({ p: o.p, ok: !!o.ok, out: !!o.out, ...core.hd.button(`opt-${i}`) })) : null; };
  core.hd.lanterns = () => lanterns.map((L) => ({ id: L.id, c: L.q.c, w: L.word.w, p: Math.round(L.p * 1000) / 1000, focus: L === focus(), asked: L === asked(), retry: !!L.q.retry, clue: L.clue?.s ?? null }));
  core.hd.state = () => ({ hearts, streak, best, lit: hung.length + flying.length, hung: hung.length, left: core.prompts.left(), rise: RISE, max: MAX_ON, enc: ENC.id ?? null, size: btnSize });
};
