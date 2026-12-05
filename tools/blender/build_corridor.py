"""Builds the corridor (docs/design/corridor/README.md, final.jpg; floor plan in docs/WIP-club-build.md §3)
-> public/assets/models/corridor/corridor.glb, and renders previews.

Built in WORLD coordinates (the game places the model at the origin, unrotated): world x along the corridor,
world +z = the pitch side, y up. Blender (bx, by, bz) = (x, -z, y); helper P() converts.

Naming contract: door_<room> (hinged leaves), light_ceiling_*, light_door_* (the hover lamps), screen_noticeboard,
screen_poster, live_* (team photos, honours lines, trophies).

  blender -b --factory-startup -P tools/blender/build_corridor.py -- <out.glb> [preview_prefix]
"""
import math
import pathlib
import random
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import bpy  # noqa: E402
import room_kit as K  # noqa: E402
from room_kit import ball, box, cyl, lathe, mat, parent, plane  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = pathlib.Path(argv[0]).resolve()
PREVIEW = argv[1] if len(argv) > 1 else None
HERE = pathlib.Path(__file__).resolve().parent
K.start([HERE / 'room_tex', HERE / 'office_tex'])
rnd = random.Random(41)

X0, X1 = -17.0, 15.0          # front doors .. side door
ZP, ZC = 1.5, -3.0            # pitch-side wall, car-park-side wall
H = 3.2
L, WD = X1 - X0, ZP - ZC
XC, ZM = (X0 + X1) / 2, (ZP + ZC) / 2
DADO = 1.05


def P(x, z, y):
    """World (x, z, y-up) -> Blender."""
    return (x, -z, y)


def B(name, x, z, y, sx, sz, sy, m, **kw):
    """A box at world (x, y, z) with world sizes (sx along x, sz along z, sy tall)."""
    return box(name, P(x, z, y), (sx, sz, sy), m, **kw)


def decal_mat(name, tex, tint=(1, 1, 1)):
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


def text(name, body, loc, size, m, facing_pitch_side):
    """Raised letters on a sign: facing -z (the corridor) on the pitch-side wall, +z on the car-park side."""
    bpy.ops.object.text_add(location=loc, rotation=(math.radians(90), 0, math.radians(180 if facing_pitch_side else 0)))
    o = bpy.context.active_object
    o.name = name
    o.data.body = body
    o.data.size = size
    o.data.align_x = 'CENTER'
    o.data.align_y = 'CENTER'
    o.data.extrude = 0.003
    o.data.materials.append(m)
    bpy.ops.object.convert(target='MESH')
    return bpy.context.active_object


