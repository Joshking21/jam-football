"""Builds the home dressing room (docs/design/dressing-room/room/README.md, final.jpg)
-> public/assets/models/dressing/dressing.glb, and renders previews.

Built in WORLD coordinates (placed at the origin, unturned): the room is x 0..8, z 1.5..11.5 (front wall on the
corridor at z 1.5, the U of lockers on the back wall z 11.5 and both sides), y up. Blender = (x, -z, y).

Naming contract: screen_squad_board, screen_brief_board (live screens), live_plate_<i> / live_shirt_<i> /
live_number_<i> (30 lockers; the game writes the squad's names and numbers and hides unused shirts),
light_panel_*, light_ring, light_call (the referee's call light), door_dressing_*.

  blender -b --factory-startup -P tools/blender/build_dressing.py -- <out.glb> [preview_prefix]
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
rnd = random.Random(52)

X0, X1, Z0, Z1, H = 0.0, 8.0, 1.5, 11.5, 3.1
XC, ZC = (X0 + X1) / 2, (Z0 + Z1) / 2


def P(x, z, y):
    return (x, -z, y)


def B(name, x, z, y, sx, sz, sy, m, rz=0.0, **kw):
    """Box at world (x, y, z), world sizes; rz turns it about world y (degrees, + = from +x toward +z)."""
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
    b.inputs['Roughness'].default_value = 0.9
    try:
        m.surface_render_method = 'BLENDED'
    except AttributeError:
        m.blend_method = 'BLEND'
    return m


M = {
    'tiles': mat('FloorTiles', tex='floor_tiles', rough=0.3, normal='n_floor_tiles', normal_strength=0.8),
    'block': mat('PaintedBlock', tex='painted_block', rough=0.8, normal='n_painted_block', normal_strength=0.9),
    'band': mat('ClubSecondary', (0.85, 0.6, 0.1), rough=0.5),
    'primary': mat('ClubPrimary', (0.03, 0.05, 0.14), rough=0.6),
    'oak': mat('LockerOak', tex='dark_oak', tint=(1.25, 1.0, 0.85), rough=0.45),
    'oak_dark': mat('LockerOakDark', tex='dark_oak', rough=0.5),
    'bench': mat('BenchAsh', tex='dark_oak_worn', tint=(1.6, 1.35, 1.1), rough=0.4),
    'plate': mat('NamePlate', (0.86, 0.83, 0.74), rough=0.5),
    'steel': mat('Steel', (0.5, 0.5, 0.52), rough=0.3, metal=0.9),
    'black': mat('BlackPlastic', (0.02, 0.02, 0.025), rough=0.4),
    'ceiling': mat('CeilingTile', tex='acoustic_fabric', tint=(0.9, 0.9, 0.88), rough=0.95, normal='n_acoustic_fabric',
                   normal_strength=0.8),
    'tbar': mat('CeilingGrid', (0.85, 0.85, 0.84), rough=0.4, metal=0.3),
    'panel_glow': mat('PanelLight', emit=(1.0, 0.96, 0.9), strength=6.0),
    'ring_glow': mat('RingLight', emit=(1.0, 0.97, 0.92), strength=10.0),
    'call_glow': mat('CallLight', emit=(1.0, 0.12, 0.06), strength=1.5),
    'board': mat('BoardWhite', (0.9, 0.91, 0.9), rough=0.2),
    'shirt': mat('ClubPrimaryShirt', (0.03, 0.05, 0.14), rough=0.8, normal='n_cloth', normal_strength=1.4),
    'shirt_trim': mat('ClubSecondaryTrim', (0.85, 0.6, 0.1), rough=0.6),
    'number': mat('ShirtNumber', (0.85, 0.6, 0.1), rough=0.6),
    'towel': mat('Towel', (0.82, 0.82, 0.8), rough=1.0, normal='n_wool', normal_strength=1.6),
    'wicker': mat('Wicker', tex='wicker', rough=0.85, normal='n_wicker', normal_strength=1.5),
    'bottle': mat('BottleBlue', (0.1, 0.35, 0.75), rough=0.2),
    'orange': mat('Orange', (0.95, 0.45, 0.05), rough=0.6),
    'white': mat('White', (0.92, 0.92, 0.9), rough=0.4),
    'clock': mat('ClockFace', tex='clock_face', rough=0.5),
    'door': mat('DoorNavy', tex='tng_boards', tint=(0.07, 0.1, 0.22), rough=0.45, normal='n_tng_boards', normal_strength=0.8),
}
BOOTS = [mat(f'Boot{i}', c, rough=0.35) for i, c in enumerate([(0.02, 0.02, 0.02), (0.9, 0.9, 0.9), (0.85, 0.25, 0.05),
                                                                (0.1, 0.3, 0.8), (0.75, 0.9, 0.1)])]
GRIME = decal_mat('Grime', 'grime_strip')
SCUFF = decal_mat('Scuffs', 'scuffs')

# ------------------------------------------------------------------------------------------------ shell
B('floor', XC, ZC, -0.05, X1 - X0, Z1 - Z0, 0.1, M['tiles'])
for nm, x, z, sx, sz in (('wall_back', XC, Z1 + 0.05, 8.2, 0.1), ('wall_w', X0 - 0.05, ZC, 0.1, 10.2),
                         ('wall_e', X1 + 0.05, ZC, 0.1, 10.2)):
    B(nm, x, z, H / 2, sx, sz, H, M['block'])
# Front wall (corridor side) with the double doors at x 0.6..2.4.
DX, DW, DH = 1.5, 1.8, 2.2
B('wall_front_w', (X0 + DX - DW / 2) / 2, Z0 - 0.05, H / 2, DX - DW / 2 - X0, 0.1, H, M['block'])
B('wall_front_e', (X1 + DX + DW / 2) / 2, Z0 - 0.05, H / 2, X1 - DX - DW / 2, 0.1, H, M['block'])
B('wall_front_head', DX, Z0 - 0.05, (DH + H) / 2, DW, 0.1, H - DH, M['block'])
# Club-colour band at shoulder height round the room (above the lockers on the U it reads as a frieze).
for nm, x, z, sx, sz in (('band_front', XC, Z0 + 0.01, 8, 0.02), ('band_back', XC, Z1 - 0.01, 8, 0.02),
                         ('band_w', X0 + 0.01, ZC, 0.02, 10), ('band_e', X1 - 0.01, ZC, 0.02, 10)):
    B(nm, x, z, 2.55, sx, sz, 0.1, M['band'])
# Suspended ceiling: tiles with a T-bar grid (0.6 m), recessed panel lights, the ring light over the middle.
B('ceiling', XC, ZC, H + 0.02, 8, 10, 0.04, M['ceiling'])
for k in range(1, 14):
    B('tbar_x', XC, Z0 + k * 0.6 + 0.2, H - 0.005, 8, 0.025, 0.012, M['tbar'])
for k in range(1, 14):
    B('tbar_z', X0 + k * 0.6 - 0.2, ZC, H - 0.005, 0.025, 10, 0.012, M['tbar'])
for i, (x, z) in enumerate(((1.4, 3.2), (6.6, 3.2), (1.4, 9.6), (6.6, 9.6), (1.4, 6.4), (6.6, 6.4))):
    B(f'light_panel_{i}', x, z, H - 0.012, 0.58, 0.58, 0.01, M['panel_glow'])
RX, RZ = XC, 6.9
bpy.ops.mesh.primitive_torus_add(major_radius=1.7, minor_radius=0.045, location=P(RX, RZ, H - 0.25),
                                 major_segments=72, minor_segments=10)
ring = bpy.context.active_object
ring.name = 'light_ring'
ring.data.materials.append(M['ring_glow'])
for a in range(0, 360, 90):
    r = math.radians(a)
    cyl('ring_hanger', P(RX + math.cos(r) * 1.7, RZ + math.sin(r) * 1.7, H - 0.12), 0.006, 0.24, M['steel'], v=6)

# The crest floor: a club-colour disc with secondary rings (pattern only), and a floor drain.
cyl('crest_disc', P(RX, RZ, 0.003), 2.3, 0.004, M['primary'], v=96)
for r, w in ((2.15, 0.06), (1.55, 0.025)):
    cyl('crest_ring_out', P(RX, RZ, 0.005), r + w / 2, 0.004, M['band'], v=96)
    cyl('crest_ring_in', P(RX, RZ, 0.0055), r - w / 2, 0.004, M['primary'], v=96)
B('drain', 2.2, 10.2, 0.004, 0.3, 0.3, 0.006, M['steel'])
for k in range(6):
    B('drain_slot', 2.2, 10.08 + k * 0.045, 0.008, 0.24, 0.012, 0.004, M['black'])

# ------------------------------------------------------------------------------------------------ the U: 30 lockers
LOCKER_H, DEPTH = 2.2, 0.5


def locker_run(start, direction, inward, count, length, first):
    """Lockers along a wall from `start` (x, z) in `direction` (unit x, z), facing `inward` (unit x, z)."""
    w = length / count
    rz = math.degrees(math.atan2(direction[1], direction[0]))

    def at(u, v):
        return (start[0] + direction[0] * u + inward[0] * v, start[1] + direction[1] * u + inward[1] * v)
    # Bench along the run, on steel legs.
    bx, bz = at(length / 2, DEPTH + 0.24)
    B('bench_top', bx, bz, 0.44, length, 0.42, 0.045, M['bench'], rz=rz, bevel=0.008)
    for k in range(0, count + 1, 2):
        lx, lz = at(min(max(k * w, 0.15), length - 0.15), DEPTH + 0.24)
        B('bench_leg', lx, lz, 0.21, 0.05, 0.36, 0.42, M['steel'], rz=rz)
    for k in range(count + 1):
        dx, dz = at(k * w, DEPTH / 2)
        B('locker_divider', dx, dz, LOCKER_H / 2, 0.035, DEPTH, LOCKER_H, M['oak'], rz=rz, bevel=0.004)
    cx, cz = at(length / 2, 0.015)
    B('locker_back', cx, cz, LOCKER_H / 2, length, 0.03, LOCKER_H, M['oak_dark'], rz=rz)
    for y in (1.95, LOCKER_H):
        sx, sz = at(length / 2, DEPTH / 2)
        B('locker_shelf', sx, sz, y, length, DEPTH, 0.035, M['oak'], rz=rz, bevel=0.004)
    fx, fz = at(length / 2, DEPTH + 0.01)
    B('locker_cornice', fx, fz, LOCKER_H + 0.03, length + 0.04, 0.05, 0.08, M['oak'], rz=rz, bevel=0.006)
    for k in range(count):
        i = first + k
        u = (k + 0.5) * w
        # Name plate (the game writes the name), hook, shirt on a hanger, number on its back (game-drawn).
        px, pz = at(u, DEPTH + 0.012)
        p = plane(f'live_plate_{i}', P(px, pz, 2.07), w * 0.8, 0.12, M['plate'], rot=(90, 0, -rz + 180))
        hx, hz = at(u, 0.12)
        cyl('hook', P(hx, hz, 1.78), 0.01, 0.08, M['steel'], v=8)
        sx, sz = at(u, 0.1)
        parts = [B(f'live_shirt_{i}', sx, sz, 1.42, 0.44, 0.035, 0.6, M['shirt'], rz=rz, bevel=0.01)]
        for s in (-1, 1):
            ox, oz = at(u + s * 0.27, 0.1)
            sl = B(f'live_shirt_{i}_sleeve', ox, oz, 1.6, 0.18, 0.035, 0.22, M['shirt'], rz=rz, bevel=0.008)
            sl.rotation_euler.rotate_axis('Y', math.radians(s * 32))
        cx2, cz2 = at(u, 0.12)
        B(f'live_shirt_{i}_collar', cx2, cz2, 1.71, 0.12, 0.01, 0.03, M['shirt_trim'], rz=rz)
        nx, nz = at(u, 0.122)
        plane(f'live_number_{i}', P(nx, nz, 1.4), 0.26, 0.26, M['number'], rot=(90, 0, -rz + 180))
        # Boots under the bench, sometimes a towel on it.
        bc = rnd.choice(BOOTS)
        for s in (-0.07, 0.07):
            ux, uz = at(u + s, DEPTH + 0.15)
            B('boot', ux, uz, 0.05, 0.09, 0.27, 0.09, bc, rz=rz + 90, bevel=0.02)
        if rnd.random() < 0.35:
            tx, tz = at(u + 0.08, DEPTH + 0.24)
            B('towel', tx, tz, 0.48, 0.36, 0.3, 0.04, M['towel'], rz=rz + rnd.uniform(-15, 15), bevel=0.015)


# West wall (x 0): 11 lockers from the front corner back; back wall (z 11.5): 8; east wall (x 8): 11 from the back.
locker_run((X0, 2.6), (0, 1), (1, 0), 11, 8.8, 0)
locker_run((X0 + 0.55, Z1), (1, 0), (0, -1), 8, 6.9, 11)
locker_run((X1, Z1 - 0.05), (0, -1), (-1, 0), 11, 8.8, 19)

# ------------------------------------------------------------------------------------------------ front wall
# The double doors (club colour, kick plates), the call light, a clock, the squad board.
for k in range(2):
    lx = DX - DW / 2 + DW / 4 * (2 * k + 1)
    B(f'door_dressing_{k}', lx, Z0 + 0.01, DH / 2, DW / 2 - 0.02, 0.05, DH - 0.01, M['door'], bevel=0.004)
    B(f'door_dressing_{k}_kick', lx, Z0 + 0.04, 0.15, DW / 2 - 0.12, 0.008, 0.25, M['steel'])
    B(f'door_dressing_{k}_push', lx + (0.25 if k == 0 else -0.25), Z0 + 0.05, 1.25, 0.12, 0.01, 0.3, M['steel'])
B('call_box', DX, Z0 + 0.06, 2.55, 0.5, 0.1, 0.16, M['black'], bevel=0.01)
B('light_call', DX, Z0 + 0.115, 2.55, 0.42, 0.01, 0.1, M['call_glow'])
K.ph_model('wall_clock', 'clock', P(DX + 1.6, Z0 + 0.03, 2.39), 180, orient='native')
SBX, SBW, SBH = 5.3, 3.1, 1.75
B('squad_board_frame', SBX, Z0 + 0.03, 1.6, SBW + 0.12, 0.04, SBH + 0.12, M['steel'], bevel=0.008)
plane('screen_squad_board', P(SBX, Z0 + 0.055, 1.6), SBW, SBH, M['board'], rot=(90, 0, 0))
B('squad_board_tray', SBX, Z0 + 0.1, 1.6 - SBH / 2 - 0.06, SBW, 0.08, 0.03, M['steel'])
for k, c in enumerate([(0.1, 0.1, 0.12), (0.7, 0.1, 0.1), (0.1, 0.2, 0.7)]):
    cyl('marker', P(SBX - 1.2 + k * 0.14, Z0 + 0.11, 1.6 - SBH / 2 - 0.035), 0.01, 0.13, mat(f'Marker{k}', c, rough=0.4), axis='X')

# ------------------------------------------------------------------------------------------------ the briefing board on its stand
BBX, BBZ, BBR = 6.6, 3.4, 35  # normal (-0.57, +0.82) toward the middle of the U
BW, BH = 1.6, 1.15
r = math.radians(BBR)
fx, fz = math.cos(r + math.pi / 2), math.sin(r + math.pi / 2)  # its facing (toward the room's middle)
B('brief_board_frame', BBX, BBZ, 1.45, BW + 0.08, 0.04, BH + 0.08, M['steel'], rz=BBR, bevel=0.008)
plane('screen_brief_board', P(BBX + fx * 0.025, BBZ + fz * 0.025, 1.45), BW, BH, M['board'], rot=(90, 0, -BBR))
for s in (-1, 1):
    lx, lz = BBX + math.cos(r) * s * 0.75, BBZ + math.sin(r) * s * 0.75
    cyl('stand_leg', P(lx, lz, 0.45), 0.018, 0.9, M['steel'], v=10)
    B('stand_foot', lx, lz, 0.025, 0.06, 0.62, 0.04, M['steel'], rz=BBR)
    ball('stand_castor', P(lx + fx * 0.28, lz + fz * 0.28, 0.025), (0.025, 0.025, 0.025), M['black'], 8)
    ball('stand_castor', P(lx - fx * 0.28, lz - fz * 0.28, 0.025), (0.025, 0.025, 0.025), M['black'], 8)

# ------------------------------------------------------------------------------------------------ matchday clutter
B('kit_hamper', 3.0, 2.05, 0.36, 0.85, 0.55, 0.72, M['wicker'], bevel=0.03)
B('hamper_towels', 3.0, 2.05, 0.74, 0.75, 0.45, 0.08, M['towel'], bevel=0.03)
# Two Poly Haven plastic crates (CC0) side by side, scaled so the bottles stand on their rims.
for k, x in enumerate((3.83, 4.18)):
    K.ph_model('plastic_crate_01', f'bottle_crate_{k}', P(x, 2.0, 0), 0, orient='native', height=0.3)
for k in range(8):
    cyl('live_bottle', P(3.78 + (k % 4) * 0.15, 1.92 + (k // 4) * 0.16, 0.42), 0.035, 0.25, M['bottle'], v=12)
B('orange_tray', 2.0, 10.6, 0.49, 0.5, 0.35, 0.02, M['white'])
for k in range(6):
    ball('live_orange', P(1.86 + (k % 3) * 0.14, 10.52 + (k // 3) * 0.15, 0.51), (0.055, 0.055, 0.03), M['orange'], 10)
ball('match_ball', P(3.6, 3.2, 0.11), (0.11, 0.11, 0.11), M['white'], 20)
B('live_speaker', 5.9, 10.65, 0.62, 0.32, 0.2, 0.36, M['black'], bevel=0.02)

# Grime along the wall bases and scuffs where boots turn.
for nm, x, z, w, rotz in (('grime_front', XC + 1.5, Z0 + 0.02, 5.4, 0), ('grime_w', X0 + 0.02, 1.95, 0.9, -90),
                          ('grime_e', X1 - 0.02, 1.95, 0.9, 90)):
    plane(nm, P(x, z, 0.2), w, 0.4, GRIME, rot=(90, 0, rotz))
for k in range(5):
    plane('scuff', P(rnd.uniform(1.2, 6.8), rnd.uniform(3, 10), 0.002), 1.6, 1.6, SCUFF, rot=(0, 0, rnd.uniform(0, 90)))

# ------------------------------------------------------------------------------------------------ export
K.merge_static()
K.export(OUT)

# ------------------------------------------------------------------------------------------------ previews (matchday)
if PREVIEW:
    K.preview_setup((0.02, 0.025, 0.04), 0.3)
    K.light('ring', 'AREA', P(RX, RZ, H - 0.3), 650, (1.0, 0.96, 0.9), size=3.2)
    for i, (x, z) in enumerate(((1.4, 3.2), (6.6, 3.2), (1.4, 9.6), (6.6, 9.6), (1.4, 6.4), (6.6, 6.4))):
        K.light(f'panel{i}', 'AREA', P(x, z, H - 0.05), 110, (1.0, 0.95, 0.88), size=0.6)
    pre = pathlib.Path(PREVIEW).resolve()
    K.shoot(f'{pre}_talk.png', P(XC, Z0 + 0.45, 2.15), P(XC, Z1, 1.0), 15)
    K.shoot(f'{pre}_front.png', P(XC - 0.5, Z1 - 1.4, 1.85), P(XC, Z0, 1.35), 15)
    K.shoot(f'{pre}_corner.png', P(X1 - 0.9, Z0 + 0.8, 1.7), P(X0 + 1.0, Z1 - 1.5, 1.0), 16)
