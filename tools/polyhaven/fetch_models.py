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
