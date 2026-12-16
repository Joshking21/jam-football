"""Builds the game coach (public/assets/models/coach.glb) from the Meshy test outputs in tests-ai/M-coach/:
  - coach_rigged.glb (A-pose, Mixamo skeleton), coach_walking.glb, coach_running.glb (Meshy basic animations)
Steps: underarm weight fix, strip the "mixamorig:" prefix (bones + clip paths), in-place Walk and Run (no root
drift: the room code moves him), Run arm swing capped (a suit jacket balloons past ~45 degrees), a breathing
Idle with the arms settled, textures down to 1024 px JPEG.

  blender -b --factory-startup -P tools/blender/build_coach.py -- tests-ai/M-coach public/assets/models/coach.glb
Then, in this order: node tools/compress/anim_slim.mjs <glb> <glb>; node tools/compress/meshopt_models.mjs <glb>;
node tools/compress/share_textures.mjs <glb> (meshopt pulls shared textures back in, so share last).
"""
import bpy
import math
import os
import pathlib
import sys
from mathutils import Quaternion, Vector

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from fix_underarm import fix_underarm, skinned_mesh  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:]
src_dir = pathlib.Path(argv[0]).resolve()
out = pathlib.Path(argv[1]).resolve()
TEX = int(argv[2]) if len(argv) > 2 else 1024
ARM_SWING_KEEP = 0.5  # Run: keep this much of each arm key's deviation from the mean pose

bpy.ops.wm.read_factory_settings(use_empty=True)


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    return [o for o in bpy.data.objects if o not in before]


# 1. The character.
objs = import_glb(src_dir / 'coach_rigged.glb')
arm = next(o for o in objs if o.type == 'ARMATURE')
mesh = skinned_mesh()
print('UNDERARM moved', fix_underarm(arm, mesh, 0.05, 0.04))

# 2. The clips: import each file, keep its action, delete its objects.
actions = {}
for name, fname in (('Walk', 'coach_walking.glb'), ('Run', 'coach_running.glb')):
    new = import_glb(src_dir / fname)
    a2 = next(o for o in new if o.type == 'ARMATURE')
    act = a2.animation_data.action if a2.animation_data and a2.animation_data.action else None
    if act is None:
        for tr in (a2.animation_data.nla_tracks if a2.animation_data else []):
            for st in tr.strips:
                act = st.action
    act.name = name
    act.use_fake_user = True
    actions[name] = act
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)

# 2b. Gestures from Meshy's motion-capture library (tools/meshy/image3d.py animate coach ... gestures; 3 credits
# each), one file with a clip per action. Played by motion.ts: fidgets while he stands, room gestures, and QuickWalk
# between Walk and Run.
GESTURES = {
    'Long_Breathe_and_Look_Around': 'LookAround', 'Confused_Scratch': 'ScratchHead', 'Hand_on_Hip_Gesture': 'HandOnHip',
    'Scheming_Hand_Rub': 'RubHands', 'Talk_with_Hands_Open': 'TalkOpen', 'Listening_Gesture': 'Listen',
    'Agree_Gesture': 'Agree', 'Quick_Walk': 'QuickWalk',
}
gfile = src_dir / 'coach_gestures.glb'
if gfile.exists():
    had = set(bpy.data.actions)
    new = import_glb(gfile)
    for act in [a for a in bpy.data.actions if a not in had]:
        if act.name in GESTURES:
            act.name = GESTURES[act.name]
            act.use_fake_user = True
            actions[act.name] = act
        else:
            bpy.data.actions.remove(act)
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)


def all_fcurves(act):
    """Blender 5 layered actions keep F-curves in layers > strips > channelbags; older ones in act.fcurves."""
    if hasattr(act, 'layers') and len(act.layers):
        out = []
        for layer in act.layers:
            for strip in layer.strips:
                for bag in getattr(strip, 'channelbags', []):
                    out.extend(bag.fcurves)
        return out
    return list(getattr(act, 'fcurves', []))


# 3. Strip the prefix from bones, vertex groups and clip paths.
def strip(n):
    return n.split(':')[-1]


for b in arm.data.bones:
    b.name = strip(b.name)
for g in mesh.vertex_groups:
    g.name = strip(g.name)
