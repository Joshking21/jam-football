"""Builds a match player with recorded moves (public/assets/models/players/<name>.glb) from the Meshy outputs in
tests-ai/M-player-<name>/:
  - player-<name>_rigged.glb (Mixamo skeleton), player-<name>_walking.glb, player-<name>_running.glb (basic moves)
  - player-<name>_football.glb (Meshy's motion-capture library, tools/meshy/image3d.py animate ... football)
Steps: the body cut to ~TRIS triangles (weights kept), the "mixamorig:" prefix stripped (bones, groups, clip paths),
locomotion played on the spot (the match director moves the player; only the Hips' travel is taken out, the bob and
sway stay), textures down to TEX px JPEG. Played by src/render3d/mocapRig.ts.

  blender -b --factory-startup -P tools/blender/build_match_player.py -- tests-ai/M-player-slim slim public/assets/models/players/slim.glb
Then: node tools/compress/anim_slim.mjs <glb> <glb>; node tools/compress/meshopt_models.mjs <glb>.
"""
import bpy
import os
import pathlib
import sys

argv = sys.argv[sys.argv.index('--') + 1:]
src_dir = pathlib.Path(argv[0]).resolve()
name = argv[1]
out = pathlib.Path(argv[2]).resolve()
TRIS = int(argv[3]) if len(argv) > 3 else 7000
TEX = int(argv[4]) if len(argv) > 4 else 1024

bpy.ops.wm.read_factory_settings(use_empty=True)


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    return [o for o in bpy.data.objects if o not in before]


# The Meshy files' prefix: player-<name> for players, reporter-<name> and the like for other people.
PRE = next(src_dir.glob('*_rigged.glb')).name[:-len('_rigged.glb')]
objs = import_glb(src_dir / f'{PRE}_rigged.glb')
arm = next(o for o in objs if o.type == 'ARMATURE')
meshes = [o for o in objs if o.type == 'MESH']
print('MESHES', [(o.name, len(o.data.polygons)) for o in meshes])
mesh = max(meshes, key=lambda o: len(o.data.polygons))
for o in meshes:
    if o is not mesh:
        bpy.data.objects.remove(o, do_unlink=True)

# 1. The body: collapse-decimate to the budget (vertex groups survive a collapse).
tris = sum(len(p.vertices) - 2 for p in mesh.data.polygons)
if tris > TRIS:
    mod = mesh.modifiers.new('dec', 'DECIMATE')
    mod.ratio = TRIS / tris
    mod.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = mesh
    # The decimate must run before the armature deform in the stack.
    while mesh.modifiers.find('dec') > 0:
        bpy.ops.object.modifier_move_up(modifier='dec')
    bpy.ops.object.modifier_apply(modifier='dec')
print('TRIS', tris, '->', sum(len(p.vertices) - 2 for p in mesh.data.polygons))

# 2. The clips. Library names (as Meshy writes them) -> game names; matched by the start of the action name.
LIB = {
    'Idle': 'Idle', 'Quick_Walk': 'QuickWalk', 'Run_02': 'Jog', 'RunFast': 'Run', 'Run_Fast': 'Run',
    'Lean_Forward_Sprint': 'Sprint', 'Walk_Backward': 'Backpedal', 'Run_Turn_Left': 'TurnL',
    'Run_Turn_Right': 'TurnR', 'Kick_a_Soccer_Ball': 'Kick', 'Victory_Cheer': 'Celebrate',
    # Contact and falls (..._contact.glb).
    'slide_light': 'Slide', 'sliding_stumble': 'SlideStumble', 'Hit_in_Back_While_Running': 'HitBack',
    'Step_Forward_and_Push': 'Push', 'Hit_Reaction': 'Bump', 'falling_down': 'Fall', 'Stand_Up1': 'GetUpBack',
    'Stand_Up5': 'GetUpFront', 'Sprint_and_Sudden_Stop': 'SprintStop', 'BackLeft_run': 'BackL',
    # Keeper, headers and feelings (..._keeper.glb). Dive_Down_and_Land is a plunge from a height: not used.
    'BackRight_Run': 'BackR', 'Regular_Jump': 'Jump', 'Leap_Right_and_Catch': 'SaveLeap',
    'Jump_to_Catch_and_Fall': 'HighCatch', 'Cautious_Crouch_Walk_Left': 'ShuffleL',
    'Cautious_Crouch_Walk_Right': 'ShuffleR', 'Cheer_with_Both_Hands_Up': 'Cheer', 'Catching_Breath': 'Breath',
    'Head_Hold_in_Pain': 'Despair',
    # The press room (reporters, ..._press.glb).
    'Chair_Sit_Idle_F': 'SitIdleF', 'Chair_Sit_Idle_M': 'SitIdleM', 'Sitting_Answering_Questions': 'SitTalk',
    'Phone_Conversation': 'Phone', 'Texting_Walk': 'TextWalk',
    # Reporters' reactions (..._press.glb for the later three, ..._emote.glb for the first three).
    'Sit_on_Chair_Arms_Crossed': 'SitArmsCrossed', 'Sit_Hands_on_Head_Lean_Back': 'SitHandsHead',
    'Sit_Finger_Wag_No': 'SitWagNo', 'Sitting_Clap': 'SitClap',
}
actions = {}


