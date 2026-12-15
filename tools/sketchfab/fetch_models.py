"""Downloads the picked Sketchfab models (CC-BY, credited in the game's credits) as glTF into
tools/blender/sf_models/<slug>/, for the Blender grounds build (room_kit.sf_model).

  python tools/sketchfab/fetch_models.py            (skips models already there)

Needs SKETCHFAB_TOKEN in .env.local (Sketchfab > Settings > Password & API). The token is read here only, never
printed or written anywhere else. A generic client name; nothing about the user is sent.
Credit: cars by Daniel Zhabotinsky (CC-BY 4.0, sketchfab.com/DanielZhabotinsky).
"""
import io
import json
import pathlib
import urllib.request
import zipfile

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / 'tools' / 'blender' / 'sf_models'
UA = 'jam-asset-fetch/1.0'

# The user's picks (5 Dec): six exotic cars and one box truck, all by Daniel Zhabotinsky, CC-BY.
MODELS = {
    'saba_v12': '3ab977050c334c13b6abb5de078b4957',
    'cheetah': 'c967ab4abbc54ae4b7933fd81a86c99c',
    'jdm_sport': '6dd4ae19c454414d9eed2bc524515d78',
    'roadster': '82fd2008ce304df688ec4dfcd42d41ce',
    'thunderbolt': '25a4ff2002834ec1b4441c57ecd7ca9f',
    'asti_stradale': '97b15b067111443ebe05840137b49c65',
    'lct_truck': '663a0953c038434a918cb85725c88ffa',
    # Everyday staff & manager cars (same artist, CC-BY 4.0) — retires all boxy procedural cars.
    'compact_07': '25c6874d173a4f6ca63e150bbd505686',
    'kiri_10': '7fd6e15785fa4aa9bfd6e31eb7c97ba6',
    'shvan_92': '09d718c9cf72401b8534d265a06a803f',
}


def token():
    for line in (ROOT / '.env.local').read_text(encoding='utf-8').splitlines():
        if line.startswith('SKETCHFAB_TOKEN='):
            return line.split('=', 1)[1].strip()
    raise SystemExit('SKETCHFAB_TOKEN missing from .env.local')


def get(url, auth=None):
    headers = {'User-Agent': UA}
    if auth:
        headers['Authorization'] = f'Token {auth}'
    with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=180) as r:
        return r.read()


tok = token()
for slug, uid in MODELS.items():
    d = OUT / slug
    if (d / 'scene.gltf').exists():
        continue
    info = json.loads(get(f'https://api.sketchfab.com/v3/models/{uid}/download', tok))
    data = get(info['gltf']['url'])  # a signed link: no token needed (and none sent)
    d.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        for m in z.infolist():
            p = (d / m.filename).resolve()
            if d.resolve() not in p.parents and p != d.resolve():
                continue  # nothing outside the model's own folder
            if m.is_dir():
                p.mkdir(parents=True, exist_ok=True)
            else:
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_bytes(z.read(m))
    print('got', slug, f'{len(data) / 1e6:.1f} MB')
print('done')
