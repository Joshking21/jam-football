"""Builds the Manager's Coastal Cottage interior -> public/assets/models/town/home.glb.

WORLD coordinates (isolated room at origin, y up; Blender = P(x, z, y) = (x, -z, y)):
  - Room interior: x -4.5 .. +4.5 (9.0 m wide), z -4.0 .. +4.0 (8.0 m deep), y 0 .. 2.95 m high.
  - South Bay Window (z = -4.0) overlooking Port Calloway Harbour (window_view).
  - West Living Area: cozy sofa_03, mid_century_lounge_chair, modern_coffee_table_01, wool rug,
    brick hearth & fireplace with mantel_clock_01, modern_wooden_cabinet media stand + TV (screen_home_tv),
    wooden_bookshelf_worn + book_encyclopedia_set_01 + desk_lamp_arm_01.
  - East Kitchen & Breakfast Nook: fitted oak/cream kitchen counters, backsplash tiles, upper cabinets,
    vintage_electric_kettle, coffee mugs, wall_clock, oak breakfast table with dining_chair_02 and
    live canvas The Local Gazette newspaper (screen_home_paper).
  - North Hallway (z = +3.9): solid panelled timber front door (door_home_front), brass handle, doormat,
    hallway runner rug, coat stand with club scarf, bench, mirror, modern_ceiling_lamp_01 (light_home_0/1).

  blender -b --factory-startup -P tools/blender/build_home.py -- public/assets/models/town/home.glb
"""
import math
import pathlib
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


def P(x, z, y):
    return (x, -z, y)


_BM = {}


def B(name, x, z, y, sx, sz, sy, m, rx=0.0, ry=0.0, rz=0.0, bevel=0.0, uv=True):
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
        me = bpy.data.meshes.new(f'home_{mat_name}')
        bm.to_mesh(me)
        bm.free()
        me.materials.append(m)
        o = bpy.data.objects.new(f'home_{mat_name}', me)
        K.coll().objects.link(o)
    _BM.clear()


M = {
    'floor': mat('HomeOakFloor', tex='planks', tint=(0.92, 0.84, 0.74), rough=0.58, normal='n_planks', normal_strength=0.6),
    'wall': mat('HomePlaster', tex='concrete', tint=(1.18, 1.13, 1.04), rough=0.88, normal='n_concrete', normal_strength=0.25),
    'wall_accent': mat('HomeWallAccent', (0.14, 0.21, 0.28), rough=0.82),
    'ceiling': mat('HomeCeiling', (0.90, 0.88, 0.84), rough=0.92),
    'oak': mat('HomeOak', tex='planks', tint=(0.68, 0.56, 0.44), rough=0.52, normal='n_planks', normal_strength=0.4),
    'trim_white': mat('HomeTrimWhite', (0.91, 0.89, 0.85), rough=0.45),
    'brick': mat('HomeBrick', tex='brick', rough=0.90, normal='n_brick', normal_strength=0.9),
    'stone': mat('HomeStone', tex='concrete', tint=(0.72, 0.70, 0.68), rough=0.82, normal='n_concrete', normal_strength=0.5),
    'kitchen_cab': mat('KitchenCab', (0.85, 0.83, 0.78), rough=0.42),
    'tile': mat('KitchenTile', (0.88, 0.90, 0.91), rough=0.22),
    'counter': mat('KitchenCounter', (0.28, 0.21, 0.16), rough=0.38),
    'rug': mat('HomeRug', (0.48, 0.22, 0.18), rough=0.95),
    'runner': mat('HomeRunner', (0.15, 0.22, 0.32), rough=0.95),
    'brass': mat('HomeBrass', (0.82, 0.64, 0.26), rough=0.24, metal=0.95),
    'steel': mat('HomeSteel', (0.16, 0.17, 0.19), rough=0.38, metal=0.85),
    'glass': mat('HomeGlass', (0.72, 0.84, 0.90), rough=0.06, alpha=0.22),
    'screen': mat('HomeScreenBase', (0.04, 0.05, 0.07), rough=0.28),
    'paper': mat('HomePaperBase', (0.93, 0.91, 0.86), rough=0.85),
    'lamp': mat('HomeLampGlow', emit=(1.0, 0.86, 0.64), strength=9.0),
    'fire': mat('HomeFireGlow', emit=(1.0, 0.45, 0.12), strength=7.5),
    'primary': mat('ClubPrimary', (0.04, 0.08, 0.22), rough=0.65),
    'secondary': mat('ClubSecondary', (0.88, 0.64, 0.10), rough=0.55),
    'mirror': mat('HomeMirror', (0.78, 0.82, 0.86), rough=0.04, metal=0.96),
    'ceramic': mat('HomeCeramic', (0.92, 0.91, 0.88), rough=0.25),
}

