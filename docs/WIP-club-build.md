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

## 6. One continuous building: real doors, real walks (29 Nov)
The user: "there's no door... I want to walk from one room to another, not press E and appear outside".
Found: the office's own door sat half under the floor (build_office.py sets `door.location` after centring it, so
its middle is at floor level); and the tab "walk" never moved the coach (walk.ts computed a path nobody applied:
the rooms swapped for 2.5 s, then he was placed in the new room).
- [x] `src/club3d/building.ts`: doorways, `roomAt` (smallest room holding the point; the tunnel's box covers the
  stand above the rooms), `visibleRooms` (camera's room + coach's room; from the corridor every room whose door is
  open + the tunnel; from a room with its door open, the corridor), clip values, PRECOMPILE_SETS. Tests:
  `tests/club3d/building.test.ts` (14).
- [x] Doors: the corridor's leaves are the only doors (rooms hide their own copies: `hide` in RoomModelOptions,
  office in officeModel.ts); panels + handle mirrored onto the room side; open on approach (2.4 m, shut past 2.9),
  lamp lit while open; kinematic leaf colliders in the corridor's and the room's collisions (`addDoorLeaf`).
- [x] Shared walls: each room's copy of the corridor wall sits just outside its own floor (corridor 1.5..1.6,
  rooms 1.4..1.5, press -3.0..-2.9). Clip planes (constant count per room: corridor 2, others 1; door materials
  `userData.noClip`) cut the room not being looked from at the wall; the corridor's fake tunnel stub is always cut
  (the real tunnel shows through the arch). `renderer.localClippingEnabled`.
- [x] Lights: a neighbour's lights fade in with its door, its ambient fill is 0 (`setPresence`, `scaleLights`).
- [x] Collisions stay per room (the tunnel model's stand overlaps the rooms); the coach switches at the doorway.
  The follow camera is a spring arm (Rapier ray in his room + rooms he sees into), no more bounds clamp.
- [x] Tabs walk for real (walk.ts rewritten): from where he stands, along the nav graph, doors opening as he goes;
  pace 3.4 m/s, up to 6 m/s for long routes (Run clip) - so long walks take > 2.5 s (SPEC §11.25.2 said <= 2.5);
  click/key skips, a movement key stops him and hands back control. Out of the building (exterior, training) he
  walks to the end door, then the old fade: the grounds model doesn't line up with the corridor (front door at
  x -17 inside, entrance at x -1 outside; the press room sits under the car park).
- Verified by capture: corridor -> office door open with the office seen through it; from inside the office the
  corridor seen through the door; tab walk office -> boardroom passes through the door with the rooms switching.
- [ ] Still to check by eye at real frame rates: the door swing feel, camera at doorways, light pop when the view
  room flips, performance with 3 rooms drawn (corridor + tunnel + a room). Not yet seen: boardroom, dressing,
  press and tunnel doorways close up.

## 7. The whole club loads before you walk in (29 Nov)
The user: load and warm every room up front, so nothing loads mid-game.
- [x] Textures to KTX2: `tools/compress/ktx2_models.mjs` (ktx2-encoder WASM + gltf-transform, dev deps; colour /
  roughness / AO -> ETC1S, normal maps -> UASTC + Zstd). Originals kept in `tools/.cache/models_src/` (gitignored;
  delete an entry before re-running after a Blender rebuild). Rooms 43 -> 35 MB to download; on the graphics card
  about a fifth of before (~1 GB uncompressed if all were loaded). boardroom `portrait_3` (256x409) stays JPEG.
  Game side: `KTX2Loader` in `src/render3d/modelLoader.ts` (`initTextureSupport(renderer)`), transcoder in
  `public/libs/basis/` (copied from three; works offline). Vite now ignores `tools/` (its watcher crashed on the cache).
- [x] `src/club3d/clubAssets.ts`: `prefetchClub()` starts on the title screen (App.tsx, 0.8 s after load), two
  models at a time, byte progress; `loadModelAsset` now shares in-flight loads.
- [x] `ClubScene.warmUp()` (replaces the slow background preload): every room's model, textures uploaded
  (`initTexture`), collisions built, shaders compiled (`compileAsync`) for each room alone and each set in
  PRECOMPILE_SETS. Loading screen in ClubSpacesCanvas (splash look, one bar: 60% download + 40% warm-up, the club's
  name under it, fades out); Theo's tutorial waits for it (`src/state/clubLoading.ts`).
- Verified by capture: loading screen shows, clears after warm-up, rooms render right with KTX2 textures. Headless
  (software GPU, no parallel shader compile) took 86 s; a real GPU should be seconds: check by eye.
- [ ] Possible next: meshopt geometry compression (~13 MB of geometry; the decoder is already wired) for a smaller
  download; check the loading time on an ordinary laptop.

