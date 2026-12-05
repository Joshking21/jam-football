"""Builds the press room (docs/design/press/room/README.md, final.jpg) -> public/assets/models/press/press.glb.

Built in WORLD coordinates (placed at the origin, unturned): x -10..0, z -11..-3, the door in the corridor wall
(z -3) at x -5. The coach walks in past the TV cameras on their riser by the door and down the aisle between the
reporters to the top table on its stage at the far end (z -11), in front of the crest-pattern backdrop.
Blender = (x, -z, y).

Naming contract: screen_backdrop (the game paints the crest pattern in club colours), live_nameplate_coach,
live_chair_* (reporters' chairs; the game fills more or fewer by the stakes), live_camera_* (1 to 4 TV cameras),
light_panel_*, light_softbox_*, light_truss_*.

  blender -b --factory-startup -P tools/blender/build_press.py -- <out.glb> [preview_prefix]
"""
import math
import pathlib
import random
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import bpy  # noqa: E402
import room_kit as K  # noqa: E402
from room_kit import ball, box, cyl, lathe, mat, plane  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = pathlib.Path(argv[0]).resolve()
PREVIEW = argv[1] if len(argv) > 1 else None
HERE = pathlib.Path(__file__).resolve().parent
K.start([HERE / 'room_tex', HERE / 'office_tex'])
rnd = random.Random(74)

X0, X1, Z0, Z1, H = -10.0, 0.0, -11.0, -3.0, 3.2   # Z1 = the corridor wall
XC, ZC = (X0 + X1) / 2, (Z0 + Z1) / 2
DOOR_X, DOOR_W, DOOR_H = -5.0, 1.2, 2.2


def P(x, z, y):
    return (x, -z, y)


def B(name, x, z, y, sx, sz, sy, m, rz=0.0, **kw):
    return box(name, P(x, z, y), (sx, sz, sy), m, rz=-rz, **kw)


def decal_mat(name, tex):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = K.image(tex)
    nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    nt.links.new(t.outputs['Alpha'], b.inputs['Alpha'])
    try:
        m.surface_render_method = 'BLENDED'
    except AttributeError:
        m.blend_method = 'BLEND'
    return m


M = {
    'carpet': mat('CarpetGrey', tex='plaster', tint=(0.28, 0.29, 0.31), rough=1.0, normal='n_wool', normal_strength=1.6),
    'block': mat('PaintedBlock', tex='painted_block', tint=(0.85, 0.85, 0.86), rough=0.8, normal='n_painted_block', normal_strength=0.8),
    'acoustic': mat('ClubPrimary', tex='acoustic_fabric', tint=(0.1, 0.13, 0.28), rough=0.95, normal='n_acoustic_fabric', normal_strength=1.0),
    'stage': mat('StageOak', tex='planks', rough=0.45, normal='n_planks', normal_strength=0.7),
    'cloth': mat('ClubPrimaryCloth', (0.04, 0.06, 0.16), rough=0.85, normal='n_cloth', normal_strength=1.6),
    'gold': mat('ClubSecondary', (0.85, 0.6, 0.1), rough=0.45),
    'backdrop': mat('Backdrop', (0.06, 0.09, 0.2), rough=0.6),
    'ceiling': mat('CeilingTile', tex='acoustic_fabric', tint=(0.9, 0.9, 0.88), rough=0.95),
    'tbar': mat('CeilingGrid', (0.85, 0.85, 0.84), rough=0.4, metal=0.3),
    'panel_glow': mat('PanelLight', emit=(1.0, 0.96, 0.9), strength=5.0),
    'soft_glow': mat('SoftboxGlow', emit=(1.0, 0.97, 0.92), strength=9.0),
    'black': mat('BlackPlastic', (0.02, 0.02, 0.025), rough=0.4),
    'steel': mat('Steel', (0.5, 0.5, 0.52), rough=0.3, metal=0.9),
    'chair': mat('ChairFabric', (0.12, 0.13, 0.16), rough=0.9, normal='n_wool', normal_strength=1.2),
    'chrome': mat('Chrome', (0.8, 0.8, 0.82), rough=0.15, metal=1.0),
    'oak': mat('DarkOak', tex='dark_oak', rough=0.42),
    'paper': mat('Paper', (0.9, 0.88, 0.82), rough=0.9),
    'crystal': mat('Crystal', (0.9, 0.92, 0.95), rough=0.02, alpha=0.3),
    'urn': mat('UrnSteel', (0.75, 0.76, 0.78), rough=0.2, metal=1.0),
    'cup': mat('Cup', (0.92, 0.92, 0.9), rough=0.3),
    'plate': mat('Nameplate', (0.9, 0.88, 0.8), rough=0.5),
    'door': mat('DoorOak', tex='dark_oak', tint=(0.8, 0.6, 0.5), rough=0.4),
    'lens': mat('Lens', (0.02, 0.02, 0.03), rough=0.05, metal=0.5),
}
FLAGS = [mat(f'Flag{i}', c, rough=0.5) for i, c in enumerate(
    [(0.75, 0.1, 0.1), (0.1, 0.3, 0.75), (0.9, 0.9, 0.9), (0.95, 0.75, 0.1), (0.1, 0.55, 0.3), (0.2, 0.2, 0.22)])]