for act in actions.values():
    for fc in all_fcurves(act):
        fc.data_path = fc.data_path.replace('mixamorig:', '')


def fcurves(act, bone, prop):
    return [fc for fc in all_fcurves(act) if fc.data_path == f'pose.bones["{bone}"].{prop}']


# 4. In place: flatten Hips horizontal travel (the channel that drifts), keep the vertical bob.
# Standing gestures that step away (Agree ~23 cm, ScratchHead ~14 cm over ~12 s) have the drift taken out evenly,
# so he ends where he started (the feet slide ~2 cm/s, too slow to see) and the hand-back to Idle doesn't snap.
for act in actions.values():
    if act.name not in GESTURES.values() or act.name == 'QuickWalk':
        continue
    for fc in fcurves(act, 'Hips', 'location'):
        ks = fc.keyframe_points
        if len(ks) < 2:
            continue
        f0, v0 = ks[0].co
        f1, v1 = ks[-1].co
        for k in ks:
            d = (v1 - v0) * (k.co[0] - f0) / (f1 - f0)
            k.co[1] -= d
            k.handle_left[1] -= d
            k.handle_right[1] -= d
for act in actions.values():
    for fc in fcurves(act, 'Hips', 'location'):
        vals = [k.co[1] for k in fc.keyframe_points]
        if not vals:
            continue
        rng = max(vals) - min(vals)
        drift = abs(vals[-1] - vals[0])
        if rng > 0 and drift > 0.5 * rng:  # monotonic travel, not a bob
            for k in fc.keyframe_points:
                k.co[1] = vals[0]
                k.handle_left[1] = vals[0]
                k.handle_right[1] = vals[0]
            print('IN-PLACE', act.name, 'Hips location', fc.array_index)

# 5. Run -> a jog. Meshy's run is a sprint (long flying stride, high back kick), cartoonish in a suit: pull every leg
# and arm key towards the clip's mean pose (shorter, quicker steps: motion.ts measures the new stride and raises the
# cadence to match his speed) and calm the bounce. The arms keep less (a suit jacket balloons past ~45 degrees).
JOG_LEGS_KEEP = 0.85
JOG_BOB_KEEP = 0.75


def cap_swing(act, bone, keep):
    fcs = sorted(fcurves(act, bone, 'rotation_quaternion'), key=lambda f: f.array_index)
    if len(fcs) != 4:
        return
    frames = sorted({k.co[0] for fc in fcs for k in fc.keyframe_points})
    qs = [Quaternion([fc.evaluate(f) for fc in fcs]).normalized() for f in frames]
    acc = Vector((0, 0, 0, 0))
    for q in qs:
        v = Vector(q)
        acc += v if v.dot(Vector(qs[0])) >= 0 else -v
    mean = Quaternion(acc).normalized()
    for f, q in zip(frames, qs):
        nq = mean.slerp(q, keep)
        for i, fc in enumerate(fcs):
            for k in fc.keyframe_points:
                if abs(k.co[0] - f) < 1e-3:
                    k.co[1] = nq[i]
                    k.handle_left[1] = nq[i]
                    k.handle_right[1] = nq[i]


run = actions['Run']
for bone in ('LeftArm', 'RightArm'):
    cap_swing(run, bone, ARM_SWING_KEEP)
for side in ('Left', 'Right'):
    for bone in ('UpLeg', 'Leg', 'Foot'):
        cap_swing(run, side + bone, JOG_LEGS_KEEP)
for fc in fcurves(run, 'Hips', 'location'):
    vals = [k.co[1] for k in fc.keyframe_points]
    m = sum(vals) / len(vals)
    for k in fc.keyframe_points:
        k.co[1] = m + (k.co[1] - m) * JOG_BOB_KEEP
        k.handle_left[1] = m + (k.handle_left[1] - m) * JOG_BOB_KEEP
        k.handle_right[1] = m + (k.handle_right[1] - m) * JOG_BOB_KEEP
print('JOG legs', JOG_LEGS_KEEP, 'bob', JOG_BOB_KEEP)

pb = arm.pose.bones
for b in pb:
    b.rotation_mode = 'QUATERNION'
arm.animation_data_create()
scene = bpy.context.scene
ARM_M = arm.matrix_world


