"""Renders a rigged GLB in one of its clips (one frame) from the side and the front, to check a pose.
  blender -b --factory-startup -P tools/blender/preview_pose.py -- in.glb ClipName out_prefix [frame]
"""
import math
import sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
src, clip, prefix = argv[0], argv[1], argv[2]
frame = int(argv[3]) if len(argv) > 3 else 1
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
act = next((a for a in bpy.data.actions if a.name.startswith(clip)), None)
if act is None:
    raise SystemExit(f'no clip {clip}: {[a.name for a in bpy.data.actions]}')
arm.animation_data_create()
for tr in list(arm.animation_data.nla_tracks):
    arm.animation_data.nla_tracks.remove(tr)
arm.animation_data.action = act
try:
    arm.animation_data.action_slot = act.slots[0]
except (AttributeError, IndexError):
    pass
scene = bpy.context.scene
scene.frame_set(frame)
scene.render.engine = 'BLENDER_EEVEE'
scene.render.resolution_x, scene.render.resolution_y = 640, 720
world = bpy.data.worlds.new('W')
scene.world = world
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (0.5, 0.52, 0.55, 1)
sun = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN'))
sun.data.energy = 3
sun.rotation_euler = (math.radians(50), 0, math.radians(30))
scene.collection.objects.link(sun)
cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam'))
scene.collection.objects.link(cam)
scene.camera = cam
cam.data.lens = 50
for tag, loc in (('side', (4.5, 0, 0.9)), ('front', (0, -4.5, 0.9))):
    cam.location = Vector(loc)
    cam.rotation_euler = (Vector((0, 0, 0.75)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = f'{prefix}_{tag}.png'
    bpy.ops.render.render(write_still=True)
