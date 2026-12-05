// Records the voice clips for the included stages with ElevenLabs (voice Martin Li) and packs them into
// one sprite: audio/out/voice.m4a + voice.json ({ "w:朋友": [start, duration] }). Clips are cached in
// audio/raw by text, so rebuilding never pays twice. A recording picked by hand, audio/overrides/<word>.mp3
// (or .wav, .m4a, .ogg), replaces the default clip; other voices use audio/overrides/<voice-id>/<word>.
//   node tools/tts.mjs [stages] [--voice ID]      (ELEVENLABS_API_KEY from the environment or the Etude checkout's .env)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { homedir } from "node:os";

const here = new URL("..", import.meta.url).pathname;
const DEFAULT_VOICE = "WuLq5z7nEcrhppO0ZQJw"; // Martin Li
const args = process.argv.slice(2), voiceArg = args.indexOf("--voice");
if (voiceArg !== -1 && !/^[A-Za-z0-9]+$/.test(args[voiceArg + 1] ?? "")) { console.error("--voice needs a voice ID"); process.exit(1); }
const VOICE = (voiceArg === -1 ? null : args[voiceArg + 1]) ?? process.env.VOICE_ID ?? DEFAULT_VOICE;
if (!/^[A-Za-z0-9]+$/.test(VOICE)) { console.error("Invalid voice ID"); process.exit(1); }
const MODEL = process.env.TTS_MODEL ?? "eleven_v4";
const positional = args.filter((_, i) => voiceArg === -1 || (i !== voiceArg && i !== voiceArg + 1));
const STAGES = Number(positional[0]) || 3;
const base = VOICE === DEFAULT_VOICE ? "voice" : `voice-${VOICE}`;
const GAP = 0.12; // seconds of silence between clips in the sprite

