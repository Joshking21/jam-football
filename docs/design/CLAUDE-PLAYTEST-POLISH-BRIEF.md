# Touchline — Playtest Realism, Bug Fix, Diegetic 3D Polish & Asset Brief

**Prepared for:** Claude (Design, 3D Models, Scene Dressing, Cinematics & Polish)
**Companion Briefs:** [CLAUDE-SEASON-TIMELINE-BRIEF.md](file:///c:/Users/Joshking/Desktop/jam-football/docs/design/CLAUDE-SEASON-TIMELINE-BRIEF.md) · [CLAUDE-UX-AESTHETICS-BRIEF.md](file:///c:/Users/Joshking/Desktop/jam-football/docs/design/CLAUDE-UX-AESTHETICS-BRIEF.md) · [ART-DIRECTION.md](file:///c:/Users/Joshking/Desktop/jam-football/docs/design/ART-DIRECTION.md) · [MESHY-QUEUE.md](file:///c:/Users/Joshking/Desktop/jam-football/docs/design/MESHY-QUEUE.md)
**Date:** 18 December 2026
**Scope Lock:** **Club & Stadium Grounds Only** (no coach's house or town).

---

## 0. Playtest Visual Reference Index (`docs/design/playtest-refs/`)

Inspect all 14 live playtest screenshots copied into `docs/design/playtest-refs/` before building fixes:

| Ref File | Defect / Observation Captured |
|---|---|
| `01-corridor.jpg` | Plain flat interior doors (`PRESS ROOM`, `BOARDROOM`), mostly bare hallway boards, room-entry lag behind transitions. |
| `02-club-ledger.jpg` | `ClubScreen` bottom row (`Wages now`) clips behind `TabletDock`; ledger feels like flat 2D card instead of a large physical Directors' Club Board. |
| `03-exterior-training-fence.jpg` | Flat low-detail green apron outside fence; plain grounds apron; few/sparse exterior supporters vs stewards. |
| `04-training-expanded-bug.jpg` | Top-right Save & Settings buttons overlap `.dock-expand-tab`; `THEO'S WEEK` & bottom row-2 cards clip vertically; no live Day/Date/Time or active day highlight. |
| `05-training-rondo-cardboard.jpg` | Training pitch drill uses low-poly `models/player.glb` ("cardboard") figures instead of Meshy players; sparse pitch equipment; `Esc` returns coach to door instead of pitchside. |
| `06-squad-cardboard-overlap.jpg` | `live_squad_showcase` renders low-poly `models/player.glb` directly in front of the real Meshy player; attributes/radar buried down below fold instead of side-by-side. |
| `07-tactics-panel-overflow.jpg` | Right-hand tactics panel clips top (`Press 90`), cream background stops halfway leaving `Tempo`/`Width`/`Assistant picks best XI` floating over 3D floor, `READY FOR SATURDAY` collides onto `Narrow`. |
| `08-tv-results-2d.jpg` | Wall TV shows generic 2D list UI instead of live Meridian League News broadcast channel + 3D TV remote. |
| `09-tv-clubs-2d.jpg` | Clubs screen on Wall TV looks like generic 2D "AI slop" boxes instead of live broadcast channel / sleek 3D boardroom club view. |
| `10-boardroom-door-void-hands.jpg` | Open Boardroom door looks straight into empty sky-blue void; plain interior door; seated coach sits far back with hands floating awkwardly splayed in mid-air instead of resting on table; pressing `E` on `board_table` does nothing. |
| `11-dressing-door-void-bench.jpg` | Open Dressing Room door looks into sky-blue void; locker bench right beside/across doorway impedes clean entry. |
| `12-dressing-players-clipping.jpg` | Seated & standing Meshy players overlap/clip inside each other near corner lockers; white diagonal clip plane cuts across bottom-left viewport. |
| `13-briefing-board-shifted.jpg` | Clicking player (`8 PASCAL JAEGER`) shifts pitch downward leaving giant blank void on top, clips bottom UI, and overlaps `×` onto `80` OVR readout; `PRE-MATCH` team talk jumps straight into Kickoff without live 3D speech/reactions. |
| `14-coach-player-collision.jpg` | Zero character-to-character collision: coach walks straight inside dressing room players; characters clip freely. |

---

## 1. Critical Broken Visuals & Clipping Bugs (Fix First — P0)

1. **Open Doors Showing Sky-Blue Void (`10`, `11`) & People Entering Nowhere:**
   - **Fix:** Never unload `corridor` while inside connected rooms (`office`, `boardroom`, `dressing`, `press`), and ensure exterior doors render lit interior corridor backing behind them so no open doorway looks into void or lets NPCs walk into nothingness.
2. **Dressing Room Entry Bench, White Clip Plane & Merged Players (`11`, `12`, `14`):**
   - **Entry Lane:** Move/shorten the doorway locker bench & hamper clear (`≥ 1.5 m` unobstructed entry).
   - **Wall/Camera Clip Plane (`12`):** Fix camera near-plane / room wall occlusion on Dressing Room follow camera.
   - **Character Spawns & Collisions (`12`, `14`):** Separate `squadPeople.ts` standing/seated positions cleanly with **2D capsule collision (`r ≈ 0.35 m`)** between all characters (coach, staff, players) and complete furniture colliders in `roomCollision.ts` so no two people overlap.
3. **Kill Cardboard Showcase Player + Side-by-Side 3D Squad Layout (`06`, `dressingModel.ts:153–231`):**
   - **Remove** the `models/player.glb` `live_squad_showcase` mesh standing in front of real Meshy models! Showcase the **actual rigged Meshy player** (`player_slim` / `player_stocky` / `player_keeper`, club-tinted + player skin/hair) cleanly on stage.
   - **Squad UI (`SquadScreen.tsx`):** Clean **3-zone horizontal layout** with zero scrolling required to inspect a player:
     - *Left (Compact):* `Name · Pos · OVR` list + **`← Prev / Next →`** stepper arrows.
     - *Centre (Open 3D):* Live rotatable Meshy player in front of their named locker.
     - *Right (Immediate Readout):* Attributes, Radar Chart, Form, Morale, Condition, Role & Contract always side-by-side.
4. **Fix 3D Tactics Right-Hand Panel Overflow & Overlap (`07-tactics-panel-overflow.jpg`):**
   - Ensure the right drawer inside `TacticsScreen.tsx` has a full opaque cream/paper container (`height: 100%`, proper `minHeight: 0`, internal `overflowY: auto`), stop `Press 90` from clipping at the top edge, and separate `READY FOR SATURDAY` from `Narrow` / action buttons. Guarantee the full 3D pitch, bench strip, and treatment zone fit inside the viewport cleanly.
5. **Fix Dressing Room Briefing Board Shift & Enable Live Matchday Tweaks (`13`):**
   - Selecting a player on the Briefing Board must **never shift the left pitch downward** or expose a blank white void. Pin the inspector cleanly to the right column and separate `×` close icon from the `80` OVR readout.
   - Keep quick matchday XI / role tweaks live-synced to the Tactics store from the Dressing Room Briefing Board, while the Office 3D Tactics Table stays your deep weekly war room.
6. **Training Dock `.dock-expand-tab` Covered by Save/Settings + Bottom Clipping (`04`, `SurfacePanel.tsx:159, 174–179`):**
   - Move `.dock-expand-tab` from `right: 18` to **`left: 50%; transform: translate(-50%, -100%)`** (or `right: 120px`) so Save & Settings icons never cover it.
   - Fix vertical clipping of `THEO'S WEEK` (`Let Theo plan every week`), `ONE-TO-ONE`, and row-2 session cards across `720p`–`1440p`.
7. **Wire Dead `[E]` Hotspots (`rooms.ts:327, 550`):**
   - `press_table`: Wire `opens: { scene: 'press_conference' }` (currently ignored in `ClubScene.ts`) to launch active Press Conferences (Day-0 Unveiling, Pre-Match, Post-Match), or display a crisp toast/banner: *"Press Room quiet — Media gather on Day 0, Friday evenings & after key matches."*
   - `board_table`: Wire `board_table` (currently has NO `opens` or `focusView`!) to open active Boardroom meetings (Day-0 Signing, MD9 Mid-Season Review, FA Tribunal) or show Board Expectations & Finances summary when quiet, with clear status feedback.
8. **Club Ledger Bottom Padding (`02-club-ledger.jpg`):**
   - Add clean bottom padding inside `ClubScreen.tsx` so `Wages now` never clips behind `TabletDock`.

---

## 2. Loading Gate, Zero-Freeze Room Entry, Doors & Front Plaza (P0/P1)

* **Honest Loading Gate & Smooth Spinner:** Keep the club loading curtain up until the active room, coach model, and corridor shaders/colliders are compiled—fix spinner hang so 3D assets never pop in late—and let the coach enter cleanly through the front doors on start.
* **Eliminate 3-Second Room-Entry Freeze:** Pre-compile adjacent room shaders during initial load and stagger Rapier collider generation cleanly across idle frames (`requestIdleCallback` / chunked steps) so crossing any doorway in free roam is instant (`0 ms` freeze).
* **Exterior Plaza Population:** Reduce excess stewards to **1–2** at the gate/doorway and **heavily populate the front plaza with the 6 Meshy fan archetypes** wearing club scarves/colours.
* **Upgraded Interior & Exterior Doors (Blender, 0 Meshy credits):** Replace plain flat door slabs (`01`, `10`, `11`) with recessed architectural jambs, panelled wood doors, club-crest frosted transom glass, and metallic handles/push-bars.
* **Corridor Walkway Boards (`01-corridor.jpg`):** Populate corridor wall boards via dynamic `CanvasTexture` with **Club Honours / History**, **Next Matchday Poster**, and **Live League Standings**.

---

## 3. Character Polish: Seated Hands on Tables, Run Cycle, Grass Speed & Mouth Rig (P1)

* **Fix Seated Hands Everywhere (`10-boardroom-door-void-hands.jpg`, `sit.ts`, `build_coach.py`):**
  * Pull seated root offset properly close to desks/tables and replace floating open hands with two dedicated seated poses:
    1. **`SitTable`:** Forearms & hands resting naturally forward on the desk/table surface (Office Desk, Boardroom Table, Press Top Table).
    2. **`SitBench`:** Relaxed hands resting naturally on knees/thighs (Touchline Dugout).
* **Run Cycle & Grass Walking Speed:** Polish coach run posture/arm-swing in `motion.ts` / `build_coach.py` so running doesn't look stiff/awkward, and ensure walking on grass matches natural pace without unintended slowdown.
* **Mouth Rig (`mouth.ts`):** Tighten jaw displacement curves and phonetic timing so voiced speeches look subtle and realistic rather than over-flapping.

---

## 4. Live 3D Team Talk, Matchday Kickoff Gate, Walkthrough & Presence Schedule (P1)

1. **Fix Instant-Jump Team Talk (`PreMatchScreen.tsx:210–214`):**
   * Selecting a Team Talk tone must **NOT** jump straight into the match! Clicking a tone triggers a **live 3D Dressing Room Speech Beat** (camera frames coach addressing the full squad, `TalkSceneManager` voice/caption + live option choice, players clapping/nodding/reacting with visible morale feedback).
   * Only *after* the speech beat ends does **`Walk Out to Kickoff`** appear.
2. **Kickoff Gate + Full Matchday XI:**
   * Populate the Dressing Room with the **full Matchday XI (+ bench)** on Matchday.
   * **Disable/block `Kick Off`** whenever it is not Matchday or mandatory agenda gates remain (showing exact reason, e.g., *"Complete Tuesday–Friday prep or answer Chairman's phone call first"*).
3. **Automated Broadcast Kickoff Intro (Skippable, 8–10 s):**
   * Upon clicking `Walk Out to Kickoff`, run an **automated broadcast intro sequence** (`MatchScene.ts`): aerial stadium pan over packed stands → tunnel lineup / teams emerging onto the pitch → crisp kickoff whistle. *(Automated broadcast choreography delivers maximum matchday atmosphere without clunky manual walking or fragile handshakes.)*
4. **Visible Day / Date / Time + "Can't Be Everywhere At Once" World Presence:**
   * Add clear **Day, Date & Time** to the top-left HUD pill & Training header (`MD 1 · Wed (Day 3/7) · 14:30 · Training`) and highlight the **active current day** inside `THE WEEK` (`04-training-expanded-bug.jpg`).
   * Enforce strict single-location presence:
     - **Training Days (Tue–Thu):** 10–14 Meshy players + Theo Vance on the Training Pitch; Dressing Room empty.
     - **Recovery / Media Days (Mon, Fri):** Groundsman tending main pitch; light Dressing Room / Physio; Journalists fill Press Room on Fri.
     - **Matchday (Sat):** Full XI + Bench in Dressing Room → Tunnel → Pitch; Training Pitch empty.

---

## 5. Sleek Diegetic 3D Office: Broadcast TV + Remote, Smartphone Inbox & Club Board (P1/P2)

Replace flat 2D screen look ("AI slop") across the Office & Boardroom with cohesive 3D stations:
* **Wall TV + Blender 3D Remote (`08`, `09`):**
  * `screen_tv` continuously plays live **Meridian League News** inside the 3D TV screen (`CH 1`) as default broadcast feed.
  * Focusing `E` on the Wall TV presents a **sleek Blender 3D TV Remote** alongside the screen to switch live channels: `CH 1 League News` · `CH 2 Table` · `CH 3 Results` · `CH 4 Stats` · `CH 5 Clubs` · `CH 6 Week Review` (styled like a crisp broadcast sports network, never generic dark UI cards).
* **Manager's Inbox = Blender 3D Smartphone + Office Notice Corkboard** *(User-Approved #1)*:
  * Opening `Inbox` brings up a **sleek Blender 3D Smartphone** (club messages, player texts, scout reports, Chairman calls).
  * Urgent club notices (FA rulings, physio overload alerts, upcoming fixture brief) physically pin onto an **Office Notice Board / Corkboard** next to the desk so priorities stay visible in 3D space.
* **3D Manager's Desk & Big Physical Club Board (`02`):**
  * Upgrade `desk_hub` into an angled 3D workstation feel matching the 3D Tactics Table (desk phone, smartphone, blotter).
  * Present `Club` overview (finances, expectations, honours, facilities) as a large **Directors' Club Board** in the Boardroom / Office rather than a bare clipped ledger.
* **Live Talk with Theo Vance:** Make Theo `E`-interactable in both **Office** and **Training Ground** via `TalkSceneManager` for live voiced/captioned tactical & squad advice.
* **Press Room Backdrop:** Add fictional Meridian League & club sponsor step-and-repeat branding (`CanvasTexture`, zero real brands) behind `press_table`.

---

## 6. Training Ground, Grass Detail, Groundsman, Dugout & Populated Stadiums (P1/P2)

* **Replace Training Cardboards & Populate Pitch (`05`):** Swap every `models/player.glb` rondo figure for **10–14 rigged Meshy players + Assistant Coach Theo Vance** running the active session, surrounded by rich equipment (Meshy mannequins, ball bags, hurdles + Blender cones, mini-goals, bib rack, sideline bench).
* **`Esc` Exits to Pitchside Touchline:** Exiting `training` clipboard places the coach **on the training touchline watching the drill** instead of teleporting back to the side door!
* **Training Injury Surface:** Show explicit injury risk badges per player/drill and trigger real training knocks on fatigue overload.
* **Pitch & Outer Grass Detail (`03`):** Upgrade turf shader/textures on both Training Pitch and Main Pitch (crisp mowed stripes, penalty-box wear, perimeter netting/ad boards, landscaped perimeter around the training fence instead of bare green void).
* **Groundsman on Non-Matchdays:** Place `groundsman.glb` actively mowing/tending the stadium turf on non-matchdays with the new **Meshy cylinder lawnmower**.
* **Hero Technical Area / Coach's Dugout:** Upgrade the touchline dugout & coaching box in `MatchScene` / `tunnel` (Blender clear perspex hood, padded seats, water bottles, tactical screen, Theo Vance standing beside you during live matches).
* **Populated Matchday Crowd:** Increase stadium crowd density significantly across stands (denser multi-tier crowd + front-row 3D Meshy fans in club colours) so matchdays look alive.

---

## 7. Approved Asset Manifest Additions (Combined with `CLAUDE-SEASON-TIMELINE-BRIEF.md`)

### New Meshy AI Models (+60 Credits — Fits Comfortably Inside Remaining ~230 Credit Buffer)

| # | Target Path | Credits | Purpose & Ready `tools/fal/ref.py` DSLR Studio Prompt |
|---|---|---|---|
| 1 | `public/assets/models/grounds/groundsman_mower.glb` | 30 | **Groundsman Cylinder Turf Mower.** Used with `groundsman.glb` mowing main pitch on non-matchdays.<br>**Prompt:** `"A real DSLR studio product photograph of a traditional British walk-behind heavy cylinder grass sports turf lawnmower with dark green steel body, front metal roller, rear handlebar and canvas grass collector box, slightly weathered matte painted metal, plain neutral grey background, even studio lighting, no text, no logos."` |
| 2 | `public/assets/models/training/training_equipment_pack.glb` | 30 | **Training Pitch Equipment Pack.** Free-kick mannequins, filled ball bag, and agility hurdles (separated cleanly into sub-meshes in Blender).<br>**Prompt:** `"A real DSLR studio product photograph of realistic football training equipment neatly arranged side by side on a neutral studio floor: one matte yellow moulded-plastic free-kick wall mannequin on a steel spike base, one open black mesh bag filled with white panelled footballs, and two low orange-and-white agility training hurdles, realistic matte plastic and leather, plain neutral grey background, soft even lighting, no text, no logos."` |

### Build in Blender (0 Meshy Credits — User-Confirmed!)
* **Manager's Smartphone (`office/smartphone.glb`):** Sleek dark matte aluminium frame, subtle camera bump, recessed front glass screen bound to `InboxScreen` / dynamic `CanvasTexture`.
* **Office TV Remote (`office/tv_remote.glb`):** Clean matte-black broadcast remote with raised tactile channel buttons (`1–6`), colour keys, and matte rubber finish.
* **Architectural Interior & Exterior Doors:** Recessed jambs, panelled timber, club-crest frosted transom glass, brushed metal handles & push-bars.
* **Office Notice Corkboard**, **Big Directors' Club Board**, **Training Cones & Portable Mini-Goals**, **Press Sponsor Step-and-Repeat Wall**, **Corridor Honours/Matchday Boards**, and **Clear Perspex Technical Area Dugout**.
