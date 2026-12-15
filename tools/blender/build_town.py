"""Builds the highly detailed Miniature Coastal Town of Port Calloway -> public/assets/models/town/town.glb.

WORLD coordinates (isolated outdoor town chunk at origin, y up; Blender = P(x, z, y) = (x, -z, y)):
  - Compact handcrafted ~440 m coastal loop road (8.6 m asphalt width, kerbs, Yorkstone sidewalks, white lane dashes, zebra crossings):
      * North High Street & Manager's Terrace: z = +32 (x -72 .. +72)
      * South Harbour Seafront Promenade:      z = -32 (x -72 .. +72)
      * East Stadium Approach Avenue:          x = +72 (z -32 .. +32)
      * West Harbour Hill Lane:                x = -72 (z -32 .. +32)
  - 5 Hero Landmarks:
      1. Manager's Coastal Cottage & Driveway (x = -58, z = +41; driveway at x = -52, z = +36.8; door_town_home)
      2. The Anchor & Whistle Supporters' Pub (x = -18, z = +41.5; screen_pub_sign, screen_pub_board, barrels, picnic tables, door_town_pub)
      3. Port Calloway High Street Club Shop  (x = +12, z = +41.5; screen_town_shop_sign, screen_town_poster, backlit shirt display, door_town_shop)
      4. The Quay Coffee House Harbour Cafe   (x = +38, z = +41.5; screen_cafe_board, striped awning, CoffeeCart_01, bistro tables, door_town_cafe)
      5. The Lanternworks Stadium Gateway     (x = +80..+98, z = -34..+34; red-brick stand flank, 2 x 44 m floodlight pylons,
         Security Gatehouse, live_town_boom barrier at x = 79, z = 0, screen_stadium_gate_sign)
  - Central Port Calloway Clocktower Square (x -46..+46, z -18..+18): Victorian brick & stone clocktower (14 m),
    club banners (live_town_banner_*), benches, shrubs, street lamps, kerbside CC-BY parked cars.
  - South Harbour Seafront (z -36..-95): stone sea wall, iron bollards, timber jetty, deep harbour water,
    3 handcrafted moored coastal boats, 2 red steel harbour cranes with blinking BeaconRed tips.

  blender -b --factory-startup -P tools/blender/build_town.py -- public/assets/models/town/town.glb
"""
import math
import pathlib
import random
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Euler, Matrix  # noqa: E402
import room_kit as K  # noqa: E402
from room_kit import ball, box, cyl, mat, plane  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = pathlib.Path(argv[0]).resolve()
HERE = pathlib.Path(__file__).resolve().parent
K.start([HERE / 'room_tex', HERE / 'office_tex'])
rnd = random.Random(2026)


def P(x, z, y):
    return (x, -z, y)


_BM = {}


def B(name, x, z, y, sx, sz, sy, m, rx=0.0, ry=0.0, rz=0.0, bevel=0.0, uv=True):
    """Fast O(1) static box batcher per material."""
    if bevel > 0 or name.startswith(K.KEEP):
        return box(name, P(x, z, y), (sx, sz, sy), m, rx=rx, ry=ry, rz=-rz, bevel=bevel, uv=uv)
    bm = _BM.get(m.name)
    if bm is None:
        bm = [bmesh.new(), m]
        _BM[m.name] = bm
    mat4 = (
        Matrix.Translation(P(x, z, y))
        @ Euler((math.radians(rx), math.radians(ry), math.radians(-rz)), 'XYZ').to_matrix().to_4x4()
        @ Matrix.Diagonal((sx, sz, sy, 1.0))
    )
    res = bmesh.ops.create_cube(bm[0], size=1.0, matrix=mat4)
    uv_layer = bm[0].loops.layers.uv.verify()
    verts = set(res['verts'])
    for f in bm[0].faces:
        if f.verts[0] in verts:
            n = f.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            for lp in f.loops:
                co = lp.vert.co
                if az >= ax and az >= ay:
                    lp[uv_layer].uv = (co.x, co.y)
                elif ax >= ay:
                    lp[uv_layer].uv = (co.y, co.z)
                else:
                    lp[uv_layer].uv = (co.x, co.z)
    return None


def flush():
    for mat_name, (bm, m) in _BM.items():
        me = bpy.data.meshes.new(f'town_{mat_name}')
        bm.to_mesh(me)
        bm.free()
        me.materials.append(m)
        o = bpy.data.objects.new(f'town_{mat_name}', me)
        K.coll().objects.link(o)
    _BM.clear()


