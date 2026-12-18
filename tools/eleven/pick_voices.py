"""Pick a voice for every role in tools/eleven/voices.json from the ElevenLabs voice library (SPEC §17.4).

For each role it searches the shared library with the role's filters (British/Irish English, gender, age, use case,
words in the description), drops anything that names a real person or broadcaster, ranks by how often other users
picked it, adds the winner to the account (premade voices need no slot) and writes its id into voices.json.
It also writes tools/eleven/voices.picked.json (name, accent, description, preview link) for the PR, and with
--audition makes one short sample per role in tools/.cache/auditions/ (about 60 characters each).

  python tools/eleven/pick_voices.py            # search and print the picks, change nothing
  python tools/eleven/pick_voices.py --go       # add the picks to the account and fill voices.json
"""
import argparse
import json
import pathlib
import sys
import urllib.parse

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
from common import ROOT, http, load_env, need_key  # noqa: E402

HERE = pathlib.Path(__file__).resolve().parent
API = "https://api.elevenlabs.io"

# role: (library filters, words that should appear in the name/description, audition line)
ROLES = {
    "PBP": ({"gender": "male", "age": "middle_aged", "accent": "british"}, ["energetic", "commentat", "sport", "lively", "warm", "excited"],
            "And he's away down the left... it's in! What a goal for the home side!"),
    "COL": ({"gender": "female", "age": "middle_aged", "accent": "british"}, ["calm", "measured", "analytical", "clear", "professional", "confident"],
            "They've lost their shape since the break. Too much space between the lines."),
    "coach": ({"gender": "male", "age": "middle_aged", "accent": "british"}, ["northern", "yorkshire", "manchester", "lancashire", "geordie", "firm", "gruff", "strong", "deep"],
              "Right, listen. We go out there and we play our game. Nobody hides."),
    "assistant": ({"gender": "male", "age": "old", "accent": "british"}, ["dry", "kind", "warm", "west country", "scottish", "gentle", "wise"],
                  "Gaffer. A word, if you've got a minute."),
    "owner": ({"gender": "female", "age": "old", "accent": "british"}, ["composed", "elegant", "calm", "refined", "mature", "authoritative"],
              "The board expects progress this season. I trust you understand that."),
    "physio": ({"gender": "female", "age": "middle_aged", "accent": "british"}, ["calm", "soothing", "gentle", "practical", "friendly"],
               "It's a grade one strain. Ten days, if he listens to me."),
    "journalist1": ({"gender": "female", "age": "young", "accent": "british"}, ["news", "clear", "confident", "professional", "crisp"],
                    "Priya Natarajan, Meridian Sport. Is your job under threat?"),
    "journalist2": ({"gender": "male", "age": "middle_aged", "accent": "british"}, ["gravelly", "conversational", "casual", "local", "news"],
                    "Joe Kettering, the Echo. What went wrong out there today?"),
    "journalist3": ({"gender": "male", "age": "young", "accent": "british"}, ["radio", "upbeat", "clear", "friendly", "london"],
                    "Femi Adebayo-Clarke, Coastline Radio. How's the dressing room?"),
    "player1": ({"gender": "male", "age": "young", "accent": "british"}, ["young", "casual", "cheeky", "london", "energetic"],
                "Boss, I just want a fair crack at the first team."),
    "player2": ({"gender": "male", "age": "young", "accent": "irish"}, ["casual", "friendly", "conversational", "irish"],
                "I'll keep working, gaffer. You'll see."),
    "player3": ({"gender": "male", "age": "young", "accent": "british"}, ["northern", "scouse", "liverpool", "manchester", "calm", "deep"],
                "I don't get why I'm on the bench. I've done everything you asked."),
}
# Words that point at a clone of a real person (celebrity, named broadcaster, impression) - skipped.
BLOCK = ["impression", "celebrity", "famous", "like ", "parody", "clone of", "bbc", "sky sports", "itv", "talksport", "gary", "lineker",
         "attenborough", "commentator legend", "real ", "president", "king ", "prince", "trump", "obama"]


