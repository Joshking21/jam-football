# WIP: the club build (Claude, from 28 Nov 2026)

The user's order (28 Nov): **1. screens back → 2. boardroom in the game → 3. build every other room in Blender (none
skipped) → 4. physics, collisions, the coach sitting down** (the walk is part of 4). Blender for anything that needs
it, with real texture and depth: wear, creases, lines, grime. Room concepts: `docs/design/<room>/` (README +
`final.jpg`). Meshy waits (`docs/design/MESHY-QUEUE.md`). Earlier uncommitted work: `docs/WIP-tactics-table.md`.
Commit only when the user asks.

## 1. Screens back (live surfaces, the tactics-table method generalised)
Gemini's 837a82a removed the TopBar and every screen from `App.tsx`. They come back as **live surfaces**: the screen
is a DOM panel laid exactly over a flat mesh in the room; the camera solves to put the mesh under the panel; the room
frames it. Generic solver (any flat rectangle, any facing) replaces the table-only one.
| Screen | Room | Surface (mesh) |
|---|---|---|
| hub, inbox, club, transfers | office | `screen_desk` (blotter on the desk, made in code) |
| league, fixtures, weekSummary | office | `screen_tv` |
| tactics | office | `screen_table` (done) |
| boardMeeting, sacked | boardroom | `screen_board_papers` |
| squad | dressing | `screen_squad_board` (front wall) |
| preMatch, fullTime | dressing | `screen_brief_board` (stand) |
| training | training | `screen_week_board` |
| press | press | talk scene (no surface) |
Until a room's model exists, its screen falls back to a centred panel over the room.
- [x] generic pose solver + tests (`tableMode.ts` surfaceFrame/surfaceCameraPose)  - [x] TopBar back  - [x] surface registry (`liveSurfaces.ts`)
- [x] ClubScene: any live surface (`openScreen`, `focusSurface`, `refreshSurfaceInfo`)  - [x] `SurfacePanel.tsx`  - [x] `screen_desk` blotter (officeModel)
- [x] tab → walk → focus → panel; E at a hotspot; Esc back; current tab re-opens (`club3d:reopen`). Verified: Hub on the desk, League on the TV.

## 2. Boardroom in the game
`public/assets/models/boardroom/boardroom.glb` (built). Loader like `officeModel.ts`, bounds from the model, lights
by beat, the papers surface. Fix the lighting notes in `docs/design/boardroom/room/README.md`.
- [x] generic loader `roomModel.ts` (GlbRoomModel; rooms put it on `group.userData.model`)  - [x] `boardroomModel.ts` (boardToWorld, decanter by losing run)
- [x] rooms.ts bounds/hotspots/nav  - [x] lights (tuned once)  - [ ] Blender preview lighting fixes (only matter for renders)
- Note: new glbs need `python tools/manifest.py` or the loader silently keeps the box room.

