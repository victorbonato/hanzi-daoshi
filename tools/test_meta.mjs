import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const read = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), "utf8"));
const pack = read("dist/pack.json"), type = pack.types.find((t) => t.id === "hanzi-pixel");
const dict = JSON.parse(Buffer.from(type.assets["dict.json"], "base64"));
const stages = read("data/stages.json").filter((s) => s.level === 1);
const hanzi = new Map(read("data/hanzi.json").map((h) => [h.c, h]));
const chars = stages.flatMap((s) => Array.from(s.chars));
assert.deepEqual(Object.keys(dict), chars);
assert.equal(chars.length, 246);
for (const s of stages) for (const c of s.chars) {
  const entry = dict[c];
  assert.equal(entry.stage, s.index);
  assert.equal(entry.strokes, hanzi.get(c).s.length);
  assert.ok(entry.p.length && entry.short && entry.def.length && entry.words.length, c);
  for (const [word, pinyin, short, clip] of entry.words) {
    assert.ok(word.includes(c) && pinyin && short, `${c}: ${word}`);
    assert.ok(clip === null || clip === `w:${word}`);
  }
}
assert.ok(dict["上"].teaching.length && dict["上"].like.length, "teaching and look-alike are present");
const prefs = { learned: chars.join(""), sound: true, hero: "5-dragon-lord", coins: 999999, owned: "3-jolly-immortal,4-stern-elder,5-dragon-lord,cinnabar,gold,indigo,jade", ink: "cinnabar", coinDay: { d: "2026-12-03", n: 9999 }, debug: true, debugLive: { events: "x".repeat(2000) } };
const bytes = Buffer.byteLength(JSON.stringify(prefs));
assert.ok(bytes < 4096, `${bytes} bytes`);
new Function("etude", type.template.js);
const element = () => ({ hidden: false, dataset: {}, style: {}, classList: { add() {}, remove() {} }, appendChild() {}, append() {}, setAttribute() {}, addEventListener() {}, focus() {}, replaceChildren() {} });
const prefs2 = { hero: "5-dragon-lord", coins: 0 };
const context = { document: { createElement: element }, window: { addEventListener() {} }, ResizeObserver: class { observe() {} }, TextEncoder, Date, fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve(dict) }), etude: { prefs: prefs2, setPref: (k, v) => { prefs2[k] = v; }, asset: (x) => x } };
const create = runInNewContext(readFileSync(new URL("../pixel/src/meta.js", import.meta.url), "utf8") + "\nmakeMeta", context);
const view = { mode: "read", kind: "stage", pass: 0.85 };
const meta = create({ stage: element(), view, prefs: prefs2, sound() {}, pause() {}, resume() {}, setHero() {} });
assert.ok(prefs2.owned.includes("5-dragon-lord"), "saved sage is grandfathered");
const cleanLog = [["一", 0, 0, 0, 0], ["二", 0, 1, 0, 0], ["二", 0, 0, 0, 2]];
assert.equal(meta.award(cleanLog, 1, true), 6);
assert.equal(prefs2.coins, 6);
prefs2.coinDay.n = 199;
assert.equal(meta.award(cleanLog, 1, true), 2, "full rate to the cap and a quarter after it");
prefs2.coinDay.n = 0; view.kind = "boss";
assert.equal(meta.award(cleanLog, 1, true), 26, "boss pass bonus");
prefs2.coinDay.n = 0; view.kind = "tower";
assert.equal(meta.award(cleanLog, 0, false), 3, "one per completed Tower floor");
prefs2.coinDay.n = 0; view.kind = "stage"; view.mode = "learn";
assert.equal(meta.award(cleanLog, 1, true), 11, "lesson completion and pass bonuses");
assert.deepEqual(cleanLog, [["一", 0, 0, 0, 0], ["二", 0, 1, 0, 0], ["二", 0, 0, 0, 2]], "rewards leave the log unchanged");
meta.saveLearned(new Set(["一", "二", "一"]));
assert.equal(prefs2.learned, "一二");
prefs2.debugLive = { events: ["x".repeat(3800)], errors: [] };
meta.saveLearned(new Set(chars));
assert.ok(Buffer.byteLength(JSON.stringify(prefs2)) <= 4096, "a large old debug snapshot leaves room for learned characters");
console.log(`dictionary: ${chars.length} characters; example preferences: ${bytes} bytes; card script parses`);
