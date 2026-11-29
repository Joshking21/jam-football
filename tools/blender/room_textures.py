"""Textures for the club rooms after the office (docs/WIP-club-build.md §3), with wear: cracks, stains, scuffs, grout,
moss in joints, stud marks. numpy + Pillow; every tiling texture is seamless (noise is made periodic in frequency
space) and covers 1 m x 1 m, so the Blender builds cube-project UVs at 1 unit = 1 m. Each colour map has a matching
`n_<name>` tangent-space normal map. Decals (grime strips, scuffs) are RGBA.

  python tools/blender/room_textures.py          -> tools/blender/room_tex/*.png
"""
import pathlib

import numpy as np
from PIL import Image

OUT = pathlib.Path(__file__).resolve().parent / "room_tex"
OUT.mkdir(exist_ok=True)


# ------------------------------------------------------------------------------------------------ noise
def periodic(size, scale, seed):
    """Seamless smooth noise: white noise low-passed in frequency space (wraps at the edges). scale = feature px."""
    rng = np.random.default_rng(seed)
    n = rng.standard_normal((size, size))
    f = np.fft.fftfreq(size)
    fx, fy = np.meshgrid(f, f)
    k = np.exp(-((fx ** 2 + fy ** 2) * (scale ** 2) * 9.0))
    out = np.real(np.fft.ifft2(np.fft.fft2(n) * k))
    out -= out.min()
    return out / (out.max() + 1e-9)


def fbm(size, seed, base=64, octaves=5):
    acc = np.zeros((size, size))
    amp, tot, sc = 1.0, 0.0, base
    for o in range(octaves):
        acc += periodic(size, max(1.0, sc), seed + o * 17) * amp
        tot += amp
        amp *= 0.5
        sc /= 2
    return acc / tot


def speckle(size, density, seed, radius=1):
    rng = np.random.default_rng(seed)
    m = np.zeros((size, size))
    n = int(size * size * density)
    ys, xs = rng.integers(0, size, n), rng.integers(0, size, n)
    for dy in range(-radius, radius + 1):
        for dx in range(-radius, radius + 1):
            if dx * dx + dy * dy <= radius * radius:
                m[(ys + dy) % size, (xs + dx) % size] = 1
    return m


def cracks(size, count, seed, length=180, width=1):
    """Hairline cracks: wandering random walks (wrap at the edges)."""
    rng = np.random.default_rng(seed)
    m = np.zeros((size, size))
    for _ in range(count):
        x, y = rng.uniform(0, size, 2)
        a = rng.uniform(0, 2 * np.pi)
        for _ in range(int(length * rng.uniform(0.4, 1.4))):
            a += rng.normal(0, 0.35)
            x, y = x + np.cos(a), y + np.sin(a)
            for w in range(-width + 1, width):
                m[int(y + w) % size, int(x) % size] = 1
            if rng.random() < 0.012:  # a branch
                a += rng.choice([-1, 1]) * rng.uniform(0.6, 1.2)
    return m


def blur(a, px):
    """Periodic gaussian blur (FFT)."""
    size = a.shape[0]
    f = np.fft.fftfreq(size)
    fx, fy = np.meshgrid(f, f)
    k = np.exp(-2 * (np.pi ** 2) * (px ** 2) * (fx ** 2 + fy ** 2))
    return np.real(np.fft.ifft2(np.fft.fft2(a) * k))


def colour(base, *layers):
    """base RGB (0..255) times (1 + sum of signed layers), clipped."""
    f = np.ones(layers[0].shape) if layers else 1
    for l in layers:
        f = f + l
    img = np.stack([np.clip(c * f, 0, 255) for c in base], axis=-1)
    return img.astype(np.uint8)


def save_rgb(name, arr):
    Image.fromarray(arr, "RGB").save(OUT / f"{name}.png")


def save_normal(name, height, strength):
    h = height.astype(np.float64)
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    nz = np.ones_like(h)
    ln = np.sqrt(dx * dx + dy * dy + nz * nz)
    nrm = np.stack([-dx / ln, dy / ln, nz / ln], -1)
    Image.fromarray(((nrm * 0.5 + 0.5) * 255).astype(np.uint8), "RGB").save(OUT / f"n_{name}.png")