def take(path, rename):
    had = set(bpy.data.actions)
    new = import_glb(path)
    for act in [a for a in bpy.data.actions if a not in had]:
        base = act.name.split('|')[-2] if '|' in act.name else act.name
        game = rename(base, act.name)
        if game and game not in actions:
            act.name = game
            act.use_fake_user = True
            actions[game] = act
            print('CLIP', game, '<-', base, tuple(int(v) for v in act.frame_range))
        else:
            print('SKIP', act.name)
            bpy.data.actions.remove(act)
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)


def lib_name(base, full):
    for k in sorted(LIB, key=len, reverse=True):
        if base.startswith(k) or full.startswith(k):
            return LIB[k]
    return None


# A body-only build (no library clips bought for it): the game plays the slim player's clips on it, matched by bone
# name (all Meshy rigs share the Mixamo skeleton; a track sets a bone's whole local rotation, so the limbs point the
# same way whatever the rest pose), with the Hips height scaled.
BODY_ONLY = not any((src_dir / f'{PRE}_{part}.glb').exists() for part in ('football', 'press', 'emote'))
if not BODY_ONLY:
    for part in ('football', 'contact', 'keeper', 'press', 'emote'):
        f = src_dir / f'{PRE}_{part}.glb'
        if f.exists():
            take(f, lib_name)
    take(src_dir / f'{PRE}_walking.glb', lambda b, f: 'Walk')
    take(src_dir / f'{PRE}_running.glb', lambda b, f: 'RunBasic')
# The rigged file's own (rest) action, if any, is not wanted.
for act in list(bpy.data.actions):
    if act.name not in actions:
        bpy.data.actions.remove(act)


def all_fcurves(act):
    """Blender 5 layered actions keep F-curves in layers > strips > channelbags; older ones in act.fcurves."""
    if hasattr(act, 'layers') and len(act.layers):
        res = []
        for layer in act.layers:
            for strip in layer.strips:
                for bag in getattr(strip, 'channelbags', []):
                    res.extend(bag.fcurves)
        return res
    return list(getattr(act, 'fcurves', []))


# 3. Strip the prefix.
def strip(n):
    return n.split(':')[-1]


for b in arm.data.bones:
    b.name = strip(b.name)
for g in mesh.vertex_groups:
    g.name = strip(g.name)
for act in actions.values():
    for fc in all_fcurves(act):
        fc.data_path = fc.data_path.replace('mixamorig:', '')

# 4. On the spot: any level Hips location channel that travels (end far from start, relative to its swing) has the
# travel taken out. The vertical bob and the side-to-side sway are cycles, so they stay; the up/down channel is never
# touched (a fall ends on the ground). The kick and the cheer keep their weight shifts but not a drift.
hb = arm.data.bones['Hips']
UP = max(range(3), key=lambda i: abs(hb.matrix_local.col[i][2]))
print('HIPS UP AXIS', UP)
for act in actions.values():
    for fc in all_fcurves(act):
        if fc.data_path != 'pose.bones["Hips"].location' or fc.array_index == UP:
            continue
        ks = fc.keyframe_points
        if len(ks) < 2:
            continue
        vals = [k.co[1] for k in ks]
        rng = max(vals) - min(vals)
        drift = vals[-1] - vals[0]
        if rng > 0 and abs(drift) > 0.5 * rng:
            f0, f1 = ks[0].co[0], ks[-1].co[0]
            for k in ks:
                d = drift * (k.co[0] - f0) / (f1 - f0)
                k.co[1] -= d
                k.handle_left[1] -= d
                k.handle_right[1] -= d
            print('IN-PLACE', act.name, 'axis', fc.array_index, 'drift', round(drift, 3))

# 5. One NLA track per clip so the exporter writes them all.
arm.animation_data_create()
arm.animation_data.action = None
for pb in arm.pose.bones:
    pb.rotation_quaternion = (1, 0, 0, 0)
    pb.location = (0, 0, 0)
for n, act in actions.items():
    tr = arm.animation_data.nla_tracks.new()
    tr.name = n
    tr.strips.new(n, int(act.frame_range[0]), act)

# 6. Textures: web size.
for img in bpy.data.images:
    if img.size[0] > TEX:
        img.scale(TEX, TEX)
mesh.name = 'Player'
for m in mesh.data.materials:
    m.name = 'Player'

out.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action='DESELECT')
arm.select_set(True)
mesh.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=str(out),
    export_format='GLB',
    use_selection=True,
    export_animations=True,
    export_nla_strips=True,
    export_yup=True,
    export_image_format='JPEG',
    export_jpeg_quality=85,
)
print('WROTE', out, os.path.getsize(out) // 1024, 'KB')
