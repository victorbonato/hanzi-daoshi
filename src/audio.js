// Sound: everything is synthesized, so the game works with no audio files; the voice clips (words and
// syllables) come from a sprite asset when the type has one. Inlined into the card at build time.
const makeAudio = (assetUrl, hasAsset) => {
  let on = true, ac = null, master = null, voice = null, clips = null, ambient = null;
  // iOS mutes the Web Audio with the ringer switch unless the page counts as playing media (the world music used to
  // make it count). Ask for a playback session (Safari's Audio Session API), and on iOS also loop a silent clip in an
  // audio element, started from a tap and paused while the page is hidden.
  const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  let keep = null;
  const playback = () => {
    try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch {}
    if (!IOS || !on) return;
    if (keep) { if (keep.paused && !document.hidden) keep.play().catch(() => {}); return; }
    const n = 4000, b = new ArrayBuffer(44 + n * 2), v = new DataView(b);
    const w = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
    w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n * 2, true);
    keep = new Audio(URL.createObjectURL(new Blob([b], { type: "audio/wav" })));
    keep.loop = true; keep.setAttribute("playsinline", "");
    keep.play().catch(() => {}); // refused outside a gesture: the next unlock tries again
    document.addEventListener("visibilitychange", () => { if (!keep) return; if (document.hidden) keep.pause(); else if (on) keep.play().catch(() => {}); });
  };
  const ctx = () => {
    if (!on) return null;
    try {
      if (!ac) {
        try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch {}
        ac = new AudioContext();
        master = ac.createGain(); master.gain.value = 0.9; master.connect(ac.destination);
      }
      if (ac.state === "suspended") ac.resume();
    } catch { return null; }
    return ac;
  };
  const env = (a, g, t, peak, dur, attack = 0.005) => {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  };
  const noiseBuf = (a, dur) => {
    const n = Math.floor(a.sampleRate * dur), b = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return b;
  };
  // A plucked string (Karplus-Strong), rendered once per pitch and cached.
  const plucks = new Map();
  const pluckBuf = (a, f) => {
    const key = Math.round(f);
    if (plucks.has(key)) return plucks.get(key);
    const sr = a.sampleRate, n = Math.floor(sr * 1.4), b = a.createBuffer(1, n, sr), d = b.getChannelData(0);
    const P = Math.max(2, Math.round(sr / f)), ring = new Float32Array(P);
    for (let i = 0; i < P; i++) ring[i] = Math.random() * 2 - 1;
    for (let i = 0, j = 0; i < n; i++, j = (j + 1) % P) {
      const next = ring[(j + 1) % P];
      d[i] = ring[j];
      ring[j] = 0.996 * 0.5 * (ring[j] + next);
    }
    plucks.set(key, b);
    return b;
  };
  const pluck = (f, vol = 0.22, delay = 0) => {
    const a = ctx(); if (!a) return;
    const s = a.createBufferSource(), g = a.createGain(), lp = a.createBiquadFilter(), t = a.currentTime + delay;
    s.buffer = pluckBuf(a, f); lp.type = "lowpass"; lp.frequency.value = 3200;
    g.gain.value = vol; s.connect(lp).connect(g).connect(master); s.start(t);
  };
  // Pentatonic steps for stroke notes, so any run of strokes sounds like a phrase.
  const PENTA = [0, 2, 4, 7, 9];
  const note = (k) => 196 * 2 ** ((PENTA[k % 5] + 12 * Math.floor(k / 5)) / 12);
  const swish = (vol = 0.07) => {
    const a = ctx(); if (!a) return;
    const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), t = a.currentTime;
    s.buffer = noiseBuf(a, 0.25); f.type = "bandpass"; f.Q.value = 0.8;
    f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(3800, t + 0.18);
    env(a, g, t, vol, 0.22, 0.02); s.connect(f).connect(g).connect(master); s.start(t);
  };
  const gong = (f0 = 98, vol = 0.18, dur = 3) => {
    const a = ctx(); if (!a) return;
    const t = a.currentTime;
    for (const [r, v] of [[1, 1], [2.76, 0.5], [5.4, 0.25], [8.93, 0.12]]) {
      const o = a.createOscillator(), g = a.createGain();
      o.frequency.setValueAtTime(f0 * r * 1.01, t); o.frequency.exponentialRampToValueAtTime(f0 * r, t + 0.4);
      env(a, g, t, vol * v, dur / r ** 0.3, 0.01); o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.1);
    }
  };
  const bell = (f0 = 880, vol = 0.08) => {
    const a = ctx(); if (!a) return;
    const t = a.currentTime;
    for (const [r, v] of [[1, 1], [2.4, 0.5], [3.9, 0.3], [5.95, 0.15]]) {
      const o = a.createOscillator(), g = a.createGain();
      o.frequency.value = f0 * r; env(a, g, t, vol * v, 1.6 / r ** 0.5, 0.003); o.connect(g).connect(master); o.start(t); o.stop(t + 1.8);
    }
  };
  const drum = (vol = 0.35, f = 70) => {
    const a = ctx(); if (!a) return;
    const t = a.currentTime, o = a.createOscillator(), g = a.createGain();
    o.frequency.setValueAtTime(f * 1.8, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.12);
    env(a, g, t, vol, 0.55, 0.004); o.connect(g).connect(master); o.start(t); o.stop(t + 0.6);
    const s = a.createBufferSource(), lp = a.createBiquadFilter(), g2 = a.createGain();
    s.buffer = noiseBuf(a, 0.15); lp.type = "lowpass"; lp.frequency.value = 500;
    env(a, g2, t, vol * 0.4, 0.12, 0.002); s.connect(lp).connect(g2).connect(master); s.start(t);
  };
  const hiss = (vol = 0.1) => {
    const a = ctx(); if (!a) return;
    const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), t = a.currentTime;
    s.buffer = noiseBuf(a, 0.9); f.type = "highpass"; f.frequency.value = 2500;
    env(a, g, t, vol, 0.85, 0.05); s.connect(f).connect(g).connect(master); s.start(t);
  };
  const wrong = () => { pluck(155.6, 0.18); pluck(146.8, 0.18, 0.015); };

  // Wind and a low drone, always; drums whose loudness follows how close the nearest demon is.
  const startAmbient = () => {
    const a = ctx(); if (!a || ambient) return;
    const g = a.createGain(); g.gain.value = 0.0001; g.connect(master);
    g.gain.exponentialRampToValueAtTime(0.5, a.currentTime + 2.5);
    const wind = a.createBufferSource(), wf = a.createBiquadFilter(), wg = a.createGain();
    wind.buffer = noiseBuf(a, 4); wind.loop = true; wf.type = "bandpass"; wf.frequency.value = 400; wf.Q.value = 0.6; wg.gain.value = 0.05;
    const lfo = a.createOscillator(), lg = a.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 250; lfo.connect(lg).connect(wf.frequency); lfo.start();
    wind.connect(wf).connect(wg).connect(g); wind.start();
    const drones = [55, 82.4, 110.3].map((f, i) => {
      const o = a.createOscillator(), og = a.createGain(); o.type = "sine"; o.frequency.value = f; og.gain.value = [0.06, 0.035, 0.015][i];
      o.connect(og).connect(g); o.start(); return o;
    });
    ambient = { g, wind, lfo, drones, nextBeat: 0 };
  };
  const stopAmbient = () => {
    if (!ambient || !ac) return;
    const t = ac.currentTime, A = ambient; ambient = null;
    A.g.gain.cancelScheduledValues(t); A.g.gain.setValueAtTime(A.g.gain.value, t); A.g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    setTimeout(() => { try { A.wind.stop(); A.lfo.stop(); A.drones.forEach((o) => o.stop()); } catch {} }, 1000);
  };
  // danger: 0 (nothing near) .. 1 (at your feet). Called every frame with the game clock.
  const danger = (level, now) => {
    if (!ambient || level < 0.15) return;
    if (now < ambient.nextBeat) return;
    const fast = level > 0.7;
    drum(0.12 + 0.3 * level, fast ? 78 : 64);
    ambient.nextBeat = now + (fast ? 0.42 : 0.9 - 0.4 * level);
  };

  // Sprites: sfx.json/sfx.m4a (CC0 effects, "name#i" variants), the songs and whole voices (word clips),
  // each decoded once on first use. Until the effects are ready the synthesized sounds stand in.
  const sprites = {};
  const loadSprite = (base) => {
    if (!hasAsset(`${base}.json`) || !hasAsset(`${base}.m4a`)) return Promise.resolve(null);
    const a = ctx(); if (!a) return Promise.resolve(null);
    sprites[base] ??= Promise.all([fetch(assetUrl(`${base}.json`)).then((r) => r.json()), fetch(assetUrl(`${base}.m4a`)).then((r) => r.arrayBuffer())])
      .then(async ([map, buf]) => (sprites[base + ":ready"] = { map, buf: await a.decodeAudioData(buf) }))
      .catch(() => null);
    return sprites[base];
  };
  const playSlice = (sp, key, vol, rate = 1) => {
    const a = ctx(); if (!a || !sp?.map[key]) return false;
    const [start, dur] = sp.map[key], s = a.createBufferSource(), g = a.createGain();
    s.buffer = sp.buf; s.playbackRate.value = rate; g.gain.value = vol;
    s.connect(g).connect(master); s.start(a.currentTime, start, dur);
    return dur / rate;
  };
  const sample = (name, vol = 0.5, rate = 1) => {
    const sp = sprites["sfx:ready"];
    if (!on || !sp) return false;
    const keys = Object.keys(sp.map).filter((k) => k.startsWith(name + "#"));
    return keys.length ? playSlice(sp, keys[Math.floor(Math.random() * keys.length)], vol, rate) : false;
  };
  const defaultVoice = "WuLq5z7nEcrhppO0ZQJw";
  let lastVoice = defaultVoice;
  const spriteOf = (voiceId) => (typeof voiceId === "string" && voiceId !== defaultVoice && /^[A-Za-z0-9]+$/.test(voiceId) ? `voice-${voiceId}` : "voice");
  // A voice comes in pieces (tools/split_voice.mjs): <base>.json maps each clip to [piece, start, duration], and only
  // the piece a word is in is fetched and decoded, not minutes of audio. A whole sprite (<base>.m4a, [start, duration])
  // still works.
  const maps = {}, pieces = {};
  const mapOf = (base) => (maps[base] ??= hasAsset(`${base}.json`) ? fetch(assetUrl(`${base}.json`)).then((r) => r.json()).catch(() => null) : Promise.resolve(null));
  const pieceOf = (base, i) => {
    const a = ctx(); if (!a || !hasAsset(`${base}.${i}.m4a`)) return Promise.resolve(null);
    return (pieces[`${base}.${i}`] ??= fetch(assetUrl(`${base}.${i}.m4a`)).then((r) => r.arrayBuffer()).then((b) => a.decodeAudioData(b)).catch(() => null));
  };
  const clipOf = async (base, key) => {
    const e = (await mapOf(base))?.[key];
    if (!e) return null;
    if (e.length === 2) { const sp = await loadSprite(base); return sp ? { buf: sp.buf, start: e[0], dur: e[1] } : null; }
    const buf = await pieceOf(base, e[0]);
    return buf ? { buf, start: e[1], dur: e[2] } : null;
  };
  // Fetches and decodes ahead the pieces holding these clips (a run's words), or a voice's map, so the first word
  // isn't kept waiting.
  const preload = (voiceId, keys = []) => {
    if (!on) return;
    const base = spriteOf(voiceId);
    void mapOf(base).then((map) => {
      if (!map) return;
      const want = new Set(keys.map((k) => map[k]).filter(Boolean).map((e) => (e.length === 2 ? null : e[0])));
      if (keys.length && Object.values(map)[0]?.length === 2) loadSprite(base);
      for (const i of want) if (i != null) pieceOf(base, i);
    });
  };
  const say = async (id, voiceId, onVoice) => {
    if (!on || !id) return false;
    const base = spriteOf(voiceId);
    let clip = await clipOf(base, id), actual = base;
    if (!clip && base !== "voice") { clip = await clipOf("voice", id); actual = "voice"; }
    const a = ctx();
    if (!clip || !a) return false;
    const s = a.createBufferSource(), g = a.createGain();
    s.buffer = clip.buf; g.gain.value = 1;
    s.connect(g).connect(master); s.start(a.currentTime, clip.start, clip.dur);
    const dur = clip.dur;
    if (dur) { lastVoice = actual === "voice" ? defaultVoice : voiceId; onVoice?.(lastVoice); }
    // Duck the ambience under the voice.
    if (dur && ambient && ac) { const t = ac.currentTime; ambient.g.gain.setTargetAtTime(0.15, t, 0.05); ambient.g.gain.setTargetAtTime(0.5, t + dur, 0.3); }
    return dur || 0;
  };
  const hasVoice = () => hasAsset("voice.json") && (hasAsset("voice.m4a") || hasAsset("voice.0.m4a"));
  let singing = null, singSerial = 0;
  const stopSong = () => { singSerial++; if (singing) { try { singing.stop(); } catch {} singing = null; } };
  const sing = async (id, voiceId) => {
    stopSong();
    const serial = singSerial;
    if (!on || !id || !/^[A-Za-z0-9]+$/.test(voiceId || "")) return 0;
    const sp = await loadSprite(`sing-${voiceId}`);
    if (!on || serial !== singSerial || !sp?.map[id]) return 0;
    const a = ctx(), [start, length] = sp.map[id], dur = Math.min(length, 7);
    if (!a || !(dur > 0)) return 0;
    const source = a.createBufferSource();
    source.buffer = sp.buf; source.connect(master); source.start(a.currentTime, start, dur);
    singing = source;
    source.onended = () => { if (singing === source) singing = null; };
    return dur;
  };

  return {
    get on() { return on; },
    set on(v) { on = v; if (!v) { stopSong(); stopAmbient(); keep?.pause(); } },
    unlock: () => { playback(); const a = ctx(); if (a) loadSprite("sfx"); return a; },
    pluck: (k) => pluck(note(k), 0.2), swish, wrong, gong, bell, drum, hiss,
    brush: () => sample("cloth", 0.16, 1.5) || swish(0.03),
    flight: () => { sample("paper", 0.55, 1.1) || swish(0.09); },
    sealed: () => { sample("thud", 0.4, 0.8); gong(110, 0.11, 2.2); },
    step: (vol) => sample("step", vol, 0.75 + Math.random() * 0.1),
    land: (vol) => sample("land", vol, 0.7),
    blade: (vol) => sample("blade", vol, 0.85),
    hurt: () => { sample("punch", 0.6, 0.8); drum(0.5, 55); hiss(0.12); },
    hintBell: () => sample("bell", 0.3, 1.25) || bell(1046),
    thunder: () => { drum(0.9, 42); hiss(0.45); setTimeout(() => drum(0.6, 36), 140); gong(55, 0.16, 3); },
    startAmbient, stopAmbient, danger, say, preload, sing, stopSong, get songPlaying() { return !!singing; }, hasVoice, get lastVoice() { return lastVoice; },
  };
};
