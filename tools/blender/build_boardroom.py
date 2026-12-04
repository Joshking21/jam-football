"""Builds the boardroom (docs/design/boardroom/room/README.md, final.jpg) -> public/assets/models/boardroom/boardroom.glb,
and renders evening previews.

Layout (metres; x west..east, y south..north, z up). The door is in the south wall (the near end); the big window
fills the middle of the north wall and looks onto the pitch. The long table runs north-south: the owner's chair
at the head (back to the window), the coach's at the near end, four chairs down each side. Portraits of past
chairmen on both side walls; sideboard and glass case on the west wall; the stadium model on the east wall.

Naming contract (as the office): screen_board_papers (the offer / review card), window_view, door, light_*,
live_* (owner's chair state, decanter, stadium model parts, papers pile), meshy_* stand-ins (chairs).

  blender -b --factory-startup -P tools/blender/build_boardroom.py -- <out.glb> [preview_prefix]
"""
import math
import pathlib
import random
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import bpy  # noqa: E402
import room_kit as K  # noqa: E402
from room_kit import box, cyl, ball, plane, lathe, parent, mat  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = pathlib.Path(argv[0]).resolve()
PREVIEW = argv[1] if len(argv) > 1 else None
HERE = pathlib.Path(__file__).resolve().parent
K.start([HERE / 'boardroom_tex', HERE / 'office_tex'])
rnd = random.Random(31)

W, D, H = 6.4, 9.0, 3.1
X0, X1, Y0, Y1 = -W / 2, W / 2, -D / 2, D / 2

M = {
    'planks': mat('FloorOak', tex='planks', rough=0.5, normal='n_planks', normal_strength=0.8),
    'carpet': mat('CarpetGreen', tex='plaster', tint=(0.16, 0.24, 0.17), rough=1.0, normal='n_wool', normal_strength=1.3),
    'carpet_border': mat('CarpetBorder', (0.45, 0.32, 0.12), rough=1.0, normal='n_wool', normal_strength=1.0),
    'panel': mat('Panelling', tex='dark_oak', tint=(0.72, 0.55, 0.45), rough=0.38),
    'panel_dark': mat('PanellingDark', tex='dark_oak', tint=(0.45, 0.32, 0.25), rough=0.42),
    'table': mat('TableMahogany', tex='dark_oak', tint=(0.85, 0.5, 0.38), rough=0.18),
    'plaster': mat('PlasterWarm', tex='plaster_warm', rough=0.9, normal='n_plaster', normal_strength=0.6),
    'ceiling': mat('Ceiling', (0.8, 0.77, 0.7), rough=0.95),
    'trim': mat('Moulding', (0.82, 0.78, 0.68), rough=0.5),
    'leather': mat('LeatherOxblood', tex='leather_oxblood', rough=0.35, normal='n_leather', normal_strength=0.9),
    'leather_brown': mat('LeatherBrown', tex='leather_brown', rough=0.4, normal='n_leather', normal_strength=0.9),
    'velvet': mat('CurtainVelvet', (0.28, 0.04, 0.06), rough=0.85, normal='n_cloth', normal_strength=1.4),
    'brass': mat('Brass', (0.78, 0.6, 0.3), rough=0.28, metal=1.0),
    'gilt': mat('GiltFrame', (0.8, 0.6, 0.25), rough=0.35, metal=1.0),
    'silver': mat('Silver', (0.86, 0.86, 0.88), rough=0.18, metal=1.0),
    'glass': mat('Glass', (0.75, 0.82, 0.86), rough=0.04, alpha=0.15),
    'crystal': mat('Crystal', (0.9, 0.92, 0.95), rough=0.02, alpha=0.3),
    'whisky': mat('Whisky', (0.55, 0.25, 0.05), rough=0.1, alpha=0.75),
    'water': mat('Water', (0.8, 0.88, 0.95), rough=0.02, alpha=0.25),
    'paper': mat('Paper', (0.9, 0.88, 0.82), rough=0.9),
    'ink': mat('PenBlack', (0.02, 0.02, 0.03), rough=0.3),
    'grass': mat('ModelGrass', (0.12, 0.32, 0.1), rough=0.8),
    'white': mat('ModelWhite', (0.88, 0.87, 0.83), rough=0.6),
    'model_seats': mat('ClubPrimary', (0.05, 0.08, 0.22), rough=0.7),
    'model_roof': mat('ModelRoof', (0.55, 0.56, 0.58), rough=0.4),
    'leather_ball': mat('OldLeatherBall', (0.38, 0.2, 0.08), rough=0.55, normal='n_leather', normal_strength=1.0),
    'photo': mat('OldPhoto', tex='team_photo', rough=0.6),
    'bulb': mat('WarmBulb', emit=(1.0, 0.8, 0.55), strength=10.0),
    'picture_light': mat('PictureLight', emit=(1.0, 0.8, 0.5), strength=6.0),
    'window_view': mat('WindowView', emit_tex='window_night', strength=1.4),
    'papers_screen': mat('BoardPapers', (0.93, 0.91, 0.86), rough=0.85),
}
PORTRAITS = [mat(f'Portrait{i}', tex=f'portrait_{i}', rough=0.55) for i in range(1, 5)]

