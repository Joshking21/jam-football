"""Dressing room blockout (docs/design/dressing-room/room/): the layout in simple shapes, lit, from three cameras.
The renders are the plan for the real room and the input for an optional fal paint pass.

Layout (SPEC §11.25.1): one big room, lockers and a bench in a U (back wall and both sides), the squad sits in a
ring facing the middle. The coach stands in the middle on a crest-pattern floor; Theo by the corridor door; a
tactics board on a stand. Shirts hang in the lockers (name and number drawn by the game).

Room: x -5..5 (west..east), y -4..4 (south..north), z 0..3.2. The U's open side is the south (front) wall, which
holds the corridor door (west), the squad board (middle) and the tunnel doors (east). The default shot looks north
from the front, over the coach's shoulder, at the players.

  blender -b --factory-startup -P tools/blender/dressing_blockout.py -- out_prefix
"""
import math
import pathlib
import random
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import bpy  # noqa: E402
from blockout_lib import (box, cyl, light, mat, person, reset, setup_render, shoot, sphere,  # noqa: E402
                          text, torus)

prefix = sys.argv[sys.argv.index('--') + 1]
reset()
random.seed(11)

# --- Materials (sample club: navy and gold) --------------------------------------------------------
NAVY = (0.012, 0.025, 0.08)
GOLD = (0.85, 0.55, 0.08)
primary = mat('ClubPrimary', NAVY, 0.7)
secondary = mat('ClubSecondary', GOLD, 0.45)
blockwork = mat('PaintedBlock', (0.62, 0.63, 0.62), 0.85)
dado = mat('DadoPrimary', NAVY, 0.6)
tiles = mat('FloorTiles', (0.11, 0.115, 0.12), 0.35)
ceiling = mat('Ceiling', (0.5, 0.5, 0.5), 0.9)
locker_wood = mat('LockerOak', (0.33, 0.18, 0.08), 0.5)
bench_wood = mat('BenchAsh', (0.55, 0.4, 0.24), 0.45)
plate = mat('NamePlate', (0.85, 0.82, 0.72), 0.6)
ink = mat('Ink', (0.03, 0.03, 0.04), 0.6)
board = mat('BoardSurface', (0.86, 0.88, 0.87), 0.3, emit=(0.9, 0.92, 0.9), strength=0.25)
steel = mat('Steel', (0.25, 0.26, 0.28), 0.3, metal=0.8)
black = mat('Black', (0.02, 0.02, 0.02), 0.4)
door_mat = mat('DoorGrey', (0.2, 0.22, 0.25), 0.5)
ring_light = mat('RingLight', (1, 1, 1), 0.2, emit=(1.0, 0.95, 0.88), strength=9.0)
tunnel_glow = mat('TunnelGlow', (0.6, 0.7, 0.8), 0.5, emit=(0.75, 0.85, 1.0), strength=3.0)
call_red = mat('CallLight', (0.6, 0.05, 0.03), 0.3, emit=(1.0, 0.1, 0.05), strength=6.0)
skin = [mat(f'Skin{i}', c, 0.6) for i, c in enumerate(
    [(0.55, 0.36, 0.25), (0.28, 0.16, 0.1), (0.72, 0.52, 0.4), (0.4, 0.25, 0.16)])]
training_top = mat('TrainingTop', (0.03, 0.05, 0.12), 0.8)
suit = mat('Suit', (0.03, 0.04, 0.08), 0.6)
white = mat('White', (0.9, 0.9, 0.88), 0.5)
bottle = mat('Bottle', (0.1, 0.35, 0.7), 0.2)
orange = mat('Orange', (0.9, 0.45, 0.05), 0.6)
grey_kit = mat('Towel', (0.75, 0.75, 0.72), 0.95)
boot_cols = [mat(f'Boot{i}', c, 0.4) for i, c in enumerate(
    [(0.02, 0.02, 0.02), (0.9, 0.9, 0.9), (0.85, 0.2, 0.05), (0.1, 0.3, 0.8)])]

