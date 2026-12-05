# Splits the HSK characters into stages and picks each stage's words: data/stages.json, from data/hanzi.json and
# data/words.json (written by tools/build_data.py, which runs this at its end).
#   python3 tools/build_stages.py
import json, unicodedata
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data"
# Characters per stage: one lesson teaches them all, so a lesson stays short (four since 5 Dec 2026, eight before).
STAGE_SIZE = 4

hanzi = json.loads((OUT / "hanzi.json").read_text())
word_rows = json.loads((OUT / "words.json").read_text())
LEVELS = sorted({h["lv"] for h in hanzi})
chars = {h["c"]: h["lv"] for h in hanzi}
by_char = {h["c"]: h for h in hanzi}

def tone_of(marked):
    for ch in unicodedata.normalize("NFD", marked):
        if ch in "\u0304\u0301\u030c\u0300":
            return "\u0304\u0301\u030c\u0300".index(ch) + 1
    return 5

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

(OUT / "stages.json").write_text(json.dumps(stages, ensure_ascii=False, indent=1))
per = defaultdict(int)
for st in stages:
    per[st["level"]] += 1
print(f"{len(stages)} stages {dict(per)}, {STAGE_SIZE} characters each")