# ------------------------------------------------------------------------------------------------ shell
box('floor', (0, 0, -0.05), (W, D, 0.1), M['planks'])
box('carpet', (0, 0.1, 0.004), (3.9, 7.4, 0.008), M['carpet'])
for s in (-1, 1):
    box('carpet_border_long', (s * 1.88, 0.1, 0.006), (0.08, 7.3, 0.008), M['carpet_border'])
    box('carpet_border_end', (0, 0.1 + s * 3.63, 0.006), (3.8, 0.08, 0.008), M['carpet_border'])
box('ceiling', (0, 0, H + 0.05), (W, D, 0.1), M['ceiling'])
box('wall_west', (X0 - 0.05, 0, H / 2), (0.1, D, H), M['plaster'])
box('wall_east', (X1 + 0.05, 0, H / 2), (0.1, D, H), M['plaster'])
# North: the window, 3.8 m wide, sill 0.75, head 2.7.
WIN_W, SILL, HEAD = 3.8, 0.75, 2.7
side = (W - WIN_W) / 2
for s in (-1, 1):
    box('wall_north_side', (s * (WIN_W / 2 + side / 2), Y1 + 0.05, H / 2), (side, 0.1, H), M['plaster'])
box('wall_north_low', (0, Y1 + 0.05, SILL / 2), (WIN_W, 0.1, SILL), M['plaster'])
box('wall_north_head', (0, Y1 + 0.05, (HEAD + H) / 2), (WIN_W, 0.1, H - HEAD), M['plaster'])
# South: the door at x = 2.0, 1.0 x 2.2.
DOOR_X, DOOR_W, DOOR_H = 2.0, 1.0, 2.2
box('wall_south_w', ((X0 + DOOR_X - DOOR_W / 2) / 2, Y0 - 0.05, H / 2), (DOOR_X - DOOR_W / 2 - X0, 0.1, H), M['plaster'])
box('wall_south_e', ((X1 + DOOR_X + DOOR_W / 2) / 2, Y0 - 0.05, H / 2), (X1 - DOOR_X - DOOR_W / 2, 0.1, H), M['plaster'])
box('wall_south_head', (DOOR_X, Y0 - 0.05, (DOOR_H + H) / 2), (DOOR_W, 0.1, H - DOOR_H), M['plaster'])

# ------------------------------------------------------------------------------------------------ panelling
PANEL_TOP = 2.35


def frame(theta):
    """Wall frame: t along the wall, n into the room."""
    th = math.radians(theta)
    t = (math.cos(th), math.sin(th))
    n = (math.sin(th), -math.cos(th))
    return t, n