def world_rot(name, axis, deg):
    b = pb[name]
    r = b.bone.matrix_local.to_quaternion()
    q = Quaternion(Vector(axis), math.radians(deg))
    b.rotation_quaternion = r.inverted() @ q @ r


def world_rots(name, turns):
    """Several turns about armature axes, applied in order, as one bone rotation (from its rest)."""
    q = Quaternion()
    for axis, deg in turns:
        q = Quaternion(Vector(axis), math.radians(deg)) @ q
    r = pb[name].bone.matrix_local.to_quaternion()
    pb[name].rotation_quaternion = r.inverted() @ q @ r


def head(name):
    """Posed head of a bone, armature space (after the pose is evaluated)."""
    bpy.context.view_layer.update()
    return pb[name].head.copy()


# 5b. Run: the clip's arms hang almost straight beside the hips while the legs sprint, and the body stays bolt
# upright: that is what read as "weird". Bend both elbows towards a runner's ~85 degrees and lean the chest forward.
def bone_dir(name):
    return (pb[name].tail - pb[name].head).normalized()


def elbow_angle(side):
    bpy.context.view_layer.update()
    return math.degrees(bone_dir(f'{side}Arm').angle(bone_dir(f'{side}ForeArm')))


def set_action(act):
    arm.animation_data.action = act
    try:
        arm.animation_data.action_slot = act.slots[0]
    except (AttributeError, IndexError):
        pass


RUN_ELBOW = 85.0  # degrees of bend wanted on average over the cycle
RUN_LEAN = 7.0  # degrees forward
set_action(run)
r0, r1 = (int(v) for v in run.frame_range)
for side in ('Left', 'Right'):
    fcs = sorted(fcurves(run, f'{side}ForeArm', 'rotation_quaternion'), key=lambda f: f.array_index)
    if len(fcs) != 4:
        continue
    # The hinge: at the most bent frame, the axis across upper arm and forearm, in the forearm's own frame.
    best = (-1, r0)
    for f in range(r0, r1 + 1):
        scene.frame_set(f)
        a = elbow_angle(side)
        if a > best[0]:
            best = (a, f)
    scene.frame_set(best[1])
    bpy.context.view_layer.update()
    hinge_arm = bone_dir(f'{side}Arm').cross(bone_dir(f'{side}ForeArm')).normalized()
    hinge = pb[f'{side}ForeArm'].matrix.to_quaternion().inverted() @ hinge_arm
    mean = sum((scene.frame_set(f), elbow_angle(side))[1] for f in range(r0, r1 + 1)) / (r1 - r0 + 1)
    delta = math.radians(RUN_ELBOW - mean)
    for k_i in range(len(fcs[0].keyframe_points)):
        fr = fcs[0].keyframe_points[k_i].co[0]
        q = Quaternion([fc.evaluate(fr) for fc in fcs])
        nq = q @ Quaternion(hinge, delta)
        for i, fc in enumerate(fcs):
            for k in fc.keyframe_points:
                if abs(k.co[0] - fr) < 1e-3:
                    k.co[1] = nq[i]
                    k.handle_left[1] = nq[i]
                    k.handle_right[1] = nq[i]
    after = sum((scene.frame_set(f), elbow_angle(side))[1] for f in range(r0, r1 + 1)) / (r1 - r0 + 1)
    print(f'RUN ELBOW {side}: mean {mean:.0f} -> {after:.0f} (hinge from frame {best[1]})')
for bone, share in (('Spine', 0.5), ('Spine1', 0.3), ('Spine2', 0.2)):
    fcs = sorted(fcurves(run, bone, 'rotation_quaternion'), key=lambda f: f.array_index)
    if len(fcs) != 4:
        continue
    r = pb[bone].bone.matrix_local.to_quaternion()
    lean = r.inverted() @ Quaternion(Vector((1, 0, 0)), math.radians(RUN_LEAN * share)) @ r
    for k in fcs[0].keyframe_points:
        fr = k.co[0]
        nq = lean @ Quaternion([fc.evaluate(fr) for fc in fcs])
        for i, fc in enumerate(fcs):
            for kk in fc.keyframe_points:
                if abs(kk.co[0] - fr) < 1e-3:
                    kk.co[1] = nq[i]
                    kk.handle_left[1] = nq[i]
                    kk.handle_right[1] = nq[i]
