"""The office cat (Meshy, curled up asleep on the desk) given a small rig and its few moves, all made here.

The Meshy model is one closed curl: body, head tucked on the forepaws, tail round the front to the chin. Bones are
placed from landmarks measured on the model (tools/blender: probe renders top/front/side), and each vertex is
weighted by region with soft edges, not Blender's automatic weights (a curl touches itself everywhere: the tail tip
lies under the chin, the head against the flank, and automatic weights bleed across those contacts).

Bones: root > body (breathing: a slow swell of the ribs), root > neck > head > ear.L / ear.R, root > tail.1..4.
Clips (each keys only its own bones, so the game can lay them over one another):
  Breathe     4.2 s loop: the ribs rise and fall.
  EarFlick    0.7 s: one ear twitches back and returns (a fly, a sound).
  EarFlickL   0.7 s: the other ear.
  TailTwitch  1.6 s: the tail tip lifts and curls twice.
  LookUp      7.0 s: the head lifts off the paws, turns to look about, holds, settles back down.
  Stretch     3.0 s: a sleepy shrug: the neck pushes forward, the body swells, back again.

Run: blender -b --python tools/blender/rig_cat.py -- <out.glb>
Then: node tools/compress/meshopt_models.mjs <out.glb>
"""
import bpy
import math
import os
import sys
from mathutils import Vector, Euler, Quaternion

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(os.environ.get('MESHY_DIR', os.path.join(ROOT, 'tests-ai')), 'M-prop-cat', 'prop-cat.glb')
OUT = os.path.abspath(argv[0]) if argv else os.path.join(ROOT, 'public', 'assets', 'models', 'office', 'cat.glb')
BUDGET, HEIGHT, TEX = 3000, 0.17, 512
FPS = 30

# ---------------------------------------------------------------- the mesh, as build_pitchside.py builds props
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1:
    bpy.ops.object.join()
mesh = bpy.context.view_layer.objects.active
for o in list(bpy.data.objects):
    if o is not mesh:
        bpy.data.objects.remove(o)
mesh.parent = None
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
tris = sum(len(p.vertices) - 2 for p in mesh.data.polygons)
if tris > BUDGET:
    mod = mesh.modifiers.new('dec', 'DECIMATE')
    mod.ratio = BUDGET / tris
    bpy.ops.object.modifier_apply(modifier='dec')

# Real size, centred, standing on its base at the origin (as the old static cat): the vertices themselves, so the
# rig is built at size. Landmarks below are in the model's own units and go through the same change (T).
_zs = [v.co.z for v in mesh.data.vertices]
_xs = [v.co.x for v in mesh.data.vertices]
_ys = [v.co.y for v in mesh.data.vertices]
K = HEIGHT / (max(_zs) - min(_zs))
OFF = Vector(((max(_xs) + min(_xs)) / 2, (max(_ys) + min(_ys)) / 2, min(_zs)))
for v in mesh.data.vertices:
    v.co = (v.co - OFF) * K


def T(p):
    return (Vector(p) - OFF) * K


# Landmarks in the model's own units (it spans about -0.95..0.95 x, -0.68..0.68 y, -0.49..0.49 z; +z up).
# The head lies front-right (+x, -y) on the paws; the tail runs from the rump (-x) round the front (-y) to the chin.
HEAD = T((0.56, -0.38, -0.08))        # middle of the skull
NECK = T((0.22, -0.12, 0.02))         # where the head turns
EAR_R = (T((0.70, -0.47, 0.05)), T((0.93, -0.55, 0.07)))   # base, tip (the ear pointing out sideways)
EAR_L = (T((0.30, -0.27, 0.22)), T((0.24, -0.31, 0.37)))   # base, tip (the ear pointing up)
TAIL = [T(p) for p in ((-0.70, -0.30, -0.36), (-0.38, -0.50, -0.40), (-0.02, -0.58, -0.40),
                            (0.24, -0.58, -0.38), (0.42, -0.52, -0.36))]
BODY = T((-0.25, 0.12, 0.0))


def seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
    return (p - (a + ab * t)).length, t


def smooth(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- armature
arm_data = bpy.data.armatures.new('CatRig')
arm = bpy.data.objects.new('CatRig', arm_data)
bpy.context.scene.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='EDIT')
eb = arm_data.edit_bones


def bone(name, head, tail, parent=None):
    b = eb.new(name)
    b.head, b.tail = head, tail
    if parent:
        b.parent = eb[parent]
    return b