M = {
    'brick': mat('Brick', tex='brick', rough=0.92, normal='n_brick', normal_strength=1.0),
    'brick_dark': mat('BrickDark', tex='brick', tint=(0.68, 0.62, 0.58), rough=0.94, normal='n_brick', normal_strength=1.0),
    'render_cream': mat('RenderCream', tex='concrete', tint=(1.22, 1.16, 1.04), rough=0.88, normal='n_concrete', normal_strength=0.4),
    'render_sage': mat('RenderSage', tex='concrete', tint=(0.84, 0.94, 0.86), rough=0.88, normal='n_concrete', normal_strength=0.4),
    'render_ochre': mat('RenderOchre', tex='concrete', tint=(1.18, 1.00, 0.76), rough=0.88, normal='n_concrete', normal_strength=0.4),
    'stone': mat('StoneTrim', tex='concrete', tint=(1.12, 1.08, 1.00), rough=0.85, normal='n_concrete', normal_strength=0.6),
    'concrete': mat('Concrete', tex='concrete', rough=0.9, normal='n_concrete', normal_strength=0.8),
    'slate': mat('SlateRoof', (0.14, 0.16, 0.19), rough=0.72, metal=0.12),
    'copper': mat('CopperSpire', (0.24, 0.44, 0.38), rough=0.48, metal=0.55),
    'tarmac': mat('Tarmac', tex='tarmac', rough=0.86, normal='n_tarmac', normal_strength=1.0),
    'paving': mat('Paving', tex='paving', rough=0.85, normal='n_paving', normal_strength=1.0),
    'grass': mat('Grass', tex='grass', rough=0.95, normal='n_grass', normal_strength=0.8),
    'kerb': mat('Kerb', (0.56, 0.55, 0.51), rough=0.82),
    'paint_white': mat('RoadPaint', (0.88, 0.88, 0.84), rough=0.7),
    'paint_yellow': mat('RoadYellow', (0.90, 0.70, 0.08), rough=0.68),
    'windows': mat('WindowsLit', (0.04, 0.07, 0.11), rough=0.08, metal=0.35, emit=(1.0, 0.76, 0.42), strength=1.0),
    'glass_shop': mat('ShopGlass', (0.65, 0.78, 0.86), rough=0.06, alpha=0.22),
    'pub_timber': mat('PubTimber', (0.09, 0.14, 0.10), rough=0.68),
    'oak': mat('OakDoor', tex='planks', tint=(0.62, 0.48, 0.36), rough=0.58),
    'awning_r': mat('AwningRed', (0.56, 0.12, 0.12), rough=0.85),
    'awning_w': mat('AwningCream', (0.92, 0.89, 0.82), rough=0.85),
    'steel_dark': mat('SteelDark', (0.12, 0.13, 0.15), rough=0.45, metal=0.8),
    'steel': mat('Steel', (0.58, 0.60, 0.63), rough=0.35, metal=0.9),
    'brass': mat('Brass', (0.82, 0.64, 0.26), rough=0.25, metal=0.95),
    'fence_green': mat('FenceGreen', (0.11, 0.25, 0.17), rough=0.55, metal=0.65),
    'primary': mat('ClubPrimary', (0.04, 0.08, 0.22), rough=0.58),
    'secondary': mat('ClubSecondary', (0.88, 0.64, 0.10), rough=0.45),
    'sign_base': mat('SignBase', (0.05, 0.07, 0.12), rough=0.35),
    'lamp': mat('LampGlow', emit=(1.0, 0.85, 0.60), strength=10.0),
    'flood': mat('FloodGlow', emit=(1.0, 0.98, 0.92), strength=26.0),
    'pole_r': mat('BoomRed', (0.82, 0.08, 0.08), rough=0.4),
    'beacon_red': mat('BeaconRed', (0.95, 0.06, 0.04), rough=0.2, emit=(1.0, 0.08, 0.04), strength=9.0),
    'crane': mat('HarbourCrane', (0.62, 0.18, 0.11), rough=0.65, metal=0.35),
    'water': mat('HarbourWater', (0.03, 0.09, 0.16), rough=0.14, metal=0.28),
    'hull_w': mat('BoatWhite', (0.88, 0.89, 0.86), rough=0.45),
    'hull_b': mat('BoatBlue', (0.09, 0.22, 0.42), rough=0.48),
    'roof': mat('StandRoof', (0.20, 0.21, 0.24), rough=0.45, metal=0.5),
}

# ==============================================================================
# 1. BASE GROUND, COASTAL LOOP ROAD (8.6 m wide), KERBS, SIDEWALKS & MARKINGS
# ==============================================================================
# Surrounding coastal ground apron & harbour sea
B('town_base_ground', 0, 12, -0.14, 240, 140, 0.16, M['grass'])
B('harbour_sea', 0, -92, -0.75, 420, 112, 0.2, M['water'])
# Stone harbour sea wall along z = -37.2 (x -110..+110)
B('sea_wall', 0, -37.6, -0.35, 220, 1.2, 1.25, M['stone'])
B('sea_wall_coping', 0, -37.2, 0.34, 220, 0.48, 0.16, M['kerb'])

# Asphalt Loop Road (centreline rect: x = ±72, z = ±32; road half-width = 4.3 m -> outer edge ±76.3 / ±36.3)
B('road_north', 0, 32.0, -0.02, 152.6, 8.6, 0.08, M['tarmac'])
B('road_south', 0, -32.0, -0.02, 152.6, 8.6, 0.08, M['tarmac'])
B('road_east', 72.0, 0, -0.02, 8.6, 55.4, 0.08, M['tarmac'])
B('road_west', -72.0, 0, -0.02, 8.6, 55.4, 0.08, M['tarmac'])
# Stadium Gatehouse entry spur east from x = 76.3..84 at z = 0
B('road_stadium_spur', 80.5, 0, -0.02, 9.0, 8.2, 0.08, M['tarmac'])
# Manager's Cottage paved driveway pad (x = -52, z = +36.3..+41.5)
B('home_driveway', -52.0, 38.6, 0.02, 4.8, 5.2, 0.08, M['paving'])