M = {
    'terrazzo': mat('Terrazzo', tex='terrazzo', rough=0.28, normal='n_terrazzo', normal_strength=0.6),
    'runner': mat('RunnerNavy', tex='plaster', tint=(0.07, 0.1, 0.22), rough=1.0, normal='n_wool', normal_strength=1.4),
    'runner_edge': mat('ClubSecondary', (0.85, 0.62, 0.12), rough=0.6, normal='n_wool', normal_strength=1.0),
    'brick': mat('Brick', tex='brick', rough=0.92, normal='n_brick', normal_strength=1.0),
    'dado': mat('ClubPrimary', tex='tng_boards', tint=(0.07, 0.1, 0.22), rough=0.45, normal='n_tng_boards', normal_strength=1.0),
    'oak': mat('DarkOak', tex='dark_oak', rough=0.42),
    'oak_worn': mat('DarkOakWorn', tex='dark_oak_worn', rough=0.45),
    'door': mat('DoorOak', tex='dark_oak', tint=(0.8, 0.6, 0.5), rough=0.4),
    'ceiling': mat('Ceiling', tex='plaster', rough=0.95, normal='n_plaster', normal_strength=0.4),
    'trim': mat('TrimCream', (0.83, 0.8, 0.72), rough=0.5),
    'brass': mat('Brass', (0.78, 0.6, 0.3), rough=0.28, metal=1.0),
    'steel': mat('SteelDark', (0.08, 0.08, 0.09), rough=0.35, metal=0.8),
    'chrome': mat('Chrome', (0.8, 0.8, 0.82), rough=0.15, metal=1.0),
    'glass': mat('Glass', (0.75, 0.82, 0.86), rough=0.04, alpha=0.18),
    'black': mat('BlackPlastic', (0.02, 0.02, 0.025), rough=0.4),
    'paper': mat('Paper', (0.9, 0.88, 0.82), rough=0.9),
    'cork': mat('Cork', tex='cork', rough=0.95),
    'gold': mat('Gold', (0.85, 0.66, 0.28), rough=0.22, metal=1.0),
    'photo': mat('OldPhoto', tex='team_photo', rough=0.6),
    'radiator': mat('RadiatorPaint', (0.82, 0.81, 0.77), rough=0.45),
    'leather': mat('LeatherBrown', tex='leather_brown', rough=0.4, normal='n_leather', normal_strength=0.9),
    'concrete': mat('Concrete', tex='concrete', rough=0.9, normal='n_concrete', normal_strength=1.0),
    'tunnel_paint': mat('TunnelNavy', tex='concrete', tint=(0.12, 0.16, 0.32), rough=0.7, normal='n_concrete', normal_strength=0.8),
    'rubber': mat('RubberMat', tex='rubber_mat', rough=0.85, normal='n_rubber_mat', normal_strength=1.0),
    'plant_pot': mat('PotCeramic', (0.75, 0.72, 0.66), rough=0.3),
    'leaf': mat('Leaf', (0.12, 0.3, 0.1), rough=0.6),
    'soil': mat('Soil', (0.12, 0.08, 0.05), rough=1.0),
    'red': mat('ExtinguisherRed', (0.6, 0.03, 0.02), rough=0.3),
    'monitor': mat('MonitorScreen', emit=(0.55, 0.65, 0.8), strength=1.5),
    'sign_plate': mat('SignPlate', (0.05, 0.055, 0.07), rough=0.35),
    'sign_text': mat('SignText', (0.92, 0.88, 0.76), rough=0.4, metal=0.4),
    'lamp_glow': mat('LampGlow', emit=(1.0, 0.75, 0.45), strength=5.0),
    'ceiling_glow': mat('CeilingLight', emit=(1.0, 0.9, 0.78), strength=6.0),
    'outside_dusk': mat('OutsideDusk', emit=(0.32, 0.38, 0.6), strength=1.6),
    'outside_day': mat('OutsideDay', emit=(0.85, 0.88, 0.85), strength=2.2),
    'pitch_glow': mat('PitchLight', emit=(0.9, 0.95, 0.88), strength=5.0),
    'poster': mat('PosterNavy', (0.04, 0.06, 0.16), rough=0.6),
    'coffee': mat('CoffeeMachine', (0.55, 0.55, 0.57), rough=0.25, metal=0.8),
    'mug': mat('Mug', (0.9, 0.9, 0.87), rough=0.25),
    'fridge': mat('Appliance', (0.88, 0.88, 0.86), rough=0.3),
    'formica': mat('Worktop', (0.32, 0.3, 0.28), rough=0.35),
    'shirt': mat('ClubPrimaryShirt', (0.07, 0.1, 0.22), rough=0.8, normal='n_cloth', normal_strength=1.2),
}
GRIME = decal_mat('Grime', 'grime_strip')
SCUFF = decal_mat('Scuffs', 'scuffs')
DRIP = decal_mat('Drips', 'drip_stains')

DOORS = [  # name, sign text, x, width, side ('P' pitch side z = ZP, 'C' car-park side z = ZC), kind
    ('office', 'MANAGER', -12.0, 1.0, 'P', 'door'),
    ('boardroom', 'BOARDROOM', -6.6, 1.0, 'P', 'door'),
    ('dressing', 'DRESSING ROOM', 1.5, 1.8, 'P', 'double'),
    ('tunnel', '', 10.5, 3.0, 'P', 'arch'),
    ('away', 'AWAY', 13.3, 1.0, 'P', 'door'),
    ('press', 'PRESS ROOM', -5.0, 1.2, 'C', 'door'),
]
DOOR_H, ARCH_H = 2.2, 2.6

