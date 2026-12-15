"""Builds the club's executive matchday team bus (docs/design/exterior/CONCEPT-FRONT-BACK.md §4.4)
-> public/assets/models/grounds/team_bus.glb.

Three.js local frame: +Z = forward (nose), +X = right (kerb/door side), +Y = up, wheels resting on y = 0.
Blender frame: P(x, z, y) = (x, -z, y).

Separate animated/live nodes (kept by room_kit.KEEP):
  - live_wheel_fl, live_wheel_fr, live_wheel_rl1, live_wheel_rr1, live_wheel_rl2, live_wheel_rr2 (radius 0.52 m)
  - door_bus_front (pneumatic kerbside plug door, right side x = +1.28)
  - screen_bus_livery_l, screen_bus_livery_r (flank club crest + name canvas)
  - screen_bus_dest (front amber LED destination header)
  - live_bus_exhaust (tailpipe marker for night steam)

  blender -b --factory-startup -P tools/blender/build_team_bus.py -- public/assets/models/grounds/team_bus.glb
"""
import math
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import bmesh  # noqa: E402
import bpy  # noqa: E402
import room_kit as K  # noqa: E402
from room_kit import box, cyl, mat, plane  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = pathlib.Path(argv[0]).resolve()
HERE = pathlib.Path(__file__).resolve().parent
K.start([HERE / 'room_tex', HERE / 'office_tex'])


def P(x, z, y):
    return (x, -z, y)


def B(name, x, z, y, sx, sz, sy, m, rx=0.0, ry=0.0, rz=0.0, bevel=0.0):
    return box(name, P(x, z, y), (sx, sz, sy), m, rx=rx, ry=ry, rz=-rz, bevel=bevel)


