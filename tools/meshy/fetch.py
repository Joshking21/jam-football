"""Fetch a Meshy task's files again from its saved task record (when a download dropped), resuming partial files.

  python tools/meshy/fetch.py tests-ai/M-player-fade
"""
import json
import pathlib
import subprocess
import sys


def get(url, dest: pathlib.Path):
    for _ in range(8):
        rc = subprocess.run(['curl', '-sS', '-L', '--ssl-no-revoke', '-C', '-', '--retry', '5', '--retry-all-errors',
                             '--speed-limit', '2000', '--speed-time', '60', '-o', str(dest), url]).returncode
        if rc in (0, 33):  # 33: nothing left to resume
            return True
    return False


def main(d: pathlib.Path):
    name = d.name[2:]
    jobs = []
    m = d / 'model.task.json'
    if m.exists():
        jobs.append((json.loads(m.read_text())['model_urls']['glb'], d / f'{name}.glb'))
    r = d / 'rig.task.json'
    if r.exists():
        jobs.append((json.loads(r.read_text())['result']['rigged_character_glb_url'], d / f'{name}_rigged.glb'))
    for url, dest in jobs:
        if dest.exists() and dest.stat().st_size > 1_000_000 and dest.name.endswith('_rigged.glb') is False:
            continue
        print(dest.name, 'ok' if get(url, dest) else 'FAILED', dest.stat().st_size if dest.exists() else 0, flush=True)


if __name__ == '__main__':
    for a in sys.argv[1:]:
        main(pathlib.Path(a))