print('RUN LEAN', RUN_LEAN)

# 6. Idle: a person at rest, not the A-pose. Arms hang against the sides, elbows soft, hands a touch in front of
# the thighs; weight on one leg (that hip up and out, the other knee eased), shoulders countering; every ~6 s the
# weight moves to the other leg. The feet stay planted (leg IK, baked). Breathing and glances are added at run time
# (motion.ts), so the clip carries only the posture.
arm.animation_data.action = None
for b in pb:
    b.rotation_quaternion = (1, 0, 0, 0)
    b.location = (0, 0, 0)
bpy.context.view_layer.update()
foot_rest = {s: pb[f'{s}Foot'].head.copy() for s in ('Left', 'Right')}
knee_rest = {s: pb[f'{s}Leg'].head.copy() for s in ('Left', 'Right')}
leg_len = (pb['LeftUpLeg'].head - foot_rest['Left']).length
hips_q_rest = pb['Hips'].bone.matrix_local.to_quaternion()
print('ARM scale', tuple(round(v, 4) for v in ARM_M.to_scale()), 'leg', round(leg_len, 3))


def arm_hang_deg(side):
    """How far to turn the upper arm (about the forward axis) to hang it ARM_OUT degrees off vertical."""
    d = (pb[f'{side}Arm'].tail - pb[f'{side}Arm'].head).normalized()
    out = math.degrees(math.atan2(abs(d.x), -d.z))  # angle out from straight down, in the side plane
    return out - ARM_OUT


ARM_OUT = 4.0  # upper arm, degrees out from vertical: just clears the jacket at the hips
ARM_FWD = 6.0  # upper arm, degrees forward
ELBOW_FWD = 26.0  # forearm, degrees forward of vertical: soft elbows, hands in front of the thighs


def aim(name, direction):
    """Point a bone along an armature-space direction (shortest turn from its rest), whatever its parents do."""
    bpy.context.view_layer.update()
    b = pb[name]
    rest = b.bone.matrix_local.to_quaternion()
    rest_dir = b.bone.matrix_local.col[1].xyz.normalized()
    q = rest_dir.rotation_difference(direction.normalized()) @ rest
    m = q.to_matrix().to_4x4()
    m.translation = b.head
    b.matrix = m

# IK on the shins, targets where the feet stand, poles ahead of the knees; the pose is read back and keyed.
targets = {}
for s in ('Left', 'Right'):
    t = bpy.data.objects.new(f'ik_{s}', None)
    scene.collection.objects.link(t)
    t.location = ARM_M @ foot_rest[s]
    p = bpy.data.objects.new(f'pole_{s}', None)
    scene.collection.objects.link(p)
    p.location = ARM_M @ (knee_rest[s] + Vector((0, -0.6, 0)))
    c = pb[f'{s}Leg'].constraints.new('IK')
    c.target = t
    c.pole_target = p
    c.pole_angle = math.radians(-90)
    c.chain_count = 2
    targets[s] = (t, p, c)


