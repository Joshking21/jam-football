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


# ------------------------------------------------------------------------------------------------ the hung shirt
# One shirt mesh shared by all 30 lockers: a front-view outline (shoulders, drooping short sleeves, slight taper),
# filled by a constrained triangulation and inflated into a soft two-sided pillow with rounded edges; the lower
# half drapes in gentle folds. Local axes: x across, z up (0 = top of the hanger), y the thickness (+y = the back,
# which faces the room). The hanger hides inside except its hook.
from mathutils import Vector  # noqa: E402
from mathutils.geometry import delaunay_2d_cdt  # noqa: E402

SHIRT_TOP, SHIRT_T = 1.79, 0.026
_HALF = [(0.0, -0.045), (0.05, -0.04), (0.075, -0.025), (0.2, -0.07), (0.235, -0.085), (0.3, -0.21), (0.33, -0.27),
         (0.255, -0.305), (0.225, -0.24), (0.215, -0.32), (0.212, -0.5), (0.222, -0.69), (0.11, -0.7), (0.0, -0.705)]
_OUT = _HALF + [(-x, y) for x, y in reversed(_HALF[1:-1])]


def _resample(pts, step):
    out = []
    for k in range(len(pts)):
        a, b = Vector(pts[k]), Vector(pts[(k + 1) % len(pts)])
        n = max(1, int((b - a).length / step))
        out += [tuple(a.lerp(b, t / n)) for t in range(n)]
    return out


def _inside(x, y, poly):
    c = False
    for k in range(len(poly)):
        (x1, y1), (x2, y2) = poly[k], poly[k - 1]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            c = not c
    return c


def _edge_dist(x, y, poly):
    best = 9.0
    for k in range(len(poly)):
        a, b = Vector(poly[k - 1]), Vector(poly[k])
        ab, ap = b - a, Vector((x, y)) - a
        t = max(0.0, min(1.0, ap.dot(ab) / max(ab.length_squared, 1e-9)))
        best = min(best, (ap - ab * t).length)
    return best


def _drape(x, y):
    """Shared sideways offset (both faces): folds that grow toward the hem, a sag in the sleeves."""
    k = max(0.0, min(1.0, (-y - 0.34) / 0.3))
    f = 0.009 * k * k * (math.sin(x * 31 + 0.7) + 0.5 * math.sin(x * 57 + 2.1))
    if abs(x) > 0.22:
        f -= 0.012 * min(1.0, (abs(x) - 0.22) / 0.08)  # sleeves droop back toward the locker
    return f


def _shirt_mesh():
    rim = _resample(_OUT, 0.018)
    pts = list(rim)
    g = 0.03
    yy = -0.7
    while yy < -0.02:
        xx = -0.34 + (0.5 * g if int(round(yy / g)) % 2 else 0)
        while xx < 0.34:
            if _inside(xx, yy, _OUT) and _edge_dist(xx, yy, _OUT) > 0.6 * g:
                pts.append((xx, yy))
            xx += g
        yy += g
    n = len(rim)
    res = delaunay_2d_cdt([Vector(p) for p in pts], [(k, (k + 1) % n) for k in range(n)], [], 0, 1e-6)
    verts2, tris = res[0], [f for f in res[2] if _inside(sum(res[0][i].x for i in f) / 3, sum(res[0][i].y for i in f) / 3, _OUT)]
    used = sorted({i for f in tris for i in f})
    vs, front, back = [], {}, {}
    for i in used:
        x, y = verts2[i].x, verts2[i].y
        d = _edge_dist(x, y, _OUT)
        t = SHIRT_T * (1 - (1 - min(d / 0.06, 1.0)) ** 2)
        t *= 1.0 - 0.35 * max(0.0, min(1.0, (abs(x) - 0.2) / 0.1))  # sleeves thinner
        dr = _drape(x, y)
        if t < 1e-4:
            front[i] = back[i] = len(vs)
            vs.append((x, dr, y))
        else:
            back[i] = len(vs)
            vs.append((x, dr + t, y))
            front[i] = len(vs)
            vs.append((x, dr - t * 0.8, y))
    faces = [(back[a], back[b], back[c]) for a, b, c in tris] + [(front[c], front[b], front[a]) for a, b, c in tris]
    me = bpy.data.meshes.new('shirt_hung')
    # Blender local: x across, +y = the room side (the object's turn maps it inward), z up.
    me.from_pydata(vs, [], faces)
    me.validate()
    for poly in me.polygons:
        poly.use_smooth = True
    me.materials.append(M['shirt'])
    tmp = bpy.data.objects.new('tmp_uv', me)
    K.coll().objects.link(tmp)
    bpy.context.view_layer.objects.active = tmp
    tmp.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.uv.cube_project(cube_size=0.5)
    bpy.ops.object.mode_set(mode='OBJECT')
    bpy.data.objects.remove(tmp, do_unlink=True)
    return me