# ------------------------------------------------------------------------------------------------ floor and ceiling
B('floor', XC, ZM, -0.05, L, WD, 0.1, M['terrazzo'])
B('runner', XC + 0.5, ZM, 0.006, L - 3.0, 1.5, 0.012, M['runner'])
for s in (-1, 1):
    B('runner_edge', XC + 0.5, ZM + s * 0.77, 0.008, L - 3.0, 0.05, 0.012, M['runner_edge'])
B('ceiling', XC, ZM, H + 0.05, L, WD, 0.1, M['ceiling'])
for nm, z in (('cornice_p', ZP - 0.04), ('cornice_c', ZC + 0.04)):
    B(nm, XC, z, H - 0.06, L, 0.08, 0.12, M['trim'], bevel=0.015)
# Flush round ceiling lights, every 4 m.
for i, x in enumerate(range(-15, 15, 4)):
    cyl(f'light_ceiling_{i}', P(x + 0.5, ZM, H - 0.012), 0.22, 0.025, M['ceiling_glow'], v=32)
    cyl(f'ceiling_rim_{i}', P(x + 0.5, ZM, H - 0.008), 0.25, 0.02, M['trim'], v=32)


# ------------------------------------------------------------------------------------------------ walls with openings
def wall(side):
    z = ZP if side == 'P' else ZC
    zo = z + (0.05 if side == 'P' else -0.05)  # wall centre, outside the room face
    face = -1 if side == 'P' else 1  # into the corridor (world z)
    holes = sorted((x, w, k) for (_, _, x, w, sd, k) in DOORS if sd == side)
    edges = [X0]
    for x, w, k in holes:
        edges += [x - w / 2 - 0.08, x + w / 2 + 0.08]
    edges.append(X1)
    for i in range(0, len(edges), 2):
        a, b = edges[i], edges[i + 1]
        if b - a < 0.02:
            continue
        cx = (a + b) / 2
        B(f'wall_{side}_upper', cx, zo, (DADO + H) / 2, b - a, 0.1, H - DADO, M['brick'])
        B(f'wall_{side}_dado', cx, zo, DADO / 2, b - a, 0.1, DADO, M['dado'])
        B(f'wall_{side}_rail', cx, z + face * 0.02, DADO, b - a, 0.04, 0.06, M['oak'], bevel=0.008)
        B(f'wall_{side}_skirting', cx, z + face * 0.012, 0.07, b - a, 0.024, 0.14, M['oak'])
        # Grime rising off the floor along the wall, and a little on the dado.
        plane(f'grime_{side}', P(cx, z + face * 0.03, 0.2), b - a, 0.4, GRIME, rot=(90, 0, 180 if side == 'P' else 0))
    for x, w, k in holes:
        top = ARCH_H if k == 'arch' else DOOR_H
        B(f'wall_{side}_lintel', x, zo, (top + 0.1 + H) / 2, w + 0.16, 0.1, H - top - 0.1, M['brick'])


wall('P')
wall('C')
# End walls (around the glass doors).
for x, nm in ((X0 - 0.05, 'west'), (X1 + 0.05, 'east')):
    gw = 2.2 if nm == 'west' else 1.2
    side_w = (WD - gw) / 2
    for s in (-1, 1):
        B(f'wall_{nm}_side', x, ZM + s * (gw / 2 + side_w / 2), H / 2, 0.1, side_w, H, M['brick'])
    B(f'wall_{nm}_head', x, ZM, (2.4 + H) / 2, 0.1, gw, H - 2.4, M['brick'])