def grid_lines(size, cells_x, cells_y, line_px, offset_rows=False):
    """1 inside grout/mortar lines, 0 elsewhere; optional half-offset every other row (bond)."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float64)
    ch, cw = size / cells_y, size / cells_x
    row = np.floor(y / ch)
    xo = x + (row % 2) * (cw / 2 if offset_rows else 0)
    gx = np.minimum(xo % cw, cw - (xo % cw))
    gy = np.minimum(y % ch, ch - (y % ch))
    return ((gx < line_px / 2) | (gy < line_px / 2)).astype(np.float64), row, np.floor(xo / cw)


def per_cell(row, col, seed, spread):
    """A random value per tile / block, for tile-to-tile variation."""
    rng = np.random.default_rng(seed)
    table = rng.normal(0, spread, (512, 512))
    return table[(row.astype(int)) % 512, (col.astype(int)) % 512]


# ------------------------------------------------------------------------------------------------ materials
def concrete(size=1024):
    m = fbm(size, 1, 120)
    fine = fbm(size, 2, 10, 3)
    pits = speckle(size, 0.0018, 3, 1)
    cr = blur(cracks(size, 5, 4, 260), 0.7)
    stain = periodic(size, 220, 5)
    rgb = colour((148, 146, 140), (m - 0.5) * 0.22, (fine - 0.5) * 0.12, -pits * 0.35, -cr * 0.55,
                 -np.clip(stain - 0.55, 0, 1) * 0.5)
    save_rgb("concrete", rgb)
    save_normal("concrete", fine * 0.6 - pits * 0.8 - cr * 0.9 + m * 0.3, 6.0)


def painted_block(size=1024):
    """Painted concrete blockwork, 440 x 215 mm courses (tile: 2 blocks x 4.65 courses -> 2 x 5 scaled to 1 m)."""
    lines, row, col = grid_lines(size, 2, 5, size * 0.012, offset_rows=True)
    lines = blur(lines, 1.2)
    cell = per_cell(row, col, 6, 0.03)
    tex = fbm(size, 7, 6, 3)
    roll = fbm(size, 8, 90)  # paint roller unevenness
    scuff = blur(speckle(size, 0.00006, 9, 3), 4) * 1.5
    rgb = colour((226, 224, 216), cell, (tex - 0.5) * 0.08, (roll - 0.5) * 0.06, -lines * 0.18, -np.clip(scuff, 0, 1) * 0.25)
    save_rgb("painted_block", rgb)
    save_normal("painted_block", tex * 0.5 - lines * 1.6, 5.0)


def floor_tiles(size=1024):
    """Dark grey 300 mm ceramic floor tiles (tile: 3.33 -> 3 x 3 scaled), grout, wear paths, scuffs."""
    lines, row, col = grid_lines(size, 3, 3, size * 0.008)
    lines = blur(lines, 1.0)
    cell = per_cell(row, col, 10, 0.05)
    speck = speckle(size, 0.01, 11, 0)
    wear = periodic(size, 260, 12)
    scuff = blur(cracks(size, 40, 13, 30, 1), 1.5)
    rgb = colour((74, 76, 80), cell, speck * 0.18, (wear - 0.5) * 0.18, -lines * 0.35, -scuff * 0.45)
    save_rgb("floor_tiles", rgb)
    save_normal("floor_tiles", -lines * 1.5 + speck * 0.1, 5.0)


def terrazzo(size=1024):
    """Grey terrazzo: chips of marble in cement, a brass divider strip at the tile edge, polished wear."""
    rng = np.random.default_rng(14)
    base = fbm(size, 15, 40, 4)
    img = colour((150, 147, 140), (base - 0.5) * 0.12).astype(np.float64)
    chips = np.zeros((size, size))
    palette = [(212, 208, 198), (96, 94, 92), (168, 140, 112), (64, 66, 72), (188, 176, 160), (130, 110, 92)]
    y, x = np.mgrid[0:size, 0:size]
    for _ in range(2200):
        cx, cy = rng.integers(0, size, 2)
        r = rng.uniform(2, 7)
        c = palette[rng.integers(0, len(palette))]
        x0, x1 = int(cx - r - 1), int(cx + r + 2)
        y0, y1 = int(cy - r - 1), int(cy + r + 2)
        ys, xs = np.mgrid[y0:y1, x0:x1]
        mask = ((xs - cx) ** 2 * rng.uniform(0.6, 1.4) + (ys - cy) ** 2) < r * r
        img[ys[mask] % size, xs[mask] % size] = c
        chips[ys[mask] % size, xs[mask] % size] = 1
    strip = ((x < 3) | (y < 3)).astype(np.float64)
    img[strip > 0] = (150, 118, 62)
    dull = periodic(size, 200, 16)
    img *= (1 + (dull[..., None] - 0.5) * 0.12)
    save_rgb("terrazzo", np.clip(img, 0, 255).astype(np.uint8))
    save_normal("terrazzo", chips * 0.15 + strip * 0.4, 3.0)


def tarmac(size=1024):
    agg = fbm(size, 17, 3, 3)
    stones = speckle(size, 0.02, 18, 1)
    patch = (periodic(size, 300, 19) > 0.62).astype(np.float64)
    patch = blur(patch, 2)
    oil = np.clip(periodic(size, 120, 20) - 0.7, 0, 1) * 2
    cr = blur(cracks(size, 6, 21, 300), 0.8)
    rgb = colour((58, 58, 60), (agg - 0.5) * 0.35, stones * 0.35, -patch * 0.18, -oil * 0.35, -cr * 0.5)
    save_rgb("tarmac", rgb)
    save_normal("tarmac", agg * 0.8 + stones * 0.6 - cr * 0.8, 6.0)


def paving(size=1024):
    """600 mm concrete paving slabs (tile: 2 x 2 scaled to 1 m), joints with moss, stains, chipped edges."""
    lines, row, col = grid_lines(size, 2, 2, size * 0.014)
    lines = blur(lines, 1.6)
    cell = per_cell(row, col, 22, 0.06)
    m = fbm(size, 23, 30, 4)
    moss = lines * (periodic(size, 30, 24) > 0.45)
    stain = np.clip(periodic(size, 160, 25) - 0.5, 0, 1)
    img = colour((152, 148, 138), cell, (m - 0.5) * 0.16, -lines * 0.4, -stain * 0.4).astype(np.float64)
    img = img * (1 - moss[..., None] * 0.7) + np.array([62, 78, 40]) * moss[..., None] * 0.7
    save_rgb("paving", np.clip(img, 0, 255).astype(np.uint8))
    save_normal("paving", m * 0.5 - lines * 1.8, 5.0)


def grass(size=1024):
    """Pitch grass: blade noise, worn patches (a darker mowing band is done in the material)."""
    blades = fbm(size, 26, 2, 3)
    clump = fbm(size, 27, 25, 3)
    worn = np.clip(periodic(size, 140, 28) - 0.72, 0, 1) * 2.5
    img = colour((64, 112, 46), (blades - 0.5) * 0.45, (clump - 0.5) * 0.2).astype(np.float64)
    soil = np.array([96, 78, 54])
    img = img * (1 - worn[..., None]) + soil * worn[..., None]
    save_rgb("grass", np.clip(img, 0, 255).astype(np.uint8))
    save_normal("grass", blades, 4.0)


def rubber_mat(size=512):
    """Black rubber tunnel matting with round studs; stud marks and dried mud."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float64)
    p = size / 16
    d = np.hypot((x % p) - p / 2, (y % p) - p / 2)
    studs = np.clip(1 - d / (p * 0.28), 0, 1) ** 0.5
    marks = blur(speckle(size, 0.0015, 29, 2), 1.5)
    mud = np.clip(periodic(size, 90, 30) - 0.6, 0, 1) * 2
    img = colour((30, 31, 33), studs * 0.35, -marks * 0.3).astype(np.float64)
    img = img * (1 - mud[..., None] * 0.6) + np.array([88, 72, 52]) * mud[..., None] * 0.6
    save_rgb("rubber_mat", np.clip(img, 0, 255).astype(np.uint8))
    save_normal("rubber_mat", studs - marks * 0.5, 6.0)


