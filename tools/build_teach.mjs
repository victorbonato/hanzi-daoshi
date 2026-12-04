// Writes data/teach.json: what the 学堂's master says about each character's parts and origin, built from structural
// facts only (open data): the etymology type and hint, the meaning and sound components (Make Me a Hanzi, as
// carried in the character data), the look-alikes, and Make Me a Hanzi's decomposition with its stroke matches,
// so each part can be shown on the character. The words are ours, from templates; a character the data says
// nothing useful about gets nothing, and the master says less.
//   node tools/build_teach.mjs [characters.json]   (default sources/character-data/characters.json)
// Needs sources/mmah/dictionary.txt. Prints counts; TEACH_DUMP=1 prints every line for review.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
const here = new URL("..", import.meta.url).pathname;
const json = (p) => JSON.parse(readFileSync(p, "utf8"));
const CHARS = process.argv[2] ?? here + "sources/character-data/characters.json";
if (!existsSync(CHARS)) { console.error(`no character data at ${CHARS}`); process.exit(1); }
const cd = Object.fromEntries(json(CHARS).map((x) => [x.char, x]));
const mmah = {};
for (const l of readFileSync(here + "sources/mmah/dictionary.txt", "utf8").split("\n")) if (l.trim()) { const d = JSON.parse(l); mmah[d.character] = d; }
const hanzi = json(here + "data/hanzi.json");
const H = Object.fromEntries(hanzi.map((h) => [h.c, h]));
const FIX = existsSync(here + "data/fixes.json") ? json(here + "data/fixes.json") : { chars: {} };

