# Cuts the thing props (thing:<character>) out of the generated sheets in raw/things/, writes out/th-thing-*.webp,
# things.json and things-sheet.png. Cutting and the bold outline follow the demo's puppets.py.
#   uv run --no-project --with pillow --with numpy --with scipy python things.py [--pieces]
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFont
from scipy import ndimage as nd
A = Path(__file__).resolve().parent; RAW = A / "raw/things"; OUT = A / "out"
KAI = A.parents[1] / "sources/fonts/wenkai/LXGWWenKai-Medium.ttf"

# character, file name, sheet, piece (reading order on the sheet), height on a 390-wide stage (the traveller is about
# 140; steam and tassels count, so a steaming bowl is taller than its bowl). The plain shi, ji, yi are 士 鸡 医 (people).
THINGS = [
    ("饭", "fan", "sheet-a", 0, 60), ("面", "mian", "sheet-a", 1, 60), ("菜", "cai", "sheet-a", 2, 50),
    ("包", "bao", "sheet-a", 3, 45), ("蛋", "dan", "sheet-a", 4, 40), ("苹", "ping", "sheet-a", 5, 40),
    ("水", "shui", "sheet-b", 0, 55), ("杯", "bei", "sheet-b", 1, 35), ("茶", "cha", "sheet-b", 2, 50),
    ("奶", "nai", "sheet-b", 3, 50), ("米", "mi", "sheet-b", 4, 55), ("果", "guo", "sheet-b", 5, 50),
    ("家", "jia", "sheet-c", 0, 140), ("房", "fang", "sheet-c", 1, 155), ("床", "chuang", "sheet-c", 2, 70),
    ("桌", "zhuo", "sheet-c", 3, 65), ("椅", "yi3", "sheet-c", 4, 75), ("市", "shi2", "sheet-c", 5, 120),
    ("电", "dian", "sheet-d", 0, 130), ("雨", "yu", "sheet-d", 1, 90), ("雪", "xue", "sheet-d", 2, 80),
    ("星", "xing", "sheet-d", 3, 70), ("道", "dao", "sheet-d", 4, 60),
    ("衣", "yi2", "sheet-e", 0, 65), ("服", "fu", "sheet-e", 1, 105), ("元", "yuan", "sheet-e", 2, 50),
    ("钱", "qian", "sheet-g", 0, 55), ("书", "shu", "sheet-e", 4, 50), ("号", "hao", "sheet-e", 5, 55),
    ("车", "che", "sheet-f", 0, 90), ("机", "ji2", "sheet-f", 1, 90), ("手", "shou", "sheet-f", 2, 100),
    ("口", "kou", "sheet-f", 3, 90), ("钟", "zhong", "sheet-f", 4, 80),
]
# props on each sheet. sheet-e's fourth (a string of coins) read as a necklace; sheet-g has two new designs of 钱
SHEETS = {"sheet-a": 6, "sheet-b": 6, "sheet-c": 6, "sheet-d": 5, "sheet-e": 6, "sheet-f": 5, "sheet-g": 2}
OPTS = {}  # per character, to override: {"holes": False}

def groups(im, n, thr=235, reach=90):
    """The n props on a sheet: its n largest connected regions, each with the small detached bits (sparks, drops,
    steam) nearest to it within `reach` px. Returned in reading order (rows top to bottom, then left to right)."""
    rgb = np.asarray(im.convert("RGB")); m = rgb.min(axis=2) < thr
    lab, k = nd.label(nd.binary_dilation(m, iterations=1)); lab = np.where(m, lab, 0)
    sizes = nd.sum(m, lab, range(1, k + 1)); seeds = np.argsort(sizes)[::-1][:n] + 1
    seedmap = np.where(np.isin(lab, seeds), lab, 0)
    dist, (iy, ix) = nd.distance_transform_edt(seedmap == 0, return_indices=True); near = seedmap[iy, ix]
    owner = np.zeros_like(lab)
    for j in range(1, k + 1):
        px = lab == j
        if j in seeds: owner[px] = j; continue
        d = np.where(px, dist, np.inf); y, x = np.unravel_index(np.argmin(d), d.shape)
        if d[y, x] <= reach and sizes[j - 1] >= 12: owner[px] = near[y, x]
    objs = {j: nd.find_objects((owner == j).astype(int))[0] for j in seeds}
    rows = []
    for j in sorted(seeds, key=lambda j: (objs[j][0].start + objs[j][0].stop) / 2):
        cy = (objs[j][0].start + objs[j][0].stop) / 2
        if rows and abs(cy - rows[-1][0]) < im.height * 0.22: rows[-1][1].append(j)
        else: rows.append([cy, [j]])
    out = []
    for j in [j for _, r in rows for j in sorted(r, key=lambda j: objs[j][1].start)]:
        a = rgb.copy(); a[(lab > 0) & (owner != j)] = 255
        sl = objs[j]; a = np.pad(a, ((10, 10), (10, 10), (0, 0)), constant_values=255)  # white margin, even at the sheet's edge
        out.append(Image.fromarray(a[sl[0].start:sl[0].stop + 20, sl[1].start:sl[1].stop + 20]))
    return out