# ------------------------------------------------------------------------------------------------ doors, signs, lamps
for name, sign, x, w, side, kind in DOORS:
    z = ZP if side == 'P' else ZC
    face = -1 if side == 'P' else 1
    facing_p = side == 'P'
    if kind == 'arch':
        # The tunnel: an open archway in bare concrete, the first metres of the tunnel, the pitch light at the end.
        for s in (-1, 1):
            B('tunnel_jamb', x + s * (w / 2 + 0.05), z, ARCH_H / 2, 0.14, 0.3, ARCH_H, M['concrete'], bevel=0.01)
        B('tunnel_head', x, z, ARCH_H + 0.08, w + 0.24, 0.3, 0.16, M['concrete'], bevel=0.01)
        depth = 6.0
        for s in (-1, 1):
            B('tunnel_wall', x + s * (w / 2 + 0.05), z + depth / 2, 1.3, 0.1, depth, 2.6, M['concrete'])
            B('tunnel_wall_paint', x + s * (w / 2 - 0.005), z + depth / 2, 0.75, 0.02, depth, 1.5, M['tunnel_paint'])
            B('tunnel_rail', x + s * (w / 2 - 0.06), z + depth / 2, 1.0, 0.04, depth, 0.04, M['chrome'])
        B('tunnel_floor', x, z + depth / 2, 0.01, w, depth, 0.02, M['rubber'])
        B('tunnel_ceiling', x, z + depth / 2, ARCH_H + 0.05, w + 0.2, depth, 0.1, M['concrete'])
        plane('tunnel_glow', P(x, z + depth, 1.3), w, 2.6, M['pitch_glow'], rot=(90, 0, 180))
        continue
    # Architrave
    for s in (-1, 1):
        B('architrave', x + s * (w / 2 + 0.05), z + face * 0.02, DOOR_H / 2, 0.1, 0.04, DOOR_H, M['trim'], bevel=0.006)
    B('architrave_top', x, z + face * 0.02, DOOR_H + 0.05, w + 0.2, 0.04, 0.1, M['trim'], bevel=0.006)
    leaves = 2 if kind == 'double' else 1
    lw = w / leaves
    leaf_mat = M['dado'] if name == 'dressing' else M['door']
    for k in range(leaves):
        lx = x - w / 2 + lw * (k + 0.5)
        parts = [B(f'door_{name}_{k}_leaf', lx, z - face * 0.01, DOOR_H / 2, lw - 0.02, 0.05, DOOR_H - 0.01, leaf_mat, bevel=0.004)]
        for zz, hh in ((1.55, 0.75), (0.62, 0.8)):
            parts.append(B(f'door_{name}_{k}_panel', lx, z + face * 0.018, zz, lw - 0.26, 0.012, hh, M['oak'], bevel=0.01))
        hx = lx + (lw / 2 - 0.1) * (1 if (leaves == 1 or k == 1) else -1) * (-1 if leaves == 2 and k == 0 else 1)
        parts.append(cyl(f'door_{name}_{k}_handle', P(hx, z + face * 0.06, 1.02), 0.014, 0.12, M['brass'], axis='Y'))
        if name == 'dressing':  # kick plate and a porthole on the dressing room doors
            parts.append(B(f'door_{name}_{k}_kick', lx, z + face * 0.02, 0.15, lw - 0.1, 0.008, 0.25, M['brass']))
    if sign:
        sw = max(0.9, 0.11 * len(sign) + 0.2)
        B(f'sign_{name}', x, z + face * 0.03, DOOR_H + 0.34, sw, 0.02, 0.22, M['sign_plate'], bevel=0.004)
        text(f'sign_text_{name}', sign, P(x, z + face * 0.045, DOOR_H + 0.34), 0.11, M['sign_text'], facing_p)
    # The brass hover lamp above the sign (lights on hover / pulses when something waits).
    B(f'lamp_bar_{name}', x, z + face * 0.06, DOOR_H + 0.62, 0.46, 0.08, 0.05, M['brass'], bevel=0.008)
    B(f'light_door_{name}', x, z + face * 0.1, DOOR_H + 0.6, 0.4, 0.02, 0.025, M['lamp_glow'])
    # Floor scuffs where people turn into the door.
    plane(f'scuff_{name}', P(x, z + face * 0.9, 0.013), w + 1.2, 1.4, SCUFF, rot=(0, 0, rnd.uniform(0, 90)))

