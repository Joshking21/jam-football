"""Build the matchday staff round the pitch from the Meshy people (stadium pass, 16 Dec).

For each role: the rigged Meshy figure (tests-ai/M-<src>/<src>_rigged.glb), cut down to a web budget (decimated,
512 px JPEG textures, "mixamorig:" stripped), with idle clips keyed here so nobody stands like a cut-out:
weight shifts, breathing, head turns, and a reaction clip or two the game blends to (a goal, a shot).

  blender -b --factory-startup -P tools/blender/build_pitchside.py -- <out_dir> [role ...]
  PREVIEW=<dir>: also render a still of every clip at a few frames (for checking poses by eye).

Output: <out_dir>/<role>.glb  (public/assets/models/pitchside/)
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(argv[0]) if argv else os.path.abspath('pitchside')
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
PREVIEW = os.environ.get('PREVIEW')
TRIS = int(os.environ.get('TRIS', '7000'))
TEX = int(os.environ.get('TEX', '512'))
FPS = 30
MESHY = os.environ.get('MESHY_DIR', os.path.join(ROOT, 'tests-ai'))  # gitignored: set it from a worktree
os.makedirs(OUT, exist_ok=True)

X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)
F = -1.0  # rig faces -Y: F * deg swings a hanging limb forward; -F * deg leans the spine forward


# ---------------------------------------------------------------- posing helpers (as in build_crowd_sheet.py)

def world_rot(pb, name, *turns):
    """Turn a bone by (axis, degrees) pairs given in armature space, applied right to left (on top of rest)."""
    b = pb[name]
    r = b.bone.matrix_local.to_quaternion()
    q = Quaternion()
    for axis, deg in turns:
        q = q @ Quaternion(Vector(axis), math.radians(deg))
    b.rotation_mode = 'QUATERNION'
    b.rotation_quaternion = r.inverted() @ q @ r


def reset(pb):
    for b in pb:
        b.rotation_mode = 'QUATERNION'
        b.rotation_quaternion = (1, 0, 0, 0)
        b.location = (0, 0, 0)


def set_arm(pb, side, down=45.0, fwd=0.0, elbow=0.0, inward=0.0):
    """down: from the A-pose toward the body (negative raises); fwd: swing forward; elbow: forearm bends
    forward/up; inward: forearm turns across the body."""
    sgn = 1 if side == 'Left' else -1
    world_rot(pb, f'{side}Arm', (X, F * fwd), (Y, sgn * down))
    world_rot(pb, f'{side}ForeArm', (Z, -sgn * inward), (X, F * elbow))


def stand(pb, sway=0.0, breath=0.0, look=0.0, nod=0.0, lean=0.0):
    """Standing, weight on one leg (sway > 0: on the left), chest rising with the breath, head turned by look."""
    reset(pb)
    world_rot(pb, 'Hips', (Y, sway * 2.0))
    world_rot(pb, 'LeftUpLeg', (Y, -sway * 2.0), (X, F * 1.5))
    world_rot(pb, 'RightUpLeg', (Y, -sway * 2.0), (X, F * -1.0))
    if sway > 0:
        world_rot(pb, 'RightLeg', (X, -F * 6 * sway))
    elif sway < 0:
        world_rot(pb, 'LeftLeg', (X, F * 6 * sway))
    world_rot(pb, 'Spine', (Y, -sway * 1.4), (X, -F * lean * 0.5))
    world_rot(pb, 'Spine1', (X, -F * (breath + lean * 0.3)))
    world_rot(pb, 'Spine2', (X, -F * breath * 0.6))
    world_rot(pb, 'Neck', (Z, look * 0.4), (X, F * nod * 0.4))
    world_rot(pb, 'Head', (Z, look * 0.6), (X, F * nod * 0.6), (Y, sway * -1.2))


def sit(pb, lean=0.0, breath=0.0, look=0.0, nod=0.0, spread=8.0):
    """On a low stool (~0.45 m: the game lowers the figure by the drop the clip names)."""
    reset(pb)
    for side, sgn in (('Left', 1), ('Right', -1)):
        world_rot(pb, f'{side}UpLeg', (Z, sgn * spread), (X, F * 88))
        world_rot(pb, f'{side}Leg', (X, -F * 84))
        world_rot(pb, f'{side}Foot', (X, F * 6))
    world_rot(pb, 'Spine', (X, -F * lean * 0.6))
    world_rot(pb, 'Spine1', (X, -F * (lean * 0.4 + breath)))
    world_rot(pb, 'Spine2', (X, -F * breath * 0.6))
    world_rot(pb, 'Neck', (Z, look * 0.4), (X, F * nod * 0.4))
    world_rot(pb, 'Head', (Z, look * 0.6), (X, F * nod * 0.6))


def wave(t):
    return math.sin(t * 2 * math.pi)


# ---------------------------------------------------------------- the clips: fn(pb, phase 0..1) and length (s)
# Every clip loops: its pose at phase 1 equals phase 0 (each term is a whole number of sine periods).

def arms_clasped(pb):  # hands together in front, low (stewards, the away manager)
    set_arm(pb, 'Left', 40, 2, 52, 72)
    set_arm(pb, 'Right', 40, 2, 52, 72)


def arms_folded(pb):  # standing: forearms level across the chest (the seated crowd's values reach the chin)
    set_arm(pb, 'Left', 46, 4, 62, 88)
    set_arm(pb, 'Right', 46, 8, 60, 88)


def arms_hang(pb, swing=0.0):
    set_arm(pb, 'Left', 41, 4 + swing, 14)
    set_arm(pb, 'Right', 41, 4 - swing, 14)


def c_steward_watch(pb, t):  # facing the crowd, scanning the rows slowly
    stand(pb, sway=wave(t) * 1.0, breath=wave(t * 4) * 1.0, look=wave(t) * 28 + wave(t * 3) * 6, nod=-3)
    arms_clasped(pb)


def c_steward_easy(pb, t):  # hands loose, weight shifting, the odd glance down the touchline
    stand(pb, sway=-wave(t) * 1.0, breath=wave(t * 3) * 1.0, look=wave(t * 2) * 40, nod=wave(t) * 4)
    arms_hang(pb, wave(t * 2) * 4)


def camera_up(pb):  # both hands at the face holding a camera, elbows out
    set_arm(pb, 'Right', 34, 50, 112, 72)
    set_arm(pb, 'Left', 38, 46, 108, 80)


def c_photo_shoot(pb, t):  # sat on a stool behind the goal line, camera to the eye, tracking play
    sit(pb, lean=14, breath=wave(t * 3) * 0.6, look=wave(t) * 14, nod=6)
    camera_up(pb)
    world_rot(pb, 'Spine2', (Z, wave(t) * 10), (X, -F * 2))


def c_photo_rest(pb, t):  # camera down on the knee, looking at the screen on the back, then up at the play
    sit(pb, lean=22, breath=wave(t * 3) * 0.8, look=wave(t) * 20, nod=10 + wave(t * 2) * 10)
    set_arm(pb, 'Right', 44, 22, 42, 40)
    set_arm(pb, 'Left', 44, 20, 44, 48)


def c_ballboy_sit(pb, t):  # on the stool, elbows on knees, watching
    sit(pb, lean=26, breath=wave(t * 4) * 0.8, look=wave(t) * 22, nod=-8, spread=12)
    set_arm(pb, 'Left', 42, 30, 28, 34)
    set_arm(pb, 'Right', 42, 30, 28, 34)


def clap_arms(pb, k):  # k 0..1: apart -> together
    inward = 30 + 20 * k
    set_arm(pb, 'Left', 40, 34, 64, inward)
    set_arm(pb, 'Right', 40, 34, 64, inward)


def c_ballboy_clap(pb, t):
    sit(pb, lean=12, breath=0, look=wave(t) * 8, nod=-6, spread=12)
    clap_arms(pb, 0.5 + 0.5 * wave(t * 8))


def c_mascot_wave(pb, t):  # bouncing on the spot, both arms waving the crowd up
    stand(pb, sway=wave(t * 2) * 2.5, breath=wave(t * 4) * 3, look=wave(t) * 25, nod=-4)
    up = 0.5 + 0.5 * wave(t * 4)
    set_arm(pb, 'Left', -70 - 30 * up, 10, 20 + 20 * up)
    world_rot(pb, 'LeftForeArm', (Y, -20 - 25 * up))
    set_arm(pb, 'Right', -70 - 30 * (1 - up), 10, 20 + 20 * (1 - up))
    world_rot(pb, 'RightForeArm', (Y, 20 + 25 * (1 - up)))


def c_mascot_clap(pb, t):
    stand(pb, sway=wave(t * 2) * 2.0, breath=wave(t * 8) * 2, look=wave(t) * 15, lean=4)
    clap_arms(pb, 0.5 + 0.5 * wave(t * 8))


def c_coach_watch(pb, t):  # arms folded at the edge of the technical area, weight shifting, following play
    stand(pb, sway=wave(t) * 1.0, breath=wave(t * 3) * 1.0, look=wave(t * 2) * 26, nod=2)
    arms_folded(pb)


def c_coach_shout(pb, t):  # leaning in, right arm out at the pitch, left hand cupped by the mouth
    stand(pb, sway=0.6, breath=wave(t * 4) * 1.5, look=wave(t) * 10, nod=-6, lean=10 + wave(t * 2) * 3)
    set_arm(pb, 'Right', 30 + wave(t * 2) * 6, 80, 14, 10)
    set_arm(pb, 'Left', 41, 6, 18)


def c_coach_clap(pb, t):  # standing clap at the chest
    stand(pb, sway=wave(t) * 1.0, breath=0, look=wave(t) * 10, lean=3)
    k = 0.5 + 0.5 * wave(t * 6)
    set_arm(pb, 'Left', 42, 22, 58, 40 + 22 * k)
    set_arm(pb, 'Right', 42, 22, 58, 40 + 22 * k)


def c_manager_watch(pb, t):  # the away manager: hands clasped, stiller, now and then a word to the bench
    stand(pb, sway=-wave(t) * 0.8, breath=wave(t * 3) * 1.0, look=wave(t) * 30 + wave(t * 2) * 8, nod=1)
    arms_clasped(pb)


def c_grounds_watch(pb, t):  # hands together, the groundsman watches his pitch get churned up
    stand(pb, sway=wave(t) * 1.2, breath=wave(t * 3) * 1.0, look=wave(t) * 18, nod=wave(t * 2) * 5)
    arms_clasped(pb)  # his rig folds arms up to the shoulders



# The players in the tunnel line-up before kick-off (club walk, matchday). Their A-pose is wider than the staff's:
# the staff's hang crosses their hands in front of the shorts, so they hang less far, by the thighs.
HANG = {'down': 30}  # the stocky rig's arms start further forward and in: he hangs less again (set per role below)


def player_hang(pb, swing=0.0):
    set_arm(pb, 'Left', HANG['down'], 3 + swing, 10)
    set_arm(pb, 'Right', HANG['down'], 3 - swing, 10)


def c_player_wait(pb, t):  # still, facing the pitch, weight shifting, the odd look along the line
    stand(pb, sway=wave(t) * 1.2, breath=wave(t * 4) * 1.6, look=wave(t) * 10 + wave(t * 3) * 4, nod=-2)
    player_hang(pb, wave(t * 2) * 2)


def c_player_loose(pb, t):  # shaking the arms out, rolling the weight foot to foot
    stand(pb, sway=wave(t * 2) * 2.2, breath=wave(t * 4) * 2.0, look=wave(t) * 18, nod=wave(t * 2) * 4)
    player_hang(pb, wave(t * 8) * 9)
    world_rot(pb, 'LeftForeArm', (X, F * (8 + 6 * wave(t * 8))))
    world_rot(pb, 'RightForeArm', (X, F * (8 - 6 * wave(t * 8))))


def c_player_clap(pb, t):  # geeing the line up: claps at the chest, a look back down the tunnel
    stand(pb, sway=wave(t) * 1.5, breath=wave(t * 4) * 2.0, look=wave(t) * 30, lean=3)
    clap_arms(pb, 0.5 + 0.5 * wave(t * 6))


def c_fan_wait(pb, t):  # in the plaza before the game: weight shifting, chatting, looking about
    stand(pb, sway=wave(t) * 1.6, breath=wave(t * 4) * 1.4, look=wave(t) * 26 + wave(t * 3) * 6, nod=wave(t * 2) * 3)
    player_hang(pb, wave(t * 2) * 3)


def c_fan_cheer(pb, t):  # the bus is in: arms up and down, a little bounce
    stand(pb, sway=wave(t * 2) * 2.0, breath=wave(t * 4) * 2.4, look=wave(t) * 12, nod=-5)
    up = 0.5 + 0.5 * wave(t * 4)
    set_arm(pb, 'Left', -60 - 40 * up, 14, 18 + 16 * up)
    set_arm(pb, 'Right', -60 - 40 * up, 14, 18 + 16 * up)


ROLES = {
    # role: (Meshy source, [(clip, fn, seconds)], extra)
    'steward': ('staff-steward', [('Watch', c_steward_watch, 9.0), ('Easy', c_steward_easy, 7.0)], {'walk': True}),
    'photographer': ('staff-photographer', [('Shoot', c_photo_shoot, 6.0), ('Rest', c_photo_rest, 8.0)],
                     {'camera': 'Shoot'}),
    'ballboy': ('staff-ballboy', [('Sit', c_ballboy_sit, 7.0), ('Clap', c_ballboy_clap, 2.0)], {}),
    'mascot': ('staff-mascot', [('Wave', c_mascot_wave, 4.0), ('Clap', c_mascot_clap, 2.0)], {}),
    'coach': ('staff-tracksuit', [('Watch', c_coach_watch, 8.0), ('Shout', c_coach_shout, 3.0),
                                  ('Clap', c_coach_clap, 2.0)], {}),
    'manager': ('staff-suit-man', [('Watch', c_manager_watch, 9.0), ('Clap', c_coach_clap, 2.0)], {'walk': True}),
    'ceo': ('staff-suit-woman', [('Watch', c_manager_watch, 9.0), ('Clap', c_coach_clap, 2.0)], {'walk': True}),
    'groundsman': ('staff-groundsman', [('Watch', c_grounds_watch, 10.0)], {'walk': True}),
    # Fans in the front plaza on matchday (the Meshy fans, tests-ai/M-fan-*).
    'fan_lad': ('fan-lad', [('Wait', c_fan_wait, 9.0), ('Cheer', c_fan_cheer, 2.0), ('Clap', c_coach_clap, 2.0)], {}),
    'fan_dad': ('fan-dad', [('Wait', c_fan_wait, 10.0), ('Cheer', c_fan_cheer, 2.0), ('Clap', c_coach_clap, 2.0)], {}),
    'fan_woman30': ('fan-woman30', [('Wait', c_fan_wait, 9.0), ('Cheer', c_fan_cheer, 2.0),
                                    ('Clap', c_coach_clap, 2.0)], {}),
    'player_slim': ('player-slim', [('Wait', c_player_wait, 9.0), ('Loose', c_player_loose, 4.0),
                                    ('Clap', c_player_clap, 3.0)], {}),
    'player_stocky': ('player-stocky', [('Wait', c_player_wait, 10.0), ('Loose', c_player_loose, 4.0),
                                        ('Clap', c_player_clap, 3.0)], {}),
    'player_keeper': ('player-keeper', [('Wait', c_player_wait, 9.0), ('Loose', c_player_loose, 4.0),
                                        ('Clap', c_player_clap, 3.0)], {}),
}
# Static props (no rig): Meshy source, triangle budget, real height in metres.
PROPS = {
    'tvcamera': ('prop-tvcamera', 4000, 1.9),
    'physiobag': ('prop-physiobag', 2500, 0.42),
    'hamper': ('prop-hamper', 3000, 0.62),
    'cat': ('prop-cat', 3000, 0.17),
    # The office tactics table's cabinet: its top frame fitted to the office build's bezel (2.24 x 1.72 m, top 0.835)
    'tactable': ('prop-tactable', 4000, 0.835),
    # The press room's conference chair (the reporters' rows; models/press/presschair.glb): 0.86 m to the back's top.
    'presschair': ('prop-presschair', 2000, 0.86),
    # Season props (models/props): the league trophy, monthly awards, the office desk phone, the title-night
    # champagne bucket and the boardroom case folio (FA cases, contract signing). Real heights in metres.
    'leaguecup': ('prop-leaguecup', 6000, 0.62),
    'potm': ('prop-potm', 2500, 0.26),
    'motm': ('prop-motm', 2500, 0.29),
    'deskphone': ('prop-deskphone', 2500, 0.12),
    'champagne': ('prop-champagne', 3500, 0.5),
    'folio': ('prop-folio', 2000, 0.03),
    # Playtest polish brief (18 Dec): the groundsman's cylinder mower (1.0 m to the handlebar) and the training kit
    # (free-kick mannequins 1.8 m, ball bag, hurdles), split into one node per item left to right (item_0..).
    'mower': ('M-mower', 4000, 1.0),
    'trainpack': ('M-trainpack', 6000, 1.8),  # the office cat, curled up asleep on the desk (built into models/office)
}
SEL = argv[1:] or list(ROLES) + [p for p in PROPS if p not in ('cat', 'tactable', 'presschair', 'leaguecup', 'potm', 'motm', 'deskphone', 'champagne', 'folio', 'mower', 'trainpack')]


def split_items(mesh):
    """One object per item standing side by side (loose parts grouped where their x ranges overlap), each with
    its origin at its own base centre and named item_<k> from left (-x) to right."""
    bpy.ops.object.select_all(action='DESELECT')
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = mesh
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.separate(type='LOOSE')
    bpy.ops.object.mode_set(mode='OBJECT')
    parts = [o for o in bpy.context.selected_objects if o.type == 'MESH']
    def rng(o):
        xs = [(o.matrix_world @ v.co).x for v in o.data.vertices]
        return min(xs), max(xs), len(o.data.vertices)
    info = sorted(((rng(o), o) for o in parts), key=lambda t: t[0][0])
    groups = []
    for (x0, x1, n), o in info:
        if n < 12:  # crumbs
            bpy.data.objects.remove(o, do_unlink=True)
            continue
        if groups and x0 < groups[-1][1] - 0.02:
            groups[-1][1] = max(groups[-1][1], x1)
            groups[-1][2].append(o)
        else:
            groups.append([x0, x1, [o]])
    for k, (_, _, objs) in enumerate(groups):
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        if len(objs) > 1:
            bpy.ops.object.join()
        ob = bpy.context.view_layer.objects.active
        ws = [ob.matrix_world @ v.co for v in ob.data.vertices]
        c = Vector(((max(w.x for w in ws) + min(w.x for w in ws)) / 2, (max(w.y for w in ws) + min(w.y for w in ws)) / 2,
                    min(w.z for w in ws)))
        for v in ob.data.vertices:
            v.co = ob.matrix_world.inverted() @ ((ob.matrix_world @ v.co) - c)
        ob.location = c
        ob.name = f'item_{k}'
        hs = [w.z for w in ws]
        print(f'  item_{k}: {len(ob.data.vertices)} verts, {max(w.x for w in ws) - min(w.x for w in ws):.2f} m wide, '
              f'{max(hs) - min(hs):.2f} m tall')
    bpy.ops.object.select_all(action='SELECT')


def build_prop(name):
    src, budget, height = PROPS[name]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    objs = import_glb(os.path.join(MESHY, f'M-{src}', f'{src}.glb'))
    meshes = [o for o in objs if o.type == 'MESH']
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    mesh = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    tris = sum(len(p.vertices) - 2 for p in mesh.data.polygons)
    if tris > budget:
        mod = mesh.modifiers.new('dec', 'DECIMATE')
        mod.ratio = budget / tris
        bpy.ops.object.modifier_apply(modifier='dec')
    # Real size, standing on the ground at the origin.
    zs = [v.co.z for v in mesh.data.vertices]
    k = height / (max(zs) - min(zs))
    mesh.scale = (k, k, k)
    bpy.ops.object.transform_apply(scale=True)
    if name == 'tactable':
        # Stretch so the top frame (the highest 3 cm: no trays) is exactly the bezel's size; centre on the frame.
        # Depth: the whole model's (the trays only stick out at the ends). Length: the frame's long edges, i.e. the
        # top 15 cm away from the middle of the depth (the trays sit in the middle of each end).
        vs = [v.co for v in mesh.data.vertices]
        y0, y1 = min(c.y for c in vs), max(c.y for c in vs)
        ym, yd = (y0 + y1) / 2, y1 - y0
        zt = max(c.z for c in vs) - 0.15
        edge = [c for c in vs if c.z > zt and abs(c.y - ym) > 0.38 * yd]
        fx = 2.24 / (max(c.x for c in edge) - min(c.x for c in edge))
        fy = 1.72 / yd
        mesh.scale = (fx, fy, 1)
        bpy.ops.object.transform_apply(scale=True)
        vs = [v.co for v in mesh.data.vertices]
        edge = [c for c in vs if c.z > zt and abs(c.y - ym * fy) > 0.38 * 1.72]
        top = edge
        cx = (max(c.x for c in top) + min(c.x for c in top)) / 2
        cy = (max(c.y for c in top) + min(c.y for c in top)) / 2
        zmin = min(v.co.z for v in mesh.data.vertices)
        for v in mesh.data.vertices:
            v.co -= Vector((cx, cy, zmin))
        print('  tactable fit', round(fx, 3), round(fy, 3))
    xs = [v.co.x for v in mesh.data.vertices]
    ys = [v.co.y for v in mesh.data.vertices]
    zs = [v.co.z for v in mesh.data.vertices]
    off = Vector(((max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2, min(zs))) if name != 'tactable' else Vector()
    for v in mesh.data.vertices:
        v.co -= off
    for img in bpy.data.images:
        if img.size[0] > TEX:
            img.scale(TEX, TEX)
    mesh.name = name
    if name == 'trainpack':
        split_items(mesh)
    out = os.path.join(OUT, f'{name}.glb')
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_yup=True,
                              export_image_format='JPEG', export_jpeg_quality=82)
    print('WROTE', name, os.path.getsize(out) // 1024, 'KB', sum(len(p.vertices) - 2 for p in mesh.data.polygons), 'tris')


# ---------------------------------------------------------------- build

def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def _fcurves(act):
    try:
        if len(act.fcurves):
            return list(act.fcurves)
    except AttributeError:
        pass
    out = []
    for layer in act.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                out += list(bag.fcurves)
    return out


def import_walk(arm, src):
    """Meshy's own walk cycle for this rig (the *_walking.glb the rig task returned), in place: the hips' travel
    is taken out (detrended), the bob and sway kept. The game moves the figure along its path."""
    before = set(bpy.data.actions)
    objs = import_glb(os.path.join(MESHY, f'M-{src}', f'{src}_walking.glb'))
    new = [a for a in bpy.data.actions if a not in before]
    act = max(new, key=lambda a: len(_fcurves(a)))
    for o in objs:
        bpy.data.objects.remove(o, do_unlink=True)
    for a in new:
        if a is not act:
            bpy.data.actions.remove(a)
    act.name = 'Walk'
    act.use_fake_user = True
    for fc in _fcurves(act):
        fc.data_path = fc.data_path.replace('mixamorig:', '').replace('mixamorig_', '')
        if fc.data_path.endswith('.location') and '"Hips"' not in fc.data_path:
            continue
        if fc.data_path.endswith('"Hips"].location') and len(fc.keyframe_points) > 1:
            k0, k1 = fc.keyframe_points[0], fc.keyframe_points[-1]
            (f0, v0), (f1, v1) = k0.co, k1.co
            for kp in fc.keyframe_points:
                d = (v1 - v0) * (kp.co[0] - f0) / max(f1 - f0, 1e-6)
                kp.co[1] -= d
                kp.handle_left[1] -= d
                kp.handle_right[1] -= d
    print('  walk clip', act.frame_range[:], len(_fcurves(act)), 'curves')
    return act


def key_clip(arm, name, fn, seconds):
    pb = arm.pose.bones
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    arm.animation_data.action = act
    n = max(4, round(seconds * 2))  # a key every half second; Bezier in between
    for k in range(n + 1):
        fn(pb, k / n)
        for b in pb:
            b.keyframe_insert('rotation_quaternion', frame=1 + round(k / n * seconds * FPS))
    return act


def add_camera(arm, mesh, clip_fn):
    """A camera body + lens, weighted to the right hand, placed where the hands are in the Shoot pose."""
    pb = arm.pose.bones
    clip_fn(pb, 0.0)
    bpy.context.view_layer.update()
    hand = pb['RightHand']
    other = pb['LeftHand']
    centre = arm.matrix_world @ ((hand.head + other.head) / 2)
    # In world space: body 0.14 x 0.10 x 0.09, lens forward (-Y: the way the figure faces), at the hands.
    import bmesh
    bm = bmesh.new()
    body = bmesh.ops.create_cube(bm, size=1.0)['verts']
    bmesh.ops.scale(bm, vec=(0.15, 0.09, 0.10), verts=body)
    lens = bmesh.ops.create_cone(bm, cap_ends=True, segments=12, radius1=0.04, radius2=0.045, depth=0.16)['verts']
    bmesh.ops.rotate(bm, verts=lens, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(90), 3, 'X'))
    bmesh.ops.translate(bm, verts=lens, vec=(0, -0.12, 0))
    bmesh.ops.translate(bm, verts=bm.verts, vec=centre + Vector((0, -0.10, 0.02)))
    # Back to the rest pose: undo the hand's pose deformation so the skin puts it back here when posed.
    deform = arm.matrix_world @ hand.matrix @ hand.bone.matrix_local.inverted() @ arm.matrix_world.inverted()
    inv = mesh.matrix_world.inverted() @ deform.inverted()
    for v in bm.verts:
        v.co = inv @ v.co
    me = bpy.data.meshes.new('camera')
    bm.to_mesh(me)
    bm.free()
    cam = bpy.data.objects.new('camera', me)
    bpy.context.scene.collection.objects.link(cam)
    cam.matrix_world = mesh.matrix_world
    mat = bpy.data.materials.new('CameraBody')
    mat.use_nodes = True
    mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.03, 0.03, 0.035, 1)
    mat.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.45
    me.materials.append(mat)
    vg = cam.vertex_groups.new(name='RightHand')
    vg.add([v.index for v in me.vertices], 1.0, 'REPLACE')
    reset(pb)
    bpy.ops.object.select_all(action='DESELECT')
    cam.select_set(True)
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = mesh
    bpy.ops.object.join()


def preview(arm, meshes, role, clips):
    scene = bpy.context.scene
    cam_d = bpy.data.cameras.new('pc')
    cam_d.type = 'ORTHO'
    cam_d.ortho_scale = 2.3
    cam = bpy.data.objects.new('pc', cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam
    sun_d = bpy.data.lights.new('sun', 'SUN')
    sun_d.energy = 3.0
    sun = bpy.data.objects.new('sun', sun_d)
    sun.rotation_euler = (math.radians(50), 0, math.radians(-30))
    scene.collection.objects.link(sun)
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.5, 0.52, 0.55, 1)
    scene.world = world
    scene.render.resolution_x, scene.render.resolution_y = 300, 330
    scene.render.engine = next(n for n in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT', 'CYCLES')
                               if n in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items.keys())
    scene.view_settings.view_transform = 'Standard'
    for name, fn, secs in clips:
        for ph in (0.0, 0.25, 0.5):
            fn(arm.pose.bones, ph)
            bpy.context.view_layer.update()
            for view, ang in (('front', 0), ('side', 90)):
                a = math.radians(ang)
                cam.location = (8 * math.sin(a), -8 * math.cos(a), 1.0)
                cam.rotation_euler = (math.radians(90), 0, a)
                scene.render.filepath = os.path.join(PREVIEW, f'{role}_{name}_{int(ph * 100):02d}_{view}.png')
                bpy.ops.render.render(write_still=True)


for role in SEL:
    if role in PROPS:
        build_prop(role)
        continue
    src, clips, extra = ROLES[role]
    HANG['down'] = 18 if role == 'player_stocky' else 30
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS
    objs = import_glb(os.path.join(MESHY, f'M-{src}', f'{src}_rigged.glb'))
    arm = next(o for o in objs if o.type == 'ARMATURE')
    for o in objs:
        if o.type == 'MESH' and o.parent != arm:  # bone display shapes the importer adds
            bpy.data.objects.remove(o, do_unlink=True)
    meshes = [o for o in bpy.data.objects if o.type == 'MESH' and o.parent == arm]
    for b in arm.data.bones:
        b.name = b.name.replace('mixamorig:', '').replace('mixamorig_', '')
    for m in meshes:  # vertex groups follow bone renames in Blender, but be sure
        for vg in m.vertex_groups:
            vg.name = vg.name.replace('mixamorig:', '').replace('mixamorig_', '')
    if arm.animation_data:
        arm.animation_data.action = None
    else:
        arm.animation_data_create()
    mesh = meshes[0]

    # 1. Web budget: decimate (collapse keeps the skin weights), small JPEG textures.
    tris = sum(len(p.vertices) - 2 for p in mesh.data.polygons)
    if tris > TRIS:
        mod = mesh.modifiers.new('dec', 'DECIMATE')
        mod.ratio = TRIS / tris
        bpy.context.view_layer.objects.active = mesh
        bpy.ops.object.modifier_move_to_index(modifier='dec', index=0)
        bpy.ops.object.modifier_apply(modifier='dec')
    for img in bpy.data.images:
        if img.size[0] > TEX:
            img.scale(TEX, TEX)
    if extra.get('camera'):
        fn = next(c[1] for c in clips if c[0] == extra['camera'])
        add_camera(arm, mesh, fn)
        mesh = next(o for o in bpy.data.objects if o.type == 'MESH' and o.parent == arm)

    # 2. Clips.
    acts = {name: key_clip(arm, name, fn, secs) for name, fn, secs in clips}
    if extra.get('walk'):
        acts['Walk'] = import_walk(arm, src)
    if PREVIEW:
        os.makedirs(PREVIEW, exist_ok=True)
        arm.animation_data.action = None
        preview(arm, [mesh], role, clips)

    # 3. One NLA track per clip, so the exporter writes them all.
    arm.animation_data.action = None
    reset(arm.pose.bones)
    for name, act in acts.items():
        tr = arm.animation_data.nla_tracks.new()
        tr.name = name
        st = tr.strips.new(name, 1, act)
        if getattr(act, 'slots', None) and hasattr(st, 'action_slot') and st.action_slot is None:
            st.action_slot = act.slots[0]
    mesh.name = role
    out = os.path.join(OUT, f'{role}.glb')
    bpy.ops.object.select_all(action='DESELECT')
    arm.select_set(True)
    mesh.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out,
        export_format='GLB',
        use_selection=True,
        export_animations=True,
        export_nla_strips=True,
        export_yup=True,
        export_image_format='JPEG',
        export_jpeg_quality=82,
    )
    tris = sum(len(p.vertices) - 2 for p in mesh.data.polygons)
    print('WROTE', role, os.path.getsize(out) // 1024, 'KB', tris, 'tris')