W, D, H = 10.0, 8.0, 3.2

# --- Shell ---------------------------------------------------------------------------------------------
box('Floor', (0, 0, -0.05), (W, D, 0.1), tiles)
box('Ceiling', (0, 0, H + 0.05), (W, D, 0.1), ceiling)
box('WallNorth', (0, D / 2 + 0.05, H / 2), (W, 0.1, H), blockwork)
box('WallWest', (-W / 2 - 0.05, 0, H / 2), (0.1, D, H), blockwork)
box('WallEast', (W / 2 + 0.05, 0, H / 2), (0.1, D, H), blockwork)
# South (front) wall: corridor door at x -3.6 (1.0 m), tunnel double doors at x 3.4 (1.8 m).
for x0, x1 in ((-5.0, -4.1), (-3.1, 2.5), (4.3, 5.0)):
    box('WallSouth', ((x0 + x1) / 2, -D / 2 - 0.05, H / 2), (x1 - x0, 0.1, H), blockwork)
box('WallSouthTopA', (-3.6, -D / 2 - 0.05, 2.65), (1.0, 0.1, 1.1), blockwork)
box('WallSouthTopB', (3.4, -D / 2 - 0.05, 2.7), (1.8, 0.1, 1.0), blockwork)
# Club-colour band at shoulder height on the front wall (the U is covered by lockers).
box('Band', (0, -D / 2 + 0.01, 1.3), (W, 0.02, 0.08), secondary)
# Corridor door, ajar; tunnel double doors open onto the cold tunnel light.
box('CorridorDoor', (-3.6 + 0.42, -D / 2 + 0.38, 1.05), (0.06, 0.95, 2.1), door_mat, rot_z=-62)
for s in (-1, 1):  # opened outward, flat against the tunnel walls
    box('TunnelDoor', (3.4 + s * 0.86, -D / 2 - 0.5, 1.1), (0.05, 0.85, 2.2), door_mat)
box('TunnelBeyond', (3.4, -D / 2 - 2.5, 1.2), (1.8, 0.1, 2.4), tunnel_glow)
for s in (-1, 1):
    box('TunnelWall', (3.4 + s * 0.95, -D / 2 - 1.25, 1.2), (0.1, 2.5, 2.4), mat('Concrete', (0.4, 0.4, 0.4), 0.95))
# The referee's call light over the tunnel doors (living piece: lights when the teams are called).
box('CallBox', (3.4, -D / 2 + 0.06, 2.4), (0.5, 0.08, 0.16), black)
box('CallLamp', (3.4, -D / 2 + 0.11, 2.4), (0.42, 0.02, 0.1), call_red)
# A clock over the corridor door.
cyl('Clock', (-3.6, -D / 2 + 0.04, 2.55), 0.17, 0.04, white, axis='Y')

# --- The crest floor and the ring light ---------------------------------------------------------------
cyl('CrestDisc', (0, 0.4, 0.004), 2.4, 0.008, primary, verts=96)
c = torus('CrestRing', (0, 0.4, 0.01), 2.25, 0.035, secondary)
c.scale = (1, 1, 0.15)
c = torus('CrestRingInner', (0, 0.4, 0.01), 1.6, 0.015, secondary)
c.scale = (1, 1, 0.15)
torus('CeilingRing', (0, 0.4, H - 0.12), 1.9, 0.05, ring_light)

