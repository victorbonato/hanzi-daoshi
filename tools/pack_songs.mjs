// Pack selected theatre takes into one mono AAC sprite per voice.
// TMPDIR=<scratch> node tools/pack_songs.mjs
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (!process.env.TMPDIR) throw Error('Set TMPDIR to the singing scratch directory');
const recordings = `${process.env.TMPDIR}/recordings`;
const selected = JSON.parse(readFileSync(`${recordings}/choices.json`));
const temp = mkdtempSync(join(tmpdir(), 'hd-songs-'));
const out = `${root}/audio/out`;
mkdirSync(out, { recursive: true });
try {
  const voices = [...new Set(selected.map((x) => x.voice))];
  for (const voice of voices) {
    const choices = selected.filter((x) => x.voice === voice), map = {}, list = [];
    let at = 0;
    for (const [i, choice] of choices.entries()) {
      const input = `${recordings}/raw/${choice.file}`, part = `${temp}/${voice}-${i}.wav`;
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', input, '-af',
        'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,loudnorm=I=-19:TP=-2:LRA=7,apad=pad_dur=0.12',
        '-ac', '1', '-ar', '44100', part]);
      const duration = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', part]).toString());
      if (!(duration > .12) || duration > 7.12) throw Error(`${choice.c} ${voice}: invalid trimmed duration ${duration}`);
      map[choice.c] = [Math.round(at * 1000) / 1000, Math.round((duration - .12) * 1000) / 1000];
      at += duration; list.push(`file '${part}'`);
    }
    const concat = `${temp}/${voice}-list.txt`; writeFileSync(concat, list.join('\n'));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', concat,
      '-c:a', 'aac', '-b:a', '40k', `${out}/sing-${voice}.m4a`]);
    writeFileSync(`${out}/sing-${voice}.json`, JSON.stringify(map));
    console.log(`${voice}: ${choices.length} lines, ${at.toFixed(1)} s, ${(statSync(`${out}/sing-${voice}.m4a`).size / 1024).toFixed(0)} KB`);
  }
} finally { rmSync(temp, { recursive: true, force: true }); }