def rest_pose(w, breath=0.0):
    """w = +1: weight on his left leg, -1: on his right; in between while the weight moves across."""
    for b in pb:
        b.rotation_quaternion = (1, 0, 0, 0)
        b.location = (0, 0, 0)
    # Hips: over the standing foot, a little lower (so the straight leg stays inside reach), the free side dropped.
    shift = Vector((0.05 * w, 0.0, -0.014 - 0.01 * abs(w)))
    roll = Quaternion(Vector((0, 1, 0)), math.radians(-4.5 * w))  # +w: his right hip (free side) drops
    hips = pb['Hips']
    hips.rotation_quaternion = hips_q_rest.inverted() @ roll @ hips_q_rest
    hips.location = hips_q_rest.inverted() @ shift
    # Chest counters the hips; head comes back near level with a slight tilt.
    world_rot('Spine', (0, 1, 0), 2.6 * w)
    world_rot('Spine1', (0, 1, 0), 1.8 * w)
    world_rots('Spine2', [((0, 1, 0), 0.6 * w), ((1, 0, 0), -breath)])
    world_rot('Neck', (0, 1, 0), -0.4 * w)
    world_rots('Head', [((0, 1, 0), -0.8 * w), ((1, 0, 0), 3.0)])  # chin dropped a touch: not to attention
    # Shoulders down, arms against the sides, elbows soft, hands slightly in front of the thighs.
    world_rot('LeftShoulder', (0, 1, 0), 4)
    world_rot('RightShoulder', (0, 1, 0), -4)
    for s, x in (('Left', 1), ('Right', -1)):
        aim(f'{s}Arm', Vector((x * math.sin(math.radians(ARM_OUT)), -math.sin(math.radians(ARM_FWD)), -1)))
        aim(f'{s}ForeArm', Vector((x * 0.02, -math.sin(math.radians(ELBOW_FWD)), -math.cos(math.radians(ELBOW_FWD)))))
    # The free leg: its foot eases forward and out a touch so the knee softens.
    free = 'Right' if w > 0 else 'Left'
    for s in ('Left', 'Right'):
        t = targets[s][0]
        off = Vector((0, 0, 0))
        k = max(0.0, (w if s == 'Right' else -w))
        off = Vector(((0.04 if s == 'Left' else -0.04) * k, -0.09 * k, 0.0))
        t.location = ARM_M @ (foot_rest[s] + off)
    bpy.context.view_layer.update()
    # Read the IK legs back as plain rotations, feet kept flat (their rest orientation).
    legs = {}
    for s in ('Left', 'Right'):
        for n in (f'{s}UpLeg', f'{s}Leg'):
            legs[n] = pb[n].matrix.copy()
    return legs, free


def key_pose(frame, legs):
    cons = [targets[s][2] for s in ('Left', 'Right')]
    for c in cons:
        c.mute = True
    for n in ('LeftUpLeg', 'LeftLeg', 'RightUpLeg', 'RightLeg'):
        pb[n].matrix = legs[n]
        bpy.context.view_layer.update()
    for s in ('Left', 'Right'):
        f = pb[f'{s}Foot']
        m = f.bone.matrix_local.copy()
        m.translation = f.head
        f.matrix = m
        bpy.context.view_layer.update()
    for b in pb:
        b.keyframe_insert('rotation_quaternion', frame=frame)
    pb['Hips'].keyframe_insert('location', frame=frame)
    for c in cons:
        c.mute = False


idle = bpy.data.actions.new('Idle')
idle.use_fake_user = True
set_action(idle)
# 12 s loop at 30 fps: on the right leg, a slow move across (~1.6 s), on the left, back again.
IDLE_KEYS = ((1, -1.0), (150, -0.92), (198, 1.0), (330, 0.92), (361, -1.0))
for f, w in IDLE_KEYS:
    legs, _ = rest_pose(w)
    key_pose(f, legs)
for s in ('Left', 'Right'):
    for o in targets[s][:2]:
        bpy.data.objects.remove(o, do_unlink=True)
    pb[f'{s}Leg'].constraints.remove(targets[s][2])
# Feet check: how far each foot moved from where it stands at rest, over the loop (should be ~0, plus the free
# foot's small step).
for f in (1, 100, 180, 260, 340):
    scene.frame_set(f)
    bpy.context.view_layer.update()
    print('IDLE FEET', f, [round((pb[f'{s}Foot'].head - foot_rest[s]).length, 3) for s in ('Left', 'Right')])
actions['Idle'] = idle

