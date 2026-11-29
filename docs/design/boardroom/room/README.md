# The boardroom room (agreed with the user, 28 Nov 2026)

Look target: `final.jpg` (fal text-to-image, `tools/fal/ref.py boardroom-mood`). Take the look: dark wood
panelling, gold-framed painted portraits of past chairmen, long polished oak table, buttoned oxblood leather
chairs, brass wall lamps, curtained window onto the pitch, sideboard with decanter. Gaps: the owner and directors
are missing (it reads as the "empty chair" state, which is right outside reviews); the seated figure is not our
coach (bald, navy suit); the far stand's seats are red with letter-like marks (ours are club colour, no text);
no stadium model (a globe instead); daylight, not dusk. The talk-scene look and the offer card stay as in
`../README.md` and `../boardroom.png`.

## What is where (about 9 × 6 m, on the pitch side of the corridor)
- **Door** from the corridor at the near end.
- **Far wall:** one big window onto the pitch. The owner sits at the head with her back to it, lit from behind.
- **Middle:** long dark oak table, 10 buttoned leather chairs: owner at the head, two directors at her sides, the
  coach at the near end facing her.
- **Walls:** dark wood panelling; portraits of past chairmen along both side walls (painted, no names).
- **Left:** sideboard with a decanter and glasses; a glass case with the club's oldest ball and a founding photo.
- **Right:** a scale model of the stadium on a plinth.
- **Live surface:** the board papers on the table in front of the coach (offer card, review card).

## Changes over the season
The owner's chair is empty unless the board called a review; the decanter goes down after a bad run; the stadium
model gains a stand or roof when the board funds a renovation; the window follows the time of day (grey rain on a
sacking); thicker papers when money is tight; the coach's portrait goes up if he wins the league.

## Screens here
Board Meeting (job offer), board reviews, budget requests from Club, the season-end verdict, Sacked.

## Blender build (28 Nov)
`tools/blender/build_boardroom.py` (on `tools/blender/room_kit.py`) -> `public/assets/models/boardroom/boardroom.glb`
(not wired in yet). Previews: `blender_door.png`, `blender_corner.png`.
**To fix (lighting, one more render):** the table top washes out pale from the door view; the panelling reads
blue-grey instead of warm brown; the picture lights glow too bright; too many shadow-casting lights for Eevee
(shadow buffer full), so some shadows are missing: cut the picture spots to shadowless or fewer lights.
