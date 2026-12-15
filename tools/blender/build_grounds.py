"""Builds the complete two-zone club exterior & training ground (docs/design/exterior/CONCEPT-FRONT-BACK.md)
-> public/assets/models/grounds/grounds.glb, used seamlessly by both the Exterior (Front + Back) and Training rooms.

WORLD coordinates (placed at the origin, unturned), y up; Blender = P(x, z, y) = (x, -z, y):
  - Main Stand Heritage Front Facade at FZ = -11.5 (x -46.5..+15.0), enclosing Press Room (z -11..-3) inside the stand.
  - Central Heritage Entrance & Gable at EX = -16.0 (aligned with Corridor West at x -17, z -0.75).
  - Stadium Bowl & 4 Open-Lattice 44 m Floodlight Pylons snapped to tunnelModel.ts PITCH_CENTRE (10.5, -0.6, 63).
  - Zone A (Front Plaza, x -48..+14.5, z -11.5..-37): 8 turnstiles, ticket office, club shop, raised statue island,
    programme kiosk, Yorkstone paving, bollards, street lamps, and opposite street edge (corner pub + brick terraces).
  - Security Boundary at x = +15.0: brick & palisade fence, auto-swinging pedestrian pass-gate (door_staff_gate at z -19),
    Security Gatehouse & electric boom barrier (live_boom_arm at z -27.5).
  - Zone B (Back Staff & Players' Compound, x +18..+60, z -37..+14): Players' & Staff Entrance (door_back_staff at x 18,
    z -0.75, 1-to-1 with Corridor East), Team Bus Drop-Off Bay (x 25..43, z -5.5), live_autograph_pen, MANAGER bay
    (live_manager_car at x 22.5, z -11.5), Sketchfab CC-BY player & staff cars (zero boxy cars), kit loading bay,
    and bollard-lit walkway south along x = 30 to the Training Ground Gate (30, -42) and both training pitches.

  blender -b --factory-startup -P tools/blender/build_grounds.py -- public/assets/models/grounds/grounds.glb [preview_prefix]
"""
import math
import pathlib
import random
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import bmesh  # noqa: E402
import bpy  # noqa: E402
import room_kit as K  # noqa: E402
from room_kit import ball, box, cyl, lathe, mat, plane  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = pathlib.Path(argv[0]).resolve()
PREVIEW = argv[1] if len(argv) > 1 else None
HERE = pathlib.Path(__file__).resolve().parent
K.start([HERE / 'room_tex', HERE / 'office_tex'])
rnd = random.Random(85)


def P(x, z, y):
    return (x, -z, y)


from mathutils import Euler, Matrix, Vector  # noqa: E402

_BM_BATCH = {}


def B(name, x, z, y, sx, sz, sy, m, rx=0.0, ry=0.0, rz=0.0, bevel=0.0, uv=True):
    """Fast O(1) static box builder: batches un-bevelled non-kept boxes straight into one bmesh per material
    (avoids Blender's O(N^2) primitive_cube_add depsgraph slowdown!). Kept/bevelled boxes still use K.box()."""
    if bevel > 0 or name.startswith(K.KEEP):
        return box(name, P(x, z, y), (sx, sz, sy), m, rx=rx, ry=ry, rz=-rz, bevel=bevel, uv=uv)
    bm = _BM_BATCH.get(m.name)
    if bm is None:
        bm = [bmesh.new(), m]
        _BM_BATCH[m.name] = bm
    mat4 = (
        Matrix.Translation(P(x, z, y))
        @ Euler((math.radians(rx), math.radians(ry), math.radians(-rz)), 'XYZ').to_matrix().to_4x4()
        @ Matrix.Diagonal((sx, sz, sy, 1.0))
    )
    res = bmesh.ops.create_cube(bm[0], size=1.0, matrix=mat4)
    # Assign clean 1-unit = 1 m box UVs on the newly created faces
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


def flush_bm_batch():
    for mat_name, (bm, m) in _BM_BATCH.items():
        me = bpy.data.meshes.new(f'batch_{mat_name}')
        bm.to_mesh(me)
        bm.free()
        me.materials.append(m)
        o = bpy.data.objects.new(f'batch_{mat_name}', me)
        K.coll().objects.link(o)
    _BM_BATCH.clear()


def scale_uv(o, s):
    for loop in o.data.uv_layers.active.data:
        loop.uv = (loop.uv[0] * s, loop.uv[1] * s)


def quad(name, pts, m, uv_scale=1.0):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bm.faces.new([bm.verts.new(P(*p)) for p in pts])
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    K.coll().objects.link(o)
    K._finish(o, m, uv=True)
    if uv_scale != 1.0:
        scale_uv(o, uv_scale)
    return o


M = {
    'brick': mat('Brick', tex='brick', rough=0.92, normal='n_brick', normal_strength=1.0),
    'brick_dark': mat('BrickDark', tex='brick', tint=(0.68, 0.62, 0.58), rough=0.94, normal='n_brick', normal_strength=1.0),
    'stone': mat('StoneTrim', tex='concrete', tint=(1.15, 1.1, 1.0), rough=0.85, normal='n_concrete', normal_strength=0.6),
    'concrete': mat('Concrete', tex='concrete', rough=0.9, normal='n_concrete', normal_strength=1.0),
    'cladding': mat('StandCladding', (0.24, 0.26, 0.30), rough=0.58, metal=0.42),
    'roof': mat('StandRoof', (0.20, 0.21, 0.24), rough=0.45, metal=0.5),
    'slate': mat('SlateRoof', (0.14, 0.16, 0.19), rough=0.72, metal=0.12),
    'windows': mat('WindowsLit', (0.08, 0.09, 0.1), rough=0.1, emit=(1.0, 0.78, 0.5), strength=3.0),
    'glass_dark': mat('GlassDark', (0.04, 0.05, 0.06), rough=0.06, metal=0.25),
    'tarmac': mat('Tarmac', tex='tarmac', rough=0.85, normal='n_tarmac', normal_strength=1.0),
    'paving': mat('Paving', tex='paving', rough=0.85, normal='n_paving', normal_strength=1.0),
    'kerb': mat('Kerb', (0.55, 0.54, 0.5), rough=0.8),
    'paint_line': mat('RoadPaint', (0.85, 0.85, 0.8), rough=0.7),
    'paint_yellow': mat('RoadYellow', (0.88, 0.68, 0.08), rough=0.68),
    'grass': mat('Grass', tex='grass', rough=0.95, normal='n_grass', normal_strength=0.8),
    'grass_dark': mat('GrassStripe', tex='grass', tint=(0.82, 0.88, 0.8), rough=0.95, normal='n_grass', normal_strength=0.8),
    'rough_grass': mat('RoughGrass', tex='grass', tint=(0.75, 0.82, 0.62), rough=1.0, normal='n_grass', normal_strength=1.2),
    'line': mat('PitchLine', (0.9, 0.9, 0.88), rough=0.7),
    'primary': mat('ClubPrimary', (0.04, 0.07, 0.2), rough=0.6),
    'secondary': mat('ClubSecondary', (0.85, 0.6, 0.1), rough=0.45),
    'bronze': mat('Bronze', (0.36, 0.25, 0.14), rough=0.35, metal=1.0),
    'brass': mat('Brass', (0.78, 0.6, 0.28), rough=0.28, metal=1.0),
    'steel': mat('Steel', (0.52, 0.53, 0.56), rough=0.32, metal=0.88),
    'steel_dark': mat('SteelDark', (0.10, 0.11, 0.12), rough=0.42, metal=0.78),
    'pylon': mat('PylonSteel', (0.42, 0.44, 0.46), rough=0.4, metal=0.82),
    'flood': mat('FloodGlow', emit=(1.0, 0.95, 0.86), strength=20.0),
    'lamp': mat('LampGlow', emit=(1.0, 0.78, 0.48), strength=8.0),
    'led_cool': mat('CoolLedGlow', emit=(0.92, 0.96, 1.0), strength=6.0),
    'led_green': mat('GreenLed', emit=(0.1, 0.95, 0.45), strength=5.0),
    'beacon_red': mat('BeaconRed', emit=(1.0, 0.1, 0.05), strength=7.0),
    'white': mat('GoalWhite', (0.95, 0.95, 0.94), rough=0.3),
    'net': mat('Net', (0.95, 0.95, 0.95), rough=0.6, alpha=0.3),
    'board': mat('BoardWhite', (0.9, 0.91, 0.9), rough=0.2),
    'alu': mat('Aluminium', (0.7, 0.71, 0.73), rough=0.3, metal=1.0),
    'black': mat('BlackPlastic', (0.02, 0.02, 0.025), rough=0.4),
    'cone': mat('ConeOrange', (0.95, 0.4, 0.05), rough=0.5),
    'mannequin': mat('MannequinBlue', (0.1, 0.25, 0.65), rough=0.4),
    'pole_y': mat('PoleYellow', (0.95, 0.8, 0.1), rough=0.4),
    'pole_r': mat('PoleRed', (0.8, 0.1, 0.1), rough=0.4),
    'bib': mat('BibGreen', (0.4, 0.85, 0.1), rough=0.8, normal='n_cloth', normal_strength=1.5),
    'oak': mat('BenchOak', tex='dark_oak_worn', tint=(1.4, 1.2, 1.0), rough=0.5),
    'pub_timber': mat('PubTimber', (0.09, 0.13, 0.17), rough=0.55),
    'kiosk_green': mat('KioskGreen', (0.08, 0.18, 0.12), rough=0.65),
    'seats': mat('ClubPrimarySeats', tex='stand_seats', tint=(0.25, 0.32, 0.6), rough=0.6),
    'shed': mat('ShedTimber', tex='planks', tint=(0.55, 0.6, 0.5), rough=0.8, normal='n_planks', normal_strength=1.0),
    'crane': mat('CraneRed', (0.55, 0.12, 0.08), rough=0.6),
    'fence': mat('FenceGreen', (0.10, 0.19, 0.13), rough=0.5, metal=0.45),
    'canopy': mat('CanopyGlass', (0.6, 0.7, 0.75), rough=0.05, alpha=0.35),
    'bark': mat('Bark', tex='concrete', tint=(0.42, 0.33, 0.25), rough=0.95, normal='n_concrete', normal_strength=2.0),
    'velvet': mat('VelvetRope', (0.55, 0.06, 0.08), rough=0.85),
    'wreath_g': mat('WreathFoliage', (0.10, 0.28, 0.11), rough=0.85),
    'wreath_f': mat('WreathFlowers', (0.92, 0.86, 0.72), rough=0.75),
    'sign_base': mat('SignBase', (0.06, 0.09, 0.15), rough=0.35),
}


