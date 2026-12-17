"""Download a finished Meshy animation task by id (when the run that sent it stopped or timed out). No credits.

  python tools/meshy/fetch_anim.py <name> <tag> <task_id> [--account 2]
  -> tests-ai/M-<name>/<name>_<tag>.glb and anim_<tag>.task.json
"""
import json
import pathlib
import subprocess
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
from common import ROOT, http, load_env, need_key  # noqa: E402

args = [a for a in sys.argv[1:] if not a.startswith('--')]
acct = 2 if '--account' in sys.argv and sys.argv[sys.argv.index('--account') + 1] == '2' else 1
name, tag, tid = args[0], args[1], args[2]
key = need_key(load_env(), 'MESHY_API_KEY' if acct == 1 else f'MESHY_API_KEY_{acct}')
st, data = http('GET', f'https://api.meshy.ai/openapi/v1/animations/{tid}', {'Authorization': f'Bearer {key}'})
res = json.loads(data)
d = ROOT / 'tests-ai' / f'M-{name}'
print(name, tag, res.get('status'), res.get('progress'))
if res.get('status') != 'SUCCEEDED':
    sys.exit(1)
(d / f'anim_{tag}.task.json').write_text(json.dumps(res, indent=2))
dest = d / f'{name}_{tag}.glb'
subprocess.run(['curl', '-sS', '-L', '--ssl-no-revoke', '-C', '-', '--retry', '5', '--retry-all-errors', '-o', str(dest),
                res['result']['animation_glb_url']], check=False)
print('  saved', dest.name, dest.stat().st_size if dest.exists() else 0)
