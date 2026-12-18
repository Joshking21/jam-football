# Floodlit: A season in the dugout (jam page text)

Copy for the OpenGame Game Jam #1 entry page. Track: Simulation & management.

## About the game

You've just been handed a club in the Meridian League, a fictional ten-team division. One season, eighteen matchdays, about half an hour.

You walk the coach through his own ground: the office where you set tactics on the table with Theo, your assistant; the dressing room where you pick the side and give the team talk; the press room; the tunnel. Then the match plays out in a 3D stadium, and every choice you made shows up in what the players do. Shout from the touchline, make changes at half-time, and listen when Theo tells you what's going wrong.

Between games you deal with the rest of the job. Players knock on your door, the board checks in, the local papers have opinions, and the transfer window opens twice. At the end of the season the board decides whether you stay.

Every club, player, newspaper and town in the game is made up.

## Controls

Mouse and keyboard. The window can be any size.

**Around the club**

| Key | What it does |
|---|---|
| W A S D or arrow keys | Walk |
| Shift (held) | Run |
| Mouse (click the 3D view first) | Look around. Esc gives the cursor back |
| Right mouse button (held) | Look around without taking the cursor |
| Mouse wheel | Move the camera closer or further away |
| E | Use the door, desk, board or seat in front of you |
| Space | Continue to the next part of the week |
| 1 to 9 | Open the tabs in the top bar |
| Tab | Show or hide the rundown |
| Esc | Close a window or step back from a close-up |
| Any key or click | Skip a walk between rooms |

**During a match**

| Key | What it does |
|---|---|
| Space or P | Pause |
| 1 / 2 / 3 | Key moments / extended highlights / the full match |
| + | Change the speed of the full match (2x, 4x, 8x) |
| C | Change camera |
| R | Replay the last goal |
| Y | Touchline shouts |
| S | Substitutions |
| H | Hide or show the on-screen display |
| F | Full screen |
| I | Skip to the final whistle |

## Credits

**Made by** Joshking (game direction and development), with Gemini (code and engine, from the spec) and Claude (design, 3D assets and art direction).

**Made with the jam's sponsor tools**
- Meshy: the coach's 3D model
- fal: generated images, including the views from the office window
- ElevenLabs: voices and sound (credited in the game's own credits)

**3D models: cars and the kit truck**
By Daniel Zhabotinsky on Sketchfab, licensed CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Seen in the club grounds, the town and as the manager's car. The models were converted to glTF and their textures compressed; nothing else was changed.
- https://sketchfab.com/3d-models/3ab977050c334c13b6abb5de078b4957
- https://sketchfab.com/3d-models/c967ab4abbc54ae4b7933fd81a86c99c
- https://sketchfab.com/3d-models/6dd4ae19c454414d9eed2bc524515d78
- https://sketchfab.com/3d-models/82fd2008ce304df688ec4dfcd42d41ce
- https://sketchfab.com/3d-models/25a4ff2002834ec1b4441c57ecd7ca9f
- https://sketchfab.com/3d-models/97b15b067111443ebe05840137b49c65
- https://sketchfab.com/3d-models/663a0953c038434a918cb85725c88ffa
- https://sketchfab.com/3d-models/25c6874d173a4f6ca63e150bbd505686
- https://sketchfab.com/3d-models/7fd6e15785fa4aa9bfd6e31eb7c97ba6
- https://sketchfab.com/3d-models/09d718c9cf72401b8534d265a06a803f

**Textures, furniture and props: Poly Haven** (polyhaven.com, CC0)
- Textures: asphalt_02, brown_leather, concrete, concrete_block_wall, concrete_tiles, dirty_carpet, leather_red_02, mocha_oak_veneer, oak_veneer_01, painted_plaster_wall, rectangular_paving, red_brick_03, rubber_tiles, terrazzo_tiles, wood_floor_worn
- Models: book_encyclopedia_set_01, Chandelier_02, CoffeeCart_01, concrete_road_barrier, concrete_road_barrier_02, covered_car, desk_lamp_arm_01, dining_chair_02, exterior_aircon_unit, fire_alarm, fire_hydrant, industrial_wall_lamp, mantel_clock_01, metal_trash_can, mid_century_lounge_chair, modern_arm_chair_01, modern_ceiling_lamp_01, modern_coffee_table_01, modern_wooden_cabinet, outdoor_table_chair_set_01, painted_wooden_bench, planter_box_01, plastic_crate_01, potted_plant_01, potted_plant_02, SchoolChair_01, security_camera_01, shrub_03, shrub_04, sofa_03, street_lamp_01, street_lamp_02, utility_box_01, vintage_electric_kettle, wall_clock, WetFloorSign_01, wine_barrel_01, wooden_bookshelf_worn, wooden_picnic_table

**Code libraries**
- React and React DOM, MIT
- three.js, MIT
- Rapier physics (@dimforge/rapier3d-compat), Apache-2.0
- Basis Universal texture transcoder (shipped in libs/basis), Apache-2.0
- Zustand, MIT
- idb-keyval, Apache-2.0
- Lucide icons, ISC

**Fonts**
- Barlow Condensed and Inter, SIL Open Font License 1.1 (via Fontsource)
