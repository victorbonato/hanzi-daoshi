# Turns the generated pixel art in pixel/art/raw into real low-resolution pixel art in pixel/art/out.
#   uv run --no-project --with pillow --with numpy python tools/prep_pixel.py [hall]   (hall: only the 学堂's art)
# Sprite sheets are 6 frames on flat magenta: idle 1-4, attack, hurt. Each sheet is keyed, split into
# frames on the empty columns, and shrunk at one scale to its game size, so the frames stay consistent.
# The game draws at 270x360 and scales up with hard edges.
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
RAW, OUT = ROOT / "pixel/art/raw", ROOT / "pixel/art/out"
OUT.mkdir(parents=True, exist_ok=True)
NW, NH = 270, 360
# The worlds (pixel/worlds.json): a background and its enemies, each with its game height in pixels and whether
# it flies, and optionally how many labels it carries (2 or more: an elite, sealed with that many characters):
# `[height, fly, labels]`, or `{"h", "fly", "labels", "rare"}` (`rare`: a special spirit, an occasional surprise).
# An enemy's sheet is the world's own (`<raw><world>-<name>.png`) or, for the demons shared between worlds,
# `enemy-sprites/<name>.png`. `levels` (null = every level) keeps a world to some HSK levels;
# `boss` keeps a world for boss fights (it needs no enemies of its own), `embers` adds drifting embers.
WORLDS = json.loads((ROOT / "pixel/worlds.json").read_text())
FRAMES = ["idle-1", "idle-2", "idle-3", "idle-4", "attack", "hurt"]

