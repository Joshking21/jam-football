"""Lines up the Sketchfab cars (room_kit.sf_model) facing +y beside a red marker at +y, and renders them from above
and the side, to check each one's size and which way its nose points (room_kit.SF_CARS).

  blender -b --factory-startup -P tools/blender/preview_cars.py -- <out_prefix>
"""
import math
import sys
import pathlib
import bpy

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import room_kit as K  # noqa: E402

out = sys.argv[sys.argv.index('--') + 1]
K.start([])
for i, slug in enumerate(K.SF_CARS):
    x = i * 3.4
    K.sf_model(slug, slug, (x, 0, 0), 0)
    K.box('marker', (x, 3.6, 0.1), (0.4, 0.4, 0.2), K.mat('Red', (0.9, 0.05, 0.05)))
K.box('ground', (10, 0, -0.01), (40, 14, 0.02), K.mat('Ground', (0.35, 0.35, 0.33)))
K.preview_setup((0.7, 0.75, 0.8), 1.0)
K.light('sun', 'SUN', (0, 0, 10), 4.0, (1, 1, 1), rot=(math.radians(35), 0, math.radians(30)))
K.shoot(f'{out}_top.png', (10.2, 0, 26), (10.2, 0, 0), 30)
K.shoot(f'{out}_side.png', (10.2, -24, 3), (10.2, 0, 0.8), 40)
