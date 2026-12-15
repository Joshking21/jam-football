"""Downloads Poly Haven models (CC0, polyhaven.com) as glTF at 1K into tools/blender/ph_models/<slug>/, for the Blender
room builds (room_kit.ph_model). No account or key; a generic client name; nothing about the user is sent.

  python tools/polyhaven/fetch_models.py            (skips files already there)
Credit: models from Poly Haven (CC0), listed in the game's credits.
"""
import json
import pathlib
import urllib.request

OUT = pathlib.Path(__file__).resolve().parent.parent / 'blender' / 'ph_models'
UA = {'User-Agent': 'jam-asset-fetch/1.0'}

# Chairs (picked from the sheet in Downloads/polyhaven_chairs.png): the coach's desk chair, the office guest chairs,
# the boardroom chairs, the press room's rows.
SLUGS = ['mid_century_lounge_chair', 'modern_arm_chair_01', 'dining_chair_02', 'SchoolChair_01']
# Props that replace the Blender stand-ins room by room (the user, 4 Dec: "get almost all the assets from there").
# Poly Haven has no cars (only covered_car) and its trees are 0.3-4.7M triangles, so cars and trees stay our own.
SLUGS += [
    'desk_lamp_arm_01', 'potted_plant_01', 'potted_plant_02', 'potted_plant_04',  # office, corridor, boardroom
    'Chandelier_02', 'modern_wooden_cabinet',  # boardroom
    'painted_wooden_bench', 'wall_clock', 'fire_alarm', 'WetFloorSign_01',  # corridor (+ dressing clock)
    'plastic_crate_01',  # dressing room
    'street_lamp_01', 'street_lamp_02', 'metal_trash_can', 'fire_hydrant', 'utility_box_01', 'security_camera_01',  # grounds
    'exterior_aircon_unit', 'wooden_picnic_table', 'shrub_03', 'shrub_04', 'concrete_road_barrier', 'concrete_road_barrier_02', 'covered_car',
    # Manager's House + Port Calloway Miniature Town (Pub, Harbour Cafe, High Street)
    'sofa_03', 'modern_coffee_table_01', 'wooden_bookshelf_worn', 'book_encyclopedia_set_01',
    'mantel_clock_01', 'vintage_electric_kettle', 'modern_ceiling_lamp_01',
    'outdoor_table_chair_set_01', 'wine_barrel_01', 'planter_box_01', 'CoffeeCart_01', 'industrial_wall_lamp',
]


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
        return r.read()


for slug in SLUGS:
    files = json.loads(get(f'https://api.polyhaven.com/files/{slug}'))
    g = files['gltf']['1k']['gltf']
    d = OUT / slug
    d.mkdir(parents=True, exist_ok=True)
    targets = {pathlib.Path(g['url']).name: g['url']}
    for rel, inc in (g.get('include') or {}).items():
        targets[rel] = inc['url']
    for rel, url in targets.items():
        p = d / rel
        if p.exists():
            continue
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(get(url))
        print('got', slug, rel)
print('done')