# ------------------------------------------------------------------------------------------------ front doors (west)
fx = X0
for s in (-1, 1):
    B('front_door_glass', fx + 0.02, ZM + s * 0.55, 1.15, 0.02, 1.0, 2.3, M['glass'], uv=False)
    B('front_door_stile', fx + 0.04, ZM + s * 1.08, 1.15, 0.06, 0.06, 2.3, M['steel'])
    B('front_door_stile_mid', fx + 0.04, ZM + s * 0.04, 1.15, 0.06, 0.06, 2.3, M['steel'])
    B('front_push_bar', fx + 0.12, ZM + s * 0.55, 1.05, 0.04, 0.8, 0.04, M['chrome'])
B('front_head', fx + 0.04, ZM, 2.33, 0.08, 2.2, 0.08, M['steel'])
plane('outside_west', P(fx - 3.0, ZM, 1.5), 8.0, 4.0, M['outside_dusk'], rot=(90, 0, -90))
B('doormat', fx + 0.9, ZM, 0.008, 1.4, 2.0, 0.012, mat('Doormat', (0.08, 0.07, 0.06), rough=1.0, normal='n_wool', normal_strength=2.0))

# ------------------------------------------------------------------------------------------------ side door (east)
ex = X1
B('side_door_glass', ex - 0.02, ZM, 1.1, 0.02, 1.1, 2.2, M['glass'], uv=False)
for s in (-1, 1):
    B('side_door_frame', ex - 0.04, ZM + s * 0.58, 1.1, 0.06, 0.06, 2.2, M['steel'])
B('side_door_head', ex - 0.04, ZM, 2.22, 0.06, 1.22, 0.06, M['steel'])
B('side_push_bar', ex - 0.14, ZM, 1.0, 0.04, 0.95, 0.045, M['chrome'])
plane('outside_east', P(ex + 3.0, ZM, 1.5), 6.0, 4.0, M['outside_day'], rot=(90, 0, 90))
B('exit_sign', ex - 0.06, ZM, 2.55, 0.03, 0.4, 0.15, mat('ExitGreen', emit=(0.1, 0.8, 0.3), strength=3.0))

# ------------------------------------------------------------------------------------------------ pitch side: cabinet, poster, honours, noticeboard
# Trophy cabinet (nearly empty, as the office's).
TX = -15.9
B('trophy_cabinet', TX, ZP - 0.22, 1.0, 1.2, 0.4, 2.0, M['oak'], bevel=0.01)
B('trophy_glass', TX, ZP - 0.43, 1.12, 1.1, 0.02, 1.55, M['glass'], uv=False)
for y in (0.72, 1.2, 1.68):
    B('trophy_shelf', TX, ZP - 0.22, y, 1.1, 0.36, 0.02, M['glass'], uv=False)
lathe('live_trophy_cup', [(0, 0), (0.06, 0), (0.06, 0.02), (0.02, 0.04), (0.018, 0.12), (0.05, 0.16), (0.08, 0.26),
                          (0.075, 0.27), (0, 0.27)], P(TX - 0.25, ZP - 0.22, 0.73), M['gold'])