# --- The U: lockers, shirts, name plates, bench ---------------------------------------------------------
SQUAD = [
    (1, 'BRIERLEY'), (2, 'INGLE'), (3, 'GODDARD'), (4, 'NAYLOR'), (5, 'QUARMBY'), (6, 'ZORMELO'),
    (7, 'BALOGUN'), (8, 'JAEGER'), (9, 'LEIGHTON'), (10, 'VALENZUELA'), (11, 'NYGAARD'), (12, 'MUOKA'),
    (13, 'GNING'), (14, 'LAMIDO'), (15, 'FAGBEMI'), (16, 'WINTERBURN'), (17, 'IBANEZ'), (18, 'FERNANDEZ'),
    (19, 'ACHEBE'), (20, 'PRYCE'), (21, 'KANKAM'), (22, 'CALDER'), (23, 'OKAFOR'), (24, 'NWOSU'),
    (25, 'HOLT'), (26, 'VARGA'),
]
# One locker per squad member (the user, 28 Nov): the game spreads the squad round the U; here 26 = 8 + 10 + 8.


def frame(theta_deg, origin):
    """Wall frame: t along the wall, n into the room (n = t turned -90°)."""
    th = math.radians(theta_deg)
    t = (math.cos(th), math.sin(th))
    n = (math.sin(th), -math.cos(th))

    def at(u, v, z):
        return (origin[0] + t[0] * u + n[0] * v, origin[1] + t[1] * u + n[1] * v, z)
    return at


def locker(i, at, theta, u, w, number, name, sitter):
    rot = (0, 0, math.radians(theta))
    box(f'L{i}Back', at(u, 0.03, 1.1), (w, 0.04, 2.2), locker_wood, rot=rot)
    box(f'L{i}Div', at(u - w / 2, 0.27, 1.1), (0.04, 0.5, 2.2), locker_wood, rot=rot)
    box(f'L{i}Shelf', at(u, 0.27, 1.95), (w, 0.5, 0.04), locker_wood, rot=rot)
    box(f'L{i}Top', at(u, 0.27, 2.2), (w, 0.5, 0.04), locker_wood, rot=rot)
    box(f'L{i}Plate', at(u, 0.52, 2.075), (w * 0.84, 0.01, 0.13), plate, rot=rot)
    text(f'L{i}Name', name, at(u, 0.53, 2.075), 0.075, ink, rot=(math.radians(90), 0, math.radians(theta)))
    # The shirt on its hanger (ClubPrimary, number in ClubSecondary).
    box(f'L{i}Shirt', at(u, 0.1, 1.42), (0.44, 0.04, 0.6), primary, rot=rot)
    for s in (-1, 1):
        sl = box(f'L{i}Sleeve', at(u + s * 0.27, 0.1, 1.6), (0.18, 0.04, 0.22), primary)
        sl.rotation_euler = (0, 0, math.radians(theta))
        sl.rotation_euler.rotate_axis('Y', math.radians(-s * 35))
    box(f'L{i}Collar', at(u, 0.125, 1.7), (0.12, 0.01, 0.03), secondary, rot=rot)
    text(f'L{i}Num', str(number), at(u, 0.125, 1.38), 0.26, secondary, rot=(math.radians(90), 0, math.radians(theta)))
    cyl(f'L{i}Hook', at(u, 0.1, 1.76), 0.012, 0.08, steel, rot=(math.radians(90), 0, math.radians(theta)))
    # Boots under the bench, a towel on some.
    bc = random.choice(boot_cols)
    for s in (-0.07, 0.07):
        box(f'L{i}Boot', at(u + s, 0.62, 0.05), (0.09, 0.27, 0.09), bc, rot=rot)
    if sitter is None and random.random() < 0.5:
        box(f'L{i}Towel', at(u + 0.1, 0.72, 0.475), (0.35, 0.3, 0.05), grey_kit, rot=(0, 0, math.radians(theta + 12)))
    if sitter is not None:
        p = at(u, 0.72, 0)
        person(f'P{i}', (p[0], p[1]), theta - 180 + 180, training_top, skin[sitter % len(skin)], seated=True)


