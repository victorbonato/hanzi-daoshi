// Verify the packed theatre sprites and their selected takes.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const chars = JSON.parse(readFileSync(`${root}/data/theatre.json`)).chars;
const HSK1 = JSON.parse(readFileSync(`${root}/data/stages.json`)).filter((s) => s.level === 1).length;
const lines = Object.entries(chars).filter(([, x]) => x.role === 'line' && x.stage <= HSK1).map(([c]) => c);
const report = JSON.parse(readFileSync(`${root}/audio/qa/sing.json`));
const voices = ['WuLq5z7nEcrhppO0ZQJw', '4AfodMgwXps9oZFhHzoj'];
for (const voice of voices) {
  const base = `${root}/audio/out/sing-${voice}`;
  const map = JSON.parse(readFileSync(`${base}.json`));
  const length = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', `${base}.m4a`]).toString());
  const chosen = report.choices.filter((x) => x.voice === voice);
  if (chosen.length !== lines.length || Object.keys(map).length !== lines.length) throw Error(`${voice}: wrong line count`);
  const ordered = Object.entries(map).sort((a, b) => a[1][0] - b[1][0]);
  let end = 0;
  for (const [c, [start, duration]] of ordered) {
    if (!lines.includes(c) || start < end - .002 || duration <= 0 || duration > 7 || start + duration > length + .02) throw Error(`${voice}: invalid slice ${c}`);
    end = start + duration;
    const choice = chosen.find((x) => x.c === c);
    const item = choice?.kind === 'sung' ? choice.takes.find((x) => x.file === choice.file) : choice?.spoken_takes.find((x) => x.file === choice.file);
    if (!item?.pass) {
      const homophone = choice?.kind === 'spoken' && !item?.target_ok && !item?.tag_or_latin && JSON.stringify(item?.expected_pinyin) === JSON.stringify(item?.heard_pinyin);
      const intact = item?.duration_s >= .25 && item?.duration_s <= 7 && item?.clipped_fraction < .01 && item?.edge_rms < .04;
      if (!homophone || !intact) throw Error(`${voice}: unverified chosen take ${c}`);
      console.log(`${voice}: ${c} is a spoken fallback with an ambiguous homophone transcript`);
    }
  }
  console.log(`${voice}: ${ordered.length} slices checked, ${length.toFixed(1)} s`);
}