def panel_run(name, origin, theta, length, top=PANEL_TOP, bay=0.95, chair_rail=True):
    """Raised-and-fielded oak panelling from `origin` along the wall for `length` metres."""
    t, n = frame(theta)

    def at(u, v, z):
        return (origin[0] + t[0] * u + n[0] * v, origin[1] + t[1] * u + n[1] * v, z)
    rz = theta
    box(name + '_back', at(length / 2, 0.012, top / 2), (length, 0.024, top), M['panel_dark'], rz=rz)
    box(name + '_skirting', at(length / 2, 0.035, 0.09), (length, 0.03, 0.18), M['panel'], rz=rz, bevel=0.004)
    box(name + '_cap', at(length / 2, 0.045, top), (length + 0.02, 0.06, 0.07), M['panel'], rz=rz, bevel=0.01)
    rail = 0.92 if chair_rail and top > 1.2 else None
    if rail:
        box(name + '_rail', at(length / 2, 0.045, rail), (length, 0.05, 0.07), M['panel'], rz=rz, bevel=0.01)
    nb = max(1, round(length / bay))
    bw = length / nb
    for k in range(nb + 1):
        box(name + '_stile', at(k * bw, 0.03, (0.18 + top) / 2), (0.08, 0.028, top - 0.18), M['panel'], rz=rz)
    for k in range(nb):
        u = (k + 0.5) * bw
        rows = [(0.22, rail - 0.06), (rail + 0.08, top - 0.08)] if rail else [(0.22, top - 0.08)]
        for z0, z1 in rows:
            box(name + '_field', at(u, 0.03, (z0 + z1) / 2), (bw - 0.2, 0.022, z1 - z0 - 0.04), M['panel'], rz=rz,
                bevel=0.012)


panel_run('pan_west', (X0, Y0), 90, D)                        # west wall, faces +x
panel_run('pan_east', (X1, Y1), -90, D)                       # east wall, faces -x
panel_run('pan_south_w', (DOOR_X - DOOR_W / 2 - 0.12, Y0), 180, DOOR_X - DOOR_W / 2 - 0.12 - X0)
panel_run('pan_south_e', (X1, Y0), 180, X1 - DOOR_X - DOOR_W / 2 - 0.12)
panel_run('pan_north_w', (X0, Y1), 0, side - 0.12)
panel_run('pan_north_e', (WIN_W / 2 + 0.12, Y1), 0, side - 0.12)
panel_run('pan_north_low', (-WIN_W / 2, Y1), 0, WIN_W, top=SILL - 0.05, bay=0.95, chair_rail=False)
# Cornice and picture rail all round.
for nm, c, s in (('cornice_n', (0, Y1 - 0.04, H - 0.05), (W, 0.08, 0.1)), ('cornice_s', (0, Y0 + 0.04, H - 0.05), (W, 0.08, 0.1)),
                 ('cornice_w', (X0 + 0.04, 0, H - 0.05), (0.08, D, 0.1)), ('cornice_e', (X1 - 0.04, 0, H - 0.05), (0.08, D, 0.1))):
    box(nm, c, s, M['trim'], bevel=0.015)

# ------------------------------------------------------------------------------------------------ window and curtains
box('window_frame_top', (0, Y1 - 0.02, HEAD - 0.04), (WIN_W, 0.12, 0.08), M['panel_dark'], bevel=0.008)
box('window_frame_bottom', (0, Y1 - 0.02, SILL + 0.04), (WIN_W, 0.12, 0.08), M['panel_dark'], bevel=0.008)
for k in range(4):
    x = -WIN_W / 2 + 0.04 + k * (WIN_W - 0.08) / 3
    box('window_mullion', (x, Y1 - 0.02, (SILL + HEAD) / 2), (0.08, 0.12, HEAD - SILL), M['panel_dark'], bevel=0.008)
box('window_transom', (0, Y1 - 0.02, 2.2), (WIN_W, 0.1, 0.06), M['panel_dark'], bevel=0.006)
box('window_glass', (0, Y1 + 0.02, (SILL + HEAD) / 2), (WIN_W, 0.01, HEAD - SILL), M['glass'], uv=False)
box('window_sill', (0, Y1 - 0.12, SILL - 0.02), (WIN_W + 0.3, 0.3, 0.05), M['panel'], bevel=0.008)
plane('window_view', (0, Y1 + 2.5, 1.7), 9.0, 4.4, M['window_view'], rot=(90, 0, 0))
box('pelmet', (0, Y1 - 0.14, HEAD + 0.2), (WIN_W + 1.3, 0.16, 0.3), M['panel'], bevel=0.02)
for s in (-1, 1):  # drawn-back velvet curtains, gathered in folds, with brass tie-backs
    cx = s * (WIN_W / 2 + 0.25)
    for k in range(7):
        cyl('curtain_fold', (cx + (k - 3) * 0.075, Y1 - 0.16 - (k % 2) * 0.03, 1.47), 0.055, 2.9, M['velvet'], v=12)
    box('tieback', (cx, Y1 - 0.2, 1.05), (0.55, 0.06, 0.05), M['brass'], bevel=0.01)

