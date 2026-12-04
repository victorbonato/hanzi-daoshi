# The scenes group: the lit screens, the stage overlays, the NPCs and the obstacle props, into out/th-*.webp, and
# their manifest scenes.json. Puppets are cut like the demo's puppets.py (only white reaching the edge is
# background, big enclosed white gaps too; livelier colour and a 4 px dark outline); poses are equal-width strips.
#   uv run --no-project --with pillow --with numpy --with scipy python theatre/art/scenes.py
import json, os, shutil
from pathlib import Path
import numpy as np
from PIL import Image, ImageEnhance
from scipy import ndimage as nd

H = Path(__file__).resolve().parent; OUT = H / "out"; RAW = H / "raw" / "scenes"; OUT.mkdir(exist_ok=True)
ART = Path(os.environ.get("HD_ARTIFACTS", H.parents[2] / "artifacts"))  # the theatre demo and mockups, kept outside this repo
DEMO = ART / "hanzi-daoshi-theatre-demo" / "a"; MOCK = ART / "hanzi-daoshi-shadow-theatre" / "mockup" / "a"
INK = ART / "hanzi-daoshi-ink-shadow" / "art"; TH = ART / "hanzi-daoshi-shadow-theatre" / "art"
SW = 780  # screens: a 390-wide stage at 2x

def cut(im, thr=228, holes=0.0016):
    a = np.asarray(im.convert("RGB")).astype(np.int16); m = a.min(axis=2)
    lab, _ = nd.label(m >= thr)
    edge = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])); edge = edge[edge > 0]
    bg = np.isin(lab, edge)
    hl, k = nd.label((m >= 244) & ~bg); sizes = nd.sum(np.ones_like(m), hl, range(1, k + 1))
    big = [i + 1 for i in range(k) if sizes[i] >= holes * m.size]
    if big: bg |= nd.binary_dilation(np.isin(hl, big), iterations=1) & (m >= 228)
    rim = (~bg) & nd.binary_dilation(bg)
    al = np.where(bg, 0.0, 1.0); al[rim] = 1 - np.clip((m[rim] - 170) / 85, 0, 1) * 0.7
    out = Image.fromarray(np.concatenate([a.astype(np.uint8), (al * 255).astype(np.uint8)[..., None]], axis=2), "RGBA")
    return out.crop(out.getbbox())

def bold(im, px=4):
    rgb = ImageEnhance.Color(ImageEnhance.Contrast(im.convert("RGB")).enhance(1.22)).enhance(1.3)
    im = Image.merge("RGBA", (*rgb.split(), im.getchannel("A")))
    pad = px + 2; big = Image.new("RGBA", (im.width + 2 * pad, im.height + 2 * pad), (0, 0, 0, 0)); big.paste(im, (pad, pad))
    a = np.asarray(big.getchannel("A")) > 60
    ring = nd.binary_dilation(a, structure=nd.generate_binary_structure(2, 1), iterations=px) & ~a
    soft = nd.binary_dilation(ring, iterations=1) & ~a & ~ring
    line = np.zeros((*a.shape, 4), np.uint8); line[ring] = (22, 10, 4, 255); line[soft] = (22, 10, 4, 110)
    out = Image.fromarray(line, "RGBA"); out.alpha_composite(big); return out

def scale(im, s): return im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS) if s < 1 else im

def columns(im, n, thr=235, minpx=3):
    """Splits a sheet into n pieces at its widest white column gaps."""
    m = np.asarray(im.convert("L")) < thr; cols = m.sum(axis=0) >= minpx; runs = []; x = 0
    while x < len(cols):
        if cols[x]:
            s = x
            while x < len(cols) and cols[x]: x += 1
            runs.append([s, x])
        x += 1
    while len(runs) > n:
        gaps = [runs[i + 1][0] - runs[i][1] for i in range(len(runs) - 1)]; i = int(np.argmin(gaps)); runs[i:i + 2] = [[runs[i][0], runs[i + 1][1]]]
    return [im.crop((max(0, s - 8), 0, min(im.width, e + 8), im.height)) for s, e in runs]

def keep_main(im, thr=235, near=0.02):
    """Whites out specks and stray marks that aren't attached to the piece's largest region."""
    a = np.asarray(im.convert("RGB")).copy(); m = a.min(axis=2) < thr; lab, k = nd.label(m, structure=np.ones((3, 3)))
    if k <= 1: return im
    sizes = nd.sum(m, lab, range(1, k + 1)); main = lab == int(np.argmax(sizes)) + 1
    zone = nd.binary_dilation(main, iterations=max(4, int(near * max(a.shape))))
    for j in range(k):
        reg = lab == j + 1
        if sizes[j] < 0.002 * sizes.max() or not (reg & zone).any(): a[reg] = 255
    return Image.fromarray(a)

