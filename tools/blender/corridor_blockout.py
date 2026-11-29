"""Corridor blockout (docs/design/corridor/): the layout in simple shapes, lit, from three cameras.

SPEC §11.25.1: a short corridor with a door per room; each door has a sign (text drawn by the game) and a lamp
that lights on hover. Site (docs/design/site/): inside the old brick main stand, from the front doors (reception
end) to the side door out to the training ground.

Corridor: x -11..11 (west..east), y -1.4..1.4 (south..north), z 0..3. North side faces the pitch (office and
boardroom have pitch windows); south side has the press room and the dressing room.
West end: glass front doors (to the exterior). East end: glass side door (to the path to the training ground).

  blender -b --factory-startup -P tools/blender/corridor_blockout.py -- C:/abs/out_prefix
"""
import math
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402
from blockout_lib import box, cyl, light, mat, person, reset, setup_render, shoot, sphere, text  # noqa: E402

prefix = sys.argv[sys.argv.index('--') + 1]
reset()

NAVY = (0.012, 0.025, 0.08)
GOLD = (0.85, 0.55, 0.08)
primary = mat('ClubPrimary', NAVY, 0.6)
secondary = mat('ClubSecondary', GOLD, 0.4, metal=0.3)
brick = mat('PaintedBrick', (0.72, 0.66, 0.55), 0.9)
plaster = mat('Plaster', (0.6, 0.58, 0.54), 0.9)
terrazzo = mat('Terrazzo', (0.42, 0.41, 0.39), 0.35)
runner = mat('Runner', (0.02, 0.035, 0.1), 0.95)
oak = mat('DoorOak', (0.2, 0.1, 0.04), 0.45)
architrave = mat('Architrave', (0.85, 0.83, 0.78), 0.5)
plate = mat('SignPlate', (0.06, 0.07, 0.09), 0.4)
sign_ink = mat('SignInk', (0.92, 0.9, 0.84), 0.5)
brass = mat('Brass', (0.75, 0.55, 0.25), 0.3, metal=1.0)
lamp_off = mat('LampOff', (0.75, 0.7, 0.6), 0.4, emit=(1.0, 0.75, 0.45), strength=0.6)
lamp_on = mat('LampOn', (1, 0.9, 0.7), 0.3, emit=(1.0, 0.7, 0.35), strength=40.0)
frame_black = mat('FrameBlack', (0.02, 0.02, 0.02), 0.4)
sepia = mat('OldPhoto', (0.5, 0.43, 0.33), 0.9)
photo_col = mat('ColourPhoto', (0.25, 0.3, 0.28), 0.8)
honours = mat('HonoursWood', (0.12, 0.05, 0.02), 0.4)
cork = mat('Cork', (0.55, 0.38, 0.22), 0.95)
paper = mat('Paper', (0.88, 0.86, 0.8), 0.9)
glass = mat('Glass', (0.6, 0.7, 0.8), 0.05)
dusk = mat('ExteriorDusk', (0.2, 0.25, 0.4), 1.0, emit=(0.45, 0.5, 0.8), strength=2.5)
daylight = mat('TrainingDaylight', (0.5, 0.55, 0.5), 1.0, emit=(0.8, 0.85, 0.8), strength=3.0)
pendant = mat('Pendant', (1, 1, 1), 0.3, emit=(1.0, 0.85, 0.65), strength=10.0)
radiator = mat('Radiator', (0.8, 0.8, 0.78), 0.4)
red = mat('ExtinguisherRed', (0.6, 0.03, 0.02), 0.3)
gold_cup = mat('Gold', (0.8, 0.6, 0.2), 0.25, metal=1.0)
suit = mat('Suit', (0.03, 0.04, 0.08), 0.6)
skin = mat('Skin', (0.55, 0.36, 0.25), 0.6)
poster = mat('PosterNavy', NAVY, 0.6, emit=(0.05, 0.08, 0.2), strength=0.4)
chair_mat = mat('ChairGrey', (0.25, 0.26, 0.28), 0.6)

L, Wd, H = 22.0, 2.8, 3.0
X0, X1 = -L / 2, L / 2
YN, YS = Wd / 2, -Wd / 2
DADO = 1.1

# Doors: (name on the sign, side, centre x, width, lamp lit?). Sign text is drawn by the game in the real room.
DOORS = [
    ('MANAGER', 'N', -6.5, 1.0, False),
    ('PRESS ROOM', 'S', -3.0, 1.0, False),
    ('BOARDROOM', 'N', 1.5, 1.0, True),  # the hovered door: its lamp is lit
    ('DRESSING ROOM', 'S', 5.0, 1.8, False),
]
DOOR_H = 2.15

