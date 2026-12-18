"""One-off reference images for Meshy image-to-3D tests (AI-TESTS). Output: tests-ai/<id>/ (gitignored).

  python tools/fal/ref.py coach-base            # dry run: shows the prompt and cost estimate
  python tools/fal/ref.py coach-base --go       # generate (needs FAL_KEY)
"""
import argparse
import json
import pathlib
import shutil
import sys
import urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
from common import ROOT, http, load_env, need_key  # noqa: E402

# Meshy wants: one subject, whole body in frame, front view, limbs clear of the body,
# plain background, flat even light (shadows get baked into the texture otherwise).
MESHY_REF = ("Full-body character reference photo for 3D modelling. Front view, facing the camera, "
             "entire body in frame from the top of the head to the shoes with a margin all round. "
             "Standing straight in a relaxed A-pose, arms held slightly away from the body, palms facing the thighs, "
             "feet shoulder-width apart. Plain light grey seamless studio background, soft even front lighting, "
             "no harsh shadows, no props, no text, no logos. Photographic, realistic adult proportions. ")

REFS = {
    "coach-base": {
        "dir": "C1-coach-base",
        "size": [768, 1344],
        "seeds": [21, 22, 23],
        "prompt": MESHY_REF + (
            "A 45-year-old male football manager. Shaved head, completely bald, clean-shaven, no glasses. "
            "Ordinary, lived-in face, calm neutral expression, not a model. Average build. "
            "Wearing a plain dark navy two-piece suit with a single-breasted jacket buttoned, crisp white shirt, "
            "a solid bright green tie in one flat colour with no pattern, plain black leather shoes. "
            "No badge, no pocket square, no watch."
        ),
    },
    # Mood image for the office: not a Meshy reference, a look-and-light target for the room build.
    "office-mood": {
        "dir": "C2-office-mood",
        "size": [1344, 768],
        "seeds": [31, 32, 33],
        "prompt": (
            "Photograph of a football manager's office inside the old brick main stand of a small lower-league club "
            "in a British harbour town, Friday evening. A large window behind the desk looks down onto the empty "
            "floodlit pitch, floodlights on, light mist. Worn dark oak desk with drawers, an old leather swivel chair, "
            "a green banker's lamp casting warm light, a desk phone with a cord, scattered match reports and a "
            "clipboard. A whiteboard on the side wall with magnets, a small wall-mounted TV switched off, a plain "
            "visitor chair, a filing cabinet, a shelf of ring binders, a framed faded team photograph, a coat stand "
            "with a club scarf. Painted brick and plaster walls, an old radiator, half-open blinds, a worn rug. "
            "Lived-in, modest, a little cluttered, not corporate. Warm lamp light against the cool blue floodlight "
            "glow from the window. Eye level, wide view of the room, natural photographic look, muted grade. "
            "No people, no text, no logos, no readable signs."
        ),
    },
    # s32's layout, modernised: image-to-image keeps the composition (desk centred under the window).
    "office-modern": {
        "dir": "C3-office-modern",
        "size": [1344, 768],
        "seeds": [41, 42, 43],
        "init_image": "tests-ai/C2-office-mood/office-mood_s32.png",
        "strength": 0.82,
        "model": "fal-ai/flux/dev/image-to-image",
        "prompt": (
            "Photograph of a modern football manager's office in a recently renovated stadium main stand, evening. "
            "A wide window behind the desk looks down onto the floodlit pitch. A clean modern desk in pale oak and "
            "matte black steel sits centred in front of the window facing the room, with two slim monitors showing "
            "match data charts and heat maps, a tablet, a wireless keyboard, a slim desk lamp, a coffee cup. "
            "An ergonomic black mesh office chair. On the side wall a large wall-mounted touchscreen showing a "
            "tactics board with player dots, and a big flat display showing paused match footage. Smooth plaster walls "
            "in warm grey with one wall of exposed old brick, acoustic wood slat panel, recessed LED ceiling lights, "
            "a low sideboard with a small trophy, a framed club photograph, a plant. Tidy, focused, high-tech but "
            "warm, a club that invests in analysis. Cool screen glow and blue floodlight against warm interior "
            "light. Eye level, natural photographic look, muted grade. No people, no text, no logos, no readable words."
        ),
    },
    # Agreed layout (tools/blender/office_blockout.py), painted by image-to-image.
    "office-paint-hub": {
        "dir": "C5-office-paint",
        "size": [1344, 768],
        "seeds": [51, 52],
        "init_image": "tests-ai/C4-office-blockout/blockout_hub.png",
        "strength": 0.78,
        "model": "fal-ai/flux/dev/image-to-image",
        "prompt": (
    "Photograph of a football manager's office inside the main stand of a small lower-league club in a British "
    "harbour town, Friday evening. Traditional and lived-in: a large worn dark oak desk with drawers, covered in "
    "scattered card folders and match reports, coffee mugs, a green banker's lamp casting warm light, a corded desk "
    "phone with a small red light, a folded local newspaper, a sealed letter, and a tabby cat asleep on a pile of "
    "folders. A worn dark leather swivel chair behind the desk, a leather and wood guest chair across from it. "
    "In front of the desk a large modern touchscreen table glowing soft green with a tactics board and glowing "
    "player dots, the one piece of new technology in the room. A big window on one side looks onto the floodlit "
    "pitch, floodlights on, light mist. Old brick wall behind the desk with a framed red playing shirt and a faded "
    "team photograph, shelves of ring binders, a small radio, a coat stand with a scarf, a glass trophy cabinet that "
    "is nearly empty, a cork board of fixtures with coloured result stickers by the door, a wall clock, a bucket "
    "under a damp stain in the corner, a worn red rug, wooden floor. Warm lamp light against cool blue floodlight "
    "from the window and green glow from the table. Natural photographic look, muted grade, realistic materials. "
    "No people, no text, no logos, no readable words."
),
    },
    "office-paint-corner": {
        "dir": "C5-office-paint",
        "size": [1344, 768],
        "seeds": [53, 54],
        "init_image": "tests-ai/C4-office-blockout/blockout_corner.png",
        "strength": 0.78,
        "model": "fal-ai/flux/dev/image-to-image",
        "prompt": (
    "Photograph of a football manager's office inside the main stand of a small lower-league club in a British "
    "harbour town, Friday evening. Traditional and lived-in: a large worn dark oak desk with drawers, covered in "
    "scattered card folders and match reports, coffee mugs, a green banker's lamp casting warm light, a corded desk "
    "phone with a small red light, a folded local newspaper, a sealed letter, and a tabby cat asleep on a pile of "
    "folders. A worn dark leather swivel chair behind the desk, a leather and wood guest chair across from it. "
    "In front of the desk a large modern touchscreen table glowing soft green with a tactics board and glowing "
    "player dots, the one piece of new technology in the room. A big window on one side looks onto the floodlit "
    "pitch, floodlights on, light mist. Old brick wall behind the desk with a framed red playing shirt and a faded "
    "team photograph, shelves of ring binders, a small radio, a coat stand with a scarf, a glass trophy cabinet that "
    "is nearly empty, a cork board of fixtures with coloured result stickers by the door, a wall clock, a bucket "
    "under a damp stain in the corner, a worn red rug, wooden floor. Warm lamp light against cool blue floodlight "
    "from the window and green glow from the table. Natural photographic look, muted grade, realistic materials. "
    "No people, no text, no logos, no readable words."
),
    },
    # The combined office (the user, 27 Nov): s52's layout and window, s51's furniture, s54's shirts and trophies.
    "office-final": {
        "dir": "C6-office-final",
        "size": [1344, 768],
        "seeds": [61, 62],
        "init_image": "tests-ai/C5-office-paint/office-paint-hub_s52.png",
        "strength": 0.66,
        "model": "fal-ai/flux/dev/image-to-image",
        "prompt": (
            "Photograph of a football manager's office in the old main stand of a small lower-league club, evening. "
            "Exposed red brick back wall. In the middle a large worn dark oak pedestal desk with brass-handled "
            "drawers, piled with scattered card folders and match reports, coffee mugs, a green banker's lamp glowing "
            "warm, a corded phone, and a tabby cat asleep on the folders. Behind the desk a deep buttoned oxblood "
            "leather wingback chair. In the foreground a large glowing green touchscreen tactics table with player "
            "magnets. On the left the office door. On the right a big window looking out at the dark stadium at "
            "night with the floodlights on over the pitch. Against the back wall a tall wooden display unit of "
            "cubbies with old match shirts hung inside and a few trophies standing casually on the top and on the "
            "floor beside it, relaxed rather than showy, a framed red shirt and a wall clock. Wooden floor, worn "
            "red rug. Warm lamp light and soft wall lights against the cool floodlight glow from the window, gentle "
            "shadows. Natural photographic look, muted grade. No people, no text, no logos, no readable words."
        ),
    },
    # Dressing room (docs/design/dressing-room/room/): the agreed blockout's default talk shot, painted.
    "dressing-paint": {
        "dir": "C9-dressing-paint",
        "size": [1344, 768],
        "seeds": [91],
        "init_image": "docs/design/dressing-room/room/blockout_talk.png",
        "strength": 0.74,
        "model": "fal-ai/flux/dev/image-to-image",
        "prompt": (
            "Photograph of the home dressing room inside the old main stand of a small lower-league football club "
            "in a British harbour town, matchday evening, minutes before kick-off. One big room: open wooden lockers "
            "run in a U around the back wall and both side walls, each with a navy home shirt with a gold number "
            "hanging on a hook and a small cream name plate above, a long worn wooden bench in front, football boots "
            "and towels under the bench. Players in navy training tops sit on the benches facing the middle, "
            "listening. In the middle of the floor a large round navy disc with thin gold rings, and the manager in "
            "a dark suit standing on it, seen from behind. A big round ring light glows on the dark ceiling above "
            "him. Painted blockwork walls above the lockers, dark grey tiled floor, a tray of orange slices on the "
            "bench. Clean bright overhead light, slight warmth, tense quiet mood. Natural photographic look, muted "
            "grade, realistic materials. No text, no logos, no readable words, no crests."
        ),
    },
    # Corridor (docs/design/corridor/README.md, agreed list, 28 Nov): text only, no blockout.
    "corridor-mood": {
        "dir": "C10-corridor",
        "size": [1344, 768],
        "seeds": [101],
        "prompt": (
            "Photograph of the wide main corridor inside the old brick main stand of a small lower-league football "
            "club in a British harbour town, late afternoon. Eye level, standing just inside the entrance, looking "
            "down the length of the corridor. A broad corridor about four and a half metres wide: deep navy painted "
            "lower walls with a thin gold rail at waist height, cream painted brick above, a polished grey terrazzo "
            "floor with a long navy runner carpet with gold edges, round flush ceiling lights. On the left wall: a "
            "small wooden reception desk with a receptionist, a heavy wooden office door with a dark name plate and a "
            "small brass lamp above it, a dark wooden honours board with gold painted lines, a second wooden door with "
            "its brass lamp glowing warm, a coffee machine nook and a wooden bench. On the right wall: a glass "
            "trophy cabinet with one small cup, a framed match poster, a row of framed old team photographs, three "
            "waiting chairs, navy double doors, then a wide open tunnel archway in bare concrete with bright white "
            "floodlight glow at its far end and a glimpse of green grass, and a small plain door beyond it. At the "
            "far end of the corridor a glass door with daylight outside. A potted plant, an old football kit on a "
            "stand. Lived-in, modest, warm. Natural photographic look, muted grade, realistic materials. "
            "No text, no logos, no readable words, no crests."
        ),
    },
    # Boardroom (docs/design/boardroom/room/README.md, agreed list, 28 Nov): text only.
    "boardroom-mood": {
        "dir": "C11-boardroom",
        "size": [1344, 768],
        "seeds": [111],
        "prompt": (
            "Photograph of the boardroom inside the old main stand of a small lower-league football club in a "
            "British harbour town, early evening. Eye level from the doorway end, looking down a long dark polished "
            "oak table with ten buttoned oxblood leather chairs. At the far end one big window fills the wall, "
            "looking out over the floodlit pitch and the far stand at dusk; a grey-haired woman owner in a dark suit "
            "sits at the head of the table with her back to the window, lit from behind, two men in suits at her "
            "sides. Walls panelled in dark wood, a row of framed painted portraits of old club chairmen along both "
            "side walls. On the left a sideboard with a crystal decanter and glasses and a glass case with an old "
            "leather football. On the right a detailed scale model of the stadium on a plinth. Neat papers and a "
            "leather folder on the table at the near end. Warm lamp light against cool blue floodlight from the "
            "window, quiet and formal, a little old-fashioned. Natural photographic look, muted grade, realistic "
            "materials. No text, no logos, no readable words, no crests."
        ),
    },
    # Training ground (agreed list 28 Nov; site plan docs/design/site/, Training screen docs/design/training/).
    "training-mood": {
        "dir": "C12-training",
        "size": [1344, 768],
        "seeds": [121],
        "prompt": (
            "Photograph of a football club's training ground beside its stadium in a British harbour town, "
            "Wednesday afternoon, warm low autumn sun and long shadows across the grass. Eye level from the touchline. "
            "In the foreground on the right, a large whiteboard on a wheeled stand with a thin aluminium frame, "
            "covered in neat rows of small white magnets with coloured top bands, red, blue, green and yellow. "
            "Two full-size grass training pitches side by side with portable goals and nets and small floodlight "
            "poles at the corners. On the near pitch a squad of players in plain navy training tops and black shorts "
            "doing a passing drill between orange cones, with a few training mannequins and coloured poles. On the "
            "touchline a staff coach in a navy jacket holds a clipboard, and a physio kneels beside a player "
            "stretching on the grass. Ball bags, a crate of water bottles and a pile of bibs on the grass. At the far "
            "corner a small single-storey brick pavilion. Behind everything the large old red-brick main stand of the "
            "stadium and its tall floodlight pylons, harbour cranes and gulls in the distance. Natural photographic "
            "look, muted grade, realistic. No text, no logos, no readable words, no crests, no sponsors."
        ),
    },
    # Press room (agreed list 28 Nov; 2D design docs/design/press/).
    "press-mood": {
        "dir": "C13-press",
        "size": [1344, 768],
        "seeds": [131],
        "prompt": (
            "Photograph of the press conference room inside the old main stand of a historic football club, "
            "after an evening match. View from the raised camera platform at the back of the room, over the top of a "
            "television camera on a tripod, looking down the room to the top table. The top table on a low stage "
            "with a deep navy cloth skirt edged in gold, a cluster of microphones with plain coloured flags, a small "
            "nameplate and glasses of water; a bald manager in a navy suit sits in the middle answering, a press "
            "officer in a navy jacket beside him. Behind them a backdrop wall printed with a repeating pattern of "
            "simple gold shield shapes on navy, no text. Two softbox lights on stands aimed at the table. Rows of "
            "chairs with a middle aisle, full of reporters with notepads, phones and laptops, one reporter standing "
            "up to ask a question, photographers crouching at the front with cameras, one flash firing. Navy acoustic "
            "panels on the side walls, a table with a coffee urn and cups at the side. Bright TV light on the "
            "table, the room a little darker. Natural photographic look, muted grade, realistic. No text, no logos, "
            "no readable words, no sponsors."
        ),
    },
    # Tunnel (agreed list 28 Nov): from inside, looking toward the pitch light, matchday night.
    "tunnel-mood": {
        "dir": "C14-tunnel",
        "size": [1344, 768],
        "seeds": [141],
        "prompt": (
            "Photograph inside the players' tunnel of the old main stand of a historic football club, matchday "
            "night, moments before the teams walk out. Eye level, looking down a long narrow concrete tunnel that "
            "slopes gently down toward the pitch. The walls are bare concrete, painted deep navy up to shoulder "
            "height with a thin gold line, steel handrails on both sides, caged bulkhead lights in the low ceiling, "
            "black rubber matting on the floor scuffed with stud marks. Halfway down on the wall an old worn brass "
            "plate polished shiny by hands. At the far end the tunnel opens out under a concertina tunnel extension "
            "into blinding white floodlight, a glimpse of bright green grass and the crowded lit stands beyond, a "
            "haze of light. Two lines of players in navy and in white kits waiting in the tunnel, seen from behind, "
            "slightly blurred. Dramatic contrast between the dim tunnel and the glare at the end. Natural "
            "photographic look, muted grade, realistic. No text, no logos, no readable words, no sponsors."
        ),
    },
    # Exterior (agreed list 28 Nov; title design docs/design/title/): the title shot, matchday night.
    "exterior-mood": {
        "dir": "C15-exterior",
        "size": [1344, 768],
        "seeds": [151],
        "prompt": (
            "Photograph of the front of the old red-brick main stand of a historic football stadium in a British "
            "harbour town, matchday night. Wide view from the car park. A long brick facade with rows of tall lit "
            "windows, a triangular gable in the middle with a plain navy and gold shield emblem, the main entrance "
            "below it with glass front doors under a canopy, warm light inside. Along the front a row of old "
            "turnstile gates under a navy and gold painted band, a small ticket office window and a club shop. A "
            "bronze statue of a footballer on a stone plinth near the entrance. Fans in navy scarves walking toward "
            "the turnstiles, cars parked in the foreground on wet tarmac reflecting the lights. Tall floodlight "
            "pylons blazing above the stand roof, light mist in the beams, harbour cranes and town rooftops "
            "silhouetted against a deep blue night sky, gulls. Atmospheric, cinematic, natural photographic look, "
            "muted grade, realistic. No text, no logos, no readable words, no sponsors."
        ),
    },
    # The office window (docs/design/office): what the coach sees outside, by time of day.
    "window-night": {
        "dir": "C8-window",
        "size": [1536, 768],
        "seeds": [71],
        "prompt": "View from a first-floor office window high in the main stand of a small lower-league football ground in a British harbour town, looking down across the whole pitch to the far stand. " + (
            "Friday night, the floodlights on over an empty pitch, light mist in the beams, fresh mowing stripes, "
            "rows of empty seats in the far stand, harbour cranes and a few town lights beyond the roof. Calm, quiet, "
            "atmospheric. Photographic, natural colour, no people, no text, no logos, no advertising, no readable signs."
        ),
    },
    "window-day": {
        "dir": "C8-window",
        "size": [1536, 768],
        "seeds": [72],
        "prompt": "View from a first-floor office window high in the main stand of a small lower-league football ground in a British harbour town, looking down across the whole pitch to the far stand. " + (
            "Monday morning, soft overcast daylight, a groundsman on a ride-on mower cutting stripes into the pitch, "
            "empty stands, wet grass, gulls, harbour cranes and terraced rooftops beyond the far stand. Quiet working "
            "morning. Photographic, natural colour, no text, no logos, no advertising, no readable signs."
        ),
    },
    # Stadium people (Meshy batch, 15 Dec). Tintable parts are painted in flat marker colours
    # (red = shirt, yellow = scarf/hat) so the game can recolour them per club, as with the coach's tie.
    "fan-dad": {
        "dir": "P1-fans",
        "size": [768, 1344],
        "seeds": [202],
        "prompt": MESHY_REF + (
            "Arms clearly held about 30 degrees away from the body, a visible gap between arms and torso. "
            "An ordinary Black British football supporter aged 47, a dad on his way to the match. Very short "
            "close-cropped black hair greying at the temples, a short greying beard, a heavier middle-aged face with "
            "lines around the eyes, tired kind expression, not a model, not handsome, a real everyday man. Stocky "
            "build with a noticeable beer belly and broad soft shoulders, ordinary relaxed posture. Wearing a football replica shirt in one solid flat bright red with no pattern, no badge, "
            "no sponsor and no numbers, worn over a plain mid-grey hooded sweatshirt whose hood shows at the neck. "
            "A plain knitted scarf in one solid flat bright yellow hangs loose around his neck, no text, no stripes. "
            "Dark blue straight-leg jeans, plain white trainers. No watch, no jewellery, nothing in his hands."
        ),
    },
    "fan-woman30": {
        "dir": "P1-fans",
        "size": [768, 1344],
        "seeds": [213],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "Both arms hang straight down and slightly out to the sides, away from the body, with both empty hands "
            "fully visible beside the thighs, fingers relaxed. "
            "An ordinary British Pakistani woman aged 36, a football supporter on her way to a winter match. "
            "Warm brown skin, thick dark hair tied back in a low ponytail, an ordinary round face with real skin and "
            "faint lines, a small natural smile, no make-up, not a model, an everyday mum. Average build. "
            "Wearing a plain matte quilted winter jacket to the hip in one solid flat bright red, zipped up, no "
            "pockets, no shine, no logos. A plain knitted scarf in one solid flat bright yellow wrapped once around "
            "her neck, no text, no stripes, and a plain knitted bobble hat in the same flat bright yellow. Ordinary "
            "dark blue jeans, plain dark ankle boots. No bag, no jewellery."
        ),
    },
    "fan-oldboy": {
        "dir": "P1-fans",
        "size": [768, 1344],
        "seeds": [221],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "Both arms hang straight down and slightly out to the sides, away from the body, with both empty hands "
            "fully visible beside the thighs, fingers relaxed. "
            "A white British man aged 68, a lifelong football supporter who has had the same season ticket for fifty "
            "years. Weathered pale skin with deep lines, a ruddy nose, thin grey hair showing under a plain grey tweed "
            "flat cap, clean-shaven, calm stern expression, mouth closed, not a model, a real working-class pensioner. "
            "Slightly stooped, thin build. Wearing a plain matte waxed cotton jacket in olive brown, zipped, no logos, "
            "over a plain shirt and V-neck jumper in one solid flat bright red. A plain knitted scarf in one solid "
            "flat bright yellow tucked into the jacket collar, no text, no stripes. Grey wool trousers, plain brown "
            "leather shoes. No glasses, no bag, no jewellery."
        ),
    },
    "fan-kid": {
        "dir": "P1-fans",
        "size": [768, 1344],
        "seeds": [232],
        "prompt": "A real DSLR photograph of a real child, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF.replace("realistic adult proportions", "realistic child proportions") + (
            "Both arms hang straight down and slightly out to the sides, away from the body, with both empty hands "
            "fully visible beside the thighs, fingers relaxed. "
            "A mixed-race British boy aged 12 (Black and white parents), a lanky pre-teen in his last year of primary school, about 1.50 m tall with long thin arms and legs and adult-like proportions, a long face, clearly not a small child, at a football match. Light brown "
            "skin, short curly dark brown hair, a few freckles, an ordinary face, excited but mouth closed, not a "
            "child model. Skinny build, normal height for his age. Wearing a football replica shirt one size too big "
            "in one solid flat bright red with no pattern, no badge, no sponsor and no numbers, the sleeves past his "
            "elbows. A long plain knitted scarf in one solid flat bright yellow with fringed ends, hanging loose down both sides of his chest, no text, no stripes. "
            "Black tracksuit bottoms, plain white trainers. Nothing in his hands."
        ),
    },
    "fan-lad": {
        "dir": "P1-fans",
        "size": [768, 1344],
        "seeds": [241],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "Both arms hang straight down and slightly out to the sides, away from the body, with both empty hands "
            "fully visible beside the thighs, fingers relaxed. "
            "A British Chinese young man aged 23, a loud away-end football supporter. Short black hair with a "
            "skin fade, a thin moustache, an ordinary face with a few spots, a cocky half-smile, mouth closed, not a "
            "model, an everyday lad who works in a warehouse. Slim wiry build, slightly hunched shoulders. Wearing a "
            "plain zip-up hooded track jacket in one solid flat bright red, zipped to the chest, hood down, matte "
            "fabric, no logos, no stripes. A plain knitted scarf in one solid flat bright yellow knotted at his "
            "neck, no text, no stripes. Plain dark grey tapered joggers, plain black trainers. No jewellery, no cap."
        ),
    },
    "fan-woman50": {
        "dir": "P1-fans",
        "size": [768, 1344],
        "seeds": [251],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "Both arms hang straight down and slightly out to the sides, away from the body, with both empty hands "
            "fully visible beside the thighs, fingers relaxed. "
            "A Black British Caribbean woman aged 56, a season-ticket holder for thirty years. Dark brown skin, "
            "short natural greying hair, small round wire glasses, laughter lines, a calm warm expression with her "
            "mouth closed, not a model, an everyday school dinner lady. Full-figured build. Wearing a plain matte "
            "knee-length wool winter coat in charcoal grey, buttoned, no logos. A plain knitted scarf in one solid "
            "flat bright yellow wound around her neck, no text, no stripes, and a plain knitted bobble hat in one "
            "solid flat bright red. Black trousers, plain flat black shoes. No bag, no jewellery."
        ),
    },
    "staff-steward": {
        "dir": "P2-matchday",
        "size": [768, 1344],
        "seeds": [301],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "Both arms hang straight down and slightly out to the sides, away from the body, with both empty hands "
            "fully visible beside the thighs, fingers relaxed. "
            "A white British woman aged 44, a football stadium steward on a cold matchday. Fair skin with a "
            "weathered outdoor complexion, mousy brown hair scraped back in a tight ponytail, no make-up, a firm "
            "no-nonsense expression with her mouth closed, not a model. Sturdy average build. Wearing a plain "
            "fluorescent yellow high-visibility vest with two silver reflective bands around the middle, no text, "
            "no logos, worn over a plain black padded winter jacket zipped to the chin. A small black radio earpiece "
            "with a coiled wire. Plain black work trousers, black safety boots. No hat, no gloves, no jewellery."
        ),
    },
    "staff-photographer": {
        "dir": "P2-matchday",
        "size": [768, 1344],
        "seeds": [311],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "His left arm hangs straight down slightly away from the body, the empty hand fully visible beside the "
            "thigh. His right hand holds a black professional camera with a long telephoto lens by its grip, "
            "lowered at his side, pointing at the ground. "
            "A British Indian man aged 54, a pitchside press photographer at a football match. Medium brown skin, "
            "short grey hair receding at the temples, a neat grey moustache, tired friendly eyes, mouth closed, "
            "slightly heavy middle-aged build, not a model. Wearing a plain orange bib vest with no text or logos "
            "over a dark green waterproof jacket, plain dark grey cargo trousers, black walking boots. A plain "
            "black camera bag on a strap across his body. No hat, no glasses, no jewellery."
        ),
    },
    "staff-ballboy": {
        "dir": "P2-matchday",
        "size": [768, 1344],
        "seeds": [321],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "Both arms hang straight down and slightly out to the sides, away from the body, with both empty hands "
            "fully visible beside the thighs, fingers relaxed. "
            "A mixed-race British teenage boy aged 15, a ball boy at a professional football match, as tall as a "
            "small adult, gangly teenage proportions, long legs. Light brown skin, short curly black hair, a shy "
            "serious expression with his mouth closed, not a model. Wearing a plain bright red zipped tracksuit "
            "jacket and plain bright red tracksuit trousers, no stripes, no text, no logos, plain black trainers. "
            "No hat, no gloves, no jewellery."
        ),
    },
    "staff-mascot": {
        "dir": "P2-matchday",
        "size": [768, 1344],
        "seeds": [331],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "Both arms held slightly out to the sides, away from the body, both big padded costume hands fully "
            "visible, empty. "
            "A person wearing a full-body football club mascot costume: a big friendly lion. An oversized soft "
            "foam lion head with a shaggy golden-brown mane, big round friendly eyes, a smiling closed mouth and a "
            "dark nose, slightly worn and well loved. The body is plush fur in plain bright red, a slightly round "
            "belly, a plain bright yellow football shirt with no text, no numbers, no logos worn over the fur. "
            "Big padded lion paws as hands, oversized furry lion feet. A short tufted tail. Real fabric and fur "
            "texture, real costume seams, photographed in a studio."
        ),
    },
    "player-slim": {
        "dir": "P3-players",
        "size": [768, 1344],
        "seeds": [402],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "Both arms hang straight down and slightly out to the sides, away from the body, with both empty hands "
            "fully visible beside the thighs, fingers relaxed. "
            "A Brazilian professional footballer aged 23, a quick winger, an ordinary-looking lower-league pro, not a model, not a fashion shoot. Light tan skin, short dark wavy hair with "
            "a neat fade, light stubble, a calm focused expression with his mouth closed, not a model. Slim, lean "
            "athletic build with toned calves and thighs. Wearing a plain bright red short-sleeved football shirt, "
            "plain bright yellow football shorts, plain bright red football socks with no markings at all pulled up over shin pads, plain matte "
            "black studded football boots. No numbers, no badges, no stripes, no text, no brand logos anywhere. Bare clean arms with no tattoos. No jewellery."
        ),
    },
    # More player bodies for variety (user, 17 Dec): one Meshy body each, red/yellow kit for the colour mask.
    "player-twists": {
        "dir": "P8-players",
        "size": [768, 1344],
        "seeds": [801],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "Both arms hang straight down and slightly out to the sides, away from the body, with both empty hands "
            "fully visible beside the thighs, fingers relaxed. "
            "A Ghanaian professional footballer aged 24, a box-to-box midfielder. Deep dark brown skin, short black twists on top with the sides cut short, clean-shaven. Athletic, broad-shouldered build, strong thighs. An ordinary-looking lower-league pro, not a model, not a fashion shoot, calm expression with his mouth closed. "
            "Wearing a plain bright red short-sleeved football shirt, plain bright yellow football shorts, plain bright red football socks with no markings at all pulled up over shin pads, plain matte black studded football boots. No numbers, no badges, no stripes, no text, no brand logos anywhere. Bare clean arms with no tattoos. No jewellery."
        ),
    },
    "player-ginger": {
        "dir": "P8-players",
        "size": [768, 1344],
        "seeds": [802],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "Both arms hang straight down and slightly out to the sides, away from the body, with both empty hands "
            "fully visible beside the thighs, fingers relaxed. "
            "A Scottish professional footballer aged 29, a centre-back. Pale freckled skin, short ginger hair swept back, a full trimmed ginger beard. Tall, solid, heavy-boned build. An ordinary-looking lower-league pro, not a model, not a fashion shoot, calm expression with his mouth closed. "
            "Wearing a plain bright red short-sleeved football shirt, plain bright yellow football shorts, plain bright red football socks with no markings at all pulled up over shin pads, plain matte black studded football boots. No numbers, no badges, no stripes, no text, no brand logos anywhere. Bare clean arms with no tattoos. No jewellery."
        ),
    },
    "player-bun": {
        "dir": "P8-players",
        "size": [768, 1344],
        "seeds": [813],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "Both arms hang straight down and slightly out to the sides, away from the body, with both empty hands "
            "fully visible beside the thighs, fingers relaxed. "
            "An Argentine professional footballer aged 27 of Italian descent, an attacking midfielder. Fair olive Mediterranean skin, dark brown straight hair pulled back tight into a small man bun high on the back of his head, the hair smooth on top, a short neat dark beard. Lean, medium build. The shorts are bright yellow, clearly yellow, not red. An ordinary-looking lower-league pro, not a model, not a fashion shoot, calm expression with his mouth closed. "
            "Wearing a plain bright red short-sleeved football shirt, plain bright yellow football shorts, plain bright red football socks with no markings at all pulled up over shin pads, plain matte black studded football boots. No numbers, no badges, no stripes, no text, no brand logos anywhere. Bare clean arms with no tattoos. No jewellery."
        ),
    },
    "player-veteran": {
        "dir": "P8-players",
        "size": [768, 1344],
        "seeds": [804],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "Both arms hang straight down and slightly out to the sides, away from the body, with both empty hands "
            "fully visible beside the thighs, fingers relaxed. "
            "An English professional footballer aged 34, a veteran holding midfielder near the end of his career. Fair weathered skin, completely bald shaved head, short greying stubble, a few lines round the eyes. Stocky, thick-set build, a slightly heavier middle. An ordinary-looking lower-league pro, not a model, not a fashion shoot, calm expression with his mouth closed. "
            "Wearing a plain bright red short-sleeved football shirt, plain bright yellow football shorts, plain bright red football socks with no markings at all pulled up over shin pads, plain matte black studded football boots. No numbers, no badges, no stripes, no text, no brand logos anywhere. Bare clean arms with no tattoos. No jewellery."
        ),
    },
    "player-fade": {
        "dir": "P8-players",
        "size": [768, 1344],
        "seeds": [815],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "Both arms hang straight down and slightly out to the sides, away from the body, with both empty hands "
            "fully visible beside the thighs, fingers relaxed. "
            "A Japanese professional footballer aged 21, a quick winger. Light skin, straight black hair cut in a short textured crop with a skin fade at the sides, clean-shaven. Slim, light, wiry build, shorter than average. The shirt is one solid red all over including a plain red round collar and red sleeve ends, no trim of any other colour. The shorts are lemon yellow, clearly yellow, not orange. An ordinary-looking lower-league pro, not a model, not a fashion shoot, calm expression with his mouth closed. "
            "Wearing a plain bright red short-sleeved football shirt, plain bright yellow football shorts, plain bright red football socks with no markings at all pulled up over shin pads, plain matte black studded football boots. No numbers, no badges, no stripes, no text, no brand logos anywhere. Bare clean arms with no tattoos. No jewellery."
        ),
    },
    # The match referee (user, 17 Dec): one Meshy body for the referee and both linesmen (varied in the game). Shirt red
    # and shorts/socks yellow like the players, so the same colour mask tints his kit per match.
    "referee": {
        "dir": "P7-referee",
        "size": [768, 1344],
        "seeds": [701, 702],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "Both arms hang straight down and slightly out to the sides, away from the body, with both empty hands "
            "fully visible beside the thighs, fingers relaxed. "
            "A professional football referee aged 41, an ordinary-looking match official, not a model, not a fashion "
            "shoot. Fair skin with a little weathering, short neat greying brown hair, clean-shaven, a calm firm "
            "expression with his mouth closed. Fit, lean runner's build, average height. Wearing a plain bright red "
            "short-sleeved referee shirt with a collar and two buttoned chest pockets, plain bright yellow football "
            "shorts, plain bright yellow football socks with no markings pulled up to the knee, plain matte black "
            "studded football boots, a plain black sports watch on his left wrist. No numbers, no badges, no stripes, "
            "no text, no brand logos anywhere. No whistle, no cards, no flag, nothing in his hands. Bare clean arms "
            "with no tattoos. No jewellery."
        ),
    },
    "player-stocky": {
        "dir": "P3-players",
        "size": [768, 1344],
        "seeds": [411],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "Both arms hang straight down and slightly out to the sides, away from the body, with both empty hands "
            "fully visible beside the thighs, fingers relaxed. "
            "A Nigerian-born professional footballer aged 29, a tough centre-back, an ordinary-looking lower-league "
            "pro, not a model, not a fashion shoot. Deep dark brown skin, short twisted hair, a full short black "
            "beard, a small scar through his left eyebrow, a stern expression with his mouth closed. Stocky, broad "
            "and powerful build, thick neck, thick thighs, heavy shoulders. A full black tattoo sleeve on his left "
            "forearm, white strapping tape around his right wrist. Wearing a plain bright red short-sleeved football "
            "shirt, plain bright yellow football shorts, plain bright yellow football socks with no markings pulled "
            "up over shin pads, plain matte black studded football boots. No numbers, no badges, no stripes, no "
            "text, no brand logos anywhere. No jewellery."
        ),
    },
    "player-keeper": {
        "dir": "P3-players",
        "size": [768, 1344],
        "seeds": [422, 423],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "Both arms hang straight down and slightly out to the sides, away from the body, both gloved hands "
            "fully visible beside the thighs, fingers relaxed and open. "
            "A Polish professional football goalkeeper aged 33, an ordinary-looking lower-league pro, not a model, "
            "not a fashion shoot. Pale skin, very tall and long-limbed with broad shoulders, light brown hair tied "
            "back in a short bun, a short scruffy fair beard, a slightly crooked nose, calm watchful eyes, mouth "
            "closed. A small dark tattoo of a date on the side of his neck. Wearing a plain bright red long-sleeved "
            "goalkeeper shirt with padded elbows, plain bright yellow goalkeeper shorts, plain bright yellow socks "
            "with no markings pulled up over shin pads, plain matte black studded football boots, big plain solid white "
            "goalkeeper gloves with no markings at all. A completely unbranded blank training kit, as if homemade: "
            "no swoosh, no stripes, no numbers, no badges, no labels, no text, no logos of any kind on the shirt, "
            "shorts, socks, gloves or boots. No jewellery."
        ),
    },
    "reporter-priya": {
        "dir": "P9-reporters",
        "size": [768, 1344],
        "seeds": [901],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "Both arms hang straight down and slightly out to the sides, away from the body, with both empty hands "
            "fully visible beside the thighs, fingers relaxed. "
            "An ordinary British Indian woman aged 38, a football reporter for a regional sports website, photographed like a plain staff ID photo: not a model, not glamorous, not a fashion shoot, light everyday make-up only. Warm brown skin with real skin texture, dark brown hair pulled back in a low ponytail, thin dark-rimmed rectangular glasses, small plain stud earrings, an alert, slightly sceptical closed-mouth expression. Average build. Wearing a plain navy single-breasted blazer, open, over a plain cream crew-neck top, plain charcoal straight-leg trousers, plain black flat leather shoes. No lanyard, no badge, no text, no brand logos anywhere. No bag, nothing in her hands."
        ),
    },
    "reporter-joe": {
        "dir": "P9-reporters",
        "size": [768, 1344],
        "seeds": [902],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "Both arms hang straight down and slightly out to the sides, away from the body, with both empty hands "
            "fully visible beside the thighs, fingers relaxed. "
            "An ordinary white English man aged 56, a long-serving football reporter for a small local newspaper, not a model, not a fashion shoot. Ruddy fair skin with broken veins on the cheeks, thinning sandy-grey hair combed to one side, a grey moustache, wire-rimmed glasses, heavy-lidded tired eyes, a dry closed-mouth half smile. Soft heavy build with a round paunch. Wearing a slightly rumpled plain brown wool sports jacket, open, over a plain pale blue button-down shirt with the top button undone and no tie, plain grey trousers, plain brown leather lace-up shoes. No lanyard, no badge, no pattern, no text, no brand logos anywhere. Nothing in his hands."
        ),
    },
    "reporter-femi": {
        "dir": "P9-reporters",
        "size": [768, 1344],
        "seeds": [903],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "Both arms hang straight down and slightly out to the sides, away from the body, with both empty hands "
            "fully visible beside the thighs, fingers relaxed. "
            "An ordinary Black British man aged 31, a football reporter for a local radio station, not a model, not a fashion shoot. Dark brown skin with real skin texture, short black hair in a neat low fade, a short full black beard, friendly attentive closed-mouth expression. Lean average build. Wearing a plain olive green zip-up bomber jacket, open, over a plain mid-grey crew-neck jumper, plain dark blue jeans, plain white low-top trainers with no logos. No headphones, no lanyard, no badge, no text, no brand logos anywhere. Nothing in his hands."
        ),
    },
    "staff-suit-man": {
        "dir": "P4-staff",
        "size": [768, 1344],
        "seeds": [501],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "Both arms hang straight down and slightly out to the sides, away from the body, with both empty hands "
            "fully visible beside the thighs, fingers relaxed. "
            "A British Lebanese businessman aged 61, the chairman of a historic football club, not a model, not a "
            "fashion shoot. Olive skin, thick swept-back silver hair, a neatly trimmed salt-and-pepper beard, heavy "
            "dark eyebrows, deep laugh lines, a confident closed-mouth half smile. Comfortable well-fed build with a "
            "slight paunch. Wearing a well-cut charcoal grey three-piece wool suit with the jacket open, a white "
            "shirt, a plain bright red silk tie, a plain bright yellow silk pocket square, a slim silver wristwatch "
            "on his left wrist, polished dark brown leather brogues. No glasses, no rings, no badges, no text, no logos."
        ),
    },
    "staff-suit-woman": {
        "dir": "P4-staff",
        "size": [768, 1344],
        "seeds": [512],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "Both arms hang straight down and slightly out to the sides, away from the body, with both empty hands "
            "fully visible beside the thighs, fingers relaxed. "
            "An ordinary middle-aged British Nigerian woman aged 47, the chief executive of a lower-league football "
            "club, photographed like a plain staff ID photo: not a model, not glamorous, not a fashion shoot, no "
            "make-up. Dark brown skin, a round full face with real skin texture, faint lines on her forehead and "
            "under tired eyes, a few grey hairs at her temples, short natural hair cropped close, small gold stud "
            "earrings, a direct no-nonsense expression with her mouth closed. Fuller, heavier build with wide hips "
            "and a soft middle. Wearing a slightly creased navy blue trouser suit with the jacket open, a plain "
            "bright red blouse underneath, flat plain black leather shoes. No glasses, no lanyard, no badges, no "
            "text, no logos, no rings."
        ),
    },
    "staff-tracksuit": {
        "dir": "P4-staff",
        "size": [768, 1344],
        "seeds": [521],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "Both arms hang straight down and slightly out to the sides, away from the body, with both empty hands "
            "fully visible beside the thighs, fingers relaxed. "
            "An ordinary British Greek-Cypriot man aged 46, the assistant coach of a lower-league football club, a "
            "former player gone a bit soft, photographed like a plain staff ID photo: not a model, not a fashion "
            "shoot. Olive skin weathered from years outdoors, short curly black hair going grey at the sides, two "
            "days of greying stubble, a slightly broken nose, crow's feet, a dry knowing look with his mouth "
            "closed. Solid build with a small belly. A plain silver whistle on a black cord round his neck. Wearing "
            "a plain bright red zipped training jacket with the zip half down over a plain dark grey t-shirt, plain "
            "navy blue tracksuit trousers, plain black trainers. No stripes, no badges, no text, no brand logos "
            "anywhere. No hat, no glasses, no rings."
        ),
    },
    "staff-groundsman": {
        "dir": "P4-staff",
        "size": [768, 1344],
        "seeds": [531],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "Both arms hang straight down and slightly out to the sides, away from the body, with both empty hands "
            "fully visible beside the thighs, fingers relaxed. "
            "An ordinary Scottish man aged 63, the head groundsman of an old football club who has looked after the "
            "pitch for thirty years, photographed like a plain staff ID photo: not a model. Ruddy, wind-burnt fair "
            "skin, thinning grey hair, a bushy faded ginger-and-grey beard, bushy eyebrows, deep wrinkles, big "
            "rough hands, a gruff proud expression with his mouth closed. Wiry, slightly stooped build. Wearing a "
            "plain dark bottle-green work fleece zipped up, a plain bright yellow high-visibility waistcoat with "
            "no text open over it, plain dark olive work trousers with knee pads, grass stains on the knees, "
            "muddy black rubber wellington boots. No hat, no gloves, no glasses, no badges, no text, no logos."
        ),
    },
    "prop-dugout": {
        "dir": "P5-props",
        "size": [1344, 768],
        "seeds": [601],
        "prompt": (
            "A real DSLR product photograph, not a 3D render, not an illustration. A single object isolated on a "
            "plain light grey seamless studio background, soft even lighting, three-quarter front view from slightly "
            "above, the whole object in frame with a margin all round, no people, no text, no logos. "
            "A football stadium team dugout for a lower-league club, about 6 metres long: a curved shell of clear "
            "slightly scuffed perspex on a dark grey painted steel frame, with a low curved roof of the same perspex. "
            "Inside, one row of eight padded bucket seats in plain bright red with headrests, on a low concrete "
            "plinth. Real wear: scuffs, a little dirt at the base, faint water marks on the perspex."
        ),
    },
    "prop-tvcamera": {
        "dir": "P5-props",
        "size": [768, 1344],
        "seeds": [612, 613],
        "prompt": (
            "A real DSLR product photograph, not a 3D render, not an illustration. A single object isolated on a "
            "plain light grey seamless studio background, soft even lighting, side three-quarter view at eye level, "
            "the whole object in frame from the tripod feet to the top of the camera with a margin all round, no "
            "people, no text, no logos, no brand names. "
            "A standard professional broadcast television camera on a tall tripod, the kind used pitchside at "
            "football matches. The tripod is tall: three long straight black telescopic legs fully extended, "
            "spread wide, with a ground spreader near the feet, so the camera sits at a standing adult's eye "
            "height, about 1.6 metres off the floor. On top, a heavy fluid head with two long pan bars sticking "
            "out backwards. The camera: a clean dark grey rectangular body, a long black box-shaped zoom lens "
            "with zoom and focus controls on the side, a rectangular black lens hood at the front, a small "
            "viewfinder monitor on top at the back. No rain cover, no antenna, no extra gadgets. Slight real "
            "wear: scuffed paint, worn rubber grips."
        ),
    },
    "prop-hamper": {
        "dir": "P5-props",
        "size": [1024, 1024],
        "seeds": [621],
        "prompt": (
            "A real DSLR product photograph, not a 3D render, not an illustration. A single object isolated on a "
            "plain light grey seamless studio background, soft even lighting, three-quarter front view from slightly "
            "above, the whole object in frame with a margin all round, no people, no text, no logos, no brand names. "
            "An old football club kit hamper: a big rectangular wicker laundry basket about 1 metre long, woven "
            "from brown cane, with a hinged wicker lid propped half open, worn leather corner protectors, two "
            "leather strap buckles at the front and rope handles at each end, on four small black castor wheels. "
            "Inside, neatly folded plain bright red football shirts and a few rolled plain white towels showing at "
            "the top. Real wear: frayed cane, darkened handles, scuffs on the leather."
        ),
    },
    "prop-physiobag": {
        "dir": "P5-props",
        "size": [1024, 1024],
        "seeds": [631],
        "prompt": (
            "A real DSLR product photograph, not a 3D render, not an illustration. A single object isolated on a "
            "plain light grey seamless studio background, soft even lighting, three-quarter front view from slightly "
            "above, the whole object in frame with a margin all round, no people, no text, no logos, no brand names. "
            "A football physio's pitchside medical bag: a sturdy holdall about 50 cm long made of plain bright red "
            "heavy nylon with black trim, a plain white medical cross on the side and nothing else printed, a "
            "black padded carry handle on top and a black shoulder strap, zipped shut, a mesh side pocket with "
            "a rolled white bandage and a plain white plastic water bottle in it. Real wear: scuffs, grass stains "
            "and mud on the base, slightly faded nylon."
        ),
    },
    # Look target for the dressing-room shirts (Blender build): not a Meshy reference.
    "look-locker-shirt": {
        "dir": "P6-stand-ins",
        "size": [1024, 1024],
        "seeds": [641],
        "prompt": (
            "A real DSLR photograph, not a 3D render, not an illustration. Inside a football club's home dressing "
            "room, straight-on view at chest height of three open wooden lockers side by side, dark oak dividers, a "
            "cream name plate above each locker. In each locker a football shirt hangs on a curved wooden coat "
            "hanger over a thin steel rail, seen from the back: plain deep navy short-sleeved shirt with a gold "
            "ribbed crew collar and gold cuffs, a big plain gold squad number on the back and no name, the soft "
            "fabric hanging naturally with gentle folds at the hem, sleeves drooping a little. A pair of football "
            "boots under the wooden bench below. Soft overhead light, calm and tidy before a match. No logos, no "
            "badges, no sponsor, no brand names, no readable text."
        ),
    },
    # Meshy reference for the office cat (replaces the Blender stand-in).
    "reporter-amina": {
        "dir": "P10-reporters",
        "size": [768, 1344],
        "seeds": [921],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "Both arms hang straight down and slightly out to the sides, away from the body, with both empty hands fully visible beside the thighs, fingers relaxed. " + 'An ordinary British Somali woman aged 27, a football podcaster and digital reporter, not a model, not glamorous, not a fashion shoot, no make-up. Deep brown skin with real texture, a plain dark bottle-green hijab neatly wrapped, a lively, curious closed-mouth expression. Slim build. Wearing a plain mid-blue denim jacket, open, over a plain black long-sleeved top, a plain long charcoal skirt to the ankles, plain white trainers. No lanyard, no badge, no text, no brand logos anywhere. Nothing in her hands.'
        ),
    },
    "reporter-gareth": {
        "dir": "P10-reporters",
        "size": [768, 1344],
        "seeds": [922],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "Both arms hang straight down and slightly out to the sides, away from the body, with both empty hands fully visible beside the thighs, fingers relaxed. " + 'An ordinary Welsh man aged 44, a radio football reporter, not a model, not a fashion shoot. Fair skin, a shaved bald head, a short full dark-brown beard flecked with grey, heavy dark eyebrows, a blunt sceptical closed-mouth expression. Broad, solid build. Wearing a plain dark navy quilted gilet, zipped half way, over a plain red-and-dark-green tartan check flannel shirt, plain dark grey chinos, plain brown leather boots. No lanyard, no badge, no text, no brand logos anywhere. Nothing in his hands.'
        ),
    },
    "reporter-elena": {
        "dir": "P10-reporters",
        "size": [768, 1344],
        "seeds": [923],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "Both arms hang straight down and slightly out to the sides, away from the body, with both empty hands fully visible beside the thighs, fingers relaxed. " + 'An ordinary Portuguese-born woman aged 52, the chief football writer of a national newspaper, not a model, not glamorous, not a fashion shoot, light everyday make-up only. Olive skin with real lines, a short silver-grey bob, small gold hoop earrings, sharp dark eyes, a composed, knowing closed-mouth expression. Average build. Wearing a plain camel belted trench coat, open, over a plain black polo-neck jumper, plain black straight trousers, plain black low-heeled ankle boots. No lanyard, no badge, no text, no brand logos anywhere. Nothing in her hands.'
        ),
    },
    "fan-bigman": {
        "dir": "P10-fans",
        "size": [768, 1344],
        "seeds": [261],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            'Arms clearly held about 30 degrees away from the body, a visible gap between arms and torso. An ordinary white English football supporter aged 42, a loud terrace singer, not a model, not handsome, a real everyday man. A shaved head, a red weathered face, a broken nose, small pale blue eyes, stubble. Very big heavy build with a big belly and thick arms. Faded blue-black tattoos covering both forearms. Wearing a football replica shirt in one solid flat bright red with no pattern, no badge, no sponsor and no numbers, short sleeves, over nothing. A plain knitted scarf in one solid flat bright yellow, no text, no stripes, tied loosely round his neck. Light blue jeans, plain black trainers. No watch, no jewellery, nothing in his hands.'
        ),
    },
    "fan-teen": {
        "dir": "P10-fans",
        "size": [768, 1344],
        "seeds": [271],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "Both arms hang straight down and slightly out to the sides, away from the body, with both empty hands fully visible beside the thighs, fingers relaxed. " + 'An ordinary white Irish-English teenage girl aged 15, a football supporter at her first away game with her dad, not a model, an everyday schoolgirl. Pale freckled skin, ginger hair in two long plaits, a gap-toothed eager grin with lips closed, no make-up. Slight build, quite tall for her age. Wearing a plain zip-up hooded sweatshirt in one solid flat bright red, zipped, no logos, no print. A plain knitted scarf in one solid flat bright yellow round her neck, no text, no stripes. Black leggings, plain white trainers. No bag, no jewellery, nothing in her hands.'
        ),
    },
    "fan-grandad": {
        "dir": "P10-fans",
        "size": [768, 1344],
        "seeds": [281],
        "prompt": "A real DSLR photograph of a real person, not a 3D render, not a cartoon, not an illustration. " + MESHY_REF + (
            "Both arms hang straight down and slightly out to the sides, away from the body, with both empty hands fully visible beside the thighs, fingers relaxed. " + 'An ordinary British Sikh man aged 68, a football supporter who has held a season ticket since the 1970s, not a model, a real grandfather. Brown skin with deep lines, a full long white beard neatly kept, a plain dark navy turban, warm crinkled eyes, a calm proud closed-mouth smile, steel-rimmed glasses. Lean, slightly stooped build. Wearing a plain matte quilted winter jacket to the hip in one solid flat bright red, zipped up, no logos, no shine. A plain knitted scarf in one solid flat bright yellow wrapped round his neck, no text, no stripes. Plain grey wool trousers, plain black leather shoes. No watch, nothing in his hands.'
        ),
    },
    "prop-leaguecup": {
        "dir": "P10-props",
        "size": [1024, 1024],
        "seeds": [931],
        "prompt": "A real DSLR studio product photograph, not a 3D render, not an illustration. A single object isolated on a plain light grey seamless studio background, soft even diffused lighting, three-quarter front view from slightly above, the whole object in frame with a margin all round, no people, no text, no engraving, no logos, no brand names, no watermark. " + 'A traditional British two-handled silver football championship trophy cup about 60 centimetres tall, with ornate curved handles, a subtle embossed laurel band round the rim, a rounded bowl on a slender stem, standing on a stepped round dark mahogany wooden plinth. Brushed sterling silver with a soft real patina, matte, not mirror chrome.',
    },
    "prop-potm": {
        "dir": "P10-props",
        "size": [1024, 1024],
        "seeds": [932],
        "prompt": "A real DSLR studio product photograph, not a 3D render, not an illustration. A single object isolated on a plain light grey seamless studio background, soft even diffused lighting, three-quarter front view from slightly above, the whole object in frame with a margin all round, no people, no text, no engraving, no logos, no brand names, no watermark. " + 'A compact football Player of the Month desktop award about 25 centimetres tall: a sculpted dark pewter football resting in a cupped antique brass hand-shaped cradle, mounted on a chamfered square dark oak plinth. Realistic brushed metal and timber.',
    },
    "prop-motm": {
        "dir": "P10-props",
        "size": [1024, 1024],
        "seeds": [933],
        "prompt": "A real DSLR studio product photograph, not a 3D render, not an illustration. A single object isolated on a plain light grey seamless studio background, soft even diffused lighting, three-quarter front view from slightly above, the whole object in frame with a margin all round, no people, no text, no engraving, no logos, no brand names, no watermark. " + 'A Manager of the Month desk award about 28 centimetres tall: a heavy brushed brass tapered obelisk with a small shield-shaped face at the top, on a rectangular dark slate stone block over a walnut base. Understated, solid, realistic brushed metal, stone and wood.',
    },
    "prop-deskphone": {
        "dir": "P10-props",
        "size": [1024, 1024],
        "seeds": [934],
        "prompt": "A real DSLR studio product photograph, not a 3D render, not an illustration. A single object isolated on a plain light grey seamless studio background, soft even diffused lighting, three-quarter front view from slightly above, the whole object in frame with a margin all round, no people, no text, no engraving, no logos, no brand names, no watermark. " + 'A solid matte-black British office desk telephone, nineteen-nineties style: an angled keypad with plain unmarked square keys, a heavy handset resting on its cradle, a black coiled cord, and one small round unlit indicator lens at the top right corner. Realistic slightly worn matte plastic, no numbers or letters on the keys.',
    },
    "prop-champagne": {
        "dir": "P10-props",
        "size": [1024, 1024],
        "seeds": [935],
        "prompt": "A real DSLR studio product photograph, not a 3D render, not an illustration. A single object isolated on a plain light grey seamless studio background, soft even diffused lighting, three-quarter front view from slightly above, the whole object in frame with a margin all round, no people, no text, no engraving, no logos, no brand names, no watermark. " + 'A hammered stainless steel champagne ice bucket with two ring handles, filled with clear ice cubes, holding one unopened dark green glass champagne bottle with a plain gold foil neck and no label at all. Subtle condensation on the metal.',
    },
    "prop-folio": {
        "dir": "P10-props",
        "size": [1024, 1024],
        "seeds": [936],
        "prompt": "A real DSLR studio product photograph, not a 3D render, not an illustration. A single object isolated on a plain light grey seamless studio background, soft even diffused lighting, three-quarter front view from slightly above, the whole object in frame with a margin all round, no people, no text, no engraving, no logos, no brand names, no watermark. " + 'An open dark oxblood leather executive document folder lying flat with blank cream paper pages inside, a black resin and brass fountain pen resting across the pages, and a plain manila envelope sealed with a red wax seal lying beside it. Three-quarter overhead view, everything flat on the floor of the studio. No readable text.',
    },
    "prop-presschair": {
        "dir": "P9-reporters",
        "size": [1024, 1024],
        "seeds": [911],
        "prompt": (
            "A real DSLR product photograph, not a 3D render, not an illustration. A single object isolated on a "
            "plain light grey seamless studio background, soft even lighting, three-quarter front view from slightly "
            "above, the whole object in frame with a margin all round, no people, no text, no logos, no brand names. "
            "One armless upholstered conference chair of the kind set out in rows for a press conference at a "
            "football stadium: a padded seat and a padded rectangular back with rounded corners, both covered in "
            "dark navy woven fabric with a fine texture, a thin seam piping round the edges, on a slim brushed "
            "chrome four-leg stacking frame with small black floor glides. Seat height about 46 centimetres, the "
            "back slightly reclined. Clean, new, plain, practical, no armrests, no writing tablet, no cushion, nothing "
            "on it."
        ),
    },
    # Playtest polish brief (18 Dec, §7): Meshy props, prompts as given in docs/design/CLAUDE-PLAYTEST-POLISH-BRIEF.md.
    "prop-mower": {
        "dir": "P11-grounds",
        "size": [1024, 1024],
        "seeds": [941, 942],
        "prompt": "A real DSLR studio product photograph of a traditional British walk-behind heavy cylinder grass sports turf lawnmower with dark green steel body, front metal roller, rear handlebar and canvas grass collector box, slightly weathered matte painted metal, three-quarter side view, the whole machine in frame with a margin all round, plain neutral grey background, even studio lighting, no text, no logos.",
    },
    "prop-trainpack": {
        "dir": "P11-grounds",
        "size": [1344, 768],
        "seeds": [945, 946],
        "prompt": "A real DSLR studio product photograph of realistic football training equipment neatly arranged side by side on a neutral studio floor with clear space between each item: one full-height (1.8 metre) flat matte yellow moulded-plastic free-kick wall mannequin, a simple human silhouette cut-out with head, shoulders, arms held at the sides and two legs, standing upright on a short steel spike base, one open black mesh bag filled with white panelled footballs, and two low orange-and-white agility training hurdles, realistic matte plastic and leather, three-quarter front view, everything in frame with a margin all round, plain neutral grey background, soft even lighting, no text, no logos.",
    },
    "prop-cat": {
        "dir": "P6-stand-ins",
        "size": [1024, 1024],
        "seeds": [651],
        "prompt": (
            "A real DSLR photograph, not a 3D render, not an illustration. A single subject isolated on a plain "
            "light grey seamless studio background, soft even lighting, no harsh shadows, three-quarter view from "
            "slightly above, the whole cat in frame with a margin all round. A plump adult brown tabby cat curled "
            "up asleep in a loose round ball, head resting on its front paws, eyes closed, tail wrapped round the "
            "body, short dense fur with clear dark tabby stripes and a white chin. No basket, no blanket, no "
            "collar, nothing else in the frame."
        ),
    },
    # Meshy reference for the manager's desk (replaces the Blender stand-in). Empty top: the game dresses it.
    "prop-desk": {
        "dir": "P6-stand-ins",
        "size": [1344, 768],
        "seeds": [661],
        "prompt": (
            "A real DSLR product photograph, not a 3D render, not an illustration. A single object isolated on a "
            "plain light grey seamless studio background, soft even lighting, three-quarter front view from slightly "
            "above, the whole object in frame with a margin all round, no people, no text, no logos, no brand names. "
            "An old English partners' desk from a historic football club's manager's office, about 2 metres wide: "
            "dark worn oak with a deep warm patina, a dark green tooled leather writing inlay set into the top with a "
            "thin gold border, two solid pedestals each with three drawers and small brass cup handles, a recessed "
            "kneehole between them, a moulded edge round the top, plinth bases. The top is completely empty and "
            "clear. Real wear: scuffed corners, rubbed edges, faint rings on the wood."
        ),
    },
    # Look target for the office tactics table (Blender build; its top is the game's live touchscreen).
    "look-tactics-table": {
        "dir": "P6-stand-ins",
        "size": [1344, 768],
        "seeds": [671],
        "prompt": (
            "A real DSLR product photograph, not a 3D render, not an illustration. A single object isolated on a "
            "plain light grey seamless studio background, soft even lighting, three-quarter front view from slightly "
            "above, the whole object in frame with a margin all round, no people, no text, no logos, no brand names. "
            "A football manager's touchscreen tactics table, about 2 metres long and 1.3 metres wide, waist height. "
            "The top is one big flat glass touchscreen showing a plain green football pitch with white lines, "
            "framed by a slim black glass bezel and a thin brushed steel edge. The body below is a solid dark "
            "walnut cabinet with softly rounded corners, a recessed black plinth so it seems to float, a slim "
            "brushed steel strip running round it under the top, and a narrow shelf on one long side holding a "
            "few coloured marker magnets. Premium and solid, like a piece of club furniture, not office plastic."
        ),
    },
}

