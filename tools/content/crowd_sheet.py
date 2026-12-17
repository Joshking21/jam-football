"""Pack the baked crowd renders into the sprite sheet + club-colour mask the stadium crowd uses (crowd.ts).

  python tools/content/crowd_sheet.py <bake_dir>

<bake_dir> holds <fan>_<pose>_lit.png and _albedo.png from tools/blender/build_crowd_sheet.py.
Layout: one row per fan (FANS order), one column per pose (POSES order), CELL_W x CELL_H each.
  public/assets/images/crowd/people.png  colour, RGBA. Marker parts are turned to grey shading (the shader multiplies
                                         the club colour in), everything else keeps its own colour.
  public/assets/images/crowd/mask.png    R = shirt/coat (marker red), G = scarf/hat (marker yellow).
Markers are found on the flat albedo render, so lighting can't confuse them.
"""
import colorsys
import pathlib
import sys

from PIL import Image, ImageFilter

FANS = ['fan-dad', 'fan-woman30', 'fan-oldboy', 'fan-kid', 'fan-lad', 'fan-woman50', 'fan-bigman', 'fan-grandad', 'fan-teen']
POSES = ['knees', 'folded', 'lean', 'chin', 'clapA', 'clapB', 'point', 'head', 'up', 'sIdle', 'sClapA', 'sClapB', 'sUp']
CELL_W, CELL_H = 128, 256
ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / 'public' / 'assets' / 'images' / 'crowd'


def lum(rgb):
    r, g, b = (c / 255 for c in rgb[:3])
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def classify(rgb):
    h, s, v = colorsys.rgb_to_hsv(*(c / 255 for c in rgb[:3]))
    if (h < 0.035 or h > 0.94) and s > 0.5 and v > 0.25:
        return 'R'
    if 0.09 < h < 0.2 and s > 0.5 and v > 0.45:
        return 'G'
    return None


def cell(bake, fan, pose):
    lit = Image.open(bake / f'{fan}_{pose}_lit.png').convert('RGBA')
    alb = Image.open(bake / f'{fan}_{pose}_albedo.png').convert('RGBA')
    col = lit.copy()
    m = Image.new('RGB', lit.size, (0, 0, 0))
    lp, ap, mp = lit.load(), alb.load(), m.load()
    sums = {'R': [0.0, 0], 'G': [0.0, 0]}
    for y in range(lit.size[1]):
        for x in range(lit.size[0]):
            if lp[x, y][3] == 0:
                continue
            k = classify(ap[x, y])
            if k:
                mp[x, y] = (255, 0, 0) if k == 'R' else (0, 255, 0)
                sums[k][0] += lum(lp[x, y])
                sums[k][1] += 1
    # Grow the mask a pixel so the soft edges take the club colour too (no marker-coloured fringe).
    r, g, b = m.split()
    m = Image.merge('RGB', (r.filter(ImageFilter.MaxFilter(3)), g.filter(ImageFilter.MaxFilter(3)), b))
    mp, cp = m.load(), col.load()
    # Each marker's lighting becomes a grey around 0.72 on average, which the shader multiplies by the club colour:
    # the folds and shadows stay, the colour is the club's.
    mean = {k: (v[0] / v[1] if v[1] else 0.3) for k, v in sums.items()}
    for y in range(lit.size[1]):
        for x in range(lit.size[0]):
            px = mp[x, y]
            if lp[x, y][3] == 0 or (px[0] == 0 and px[1] == 0):
                continue
            k = 'G' if px[1] else 'R'
            gv = max(0, min(255, int(round(lum(lp[x, y]) / max(mean[k], 0.02) * 0.72 * 255))))
            cp[x, y] = (gv, gv, gv, lp[x, y][3])
    return col, m


def main(bake):
    bake = pathlib.Path(bake)
    W, H = CELL_W * len(POSES), CELL_H * len(FANS)
    sheet = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    mask = Image.new('RGB', (W, H), (0, 0, 0))
    for j, fan in enumerate(FANS):
        for i, pose in enumerate(POSES):
            c, m = cell(bake, fan, pose)
            sheet.paste(c, (i * CELL_W, j * CELL_H))
            mask.paste(m, (i * CELL_W, j * CELL_H))
    # Bleed colour into the transparent border so mipmaps don't darken the edges.
    rgb = sheet.convert('RGB')
    a = sheet.getchannel('A')
    bleed = rgb.filter(ImageFilter.MaxFilter(5))
    rgb = Image.composite(rgb, bleed, a.point(lambda v: 255 if v > 0 else 0))
    rgb.putalpha(a)
    OUT.mkdir(parents=True, exist_ok=True)
    # 256 colours, no dither: a third of the bytes (the fans are a few pixels tall on screen; the build is near its
    # 50 MiB cap). The mask stays exact.
    rgb.quantize(256, method=Image.FASTOCTREE, dither=Image.NONE).save(OUT / 'people.png', optimize=True)
    mask.save(OUT / 'mask.png', optimize=True)
    print(OUT / 'people.png', (OUT / 'people.png').stat().st_size, OUT / 'mask.png', (OUT / 'mask.png').stat().st_size)


if __name__ == '__main__':
    main(sys.argv[1])