def acoustic_fabric(size=512):
    """Woven acoustic-panel fabric (tinted in Blender)."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float64)
    weave = (np.sin(x * np.pi / 2.0) * np.sin(y * np.pi / 2.0)) * 0.5 + 0.5
    n = fbm(size, 31, 8, 3)
    rgb = colour((200, 200, 200), (weave - 0.5) * 0.12, (n - 0.5) * 0.1)
    save_rgb("acoustic_fabric", rgb)
    save_normal("acoustic_fabric", weave * 0.3, 2.0)


def stand_seats(size=1024):
    """Stadium seating seen from afar: rows of seats with steps (tile = 8 rows x 16 seats; tinted club colour)."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float64)
    rh, sw = size / 8, size / 16
    ry, sx = y % rh, x % sw
    back = (ry < rh * 0.45) & (sx > sw * 0.12) & (sx < sw * 0.88)
    seat = (ry >= rh * 0.45) & (ry < rh * 0.6) & (sx > sw * 0.1) & (sx < sw * 0.9)
    img = np.full((size, size, 3), 120.0)  # concrete step
    img[ry >= rh * 0.75] = 90.0  # riser shadow
    img[back | seat] = 225.0  # seat (tinted)
    n = fbm(size, 32, 20, 2)
    img *= (1 + (n[..., None] - 0.5) * 0.15)
    save_rgb("stand_seats", np.clip(img, 0, 255).astype(np.uint8))
    save_normal("stand_seats", back * 1.0 + seat * 0.6, 3.0)