# --- Shell -----------------------------------------------------------------------------------------------
box('Floor', (0, 0, -0.05), (L, Wd, 0.1), terrazzo)
box('Runner', (0, 0, 0.004), (L - 0.4, 1.4, 0.008), runner)
for s in (-1, 1):
    box('RunnerEdge', (0, s * 0.66, 0.009), (L - 0.4, 0.05, 0.004), secondary)
box('Ceiling', (0, 0, H + 0.05), (L, Wd, 0.1), plaster)


# Big windows onto the pitch on the north (pitch) side (the user, 28 Nov: one floor, depth from sightlines).
WINDOWS = [(-8.9, 3.0), (-3.75, 3.3), (4.5, 3.2), (8.7, 3.2)]  # (centre x, width)
SILL, HEAD = 0.85, 2.55


def wall(side):
    y = YN + 0.05 if side == 'N' else YS - 0.05
    yi = YN - 0.01 if side == 'N' else YS + 0.01  # inner face, for trims
    holes = sorted((x, w) for (_, sd, x, w, _) in DOORS if sd == side)
    wins = WINDOWS if side == 'N' else []
    cuts = sorted([(x - w / 2 - 0.06, x + w / 2 + 0.06) for x, w in holes] + [(x - w / 2, x + w / 2) for x, w in wins])
    edges = [X0]
    for a, b in cuts:
        edges += [a, b]
    edges.append(X1)
    for k in range(0, len(edges), 2):
        a, b = edges[k], edges[k + 1]
        if b - a < 0.01:
            continue
        cx = (a + b) / 2
        box(f'Wall{side}Upper', (cx, y, (DADO + H) / 2), (b - a, 0.1, H - DADO), brick)
        box(f'Wall{side}Dado', (cx, y, DADO / 2), (b - a, 0.1, DADO), primary)
        box(f'Wall{side}Rail', (cx, yi, DADO), (b - a, 0.04, 0.05), secondary)
        box(f'Wall{side}Skirting', (cx, yi, 0.06), (b - a, 0.03, 0.12), mat('Skirting', (0.05, 0.05, 0.06), 0.5))
    for x, w in holes:
        ww = w + 0.12
        box(f'Wall{side}Lintel', (x, y, (DOOR_H + 0.08 + H) / 2), (ww, 0.1, H - DOOR_H - 0.08), brick)
    for x, w in wins:
        box('WinBelow', (x, y, SILL / 2), (w, 0.1, SILL), primary)
        box('WinHeader', (x, y, (HEAD + H) / 2), (w, 0.1, H - HEAD), brick)
        box('WinSill', (x, yi - 0.08, SILL), (w + 0.1, 0.22, 0.05), oak)
        box('WinFrameTop', (x, y - 0.02, HEAD - 0.03), (w, 0.08, 0.06), frame_black)
        for k in range(4):  # frame and mullions: three panes
            box('WinMullion', (x - w / 2 + 0.03 + k * (w - 0.06) / 3, y - 0.02, (SILL + HEAD) / 2), (0.06, 0.08, HEAD - SILL), frame_black)
        box('WinTransom', (x, y - 0.02, 2.05), (w, 0.08, 0.05), frame_black)


wall('N')
wall('S')

