"""Shared kit for building club rooms in Blender (from build_office.py): textured materials, bevelled shapes,
lathe/outline solids, the static merge, GLB export and Eevee previews. Rooms after the office use this.

  import room_kit as K
  K.start(texture_dirs=[...])
  m = K.mat('Oak', tex='dark_oak'); K.box('desk', (0, 0, 0.4), (1, 0.6, 0.8), m, bevel=0.01)
  K.merge_static(); K.export(out_path)
Naming contract (as the office): screen_*, live_*, meshy_*, door, light_*, window_view stay separate.
"""
import math
import os
import pathlib

import bmesh
import bpy
from mathutils import Vector

TEX_DIRS = []
_mats = {}


def start(texture_dirs):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    TEX_DIRS[:] = [pathlib.Path(d) for d in texture_dirs]
    _mats.clear()
    return bpy.context.scene


def coll():
    return bpy.context.scene.collection


def image(name):
    for d in TEX_DIRS:
        p = d / f'{name}.png'
        if p.exists():
            return bpy.data.images.get(p.name) or bpy.data.images.load(str(p))
    raise FileNotFoundError(name)


# Poly Haven scans (tools/polyhaven/fetch.py, CC0) used in place of the generated textures: generated name ->
# (scan slug, use the scan's colour, keep the requested tint, brightness gain). Carpets (a texture with n_wool) map
# to 'carpet'. Textures not listed here (club-colour boards, acoustic fabric, grass, seats, wicker...) stay generated.
PH_SWAP = {
    'brick': ('red_brick_03', True, False, 1.0),
    'concrete': ('concrete', True, True, 1.0),
    'painted_block': ('concrete_block_wall', True, True, 1.55),
    'floor_tiles': ('concrete_tiles', True, True, 0.8),
    'terrazzo': ('terrazzo_tiles', True, False, 1.0),
    'planks': ('wood_floor_worn', True, True, 1.0),
    'plaster': ('painted_plaster_wall', True, True, 1.0),
    'plaster_warm': ('painted_plaster_wall', True, True, 1.0),
    'dark_oak': ('mocha_oak_veneer', True, True, 0.5),
    'dark_oak_worn': ('oak_veneer_01', True, True, 0.75),
    'tarmac': ('asphalt_02', True, True, 1.0),
    'paving': ('rectangular_paving', True, True, 1.0),
    'rubber_mat': ('rubber_tiles', True, False, 0.7),
    'leather_oxblood': ('leather_red_02', False, False, 1.0),
    'leather_brown': ('brown_leather', True, False, 1.0),
    'carpet': ('dirty_carpet', True, True, 1.0),
}
PH_DIR = pathlib.Path(__file__).resolve().parent / 'ph_tex'
_ph_sizes = None


def _ph_size_m(slug):
    global _ph_sizes
    if _ph_sizes is None:
        import json
        f = PH_DIR / 'sizes.json'
        _ph_sizes = json.loads(f.read_text()) if f.exists() else {}
    d = _ph_sizes.get(slug) or [1000, 1000]
    return d[0] / 1000.0


def _ph_image(slug, kind):
    p = PH_DIR / f'{slug}_{kind}.jpg'
    if not p.exists():
        return None
    return bpy.data.images.get(p.name) or bpy.data.images.load(str(p))