# ------------------------------------------------------------------------------------------------ the door
for s in (-1, 1):
    box('door_architrave', (DOOR_X + s * (DOOR_W / 2 + 0.05), Y0 + 0.02, DOOR_H / 2), (0.1, 0.04, DOOR_H), M['panel'], bevel=0.006)
box('door_architrave_top', (DOOR_X, Y0 + 0.02, DOOR_H + 0.05), (DOOR_W + 0.2, 0.04, 0.1), M['panel'], bevel=0.006)
door = box('door', (DOOR_W / 2, 0, DOOR_H / 2), (DOOR_W - 0.02, 0.05, DOOR_H - 0.01), M['panel'], bevel=0.005)
for i, (zz, hh) in enumerate(((1.6, 0.85), (0.6, 0.8))):
    p = box(f'door_panel_{i}', (DOOR_W / 2, 0.03, zz), (DOOR_W - 0.28, 0.015, hh), M['panel_dark'], bevel=0.01)
    p.parent = door
hd = cyl('door_handle', (DOOR_W - 0.12, 0.07, 1.02), 0.014, 0.12, M['brass'], axis='Y')
hd.parent = door
door.location = (DOOR_X - DOOR_W / 2, Y0 + 0.03, 0)

# ------------------------------------------------------------------------------------------------ the table
TY, TL, TW, TOP = 0.2, 5.4, 1.5, 0.76
box('table_top', (0, TY, TOP - 0.03), (TW, TL, 0.06), M['table'], bevel=0.02)
box('table_apron', (0, TY, TOP - 0.11), (TW - 0.16, TL - 0.16, 0.1), M['table'])
for k, y in enumerate((TY - 1.8, TY, TY + 1.8)):  # three turned pedestals on splayed feet
    lathe(f'table_pedestal_{k}', [(0.0, 0.08), (0.11, 0.08), (0.13, 0.12), (0.08, 0.2), (0.07, 0.45), (0.1, 0.55),
                                  (0.09, 0.6), (0.12, 0.62), (0.0, 0.62)], (0, y, 0), M['table'])
    for a in (45, 135, 225, 315):
        r = math.radians(a)
        box(f'table_foot_{k}', (math.cos(r) * 0.28, y + math.sin(r) * 0.28, 0.05), (0.42, 0.08, 0.08), M['table'],
            rz=a, bevel=0.02)


# ------------------------------------------------------------------------------------------------ chairs
def board_chair(name, face_deg, loc, tall=False):
    """Buttoned leather board chair on castors; the head chairs are taller."""
    bh = 0.78 if tall else 0.6
    parts = [box(name + '_seat', (0, 0, 0.48), (0.58, 0.54, 0.12), M['leather'], bevel=0.035),
             box(name + '_back', (0, -0.27, 0.56 + bh / 2), (0.6, 0.12, bh), M['leather'], bevel=0.045)]
    for s in (-1, 1):
        parts.append(box(name + f'_arm_{s}', (s * 0.32, -0.02, 0.66), (0.1, 0.5, 0.16), M['leather'], bevel=0.035))
    for i in range(4):
        for j in range(2 if not tall else 3):
            parts.append(ball(name + f'_btn_{i}_{j}', (-0.2 + i * 0.133, -0.205, 0.72 + j * 0.17), (0.012, 0.008, 0.012),
                              M['leather'], 8))
    parts.append(cyl(name + '_post', (0, 0, 0.27), 0.03, 0.36, M['silver']))
    for a in range(5):
        r = math.radians(a * 72)
        parts.append(box(name + f'_leg_{a}', (math.cos(r) * 0.17, math.sin(r) * 0.17, 0.08), (0.34, 0.05, 0.035),
                         M['silver'], rz=a * 72))
        parts.append(ball(name + f'_castor_{a}', (math.cos(r) * 0.32, math.sin(r) * 0.32, 0.035), (0.03, 0.03, 0.03),
                          M['ink'], 10))
    return parent(parts, name, loc, face_deg)


# Poly Haven's tufted leather dining chair (CC0) round the table; board_chair above stays as the fallback.
def board_chair(name, face_deg, loc, tall=False):  # noqa: F811
    return K.ph_model('dining_chair_02', name, loc, face_deg)