def _tube(name, pts, r, m, closed=False):
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    sp = cu.splines.new('POLY')
    sp.points.add(len(pts) - 1)
    for k, q in enumerate(pts):
        sp.points[k].co = (*q, 1)
    sp.use_cyclic_u = closed
    cu.bevel_depth, cu.bevel_resolution, cu.resolution_u = r, 2, 4
    ob = bpy.data.objects.new('tmp_tube', cu)
    K.coll().objects.link(ob)
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(ob, do_unlink=True)
    me.name = name
    me.materials.append(m)
    for poly in me.polygons:
        poly.use_smooth = True
    return me


def _collar_mesh():
    # A ribbed crew collar: an ellipse round the neck opening, lower at the front (the locker side).
    pts = []
    for k in range(28):
        a = 2 * math.pi * k / 28
        x, yy = 0.068 * math.cos(a), 0.024 * math.sin(a)  # yy > 0 = room side (back of the shirt)
        z = -0.03 - (0.022 if yy < 0 else 0.004) * abs(math.sin(a))
        pts.append((x, yy, z))
    return _tube('collar', pts, 0.008, M['shirt_trim'], closed=True)


def _hanger_mesh():
    # Hook over the rail, then a wooden shoulder bar inside the shirt (only the hook shows).
    hook = [(0, 0, -0.045), (0, 0.004, -0.01), (0, 0.011, 0.004)]
    hook += [(0, 0.011 * math.cos(t), 0.01 + 0.011 * math.sin(t)) for t in [math.pi * 1.25 * k / 10 for k in range(1, 11)]]
    return _tube('hanger_hook', hook, 0.0025, M['steel'])


SHIRT, COLLAR, HANGER = _shirt_mesh(), _collar_mesh(), _hanger_mesh()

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
        # Rail across the locker; a wooden hanger hooked over it; the shirt hangs from the back (number to the room).
        rx_, rz_ = at(u, 0.09)
        B('locker_rail', rx_, rz_, 1.8, w - 0.04, 0.012, 0.012, M['steel'], rz=rz)
        sx, sz = at(u, 0.09)
        o = bpy.data.objects.new('hanger', HANGER)
        K.coll().objects.link(o)
        o.location = P(sx, sz, SHIRT_TOP)
        o.rotation_euler = (0, 0, math.radians(-rz))
        for nm, data in ((f'live_shirt_{i}', SHIRT), (f'live_shirt_{i}_collar', COLLAR)):
            o = bpy.data.objects.new(nm, data)
            K.coll().objects.link(o)
            o.location = P(sx, sz, SHIRT_TOP)
            o.rotation_euler = (0, 0, math.radians(-rz))
        nx, nz = at(u, 0.09 + SHIRT_T + 0.004)
        plane(f'live_number_{i}', P(nx, nz, SHIRT_TOP - 0.3), 0.24, 0.24, M['number'], rot=(90, 0, -rz + 180))
        # Boots under the bench, sometimes a towel on it.
        bc = rnd.choice(BOOTS)
        for s in (-0.07, 0.07):
            ux, uz = at(u + s, DEPTH + 0.15)
            B('boot', ux, uz, 0.05, 0.09, 0.27, 0.09, bc, rz=rz + 90, bevel=0.02)
        if rnd.random() < 0.35:
            tx, tz = at(u + 0.08, DEPTH + 0.24)
            B('towel', tx, tz, 0.48, 0.36, 0.3, 0.04, M['towel'], rz=rz + rnd.uniform(-15, 15), bevel=0.015)


# West wall (x 0): 11 lockers from the front corner back; back wall (z 11.5): 8; east wall (x 8): 11 from the back.
# The west run starts 1.5 m in from the doors so the way in is clear (playtest 18 Dec, ref 11).
locker_run((X0, 3.0), (0, 1), (1, 0), 11, 8.4, 0)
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
# Hamper and crates stand off the doorway (>= 1.5 m clear of the opening).
B('kit_hamper', 7.2, 2.05, 0.36, 0.85, 0.55, 0.72, M['wicker'], bevel=0.03)
B('hamper_towels', 7.2, 2.05, 0.74, 0.75, 0.45, 0.08, M['towel'], bevel=0.03)
# Two Poly Haven plastic crates (CC0) side by side, scaled so the bottles stand on their rims.
for k, x in enumerate((4.63, 4.98)):
    K.ph_model('plastic_crate_01', f'bottle_crate_{k}', P(x, 2.0, 0), 0, orient='native', height=0.3)
for k in range(8):
    cyl('live_bottle', P(4.58 + (k % 4) * 0.15, 1.92 + (k // 4) * 0.16, 0.42), 0.035, 0.25, M['bottle'], v=12)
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