# --- Doors, signs and lamps ---------------------------------------------------------------------------------
for name, side, x, w, lit in DOORS:
    face = -1 if side == 'N' else 1  # into the corridor
    y_wall = YN if side == 'N' else YS
    yf = y_wall + face * 0.02
    # Architrave
    box('Arch', (x, yf, DOOR_H + 0.05), (w + 0.2, 0.04, 0.1), architrave)
    for s in (-1, 1):
        box('Arch', (x + s * (w / 2 + 0.05), yf, DOOR_H / 2), (0.1, 0.04, DOOR_H), architrave)
    # The door leaf (or two), closed, set back in the opening. The dressing room's are club-colour.
    leaf_mat = primary if name == 'DRESSING ROOM' else oak
    leaves = 2 if w > 1.2 else 1
    lw = w / leaves
    for k in range(leaves):
        lx = x - w / 2 + lw * (k + 0.5)
        box('Leaf', (lx, y_wall + 0.02 * -face, DOOR_H / 2), (lw - 0.02, 0.05, DOOR_H), leaf_mat)
        box('Panel', (lx, y_wall + face * 0.005, DOOR_H * 0.68), (lw * 0.62, 0.01, DOOR_H * 0.38),
            mat('PanelShade', (0.15, 0.075, 0.03), 0.5) if leaf_mat is oak else mat('NavyPanel', (0.03, 0.05, 0.13), 0.5))
        hx = lx + (lw / 2 - 0.12) * (1 if (k == 0 and leaves == 1) or k == 1 else -1) * (1 if leaves == 1 else (-1 if k == 0 else 1))
        cyl('Handle', (hx, y_wall + face * 0.05, 1.0), 0.018, 0.13, brass, axis='Y')
    if name == 'DRESSING ROOM':
        box('PorthoTrim', (x, y_wall + face * 0.006, 1.55), (w * 0.9, 0.01, 0.04), secondary)
    # Sign plate above the door, then the lamp above the sign.
    sw = max(1.0, 0.13 * len(name))
    box('SignPlate', (x, y_wall + face * 0.03, 2.42), (sw, 0.02, 0.24), plate)
    text('Sign' + name, name, (x, y_wall + face * 0.045, 2.42), 0.13, sign_ink,
         rot=(math.radians(90), 0, math.radians(180 if side == 'S' else 0)))
    box('LampBar', (x, y_wall + face * 0.06, 2.72), (0.5, 0.08, 0.05), brass)
    box('LampGlow', (x, y_wall + face * 0.09, 2.7), (0.42, 0.02, 0.03), lamp_on if lit else lamp_off)
    if lit:  # the hovered door: a warm pool washes down over the sign and the door
        light('HoverLamp', 'POINT', (x, y_wall + face * 0.3, 2.6), 45, (1.0, 0.7, 0.4))
    # What's behind: a dark room (the door is shut).
    box('Behind', (x, y_wall - face * 0.5, DOOR_H / 2), (w, 0.05, DOOR_H), frame_black)

# --- West end: glass front doors to the exterior (reception end) ----------------------------------------------
box('WestWall', (X0 - 0.05, 0, H / 2), (0.1, Wd, H), brick)
box('FrontGlass', (X0 - 0.02, 0, 1.15), (0.04, 1.9, 2.3), glass)
box('FrontBeyond', (X0 - 1.5, 0, 1.4), (0.05, 3.0, 2.8), dusk)
for s in (-1, 0, 1):
    box('FrontMullion', (X0 + 0.01, s * 0.95, 1.15), (0.05, 0.06, 2.3), frame_black)
box('FrontHeader', (X0 + 0.01, 0, 2.33), (0.06, 1.96, 0.06), frame_black)
# Cut the brick behind the glass: a dark-framed opening (blockout shorthand: draw the glass in front of the wall).
box('WestWallHide', (X0 - 0.06, 0, 1.15), (0.08, 1.9, 2.3), dusk)

# --- East end: glass side door to the training ground ---------------------------------------------------------
box('EastWall', (X1 + 0.05, 0, H / 2), (0.1, Wd, H), brick)
box('SideGlass', (X1 - 0.02, 0, 1.1), (0.04, 1.1, 2.2), glass)
box('SideBeyond', (X1 + 0.06, 0, 1.1), (0.04, 1.1, 2.2), daylight)
box('SideFrame', (X1 - 0.01, 0, 2.23), (0.06, 1.2, 0.06), frame_black)
for s in (-1, 1):
    box('SideFrame', (X1 - 0.01, s * 0.58, 1.1), (0.06, 0.06, 2.2), frame_black)
box('PushBar', (X1 - 0.08, 0, 1.0), (0.04, 0.9, 0.05), steel := mat('Steel', (0.5, 0.5, 0.52), 0.3, metal=0.8))

# --- Walls: club history, honours, trophies, noticeboard ------------------------------------------------------
# Team photos (one per season; the newest is the coach's own squad, added at each season's end).
photo_spots_s = [-5.6, -4.5, 1.2, 2.3, 3.3]
for k, x in enumerate(photo_spots_s):
    box('PhotoFrame', (x, YS + 0.025, 1.75), (0.8, 0.03, 0.56), frame_black)
    box('Photo', (x, YS + 0.045, 1.75), (0.7, 0.01, 0.46), sepia if k < 4 else photo_col)
# Honours board beside the boardroom (gold names of past managers and honours; the game adds lines).
box('HonoursBoard', (-0.4, YN - 0.03, 1.9), (1.4, 0.04, 1.3), honours)
for r in range(9):
    box('HonoursLine', (-0.4, YN - 0.055, 2.38 - r * 0.115), (0.95 if r else 0.6, 0.005, 0.035), secondary)