def cut(im, thr=228, holes=True):
    a = np.asarray(im.convert("RGB")).astype(np.int16); m = a.min(axis=2)
    lab, _ = nd.label(m >= thr)
    edge = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])); edge = edge[edge > 0]
    bg = np.isin(lab, edge)
    if holes:  # big, wide pure-white gaps the outline closes off (inside a handle, between chair legs) are background
        # too; the lace holes are narrower and stay
        hl, k = nd.label((m >= 244) & ~bg); sizes = nd.sum(np.ones_like(m), hl, range(1, k + 1))
        rad = nd.maximum(nd.distance_transform_edt(hl > 0), hl, range(1, k + 1))
        big = [i + 1 for i in range(k) if sizes[i] >= 0.0016 * m.size and rad[i] >= 13]
        if big: bg |= nd.binary_dilation(np.isin(hl, big), iterations=1) & (m >= 228)
    rim = (~bg) & nd.binary_dilation(bg)
    al = np.where(bg, 0.0, 1.0); al[rim] = 1 - np.clip((m[rim] - 170) / 85, 0, 1) * 0.7
    out = Image.fromarray(np.concatenate([a.astype(np.uint8), (al * 255).astype(np.uint8)[..., None]], axis=2), "RGBA")
    return out.crop(out.getbbox())

def shrink(im, side):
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

def sheet(items, path, cols=7, k=1.6, cell=(250, 300)):
    """Preview: pieces on a lit-screen colour at height x k (or smaller to fit their cell), labelled."""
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

def contact(items, path, trav=None, cols=7, cw=250, ch=280, k=1.5):
    """things-sheet.png: every prop large with its character and stage height, then all of them at their stage size
    next to the traveller."""
    big, small = ImageFont.truetype(str(KAI), 40), ImageFont.truetype(str(KAI), 22); W = cols * cw
    rows = -(-len(items) // cols); lines, line, x = [], [], 0; tw = trav.width * 146 * k / trav.height if trav else 0
    for c, im, height in items:  # wrap the stage rows, each starting with the traveller
        w = im.width * height * k / im.height
        if line and x + w + 24 > W - tw - 40: lines.append(line); line, x = [], 0
        line.append((c, im, height)); x += w + 24
    lines.append(line); sh = 155 * k + 50
    img = Image.new("RGB", (W, rows * ch + len(lines) * round(sh) + 20), (233, 196, 128)); d = ImageDraw.Draw(img)
    for n, (c, im, height) in enumerate(items):
        x, y = (n % cols) * cw, (n // cols) * ch
        d.rectangle((x, y, x + cw - 1, y + ch - 1), outline=(190, 140, 80))
        s = min((cw - 24) / im.width, (ch - 70) / im.height); p = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
        img.paste(p, (x + (cw - p.width) // 2, y + 12 + (ch - 70 - p.height) // 2), p)
        d.text((x + cw // 2, y + ch - 32), c, font=big, fill=(120, 20, 10), anchor="mm")
        d.text((x + cw - 12, y + ch - 22), str(height), font=small, fill=(140, 90, 40), anchor="rm")
    y0 = rows * ch + 10
    for r, line in enumerate(lines):
        floor = y0 + round(sh) * (r + 1) - 34; d.line((0, floor, W, floor), fill=(150, 100, 50), width=2); x = 20
        if trav:
            p = trav.resize((round(tw), round(146 * k)), Image.LANCZOS); img.paste(p, (x, floor - p.height), p); x += p.width + 30
        for c, im, height in line:
            p = im.resize((max(1, round(im.width * height * k / im.height)), round(height * k)), Image.LANCZOS)
            img.paste(p, (x, floor - p.height), p); d.text((x + p.width // 2, floor + 16), c, font=small, fill=(120, 20, 10), anchor="mm"); x += p.width + 24
    img.save(path)

if __name__ == "__main__":
    cache = {}
    def pieces_of(s):
        if s not in cache: cache[s] = groups(Image.open(RAW / f"{s}.png"), SHEETS[s])
        return cache[s]
    if "--pieces" in sys.argv:  # numbered previews to check the reading order
        for s in SHEETS:
            ps = pieces_of(s); print(s, len(ps), [p.size for p in ps])
            prev = [(str(i), p.convert("RGBA"), 60) for i, p in enumerate(ps)]
            sheet(prev, f"/tmp/th-things/pieces-{s}.png", cols=6, k=2.5, cell=(200, 220))
        sys.exit()
    man = {"puppets": {}}; items = []
    for c, py, s, i, height in THINGS:
        o = OPTS.get(c, {}); p = pieces_of(s)[i]
        im = bold(shrink(cut(p, holes=o.get("holes", True)), 508))
        f = f"th-thing-{py}.webp"; im.save(OUT / f, quality=88, method=6)
        man["puppets"][f"thing:{c}"] = {"file": f, "w": im.width, "h": im.height, "height": height}
        items.append((c, im, height)); print(c, f, im.size)
    (A / "things.json").write_text(json.dumps(man, ensure_ascii=False, indent=1) + "\n")
    tr = OUT / "th-npc-traveller.webp"  # the scenes agent's strip; its first frame (332 wide) is the walk
    try: t = Image.open(tr).convert("RGBA"); trav = t.crop((0, 0, 332, t.height))
    except OSError: trav = None
    contact(items, A / "things-sheet.png", trav)
