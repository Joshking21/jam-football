"""Builds the drivable Manager's saloon -> public/assets/models/town/manager_car.glb
from the verified CC-BY Sketchfab vehicle Daniel Zhabotinsky 'kiri_10' (credited in CreditsModal.tsx).

Separates the 4 wheels into centered pivot groups (steer_fl / wheel_fl, steer_fr / wheel_fr,
wheel_rl, wheel_rr) so CarController.ts can steer the front wheels and spin all 4 tyres cleanly.
Nose points along Three.js +Z (Blender -Y), wheels rest on y = 0.

  blender -b --factory-startup -P tools/blender/build_manager_car.py -- public/assets/models/town/manager_car.glb
"""
import math
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
import room_kit as K  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = pathlib.Path(argv[0]).resolve()
HERE = pathlib.Path(__file__).resolve().parent
K.start([HERE / 'room_tex', HERE / 'office_tex'])

CAR_PATH = HERE / 'sf_models' / 'kiri_10' / 'scene.gltf'
bpy.ops.import_scene.gltf(filepath=str(CAR_PATH))

meshes = [o for o in bpy.data.objects if o.type == 'MESH']
for o in meshes:
    mw = o.matrix_world.copy()
    o.parent = None
    o.matrix_world = mw
for e in [o for o in bpy.data.objects if o.type != 'MESH']:
    bpy.data.objects.remove(e, do_unlink=True)

# Compute combined world bbox to normalize: length = 4.5 m, nose -> Three.js +Z (Blender -Y), wheels on z = 0
pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
sz = hi - lo
rot90 = sz.x > sz.y
long_axis = max(sz.x, sz.y)
sc = 4.5 / max(long_axis, 0.01)
mid_x = (lo.x + hi.x) / 2
mid_y = (lo.y + hi.y) / 2

# SF_CARS['kiri_10'] has nose along +Y after rot90 -> rotate 180 deg around Blender Z so nose points -Y (Three.js +Z)!
xf = (
    Matrix.Rotation(math.pi, 4, 'Z')
    @ Matrix.Scale(sc, 4)
    @ (Matrix.Rotation(math.pi / 2, 4, 'Z') if rot90 else Matrix.Identity(4))
    @ Matrix.Translation((-mid_x, -mid_y, -lo.z))
)

wheel_objs = []
body_objs = []
for o in meshes:
    o.data.transform(xf @ o.matrix_world)
    o.matrix_world = Matrix.Identity(4)
    if 'wheelstock' in o.name.lower():
        wheel_objs.append(o)
    else:
        body_objs.append(o)

# Join body meshes & decimate to ~4,500 tris for snappy driving on 8 GB RAM
bpy.ops.object.select_all(action='DESELECT')
for o in body_objs:
    o.select_set(True)
bpy.context.view_layer.objects.active = body_objs[0]
if len(body_objs) > 1:
    bpy.ops.object.join()
body = bpy.context.active_object
body.name = 'car_body'
tris = sum(len(p.vertices) - 2 for p in body.data.polygons)
if tris > 4600:
    dec = body.modifiers.new('Decimate', 'DECIMATE')
    dec.ratio = 4600 / tris
    bpy.ops.object.modifier_apply(modifier=dec.name)

# Clean metallic paint finish (removes low-res tile/normal map artifacts on body panels)
for m in bpy.data.materials:
    if 'bodymat' in m.name.lower() and m.use_nodes:
        nt = m.node_tree
        bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if bsdf:
            if bsdf.inputs['Base Color'].is_linked:
                for lk in list(bsdf.inputs['Base Color'].links):
                    nt.links.remove(lk)
            bsdf.inputs['Base Color'].default_value = (0.24, 0.30, 0.34, 1.0)
            bsdf.inputs['Metallic'].default_value = 0.65
            bsdf.inputs['Roughness'].default_value = 0.18
            if bsdf.inputs['Normal'].is_linked:
                for lk in list(bsdf.inputs['Normal'].links):
                    nt.links.remove(lk)

# Group wheel meshes into 4 quadrants: Blender -Y is front (Three +Z), -X is left, +X is right
quads = {'fl': [], 'fr': [], 'rl': [], 'rr': []}
for o in wheel_objs:
    bb = [Vector(c) for c in o.bound_box]
    cx = sum(v.x for v in bb) / 8
    cy = sum(v.y for v in bb) / 8
    key = ('f' if cy < 0 else 'r') + ('l' if cx < 0 else 'r')
    quads[key].append(o)

for tag, objs in quads.items():
    if not objs:
        continue
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    w = bpy.context.active_object
    w_tris = sum(len(p.vertices) - 2 for p in w.data.polygons)
    if w_tris > 650:
        dec = w.modifiers.new('Decimate', 'DECIMATE')
        dec.ratio = 650 / w_tris
        bpy.ops.object.modifier_apply(modifier=dec.name)
    bb = [Vector(c) for c in w.bound_box]
    center = Vector((
        (min(v.x for v in bb) + max(v.x for v in bb)) / 2,
        (min(v.y for v in bb) + max(v.y for v in bb)) / 2,
        (min(v.z for v in bb) + max(v.z for v in bb)) / 2,
    ))
    w.data.transform(Matrix.Translation(-center))
    w.name = f'wheel_{tag}'
    if tag.startswith('f'):
        steer = bpy.data.objects.new(f'steer_{tag}', None)
        K.coll().objects.link(steer)
        steer.location = center
        w.parent = steer
        w.location = (0, 0, 0)
    else:
        w.location = center

# Flush recessed headlamp & brake-light lenses tucked inside body silhouette (toggled bright on braking in CarController.ts)
mat_head = K.mat('CarHeadlamp', (1.0, 0.96, 0.86), rough=0.1, emit=(1.0, 0.95, 0.82), strength=5.0)
mat_tail = K.mat('CarBrakelamp', (0.72, 0.03, 0.02), rough=0.15, emit=(1.0, 0.06, 0.02), strength=1.4)
for side, sx in (('l', -0.48), ('r', 0.48)):
    K.box(f'live_headlamp_{side}', (sx, -1.96, 0.64), (0.22, 0.03, 0.06), mat_head)
    K.box(f'live_taillamp_{side}', (sx, 2.02, 0.78), (0.24, 0.03, 0.05), mat_tail)

# Shrink embedded textures to 512 px max so manager_car.glb stays super nimble (~400 KB)
for img in bpy.data.images:
    w, h = img.size
    if w > 512 or h > 512:
        s = 512 / max(w, h)
        img.scale(max(4, int(w * s)), max(4, int(h * s)))
        img.pack()

OUT.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=str(OUT),
    export_format='GLB',
    export_apply=False,
    export_yup=True,
    export_materials='EXPORT',
    export_image_format='JPEG',
    export_image_quality=82,
    export_draco_mesh_compression_enable=False,
)
total_tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == 'MESH')
print(f'WROTE {OUT} {OUT.stat().st_size // 1024} KB meshes {len([o for o in bpy.data.objects if o.type == "MESH"])} tris {total_tris}')
