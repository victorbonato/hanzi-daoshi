# Cuts EB Garamond (OFL) down to what the shadow theatre writes in English and pinyin: ASCII, toned vowels and a few
# marks, as three static woff2 files (upright 500 and 600, italic 400): pixel/art/out/th-serif-*.woff2.
#   uv run --no-project --with fonttools --with brotli python tools/serif_font.py
# The fonts come from https://github.com/google/fonts/tree/main/ofl/ebgaramond (EBGaramond[wght].ttf and
# EBGaramond-Italic[wght].ttf), kept in sources/fonts/ebgaramond.
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "sources/fonts/ebgaramond"
text = "".join(chr(c) for c in range(0x20, 0x7F)) + "āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜüÜ·…—–‘’“”×"
for name, src, wght in [("th-serif-500", "EBGaramond[wght].ttf", 500), ("th-serif-600", "EBGaramond[wght].ttf", 600), ("th-serif-italic", "EBGaramond-Italic[wght].ttf", 400)]:
    font = instancer.instantiateVariableFont(TTFont(SRC / src), {"wght": wght})
    opts = subset.Options(); opts.flavor = "woff2"; opts.layout_features = ["kern", "liga", "ccmp", "mark", "mkmk"]
    s = subset.Subsetter(opts); s.populate(text=text); s.subset(font)
    font.flavor = "woff2"; out = ROOT / f"pixel/art/out/{name}.woff2"; font.save(out)
    print(f"{out.name}: {out.stat().st_size // 1024} KB")
