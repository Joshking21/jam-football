# Stadium Exterior Concept: Public Front Plaza & Staff/Players' Back Compound

**Status:** Approved concept brief for implementation (Gemini Neon / Claude) · **Date:** 14 Dec 2026  
**Supersedes / extends:** `docs/design/exterior/README.md` (28 Nov), `docs/design/title/README.md`, `docs/design/site/README.md`, `docs/WIP-club-build.md` §3, §6, §9–§10  
**Art bar:** `docs/design/ART-DIRECTION.md` & `docs/spec/19b-craft-bar.md` (§19.8) — **no AI slop, no glossy plastic, no baked text in images, no flat untextured boxes, real light sources, real club identity everywhere.**

---

## 1. Core Creative Vision & Spatial Story

A real football ground has **two completely different worlds** wrapped around one building:

1. **The Front (Supporters' Forecourt & Heritage Facade)** — **the club's public theatre.**  
   Seen first on the **Title Screen** (grand, rain-slicked, floodlights climbing into a coastal dusk sky, fans streaming toward numbered iron turnstiles), and **100% walkable** whenever the coach wants to step out the front doors or walk round from the back to soak up the atmosphere, check the legend's statue, or hear the crowd on matchnight.
2. **The Back (Staff & Players' Service Compound)** — **the coach's real working entrance.**  
   Private, gated, functional, behind a brick-and-palisade security fence with a steward's hut and electric boom barrier. Only staff, players, kit deliveries, and the **team bus** come through here. This is where the coach parks midweek in the painted `MANAGER` bay, walks directly to the training pitches without ever crossing public areas, and **arrives on the team bus with the squad on matchday** before stepping straight inside to the dressing room for pre-match tactics and team talks.

**How they connect:** Both sides are **one continuous, seamlessly walkable exterior (`grounds.glb`)** wrapped around the real stadium bowl and the existing indoor corridor (`corridor.glb`). No black teleport screens between Front, Back, and Training Ground—you walk right through the staff pass-gate between Front and Back, right through the south gate to the Training Pitches, and straight inside the Main Stand via either the Front Doors (West Reception) or the Back Players' Entrance (East Corridor, steps from the Home Dressing Room and Tunnel).

---

## 2. Exact Master Site Plan & World Coordinate Alignment

All coordinates use the existing unified Three.js world frame (`+X` = East, `-X` = West, `+Z` = Pitch/North, `-Z` = Forecourt/South, `+Y` = Up; Blender conversion `P(x, z, y) = (x, -z, y)`).

### 2.1 Fixing the Existing Building–Exterior Misalignment
In `docs/WIP-club-build.md §6`, Claude logged two geometric conflicts in the old `grounds.glb`:
1. The Press Room (`x ∈ [-10, 0], z ∈ [-11, -3]`) poked out under the car-park tarmac (`FZ = -3.3`).
2. The indoor corridor's Front Doors (`x = -17, z = -0.75`) did not match the exterior entrance (`x = -1, z = -3.3`).

**Exact Architectural Fix:**
- Push the **Main Stand Heritage Front Facade** plane to **`FZ = -11.5`** (spanning `x ∈ [-46.5, +14.5]`).
  - Now the **Press Room** (`x ∈ [-10, 0], z ∈ [-11, -3]`) sits **physically inside the ground floor of the Main Stand brick building**—behind real brick walls and tall windows, never under tarmac.
  - The **Corridor** (`x ∈ [-17, +15], z ∈ [-3.0, +1.5]`) runs cleanly down the spine of the stand.
  - The **Office** (`x ∈ [-16, -8], z ∈ [1.5, 11.5]`), **Boardroom** (`x ∈ [-7.8, -1.4], z ∈ [1.5, 10.5]`), **Home Dressing Room** (`x ∈ [0, 8], z ∈ [1.5, 11.5]`), and **Players' Tunnel** (`x ∈ [9, 12], z ∈ [1.5, 26]`) sit cleanly on the pitch side (`+Z`).
  - The **East Side Wall of the Main Stand** sits at **`x = +15.2..+18.0`**, so the **Back Players' & Staff Entrance (`x = +18.0, z = -0.75`)** aligns **millimetre-for-millimetre** with the corridor's existing East Side Door (`x = +15.0, z = -0.75`) via a short 3 m brick vestibule.
  - The **Front Main Entrance** under the central heritage gable sits at **`x = -15.5, z = -11.5`** (or centred at **`x = -16.0, z = -11.5`**), connecting straight north into a short glazed reception lobby directly meeting the corridor's West Front Doors (`x = -17.0, z = -0.75`). *(Note: if keeping `titleLook.ts` camera framing centered on `x = -16`, shift `ENTRANCE_X = -16`, `FZ = -11.5`, and shift `titleLook` camera rail by `Δx = -15, Δz = -8.2`—zero composition loss, 100% real floor-plan integrity.)*
- **Exact Stadium Bowl & Pylon Alignment (`src/club3d/tunnelModel.ts` + `src/render3d/standLayout.ts`):**
  - Pitch Centre: **`(10.5, -0.6, 63.0)`**
  - Main (Near) Stand footprint: `x ∈ [-46.5, +67.5]`, front pitch wall `z = +23.0`, seating rake back `z = +5.0`, upper roof `y = +18.6 m` cantilevered over pitch & rising cleanly above the `12.0 m` heritage brick facade.
  - Far Stand: `x ∈ [-46.5, +67.5]`, `z ∈ [+103.0, +121.0]`, roof `y = +17.3 m`.
  - West End Stand: `x ∈ [-63.5, -48.5]`, `z ∈ [+25.0, +101.0]`, roof `y = +16.1 m`.
  - East End Stand (Away): `x ∈ [+69.5, +84.5]`, `z ∈ [+25.0, +101.0]`, roof `y = +16.1 m`.
  - **4 Floodlight Pylons** (snapped to exact `tunnelModel.ts` + `stadium.ts` positions so exterior and interior views are one identical ground):
    - SW: `(-51.5, 41.4, +21.0)` · SE: `(+72.5, 41.4, +21.0)` · NW: `(-51.5, 41.4, +105.0)` · NE: `(+72.5, 41.4, +105.0)`

### 2.2 Master Ground-Level Zone Map (Top-Down)

```text
                       +Z (NORTH — PITCH & STADIUM BOWL)
      [-63.5]                 [x = +10.5]                    [+84.5]
      +------------------------------------------------------------+
      |   WEST STAND      PITCH (centre 10.5, 63)      EAST STAND  |
      |   (z 25..101)                                  (z 25..101) |
      +---[SW Pylon]-----------------------------------[SE Pylon]--+
      |   MAIN STAND UPPER TIER & CANTILEVERED STEEL ROOF (y 18.6) |
      |   [Office][-16..-8] [Board][-7.8..-1.4] [Dressing][0..8] [Tunnel 9..12]
      |================== CORRIDOR (x -17..+15, z -3..+1.5) =======|====+
      |   [Press Room x -10..0, z -11..-3]     [Reception -17..-13]|    |  [Kit Van & Loading Bay]
      |====== FRONT HERITAGE BRICK FACADE (z = -11.5) ======+======+    |  [PLAYERS & STAFF DOOR x=18, z=-0.75]
      |                                                     |  [Staff   |
      |  [Turnstiles A1-A8]  [MAIN CANOPY]  [Tickets][Shop] |   Pass    |  [TEAM BUS BAY x 24..42, z -5.5]
      |   (x -42..-22)       (x -16, -11.5)  (x -2..+12)    |   Gate    |    (Autograph rope & press pen)
      |                                                     |  x=+15,   |
      |         [BRONZE STATUE PLAZA]   [Programme Kiosk]   |  z=-19]   |  [MANAGER BAY x=22, z=-11]
      |           (x -22, z -19.5)         (x -8, z -18)    |           |
      |                                                     |  [GATE    |  [PLAYERS' EXOTIC CARS Row 1]
      |  === YORKSTONE PLAZA & BOLLARDS (z -11.5..-25) ===  |   HOUSE   |  [STAFF CARS Row 2]
      |                                                     |  & BOOM   |   (x +20..+54, z -16..-34)
      |  === COBBLED STREET / FAN PROMENADE (z -25..-36) =  |  x=+15,   |
      |                                                     |  z=-26]   |  [Paved Path x=30]
      +-----------------------------------------------------+-----------+---------+
      |  [Brick Boundary Wall · Corner Pub · Terraced Houses (z -38..-50)]        |  [GATE x=30, z=-42]
      +---------------------------------------------------------------------------+  TRAINING GROUND
                                                                                     (x 24..132, z -42..-180)
```

---

## 3. Zone A — The Front: Supporters' Forecourt & Heritage Facade (Walkable + Title Screen)

### 3.1 Fixing the "Station / Town Hall" Gap: Unmistakable Stadium Silhouette
Every camera angle from the Front Plaza must scream **football stadium** within 0.5 seconds:
1. **Tiered Massing Above the Brick (`y = 12.0..20.5 m`):**
   - Behind the `12.0 m` weathered red-brick parapet (`StoneTrim` coping), a **1.8 m recessed clerestory gap** lets warm concourse light glow softly between the heritage brick and the modern upper stand structure.
   - Rising above it (`y = 13.8..18.6 m`): the **Main Stand Upper Tier cladding** (ribbed dark slate-steel panels `#2A2D33` with subtle vertical shadow joints—never a smooth grey box) and a **cantilevered steel roof** with exposed **galvanised Warren roof trusses** projecting out toward the front and pitch, slim club-primary fascia band with club-secondary pinstripe, and rainwater downpipes down the brick pilasters.
   - Flanking left and right beyond `x = -46.5` and `x = +67.5`: the angled gable backs and roofs of the **West and East End Stands**, plus the **Corner Blocks** (`stadium.ts` style, horizontal lit office ribbons).
2. **Four Hero Lattice Floodlight Pylons (`44 m` tall):**
   - Replace the current smooth cylinders in `build_grounds.py` with **tapered 4-leg open steel lattice towers** (built cleanly in Blender: 4 corner angle-iron legs tapering from `2.4 m` base to `1.1 m` top, crisp X-bracing bays every `4 m`, rear cage ladder, railed maintenance gantry at `y = 40.5 m`, ~450 tris per pylon!).
   - Topped with a `7.2 × 3.8 m` steel frame tilted `25°` toward pitch centre, subdivided into a real **4×6 grid of 24 distinct circular/rectangular lamp housings** (`FloodGlow`, `#FFF0DA` at 4,300 K) so close zooms and puddle reflections show crisp lamp clusters rather than one flat white rectangle.
3. **Coastal Harbour Town Backdrop (Zero Void Edges):**
   - Behind the far stand & training ground: **4 red lattice harbour cranes** (upgraded with cross-braced jibs and warning red aviation beacons blinking softly at night at `0.6 Hz`), low silhouetted industrial warehouse roofs, harbour water glint in the distance, and terraced slate rooftops.
   - Directly opposite the Front Plaza (`z = -38..-50`, bounding the walkable street): a **brick-and-iron perimeter street edge** featuring:
     - **A traditional matchday corner pub** (`x ∈ [-32, -16], z ∈ [-40, -48]`): dark painted timber pub front (`#17212B`), warm leaded-glass bay windows glowing amber on matchnights, brass wall lanterns (`Poly Haven street_lamp_02`), a hanging wrought-iron pub sign bracket (emblem-only, no baked text), and two weathered pub benches outside.
     - **Red-brick terraced town houses & low brick walls** (`x ∈ [-52, -32]` and `x ∈ [-16, +8]`): pitched slate roofs, chimney pots, warm upper bedroom windows, closing the southern skyline completely when the player turns around from the stadium front.

### 3.2 Bay-by-Bay Architectural Breakdown of the Heritage Front (`z = -11.5`, `x ∈ [-46.5, +14.5]`)
All brick walls use Poly Haven `red_brick` (1K diffuse, 512px normal/roughness) with a **0.85 m damp granite/Portland-stone base plinth**, **stone string courses at `y = 4.0 m` and `8.0 m`**, **vertical brick pilasters every `4.4 m`** (projecting `0.18 m` with stone capitals for genuine architectural shadow depth), and **cast-iron rainwater hoppers + downpipes** tucked into pilaster corners.

| Bay / Feature | World X Span | Height (Y) | Architectural & Material Detail | Live / Dynamic Behaviour |
|---|---|---|---|---|
| **West Turnstile Bank (Gates A1–A8)** | `-43.0 .. -23.0` | `0 .. 3.8 m` | 8 recessed arched/lintelled brick bays housing iron turnstile cages + operator booths with wire-mesh glass; overhanging **club-primary enamel fascia band** (`y = 3.2..3.8 m`) with `ClubSecondary` pinstripe & gooseneck wall lamps every 2 bays. Yellow painted queue lanes on paving. | **Game-drawn canvas sign:** `GATES A1–A8 · HOME SUPPORTERS`. **Matchday:** interior booth bulbs on, gates open, fans pass through. **Midweek:** corrugated dark-steel roller shutters pulled down (`live_turnstile_shutters`). |
| **Central Heritage Entrance & Gable** | `-21.0 .. -11.0` (centre `-16.0`) | `0 .. 15.8 m` | 3 shallow Yorkstone steps (`y = 0..0.45 m`) + brushed steel central handrail; recessed brass-and-oak glass double doors (`3.8 × 2.8 m`); **cantilevered wrought-iron & laminated-glass canopy** (`6.6 × 3.2 m` at `y = 3.7 m`) held by diagonal tension rods + slender cast-iron columns; tall **arched 4-mullion stairwell window** (`y = 5.4..10.2 m`); stepped stone-coped brick gable crowned by `Ø 2.1 m` stone roundel. | **Game-drawn Stadium Name Sign** mounted cleanly on canopy front fascia (`THE LANTERNWORKS` etc., Barlow Condensed 700, subtly backlit). **Game-drawn Club Crest** on gable roundel (`titleLook.ts buildCrest`). Doors swing open on approach (`hotspot: front_doors` → Corridor West Reception). |
| **Ticket Office** | `-7.0 .. -1.5` | `0 .. 3.4 m` | Stone counter ledge (`y = 0.92 m`), 3 arched security-glass windows with brushed brass speech grilles, recessed warm interior counter, stainless queue-rail posts. Mounted beside it: **illuminated brass-and-glass Next Match Poster Cabinet** (`1.1 × 1.6 m`). | **Canvas-drawn sign:** `TICKET OFFICE`. **Live surface (`screen_exterior_poster`):** reuses corridor's next-match poster generator (real next opponent, crest, competition, kick-off day/time). |
| **Club Shop** | `0.0 .. +11.5` | `0 .. 3.8 m` | Full-height timber-and-steel framed display windows (`y = 0.45..3.1 m`) with subtle mullions, recessed central shop door, overhanging club-primary fascia + gooseneck spotlights. Visible backlit interior shelf wall, hanging **club scarves**, and **3 shirt display busts** dressed in home/away club colours (`ClubPrimary` / `ClubSecondary`). | **Canvas-drawn sign:** `CLUB SHOP`. Interior glow warm & inviting on matchday & afternoon; dim security night-light only on late Friday evening. |
| **Upper Windows (Floors 2 & 3)** | Full facade (`-44 .. +12`, skipping gable) | `y = 5.8 m`, `9.8 m` | Recessed `0.22 m` deep into brick reveals (not stuck onto the surface!), Portland-stone sills and keyed lintels, 6-pane dark-steel heritage casement mullions. | Existing `titleLook.ts varyWindows` shader expanded to **all exterior night beats** (`friday_evening`, `matchday`): per-room varied brightness, warm/cool bulb tint, half-drawn Venetian blinds, and ceiling light falloff. |
| **Vertical Matchday Banners** | Pilasters at `x = -38, -28, -4, +6` | `y = 4.6 .. 9.6 m` | Cloth banners on black steel top/bottom wall brackets (`1.1 × 4.8 m`), tinted `ClubPrimary` + `ClubSecondary` diagonal stripe + club crest emblem. | Always 2 flanking the gable; **all 4 hung on Matchday** (and gold-trimmed on Cup Final / Derby / Title Decider). Gentle coastal breeze ripple via `wind.ts`. |

### 3.3 The Legend's Statue Plaza & Front Forecourt Dressing (`z ∈ [-11.5, -36]`)
- **Legend's Statue Island (`x = -22.5, z = -20.0`):**
  - Raised `4.4 × 4.4 m` octagonal Yorkstone kerb platform (`y = 0.14 m`) with 4 recessed ground-uplight wells casting warm grazing light up the statue.
  - Stepped Portland-stone plinth (`1.45 × 1.45 × 1.85 m`, chamfered mouldings) with an **engraved bronze plaque** on the front face (canvas-drawn: club founding year & tribute line).
  - **Bronze Statue (`2.3 m`):** Uses existing verdigris cast in `groundsModel.ts` (swappable to Meshy hero statue later).
  - **Dynamic season props:**
    - `live_statue_scarf`: Club-colour knitted scarf draped across the statue's shoulders before a **Derby**.
    - `live_statue_wreaths`: 2 floral wreaths leaned against the plinth base after a **Trophy / Promotion** or big milestone.
- **Matchday Programme Kiosk (`x = -9.0, z = -19.0`):**
  - Classic dark-heritage-green painted timber booth (`2.2 × 1.8 × 2.5 m`) with pitched zinc roof, flip-up serving hatch, warm hanging bulb inside, and stacks of printed matchday programmes (canvas cover in club colours!). Closed/shuttered midweek; hatch propped open with glowing bulb on matchday.
- **Paving, Kerbs, Bollards & Lighting:**
  - **Pedestrian Plaza (`z = -11.5..-25.0`):** Poly Haven `paving` / `concrete_tiles` with subtle drain grilles, manhole covers, and chamfered granite kerbs at `z = -25.0`.
  - **Perimeter Cast-Iron Bollards:** Placed every `2.6 m` along the kerb edge (`z = -24.7`), linked by slack iron chains around the statue corner—keeps the plaza clearly pedestrian while letting the coach walk freely between them.
  - **Heritage Street Lamps (`Poly Haven street_lamp_01`):** 6 ornate black cast-iron standing lamps along the plaza kerb (`z = -24.5`, spaced every `10 m`) with warm amber glass lanterns (`2,900 K`, `#FFC478`) + instanced soft halo glow cards (`titleLook.ts`).
  - **Seating & Planting:** 3 weathered benches (`Poly Haven painted_wooden_bench`), 2 heavy brick/stone planters with coastal shrubs (`Poly Haven shrub_03`, `shrub_04`, swaying in `wind.ts`), and 2 cast-iron litter bins (`Poly Haven metal_trash_can`).
  - **Wet Tarmac & Puddle Reflections:** Keep `titleLook.ts`'s 1/3-res `Reflector` + procedural puddle mask on the cobbled street (`z = -25..-36`) and Yorkstone plaza (`z = -11.5..-25`), active on the Title Screen AND on rainy/matchnight walkable visits (respecting Quality preset: full on High/Medium, specular-only on Low).

---

## 4. Zone B — The Back: Staff & Players' Service Compound (Where You Start & Arrive)

### 4.1 Perimeter Separation & Security Gatehouse (`x = +14.5..+16.0`, `z = -11.5..-38.0`)
This boundary makes the spatial contrast between **public** and **private** unmistakable:
- **Brick & Palisade Fence:** `0.6 m` red-brick dwarf wall topped by `2.0 m` dark-green vertical steel palisade railing (`FenceGreen`, semi-transparent slats so you can see the stadium front from inside the compound and glimpse the players' cars from the public plaza).
- **Pedestrian Staff Pass-Gate (`x = +15.0, z = -19.0`, `width 1.4 m`):**
  - Hinged steel mesh gate with an RFID swipe post (`green LED`) and enamel sign **`STAFF & PLAYERS ONLY`**.
  - **Walkable connector:** Swings open smoothly (`85°`) when the coach walks within `2.2 m` (same approach logic as `building.ts`), allowing seamless free-roam walking straight from the Back Compound onto the Front Plaza and back—while matchday fans stop outside!
- **Security Gatehouse & Electric Boom Barrier (`x = +15.0, z = -26.5`):**
  - **Gatehouse (`x = +15.0, z = -23.0`, `2.6 × 2.2 × 2.7 m`):** Red-brick lower base, dark-steel corner windows wrapping 3 sides, overhanging zinc roof, warm interior desk lamp, tiny CCTV monitor glow, and a sliding service hatch facing the vehicle lane.
  - **Vehicle Boom Barrier (`x = +15.0, z = -27.5`, spanning `5.4 m` across the access road):** Yellow steel pedestal box + red-and-white striped aluminium arm with LED warning tip. Pivots `0°` (closed) ↔ `82°` (open) as the coach approaches or as the Team Bus rolls in on matchday.
  - **Gate Steward NPC:** Positioned inside/beside the gatehouse window in a dark club winter coat + high-vis vest. Looks toward the coach as he walks past (`lookAt`) and triggers a quiet 1-line reactive caption once per beat based on form/morale/matchday (e.g., *"Morning boss. Pitch two's looking sharp."*, *"Big crowd building out front, gaffer."*, *"Rough week, boss—keep your head up."*).

### 4.2 Players' & Staff Entrance (`x = +18.0, z = -0.75`)
The working doorway directly aligned with the Corridor's East End (`x = +15.0, z = -0.75`):
- **Architectural look:** Clean industrial-heritage contrast against the east brick gable wall (`x = +18.0`):
  - Recessed dark-anodised aluminium & brushed-steel double door (`1.9 × 2.25 m`) with narrow vertical frosted vision strips and horizontal stainless push bars.
  - Flat cantilevered zinc rain canopy (`3.4 × 1.6 m` at `y = 2.85 m`) with a crisp recessed cool-white LED soffit (`#EDF3FF`, distinct from the warm amber public front).
  - Glowing **RFID keycard reader pad** on the south brick jamb (`touch` IK hotspot `hand: 'R'`, `kind: 'rest'`).
  - Overhead CCTV camera (`Poly Haven security_camera_01`), clean wall plaque **`PLAYERS & STAFF ENTRANCE`** (canvas-drawn), heavy ribbed black rubber entrance mat, and stainless bollard protectors flanking the door so delivery vans never clip the brickwork.
  - **Hotspot (`back_staff_door`):** Pressing `E` (or walking straight into the doorway trigger) opens the door into **Corridor East (`x = +14.6, z = -0.75`)**—putting the **Home Dressing Room (`x = 1.5`)** and **Tunnel Arch (`x = 10.5`)** right in front of you!

### 4.3 Manager's Bay, Players' Car Park & Service Yard (`x ∈ [+18, +58]`, `z ∈ [-36, +14]`)
- **Surface & Markings:** Freshly laid dark asphalt (`Poly Haven asphalt_02`), white thermoplastic bay lines, concrete wheel-stop kerbs, yellow hatched no-parking safety zone in front of the Players' Entrance (`x = +18..+24, z = -3..+2`), and painted white tarmac directional arrows guiding vehicles from the Gatehouse (`z = -27.5`) around the turning loop.
- **The Manager's Bay (`x = +22.5, z = -11.0`, facing north toward the entrance):**
  - Slightly wider executive bay (`3.2 × 5.4 m`) outlined in subtle gold/white paint with stencilled tarmac text **`MANAGER`** and a post-mounted enamel sign **`FIRST TEAM MANAGER`**.
  - **Dynamic state:**
    - *Midweek (Mon / Wed / Fri):* The coach's dark metallic executive saloon (Sketchfab CC-BY `Kiri '10` or `Sigil '07` tinted dark graphite `#1D2228`) sits parked nose-out. **Midweek New Game / Day-Start spawn point** places the coach right beside his driver's door at `(20.6, 0, -9.8)` facing the Players' Entrance!
    - *Matchday:* **Empty** (coach arrived on the team bus).
    - *Sacked:* Empty bay.
- **Players' Car Park (Row 1, `z = -16.5`, `x = +26..+52`):**
  - 6 bays holding the **already-fetched Daniel Zhabotinsky CC-BY exotic/sport cars** (`saba_v12`, `cheetah`, `jdm_sport`, `thunderbolt`, `asti_stradale`, `roadster`) + Poly Haven `covered_car` in bay 1 (`x = +26.0`). **All boxy procedural `car()` meshes are permanently retired!**
- **Staff Car Park (Row 2, `z = -29.5`, `x = +24..+52`):**
  - 6–8 bays populated by **Daniel Zhabotinsky CC-BY everyday sedans/hatchbacks/vans** (`Compact '07`, `Kiri '10`, `Milano '95`, `Shvan '92` — matching art style, low-poly, CC-BY), with occupancy varying realistically by beat (full on Wed afternoon, 2 cars on Fri evening).
- **Service & Kit Loading Bay (`x = +18..+28, z = +2.0..+12.0`, north of the Staff Entrance):**
  - Corrugated steel roller-shutter kit-store door set into the east brick wall (`x = +18.0, z = +5.5`, `3.2 × 3.0 m`) with yellow/black hazard bumper posts.
  - **Kit Van:** Existing Sketchfab CC-BY `lct_truck` backed cleanly toward the shutter (`x = +24.0, z = +5.5`), repainted cleanly in `ClubPrimary` cab + white box flank carrying the **game-drawn club crest**.
  - **Real Utility Clutter (all Poly Haven CC0 already in `ph_models/`):** `metal_trash_can` (commercial waste bins), `utility_box_01` (electrical switchgear), `exterior_aircon_unit` (mounted on steel wall brackets), `plastic_crate_01` (stacked kit crates by the shutter), `fire_hydrant`, and `WetFloorSign_01`.
- **Direct Path to Training Ground (`x = +30.0`, `z = -12..-42`):**
  - Dedicated `2.8 m`-wide Yorkstone/paving walkway running south from the Players' Entrance past the Manager's Bay and alongside the car park straight through the **Training Ground Gate (`x = +30.0, z = -42.0`)**.
  - Edged with chamfered kerbs, low **warm LED bollard lights (`y = 0.85 m`, every 6 m)**, coastal evergreen shrubs (`Poly Haven shrub_03`, `shrub_04`), and a crisp metal signpost **`TRAINING PITCHES →`** (canvas-drawn).

### 4.4 The Team Bus Bay & Matchday Arrival Choreography (`x = +25..+43, z = -5.5`)
- **Physical Drop-Off Apron:**
  - `16.0 × 4.2 m` dedicated coach bay right in front of the Players' Entrance walkway (`z = -5.5`), marked with crisp yellow diagonal hatching and tarmac stencil **`TEAM COACH`**.
  - Separated from the players' car park on its south edge (`z = -9.5`) by a **removable matchday crowd-control rope & steel stanchion line** (`live_autograph_pen`, visible only on `matchday`), where **4–5 young fans / autograph hunters** in club scarves and **1 press photographer** (with camera flash bursts every 4–7 s) wait behind the rope!
- **The Team Bus (`public/assets/models/grounds/team_bus.glb`, separate asset loaded in `GroundsModel.loadExtras()`):**
  - `13.5 m` long × `2.55 m` wide × `3.7 m` tall modern executive touring coach.
  - **Dynamic Club Livery (`teamBus.ts`):**
    - Body painted in `ClubPrimary` with a clean architectural `ClubSecondary` angled graphic stripe along the flank (never cluttered).
    - **Game-drawn flank canvas decal (`1024×256`):** Club Crest + Club Name in crisp `Barlow Condensed 700`.
    - **Game-drawn front amber LED destination matrix (`256×64`):** Scrolls/displays club short name + `FIRST TEAM`.
    - **Lighting:** Warm halogen/LED headlights (`SpotLight` from `LightPool` casting low beams across the wet tarmac when pulling in), amber clearance markers along the roofline, blinking amber hazard indicators while parked, red tail lights, tinted upper privacy glass (`roughness 0.22`, subtle interior warm ceiling strip glow), and subtle cold-air exhaust steam wisps (`steam.ts` reused at rear tailpipe!).
- **Exact Matchday Arrival Sequence (`ClubScene.ts` + `teamBus.ts`):**
  - Triggered when entering a **Matchday** beat (from `Continue` on Title Screen or advancing from Friday Evening → Matchday):
    1. **Phase 1 — Front Stadium Establishing Sweep (`0.0–3.0 s`, skippable with `Space`/`Esc`):**  
       Camera opens on the **Front Plaza** under all 4 blazing floodlights—fans flowing through the glowing turnstiles, wet cobbles reflecting the red brick and crest, crowd murmur building—then arcs smoothly east past the club shop and over the **Security Gatehouse** as the boom barrier lifts (`0° → 82°`).
    2. **Phase 2 — Team Bus Pull-In (`3.0–6.8 s`, skippable):**  
       The **Team Bus** turns through the raised gatehouse barrier along a smooth Catmull-Rom spline (`(10, -27.5) → (26, -27.5) → (36, -16) → (34, -5.5)`), wheels rotating accurately to distance travelled (`Δθ = ds / r`), headlights sweeping across the brick wall and players' cars, slowing with subtle pitch-down suspension dip as it stops in the **Team Coach Bay (`x = +34, z = -5.5`, facing west toward the entrance)**.
    3. **Phase 3 — Squad Disembark & Handover (`6.8–9.0 s`, skippable):**  
       The pneumatic front door opens; 3–4 squad players (`player.glb` in dark club tracksuits) step down and walk through the **Players' Entrance** (photographer flashes twice from behind the autograph rope, fans lean over and wave); the **Coach** and **Theo** step off onto the tarmac beside the door (`x = +24.5, z = -3.8`).
    4. **Phase 4 — Free Playable Control:**  
       Camera eases smoothly behind the Coach's shoulder (standard 3rd-person follow cam). A quiet prompt shows: **`[E] Players' Entrance → Dressing Room (Pre-Match Tactics & Team Talk)`**.
       - **Walk straight inside (`15 m`)** → Corridor East → **Home Dressing Room** (`screen_brief_board` for Pre-Match Tactics & Team Talk → Tunnel → Match!).
       - **Or explore freely first:** Walk around the idling Team Bus, wave past the autograph hunters, step through the Staff Pass-Gate (`x = +15, z = -19`) out onto the **Front Plaza** to soak in the matchday crowd under the floodlights, then return inside through either door.
  - **Reduce Motion / Instant Mode:** Skips the camera sweep and bus drive-in; places the parked Team Bus in the bay and spawns the Coach directly outside the Players' Entrance (or straight in the Dressing Room if *"Coach walks between rooms"* is off).

---

## 5. Living Atmosphere Across All 4 Weekly Beats & Season State

Every detail responds dynamically to `TimeOfDayBeat` (§11.25.6) and `GameState`—both on the Front Plaza and in the Back Compound:

| Element | Monday Morning | Wednesday Afternoon | Friday Evening | Matchday (Night / Afternoon) |
|---|---|---|---|---|
| **Sky & Haze** | Cool bright coastal overcast (`#B9C6D6`, sea mist `near 60, far 420`) | Warm low golden sun (`#E7C9A3`, long shadows across brick & pitches) | Deep coastal dusk (`#1B2438`, warm horizon strip) | Deep broadcast night (`#0D1424`, floodlit cloud bellies via `titleLook.ts` sky) or crisp matchday afternoon |
| **4 Floodlight Pylons** | Off | Off | **Single test sequence** (warm glow check on 1–2 banks, per §11.25.6) | **All 4 banks blazing** (strike on one-by-one on Title load; full brightness on arrival) |
| **Front Turnstiles** | Steel shutters down | Steel shutters down | Shutters down; warm exterior lamps on | **Shutters up**, booth lights warm, **fans streaming in** |
| **Club Shop & Programme Kiosk** | Shop softly lit; kiosk shut | Shop open & lit; kiosk shut | Shop dimly lit; kiosk shut | **Both brightly lit**, kiosk hatch open with programme stacks |
| **Front Banners** | 2 flanking gable | 2 flanking gable | 2 flanking gable | **All 4 banners hung** (gold trim for Derby / Cup / Title race) |
| **Legend's Statue** | Plain bronze | Plain bronze | Derby scarf tied if next match is a Derby | Derby scarf if Derby; **floral wreaths** after Trophy / Promotion |
| **Wet Ground & Puddles** | Damp after morning dew (subtle) | Dry | Damp sheen on tarmac | **Wet puddles with 1/3-res Reflector** mirroring windows, crest & floodlights |
| **Back Car Park** | Half full (staff + recovering players); Coach's car in `MANAGER` bay | **Full** (whole squad training); Coach's car in `MANAGER` bay | Nearly empty (Coach + Theo + security); warm amber poles | Players' cars pushed to far row; **`MANAGER` bay empty**; **Team Bus in Drop-Off Bay** |
| **Back Crowd / Staff** | Gate steward at hut; kit van unloading | Gate steward; players audible & visible on training pitch (`TrainingDrill`) | Gate steward; quiet evening, ticking stillness | Gate steward; **4–5 autograph fans + flashing press photographer** behind rope; squad walking off bus |
| **Audio Ambience** | Coastal wind, distant harbour traffic, gulls | Wind, distant training shouts & ball kicks | Quiet harbour dusk, distant foghorn/gulls | Rising **stadium crowd murmur**, distant PA chime, idling bus hum |

---

## 6. Free 3D Asset & Production Plan (Zero Waste, Cohesive Style, Meshy Later)

Per jam rules (`opengame.io/jam`: CC0 and CC-BY third-party models allowed with attribution in `CreditsModal.tsx`) and `docs/design/MESHY-QUEUE.md`:

### 6.1 Already Downloaded & Ready to Reuse (`tools/blender/ph_models/` & `sf_models/`)
- **Poly Haven (CC0):**
  - `street_lamp_01` (cast-iron standing lamps for Front Plaza!)
  - `painted_wooden_bench` (Front Plaza seating + statue island)
  - `metal_trash_can` (Front Plaza + Back service yard)
  - `concrete_road_barrier` (crowd channelling / car park edge)
  - `covered_car` (Back players' car park bay 1)
  - `utility_box_01`, `exterior_aircon_unit`, `fire_hydrant`, `security_camera_01`, `plastic_crate_01`, `WetFloorSign_01` (Back service yard & entrance realism)
  - `shrub_03`, `shrub_04` (Front planters & Back training-path hedging)
  - **All 19 Poly Haven PBR material scans** (`tools/blender/ph_tex/`: `red_brick`, `asphalt_02`, `paving`, `concrete`, `concrete_tiles`, `grass`, `planks`, etc.)
- **Sketchfab (CC-BY 4.0, Daniel Zhabotinsky — already in `tools/blender/sf_models/`):**
  - 6 Players' exotic/sport cars: `saba_v12`, `cheetah`, `jdm_sport`, `thunderbolt`, `asti_stradale`, `roadster`
  - 1 Kit Van: `lct_truck`

### 6.2 New Free 3D Assets to Fetch (CC0 / CC-BY)
Add to `tools/polyhaven/fetch_models.py` and `tools/sketchfab/fetch_models.py` (and credit authors in `src/ui/screens/CreditsModal.tsx`):

| Asset | Source & License | Purpose | Notes / Budget |
|---|---|---|---|
| `street_lamp_02` | Poly Haven (CC0) | Wall-mounted wrought-iron lanterns on the Corner Pub & Front entrance piers | Decimate to `≤ 2,500 tris`, 512 px normal/rough |
| `concrete_road_barrier_02` | Poly Haven (CC0) | Secondary street/service barrier variety | `≤ 2,000 tris` |
| **Team Coach Bus** (e.g. *Low poly coach bus* by GhostMan, uid `35f11075908b4ea180a5e8484dd575ea`, or cleaner CC-BY Euro touring coach verified via Sketchfab API) | Sketchfab (CC-BY) | **Matchday Team Bus (`team_bus.glb`)** | Separate GLB (`≤ 12k tris`, `≤ 2 MB` KTX2); wheels split into 4 rotating child meshes (`wheel_fl/fr/rl/rr`), front door separate (`door_front`), flank material tagged `ClubPrimary` + `live_bus_livery` decal plane |
| **Staff Everyday Cars** (*Compact '07*, *Kiri '10*, *Shvan '92* by Daniel Zhabotinsky) | Sketchfab (CC-BY) | Coach's car in `MANAGER` bay + Staff Row 2 cars (replaces ALL remaining boxy procedural cars!) | Same artist & polygon aesthetic as existing 6 player cars; `≤ 3,500 tris` each |
| **Full-Height Turnstile Gate** (*Double full height turnstile* by anDDDres, uid `77da31c1350343f9ae2f9ef4cb228b8a`, or crisp Blender steel mesh) | Sketchfab (CC-BY) or Blender | Recessed inside the 8 Front Turnstile brick bays | Instanced/merged cleanly (`≤ 800 tris` per bay) |

### 6.3 Built Cleanly in Blender (`tools/blender/build_grounds.py`)
Architectural geometry where exact metric dimensions, UV scale, and crisp silhouettes matter most:
- Heritage brick Main Stand facade (`FZ = -11.5`) with recessed window reveals, pilasters, stone plinth/string courses/parapet, stepped gable, iron-and-glass canopy, arched stairwell window, turnstile archways, ticket office counter, club shop window bays & backlit shirt display interior.
- Cantilevered Main Stand upper tier cladding, Warren roof trusses, fascia, and surrounding stadium bowl backs (`Far`, `West`, `East`, corner blocks) aligned to exact `tunnelModel.ts` coordinates.
- 4 open-lattice `44 m` steel floodlight pylons + 4×6 lamp bank heads.
- Security Gatehouse, electric boom barrier (`live_boom_arm` pivoted on hinge), palisade fence + animated staff pass-gate (`door_staff_gate`), pedestrian cast-iron bollards & chains, matchday programme kiosk, corner pub + terraced town houses backdrop, and harbour cranes.

### 6.4 Reserved for Meshy Hero Pass Later (When User Unpauses `MESHY-QUEUE.md`)
- Hero weathered bronze statue of the club legend (30 credits) — replaces the frozen `player.glb` bronze cast seamlessly at the exact same plinth top `(-22.5, 1.91, -20.0)`.
- Supporters / Gate Steward / Photographer base people (part of the 175-credit People batch in `MESHY-QUEUE.md`) — replaces the tinted `coach.glb` fans in `titleLook.ts` and adds distinct supporter silhouettes and the gate steward.
- Optional bespoke Hero Team Coach Bus (30 credits) if the CC-BY Sketchfab coach isn't crisp enough up close.

---

## 7. Technical Implementation Blueprint (Exact Files & Contracts)

### 7.1 Naming Contract in `grounds.glb` & `team_bus.glb`
Every dynamic or interactive mesh uses the repo's established prefixes so `GlbRoomModel`, `RoomCollision`, and `LightPool` work with zero custom hacks:
- **Lights (registered in `LightPool`, never allocating extra runtime shaders):**
  - `light_lamp_*` — Front plaza standing street lamps + Back car-park poles (amber `#FFC478`, night only).
  - `light_canopy_*` — Front entrance canopy downlights + Back staff door cool LED (`#EDF3FF`).
  - `light_bollard_*` — Low footpath bollards to Training Ground (night/evening).
  - `light_tgflood_*` — Existing training pitch floodlights (merged).
- **Dynamic visibility / animation nodes (`live_*` / `door_*`):**
  - `door_front_l`, `door_front_r` — Front main entrance glass doors (swing on coach approach).
  - `door_staff_gate` — Pedestrian pass-gate between Back Compound & Front Plaza (swings `85°` on coach approach).
  - `door_back_staff` — Back Players' & Staff Entrance leaf (`x = 18.0, z = -0.75`).
  - `live_boom_arm` — Security gatehouse boom barrier arm (pivots `0° → 82°`).
  - `live_turnstile_shutters` — Closed steel shutters over Gates A1–A8 (hidden on `matchday`, visible midweek).
  - `live_kiosk_hatch` — Programme booth hatch (open on `matchday`, closed midweek).
  - `live_banner_matchday_*` — Extra pilaster banners (visible on `matchday`; swaying via `wind.ts`).
  - `live_statue_scarf` — Visible before a Derby.
  - `live_statue_wreaths` — Visible after Trophy / Promotion.
  - `live_manager_car` — Coach's saloon in `MANAGER` bay (visible Mon/Wed/Fri; hidden on `matchday` and `sacked`).
  - `live_autograph_pen` — Velvet rope + stanchions by Team Bus bay (visible on `matchday` only).
- **Game-drawn Canvas Sign Surfaces (`screen_*` — zero baked text!):**
  - `screen_stadium_fascia` — Club stadium name above Front Canopy (`1024×192`).
  - `screen_turnstile_sign` — `GATES A1–A8 · HOME SUPPORTERS` (`1024×128`).
  - `screen_shop_sign` — `CLUB SHOP` (`512×128`) & `screen_ticket_sign` — `TICKET OFFICE` (`512×128`).
  - `screen_exterior_poster` — Next home fixture glass cabinet (`512×768`).
  - `screen_statue_plaque` — Bronze tribute & founding year (`512×256`).
  - `screen_staff_only_sign`, `screen_manager_bay_sign`, `screen_training_sign` — Crisp Back Compound signage.
  - `screen_week_board` — Existing live Training screen at `(34, 1.55, -43.6)` (unchanged!).

### 7.2 File-by-File Implementation Checklist (for Gemini Neon / Claude)

1. **`tools/polyhaven/fetch_models.py` & `tools/sketchfab/fetch_models.py`**
   - Add `street_lamp_02`, `concrete_road_barrier_02` (Poly Haven CC0).
   - Add Daniel Zhabotinsky everyday cars (`compact_07`, `kiri_10`, `shvan_92`) and a CC-BY Coach Bus (`team_bus`) to `tools/sketchfab/fetch_models.py`.
2. **`tools/blender/build_grounds.py` + `tools/blender/build_team_bus.py` (new)**
   - Rebuild `grounds.glb` with Front Facade at `FZ = -11.5`, recessed windows, brick pilasters, upper stand roof trusses, 4 lattice floodlight pylons snapped to `tunnelModel.ts`, Front Plaza (turnstiles, ticket office, club shop, statue island, programme kiosk, corner pub & terrace backdrop), Security Gatehouse + boom + staff pass-gate, and Back Compound (`MANAGER` bay, Sketchfab player/staff cars, Team Bus bay, Players' Entrance at `x = 18, z = -0.75`, loading bay, bollard-lit training path).
   - Build `team_bus.glb` (`≤ 12k tris`, separate wheels & front door, `ClubPrimary`/`ClubSecondary` materials, canvas decal flank & LED matrix).
   - Compress with `node tools/compress/ktx2_models.mjs` and regenerate manifest via `python tools/manifest.py`.
3. **`src/club3d/groundsModel.ts`**
   - Draw all canvas signs (`screen_*`) from `GameState` (`club.name`, `club.stadium.name`, `club.founded`, `club.colors`, next fixture).
   - Toggle `live_*` meshes by `TimeOfDayBeat` and `GameState` (shutters, banners, manager car, autograph pen, derby scarf, trophy wreaths).
   - Animate `door_staff_gate`, `door_front_*`, `door_back_staff`, and `live_boom_arm` smoothly based on coach / bus proximity.
   - Spawn & update the Gate Steward NPC + matchday autograph hunters & photographer flash.
   - Load `team_bus.glb` lazily/prefetched in `loadExtras()` via new `src/club3d/teamBus.ts`.
4. **`src/club3d/teamBus.ts` (new)**
   - Handles dynamic club livery canvas, LED destination display, wheel rotation, headlight `SpotLight` fixture adoption into `LightPool`, spline drive-in animation (`playArrival()`), air-brake suspension settle, door opening, and squad disembark loop.
5. **`src/club3d/titleLook.ts` & `src/club3d/titleLink.ts`**
   - Update `FZ = -11.5`, `ENTRANCE_X = -16.0`, updated `BANKS` coordinates `(-51.5, 45, 21)` etc., and plaza lamp coordinates.
   - Make wet tarmac reflections + night sky + floodlit cloud glow available on `matchday` walkable exterior too (not torn down completely when the coach walks outside on matchnight!).
   - Update `titleLink.flyIn()` so pressing **Continue / New Game** glides smoothly from the Front Plaza **around the East corner into the Back Compound** (to the `MANAGER` bay midweek, or into the **Team Bus Arrival** on Matchday!).
6. **`src/club3d/rooms.ts`, `src/club3d/building.ts`, `src/club3d/grassField.ts`, `src/club3d/ClubScene.ts`**
   - Expand `exterior` walkable bounds to `min: [-48, 0, -37]`, `max: [62, 24, 16]` (continuing seamlessly south into `training` at `z = -42`, so Front + Back + Training are one uninterrupted outdoor space!).
   - Add hotspots: `front_doors` (Front Entrance → Corridor West), `back_staff_door` (Players' Entrance → Corridor East), `staff_pass_gate` (informational / auto-swing), `statue_plaza` (inspect/plaque touch), `team_bus_bay` (matchday).
   - Update default coach spawn for new day / arrival to Back Compound (`(20.6, 0, -9.8)` midweek; `(24.5, 0, -3.8)` after Matchday Team Bus drop-off).
   - Exclude Front Plaza & Back Compound asphalt from `grassField.ts` grass-blade areas.
7. **`src/ui/screens/CreditsModal.tsx`**
   - Add clean attribution lines for any new Sketchfab CC-BY model authors alongside existing Daniel Zhabotinsky & Poly Haven credits.

---

## 8. Performance, Craft & QA Verification Checklist

Before signing off on the exterior build, verify every single item on an 8 GB laptop:
- [ ] **Title Screen (1280×720 & 1920×1080):** Unmistakable stadium silhouette (brick front + upper stand roof trusses + 4 lattice floodlight pylons + bowl behind), crisp game-drawn crest & stadium name, wet puddle reflections, fans streaming to turnstiles, zero floating or clipped props.
- [ ] **Shader budget (`lightPool.ts`):** Walking continuously from Front Plaza → through Staff Pass-Gate → Back Compound → Players' Entrance → Corridor → Dressing Room compiles **0 runtime shaders** after warm-up.
- [ ] **Memory & asset budget:** `grounds.glb ≤ 11 MB`, `team_bus.glb ≤ 2 MB`, all normal/roughness maps capped at 512 px KTX2, `≥ 30 FPS` on Medium preset on integrated graphics.
- [ ] **Collisions (`roomCollision.ts`):** Coach slides cleanly along brick walls, bollards, parked cars, security fence, and Team Bus; cannot walk through closed boom barrier or into the street void; passes cleanly through swinging `door_staff_gate`, `front_doors`, `back_staff_door`, and Training Ground gate.
- [ ] **Matchday Team Bus Arrival:** Plays smoothly from Title/Continue → Front sweep → Gatehouse boom lift → Bus pull-in → Squad exit → Handover at Players' Entrance → 15 m walk into Dressing Room; `Space`/`Esc` skips cleanly at any frame; Reduce Motion cuts immediately.
- [ ] **All 10 Clubs Tested:** Crest, stadium fascia name, turnstile sign band, club shop display shirts, matchday banners, and Team Bus livery repaint cleanly for both dark-primary and light-primary clubs with legible contrast.
- [ ] **Zero Baked Text / Zero AI Slop:** No garbled image text anywhere; no neon gradients; no glossy plastic surfaces; every light comes from a real physical fixture.