PRICE_PER_IMAGE = 0.025  # fal flux/dev, ~1 megapixel (check the dashboard after)

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("ref", choices=sorted(REFS))
    ap.add_argument("--go", action="store_true")
    ap.add_argument("--model", default="fal-ai/flux/dev")
    a = ap.parse_args()
    r = REFS[a.ref]
    out = ROOT / "tests-ai" / r["dir"]
    print(f"{a.ref}: {len(r['seeds'])} images, ~${PRICE_PER_IMAGE * len(r['seeds']):.2f}, model {a.model}")
    print(r["prompt"])
    if not a.go:
        raise SystemExit
    key = need_key(load_env(), "FAL_KEY")
    out.mkdir(parents=True, exist_ok=True)
    w, h = r["size"]
    downloads = pathlib.Path.home() / "Downloads"
    model = r.get("model", a.model)
    init = None
    if r.get("init_image"):
        import base64
        init = "data:image/png;base64," + base64.b64encode((ROOT / r["init_image"]).read_bytes()).decode()
    for seed in r["seeds"]:
        body = {"prompt": r["prompt"], "image_size": {"width": w, "height": h}, "num_images": 1, "seed": seed,
                "num_inference_steps": 32, "guidance_scale": 3.5, "enable_safety_checker": True,
                # The image comes back inside the reply: fal's CDN fails Python's certificate check on this machine.
                "sync_mode": True}
        if init:
            body["image_url"] = init
            body["strength"] = r.get("strength", 0.8)
        status, data = http("POST", f"https://fal.run/{model}", {"Authorization": f"Key {key}"}, body, timeout=300)
        if status != 200:
            raise SystemExit(f"fal error {status}: {data[:300]!r}")
        url = json.loads(data)["images"][0]["url"]
        dest = out / f"{a.ref}_s{seed}.png"
        if url.startswith("data:"):
            import base64
            dest.write_bytes(base64.b64decode(url.split(",", 1)[1]))
        else:
            dest.write_bytes(urllib.request.urlopen(url, timeout=300).read())
        shutil.copy(dest, downloads / f"touchline-{a.ref}_s{seed}.png")
        print(f"  {dest.relative_to(ROOT)}")