def strip(frames, anchors=None):
    """Equal frames side by side, feet on the bottom, each anchored (default: its alpha centroid) on the frame's centre."""
    cx = []
    for i, f in enumerate(frames):
        if anchors and anchors[i] is not None: cx.append(anchors[i] * f.width); continue
        al = np.asarray(f.getchannel("A")).astype(np.float64); cx.append((al.sum(axis=0) * np.arange(f.width)).sum() / al.sum())
    half = max(max(c, f.width - c) for c, f in zip(cx, frames)); fw = int(np.ceil(2 * half)); fh = max(f.height for f in frames)
    out = Image.new("RGBA", (fw * len(frames), fh), (0, 0, 0, 0))
    for i, (f, c) in enumerate(zip(frames, cx)): out.alpha_composite(f, (i * fw + round(half - c), fh - f.height))
    return out, fw

MAN = {"screens": {}, "puppets": {}}

def screen(name, src, floor, spots, copy=False):
    dst = OUT / f"th-{name}.webp"
    if copy: shutil.copyfile(src, dst)
    else:
        im = Image.open(src).convert("RGB"); im = im.resize((SW, round(im.height * SW / im.width)), Image.LANCZOS) if im.width != SW else im
        im.save(dst, quality=86, method=6)
    w, h = Image.open(dst).size
    MAN["screens"][name] = {"file": dst.name, "w": w, "h": h, "floor": round(floor / h, 3), "spots": spots}