// A component's reading and meaning in our words, for the common radicals and building blocks (the reading is
// the radical's usual name: 亻 is read as 人). Others come from our own data, then Make Me a Hanzi's gloss.
const PART = {
  亻: ["rén", "person"], 人: ["rén", "person"], 𠆢: ["rén", "person"], 讠: ["yán", "speech"], 言: ["yán", "speech"], 氵: ["shuǐ", "water"], 水: ["shuǐ", "water"],
  扌: ["shǒu", "hand"], 手: ["shǒu", "hand"], 又: ["yòu", "hand"], 寸: ["cùn", "hand"], 口: ["kǒu", "mouth"], 女: ["nǚ", "woman"], 子: ["zǐ", "child"],
  木: ["mù", "tree"], 日: ["rì", "sun"], 月: ["yuè", "moon"], 心: ["xīn", "heart"], 忄: ["xīn", "heart"], 土: ["tǔ", "earth"], 宀: ["mián", "roof"],
  冖: ["mì", "cover"], 艹: ["cǎo", "grass"], 辶: ["chuò", "walk"], 走: ["zǒu", "walk"], 阝: ["fù", "mound"], 刂: ["dāo", "knife"], 刀: ["dāo", "knife"],
  冫: ["bīng", "ice"], 饣: ["shí", "food"], 食: ["shí", "food"], 钅: ["jīn", "metal"], 金: ["jīn", "metal"], 纟: ["sī", "silk"], 犭: ["quǎn", "dog"],
  礻: ["shì", "altar"], 示: ["shì", "altar"], 衤: ["yī", "clothes"], 衣: ["yī", "clothes"], 彳: ["chì", "step"], 疒: ["nè", "illness"], 门: ["mén", "door"],
  囗: ["wéi", "enclosure"], 田: ["tián", "field"], 目: ["mù", "eye"], 力: ["lì", "strength"], 马: ["mǎ", "horse"], 王: ["wáng", "king"], 玉: ["yù", "jade"],
  夕: ["xī", "evening"], 巾: ["jīn", "cloth"], 火: ["huǒ", "fire"], 灬: ["huǒ", "fire"], 禾: ["hé", "grain"], 米: ["mǐ", "rice"], 贝: ["bèi", "shell"],
  页: ["yè", "head"], 鸟: ["niǎo", "bird"], 隹: ["zhuī", "bird"], 虫: ["chóng", "insect"], 竹: ["zhú", "bamboo"], "⺮": ["zhú", "bamboo"], 大: ["dà", "big"],
  小: ["xiǎo", "small"], 白: ["bái", "white"], 工: ["gōng", "work"], 十: ["shí", "ten"], 厶: ["sī", "private"], 儿: ["ér", "legs"], 几: ["jī", "table"],
  广: ["guǎng", "shelter"], 尸: ["shī", "body"], 户: ["hù", "door"], 斤: ["jīn", "axe"], 戈: ["gē", "spear"], 矢: ["shǐ", "arrow"], 弓: ["gōng", "bow"],
  欠: ["qiàn", "yawn"], 止: ["zhǐ", "foot"], 立: ["lì", "stand"], 耳: ["ěr", "ear"], 匕: ["bǐ", "spoon"], 卜: ["bǔ", "divination"], 亠: ["tóu", "lid"],
  攵: ["pū", "strike"], 夂: ["zhǐ", "go"], 曰: ["yuē", "say"], 廾: ["gǒng", "two hands"], 彡: ["shān", "hair"], 爫: ["zhǎo", "claw"], 耂: ["lǎo", "old"],
  穴: ["xué", "cave"], 卩: ["jié", "seal"], 勹: ["bāo", "wrap"], 巳: ["sì", "a curled-up baby (old form)"], 也: ["yě", "also"], 一: ["yī", "one"], 二: ["èr", "two"], 三: ["sān", "three"],
  八: ["bā", "eight"], 车: ["chē", "cart"], 足: ["zú", "foot"], 石: ["shí", "stone"], 山: ["shān", "mountain"], 牛: ["niú", "cow"], 羊: ["yáng", "sheep"],
  犬: ["quǎn", "dog"], 豕: ["shǐ", "pig"], 鱼: ["yú", "fish"], 雨: ["yǔ", "rain"], 见: ["jiàn", "see"], 舌: ["shé", "tongue"], 皿: ["mǐn", "dish"],
  酉: ["yǒu", "wine jar"], 方: ["fāng", "square"], 文: ["wén", "pattern"], 生: ["shēng", "life"], 用: ["yòng", "use"], 气: ["qì", "air"], 云: ["yún", "cloud"],
  网: ["wǎng", "net"], 罒: ["wǎng", "net"], 西: ["xī", "west"], 覀: ["yà", "cover"], 自: ["zì", "self"], 身: ["shēn", "body"], 父: ["fù", "father"],
  夫: ["fū", "man"], 天: ["tiān", "sky"], 元: ["yuán", "first"], 丷: ["bā", "eight"], 冂: ["jiōng", "frame"],
};
// Parts that are only a stroke (or a stroke group) mean nothing on their own: a character with one gets no parts.
const STROKE_ONLY = new Set(Array.from("丨丿丶乚乙亅乛⺊丄乂丂丩凵𠃌㇑㇒㇏㇟㇆㇚㇖㇇亅"));
const IDS = "⿰⿱⿲⿳⿴⿵⿶⿷⿸⿹⿺⿻";
const ARITY = (op) => (op === "⿲" || op === "⿳" ? 3 : 2);
// Where each part sits, by the decomposition's top operator.
const WHERE = { "⿰": ["On the left", "On the right"], "⿱": ["On top", "Below"], "⿲": ["On the left", "In the middle", "On the right"], "⿳": ["On top", "In the middle", "At the bottom"],
  "⿴": ["Around it", "Inside"], "⿵": ["Around it", "Inside"], "⿶": ["Around it", "Inside"], "⿷": ["Around it", "Inside"] };

// ---------------------------------------------------------------- readings and meanings
const readingOf = (g) => (FIX.chars[g]?.p ?? H[g]?.p ?? [])[0] ?? null;
// The first sense of a dictionary gloss: "woman, girl; female" → woman. Radical notes, surnames and variants don't count.
const firstSense = (def) => {
  for (const s of String(def ?? "").split(/[;]/)) {
    const t = s.replace(/\([^)]*\)/g, "").split(",")[0].trim().replace(/^(to|a|an|the) /i, (m) => (m.toLowerCase() === "to " ? "to " : ""));
    if (!t || /radical|kangxi|surname|variant|used in|phonetic|component|classifier|transliteration|grammatical|particle|old form/i.test(t)) continue;
    if (t.length > 18) continue;
    return t;
  }
  return null;
};
const partInfo = (g) => {
  const own = PART[g];
  const p = own?.[0] ?? readingOf(g) ?? mmah[g]?.pinyin?.[0] ?? null;
  const m = own?.[1] ?? firstSense(mmah[g]?.definition) ?? firstSense((H[g]?.en ?? [])[0]) ?? null;
  return { p: p && /^[a-zǖ́̌̀āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]+$/i.test(p) ? p : null, m };
};

