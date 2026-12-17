"""Bake the stadium crowd sprite sheet from the Meshy fans (SPEC 14.2 crowd; stadium pass, 15 Dec).

Each fan (tests-ai/M-<fan>/<fan>_rigged.glb) is posed seated (nine poses) and standing (four, for the end stands),
then rendered from the pitch, orthographic, slightly from above, on a transparent background. Two renders a cell:
  - lit (EEVEE): what the crowd shows
  - albedo (Workbench, flat texture): used only to find the marker colours (red = shirt/coat, yellow = scarf/hat)
tools/content/crowd_sheet.py then turns those into the colour sheet and the mask sheet.

Run: blender -b -P tools/blender/build_crowd_sheet.py -- <out_dir> [fan ...]
Output: <out_dir>/<fan>_<pose>_lit.png and _albedo.png, CELL_W x CELL_H each.
"""
import math
import os
import sys

import bpy
from mathutils import Quaternion, Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(argv[0]) if argv else os.path.abspath('crowd_bake')
FANS = argv[1:] or ['fan-dad', 'fan-woman30', 'fan-oldboy', 'fan-kid', 'fan-lad', 'fan-woman50', 'fan-bigman', 'fan-grandad', 'fan-teen']
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
os.makedirs(OUT, exist_ok=True)

CELL_W, CELL_H = 128, 256
FRAME_H = 2.0  # metres shown top to bottom (width = FRAME_H / 2)
TILT = 10.0  # camera looks down this many degrees (seen from the pitch / the broadcast gantry)
SIT_SIGN = -1.0  # rig faces -Y: a negative turn about X swings legs/arms forward (measured: knee to -Y)


def clean():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def bone(pb, name):
    for n in (name, 'mixamorig:' + name, 'mixamorig_' + name):
        if n in pb:
            return pb[n]
    raise KeyError(name)


def world_rot(pb, name, *turns):
    """Turn a bone by one or more (axis, degrees) pairs given in armature space, applied right to left."""
    if len(turns) == 2 and not isinstance(turns[0], tuple):
        turns = (tuple(turns),)
    b = bone(pb, name)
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


X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)
F = SIT_SIGN  # multiply by F: a positive angle swings a hanging limb forward / leans the spine forward


def sit_base(pb, lean=0.0, spread=0.0):
    reset(pb)
    for side, sgn in (('Left', 1), ('Right', -1)):
        world_rot(pb, f'{side}UpLeg', (Z, sgn * spread), (X, F * 85))
        world_rot(pb, f'{side}Leg', (X, -F * 82))
    world_rot(pb, 'Spine', (X, -F * lean * 0.6))
    world_rot(pb, 'Spine1', (X, -F * lean * 0.4))


def set_arm(pb, side, down=45.0, fwd=0.0, elbow=0.0, inward=0.0):
    """down: from the A-pose toward the body; fwd: swing forward; elbow: forearm bends forward/up;
    inward: forearm turns across the body."""
    sgn = 1 if side == 'Left' else -1
    world_rot(pb, f'{side}Arm', (X, F * fwd), (Y, sgn * down))
    world_rot(pb, f'{side}ForeArm', (Z, -sgn * inward), (X, F * elbow))


def p_knees(pb, seed):  # hands resting on the thighs
    sit_base(pb, 12)
    set_arm(pb, 'Left', 44, 12, 50)
    set_arm(pb, 'Right', 44, 12, 50)
    world_rot(pb, 'Head', (Z, (seed % 3 - 1) * 8))


def p_folded(pb, seed):  # arms folded across the belly, sat back
    sit_base(pb, 6)
    set_arm(pb, 'Left', 50, 8, 80, 75)
    set_arm(pb, 'Right', 50, 12, 80, 75)


def p_lean(pb, seed):  # elbows on knees, hands hanging together between them, tense
    sit_base(pb, 32, 6)
    set_arm(pb, 'Left', 42, 30, 25, 35)
    set_arm(pb, 'Right', 42, 30, 25, 35)
    world_rot(pb, 'Neck', (X, F * 12))
    world_rot(pb, 'Head', (X, F * 14))


def p_chin(pb, seed):  # 'come on, ref!': right arm out, palm up, the other on the knee
    sit_base(pb, 20)
    set_arm(pb, 'Left', 44, 12, 50)
    set_arm(pb, 'Right', 58, 38, 125, 12)
    world_rot(pb, 'Head', (X, F * 4))


def p_clap(pb, seed, apart=False):  # clapping in front of the chest
    sit_base(pb, 14)
    inward = 30 if apart else 48
    set_arm(pb, 'Left', 42, 30, 60, inward)
    set_arm(pb, 'Right', 42, 30, 60, inward)


def p_point(pb, seed):  # shouting, right arm out at the pitch
    sit_base(pb, 18)
    set_arm(pb, 'Left', 44, 12, 50)
    set_arm(pb, 'Right', 25, 105, 10)
    world_rot(pb, 'Head', (X, -F * 8))


def p_head(pb, seed):  # hands on head: a near miss
    sit_base(pb, 4)
    set_arm(pb, 'Left', -95, 25, 125, 25)
    set_arm(pb, 'Right', -95, 25, 125, 25)
    world_rot(pb, 'Head', (X, F * 6))


def p_up(pb, seed):  # a goal: arms thrown up in a V
    sit_base(pb, 12)
    set_arm(pb, 'Left', -100, 10, 0)
    world_rot(pb, 'LeftForeArm', (Y, -28))
    set_arm(pb, 'Right', -100, 10, 0)
    world_rot(pb, 'RightForeArm', (Y, 28))
    world_rot(pb, 'Head', (X, -F * 10))