def leaf_mat():
    m = bpy.data.materials.new('FoliageLeaves')
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = K.image('leaves')
    nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    nt.links.new(t.outputs['Alpha'], b.inputs['Alpha'])
    b.inputs['Roughness'].default_value = 0.8
    return m


M['leaves'] = leaf_mat()


# ================================================================================================
# 1. MAIN STAND HERITAGE BRICK FACADE (FZ = -11.5, x -46.5..+15.0) + EAST/WEST RETURN WALLS
# ================================================================================================
FZ = -11.5         # Front facade plane (encloses Press Room x -10..0, z -11..-3 cleanly inside!)
SX0, SX1 = -46.5, 15.0
SW = SX1 - SX0
SM = (SX0 + SX1) / 2
SH = 12.0          # Three heritage brick storeys
EX = -16.0         # Central entrance & gable (aligned with Corridor West at x = -17)

# Solid brick shell + East/West return walls closing the Main Stand building cleanly
B('stand_facade_upper', SM, FZ + 0.35, 8.0, SW, 0.7, 8.0, M['brick'])
# Ground-floor wall segments leaving recessed openings for Turnstiles, Entrance, Ticket Office, and Club Shop
B('stand_gf_w', -44.75, FZ + 0.35, 2.0, 3.5, 0.7, 4.0, M['brick'])
B('stand_gf_turn_back', -33.0, FZ + 1.0, 2.0, 20.5, 0.4, 4.0, M['brick_dark'])
B('stand_gf_mid_w', -21.0, FZ + 0.35, 2.0, 4.0, 0.7, 4.0, M['brick'])
B('stand_gf_ent_back', EX, FZ + 1.1, 2.0, 6.2, 0.4, 4.0, M['brick_dark'])
B('stand_gf_mid_e', -10.5, FZ + 0.35, 2.0, 6.0, 0.7, 4.0, M['brick'])
B('stand_gf_ticket_back', -4.25, FZ + 0.85, 2.0, 6.5, 0.4, 4.0, M['brick_dark'])
B('stand_gf_pier_e', -0.25, FZ + 0.35, 2.0, 1.5, 0.7, 4.0, M['brick'])
B('stand_gf_shop_back', 6.25, FZ + 1.35, 2.0, 11.8, 0.35, 4.0, M['brick_dark'])
B('stand_gf_e_end', 13.5, FZ + 0.35, 2.0, 3.0, 0.7, 4.0, M['brick'])

# East & West brick return walls + roof slab over heritage block
B('stand_side_w', SX0 - 0.3, 6.5, SH / 2, 0.6, 36.0, SH, M['brick'])
B('stand_side_e_s', 15.0, -6.5, SH / 2, 0.6, 10.6, SH, M['brick'])
B('stand_side_e_main', 18.0, 1.5, SH / 2, 0.6, 26.0, SH, M['brick'])
B('stand_side_e_step', 16.5, -11.5, SH / 2, 3.4, 0.6, SH, M['brick'])
B('stand_heritage_roof_cap', -14.5, -2.5, SH - 0.15, 65.0, 18.5, 0.3, M['roof'])

# Stone base plinth, string courses, cornice & parapet
B('stand_plinth_w', -44.75, FZ - 0.05, 0.42, 3.6, 0.16, 0.84, M['stone'])
B('stand_plinth_mw', -21.0, FZ - 0.05, 0.42, 4.1, 0.16, 0.84, M['stone'])
B('stand_plinth_me', -10.5, FZ - 0.05, 0.42, 6.1, 0.16, 0.84, M['stone'])
B('stand_plinth_e', 13.5, FZ - 0.05, 0.42, 3.1, 0.16, 0.84, M['stone'])
for y in (4.0, 8.0):
    B('string_course', SM, FZ - 0.08, y, SW + 0.4, 0.18, 0.22, M['stone'])
B('parapet', SM, FZ - 0.06, SH + 0.22, SW + 0.5, 0.75, 0.46, M['stone'])

# Rhythmic vertical brick pilasters every 4.4 m + rainwater downpipes for real architectural depth
for k in range(15):
    px = SX0 + 0.8 + k * 4.35
    if abs(px - EX) < 3.5:
        continue
    B('pilaster', px, FZ - 0.09, SH / 2, 0.55, 0.18, SH, M['brick'])
    B('pilaster_cap', px, FZ - 0.13, SH - 0.15, 0.68, 0.26, 0.30, M['stone'])
    if k in (1, 5, 10, 14):
        cyl('downpipe', P(px + 0.36, FZ - 0.12, SH / 2), 0.055, SH - 0.4, M['steel_dark'], v=8)
        B('hopper', px + 0.36, FZ - 0.16, SH - 0.35, 0.24, 0.22, 0.26, M['steel_dark'])

# Recessed upper windows (floors 2 & 3) with deep sills, keyed lintels & 6-pane dark steel mullions
for floor_y in (5.9, 9.9):
    for k in range(26):
        wx = SX0 + 2.2 + k * 2.2
        if wx > SX1 - 1.5 or abs(wx - EX) < 4.2:
            continue
        B('window_glass', wx, FZ + 0.02, floor_y, 1.18, 0.06, 2.36, M['windows'])
        B('window_frame_l', wx - 0.62, FZ - 0.05, floor_y, 0.08, 0.18, 2.42, M['brick_dark'])
        B('window_frame_r', wx + 0.62, FZ - 0.05, floor_y, 0.08, 0.18, 2.42, M['brick_dark'])
        B('window_mullion_v', wx, FZ - 0.03, floor_y, 0.045, 0.06, 2.36, M['steel_dark'])
        for hy in (-0.42, 0.42):
            B('window_mullion_h', wx, FZ - 0.03, floor_y + hy, 1.18, 0.06, 0.045, M['steel_dark'])
        B('window_sill', wx, FZ - 0.12, floor_y - 1.24, 1.44, 0.24, 0.12, M['stone'])
        B('window_head', wx, FZ - 0.09, floor_y + 1.26, 1.44, 0.18, 0.16, M['stone'])

# --- Central Heritage Gable, Arched Stairwell Window, Canopy & Swinging Front Doors (EX = -16.0) ---
gw = 7.6
for s in (-1, 1):
    B('gable_slope', EX + s * gw / 4, FZ - 0.06, SH + 1.75, gw / 1.82, 0.78, 0.42, M['stone'], ry=s * 22)
    B('gable_pier', EX + s * 3.75, FZ - 0.12, SH / 2 + 0.6, 0.72, 0.28, SH + 1.2, M['brick'])
B('gable_fill', EX, FZ + 0.22, SH + 1.15, gw - 1.4, 0.46, 2.4, M['brick'])
# Club Crest Roundel (titleLook.ts draws real club SVG crest on face at z = FZ - 0.42)
cyl('crest_disc', P(EX, FZ - 0.30, SH + 1.30), 0.96, 0.12, M['primary'], axis='Y', v=48)
cyl('crest_ring', P(EX, FZ - 0.34, SH + 1.30), 1.08, 0.09, M['stone'], axis='Y', v=48)
cyl('crest_brass', P(EX, FZ - 0.38, SH + 1.30), 1.00, 0.04, M['brass'], axis='Y', v=48)
# Tall Arched Stairwell Window (glowing glass in front, Portland stone arch surround behind)
B('arched_window', EX, FZ - 0.05, 7.6, 3.4, 0.06, 4.3, M['windows'])
cyl('arch_top', P(EX, FZ - 0.05, 9.75), 1.70, 0.06, M['windows'], axis='Y', v=32)
cyl('arch_trim', P(EX, FZ + 0.04, 9.75), 1.84, 0.08, M['stone'], axis='Y', v=32)
for k in range(5):
    B('arch_mullion', EX - 1.6 + k * 0.8, FZ - 0.10, 7.6, 0.07, 0.08, 4.3, M['steel_dark'])