GRIME = decal_mat('Grime', 'grime_strip')
SCUFF = decal_mat('Scuffs', 'scuffs')

# ------------------------------------------------------------------------------------------------ shell
B('floor', XC, ZC, -0.05, X1 - X0, Z1 - Z0, 0.1, M['carpet'])
for nm, x, z, sx, sz in (('wall_back', XC, Z0 - 0.05, 10.2, 0.1), ('wall_w', X0 - 0.05, ZC, 0.1, 8.2),
                         ('wall_e', X1 + 0.05, ZC, 0.1, 8.2)):
    B(nm, x, z, H / 2, sx, sz, H, M['block'])
B('wall_front_w', (X0 + DOOR_X - DOOR_W / 2) / 2, Z1 + 0.05, H / 2, DOOR_X - DOOR_W / 2 - X0, 0.1, H, M['block'])
B('wall_front_e', (X1 + DOOR_X + DOOR_W / 2) / 2, Z1 + 0.05, H / 2, X1 - DOOR_X - DOOR_W / 2, 0.1, H, M['block'])
B('wall_front_head', DOOR_X, Z1 + 0.05, (DOOR_H + H) / 2, DOOR_W, 0.1, H - DOOR_H, M['block'])
B('door_press', DOOR_X - DOOR_W / 2 + 0.05, Z1 - 0.45, DOOR_H / 2, 0.05, DOOR_W - 0.05, DOOR_H, M['door'], rz=0)
# Acoustic panels on both side walls: a grid of fabric panels with shadow gaps.
for x, face in ((X0 + 0.04, 1), (X1 - 0.04, -1)):
    for i in range(6):
        for j in range(2):
            B('acoustic_panel', x, Z0 + 0.8 + i * 1.2 + 0.6, 0.95 + j * 1.15, 0.05, 1.12, 1.07, M['acoustic'], bevel=0.01)
B('ceiling', XC, ZC, H + 0.02, 10, 8, 0.04, M['ceiling'])
for k in range(1, 14):
    B('tbar_z', X0 + k * 0.6 + 0.1, ZC, H - 0.005, 0.025, 8, 0.012, M['tbar'])
for k in range(1, 11):
    B('tbar_x', XC, Z0 + k * 0.6 + 0.4, H - 0.005, 10, 0.025, 0.012, M['tbar'])
for i, (x, z) in enumerate(((-8, -5), (-2, -5), (-8, -8), (-2, -8))):
    B(f'light_panel_{i}', x, z, H - 0.012, 0.58, 0.58, 0.01, M['panel_glow'])

# ------------------------------------------------------------------------------------------------ the stage, backdrop, top table
SZ = Z0 + 1.3  # stage centre z
B('stage', XC, SZ, 0.13, 7.0, 2.2, 0.26, M['stage'], bevel=0.01)
B('stage_nosing', XC, SZ + 1.1, 0.25, 7.02, 0.05, 0.03, M['steel'])
plane('screen_backdrop', P(XC, Z0 + 0.02, 1.75), 7.6, 2.9, M['backdrop'], rot=(90, 0, 180))
B('backdrop_frame_top', XC, Z0 + 0.04, 3.22, 7.7, 0.05, 0.06, M['black'])
TZ = SZ - 0.1
B('table_top', XC, TZ, 1.0, 3.6, 0.8, 0.04, M['oak'], bevel=0.01)
B('table_skirt', XC, TZ + 0.38, 0.62, 3.6, 0.03, 0.72, M['cloth'])
B('table_skirt_trim', XC, TZ + 0.395, 0.96, 3.6, 0.01, 0.05, M['gold'])
for s in (-1, 1):
    B('table_skirt_side', XC + s * 1.8, TZ, 0.62, 0.03, 0.8, 0.72, M['cloth'])
