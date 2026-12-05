"""Builds the club grounds outside the main stand: the Exterior (title backdrop, the entrance) and the Training
Ground with the path between them (docs/design/exterior/, docs/design/training/ground/, site plan docs/design/site/)
-> public/assets/models/grounds/grounds.glb, used by both the exterior and the training rooms.

WORLD coordinates (placed at the origin, unturned), y up; Blender = (x, -z, y). The main stand building runs
x -20..18 with its car-park facade at z -3.3 (the corridor is inside it; the pitch is on the +z side). The rest of the
stadium rises behind it. The car park is x -20..28, z -6..-38. The corridor's side door (x 15) opens onto a path that
runs east, then south past the car park to the training ground's gate at (30, -40). Training pitches (90 x 60 m):
x 30..120, z -45..-105 and z -111..-171; the week board stands on the near touchline by the gate; the pavilion is in
the far corner.

Naming contract: screen_week_board (the live Training screen), live_* (cars, cones, mannequins, the statue's scarf),
light_lamp_* (car-park lamps), light_tgflood_* (training floodlights), WindowsLit material (the game sets its glow by
the time of day).

  blender -b --factory-startup -P tools/blender/build_grounds.py -- <out.glb> [preview_prefix]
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


def B(name, x, z, y, sx, sz, sy, m, rz=0.0, **kw):
    return box(name, P(x, z, y), (sx, sz, sy), m, rz=-rz, **kw)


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


def prism(name, prof, width, m, bevel=0.0, length=None):
    """A solid from a side profile [(along, up)] extruded `width` across (local X along, Y across, Z up), centred
    on `length` (default: the profile's own length) so parts drawn in one frame line up."""
    L = length if length is not None else max(u for u, _ in prof)
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    left = [bm.verts.new((u - L / 2, -width / 2, v)) for u, v in prof]
    right = [bm.verts.new((u - L / 2, width / 2, v)) for u, v in prof]
    bm.faces.new(left[::-1])
    bm.faces.new(right)
    n = len(prof)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((left[i], left[j], right[j], right[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    K.coll().objects.link(o)
    bpy.ops.object.select_all(action='DESELECT')
    return K._finish(o, m, True, bevel)


M = {
    'brick': mat('Brick', tex='brick', rough=0.92, normal='n_brick', normal_strength=1.0),
    'stone': mat('StoneTrim', tex='concrete', tint=(1.15, 1.1, 1.0), rough=0.85, normal='n_concrete', normal_strength=0.6),
    'concrete': mat('Concrete', tex='concrete', rough=0.9, normal='n_concrete', normal_strength=1.0),
    'cladding': mat('StandCladding', (0.34, 0.36, 0.4), rough=0.6, metal=0.4),
    'roof': mat('StandRoof', (0.28, 0.29, 0.31), rough=0.45, metal=0.5),
    'windows': mat('WindowsLit', (0.08, 0.09, 0.1), rough=0.1, emit=(1.0, 0.78, 0.5), strength=3.0),
    'glass_dark': mat('GlassDark', (0.05, 0.06, 0.07), rough=0.05, metal=0.3),
    'tarmac': mat('Tarmac', tex='tarmac', rough=0.85, normal='n_tarmac', normal_strength=1.0),
    'paving': mat('Paving', tex='paving', rough=0.85, normal='n_paving', normal_strength=1.0),
    'kerb': mat('Kerb', (0.55, 0.54, 0.5), rough=0.8),
    'paint_line': mat('RoadPaint', (0.85, 0.85, 0.8), rough=0.7),
    'grass': mat('Grass', tex='grass', rough=0.95, normal='n_grass', normal_strength=0.8),
    'grass_dark': mat('GrassStripe', tex='grass', tint=(0.82, 0.88, 0.8), rough=0.95, normal='n_grass', normal_strength=0.8),
    'rough_grass': mat('RoughGrass', tex='grass', tint=(0.75, 0.82, 0.62), rough=1.0, normal='n_grass', normal_strength=1.2),
    'line': mat('PitchLine', (0.9, 0.9, 0.88), rough=0.7),
    'primary': mat('ClubPrimary', (0.04, 0.07, 0.2), rough=0.6),
    'secondary': mat('ClubSecondary', (0.85, 0.6, 0.1), rough=0.45),
    'bronze': mat('Bronze', (0.36, 0.25, 0.14), rough=0.35, metal=1.0),
    'steel': mat('Steel', (0.5, 0.5, 0.52), rough=0.3, metal=0.9),
    'steel_dark': mat('SteelDark', (0.12, 0.12, 0.13), rough=0.4, metal=0.8),
    'pylon': mat('PylonSteel', (0.4, 0.41, 0.43), rough=0.4, metal=0.8),
    'flood': mat('FloodGlow', emit=(1.0, 0.98, 0.92), strength=20.0),
    'lamp': mat('LampGlow', emit=(1.0, 0.8, 0.55), strength=8.0),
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
    'seats': mat('ClubPrimarySeats', tex='stand_seats', tint=(0.25, 0.32, 0.6), rough=0.6),
    'shed': mat('ShedTimber', tex='planks', tint=(0.55, 0.6, 0.5), rough=0.8, normal='n_planks', normal_strength=1.0),
    'trunk': mat('Trunk', (0.22, 0.16, 0.11), rough=0.9),
    'foliage': mat('Foliage', (0.12, 0.22, 0.09), rough=0.9),
    'foliage2': mat('Foliage2', (0.18, 0.26, 0.1), rough=0.9),
    'crane': mat('CraneRed', (0.55, 0.12, 0.08), rough=0.6),
    'fence': mat('FenceGreen', (0.12, 0.2, 0.14), rough=0.5, metal=0.4),
    'tyre': mat('Tyre', (0.03, 0.03, 0.03), rough=0.9),
    'canopy': mat('CanopyGlass', (0.6, 0.7, 0.75), rough=0.05, alpha=0.35),
    'car_glass': mat('CarGlass', (0.03, 0.04, 0.05), rough=0.05, metal=0.6),
    'chrome': mat('Chrome', (0.75, 0.76, 0.78), rough=0.15, metal=1.0),
    'headlamp': mat('Headlamp', (0.9, 0.9, 0.85), rough=0.1, emit=(1.0, 0.97, 0.9), strength=0.3),
    'taillamp': mat('Taillamp', (0.5, 0.03, 0.02), rough=0.2, emit=(0.8, 0.02, 0.01), strength=0.2),
    'bark': mat('Bark', tex='concrete', tint=(0.42, 0.33, 0.25), rough=0.95, normal='n_concrete', normal_strength=2.0),
}


def leaf_mat():
    """Foliage cards: the leaf spray (tools/blender/make_leaves.py) with its alpha (the game clips it: groundsModel)."""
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
CAR_COLS = [mat(f'Car{i}', c, rough=0.25, metal=0.6) for i, c in enumerate(
    [(0.6, 0.6, 0.62), (0.05, 0.05, 0.06), (0.55, 0.06, 0.05), (0.08, 0.15, 0.4), (0.85, 0.85, 0.83), (0.2, 0.3, 0.22)])]

# ------------------------------------------------------------------------------------------------ the main stand front
FZ = -3.3          # facade plane
SX0, SX1 = -20.0, 18.0
SH = 12.0          # three storeys
B('stand_facade', (SX0 + SX1) / 2, FZ + 0.25, SH / 2, SX1 - SX0, 0.5, SH, M['brick'])
B('stand_plinth', (SX0 + SX1) / 2, FZ - 0.05, 0.4, SX1 - SX0 + 0.2, 0.15, 0.8, M['stone'])
for y in (4.0, 8.0):
    B('string_course', (SX0 + SX1) / 2, FZ - 0.06, y, SX1 - SX0, 0.14, 0.18, M['stone'])
B('parapet', (SX0 + SX1) / 2, FZ - 0.04, SH + 0.2, SX1 - SX0 + 0.3, 0.6, 0.4, M['stone'])
# Rows of tall windows (lit at night), skipping the entrance bay.
EX = -1.0          # the entrance and the gable over it
for floor_y in (5.9, 9.9):
    for k in range(17):
        x = SX0 + 1.6 + k * 2.2
        if abs(x - EX) < 3.2:
            continue
        B('window', x, FZ - 0.02, floor_y, 1.2, 0.06, 2.4, M['windows'])
        B('window_sill', x, FZ - 0.1, floor_y - 1.25, 1.4, 0.2, 0.1, M['stone'])
        B('window_head', x, FZ - 0.08, floor_y + 1.27, 1.4, 0.15, 0.14, M['stone'])
# The gable over the entrance with the club crest (a round emblem in club colours), the arched window, the canopy.
gw = 7.0
for s in (-1, 1):
    B('gable_slope', EX + s * gw / 4, FZ - 0.05, SH + 1.6, gw / 1.85, 0.7, 0.4, M['stone'], rz=0, ry=s * 22)
B('gable_fill', EX, FZ + 0.2, SH + 1.0, gw - 1.5, 0.4, 2.2, M['brick'])
cyl('crest_disc', P(EX, FZ - 0.3, SH + 1.25), 0.95, 0.12, M['primary'], axis='Y', v=48)
cyl('crest_ring', P(EX, FZ - 0.33, SH + 1.25), 1.05, 0.08, M['secondary'], axis='Y', v=48)
cyl('crest_inner', P(EX, FZ - 0.37, SH + 1.25), 0.55, 0.04, M['secondary'], axis='Y', v=32)
B('arched_window', EX, FZ - 0.02, 7.6, 3.2, 0.06, 4.2, M['windows'])
cyl('arch_top', P(EX, FZ - 0.03, 9.7), 1.6, 0.05, M['windows'], axis='Y', v=32)
for k in range(4):
    B('arch_mullion', EX - 1.2 + k * 0.8, FZ - 0.06, 7.6, 0.08, 0.06, 4.2, M['steel_dark'])
B('entrance_glass', EX, FZ - 0.02, 1.6, 4.0, 0.06, 3.2, M['windows'])
for k in range(5):
    B('entrance_mullion', EX - 2.0 + k * 1.0, FZ - 0.07, 1.6, 0.08, 0.08, 3.2, M['steel_dark'])
B('canopy', EX, FZ - 1.6, 3.6, 6.0, 3.2, 0.12, M['steel_dark'])
B('canopy_glass', EX, FZ - 1.6, 3.67, 5.8, 3.0, 0.02, M['canopy'], uv=False)
for s in (-1, 1):
    cyl('canopy_post', P(EX + s * 2.8, FZ - 3.0, 1.8), 0.08, 3.6, M['steel_dark'])
B('entrance_steps', EX, FZ - 0.9, 0.08, 6.0, 1.8, 0.16, M['stone'])
# Turnstiles under a club-colour band (west of the entrance), ticket office and club shop (east).
B('turnstile_band', -12.0, FZ - 0.25, 3.2, 10.0, 0.25, 0.6, M['primary'])
B('turnstile_band_trim', -12.0, FZ - 0.38, 3.2, 10.0, 0.02, 0.1, M['secondary'])
for k in range(6):
    x = -16.0 + k * 1.6
    B('turnstile_booth', x, FZ - 0.35, 1.3, 1.2, 0.7, 2.6, M['steel_dark'])
    B('turnstile_grille', x, FZ - 0.72, 1.3, 0.9, 0.04, 2.2, M['glass_dark'])
    for b in range(6):
        B('grille_bar', x - 0.4 + b * 0.16, FZ - 0.75, 1.3, 0.03, 0.03, 2.2, M['steel'])
B('ticket_window', 5.0, FZ - 0.03, 1.5, 2.0, 0.06, 1.2, M['windows'])
B('ticket_sill', 5.0, FZ - 0.2, 0.9, 2.2, 0.35, 0.08, M['stone'])
B('shop_window', 10.5, FZ - 0.03, 1.8, 5.0, 0.06, 2.6, M['windows'])
B('shop_fascia', 10.5, FZ - 0.25, 3.4, 5.4, 0.25, 0.6, M['primary'])
# The bronze statue of the club legend near the entrance (a stand-in; Meshy queue).
STX, STZ = -6.5, FZ - 4.0
B('statue_plinth', STX, STZ, 0.9, 1.4, 1.4, 1.8, M['stone'], bevel=0.04)
B('statue_plinth_cap', STX, STZ, 1.85, 1.55, 1.55, 0.12, M['stone'], bevel=0.02)
parts = []
parts.append(cyl('statue_leg_l', P(STX - 0.15, STZ, 2.45), 0.11, 1.0, M['bronze']))
lg = cyl('statue_leg_r', P(STX + 0.22, STZ - 0.2, 2.4), 0.11, 1.0, M['bronze'])
lg.rotation_euler = (math.radians(25), 0, 0)
parts.append(cyl('statue_torso', P(STX, STZ, 3.3), 0.26, 0.9, M['bronze']))
parts.append(ball('statue_head', P(STX, STZ, 3.95), (0.15, 0.15, 0.18), M['bronze'], 16))
arm = cyl('statue_arm', P(STX + 0.4, STZ, 3.55), 0.07, 0.75, M['bronze'])
arm.rotation_euler = (0, math.radians(-60), 0)
ball('statue_ball', P(STX + 0.35, STZ - 0.45, 2.05), (0.11, 0.11, 0.11), M['bronze'], 16)
B('live_statue_scarf', STX, STZ - 0.1, 3.72, 0.4, 0.3, 0.1, M['secondary'])

# The rest of the stadium behind: the other stands' backs and roofs, floodlight pylons over the roofline.
B('stand_mass_e', 50, 30, 11, 60, 50, 22, M['cladding'])
B('stand_mass_roof_e', 50, 30, 22.5, 62, 52, 1.0, M['roof'])
B('stand_mass_far', 10, 110, 13, 120, 30, 26, M['cladding'])
B('stand_mass_w', -45, 50, 10, 30, 90, 20, M['cladding'])
B('mainstand_upper', 0, 8, 15, 80, 20, 6, M['cladding'])
B('mainstand_roof', 0, 10, 18.3, 84, 24, 0.6, M['roof'])
for i, (x, z) in enumerate(((-52, 15), (73, 15), (-52, 111), (73, 111))):
    cyl('pylon', P(x, z, 22), 0.8, 44, M['pylon'], v=12)
    B(f'flood_head_{i}', x, z, 45, 7.5, 1.2, 3.6, M['flood'])

# ------------------------------------------------------------------------------------------------ the car park
CP = (-20, 28, -6, -38)
B('carpark', (CP[0] + CP[1]) / 2, (CP[2] + CP[3]) / 2, -0.04, CP[1] - CP[0], CP[2] - CP[3], 0.08, M['tarmac'])
B('pavement_front', (SX0 + SX1) / 2, FZ - 1.4, 0.06, SX1 - SX0 + 6, 2.6, 0.12, M['paving'])
B('kerb_front', (SX0 + SX1) / 2, FZ - 2.75, 0.07, SX1 - SX0 + 6, 0.15, 0.14, M['kerb'])
bay_w, bay_d = 2.5, 5.0
cars = 0


def car(n, cx, cz, col, nose_out, kind):
    """A parked car: a hatchback, saloon or estate side profile with a bevelled body, a glasshouse proud of it,
    wheels with hubs, lamps. Length along z; nose_out puts the bonnet toward the car park's aisle (-z)."""
    if kind < 0.45:  # hatchback
        prof = [(0, 0.34), (0, 0.66), (0.1, 0.76), (0.85, 0.86), (1.35, 0.9), (2.0, 1.42), (3.35, 1.44), (3.82, 1.2),
                (3.95, 0.9), (3.95, 0.34)]
        glass = [(1.4, 0.91), (2.02, 1.38), (3.32, 1.4), (3.76, 1.17), (3.8, 0.95)]
    elif kind < 0.8:  # saloon
        prof = [(0, 0.34), (0, 0.64), (0.1, 0.74), (1.05, 0.84), (1.6, 0.9), (2.25, 1.4), (3.4, 1.42), (3.95, 0.98),
                (4.45, 0.92), (4.5, 0.62), (4.5, 0.34)]
        glass = [(1.65, 0.91), (2.27, 1.36), (3.38, 1.38), (3.9, 0.97)]
    else:  # estate
        prof = [(0, 0.34), (0, 0.66), (0.1, 0.76), (1.0, 0.86), (1.55, 0.9), (2.2, 1.44), (4.3, 1.44), (4.45, 1.2),
                (4.5, 0.9), (4.5, 0.34)]
        glass = [(1.6, 0.91), (2.22, 1.4), (4.25, 1.4), (4.38, 1.18), (4.4, 0.95)]
    L = max(u for u, _ in prof)
    W = 1.78
    # Local +X turned by rz: +90 points the bonnet (profile start) at world +z, -90 at -z.
    rz = -90 if nose_out else 90
    body = prism('car_body', prof, W, col, bevel=0.05)
    # The glasshouse, a touch bigger than the body's cabin so it shows on every face; just proud of the sides.
    gc = sum(u for u, _ in glass) / len(glass), sum(v for _, v in glass) / len(glass)
    gl = prism('car_glass', [(gc[0] + (u - gc[0]) * 1.01, gc[1] + (v - gc[1]) * 1.04) for u, v in glass], W + 0.012,
               M['car_glass'], length=L)
    for o in (body, gl):
        o.rotation_euler = (0, 0, math.radians(rz))
        o.location = (cx, -cz, 0)
    front = -1 if nose_out else 1  # the bonnet's end in world z
    for dz in (-1, 1):
        for dx in (-0.8, 0.8):
            wz = cz + dz * (L / 2 - 0.85)
            cyl('car_tyre', P(cx + dx, wz, 0.33), 0.33, 0.21, M['tyre'], axis='X', v=20)
            cyl('car_hub', P(cx + dx / 0.8 * 0.912, wz, 0.33), 0.2, 0.02, M['chrome'], axis='X', v=16)
    for dx in (-0.6, 0.6):
        B('car_headlamp', cx + dx, cz + front * (L / 2 + 0.005), 0.68, 0.34, 0.03, 0.1, M['headlamp'])
        B('car_taillamp', cx + dx, cz - front * (L / 2 + 0.005), 0.8, 0.3, 0.03, 0.12, M['taillamp'])
    B('car_plate', cx, cz + front * (L / 2 + 0.01), 0.5, 0.5, 0.02, 0.11, M['board'])

# The players' cars (Sketchfab, CC-BY, Daniel Zhabotinsky; the user picked "anyone that looks exotic"), in the
# first two rows nearest the entrance, noses to the aisle like the rest. Our own plain cars fill other bays.
EXOTIC_BAYS = {(0, 5): 'saba_v12', (0, 6): 'cheetah', (0, 8): 'jdm_sport', (0, 9): 'thunderbolt',
               (1, 6): 'asti_stradale', (1, 7): 'roadster'}
for row, z in enumerate((-9.0, -18.0, -24.0, -33.0)):
    for k in range(16):
        x = CP[0] + 2.5 + k * bay_w
        B('bay_line', x - bay_w / 2, z, 0.002, 0.1, bay_d, 0.004, M['paint_line'])
        if (row, k) in EXOTIC_BAYS:
            # Row 0's aisle is to -z (Blender +y: face 0), row 1's to +z (face 180).
            K.sf_model(EXOTIC_BAYS[(row, k)], f'static_car_{EXOTIC_BAYS[(row, k)]}', P(x, z, 0),
                       0 if row == 0 else 180)
            continue
        if row == 1 and k == 4:
            # Someone's pride and joy under a dust sheet (Poly Haven covered_car, CC0), nose to the aisle.
            K.ph_model('covered_car', 'covered_car', P(x, z, 0), 0, orient='native')
            continue
        if rnd.random() < (0.55 if row < 2 else 0.3):
            car(cars, x, z + rnd.uniform(-0.2, 0.2), rnd.choice(CAR_COLS), nose_out=(row % 2 == 0) != (rnd.random() < 0.2),
                kind=rnd.random())
            cars += 1
for i, (x, z) in enumerate(((-12, -13.5), (4, -13.5), (20, -13.5), (-12, -28.5), (4, -28.5), (20, -28.5))):
    cyl('lamp_post', P(x, z, 3.5), 0.08, 7.0, M['steel_dark'], v=10)
    B('lamp_arm', x + 0.5, z, 7.0, 1.0, 0.12, 0.08, M['steel_dark'])
    B(f'light_lamp_{i}', x + 0.9, z, 6.92, 0.5, 0.25, 0.08, M['lamp'])

# Street furniture (Poly Haven, CC0): a big bin and a utility box against the stand by the side wall, a hydrant at
# the pavement's west end, a camera over the entrance, an air-con unit on the side wall, barriers at the far edge.
K.ph_model('metal_trash_can', 'bin_big', P(14.8, FZ - 0.35, 0.12), 0, orient='native')
K.ph_model('utility_box_01', 'utility_box', P(16.9, FZ - 0.3, 0.12), 0, orient='native')
K.ph_model('fire_hydrant', 'hydrant', P(SX0 - 1.5, FZ - 2.2, 0.12), 30, orient='native', max_tris=8000)
K.ph_model('security_camera_01', 'security_camera', P(EX + 3.5, FZ - 0.32, 4.3), 0, orient='native')
K.ph_model('exterior_aircon_unit', 'aircon', P(18.5, 1.0, 0), 90, orient='native')
# Two shrubs either side of the main entrance, against the plinth.
for s_, slug in ((-1, 'shrub_03'), (1, 'shrub_04')):
    K.ph_model(slug, f'shrub_entrance_{slug[-1]}', P(EX + s_ * 3.6, FZ - 0.6, 0.12), 0, orient='native', max_tris=8000)
for k in range(4):
    K.ph_model('concrete_road_barrier', 'road_barrier', P(-9.0 + k * 1.6, CP[3] - 0.5, 0), 0, orient='native',
               max_tris=6000)

# ------------------------------------------------------------------------------------------------ the path to the training ground
B('path_east', 22.5, -0.75, 0.04, 15.0, 2.6, 0.08, M['paving'])
# Down to the gate in the training ground's fence (z -42), then a paved walk inside along the near touchline to
# the covered stand, past the week board and the one-to-one bench (the grass blades keep off it: grassField.ts).
B('path_south', 30.0, -21.0, 0.04, 2.6, 42.0, 0.08, M['paving'])
B('path_touchline', 46.4, -43.05, 0.04, 35.2, 2.1, 0.08, M['paving'])
B('stand_side_wall', 18.15, -0.75, 6, 0.3, 5.2, 12, M['brick'])
# The kit van's delivery: a box truck pulled up by the side door, along the path's south edge, nose to the east.
K.sf_model('lct_truck', 'static_truck_kit', P(23.5, -3.6, 0), 90)
B('side_door_frame', 18.0, -0.75, 1.1, 0.12, 1.3, 2.3, M['steel_dark'])
B('side_door', 17.98, -0.75, 1.1, 0.06, 1.1, 2.2, M['windows'])

# ------------------------------------------------------------------------------------------------ fence and gate round the training ground
TG = (24, 132, -42, -180)  # x0, x1, z0 (near), z1 (far)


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


# The near side in three runs: open at the gate (x 28.5..31.5), and round the covered stand, whose back wall is the
# fence there (x 64.5..85.5). One run with a gap left its rails straight across the gate.
for a, b in ((TG[0], 28.5), (31.5, 64.5), (85.5, TG[1])):
    fence_run(a, TG[2], b, TG[2])
fence_run(TG[0], TG[2], TG[0], TG[3])
fence_run(TG[1], TG[2], TG[1], TG[3])
fence_run(TG[0], TG[3], TG[1], TG[3])
for s in (-1, 1):
    cyl('gate_post', P(30 + s * 1.5, TG[2], 1.1), 0.08, 2.2, M['fence'], v=10)
# The gate swung right back against the fence inside (hinged on the east post), off the path.
B('gate_leaf', 32.85, TG[2] - 0.12, 0.9, 2.6, 0.05, 1.5, M['fence'], rz=0)
B('ground_rough', (TG[0] + TG[1]) / 2, (TG[2] + TG[3]) / 2, -0.05, TG[1] - TG[0], TG[2] - TG[3], 0.08, M['rough_grass'])


# ------------------------------------------------------------------------------------------------ the two training pitches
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
        # A portable goal with its net.
        for e in (-1, 1):
            cyl(f'{name}_goal_post', P(gx - s * 0.05, z0 - width / 2 + e * 3.66, 1.22), 0.05, 2.44, M['white'], v=10)
            B(f'{name}_goal_frame', gx - s * 1.0, z0 - width / 2 + e * 3.66, 0.05, 2.0, 0.05, 0.05, M['white'], rz=0)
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
# Small floodlight poles at the pitches' corners.
for i, (x, z) in enumerate(((28, -44), (122, -44), (28, -106), (122, -106), (28, -110), (122, -110), (28, -172), (122, -172))):
    cyl('tg_pole', P(x, z, 7), 0.15, 14, M['pylon'], v=10)
    B(f'light_tgflood_{i}', x, z, 14.2, 1.6, 0.5, 0.8, M['flood'])

# The drill on the near pitch: a passing square of cones, a mannequin wall, poles, ball bags, bibs, water.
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
    K.ph_model('plastic_crate_01', f'water_crate_{k}', P(x, -46.5, 0), 0, orient='native', height=0.3)

# The week board on wheels at the near touchline by the gate: the live Training screen lies on it.
WBX, WBZ = 34.0, -43.6
B('week_board_frame', WBX, WBZ, 1.55, 2.12, 0.05, 1.37, M['alu'], bevel=0.01)
plane('screen_week_board', P(WBX, WBZ - 0.03, 1.55), 2.0, 1.25, M['board'], rot=(90, 0, 0))
B('week_board_tray', WBX, WBZ - 0.08, 0.84, 2.0, 0.08, 0.03, M['alu'])
for s in (-1, 1):
    cyl('week_board_leg', P(WBX + s * 1.0, WBZ, 0.45), 0.02, 0.9, M['alu'], v=10)
    B('week_board_foot', WBX + s * 1.0, WBZ, 0.04, 0.06, 0.6, 0.04, M['alu'])
    for e in (-1, 1):
        ball('castor', P(WBX + s * 1.0, WBZ + e * 0.28, 0.03), (0.03, 0.03, 0.03), M['black'], 8)
# The one-to-one bench beside it.
K.ph_model('painted_wooden_bench', 'o2o_bench', P(WBX + 4, WBZ + 0.55, 0), 0)

# A small covered stand along the near pitch: three rows of seats under a roof.
CSX = 75
quad('live_stand_training', [(CSX - 10, -43.5, 0.3), (CSX + 10, -43.5, 0.3), (CSX + 10, -41.0, 1.6), (CSX - 10, -41.0, 1.6)],
     M['seats'], uv_scale=1 / 8)
B('cstand_back', CSX, -40.8, 1.6, 20, 0.2, 3.2, M['cladding'])
B('cstand_roof', CSX, -42.0, 3.3, 21, 3.4, 0.12, M['roof'], rx=-6)
for k in range(5):
    cyl('cstand_post', P(CSX - 10 + k * 5, -43.4, 1.65), 0.06, 3.3, M['steel_dark'])

# The pavilion in the far corner: single-storey brick, a veranda facing the pitches.
PVX, PVZ = 126, -176
B('pavilion', PVX, PVZ, 1.6, 10, 6, 3.2, M['brick'])
B('pavilion_roof', PVX, PVZ + 0.8, 3.45, 11, 8, 0.3, M['roof'], rx=4)
for k in range(4):
    B('pavilion_window', PVX - 3.5 + k * 2.3, PVZ + 3.02, 1.7, 1.2, 0.06, 1.0, M['windows'])
B('pavilion_door', PVX + 4.2, PVZ + 3.02, 1.05, 0.95, 0.06, 2.1, M['primary'])
for k in range(5):
    cyl('veranda_post', P(PVX - 5 + k * 2.5, PVZ + 4.6, 1.5), 0.07, 3.0, M['oak'])
for k, x in enumerate((PVX - 2.5, PVX + 2.5)):
    K.ph_model('wooden_picnic_table', f'picnic_table_{k}', P(x, PVZ + 7.5, 0), 90 * k, orient='native')
# The groundsman's shed and his mower.
B('shed', 128, -46, 1.2, 4, 3, 2.4, M['shed'])
B('shed_roof', 128, -46, 2.55, 4.4, 3.4, 0.15, M['roof'], rx=-5)
B('mower', 125.5, -48.5, 0.45, 1.2, 1.8, 0.8, mat('MowerGreen', (0.15, 0.4, 0.12), rough=0.4), bevel=0.06)

def tree(x, z, h):
    """A broadleaf: a tapering trunk, a few limbs, and a crown of crossed leaf cards (alpha leaf sprays) filling an
    ellipsoid, so the light comes through and the edge reads as leaves, not a ball."""
    cyl('trunk', P(x, z, h * 0.28), 0.2, h * 0.56, M['bark'], v=10, r2=0.12)
    crown_y = h * 0.62
    rx, ry = h * 0.32, h * 0.27
    for k in range(4):
        a = k / 4 * 2 * math.pi + rnd.uniform(-0.4, 0.4)
        limb = cyl('limb', P(x + math.cos(a) * rx * 0.3, z + math.sin(a) * rx * 0.3, h * 0.52), 0.07, rx * 0.8, M['bark'],
                   v=6, r2=0.03)
        limb.rotation_euler = (math.radians(50) * math.sin(a), math.radians(50) * math.cos(a), 0)
    for k in range(int(26 + h * 2)):
        # A point in the crown, denser toward the outside (where the leaves are).
        u, v = rnd.uniform(0, 2 * math.pi), rnd.uniform(-1, 1)
        r = rnd.uniform(0.55, 1.0)
        px = x + math.cos(u) * math.sqrt(1 - v * v) * rx * r
        pz = z + math.sin(u) * math.sqrt(1 - v * v) * rx * r
        py = crown_y + v * ry * r
        size = rnd.uniform(1.6, 2.4) * h / 9
        LEAF_CARDS.append((P(px, pz, py), size, (rnd.uniform(0, math.pi), rnd.uniform(-0.7, 0.7), rnd.uniform(0, 2 * math.pi))))


LEAF_CARDS = []


def leaf_cards_mesh():
    """Every tree's leaf cards as one mesh, built in one pass (one operator per card is far too slow)."""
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


# Trees along the boundary, harbour cranes far off.
for k in range(34):
    side = k % 3
    if side == 0:
        x, z = rnd.uniform(24, 132), TG[3] - rnd.uniform(3, 8)
    elif side == 1:
        x, z = TG[1] + rnd.uniform(3, 9), rnd.uniform(-48, -178)
    else:
        x, z = TG[0] - rnd.uniform(3, 8), rnd.uniform(-60, -178)
    tree(x, z, rnd.uniform(6, 11))
for k in range(4):
    x, z = 60 + k * 35, -260 - (k % 2) * 30
    B('crane_tower', x, z, 18, 2.5, 2.5, 36, M['crane'])
    B('crane_jib', x + 12, z, 36, 34, 1.5, 1.5, M['crane'])
    B('crane_counter', x - 6, z, 35, 8, 2.5, 3, M['crane'])

leaf_cards_mesh()
K.merge_static()
K.export(OUT)

if PREVIEW:
    K.preview_setup((0.06, 0.08, 0.14), 0.9)
    sun = K.light('dusk', 'SUN', P(0, 0, 50), 1.2, (1.0, 0.75, 0.55))
    sun.rotation_euler = (math.radians(70), 0, math.radians(200))
    for i, (x, z) in enumerate(((-12, -13.5), (4, -13.5), (20, -13.5), (-12, -28.5), (4, -28.5), (20, -28.5))):
        K.light(f'lamp{i}', 'POINT', P(x + 0.9, z, 6.6), 900, (1.0, 0.8, 0.55))
    bpy.context.scene.camera.data.clip_end = 900
    pre = pathlib.Path(PREVIEW).resolve()
    K.shoot(f'{pre}_title.png', P(-3.0, -30, 2.0), P(-1.0, FZ, 7.0), 24)
    K.shoot(f'{pre}_training.png', P(33.0, -41.0, 1.7), P(60, -75, 0.5), 22)
