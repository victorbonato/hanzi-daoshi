# Builds data/hanzi.json, data/words.json and data/stages.json for HSK 2025 levels 1–3.
#   python3 tools/build_data.py
# Sources (in sources/, not committed):
#   hsk30/whl/hsk30/data/hsk2025_*.tsv   HSK 2025 characters, words, writing characters (PyPI hsk30 0.2.1)
#   mmah/graphics.txt, mmah/dictionary.txt Make Me a Hanzi: stroke medians, glosses, decomposition
#   cedict/cedict.txt                      CC-CEDICT: word pinyin and glosses
import json, re, unicodedata
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC, OUT = ROOT / "sources", ROOT / "data"
HSK = SRC / "hsk30/whl/hsk30/data"
LEVELS = (1, 2, 3)
STAGE_SIZE = 8

def tsv(name):
    rows = (SRC / name).read_text().splitlines()[1:]
    return [r.split("\t") for r in rows if r.strip()]

chars = {c: int(lv) for c, lv in tsv("hsk30/whl/hsk30/data/hsk2025_chars.tsv") if int(lv) in LEVELS}
writing = {c: int(lv) for c, lv in tsv("hsk30/whl/hsk30/data/hsk2025_writing_chars.tsv")}
words = [(w, int(lv)) for w, lv in tsv("hsk30/whl/hsk30/data/hsk2025_words.tsv") if int(lv) in LEVELS]

# ---------------------------------------------------------------- pinyin
TONE = {"a": "āáǎà", "e": "ēéěè", "i": "īíǐì", "o": "ōóǒò", "u": "ūúǔù", "ü": "ǖǘǚǜ"}

def mark(syl):
    """cedict 'peng2' → ('péng', 2); neutral tone 5 → no mark."""
    m = re.fullmatch(r"([a-zü:]+)([1-5])", syl.lower())
    if not m:
        return syl, 0
    s, t = m.group(1).replace("u:", "ü").replace("v", "ü"), int(m.group(2))
    if t == 5:
        return s, 5
    for v in ("a", "e"):
        if v in s:
            return s.replace(v, TONE[v][t - 1], 1), t
    if "ou" in s:
        return s.replace("o", TONE["o"][t - 1], 1), t
    i = max(s.rfind(v) for v in "iouü")
    return s[:i] + TONE[s[i]][t - 1] + s[i + 1:], t

def tone_of(marked):
    for ch in unicodedata.normalize("NFD", marked):
        if ch in "̄́̌̀":
            return "̄́̌̀".index(ch) + 1
    return 5

# ---------------------------------------------------------------- CC-CEDICT
cedict = defaultdict(list)
LINE = re.compile(r"^(\S+) (\S+) \[([^\]]+)\] /(.+)/$")
for line in (SRC / "cedict/cedict.txt").read_text().splitlines():
    if line.startswith("#"):
        continue
    m = LINE.match(line)
    if m:
        cedict[m.group(2)].append((m.group(3), [d for d in m.group(4).split("/") if d]))

NOISE = re.compile(r"^(surname |variant of|old variant|see |used in |CL:|abbr\. for|\(old\)|\(archaic\)|\(Tw\)|Japanese variant|\(dialect\)|\(literary\))", re.I)

def clean(defs, n=2):
    keep = [re.sub(r"\s*\[[^\]]*\]", "", re.sub(r"\|[^\s\]\[,;)]+", "", d)).strip() for d in defs if not NOISE.match(d)]
    out = []
    for d in keep:
        d = re.sub(r"\s+", " ", d)
        if d and d not in out:
            out.append(d)
    return out[:n]

def join_pinyin(syls):
    """Syllables into one word, with an apostrophe before a, e or o after the first syllable: nǚ'ér."""
    out = syls[0] if syls else ""
    for s in syls[1:]:
        base = unicodedata.normalize("NFD", s)[:1]
        out += ("'" if base in "aeo" else "") + s
    return out

# Hand-fixed glosses where CC-CEDICT's senses don't fit a beginner prompt (character or word → senses).
OVERRIDES = json.loads((ROOT / "data/overrides.json").read_text()) if (ROOT / "data/overrides.json").exists() else {}

def best_entry(word):
    """The everyday reading: lowercase (not a proper noun), most real senses."""
    cands = [(py, defs) for py, defs in cedict.get(word, []) if not py[:1].isupper()]
    if not cands:
        cands = cedict.get(word, [])
    if not cands:
        return None
    return max(cands, key=lambda e: (len(clean(e[1], 99)), -e[0].count("5")))

# ---------------------------------------------------------------- Make Me a Hanzi
mmah_dict = {}
for line in (SRC / "mmah/dictionary.txt").read_text().splitlines():
    d = json.loads(line)
    mmah_dict[d["character"]] = d