for hy in (6.4, 7.8, 9.2):
    B('arch_transom', EX, FZ - 0.10, hy, 3.4, 0.08, 0.07, M['steel_dark'])

# Entrance Steps (3 shallow risers up to y = 0.42 m), Recessed Glass Double Doors (door_front_l / r), Canopy
B('entrance_step_1', EX, FZ - 1.45, 0.07, 6.4, 2.6, 0.14, M['stone'])
B('entrance_step_2', EX, FZ - 1.15, 0.21, 5.8, 1.9, 0.14, M['stone'])
B('entrance_step_3', EX, FZ - 0.85, 0.35, 5.2, 1.3, 0.14, M['stone'])
B('entrance_rail_p1', EX, FZ - 2.4, 0.65, 0.05, 0.05, 0.9, M['steel'])
B('entrance_rail_p2', EX, FZ - 0.8, 0.90, 0.05, 0.05, 0.9, M['steel'])
B('entrance_rail_bar', EX, FZ - 1.6, 1.18, 0.05, 1.75, 0.05, M['steel'], rx=11)

# Hinged Glass Front Doors (left & right leaves pivot outward/inward in groundsModel.ts)
for tag, sx, hx in (('door_front_l', -1, EX - 1.6), ('door_front_r', 1, EX + 1.6)):
    parts = [
        box(f'{tag}_frame', P(-sx * 0.8, 0.0, 1.75), (1.56, 0.08, 2.7), M['steel_dark']),
        box(f'{tag}_glass', P(-sx * 0.8, -0.01, 1.78), (1.34, 0.04, 2.36), M['windows']),
        box(f'{tag}_handle', P(-sx * 1.42, -0.07, 1.52), (0.05, 0.08, 0.62), M['brass']),
    ]
    K.parent(parts, tag, loc=P(hx, FZ - 0.05, 0.0))

# Cantilevered Iron & Glass Canopy + Downlights + Game-Drawn Stadium Name Fascia
B('canopy_frame', EX, FZ - 1.7, 3.72, 6.8, 3.4, 0.16, M['steel_dark'])
B('canopy_glass', EX, FZ - 1.7, 3.81, 6.5, 3.1, 0.03, M['canopy'], uv=False)
for s in (-1, 1):
    cyl('canopy_post', P(EX + s * 3.15, FZ - 3.25, 1.92), 0.09, 3.65, M['steel_dark'], v=12)
    B('canopy_rod', EX + s * 2.9, FZ - 1.6, 4.55, 0.04, 3.3, 0.04, M['steel_dark'], rx=28)
    B(f'light_canopy_{0 if s < 0 else 1}', EX + s * 1.6, FZ - 1.7, 3.62, 0.45, 0.45, 0.04, M['lamp'])
# Game-drawn illuminated Stadium Name Fascia (facing -Z -> Blender +Y -> rot=(90, 0, 180))
plane('screen_stadium_fascia', P(EX, FZ - 3.44, 3.82), 5.6, 0.56, M['sign_base'], rot=(90, 0, 180))

# --- West Turnstile Bank (Gates A1-A8, x -43..-23) ---
B('turnstile_band', -33.0, FZ - 0.28, 3.48, 20.4, 0.34, 0.66, M['primary'])
B('turnstile_band_trim', -33.0, FZ - 0.46, 3.18, 20.4, 0.04, 0.09, M['secondary'])
plane('screen_turnstile_sign', P(-33.0, FZ - 0.47, 3.50), 17.5, 0.48, M['sign_base'], rot=(90, 0, 180))
for k in range(8):
    tx = -41.4 + k * 2.4
    B('turnstile_pier', tx - 1.2, FZ - 0.25, 1.6, 0.45, 0.55, 3.2, M['brick'])
    B('turnstile_booth', tx, FZ - 0.25, 1.45, 1.85, 0.55, 2.9, M['steel_dark'])
    B('turnstile_glass', tx + 0.52, FZ - 0.54, 1.85, 0.56, 0.04, 1.0, M['windows'])
    # Full-height steel revolving turnstile bars inside each bay
    cyl('ts_post', P(tx - 0.35, FZ - 0.50, 1.15), 0.05, 2.25, M['steel'], v=8)
    for arm_y in (0.45, 0.75, 1.05, 1.35, 1.65, 1.95):
        B('ts_arm', tx - 0.35, FZ - 0.58, arm_y, 0.85, 0.03, 0.03, M['steel'])
    # Yellow queue lane markings on paving
    B('ts_queue_line', tx - 1.2, FZ - 2.6, 0.13, 0.08, 3.2, 0.01, M['paint_yellow'])
B('turnstile_pier_last', -22.2, FZ - 0.25, 1.6, 0.45, 0.55, 3.2, M['brick'])
# Midweek closed steel roller shutters — 8 individual recessed corrugated doors inside each brick bay (hidden on matchday)
shutter_parts = []
for k in range(8):
    tx = -41.4 + k * 2.4
    shutter_parts.append(box(f'shutter_head_{k}', P(tx, FZ - 0.56, 2.86), (1.92, 0.18, 0.26), M['steel_dark']))
    shutter_parts.append(box(f'shutter_leaf_{k}', P(tx, FZ - 0.54, 1.44), (1.88, 0.06, 2.66), M['cladding']))
    shutter_parts.append(box(f'shutter_foot_{k}', P(tx, FZ - 0.58, 0.16), (1.90, 0.10, 0.10), M['steel_dark']))
    for sy in (0.55, 0.98, 1.41, 1.84, 2.27, 2.60):
        shutter_parts.append(box(f'shutter_rib_{k}_{int(sy * 10)}', P(tx, FZ - 0.58, sy), (1.86, 0.03, 0.035), M['steel_dark']))
K.parent(shutter_parts, 'live_turnstile_shutters', loc=(0, 0, 0))

# --- Ticket Office (x -7..-1.5) & Next Match Poster Cabinet (x -8.6) ---
B('ticket_fascia', -4.25, FZ - 0.26, 3.46, 5.8, 0.30, 0.62, M['primary'])
plane('screen_ticket_sign', P(-4.25, FZ - 0.43, 3.46), 4.8, 0.44, M['sign_base'], rot=(90, 0, 180))
B('ticket_counter', -4.25, FZ - 0.24, 0.92, 5.6, 0.42, 0.12, M['stone'])
B('ticket_base', -4.25, FZ - 0.05, 0.45, 5.6, 0.40, 0.90, M['brick'])
for tk in range(3):
    tx = -6.0 + tk * 1.75
    B('ticket_win', tx, FZ - 0.02, 1.85, 1.35, 0.06, 1.65, M['windows'])
    B('ticket_grille', tx, FZ - 0.07, 1.32, 0.42, 0.04, 0.28, M['brass'])
# Illuminated Next Match Poster Cabinet beside Ticket Office
B('poster_cab', -8.6, FZ - 0.12, 1.75, 1.26, 0.16, 1.76, M['brass'], bevel=0.015)
plane('screen_exterior_poster', P(-8.6, FZ - 0.21, 1.75), 1.06, 1.54, M['board'], rot=(90, 0, 180))

# --- Club Shop (x +0.5..+12.0) with backlit interior shirt displays ---
B('shop_fascia', 6.25, FZ - 0.28, 3.48, 11.8, 0.34, 0.66, M['primary'])
B('shop_fascia_trim', 6.25, FZ - 0.46, 3.18, 11.8, 0.04, 0.09, M['secondary'])
plane('screen_shop_sign', P(6.25, FZ - 0.47, 3.50), 8.4, 0.46, M['sign_base'], rot=(90, 0, 180))
B('shop_sill', 6.25, FZ - 0.08, 0.24, 11.6, 0.36, 0.48, M['stone'])
B('shop_glass', 6.25, FZ - 0.02, 1.80, 11.2, 0.05, 2.65, M['canopy'], uv=False)
for sx in (0.65, 3.45, 5.35, 7.15, 9.05, 11.85):
    B('shop_mullion', sx, FZ - 0.05, 1.80, 0.08, 0.10, 2.70, M['steel_dark'])
# Warm backlit shop interior & 3 club-kit shirt display busts
B('shop_backwall', 6.25, FZ + 1.15, 1.80, 11.0, 0.10, 2.60, M['windows'])
for idx, bx in enumerate((2.1, 4.4, 10.4)):
    cyl('shop_stand', P(bx, FZ + 0.55, 0.72), 0.03, 0.85, M['steel'], v=8)
    B('shop_shirt', bx, FZ + 0.55, 1.35, 0.46, 0.24, 0.62, M['primary'] if idx != 1 else M['secondary'], bevel=0.04)
    B('shop_sleeve_l', bx - 0.28, FZ + 0.55, 1.48, 0.16, 0.18, 0.26, M['primary'] if idx != 1 else M['secondary'])
    B('shop_sleeve_r', bx + 0.28, FZ + 0.55, 1.48, 0.16, 0.18, 0.26, M['primary'] if idx != 1 else M['secondary'])

