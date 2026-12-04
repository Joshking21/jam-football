"""Builds the players' tunnel and the pitch at its mouth (docs/design/tunnel/README.md, final.jpg)
-> public/assets/models/tunnel/tunnel.glb, and renders previews.

Built in WORLD coordinates (placed at the origin, unturned). The tunnel leaves the corridor's arch at x 9..12, z 1.5
and runs +z, sloping 0.6 m down to pitch level, to the mouth at z 26. The touchline is at z 29; the pitch is
105 x 68 m, centred on x 10.5 (x -42..63, z 29..97). Stands on four sides (the near one is the main stand the
corridor is in), floodlight pylons at the corners. Blender = (x, -z, y).

The stands, pitch, goals and floodlights are the match stadium's, added by the game (tunnelModel.ts); the main stand
leaves a notch for this model's brick face round the mouth (x TX +- 14.5, 5 m high).
Naming contract: light_cage_* (tunnel lights), live_plate (the touch plate; the game draws the founding year).

  blender -b --factory-startup -P tools/blender/build_tunnel.py -- <out.glb> [preview_prefix]
"""
import math
import pathlib
import random
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import bmesh  # noqa: E402
import bpy  # noqa: E402
import room_kit as K  # noqa: E402
from room_kit import ball, box, cyl, mat, plane  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = pathlib.Path(argv[0]).resolve()
PREVIEW = argv[1] if len(argv) > 1 else None
HERE = pathlib.Path(__file__).resolve().parent
K.start([HERE / 'room_tex', HERE / 'office_tex'])
rnd = random.Random(63)

TX, TW = 10.5, 3.0            # tunnel centre x, width
TZ0, TZ1 = 1.5, 26.0          # tunnel start (corridor arch) and mouth
DROP = 0.6                    # the tunnel slopes down to pitch level (the coach follows the floor: roomCollision.ts)
TH = 2.6
PITCH_Y = -DROP
TOUCH = 29.0                  # near touchline z
PL, PW = 105.0, 68.0
PCX, PCZ = TX, TOUCH + PW / 2


def P(x, z, y):
    return (x, -z, y)


def B(name, x, z, y, sx, sz, sy, m, rz=0.0, **kw):
    return box(name, P(x, z, y), (sx, sz, sy), m, rz=-rz, **kw)


def slope_y(z):
    t = min(max((z - TZ0) / (TZ1 - TZ0), 0), 1)
    return -DROP * t


def scale_uv(o, s):
    me = o.data
    for loop in me.uv_layers.active.data:
        loop.uv = (loop.uv[0] * s, loop.uv[1] * s)