# Trophy cabinet by the front doors (south wall), nearly empty like the office's.
box('TrophyCab', (-9.2, YS + 0.22, 1.0), (1.4, 0.4, 2.0), oak)
box('TrophyGlass', (-9.2, YS + 0.43, 1.12), (1.3, 0.02, 1.55), glass)
for z in (0.75, 1.25, 1.75):
    box('TrophyShelf', (-9.2, YS + 0.22, z), (1.3, 0.36, 0.02), glass)
cyl('OldCup', (-9.5, YS + 0.22, 1.39), 0.07, 0.25, gold_cup)
cyl('Plate', (-8.9, YS + 0.3, 1.9), 0.16, 0.02, gold_cup, axis='Y')
# Next home match poster by the front doors (drawn by the game: opponent, date, kick-off).
box('PosterFrame', (-7.3, YS + 0.025, 1.6), (0.75, 0.03, 1.05), frame_black)
box('Poster', (-7.3, YS + 0.045, 1.6), (0.65, 0.01, 0.95), poster)
box('PosterBand', (-7.3, YS + 0.052, 1.35), (0.65, 0.005, 0.1), secondary)
# Noticeboard by the dressing room: this week's training plan, the team sheet, the league table (game-drawn).
box('Notice', (7.3, YS + 0.025, 1.55), (1.5, 0.03, 1.0), cork)
for k, (dx, dz, w_, h_) in enumerate([(-0.45, 0.15, 0.45, 0.6), (0.05, 0.2, 0.4, 0.5), (0.5, 0.05, 0.38, 0.7),
                                      (0.0, -0.32, 0.5, 0.22)]):
    box('NoticeSheet', (7.3 + dx, YS + 0.045, 1.55 + dz), (w_, 0.005, h_), paper)
# Chairs outside the press room for the press officer / waiting reporters.
for k in range(3):
    x = -1.3 + k * 0.55
    box('WaitSeat', (x, YS + 0.3, 0.45), (0.45, 0.42, 0.06), chair_mat)
    box('WaitBack', (x, YS + 0.1, 0.75), (0.45, 0.05, 0.55), chair_mat)
    for s in (-1, 1):
        box('WaitLeg', (x + s * 0.2, YS + 0.3, 0.22), (0.03, 0.03, 0.44), steel)
# Radiators, an extinguisher, a clock.
for x in (-6.0, 3.2):
    box('Radiator', (x, YS + 0.08, 0.45), (1.0, 0.08, 0.6), radiator)
cyl('Extinguisher', (9.8, YS + 0.15, 0.4), 0.08, 0.55, red)
cyl('Clock', (0.0, YS + 0.03, 2.5), 0.17, 0.04, paper, axis='Y')

# --- Ceiling lights: flush round fittings, as in an old stand -------------------------------------------------------
for x in range(-9, 11, 3):
    cyl('CeilingFitting', (x, 0, H - 0.02), 0.22, 0.04, mat('FittingRim', (0.8, 0.8, 0.78), 0.4))
    cyl('CeilingDiffuser', (x, 0, H - 0.045), 0.19, 0.01, pendant)
    light('Ceiling', 'AREA', (x, 0, H - 0.08), 70, (1.0, 0.85, 0.65), size=0.4)

# --- Outside the windows: the stadium, Friday evening, floodlights on ----------------------------------------------
grass_a = mat('GrassA', (0.05, 0.16, 0.05), 0.9)
grass_b = mat('GrassB', (0.07, 0.2, 0.06), 0.9)
seats = mat('Seats', (0.03, 0.05, 0.14), 0.6)
concrete = mat('StandConcrete', (0.25, 0.25, 0.26), 0.9)
roof = mat('StandRoof', (0.12, 0.12, 0.13), 0.5)
flood = mat('Floodlight', (1, 1, 1), 0.2, emit=(1.0, 0.97, 0.9), strength=25.0)
sky = mat('DuskSky', (0.05, 0.07, 0.15), 1.0, emit=(0.1, 0.13, 0.28), strength=1.2)
PZ = -5.0          # pitch level, below the corridor
PY0 = 14.0         # near touchline
for k in range(12):  # mowing stripes, along the pitch
    box('Pitch', (-52.5 + k * 8.75 + 4.375, PY0 + 34, PZ), (8.75, 68, 0.1), grass_a if k % 2 else grass_b)