def key(im):
    a = np.asarray(im.convert("RGB")).astype(np.int32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    # Magenta and the pink fringe it leaves at edges.
    bg = (r > 150) & (b > 150) & (g < 110) & (np.abs(r - b) < 90)
    rgba = np.concatenate([a, np.where(bg, 0, 255)[..., None]], axis=2).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")

def defringe(im, passes=2):
    """Clears the magenta-tinted pixels left along the edges (only those touching the background)."""
    a = np.asarray(im).copy()
    for _ in range(passes):
        al = a[..., 3] > 0
        edge = al & ~(np.roll(al, 1, 0) & np.roll(al, -1, 0) & np.roll(al, 1, 1) & np.roll(al, -1, 1))
        r, g, b = (a[..., i].astype(int) for i in range(3))
        pink = (r - g > 40) & (b - g > 40) & (np.abs(r - b) < 80)
        a[edge & pink, 3] = 0
    return Image.fromarray(a, "RGBA")

def frames_of(im, want=6):
    al = np.asarray(im.getchannel("A")) > 0
    cols = al.sum(axis=0) > 2
    runs, x = [], 0
    while x < len(cols):
        if cols[x]:
            s = x
            while x < len(cols) and cols[x]: x += 1
            runs.append([s, x])
        x += 1
    # Frames that touch (wing tips): split the widest run at its thinnest column, away from its edges.
    counts = al.sum(axis=0)
    while len(runs) < want:
        i = max(range(len(runs)), key=lambda j: runs[j][1] - runs[j][0])
        s, e = runs[i]
        lo, hi = s + (e - s) // 5, e - (e - s) // 5
        cut = lo + int(np.argmin(counts[lo:hi]))
        runs[i:i + 1] = [[s, cut], [cut + 1, e]]
    # Merge runs split by a thin gap (a wing tip, a spark) until there are as many as frames.
    while len(runs) > want:
        gaps = [runs[i + 1][0] - runs[i][1] for i in range(len(runs) - 1)]
        i = int(np.argmin(gaps)); runs[i:i + 2] = [[runs[i][0], runs[i + 1][1]]]
    out = []
    for s, e in runs:
        f = im.crop((s, 0, e, im.height))
        out.append(f.crop(f.getbbox()))
    return out

def shrink(im, k):
    w, h = max(1, round(im.width * k)), max(1, round(im.height * k))
    # premultiplied, so the keyed-out magenta under transparent pixels doesn't bleed into the edges
    rgb = im.convert("RGBa").resize((w, h), Image.BOX).convert("RGBA").convert("RGB")
    a = np.asarray(im.getchannel("A").resize((w, h), Image.BOX)) >= 128
    q = rgb.quantize(colors=28, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGB")
    return Image.fromarray(np.concatenate([np.asarray(q), (a * 255).astype(np.uint8)[..., None]], axis=2), "RGBA")

def sheet(path, height, fly, clean=False):
    im = key(Image.open(path))
    fs = frames_of(defringe(im) if clean else im)
    assert len(fs) == len(FRAMES), (path.name, len(fs))
    k = height / max(f.height for f in fs[:4])
    fs = [shrink(f, k) for f in fs]
    cw, ch = max(f.width for f in fs), max(f.height for f in fs)
    strip = Image.new("RGBA", (cw * len(fs), ch), (0, 0, 0, 0))
    for i, f in enumerate(fs):
        # Walkers stand on the cell's bottom edge; flyers are centred in it.
        y = ch - f.height if not fly else (ch - f.height) // 2
        strip.paste(f, (i * cw + (cw - f.width) // 2, y))
    return strip, cw, ch

PANEL = 238  # the top of the game's writing panel: every world's floor ends exactly here
INSET = 8    # walkers stand this far up from the floor's front edge, so there's ground in front of their feet

def background(path, floor, stand=None):
    """Frames the picture so its floor's front edge (`floor`, a share of its height) lands on the panel's top,
    zooming in when the floor sits high and cropping the sky when it sits low. Returns the picture and where
    walkers' feet go (INSET pixels above the edge, or at `stand`)."""
    raw = Image.open(path).convert("RGB")
    Wr, Hr = raw.size
    fy = floor * Hr
    s = max(NW / Wr, PANEL / fy)
    x0, y0 = (Wr - NW / s) / 2, fy - PANEL / s
    bg = raw.crop((round(x0), round(y0), round(x0 + NW / s), round(y0 + NH / s))).resize((NW, NH), Image.BOX)
    bg = bg.quantize(colors=48, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGB")
    ground = PANEL - INSET if stand is None else round((stand * Hr - y0) * s)
    return bg, ground

NH_DEEP = 480  # the full-screen layout: 270x480, the scene drawn behind everything

def deep_background(path):
    """A picture drawn for the full-screen layout (9:16, the ground receding): scaled to the game's 270x480."""
    raw = Image.open(path).convert("RGB")
    s = max(NW / raw.width, NH_DEEP / raw.height)
    w, h = round(raw.width * s), round(raw.height * s)
    bg = raw.resize((w, h), Image.BOX).crop(((w - NW) // 2, (h - NH_DEEP) // 2, (w - NW) // 2 + NW, (h - NH_DEEP) // 2 + NH_DEEP))
    return bg.quantize(colors=64, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGB")

ONLY_HALL = sys.argv[1:] == ["hall"]
meta = {}
for world, w in ({} if ONLY_HALL else WORLDS).items():
    # Only worlds drawn for the full-screen layout (`deep`) go into the game; the others wait to be redrawn.
    if not w.get("deep"):
        continue
    raw = RAW / w["raw"]
    prefix = "" if world == "courtyard" else f"{world}-"
    bg, ground = deep_background(RAW / w["deep"]), None
    bg.save(OUT / f"{world}-bg.png", optimize=True)
    enemies = {}
    for name, spec in w["enemies"].items():
        if isinstance(spec, dict):
            height, fly, labels, rare = spec["h"], spec.get("fly", False), spec.get("labels", 1), spec.get("rare", False)
        else:
            height, fly, *more = spec
            labels, rare = (more[0] if more else 1), False
        own = raw / f"{prefix}{name}.png"
        # `clean` worlds have no magenta in their own monsters, so the pink fringe the key leaves can go
        src, clean = (own, w.get("clean", False)) if own.exists() else (RAW / "enemy-sprites" / f"{name}.png", False)
        strip, cw, ch = sheet(src, height, fly, clean=clean)
        strip.save(OUT / f"{world}-{name}.png", optimize=True)
        enemies[name] = {"file": f"{world}-{name}.png", "frames": FRAMES, "w": cw, "h": ch, "fly": fly}
        if labels > 1: enemies[name]["labels"] = labels
        if rare: enemies[name]["rare"] = True
    # ground: where walkers' feet go (y, game pixels); sky: the flyers' height.
    meta[world] = {"name": w["name"], "levels": w["levels"], "bg": f"{world}-bg.png", "enemies": enemies}
    # where demons wait, [x, y, scale] (walkers' feet; flyers' centres), and where the boss stands
    if w.get("slots"): meta[world]["slots"] = w["slots"]
    if w.get("boss_at"): meta[world]["boss"] = w["boss_at"]
    # a boss world is only for boss fights; embers drift over a burning one
    for flag in ("boss", "embers"):
        if w.get(flag): meta[world].setdefault(flag, True)
    size = sum((OUT / f).stat().st_size for f in [f"{world}-bg.png", *[e["file"] for e in enemies.values()]])
    print(f"{world}: {len(enemies)} enemies, {size // 1024} KB")
# The player's sages, seen from behind: two sheets each (idle and casting; attacks and hurt) joined into one
# strip at one scale, standing on the cell's bottom edge.
DAOSHI = json.loads((ROOT / "pixel/daoshi.json").read_text())
DFRAMES = ["idle-1", "idle-2", "idle-3", "idle-4", "cast-1", "cast-2", "attack-left", "attack-up", "attack-right", "hurt"]
def evenly(im, want):
    """Frames by gaps when the gaps give exactly `want` frames; otherwise (sparks or ink bridging two frames)
    by cutting the evenly spaced sheet into `want` equal columns."""
    al = np.asarray(im.getchannel("A")) > 0
    cols = al.sum(axis=0) > 2
    runs = sum(1 for x in range(len(cols)) if cols[x] and (x == 0 or not cols[x - 1]))
    if runs == want:
        return frames_of(im, want)
    w = im.width / want
    out = []
    for i in range(want):
        f = im.crop((round(i * w), 0, round((i + 1) * w), im.height))
        out.append(f.crop(f.getbbox()))
    return out

def daoshi_sheet(a, b, height):
    fs = evenly(defringe(key(Image.open(a))), 6) + evenly(defringe(key(Image.open(b))), 4)
    k = height / max(f.height for f in fs[:4])
    fs = [shrink(f, k) for f in fs]
    cw, ch = max(f.width for f in fs), max(f.height for f in fs)
    strip = Image.new("RGBA", (cw * len(fs), ch), (0, 0, 0, 0))
    for i, f in enumerate(fs):
        strip.paste(f, (i * cw + (cw - f.width) // 2, ch - f.height))
    return strip, cw, ch
heroes = {}
for hid, h in ({} if ONLY_HALL else DAOSHI).items():
    raw = RAW / "daoshi"
    if not (raw / f"{hid}-a.png").exists() or not (raw / f"{hid}-b.png").exists():
        continue
    strip, cw, ch = daoshi_sheet(raw / f"{hid}-a.png", raw / f"{hid}-b.png", h["height"])
    strip.save(OUT / f"daoshi-{hid}.png", optimize=True)
    heroes[hid] = {"name": h["name"], "file": f"daoshi-{hid}.png", "frames": DFRAMES, "w": cw, "h": ch}
    print(f"daoshi {hid}: {strip.size}")

# The boss: one sheet, a head taller than everything else in its arena.
if not ONLY_HALL:
    strip, cw, ch = sheet(RAW / "boss-bear.png", 136, False, clean=True)
    strip.save(OUT / "boss-bear.png", optimize=True)
    boss = {"bear": {"file": "boss-bear.png", "frames": FRAMES, "w": cw, "h": ch, "fly": False}}
    print(f"boss: {(OUT / 'boss-bear.png').stat().st_size // 1024} KB")
    (OUT / "sprites.json").write_text(json.dumps({"worlds": meta, "bosses": boss, "heroes": heroes}, indent=1))

# The 学堂 (pixel/src/games/hall.js): the master's study and the master, from the front and from the waist up (he
# sits behind the desk), in eight poses from two sheets. The game draws them at fixed places (its ART constant): the
# study is shifted so the desk's far edge lands on row HALL_DESK, and every pose stands on the bottom edge of one
# HALL_CELL cell. The raw art and its prompts: pixel/art/raw/hall, pixel/art/prompts/hall.
HALL_DESK, HALL_CELL = 228, (100, 104)
HALL_EDGE = 0.4713  # where the desk's far edge (its dark outline) is in raw/hall/study.png, as a share of its height
HALL_POSES = ["idle", "blink", "talk", "point", "pleased", "brush-up", "brush-down", "encourage"]
hall = RAW / "hall"
if (hall / "study.png").exists():
    raw = Image.open(hall / "study.png").convert("RGB")
    s = NH_DEEP / raw.height
    w = round(raw.width * s)
    bg = raw.resize((w, NH_DEEP), Image.BOX).crop(((w - NW) // 2, 0, (w - NW) // 2 + NW, NH_DEEP))
    shift = HALL_DESK - round(HALL_EDGE * NH_DEEP)
    a = np.asarray(bg)
    # down: the ceiling's top row repeated above; up: the desk's bottom row repeated below
    a = np.concatenate([np.repeat(a[:1], shift, 0), a[:NH_DEEP - shift]]) if shift > 0 else np.concatenate([a[-shift:], np.repeat(a[-1:], -shift, 0)]) if shift < 0 else a
    Image.fromarray(a).quantize(colors=64, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGB").save(OUT / "hall-study.png", optimize=True)
    print(f"hall study: desk edge on row {HALL_DESK} (moved {shift}), {(OUT / 'hall-study.png').stat().st_size // 1024} KB")
if (hall / "master-a.png").exists() and (hall / "master-b.png").exists():
    fs = evenly(defringe(key(Image.open(hall / "master-a.png"))), 4) + evenly(defringe(key(Image.open(hall / "master-b.png"))), 4)
    # one scale for all: the tallest pose fills the cell's height, and none is wider than the cell
    k = min(HALL_CELL[1] / max(f.height for f in fs), HALL_CELL[0] / max(f.width for f in fs))
    fs = [shrink(f, k) for f in fs]
    cw, ch = HALL_CELL
    strip = Image.new("RGBA", (cw * len(fs), ch), (0, 0, 0, 0))
    for i, f in enumerate(fs):
        strip.paste(f, (i * cw + (cw - f.width) // 2, ch - f.height))
    strip.save(OUT / "hall-master.png", optimize=True)
    print(f"hall master: {len(fs)} poses ({', '.join(HALL_POSES)}) in {cw}x{ch} cells, {(OUT / 'hall-master.png').stat().st_size // 1024} KB")
