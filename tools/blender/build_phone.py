"""The coach's smartphone (models/office/smartphone.glb): dark matte aluminium frame, a glass front, side keys and a
camera bump. Held up in view when the inbox opens at the desk (ClubScene.updatePhone); the game lays the inbox over
`phone_screen` exactly, so the glass is 0.068 x 0.148 m and the body round it is what shows.

Built lying face up (face +Z in Blender, +Y in glTF), its length along Blender +Y (glTF -Z), centred on the origin.

Run: blender -b -P tools/blender/build_phone.py -- <out.glb>
"""
import bpy
import os
import sys

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(argv[0]) if argv else os.path.abspath('smartphone.glb')

bpy.ops.wm.read_factory_settings(use_empty=True)


def mat(name, rgb, rough=0.5, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    return m


FRAME = mat('PhoneFrame', (0.06, 0.065, 0.07), rough=0.35, metal=0.85)
BACK = mat('PhoneBack', (0.03, 0.034, 0.04), rough=0.55, metal=0.2)
GLASS = mat('PhoneGlass', (0.005, 0.006, 0.008), rough=0.08)
SCREEN = mat('PhoneScreen', (0.01, 0.012, 0.016), rough=0.15)
LENS = mat('PhoneLens', (0.0, 0.0, 0.0), rough=0.05, metal=0.3)


def rbox(name, size, loc, m, bevel, segs=6):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel:
        mod = o.modifiers.new('bev', 'BEVEL')
        mod.width = bevel
        mod.segments = segs
        mod.limit_method = 'ANGLE'
        bpy.ops.object.modifier_apply(modifier='bev')
    o.data.materials.append(m)
    return o


def cyl(name, r, depth, loc, m, verts=32):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc)
    o = bpy.context.object
    o.name = name
    o.data.materials.append(m)
    return o


W, H, D = 0.0745, 0.1565, 0.0082
rbox('phone_frame', (W, H, D), (0, 0, 0), FRAME, 0.0095)
rbox('phone_back', (W - 0.0012, H - 0.0012, 0.001), (0, 0, -D / 2 + 0.0003), BACK, 0.009)
rbox('phone_glass', (W - 0.0016, H - 0.0016, 0.0008), (0, 0, D / 2 - 0.0001), GLASS, 0.0088)
# The display the game lays the inbox over: exactly 0.068 x 0.148 m, just proud of the glass.
bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, D / 2 + 0.0004))
s = bpy.context.object
s.name = 'phone_screen'
s.scale = (0.068, 0.148, 1)
bpy.ops.object.transform_apply(scale=True)
s.data.materials.append(SCREEN)
# Side keys: volume on the left, power on the right.
rbox('phone_vol_up', (0.0016, 0.012, 0.0028), (-W / 2 - 0.0004, 0.035, 0), FRAME, 0.0006, 3)
rbox('phone_vol_down', (0.0016, 0.012, 0.0028), (-W / 2 - 0.0004, 0.02, 0), FRAME, 0.0006, 3)
rbox('phone_power', (0.0016, 0.018, 0.0028), (W / 2 + 0.0004, 0.028, 0), FRAME, 0.0006, 3)
# The camera bump on the back, top left.
rbox('phone_bump', (0.026, 0.026, 0.0016), (-0.018, 0.058, -D / 2 - 0.0007), BACK, 0.006)
for k, (x, y) in enumerate([(-0.024, 0.064), (-0.012, 0.064), (-0.024, 0.052)]):
    c = cyl(f'phone_lens_{k}', 0.0042, 0.0012, (x, y, -D / 2 - 0.0016), LENS)

bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_apply=True, export_yup=True)
print('WROTE', OUT, os.path.getsize(OUT) // 1024, 'KB')