# Raised Yorkstone Sidewalks (y = 0.08) framing both sides of the loop
B('walk_north', 0, 38.8, 0.04, 162.0, 4.8, 0.12, M['paving'])
B('walk_south', 0, -36.5, 0.04, 162.0, 2.2, 0.12, M['paving'])
B('walk_west', -78.5, 0, 0.04, 4.4, 72.0, 0.12, M['paving'])
B('walk_east_n', 77.8, 19.5, 0.04, 3.0, 31.0, 0.12, M['paving'])
B('walk_east_s', 77.8, -19.5, 0.04, 3.0, 31.0, 0.12, M['paving'])
# Inner square perimeter sidewalk (x -67.6..+67.6, z -27.6..+27.6)
B('walk_in_n', 0, 26.2, 0.04, 135.2, 3.0, 0.12, M['paving'])
B('walk_in_s', 0, -26.2, 0.04, 135.2, 3.0, 0.12, M['paving'])
B('walk_in_w', -66.1, 0, 0.04, 3.0, 49.4, 0.12, M['paving'])
B('walk_in_e', 66.1, 0, 0.04, 3.0, 49.4, 0.12, M['paving'])

# Crisp Stone Kerbs along road edges
for kz in (36.35, 27.65, -27.65, -36.35):
    B('kerb_h', 0, kz, 0.07, 135.4 if abs(kz) < 30 else 153.0, 0.22, 0.14, M['kerb'])
for kx in (-67.65, 67.65):
    B('kerb_v', kx, 0, 0.07, 0.22, 55.4, 0.14, M['kerb'])

# White dashed center lane markings & zebra crossings
for x in range(-66, 68, 6):
    B('dash_n', x, 32.0, 0.025, 2.8, 0.14, 0.01, M['paint_white'])
    B('dash_s', x, -32.0, 0.025, 2.8, 0.14, 0.01, M['paint_white'])
for z in range(-26, 28, 6):
    B('dash_e', 72.0, z, 0.025, 0.14, 2.8, 0.01, M['paint_white'])
    B('dash_w', -72.0, z, 0.025, 0.14, 2.8, 0.01, M['paint_white'])
# Zebra crossings at Pub/Shop & Town Square
for zx in (-4.0, 24.0):
    for stripe in range(-3, 4):
        B('zebra', zx, 32.0 + stripe * 1.1, 0.026, 2.6, 0.45, 0.01, M['paint_white'])


# ==============================================================================
# 2. NORTH HIGH STREET — CONTINUOUS COASTAL ARCHITECTURE & 4 HERO LANDMARKS
# ==============================================================================
def add_terrace_house(x, z, w, d, h, wall_mat, roof_mat, trim_mat=M['stone'], floors=2, shop_color=None):
    """Detailed British coastal terraced townhouse / shop with pitched slate roof, chimneys & recessed mullioned windows."""
    B('house_body', x, z, h / 2, w, d, h, wall_mat)
    # Pitched gable roof + ridge + chimney stack & pots
    for s in (-1, 1):
        B('roof_slope', x, z + s * (d * 0.26), h + 1.1, w + 0.18, d * 0.62, 0.22, roof_mat, rx=s * 28)
    B('roof_ridge', x, z, h + 2.02, w + 0.2, 0.26, 0.24, roof_mat)
    B('cornice', x, z - d / 2 - 0.08, h - 0.1, w + 0.16, 0.24, 0.22, trim_mat)
    B('chimney', x + w * 0.25, z + 0.3, h + 2.25, 0.95, 0.85, 1.5, M['brick_dark'])
    for cp in (-0.22, 0.22):
        cyl('chimney_pot', P(x + w * 0.25 + cp, z + 0.3, h + 3.15), 0.11, 0.36, M['brick'], v=8)
    # Upper floor mullioned sash windows facing South (-Z)
    cols = max(2, int(w / 2.6))
    for fl in range(1, floors):
        wy = 1.6 + fl * 3.1
        for k in range(cols):
            wx = x - w / 2 + (k + 0.5) * (w / cols)
            B('win_glass', wx, z - d / 2 - 0.03, wy, 1.05, 0.05, 1.65, M['windows'])
            B('win_sill', wx, z - d / 2 - 0.10, wy - 0.86, 1.24, 0.18, 0.10, trim_mat)
            B('win_head', wx, z - d / 2 - 0.08, wy + 0.88, 1.24, 0.14, 0.14, trim_mat)
            B('win_mul_v', wx, z - d / 2 - 0.06, wy, 0.04, 0.05, 1.65, M['steel_dark'])
            B('win_mul_h', wx, z - d / 2 - 0.06, wy, 1.05, 0.05, 0.04, M['steel_dark'])
    # Ground floor: either coloured shopfront or residential windows + door
    if shop_color is not None:
        B('shop_fascia', x, z - d / 2 - 0.16, 3.15, w - 0.2, 0.26, 0.55, shop_color)
        B('shop_win', x - w * 0.12, z - d / 2 - 0.04, 1.65, w * 0.58, 0.06, 2.05, M['windows'])
        B('shop_door', x + w * 0.30, z - d / 2 - 0.04, 1.25, 1.05, 0.08, 2.35, M['oak'])
    else:
        for k in range(cols):
            wx = x - w / 2 + (k + 0.5) * (w / cols)
            if k == 0:
                B('res_door', wx, z - d / 2 - 0.04, 1.15, 0.98, 0.08, 2.2, M['primary'])
                B('res_step', wx, z - d / 2 - 0.28, 0.10, 1.2, 0.5, 0.18, trim_mat)
            else:
                B('win_gf', wx, z - d / 2 - 0.03, 1.65, 1.12, 0.05, 1.55, M['windows'])
                B('win_gf_sill', wx, z - d / 2 - 0.10, 0.84, 1.30, 0.18, 0.10, trim_mat)