def puppet(key, file, height, poses=None, src=None, im=None, **extra):
    dst = OUT / file
    if src is not None: shutil.copyfile(src, dst)
    else: im.save(dst, quality=88, method=6)
    w, h = Image.open(dst).size
    e = {"file": file, "w": w // len(poses) if poses else w, "h": h, "height": height}
    if poses: e["poses"] = {p: i for i, p in enumerate(poses)}
    MAN["puppets"][key] = {**e, **extra}

# ---------------------------------------------------------------------------------------- existing art
# screens: river, river-ice and cave as the demo ships them; the marsh from the mockup. floor and spots in the
# screen's own pixels, measured on the pictures (the demo's traveller stands at 1226 on the river, 1195 in the cave).
screen("river", DEMO / "river.webp", 1226, {"left": [152, 1226], "boat": [584, 1294], "water": [430, 1250], "right": [680, 1088]}, copy=True)
screen("river-ice", DEMO / "river-ice.webp", 1226, {"left": [152, 1226], "boat": [584, 1294], "water": [430, 1250], "right": [680, 1088]}, copy=True)
screen("cave", DEMO / "cave.webp", 1195, {"left": [152, 1195], "mid": [400, 1200], "right": [600, 1185], "exit": [712, 1118]}, copy=True)
screen("marsh", MOCK / "marsh.png", 1214, {"left": [152, 1214], "causeway": [390, 1330], "water": [420, 1250], "right": [680, 1092]})

# full-stage overlays (780 x 1688 = the 390 x 844 stage at 2x)
puppet("frame", "th-frame.webp", 844, src=DEMO / "frame.webp", overlay=True)
puppet("curtains", "th-curtains.webp", 844, src=DEMO / "curtains.webp", overlay=True)

# single puppets as the demo ships them; heights from the demo's drawn sizes
puppet("npc:ferryman", "th-npc-ferryman.webp", 148, src=DEMO / "ferryman.webp")
puppet("npc:demon", "th-npc-demon.webp", 480, src=DEMO / "demon.webp")
puppet("thing:日", "th-thing-ri.webp", 100, src=DEMO / "sun.webp")
puppet("thing:月", "th-thing-yue.webp", 100, src=DEMO / "moon.webp")
puppet("thing:火", "th-thing-huo.webp", 110, src=DEMO / "flames.webp")
MAN["puppets"]["prop:flames"] = {**MAN["puppets"]["thing:火"]}
# the demo's carp has one stray speck beside its mouth
carp = Image.open(DEMO / "carp.webp").convert("RGBA"); al = np.asarray(carp.getchannel("A")); lab, k = nd.label(al > 0, structure=np.ones((3, 3)))
main = lab == int(np.argmax(nd.sum(al > 0, lab, range(1, k + 1)))) + 1; carp.putalpha(Image.fromarray(np.where(main, al, 0).astype(np.uint8)))
puppet("prop:carp", "th-prop-carp.webp", 420, im=carp)
# the causeway: a long prop across the marsh, kept wide enough to span the stage at 2x
cw = cut(Image.open(TH / "road.png")); cw = bold(scale(cw, 748 / cw.width))
puppet("prop:causeway", "th-prop-causeway.webp", round(372 * cw.height / cw.width), im=cw)

# ---------------------------------------------------------------------------------------- new art (raw/scenes)
# Sizes: a puppet's `height` is its frame's height on the 390-wide stage. Each sheet is scaled once (all its poses
# alike) to about DENS px per stage unit, at most LONG px on a frame's long side.
DENS, LONG = 3.2, 520

def npc(key, src, poses, ref, keep=True):
    """ref = (figure height in the sheet's px, head to feet, in the reference pose; that figure's height on stage)."""
    sheet = Image.open(src).convert("RGB"); fig_px, fig_stage = ref
    ps = [cut(keep_main(p) if keep else p) for p in columns(sheet, len(poses))]
    s = min(DENS * fig_stage / fig_px, LONG / max(max(p.size) for p in ps))
    im, fw = strip([bold(scale(p, s)) for p in ps])
    puppet(key, f"th-{key.replace(':', '-')}.webp", round(fig_stage * im.height / (fig_px * s)), poses=poses, im=im)

def prop(key, im, height, long=LONG, holes=0.0016):
    p = cut(im, holes=holes); s = min(DENS * height / p.height, long / max(p.size)); p = bold(scale(p, s))
    puppet(key, f"th-{key.replace(':', '-')}.webp", height, im=p)

# the traveller re-cut from the original sheet, both poses at one scale (the demo shrank them apart)
npc("npc:traveller", INK / "traveller.png", ["walk", "joy"], (900, 140))
npc("npc:child", RAW / "child.png", ["sad", "happy"], (900, 92))
npc("npc:oldwoman", RAW / "oldwoman.png", ["needy", "happy"], (905, 128))
npc("npc:porter", RAW / "porter.png", ["tired", "happy"], (830, 140))
npc("npc:guard", RAW / "guard.png", ["asleep", "standing", "aside"], (820, 150))

wolf, spirit = columns(Image.open(RAW / "beasts.png").convert("RGB"), 2)
prop("prop:wolf", keep_main(wolf), 90); prop("prop:spirit", keep_main(spirit), 96)
boulder, sign, cloud = columns(Image.open(RAW / "props.png").convert("RGB"), 3)
# the boulder's lace holes are large for its size: they stay leather, not gaps
prop("prop:boulder", keep_main(boulder), 110, holes=0.02); prop("prop:signpost", keep_main(sign), 150); prop("prop:stormcloud", cloud, 170)
# the wall of fire spans most of the stage, so like the causeway it keeps a stage-wide size at 2x
prop("prop:firewall", Image.open(RAW / "firewall.png").convert("RGB"), 96, long=760)

# new screens, measured on the 780-wide pictures: the street, the road and the path run along the bottom
screen("village", RAW / "village.png", 1335, {"left": [150, 1335], "npc": [470, 1335], "guard": [530, 1338], "gate": [657, 1298], "right": [600, 1340]})
screen("mountain", RAW / "mountain.png", 1335, {"left": [150, 1335], "mid": [360, 1335], "foot": [450, 1338], "cliff": [660, 1000], "pass": [300, 1085], "sky": [390, 420]})
screen("forest", RAW / "forest.png", 1340, {"left": [150, 1340], "mid": [460, 1340], "right": [640, 1345]})

# one entry per line
j = lambda o: json.dumps(o, ensure_ascii=False, separators=(", ", ": "))
(H / "scenes.json").write_text("{\n" + ",\n".join(f' "{sec}": {{\n' + ",\n".join(f"  {j(k)}: {j(v)}" for k, v in MAN[sec].items()) + "\n }" for sec in MAN) + "\n}\n")
for k, v in {**MAN["screens"], **MAN["puppets"]}.items(): print(k, v["file"], v["w"], v["h"], v.get("height", ""), v.get("floor", ""))

# ---------------------------------------------------------------------------------------- contact sheet
# Each screen on the 390-wide stage with its spots, the traveller on its floor and one of its obstacles; then every
# puppet frame at 1.5x its stage height.
def sheet():
    from PIL import ImageDraw, ImageFont
    font = lambda n: ImageFont.truetype("/usr/share/fonts/noto-cjk/NotoSansCJK-Regular.ttc", n)
    P = MAN["puppets"]
    def frame(key, i=0):
        v = P[key]; im = Image.open(OUT / v["file"]).convert("RGBA"); return im.crop((i * v["w"], 0, (i + 1) * v["w"], v["h"]))
    def put(c, key, x, y, k=1.0, i=0):
        f = frame(key, i); h = round(P[key]["height"] * k); f = f.resize((max(1, round(f.width * h / f.height)), h), Image.LANCZOS)
        c.alpha_composite(f, (round(x - f.width / 2), round(y - f.height)))
    cast = {"river": [("npc:ferryman", "boat", 0)], "cave": [("thing:火", "mid", 0)], "marsh": [("prop:causeway", "causeway", 0)],
            "village": [("npc:guard", "guard", 0)], "mountain": [("prop:signpost", "mid", 0), ("prop:stormcloud", "sky", 0)],
            "forest": [("prop:wolf", "mid", 0)]}
    cards = []
    for name, v in MAN["screens"].items():
        c = Image.open(OUT / v["file"]).convert("RGBA").resize((390, round(v["h"] / 2)), Image.LANCZOS); d = ImageDraw.Draw(c)
        for key, spot, i in cast.get(name, []): x, y = v["spots"][spot]; put(c, key, x / 2, y / 2 + (P[key]["height"] / 2 if spot == "sky" else 0), i=i)
        if name == "marsh": put(c, "npc:traveller", v["spots"]["causeway"][0] / 2 + 20, v["spots"]["causeway"][1] / 2 - 28)
        else: x, y = v["spots"]["left"]; put(c, "npc:traveller", x / 2, y / 2)
        d.line([(0, v["floor"] * c.height), (390, v["floor"] * c.height)], fill=(0, 160, 255), width=1)
        for s, (x, y) in v["spots"].items():
            d.ellipse([x / 2 - 4, y / 2 - 4, x / 2 + 4, y / 2 + 4], fill=(255, 0, 160), outline=(255, 255, 255)); d.text((x / 2 + 6, y / 2 - 18), s, font=font(13), fill=(120, 0, 70))
        d.text((8, 8), f"{name}  floor {v['floor']}", font=font(20), fill=(70, 30, 10)); cards.append(c)
    items = []
    for key, v in P.items():
        if v.get("overlay"): continue
        for i, pose in enumerate(v.get("poses") or [""]):
            f = frame(key, i); h = round(v["height"] * 1.5); items.append((f"{key} {pose}".strip() + f"  ({v['height']})", f.resize((round(f.width * h / f.height), h), Image.LANCZOS)))
    W = 7 * 400 + 10; rows, row, x = [], [], 10; slot = lambda t, f: round(max(f.width, font(18).getlength(t))) + 24
    for t, f in items:
        if x + slot(t, f) > W - 10 and row: rows.append(row); row, x = [], 10
        row.append((t, f)); x += slot(t, f)
    rows.append(row)
    ov = [Image.open(OUT / P[k]["file"]).convert("RGBA").resize((390, 844), Image.LANCZOS) for k in ("frame", "curtains")]
    Hh = 30 + max(c.height for c in cards) + 30 + sum(max(f.height for _, f in r) + 50 for r in rows) + 844 + 40
    out = Image.new("RGBA", (W, Hh), (52, 40, 32, 255)); d = ImageDraw.Draw(out)
    for j, c in enumerate(cards): out.alpha_composite(c, (10 + j * 400, 30))
    y = 30 + max(c.height for c in cards) + 30
    for r in rows:
        rh = max(f.height for _, f in r); x = 10
        for t, f in r: out.alpha_composite(f, (x, y + rh - f.height)); d.text((x, y + rh + 6), t, font=font(18), fill=(250, 230, 200)); x += slot(t, f)
        y += rh + 50
    stage = Image.open(OUT / MAN["screens"]["river"]["file"]).convert("RGBA").resize((390, 693), Image.LANCZOS)
    for j, o in enumerate(ov):
        bg = Image.new("RGBA", (390, 844), (30, 20, 14, 255)); bg.alpha_composite(stage, (0, 95)); bg.alpha_composite(o); out.alpha_composite(bg, (10 + j * 400, y))
        d.text((10 + j * 400, y + 848), ["frame (overlay)", "curtains (overlay)"][j], font=font(18), fill=(250, 230, 200))
    out.convert("RGB").save(H / "scenes-sheet.png", optimize=True)

sheet()
