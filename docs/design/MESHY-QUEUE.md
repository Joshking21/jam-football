# Meshy queue: models to make later

**Go (15 Dec 2026).** Stadium batch first, one reference image at a time, each approved by the user before Meshy. Each model is one fal reference image (`tools/fal/ref.py`, about $0.03) and one
Meshy image-to-3D run (`tools/meshy/image3d.py`). Costs are Meshy credits (docs.meshy.ai pricing, 27 Nov 2026:
image-to-3D with 2K PBR textures = 30, rigging = 5). Balance after the coach test: **1,065**.

## The rule (agreed 28 Nov)
**Meshy** for things that are organic, complex in shape, and seen up close: people, sculpture, soft furnishings,
cloth, plants, vehicles, gadgets. One hero piece per room, so the sponsor track's "models under a camera the player
controls" is obvious everywhere.
**Blender** for everything boxy or architectural: room shells, lockers, benches, tables, cabinets, frames, boards,
goals and nets, the tunnel, the stadium model, glasses and decanters (lathe). Exact sizes, one style, light
geometry, no credits.

Every Meshy model is slimmed in Blender before it goes in the game (decimate, 1K textures, Mixamo bone names for
people) and starts from a fal reference lit the same way (flat, even light, plain background), so the set reads as
one world. Room looks: `docs/design/<room>/` (`final.jpg` + README).

## Done

| Model | Credits | Notes |
|---|---|---|
| Coach, base (bald, clean-shaven, navy suit, key-green tie) | 35 (model 30 + rig 5) | `public/assets/models/coach.glb` via `tools/blender/build_coach.py` |
| Fan: dad, 47, Black British (`fan-dad` s202) | 35 | `tests-ai/M-fan-dad/` |
| Fan: woman, 36, British Pakistani (`fan-woman30` s213) | 35 | `tests-ai/M-fan-woman30/` |
| Fan: old boy, 68, white British, flat cap (`fan-oldboy` s221) | 35 | `tests-ai/M-fan-oldboy/` |
| Fan: kid, about 7, rigged at 1.25 m (`fan-kid` s232; user: scale up later if wanted) | 35 | `tests-ai/M-fan-kid/` |
| Fan: lad, 23, British Chinese (`fan-lad` s241) | 35 | `tests-ai/M-fan-lad/` |
| Fan: woman, 56, Black British Caribbean (`fan-woman50` s251) | 35 | `tests-ai/M-fan-woman50/` |
| Steward, woman, 44, white British, hi-vis (`staff-steward` s301), 1.68 m | 35 | `tests-ai/M-staff-steward/` |
| Photographer, 54, British Indian, camera fused in right hand (`staff-photographer` s311), 1.74 m | 35 | `tests-ai/M-staff-photographer/` |
| Ball boy, 15, red tracksuit (`staff-ballboy` s321), 1.62 m | 35 | `tests-ai/M-staff-ballboy/` |
| Mascot, lion costume, yellow kit tints (`staff-mascot` s331), 1.9 m | 35 | `tests-ai/M-staff-mascot/` |
| Player slim, Brazilian winger, forearm tattoo (`player-slim` s402), 1.76 m | 35 | `tests-ai/M-player-slim/` |
| Player stocky, Nigerian centre-back, tattoos + wrist tape; logos painted out (`player-stocky` s411_clean), 1.86 m | 35 | `tests-ai/M-player-stocky/` |
| Keeper, Polish, man bun (`player-keeper` s422), 1.92 m | 35 | `tests-ai/M-player-keeper/` |
| Chairman, 61, British Lebanese, charcoal suit; tie recoloured to marker red (`staff-suit-man` s501_red), 1.76 m | 35 | `tests-ai/M-staff-suit-man/` |
| CEO, 47, British Nigerian, navy trouser suit, red top (`staff-suit-woman` s512; s511 rejected: model-like), 1.65 m | 35 | `tests-ai/M-staff-suit-woman/` |
| Theo Vance (assistant), 46, British Greek-Cypriot, red training jacket (`staff-tracksuit` s521), 1.78 m | 35 | `tests-ai/M-staff-tracksuit/` |
| Groundsman, Scottish, fleece + hi-vis + wellies; also the generic workman (`staff-groundsman` s531), 1.74 m | 35 | `tests-ai/M-staff-groundsman/` |

Balance after these: **470 credits**. Players: tattoos, tape and other personal touches are wanted (user). Dugout (`prop-dugout` s601): not sent to Meshy, clear perspex can't be made by Meshy; build it in Blender (proposed, awaiting the user).