## 8. Why it took ~10 min to load and froze in play: shaders (29 Nov)
The user: loading takes ~10 minutes, and the game still hangs. Measured: the warm-up built **372 shader programs**.
Every room brought its own lights, and three.js builds a shader per material per number of lights of each kind;
doorways showing 2-3 rooms multiplied the mixes, and any mix not built ahead froze the game while it built (on
Windows ~0.3-1 s each). Geometry is not the problem (~230k triangles for the whole club).
- [x] `src/club3d/lightPool.ts`: a fixed pool (8 point, 5 spot, 2 rect-area, 1 hemisphere, 1 outdoor sun). Rooms'
  lights are now fixtures (still set by the room: time of day, presence; `visible = false`); each frame the pool
  takes the place of the fixtures that matter most from the camera (strength over distance, nothing past reach).
- [x] The scene always has a fog of one kind (indoors far away: `noFog()`), so leaving the building doesn't change
  shaders; grounds `clearSky` does the same.
- [x] Warm-up step 3 draws everything once into a 64x64 target (every room, every hidden season piece, every live
  screen bound, frustum culling off) instead of `renderer.compile`: compile ignores local clip planes (it uses
  whatever clipping state the last draw left) and the shadow pass, so it built wrong shaders.
- Result (capture): **58 programs, all built in the warm-up; walking the corridor past open doors, the office and
  outside built none.** Warm-up 72 s in headless software rendering (no GPU, no parallel compile); a real GPU
  should be a few seconds. PRECOMPILE_SETS removed (not needed).
- [ ] By eye on the user's machine: loading time, any freeze left, lighting compared with before (the pool only has
  8 point lights: in the corridor + a room some far fixtures drop out, by design).

## 9. "Do everything": the coach alive, the real stadium, the grounds (4 Dec)
The user: the coach walks like a robot, no breathing; are the stadium, outside and training ground done? Do all of it.
- [x] **Coach motion** (`src/club3d/motion.ts`, tests `tests/club3d/motion.test.ts`). Cause of the robot walk: he moved at
  3.4 m/s (run 5.8) but the clips are made for 1.45 / 3.5 m/s (measured: `tools/dev/clip_stride.mjs`), so his feet
  skated; instant start/stop; snapped turns; ~1 degree breathing. Now: Idle/Walk/Run blended by the speed he really
  moves (from his position each frame, teleports ignored), legs at the clips' own stride, walk and run kept in step;
  paces 1.75 walk / 4.0 jog (`walk.ts`); tab walks ease in and out and turn ahead of corners; free walk accelerates,
  decelerates, turns through the angle, slows against walls. Life layer: visible breathing (faster and deeper after
  a jog, settles over ~30 s), weight shift, glances, head turns to the nearest usable thing, lean into turns and
  starts. Checked by capture (pose sound standing and mid-stride); the feel needs the user's eye.
- [x] **The stadium seen from the tunnel is the match stadium** (`tunnelModel.ts`): `createStadium` (new options:
  occupancy, notch round the tunnel, near boards split), `createPitch`, `createGoals`, floodlights from its pylons,
  a sun; seats empty midweek, painted full on matchday (rebuilt on the beat; lights re-adopted into the pool).
  `build_tunnel.py` now keeps only the tunnel, mouth, brick face and dugouts (tunnel.glb 4.3 -> 2.0 MB).
  The sky is the beat's colour everywhere (was black from the pitch).
- [x] **Stands look like stands** (`stadium.ts`, also in matches): seat backs on every step (most of what you see from
  pitch level), stair aisles with yellow nosings (the crowd keeps off them: `standLayout.isAisle`), empty seats in
  true club colour with per-seat fading, the club's word in second-colour block-letter seats on the far stand
  (CALLOWAY, IRONVALE...), the ground's name on the far roof fascia.
- Fixed: `tools/compress/ktx2_models.mjs` missed a lower-case drive letter (ran but compressed nothing from Git Bash).
- [x] **Fine grass** (`src/club3d/grassField.ts`): one draw of ~160k blades in 3-blade clumps round the coach (radius
  8 m, fading into the ground texture), laid out by the vertex shader on a grid snapped to the world (no swimming),
  kept to the grass areas (`CLUB_GRASS`: stadium pitch, two training pitches, the rough), wind gusts, normals up.
  On the stadium pitch each blade takes the pitch texture's colour under it (stripes, white lines); the training
  pitches' lines are drawn analytically. Only drawn when he is in the tunnel/exterior/training rooms; built in the
  warm-up.
- [x] **Statue** (`groundsModel.loadExtras`, new `GlbRoomModel.loadExtras` hook, awaited before the room is ready):
  the match player rig, Run clip frozen mid-stride, right fist to the sky, baked to plain geometry, 2.3 m, bronze
  with verdigris on the tops; the blocky stand-in (`static_Bronze`) hidden.
