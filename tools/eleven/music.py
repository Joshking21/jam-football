"""ElevenLabs Music: the three music tracks (SPEC §17.2). Prompts live in tools/eleven/music.json.

Dry run by default (lists the tracks and total length). Existing files are skipped.

  python tools/eleven/music.py
  python tools/eleven/music.py --go                 # needs ELEVENLABS_API_KEY and a plan with Music
  python tools/eleven/music.py --go --only music/menu_loop.mp3

Afterwards: python tools/compress/audio_slim.py music/  then  python tools/manifest.py
"""
import argparse
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
from common import ASSETS, http, load_env, need_key  # noqa: E402

HERE = pathlib.Path(__file__).resolve().parent
API = "https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128"

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--go", action="store_true")
    ap.add_argument("--only", nargs="*")
    a = ap.parse_args()
    items = {k: v for k, v in json.loads((HERE / "music.json").read_text(encoding="utf-8")).items() if not k.startswith("_")}
    todo = [(k, v) for k, v in items.items() if not a.only or k in a.only]
    print(f"{len(todo)} tracks, {sum(v['seconds'] for _, v in todo)} s in total")
    if not a.go:
        for k, v in todo:
            print(f"  {k:26s} {v['seconds']:4d}s  {v['prompt'][:70]}")
        raise SystemExit
    key = need_key(load_env(), "ELEVENLABS_API_KEY")
    for rel, v in todo:
        dest = ASSETS / "audio" / rel
        if dest.exists():
            print(f"  skip {rel} (exists)")
            continue
        body = {"prompt": v["prompt"], "music_length_ms": int(v["seconds"] * 1000), "model_id": "music_v1", "force_instrumental": True}
        status, data = http("POST", API, {"xi-api-key": key, "Accept": "audio/mpeg"}, body, timeout=400, retries=1)
        if status == 422:  # older API without force_instrumental
            body.pop("force_instrumental")
            status, data = http("POST", API, {"xi-api-key": key, "Accept": "audio/mpeg"}, body, timeout=400, retries=1)
        if status != 200:
            raise SystemExit(f"ElevenLabs Music error {status} on {rel}: {data[:300]!r}")
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)
        print(f"  {rel}  {len(data)//1024} KB")
