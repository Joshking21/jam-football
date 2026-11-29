"""Shared helpers for room blockouts (docs/design/<room>/): simple shapes, materials, lights, text, cameras.
Each room script does `from blockout_lib import *` after putting this folder on sys.path.
"""
import math
import bpy
from mathutils import Vector

MATS = {}


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()
    return bpy.context.scene


def mat(name, rgb, rough=0.6, emit=None, strength=0.0, metal=0.0):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = strength
    MATS[name] = m
    return m


def box(name, center, size, m, rot_z=0.0, rot=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=center)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    o.rotation_euler = rot if rot else (0, 0, math.radians(rot_z))
    o.data.materials.append(m)
    return o


def cyl(name, center, r, h, m, axis='Z', verts=24, rot=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h, location=center)
    o = bpy.context.active_object
    o.name = name
    if rot:
        o.rotation_euler = rot
    elif axis == 'X':
        o.rotation_euler = (0, math.radians(90), 0)
    elif axis == 'Y':
        o.rotation_euler = (math.radians(90), 0, 0)
    o.data.materials.append(m)
    return o


def torus(name, center, major, minor, m):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, location=center,
                                     major_segments=64, minor_segments=8)
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(m)
    return o


def sphere(name, center, scale, m):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=1, location=center)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    o.data.materials.append(m)
    bpy.ops.object.shade_smooth()
    return o


def text(name, body, loc, size, m, rot=(math.radians(90), 0, 0), align='CENTER', bold=True):
    """Flat text standing on a wall. Default rotation faces -y (readable from the room's south side)."""
    bpy.ops.object.text_add(location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.data.body = body
    o.data.size = size
    o.data.align_x = align
    o.data.align_y = 'CENTER'
    o.data.extrude = 0.002
    o.data.materials.append(m)
    return o


def person(name, loc, face_deg, kit, skin, seated=False, height=1.8):
    """A capsule stand-in for a person (§14.2 fallback look). face_deg: 0 faces +y."""
    x, y = loc[0], loc[1]
    rz = math.radians(face_deg)
    if seated:
        hip = 0.47
        cyl(name + 'Torso', (x, y, hip + 0.33), 0.2, 0.62, kit)
        fwd = Vector((math.sin(rz), math.cos(rz), 0))
        for s in (-0.11, 0.11):
            side = Vector((math.cos(rz), -math.sin(rz), 0)) * s
            th = box(name + 'Thigh', (x + fwd.x * 0.22 + side.x, y + fwd.y * 0.22 + side.y, hip + 0.02),
                     (0.15, 0.44, 0.15), kit)
            th.rotation_euler = (0, 0, -rz)
            cyl(name + 'Shin', (x + fwd.x * 0.42 + side.x, y + fwd.y * 0.42 + side.y, hip / 2), 0.065, hip, skin)
        sphere(name + 'Head', (x, y, hip + 0.8), (0.11, 0.12, 0.13), skin)
    else:
        legs = height * 0.47
        for s in (-0.1, 0.1):
            side = Vector((math.cos(rz), -math.sin(rz), 0)) * s
            cyl(name + 'Leg', (x + side.x, y + side.y, legs / 2), 0.08, legs, kit)
        cyl(name + 'Torso', (x, y, legs + 0.33), 0.21, 0.66, kit)
        sphere(name + 'Head', (x, y, height - 0.12), (0.11, 0.12, 0.13), skin)


def light(name, kind, loc, energy, color, size=None, rot=None, spot_deg=None):
    d = bpy.data.lights.new(name, kind)
    d.energy = energy
    d.color = color
    if size is not None and kind == 'AREA':
        d.size = size
    if spot_deg and kind == 'SPOT':
        d.spot_size = math.radians(spot_deg)
        d.spot_blend = 0.6
    o = bpy.data.objects.new(name, d)
    o.location = loc
    if rot:
        o.rotation_euler = rot
    bpy.context.scene.collection.objects.link(o)
    return o


def setup_render(world_rgb=(0.02, 0.03, 0.05), w=1344, h=768):
    scene = bpy.context.scene
    world = bpy.data.worlds.new('W')
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (*world_rgb, 1)
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = w
    scene.render.resolution_y = h
    scene.view_settings.view_transform = 'AgX'
    cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam'))
    scene.collection.objects.link(cam)
    scene.camera = cam
    return cam


def shoot(prefix, name, loc, look, lens):
    scene = bpy.context.scene
    cam = scene.camera
    cam.location = Vector(loc)
    cam.data.lens = lens
    cam.rotation_euler = (Vector(look) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = f'{prefix}_{name}.png'
    bpy.ops.render.render(write_still=True)