// ---------------------------------------------------------------- the decomposition
// Make Me a Hanzi: an IDS string ("⿱宀豕", "⿱一⿻冂从", "？" for an unknown part) and, per stroke, the path to the
// part it belongs to. The top level's parts, with a nested group opened into its own parts.
const parse = (s) => {
  let i = 0;
  const arr = Array.from(s);
  const node = () => {
    const ch = arr[i++];
    if (ch == null) return null;
    if (IDS.includes(ch)) { const kids = []; for (let k = 0; k < ARITY(ch); k++) kids.push(node()); return { op: ch, kids }; }
    return { g: ch };
  };
  return node();
};
const partsOf = (c) => {
  const d = mmah[c];
  if (!d?.decomposition || !Array.isArray(d.matches)) return null;
  const tree = parse(d.decomposition);
  if (!tree?.kids) return null;
  const out = [];
  tree.kids.forEach((kid, k) => {
    if (!kid) return;
    if (kid.g) out.push({ g: kid.g, path: [k], where: WHERE[tree.op]?.[k] ?? null });
    else kid.kids.forEach((kk, j) => { if (kk?.g) out.push({ g: kk.g, path: [k, j], where: null }); else out.push({ g: "？", path: [k, j], where: null }); });
  });
  // a group opened into its parts: where things sit gets complicated, so no part is placed
  if (out.length !== tree.kids.length) for (const p of out) p.where = null;
  const strokes = (path) => d.matches.map((m, i) => (Array.isArray(m) && path.every((v, j) => m[j] === v) ? i : -1)).filter((i) => i >= 0);
  return out.map((p) => ({ ...p, s: strokes(p.path) }));
};

// ---------------------------------------------------------------- pinyin
const INITIALS = ["zh", "ch", "sh", "b", "p", "m", "f", "d", "t", "n", "l", "g", "k", "h", "j", "q", "x", "r", "z", "c", "s", "y", "w"];
const bare = (p) => String(p ?? "").normalize("NFD").replace(/[̀-̄̌]/g, "").normalize("NFC").toLowerCase();
const toneOf = (p) => { const d = String(p ?? "").normalize("NFD"); return d.includes("̄") ? 1 : d.includes("́") ? 2 : d.includes("̌") ? 3 : d.includes("̀") ? 4 : 5; };
const split = (p) => { const b = bare(p), i = INITIALS.find((x) => b.startsWith(x)) ?? ""; return [i, b.slice(i.length)]; };
// How the sound part's reading compares with the character's: same syllable (and tone), same syllable in another
// tone, sharing the rhyme or the initial, or nothing in common today.
const soundLink = (pp, cp) => {
  if (!pp || !cp) return "far";
  if (bare(pp) === bare(cp)) return toneOf(pp) === toneOf(cp) || toneOf(cp) === 5 ? "same" : "tone";
  const [i1, f1] = split(pp), [i2, f2] = split(cp);
  if (f1 && f1 === f2) return "near";
  if (i1 && i1 === i2 && f1[0] === f2[0]) return "near";
  return "far";
};

