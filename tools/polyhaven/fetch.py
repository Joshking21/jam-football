"""Downloads Poly Haven texture scans (CC0, polyhaven.com) for the club rooms: colour, OpenGL normal and roughness at
1K, plus each scan's real-world size, into tools/blender/ph_tex/. The Blender room kit (room_kit.py, PH_SWAP) uses
them in place of the generated textures. No account or key; a generic client name; nothing about the user is sent.

  python tools/polyhaven/fetch.py            (skips files already there)
Credit: textures from Poly Haven (CC0), listed in the game's credits.
"""
import json
import pathlib
import urllib.request

OUT = pathlib.Path(__file__).resolve().parent.parent / 'blender' / 'ph_tex'
OUT.mkdir(parents=True, exist_ok=True)
UA = {'User-Agent': 'jam-asset-fetch/1.0'}

# The scans we use (see room_kit.PH_SWAP for which generated texture each replaces).
SLUGS = [
    'red_brick_03', 'concrete', 'concrete_block_wall', 'concrete_tiles', 'terrazzo_tiles', 'wood_floor_worn',
    'painted_plaster_wall', 'mocha_oak_veneer', 'oak_veneer_01', 'dark_wooden_planks', 'asphalt_02',
    'rectangular_paving', 'rubber_tiles', 'leather_red_02', 'brown_leather', 'dirty_carpet', 'blue_painted_planks',
    'metal_plate', 'painted_concrete',
]
MAPS = {'diff': 'Diffuse', 'nor': 'nor_gl', 'rough': 'Rough'}


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return r.read()


def main():
    sizes = {}
    for slug in SLUGS:
        files = json.loads(get(f'https://api.polyhaven.com/files/{slug}'))
        info = json.loads(get(f'https://api.polyhaven.com/info/{slug}'))
        sizes[slug] = info.get('dimensions')  # [width_mm, height_mm]
        for short, key in MAPS.items():
            dst = OUT / f'{slug}_{short}.jpg'
            if dst.exists():
                continue
            entry = files.get(key, {}).get('1k', {})
            url = (entry.get('jpg') or entry.get('png') or {}).get('url')
            if not url:
                print('  no', key, 'for', slug)
                continue
            dst.write_bytes(get(url))
        print('ok', slug, sizes[slug])
    (OUT / 'sizes.json').write_text(json.dumps(sizes, indent=1))


if __name__ == '__main__':
    main()
