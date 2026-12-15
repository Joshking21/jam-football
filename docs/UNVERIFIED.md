# Unverified Items Checklist (Feature Freeze — 15 Dec 2026)

Every currently unverified visual, interactive, audio, and core-loop item across the project in one place so we can check them off systematically before the 18 December 2026 jam deadline.

---

## 1. Manager's House, Port Calloway Town & Driving (`ENABLE_TOWN_DRIVING` in `src/config/constants.ts`)

- [ ] **Title → New Game → Home → Stadium → Save → Reload → Load full interactive flow:** Start a fresh save from the Title Screen, complete Board Meeting, confirm waking up at `home`, drive `KRI 4210` to The Lanternworks, save to `slot-1`, reload the browser, load `slot-1`, and confirm `lastLocation` restores exact `(room, x, z, yaw)`.
- [ ] **Master switch OFF check (`ENABLE_TOWN_DRIVING = false`):** Flip `ENABLE_TOWN_DRIVING = false` in `src/config/constants.ts`, boot the game from Title Screen, and confirm:
  - Starts directly in the Club Back Compound (`exterior`) as before.
  - Zero network fetches for `home.glb`, `town.glb`, or `manager_car.glb`.
  - `TAB · FAST TRAVEL` button/menu and the Stadium `MANAGER` bay `Drive to Port Calloway & Home` prompt are completely hidden.
  - Loading an older save whose `lastLocation` was `home` or `town` lands safely in the Club (`exterior`).
- [ ] **Live driving feel & full loop:** Drive all 4 legs of Port Calloway with real keyboard input (`W/S`, `A/D`, `Space` handbrake, `C` hood/chase camera toggle) — verify kerb/building collision containment, ambient AI car yielding, and hood camera framing.
- [ ] **Stadium → Town drive-out:** Press `[E]` at the Stadium `MANAGER` bay (`manager_car_drive`) and confirm smooth transition into `town` seated inside `KRI 4210` facing west out of the Gatehouse.
- [ ] **Matchday beat in Home & Town:** Verify `live_town_banner_*` visibility on matchday, floodlight glow outside `home` bay window, and confirm Matchday still runs the Team Bus arrival instead of waking at Home.
- [ ] **Live Web Audio playback:** Confirm procedural car engine hum, horn (`H`), and `home`/`town` room ambience play cleanly with audible output and zero distortion or runaway oscillators when exiting the car or changing rooms.

---

## 2. Club 3D & Pre-Existing Handoff Checks (from `AGENTS.md`)

- [ ] **Chair pull / sit / rise visual audit:** Inspect existing frame sequences `tools/.cache/visual/office-0.jpg`..`office-8.jpg`, `boardroom-0.jpg`..`boardroom-8.jpg`, `press-0.jpg`..`press-8.jpg` for hand contact, foot placement, cushion height, chair drift, desk clearance on exit, both approach sides, normal follow camera, and the fixed dugout seat.
- [ ] **Locomotion / braking / pivot visual audit:** Inspect existing frame sequences `tools/.cache/visual/stride0.jpg`..`stride8.jpg` for walking, running, reversal, and braking feel/foot sliding.
- [ ] **Dressing Room boards interactive `[E]` open:** Front rendering of both `screen_squad_board` and `screen_brief_board` is verified (`tools/.cache/visual/town/09_e2e_dressing_boards.jpg`); verify pressing `[E]` on both boards opens Squad/Tactics cleanly during live free roam.
- [ ] **Fresh cold-visit GLB loader retry (`src/render3d/modelLoader.ts`):** Verify on a cold browser cache that the delayed `TypeError` retry prevents failed GLB downloads / placeholder room fallbacks across full-game load.

---

## 3. Core Game Loop End-to-End Playthrough & Remaining 3D/Playtest Checks

- [x] **3D Match rendering & clock progression (FIXED & VERIFIED):** Confirmed pitch, players, stadium, crowd, and live match clock render brightly and advance smoothly in Broadcast & Tactical cameras (`tools/.cache/visual/match/01_match_live_broadcast.jpg`, `02_match_live_tactical.jpg`) with zero `"Multiple instances of Three.js"` warnings.
- [x] **Front Plaza Club Shop sign fit (FIXED & VERIFIED):** Confirmed `"CLUB SHOP · OFFICIAL MERCHANDISE"` fits with clean margins (`tools/.cache/visual/match/03_exterior_shop_sign_fixed.jpg`).
- [ ] **Full interactive browser playthrough (after `duet/playtest-fixes` merges into `main`):** Play a fresh save in a live browser from Title Screen → New Game → Board Meeting → Preseason → multiple live 3D matches (Half-Time, substitutions, shouts, Full-Time) → Week Summary → Transfer Window → Press Conferences / Player Conversations → Season End broadcast & Share Card.
- [ ] **Built-game (`npm run preview`) cold-load & room-switch timing on a second/ordinary laptop:** Verify first load time and room-switch responsiveness on the production `dist/` bundle (especially `grounds.glb` + `corridor.glb` cold decode).
- [ ] **Office desk focus framing & corridor `BOARDROOM` sign clearance:** Check whether Claude Duet's `duet/playtest-fixes` (`e3da504`) clears the corridor `BOARDROOM` sign and inspect office desk prop framing (`desk_hub` focus view) visually on 1280×593.
- [ ] **Non-3D Credits & Title Dev link (Claude Duet scope):** Audit `CreditsModal.tsx` claims (ElevenLabs / fal / Playfair Display / CC-BY car titles) and hide the `"Dev asset gallery"` link in production builds.
