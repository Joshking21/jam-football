"""A leaf-spray card for tree crowns -> tools/blender/room_tex/leaves.png (RGBA, 512 px): twigs and ~90 leaves in
varied greens on transparent, radiating from the centre, so a crown made of crossed cards reads as foliage with sky between the leaves.

  python tools/blender/make_leaves.py
"""
import math
import pathlib
import random

from PIL import Image, ImageDraw, ImageFilter

OUT = pathlib.Path(__file__).resolve().parent / 'room_tex' / 'leaves.png'
S = 1024  # drawn at 2x, then halved (smooth edges)
rnd = random.Random(7)
img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)

# Twigs radiating from the card's centre, all the way round (a crown card is seen from every side).
twigs = []
for k in range(11):
    a = k / 11 * 2 * math.pi + rnd.uniform(-0.2, 0.2)
    x0, y0 = S / 2 + rnd.uniform(-30, 30), S / 2 + rnd.uniform(-30, 30)
    pts = [(x0, y0)]
    x, y = x0, y0
    for _ in range(5):
        a += rnd.uniform(-0.3, 0.3)
        step = rnd.uniform(62, 84)
        x, y = x + math.cos(a) * step, y + math.sin(a) * step
        pts.append((x, y))
    twigs.append(pts)
    d.line(pts, fill=(74, 58, 40, 255), width=7)


def leaf(cx, cy, length, ang, col):
    """A pointed leaf: two arcs from stem to tip, a darker midrib."""
    w = length * 0.42
    pts = []
    for i in range(17):
        t = i / 16
        r = math.sin(math.pi * t) * w / 2 * (1 - 0.35 * t)
        pts.append((t * length, r))
    for i in range(16, -1, -1):
        t = i / 16
        r = math.sin(math.pi * t) * w / 2 * (1 - 0.35 * t)
        pts.append((t * length, -r))
    ca, sa = math.cos(ang), math.sin(ang)
    poly = [(cx + x * ca - y * sa, cy + x * sa + y * ca) for x, y in pts]
    d.polygon(poly, fill=col)
    dark = tuple(max(0, c - 28) for c in col[:3]) + (255,)
    d.line([(cx, cy), (cx + length * 0.9 * ca, cy + length * 0.9 * sa)], fill=dark, width=2)


# Leaves along the twigs, the outer ones lighter (sunlit), inner darker.
for pts in twigs:
    for i in range(1, len(pts)):
        (x0, y0), (x1, y1) = pts[i - 1], pts[i]
        for _ in range(5):
            t = rnd.random()
            x, y = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
            ang = math.atan2(y1 - y0, x1 - x0) + rnd.choice((-1, 1)) * rnd.uniform(0.5, 1.2)
            outer = i / len(pts)
            # Muted, olive-leaning greens (an English broadleaf in summer, not a cartoon).
            g = rnd.randint(78, 112) + int(outer * 30)
            col = (int(g * rnd.uniform(0.58, 0.72)), g, int(g * rnd.uniform(0.34, 0.46)), 255)
            leaf(x, y, rnd.uniform(70, 110), ang, col)

img = img.filter(ImageFilter.GaussianBlur(0.6)).resize((S // 2, S // 2), Image.LANCZOS)
OUT.parent.mkdir(parents=True, exist_ok=True)
img.save(OUT)
print('wrote', OUT)