def extruded_profile(name, prof_zy, width, m, bevel=0.06):
    """Extrude a (z_world, y_world) side silhouette across width along X (centred on X=0)."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    left = [bm.verts.new((-width / 2, -z, y)) for z, y in prof_zy]
    right = [bm.verts.new((width / 2, -z, y)) for z, y in prof_zy]
    bm.faces.new(left[::-1])
    bm.faces.new(right)
    n = len(prof_zy)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((left[i], left[j], right[j], right[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    K.coll().objects.link(o)
    bpy.ops.object.select_all(action='DESELECT')
    return K._finish(o, m, True, bevel)


M = {
    'primary': mat('ClubPrimary', (0.04, 0.08, 0.22), rough=0.28, metal=0.45),
    'secondary': mat('ClubSecondary', (0.86, 0.62, 0.10), rough=0.32, metal=0.35),
    'trim': mat('BusDarkTrim', (0.04, 0.045, 0.055), rough=0.55, metal=0.25),
    'glass': mat('BusGlass', (0.02, 0.03, 0.04), rough=0.12, metal=0.3),
    'cabin': mat('BusInteriorGlow', (0.15, 0.14, 0.12), rough=0.6, emit=(1.0, 0.85, 0.62), strength=1.2),
    'chrome': mat('BusChrome', (0.82, 0.84, 0.86), rough=0.16, metal=1.0),
    'tyre': mat('BusTyre', (0.025, 0.025, 0.028), rough=0.88),
    'headlamp': mat('BusHeadlamp', (0.98, 0.96, 0.90), rough=0.1, emit=(1.0, 0.95, 0.84), strength=9.0),
    'amber': mat('BusAmber', (0.95, 0.55, 0.05), rough=0.2, emit=(1.0, 0.55, 0.05), strength=5.0),
    'tail': mat('BusTail', (0.75, 0.03, 0.02), rough=0.2, emit=(0.95, 0.06, 0.03), strength=5.0),
    'roof': mat('BusRoof', (0.14, 0.15, 0.17), rough=0.45, metal=0.4),
    'screen': mat('BusScreenBase', (0.05, 0.06, 0.08), rough=0.35),
}

# --- Main aerodynamic touring coach body (13.4 m long: z -6.7 .. +6.7, width 2.52 m, height 0.42 .. 3.65 m) ---
BODY_PROF = [
    (-6.68, 0.45), (-6.72, 1.35), (-6.66, 2.75), (-6.48, 3.52), (-6.15, 3.65),
    (5.55, 3.65), (6.12, 3.55), (6.46, 3.12), (6.68, 1.75), (6.72, 0.88),
    (6.55, 0.44), (4.65, 0.42), (-6.42, 0.42),
]
extruded_profile('bus_body', BODY_PROF, 2.52, M['primary'], bevel=0.07)

# Dark charcoal lower skirt & bumper wrap
SKIRT_PROF = [
    (-6.66, 0.40), (-6.70, 0.84), (6.70, 0.84), (6.58, 0.40),
]
extruded_profile('bus_skirt', SKIRT_PROF, 2.55, M['trim'], bevel=0.03)

# Club-secondary sweeping accent stripe along both flanks
for s in (-1, 1):
    B('stripe_main', s * 1.275, -0.4, 1.38, 0.02, 11.4, 0.14, M['secondary'])
    B('stripe_thin', s * 1.275, -0.4, 1.22, 0.02, 10.6, 0.04, M['secondary'])
    # Luggage compartment panel seams
    for lz in (-1.9, -0.5, 0.9, 2.3):
        B('luggage_seam', s * 1.27, lz, 0.88, 0.015, 0.02, 0.72, M['trim'])

# Panoramic tinted side glazing + recessed mullions (proud of body by 1.5 cm)
for s in (-1, 1):
    B('side_glass', s * 1.268, -0.45, 2.48, 0.025, 11.5, 1.48, M['glass'])
    # Subtle warm interior light strip inside the top edge of the windows
    B('cabin_strip', s * 1.22, -0.45, 3.06, 0.03, 10.6, 0.12, M['cabin'])
    for mz in (-5.2, -3.5, -1.8, -0.1, 1.6, 3.3, 4.9):
        B('window_mullion', s * 1.28, mz, 2.48, 0.02, 0.07, 1.52, M['trim'])
    # Chromed waist moulding under windows
    B('waist_chrome', s * 1.278, -0.45, 1.72, 0.02, 11.7, 0.04, M['chrome'])

# Sloped panoramic windscreen + destination visor brow
B('windscreen', 0.0, 6.46, 2.45, 2.34, 0.05, 1.75, M['glass'], rx=12)
B('windscreen_frame_t', 0.0, 6.26, 3.38, 2.42, 0.12, 0.14, M['trim'])
B('windscreen_frame_b', 0.0, 6.66, 1.54, 2.42, 0.12, 0.10, M['trim'])
for s in (-1, 1):
    B('a_pillar', s * 1.21, 6.45, 2.45, 0.12, 0.14, 1.85, M['trim'], rx=12)

# Front grille, chrome louvres, headlights, fog lamps & bumper
B('front_grille', 0.0, 6.72, 1.02, 1.52, 0.06, 0.44, M['trim'], bevel=0.01)
for gy in (0.90, 1.02, 1.14):
    B('grille_bar', 0.0, 6.75, gy, 1.42, 0.03, 0.035, M['chrome'])
for s in (-1, 1):
    B('headlamp_housing', s * 0.96, 6.71, 0.98, 0.42, 0.06, 0.22, M['trim'])
    B('headlamp_lens', s * 0.96, 6.74, 0.98, 0.36, 0.03, 0.16, M['headlamp'])
    B('front_indicator', s * 1.18, 6.68, 1.04, 0.10, 0.12, 0.12, M['amber'])
    B('fog_lamp', s * 0.98, 6.70, 0.62, 0.18, 0.05, 0.09, M['headlamp'])
    # Coachwing side mirrors on extended stalks
    B('mirror_arm', s * 1.40, 6.42, 2.42, 0.34, 0.05, 0.05, M['trim'])
    B('mirror_head', s * 1.54, 6.52, 2.28, 0.12, 0.18, 0.42, M['trim'], bevel=0.02)

# Rear fascia: engine louvres, tail light clusters, high brake bar, rear window
B('rear_glass', 0.0, -6.68, 2.86, 2.05, 0.05, 0.72, M['glass'])
B('rear_grille', 0.0, -6.71, 1.12, 1.65, 0.05, 0.62, M['trim'])
for s in (-1, 1):
    B('tail_cluster', s * 1.05, -6.72, 1.20, 0.24, 0.06, 0.68, M['tail'])
    B('rear_amber', s * 1.05, -6.73, 1.56, 0.22, 0.06, 0.16, M['amber'])
B('high_brake', 0.0, -6.54, 3.44, 0.90, 0.05, 0.08, M['tail'])

# Roof climate-control pods & amber roofline clearance markers
B('roof_ac_main', 0.0, 0.4, 3.76, 1.65, 4.4, 0.24, M['roof'], bevel=0.05)
B('roof_ac_front', 0.0, 3.8, 3.73, 1.35, 1.4, 0.18, M['roof'], bevel=0.04)
for s in (-1, 1):
    for mz in (-6.1, -3.0, 0.0, 3.0, 5.8):
        B('marker_lamp', s * 1.26, mz, 3.54, 0.04, 0.12, 0.05, M['amber'])

# --- Separate animated kerbside pneumatic plug door (right side +X, near front) ---
door_parts = [
    B('door_leaf_body', 1.28, 5.55, 1.28, 0.05, 1.02, 1.72, M['primary']),
    B('door_leaf_glass', 1.29, 5.55, 2.02, 0.04, 0.84, 1.22, M['glass']),
    B('door_leaf_frame', 1.295, 5.55, 1.28, 0.03, 1.04, 0.05, M['trim']),
]
# Group under door_bus_front so teamBus.ts slides it cleanly
door_root = K.parent(door_parts, 'door_bus_front', loc=(0, 0, 0))

# --- 6 Rotating tri-axle wheels (radius 0.52 m, width 0.30 m) ---
WHEEL_R = 0.52
AXLES = [
    ('fl', -1.16, 3.85), ('fr', 1.16, 3.85),
    ('rl1', -1.16, -3.15), ('rr1', 1.16, -3.15),
    ('rl2', -1.16, -4.45), ('rr2', 1.16, -4.45),
]
for tag, wx, wz in AXLES:
    sx = 1.0 if wx > 0 else -1.0
    # Dark circular wheel-house recess tucked inboard behind the tyre + crisp top fender eyebrow
    cyl(f'wheel_well_{tag}', P(sx * 1.13, wz, WHEEL_R + 0.04), WHEEL_R + 0.09, 0.28, M['trim'], axis='X', v=20)
    B(f'wheel_brow_{tag}', sx * 1.27, wz, WHEEL_R + 0.58, 0.05, 1.12, 0.06, M['trim'])
    # Separate wheel mesh centred at its axle so local X rotation rolls it smoothly, flush outside the skirt
    tyre = cyl(f'live_wheel_{tag}', (0, 0, 0), WHEEL_R, 0.30, M['tyre'], axis='X', v=24)
    rim = cyl(f'rim_{tag}', (sx * 0.145, 0, 0), 0.33, 0.05, M['chrome'], axis='X', v=18)
    hub = cyl(f'hub_{tag}', (sx * 0.175, 0, 0), 0.12, 0.04, M['trim'], axis='X', v=12)
    bpy.ops.object.select_all(action='DESELECT')
    for part in (tyre, rim, hub):
        part.select_set(True)
    bpy.context.view_layer.objects.active = tyre
    bpy.ops.object.join()
    tyre.location = P(wx, wz, WHEEL_R)

# --- Live Canvas Surfaces (kept separate by screen_* prefix) ---
# Left flank livery (-X, faces -X -> rot=(90, 0, -90))
plane('screen_bus_livery_l', P(-1.292, -0.55, 1.38), 6.2, 0.72, M['screen'], rot=(90, 0, -90))
# Right flank livery (+X, faces +X -> rot=(90, 0, 90))
plane('screen_bus_livery_r', P(1.292, -0.55, 1.38), 6.2, 0.72, M['screen'], rot=(90, 0, 90))
# Front amber LED destination matrix (faces +Z -> Blender -Y -> rot=(90, 0, 0))
plane('screen_bus_dest', P(0.0, 6.38, 3.16), 1.85, 0.24, M['screen'], rot=(102, 0, 0))

# Exhaust marker for night steam
cyl('live_bus_exhaust', P(-0.85, -6.72, 0.36), 0.055, 0.18, M['chrome'], axis='Y', v=10)

K.merge_static()
K.export(OUT)
