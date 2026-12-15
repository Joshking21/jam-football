# Concept Discussion: Manager's House, Miniature Coastal Town & Drivable Car

**Status:** Open for discussion & decisions (no code written yet)  
**Target Game:** *Touchline* (Port Calloway FC / club-dynamic town)  
**Jam Deadline Context:** OpenGame Game Jam #1 closes **18 December 2026, 23:59 PT**  
**Hardware Target:** 8 GB RAM laptops with integrated graphics (desktop mouse + keyboard)

---

## 1. The Vision

Let the player live a complete day in the life of a football manager — not only inside the club building and on the touchline, but waking up in their own coastal house, stepping out to their driveway, getting into their car (`KRI 4210`), driving through a compact handcrafted slice of **Port Calloway**, stopping by the harbour or local pub where supporters react to real results, and pulling through the **Security Gatehouse** right into their `FIRST TEAM MANAGER` parking bay at **The Lanternworks**.

---

## 2. Technical Feasibility & Constraints

Everything needed for this already exists in the current engine:
- **Engine & Physics:** Three.js + Rapier3D (`RoomCollision` + kinematic/arcade vehicle controller) + KTX2 texture compression + `LightPool` + `TitleLook` night/wet reflections.
- **Vehicles:** CC-BY Daniel Zhabotinsky vehicles (`kiri_10` manager saloon already parked in the `MANAGER` bay, plus `compact_07`, `shvan_92`, `lct_truck`, and `team_bus.glb`).
- **Seamless Architecture:** The Stadium Exterior already features the brick terraced street, corner pub, harbour cranes, Security Gatehouse with animated `live_boom_arm`, Gate Steward NPC, and `MANAGER` bay.

### Two Hard Constraints to Respect
1. **8 GB RAM & Fast Load Times:**
   - The 8 club rooms currently total ~56 MB of KTX2 GLBs.
   - **Rule:** Build the **Manager's House + Miniature Town** as a separate, **lazy-loaded** chunk (`public/assets/models/town/town.glb`, target **6–8 MB** KTX2, reusing existing brick/stone/slate/tarmac/lamp/car textures). It should only load when the player wakes up at home or drives out through the Security Gatehouse — adding **zero** load time or VRAM overhead to the Title Screen or indoor club rooms.
2. **Handcrafted Density Over Empty Scale:**
   - A giant empty 5 km grid feels lifeless ("AI slop") and is impossible to polish before Dec 18.
   - A **tight ~350–450 m coastal loop** where every facade, shopfront, lamp, kerb, and sea wall is intentional feels far more alive and believable.

---

## 3. Proposed World & Gameplay Loop

### A. The Manager's House (Compact Interior + Driveway)
A grounded coastal terraced house / cottage overlooking Port Calloway harbour.

- **Kitchen / Breakfast Table:**
  - *The Local Gazette* morning newspaper drawn dynamically on canvas from real save state (last match headline, league table snippet, board pressure / transfer rumour).
  - Coffee mug & phone (agent/board dispatches).
- **Living Room:**
  - Sofa & TV (review match highlights / tactical notes, or unwind to recover stress/morale).
- **Hallway:**
  - Coat rack / mirror (optional wardrobe toggle: **Matchday Suit** vs **Training Tracksuit**).
  - Front door opening directly onto the brick porch & driveway.
- **Driveway:**
  - Your `kiri_10` saloon parked out front — walk up and press **`E`** to get in and drive.

### B. Miniature Coastal Town Loop (~350–450 m)
One continuous coastal circuit you can **drive or walk** around:

