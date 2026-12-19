"""Commentary with emotion: eleven_v3 + audio tags from cue.py. Existing files skipped.  python tools/eleven/commentary_v3.py [--limit N]"""
import json, pathlib, sys
from concurrent.futures import ThreadPoolExecutor
HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent)); sys.path.insert(0, str(HERE))
from common import ASSETS, CONTENT, http, load_env, need_key  # noqa: E402
from cue import cue  # noqa: E402

key = need_key(load_env(), "ELEVENLABS_API_KEY")
V = json.loads((HERE / "voices.json").read_text(encoding="utf-8"))
OUT = ASSETS / "audio" / "vo" / "commentary"
lines = json.loads((CONTENT / "commentary.json").read_text(encoding="utf-8"))["lines"]
todo = [l for l in lines if not (OUT / f"{l['id']}.mp3").exists()]
if "--limit" in sys.argv:
    todo = todo[: int(sys.argv[sys.argv.index("--limit") + 1])]


def one(l):
    text, st = cue(l)
    s, b = http("POST", f"https://api.elevenlabs.io/v1/text-to-speech/{V[l['voice']]}?output_format=mp3_44100_96",
                {"xi-api-key": key, "Accept": "audio/mpeg"},
                {"text": text, "model_id": "eleven_v3", "voice_settings": {"stability": st, "similarity_boost": 0.75}}, timeout=180)
    if s != 200:
        return f"ERROR {s} {l['id']}: {b[:160]!r}"
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"{l['id']}.mp3").write_bytes(b)


errs = [e for e in ThreadPoolExecutor(3).map(one, todo) if e]
print("\n".join(errs))
print(f"made {len(todo) - len(errs)} of {len(todo)}")
