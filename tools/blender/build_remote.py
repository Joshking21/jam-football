"""The office TV remote (models/office/tv_remote.glb): a matte black broadcast remote, held in view beside the wall
TV when the coach looks at it (ClubScene, the wall_tv focus). Built standing up, its face toward +Z, 0.2 m tall.

Naming contract: btn_ch1..btn_ch4 (the channels: table, results, stats, clubs), btn_up / btn_down (channel up and
down), btn_power, key_red / key_green / key_yellow / key_blue (colour keys). The game raycasts the btn_* names.

Run: blender -b -P tools/blender/build_remote.py -- <out.glb>
"""
import bpy
import bmesh
import math
import os
import sys

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(argv[0]) if argv else os.path.abspath('tv_remote.glb')

bpy.ops.wm.read_factory_settings(use_empty=True)


def mat(name, rgb, rough=0.6, metal=0.0, emit=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = 1.0
    return m


RUBBER = mat('RemoteBody', (0.018, 0.018, 0.02), rough=0.72)
FACE = mat('RemoteFace', (0.03, 0.032, 0.036), rough=0.45)
KEY = mat('RemoteKey', (0.09, 0.095, 0.1), rough=0.55)
LABEL = mat('RemoteLabel', (0.92, 0.93, 0.95), rough=0.5, emit=(0.5, 0.5, 0.52))
RED = mat('KeyRed', (0.75, 0.06, 0.05), rough=0.45)
GREEN = mat('KeyGreen', (0.05, 0.55, 0.15), rough=0.45)
YELLOW = mat('KeyYellow', (0.9, 0.68, 0.05), rough=0.45)
BLUE = mat('KeyBlue', (0.06, 0.25, 0.8), rough=0.45)
POWER = mat('KeyPower', (0.7, 0.05, 0.04), rough=0.4)


def box(name, size, loc, m, bevel=0.0, segs=3):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel:
        mod = o.modifiers.new('bev', 'BEVEL')
        mod.width = bevel
        mod.segments = segs
        bpy.ops.object.modifier_apply(modifier='bev')
    o.data.materials.append(m)
    return o


def pill(name, r, depth, loc, m, sx=1.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=r, depth=depth, location=loc)
    o = bpy.context.object
    o.name = name
    o.scale = (sx, 1, 1)
    bpy.ops.object.transform_apply(scale=True)
    mod = o.modifiers.new('bev', 'BEVEL')
    mod.width = min(r, depth) * 0.35
    mod.segments = 2
    bpy.ops.object.modifier_apply(modifier='bev')
    o.data.materials.append(m)
    return o


def label(text, loc, size=0.0075, parent=None):
    bpy.ops.object.text_add(location=loc)
    t = bpy.context.object
    t.data.body = text
    t.data.size = size
    t.data.align_x = 'CENTER'
    t.data.align_y = 'CENTER'
    t.data.extrude = 0.0002
    bpy.ops.object.convert(target='MESH')
    t.data.materials.append(LABEL)
    t.name = f'label_{text}'
    if parent:
        t.parent = parent
        t.location = (loc[0] - parent.location[0], loc[1] - parent.location[1], loc[2] - parent.location[2])
    return t


# Body: 0.048 wide, 0.2 tall, 0.018 deep; the face a shade lighter, inset.
W, H, D = 0.048, 0.2, 0.018
box('remote_body', (W, H, D), (0, 0, 0), RUBBER, bevel=0.006, segs=4)
box('remote_face', (W - 0.008, H - 0.012, 0.002), (0, 0, D / 2 + 0.0002), FACE, bevel=0.0009)
FZ = D / 2 + 0.0016  # keys sit on the face


def key(name, x, y, r, m, sx=1.0, text=None, tsize=0.0068):
    o = pill(name, r, 0.0028, (x, y, FZ), m, sx)  # a cylinder's axis is +Z already: the face's normal
    if text:
        label(text, (x, y, FZ + 0.0016), tsize, parent=o)
    return o


key('btn_power', 0.0135, 0.086, 0.0042, POWER)
# A thin club-yellow LED line at the top, the "broadcast" touch.
box('remote_led', (0.012, 0.0012, 0.0006), (-0.011, 0.088, FZ - 0.0008), mat('Led', (0.95, 0.72, 0.1), emit=(1.0, 0.7, 0.1)))
# Channels 1-4 in a 2 x 2 grid.
for i, (x, y) in enumerate([(-0.0095, 0.058), (0.0095, 0.058), (-0.0095, 0.038), (0.0095, 0.038)]):
    key(f'btn_ch{i + 1}', x, y, 0.0068, KEY, text=str(i + 1))
# Channel up / down: a rocker.
key('btn_up', 0.0, 0.008, 0.0072, KEY, sx=1.5, text='CH +', tsize=0.0048)
key('btn_down', 0.0, -0.012, 0.0072, KEY, sx=1.5, text='CH -', tsize=0.0048)
# Colour keys.
for i, (n, m) in enumerate([('key_red', RED), ('key_green', GREEN), ('key_yellow', YELLOW), ('key_blue', BLUE)]):
    o = box(n, (0.0078, 0.0042, 0.0022), (-0.0153 + i * 0.0102, -0.04, FZ), m, bevel=0.0012)
# A small embossed wordmark at the foot.
label('MERIDIAN', (0, -0.075, FZ - 0.0006), 0.0045)

# Labels are joined into their buttons so a click on a number still names the button.
for o in list(bpy.data.objects):
    if o.name.startswith('label_') and o.parent:
        p = o.parent
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        p.select_set(True)
        bpy.context.view_layer.objects.active = p
        bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
        bpy.ops.object.join()

bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_apply=True, export_yup=True)
print('WROTE', OUT, os.path.getsize(OUT) // 1024, 'KB')