# The coach (centre-left) and the press officer: chairs, nameplates, water, papers.
for k, (x, nm) in enumerate(((XC - 0.55, 'coach'), (XC + 0.7, 'officer'))):
    # The boardroom's tufted leather chairs (Poly Haven, CC0) on the stage (its top at 0.26), facing the room.
    K.ph_model('dining_chair_02', f'top_chair_{nm}', P(x, TZ - 0.6, 0.26), 180)
    B(f'live_nameplate_{nm}', x, TZ + 0.3, 1.07, 0.38, 0.03, 0.1, M['plate'], rx=-12)
    lathe('water_glass', [(0, 0), (0.033, 0), (0.035, 0.11), (0.033, 0.11), (0.03, 0.005), (0, 0.005)],
          P(x + 0.25, TZ + 0.1, 1.02), M['crystal'], steps=14)
    B('notes', x - 0.05, TZ - 0.05, 1.025, 0.21, 0.29, 0.006, M['paper'], rz=rnd.uniform(-6, 6))
# The microphone cluster in front of the coach: short stands, plain coloured flags.
for k in range(7):
    a = math.radians(-60 + k * 20)
    mx, mz = XC - 0.55 + math.sin(a) * 0.28, TZ + 0.18 - (1 - math.cos(a)) * 0.15
    cyl('mic_stand', P(mx, mz, 1.08), 0.008, 0.12, M['black'], v=8)
    lathe('mic_head', [(0, 0), (0.014, 0), (0.02, 0.05), (0.022, 0.1), (0, 0.11)], P(mx, mz, 1.14), M['black'], steps=12)
    B('mic_flag', mx, mz + 0.01, 1.16, 0.06, 0.045, 0.06, FLAGS[k % len(FLAGS)])
# Softbox TV lights on stands either side of the stage.
for i, s in enumerate((-1, 1)):
    x = XC + s * 3.0
    cyl('softbox_stand', P(x, SZ + 2.0, 1.0), 0.02, 2.0, M['black'], v=8)
    for a in (0, 120, 240):
        r = math.radians(a)
        B('softbox_leg', x + math.cos(r) * 0.25, SZ + 2.0 + math.sin(r) * 0.25, 0.1, 0.5, 0.03, 0.03, M['black'], rz=a)
    B('softbox_body', x, SZ + 2.0, 2.1, 0.75, 0.35, 0.55, M['black'], rz=s * -25)
    B(f'light_softbox_{i}', x - s * 0.06, SZ + 1.82, 2.1, 0.7, 0.02, 0.5, M['soft_glow'], rz=s * -25)
# A lighting truss over the stage with three spots.
B('truss', XC, SZ + 0.8, H - 0.35, 6.4, 0.25, 0.25, M['steel'])
for k in range(3):
    x = XC - 2 + k * 2
    cyl('truss_spot', P(x, SZ + 0.9, H - 0.6), 0.09, 0.25, M['black'])
    cyl(f'light_truss_{k}', P(x, SZ + 0.9, H - 0.73), 0.07, 0.01, M['soft_glow'])

# ------------------------------------------------------------------------------------------------ the floor: rows of chairs, the aisle
def stacking_chair(i, x, z):
    """A school stacking chair (Poly Haven, CC0) facing the top table; copies share one mesh."""
    return K.ph_model('SchoolChair_01', f'live_chair_{i}', P(x, z, 0), 0)


def stacking_chair_box(i, x, z):
    parts = [B(f'live_chair_{i}_seat', x, z, 0.45, 0.46, 0.44, 0.06, M['chair'], bevel=0.015),
             B(f'live_chair_{i}_back', x, z + 0.22, 0.75, 0.46, 0.05, 0.4, M['chair'], bevel=0.015)]
    for dx in (-0.2, 0.2):
        for dz in (-0.18, 0.18):
            parts.append(cyl(f'live_chair_{i}_leg', P(x + dx, z + dz, 0.21), 0.012, 0.42, M['chrome'], v=6))
    return parts


# Four rows (5 Dec, was five): the Poly Haven chairs are 0.68 m deep, and a fifth row stood in the camera risers
# 0.4 m inside the door, where physics shoved those chairs into the doorway and he couldn't get in.
i = 0
for r in range(4):
    z = SZ + 2.3 + r * 0.85
    for side in (-1, 1):
        for c in range(4):
            x = DOOR_X + side * (0.75 + c * 0.58)
            stacking_chair(i, x, z)
            if rnd.random() < 0.4:  # a notebook or phone left on the seat
                B('seat_notebook', x, z, 0.49, 0.15, 0.21, 0.015, M['paper'], rz=rnd.uniform(-20, 20))
            i += 1