bone('root', T((0, 0, -0.49)), T((0, 0, -0.3)))
bone('body', BODY, BODY + Vector((0, 0, 0.3 * K)), 'root')
bone('neck', NECK, NECK + (HEAD - NECK) * 0.5, 'root')
bone('head', NECK + (HEAD - NECK) * 0.5, HEAD + (HEAD - NECK) * 0.4, 'neck')
bone('ear.R', EAR_R[0], EAR_R[1], 'head')
bone('ear.L', EAR_L[0], EAR_L[1], 'head')
for i in range(4):
    bone(f'tail.{i + 1}', TAIL[i], TAIL[i + 1], 'root' if i == 0 else f'tail.{i}')
bpy.ops.object.mode_set(mode='OBJECT')

# ---------------------------------------------------------------- weights by region
groups = {n: mesh.vertex_groups.new(name=n) for n in
          ('root', 'body', 'neck', 'head', 'ear.R', 'ear.L', 'tail.1', 'tail.2', 'tail.3', 'tail.4')}
for v in mesh.data.vertices:
    p = v.co
    w = {}
    # Thresholds below are in the model's own units: distances are divided back by K.
    # Tail: near its line and low (it lies on the desk); along the line, shared between the two nearest segments.
    best = min(((seg_dist(p, TAIL[i], TAIL[i + 1]), i) for i in range(4)), key=lambda x: x[0][0])
    (d, t), i = best
    d /= K
    pz = p.z / K + OFF.z  # model-unit height
    tail_w = (1 - smooth(0.07, 0.13, d)) * (1 - smooth(-0.22, -0.14, pz))
    # The tail tip lies under the chin: the head wins there, the tail keeps only what lies on the desk below it.
    head_core = 1 - smooth(0.24, 0.34, (p - HEAD).length / K)
    tail_w *= 1 - head_core * smooth(-0.40, -0.33, pz)
    if tail_w > 0:
        w[f'tail.{i + 1}'] = tail_w * (1 - 0.5 * smooth(0.6, 1.0, t)) if i < 3 else tail_w
        if i < 3 and t > 0.6:
            w[f'tail.{i + 2}'] = tail_w * 0.5 * smooth(0.6, 1.0, t)
    # Ears: near their own line (bases sit in the head).
    for name, (a, b) in (('ear.R', EAR_R), ('ear.L', EAR_L)):
        de, te = seg_dist(p, a, b)
        de /= K
        e = (1 - smooth(0.05, 0.09, de)) * smooth(0.0, 0.25, te)
        if e > 0:
            w[name] = e * (1 - tail_w)
    # Head: round the skull, fading over the neck; never the tail lying under the chin.
    dh = (p - HEAD).length / K
    head_w = (1 - smooth(0.26, 0.40, dh)) * (1 - tail_w)
    ear_sum = w.get('ear.R', 0) + w.get('ear.L', 0)
    if head_w > 0:
        w['head'] = head_w * (1 - ear_sum)
    dn = (p - NECK).length / K
    neck_w = (1 - smooth(0.18, 0.32, dn)) * (1 - head_w) * (1 - tail_w)
    if neck_w > 0:
        w['neck'] = neck_w * 0.6
    # Body (breathing): the rest, most in the ribs' middle, nothing at the desk.
    used = sum(w.values())
    rest = max(0.0, 1 - used)
    if rest > 0:
        w['body'] = rest * smooth(-0.45, -0.25, pz)
        w['root'] = rest - w['body']
    tot = sum(w.values())
    for n, x in w.items():
        if x > 1e-4:
            groups[n].add([v.index], x / tot, 'REPLACE')

mod = mesh.modifiers.new('rig', 'ARMATURE')
mod.object = arm
mesh.parent = arm

# ---------------------------------------------------------------- clips
pb = arm.pose.bones
for b in pb:
    b.rotation_mode = 'QUATERNION'
arm.animation_data_create()


def new_action(name, frames):
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    arm.animation_data.action = act
    for b in pb:
        b.location = (0, 0, 0)
        b.rotation_quaternion = (1, 0, 0, 0)
        b.scale = (1, 1, 1)
    return act


def key(bname, frame, rot=None, scale=None, loc=None):
    b = pb[bname]
    if rot is not None:
        b.rotation_quaternion = Euler([math.radians(a) for a in rot], 'XYZ').to_quaternion()
        b.keyframe_insert('rotation_quaternion', frame=frame)
    if scale is not None:
        b.scale = scale
        b.keyframe_insert('scale', frame=frame)
    if loc is not None:
        b.location = loc
        b.keyframe_insert('location', frame=frame)


def push(act):
    tr = arm.animation_data.nla_tracks.new()
    tr.name = act.name
    tr.strips.new(act.name, int(act.frame_range[0]), act)
    arm.animation_data.action = None