for k, y in enumerate((-1.8, -0.6, 0.6, 1.8)):
    yy = TY + y
    board_chair(f'meshy_chair_w{k}', 90 + rnd.uniform(-6, 6), (-TW / 2 - 0.42, yy + rnd.uniform(-0.05, 0.05), 0))
    board_chair(f'meshy_chair_e{k}', -90 + rnd.uniform(-6, 6), (TW / 2 + 0.42, yy + rnd.uniform(-0.05, 0.05), 0))
board_chair('live_chair_owner', 180, (0, TY + TL / 2 + 0.5, 0), tall=True)  # empty unless the board called a review
board_chair('meshy_chair_coach', 4, (0.05, TY - TL / 2 - 0.62, 0), tall=True)

# Place settings: notepad, pen, water glass at each side seat; water jugs on silver trays.
for side_x in (-1, 1):
    for y in (-1.8, -0.6, 0.6, 1.8):
        yy = TY + y
        x = side_x * (TW / 2 - 0.25)
        box('notepad', (x, yy, TOP + 0.004), (0.21, 0.29, 0.008), M['paper'], rz=side_x * 90 + rnd.uniform(-5, 5))
        cyl('pen', (x - side_x * 0.13, yy + 0.08, TOP + 0.008), 0.005, 0.14, M['ink'], axis='Y')
        lathe('water_glass', [(0, 0), (0.032, 0), (0.035, 0.11), (0.033, 0.11), (0.03, 0.005), (0, 0.005)],
              (x + side_x * 0.02, yy - 0.2, TOP), M['crystal'], steps=16)
for y in (TY - 1.2, TY + 1.2):
    cyl('jug_tray', (0, y, TOP + 0.005), 0.16, 0.01, M['silver'], v=32)
    lathe('water_jug', [(0, 0), (0.07, 0), (0.08, 0.06), (0.06, 0.18), (0.05, 0.22), (0.055, 0.24), (0, 0.24)],
          (0, y, TOP + 0.01), M['crystal'], steps=20)
    lathe('jug_water', [(0, 0), (0.065, 0), (0.072, 0.06), (0.056, 0.15), (0, 0.15)], (0, y, TOP + 0.015), M['water'], steps=20)
# The coach's place: a leather folder and the board papers (the live surface for the offer / review card).
box('live_folder', (0.05, TY - TL / 2 + 0.3, TOP + 0.008), (0.5, 0.36, 0.014), M['leather_brown'], rz=-3, bevel=0.004)
plane('screen_board_papers', (0.06, TY - TL / 2 + 0.31, TOP + 0.017), 0.42, 0.3, M['papers_screen'], rot=(0, 0, -3))
cyl('coach_pen', (0.38, TY - TL / 2 + 0.3, TOP + 0.008), 0.006, 0.15, M['gilt'], axis='Y')
# The owner's place: a neat stack of papers and her reading glasses.
for k in range(5):
    box('live_owner_papers', (0, TY + TL / 2 - 0.3, TOP + 0.004 + k * 0.004), (0.3, 0.42, 0.003), M['paper'], rz=rnd.uniform(-3, 3))

# ------------------------------------------------------------------------------------------------ portraits
def portrait(name, x, y, theta, m, w=0.62, h=0.8):
    t, n = frame(theta)
    c = (x + n[0] * 0.04, y + n[1] * 0.04, 1.75)
    box(name + '_frame', c, (w + 0.16, 0.06, h + 0.16), M['gilt'], rz=theta, bevel=0.02)
    plane(name, (x + n[0] * 0.075, y + n[1] * 0.075, 1.75), w, h, m, rot=(90, 0, theta))
    box('light_' + name, (x + n[0] * 0.16, y + n[1] * 0.16, 1.75 + h / 2 + 0.17), (w * 0.8, 0.05, 0.04), M['picture_light'],
        rz=theta)
    box(name + '_lamp_arm', (x + n[0] * 0.1, y + n[1] * 0.1, 1.75 + h / 2 + 0.2), (0.04, 0.12, 0.03), M['brass'], rz=theta)


for k, y in enumerate((-2.4, 0.2, 2.8)):
    portrait(f'portrait_w{k}', X0, y, 90, PORTRAITS[(k * 2) % 4])
    portrait(f'portrait_e{k}', X1, y, -90, PORTRAITS[(k * 2 + 1) % 4])