- [ ] **Cars and trees** (`build_grounds.py`): side-profile cars (hatchback / saloon / estate, bevelled, glasshouse,
  hubs, lamps, plates) merged static; broadleaf trees with limbs and crossed leaf cards (`make_leaves.py` ->
  `room_tex/leaves.png`, alpha-cut in the game: `groundsModel.onLoaded`). The first rebuild made each leaf card with
  its own operator (~1,700): 20+ min, stopped; now all cards are one bmesh (`leaf_cards_mesh`). Rebuild running;
  then compress (`ktx2_models.mjs`), manifest, capture exterior + training.
- Dev: `?tutorial=off` (store.ts) for captures.

### 4 Dec, later: the user's calls
The user: pick the chairs yourself; commit; sound last; "what about the people in the stadium?"; log everything.
- [x] **Chairs picked** (from Downloads/polyhaven_chairs.png): 3 mid_century_lounge_chair = the coach's desk chair;
  1 modern_arm_chair_01 = office guest + visitor; 5 dining_chair_02 = boardroom (all 10) and the press top table;
  10 SchoolChair_01 = the press room's 40 reporter chairs. Fetched by new `tools/polyhaven/fetch_models.py` (CC0, 1K
  glTF, generic client name) into `tools/blender/ph_models/`. New `room_kit.ph_model(slug, name, loc, face_deg)`:
  imports once, joins to one mesh, finds the front from the backrest (tallest part = back), stands it on z 0,
  copies share one mesh. Swapped into `build_office.py`, `build_boardroom.py`, `build_press.py` (same names, so
  movable chairs and seats still work; the box builders stay as fallbacks). [x] Rebuilt, compressed, checked by
  capture (`docs/screens/M6b/chairs/`). Two importer bugs fixed (the glTF importer's own collection; the master
  object tripping the scripts' loops: now only its mesh is kept, and merges copy shared meshes first). Seat heights
  measured from the models (dining 0.44 m, lounge ~0.42 m): `seatY` -0.08 desk, -0.06 boardroom, 0.2 press stage;
  the lounge chair is deep, so the desk seat mark moved 0.35 m back (-9.25). The compressor now halves the Poly
  Haven 1K normal maps (UASTC ~1 MB each): office 6.5 MB, boardroom 5.0, press 4.5.
- [x] **Crowd rebuilt** (`src/render3d/crowd.ts`, used by every match): a sprite sheet of 8 different supporters
  (skin tones, hair, bald, cap, beanie, scarves) with an arms-up frame; a mask sheet so only shirt (red) and scarf /
  beanie (green) take colours, faces and hands keep theirs (before, the whole sprite was tinted: orange heads).
  Shirts: home colours / coats; away block in away colours; scarves in club colours. Goal: the scoring side jumps
  with arms up (a beat apart). New options: `notch`, `omitStands` (for the club walk). [x] Checked in a match
  capture. The seat backs/aisles had made the stadium AO bake stale (match logged "re-bake it"): re-baked
  (`scripts/export-stadium-geometry.ts` + `bake_stadium_ao.py`, 26 s).
- [x] **Matchday crowd in the club walk** (`tunnelModel.buildGround`): createCrowd with the notch, away end in the
  next opponent's colours; built every day and hidden off matchday so the warm-up builds its shader.
- [x] **People at the training ground** (`src/club3d/trainingDrill.ts`, from `groundsModel.loadExtras`): a rondo on
  the cone circle: 7 players in club training kit pass across the circle, 2 in green bibs chase; the match
  `PlayerRig` (planted feet, kicks timed to contact via kickDt, heads on the ball). Updated only while the grounds
  are on screen. [ ] check by capture.
- Grounds rebuild finished in Blender (52.7k tris, 103 meshes), compressed, captured: trees and the rondo read
  well. Car windows glared like lamps in the sun (mirror glass on a flat pane): softened in `groundsModel`.
  **Open: the cars still look like flat-shaded toy boxes up close** (the first thing seen outside). Options:
  rounder Blender cars, a CC0 car scan, or Meshy when it is unpaused. Ask the user.
- 367/367 tests, typecheck clean. Committed.

## 10. Poly Haven props room by room (4-5 Dec)
The user (4 Dec): "get almost all the assets from there". Poly Haven has no cars (only `covered_car`) and its trees are
0.3-4.7M triangles, so our own cars and trees stay.
- [x] `fetch_models.py`: 26 models (props list in the script). `room_kit.ph_model` gained `orient='native'` (trust the
  model's front), `max_tris` (decimate heavy scans) and `height` (scale to metres).
- [x] Swapped in: boardroom chandelier (bulbs glow in the game); corridor wall clock, waiting chairs, bench, two pot
  plants, fire alarm, wet-floor sign under the drip; dressing-room clock, two plastic crates under the bottles;
  grounds covered car (one bay), bin, utility box, hydrant, camera over the entrance, air-con unit, road barriers,
  picnic tables at the pavilion, crates at the training touchline, the one-to-one bench, two shrubs at the entrance;
  office plant in the north-west corner. Leaves and shrubs are cut out by alpha and stir in the wind (`roomModel.ts`).
- Left out on purpose: `modern_wooden_cabinet` (the boardroom's old sideboard holds the decanter and suits the
  panelling), `street_lamp_01` (the car-park lamps carry the game's light markers), `desk_lamp_arm_01` (the agreed
  office keeps the green banker's lamp).
- [ ] Rebuild corridor, boardroom, dressing, office, grounds; compress; manifest; capture; tests.
- Still open for the user: the cars look like toy boxes up close.

## 11. Sitting down that looks like sitting down (5 Dec)
The user: "the coach just jumps to sitting down and the sitting down looks weird". Causes found:
1. E works from 2 m away and he then slid to the seat in 0.8 s without stepping (the "jump").
2. `people.ts playClip` reset his height to where he first stood, so StandUp popped him up in one frame.
3. The SitDown clip only turns bones (thighs swing 88 degrees), while the scene lowered him straight down: his
   feet swung forward through the air, and he barely leant forward.
Fix: `src/club3d/sit.ts` (tests `tests/club3d/sit.test.ts`) + `ClubScene.sitDown/standUp/stepSitTween`:
walk to a mark a thigh's length (0.45 m) in front of the seat with real steps, turn his back to it, then lower
while the hips go back by `reach * sin(angle)` and down by `drop * (1 - cos(angle))`, following the clip's own curve,
so the feet stay planted. Standing is the reverse; where a desk leaves no room in front (`standReach`, chairs ignored
via `RoomCollision.isClear(p, true)`), he rises in place and steps out sideways. A movement key on the way cancels.
`build_coach.py`: forward lean in SitDown/StandUp raised to ~30 degrees (balance over planted feet).
- [ ] Rebuild coach.glb (after the room compression), compress, check by eye in the office, boardroom, press, dugout.
- Found while testing (user): a finished SitDown/StandUp stayed on at full weight (finished = not "running", so never
  faded) and averaged its pose into every clip after it: half-bent legs, a sideways slide. `people.ts` and
  `motion.enterLoco` now fade anything still showing; the clip's time is locked to the hips each frame.
- Press room: 5 rows of the bigger Poly Haven chairs reached 0.4 m inside the door and into the camera risers;
  physics shoved them into the doorway. Now 4 rows at 0.85 m. [ ] rebuild press.

## 12. Training ground: a way in (5 Dec)
The user: his legs vanish in the grass by the fence; where is the road into the training ground? Found: the near
fence's rails ran straight across the gate (only posts skipped it), the path stopped 1 m short of the fence, no path
inside, the fence ran through the covered stand, the open gate leaf stood where a path would go, and the rough's
blades were up to 16 cm. Fixed in `build_grounds.py` (near fence in three runs, path to the gate, `path_touchline`
inside to the covered stand, gate folded back against the fence) and `grassField.ts` (paths as no-blade areas listed
first, MAX_AREAS 6; rough 0.07). [ ] rebuild grounds, compress, capture.

## 13. The desk tablet and a HUD instead of a top bar (5 Dec)
The user: the Hub "just sticks out", make it blend with the desk; the top bar "looks so cliché". User picks: a tablet
on the desk; a broadcast score bug + tablet dock.
- `officeModel.buildDeskBlotter`: the 1.25 m brown pad is now a stitched leather blotter (canvas texture) with a
  0.40 x 0.25 m tablet on it (rounded aluminium body, black glass, front camera, a club-colour lock screen), turned
  -4 degrees; its screen is still `screen_desk`, so the focus camera fits it and turns with it.
- `SurfacePanel`: on the tablet, wider margins (bezel + desk show), screen-shaped corners, a glass sheen with the
  banker's lamp warming the far corner, and the tablet's app dock (`TabletDock`) along the bottom.
- `TopBar.tsx` rewritten as the club HUD: score bug top-left (club colour block + crest + code, standing, balance),
  the nine tabs as a rundown that slides down at the top edge or on Tab (keys 1-9 as before; hint under the bug),
  save/settings as quiet icons top-right, Continue bottom-right. Panel margins: TOP 66, BOTTOM 80.
- Headless captures stay on the loading screen even after 3 min (shader warm-up in SwiftShader): check by eye.
- Cars: 7 Sketchfab models (CC-BY, Daniel Zhabotinsky) fetched by `tools/sketchfab/fetch_models.py` into
  `tools/blender/sf_models/` (token in .env.local). [ ] place in the car park, credits line, rebuild + compress grounds.
373/373 tests, typecheck clean.