# Bone axes: a bone's local Y runs head->tail. Rotations below are in each bone's own frame.
acts = []
n = round(4.2 * FPS)
a = new_action('Breathe', n)
for f, s in ((0, 0), (n * 0.42, 1), (n * 0.55, 0.92), (n, 0)):
    k = 1 + 0.028 * s
    key('body', int(f), scale=(1 + 0.018 * s, 1 + 0.01 * s, k))
acts.append(a)

# Rotations are given in world terms (the bones' rolls are arbitrary): an axis in armature space and an angle,
# turned into each bone's own frame here. LIFT(b): the horizontal axis across a bone (positive lifts its tip);
# UP: turning about the vertical; BACK(ear): an ear folding back toward the body.
UPV = Vector((0, 0, 1))


def bone_dir(b):
    rest = arm_data.bones[b]
    return (rest.tail_local - rest.head_local).normalized()


def LIFT(b):
    d = bone_dir(b)
    return d.cross(UPV).normalized() * -1


def wrot(bname, frame, turns):
    rest = arm_data.bones[bname].matrix_local.to_3x3()
    inv = rest.inverted()
    q = Quaternion()
    for axis, deg in turns:
        q = Quaternion(inv @ axis, math.radians(deg)) @ q
    b = pb[bname]
    b.rotation_quaternion = q
    b.keyframe_insert('rotation_quaternion', frame=frame)


for ear, nm in (('ear.R', 'EarFlick'), ('ear.L', 'EarFlickL')):
    a = new_action(nm, 21)
    back = LIFT(ear)
    for f, r in ((0, 0), (3, 1), (6, 0.25), (9, 0.8), (21, 0)):
        wrot(ear, f, [(back, -24 * r)])
    acts.append(a)

a = new_action('TailTwitch', 48)
for f, r in ((0, 0), (8, 1), (16, 0.2), (24, 0.9), (36, 0.1), (48, 0)):
    wrot('tail.3', f, [(LIFT('tail.3'), 7 * r), (UPV, 6 * r)])
    wrot('tail.4', f, [(LIFT('tail.4'), 14 * r), (UPV, 12 * r)])
acts.append(a)

a = new_action('LookUp', round(7 * FPS))
# (frame, neck lift, head lift, head turn): up off the paws, a look one way, the other, and back down.
seq = [(0, 0, 0, 0), (30, 9, 6, 0), (60, 10, 7, 10), (110, 10, 7, -12), (150, 9, 6, 3), (190, 2, 1, 0), (210, 0, 0, 0)]
for f, nl, hl, ht in seq:
    wrot('neck', f, [(LIFT('neck'), nl)])
    wrot('head', f, [(LIFT('head'), hl), (UPV, ht)])
for f, r in ((0, 0), (40, 1), (52, 0.5), (64, 1), (170, 1), (210, 0)):
    for ear in ('ear.R', 'ear.L'):
        wrot(ear, f, [(LIFT(ear), 8 * r)])
acts.append(a)

a = new_action('Stretch', 90)
for f, r in ((0, 0), (30, 1), (55, 1), (90, 0)):
    wrot('neck', f, [(LIFT('neck'), 4 * r)])
    wrot('head', f, [(LIFT('head'), -5 * r)])
    key('body', f, scale=(1 + 0.025 * r, 1 + 0.015 * r, 1 + 0.03 * r))
acts.append(a)

for a in acts:
    push(a)

for img in bpy.data.images:
    if img.size[0] > TEX:
        img.scale(TEX, TEX)
mesh.name = 'cat'
arm.select_set(True)
mesh.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_yup=True,
                          export_image_format='JPEG', export_jpeg_quality=82, export_animations=True,
                          export_animation_mode='NLA_TRACKS', export_force_sampling=False, export_frame_step=1,
                          export_optimize_animation_size=True)
print('WROTE', OUT, os.path.getsize(OUT) // 1024, 'KB')

if os.environ.get('CAT_PREVIEW'):
    # Rest vs the extremes, for checking weights: renders next to the output.
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.color_type = 'TEXTURE'
    sc.render.resolution_x = sc.render.resolution_y = 500
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 0.42
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.location = (0, -2, 0.08)
    cam.rotation_euler = (math.pi / 2, 0, 0)
    for nm, f in (('rest', 0), ('LookUp', 70), ('TailTwitch', 8), ('EarFlick', 3)):
        arm.animation_data.action = None
        for tr in arm.animation_data.nla_tracks:
            tr.mute = tr.name != nm
        sc.frame_set(f)
        sc.render.filepath = OUT.replace('.glb', f'_prev_{nm}.png')
        bpy.ops.render.render(write_still=True)