medians = {}
for line in (SRC / "mmah/graphics.txt").read_text().splitlines():
    g = json.loads(line)
    if g["character"] in chars:
        # MMAH: 1024 box, y up, baseline at 900. recog.js: 109 box, y down.
        medians[g["character"]] = [[round(v, 1) for x, y in m for v in (x * 109 / 1024, (900 - y) * 109 / 1024)] for m in g["medians"]]

def parts(c):
    dec = mmah_dict.get(c, {}).get("decomposition", "")
    return [p for p in dec if p not in "⿰⿱⿲⿳⿴⿵⿶⿷⿸⿹⿺⿻？" and p != c]

# ---------------------------------------------------------------- characters
hanzi = []
missing = []
for c, lv in chars.items():
    if c not in medians:
        missing.append(c)
        continue
    md = mmah_dict.get(c, {})
    entry = best_entry(c)
    en = OVERRIDES.get(c) or (clean(entry[1], 3) if entry else [])
    if not en and md.get("definition"):
        en = [s.strip() for s in md["definition"].split(";")][:3]
    hanzi.append({
        "c": c, "lv": lv, "wr": writing.get(c), "p": md.get("pinyin", []), "en": en, "pt": [],
        "rad": md.get("radical"), "parts": parts(c), "s": medians[c],
    })
by_char = {h["c"]: h for h in hanzi}

# ---------------------------------------------------------------- words
word_rows = []
for w, lv in words:
    entry = best_entry(w)
    if not entry:
        continue
    syls = [mark(s) for s in entry[0].split()]
    if len(syls) != len(w) or not all(ch in by_char or ch not in chars for ch in w):
        continue
    word_rows.append({
        "w": w, "lv": lv, "p": join_pinyin([s for s, _ in syls]), "syl": [s for s, _ in syls], "tones": [t for _, t in syls],
        "en": OVERRIDES.get(w, clean(entry[1], 2)), "pt": [],
    })
by_word = {r["w"]: r for r in word_rows}

# ---------------------------------------------------------------- stages
def stages_for(level, start_index, known):
    """Components first, then characters used by more words, then fewer strokes; ~STAGE_SIZE per stage."""
    pool = [h for h in hanzi if h["lv"] == level]
    uses = defaultdict(int)
    for r in word_rows:
        if r["lv"] <= level:
            for ch in set(r["w"]):
                uses[ch] += 1
    order, placed = [], set(known)
    # Simple and useful first: few strokes, many words that use it.
    remaining = sorted(pool, key=lambda h: (len(h["s"]) + 2) / (1 + uses[h["c"]]) ** 0.5)
    while remaining:
        # The first character whose in-level components are already placed (or that has none pending).
        pick = next((h for h in remaining if all(p in placed or p not in chars or chars[p] != level for p in h["parts"])), remaining[0])
        order.append(pick)
        placed.add(pick["c"])
        remaining.remove(pick)
    n = max(1, round(len(order) / STAGE_SIZE))
    size = len(order) / n
    out = []
    for i in range(n):
        group = order[round(i * size):round((i + 1) * size)]
        out.append({"index": start_index + i, "level": level, "chars": "".join(h["c"] for h in group)})
    return out

stages, known = [], set()
for lv in LEVELS:
    s = stages_for(lv, len(stages) + 1, known)
    for st in s:
        known.update(st["chars"])
    stages.extend(s)

# Words for each stage: words at or below the level using the stage's characters, preferring words whose
# other characters are already learned (earlier stages or this one); up to 3 per character.
learned = set()
for st in stages:
    here = set(st["chars"])
    learned |= here
    chosen = []
    for ch in st["chars"]:
        cands = [r for r in word_rows if ch in r["w"] and r["lv"] <= st["level"]]
        cands.sort(key=lambda r: (not all(x in learned for x in r["w"]), len(r["w"]) == 1 and len(cands) > 1, r["lv"], len(r["w"])))
        for r in cands[:3]:
            if r["w"] not in [c["w"] for c in chosen]:
                chosen.append(r)
        if not cands:
            # A character with no word of its own at this level: the character alone.
            h = by_char[ch]
            p = h["p"][0] if h["p"] else ""
            chosen.append({"w": ch, "lv": st["level"], "p": p, "syl": [p], "tones": [tone_of(p)], "en": h["en"][:2], "pt": []})
    st["words"] = [{"w": r["w"], "p": r["p"], "syl": r["syl"], "tones": r["tones"], "en": r["en"], "t": [i for i, x in enumerate(r["w"]) if x in here]} for r in chosen]

OUT.mkdir(exist_ok=True)
(OUT / "hanzi.json").write_text(json.dumps(hanzi, ensure_ascii=False, separators=(",", ":")))
(OUT / "words.json").write_text(json.dumps(word_rows, ensure_ascii=False, separators=(",", ":")))
(OUT / "stages.json").write_text(json.dumps(stages, ensure_ascii=False, indent=1))
per = defaultdict(int)
for st in stages:
    per[st["level"]] += 1
print(f"{len(hanzi)} characters ({len(missing)} without strokes: {''.join(missing)}), {len(word_rows)} words, {len(stages)} stages {dict(per)}")