# 6b. Sit (docs/WIP-club-build.md §4): thighs forward, shins down, a slight lean back, forearms forward onto the
# armrests or the desk, slow breathing. The room code lowers him onto the seat (people.ts drops Sit* by 0.45 m).
# The rig faces -Y in Blender, so legs swing forward with a negative turn about world X.
SIT_SIGN = float(os.environ.get('SIT_SIGN', '-1'))
sit = bpy.data.actions.new('Sit')
sit.use_fake_user = True
arm.animation_data.action = sit
for f, breath in ((1, 0.0), (60, 1.0), (120, 0.0)):
    for b in pb:
        b.rotation_quaternion = (1, 0, 0, 0)
    for side in ('Left', 'Right'):
        world_rot(f'{side}UpLeg', (1, 0, 0), SIT_SIGN * 88)
        world_rot(f'{side}Leg', (1, 0, 0), -SIT_SIGN * 85)
        world_rot(f'{side}Foot', (1, 0, 0), SIT_SIGN * 5)
    world_rot('LeftArm', (0, 1, 0), 10)
    world_rot('RightArm', (0, 1, 0), -10)
    world_rot('LeftForeArm', (1, 0, 0), SIT_SIGN * 55)
    world_rot('RightForeArm', (1, 0, 0), SIT_SIGN * 55)
    world_rot('Spine', (1, 0, 0), -SIT_SIGN * 4)
    world_rot('Spine1', (1, 0, 0), -SIT_SIGN * (2 + breath))
    for b in pb:
        b.keyframe_insert('rotation_quaternion', frame=f)
actions['Sit'] = sit


def sit_pose(t, lean=0.0, arms=1.0):
    """The pose t of the way from standing (0) to seated (1), with an extra forward lean (degrees) and the arms'
    share of the seated pose (they reach for the armrests a little ahead of the legs)."""
    for b in pb:
        b.rotation_quaternion = (1, 0, 0, 0)
    for side in ('Left', 'Right'):
        world_rot(f'{side}UpLeg', (1, 0, 0), SIT_SIGN * 88 * t)
        world_rot(f'{side}Leg', (1, 0, 0), -SIT_SIGN * 85 * t)
        world_rot(f'{side}Foot', (1, 0, 0), SIT_SIGN * 5 * t)
    a = min(1.0, arms)
    world_rot('LeftArm', (0, 1, 0), 8 + 2 * a)
    world_rot('RightArm', (0, 1, 0), -8 - 2 * a)
    world_rot('LeftForeArm', (1, 0, 0), -10 + (SIT_SIGN * 55 + 10) * a)
    world_rot('RightForeArm', (1, 0, 0), -10 + (SIT_SIGN * 55 + 10) * a)
    world_rot('Spine', (1, 0, 0), -SIT_SIGN * (4 * t + lean))
    world_rot('Spine1', (1, 0, 0), -SIT_SIGN * (2 * t + lean * 0.6))
    world_rot('Neck', (1, 0, 0), SIT_SIGN * lean * 0.4)


# 6c. SitDown and StandUp (24 frames, 0.8 s at 30 fps): lean forward over the knees, hands to the armrests, lower
# (the room code lowers the hips in step), settle back. StandUp is the same in reverse, leaning to rise.
# The feet stay planted (ClubScene moves the hips back as the thighs swing), so the chest has to come forward over
# them, as people really do: ~30 degrees at the start of the drop and of the rise.
# Keys: (frame, sitting amount 0..1, extra forward lean in degrees, arms' share). ClubScene.SIT_KEYS mirrors the
# first two columns: change both together.
for name, keys in (('SitDown', ((1, 0.0, 0, 0.0), (9, 0.35, 30, 0.7), (17, 0.8, 20, 1.0), (24, 1.0, 0, 1.0))),
                   ('StandUp', ((1, 1.0, 0, 1.0), (8, 0.8, 28, 1.0), (16, 0.35, 30, 0.6), (24, 0.0, 0, 0.0)))):
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    arm.animation_data.action = act
    for f, t, lean, arms in keys:
        sit_pose(t, lean, arms)
        for b in pb:
            b.keyframe_insert('rotation_quaternion', frame=f)
    actions[name] = act

# 7. One NLA track per clip, so the exporter writes them all.
arm.animation_data.action = None
for b in pb:
    b.rotation_quaternion = (1, 0, 0, 0)
    b.location = (0, 0, 0)
for name in ('Idle', 'Walk', 'Run', 'Sit', 'SitDown', 'StandUp') + tuple(n for n in GESTURES.values() if n in actions):
    tr = arm.animation_data.nla_tracks.new()
    tr.name = name
    tr.strips.new(name, int(actions[name].frame_range[0]), actions[name])

# 8. Textures: web size.
for img in bpy.data.images:
    if img.size[0] > TEX:
        img.scale(TEX, TEX)
mesh.name = 'Coach'
for m in mesh.data.materials:
    m.name = 'Coach'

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