def wall_run(name, theta, origin, length, count, start_index, sitters):
    at = frame(theta, origin)
    w = length / count
    rot = (0, 0, math.radians(theta))
    box(name + 'Bench', at(length / 2, 0.72, 0.43), (length, 0.45, 0.05), bench_wood, rot=rot)
    for k in range(0, count + 1, 2):
        box(name + 'BenchLeg', at(min(max(k * w, 0.2), length - 0.2), 0.72, 0.21), (0.05, 0.38, 0.42), steel, rot=rot)
    for k in range(count):
        idx = start_index + k
        num, nm = SQUAD[idx]
        locker(idx, at, theta, (k + 0.5) * w, w, num, nm, idx if idx in sitters else None)
    box(name + 'EndDiv', at(length, 0.27, 1.1), (0.04, 0.5, 2.2), locker_wood, rot=rot)


# Who is sitting (a matchday: the XI plus three subs in their places).
sitters = {0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 12, 14, 19, 21, 23}
# West wall: t = +y (theta 90), from the front corner northwards, facing +x.
wall_run('West', 90, (-W / 2, -3.2), 7.0, 8, 0, sitters)
# North (back) wall: t = +x (theta 0), facing -y.
wall_run('North', 0, (-W / 2 + 0.55, D / 2), W - 1.1, 10, 8, sitters)
# East wall: t = -y (theta -90), from the back corner southwards, facing -x.
wall_run('East', -90, (W / 2, D / 2 - 0.2), 7.0, 8, 18, sitters)

# --- The front wall: the squad board (the live Squad screen lays on it) ---------------------------------
box('SquadBoardFrame', (-0.3, -D / 2 + 0.04, 1.55), (3.3, 0.05, 1.75), steel)
box('SquadBoard', (-0.3, -D / 2 + 0.07, 1.55), (3.15, 0.01, 1.6), board)
for r in range(11):  # rows of the squad list, drawn as ink bars
    box('SquadRow', (-0.95, -D / 2 + 0.08, 2.2 - r * 0.12), (1.6, 0.004, 0.035), ink)
    box('SquadPip', (0.35, -D / 2 + 0.08, 2.2 - r * 0.12), (0.5, 0.004, 0.035), secondary)

# --- The tactics board on a stand (pre-match briefing; the live board lays on it) -----------------------
bx, by, bth = 3.55, -2.35, 52  # by the tunnel doors, turned to face the middle of the U
th = math.radians(bth)
nx, ny = -math.sin(th), math.cos(th)  # the board's face points here (toward the room's middle)
tx, ty = math.cos(th), math.sin(th)
rot = (0, 0, th)
box('BriefBoardFrame', (bx, by, 1.45), (1.7, 0.05, 1.25), steel, rot=rot)
box('BriefBoard', (bx + nx * 0.03, by + ny * 0.03, 1.45), (1.6, 0.01, 1.15), board, rot=rot)
pitch_ink = mat('PitchInk', (0.35, 0.38, 0.42), 0.5)


def on_board(u, z, w, h, m, name='BoardMark'):
    box(name, (bx + nx * 0.04 + tx * u, by + ny * 0.04 + ty * u, 1.45 + z), (w, 0.004, h), m, rot=rot)


on_board(0, 0.42, 1.4, 0.012, pitch_ink)
on_board(0, -0.42, 1.4, 0.012, pitch_ink)
on_board(-0.7, 0, 0.012, 0.85, pitch_ink)
on_board(0.7, 0, 0.012, 0.85, pitch_ink)
on_board(0, 0, 0.012, 0.85, pitch_ink)
for k, (u, z) in enumerate([(-0.6, 0), (-0.4, 0.28), (-0.4, -0.28), (-0.42, 0.1), (-0.42, -0.1), (-0.12, 0.2),
                            (-0.12, -0.2), (0.02, 0), (0.3, 0.3), (0.32, -0.3), (0.45, 0)]):
    on_board(u, z, 0.07, 0.07, primary, 'BoardMagnet')