# --- LANDMARK 1: MANAGER'S COASTAL COTTAGE & DRIVEWAY (x = -58, z = +44.5) ---
add_terrace_house(-69.0, 46.5, 10.0, 9.5, 6.8, M['brick'], M['slate'], floors=2)
# Manager's Cottage hero facade (x = -58, width 8.5 m, front wall at z = 41.2)
B('mgr_house_body', -58.0, 45.8, 3.5, 8.6, 9.2, 7.0, M['brick'])
for s in (-1, 1):
    B('mgr_roof', -58.0, 45.8 + s * 2.4, 8.1, 8.9, 5.6, 0.22, M['slate'], rx=s * 28)
B('mgr_ridge', -58.0, 45.8, 9.0, 8.9, 0.26, 0.24, M['slate'])
B('mgr_chimney', -55.2, 46.2, 9.3, 1.0, 0.9, 1.6, M['brick_dark'])
# Front bay window + warm upper windows + stone porch + timber front door (door_town_home)
B('mgr_bay_base', -60.2, 40.9, 0.55, 2.8, 0.75, 1.1, M['brick'])
B('mgr_bay_win', -60.2, 40.55, 1.85, 2.5, 0.08, 1.55, M['windows'])
B('mgr_bay_cap', -60.2, 40.9, 2.75, 3.0, 0.9, 0.18, M['stone'])
for wx in (-60.2, -56.0):
    B('mgr_uwin', wx, 41.16, 5.05, 1.18, 0.06, 1.68, M['windows'])
    B('mgr_usill', wx, 41.08, 4.18, 1.38, 0.20, 0.10, M['stone'])
B('mgr_porch_roof', -56.2, 40.6, 2.65, 2.1, 1.35, 0.16, M['slate'])
for sx in (-0.88, 0.88):
    B('mgr_porch_post', -56.2 + sx, 40.05, 1.35, 0.12, 0.12, 2.5, M['stone'])
B('door_town_home', -56.2, 41.15, 1.15, 1.05, 0.08, 2.25, M['primary'])
B('mgr_garden_wall', -60.2, 39.2, 0.45, 5.2, 0.25, 0.85, M['brick'])
B('mgr_garden_cap', -60.2, 39.2, 0.90, 5.3, 0.34, 0.08, M['stone'])
K.ph_model('industrial_wall_lamp', 'mgr_porch_lamp', P(-55.2, 41.05, 2.15), 180, orient='native', max_tris=900)
ball('light_town_home', P(-55.2, 40.85, 2.02), (0.09, 0.09, 0.09), M['lamp'], 8)
K.ph_model('shrub_03', 'mgr_shrub', P(-61.5, 39.8, 0.10), 0, orient='native', max_tris=1400)
# Small driveway sign post
cyl('home_sign_post', P(-54.8, 40.5, 0.65), 0.035, 1.3, M['steel_dark'], v=8)
plane('screen_home_plate', P(-54.8, 40.44, 1.18), 0.72, 0.24, M['sign_base'], rot=(90, 0, 180))

# Infill coastal terraces between Manager's Driveway (-48) and Supporters' Pub (-27)
add_terrace_house(-41.5, 46.5, 10.5, 10.0, 7.6, M['render_cream'], M['slate'], floors=2)
add_terrace_house(-31.5, 46.5, 9.5, 10.0, 8.2, M['brick_dark'], M['slate'], floors=2, shop_color=M['pub_timber'])

# --- LANDMARK 2: THE ANCHOR & WHISTLE SUPPORTERS' PUB (x = -18, z = +45.5) ---
B('pub_gf', -18.0, 46.0, 1.9, 15.6, 9.6, 3.8, M['pub_timber'])
B('pub_uf', -18.0, 46.0, 5.8, 15.6, 9.6, 4.0, M['brick'])
B('pub_cornice', -18.0, 41.1, 3.85, 16.0, 0.35, 0.28, M['stone'])
for s in (-1, 1):
    B('pub_roof', -18.0, 46.0 + s * 2.5, 8.9, 16.0, 5.8, 0.24, M['slate'], rx=s * 26)
B('pub_ridge', -18.0, 46.0, 9.8, 16.0, 0.28, 0.24, M['slate'])
for chx in (-24.0, -12.0):
    B('pub_chimney', chx, 46.5, 10.2, 1.1, 1.0, 1.9, M['brick_dark'])
# Warm glowing bow windows with mullions + upper windows + pub fascia sign + timber door (door_town_pub)
for pwx in (-23.2, -20.0, -15.4, -12.4):
    B('pub_win_gf', pwx, 41.16, 1.95, 2.2, 0.08, 1.85, M['windows'])
    B('pub_win_mull_v', pwx, 41.10, 1.95, 0.06, 0.06, 1.85, M['pub_timber'])
    B('pub_win_mull_h', pwx, 41.10, 1.95, 2.22, 0.06, 0.06, M['pub_timber'])
    B('pub_win_sill_gf', pwx, 41.05, 1.00, 2.34, 0.18, 0.10, M['stone'])
    B('pub_win_uf', pwx, 41.16, 5.85, 1.35, 0.08, 1.75, M['windows'])
    B('pub_sill_uf', pwx, 41.06, 4.92, 1.52, 0.20, 0.10, M['stone'])
