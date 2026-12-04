# Cuts the Fusion Pixel 12px font (OFL) down to what the pixel game draws: every character and word of
# HSK 1-3, pinyin with tone marks, ASCII and a few symbols. Writes pixel/art/out/pixel12.ttf.
#   uv run --no-project --with fonttools python tools/pixel_font.py
import json
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "sources/fonts/fusion12/fusion-pixel-12px-proportional-zh_hans.ttf"
OUT = ROOT / "pixel/art/out/pixel12.ttf"
text = set()
for h in json.loads((ROOT / "data/hanzi.json").read_text()):
    text.add(h["c"])
for w in json.loads((ROOT / "data/words.json").read_text()):
    text.update(w["w"]); text.update(w["p"]); text.update(" ".join(w["en"]))
text.update(chr(c) for c in range(0x20, 0x7F))
text.update("āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜüÜı·…＿—–’‘“”封第难汉字道士一二三四五六七八九十百")  # ı: a toned i, drawn bare under its own mark
font = TTFont(SRC)
cmap = font.getBestCmap()
missing = sorted(c for c in text if ord(c) not in cmap and not c.isspace())
opts = subset.Options(); opts.layout_features = ["*"]; opts.name_IDs = ["*"]; opts.notdef_outline = True
s = subset.Subsetter(opts); s.populate(text="".join(text)); s.subset(font)
font.save(OUT)
print(f"{OUT.name}: {OUT.stat().st_size // 1024} KB, {len(text)} characters asked, missing: {''.join(missing[:40]) or 'none'}")