Stadium batch plan (agreed 15 Dec): 6 fans, then steward, photographer, ball boy, mascot; players (slim, stocky, keeper);
staff (man/woman in suit, tracksuit, workwear); props (dugout, TV camera, floodlight head). Mixed backgrounds, ages and
builds on purpose (user). Fal prompts in `tools/fal/ref.py` (`fan-*`): start with "A real DSLR photograph ... not a 3D
render" and "both empty hands fully visible", or flux drifts to cartoons and hands in pockets. Red = shirt/coat tint,
yellow = scarf/hat tint.

## 1. People (shared rig and painted faces, SPEC §14.11) — first priority

| Base body | Credits | Used for | Reference brief |
|---|---|---|---|
| Player in training kit | 35 | Dressing room benches, training ground, tunnel line-up | Athletic adult, plain training top, shorts and socks in flat key colours (the game repaints club kits); simplified face; A-pose |
| Man in a suit | 35 | Directors, press officer, agent, reporters | Ordinary middle-aged man, plain dark suit, white shirt, key-colour tie; A-pose |
| Woman in a suit | 35 | The owner, receptionist, reporters | Grey-haired woman in her 50s, dark trouser suit, plain blouse; A-pose |
| Staff in a tracksuit | 35 | Theo, physio, kit man | Club tracksuit in key colours, trainers; A-pose |
| Workwear | 35 | Groundsman, cleaner | Work jacket, work trousers, boots; A-pose |

## 2. Hero props, one or two per room

| Room | Model | Credits | Reference brief |
|---|---|---|---|
| Exterior | Bronze statue of the club legend | 30 | A footballer in an old-fashioned kit mid-stride with a ball, weathered bronze, on its own (the plinth is Blender) |
| Office | Desk | 30 | Worn dark oak pedestal desk, brass-handled drawers both sides |
| Office | Coach's wingback chair | 30 | Deep buttoned oxblood leather wingback |
| Office | Guest chair (also the visitor chair) | 30 | Classic leather-and-wood visitor chair with arms |
| Office | Club cat | 30 (+5 rig if it walks) | Ordinary tabby, asleep curled up; wakes and wanders off when the coach walks in |
| Boardroom | Board chair (used 10×) | 30 | Buttoned oxblood leather executive chair, chrome five-star base on castors |
| Dressing room | Wicker kit hamper | 30 | Big wicker laundry hamper on castors, towels spilling over |
| Dressing room | Pair of football boots (repeated under the bench) | 30 | Worn black leather boots, laces loose; recoloured per player |
| Corridor | Old kit on a mannequin stand | 30 | Vintage long-sleeved football shirt with a lace-up collar on a dress-form stand, in key colours |
| Corridor | Potted plant | 30 | Tall leafy plant in a plain ceramic pot |
| Training | Training mannequin (repeated) | 30 | Free-kick wall mannequin, plastic, on a spike base |
| Training | Ball bag | 30 | Mesh ball bag full of footballs |
| Press room | TV camera on a tripod | 30 | Broadcast camera with viewfinder and lens hood on a fluid-head tripod |
| Press room | Microphone cluster | 30 | Six to eight press microphones on short stands with plain coloured flags, grouped |
| Car park | Hatchback car (recoloured) | 30 | Ordinary five-door hatchback |
| Car park | Kit van | 30 | Small panel van, plain sides |
| Office | Trophies (league cup, Manager of the Month plaque, match ball on a stand) | 30 | One model with several pieces, if possible |

## 3. Match (from the earlier queue)

| Model | Credits | Reference brief |
|---|---|---|
| Fans for the crowd sprite atlas (2–3) | 30 each | Ordinary supporters in a plain top and scarf in key colours; rendered in Blender into an atlas; full 3D in the front rows |
| Dugout | 30 | Curved clear roof, padded seats; seen up close in touchline cuts |
| Floodlight head (optional) | 30 | Lamp bank for close shots; the pylon stays Blender |

Player match bodies are the Blender athlete (`tools/blender/build_player.py`); no Meshy run needed.

## Later / dropped for now
- Coach, tracksuit outfit (35) and woman coach base (35): the customiser's lean version builds from parts first;
  revisit if credits remain.

## Totals
People 175 + hero props 510 + match 150 = **about 835**, leaving about 230 of 1,065 for retries.
If credits run short, cut in this order: floodlight head, trophies, ball bag, plant, second car.