# --- 4 Vertical Club Banners on Upper Pilasters (outer 2 appear on Matchday) ---
for bi, bx in enumerate((-38.0, -28.0, -4.0, 6.0)):
    prefix = f'live_banner_matchday_{bi}' if bi in (0, 3) else f'banner_{bi}'
    B(f'{prefix}_bar_t', bx, FZ - 0.42, 9.55, 1.25, 0.06, 0.06, M['steel_dark'])
    B(f'{prefix}_bar_b', bx, FZ - 0.42, 4.75, 1.25, 0.06, 0.06, M['steel_dark'])
    B(f'{prefix}_cloth', bx, FZ - 0.42, 7.15, 1.08, 0.03, 4.65, M['primary'])
    B(f'{prefix}_stripe', bx, FZ - 0.44, 7.15, 1.08, 0.02, 0.55, M['secondary'])


# ================================================================================================
# 2. STADIUM UPPER TIER, CANTILEVERED ROOF TRUSSES, BOWL & 4 OPEN-LATTICE FLOODLIGHT PYLONS
#    Aligned 1-to-1 with tunnelModel.ts PITCH_CENTRE = (10.5, -0.6, 63.0) & standLayout.ts
# ================================================================================================
PCX, PCZ = 10.5, 63.0

# Recessed warm concourse clerestory gap above the 12 m brick parapet
B('mainstand_clerestory', 10.5, 4.5, 13.0, 114.0, 16.0, 1.8, M['windows'])
# Main Stand Upper Tier ribbed cladding + Cantilevered Steel Roof + Club Fascia + 9 Warren Roof Trusses
B('mainstand_upper', 10.5, 10.5, 16.1, 114.6, 20.0, 4.6, M['cladding'])
B('mainstand_roof', 10.5, 12.5, 18.75, 116.5, 25.0, 0.55, M['roof'])
B('mainstand_fascia', 10.5, -0.05, 18.55, 116.5, 0.22, 1.15, M['primary'])
B('mainstand_fascia_trim', 10.5, -0.18, 18.08, 116.5, 0.06, 0.14, M['secondary'])
for ti in range(9):
    tx = -42.0 + ti * 13.1
    B('roof_truss_top', tx, 10.5, 20.05, 0.24, 24.5, 0.24, M['pylon'])
    B('roof_truss_strut_f', tx, 1.5, 19.35, 0.20, 4.2, 0.20, M['pylon'], rx=20)
    B('roof_truss_strut_b', tx, 19.5, 19.35, 0.20, 4.2, 0.20, M['pylon'], rx=-20)
    cyl('roof_truss_col', P(tx, 1.2, 16.0), 0.22, 8.2, M['pylon'], v=8)

# Surrounding Stadium Bowl Backs & Roofs (exact standLayout.ts footprints around PITCH_CENTRE)
B('stand_mass_far', PCX, 112.0, 9.2, 115.0, 19.0, 18.4, M['cladding'])
B('stand_roof_far', PCX, 109.5, 18.6, 117.0, 24.0, 0.55, M['roof'])
B('stand_mass_w', -56.0, PCZ, 8.4, 16.0, 77.0, 16.8, M['cladding'])
B('stand_roof_w', -54.5, PCZ, 17.0, 20.0, 79.0, 0.5, M['roof'])
B('stand_mass_e', 77.0, PCZ, 8.4, 16.0, 77.0, 16.8, M['cladding'])
B('stand_roof_e', 75.5, PCZ, 17.0, 20.0, 79.0, 0.5, M['roof'])
# 4 Corner Blocks with horizontal lit office window ribbons (exact stadium.ts positions)
for sx in (-1, 1):
    for sz in (-1, 1):
        cx, cz = PCX + sx * 65.5, PCZ + sz * 48.0
        B('corner_block', cx, cz, 7.0, 17.0, 20.0, 14.0, M['concrete'])
        B('corner_win_band', cx, cz, 10.6, 17.15, 20.15, 1.2, M['windows'])


def lattice_pylon(idx, px, pz):
    """Tapered 4-leg open galvanised steel floodlight tower (44 m) with X-bracing, gantry & 4x6 lamp head."""
    H = 42.0
    r_bot, r_top = 1.25, 0.58
    # 4 corner tapered legs
    for sx in (-1, 1):
        for sz in (-1, 1):
            x0, z0 = px + sx * r_bot, pz + sz * r_bot
            x1, z1 = px + sx * r_top, pz + sz * r_top
            dx, dz = x1 - x0, z1 - z0
            tilt_x = math.degrees(math.atan2(dz, H))
            tilt_y = math.degrees(math.atan2(-dx, H))
            B('pylon_leg', (x0 + x1) / 2, (z0 + z1) / 2, H / 2, 0.16, 0.16, H, M['pylon'], rx=tilt_x, ry=tilt_y)
    # 8 horizontal tie rings + diagonal cross braces
    tiers = 8
    for t in range(tiers):
        y0 = (t / tiers) * H
        y1 = ((t + 1) / tiers) * H
        ym = (y0 + y1) / 2
        r = r_bot + (r_top - r_bot) * ((t + 0.5) / tiers)
        w = r * 2.0
        for s in (-1, 1):
            B('pylon_tie_x', px, pz + s * r, y1, w, 0.10, 0.10, M['pylon'])
            B('pylon_tie_z', px + s * r, pz, y1, 0.10, w, 0.10, M['pylon'])
            B('pylon_diag_x', px, pz + s * r, ym, math.hypot(w, H / tiers), 0.07, 0.07, M['pylon'], ry=58 if t % 2 else -58)
            B('pylon_diag_z', px + s * r, pz, ym, 0.07, math.hypot(w, H / tiers), 0.07, M['pylon'], rx=58 if t % 2 else -58)
    # Maintenance gantry platform near top
    B('pylon_gantry', px, pz, H - 1.2, 3.2, 2.4, 0.14, M['pylon'])
    # Head frame oriented toward pitch centre (PCX, PCZ)
    yaw = math.degrees(math.atan2(PCX - px, PCZ - pz))
    parts = [
        box('head_frame', P(0, 0, 0), (7.6, 0.75, 4.0), M['steel_dark']),
        box('head_hood_t', P(0, 0.5, 2.02), (7.7, 0.9, 0.14), M['pylon']),
    ]
    # 4x6 distinct lamp housings (FloodGlow)
    for r_i in range(4):
        for c_i in range(6):
            lx = -2.9 + c_i * 1.16
            ly = -1.35 + r_i * 0.90
            parts.append(box('lamp_unit', P(lx, 0.42, ly), (0.86, 0.12, 0.62), M['flood']))
    grp = K.parent(parts, f'flood_head_{idx}', loc=P(px, pz, H + 2.2), face_deg=-yaw)
    grp.rotation_euler[0] = math.radians(-22)


for i, (px, pz) in enumerate(((-51.5, 21.0), (72.5, 21.0), (-51.5, 105.0), (72.5, 105.0))):
    lattice_pylon(i, px, pz)


# ================================================================================================
# 3. ZONE A — WALKABLE FRONT PLAZA (x -48..+14.5, z -11.5..-37) & OPPOSITE STREET BACKDROP
# ================================================================================================
# Pedestrian Yorkstone Plaza (z -11.5 .. -25.0) + Granite Kerb
B('plaza_paving', -16.75, -18.25, 0.04, 63.5, 13.6, 0.12, M['paving'])
B('plaza_kerb', -16.75, -25.10, 0.07, 63.5, 0.22, 0.16, M['kerb'])
# Cobbled / Tarmac Public Road (z -25.2 .. -37.2) running east into the Back Compound Gatehouse
B('front_road', -16.75, -31.2, -0.02, 63.5, 12.2, 0.08, M['tarmac'])
B('front_road_kerb_s', -16.75, -37.2, 0.06, 63.5, 0.22, 0.14, M['kerb'])
B('south_pavement', -16.75, -38.6, 0.04, 65.0, 2.6, 0.12, M['paving'])
# Subtle dashed road centreline
for rk in range(12):
    B('road_dash', -44.0 + rk * 5.2, -31.2, 0.022, 2.4, 0.12, 0.004, M['paint_line'])

# Cast-iron perimeter bollards along the plaza kerb (spacing 2.8 m, generous walk gaps)
for bk in range(22):
    bx = -45.0 + bk * 2.78
    if abs(bx - EX) < 2.2:
        continue  # clear drop-off sightline at front steps
    cyl('bollard_post', P(bx, -24.75, 0.48), 0.075, 0.88, M['steel_dark'], v=10)
    ball('bollard_cap', P(bx, -24.75, 0.94), (0.085, 0.085, 0.07), M['brass'], 10)

# Raised Octagonal Legend's Statue Island (STX = -23.5, STZ = -19.5; cap y = 1.91 m for groundsModel statue!)
STX, STZ = -23.5, -19.5
cyl('statue_island', P(STX, STZ, 0.10), 2.55, 0.14, M['stone'], v=8)
B('statue_plinth_base', STX, STZ, 0.30, 1.85, 1.85, 0.28, M['stone'], bevel=0.03)
B('statue_plinth', STX, STZ, 1.12, 1.42, 1.42, 1.46, M['stone'], bevel=0.03)
B('statue_plinth_cap', STX, STZ, 1.87, 1.60, 1.60, 0.10, M['stone'], bevel=0.02)
# Engraved bronze tribute plaque (game-drawn canvas)
plane('screen_statue_plaque', P(STX, STZ - 0.725, 1.25), 0.78, 0.42, M['brass'], rot=(90, 0, 180))
# 4 recessed uplight wells around plinth
for sx in (-1, 1):
    for sz in (-1, 1):
        cyl('statue_uplight', P(STX + sx * 1.15, STZ + sz * 1.15, 0.18), 0.10, 0.04, M['lamp'], v=10)