def stand_base(pb, seed, lean=0.0):
    """On their feet in the end stands: weight a touch on one leg, knees soft."""
    reset(pb)
    w = 1 if seed % 2 else -1
    world_rot(pb, 'Hips', (Y, w * 2.5))
    for side, sgn in (('Left', 1), ('Right', -1)):
        world_rot(pb, f'{side}UpLeg', (Z, sgn * 3), (X, F * 4))
        world_rot(pb, f'{side}Leg', (X, -F * 6))
    world_rot(pb, 'Spine', (X, -F * lean * 0.6), (Y, -w * 1.5))
    world_rot(pb, 'Spine1', (X, -F * lean * 0.4))


def p_s_idle(pb, seed):  # standing, watching: arms down, hands together in front or at the sides
    stand_base(pb, seed, 4)
    if seed % 3 == 0:
        set_arm(pb, 'Left', 50, 18, 55, 40)
        set_arm(pb, 'Right', 50, 18, 55, 40)
    else:
        set_arm(pb, 'Left', 52, 4, 12)
        set_arm(pb, 'Right', 52, 4, 12)
    world_rot(pb, 'Head', (Z, (seed % 3 - 1) * 6))


def p_s_clap(pb, seed, apart=False):  # standing, clapping high in front of the face
    stand_base(pb, seed, 2)
    inward = 28 if apart else 46
    set_arm(pb, 'Left', 20, 60, 70, inward)
    set_arm(pb, 'Right', 20, 60, 70, inward)
    world_rot(pb, 'Head', (X, -F * 6))


def p_s_up(pb, seed):  # standing, arms thrown up: a goal, or the end singing
    stand_base(pb, seed, -4)
    set_arm(pb, 'Left', -118, 10, 0)
    world_rot(pb, 'LeftForeArm', (Y, -12))
    set_arm(pb, 'Right', -118, 10, 0)
    world_rot(pb, 'RightForeArm', (Y, 12))
    world_rot(pb, 'Head', (X, -F * 14))


POSES = [
    ('knees', p_knees), ('folded', p_folded), ('lean', p_lean), ('chin', p_chin),
    ('clapA', p_clap), ('clapB', lambda pb, s: p_clap(pb, s, True)), ('point', p_point),
    ('head', p_head), ('up', p_up),
    ('sIdle', p_s_idle), ('sClapA', p_s_clap), ('sClapB', lambda pb, s: p_s_clap(pb, s, True)), ('sUp', p_s_up),
]
ONLY = os.environ.get('POSES')
if ONLY:
    POSES = [p for p in POSES if p[0] in ONLY.split(',')]


def floor_to_zero(meshes, arm):
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    zmin = min((o.evaluated_get(dg).matrix_world @ v.co).z for o in meshes for v in o.evaluated_get(dg).data.vertices)
    arm.location.z -= zmin
    bpy.context.view_layer.update()


def setup_render(scene):
    cam_data = bpy.data.cameras.new('cam')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = FRAME_H
    cam = bpy.data.objects.new('cam', cam_data)
    scene.collection.objects.link(cam)
    t = math.radians(TILT)
    d = 10.0
    cz = FRAME_H / 2
    cam.location = (0, -d * math.cos(t), cz + d * math.sin(t))
    cam.rotation_euler = (math.radians(90) - t, 0, 0)
    scene.camera = cam
    scene.render.resolution_x = CELL_W
    scene.render.resolution_y = CELL_H
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    # Soft daylight from the front left and above, plus a grey sky fill (an overcast matchday).
    sun_d = bpy.data.lights.new('sun', 'SUN')
    sun_d.energy = 3.2
    sun_d.angle = math.radians(25)
    sun = bpy.data.objects.new('sun', sun_d)
    sun.rotation_euler = (math.radians(50), 0, math.radians(-30))
    scene.collection.objects.link(sun)
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    bg = world.node_tree.nodes.get('Background')
    bg.inputs[0].default_value = (0.55, 0.57, 0.6, 1)
    bg.inputs[1].default_value = 0.9
    scene.world = world
    scene.view_settings.view_transform = 'Standard'


def render(scene, path, engine):
    scene.render.engine = engine
    if engine == 'BLENDER_WORKBENCH':
        sh = scene.display.shading
        sh.light = 'FLAT'
        sh.color_type = 'TEXTURE'
        scene.display_settings.display_device = 'sRGB'
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def eevee_name():
    items = bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items.keys()
    for n in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
        if n in items:
            return n
    return 'CYCLES'


for i, fan in enumerate(FANS):
    clean()
    scene = bpy.context.scene
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'tests-ai', f'M-{fan}', f'{fan}_rigged.glb'))
    arm = next(o for o in scene.objects if o.type == 'ARMATURE')
    meshes = [o for o in scene.objects if o.type == 'MESH' and o.parent == arm]
    for o in scene.objects:
        if o.type == 'MESH' and o.parent != arm:  # bone display shapes the importer adds
            o.hide_render = True
    if arm.animation_data:
        arm.animation_data.action = None
    setup_render(scene)
    pb = arm.pose.bones
    for name, fn in POSES:
        fn(pb, i)
        arm.location = (0, 0, 0)
        floor_to_zero(meshes, arm)
        render(scene, os.path.join(OUT, f'{fan}_{name}_lit.png'), eevee_name())
        if os.environ.get('SIDE'):
            arm.rotation_mode = 'XYZ'
            arm.rotation_euler.z = math.radians(90)
            render(scene, os.path.join(OUT, f'{fan}_{name}_side.png'), eevee_name())
            arm.rotation_euler.z = 0
        render(scene, os.path.join(OUT, f'{fan}_{name}_albedo.png'), 'BLENDER_WORKBENCH')
    print('baked', fan)