# ------------------------------------------------------------------------------------------------ the camera riser by the door
RZ = Z1 - 0.75
for side in (-1, 1):
    rx = DOOR_X + side * 2.85
    B('riser', rx, RZ, 0.2, 4.1, 1.3, 0.4, M['stage'], bevel=0.01)
    B('riser_rail', rx, RZ - 0.62, 0.9, 4.1, 0.04, 0.04, M['steel'])
for k, x in enumerate((-8.4, -6.9, -3.1, -1.6)):
    # Tripod, fluid head, a broadcast camera with its lens toward the stage.
    for a in (0, 120, 240):
        r = math.radians(a)
        cyl(f'live_camera_{k}_leg', P(x + math.cos(r) * 0.2, RZ + math.sin(r) * 0.2, 0.95), 0.012, 1.15, M['black'], v=6)
    cyl(f'live_camera_{k}_head', P(x, RZ, 1.55), 0.06, 0.1, M['black'])
    B(f'live_camera_{k}_body', x, RZ, 1.72, 0.2, 0.42, 0.24, M['black'], bevel=0.02)
    cyl(f'live_camera_{k}_lens', P(x, RZ - 0.3, 1.72), 0.065, 0.24, M['lens'], axis='Y')
    B(f'live_camera_{k}_finder', x + 0.12, RZ + 0.1, 1.86, 0.08, 0.14, 0.1, M['black'])

# ------------------------------------------------------------------------------------------------ sides: coffee urn, media guides
B('urn_table', X0 + 0.4, Z1 - 1.8, 0.37, 0.7, 1.4, 0.74, M['oak'], bevel=0.008)
B('urn_cloth', X0 + 0.4, Z1 - 1.8, 0.745, 0.72, 1.42, 0.01, M['paper'])
lathe('urn', [(0, 0), (0.12, 0), (0.13, 0.05), (0.13, 0.42), (0.1, 0.46), (0.05, 0.5), (0, 0.5)], P(X0 + 0.4, Z1 - 1.5, 0.75), M['urn'], steps=24)
for k in range(8):
    lathe('cup', [(0, 0), (0.035, 0), (0.04, 0.08), (0, 0.08)], P(X0 + 0.25 + (k % 2) * 0.16, Z1 - 2.0 - (k // 2) * 0.12, 0.75), M['cup'], steps=12)
B('guide_rack', X1 - 0.18, Z1 - 1.5, 0.9, 0.3, 0.8, 1.8, M['steel'])
for k in range(4):
    B('media_guides', X1 - 0.22, Z1 - 1.5, 0.4 + k * 0.42, 0.18, 0.7, 0.08, M['paper'])
# Wear: grime along the bases, scuffs in the aisle.
for nm, x, z, w, rotz in (('grime_back', XC, Z0 + 0.02, 10, 180), ('grime_w', X0 + 0.02, ZC, 8, -90), ('grime_e', X1 - 0.02, ZC, 8, 90)):
    plane(nm, P(x, z, 0.2), w, 0.4, GRIME, rot=(90, 0, rotz))
for k in range(4):
    plane('scuff', P(DOOR_X + rnd.uniform(-0.6, 0.6), -4.5 - k * 1.4, 0.002), 1.5, 1.5, SCUFF, rot=(0, 0, rnd.uniform(0, 90)))

K.merge_static()
K.export(OUT)

if PREVIEW:
    K.preview_setup((0.02, 0.025, 0.04), 0.3)
    for i, (x, z) in enumerate(((-8, -5), (-2, -5), (-8, -8), (-2, -8))):
        K.light(f'panel{i}', 'AREA', P(x, z, H - 0.05), 90, (1.0, 0.95, 0.88), size=0.6)
    K.light('stage_key', 'AREA', P(XC, SZ + 2.2, 2.3), 500, (1.0, 0.97, 0.92), size=3.0, rot=(math.radians(-60), 0, 0))
    pre = pathlib.Path(PREVIEW).resolve()
    K.shoot(f'{pre}_riser.png', P(-3.0, Z1 - 0.5, 2.3), P(XC, SZ, 1.1), 18)
    K.shoot(f'{pre}_stage.png', P(XC + 0.3, SZ + 0.6, 1.3), P(DOOR_X, Z1, 1.2), 16)