cyl('live_trophy_plate', P(TX + 0.25, ZP - 0.25, 1.38), 0.14, 0.015, M['gold'], axis='Y')
# Next home match poster.
B('poster_frame', -14.2, ZP - 0.025, 1.6, 0.72, 0.03, 1.0, M['steel'])
plane('screen_poster', P(-14.2, ZP - 0.045, 1.6), 0.64, 0.92, M['poster'], rot=(90, 0, 180))
B('poster_band', -14.2, ZP - 0.05, 1.32, 0.64, 0.004, 0.1, M['runner_edge'])
# Honours board: dark oak, a gilt title band, gold-painted lines (the game adds a line per trophy).
HX = -9.4
B('honours_board', HX, ZP - 0.03, 1.9, 1.5, 0.05, 1.4, M['oak'], bevel=0.015)
B('honours_title', HX, ZP - 0.058, 2.48, 1.2, 0.006, 0.12, M['gold'])
for r in range(10):
    B(f'live_honours_line_{r}', HX - 0.05, ZP - 0.058, 2.25 - r * 0.1, rnd.uniform(0.7, 1.05), 0.004, 0.03, M['gold'])
B('honours_light_bar', HX, ZP - 0.15, 2.7, 1.0, 0.05, 0.04, M['brass'])
# Noticeboard by the dressing room: this week's plan, Saturday's team sheet, the league table (game-drawn).
NX = 5.2
B('notice_frame', NX, ZP - 0.025, 1.55, 1.6, 0.04, 1.1, M['oak'], bevel=0.008)
B('notice_cork', NX, ZP - 0.045, 1.55, 1.5, 0.01, 1.0, M['cork'])
plane('screen_noticeboard', P(NX, ZP - 0.052, 1.55), 1.44, 0.94, mat('NoticeFallback', (0.88, 0.86, 0.8), rough=0.9),
      rot=(90, 0, 180))