# Stand-in statue (hidden by groundsModel.ts hide: /^static_Bronze$/ once real cast loads)
cyl('statue_standin', P(STX, STZ, 2.85), 0.26, 1.8, M['bronze'], v=12)
# Seasonal live pieces: Derby scarf (visible before Derby) & Trophy wreaths (visible after Trophy/Promotion)
B('live_statue_scarf', STX, STZ - 0.10, 3.68, 0.44, 0.32, 0.12, M['secondary'])
wreath_parts = []
for ws in (-1, 1):
    wx, wz = STX + ws * 0.55, STZ - 1.02
    wreath_parts.append(cyl(f'wreath_ring_{ws}', P(wx, wz, 0.48), 0.28, 0.10, M['wreath_g'], axis='Y', v=16))
    wreath_parts.append(ball(f'wreath_fl_{ws}', P(wx, wz - 0.06, 0.58), (0.10, 0.06, 0.10), M['wreath_f'], 10))
K.parent(wreath_parts, 'live_statue_wreaths', loc=(0, 0, 0))

# Matchday Programme Kiosk (x = -8.5, z = -19.2)
KX, KZ = -8.5, -19.2
B('kiosk_body', KX, KZ, 1.25, 2.2, 1.8, 2.3, M['kiosk_green'], bevel=0.02)
B('kiosk_roof', KX, KZ, 2.52, 2.6, 2.2, 0.24, M['roof'], rx=-6)
B('kiosk_counter', KX, KZ - 0.96, 1.05, 1.75, 0.28, 0.07, M['oak'])
B('kiosk_interior', KX, KZ - 0.85, 1.58, 1.56, 0.06, 0.92, M['windows'])
# Programme stacks on counter
for pk in range(3):
    B('prog_stack', KX - 0.45 + pk * 0.45, KZ - 0.96, 1.15, 0.24, 0.18, 0.14, M['primary'] if pk != 1 else M['secondary'])
# Propped hatch (rotated open on matchday, closed midweek in groundsModel.ts)
B('live_kiosk_hatch', KX, KZ - 0.95, 1.62, 1.62, 0.06, 0.96, M['kiosk_green'])

# Poly Haven CC0 Front Plaza Street Furniture (lamps, benches, planters, bins, wall lanterns, barriers)
FRONT_LAMPS = [(-41.0, -24.4), (-29.0, -24.4), (-16.0, -24.4), (-3.0, -24.4), (9.5, -24.4)]
for i, (lx, lz) in enumerate(FRONT_LAMPS):
    K.ph_model('street_lamp_01', f'front_lamp_{i}', P(lx, lz, 0.08), 0, orient='native', max_tris=2200, height=5.2)
    ball(f'light_lamp_{i}', P(lx, lz, 4.95), (0.16, 0.16, 0.20), M['lamp'], 10)
for s in (-1, 1):
    K.ph_model('street_lamp_02', f'canopy_wall_lamp_{s}', P(EX + s * 3.85, FZ - 0.25, 3.3), 180, orient='native', max_tris=1200, height=0.85)
for bx, bz, rot in ((-27.2, -19.5, 90), (-19.8, -19.5, -90), (4.5, -21.5, 0)):
    K.ph_model('painted_wooden_bench', f'plaza_bench_{int(bx)}', P(bx, bz, 0.10), rot, max_tris=2000)
for px, pz, slug in ((-20.6, FZ - 0.75, 'shrub_03'), (-11.4, FZ - 0.75, 'shrub_04'), (12.8, FZ - 0.75, 'shrub_03')):
    B('planter_box', px, pz, 0.34, 1.25, 1.05, 0.56, M['brick'])
    B('planter_rim', px, pz, 0.64, 1.35, 1.15, 0.08, M['stone'])
    K.ph_model(slug, f'plaza_shrub_{int(px)}', P(px, pz, 0.55), 0, orient='native', max_tris=2200)
K.ph_model('metal_trash_can', 'plaza_bin_w', P(-31.2, -23.8, 0.10), 0, orient='native', max_tris=1500)
K.ph_model('metal_trash_can', 'plaza_bin_e', P(11.8, -23.8, 0.10), 0, orient='native', max_tris=1500)
K.ph_model('fire_hydrant', 'plaza_hydrant', P(-45.5, -24.2, 0.10), 30, orient='native', max_tris=1800)
for k in range(3):
    K.ph_model('concrete_road_barrier_02', f'front_barrier_{k}', P(-44.0 + k * 2.1, -36.5, 0.0), 0, orient='native', max_tris=1500)

# --- Opposite Street Edge Backdrop (z -39.5 .. -48.5): Coastal Corner Pub + Brick Terraced Houses ---
B('street_wall_w', -44.0, -39.8, 0.65, 18.0, 0.35, 1.3, M['brick_dark'])
B('street_wall_e', 2.0, -39.8, 0.65, 22.0, 0.35, 1.3, M['brick_dark'])
# Traditional Coastal Corner Pub (x -31..-15, z -40.5..-47.5)
B('pub_gf', -23.0, -44.0, 1.8, 16.0, 7.2, 3.6, M['pub_timber'])
B('pub_uf', -23.0, -44.0, 5.4, 16.0, 7.2, 3.6, M['brick'])
B('pub_cornice', -23.0, -40.3, 3.65, 16.4, 0.3, 0.25, M['stone'])
B('pub_roof', -23.0, -44.0, 8.2, 16.8, 8.2, 2.2, M['slate'], rx=12)
for chx in (-29.5, -16.5):
    B('pub_chimney', chx, -44.0, 9.8, 1.1, 1.1, 2.4, M['brick_dark'])
for pwx in (-28.5, -25.2, -20.8, -17.5):
    B('pub_win_gf', pwx, -40.35, 1.85, 2.1, 0.08, 1.75, M['windows'])
    B('pub_win_uf', pwx, -40.35, 5.45, 1.25, 0.08, 1.65, M['windows'])
B('pub_door', -23.0, -40.35, 1.25, 1.5, 0.10, 2.5, M['oak'])
# Hanging pub sign bracket (emblem-only, no text) + 2 wall lanterns
B('pub_sign_arm', -23.0, -39.7, 3.85, 0.08, 1.2, 0.08, M['steel_dark'])
B('pub_sign_board', -23.0, -39.4, 3.35, 0.06, 0.72, 0.85, M['secondary'])
for plx in (-26.8, -19.2):
    K.ph_model('street_lamp_02', f'pub_lantern_{int(plx)}', P(plx, -40.25, 2.9), 0, orient='native', max_tris=1200, height=0.75)
# Terraced Brick Town Houses flanking the Pub (closes entire south horizon!)
for tx, tw in ((-42.0, 20.0), (-5.5, 19.0), (12.0, 14.0)):
    B('terrace_body', tx, -44.8, 3.5, tw, 7.6, 7.0, M['brick_dark'])
    B('terrace_roof', tx, -44.8, 8.0, tw + 0.4, 8.2, 2.2, M['slate'], rx=14)
    n_w = int(tw / 3.4)
    for k in range(n_w):
        wx = tx - tw / 2 + 1.8 + k * 3.4
        B('terrace_win_1', wx, -40.95, 1.9, 1.1, 0.06, 1.5, M['windows'])
        B('terrace_win_2', wx, -40.95, 5.0, 1.1, 0.06, 1.5, M['windows'])


# ================================================================================================
# 4. SECURITY BOUNDARY, GATEHOUSE, BOOM BARRIER & AUTO-SWINGING STAFF PASS-GATE (x = +15.0)
# ================================================================================================
FX = 15.0
# Brick dwarf wall + dark-green palisade steel railings with openings at Pass-Gate (z -19) & Vehicle Lane (z -27.5)
for z0, z1 in ((-11.5, -18.2), (-19.8, -21.6), (-30.6, -37.5)):
    L = abs(z1 - z0)
    zc = (z0 + z1) / 2
    B('sec_dwarf_wall', FX, zc, 0.35, 0.36, L, 0.70, M['brick'])
    B('sec_coping', FX, zc, 0.73, 0.44, L + 0.06, 0.08, M['stone'])
    B('sec_rail_t', FX, zc, 2.35, 0.06, L, 0.06, M['fence'])
    B('sec_rail_b', FX, zc, 1.00, 0.06, L, 0.06, M['fence'])
    n_p = max(2, int(L / 0.24))
    for k in range(n_p):
        pz = z0 - (k + 0.5) * (L / n_p)
        B('sec_picket', FX, pz, 1.68, 0.035, 0.035, 1.85, M['fence'])

