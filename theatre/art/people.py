# Cuts the people and animal puppets (thing:<character>) out of the generated sheets in raw/people/, writes
# out/th-thing-*.webp, people.json and people-sheet.png. Cutting and the bold outline follow the demo's puppets.py.
# Every puppet faces right, like the traveller.
#   uv run --no-project --with pillow --with numpy --with scipy python people.py [--pieces]
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFont
from scipy import ndimage as nd
A = Path(__file__).resolve().parent; RAW = A / "raw/people"; OUT = A / "out"
KAI = A.parents[1] / "sources/fonts/wenkai/LXGWWenKai-Medium.ttf"

# character, file name, sheet, piece index (left to right), stage height of the figure itself (the traveller is about
# 140), and the share of the cut-out's height that figure takes when a prop rises above the head (a pick, a staff)
PEOPLE = [
    ("人", "ren", "people-a", 0, 140, 1), ("士", "shi", "people-a", 1, 145, 1), ("工", "gong", "people-a", 2, 140, 0.98),
    ("医", "yi", "people-a", 3, 138, 1), ("商", "shang", "people-a", 4, 138, 1),
    ("男", "nan", "people-b", 0, 148, 1), ("爸", "ba", "people-b", 1, 150, 1), ("哥", "ge", "people-b", 2, 140, 1),
    ("师", "shi3", "people-b", 3, 140, 1), ("友", "you", "people-b", 4, 140, 1),
    ("女", "nv", "people-c", 0, 135, 1), ("妈", "ma", "people-c", 1, 137, 1), ("姐", "jie", "sister", 0, 130, 1),
    ("儿", "er", "children", 0, 100, 1), ("弟", "di", "children", 1, 85, 1), ("妹", "mei", "children", 2, 95, 1),
    ("孩", "hai", "children", 3, 90, 1),
    ("牛", "niu", "animals-a", 0, 110, 1), ("鸡", "ji", "animals-a", 1, 55, 1), ("狗", "gou", "dog", 0, 62, 1),
    ("猫", "mao", "animals-b", 1, 52, 1),
]
SHEETS = {"people-a": 5, "people-b": 5, "people-c": 3, "children": 4, "animals-a": 2, "animals-b": 2, "sister": 2, "dog": 2}
OPTS = {}  # per character: {"sheet": ..., "piece": ..., "holes": False}
PX = 3.2  # pixels per stage unit, as in the traveller (th-npc-traveller), so the outline is equally thick on every puppet

def pieces(im, n, gap=12, thr=235):
    """The n biggest puppets on a sheet, left to right; bits closer than `gap` px (a loose rod, a ribbon) stay with them."""
    pad = Image.new("RGB", (im.width + 40, im.height + 40), "white"); pad.paste(im.convert("RGB"), (20, 20)); im = pad
    m = np.asarray(im).min(axis=2) < thr
    lab, k = nd.label(nd.binary_dilation(m, iterations=gap)); lab = np.where(m, lab, 0)
    sizes = nd.sum(m, lab, range(1, k + 1)); objs = nd.find_objects(lab)
    keep = sorted(np.argsort(sizes)[::-1][:n], key=lambda i: objs[i][1].start); out = []
    for i in keep:
        a = np.asarray(im.convert("RGB")).copy(); a[(lab > 0) & (lab != i + 1)] = 255
        sl = objs[i]; out.append(Image.fromarray(a).crop((max(0, sl[1].start - 10), max(0, sl[0].start - 10), sl[1].stop + 10, sl[0].stop + 10)))
    return out

def cut(im, thr=228, holes=True):
    a = np.asarray(im.convert("RGB")).astype(np.int16); m = a.min(axis=2)
    lab, _ = nd.label(m >= thr)
    edge = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])); edge = edge[edge > 0]
    bg = np.isin(lab, edge)
    if holes:  # big pure-white gaps the outline closes off (between the legs, inside an arm) are background too
        hl, k = nd.label((m >= 244) & ~bg); sizes = nd.sum(np.ones_like(m), hl, range(1, k + 1))
        big = [i + 1 for i in range(k) if sizes[i] >= 0.0016 * m.size]
        if big: bg |= nd.binary_dilation(np.isin(hl, big), iterations=1) & (m >= 228)
    rim = (~bg) & nd.binary_dilation(bg)
    al = np.where(bg, 0.0, 1.0); al[rim] = 1 - np.clip((m[rim] - 170) / 85, 0, 1) * 0.7
    out = Image.fromarray(np.concatenate([a.astype(np.uint8), (al * 255).astype(np.uint8)[..., None]], axis=2), "RGBA")
    return out.crop(out.getbbox())