## 3. Rooms in Blender (each: textures with wear, a glb, a loader, hotspots, live surfaces)
**World floor plan (28 Nov; world x along the corridor, +z = pitch side, y up):**
- Corridor x -17..15, z -3.0..1.5 (32 m x 4.5 m; 22 m doesn't fit the rooms side by side), h 3.2. West end x -17:
  glass front doors (exterior beyond). East end x 15: side door (path to the training ground).
- Pitch side wall (z 1.5): trophy cabinet x -15.9, poster x -14.2, **office** door x -12 (office x -15.25..-8.75),
  honours board x -9.4, **boardroom** door x -6.6 (boardroom x -7.8..-1.4, BOARD_CX -4.6), **home dressing room**
  double doors x 1.5 (room x 0..8, z 1.5..11.5), noticeboard x 5, **tunnel** arch x 9..12 (tunnel z 1.5..27, pitch
  beyond), **away** door x 13.3.
- Car park side wall (z -3.0): reception desk x -15.5..-13, radiators, **press room** door x -5 (room x -10..0,
  z -11..-3), waiting chairs x -3.6..-2.2, team photos, coffee nook x 5..7, bench x 8..9.6, old kit on a stand x 11.
- [x] corridor: `build_corridor.py` -> corridor.glb, `corridorModel.ts` (hover lamps over doors). In game, verified.
- [x] dressing room: `build_dressing.py` -> dressing.glb (30 lockers), `dressingModel.ts` (names/numbers from the squad,
  spare lockers empty, speaker after a win). Verified: Squad on the squad board.
- [x] tunnel + pitch: `build_tunnel.py` (level for now), `tunnelModel.ts` (touch plate year, floodlights at night).
  Loads; was overexposed -> floodlights now decay 2 (re-check).
- [x] press room: `build_press.py` (top table at the far end, cameras by the door), `pressModel.ts` (backdrop in club
  colours, cameras by stakes). Loads; backdrop needed DoubleSide (fixed, re-check).
- [x] exterior + training ground: ONE model `build_grounds.py` -> grounds.glb, `groundsModel.ts` (sun/moon, sky + haze
  by beat, a field plane beyond the fence, lamps, floodlights, lit windows, statue scarf before a derby). Verified:
  Training on the week board; exterior loads (windows were blown out -> lowered, re-check).
- Fixed: office door panels (build_office parenting, rebuilt); the hamper has a woven wicker texture (room_textures
  `wicker`); press backdrop, exterior windows, tunnel light verified by capture. Stand-ins for the Meshy queue:
  cars, boots, statue, plants, mannequins.
All loaders: `rooms.ts` puts them on `group.userData.model`. After each build: `python tools/manifest.py`.
Shared textures: `tools/blender/room_textures.py` (concrete, tiles, terrazzo, painted block, carpet, grass, tarmac,
grime/wear masks).

## 4. Physics and people
- [x] collisions: `roomCollision.ts` (Rapier trimesh colliders from each room's model once loaded; the coach is a
  capsule moved by the character controller: slides along walls/furniture, autostep, snaps to the floor; small
  clutter, decals, screens and lights don't block). Built per room in `ClubScene.ensureCollision`; the coach is
  placed on a clear spot inside the door (`placeCoachInside`). Verified built for office + dressing.
- [x] sitting: `Sit` clip authored in `build_coach.py` (checked with `tools/blender/preview_pose.py`); seat hotspots
  (`sit: { yaw, seatY }`) in office (desk), boardroom (coach's chair), press (top table), tunnel (dugout); E sits,
  a move key stands him up on a clear side of the chair. Verified: seated at the office desk. Seats carry their
  floor height (the dugout is at pitch level).
- [x] the scripted walk shows each room he passes through (walk.ts `onRoom` -> `ClubScene.showPassingRoom`, nav
  `findNavRooms`); the target room is set up on arrival. Seen: office -> corridor -> tunnel.
- [x] ground height: the tunnel slopes 0.6 m again; the controller keeps his feet on the floor (verified: -0.59 at the
  mouth, then the pitch; and he stops at the tunnel wall).
- Hardening done on the way: the render loop survives a throwing frame (`ClubScene.renderLoop` -> `frame`); a
  React double-mount race that could leave a panel's rect cleared (`SurfacePanel` lastReporter).

## Progress log
- 28 Nov: plan written. Late: steps 1-4 done (see above); step 5 planned and PAUSED by the user; Poly Haven texture swap half done (see §5). Step 1 done and verified by capture. Step 2 done (boardroom loads, lit, verified by capture). Step 3: all six builds written; corridor verified in game.

## 5. Next: interactivity and detail (the user, 28 Nov night) — PAUSED by the user ("not now, keep it in the log")
The user's wishes: fans moving, breeze, pages of books moving in the wind, sliding/opening doors, people walking
around; things that look like 3D blocks need true realism; rooms show black for ~10 s before appearing; the manager's
office is too small (can't move without being stopped by furniture); a sit-down/stand-up motion (he jumps from
standing to sitting).
Agreed plan / my proposal, in order:
1. **No black rooms:** preload every room model in the background after the title, precompile shaders
   (`renderer.compile`), keep the old room on screen until the next is ready, then fade.
2. **Bigger office:** about 10 x 8 m (now 8 x 6.5), clear walking lanes; chairs as movable Rapier bodies the coach
   nudges aside.
3. **Motion:** SitDown / StandUp clips (~0.8 s, hand on the armrest, chair pulled in) authored in build_coach.py like
   Sit; doors swing open on approach or E (corridor `door_*` leaves and the office `door` are separate meshes).
4. **Realism:** Poly Haven scans (in progress, below); baked ambient occlusion per room in Blender; a detail pass on
   boxy pieces (rounded edges, drawers, book spines, seams); Meshy hero props.
5. **People walking** (needs the Meshy people batch, ~175 credits: the user hasn't said go) and **ambient life**:
   wind shader (trees, flags, grass), noticeboard papers and newspaper pages lifting, coffee steam, a desk fan,
   crowd fans moving on matchday.
6. **Fine grass** (SPEC §14.12.6, owed): instanced blades near the camera, wind, mowing ridges, trample and wear maps;
   match pitch close cams, training ground, tunnel mouth. trample.ts exists; grass.ts not yet.
Open questions for the user: Meshy go? Is ~a week on this worth it with ~18 days left and management depth to finish?

### Poly Haven scans (in progress, paused)
- Jam rules checked (opengame.io/jam, 28 Nov): asset packs and models from outside are allowed ("whether you bought
  them, got them free or made them yourself before the jam"); not levels/scenes built for another game; must hold a
  licence to ship in a browser game; credit as the licence asks. Poly Haven is CC0. Credited in CreditsModal.tsx.
- `tools/polyhaven/fetch.py` downloaded 19 scans (colour, OpenGL normal, roughness at 1K + real sizes) into
  `tools/blender/ph_tex/` (35 MB, not in the build). `room_kit.PH_SWAP` maps each generated texture to a scan
  (scaled to real size with a Mapping node -> KHR_texture_transform); build_office.py routes through it too.
  leather_red_02 has no plain colour map: our own oxblood colour + the scan's normal/roughness.
- Boardroom test build (ph_door.png vs blender_door.png): real grain on wood/leather/plaster, but the wood was too
  pale -> dark_oak gain lowered to 0.5 (not yet rebuilt).
- **Size problem:** boardroom.glb went 2.6 MB -> 11.5 MB (three 1K images per scan). Before rebuilding: cap scan
  normal/roughness at 512 px (or pack roughness), check the JPEG quality, and set a per-room budget (~4 MB).
- **State of the files:** boardroom.glb is the pale test build (11.5 MB); every other room is still the generated-
  texture build. To resume: fix the size budget, then rebuild all seven rooms (the queued chain is in this log's
  history: boardroom with preview `docs/design/boardroom/room/ph`, then office, corridor, dressing, tunnel, press,
  grounds; then `python tools/manifest.py`).

### Progress after "continue" (28 Nov, night)
- [x] **No black rooms:** `ClubScene.roomGroup` + `preloadRooms()` (every room loads and compiles its shaders in the
  background ~1.5 s after the first room, collisions built ahead); `loadRoom` keeps the old room on screen until the
  new one's model is ready; passing rooms during a walk only show once loaded.
- [x] **Bigger office:** 10 x 8 m in `build_office.py` (desk DY -1.6, table TY 1.4, chairs moved, coat stand on the
  wall, door centred on the corridor wall at world x -12); `OFFICE_CZ` 6.5; rooms.ts office def + nav redone.
- [x] **Sit/stand motion:** SitDown / StandUp clips in `build_coach.py` (lean over the knees, hands to the armrests);
  `ClubScene.stepSitTween` glides to the mark, turns the short way, lowers/raises with the clip (0.8 s); people.ts
  plays transitions once and holds the last pose.
- [x] **Doors swing:** corridor door pieces grouped on hinge pivots (`CorridorModel.onLoaded`), open 82 degrees into
  their room as the coach walks up (with the lamp), ease shut as he leaves; the office door swings wide from ajar.
- [x] **Movable chairs:** chairs (meshy_chair_*, live_chair_owner) are light Rapier bodies the controller pushes
  (`setApplyImpulsesToDynamicBodies`); `RoomCollision.step` lets them slide and settle and syncs their transforms.
- [x] **Wind:** `wind.ts` (vertex-shader sway, gusts rolling across, more with height): trees and nets on the grounds,
  corridor plants. **Steam:** `steam.ts` off the coach's mug.
- [x] **Poly Haven texture budget:** scan normal/roughness capped at 512 px (`room_kit.scan_cap`) -> boardroom 6.2 MB.
- [x] Rebuilt coach + all rooms with the scans; manifest regenerated. Sizes: office 6.3, boardroom 6.1, corridor 8.5,
  dressing 5.7, tunnel 4.0, press 4.8, grounds 6.8 MB (42 MB total). Verified by capture: office door swings open,
  corridor door opens into its room, scanned brick and terrazzo.
- [ ] Follow-ups: the bigger office is dark on Friday evening (more/brighter lights); the corridor (8.5 MB) could cap
  colour maps at 768 px; the office now feels a bit empty along the walls (add pieces without blocking the lanes);
  check the SitDown/StandUp motion and the chair nudging by eye (can't be judged at 2 fps in headless captures).
- Note: tests/physics/matchPhysics.test.ts has a time budget; it fails only when the laptop is loaded (passes alone).
- [ ] Pages lifting in a draught (newspaper, noticeboard sheets): need subdivided paper meshes in the builds.
- [ ] Baked ambient occlusion per room; detail pass on boxy pieces; fine grass (§14.12.6); people (Meshy).