// ---------------------------------------------------------------- the hint
// Hints that don't read as an idea to think of (a definition, a note on modern usage) are left out.
const SKIP_HINT = /^(represents|originally|modern|pronoun|you |what|not |regularly|unit|older)/i;
// Make Me a Hanzi's hints, tidied: "Simplified form of 兒, a picture of a child; compare 人" → "a picture of a child".
// A hint that says a part "also provides the pronunciation" is kept for the sound line.
const tidyHint = (h) => {
  const raw = String(h ?? "").replace(/\s+/g, " ").replace(/blanklets/g, "blankets").replace(/pronuncation/g, "pronunciation").trim();
  const tr = raw.match(/^Simplified form of (\S+?)(?:[,;]\s*|$)/i);
  const s0 = tr ? raw.slice(tr[0].length) : raw;
  const m = s0.match(/(\S+) (?:also )?provides the pronunciation/);
  // the first clause only, without asides in brackets
  const s = s0.split(";")[0].replace(/\s*\([^)]*\)/g, "").trim().replace(/[.,]$/, "");
  return { text: s && !/provides the pronunciation|^compare/i.test(s) ? s[0].toLowerCase() + s.slice(1) : null, soundAlso: m ? m[1] : null, trad: tr ? tr[1].replace(/[,;]$/, "") : null };
};
// Every glyph a character is built from, all the way down (with the radicals' usual forms), so a line never names a
// part the character doesn't have (a hint about the traditional form, 漢's 𦰩 in 汉).
const SAME = { "⺼": "月", 亻: "人", 氵: "水", 扌: "手", 忄: "心", 讠: "言", 钅: "金", 饣: "食", 纟: "糸", 灬: "火", 礻: "示", 衤: "衣", 犭: "犬", 刂: "刀", 𠆢: "人" };
const inside = (c, seen = new Set(), depth = 0) => {
  for (const g of Array.from(mmah[c]?.decomposition ?? "")) {
    if (IDS.includes(g) || g === "？" || seen.has(g)) continue;
    seen.add(g); if (SAME[g]) seen.add(SAME[g]);
    if (depth < 4) inside(g, seen, depth + 1);
  }
  return seen;
};
const HANZI = /[\u2e80-\u2fdf\u3400-\u9fff\uf900-\ufaff\u{20000}-\u{3134f}]/gu;
const names = (t, c) => { const has = inside(c); has.add(c); return (String(t).match(HANZI) ?? []).every((g) => has.has(g) || has.has(SAME[g])); };

