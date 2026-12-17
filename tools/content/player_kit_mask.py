"""Kit mask for a Meshy player body (public/assets/models/players/<name>_kit.png), read by mocapRig.ts kitMaterial:
R = the red shirt (and red socks), G = the yellow shorts (and yellow socks), B = his own skin. The game repaints each in
the club's kit colours and the man's own skin tone. Also prints the linear-light luminance of the texture's skin, red
and yellow (skinLum / kitLum in render3d/playerBodies.ts).

  python tools/content/player_kit_mask.py public/assets/models/players/twists.glb
  python tools/content/player_kit_mask.py --smax 0.45 --stripes public/assets/models/players/ginger.glb
"""
import io
import json
import pathlib
import struct
import sys

import numpy as np
from PIL import Image, ImageFilter


def base_colour_image(glb: pathlib.Path) -> Image.Image:
    b = glb.read_bytes()
    jlen = struct.unpack_from('<I', b, 12)[0]
    j = json.loads(b[20:20 + jlen])
    bin_start = 20 + jlen + 8
    mat = j['materials'][0]
    tex = j['textures'][mat['pbrMetallicRoughness']['baseColorTexture']['index']]
    img = j['images'][tex['source']]
    bv = j['bufferViews'][img['bufferView']]
    data = b[bin_start + bv.get('byteOffset', 0): bin_start + bv.get('byteOffset', 0) + bv['byteLength']]
    return Image.open(io.BytesIO(data)).convert('RGB')


def rgb_to_hsv(a):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mx, mn = a.max(-1), a.min(-1)
    d = mx - mn
    h = np.zeros_like(mx)
    m = d > 1e-6
    rc = np.where(m, (mx - r) / np.where(m, d, 1), 0)
    gc = np.where(m, (mx - g) / np.where(m, d, 1), 0)
    bc = np.where(m, (mx - b) / np.where(m, d, 1), 0)
    h = np.where(r == mx, bc - gc, np.where(g == mx, 2 + rc - bc, 4 + gc - rc))
    h = np.where(m, (h / 6) % 1, 0)
    s = np.where(mx > 0, d / np.where(mx > 0, mx, 1), 0)
    return h, s, mx


def main(glb: pathlib.Path, smax: float = 0.68, stripes: bool = False):
    im = np.asarray(base_colour_image(glb)).astype(float) / 255
    h, s, v = rgb_to_hsv(im)
    red = (s > 0.55) & (v > 0.4) & ((h < 0.05) | (h > 0.95))
    yel = (h > 0.09) & (h < 0.19) & (s > 0.5) & (v > 0.45)
    skin = (h > 0.0) & (h < 0.12) & (s > 0.18) & (s < smax) & (v > 0.12) & (v < 0.97) & ~red & ~yel & ~((h > 0.085) & (s > 0.5))

    if stripes:
        # Orange piping on the shorts (a recoloured stripe): saturated orange next to the yellow counts as yellow.
        near = np.asarray(Image.fromarray((yel * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(9))) > 0
        orange = (h > 0.02) & (h <= 0.09) & (s > 0.5) & (v > 0.3)
        yel = yel | (orange & near)
        skin = skin & ~yel

    def ch(m, grow=True):
        i = Image.fromarray((m * 255).astype(np.uint8))
        if grow:
            i = i.filter(ImageFilter.MaxFilter(3))
        return i.filter(ImageFilter.GaussianBlur(0.8))

    out = glb.with_name(glb.stem + '_kit.png')
    Image.merge('RGB', (ch(red), ch(yel), ch(skin, False))).save(out, optimize=True)
    lin = np.where(im <= 0.04045, im / 12.92, ((im + 0.055) / 1.055) ** 2.4) @ np.array([0.299, 0.587, 0.114])
    print(f'{glb.stem}: wrote {out.name}; skin px {skin.mean():.3f}, skinLum {lin[skin].mean():.4f}, '
          f'kitLum [{lin[red].mean():.3f}, {lin[yel].mean():.3f}]')


if __name__ == '__main__':
    # --smax 0.45 for a ginger: his hair and beard are skin-hued but more saturated than skin, and must keep their colour.
    args = sys.argv[1:]
    smax = 0.68
    stripes = '--stripes' in args
    if stripes:
        args.remove('--stripes')
    if '--smax' in args:
        i = args.index('--smax')
        smax = float(args[i + 1])
        del args[i:i + 2]
    for p in args:
        main(pathlib.Path(p), smax, stripes)