B('pub_fascia', -18.0, 41.04, 3.46, 14.8, 0.24, 0.62, M['pub_timber'])
plane('screen_pub_sign', P(-18.0, 40.90, 3.46), 11.5, 0.48, M['sign_base'], rot=(90, 0, 180))
B('door_town_pub', -17.8, 41.15, 1.25, 1.55, 0.10, 2.45, M['oak'])
# Sidewalk A-frame pub chalkboard (live matchday/form banter!)
B('pub_board_frame', -15.8, 39.2, 0.68, 0.88, 0.14, 1.24, M['pub_timber'], bevel=0.01)
plane('screen_pub_board', P(-15.8, 39.12, 0.72), 0.76, 1.02, M['sign_base'], rot=(90, 0, 180))
# Poly Haven CC0 wine barrels, beer-garden picnic tables & brass pub wall lamps!
for bx in (-21.8, -14.2):
    K.ph_model('wine_barrel_01', f'pub_barrel_{int(abs(bx))}', P(bx, 40.3, 0.10), 0, orient='native', max_tris=1200)
K.ph_model('wooden_picnic_table', 'pub_picnic_w', P(-23.2, 38.6, 0.10), 0, orient='native', max_tris=1500)
K.ph_model('wooden_picnic_table', 'pub_picnic_e', P(-12.2, 38.6, 0.10), 0, orient='native', max_tris=1500)
for lx in (-21.5, -14.5):
    K.ph_model('industrial_wall_lamp', f'pub_lamp_{int(abs(lx))}', P(lx, 41.05, 2.75), 180, orient='native', max_tris=900)
    ball(f'light_town_pub_{int(abs(lx))}', P(lx, 40.82, 2.62), (0.10, 0.10, 0.10), M['lamp'], 8)

# Infill terraced shop between Pub (-10) and Club Shop (+4)
add_terrace_house(-3.5, 46.5, 13.0, 10.0, 8.6, M['render_ochre'], M['slate'], floors=3, shop_color=M['brick_dark'])

# --- LANDMARK 3: PORT CALLOWAY CLUB SHOP — HIGH STREET BRANCH (x = +12, z = +46.0) ---
B('cshop_body', 12.0, 46.2, 4.1, 13.6, 9.8, 8.2, M['brick'])
for s in (-1, 1):
    B('cshop_roof', 12.0, 46.2 + s * 2.5, 9.3, 13.9, 5.8, 0.22, M['slate'], rx=s * 26)
B('cshop_ridge', 12.0, 46.2, 10.2, 13.9, 0.26, 0.22, M['slate'])
# Club-primary shopfront fascia + gold trim + live canvas sign
B('cshop_fascia', 12.0, 41.1, 3.55, 13.4, 0.34, 0.68, M['primary'])
B('cshop_trim', 12.0, 40.91, 3.24, 13.4, 0.04, 0.10, M['secondary'])
plane('screen_town_shop_sign', P(12.0, 40.90, 3.56), 11.2, 0.48, M['sign_base'], rot=(90, 0, 180))
# Wide backlit shop display windows + club shirt mannequins visible inside!
B('cshop_backing', 12.0, 42.1, 1.75, 12.2, 0.12, 2.8, M['windows'])
B('cshop_glass', 12.0, 41.22, 1.75, 12.2, 0.05, 2.75, M['glass_shop'], uv=False)
for sx in (7.8, 9.8, 14.2, 16.2):
    B('shirt_bust', sx, 41.65, 1.48, 0.48, 0.24, 0.66, M['primary'] if int(sx) % 2 == 0 else M['secondary'])
    cyl('shirt_stand', P(sx, 41.65, 0.65), 0.04, 1.25, M['steel'], v=8)
B('door_town_shop', 12.0, 41.20, 1.25, 1.55, 0.08, 2.45, M['steel_dark'])
# Illuminated fixture poster cabinet beside shop door
B('cshop_poster_cab', 17.8, 41.18, 1.72, 1.22, 0.16, 1.68, M['brass'], bevel=0.015)
plane('screen_town_poster', P(17.8, 41.09, 1.72), 1.02, 1.48, M['sign_base'], rot=(90, 0, 180))
for wx in (7.5, 10.5, 13.5, 16.5):
    B('cshop_uwin', wx, 41.26, 6.0, 1.22, 0.06, 1.72, M['windows'])
    B('cshop_usill', wx, 41.18, 5.08, 1.40, 0.18, 0.10, M['stone'])

# Infill townhouse between Club Shop (+19) and Harbour Cafe (+31)
add_terrace_house(25.0, 46.5, 11.8, 10.0, 7.8, M['render_sage'], M['slate'], floors=2, shop_color=M['primary'])

# --- LANDMARK 4: THE QUAY COFFEE HOUSE — HARBOUR CAFE (x = +38, z = +46.0) ---
B('cafe_body', 38.0, 46.2, 3.8, 13.8, 9.8, 7.6, M['render_cream'])
for s in (-1, 1):
    B('cafe_roof', 38.0, 46.2 + s * 2.5, 8.7, 14.1, 5.8, 0.22, M['slate'], rx=s * 26)
B('cafe_ridge', 38.0, 46.2, 9.6, 14.1, 0.26, 0.22, M['slate'])
# Warm timber cafe frontage + striped burgundy/cream canvas awning!
B('cafe_fascia', 38.0, 41.1, 3.50, 13.4, 0.30, 0.60, M['awning_r'])
plane('screen_cafe_sign', P(38.0, 40.93, 3.50), 10.8, 0.44, M['sign_base'], rot=(90, 0, 180))
for ak in range(12):
    B('cafe_awning', 32.2 + ak * 1.05, 40.3, 2.95, 1.04, 1.85, 0.06, M['awning_r'] if ak % 2 == 0 else M['awning_w'], rx=18)
for cwx in (33.8, 42.2):
    B('cafe_win_gf', cwx, 41.25, 1.65, 3.8, 0.06, 2.15, M['windows'])
    for dm in (-1.2, 0.0, 1.2):
        B('cafe_mull_v', cwx + dm, 41.20, 1.65, 0.05, 0.05, 2.15, M['oak'])
    B('cafe_mull_h', cwx, 41.20, 1.72, 3.82, 0.05, 0.05, M['oak'])