// Where the data's etymology is doubtful (可: Make Me a Hanzi gives 丁 as its meaning part), the master says nothing of it.
const DOUBT = new Set(["可"]);
const teach = {};
const stats = { chars: 0, etymology: 0, parts: 0, picture: 0, sound: 0, like: 0, none: 0 };
for (const h of hanzi) {
  const c = h.c, x = cd[c], ety = DOUBT.has(c) ? null : x?.etymology ?? null, type = ety?.type ?? null;
  stats.chars++;
  const cp = readingOf(c);
  const say = [];
  // the parts, when every one is a real component we can name
  let parts = partsOf(c);
  if (type === "pictographic") parts = null;
  if (parts && (parts.length < 2 || parts.some((p) => p.g === "？" || STROKE_ONLY.has(p.g) || !p.s.length || p.s.some((i) => i >= h.s.length)))) parts = null;
  const sem = ety?.semantic?.glyph ?? null, pho = ety?.phonetic?.glyph ?? null;
  if (parts) {
    parts = parts.map((p) => ({ ...p, ...partInfo(p.g), role: p.g === sem ? "meaning" : p.g === pho ? "sound" : null }));
    // a part we can't name is fine as the sound part (its sound is the point), not otherwise
    if (parts.some((p) => !p.m && p.role !== "sound")) parts = null;
  }
  if (parts) {
    // the flattened group's parts sit inside one of the top parts: name each by where it is only at the top level
    parts.forEach((p, i) => {
      const name = `${p.g}${p.p ? ` ${p.p}` : ""}`;
      const what = p.m ? `${name}: ${p.m}.` : `${name}.`;
      say.push({ k: "part", h: [i], t: p.where ? `${p.where}, ${what}` : i === 0 ? `First, ${what}` : i === parts.length - 1 ? `And ${what}` : `Then ${what}` });
    });
  }
  const hint = tidyHint(ety?.hint);
  const all = parts ? parts.map((_, i) => i) : null;
  // a hint about the traditional form says so (儿 comes from 兒); otherwise it may only name parts the character has
  const hintOk = hint.text && hint.text.length <= 70 && !/["“”]/.test(hint.text) && (hint.trad || names(hint.text, c));
  if (type === "pictographic") {
    const pic = hint.text?.replace(/^(a |the )?picture of /, "");
    if (hintOk && hint.trad) say.push({ k: "origin", h: null, t: pic !== hint.text ? `${c} comes from ${hint.trad}, a picture of ${pic}.` : `${c} comes from ${hint.trad}, a picture: ${hint.text}.` });
    else say.push({ k: "origin", h: null, t: !hintOk ? `${c} began as a picture.` : pic !== hint.text ? `${c} began as a picture of ${pic}.` : `${c} began as a picture: ${hint.text}.` });
    stats.picture++;
  } else if (type === "pictophonetic" && (sem || pho)) {
    // only parts the character still shows (边's sound part 臱 is gone from the simplified form)
    const has = inside(c), shows = (g) => g && (has.has(g) || has.has(SAME[g]));
    const S = shows(sem) ? sem : null, P = shows(pho) ? pho : null;
    const link = soundLink(readingOf(P) ?? partInfo(P).p ?? ety?.phonetic?.pinyin, cp);
    const soundT = !P ? null
      : link === "same" ? `${P} gives the sound: ${cp}.`
      : link === "tone" ? `${P} gives the sound, in another tone: ${cp}.`
      : link === "near" ? `${P} ${partInfo(P).p ?? ""} hints at the sound: ${cp}.`.replace("  ", " ")
      : `${P} once gave the sound.`;
    const semT = S ? `${S} gives the meaning` : null;
    if (S && S === P) say.push({ k: "origin", h: all, t: soundT.replace(" gives the sound", " gives both the meaning and the sound").replace(" once gave the sound", " gives the meaning, and once gave the sound") });
    else if (semT || soundT) say.push({ k: "origin", h: all, t: semT && soundT ? `${semT}; ${soundT}` : semT ? `${semT}.` : soundT });
    if (semT || soundT) stats.sound++;
  } else if (type === "ideographic" && hintOk && !SKIP_HINT.test(hint.text)) {
    let t = hint.trad ? `${c} comes from ${hint.trad}: ${hint.text}.` : /^to /.test(hint.text) ? `The idea: ${hint.text}.` : `Think of it as ${hint.text}.`;
    if (hint.soundAlso && names(hint.soundAlso, c)) t += ` ${hint.soundAlso} also gives the sound.`;
    say.push({ k: "origin", h: all, t });
  }
  // look-alikes, two at most, to tell it apart from
  const like = (x?.similar_glyphs ?? []).filter((g) => g !== c && /^[\u4e00-\u9fff]$/.test(g)).slice(0, 2);
  if (like.length) { say.push({ k: "like", h: null, t: `Don't mix it up with ${like.join(" or ")}.` }); stats.like++; }
  if (type) stats.etymology++;
  if (parts) stats.parts++;
  if (!say.length) { stats.none++; continue; }
  teach[c] = { type, parts: parts ? parts.map((p) => ({ g: p.g, p: p.p, m: p.m, role: p.role, s: p.s })) : [], say, like };
  if (process.env.TEACH_DUMP) console.log(`${c} ${cp} [${type ?? "-"}] ${parts ? parts.map((p) => `${p.g}(${p.s.length})`).join("+") : ""}\n  ${say.map((s) => s.t).join("\n  ")}`);
}
writeFileSync(here + "data/teach.json", JSON.stringify(teach));
const lv1 = hanzi.filter((h) => h.lv === 1).map((h) => h.c);
const n1 = (f) => lv1.filter((c) => teach[c] && f(teach[c])).length;
console.log(`data/teach.json: ${Object.keys(teach).length} of ${stats.chars} characters have something to say; etymology type ${stats.etymology}, parts ${stats.parts}, picture ${stats.picture}, sound line ${stats.sound}, look-alikes ${stats.like}, nothing ${stats.none}`);
console.log(`HSK 1 (${lv1.length}): something ${n1(() => true)}, parts ${n1((t) => t.parts.length)}, an origin line ${n1((t) => t.type)}`);
