"""Add fans to the stadium crowd sheet without re-baking the ones already in it, and clean the marker outlines.

  python tools/content/crowd_sheet_append.py <bake_dir> <fan> [<fan> ...]

Each new fan's <fan>_<pose>_lit/_albedo.png (tools/blender/build_crowd_sheet.py) becomes a new row under the
existing rows of public/assets/images/crowd/people.png and mask.png (cells made exactly as crowd_sheet.py makes them).
Then, over the whole sheet: the club-colour parts (mask R/G) lose the dark one-pixel line along their edges, which
the shader painted as a black outline round every scarf and coat (a shadowed edge pixel, multiplied by the colour).
Update FANS in src/render3d/crowd.ts to the new row count.
"""
import pathlib
import sys

from PIL import Image, ImageChops, ImageFilter

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from crowd_sheet import CELL_H, CELL_W, OUT, POSES, cell  # noqa: E402


def clean_outlines(sheet: Image.Image, mask: Image.Image) -> Image.Image:
    """In the masked parts, lift any pixel much darker than its masked neighbourhood up toward it."""
    rgb = sheet.convert('RGB')
    a = sheet.getchannel('A')
    grey = rgb.convert('L')
    r, g, _ = mask.split()
    marked = ImageChops.lighter(r, g).point(lambda v: 255 if v > 127 else 0)
    # The neighbourhood's typical shade (median), only where it is marked.
    med = grey.filter(ImageFilter.MedianFilter(5))
    lifted = ImageChops.lighter(grey, med.point(lambda v: int(v * 0.85)))
    out = Image.composite(lifted, grey, marked)
    # The marked parts are pure grey shading (the shader multiplies the colour in): write it back as grey.
    grey_rgb = Image.merge('RGB', (out, out, out))
    rgb = Image.composite(grey_rgb, rgb, marked)
    rgb.putalpha(a)
    return rgb


def main(bake: str, fans: list[str]) -> None:
    bake_dir = pathlib.Path(bake)
    old = Image.open(OUT / 'people.png').convert('RGBA')
    old_mask = Image.open(OUT / 'mask.png').convert('RGB')
    W = CELL_W * len(POSES)
    assert old.size[0] == W, old.size
    H = old.size[1] + CELL_H * len(fans)
    sheet = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    mask = Image.new('RGB', (W, H), (0, 0, 0))
    sheet.paste(old, (0, 0))
    mask.paste(old_mask, (0, 0))
    for j, fan in enumerate(fans):
        y = old.size[1] + j * CELL_H
        for i, pose in enumerate(POSES):
            c, m = cell(bake_dir, fan, pose)
            sheet.paste(c, (i * CELL_W, y))
            mask.paste(m, (i * CELL_W, y))
    sheet = clean_outlines(sheet, mask)
    # Bleed colour into the transparent border so mipmaps don't darken the edges (as crowd_sheet.py).
    rgb = sheet.convert('RGB')
    a = sheet.getchannel('A')
    bleed = rgb.filter(ImageFilter.MaxFilter(5))
    rgb = Image.composite(rgb, bleed, a.point(lambda v: 255 if v > 0 else 0))
    rgb.putalpha(a)
    rgb.quantize(256, method=Image.FASTOCTREE, dither=Image.NONE).save(OUT / 'people.png', optimize=True)
    mask.save(OUT / 'mask.png', optimize=True)
    rows = H // CELL_H
    print(f'{rows} rows; people.png {(OUT / "people.png").stat().st_size} B, mask.png {(OUT / "mask.png").stat().st_size} B')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2:])