1. **Manager's Street (Quiet Residential Edge):** Red-brick terraced cottages, garden walls, street lamps, driveway.
2. **Harbour Seafront Promenade:** Stone sea wall, moored harbour boats, distant red cranes with blinking night beacons, wet asphalt reflections at dusk/night (`TitleLook` sky/puddles).
3. **Port Calloway High Street (2–3 Meaningful Stops):**
   - **The Anchor & Whistle (Supporters' Pub):** Walk in or stop outside — fans recognise you based on actual recent form & fan mood (cheering/buying a pint after a win or derby, grumbling during a relegation slump).
   - **Harbour Café / Newsagent:** Quiet table for meeting a scout/agent or grabbing the morning papers.
   - **Town Square:** Displays club-coloured banners and fixture posters on Matchday; quiet on midweek mornings.
4. **Stadium Approach & Security Gatehouse:**
   - Driving down the high street reveals the **44 m floodlight pylons** rising behind the terraced roofs.
   - Pull up to the **Security Gatehouse**: the Gate Steward waves you through, the red-and-white **boom barrier (`live_boom_arm`)** lifts automatically, and you park directly in your **`FIRST TEAM MANAGER`** bay!

### C. Drivable Car (`kiri_10` Saloon)
- **Controls:**
  - `W` / `S` — Throttle, brake & reverse
  - `A` / `D` — Speed-sensitive steering (visibly turning front wheels + distance-matched tyre rotation)
  - `Space` — Handbrake
  - `H` — Horn
  - `C` — Camera toggle (Chase cam / Hood cam)
  - `E` — Step in / step out of the car when stopped (at your house, on the high street, or in the stadium `MANAGER` bay)
  - `Tab` (or HUD button) — **Fast Travel / Skip Drive** straight to the Stadium or Home for players who want to jump straight into management.
- **Audio & Lighting:**
  - Procedural Web Audio engine hum (pitch scaled to RPM/speed) + brake/door cues.
  - Headlights & brake lights adopted into `LightPool` (zero mid-drive shader recompiles).
- **Matchday Flow:**
  - On Matchday, your car stays home / you still arrive with the squad on the **Matchday Team Bus (`team_bus.glb`)** so the Team Bus arrival sequence stays special.

---

## 4. Three Scope Options

| Option | Included | Est. Effort | Jam Risk (Dec 18) |
|---|---|---|---|
| **Option A — Tight Coastal Loop + House + Real Driving *(Recommended)*** | Walkable **Manager's House**, **~350–450 m coastal town loop** (Harbour + High Street + Pub & Café → Stadium Gatehouse), full **WASD drivable `kiri_10`** with step-in/step-out anywhere, dynamic headlines/fan reactions, and Fast Travel. | ~1–2 days | Moderate — fits 8 GB RAM and leaves buffer for final testing & `npm run check`. |
| **Option B — House + Direct Commute Road** | Walkable Manager's House + a single scenic ~200 m coastal road directly into the Stadium Gatehouse (no enterable town shops yet). | < 1 day | Low — safest if prioritizing polish on existing indoor rooms, sitting, and matchday. |
| **Option C — Full Multi-Block Mini-City** | Multi-intersection city grid, moving AI traffic cars, weather/wipers, multiple enterable shops, restaurants, and player apartments. | Multi-day / Post-jam | High — risks stretching past Dec 18 or compromising visual density. |

---

## 5. Also Still Open from Previous Audit

- **Item #7 (End-to-End Playthrough & Indoor Verification):**
  - Run a full live playthrough from **Title → New Game → Board Meeting → Office Desk & Tactics Board → Corridor → Press Room → Dressing Room (boards + E) → Exterior Front/Back/Training → Matchday Bus Arrival → 3D Match → Post-Match → Save/Load**.
  - Close out any remaining indoor visual checks in `AGENTS.md` (dressing room squad/formation boards from the front; chair pull/sit/rise hand contact and desk clearance across office, boardroom, press room, and dugout).
- **Optional Meshy Hero Pass (`docs/design/MESHY-QUEUE.md`):** ~1,065 credits available if you want distinct NPC bodies (Owner, Directors, Theo/Staff) or a hero Bronze Legend Statue before shipping.
- **Jam Submission Housekeeping:** Run full `npm run check` (Prettier + TypeScript + full 340+ Vitest suite + production `vite build`), verify `dist/` in a fresh browser, ensure `.env.local` stays untracked, and make clean commits.

---

## 6. Questions to Answer When You Get Back

Write your answers inline below (or reply in chat) and we'll lock in the exact plan before writing any code:

1. **Scope & Deadline:** Which option do you want right now — **Option A (Tight Coastal Loop + House + Driving)**, **Option B (House + Direct Commute)**, or **Option C (Full Mini-City, post-jam)**? Are we still targeting the **18 Dec** jam submission?
   - *Answer:* 

2. **When Does the Player Drive?**
   - Should the week start at **Home** (with a one-key Fast Travel to the club if you want to skip), OR start at the **Club** and let you walk out to your `MANAGER` car and press **`E`** anytime to drive into town / home, OR **both**?
   - *Answer:* 

3. **Which 1–2 Town Stops Matter Most to You?**
   - Pick your favourites beyond **Home** and **The Stadium**:
     - [ ] **Supporters' Pub ("The Anchor & Whistle")** — fans react to your real form & last result
     - [ ] **Harbour Café / Newsagent** — agent/scout meetings & local paper
     - [ ] **Harbour Seafront Promenade** — scenic coastal walk/drive by the cranes & boats
     - [ ] **High Street Club Shop / Town Square** — matchday buzz & club banners
     - [ ] Other idea: ___
   - *Answer:* 

4. **Car Physics & Camera Preference:**
   - Do you prefer **accessible arcade driving** (tight turning, forgiving kerbs, hard to get stuck) or **heavier sim-ish weight** (slower turn-in, handbrake slides)?
   - Should there be **parked cars only** (cleaner, faster) or **2–3 slow ambient AI cars** cruising the loop?
   - *Answer:* 

5. **Order of Work (Item #7 vs Town):**
   - Should we finish **Item #7** (full end-to-end playthrough check + any remaining indoor room/sitting fixes) **first**, or build the **House + Town + Driving** first and do one big end-to-end verification pass after?
   - *Answer:* 

6. **Meshy Credits (Optional):**
   - Do you want to spend any of your ~1,065 Meshy credits on **distinct NPC bodies / hero props** for the town & club, or stick to **100% free CC0/CC-BY + Blender** for now?
   - *Answer:* 