// The key: the environment, else the Etude checkout's .env.
const envKey = () => {
  if (process.env.ELEVENLABS_API_KEY) return process.env.ELEVENLABS_API_KEY;
  for (const f of [`${process.env.ETUDE ?? `${homedir()}/Projects/etude/etude`}/.env`]) {
    if (!existsSync(f)) continue;
    const m = readFileSync(f, "utf8").match(/^\s*(?:export\s+)?ELEVENLABS_API_KEY\s*=\s*(.+)$/m);
    if (m) return m[1].trim().replace(/^["']|["']$/g, "");
  }
  return null;
};
const KEY = envKey();

// Every word the included stages can ask for: their own words and the review words build.mjs adds.
const all = JSON.parse(readFileSync(here + "data/stages.json", "utf8"));
const words = new Set();
for (const st of all.slice(0, STAGES)) for (const w of st.words) words.add(w.w);
for (const st of all.slice(0, STAGES - 1)) for (const c of st.chars) { const w = st.words.find((x) => x.t.some((k) => Array.from(x.w)[k] === c)); if (w) words.add(w.w); }

mkdirSync(here + "audio/raw", { recursive: true });
mkdirSync(here + "audio/out", { recursive: true });
const override = (text) => ["mp3", "wav", "m4a", "ogg"].map((ext) => `${here}audio/overrides/${VOICE === DEFAULT_VOICE ? "" : VOICE + "/"}${text}.${ext}`).find((f) => existsSync(f));
const file = (text) => override(text) ?? `${here}audio/raw/${createHash("sha1").update(`${VOICE}|${MODEL}|${text}`).digest("hex").slice(0, 16)}.mp3`;
let made = 0, cached = 0, picked = 0;
const chars = new Set(all.slice(0, STAGES).flatMap((st) => Array.from(st.chars)).filter((c) => !words.has(c)));
const soloDir = `${here}audio/raw/solo`;
mkdirSync(soloDir, { recursive: true });
const soloFile = (c, take) => `${soloDir}/${createHash("sha1").update(`${VOICE}|${MODEL}|${c}|${take}`).digest("hex").slice(0, 16)}.mp3`;
const soloOverride = (c) => override(`c:${c}`);
const pending = [...words].map((w) => ({ text: w, f: file(w), picked: !!override(w) }));
if (VOICE === DEFAULT_VOICE) for (const c of chars) for (let take = 1; take <= ("便兴得漂".includes(c) ? 4 : 3); take++) pending.push({ text: take === 4 ? c + "。" : c, f: soloFile(c, take), picked: false });
const record = async () => { for (;;) {
  const item = pending.shift(); if (item == null) return;
  const { text: w, f } = item;
  if (item.picked) { picked++; continue; }
  if (existsSync(f)) { cached++; continue; }
  if (!KEY) throw new Error("No ELEVENLABS_API_KEY (environment or Etude checkout .env).");
  let res;
  for (let attempt = 0; attempt < 8; attempt++) {
    res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE}?output_format=mp3_44100_64`, {
      method: "POST",
      headers: { "xi-api-key": KEY, "content-type": "application/json", accept: "audio/mpeg" },
      body: JSON.stringify({ text: w, model_id: MODEL, voice_settings: { stability: 0.6, similarity_boost: 0.8 } }),
    });
    if (res.status !== 429 && res.status < 500) break;
    await new Promise((resolve) => setTimeout(resolve, 3000 * (attempt + 1) + Math.random() * 1000));
  }
  if (!res.ok) throw new Error(`${w}: ElevenLabs HTTP ${res.status}`);
  writeFileSync(f, Buffer.from(await res.arrayBuffer()));
  made++;
} };
await Promise.all(Array.from({ length: 2 }, record));

if (args.includes("--record-only")) { console.log(`Recorded ${made}, cached ${cached}, overrides ${picked}`); process.exit(0); }
const picksPath = `${here}audio/qa/solo.json`;
const picks = existsSync(picksPath) ? JSON.parse(readFileSync(picksPath, "utf8")) : {};
// Trim each clip's silence, then join them with a short gap and note where each one starts.
const tmp = `${process.env.TMPDIR || "/tmp"}/hd-tts-parts-${VOICE}`;
mkdirSync(tmp, { recursive: true });
const map = {}, list = [];
let at = 0, i = 0;
const clips = [...words].map((w) => ({ key: `w:${w}`, path: file(w) }));
if (VOICE === DEFAULT_VOICE) for (const c of chars) {
  const path = soloOverride(c) ?? (picks[c]?.pick ? soloFile(c, picks[c].pick) : null);
  if (path && existsSync(path)) clips.push({ key: `c:${c}`, path });
  else console.warn(`No selected solo clip for ${c}`);
}
for (const clip of clips) {
  const part = `${tmp}/${i++}.wav`;
  const level = VOICE === DEFAULT_VOICE ? "" : ",loudnorm=I=-19:TP=-2:LRA=7";
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", clip.path, "-af", `silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse${level},apad=pad_dur=${GAP}`, "-ac", "1", "-ar", "44100", part]);
  const dur = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", part]).toString());
  map[clip.key] = [Math.round(at * 1000) / 1000, Math.round((dur - GAP) * 1000) / 1000];
  at += dur;
  list.push(`file '${part}'`);
}
writeFileSync(`${tmp}/list.txt`, list.join("\n"));
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", `${tmp}/list.txt`, "-c:a", "aac", "-b:a", "48k", `${here}audio/out/${base}.m4a`]);
writeFileSync(`${here}audio/out/${base}.json`, JSON.stringify(map));
execFileSync("rm", ["-rf", tmp]);
console.log(`${clips.length} clips (${made} new, ${cached} cached, ${picked} picked by hand), ${at.toFixed(1)} s, ${base}.m4a ${(readFileSync(`${here}audio/out/${base}.m4a`).length / 1024).toFixed(0)} KB`);
// the pieces the pack ships (tools/split_voice.mjs), cut again from every voice
execFileSync("node", [`${here}tools/split_voice.mjs`], { stdio: "inherit" });
