// 仙鹤 xiānhè, the immortal's crane: the tones face of a stage. A crane flies over the sea of clouds below the
// Celestial Palace. Each prompt is a word, heard; each of its syllables is a cloud gate with five openings, one
// at the height each tone's contour reaches, all veiled in mist. Swipe the tone you hear anywhere on the sky (a tap
// is the neutral tone): the crane flies that contour, through the opening (right) or into the cloud (wrong: a
// mistake, and the right contour shows). A gate that reaches the crane first costs a heart and sends the word back.
GAMES.tones = function () {
  const TONE_NAME = { 1: "1ST TONE", 2: "2ND TONE", 3: "3RD TONE", 4: "4TH TONE", 5: "NEUTRAL TONE" };
  // Each tone's contour on a pitch scale (5 high to 1 low, as Chao's tone letters) over u in 0..1, and the u where
  // it crosses its gate: the 1st glides along the top, the 2nd climbs through the upper opening, the neutral darts
  // straight ahead, the 4th dives into the lower one, the 3rd dips to the bottom one and climbs out.
  const PITCH = {
    1: () => 5,
    2: (u) => 3 + 2 * u,
    3: (u) => (u < 0.4 ? 2 - Math.sin((u / 0.4) * Math.PI / 2) : 1 + 3 * (1 - Math.cos(((u - 0.4) / 0.6) * Math.PI / 2))),
    4: (u) => 5 - 4 * u,
    5: (u) => 3 + 0.3 * Math.sin(u * Math.PI * 2),
  };
  const CROSS = { 1: 0.5, 2: 0.5, 3: 0.4, 4: 0.75, 5: 0.5 };
  const LANE = { 1: 5, 2: 4, 5: 3, 4: 2, 3: 1 }; // the pitch of each tone's opening
  const MARK = { 1: "\u0304", 2: "\u0301", 3: "\u030C", 4: "\u0300" };

  // Where things go. The crane waits REST pixels from the left; while it flies the view follows once it passes AHEAD.
  // A gate starts D0 ahead of the crane and closes in as its time runs; at MARGIN the time is up.
  const REST = 64, AHEAD = 150, D0 = 190, MARGIN = 46, SPACING = 220;
  const APPROACH_V = 330, CONTOUR_V = 165, W_MAX = 120, W_NEUTRAL = 56;
  const PANEL_H = 58, GAP = 30, CAP = 22, PW = 68;

  let cur = null, hearts = 3, X = 0, gates = [], trails = [], swipes = [], buffered = null, hint = null, endAt = null, flown = 0;
  const crane = { x: REST, p: 3, ph: 0, fl: null, blink: 0 };

  const core = makeCore({
    name: "crane",
    world: "celestial",
    sages: false,
    bar: 44,
    label: "仙鹤, the crane flight: swipe the tone of each syllable you hear",
    help: "Each word is heard: swipe the tone of each syllable anywhere on the sky (flat, up, down and up, down; a tap is the neutral tone) and your crane flies it through the cloud gate. Tap the crane, the word or HEAR (<kbd>Space</kbd>) to hear it again; <kbd>1</kbd> to <kbd>5</kbd> also answer.",
    title: () => ({
      zh: "仙鹤",
      name: "THE CRANE FLIGHT",
      how: "SWIPE THE TONES YOU HEAR",
      text: "Hear each word, then swipe each syllable's tone anywhere on the sky: flat, up, down and up, down, or a tap for the neutral tone. Your crane flies it through the cloud gate.",
      foot: `${core.prompts.total} WORDS`,
    }),
    hud: () => ({ hearts, tally: `${core.log.length}/${core.prompts.total + core.prompts.retries}`, progress: core.log.length / Math.max(1, core.prompts.total + core.prompts.retries) }),
    start: () => next(),
    update: (dt) => update(dt),
    draw: () => drawScene(),
    drawUi: () => { drawBar(); drawPanel(); },
    stroke: (s) => {
      const { tone } = TONE.classify(s, 7);
      swipes.push({ s, age: 0 });
      if (tone === 5) core.burst(s[0], s[1], [core.C.white, core.C.gold], 6);
      answer(tone, s);
    },
    tap: (p) => {
      if (p.y >= core.BAR) return true;
      const c = craneBox(), pb = panelBox();
      if (core.inBox(p, c) || (pb && core.inBox(p, pb))) { replay("tap"); return true; }
      return false;
    },
    key: (k) => { if (/^[1-5]$/.test(k)) answer(Number(k), null); },
    dataset: () => ({ unit: cur && cur.doneAt == null && cur.lostAt == null ? cur.word.w : "", syl: cur ? cur.i : "", busy: crane.fl ? crane.fl.mode : "" }),
    snapshot: () => ({ unit: cur?.word.w ?? null, syl: cur?.i ?? null, hearts, left: gateNow() ? Math.round(gateNow().left * 10) / 10 : null }),
    result: (R, spec) => ({
      ...spec,
      sub: R.won ? "THE CRANE REACHED THE PALACE" : R.died ? "THE CRANE FELL FROM THE SKY" : spec.sub,
      tiles: spec.tiles.map(([k, v], i) => [["WORDS", "1ST TRY"][i] ?? k, v]),
      hero: false,
    }),
    resultBg: () => { drawBack(); drawFront(); },
  });
  const { C, NW } = core;
  const ENC = core.ENC, view = core.view;
  const PACE = Number(ENC.pace) || 1, SPEED = Number(view.speed) || 1;
  const GATE_TIME = 7 / PACE / SPEED, FLY = (0.85 + 0.2 * PACE) * SPEED; // the faster encounters fly a little faster too
  const HINTS = view.hints !== false, HINT_AFTER = ENC.id === "storm" ? 2 : 1;
  const SHOW_PY = !!ENC.pinyin, SHOW_HZ = ENC.hanzi !== false;

  // ---------------------------------------------------------------- the lanes
  // The five openings, evenly spaced between the word at the top and the bar; a taller screen spaces them out.
  const lay = () => {
    const top = core.TOP + PANEL_H + 14, bottom = core.BAR - 6;
    const sp = Math.round(Math.min(54 + core.DY * 0.15, (bottom - top - 2 * CAP - GAP) / 4));
    return { sp, mid: Math.round((top + bottom) / 2) };
  };
  let L = lay();
  const laneY = (p) => L.mid - (p - 3) * L.sp;

  // ---------------------------------------------------------------- pixel sprites, drawn in code
  // Placeholders for real art: the crane, the cloud gates, the sea of clouds. Each is painted pixel by pixel once
  // (hard edges, a light from the top left, an outline where it needs one) and kept.
  const RGB = new Map();
  const rgb = (s) => { let k = RGB.get(s); if (!k) RGB.set(s, (k = [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)])); return k; };
  const paint = (w, h, fn) => {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const m = c.getContext("2d"), d = m.createImageData(w, h), a = d.data;
    const set = (x, y, col, al = 255) => { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= w || y >= h) return; const i = (y * w + x) * 4, k = typeof col === "string" ? rgb(col) : col; a[i] = k[0]; a[i + 1] = k[1]; a[i + 2] = k[2]; a[i + 3] = al; };
    const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && a[(y * w + x) * 4 + 3] > 0;
    fn(set, on);
    m.putImageData(d, 0, 0);
    return c;
  };
  const ring = (set, on, w, h, col) => {
    const edge = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!on(x, y) && (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1))) edge.push([x, y]);
    for (const [x, y] of edge) set(x, y, col);
  };
  const rand = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  // A cloud from a mask: lit along its top left, shaded along its bottom right.
  const shadeMask = (set, w, h, IN, pal) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!IN(x, y)) continue;
      const col = !IN(x - 1, y - 2) || !IN(x, y - 2) ? pal.hi : !IN(x + 1, y + 3) || !IN(x, y + 3) ? (pal.sh2 && (!IN(x, y + 1) || !IN(x + 1, y + 1)) ? pal.sh2 : pal.sh) : pal.base;
      set(x, y, col);
    }
  };
  const puff = (w, h, circles, pal) => paint(w, h, (set, on) => {
    const m = new Uint8Array(w * h);
    for (const c of circles) for (let y = Math.max(0, Math.floor(c.y - c.r)); y <= Math.min(h - 1, c.y + c.r); y++) for (let x = Math.max(0, Math.floor(c.x - c.r)); x <= Math.min(w - 1, c.x + c.r); x++) if ((x - c.x) ** 2 + (y - c.y) ** 2 <= c.r * c.r) m[y * w + x] = 1;
    const IN = (x, y) => x >= 0 && y >= 0 && x < w && y < h && m[y * w + x] === 1;
    shadeMask(set, w, h, IN, pal);
    if (pal.ol) ring(set, on, w, h, pal.ol);
  });

  // The sea of clouds hiding the palace's floor: rows of billows, each solid below its tops, lit along the top and
  // darker deeper down where the next row covers it; the nearer rows bigger and brighter. A strip tiles sideways.
  const SEA_W = 360;
  const sea = (rows, h, seed) => paint(SEA_W, h, (set) => {
    const r = rand(seed), wrap = (x) => ((x % SEA_W) + SEA_W) % SEA_W;
    rows.forEach((row, n) => {
      // only the band this row shows: the next row is solid below its tops
      const y0 = Math.max(0, Math.floor(row.y - row.r * 1.6)), y1 = n + 1 < rows.length ? Math.min(h, Math.ceil(rows[n + 1].y + rows[n + 1].r * 0.3)) : h;
      const m = new Uint8Array(SEA_W * h), cs = [];
      for (let x = r() * row.r; x < SEA_W;) {
        const big = r() < 0.45, rr = row.r * (big ? 1 + r() * 0.5 : 0.5 + r() * 0.35);
        cs.push({ x, y: row.y + rr * 0.35 + (r() - 0.5) * 4, r: rr });
        x += rr * (big ? 1.1 : 0.9) + r() * row.r * 0.4;
      }
      for (const c of cs) for (let y = Math.max(0, Math.floor(c.y - c.r)); y <= Math.min(h - 1, c.y + c.r); y++) for (let x = Math.floor(c.x - c.r); x <= c.x + c.r; x++) if ((x - c.x) ** 2 + (y - c.y) ** 2 <= c.r * c.r) m[y * SEA_W + wrap(x)] = 1;
      for (let y = Math.max(0, Math.floor(row.y + row.r * 0.3)); y < Math.min(h, y1 + 3); y++) m.fill(1, y * SEA_W, (y + 1) * SEA_W);
      const IN = (x, y) => y >= h || (y >= 0 && m[y * SEA_W + wrap(x)] === 1), P = row.pal;
      const top = new Int16Array(SEA_W).fill(h);
      for (let x = 0; x < SEA_W; x++) for (let y = y0; y < h; y++) if (m[y * SEA_W + x]) { top[x] = y; break; }
      for (let y = y0; y < y1; y++) for (let x = 0; x < SEA_W; x++) {
        if (!m[y * SEA_W + x]) continue;
        const d = y - top[x];
        let col = d < 2 || !IN(x - 1, y - 1) || !IN(x - 2, y) ? P.hi : d < row.r * 0.55 ? P.base : d < row.r ? P.sh : P.sh2;
        if (col === P.base && (!IN(x + 2, y) || !IN(x + 1, y + 2))) col = P.sh;
        set(x, y, col);
      }
    });
  });
  const SEA_FAR = { hi: "#f6d9e6", base: "#e6c3da", sh: "#c8b3dc", sh2: "#b0a5d8" };
  const SEA_MID = { hi: "#fde6ee", base: "#f0d2e1", sh: "#cfbee3", sh2: "#b5ace0" };
  const SEA_NEAR = { hi: "#fff6f4", base: "#f9e3eb", sh: "#d6c9e9", sh2: "#bdb5e4" };
  const SEA_BACK = sea([[10, 9, SEA_FAR], [26, 11, SEA_FAR], [46, 13, SEA_MID], [72, 16, SEA_MID], [106, 19, SEA_MID]].map(([y, r, pal]) => ({ y, r, pal })), 140, 7);
  const SEA_MIDDLE = sea([[26, 22, SEA_NEAR], [76, 25, SEA_NEAR], [132, 28, SEA_NEAR]].map(([y, r, pal]) => ({ y, r, pal })), 200, 9);
  const SEA_FRONT = sea([{ y: 18, r: 16, pal: SEA_NEAR }, { y: 48, r: 20, pal: SEA_NEAR }], 200, 11);
  // a few puffs drifting in the sky
  const PAL_SKY = { base: "#fde4ea", hi: "#fff7f4", sh: "#e6c4da", sh2: "#cdb3d8" };
  const SKY = [0, 1, 2, 3, 4].map((k) => {
    const r = rand(40 + k), n = 3 + Math.floor(r() * 3), w = 30 + n * 10, cs = [];
    for (let i = 0; i < n; i++) { const mid = 1 - Math.abs(i / Math.max(1, n - 1) - 0.5) * 1.4; cs.push({ x: 9 + (i * (w - 18)) / Math.max(1, n - 1) + (r() - 0.5) * 4, y: 17 - mid * 4 + (r() - 0.5) * 3, r: 4 + mid * 6 + r() * 2 }); }
    cs.push({ x: w / 2, y: 19, r: 5 }, { x: w / 2 - 9, y: 20, r: 4 }, { x: w / 2 + 9, y: 20, r: 4 });
    return { c: puff(w, 26, cs, PAL_SKY), x: k * 97 + r() * 40, y: 0.08 + k * 0.17 + r() * 0.06, k: 0.22 + r() * 0.12 };
  });

  // A cloud gate: a lumpy pillar of cloud with a round opening at each lane, made once per lane spacing. In each
  // opening a red moon-gate ring holds the mist that hides whether it's open.
  const PAL_GATE = { base: "#fbf4f2", hi: "#ffffff", sh: "#d6cbe8", sh2: "#b8aad8", ol: "#7a6aa6" };
  const holeAt = (sp) => [5, 4, 3, 2, 1].map((p) => CAP + GAP / 2 + (5 - p) * sp);
  const pillars = {};
  const RX = 11, RY = 13;
  const pillar = (sp) => {
    if (pillars[sp]) return pillars[sp];
    const PAD = 8, H = 4 * sp + GAP + 2 * CAP + 2 * PAD, r = rand(sp * 13 + 5), cs = [], holes = holeAt(sp).map((y) => y + PAD), mx = PW / 2;
    for (let y = PAD + 12; y < H - PAD - 10; y += 8 + r() * 5) {
      cs.push({ x: mx + (r() - 0.5) * 6, y, r: 15 + r() * 4 });
      if (r() < 0.6) { const side = r() < 0.5 ? -1 : 1; cs.push({ x: mx + side * (17 + r() * 4), y: y + (r() - 0.5) * 6, r: 6 + r() * 5 }); }
    }
    const hole = (x, y) => holes.some((hy) => ((x - mx) / (RX + 3)) ** 2 + ((y - hy) / (RY + 3)) ** 2 <= 1);
    const c = paint(PW, H, (set, on) => {
      const m = new Uint8Array(PW * H);
      for (const k of cs) for (let y = Math.max(0, Math.floor(k.y - k.r)); y <= Math.min(H - 1, k.y + k.r); y++) for (let x = 0; x < PW; x++) if ((x - k.x) ** 2 + (y - k.y) ** 2 <= k.r * k.r && !hole(x, y)) m[y * PW + x] = 1;
      const IN = (x, y) => x >= 0 && y >= 0 && x < PW && y < H && m[y * PW + x] === 1;
      shadeMask(set, PW, H, IN, PAL_GATE);
      ring(set, on, PW, H, PAL_GATE.ol);
    });
    return (pillars[sp] = { c, H, PAD });
  };
  // the ring (red, or gold when lit), the mist in it (three frames), and the cloud that plugs a wrong one
  const hoop = (lit) => paint(2 * RX + 3, 2 * RY + 3, (set, on) => {
    for (let y = 0; y < 2 * RY + 3; y++) for (let x = 0; x < 2 * RX + 3; x++) {
      const e = ((x - RX - 1) / RX) ** 2 + ((y - RY - 1) / RY) ** 2;
      if (e <= 1 && e >= 0.66) set(x, y, lit ? C.gold : x + y < RX + RY ? "#e0574a" : "#b8322a");
      else if (e < 0.66 && e >= 0.55) set(x, y, lit ? C.white : C.gold);
    }
    ring(set, on, 2 * RX + 3, 2 * RY + 3, "#4a1414");
  });
  const HOOP = hoop(false), HOOP_LIT = hoop(true);
  const MIST = [0, 1, 2].map((f) => paint(2 * RX, 2 * RY, (set) => { for (let y = 0; y < 2 * RY; y++) for (let x = 0; x < 2 * RX; x++) if (((x - RX + 0.5) / (RX - 2)) ** 2 + ((y - RY + 0.5) / (RY - 2)) ** 2 <= 1 && ((x + 2 * y + f) % 4 === 0 || (x * 7 + y * 3 + f * 5) % 9 === 0)) set(x, y, "#ffffff", 150); }));
  const PLUG = puff(40, 36, [{ x: 12, y: 18, r: 10 }, { x: 20, y: 12, r: 10 }, { x: 28, y: 18, r: 10 }, { x: 20, y: 24, r: 10 }], { base: "#e9e1f1", hi: "#ffffff", sh: "#c8bce2", sh2: "#a99bd0", ol: "#6a5a98" });

  // The crane, side on, flying right: white body, black neck and tail feathers, red crown; each wing an arm with a
  // fan of feathers, black on the inner half, white at the tip. The far wing and the body, then the near wing over
  // them with its own outline. Frames: five of the wing beat (up to down) at five tilts.
  const CW = 80, CH = 64, COX = 38, COY = 34;
  const WING = [0, 1, 2, 3, 4], TILT = [-0.5, -0.25, 0, 0.25, 0.5];
  // elbow, wrist and tip of the wing in each frame, from the shoulder at (4, -3)
  const BONES = [[[-2, -13], [-9, -21], [-17, -25]], [[-3, -9], [-11, -14], [-20, -16]], [[-4, -5], [-13, -7], [-22, -7]], [[-4, 1], [-11, 5], [-19, 8]], [[-2, 6], [-7, 13], [-13, 19]]];
  const segD = (x, y, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1, u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)); return Math.hypot(x - ax - u * dx, y - ay - u * dy); };
  const ell = (x, y, cx, cy, rx, ry) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
  // A capsule: a segment with a radius, and its bounding box for a quick miss.
  const cap = (ax, ay, bx, by, r, v) => ({ ax, ay, bx, by, r, v, x0: Math.min(ax, bx) - r, x1: Math.max(ax, bx) + r, y0: Math.min(ay, by) - r, y1: Math.max(ay, by) + r });
  const inCap = (x, y, c) => x >= c.x0 && x <= c.x1 && y >= c.y0 && y <= c.y1 && segD(x, y, c.ax, c.ay, c.bx, c.by) < c.r;
  const wingOf = (f, dx = 0, dy = 0) => {
    const [E, W, T] = BONES[f].map(([x, y]) => [x + dx, y + dy]), S = [4 + dx, -3 + dy], segs = [[S, E], [E, W], [W, T]];
    const lens = segs.map(([p, q]) => Math.hypot(q[0] - p[0], q[1] - p[1])), total = lens[0] + lens[1] + lens[2];
    // a point at distance d from the shoulder, and the way its feathers point: across the arm, swept back
    const at = (d) => { for (let i = 0; i < 3; i++) { if (d <= lens[i] || i === 2) { const u = Math.min(1, d / lens[i]), [p, q] = segs[i]; return [[p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u], i]; } d -= lens[i]; } return [T, 2]; };
    const dirs = segs.map(([p, q], i) => {
      const ux = (q[0] - p[0]) / lens[i], uy = (q[1] - p[1]) / lens[i];
      let px = -uy, py = ux;
      if (px > 0 || (px === 0 && py < 0)) { px = -px; py = -py; }
      const bx = px - 0.6, by = py, n = Math.hypot(bx, by) || 1;
      return [bx / n, by / n];
    });
    // the arm (white) first, then the feathers: black on the inner half
    const parts = segs.map(([p, q]) => cap(p[0], p[1], q[0], q[1], 2.3, 1)), scale = [1, 0.9, 0.45, 0.85, 1][f];
    for (let k = 0; k < 10; k++) {
      const t = (k + 0.5) / 10, [P, i] = at(t * total), L = scale * (t < 0.2 ? 4 + t * 18 : t < 0.85 ? 8 + (k % 2) * 1.5 : 9 - (t - 0.85) * 30);
      parts.push(cap(P[0], P[1], P[0] + dirs[i][0] * L, P[1] + dirs[i][1] * L, 1.7, t < 0.5 ? 2 : 1));
    }
    return parts;
  };
  // 0 outside, 1 white, 2 the black inner feathers
  const inWing = (x, y, parts) => { for (const c of parts) if (inCap(x, y, c)) return c.v; return 0; };
  const K = "#1d1826", WH = "#fbf7f0", SH = "#cfc5df", RED = "#d8382c", BEAK = "#e3c27a", LEG = "#4f4760", OL = "#2a2238";
  const NEAR = [null, WH, K], FAR = [null, SH, "#3d3550"];
  const BODY = [cap(-13, -1, -18, 1, 0.8, K), cap(8, -2, 18, -8.5, 1.7, K)], BEAKC = cap(24, -9, 32, -7.5, 0.75, BEAK), LEGS = [cap(-12, 2.5, -29, 4.5, 0.6, LEG), cap(-12, 3.5, -27, 6.5, 0.6, LEG)];
  const paintCrane = (fNear, fFar, tilt, front) => paint(CW, CH, (set, on) => {
    const cs = Math.cos(tilt), sn = Math.sin(tilt), near = wingOf(fNear), far = wingOf(fFar, 4, -2);
    // each pixel's centre, turned back into the crane's own frame
    const each = (fn) => { for (let py = 0; py < CH; py++) for (let px = 0; px < CW; px++) { const dx = px + 0.5 - COX, dy = py + 0.5 - COY, col = fn(dx * cs + dy * sn, -dx * sn + dy * cs); if (col) set(px, py, col); } };
    if (front) each((x, y) => NEAR[inWing(x, y, near)]);
    else each((x, y) => {
      let col = FAR[inWing(x, y, far)];
      if (x > -20 && x < 26 && y > -14 && y < 7) {
        if (ell(x, y, -11, -1, 5, 3)) col = WH;
        if (ell(x, y, -13, -2, 4.5, 2.3) || inCap(x, y, BODY[0])) col = K;
        if (ell(x, y, 0, 0, 11.5, 5.2)) col = y > 2.6 ? SH : WH;
        if (inCap(x, y, BODY[1]) || ell(x, y, 21, -9.2, 3.4, 2.5)) col = K;
        if (ell(x, y, 19.6, -8.2, 1.4, 1.2)) col = WH;
        if (ell(x, y, 21.3, -11, 2.3, 1.2)) col = RED;
      }
      return col;
    });
    ring(set, on, CW, CH, OL);
    // the legs and the beak go on after the outline, thin
    if (!front) each((x, y) => (inCap(x, y, BEAKC) ? BEAK : x < -13 && (inCap(x, y, LEGS[0]) || inCap(x, y, LEGS[1])) ? LEG : null));
  });
  // Painted when first needed: the level frames now, the others a couple per animation frame (warm).
  const FR = TILT.map(() => WING.map(() => null));
  const both = (fNear, fFar, tilt) => { const c = paintCrane(fNear, fFar, tilt, false); c.getContext("2d").drawImage(paintCrane(fNear, fFar, tilt, true), 0, 0); return c; };
  const frame = (ti, wi) => FR[ti][wi] ?? (FR[ti][wi] = both(WING[wi], WING[wi], TILT[ti]));
  let HURT = null;
  const hurtFrame = () => HURT ?? (HURT = both(0, 4, -0.3));
  for (let wi = 0; wi < WING.length; wi++) frame(2, wi);
  const warm = () => { let n = 0; for (let ti = 0; ti < TILT.length && n < 2; ti++) for (let wi = 0; wi < WING.length && n < 2; wi++) if (!FR[ti][wi]) { frame(ti, wi); n++; } if (n < 2 && !HURT) hurtFrame(); };

  // ---------------------------------------------------------------- words and gates
  const gateNow = () => (cur && cur.doneAt == null && cur.lostAt == null ? gates.find((g) => g.word === cur && g.i === cur.i) ?? null : null);
  const wantOf = (word, i) => { const w = core.tonesOf(word, i).filter((t) => PITCH[t]); return w.length ? w : [1, 2, 3, 4, 5]; };
  const hear = (c) => { c.heardAt = Infinity; core.say(c.word).then((d) => { if (c.heardAt === Infinity) c.heardAt = performance.now() + d * 1000; }); };
  let replays = 0;
  const replay = (why) => { if (!cur) return; replays++; core.trace("replay", { unit: cur.word.w, why }); core.say(cur.word); };
  const next = () => {
    hint = null; buffered = null;
    const q = core.prompts.next();
    if (!q) {
      cur = null; endAt = core.t;
      const clean = core.log.filter((e) => !e[2] && !e[3]).length;
      core.end({ won: true, lines: [`${core.log.length} WORDS · ${clean} CLEAN`] });
      return;
    }
    const word = core.wordOf(q), n = Math.max(1, (word.syl || []).length);
    cur = { q, word, n, i: 0, wrong: 0, since: core.playTime, heardAt: Infinity, doneAt: null, lostAt: null, flashAt: [] };
    const x0 = Math.max(crane.x + 270, ...gates.map((g) => g.x + SPACING));
    for (let i = 0; i < n; i++) gates.push({ x: x0 + i * SPACING, word: cur, i, want: wantOf(word, i), state: "wait", started: false, left: 0, total: 1, d0: D0, wrong: 0, shut: {}, flash: 0, fade: 0, tick: 99 });
    core.trace("spawn", { unit: word.w, syl: n, want: gates.filter((g) => g.word === cur).map((g) => g.want.join("/")).join(" "), retry: !!q.retry, review: !!q.r });
    core.chip.spawn(true);
    hear(cur);
  };

  // ---------------------------------------------------------------- the flight
  // A flight: from where the crane is, a quick approach to the contour's first pitch, then the contour itself,
  // placed so it crosses the gate where the tone's opening is.
  const flight = (tone, g) => {
    const u = CROSS[tone], P = PITCH[tone], x0 = crane.x, p0 = crane.p;
    const W = Math.max(36, Math.min(tone === 5 ? W_NEUTRAL : W_MAX, (g.x - x0 - 12) / u));
    const xs = g.x - u * W, Ta = Math.max(0.14, (xs - x0) / (APPROACH_V * FLY)), Tc = W / (CONTOUR_V * FLY);
    const f = { mode: "go", tone, g, u, P, x0, p0, xs, ps: P(0), W, Ta, Tc, t: 0, ok: g.want.includes(tone), crossed: false, trail: { pts: [], age: 0, done: false, bad: false } };
    // a wrong one meets the cloud as it reaches the opening
    const xHit = g.x - 16;
    f.tCross = f.ok ? Ta + u * Tc : xHit <= xs ? Ta * Math.max(0, (xHit - x0) / Math.max(1, xs - x0)) : Ta + (Tc * (xHit - xs)) / W;
    return f;
  };
  const posAt = (f, t) => {
    if (t < f.Ta) { const v = t / f.Ta, s = v * v * (3 - 2 * v); return [f.x0 + (f.xs - f.x0) * v, f.p0 + (f.ps - f.p0) * s]; }
    const u = Math.min(1, (t - f.Ta) / f.Tc);
    return [f.xs + f.W * u, f.P(u)];
  };
  const launch = (tone, g) => {
    const f = flight(tone, g);
    core.trace("tone", { got: tone, want: g.want, unit: cur.word.w, syl: g.i });
    crane.fl = f; trails.push(f.trail);
    core.chip.launch();
  };
  const answer = (tone, s) => {
    const g = gateNow();
    if (!g || core.phase !== "play") return;
    if (!tone) { core.trace("tone", { got: 0, want: g.want, unit: cur.word.w, syl: g.i, pts: s ? core.thin(s) : null }); core.toast("DRAW IT AGAIN", { color: C.gold, y: toastY() }); return; }
    const f = crane.fl;
    if (f) {
      // A swipe while the crane is still flying to a gate it will pass is kept for the next one.
      if (f.mode === "go" && f.ok && !buffered && (f.crossed || g.i + 1 < cur.n)) buffered = { tone };
      else if (f.mode === "settle" && !buffered) buffered = { tone };
      return;
    }
    launch(tone, g);
  };
  const markSyl = (s, tone) => {
    const b = core.stripTone(s), lo = b.toLowerCase();
    if (!MARK[tone]) return b;
    let i = lo.search(/[ae]/);
    if (i < 0) i = lo.indexOf("ou");
    if (i < 0) for (let k = lo.length - 1; k >= 0; k--) if ("iouü".includes(lo[k])) { i = k; break; }
    return i < 0 ? b : (b.slice(0, i + 1) + MARK[tone] + b.slice(i + 1)).normalize("NFC");
  };
  const toastY = () => core.TOP + PANEL_H + 10;
  const pass = (f) => {
    const g = f.g, sx = g.x - X, sy = laneY(LANE[f.tone]), w = cur.word, i = g.i;
    g.state = "passed"; g.passP = LANE[f.tone]; g.flash = 0.6;
    core.burst(sx, sy, [C.gold, C.white, "#ffd0e0"], 26);
    core.chip.blip(i * 2 + f.tone); core.buzz(12);
    cur.flashAt[i] = core.playTime; cur.i++; hint = null;
    const said = w.say?.[i], wrote = w.tones?.[i], syl = (w.syl || [])[i];
    if (syl && said != null && wrote != null && said !== wrote) core.toast(`SAID ${markSyl(syl, said)} · WRITTEN ${syl}`, { color: C.gold, y: toastY(), time: 2 });
    if (cur.i >= cur.n) wordDone();
  };
  const wordDone = () => {
    const e = core.record(cur.q, { since: cur.since, wrong: cur.wrong });
    if (cur.wrong) core.prompts.again(cur.q);
    core.trace("seal", { unit: e[0], ms: e[1], wrong: e[2], kind: e[4] });
    core.chip.seal();
    cur.doneAt = core.playTime; buffered = null; hint = null; flown++;
  };
  const bump = (f) => {
    const g = f.g, sx = crane.x - X, sy = laneY(crane.p);
    cur.wrong++; g.wrong++;
    f.mode = "back"; f.t = 0; f.hx = crane.x; f.hp = crane.p; f.trail.bad = true; f.trail.done = true;
    core.shake(5); core.chip.wrong(); core.buzz([30, 30, 30]);
    core.burst(sx + 24, sy - 6, [C.white, "#1d1826", C.danger], 16);
    core.toast(`THAT'S THE ${TONE_NAME[f.tone]}`, { y: toastY() });
    core.trace("wrong", { unit: cur.word.w, syl: g.i, got: f.tone, want: g.want });
    crane.blink = 0.6; buffered = null;
    if (HINTS && g.wrong >= HINT_AFTER && !hint) { hint = { g, tone: g.want[0], t: 0 }; core.trace("hint", { unit: cur.word.w, syl: g.i, tone: g.want[0] }); }
  };
  // Time is up: the gate's openings close and the crane flies into it.
  const timeUp = (g) => {
    for (const p of [1, 2, 3, 4, 5]) if (g.shut[p] == null) g.shut[p] = 0;
    g.state = "shut"; buffered = null;
    core.trace("attack", { unit: cur.word.w, syl: g.i });
    crane.fl = { mode: "crash", t: 0, x0: crane.x, p0: crane.p, g, trail: null };
  };
  const crash = (f) => {
    const sx = crane.x - X, sy = laneY(crane.p);
    hearts--; core.chip.hurt(); core.shake(7); core.buzz([60, 40, 60]);
    core.burst(sx + 24, sy, [C.white, "#1d1826", C.danger], 26);
    core.trace("hurt", { unit: cur.word.w, hearts });
    core.prompts.again(cur.q);
    for (const g of gates) if (g.word === cur) g.state = "gone";
    hint = null; crane.blink = 0.9;
    f.mode = "back"; f.t = 0; f.hx = crane.x; f.hp = crane.p; f.x0 = crane.x - 40;
    if (hearts <= 0) { endAt = core.t; core.end({ won: false, died: cur.word.w }); return; }
    cur.lostAt = core.playTime;
    core.toast("TOO LATE: THE WORD COMES BACK", { y: toastY() });
  };
  const step = (f, dt) => {
    f.t += dt;
    if (f.mode === "go") {
      const [x, p] = posAt(f, Math.min(f.t, f.Ta + f.Tc));
      crane.x = x; crane.p = p;
      if (f.t >= f.Ta) f.trail.pts.push([x, p]);
      if (!f.ok && !f.plugged && f.t >= f.tCross - 0.15) { f.plugged = true; f.g.shut[LANE[f.tone]] = 0; }
      if (!f.crossed && f.t >= f.tCross) { f.crossed = true; if (f.ok) pass(f); else return bump(f); }
      if (f.ok && f.t >= f.Ta + f.Tc) {
        f.trail.done = true;
        if (buffered && gateNow()) { const b = buffered; buffered = null; crane.fl = null; return launch(b.tone, gateNow()); }
        f.mode = "settle"; f.t = 0; f.sp = crane.p;
      }
    } else if (f.mode === "settle") {
      const v = Math.min(1, f.t / 0.45);
      crane.x += 70 * dt; crane.p = f.sp + (3 - f.sp) * v * v * (3 - 2 * v);
      if (buffered && gateNow()) { const b = buffered; buffered = null; crane.fl = null; return launch(b.tone, gateNow()); }
      if (v >= 1) crane.fl = null;
    } else if (f.mode === "back") {
      const v = Math.min(1, f.t / 0.6), e = 1 - (1 - v) ** 3;
      crane.x = f.hx + (f.x0 - f.hx) * e; crane.p = f.hp + (3 - f.hp) * e + 0.35 * Math.sin(v * Math.PI);
      if (v >= 1) { crane.fl = null; if (cur && cur.lostAt == null && core.phase === "play") hear(cur); }
    } else if (f.mode === "crash") {
      const v = Math.min(1, f.t / 0.3), xHit = f.g.x - 16;
      crane.x = f.x0 + (xHit - f.x0) * v * v;
      if (v >= 1) crash(f);
    }
  };
  const idle = (dt) => {
    crane.p += (3 - crane.p) * Math.min(1, dt * 4);
    const g = gateNow();
    if (!g) { crane.x += 45 * dt; return; }
    const d = g.x - crane.x;
    if (!g.started) {
      if (d > D0) { crane.x += Math.min(220, 60 + (d - D0) * 2) * dt; return; }
      g.started = true; g.d0 = Math.max(d, MARGIN + 30); g.left = g.total = GATE_TIME;
    }
    if (performance.now() >= cur.heardAt) g.left -= dt;
    const sec = Math.ceil(g.left);
    if (sec < g.tick && sec <= 3 && g.left > 0) core.chip.tick(1 - g.left / 3);
    g.tick = sec;
    crane.x = g.x - (MARGIN + (g.d0 - MARGIN) * Math.max(0, g.left) / g.total);
    if (g.left <= 0) timeUp(g);
  };
  const update = (dt) => {
    L = lay();
    crane.ph += dt * (crane.fl ? (crane.fl.mode === "go" ? 16 : 9) : 5);
    crane.blink = Math.max(0, crane.blink - dt);
    for (const s of swipes) s.age += dt;
    swipes = swipes.filter((s) => s.age < 0.45);
    for (const tr of trails) if (tr.done) tr.age += dt;
    trails = trails.filter((tr) => tr.age < 1.4);
    for (const g of gates) { g.flash = Math.max(0, g.flash - dt); for (const k in g.shut) g.shut[k] += dt; if (g.state === "gone") g.fade += dt; }
    if (hint) hint.t += dt;
    if (crane.fl) step(crane.fl, dt); else idle(dt);
    // the view: rigid while the crane dashes ahead, easing back to it otherwise
    const fm = crane.fl?.mode;
    if (fm === "go" || fm === "crash") { if (crane.x - X > AHEAD) X = crane.x - AHEAD; }
    else X += (crane.x - REST - X) * Math.min(1, dt * (fm === "back" ? 3.5 : 2.4));
    gates = gates.filter((g) => g.x - X > -PW && !(g.state === "gone" && g.fade > 0.5));
    // the next word once this one has shown its marks (its gates come in while the crane settles)
    if (cur && core.phase === "play" && ((cur.doneAt != null && (!crane.fl || fm === "settle") && core.playTime - cur.doneAt > 0.45) || (cur.lostAt != null && !crane.fl && core.playTime - cur.lostAt > 0.4))) next();
  };

  // ---------------------------------------------------------------- drawing
  const craneAt = () => {
    let x = crane.x - X, y = laneY(crane.p) + (crane.fl ? 0 : Math.round(Math.sin(core.t * 2.2) * 1.5));
    if (endAt != null) {
      const k = core.t - endAt;
      if (hearts > 0) { x += 140 * k * k; y -= 30 * k * k; } else y += 160 * k * k;
    }
    return { x: Math.round(x), y: Math.round(y) };
  };
  const craneBox = () => { const c = craneAt(); return { x: c.x - 30, y: c.y - 24, w: 66, h: 40 }; };
  const drawCrane = () => {
    const { x, y } = craneAt(), f = crane.fl;
    if (crane.blink > 0 && Math.floor(crane.blink * 14) % 2) return;
    let fr;
    if (f?.mode === "back" || (endAt != null && hearts <= 0)) fr = hurtFrame();
    else {
      // the wing beat, and the tilt of the path it flies
      let tilt = 0;
      if (f?.mode === "go") { const [x1, p1] = posAt(f, Math.min(f.t + 0.05, f.Ta + f.Tc)), [x2, p2] = posAt(f, Math.min(f.t, f.Ta + f.Tc)); tilt = Math.atan2(-(p1 - p2) * L.sp, Math.max(1, x1 - x2)); if (f.t < f.Ta) tilt = Math.max(-0.25, Math.min(0.25, tilt)); }
      else if (f?.mode === "settle") tilt = (crane.p - 3) * 0.15;
      const ti = Math.max(0, Math.min(4, Math.round(tilt / 0.25) + 2));
      const s = Math.sin(crane.ph), wi = f ? (s > 0.6 ? 0 : s > 0.1 ? 1 : s > -0.4 ? 2 : s > -0.8 ? 3 : 4) : (s > 0.85 ? 1 : s < -0.85 ? 3 : 2);
      fr = frame(ti, wi);
    }
    core.g.drawImage(fr, x - COX, y - COY);
  };
  // the world's picture, the sky's puffs and the sea of clouds behind the gates
  const drawBack = () => {
    const g = core.g, top = core.DY + 186;
    core.drawBg();
    for (const s of SKY) {
      const span = NW + s.c.width + 40, x = ((((s.x - X * s.k) % span) + span) % span) - s.c.width - 20;
      g.drawImage(s.c, Math.round(x), Math.round(core.TOP + 50 + s.y * (top - core.TOP - 80)));
    }
    for (const [pic, y, k] of [[SEA_BACK, top, 0.14], [SEA_MIDDLE, top + 112, 0.32]]) {
      const sx = -((((X * k) % SEA_W) + SEA_W) % SEA_W);
      for (let x = sx; x < NW; x += SEA_W) g.drawImage(pic, Math.round(x), y);
    }
  };
  const drawFront = () => {
    const g = core.g, top = laneY(1) + GAP / 2 + 9;
    const sx = -((((X * 0.7) % SEA_W) + SEA_W) % SEA_W);
    for (let x = sx; x < NW; x += SEA_W) g.drawImage(SEA_FRONT, Math.round(x), Math.round(top));
  };
  const TONE_AT = { 5: 1, 4: 2, 3: 5, 2: 4, 1: 3 }; // the tone whose opening is at each pitch
  const toneGlyph = (tone, cx, cy, color) => {
    const pts = tone === 5 ? [[cx, cy]] : TONE.shape(tone).map(([u, v]) => [cx - 6 + u * 12, cy - 5 + v * 10]);
    core.dotLine(pts, "#4a1414", 4);
    core.dotLine(pts, color, 2);
  };
  const drawGate = (g) => {
    const P = pillar(L.sp), x = Math.round(g.x - X), y0 = Math.round(laneY(5) - GAP / 2 - CAP), cg = core.g;
    if (x < -PW || x > NW + PW) return;
    const fade = g.state === "gone" ? Math.max(0, 1 - g.fade / 0.5) : 1, now = g === gateNow();
    cg.save();
    cg.globalAlpha = fade;
    cg.drawImage(P.c, x - PW / 2, y0 - P.PAD);
    for (const p of [5, 4, 3, 2, 1]) {
      // the ring, then the mist or the cloud that shut it, and on the easier encounters the shape of its tone
      const ly = Math.round(laneY(p)), passed = g.state === "passed" && g.passP === p;
      const lit = (passed && g.flash > 0) || (!!hint && hint.g === g && LANE[hint.tone] === p && Math.sin(core.t * 8) > -0.3);
      cg.drawImage(lit ? HOOP_LIT : HOOP, x - RX - 1, ly - RY - 1);
      if (g.shut[p] != null) { cg.globalAlpha = fade * Math.min(1, 0.3 + g.shut[p] / 0.15); cg.drawImage(PLUG, x - 20, ly - 18); cg.globalAlpha = fade; continue; }
      if (!passed) cg.drawImage(MIST[Math.floor(core.t * 3 + p) % 3], x - RX, ly - RY);
      if (SHOW_PY) toneGlyph(TONE_AT[p], x, ly, now ? C.gold : "#d8b45a");
    }
    cg.restore();
  };
  const drawHint = () => {
    const g = gateNow();
    if (!hint || hint.g !== g || crane.fl) return;
    const f = flight(hint.tone, g), a = 0.55 + 0.3 * Math.sin(hint.t * 6), pts = [];
    for (let k = 0; k <= 30; k++) { const [x, p] = posAt(f, f.Ta + (k / 30) * f.Tc); pts.push([x - X, laneY(p)]); }
    for (let k = 1; k < 8; k++) { const [x, p] = posAt(f, (k / 8) * f.Ta); core.dotLine([[x - X, laneY(p)]], `rgba(255,90,78,${a * 0.6})`, 2); }
    core.dotLine(pts, `rgba(255,90,78,${a})`, 3);
  };
  const drawTrails = () => {
    for (const tr of trails) {
      if (tr.pts.length < 2) continue;
      const a = Math.max(0, 1 - tr.age / 1.4), pts = tr.pts.map(([x, p]) => [x - X, laneY(p)]);
      core.g.globalAlpha = a;
      core.dotLine(pts, tr.bad ? C.danger : C.gold, 3);
      core.dotLine(pts, tr.bad ? "#ffb0a8" : C.white, 1);
      core.g.globalAlpha = 1;
    }
  };
  // the swipe, a white streak with a gold rim, fading once it's lifted
  const drawSwipes = () => {
    for (const s of swipes) { core.g.globalAlpha = Math.max(0, 1 - s.age / 0.45); core.inkPaths([core.inkOfStroke(s.s, { age: s.age })], "#ffffff", "#f3c45a", 3); }
    core.g.globalAlpha = 1;
    if (core.pen) core.inkPaths([core.inkOfStroke(core.pen, { live: true })], "#ffffff", "#f3c45a", 3);
  };
  const drawScene = () => {
    warm();
    drawBack();
    for (const g of gates) drawGate(g);
    drawHint();
    drawTrails();
    drawCrane();
    drawFront();
    drawSwipes();
  };

  // ---------------------------------------------------------------- the word and the bar
  const panelBox = () => (cur ? cur.box ?? null : null);
  const drawPanel = () => {
    const c = cur;
    if (!c || core.phase === "title") return;
    const syl = c.word.syl?.length ? c.word.syl : [c.word.p || "?"], chars = Array.from(c.word.w);
    const done = (i) => i < c.i || c.doneAt != null;
    const label = (i) => (done(i) ? syl[i] : SHOW_PY ? core.stripTone(syl[i]) : "?");
    const cw = syl.map((s, i) => Math.max(SHOW_HZ ? 30 : 26, core.pinyinW(label(i)) + 10));
    const total = cw.reduce((a, b) => a + b, 0), h = SHOW_HZ ? PANEL_H : 34;
    const w = Math.max(120, total + 20), x = Math.round(NW / 2 - w / 2), y = core.TOP + 5;
    c.box = { x, y, w, h };
    core.box(x, y, w, h, C.card, c.doneAt != null ? C.ok : C.gold);
    let cx = Math.round(NW / 2 - total / 2);
    const hy = y + 18, py = SHOW_HZ ? y + 43 : y + 18, apart = chars.length !== syl.length;
    syl.forEach((s, i) => {
      const mid = cx + cw[i] / 2, on = i === c.i && c.doneAt == null && c.lostAt == null;
      if (on) core.box(cx + 2, y + 3, cw[i] - 4, h - 7, C.cardOn, C.panelEdge);
      const flash = c.flashAt[i] != null && core.playTime - c.flashAt[i] < 0.5;
      if (SHOW_HZ && !apart) core.hz(chars[i], mid, hy, done(i) || on ? C.white : C.soft, 22);
      if (done(i)) core.pinyin(syl[i], mid, py, flash ? C.gold : C.white, C.red);
      else if (SHOW_PY) core.pinyin(label(i), mid, py, on ? C.white : C.dim, C.red);
      else core.text("?", mid, py, on ? C.gold : C.dim);
      if (on) { core.g.fillStyle = C.gold; core.g.fillRect(Math.round(mid - 6), py + 8, 12, 1); }
      cx += cw[i];
    });
    if (SHOW_HZ && apart) chars.forEach((ch, j) => core.hz(ch, NW / 2 + (j - (chars.length - 1) / 2) * 25, hy, C.white, 22));
    // the gate's time
    const g = gateNow();
    if (g && g.started) {
      const fr = Math.max(0, Math.min(1, g.left / g.total));
      core.g.fillStyle = C.well; core.g.fillRect(x, y + h, w, 2);
      core.g.fillStyle = fr < 0.3 ? C.danger : fr < 0.6 ? C.gold : C.ok; core.g.fillRect(x, y + h, Math.round(w * fr), 2);
    }
  };
  // The bar is the ink band: a light speaker at its left end (gold while the word plays) that hears it again, and
  // the word's meaning in the middle, big when it fits.
  const SPEAKER = ["....X....", "...XX..X.", "XXXXX...X", "XXXXX.X.X", "XXXXX.X.X", "XXXXX...X", "...XX..X.", "....X...."];
  const drawBar = () => {
    const { BAR, NH } = core, g = core.g, mid = BAR + Math.round((NH - BAR) / 2) + 3, HW = Math.max(52, core.minHit);
    core.inkBand();
    g.fillStyle = performance.now() < core.quietAt ? C.gold : core.INK_LIGHT;
    SPEAKER.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] === "X") g.fillRect(HW / 2 - 9 + i * 2, mid - 8 + j * 2, 2, 2); });
    core.button({ x: 0, y: BAR, w: HW, h: NH - BAR }, () => replay("button"), { id: "hear", key: " " });
    core.inkDivider(HW + 2);
    const en = cur && ENC.id !== "storm" ? String((cur.word.en || [])[0] || "") : "", room = NW - HW - 14, cx = HW + 2 + (NW - HW - 2) / 2;
    if (!en) return;
    if (core.textW(en, 24) <= room) core.text(en, cx, mid, core.INK_LIGHT, "center", 24);
    else core.text(core.clip(en, room), cx, mid, core.INK_LIGHT, "center", 12);
  };

  // ---------------------------------------------------------------- test hooks
  core.hd.tones = () => gateNow()?.want ?? [];
  core.hd.crane = () => { const g = gateNow(), c = craneAt(); return { word: cur?.word.w ?? null, syl: cur?.i ?? null, n: cur?.n ?? null, mode: crane.fl?.mode ?? null, left: g ? g.left : null, started: !!g?.started, dist: g ? g.x - crane.x : null, x: c.x * 2, y: c.y * 2, hearts, flown, replays, buffered: !!buffered, say: cur?.word.say ?? null, tones: cur?.word.tones ?? null, en: cur?.word.en?.[0] ?? null }; };
};