# Brick Gate Piers + Enamel Sign ("PLAYERS & STAFF ONLY")
for pz in (-18.1, -19.9, -24.4, -30.6):
    B('sec_pier', FX, pz, 1.35, 0.62, 0.62, 2.70, M['brick'])
    B('sec_pier_cap', FX, pz, 2.76, 0.74, 0.74, 0.14, M['stone'])
plane('screen_staff_only_sign', P(FX - 0.33, -18.1, 1.75), 0.58, 0.36, M['sign_base'], rot=(90, 0, -90))

# Pedestrian Staff Pass-Gate (door_staff_gate hinged at z = -18.3, width 1.4 m -> swings open in groundsModel.ts)
sg_parts = [
    box('sg_frame_t', P(0, -0.7, 2.25), (0.06, 1.4, 0.06), M['fence']),
    box('sg_frame_b', P(0, -0.7, 0.25), (0.06, 1.4, 0.06), M['fence']),
    box('sg_frame_l', P(0, -0.04, 1.25), (0.06, 0.06, 2.05), M['fence']),
    box('sg_frame_r', P(0, -1.36, 1.25), (0.06, 0.06, 2.05), M['fence']),
]
for k in range(5):
    sg_parts.append(box(f'sg_bar_{k}', P(0, -0.25 - k * 0.22, 1.25), (0.03, 0.03, 1.98), M['fence']))
K.parent(sg_parts, 'door_staff_gate', loc=P(FX, -18.3, 0.0))
# RFID Keycard Post beside Staff Pass-Gate
B('rfid_gate_post', FX - 0.55, -18.1, 0.62, 0.14, 0.14, 1.24, M['steel_dark'])
B('rfid_gate_led', FX - 0.63, -18.1, 1.08, 0.02, 0.08, 0.08, M['led_green'])

# Security Gatehouse (x = 15.0, z = -22.9, 2.6 x 2.2 x 2.7 m)
B('gatehouse_base', FX + 0.5, -22.9, 0.52, 2.5, 2.2, 1.04, M['brick'])
B('gatehouse_glass', FX + 0.5, -22.9, 1.72, 2.4, 2.1, 1.36, M['windows'])
for sx in (-1, 1):
    for sz in (-1, 1):
        B('gh_post', FX + 0.5 + sx * 1.18, -22.9 + sz * 1.02, 1.72, 0.14, 0.14, 1.40, M['steel_dark'])
B('gh_mullion_e', FX + 1.71, -22.9, 1.72, 0.05, 0.06, 1.38, M['steel_dark'])
B('gh_mullion_w', FX - 0.71, -22.9, 1.72, 0.05, 0.06, 1.38, M['steel_dark'])
B('gh_mullion_s', FX + 0.5, -23.96, 1.72, 0.06, 0.05, 1.38, M['steel_dark'])
B('gh_sill', FX + 0.5, -22.9, 1.05, 2.56, 2.26, 0.07, M['stone'])
B('gatehouse_roof', FX + 0.5, -22.9, 2.56, 3.1, 2.8, 0.26, M['roof'])
B('light_gate_0', FX + 0.5, -22.9, 2.38, 0.45, 0.45, 0.05, M['lamp'])

# Electric Vehicle Boom Barrier (x = 15.0, z = -27.5, arm hinges from z = -24.75 across lane to z = -30.15)
B('boom_box', FX, -24.75, 0.58, 0.44, 0.44, 1.16, M['paint_yellow'], bevel=0.02)
boom_parts = []
for bk in range(9):
    boom_parts.append(
        box(f'boom_seg_{bk}', P(0.0, -0.32 - bk * 0.58, 0.0), (0.08, 0.58, 0.10), M['pole_r'] if bk % 2 == 0 else M['white'])
    )
boom_parts.append(box('boom_tip_led', P(0.0, -5.25, 0.06), (0.09, 0.12, 0.08), M['beacon_red']))
K.parent(boom_parts, 'live_boom_arm', loc=P(FX, -24.75, 1.02))


# ================================================================================================
# 5. ZONE B — BACK STAFF & PLAYERS' COMPOUND (x +15..+60, z -37..+14)
# ================================================================================================
# Asphalt Compound Surface + Boundary Kerbs
B('back_compound_tarmac', 37.5, -11.5, -0.02, 45.0, 52.0, 0.08, M['tarmac'])
B('back_boundary_e', 60.0, -11.5, 1.1, 0.35, 52.0, 2.2, M['brick_dark'])
B('back_boundary_n', 39.0, 14.5, 1.1, 42.0, 0.35, 2.2, M['brick_dark'])

# --- Players' & Staff Entrance (x = 18.0, z = -0.75 — 1-to-1 with Corridor East!) ---
B('back_walkway', 20.6, -0.75, 0.04, 5.2, 6.2, 0.10, M['paving'])
B('back_door_frame', 18.28, -0.75, 1.15, 0.18, 2.15, 2.35, M['steel_dark'])
# Hinged Back Staff Double Door (door_back_staff)
bs_parts = [
    box('bs_leaf', P(0.0, 0.0, 1.12), (0.07, 1.92, 2.24), M['steel_dark']),
    box('bs_glass_l', P(0.04, -0.46, 1.38), (0.02, 0.38, 1.35), M['windows']),
    box('bs_glass_r', P(0.04, 0.46, 1.38), (0.02, 0.38, 1.35), M['windows']),
    box('bs_push', P(0.06, 0.0, 1.05), (0.05, 1.65, 0.06), M['steel']),
]
K.parent(bs_parts, 'door_back_staff', loc=P(18.30, -0.75, 0.0))
# Zinc Canopy + Cool White Bulkhead LED + RFID Reader + Sign + Bollards + CCTV
B('back_canopy', 19.2, -0.75, 2.86, 1.9, 3.6, 0.14, M['steel_dark'])
B('light_canopy_2', 19.1, -0.75, 2.77, 0.45, 1.25, 0.04, M['led_cool'])
B('rfid_back_pad', 18.34, -2.05, 1.18, 0.06, 0.14, 0.22, M['steel_dark'])
B('rfid_back_led', 18.38, -2.05, 1.23, 0.02, 0.06, 0.04, M['led_green'])
plane('screen_back_door_sign', P(18.36, -0.75, 2.52), 2.1, 0.34, M['sign_base'], rot=(90, 0, 90))
B('back_doormat', 19.1, -0.75, 0.095, 1.2, 2.0, 0.02, M['black'])
for s in (-1, 1):
    cyl('back_door_bollard', P(20.1, -0.75 + s * 1.9, 0.48), 0.075, 0.88, M['steel'], v=10)
K.ph_model('security_camera_01', 'back_cctv', P(18.4, 1.1, 3.2), 90, orient='native', max_tris=1200)

# --- Team Bus Drop-Off Bay (x = 25..43, z = -5.5) + Matchday Autograph Pen ---
for sz in (-3.4, -7.6):
    B('bus_bay_line', 34.0, sz, 0.024, 18.0, 0.14, 0.005, M['paint_yellow'])
for hk in range(9):
    B('bus_bay_hatch', 26.0 + hk * 2.0, -5.5, 0.022, 0.12, 4.4, 0.004, M['paint_yellow'], rz=35)
# Matchday Autograph Rope & Stanchions along south edge of bus bay (visible on matchday only)
pen_parts = []
for pk in range(5):
    px = 23.0 + pk * 2.2
    pen_parts.append(cyl(f'pen_post_{pk}', P(px, -9.2, 0.50), 0.04, 1.00, M['steel'], v=8))
    pen_parts.append(cyl(f'pen_base_{pk}', P(px, -9.2, 0.03), 0.16, 0.06, M['steel_dark'], v=12))
    if pk < 4:
        pen_parts.append(box(f'pen_rope_{pk}', P(px + 1.1, -9.2, 0.82), (2.15, 0.04, 0.04), M['velvet']))
K.parent(pen_parts, 'live_autograph_pen', loc=(0, 0, 0))

# --- Manager's Bay (x = 22.5, z = -11.8) + Live Manager Car (hidden on matchday / sacked) ---
MBX, MBZ = 22.5, -12.0
for sx in (-1.65, 1.65):
    B('mgr_bay_side', MBX + sx, MBZ, 0.024, 0.12, 5.4, 0.005, M['paint_yellow'])
B('mgr_bay_front', MBX, MBZ - 2.65, 0.024, 3.4, 0.12, 0.005, M['paint_yellow'])
cyl('mgr_sign_post', P(MBX, MBZ + 3.0, 0.72), 0.04, 1.44, M['steel_dark'], v=8)
plane('screen_manager_bay_sign', P(MBX, MBZ + 2.95, 1.28), 0.96, 0.34, M['sign_base'], rot=(90, 0, 180))
# Coach's everyday executive saloon (Daniel Zhabotinsky kiri_10, CC-BY) — hidden on matchday!
K.sf_model('kiri_10', 'live_manager_car', P(MBX, MBZ, 0.02), 180)