box('PitchSurround', (0, PY0 + 34, PZ - 0.06), (130, 90, 0.1), mat('Surround', (0.06, 0.1, 0.05), 0.9))
line = mat('Line', (0.8, 0.8, 0.78), 0.6)
box('Halfway', (0, PY0 + 34, PZ + 0.06), (0.12, 68, 0.01), line)
box('TouchNear', (0, PY0, PZ + 0.06), (105, 0.12, 0.01), line)
box('TouchFar', (0, PY0 + 68, PZ + 0.06), (105, 0.12, 0.01), line)
c = cyl('CentreCircle', (0, PY0 + 34, PZ + 0.06), 9.15, 0.01, line, verts=64)
cyl('CentreCircleIn', (0, PY0 + 34, PZ + 0.065), 9.03, 0.012, grass_b, verts=64)
# Our own stand's lower tier, raking down from below the windows to the pitch.
for r in range(8):
    box('NearTier', (0, YN + 2.0 + r * 1.3, -0.6 - r * 0.55), (70, 1.3, 0.5), seats if r % 2 == 0 else concrete)
# The far stand: tiers of seats, roof, and the town beyond.
for r in range(14):
    box('FarTier', (0, PY0 + 74 + r * 1.1, PZ + 0.6 + r * 0.75), (110, 1.1, 0.75), seats if r % 3 else concrete)
box('FarRoof', (0, PY0 + 80, PZ + 13.5), (112, 16, 0.4), roof)
box('FarBack', (0, PY0 + 89, PZ + 7), (112, 0.4, 14), concrete)
for s_ in (-1, 1):
    box('EndStand', (s_ * 62, PY0 + 34, PZ + 4), (8, 70, 8), seats)
box('Sky', (0, PY0 + 140, 20), (400, 1, 120), sky)
# Floodlight pylons at the four corners, lamps on.
for fx, fy in ((-60, PY0 - 6), (60, PY0 - 6), (-60, PY0 + 76), (60, PY0 + 76)):
    cyl('Pylon', (fx, fy, PZ + 15), 0.4, 30, concrete)
    box('FloodHead', (fx, fy, PZ + 31), (6, 1, 3), flood)
    to_pitch = (Vector((0, PY0 + 34, PZ)) - Vector((fx, fy, PZ + 31))).normalized()
    lp = Vector((fx, fy, PZ + 31)) + to_pitch * 3.0  # in front of the lamp head, not inside it
    light('Flood', 'SPOT', tuple(lp), 6e5, (1.0, 0.97, 0.9), spot_deg=75,
          rot=(-to_pitch).to_track_quat('Z', 'Y').to_euler())
# Dusk fill so the stands read against the sky.
light('DuskFill', 'SUN', (0, 0, 50), 0.4, (0.5, 0.6, 1.0), rot=(math.radians(55), 0, math.radians(200)))

# --- People -----------------------------------------------------------------------------------------------------
person('Coach', (-6.0, -0.15), 90, suit, skin)  # walking east, toward the boardroom
cyl('CoachTie', (-5.8, -0.15, 1.22), 0.02, 0.3, secondary)

light('FrontSpill', 'AREA', (X0 + 0.4, 0, 1.4), 120, (0.5, 0.55, 0.9), size=2.0, rot=(0, math.radians(90), 0))
light('SideSpill', 'AREA', (X1 - 0.4, 0, 1.2), 160, (0.9, 0.95, 0.9), size=1.2, rot=(0, math.radians(-90), 0))

setup_render(world_rgb=(0.01, 0.01, 0.02))
bpy.context.scene.view_settings.exposure = -0.6
bpy.context.scene.camera.data.clip_end = 500

# 1. The walk: the documentary follow shot behind the coach, shoulder height, looking down the corridor east.
shoot(prefix, 'walk', (-9.6, -0.35, 1.75), (2.0, 0.1, 1.45), 20)
# 2. The doors: across the corridor at the north wall (office, honours board, boardroom with its lamp lit).
shoot(prefix, 'doors', (-3.6, -1.15, 1.6), (1.2, 1.4, 1.6), 17)
# 3. Looking back west from the side door: dressing room doors, noticeboard, press room, front doors far off.
shoot(prefix, 'back', (10.4, 0.6, 1.7), (-4.0, -0.4, 1.3), 18)
# 4. The view: from the south wall, across the corridor and out of a window onto the floodlit pitch.
shoot(prefix, 'view', (4.0, -1.25, 1.65), (4.6, 30.0, -2.0), 22)
