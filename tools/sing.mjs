// Generate cached theatre line takes. Run with --extra after the first QA pass to retry failures.
// TMPDIR=<scratch> node tools/sing.mjs [--extra]
import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (!process.env.TMPDIR) throw Error('Set TMPDIR to the singing scratch directory');
const dir = `${process.env.TMPDIR}/recordings`, raw = `${dir}/raw`;
mkdirSync(raw, { recursive: true });
const chars = JSON.parse(readFileSync(`${root}/data/theatre.json`)).chars;
const HSK1 = JSON.parse(readFileSync(`${root}/data/stages.json`)).filter((s) => s.level === 1).length;
const lines = Object.entries(chars).filter(([, x]) => x.role === 'line' && x.stage <= HSK1);
if (!lines.length) throw Error('No HSK 1 lines found');
console.log(`${lines.length} HSK 1 lines`);
const voices = ['WuLq5z7nEcrhppO0ZQJw', '4AfodMgwXps9oZFhHzoj'];
const envPath = `${homedir()}/Projects/etude/etude/.env`;
const env = existsSync(envPath) ? readFileSync(envPath, 'utf8') : '';
const key = process.env.ELEVENLABS_API_KEY || env.match(/^\s*(?:export\s+)?ELEVENLABS_API_KEY\s*=\s*(.+)$/m)?.[1].trim().replace(/^["']|["']$/g, '');
if (!key) throw Error('No ElevenLabs API key');
const extra = process.argv.includes('--extra');
const retryFile = `${dir}/retry.json`;
if (extra && !existsSync(retryFile)) throw Error('Run the first QA pass before --extra');
const retry = extra ? new Map(JSON.parse(readFileSync(retryFile, 'utf8')).map((x) => [`${x.c}|${x.voice}`, x])) : null;
const jobs = [];
for (const [c, entry] of lines) for (const voice of voices) {
  if (retry && !retry.has(`${c}|${voice}`)) continue;
  const takes = extra ? [3, 4, ...(retry.get(`${c}|${voice}`).needs_spoken ? ['spoken1', 'spoken2'] : [])] : ['spoken', 0, 1, 2];
  for (const take of takes) {
    const spoken = typeof take === 'string' && take.startsWith('spoken');
    const model = spoken ? 'eleven_v4' : 'eleven_v3';
    const text = spoken ? entry.line.zh : `[sings] ${entry.line.zh}`;
    const hash = createHash('sha256').update(JSON.stringify([c, voice, model, text, take])).digest('hex').slice(0, 24);
    jobs.push({ c, zh: entry.line.zh, voice, take, model, text, file: `${hash}.mp3` });
  }
}
const manifestFile = `${dir}/manifest.json`;
const previous = existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile)) : [];
const all = new Map(previous.map((x) => [x.file, x])); for (const job of jobs) all.set(job.file, job);
writeFileSync(manifestFile, JSON.stringify([...all.values()], null, 2));
let completed = 0, made = 0, failed = 0, fatal = false;
const delay = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function worker() {
  while (jobs.length && !fatal) {
    const job = jobs.shift(), path = `${raw}/${job.file}`;
    if (existsSync(path) && readFileSync(path).length > 1000) { completed++; continue; }
    let res;
    try {
      for (let n = 0; n < 8; n++) {
        res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${job.voice}?output_format=mp3_44100_64`, {
          method: 'POST', headers: { 'xi-api-key': key, 'content-type': 'application/json' },
          body: JSON.stringify({ text: job.text, model_id: job.model, voice_settings: { stability: 0.6, similarity_boost: 0.8 } }),
        });
        if (res.status !== 429 && res.status < 500) break;
        await delay(Math.min(30000, 2000 * (n + 1)));
      }
      if (!res?.ok) { console.error(`HTTP ${res?.status ?? 'unknown'} for ${job.c} ${job.voice} take ${job.take}`); failed++; if ([401, 402, 403].includes(res?.status)) fatal = true; continue; }
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 1000) throw Error('Empty audio');
      const tmp = `${path}.part`; writeFileSync(tmp, buf); renameSync(tmp, path);
      made++; completed++;
      if (completed % 25 === 0) console.log(`${completed} complete (${made} new)`);
    } catch (e) { console.error(`Recording failed for ${job.c}: ${e.message}`); failed++; }
  }
}
await Promise.all(Array.from({ length: 3 }, worker));
console.log(`${completed} complete, ${made} new, ${failed} failed${fatal ? ', stopped' : ''}`);
if (failed || fatal) process.exitCode = 1;