for cwx in (33.5, 36.5, 39.5, 42.5):
    B('cafe_win_uf', cwx, 41.26, 5.65, 1.18, 0.06, 1.65, M['windows'])
    B('cafe_sill_uf', cwx, 41.18, 4.78, 1.36, 0.18, 0.10, M['stone'])
B('door_town_cafe', 38.0, 41.22, 1.25, 1.50, 0.08, 2.45, M['oak'])
# Cafe sidewalk chalkboard menu (screen_cafe_board)
B('cafe_board_frame', 36.2, 39.4, 0.66, 0.84, 0.12, 1.18, M['oak'], bevel=0.01)
plane('screen_cafe_board', P(36.2, 39.32, 0.70), 0.72, 0.96, M['sign_base'], rot=(90, 0, 180))
# Poly Haven CC0 outdoor bistro table/chair sets + CoffeeCart_01 + planter boxes!
K.ph_model('outdoor_table_chair_set_01', 'cafe_set_w', P(33.5, 38.6, 0.10), 0, orient='native', max_tris=2000)
K.ph_model('outdoor_table_chair_set_01', 'cafe_set_e', P(42.5, 38.6, 0.10), 15, orient='native', max_tris=2000)
K.ph_model('CoffeeCart_01', 'cafe_coffee_cart', P(40.2, 39.8, 0.10), 180, orient='native', max_tris=2200)
K.ph_model('planter_box_01', 'cafe_planter_w', P(31.2, 39.5, 0.10), 0, orient='native', max_tris=1200)
K.ph_model('planter_box_01', 'cafe_planter_e', P(44.8, 39.5, 0.10), 0, orient='native', max_tris=1200)
ball('light_town_cafe', P(38.0, 40.3, 2.75), (0.10, 0.10, 0.10), M['lamp'], 8)

# East corner infill terraces leading down to Stadium Approach
add_terrace_house(52.5, 46.5, 13.5, 10.0, 8.2, M['brick'], M['slate'], floors=2)
add_terrace_house(65.5, 46.5, 12.0, 10.0, 7.6, M['render_ochre'], M['slate'], floors=2)

# West Harbour Hill terraces flanking x = -86 (z = -24..+28)
for wz, wm in ((22, M['brick']), (10, M['render_cream']), (-2, M['brick_dark']), (-14, M['render_sage']), (-26, M['brick'])):
    B('west_house', -86.0, wz, 3.8, 10.0, 11.4, 7.6, wm)
    B('west_roof', -86.0, wz, 8.4, 10.6, 11.6, 1.8, M['slate'])
    for wy in (2.0, 5.2):
        for dz in (-3.2, 0.0, 3.2):
            B('west_win', -80.96, wz + dz, wy, 0.06, 1.15, 1.55, M['windows'])


# ==============================================================================
# 3. LANDMARK 5: EAST STADIUM APPROACH & SECURITY GATEHOUSE (x = +79..+98)
# ==============================================================================
# Brick & Green Palisade Security Fence along x = 79.2 with 8.4 m vehicle gateway at z = -4.2..+4.2
for fz0, fz1 in ((-32.0, -5.2), (5.2, 32.0)):
    flen = fz1 - fz0
    fmid = (fz0 + fz1) / 2
    B('stad_wall_low', 79.2, fmid, 0.48, 0.36, flen, 0.96, M['brick'])
    B('stad_wall_cap', 79.2, fmid, 1.00, 0.44, flen, 0.10, M['stone'])
    n_bars = int(flen / 0.38)
    for k in range(n_bars):
        B('stad_paling', 79.2, fz0 + 0.18 + k * 0.38, 1.78, 0.04, 0.04, 1.48, M['fence_green'])
    for ry in (1.28, 2.32):
        B('stad_rail', 79.2, fmid, ry, 0.05, flen, 0.05, M['fence_green'])
for pz in (-32.0, -18.0, -5.0, 5.0, 18.0, 32.0):
    B('stad_pier', 79.2, pz, 1.38, 0.68, 0.68, 2.76, M['brick'])
    B('stad_pier_cap', 79.2, pz, 2.82, 0.78, 0.78, 0.14, M['stone'])

# Security Gatehouse + Animated Boom Barrier (live_town_boom) at x = 79.2, z = 0!
B('tgh_base', 80.2, -5.8, 0.52, 2.4, 2.2, 1.04, M['brick'])
B('tgh_glass', 80.2, -5.8, 1.72, 2.3, 2.1, 1.36, M['windows'])
B('tgh_roof', 80.2, -5.8, 2.54, 3.0, 2.8, 0.24, M['roof'])
B('tgh_box', 79.2, -4.4, 0.58, 0.44, 0.44, 1.16, M['paint_yellow'], bevel=0.02)
boom_parts = [
    box(f'tboom_seg_{bk}', P(0.0, 0.45 + bk * 0.85, 0.0), (0.09, 0.85, 0.11), M['pole_r'] if bk % 2 == 0 else M['paint_white'])
    for bk in range(9)
]
K.parent(boom_parts, 'live_town_boom', loc=P(79.2, -4.4, 1.02))
# Illuminated Stadium Gateway Sign Overhead Arch (clear height 5.2 m so cars pass easily underneath!)
for sz in (-4.8, 4.8):
    B('gate_arch_post', 79.2, sz, 2.9, 0.36, 0.36, 5.8, M['steel_dark'])