def quad(name, pts, m, uv_scale=1.0):
    """A flat quad from four world points (x, z, y)."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    vs = [bm.verts.new(P(*p)) for p in pts]
    bm.faces.new(vs)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    K.coll().objects.link(o)
    K._finish(o, m, uv=True)
    if uv_scale != 1.0:
        scale_uv(o, uv_scale)
    return o


M = {
    'concrete': mat('Concrete', tex='concrete', rough=0.9, normal='n_concrete', normal_strength=1.0),
    'paint': mat('ClubPrimary', tex='concrete', tint=(0.12, 0.16, 0.34), rough=0.65, normal='n_concrete', normal_strength=0.7),
    'gold': mat('ClubSecondary', (0.85, 0.6, 0.1), rough=0.45),
    'rubber': mat('RubberMat', tex='rubber_mat', rough=0.85, normal='n_rubber_mat', normal_strength=1.2),
    'rail': mat('RailSteel', (0.62, 0.63, 0.65), rough=0.25, metal=1.0),
    'cage': mat('Cage', (0.08, 0.08, 0.09), rough=0.4, metal=0.8),
    'cage_glow': mat('CageGlow', emit=(1.0, 0.92, 0.78), strength=8.0),
    'brass': mat('BrassWorn', (0.8, 0.62, 0.32), rough=0.18, metal=1.0),
    'concertina': mat('Concertina', (0.88, 0.88, 0.86), rough=0.5, normal='n_cloth', normal_strength=2.0),
    'grass': mat('Grass', tex='grass', rough=0.95, normal='n_grass', normal_strength=0.8),
    'grass_dark': mat('GrassStripe', tex='grass', tint=(0.82, 0.88, 0.8), rough=0.95, normal='n_grass', normal_strength=0.8),
    'line': mat('PitchLine', (0.9, 0.9, 0.88), rough=0.7),
    'surround': mat('Surround', tex='tarmac', tint=(0.35, 0.5, 0.35), rough=0.95),
    'seats': mat('ClubPrimarySeats', tex='stand_seats', tint=(0.25, 0.32, 0.6), rough=0.6, normal='n_stand_seats', normal_strength=0.6),
    'stand_back': mat('StandBack', tex='concrete', tint=(0.7, 0.7, 0.72), rough=0.9),
    'roof': mat('StandRoof', (0.32, 0.33, 0.35), rough=0.45, metal=0.5),
    'roof_under': mat('RoofUnder', (0.18, 0.18, 0.2), rough=0.6),
    'pylon': mat('PylonSteel', (0.4, 0.41, 0.43), rough=0.4, metal=0.8),
    'flood_glow': mat('FloodGlow', emit=(1.0, 0.98, 0.92), strength=30.0),
    'dugout_glass': mat('DugoutGlass', (0.75, 0.82, 0.86), rough=0.05, alpha=0.25),
    'dugout_seat': mat('DugoutSeat', (0.08, 0.1, 0.22), rough=0.5),
    'brick': mat('Brick', tex='brick', rough=0.92, normal='n_brick', normal_strength=1.0),
    'ad_board': mat('AdBoard', (0.05, 0.07, 0.15), rough=0.4, emit=(0.08, 0.12, 0.3), strength=1.0),
    'net': mat('Net', (0.95, 0.95, 0.95), rough=0.6, alpha=0.35),
    'white': mat('GoalWhite', (0.95, 0.95, 0.94), rough=0.3),
}

# ------------------------------------------------------------------------------------------------ the tunnel
N = 10  # segments down the slope
for i in range(N):
    z0 = TZ0 + (TZ1 - TZ0) * i / N
    z1 = TZ0 + (TZ1 - TZ0) * (i + 1) / N
    y0, y1 = slope_y(z0), slope_y(z1)
    zc, yc, ln = (z0 + z1) / 2, (y0 + y1) / 2, z1 - z0
    tilt = math.degrees(math.atan2(y0 - y1, ln))
    quad(f'tunnel_floor_{i}', [(TX - TW / 2, z0, y0 + 0.01), (TX + TW / 2, z0, y0 + 0.01), (TX + TW / 2, z1, y1 + 0.01),
                               (TX - TW / 2, z1, y1 + 0.01)], M['rubber'])
    for s in (-1, 1):
        x = TX + s * (TW / 2 + 0.06)
        B(f'tunnel_wall_{i}', x, zc, yc + TH / 2 + 0.3, 0.12, ln + 0.02, TH + 1.0, M['concrete'])
        B(f'tunnel_paint_{i}', TX + s * (TW / 2 - 0.005), zc, yc + 0.75, 0.012, ln + 0.02, 1.5, M['paint'])
        B(f'tunnel_line_{i}', TX + s * (TW / 2 - 0.01), zc, yc + 1.52, 0.012, ln + 0.02, 0.04, M['gold'])
        B(f'tunnel_rail_{i}', TX + s * (TW / 2 - 0.07), zc, yc + 0.95, 0.045, ln + 0.02, 0.045, M['rail'], rx=-tilt)
    B(f'tunnel_ceiling_{i}', TX, zc, yc + TH + 0.05, TW + 0.3, ln + 0.02, 0.1, M['concrete'])
# Rail brackets and caged bulkhead lights.
for k in range(12):
    z = TZ0 + 1.0 + k * 2.0
    y = slope_y(z)
    for s in (-1, 1):
        B('rail_bracket', TX + s * (TW / 2 - 0.035), z, y + 0.95, 0.07, 0.03, 0.03, M['rail'])
    if k % 2 == 0:
        B(f'light_cage_{k // 2}', TX, z, y + TH - 0.04, 0.32, 0.18, 0.05, M['cage_glow'])
        for d in (-0.1, 0, 0.1):
            B('cage_bar', TX + d, z, y + TH - 0.07, 0.012, 0.2, 0.012, M['cage'])
# The touch plate: an old brass plate halfway down, polished by hands.
PZ = (TZ0 + TZ1) / 2
B('live_plate', TX - TW / 2 + 0.008, PZ, slope_y(PZ) + 1.75, 0.012, 0.5, 0.32, M['brass'], bevel=0.01)
for dz in (-0.21, 0.21):
    for dy in (-0.12, 0.12):
        ball('plate_screw', P(TX - TW / 2 + 0.016, PZ + dz, slope_y(PZ) + 1.75 + dy), (0.01, 0.01, 0.01), M['brass'], 8)
# Brick face of the main stand round the mouth.
MOUTH_Y = PITCH_Y
B('stand_face_w', TX - 8, TZ1 + 0.15, MOUTH_Y + 2.5, 13, 0.3, 5.0, M['brick'])
B('stand_face_e', TX + 8, TZ1 + 0.15, MOUTH_Y + 2.5, 13, 0.3, 5.0, M['brick'])
B('stand_face_top', TX, TZ1 + 0.15, MOUTH_Y + TH + 1.2, TW + 0.4, 0.3, 2.4, M['brick'])

# ------------------------------------------------------------------------------------------------ the concertina extension
for k in range(8):
    z = TZ1 + 0.4 + k * 0.32
    bpy.ops.mesh.primitive_torus_add(major_radius=1.75, minor_radius=0.07, location=P(TX, z, MOUTH_Y + 0.05),
                                     rotation=(0, 0, 0), major_segments=40, minor_segments=8)
    t = bpy.context.active_object
    t.name = 'concertina_rib'
    t.rotation_euler = (math.radians(90), 0, 0)
    t.data.materials.append(M['concertina'])
    t.scale = (1.0, 1.0, 1.0)
# The ribs' lower halves sit below the ground, so they read as the extension's arched frame.

# ------------------------------------------------------------------------------------------------ dugouts
for s in (-1, 1):
    dx = TX + s * 9.0
    B('dugout_back', dx, TOUCH - 1.4, MOUTH_Y + 1.0, 6.0, 0.15, 2.0, M['concrete'])
    for e in (-1, 1):
        B('dugout_side', dx + e * 3.0, TOUCH - 0.9, MOUTH_Y + 1.0, 0.1, 1.1, 2.0, M['dugout_glass'], uv=False)
    B('dugout_roof', dx, TOUCH - 0.85, MOUTH_Y + 2.05, 6.1, 1.3, 0.06, M['dugout_glass'], uv=False)
    for k in range(10):
        B('dugout_seat', dx - 2.6 + k * 0.58, TOUCH - 1.1, MOUTH_Y + 0.5, 0.48, 0.45, 0.1, M['dugout_seat'], bevel=0.02)
        B('dugout_seatback', dx - 2.6 + k * 0.58, TOUCH - 1.3, MOUTH_Y + 0.85, 0.48, 0.1, 0.6, M['dugout_seat'], bevel=0.02)

# ------------------------------------------------------------------------------------------------ the pitch
# The pitch, goals, far and end stands, floodlights and boards round the far sides are the match stadium's
# (src/render3d: createPitch, createGoals, createStadium), laid round this model by tunnelModel.ts, so the walk out of
# the tunnel and the match show the same ground. This model keeps what the match doesn't have: the tunnel, its mouth,
# the dugouts and the brick face round the mouth.

# ------------------------------------------------------------------------------------------------ the stands
# The stands, the main one included, are the game's (createStadium, with a notch for this brick face).
# ------------------------------------------------------------------------------------------------ export
K.merge_static()
K.export(OUT)

# ------------------------------------------------------------------------------------------------ previews (matchday night)
if PREVIEW:
    K.preview_setup((0.01, 0.015, 0.035), 0.5)
    for k in range(6):
        z = TZ0 + 1.0 + k * 4.0
        K.light(f'cage{k}', 'POINT', P(TX, z, slope_y(z) + TH - 0.25), 45, (1.0, 0.9, 0.75))
    for i, (x, z) in enumerate(((PCX - 62, TOUCH - 14), (PCX + 62, TOUCH - 14), (PCX - 62, TOUCH + PW + 14),
                                (PCX + 62, TOUCH + PW + 14))):
        o = K.light(f'flood{i}', 'SPOT', P(x, z, PITCH_Y + 43), 9e5, (1.0, 0.97, 0.9), spot=80)
        from mathutils import Vector
        o.rotation_euler = (Vector(P(PCX, PCZ, PITCH_Y)) - Vector(P(x, z, PITCH_Y + 43))).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.camera.data.clip_end = 600
    pre = pathlib.Path(PREVIEW).resolve()
    K.shoot(f'{pre}_tunnel.png', P(TX - 0.4, TZ0 + 1.5, 1.6), P(TX, TZ1 + 6, 0.4), 22)
    K.shoot(f'{pre}_mouth.png', P(TX + 0.3, TOUCH + 1.5, PITCH_Y + 1.7), P(PCX + 5, PCZ + 20, PITCH_Y + 4), 18)
    K.shoot(f'{pre}_back.png', P(TX + 6, TOUCH + 8, PITCH_Y + 2.0), P(TX, TZ1 - 3, PITCH_Y + 1.5), 20)