for s in (-1, 1):
    lx, ly = bx + s * 0.75 * tx, by + s * 0.75 * ty
    cyl('StandLeg', (lx, ly, 0.45), 0.02, 0.9, steel)
    box('StandFoot', (lx, ly, 0.02), (0.06, 0.6, 0.04), steel, rot=rot)

# --- People: the coach in the middle, Theo by the corridor door -----------------------------------------
person('Coach', (0, 0.2), 0, suit, skin[0])
cyl('CoachTie', (0, 0.42, 1.22), 0.02, 0.3, secondary)
person('Theo', (-3.0, -2.9), 30, training_top, skin[2], height=1.75)
box('TheoClipboard', (-2.85, -2.65, 1.1), (0.25, 0.03, 0.33), white, rot_z=30)
theo_parts = [o for o in bpy.data.objects if o.name.startswith('Theo')]

# --- Kit and matchday clutter ----------------------------------------------------------------------------
box('KitHamper', (4.3, -3.3, 0.35), (0.8, 0.55, 0.7), mat('Wicker', (0.5, 0.38, 0.2), 0.9))
box('HamperTowels', (4.3, -3.3, 0.72), (0.7, 0.45, 0.08), grey_kit)
box('BottleCrate', (1.6, -3.5, 0.15), (0.6, 0.4, 0.3), black)
for k in range(8):
    cyl('Bottle', (1.38 + (k % 4) * 0.15, -3.58 + (k // 4) * 0.16, 0.38), 0.035, 0.24, bottle)
box('OrangeTray', (-1.9, 3.1, 0.49), (0.5, 0.35, 0.03), white)
for k in range(6):
    sphere('OrangeSlice', (-2.05 + (k % 3) * 0.14, 3.02 + (k // 3) * 0.14, 0.52), (0.05, 0.05, 0.025), orange)
sphere('MatchBall', (-0.9, -2.9, 0.11), (0.11, 0.11, 0.11), white)

# --- Lights ------------------------------------------------------------------------------------------------
light('Ring', 'AREA', (0, 0.4, H - 0.2), 900, (1.0, 0.95, 0.88), size=3.5, rot=(0, 0, 0))
light('BackWash', 'AREA', (0, 3.0, H - 0.1), 300, (1.0, 0.9, 0.78), size=6.0)
light('WestWash', 'AREA', (-3.8, 0.4, H - 0.1), 200, (1.0, 0.9, 0.78), size=4.0)
light('EastWash', 'AREA', (3.8, 0.4, H - 0.1), 200, (1.0, 0.9, 0.78), size=4.0)
light('FrontFill', 'AREA', (0, -3.4, H - 0.1), 160, (0.9, 0.92, 1.0), size=4.0)
light('TunnelSpill', 'AREA', (3.4, -D / 2 - 0.6, 1.4), 220, (0.75, 0.85, 1.0), size=1.6,
      rot=(math.radians(-90), 0, 0))

setup_render()
import bpy  # noqa: E402
bpy.context.scene.view_settings.exposure = -0.9

# 1. Default talk shot (§11.25.1): from the front of the U, slightly raised, past the coach at the players.
shoot(prefix, 'talk', (0.0, -3.55, 2.15), (0.0, 2.8, 1.05), 15)
# 2. Briefing: over the players' shoulders on the west side, toward the coach and the board on its stand.
# Briefing: Theo moves from the door to beside the board (the user, 28 Nov).
for o in theo_parts:
    o.location.x += 5.3
    o.location.y += 1.15
shoot(prefix, 'briefing', (-2.2, 2.9, 1.7), (3.3, -2.2, 1.35), 20)
# 3. The front wall from the back: corridor door, squad board, tunnel doors and the call light.
for o in theo_parts:
    o.location.x -= 5.3
    o.location.y -= 1.15
shoot(prefix, 'front', (0.0, 3.3, 1.9), (0.0, -4.0, 1.4), 15)
