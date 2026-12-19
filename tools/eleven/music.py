"""ElevenLabs Music: python tools/eleven/music.py [name ...]  (prompts in music.json; existing files skipped)."""
import json, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
from common import ASSETS, http, load_env, need_key  # noqa: E402

HERE = pathlib.Path(__file__).resolve().parent
OUT = ASSETS / "audio" / "music"
spec = json.loads((HERE / "music.json").read_text(encoding="utf-8"))
key = need_key(load_env(), "ELEVENLABS_API_KEY")
for name in (sys.argv[1:] or [k for k in spec if not k.startswith("_")]):
    dest = OUT / f"{name}.mp3"
    if dest.exists():
        print("skip", name); continue
    s, b = http("POST", "https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128",
                {"xi-api-key": key, "Accept": "audio/mpeg"},
                {"prompt": spec[name]["prompt"], "music_length_ms": spec[name]["ms"], "model_id": "music_v1"}, timeout=300)
    if s != 200:
        raise SystemExit(f"ElevenLabs music error {s} on {name}: {b[:300]!r}")
    OUT.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(b)
    print("made", name, len(b) // 1024, "KB")