# --- Players' Exotic Car Park (Row 1, z = -18.5) & Staff Car Park (Row 2, z = -31.0) ---
bay_w, bay_d = 2.8, 5.2
PLAYERS_ROW = [
    (0, 'ph_covered', None),
    (1, 'sf', 'saba_v12'),
    (2, 'sf', 'cheetah'),
    (3, 'sf', 'jdm_sport'),
    (5, 'sf', 'thunderbolt'),
    (6, 'sf', 'asti_stradale'),
    (7, 'sf', 'roadster'),
]
for k in range(10):
    bx = 34.0 + k * bay_w
    B('p_bay_line', bx - bay_w / 2, -18.5, 0.022, 0.10, bay_d, 0.004, M['paint_line'])
    B('p_wheel_stop', bx, -16.3, 0.08, 1.8, 0.18, 0.14, M['concrete'])
for idx, kind, slug in PLAYERS_ROW:
    bx = 34.0 + idx * bay_w
    if kind == 'ph_covered':
        K.ph_model('covered_car', 'covered_car', P(bx, -18.5, 0.02), 0, orient='native', max_tris=3500)
    else:
        K.sf_model(slug, f'static_car_{slug}', P(bx, -18.5, 0.02), 0)

STAFF_ROW = [(0, 'compact_07'), (1, 'kiri_10'), (3, 'shvan_92'), (4, 'compact_07'), (6, 'kiri_10')]
for k in range(9):
    bx = 34.0 + k * bay_w
    B('s_bay_line', bx - bay_w / 2, -31.0, 0.022, 0.10, bay_d, 0.004, M['paint_line'])
    B('s_wheel_stop', bx, -33.2, 0.08, 1.8, 0.18, 0.14, M['concrete'])
for idx, slug in STAFF_ROW:
    bx = 34.0 + idx * bay_w
    K.sf_model(slug, f'live_staff_car_{idx}', P(bx, -31.0, 0.02), 180)

# Back Compound Lamp Poles (light_lamp_5..8)
for i, (lx, lz) in enumerate(((26.5, -24.5), (41.0, -24.5), (54.0, -24.5), (45.0, -6.5))):
    cyl('back_lamp_post', P(lx, lz, 3.6), 0.085, 7.2, M['steel_dark'], v=10)
    B('back_lamp_arm', lx + 0.5, lz, 7.2, 1.0, 0.12, 0.08, M['steel_dark'])
    B(f'light_lamp_{5 + i}', lx + 0.9, lz, 7.12, 0.5, 0.25, 0.08, M['lamp'])

# --- Kit Loading Bay & Service Yard (x 18..28, z +2..+12) ---
B('kit_shutter', 18.32, 5.5, 1.55, 0.12, 3.2, 3.1, M['cladding'])
for s in (-1, 1):
    cyl('shutter_bumper', P(18.6, 5.5 + s * 1.85, 0.55), 0.09, 1.1, M['paint_yellow'], v=10)
K.sf_model('lct_truck', 'static_truck_kit', P(24.0, 5.5, 0.02), -90)
K.ph_model('metal_trash_can', 'back_bin_0', P(19.2, 8.6, 0.02), 0, orient='native', max_tris=1500)
K.ph_model('utility_box_01', 'back_utility', P(18.8, 10.2, 0.02), 90, orient='native', max_tris=1200)
K.ph_model('exterior_aircon_unit', 'back_aircon', P(18.7, 2.2, 0.02), 90, orient='native', max_tris=1200)
K.ph_model('fire_hydrant', 'back_hydrant', P(19.5, 11.8, 0.02), 0, orient='native', max_tris=1800)
K.ph_model('WetFloorSign_01', 'back_wet_sign', P(19.6, 3.3, 0.02), 25, orient='native', max_tris=800)
for ck in range(2):
    K.ph_model('plastic_crate_01', f'kit_crate_{ck}', P(19.2, 4.0 + ck * 0.65, 0.02), 0, orient='native', height=0.35, max_tris=1200)

# --- Bollard-Lit Paved Walkway from Players' Entrance South to Training Ground Gate (x = 30, z -42) ---
B('path_east', 24.5, -0.75, 0.04, 13.0, 2.8, 0.08, M['paving'])
B('path_south', 30.0, -21.0, 0.04, 2.8, 42.0, 0.08, M['paving'])
B('path_touchline', 46.4, -43.05, 0.04, 35.2, 2.1, 0.08, M['paving'])
# Directional signpost to Training Pitches
cyl('tg_sign_post', P(28.2, -14.5, 1.05), 0.04, 2.1, M['steel_dark'], v=8)
plane('screen_training_sign', P(28.2, -14.55, 1.82), 1.15, 0.30, M['sign_base'], rot=(90, 0, 180))
# 5 low warm LED walkway bollards along path_south
for bi in range(5):
    bz = -12.0 - bi * 6.8
    cyl('walk_bollard', P(28.35, bz, 0.42), 0.07, 0.84, M['steel_dark'], v=10)
    cyl(f'light_bollard_{bi}', P(28.35, bz, 0.76), 0.065, 0.14, M['lamp'], v=10)


# ================================================================================================
# 6. TRAINING GROUND (x 24..132, z -42..-180) — Preserved Exact Coordinates + Upgraded Cranes
# ================================================================================================
TG = (24, 132, -42, -180)


def fence_run(x0, z0, x1, z1, gap=None):
    length = math.hypot(x1 - x0, z1 - z0)
    n = int(length / 2.5)
    for k in range(n + 1):
        t = k / max(n, 1)
        x, z = x0 + (x1 - x0) * t, z0 + (z1 - z0) * t
        if gap and abs(x - gap[0]) < gap[1] and abs(z - gap[2]) < gap[1]:
            continue
        cyl('fence_post', P(x, z, 0.9), 0.04, 1.8, M['fence'], v=8)
    rz = math.degrees(math.atan2(z1 - z0, x1 - x0))
    for y in (0.4, 1.0, 1.6):
        B('fence_rail', (x0 + x1) / 2, (z0 + z1) / 2, y, length, 0.02, 0.02, M['fence'], rz=rz)


for a, b in ((TG[0], 28.5), (31.5, 64.5), (85.5, TG[1])):
    fence_run(a, TG[2], b, TG[2])
fence_run(TG[0], TG[2], TG[0], TG[3])
fence_run(TG[1], TG[2], TG[1], TG[3])
fence_run(TG[0], TG[3], TG[1], TG[3])
for s in (-1, 1):
    cyl('gate_post', P(30 + s * 1.5, TG[2], 1.1), 0.08, 2.2, M['fence'], v=10)
B('gate_leaf', 32.85, TG[2] - 0.12, 0.9, 2.6, 0.05, 1.5, M['fence'])
B('ground_rough', (TG[0] + TG[1]) / 2, (TG[2] + TG[3]) / 2, -0.05, TG[1] - TG[0], TG[2] - TG[3], 0.08, M['rough_grass'])


def pitch(name, x0, z0, length, width):
    for k in range(12):
        x = x0 + (k + 0.5) * length / 12
        B(f'{name}_stripe', x, z0 - width / 2, -0.005, length / 12, width, 0.02, M['grass'] if k % 2 else M['grass_dark'])
    lw = 0.1
    for z in (z0, z0 - width):
        B(f'{name}_touch', x0 + length / 2, z, 0.008, length, lw, 0.01, M['line'])
    for x in (x0, x0 + length / 2, x0 + length):
        B(f'{name}_line', x, z0 - width / 2, 0.008, lw, width, 0.01, M['line'])
    for s, gx in ((1, x0), (-1, x0 + length)):
        for e in (-1, 1):
            B(f'{name}_box_side', gx + s * 7.5, z0 - width / 2 + e * 16, 0.008, 15, lw, 0.01, M['line'])
        B(f'{name}_box_front', gx + s * 15, z0 - width / 2, 0.008, lw, 32, 0.01, M['line'])
        for e in (-1, 1):
            cyl(f'{name}_goal_post', P(gx - s * 0.05, z0 - width / 2 + e * 3.66, 1.22), 0.05, 2.44, M['white'], v=10)
            B(f'{name}_goal_frame', gx - s * 1.0, z0 - width / 2 + e * 3.66, 0.05, 2.0, 0.05, 0.05, M['white'])
        cyl(f'{name}_goal_bar', P(gx - s * 0.05, z0 - width / 2, 2.44), 0.05, 7.32, M['white'], axis='Y', v=10)
        B(f'{name}_goal_net', gx - s * 1.0, z0 - width / 2, 1.1, 0.02, 7.3, 2.2, M['net'], uv=False)
    bpy.ops.mesh.primitive_torus_add(major_radius=9.15, minor_radius=0.05, location=P(x0 + length / 2, z0 - width / 2, 0.008),
                                     major_segments=72, minor_segments=4)
    c = bpy.context.active_object
    c.name = f'{name}_circle'
    c.scale = (1, 1, 0.1)
    c.data.materials.append(M['line'])


pitch('tp1', 30, -45, 90, 60)
pitch('tp2', 30, -111, 90, 60)
for i, (x, z) in enumerate(((28, -44), (122, -44), (28, -106), (122, -106), (28, -110), (122, -110), (28, -172), (122, -172))):
    cyl('tg_pole', P(x, z, 7), 0.15, 14, M['pylon'], v=10)
    B(f'light_tgflood_{i}', x, z, 14.2, 1.6, 0.5, 0.8, M['flood'])