# ==============================================================================
# 1. SHELL: FLOOR, CEILING, WALLS, BAY WINDOW, EXPOSED BEAMS & SKIRTING
# ==============================================================================
W, D, H = 9.0, 8.0, 2.95
B('floor', 0, 0, -0.04, W + 0.4, D + 0.4, 0.08, M['floor'])
B('ceiling', 0, 0, H + 0.04, W + 0.4, D + 0.4, 0.08, M['ceiling'])
# 4 oak ceiling beams for coastal cottage character
for bx in (-3.2, -1.1, 1.1, 3.2):
    B('beam', bx, 0, H - 0.09, 0.16, D, 0.18, M['oak'])

# Walls: West (x = -4.5), East (x = +4.5), North (z = +4.0 with front door opening x -0.55..+0.55), South (z = -4.0 with bay window)
B('wall_w', -4.58, 0, H / 2, 0.16, D + 0.2, H, M['wall'])
B('wall_e', 4.58, 0, H / 2, 0.16, D + 0.2, H, M['wall'])
# North wall around front door (x -0.55..+0.55, y 0..2.18)
B('wall_n_w', -2.55, 4.08, H / 2, 4.0, 0.16, H, M['wall'])
B('wall_n_e', 2.55, 4.08, H / 2, 4.0, 0.16, H, M['wall'])
B('wall_n_top', 0, 4.08, 2.56, 1.2, 0.16, 0.78, M['wall'])
# South wall with wide harbour window opening (x -2.4..+2.4, y 0.82..2.42)
B('wall_s_w', -3.50, -4.08, H / 2, 2.2, 0.16, H, M['wall_accent'])
B('wall_s_e', 3.50, -4.08, H / 2, 2.2, 0.16, H, M['wall_accent'])
B('wall_s_bot', 0, -4.08, 0.41, 4.9, 0.16, 0.82, M['wall_accent'])
B('wall_s_top', 0, -4.08, 2.68, 4.9, 0.16, 0.54, M['wall_accent'])

# White sash window mullions, sill & live harbour skyline view outside window
B('win_sill', 0, -3.96, 0.84, 5.05, 0.30, 0.06, M['trim_white'])
B('win_head', 0, -4.02, 2.43, 5.00, 0.18, 0.06, M['trim_white'])
for wx in (-2.4, -0.8, 0.8, 2.4):
    B('win_mullion_v', wx, -4.02, 1.62, 0.07, 0.10, 1.62, M['trim_white'])
B('win_mullion_h', 0, -4.02, 1.72, 4.82, 0.06, 0.05, M['trim_white'])
# Harbour view canvas plane just outside the bay window (painted in homeModel.ts by beat/time of day!)
plane('window_view', P(0, -4.22, 1.62), 5.2, 1.9, M['screen'], rot=(90, 0, 0))

# Skirting boards & picture rails
for side, wx in (('w', -4.49), ('e', 4.49)):
    B(f'skirt_{side}', wx, 0, 0.07, 0.03, D, 0.14, M['trim_white'])
    B(f'rail_{side}', wx, 0, 2.38, 0.03, D, 0.05, M['trim_white'])
B('skirt_s', 0, -3.99, 0.07, W, 0.03, 0.14, M['trim_white'])
B('skirt_nw', -2.55, 3.99, 0.07, 3.9, 0.03, 0.14, M['trim_white'])
B('skirt_ne', 2.55, 3.99, 0.07, 3.9, 0.03, 0.14, M['trim_white'])

# ==============================================================================
# 2. WEST LIVING AREA — FIREPLACE, SOFA, COFFEE TABLE, MEDIA TV, BOOKSHELF
# ==============================================================================
# Brick chimney breast & cosy hearth on West wall (x = -4.25, z = -0.8)
B('chimney_breast', -4.22, -0.8, H / 2, 0.56, 1.68, H, M['brick'])
B('hearth_slab', -3.86, -0.8, 0.04, 0.62, 1.85, 0.08, M['stone'])
B('fire_box', -3.95, -0.8, 0.42, 0.12, 0.82, 0.72, M['steel'])
B('fire_embers', -3.93, -0.8, 0.18, 0.14, 0.56, 0.16, M['fire'])
B('mantel_shelf', -3.94, -0.8, 1.18, 0.28, 1.86, 0.08, M['oak'], bevel=0.01)
B('light_fire', -3.84, -0.8, 0.34, 0.12, 0.22, 0.12, M['fire'])