# ------------------------------------------------------------------------------------------------ west: sideboard, glass case
SB_Y = -0.9
box('sideboard', (X0 + 0.27, SB_Y, 0.45), (0.5, 1.9, 0.8), M['table'], bevel=0.012)
box('sideboard_top', (X0 + 0.28, SB_Y, 0.865), (0.54, 1.96, 0.04), M['table'], bevel=0.012)
for k in range(3):
    yy = SB_Y - 0.6 + k * 0.6
    box('sideboard_door', (X0 + 0.525, yy, 0.47), (0.012, 0.54, 0.6), M['panel_dark'], bevel=0.008)
    cyl('sideboard_knob', (X0 + 0.54, yy + 0.2, 0.55), 0.015, 0.03, M['brass'], axis='X')
cyl('tray', (X0 + 0.3, SB_Y + 0.35, 0.89), 0.22, 0.012, M['silver'], v=32)
lathe('live_decanter', [(0, 0), (0.08, 0), (0.09, 0.05), (0.09, 0.14), (0.04, 0.2), (0.025, 0.26), (0.03, 0.27), (0, 0.27)],
      (X0 + 0.3, SB_Y + 0.35, 0.896), M['crystal'], steps=12)
lathe('live_decanter_whisky', [(0, 0), (0.075, 0), (0.085, 0.05), (0.085, 0.11), (0, 0.11)], (X0 + 0.3, SB_Y + 0.35, 0.9),
      M['whisky'], steps=12)
ball('decanter_stopper', (X0 + 0.3, SB_Y + 0.35, 1.19), (0.03, 0.03, 0.03), M['crystal'], 12)
for k in range(4):
    a = math.radians(k * 90 + 30)
    lathe('tumbler', [(0, 0), (0.035, 0), (0.038, 0.085), (0.035, 0.085), (0.032, 0.008), (0, 0.008)],
          (X0 + 0.3 + math.cos(a) * 0.13, SB_Y + 0.35 + math.sin(a) * 0.13, 0.896), M['crystal'], steps=14)
box('photo_frame_sb', (X0 + 0.2, SB_Y - 0.5, 1.02), (0.03, 0.32, 0.24), M['gilt'], rz=0, ry=-12)
plane('photo_sb', (X0 + 0.22, SB_Y - 0.5, 1.02), 0.27, 0.19, M['photo'], rot=(90, -12, -90))
# The glass case in the south-west corner: the club's oldest ball and its founding photo.
CX, CY = X0 + 0.5, Y0 + 0.75
box('case_stand', (CX, CY, 0.45), (0.55, 0.55, 0.9), M['table'], bevel=0.012)
box('case_base', (CX, CY, 0.92), (0.6, 0.6, 0.04), M['table'], bevel=0.01)
box('case_glass', (CX, CY, 1.24), (0.56, 0.56, 0.6), M['glass'], uv=False)
box('case_lid', (CX, CY, 1.555), (0.6, 0.6, 0.03), M['table'], bevel=0.008)
ball('old_ball', (CX + 0.06, CY + 0.05, 1.05), (0.11, 0.11, 0.11), M['leather_ball'], 20)
box('case_photo', (CX - 0.12, CY - 0.1, 1.08), (0.18, 0.02, 0.14), M['photo'], rz=35, rx=-15)

# ------------------------------------------------------------------------------------------------ east: the stadium model
MX, MY = X1 - 0.55, -0.9
box('model_plinth', (MX, MY, 0.42), (0.8, 1.3, 0.84), M['table'], bevel=0.015)
box('model_base', (MX, MY, 0.86), (0.78, 1.26, 0.03), M['panel_dark'], bevel=0.006)
box('live_model_pitch', (MX, MY, 0.878), (0.4, 0.66, 0.006), M['grass'])
for k in range(3):
    box('model_line', (MX, MY - 0.33 + k * 0.33, 0.882), (0.4, 0.004, 0.002), M['white'])
for s in (-1, 1):
    box('model_line', (MX + s * 0.2, MY, 0.882), (0.004, 0.66, 0.002), M['white'])
cyl('model_circle', (MX, MY, 0.881), 0.05, 0.002, M['white'], v=24)
cyl('model_circle_in', (MX, MY, 0.8815), 0.046, 0.002, M['grass'], v=24)
for k in range(4):  # the main stand (nearest the room), stepped, with its roof
    box('live_model_main_stand', (MX - 0.25 - k * 0.025, MY, 0.89 + k * 0.025), (0.03, 0.7, 0.05 + k * 0.05), M['model_seats'])