def tng_boards(size=1024):
    """Painted tongue-and-groove dado: vertical 100 mm boards (10 per tile), V-grooves, brush marks, chips."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float64)
    bw = size / 10
    g = np.minimum(x % bw, bw - (x % bw))
    groove = np.clip(1 - g / (size * 0.004), 0, 1)
    brush = fbm(size, 37, 1, 2)
    brush = blur(np.repeat(brush[:1, :], size, 0) * 0.3 + brush * 0.7, 0.8)
    col = np.floor(x / bw)
    cell = per_cell(col * 0, col, 38, 0.02)
    chips = blur(speckle(size, 0.00005, 39, 3), 1.0)
    rgb = colour((205, 205, 205), cell, (brush - 0.5) * 0.08, -groove * 0.45, chips * 0.5)
    save_rgb("tng_boards", rgb)
    save_normal("tng_boards", -groove * 1.2 + brush * 0.2 - chips * 0.6, 5.0)


def wicker(size=512):
    """Woven wicker (basket weave): over-under strands with dark gaps and a little fraying."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float64)
    p = size / 8
    cx, cy = np.floor(x / p), np.floor(y / p)
    horizontal = ((cx + cy) % 2) == 0
    u = np.where(horizontal, (y % p) / p, (x % p) / p)
    strand = np.sin(u * np.pi * 4) ** 2  # four strands per cell
    along = np.where(horizontal, (x % p) / p, (y % p) / p)
    bulge = np.sin(along * np.pi) * 0.5 + 0.5
    n = fbm(size, 40, 3, 3)
    h = strand * bulge
    rgb = colour((176, 132, 78), (h - 0.6) * 0.6, (n - 0.5) * 0.15)
    save_rgb("wicker", rgb)
    save_normal("wicker", h, 6.0)


# ------------------------------------------------------------------------------------------------ decals (RGBA)
def grime_strip(w=1024, h=256):
    """Dirt rising from a floor along a wall base, fading up; tiles horizontally."""
    y = np.linspace(1, 0, h)[:, None]
    n = periodic(w, 30, 33)[:h, :] if h <= w else np.ones((h, w))
    a = np.clip((y ** 2.2) * (0.55 + n * 0.6), 0, 1) * 0.75
    rgba = np.zeros((h, w, 4), np.uint8)
    rgba[..., 0], rgba[..., 1], rgba[..., 2] = 52, 44, 36
    rgba[..., 3] = (a * 255).astype(np.uint8)
    Image.fromarray(rgba, "RGBA").save(OUT / "grime_strip.png")


def scuffs(size=1024):
    """Scuffs and heel marks for floors (overlay)."""
    s = blur(cracks(size, 60, 34, 25, 1), 1.2) + blur(speckle(size, 0.0003, 35, 4), 4) * 3
    a = np.clip(s, 0, 1) * 0.55
    rgba = np.zeros((size, size, 4), np.uint8)
    rgba[..., :3] = 28
    rgba[..., 3] = (a * 255).astype(np.uint8)
    Image.fromarray(rgba, "RGBA").save(OUT / "scuffs.png")


def drip_stains(w=512, h=1024):
    """Water stains running down a wall from a ledge or ceiling (overlay)."""
    rng = np.random.default_rng(36)
    a = np.zeros((h, w))
    for _ in range(14):
        x = rng.integers(0, w)
        length = rng.integers(h // 4, h)
        width = rng.uniform(4, 18)
        xs = np.arange(w)
        col = np.exp(-((xs - x) ** 2) / (2 * width ** 2))
        fade = np.clip(1 - np.arange(h) / length, 0, 1) ** 1.5
        a += np.outer(fade, col) * rng.uniform(0.2, 0.5)
    a = np.clip(a, 0, 1) * 0.6
    rgba = np.zeros((h, w, 4), np.uint8)
    rgba[..., 0], rgba[..., 1], rgba[..., 2] = 70, 62, 48
    rgba[..., 3] = (a * 255).astype(np.uint8)
    Image.fromarray(rgba, "RGBA").save(OUT / "drip_stains.png")


if __name__ == "__main__":
    for fn in (concrete, painted_block, tng_boards, wicker, floor_tiles, terrazzo, tarmac, paving, grass, rubber_mat, acoustic_fabric,
               stand_seats, grime_strip, scuffs, drip_stains):
        fn()
        print("wrote", fn.__name__)
