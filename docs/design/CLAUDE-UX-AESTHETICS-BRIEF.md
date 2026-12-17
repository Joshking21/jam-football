# Touchline — 3D Aesthetics, Controls, Settings, Visual Guide & Layout Integrity Brief

**Prepared for:** Claude (Design, Scene Dressing & Narrative Cohesion) + Execution
**Companion Document:** [CLAUDE-SEASON-TIMELINE-BRIEF.md](file:///c:/Users/Joshking/Desktop/jam-football/docs/design/CLAUDE-SEASON-TIMELINE-BRIEF.md)
**Art Reference:** [ART-DIRECTION.md](file:///c:/Users/Joshking/Desktop/jam-football/docs/design/ART-DIRECTION.md)
**Date:** 17 December 2026
**Scope Lock:** **Club & Stadium Grounds Only** (`exterior`, `corridor`, `office`, `boardroom`, `dressing`, `press`, `training`, `tunnel`, `MatchScene`). **Coach's `home` and `town` are permanently removed from this scope.**
**Target Viewport Range:** `1280×720` to `2560×1440`, both default typography and `+12.5% Larger UI Text` accessibility mode.

---

## 1. End-to-End 3D Visual Cohesion (Removing 2D/3D Seams)

Walking from the Title Screen to Season End, every transition must feel like **one physical 3D club** rather than a 2D menu occasionally showing a 3D background:

| Seam / Oddity Today | Exact Root Cause | Required Sleek 3D Fix |
|---|---|---|
| **Title → New Game → Board Meeting "Black-Void Whiplash"** | `ClubSpacesCanvas.tsx` flips to `mode = 'held'`, hiding the live stadium behind flat dark 2D overlays (`NewGameScreen`, `BoardMeetingScreen.tsx`), followed by a second loading curtain before the Office. | Keep the floodlit stadium smoothly visible behind a translucent frosted-glass **New Game** card, then step directly into the **3D Boardroom** (`seat_board` opposite Chairman & CEO) and **3D Press Room** (`UnveilingPress`, per `CLAUDE-SEASON-TIMELINE-BRIEF.md` Act 0) with zero black-void cuts. |
| **Inconsistent Surface Chrome & Exit Buttons** | `SurfacePanel.tsx` gives `screen_desk` a realistic glass/lamp bezel + bottom `TabletDock` and `screen_tv` anti-glare glass, whereas `training` (lines 103–204) and `squad` (lines 207–309) bypass the 3D surface frame entirely. Even the bottom Exit pill varies in copy & styling across Training, Squad, and Desk/TV/Boards. | Standardize **one `SurfaceExitChip` component** across every surface (`<kbd>Esc</kbd> Back to [Room]`) and give docked panels (`Training`, `Squad`) thin broadcast glass edge-bevels matching `screen_desk` and `screen_tv`. |
| **Vanishing Club Navigation Away from Desk** | `TopBar.tsx` displays tabs inside the desk `TabletDock`, but hides them behind a 10 px invisible top-edge hover zone (`clientY <= 10`) or unannounced `Tab` key everywhere else. | Add a quiet, persistent top-centre **`Tab · Club Menu`** handle that expands the broadcast rundown bar on hover/click/Tab, plus a compact **Club Agenda Pill** next to the top-left score bug driven by `getClubAgenda(state)` (see `CLAUDE-SEASON-TIMELINE-BRIEF.md` §3.3). |
| **Dressing Room Boards Legibility** | Squad and briefing boards (`screen_squad_board`, `screen_brief_board` in `src/club3d/dressingModel.ts`) risk looking dark/blank or frame-occluded at free-roam angles. | Bind crisp `CanvasTexture` squad & formation visuals (`toneMapped: false`, identical to `screen_table`), verify front-normal alignment and zero bezel Z-fighting so both boards read clearly as you walk in, and still open cleanly on `E`. |
| **Flat 2D End-of-Season Finale** | `SeasonEndScreen.tsx` drops directly into a 5-step 2D card immediately after MD18. | Trigger the **12–15 s skippable 3D On-Pitch Trophy Lift + Dressing Room Champagne** (and physical Trophy Cabinet placement) before the 2D `SeasonEndScreen` recap (`CLAUDE-SEASON-TIMELINE-BRIEF.md` §1). |

---

## 2. Controls, Sitting / Standing & `Esc` Key Architecture

### A. Fixing the Sit / Stand Trap (`src/club3d/ClubScene.ts:1698, 2147–2180`)
- **Current Bug:**
  1. Pressing `E` near a chair triggers `sitDown()`, switching the prompt to `[W/A/S/D] · Stand up`. Pressing `E` again to stand up **does nothing** (because line 2147 requires `!this.seated` and line 2150 requires `nearestHotspot.opens`, which chairs lack). Players assume `E` toggles sitting and feel stuck.
  2. When seated at `seat_desk`, `seat_board`, or `seat_top_table`, pressing `E` cannot open the surface or answer `office_phone` while seated.
- **Required Behaviour:**
  - **Seated at an active station (`seat_desk`, `seat_board`, `seat_top_table`):**
    - Show dual prompt: **`[E] · Use Desk` / `[E] · Answer Phone`** (prioritized when `live_phone_light` is active) **`· [F / WASD] · Stand up`**.
  - **Seated in a pure chair (`seat_dugout`, idle chair):**
    - Allow **`E`, `F`, `Space`, `Esc`, OR `WASD`** to stand up immediately.
    - Prompt: **`[E / WASD] · Stand up`**.

### B. Deterministic `Esc` Priority Stack (Resolving the 4-Way Overload)
Currently `Esc` triggers conflicting behaviors (Pointer Lock release, `exitFocus()`, permanent tutorial skip in `TutorialCoachMark.tsx:104`, or nothing during free roam). Enforce this strict priority order:
1. **Active Modal / Sheet Open** (`SettingsModal`, `LoadGameModal`, `PlayerProfileModal`, `IncidentModal`, `ConversationModal`) → **Close Modal**.
2. **Focused on 3D Surface / Table** (`isFocused === true`) → **`exitFocus()` back to the room**.
3. **Pointer Lock Active** (`document.pointerLockElement`) → **Release cursor**.
4. **Free Roam with Free Cursor** → **Open Pause / Quick Settings overlay** (`Resume`, `Settings`, `Controls Card`, `Save / Load`, `Quit to Title`).
5. **Never** bind `Esc` to permanently destroy the Visual Guide/Tutorial (`Skip Tutorial` must be an explicit clickable button).

### C. Persistent, Discoverable Controls Strip (`src/club3d/ClubSpacesCanvas.tsx:545–597`)
- **Current Flaw:** `ControlsHint` lists 6 keys (`WASD`, `Shift`, `Click`, `Wheel`, `E`, `Esc`), fades out forever after `60,000 ms`, never states that `H` restores it, and omits `Right-Drag Look`, `Tab Menu`, `1–9 Quick Jump`, and `Space Skip`.
- **Required Fix:**
  - Expand full strip to include: `WASD Walk` · `Shift Run` · `Click / Right-Drag Look` · `Wheel Zoom` · `E Use / Sit` · `Tab Menu` · `Space Skip` · `H Hide`.
  - When auto-hidden (or toggled via `H`), keep a subtle bottom-left **`[H] Controls`** micro-pill visible unless explicitly disabled in Settings.

---

## 3. Settings Overhaul (`src/ui/screens/SettingsModal.tsx`)

`SettingsModal.tsx` currently has 5 tabs (`Audio`, `Gameplay`, `Graphics`, `Accessibility`, `Save Data`) designed for a 2D game and **lacks all 3D controls and camera configuration**.

| Tab | Missing Option / Issue Today | Required Addition |
|---|---|---|
| **NEW: `Controls & Camera`** | Camera look speeds (`0.0035` yaw / `0.0025` pitch in `ClubScene.ts:2087–2088`) are hardcoded; no invert Y, look-mode option, or control reference. | 1. **Mouse Look Sensitivity** (`0.4× – 2.0×` slider)<br>2. **Invert Camera Y-Axis** toggle<br>3. **Free-Roam Camera Look Mode** (`Click to Lock + Right-Drag` vs `Right-Drag Only` — essential for trackpads)<br>4. **Follow Camera Distance** (`Close` / `Default` / `Wide`)<br>5. **Visual Controls Card** (Club Free Roam, Desk/Surfaces, Live Match shortcuts) |
| **`Gameplay`** | Room walk animations vs instant warp are hidden inside `Accessibility → Reduce Motion` (`ClubSpacesCanvas.tsx:283`). No cutscene toggle or guide reset. | 1. **Club Navigation**: `Walk between rooms` vs `Instant transition`<br>2. **Auto-Skip Repeat Cutscenes** (Bus arrival, Walkout/Handshakes, Unveiling intros)<br>3. **Controls Hint Bar**: `Auto-hide (60s)` / `Always shown` / `Minimal ([H] badge)`<br>4. **Replay Visual Guide** button (resets `tutorial.done = false` safely) |
| **`Graphics`** | Quality tooltip says changes wait until scene reload; FPS counter copy implies Match-only. | 1. **Shadows**: `Off` / `Standard` / `High`<br>2. **Show FPS Counter**: clarify `Club & 3D Match`<br>3. Live-apply safe render toggles (shadows, FPS badge) immediately without reload |
| **`Accessibility`** | Missing caption scaling for `TalkSceneManager` voiced scenes (Theo, Chairman, Press, NPCs). | Add **Dialogue Captions**: `Standard` / `Large (High Contrast)` for `talkScenes.ts` subtitles |

---

## 4. Sleek 3D Visual Guide / Onboarding (`src/ui/components/TutorialCoachMark.tsx`)

### Why Current Guide Needs Replacement
- **Teaches 0% of 3D controls** (never explains `WASD`, `Click/Right-Drag`, `E` to interact/sit/answer phone, `Tab`/`1–9`, or `Esc`).
- **Stale Step 3 copy & broken coordinates:** *"Drag a magnet onto another player"* at hardcoded `{ top: 180, left: 380 }` overlaps the 3D Tactics Table pawns/labels and drifts off-target across `1280×720` – `2560×1440`.
- **Cheap `"TH"` placeholder square** (`lines 159–177`) instead of Theo Vance's actual halftone portrait (`Portrait.tsx`).
- **Dim full-screen click-blocker + `Esc` traps:** Dimming backdrop blocks interaction with the room, and `Esc` silently disables the guide forever.

### Redesigned 8-Step Non-Blocking Guide (Synced to `CLAUDE-SEASON-TIMELINE-BRIEF.md`)
- **Presentation:** Compact floating **Coach Card** anchored cleanly in **bottom-left (`left: 24, bottom: 72`)** with **pointer-events disabled on the backdrop** so the player can immediately walk, look, drag 3D pawns, or press `E` while reading. Use Theo Vance's real halftone portrait, step dots (`1–8`), `Enter / Next`, and an explicit `Hide Guide` button (recoverable anytime in Settings).
- **8-Step Club-First Sequence:**
  1. **Boardroom & Unveiling Press (Day 0):** Sign your contract with the Chairman, then step into the Press Room for your unveiling (`Space` skips any cutscene).
  2. **Moving Around Your Club:** Walk with `WASD` (`Shift` run), look with `Right-Drag` or `Click`, press `E` at glowing hotspots/doors/chairs (`F`/`WASD` to stand), or press `Tab` / `1–9` to jump rooms.
  3. **Office Desk, Phone & Club Agenda:** Watch the top-left **Club Agenda** pill and your Desk Phone light (`Amber` = Player/Staff wants a word; `Red` = Chairman summons you to the Boardroom).
  4. **3D Tactics Table:** Drag physical 3D pawns to swap starters or bench players, click a pawn for tactical roles, or toggle `3D / 2D` for Set Pieces & Match Plan.
  5. **Training Ground:** Review weekly drills on the clipboard or toggle Let Theo Plan; keep an eye on Sam Oduya's overload warnings.
  6. **Pre-Match Dressing Room:** Check opponent prep notes and deliver your pre-match team talk before walking out to the tunnel.
  7. **Matchday Touchline:** Adjust match speed (`1x / 2x / Key`), issue touchline shouts, make live subs, and handle injury knock calls.
  8. **Week Summary & Governance:** Track results, finances, monthly POTM/MOTM races, and Board/FA disciplinary rulings.

---

## 5. Zero-Skew & Zero-Clipping Layout Fixes (Training Ground, Tactics Board & Surfaces)

### A. Training Ground Dock — Confirmed Overflow & Badge Collision Bugs
1. **Horizontal Clipping at `1280×720` (`TrainingScreen.tsx:347` + `SurfacePanel.tsx:144`):**
   - `SurfacePanel` bounds Training dock to `min(calc(100vw - 24px), 1260px)` (`1256px` at 720p) with `overflow: hidden`.
   - `TrainingScreen.tsx` locks `gridTemplateColumns: 'minmax(680px, 1fr) 580px'` (`1260px` minimum **before** padding/gap!). At `1280×720`, the right-hand Players / 1-on-1 / Progress column is **clipped off-screen**.
   - **Fix:** Replace fixed columns with fluid responsive grid: `gridTemplateColumns: 'minmax(0, 1.35fr) minmax(320px, 0.85fr)'`, ensuring `minWidth: 0` on both columns.
2. **Vertical Crush at `720p` (`SurfacePanel.tsx:145` + `TrainingScreen.tsx:350–352`):**
   - `height: min(58vh, 520px)` equals `417px` at `720px` height while both wrapper and inner screen enforce `overflow: hidden`. The 6-day magnet row, Theo banner, load meter, and Session Library (`maxHeight: 74px`) squeeze and clip.
   - **Fix:** Enable clean internal vertical scroll (`overflowY: 'auto'`, `minHeight: 0`) on the left schedule column and introduce compact magnet padding below `500px` dock height so nothing ever vanishes.
3. **Top Badge Overlap (`SurfacePanel.tsx:120–122`):**
   - `Live Session · Pitch 1 Rondo` is hardcoded at `top: 20, left: 375`, colliding with `TopBar`'s club score bug whenever a club has a longer name or `+12.5%` Larger Text is enabled.
   - **Fix:** Anchor the live pitch badge cleanly at **`top: 16, right: 108`** (beside the top-right Load/Settings buttons) or **`top: 16, left: '50%', transform: 'translateX(-50%)'`** so it never touches the top-left bug.
4. **Pitch Focus Toggle:** Add an **`Expand Pitch / Expand Clipboard`** button on the Training dock header so the player can either watch the full 3D rondo session unobstructed or manage heavy schedules comfortably.

### B. Tactics Board (`TacticsScreen.tsx` + `TacticsTable3D.ts` + `ClubSpacesCanvas.tsx`)
1. **Abrupt Silent 3D → 2D Kick-Out (`TacticsScreen.tsx:281–287`):**
   - Selecting **Set Pieces** or **Match Plan / Opponent Orders** silently fires `onToggleMode3D(false)`, snapping the camera overhead and hiding all 3D pawns without explanation.
   - **Fix:** Display an explicit state pill (`Overhead Tactical View · Return to 3D Table`) when those sub-tabs switch camera mode, and keep `onToggleMode3D` sticky/reversible cleanly.
2. **Injured / Suspended Corner Parity Gap (`TacticsTable3D.ts:222–224`):**
   - `TacticsTable3D` spawns only `18` pawns (`11` starters + `7` bench), leaving `TREAT_X` (injured/suspended players) drawn flat on the 2D texture while everything else is 3D.
   - **Fix:** Spawn distinct **low-profile medical/red-cross tokens** (up to 4) or interactive HTML bench-style medical cards in the lower-right corner so injured/suspended players never look like missing assets.
3. **Overlapping Floating Pawn Tags & Missing Tactical Telemetry (`ClubSpacesCanvas.tsx:338–409`):**
   - At `1280×720` in compact formations (`4-2-3-1`, `4-3-1-2`) and along the 7-man bench (`BENCH_DX = 86`), projected DOM `pawnLabels` overlap each other, and starters omit condition % and card warnings shown in 2D.
   - **Fix:** Add a lightweight **2-pass screen-space bounding-box de-overlap** step on `pawnLabels` and include a **2 px micro condition bar + yellow/suspension dot** on each starter chip.
4. **Full Surface Margin Audit:** Visually verify every `SCREEN_SURFACES` screen (`hub`, `inbox`, `club`, `transfers`, `league`, `fixtures`, `weekSummary`, `tactics`, `squad`, `preMatch`, `fullTime`, `training`) at **`1280×720`, `1920×1080`, and `2560×1440` with `+12.5% Larger Text` ON**, ensuring zero overlap with Top-Left Score Bug or Bottom-Right `Continue`.

---

## 6. Complete Town & House Removal Checklist (Stadium / Club-Only)

`home` and `town` room defs are already absent from `src/club3d/rooms.ts`, and `ClubScene.ts:482` already safely redirects legacy `home`/`town` saves to `exterior`. Complete the purge cleanly:

1. **Remove Unused Assets (`public/assets/models/town/` — Claude owns):**
   - Delete `public/assets/models/town/home.glb`, `public/assets/models/town/town.glb`, and `public/assets/models/town/manager_car.glb`, then rebuild `public/asset-manifest.json`.
2. **Clean Dead Code & Copy References:**
   - `src/club3d/groundsModel.ts` (lines 231, 964): Strip dead `live_manager_car` interactive bindings (decorative parked staff cars in the stadium lot may stay purely visual).
   - `src/club3d/roomCollision.ts` (line 20): Remove unused `door_home_|hd_|door_town_|live_town_|tboom_|tban_|live_player_car|live_ai_car_|home_doormat|living_rug|hall_runner` matchers.
   - `src/core/types.ts` (line 820): Change `"3D club/town/home location"` doc comment → `"3D club location"`.
   - `src/ui/screens/CreditsModal.tsx` (line 280): Change `"for the club, house and town"` → `"for the club and stadium"`.
3. **Keep Intentionally:**
   - Legacy save fallback in `ClubScene.ts:482` (prevents crashing older saves).
   - Fictional football club/fixture copy (`Veldmoor Town`, `Port Calloway`, `Out-of-Town Scores`).

---

## 7. Prioritized Implementation Checklist

| Priority | Item | Primary Files |
|---|---|---|
| **P0** | Fix Training Ground dock horizontal/vertical clipping at `1280×720` & top-badge score-bug overlap | `src/ui/screens/TrainingScreen.tsx`, `src/club3d/SurfacePanel.tsx` |
| **P0** | Fix Tactics 3D pawn chip overlap, add Injured/Suspended tokens & explicit 3D↔2D view state | `src/club3d/ClubSpacesCanvas.tsx`, `src/club3d/surfaces/TacticsTable3D.ts`, `src/ui/screens/TacticsScreen.tsx` |
| **P0** | Verify Dressing Room board legibility & front orientation in free roam | `src/club3d/dressingModel.ts`, `tools/blender/build_dressing.py` |
| **P1** | Fix Sit/Stand dual `E`/`WASD` controls, clean `Esc` stack, and persistent `[H] Controls` + `Tab` menu cue | `src/club3d/ClubScene.ts`, `src/club3d/ClubSpacesCanvas.tsx`, `src/ui/components/TopBar.tsx`, `src/club3d/SurfacePanel.tsx` |
| **P1** | Add `Controls & Camera` tab + `Gameplay` club-nav/cutscene/guide settings | `src/ui/screens/SettingsModal.tsx`, `src/state/store.ts`, `src/club3d/ClubScene.ts` |
| **P1** | Rebuild non-blocking 8-step 3D Visual Guide with Theo portrait & `CLAUDE-SEASON-TIMELINE-BRIEF.md` flow | `src/ui/components/TutorialCoachMark.tsx` |
| **P2** | Seamless 3D Title → Glass New Game → 3D Boardroom → Press Unveiling + Trophy Celebration continuity | `src/ui/screens/NewGameScreen.tsx`, `BoardMeetingScreen.tsx`, `SeasonEndScreen.tsx` |
| **P2** | Delete unused `town/` GLBs, rebuild `asset-manifest.json`, and clean dead town/home code comments/regex | `public/assets/models/town/`, `src/club3d/roomCollision.ts`, `groundsModel.ts`, `types.ts`, `CreditsModal.tsx` |