B('gate_arch_beam', 79.2, 0, 5.65, 0.42, 10.2, 0.85, M['primary'])
B('gate_arch_trim', 78.98, 0, 5.26, 0.05, 10.2, 0.10, M['secondary'])
plane('screen_stadium_gate_sign', P(78.96, 0, 5.68), 8.6, 0.58, M['sign_base'], rot=(90, 0, -90))
ball('light_town_gate', P(79.2, 0, 5.10), (0.14, 0.14, 0.14), M['lamp'], 8)

# Recognizable Heritage Red-Brick Flank of The Lanternworks Stadium behind the fence (x = 92..108)
B('stad_facade', 95.0, 0, 6.2, 14.0, 62.0, 12.4, M['brick'])
# Recessed dark driveway portal behind the open Players & Staff Gatehouse (x = 87.9, z = 0)
B('stad_portal_void', 87.92, 0, 2.35, 0.24, 7.6, 4.7, M['steel_dark'])
B('stad_portal_head', 87.78, 0, 4.78, 0.42, 8.2, 0.36, M['stone'])
for pz in (-3.95, 3.95):
    B('stad_portal_jamb', 87.80, pz, 2.35, 0.40, 0.42, 4.7, M['stone'])
    B('stad_portal_lane', 83.6, pz * 0.72, 0.025, 8.4, 0.14, 0.015, M['paint_yellow'])
B('stad_parapet', 87.9, 0, 12.6, 0.6, 62.5, 0.5, M['stone'])
B('stad_upper_roof', 99.0, 0, 17.8, 22.0, 64.0, 1.2, M['roof'])
for rz in range(-26, 28, 8):
    B('stad_roof_truss', 90.0, rz, 18.7, 10.0, 0.32, 0.55, M['steel_dark'])
for wy in (5.8, 9.6):
    for wz in range(-24, 26, 4):
        B('stad_win', 87.95, wz, wy, 0.08, 1.4, 2.4, M['windows'])
# 2 towering 40 m open-lattice Stadium Floodlight Pylons visible from EVERY street in town!
for pz in (-28.0, 28.0):
    px = 96.0
    for dx in (-0.9, 0.9):
        for dz in (-0.9, 0.9):
            cyl('stad_pylon_leg', P(px + dx, pz + dz, 19.0), 0.14, 38.0, M['steel_dark'], v=6)
    for ring_y in (8, 16, 24, 32, 37):
        B('stad_pylon_ring', px, pz, ring_y, 2.0, 2.0, 0.18, M['steel_dark'])
    B('stad_flood_frame', px - 0.5, pz, 39.2, 0.5, 6.4, 3.6, M['steel_dark'])
    B('stad_flood_bank', px - 0.8, pz, 39.2, 0.12, 5.8, 3.0, M['flood'])


# ==============================================================================
# 4. CENTRAL PORT CALLOWAY TOWN SQUARE & VICTORIAN HARBOUR CLOCKTOWER
# ==============================================================================
B('sq_plaza', 0, 0, 0.05, 118.0, 46.0, 0.12, M['paving'])
B('sq_lawn_w', -32.0, 0, 0.09, 36.0, 32.0, 0.12, M['grass'])
B('sq_lawn_e', 32.0, 0, 0.09, 36.0, 32.0, 0.12, M['grass'])
B('sq_centre_pad', 0, 0, 0.12, 18.0, 18.0, 0.14, M['stone'])
# Victorian Brick & Stone Harbour Clocktower (x = 0, z = 0, 14.5 m tall!)
B('clock_plinth', 0, 0, 0.9, 4.4, 4.4, 1.8, M['stone'])
B('clock_shaft', 0, 0, 5.4, 3.2, 3.2, 7.4, M['brick'])
B('clock_collar', 0, 0, 9.2, 3.8, 3.8, 0.45, M['stone'])
B('clock_head', 0, 0, 10.6, 3.4, 3.4, 2.4, M['stone'])
for sx, sz in ((1.72, 0), (-1.72, 0), (0, 1.72), (0, -1.72)):
    cyl('clock_face', P(sx, sz, 10.6), 0.82, 0.06, M['windows'], axis='X' if sx else 'Y', v=20)
    cyl('clock_rim', P(sx * 0.99, sz * 0.99, 10.6), 0.92, 0.05, M['brass'], axis='X' if sx else 'Y', v=20)
# Copper spire pyramid
B('clock_spire_1', 0, 0, 12.4, 2.8, 2.8, 1.4, M['copper'])
B('clock_spire_2', 0, 0, 13.6, 1.6, 1.6, 1.4, M['copper'])
cyl('clock_finial', P(0, 0, 14.8), 0.06, 1.4, M['brass'], v=8)

# Matchday Club Street Banners in Town Square (shown on Matchday, hidden midweek)
for bk, bx in enumerate((-22.0, -8.0, 8.0, 22.0)):
    cyl('banner_pole', P(bx, 18.5, 3.2), 0.08, 6.4, M['steel_dark'], v=8)
    parts = [
        box(f'tban_p_{bk}', P(0, 0, 4.5), (0.95, 0.04, 2.2), M['primary']),
        box(f'tban_s_{bk}', P(0, -0.025, 4.5), (0.96, 0.02, 0.36), M['secondary']),
    ]
    K.parent(parts, f'live_town_banner_{bk}', loc=P(bx, 18.5, 0.0))

# Square benches, shrubs, planter boxes & trees
for sx, sz in ((-24, 11), (-24, -11), (24, 11), (24, -11), (-42, 0), (42, 0)):
    K.ph_model('shrub_04' if (sx + sz) % 2 == 0 else 'shrub_03', f'sq_shrub_{sx}_{sz}', P(sx, sz, 0.14), 0, orient='native', max_tris=1400)