for k in range(9):
    ball('pin', P(NX - 0.65 + (k % 3) * 0.6 + rnd.uniform(-0.1, 0.1), ZP - 0.06, 1.95 - (k // 3) * 0.42), (0.012, 0.012, 0.012),
         mat(f'Pin{k % 3}', [(0.8, 0.1, 0.1), (0.1, 0.3, 0.8), (0.9, 0.7, 0.1)][k % 3], rough=0.3), 8)
# Team photos (one per season) along the pitch side, between the boardroom and the dressing room.
for k, x in enumerate((-3.6, -2.6, -0.6)):
    B(f'photo_frame_p{k}', x, ZP - 0.025, 1.75, 0.8, 0.03, 0.56, M['black'])
    plane(f'live_photo_p{k}', P(x, ZP - 0.045, 1.75), 0.7, 0.46, M['photo'], rot=(90, 0, 180))

# ------------------------------------------------------------------------------------------------ car-park side
# Reception desk by the front doors.
RX = -14.3
B('reception_front', RX, ZC + 0.7, 0.55, 2.4, 0.06, 1.1, M['dado'])
B('reception_top', RX, ZC + 0.62, 1.12, 2.5, 0.32, 0.04, M['oak'], bevel=0.01)
B('reception_desk', RX, ZC + 0.4, 0.74, 2.4, 0.62, 0.04, M['oak'], bevel=0.008)
for s in (-1, 1):
    B('reception_end', RX + s * 1.2, ZC + 0.4, 0.55, 0.06, 0.7, 1.1, M['dado'])
B('monitor', RX + 0.5, ZC + 0.35, 1.0, 0.5, 0.03, 0.32, M['black'], bevel=0.005)
B('monitor_screen', RX + 0.5, ZC + 0.367, 1.0, 0.46, 0.004, 0.28, M['monitor'])
cyl('monitor_stand', P(RX + 0.5, ZC + 0.32, 0.8), 0.02, 0.12, M['black'])
lathe('desk_bell', [(0, 0), (0.05, 0), (0.05, 0.01), (0.04, 0.03), (0.015, 0.05), (0, 0.055)], P(RX - 0.3, ZC + 0.62, 1.14), M['chrome'])
for k in range(3):
    B('letter_tray', RX - 0.8, ZC + 0.35, 0.78 + k * 0.06, 0.34, 0.26, 0.01, M['black'])
    B('letters', RX - 0.8, ZC + 0.35, 0.795 + k * 0.06, 0.3, 0.22, 0.012, M['paper'])
cyl('reception_chair_base', P(RX, ZC + 0.1, 0.25), 0.03, 0.4, M['chrome'])
B('reception_chair_seat', RX, ZC + 0.1, 0.48, 0.48, 0.46, 0.08, M['leather'], bevel=0.02)
B('reception_chair_back', RX, ZC - 0.12, 0.8, 0.46, 0.08, 0.5, M['leather'], bevel=0.02)
K.ph_model('wall_clock', 'clock', P(RX, ZC + 0.03, 2.44), 180, orient='native')


def radiator(name, x, z, face):
    parts = []
    for k in range(14):
        parts.append(cyl(f'{name}_col{k}', P(x - 0.45 + k * 0.07, z + face * 0.08, 0.42), 0.028, 0.6, M['radiator'], v=10))
    for y in (0.14, 0.7):
        parts.append(cyl(f'{name}_pipe', P(x, z + face * 0.08, y), 0.018, 1.0, M['radiator'], axis='X'))
    return parts


radiator('radiator_c0', -11.0, ZC, 1)
radiator('radiator_c1', 1.0, ZC, 1)
# Waiting chairs outside the press room.
for k in range(3):
    K.ph_model('dining_chair_02', f'wait_chair_{k}', P(-3.5 + k * 0.62, ZC + 0.36, 0), 180)
# Team photos on the car-park side.
for k, x in enumerate((-8.6, -7.5, 2.4, 3.5)):
    B(f'photo_frame_c{k}', x, ZC + 0.025, 1.75, 0.8, 0.03, 0.56, M['black'])
    plane(f'live_photo_c{k}', P(x, ZC + 0.045, 1.75), 0.7, 0.46, M['photo'], rot=(90, 0, 0))
# The coffee nook: base units, worktop, a coffee machine, mugs, a small fridge, a cupboard over.
CX0 = 5.8
B('nook_base', CX0, ZC + 0.32, 0.43, 1.8, 0.6, 0.86, M['oak_worn'], bevel=0.006)
B('nook_top', CX0, ZC + 0.33, 0.885, 1.86, 0.64, 0.04, M['formica'], bevel=0.005)
for k in range(3):
    B('nook_door', CX0 - 0.6 + k * 0.6, ZC + 0.625, 0.44, 0.56, 0.012, 0.76, M['oak'], bevel=0.006)
B('nook_cupboard', CX0, ZC + 0.18, 1.85, 1.8, 0.35, 0.6, M['oak_worn'], bevel=0.006)
B('coffee_machine', CX0 - 0.45, ZC + 0.3, 1.1, 0.34, 0.38, 0.42, M['coffee'], bevel=0.02)
B('coffee_machine_front', CX0 - 0.45, ZC + 0.495, 1.15, 0.28, 0.01, 0.2, M['black'])
for k in range(5):
    lathe('mug', [(0, 0), (0.04, 0), (0.042, 0.095), (0.038, 0.095), (0.036, 0.008), (0, 0.008)],
          P(CX0 + 0.1 + k * 0.12, ZC + 0.4 + (k % 2) * 0.1, 0.905), M['mug'], steps=16)
B('fridge', CX0 + 1.25, ZC + 0.32, 0.45, 0.6, 0.6, 0.9, M['fridge'], bevel=0.02)
# A slatted bench.
BX = 8.8
K.ph_model('painted_wooden_bench', 'bench', P(BX, ZC + 0.32, 0), 180)
# An old kit on a dress-form stand.
KX = 11.2
cyl('kit_stand_base', P(KX, ZC + 0.5, 0.02), 0.22, 0.04, M['steel'])
cyl('kit_stand_pole', P(KX, ZC + 0.5, 0.55), 0.02, 1.05, M['brass'])
lathe('kit_form', [(0, 0), (0.17, 0.02), (0.2, 0.25), (0.21, 0.45), (0.19, 0.55), (0.08, 0.62), (0.05, 0.66), (0, 0.66)],
      P(KX, ZC + 0.5, 1.05), M['shirt'])
for s in (-1, 1):
    cyl('kit_sleeve', P(KX + s * 0.22, ZC + 0.5, 1.48), 0.06, 0.32, M['shirt'], axis='X')
B('kit_collar', KX, ZC + 0.62, 1.67, 0.12, 0.02, 0.04, M['paper'])


def plant(name, x, z):
    lathe(name + '_pot', [(0, 0), (0.16, 0), (0.2, 0.36), (0.21, 0.38), (0, 0.38)], P(x, z, 0), M['plant_pot'], steps=20)
    cyl(name + '_soil', P(x, z, 0.36), 0.19, 0.02, M['soil'])
    for k in range(14):
        a = k * 2.4
        r = 0.08 + (k % 4) * 0.05
        ball(name + '_leaf', P(x + math.cos(a) * r, z + math.sin(a) * r, 0.55 + (k % 5) * 0.18), (0.16, 0.06, 0.09), M['leaf'], 10)


# Poly Haven pot plants (the game cuts the leaves out and lets them stir); plant() stays as a fallback.
K.ph_model('potted_plant_02', 'plant_w', P(X0 + 0.5, ZC + 0.45, 0), 150, orient='native', max_tris=16000)
K.ph_model('potted_plant_02', 'plant_e', P(X1 - 0.5, ZC + 0.45, 0), 210, orient='native', max_tris=16000)
K.ph_model('fire_alarm', 'fire_alarm', P(X1 - 0.35, ZP - 0.02, 1.45), 0, orient='native')
# A wet-floor sign under the drip from the old stand's roof.
K.ph_model('WetFloorSign_01', 'wet_floor_sign', P(12.2, ZC + 0.7, 0), 160, orient='native')
cyl('extinguisher', P(X1 - 0.35, ZP - 0.2, 0.32), 0.08, 0.55, M['red'])
# A damp stain running down from the ceiling near the side door (the old stand).
plane('drip_stain', P(12.4, ZC + 0.055, 2.3), 0.9, 1.6, DRIP, rot=(90, 0, 0))

# ------------------------------------------------------------------------------------------------ export
K.merge_static()
K.export(OUT)

# ------------------------------------------------------------------------------------------------ previews (Friday evening)
if PREVIEW:
    K.preview_setup((0.02, 0.025, 0.04), 0.3)
    for i, x in enumerate(range(-15, 15, 4)):
        K.light(f'ceil{i}', 'AREA', P(x + 0.5, ZM, H - 0.06), 70, (1.0, 0.86, 0.68), size=0.5)
    for name, sign, x, w, side, kind in DOORS:
        if kind != 'arch':
            z = ZP if side == 'P' else ZC
            face = -1 if side == 'P' else 1
            K.light(f'door_{name}', 'POINT', P(x, z + face * 0.35, DOOR_H + 0.55), 8 if name != 'boardroom' else 25, (1.0, 0.72, 0.42))
    K.light('tunnel', 'AREA', P(10.5, ZP + 4.5, 1.6), 300, (0.9, 0.95, 1.0), size=2.5, rot=(math.radians(-90), 0, 0))
    K.light('front', 'AREA', P(X0 + 0.5, ZM, 1.6), 60, (0.5, 0.6, 1.0), size=2.0, rot=(0, math.radians(90), 0))
    pre = pathlib.Path(PREVIEW).resolve()
    K.shoot(f'{pre}_west.png', P(X0 + 1.2, ZM + 0.3, 1.65), P(X1, ZM - 0.2, 1.3), 18)
    K.shoot(f'{pre}_east.png', P(X1 - 1.0, ZM - 0.5, 1.65), P(X0, ZM + 0.3, 1.25), 18)
    K.shoot(f'{pre}_tunnel.png', P(8.0, ZC + 0.8, 1.6), P(10.5, ZP + 4.0, 1.3), 20)