def mat(name, rgb=(0.5, 0.5, 0.5), rough=0.6, metal=0.0, tex=None, emit=None, emit_tex=None, strength=1.0,
        alpha=1.0, normal=None, normal_strength=1.0, tint=None):
    """tint multiplies a texture by a colour (reuse one wood texture in several shades)."""
    if name in _mats:
        return _mats[name]
    key = 'carpet' if (tex and normal == 'n_wool' and tex.startswith('plaster')) else tex
    if key in PH_SWAP and _ph_image(PH_SWAP[key][0], 'nor') is not None:
        return _ph_mat(name, key, tex, rgb, rough, metal, normal_strength, tint)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if tex:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = image(tex)
        out = t.outputs['Color']
        if tint:
            mix = nt.nodes.new('ShaderNodeMix')
            mix.data_type = 'RGBA'
            mix.blend_type = 'MULTIPLY'
            mix.inputs['Factor'].default_value = 1.0
            nt.links.new(out, mix.inputs[6])
            mix.inputs[7].default_value = (*tint, 1)
            out = mix.outputs[2]
        nt.links.new(out, b.inputs['Base Color'])
    if emit or emit_tex:
        b.inputs['Emission Strength'].default_value = strength
        if emit_tex:
            t = nt.nodes.new('ShaderNodeTexImage')
            t.image = image(emit_tex)
            nt.links.new(t.outputs['Color'], b.inputs['Emission Color'])
            nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
        else:
            b.inputs['Emission Color'].default_value = (*emit, 1)
    if normal:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = image(normal)
        t.image.colorspace_settings.name = 'Non-Color'
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.inputs['Strength'].default_value = normal_strength
        nt.links.new(t.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
        try:
            m.surface_render_method = 'BLENDED'
        except AttributeError:
            m.blend_method = 'BLEND'
    _mats[name] = m
    return m


def _ph_mat(name, key, own_tex, rgb, rough, metal, normal_strength, tint):
    """A material from a Poly Haven scan: colour (or our own colour texture), OpenGL normal and roughness maps, scaled
    to the scan's real size (cube-projected UVs are 1 unit = 1 m)."""
    slug, use_diff, keep_tint, gain = PH_SWAP[key]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Metallic'].default_value = metal
    uv = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping')
    s = 1.0 / _ph_size_m(slug)
    mp.inputs['Scale'].default_value = (s, s, 1)
    nt.links.new(uv.outputs['UV'], mp.inputs['Vector'])

    def img(image, colour=True):
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = image
        if not colour:
            t.image.colorspace_settings.name = 'Non-Color'
        nt.links.new(mp.outputs['Vector'], t.inputs['Vector'])
        return t

    diff = _ph_image(slug, 'diff') if use_diff else (image(own_tex) if own_tex else None)
    col_out = None
    if diff is not None:
        col_out = img(diff).outputs['Color']
        mult = tuple(c * gain for c in (tint if (tint and keep_tint) else (1, 1, 1)))
        if mult != (1, 1, 1):
            mix = nt.nodes.new('ShaderNodeMix')
            mix.data_type = 'RGBA'
            mix.blend_type = 'MULTIPLY'
            mix.inputs['Factor'].default_value = 1.0
            nt.links.new(col_out, mix.inputs[6])
            mix.inputs[7].default_value = (*mult, 1)
            col_out = mix.outputs[2]
        nt.links.new(col_out, b.inputs['Base Color'])
    else:
        b.inputs['Base Color'].default_value = (*rgb, 1)
    rimg = _ph_image(slug, 'rough')
    if rimg is not None:
        nt.links.new(img(rimg, False).outputs['Color'], b.inputs['Roughness'])
    else:
        b.inputs['Roughness'].default_value = rough
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nm.inputs['Strength'].default_value = max(0.6, normal_strength)
    nt.links.new(img(_ph_image(slug, 'nor'), False).outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    _mats[name] = m
    return m


def set_emission(m, strength):
    m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = strength


def _finish(o, m, uv=True, bevel=0.0):
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if m:
        o.data.materials.append(m)
    if uv:
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.cube_project(cube_size=1.0)
        bpy.ops.object.mode_set(mode='OBJECT')
    if bevel > 0:
        mod = o.modifiers.new('Bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = 2
        mod.limit_method = 'ANGLE'
    o.select_set(False)
    return o


def box(name, c, s, m, rz=0.0, uv=True, bevel=0.0, rx=0.0, ry=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=c)
    o = bpy.context.active_object
    o.name = name
    o.scale = s
    o.rotation_euler = (math.radians(rx), math.radians(ry), math.radians(rz))
    return _finish(o, m, uv, bevel)


def cyl(name, c, r, h, m, axis='Z', v=24, uv=True, bevel=0.0, r2=None):
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=v, radius=r, depth=h, location=c)
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=v, radius1=r, radius2=r2, depth=h, location=c)
    o = bpy.context.active_object
    o.name = name
    o.rotation_euler = {'Z': (0, 0, 0), 'X': (0, math.radians(90), 0), 'Y': (math.radians(90), 0, 0)}[axis]
    bpy.ops.object.shade_smooth()
    return _finish(o, m, uv, bevel)


def ball(name, c, s, m, seg=24):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=max(8, seg // 2), radius=1, location=c)
    o = bpy.context.active_object
    o.name = name
    o.scale = s
    bpy.ops.object.shade_smooth()
    return _finish(o, m, True)


def plane(name, c, w, h, m, rot=(90, 0, 0)):
    """A 0..1-UV quad: w x h metres, rotated by Euler degrees. (90, 0, θ) stands it up facing (sinθ, -cosθ)."""
    bpy.ops.mesh.primitive_plane_add(size=1, location=c)
    o = bpy.context.active_object
    o.name = name
    o.scale = (w, h, 1)
    o.rotation_euler = tuple(math.radians(a) for a in rot)
    return _finish(o, m, uv=False)


def lathe(name, profile, c, m, steps=32):
    """Solid of revolution around Z from a list of (radius, z) points."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    verts = [bm.verts.new((r, 0, z)) for r, z in profile]
    for a, b in zip(verts, verts[1:]):
        bm.edges.new((a, b))
    bmesh.ops.spin(bm, geom=bm.verts[:] + bm.edges[:], angle=math.radians(360), steps=steps, axis=(0, 0, 1),
                   cent=(0, 0, 0))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    coll().objects.link(o)
    o.location = c
    for p in me.polygons:
        p.use_smooth = True
    return _finish(o, m, True)


def parent(children, name, loc=(0, 0, 0), face_deg=0.0):
    """Group parts built around the origin; then place and turn the group (face_deg 0 = facing +y)."""
    e = bpy.data.objects.new(name, None)
    coll().objects.link(e)
    for ch in children:
        ch.parent = e
    e.location = loc
    e.rotation_euler = (0, 0, math.radians(-face_deg))
    return e


PH_MODELS = pathlib.Path(__file__).resolve().parent / 'ph_models'
_ph_masters = {}


# Scans that are heavy for how often they repeat (10 boardroom chairs at 22k each): a default triangle cap.
PH_TRI_CAP = {'dining_chair_02': 8000, 'SchoolChair_01': 2500}


def _ph_master(slug, orient='back', max_tris=None, height=None):
    """Import a Poly Haven model once (tools/polyhaven/fetch_models.py) as one mesh: standing on z = 0, centred, its
    front facing +y. orient='back' finds the front from a backrest (chairs, benches: the tallest part is the back);
    orient='native' trusts the model (glTF front +z, which lands on Blender -y, turned to +y). max_tris decimates
    heavy scans (a plant at 96k triangles reads the same at 12k across a room); height scales to that many metres."""
    max_tris = max_tris or PH_TRI_CAP.get(slug)
    key = (slug, orient, max_tris, height)
    if key in _ph_masters:
        return _ph_masters[key]
    from mathutils import Matrix, Vector
    path = PH_MODELS / slug / f'{slug}_1k.gltf'
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == 'MESH']
    for o in meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    for o in new:
        if o.type != 'MESH':
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    if o.data.users > 1:  # shared mesh (Poly Haven chair copies): give this one its own
        o.data = o.data.copy()
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    vs = [v.co.copy() for v in o.data.vertices]
    zmin = min(v.z for v in vs)
    zmax = max(v.z for v in vs)
    cx = (min(v.x for v in vs) + max(v.x for v in vs)) / 2
    cy = (min(v.y for v in vs) + max(v.y for v in vs)) / 2
    top = [v for v in vs if v.z > zmin + (zmax - zmin) * 0.75]
    bx = sum(v.x for v in top) / len(top) - cx
    by = sum(v.y for v in top) / len(top) - cy
    if orient == 'back':
        # Turn (in quarter turns) so the back is at -y, i.e. the seat faces +y like the stand-ins.
        ang = math.atan2(by, bx)
        turn = round((-math.pi / 2 - ang) / (math.pi / 2)) * (math.pi / 2)
    else:
        turn = math.pi
    k = height / (zmax - zmin) if height else 1.0
    o.data.transform(Matrix.Scale(k, 4) @ Matrix.Rotation(turn, 4, 'Z') @ Matrix.Translation(Vector((-cx, -cy, -zmin))))
    o.data.update()
    tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if max_tris and tris > max_tris:
        md = o.modifiers.new('dec', 'DECIMATE')
        md.ratio = max_tris / tris
        md.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier=md.name)
        print(f'ph_model {slug}: {tris} -> {sum(len(p.vertices) - 2 for p in o.data.polygons)} tris')
    # Keep only the mesh: placed copies share it, and no master object is left for the room scripts' loops over
    # bpy.data.objects to trip on.
    mesh = o.data
    bpy.data.objects.remove(o, do_unlink=True)
    _ph_masters[key] = mesh
    return mesh


SF_MODELS = pathlib.Path(__file__).resolve().parent / 'sf_models'
_sf_masters = {}
# Real lengths (m) for the Sketchfab cars (tools/sketchfab/fetch_models.py), and which way their noses point once
# their long side is along y (+1 = +y). The front was read off tools/blender/preview_cars.py renders.
SF_CARS = {
    'saba_v12': (4.5, 1), 'cheetah': (4.6, 1), 'jdm_sport': (4.6, 1), 'roadster': (3.9, 1),
    'thunderbolt': (4.5, 1), 'asti_stradale': (3.9, 1), 'lct_truck': (6.3, 1),
    'compact_07': (3.9, 1), 'kiri_10': (4.5, 1), 'shvan_92': (4.8, 1),
}


def _sf_master(slug):
    """Import a Sketchfab car (CC-BY, credited in the game) once as one mesh: long side along y, nose to +y, real
    length (SF_CARS), wheels on z = 0, centred. Materials the cars share by name (tyres, lights and glass, interior,
    underbody, plates, badges) are imported once and reused, so the glb carries those textures once."""
    if slug in _sf_masters:
        return _sf_masters[slug]
    from mathutils import Matrix, Vector
    length, front = SF_CARS[slug]
    path = SF_MODELS / slug / 'scene.gltf'
    before = set(bpy.data.objects)
    mats_before = {m.name: m for m in bpy.data.materials}
    bpy.ops.import_scene.gltf(filepath=str(path))
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == 'MESH']
    for o in meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
        # Reuse a same-named material from an earlier car (Blender names the copy "Name.001").
        for slot in o.material_slots:
            m = slot.material
            if m and m.name not in mats_before:
                base = m.name.rsplit('.', 1)[0] if m.name[-4:-3] == '.' and m.name[-3:].isdigit() else m.name
                if base in mats_before and base.startswith(('UCB_', 'RB1c_', 'Numberplates', 'Carbadges')):
                    slot.material = mats_before[base]
    for o in new:
        if o.type != 'MESH':
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    vs = [v.co for v in o.data.vertices]
    x0, x1 = min(v.x for v in vs), max(v.x for v in vs)
    y0, y1 = min(v.y for v in vs), max(v.y for v in vs)
    z0, z1 = min(v.z for v in vs), max(v.z for v in vs)
    turn = 0.0 if (y1 - y0) >= (x1 - x0) else math.pi / 2  # long side to y
    if front < 0:
        turn += math.pi
    k = length / max(x1 - x0, y1 - y0)
    o.data.transform(Matrix.Scale(k, 4) @ Matrix.Rotation(turn, 4, 'Z')
                     @ Matrix.Translation(Vector((-(x0 + x1) / 2, -(y0 + y1) / 2, -z0))))
    o.data.update()
    tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if tris > 4500:
        md = o.modifiers.new('dec', 'DECIMATE')
        md.ratio = 4500 / tris
        md.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier=md.name)
    for m in list(bpy.data.materials):  # drop this car's duplicates of shared materials (only those: the build
        if m.name not in mats_before and m.users == 0:  # script's own materials may not be used yet)
            bpy.data.materials.remove(m)
    mesh = o.data
    bpy.data.objects.remove(o, do_unlink=True)
    _sf_masters[slug] = mesh
    print(f'sf_model {slug}: {sum(len(p.vertices) - 2 for p in mesh.polygons)} tris, {(z1 - z0) * k:.2f} m tall')
    return mesh


def sf_model(slug, name, loc, face_deg=0.0):
    """Place a Sketchfab car at loc (Blender coordinates, on the ground), its nose facing `face_deg` (0 = +y)."""
    o = bpy.data.objects.new(name, _sf_master(slug))
    coll().objects.link(o)
    o.location = loc
    o.rotation_euler = (0, 0, math.radians(-face_deg))
    return o


def ph_model(slug, name, loc, face_deg=0.0, orient='back', max_tris=None, height=None):
    """Place a Poly Haven model (CC0) at loc (Blender coordinates, on the floor), facing `face_deg` (0 = +y, as
    parent()); copies share one mesh, so the glb carries it once. See _ph_master for orient / max_tris / height."""
    o = bpy.data.objects.new(name, _ph_master(slug, orient, max_tris, height))
    coll().objects.link(o)
    o.location = loc
    o.rotation_euler = (0, 0, math.radians(-face_deg))
    return o


KEEP = ('live_', 'screen_', 'meshy_', 'door', 'light_', 'window_view')


def _keep(o):
    while o is not None:
        if o.name.startswith(KEEP):
            return True
        o = o.parent
    return False


def merge_static():
    """Join everything that never changes into one mesh per material (as the office)."""
    static = [o for o in bpy.data.objects if o.type == 'MESH' and not _keep(o)]
    bpy.ops.object.select_all(action='DESELECT')
    for o in static:
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
        for md in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=md.name)
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
        if o.data.users > 1:  # shared mesh (Poly Haven chair copies): give this one its own
            o.data = o.data.copy()
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        o.select_set(False)
    by_mat = {}
    for o in static:
        by_mat.setdefault(o.data.materials[0].name if o.data.materials else 'none', []).append(o)
    for key, objs in by_mat.items():
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        if len(objs) > 1:
            bpy.ops.object.join()
        bpy.context.active_object.name = f'static_{key}'
    for grp in [o for o in bpy.data.objects if o.type == 'EMPTY' and o.name.startswith('meshy_')]:
        groups = {}
        for c in [c for c in grp.children_recursive if c.type == 'MESH']:
            bpy.ops.object.select_all(action='DESELECT')
            bpy.context.view_layer.objects.active = c
            c.select_set(True)
            for md in list(c.modifiers):
                bpy.ops.object.modifier_apply(modifier=md.name)
            groups.setdefault(c.data.materials[0].name if c.data.materials else 'none', []).append(c)
        for key, objs in groups.items():
            bpy.ops.object.select_all(action='DESELECT')
            for c in objs:
                c.select_set(True)
            bpy.context.view_layer.objects.active = objs[0]
            if len(objs) > 1:
                bpy.ops.object.join()
            bpy.context.active_object.name = f'{grp.name}__{key}'
    for e in [o for o in bpy.data.objects if o.type == 'EMPTY' and not o.children and not _keep(o)]:
        bpy.data.objects.remove(e, do_unlink=True)


def scan_cap(img):
    """Texture budget: a scan's bump and roughness maps at 512 px (the eye can't tell at room scale), colour 1K."""
    n = img.name.lower()
    return 512 if (n.endswith('_nor.jpg') or n.endswith('_rough.jpg')) else 1024


def export(out):
    out = pathlib.Path(out)
    for o in bpy.data.objects:
        if o.type == 'MESH':
            o.data.name = o.name
    out.parent.mkdir(parents=True, exist_ok=True)
    for img in bpy.data.images:
        cap = scan_cap(img)
        if img.size[0] > cap:
            img.scale(cap, max(1, int(img.size[1] * cap / img.size[0])))
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB', export_apply=True, export_yup=True,
                              export_image_format='JPEG', export_jpeg_quality=86, export_lights=False)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == 'MESH')
    print('WROTE', out, os.path.getsize(out) // 1024, 'KB', 'meshes',
          sum(1 for o in bpy.data.objects if o.type == 'MESH'), 'tris', tris)


def preview_setup(world_rgb, strength=0.4):
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = 1344
    scene.render.resolution_y = 768
    scene.view_settings.view_transform = 'AgX'
    try:
        scene.eevee.use_shadows = True
        scene.eevee.use_raytracing = True
    except AttributeError:
        pass
    world = bpy.data.worlds.new('W')
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs[0].default_value = (*world_rgb, 1)
    bg.inputs[1].default_value = strength
    cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam'))
    coll().objects.link(cam)
    scene.camera = cam
    return cam


def light(name, kind, loc, energy, color, size=None, rot=None, spot=None):
    d = bpy.data.lights.new(name, kind)
    d.energy = energy
    d.color = color
    if size and kind == 'AREA':
        d.size = size
    if spot and kind == 'SPOT':
        d.spot_size = math.radians(spot)
        d.spot_blend = 0.6
    o = bpy.data.objects.new(name, d)
    o.location = loc
    if rot:
        o.rotation_euler = rot
    coll().objects.link(o)
    return o


def shoot(path, loc, look, lens):
    scene = bpy.context.scene
    cam = scene.camera
    cam.location = Vector(loc)
    cam.data.lens = lens
    cam.rotation_euler = (Vector(look) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