for k in range(16):
    a = k / 16 * 2 * math.pi
    lathe(f'live_cone_{k}', [(0, 0), (0.12, 0), (0.12, 0.02), (0.03, 0.3), (0, 0.3)],
          P(50 + math.cos(a) * 6, -62 + math.sin(a) * 6, 0), M['cone'], steps=12)
for k in range(5):
    x = 66 + k * 0.55
    B(f'live_mannequin_{k}', x, -70, 1.05, 0.45, 0.06, 1.5, M['mannequin'], bevel=0.05)
    ball(f'live_mannequin_{k}_head', P(x, -70, 1.95), (0.12, 0.05, 0.14), M['mannequin'], 12)
    cyl(f'live_mannequin_{k}_spike', P(x, -70, 0.2), 0.02, 0.4, M['steel'], v=6)
for k in range(8):
    cyl(f'live_pole_{k}', P(80 + (k % 2) * 1.5, -55 - k * 2.0, 0.85), 0.018, 1.7, M['pole_y'] if k % 2 else M['pole_r'], v=8)
for k in range(2):
    ball(f'ball_bag_{k}', P(36 + k * 1.2, -46.5, 0.4), (0.4, 0.35, 0.45), mat('BallBag', (0.1, 0.1, 0.12), rough=0.7, alpha=0.85), 16)
B('bibs_pile', 38.5, -46.8, 0.08, 0.6, 0.5, 0.14, M['bib'], bevel=0.06)
for k, x in enumerate((39.83, 40.18)):
    K.ph_model('plastic_crate_01', f'water_crate_{k}', P(x, -46.5, 0), 0, orient='native', height=0.3, max_tris=1200)

WBX, WBZ = 34.0, -43.6
B('week_board_frame', WBX, WBZ, 1.55, 2.12, 0.05, 1.37, M['alu'], bevel=0.01)
plane('screen_week_board', P(WBX, WBZ - 0.03, 1.55), 2.0, 1.25, M['board'], rot=(90, 0, 0))
B('week_board_tray', WBX, WBZ - 0.08, 0.84, 2.0, 0.08, 0.03, M['alu'])
for s in (-1, 1):
    cyl('week_board_leg', P(WBX + s * 1.0, WBZ, 0.45), 0.02, 0.9, M['alu'], v=10)
    B('week_board_foot', WBX + s * 1.0, WBZ, 0.04, 0.06, 0.6, 0.04, M['alu'])
    for e in (-1, 1):
        ball('castor', P(WBX + s * 1.0, WBZ + e * 0.28, 0.03), (0.03, 0.03, 0.03), M['black'], 8)
K.ph_model('painted_wooden_bench', 'o2o_bench', P(WBX + 4, WBZ + 0.55, 0), 0, max_tris=2000)

CSX = 75
quad('live_stand_training', [(CSX - 10, -43.5, 0.3), (CSX + 10, -43.5, 0.3), (CSX + 10, -41.0, 1.6), (CSX - 10, -41.0, 1.6)],
     M['seats'], uv_scale=1 / 8)
B('cstand_back', CSX, -40.8, 1.6, 20, 0.2, 3.2, M['cladding'])
B('cstand_roof', CSX, -42.0, 3.3, 21, 3.4, 0.12, M['roof'], rx=-6)
for k in range(5):
    cyl('cstand_post', P(CSX - 10 + k * 5, -43.4, 1.65), 0.06, 3.3, M['steel_dark'])

PVX, PVZ = 126, -176
B('pavilion', PVX, PVZ, 1.6, 10, 6, 3.2, M['brick'])
B('pavilion_roof', PVX, PVZ + 0.8, 3.45, 11, 8, 0.3, M['roof'], rx=4)
for k in range(4):
    B('pavilion_window', PVX - 3.5 + k * 2.3, PVZ + 3.02, 1.7, 1.2, 0.06, 1.0, M['windows'])
B('pavilion_door', PVX + 4.2, PVZ + 3.02, 1.05, 0.95, 0.06, 2.1, M['primary'])
for k in range(5):
    cyl('veranda_post', P(PVX - 5 + k * 2.5, PVZ + 4.6, 1.5), 0.07, 3.0, M['oak'])
for k, x in enumerate((PVX - 2.5, PVX + 2.5)):
    K.ph_model('wooden_picnic_table', f'picnic_table_{k}', P(x, PVZ + 7.5, 0), 90 * k, orient='native', max_tris=1800)
B('shed', 128, -46, 1.2, 4, 3, 2.4, M['shed'])
B('shed_roof', 128, -46, 2.55, 4.4, 3.4, 0.15, M['roof'], rx=-5)
B('mower', 125.5, -48.5, 0.45, 1.2, 1.8, 0.8, mat('MowerGreen', (0.15, 0.4, 0.12), rough=0.4), bevel=0.06)

# Trees & Upgraded Coastal Harbour Cranes (with red aviation warning beacons)
LEAF_CARDS = []


def tree(x, z, h):
    cyl('trunk', P(x, z, h * 0.28), 0.2, h * 0.56, M['bark'], v=10, r2=0.12)
    crown_y = h * 0.62
    rx, ry = h * 0.32, h * 0.27
    for k in range(4):
        a = k / 4 * 2 * math.pi + rnd.uniform(-0.4, 0.4)
        limb = cyl('limb', P(x + math.cos(a) * rx * 0.3, z + math.sin(a) * rx * 0.3, h * 0.52), 0.07, rx * 0.8, M['bark'],
                   v=6, r2=0.03)
        limb.rotation_euler = (math.radians(50) * math.sin(a), math.radians(50) * math.cos(a), 0)
    for k in range(int(24 + h * 2)):
        u, v = rnd.uniform(0, 2 * math.pi), rnd.uniform(-1, 1)
        r = rnd.uniform(0.55, 1.0)
        px = x + math.cos(u) * math.sqrt(1 - v * v) * rx * r
        pz = z + math.sin(u) * math.sqrt(1 - v * v) * rx * r
        py = crown_y + v * ry * r
        size = rnd.uniform(1.6, 2.4) * h / 9
        LEAF_CARDS.append((P(px, pz, py), size, (rnd.uniform(0, math.pi), rnd.uniform(-0.7, 0.7), rnd.uniform(0, 2 * math.pi))))


def leaf_cards_mesh():
    from mathutils import Euler, Vector
    me = bpy.data.meshes.new('foliage_cards')
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new()
    corners = ((-0.5, -0.5, 0, 0), (0.5, -0.5, 1, 0), (0.5, 0.5, 1, 1), (-0.5, 0.5, 0, 1))
    for c, size, rot in LEAF_CARDS:
        e = Euler(rot)
        vs = [bm.verts.new(Vector(c) + (Vector((cx * size, cy * size, 0)) @ e.to_matrix().transposed()))
              for cx, cy, _, _ in corners]
        f = bm.faces.new(vs)
        for loop, (_, _, u, v) in zip(f.loops, corners):
            loop[uv].uv = (u, v)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(M['leaves'])
    o = bpy.data.objects.new('foliage_cards', me)
    K.coll().objects.link(o)


for k in range(32):
    side = k % 3
    if side == 0:
        x, z = rnd.uniform(24, 132), TG[3] - rnd.uniform(3, 8)
    elif side == 1:
        x, z = TG[1] + rnd.uniform(3, 9), rnd.uniform(-48, -178)
    else:
        x, z = TG[0] - rnd.uniform(3, 8), rnd.uniform(-60, -178)
    tree(x, z, rnd.uniform(6, 11))

# Harbour cranes behind stadium & coastal edge (seen in Title skyline!)
for k, (x, z) in enumerate(((-95, 165), (-35, 185), (45, 175), (110, 160), (65, -260), (115, -280))):
    B('crane_tower', x, z, 20, 2.4, 2.4, 40, M['crane'])
    B('crane_jib', x + 13, z, 40, 36, 1.4, 1.4, M['crane'])
    B('crane_counter', x - 6, z, 39, 8, 2.4, 2.8, M['crane'])
    ball(f'crane_beacon_{k}', P(x, z, 42.5), (0.45, 0.45, 0.45), M['beacon_red'], 8)

flush_bm_batch()
leaf_cards_mesh()
K.merge_static()
K.export(OUT)

if PREVIEW:
    K.preview_setup((0.06, 0.08, 0.14), 0.9)
    sun = K.light('dusk', 'SUN', P(0, 0, 50), 1.2, (1.0, 0.75, 0.55))
    sun.rotation_euler = (math.radians(70), 0, math.radians(200))
    for i, (lx, lz) in enumerate(FRONT_LAMPS):
        K.light(f'flamp{i}', 'POINT', P(lx, lz, 4.7), 850, (1.0, 0.78, 0.52))
    bpy.context.scene.camera.data.clip_end = 900
    pre = pathlib.Path(PREVIEW).resolve()
    K.shoot(f'{pre}_front_title.png', P(-38.0, -36.0, 2.8), P(-16.0, FZ, 9.5), 24)
    K.shoot(f'{pre}_back_compound.png', P(46.0, -24.0, 3.2), P(20.0, -4.0, 2.0), 24)
    K.shoot(f'{pre}_training.png', P(33.0, -41.0, 1.7), P(60, -75, 0.5), 22)