# Mantel clock & framed club crest portrait above fireplace
K.ph_model('mantel_clock_01', 'home_mantel_clock', P(-3.94, -0.8, 1.22), -90, orient='native', max_tris=1200)
B('club_frame', -3.92, -0.8, 1.82, 0.04, 0.76, 0.56, M['oak'], bevel=0.01)
plane('screen_home_crest', P(-3.89, -0.8, 1.82), 0.66, 0.46, M['primary'], rot=(90, 0, 90))

# Woven living-room rug
B('living_rug', -1.85, -1.1, 0.008, 2.8, 2.2, 0.015, M['rug'])

# Cozy Poly Haven CC0 Sofa + Armchair + Coffee Table + Books
K.ph_model('sofa_03', 'home_sofa', P(-1.75, -2.55, 0.0), 180, orient='back', max_tris=3200)
K.ph_model('mid_century_lounge_chair', 'home_lounge_chair', P(-0.45, -0.8, 0.0), -90, orient='back', max_tris=2200)
K.ph_model('modern_coffee_table_01', 'home_coffee_table', P(-1.85, -1.05, 0.0), 0, orient='native', max_tris=1600)
K.ph_model('book_encyclopedia_set_01', 'home_coffee_books', P(-1.95, -1.05, 0.43), 18, orient='native', max_tris=1200)
# Ceramic coffee mug on coffee table
cyl('home_mug', P(-1.55, -0.95, 0.48), 0.045, 0.095, M['ceramic'], v=14)

# Media Cabinet + Live Flatscreen TV against West-North wall (x = -2.2, z = +1.35) facing South toward Sofa
K.ph_model('modern_wooden_cabinet', 'home_media_cab', P(-2.05, 1.45, 0.0), 0, orient='back', max_tris=2200)
B('tv_stand', -2.05, 1.42, 0.88, 0.46, 0.22, 0.04, M['steel'])
B('tv_neck', -2.05, 1.45, 1.02, 0.12, 0.06, 0.24, M['steel'])
B('tv_bezel', -2.05, 1.42, 1.46, 1.46, 0.06, 0.84, M['steel'], bevel=0.01)
plane('screen_home_tv', P(-2.05, 1.38, 1.46), 1.38, 0.76, M['screen'], rot=(90, 0, 180))

# Worn Wooden Bookshelf + Desk Lamp + Potted Plants
K.ph_model('wooden_bookshelf_worn', 'home_bookshelf', P(-4.15, 1.75, 0.0), 90, orient='back', max_tris=2400)
K.ph_model('desk_lamp_arm_01', 'home_side_lamp', P(-3.15, -2.55, 0.62), 45, orient='native', max_tris=1400)
B('side_table', -3.15, -2.55, 0.31, 0.52, 0.52, 0.62, M['oak'])
B('light_home_lamp', -3.10, -2.50, 1.02, 0.12, 0.12, 0.12, M['lamp'])
K.ph_model('potted_plant_01', 'home_plant_sw', P(-3.85, -3.45, 0.0), 20, orient='native', max_tris=1800)
K.ph_model('potted_plant_02', 'home_plant_se', P(3.85, -3.45, 0.0), -30, orient='native', max_tris=1800)

# ==============================================================================
# 3. EAST KITCHEN & BREAKFAST NOOK — COUNTERS, KETTLE, BREAKFAST TABLE, GAZETTE
# ==============================================================================
# Fitted kitchen counter run along East wall (x = +4.12, z = -3.0..+1.8)
B('kitchen_base', 4.12, -0.6, 0.44, 0.72, 4.6, 0.88, M['kitchen_cab'])
B('kitchen_top', 4.10, -0.6, 0.90, 0.76, 4.68, 0.05, M['counter'])
B('kitchen_splash', 4.46, -0.6, 1.24, 0.03, 4.6, 0.64, M['tile'])
B('kitchen_upper', 4.26, -0.6, 2.02, 0.42, 4.4, 0.78, M['kitchen_cab'])
for kz in (-2.2, -1.0, 0.2, 1.4):
    B('cab_handle_b', 3.74, kz, 0.68, 0.03, 0.14, 0.02, M['brass'])
    B('cab_handle_u', 4.03, kz, 1.76, 0.03, 0.14, 0.02, M['brass'])

# Vintage electric kettle + ceramic mugs + wall clock
K.ph_model('vintage_electric_kettle', 'home_kettle', P(4.02, -1.45, 0.925), -110, orient='native', max_tris=1400)
for mz in (-1.05, -0.88):
    cyl('kitchen_mug', P(3.98, mz, 0.975), 0.042, 0.09, M['ceramic'], v=12)