box('live_model_main_roof', (MX - 0.29, MY, 1.03), (0.13, 0.74, 0.008), M['model_roof'])
for k in range(3):  # the far stand: lower, no roof yet (a renovation adds one)
    box('live_model_far_stand', (MX + 0.24 + k * 0.025, MY, 0.89 + k * 0.02), (0.03, 0.66, 0.04 + k * 0.04), M['model_seats'])
for s in (-1, 1):  # the end terraces
    for k in range(2):
        box('live_model_end', (MX, MY + s * (0.375 + k * 0.025), 0.89 + k * 0.015), (0.4, 0.03, 0.03 + k * 0.03), M['model_seats'])
for sx in (-1, 1):
    for sy in (-1, 1):
        cyl('model_pylon', (MX + sx * 0.3, MY + sy * 0.43, 0.98), 0.004, 0.2, M['silver'], v=8)
        box('model_floodhead', (MX + sx * 0.3, MY + sy * 0.43, 1.085), (0.03, 0.02, 0.015), M['white'])

# ------------------------------------------------------------------------------------------------ ceiling: rose and chandelier
CY0 = TY
cyl('ceiling_rose', (0, CY0, H - 0.015), 0.32, 0.03, M['trim'], v=40, bevel=0.01)
cyl('chandelier_rod', (0, CY0, H - 0.4), 0.012, 0.75, M['brass'])
ball('chandelier_hub', (0, CY0, H - 0.8), (0.08, 0.08, 0.1), M['brass'], 16)
for k in range(6):
    a = math.radians(k * 60)
    x, y = math.cos(a) * 0.42, CY0 + math.sin(a) * 0.42
    box('chandelier_arm', (x / 2, (y + CY0) / 2, H - 0.82), (0.44, 0.02, 0.02), M['brass'], rz=k * 60)
    cyl('chandelier_cup', (x, y, H - 0.8), 0.03, 0.04, M['brass'], r2=0.045)
    ball('light_chandelier', (x, y, H - 0.73), (0.055, 0.055, 0.075), M['bulb'], 12)
# Brass wall sconces each side of the window.
for s in (-1, 1):
    box('light_sconce_plate', (s * (WIN_W / 2 + 0.75), Y1 - 0.03, 2.0), (0.1, 0.03, 0.16), M['brass'])
    ball('light_sconce', (s * (WIN_W / 2 + 0.75), Y1 - 0.15, 2.08), (0.05, 0.05, 0.07), M['bulb'], 12)

# ------------------------------------------------------------------------------------------------ export
K.merge_static()
K.export(OUT)

# ------------------------------------------------------------------------------------------------ previews (evening)
if PREVIEW:
    K.preview_setup((0.02, 0.03, 0.06), 0.4)
    K.light('floodlight_glow', 'AREA', (0, Y1 - 0.3, 1.8), 320, (0.55, 0.7, 1.0), size=3.6, rot=(math.radians(-90), 0, 0))
    for k in range(6):
        a = math.radians(k * 60)
        K.light(f'chandelier{k}', 'POINT', (math.cos(a) * 0.42, CY0 + math.sin(a) * 0.42, H - 0.78), 22, (1.0, 0.78, 0.5))
    for s in (-1, 1):
        K.light(f'sconce{s}', 'POINT', (s * (WIN_W / 2 + 0.75), Y1 - 0.3, 2.05), 20, (1.0, 0.72, 0.42))
        for y in (-2.4, 0.2, 2.8):
            K.light('picture', 'SPOT', (s * (W / 2 - 0.35), y, 2.4), 18, (1.0, 0.8, 0.55), spot=70,
                    rot=(0, math.radians(-s * 35), 0))
    K.light('fill', 'AREA', (0, 0, H - 0.1), 60, (1.0, 0.85, 0.7), size=5.0)
    pre = pathlib.Path(PREVIEW).resolve()
    K.shoot(f'{pre}_door.png', (0.45, Y0 + 0.35, 1.65), (0.0, Y1, 1.15), 17)
    K.shoot(f'{pre}_corner.png', (X1 - 0.35, Y1 - 0.4, 2.1), (-1.2, Y0 + 1.2, 0.85), 15)
