// Cuts each voice sprite (audio/out/voice.m4a and voice-<id>.m4a, with their .json, from tools/tts.mjs) into short
// pieces of about PIECE seconds, at the silences between clips: audio/out/split/<base>.<i>.m4a, and
// audio/out/split/<base>.json mapping each clip to [piece, start, duration]. A word then only needs its own piece
// fetched and decoded before it plays, not the whole voice (several minutes of audio: a second or more on a phone).
// The clips are in stage order, so a stage's words sit in one or two pieces. build.mjs packs these when they exist.
//   node tools/split_voice.mjs
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const here = new URL("..", import.meta.url).pathname;
const OUT = here + "audio/out/", SPLIT = OUT + "split/";
const PIECE = 20; // seconds of audio per piece, about 120 KB
const LEAD = 0.03; // seconds of the silence before a clip kept at the start of its piece

mkdirSync(SPLIT, { recursive: true });
for (const f of readdirSync(SPLIT)) rmSync(SPLIT + f);
const tmp = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "hd-split-"));
const bases = readdirSync(OUT).filter((f) => /^voice(-[A-Za-z0-9]+)?\.json$/.test(f)).map((f) => f.slice(0, -5)).filter((b) => existsSync(`${OUT}${b}.m4a`)).sort();
for (const base of bases) {
  const map = JSON.parse(readFileSync(`${OUT}${base}.json`, "utf8"));
  const wav = `${tmp}/${base}.wav`;
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", `${OUT}${base}.m4a`, "-ac", "1", "-ar", "44100", wav]);
  const total = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", wav]).toString());
  const clips = Object.entries(map).sort((a, b) => a[1][0] - b[1][0]);
  // Group clips into pieces: a new piece starts at a clip once the current one holds PIECE seconds.
  const pieces = [];
  for (const [key, [start, dur]] of clips) {
    const cur = pieces.at(-1);
    if (!cur || start + dur - cur.from > PIECE) pieces.push({ from: Math.max(0, start - LEAD), keys: [] });
    pieces.at(-1).keys.push([key, start, dur]);
  }
  const out = {};
  pieces.forEach((p, i) => {
    const to = i + 1 < pieces.length ? pieces[i + 1].from : total;
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", wav, "-ss", p.from.toFixed(3), "-to", to.toFixed(3), "-c:a", "aac", "-b:a", "48k", `${SPLIT}${base}.${i}.m4a`]);
    for (const [key, start, dur] of p.keys) out[key] = [i, Math.round((start - p.from) * 1000) / 1000, dur];
  });
  writeFileSync(`${SPLIT}${base}.json`, JSON.stringify(out));
  const kb = pieces.reduce((s, _, i) => s + readFileSync(`${SPLIT}${base}.${i}.m4a`).length, 0) / 1024;
  console.log(`${base}: ${clips.length} clips in ${pieces.length} pieces, ${kb.toFixed(0)} KB (whole: ${(readFileSync(`${OUT}${base}.m4a`).length / 1024).toFixed(0)} KB)`);
}
rmSync(tmp, { recursive: true, force: true });