def scale(im, side):
    s = side / max(im.size)
    return im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS) if s < 1 else im

def bold(im, px=4):
    rgb = ImageEnhance.Color(ImageEnhance.Contrast(im.convert("RGB")).enhance(1.22)).enhance(1.3)
    im = Image.merge("RGBA", (*rgb.split(), im.getchannel("A")))
    pad = px + 2; big = Image.new("RGBA", (im.width + 2 * pad, im.height + 2 * pad), (0, 0, 0, 0)); big.paste(im, (pad, pad))
    a = np.asarray(big.getchannel("A")) > 60
    ring = nd.binary_dilation(a, structure=nd.generate_binary_structure(2, 1), iterations=px) & ~a
    soft = nd.binary_dilation(ring, iterations=1) & ~a & ~ring
    line = np.zeros((*a.shape, 4), np.uint8); line[ring] = (22, 10, 4, 255); line[soft] = (22, 10, 4, 110)
    out = Image.fromarray(line, "RGBA"); out.alpha_composite(big); return out

def sheet(items, path, cols=8, k=1.6, cell=(250, 300)):
    """Contact sheet on a lit-screen colour, every puppet at its stage height (x k) with its character; the traveller first."""
    font = ImageFont.truetype(str(KAI), 40); cw, ch = cell; rows = -(-len(items) // cols)
    img = Image.new("RGB", (cols * cw, rows * ch), (233, 196, 128)); d = ImageDraw.Draw(img)
    for n, (c, im, height) in enumerate(items):
        x, y = (n % cols) * cw, (n // cols) * ch
        d.rectangle((x, y, x + cw - 1, y + ch - 1), outline=(190, 140, 80))
        h = height * k; w = im.width * h / im.height
        if w > cw - 16: w, h = cw - 16, (cw - 16) * im.height / im.width
        p = im.resize((max(1, round(w)), max(1, round(h))), Image.LANCZOS)
        img.paste(p, (x + (cw - p.width) // 2, y + ch - 56 - p.height), p)
        d.text((x + cw // 2, y + ch - 30), c, font=font, fill=(120, 20, 10), anchor="mm")
    img.save(path)

if __name__ == "__main__":
    cache = {}
    def pieces_of(s):
        if s not in cache: cache[s] = pieces(Image.open(RAW / f"{s}.png"), SHEETS[s])
        return cache[s]
    if "--pieces" in sys.argv:  # numbered previews to check the order
        Path("/tmp/th-people").mkdir(exist_ok=True)
        for s in SHEETS:
            if not (RAW / f"{s}.png").exists(): continue
            ps = pieces_of(s); print(s, len(ps), [p.size for p in ps])
            sheet([(str(i), p.convert("RGBA"), 120) for i, p in enumerate(ps)], f"/tmp/th-people/pieces-{s}.png", cols=6, k=2.5, cell=(240, 360))
        sys.exit()
    man = {"puppets": {}}; items = []
    trav = OUT / "th-npc-traveller.webp"  # a strip of two poses; the first is walking
    if trav.exists():
        t = Image.open(trav).convert("RGBA"); items.append(("行", t.crop((0, 0, t.width // 2, t.height)), 142))
    for c, py, s, i, body, share in PEOPLE:
        o = OPTS.get(c, {}); s = o.get("sheet", s)
        if not (RAW / f"{s}.png").exists(): print(c, "no sheet", s); continue
        p = pieces_of(s)[o.get("piece", i)]
        im = cut(p, holes=o.get("holes", True)); height = round(body / share)
        im = bold(scale(im, min(508, max(300, PX * height * max(im.size) / im.height))))
        f = f"th-thing-{py}.webp"; im.save(OUT / f, quality=88, method=6)
        man["puppets"][f"thing:{c}"] = {"file": f, "w": im.width, "h": im.height, "height": height, "faces": "right"}
        items.append((c, im, height)); print(c, f, im.size, height)
    (A / "people.json").write_text(json.dumps(man, ensure_ascii=False, indent=1) + "\n")
    sheet(items, A / "people-sheet.png")
