# Cuts LXGW WenKai (OFL, a clear 楷 font) down to the characters of HSK 1-3, for the hanzi on demon labels:
# they are drawn at the screen's full resolution over the pixel art, since a 12-pixel glyph is too small for
# characters like 边 or 書. Writes pixel/art/out/kai.woff2.
#   uv run --no-project --with fonttools --with brotli python tools/kai_font.py
# The font comes from https://github.com/lxgw/LxgwWenKai (release v1.530, LXGWWenKai-Medium.ttf),
# kept in sources/fonts/wenkai.
import json
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "sources/fonts/wenkai/LXGWWenKai-Medium.ttf"
OUT = ROOT / "pixel/art/out/kai.woff2"
text = set()
for h in json.loads((ROOT / "data/hanzi.json").read_text()):
    text.add(h["c"])
for w in json.loads((ROOT / "data/words.json").read_text()):
    text.update(w["w"])
# what the 学堂's master names: the parts, traditional forms and look-alikes in data/teach.json, and his own lines
teach = ROOT / "data/teach.json"
if teach.exists():
    for t in json.loads(teach.read_text()).values():
        for s in t["say"]:
            text.update(ch for ch in s["t"] if ord(ch) > 0x2E7F)
text.update("学堂认字源笔顺描红默写考试下课很好会了象形意声")
# the shadow theatre's sung lines (data/theatre.json) and its own words: acts, places, the summon seal, the demon
theatre = ROOT / "data/theatre.json"
if theatre.exists():
    for e in json.loads(theatre.read_text())["chars"].values():
        if e.get("line"): text.update(ch for ch in e["line"]["zh"] if ord(ch) > 0x2E7F)
text.update("第幕召完灯灭河妖皮影戏开演谢渡口沼泽山洞路树林村·，。！？、：；“”‘’…—")
font = TTFont(SRC)
missing = sorted(c for c in text if ord(c) not in font.getBestCmap())
opts = subset.Options(); opts.flavor = "woff2"; opts.layout_features = ["*"]; opts.notdef_outline = True
s = subset.Subsetter(opts); s.populate(text="".join(text)); s.subset(font)
font.flavor = "woff2"
font.save(OUT)
print(f"{OUT.name}: {OUT.stat().st_size // 1024} KB, {len(text)} characters, missing: {''.join(missing) or 'none'}")