K.ph_model('wall_clock', 'home_wall_clock', P(4.44, 2.55, 2.05), -90, orient='native', max_tris=1000)

# Oak Breakfast Table (x = 2.05, z = -1.15) with 2 dining chairs + live Local Gazette newspaper!
B('btable_top', 2.05, -1.15, 0.76, 1.48, 0.92, 0.05, M['oak'], bevel=0.01)
for lx in (-0.64, 0.64):
    for lz in (-0.36, 0.36):
        B('btable_leg', 2.05 + lx, -1.15 + lz, 0.37, 0.06, 0.06, 0.74, M['oak'])
K.ph_model('dining_chair_02', 'home_bchair_w', P(1.22, -1.15, 0.0), 90, orient='back', max_tris=1600)
K.ph_model('dining_chair_02', 'home_bchair_e', P(2.88, -1.15, 0.0), -90, orient='back', max_tris=1600)
# Live canvas The Local Gazette newspaper lying flat on breakfast table (faces +Y -> rot=(0, 0, 0))
B('paper_stack', 1.92, -1.15, 0.79, 0.44, 0.32, 0.008, M['paper'])
plane('screen_home_paper', P(1.92, -1.15, 0.796), 0.42, 0.30, M['paper'], rot=(0, 0, 0))
cyl('breakfast_mug', P(2.38, -1.02, 0.835), 0.044, 0.095, M['ceramic'], v=12)

# ==============================================================================
# 4. NORTH HALLWAY — FRONT DOOR, RUNNER, COAT STAND, MIRROR, PENDANT LAMPS
# ==============================================================================
B('hall_runner', 0, 2.35, 0.008, 1.15, 2.6, 0.015, M['runner'])
B('home_doormat', 0, 3.45, 0.012, 0.92, 0.56, 0.02, M['stone'])
# Front timber door frame & hinged front door leaf (door_home_front)
B('door_frame_l', -0.56, 3.98, 1.12, 0.10, 0.14, 2.24, M['trim_white'])
B('door_frame_r', 0.56, 3.98, 1.12, 0.10, 0.14, 2.24, M['trim_white'])
B('door_frame_t', 0, 3.98, 2.22, 1.22, 0.14, 0.10, M['trim_white'])
door_parts = [
    box('hd_leaf', P(0.50, 0.0, 1.09), (1.00, 0.06, 2.18), M['primary']),
    box('hd_panel_t', P(0.50, -0.035, 1.56), (0.68, 0.02, 0.62), M['oak']),
    box('hd_panel_b', P(0.50, -0.035, 0.64), (0.68, 0.02, 0.68), M['oak']),
    box('hd_handle', P(0.88, -0.06, 1.02), (0.12, 0.06, 0.04), M['brass']),
]
K.parent(door_parts, 'door_home_front', loc=P(-0.50, 3.98, 0.0))

# Hallway wardrobe/coat stand + full-length mirror + hallway bench
B('hall_bench', 1.75, 3.66, 0.24, 1.25, 0.42, 0.48, M['oak'])
B('mirror_frame', 1.75, 3.95, 1.52, 0.72, 0.05, 1.32, M['oak'], bevel=0.01)
B('mirror_glass', 1.75, 3.92, 1.52, 0.62, 0.02, 1.22, M['mirror'])
cyl('coat_pole', P(-1.35, 3.55, 0.88), 0.03, 1.76, M['oak'], v=10)
cyl('coat_base', P(-1.35, 3.55, 0.03), 0.24, 0.06, M['oak'], v=14)
B('club_scarf_p', -1.35, 3.45, 1.42, 0.18, 0.12, 0.56, M['primary'])
B('club_scarf_s', -1.35, 3.44, 1.32, 0.19, 0.13, 0.12, M['secondary'])

# Warm ceiling pendant lamps
K.ph_model('modern_ceiling_lamp_01', 'home_pend_w', P(-1.75, -1.0, 2.25), 0, orient='native', max_tris=1200)
K.ph_model('modern_ceiling_lamp_01', 'home_pend_e', P(2.05, -0.9, 2.25), 0, orient='native', max_tris=1200)
ball('light_home_0', P(-1.75, -1.0, 2.45), (0.12, 0.12, 0.12), M['lamp'], 10)
ball('light_home_1', P(2.05, -0.9, 2.45), (0.12, 0.12, 0.12), M['lamp'], 10)
ball('light_home_hall', P(0.0, 2.6, 2.72), (0.10, 0.10, 0.10), M['lamp'], 10)

flush()
K.merge_static()
K.export(OUT)