for bx, bz, rot in ((-12, 8, 180), (12, 8, 180), (-12, -8, 0), (12, -8, 0), (0, -35.8, 0), (-36, -35.8, 0), (36, -35.8, 0)):
    K.ph_model('painted_wooden_bench', f'town_bench_{bx}_{bz}', P(bx, bz, 0.10), rot, max_tris=1500)


# ==============================================================================
# 5. SOUTH HARBOUR SEAFRONT — JETTY, MOORED BOATS & HARBOUR CRANES
# ==============================================================================
# Timber jetty & iron mooring bollards
B('harbour_jetty', -10.0, -45.5, 0.05, 5.2, 16.0, 0.25, M['oak'])
for jz in (-40, -45, -50, -53):
    for jx in (-12.2, -7.8):
        cyl('jetty_piling', P(jx, jz, -0.4), 0.16, 1.4, M['brick_dark'], v=8)
for bx in range(-64, 68, 12):
    cyl('quay_bollard', P(bx, -36.8, 0.35), 0.14, 0.55, M['steel_dark'], v=10)
    cyl('quay_bollard_cap', P(bx, -36.8, 0.65), 0.18, 0.08, M['steel_dark'], v=10)

# 3 Handcrafted coastal fishing / sail boats moored alongside the harbour
for i, (bx, bz, rot, hull_m) in enumerate(((-22, -46, 8, M['hull_w']), (14, -48, -12, M['hull_b']), (44, -45, 5, M['hull_w']))):
    B(f'boat_hull_{i}', bx, bz, -0.30, 8.2, 2.7, 1.15, hull_m, rz=rot)
    B(f'boat_deck_{i}', bx, bz, 0.32, 7.6, 2.4, 0.14, M['oak'], rz=rot)
    B(f'boat_cabin_{i}', bx - 1.2, bz, 1.05, 2.6, 1.85, 1.35, M['hull_w'], rz=rot)
    B(f'boat_win_{i}', bx - 1.2, bz + 0.94, 1.20, 1.8, 0.05, 0.55, M['windows'], rz=rot)
    cyl(f'boat_mast_{i}', P(bx + 1.6, bz, 3.8), 0.08, 7.2, M['steel'], v=8)

# 2 Tall Red Coastal Harbour Cranes on the far quay with blinking aviation beacons
for cx, cz in ((-58.0, -72.0), (54.0, -76.0)):
    B('crane_base', cx, cz, 1.5, 5.5, 5.5, 3.0, M['concrete'])
    B('crane_tower', cx, cz, 13.0, 2.1, 2.1, 22.0, M['crane'])
    B('crane_jib', cx + 9.0, cz, 23.2, 24.0, 1.2, 1.2, M['crane'])
    B('crane_counter', cx - 6.0, cz, 23.2, 4.5, 1.8, 1.8, M['concrete'])
    ball('crane_beacon', P(cx, cz, 25.0), (0.36, 0.36, 0.36), M['beacon_red'], 8)


# ==============================================================================
# 6. STREET LAMPS, FURNITURE & PARKED CC-BY VEHICLES ALONG PORT CALLOWAY
# ==============================================================================
LAMP_SPOTS = [
    (-56, 36.8), (-34, 36.8), (-10, 36.8), (14, 36.8), (38, 36.8), (60, 36.8),
    (-56, -35.8), (-28, -35.8), (0, -35.8), (28, -35.8), (56, -35.8),
    (66.5, 14.0), (66.5, -14.0), (-66.5, 14.0), (-66.5, -14.0),
]
for i, (lx, lz) in enumerate(LAMP_SPOTS):
    K.ph_model('street_lamp_01', f'town_lamp_{i}', P(lx, lz, 0.10), 0, orient='native', max_tris=1800, height=5.1)
    ball(f'light_town_lamp_{i}', P(lx, lz, 4.88), (0.15, 0.15, 0.19), M['lamp'], 8)

for tx, tz in ((-26, 37.4), (6, 37.4), (45, 37.4), (-16, -35.6), (22, -35.6)):
    K.ph_model('metal_trash_can', f'town_bin_{tx}_{tz}', P(tx, tz, 0.10), 0, orient='native', max_tris=1000)
K.ph_model('fire_hydrant', 'town_hydrant_1', P(-46.0, 36.9, 0.10), 0, orient='native', max_tris=1200)
K.ph_model('fire_hydrant', 'town_hydrant_2', P(52.0, -35.8, 0.10), 0, orient='native', max_tris=1200)
for px in (-44, -6, 26, 54):
    K.ph_model('planter_box_01', f'town_planter_{px}', P(px, 26.2, 0.10), 0, orient='native', max_tris=1000)

# Parked CC-BY Daniel Zhabotinsky vehicles along High Street & Square laybys (cleanly off the driving lanes!)
K.sf_model('compact_07', 'parked_car_1', P(-32.0, 26.0, 0.10), 90)
K.sf_model('shvan_92', 'parked_car_2', P(24.0, 26.0, 0.10), -90)
K.sf_model('compact_07', 'parked_car_3', P(-40.0, -25.8, 0.10), 90)
K.sf_model('shvan_92', 'parked_car_4', P(36.0, -25.8, 0.10), -90)
K.sf_model('lct_truck', 'parked_delivery_truck', P(56.0, 25.6, 0.10), -90)

flush()
K.merge_static()
K.export(OUT)
