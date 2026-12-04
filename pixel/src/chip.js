// The game's sound effects, in the voices of Chinese instruments and all synthesized: a plucked zither (guzheng)
// on the pentatonic scale, a wooden fish (木鱼), temple bells, a drum (堂鼓) and a gong, with a little hall
// reverb. No music. It shares the AudioContext (and the on/off switch) of the main sound module, whose voice clips
// still play the words. Inlined into the card at build time.
const makeChip = (sfx) => {
  let ac = null, out = null, wet = null;
  const ctx = () => {
    if (!sfx.on) return null;
    const a = sfx.unlock();
    if (!a) return null;
    if (ac !== a) {
      ac = a; out = a.createGain(); out.gain.value = 0.7; out.connect(a.destination);
      // a small hall: a decaying noise tail as the impulse response, mixed in low
      const n = Math.floor(a.sampleRate * 1.6), ir = a.createBuffer(2, n, a.sampleRate);
      for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2); }
      const conv = a.createConvolver(); conv.buffer = ir; wet = a.createGain(); wet.gain.value = 0.22; wet.connect(conv).connect(out);
    }
    return a;
  };
  const NOTE = (n) => 440 * 2 ** ((n - 69) / 12);
  const at = (a, delay) => a.currentTime + delay;
  // every voice goes to the dry mix and a little to the hall
  const send = (node, room = 1) => { node.connect(out); if (room) { const s = ac.createGain(); s.gain.value = room; node.connect(s).connect(wet); } };
  const env = (a, t, vol, attack, decay) => { const g = a.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay); return g; };

  // A plucked string (Karplus-Strong), rendered once per pitch and length and kept.
  const strings = new Map();
  const string = (a, f, len) => {
    const key = `${Math.round(f)}:${len}`;
    if (strings.has(key)) return strings.get(key);
    const sr = a.sampleRate, n = Math.floor(sr * len), b = a.createBuffer(1, n, sr), d = b.getChannelData(0);
    const P = Math.max(2, Math.round(sr / f)), damp = Math.pow(0.002, 1 / (f * len));
    let last = 0;
    for (let i = 0; i < P; i++) { last = last * 0.55 + (Math.random() * 2 - 1) * 0.45; d[i] = last; } // a soft, fingered attack
    for (let i = P; i < n; i++) d[i] = damp * 0.5 * (d[i - P] + d[i - P - 1 < 0 ? 0 : i - P - 1]);
    const fade = Math.min(n, Math.floor(sr * 0.03)); for (let i = 0; i < fade; i++) d[n - 1 - i] *= i / fade;
    strings.set(key, b); return b;
  };
  const pluck = (n, vol, delay = 0, len = 1.4, bend = 0) => {
    const a = ctx(); if (!a) return;
    const s = a.createBufferSource(), g = a.createGain(), t = at(a, delay);
    s.buffer = string(a, NOTE(n), len);
    // a guzheng player presses the string after the pluck: the note leans up a little
    if (bend) { s.playbackRate.setValueAtTime(1, t + 0.08); s.playbackRate.linearRampToValueAtTime(2 ** (bend / 12), t + 0.3); }
    g.gain.value = vol; s.connect(g); send(g, 0.9); s.start(t);
  };
  // The wooden fish: a hollow knock, a woody body and a click.
  const knock = (f, vol, delay = 0, dur = 0.16) => {
    const a = ctx(); if (!a) return;
    const t = at(a, delay), o = a.createOscillator(), g = env(a, t, vol, 0.002, dur);
    o.type = "sine"; o.frequency.setValueAtTime(f * 1.25, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.02);
    o.connect(g); send(g, 0.5); o.start(t); o.stop(t + dur + 0.05);
    noise(0.015, vol * 0.5, delay, f * 3, 2);
  };
  // Filtered noise: a click, a swish of the brush, the wash of a gong.
  const noise = (dur, vol, delay = 0, freq = 1200, q = 0.8, sweep = 0) => {
    const a = ctx(); if (!a) return;
    const n = Math.floor(a.sampleRate * (dur + 0.05)), b = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const s = a.createBufferSource(), f = a.createBiquadFilter(), t = at(a, delay), g = env(a, t, vol, Math.min(0.03, dur / 4), dur);
    s.buffer = b; f.type = "bandpass"; f.Q.value = q; f.frequency.setValueAtTime(freq, t);
    if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + dur);
    s.connect(f).connect(g); send(g, 0.6); s.start(t);
  };
  // Struck metal: inharmonic partials, the high ones dying first.
  const metal = (f, partials, vol, decay, delay = 0, attack = 0.004) => {
    const a = ctx(); if (!a) return;
    const t = at(a, delay);
    for (const [ratio, amp, life] of partials) {
      const o = a.createOscillator(), g = env(a, t, vol * amp, attack, decay * life);
      o.type = "sine"; o.frequency.value = f * ratio; o.connect(g); send(g, 1); o.start(t); o.stop(t + attack + decay * life + 0.05);
    }
  };
  const BELL = [[1, 1, 1], [2.0, 0.35, 0.6], [2.76, 0.5, 0.45], [5.4, 0.22, 0.25], [8.93, 0.12, 0.15]];
  const bell = (n, vol, delay = 0, decay = 2.2) => metal(NOTE(n), BELL, vol, decay, delay);
  const GONG = [[1, 1, 1], [1.47, 0.6, 0.8], [2.09, 0.45, 0.6], [2.56, 0.3, 0.5], [3.21, 0.22, 0.35], [4.1, 0.14, 0.25]];
  const gong = (f, vol, delay = 0, decay = 3.2) => { metal(f, GONG, vol, decay, delay, 0.03); noise(decay * 0.6, vol * 0.25, delay, 900, 0.6, 300); };
  // The drum: a skin that drops in pitch, and the thump of the beater.
  const drum = (vol, delay = 0, f = 120) => {
    const a = ctx(); if (!a) return;
    const t = at(a, delay), o = a.createOscillator(), g = env(a, t, vol, 0.003, 0.45);
    o.type = "sine"; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.42, t + 0.3);
    o.connect(g); send(g, 0.7); o.start(t); o.stop(t + 0.55);
    noise(0.05, vol * 0.4, delay, 180, 0.7);
  };
  // A minor pentatonic (A C D E G), the scale the zither climbs.
  const PENTA = [0, 3, 5, 7, 10];
  const step = (k, base = 69) => base + PENTA[((k % 5) + 5) % 5] + 12 * Math.floor(k / 5);
  const phrase = (ks, gap, vol, base, len) => ks.forEach((k, i) => k != null && pluck(step(k, base), vol, i * gap, len));

  return {
    // a stroke that fits: the zither climbs the scale, one note per stroke
    blip: (k) => pluck(step(k), 0.42, 0, 1.3),
    // a wrong stroke: a dull knock on the wooden fish
    wrong: () => { knock(190, 0.5, 0, 0.12); noise(0.06, 0.12, 0.01, 400, 1); },
    // a talisman flying: the brush's swish
    launch: () => noise(0.2, 0.5, 0, 700, 1.2, 3200),
    // a demon sealed: a temple bell over a knock
    seal: () => { knock(560, 0.32); bell(81, 0.16, 0.03, 1.8); },
    spawn: (fly) => (fly ? phrase([10, 12], 0.06, 0.16, 69, 0.8) : knock(330, 0.18)),
    land: () => drum(0.55),
    // the timer running out: the wooden fish, higher as it gets urgent
    tick: (urgency) => knock(620 + 520 * urgency, 0.16, 0, 0.06),
    hurt: () => { drum(0.7, 0, 95); gong(140, 0.12, 0.02, 1.2); noise(0.18, 0.18, 0, 2400, 0.7, 600); },
    thunder: () => { [0, 0.09, 0.17, 0.24].forEach((d, i) => drum(0.45 + i * 0.1, d, 105)); gong(82, 0.32, 0.3, 4); },
    done: () => phrase([5, 7, 9], 0.07, 0.32, 69, 1.1),
    // the qi meter full: a glissando across the strings
    full: () => phrase([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 0.028, 0.24, 69, 1.2),
    hint: () => { bell(88, 0.07, 0, 1.4); bell(93, 0.06, 0.12, 1.4); },
    coin: () => { bell(100, 0.09, 0, 0.45); bell(107, 0.07, 0.09, 0.5); },
    start: () => { gong(165, 0.12, 0, 2.2); pluck(step(0), 0.3, 0.18, 1.4, 1); },
    win: () => { phrase([5, 7, 8, 10, null, 8, 10], 0.13, 0.36, 69, 1.4); bell(93, 0.14, 0.95, 2.6); gong(110, 0.1, 0.95, 3); },
    fall: () => { phrase([4, 3, 1, 0], 0.22, 0.32, 57, 1.6); gong(73, 0.24, 0.9, 4); },
  };
};
