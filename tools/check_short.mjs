// Checks data/short.json, the short glosses shown in the game's small spaces, against the first N stages.
// node tools/check_short.mjs [stages]   (default 31; exits 1 on a problem)
import { readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const N = Number(process.argv[2] ?? 31);
const MAX = 14;
const AIM = 10;

const stages = JSON.parse(read("data/stages.json")).slice(0, N);
const hanzi = new Map(JSON.parse(read("data/hanzi.json")).map((h) => [h.c, h]));
const raw = read("data/short.json");
const short = JSON.parse(raw);
const words = short.words ?? {};
const chars = short.chars ?? {};

const problems = [];
const warnings = [];
const len = (s) => [...s].length;

// JSON.parse keeps the last of two equal keys silently: find them in the text.
function duplicateKeys(text) {
  const seen = { words: new Set(), chars: new Set() };
  const dups = [];
  let depth = 0;
  let section = null;
  const re = /"((?:[^"\\]|\\.)*)"\s*(:)?|[{}]/g;
  for (let m; (m = re.exec(text)); ) {
    if (m[0] === "{") depth++;
    else if (m[0] === "}") depth--;
    else if (m[2]) {
      const key = JSON.parse(`"${m[1]}"`);
      if (depth === 1) section = key;
      else if (depth === 2 && seen[section]) {
        if (seen[section].has(key)) dups.push(`${section}.${key}`);
        seen[section].add(key);
      }
    }
  }
  return dups;
}
for (const d of duplicateKeys(raw)) problems.push(`duplicate key ${d}`);

const needWords = new Map(); // word -> first stage
const needChars = new Map();
for (const s of stages) {
  for (const w of s.words) if (!needWords.has(w.w)) needWords.set(w.w, s.index);
  for (const c of s.chars) if (!needChars.has(c)) needChars.set(c, s.index);
}

function checkGloss(kind, key, g) {
  if (typeof g !== "string" || !g.trim()) return problems.push(`${kind} ${key}: empty or not a string`);
  if (g !== g.trim() || /\s{2}/.test(g)) problems.push(`${kind} ${key}: stray spaces "${g}"`);
  if (len(g) > MAX) problems.push(`${kind} ${key}: ${len(g)} characters (max ${MAX}) "${g}"`);
  if (/[();]/.test(g)) problems.push(`${kind} ${key}: forbidden character in "${g}"`);
  if (/^to\s/i.test(g)) problems.push(`${kind} ${key}: starts with "to" "${g}"`);
}

for (const [w, st] of needWords) {
  if (!(w in words)) problems.push(`word ${w} (stage ${st}): no gloss`);
  else checkGloss("word", w, words[w]);
}
for (const [c, st] of needChars) {
  if (!hanzi.has(c)) warnings.push(`char ${c} (stage ${st}): not in hanzi.json`);
  if (!(c in chars)) problems.push(`char ${c} (stage ${st}): no gloss`);
  else checkGloss("char", c, chars[c]);
}
for (const w of Object.keys(words)) if (!needWords.has(w)) warnings.push(`word ${w}: not in the first ${N} stages`);
for (const c of Object.keys(chars)) if (!needChars.has(c)) warnings.push(`char ${c}: not in the first ${N} stages`);

// Two words of one stage with the same gloss can't be told apart in a prompt (true synonyms aside).
for (const s of stages) {
  const by = new Map();
  for (const { w } of s.words) if (typeof words[w] === "string") by.set(words[w], [...(by.get(words[w]) ?? []), w]);
  for (const [g, ws] of by) if (new Set(ws).size > 1) warnings.push(`stage ${s.index}: "${g}" for ${[...new Set(ws)].join(" ")}`);
}

const all = [
  ...[...needWords.keys()].filter((w) => typeof words[w] === "string").map((w) => ["word", w, words[w]]),
  ...[...needChars.keys()].filter((c) => typeof chars[c] === "string").map((c) => ["char", c, chars[c]]),
];
const longest = [...all].sort((a, b) => len(b[2]) - len(a[2])).slice(0, 15);
const overAim = all.filter(([, , g]) => len(g) > AIM).length;

console.log(`stages 1-${N}: ${needWords.size} words, ${needChars.size} characters`);
console.log(`glossed: ${Object.keys(words).length} words, ${Object.keys(chars).length} characters; ${overAim} over ${AIM} characters`);
console.log("\nlongest:");
for (const [k, key, g] of longest) console.log(`  ${String(len(g)).padStart(2)}  ${k} ${key}  ${g}`);
if (warnings.length) console.log(`\nwarnings (${warnings.length}):\n  ${warnings.join("\n  ")}`);
if (problems.length) {
  console.log(`\nproblems (${problems.length}):\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log("\nok");