def search(key, filters, page_size=40):
    q = {"page_size": page_size, "language": "en", "sort": "cloned_by_count", **filters}
    status, body = http("GET", f"{API}/v1/shared-voices?{urllib.parse.urlencode(q)}", {"xi-api-key": key})
    if status != 200:
        raise SystemExit(f"voice library search failed {status}: {body[:200]!r}")
    return json.loads(body).get("voices", [])


def score(v, words):
    text = " ".join(str(v.get(k) or "") for k in ("name", "description", "descriptive", "use_case", "accent")).lower()
    if any(b in text for b in BLOCK):
        return -1
    hits = sum(1 for w in words if w in text)
    return hits * 10 + min(9, (v.get("cloned_by_count") or 0) // 500)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--go", action="store_true")
    ap.add_argument("--audition", action="store_true")
    ap.add_argument("--only", nargs="*")
    a = ap.parse_args()
    key = need_key(load_env(), "ELEVENLABS_API_KEY")
    vj_path = HERE / "voices.json"
    voices = json.loads(vj_path.read_text(encoding="utf-8"))
    picked_path = HERE / "voices.picked.json"
    picked = json.loads(picked_path.read_text(encoding="utf-8")) if picked_path.exists() else {}
    used = {p["library_id"] for r, p in picked.items() if not a.only or r not in a.only}
    for role, (filters, words, line) in ROLES.items():
        if a.only and role not in a.only:
            continue
        if not a.only and role in picked and not str(voices.get(role, "TODO")).startswith("TODO"):
            continue
        cands = search(key, filters)
        if len(cands) < 5:  # widen: drop the age filter
            cands += search(key, {k: v for k, v in filters.items() if k != "age"})
        ranked = sorted((c for c in cands if c["voice_id"] not in used), key=lambda c: score(c, words), reverse=True)
        ranked = [c for c in ranked if score(c, words) >= 0]
        if not ranked:
            print(f"{role:12s} no candidate")
            continue
        c = ranked[0]
        used.add(c["voice_id"])
        print(f"{role:12s} {c['name'][:28]:28s} {c.get('accent')}/{c.get('age')}/{c.get('gender')}  {str(c.get('description'))[:70]}")
        if not a.go:
            continue
        vid = c["voice_id"]
        status, body = http("POST", f"{API}/v1/voices/add/{c['public_owner_id']}/{c['voice_id']}", {"xi-api-key": key},
                            {"new_name": f"Floodlit {role}"})
        if status == 200:
            vid = json.loads(body).get("voice_id", vid)
        elif b"already" not in body.lower():
            print(f"   could not add ({status}): {body[:160]!r}")
            continue
        voices[role] = vid
        picked[role] = {"name": c["name"], "voice_id": vid, "library_id": c["voice_id"], "accent": c.get("accent"),
                        "age": c.get("age"), "gender": c.get("gender"), "description": c.get("description"),
                        "preview_url": c.get("preview_url")}
        vj_path.write_text(json.dumps(voices, indent=2) + "\n", encoding="utf-8")
        picked_path.write_text(json.dumps(picked, indent=2) + "\n", encoding="utf-8")
        if a.audition:
            out = ROOT / "tools" / ".cache" / "auditions" / f"{role}.mp3"
            out.parent.mkdir(parents=True, exist_ok=True)
            st, mp3 = http("POST", f"{API}/v1/text-to-speech/{vid}?output_format=mp3_44100_64",
                           {"xi-api-key": key, "Accept": "audio/mpeg"}, {"text": line, "model_id": "eleven_flash_v2_5"})
            if st == 200:
                out.write_bytes(mp3)
    if a.go and str(voices.get("director", "TODO")).startswith("TODO") and not str(voices.get("owner", "TODO")).startswith("TODO"):
        voices["director"] = voices["owner"]  # directors share the owner's voice with steadier settings
        vj_path.write_text(json.dumps(voices, indent=2) + "\n", encoding="utf-8")
