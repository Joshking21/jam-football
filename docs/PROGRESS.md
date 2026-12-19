# Progress log

Newest entries at the bottom. Format: SPEC §23.0 (`docs/spec/23-milestones.md`).
Only the latest entries are kept here; older ones are in `docs/PROGRESS-archive.md` (open it only if you need an old detail).

## 2026-11-22 · M5.4 Player conversations, promises and office dialogue
- Changed: src/content/conversations.json, src/core/types.ts, src/core/player/conversations.ts, src/core/game/advance.ts, src/state/store.ts, src/ui/screens/ConversationModal.tsx, src/ui/screens/InboxScreen.tsx, src/ui/screens/HubScreen.tsx, src/ui/screens/WeekSummaryScreen.tsx, src/App.tsx, tests/core/player/conversations.test.ts
- Ran:
  - `npm run check`:
    - `prettier --check .` PASS
    - `tsc --noEmit` PASS
    - `vitest run`: 30 test files passed (193 tests passed in 32.99s) PASS
    - `vite build`: main chunk 1,262 kB / three.js chunk 490 kB, built in 21.32s PASS
- Notes:
  - Implemented SPEC §12.9, §14.11.3, §16.4 Player Conversations, Promises & Office Dialogue:
    - Authored `src/content/conversations.json` covering all 4 conversation types (`playing_time`, `contract`, `unhappy`, `praise`), each with >= 3 opening lines and 3 replies per opening (36 reply options total). Applied SPEC 1.7 content rules: every manager line and player line has a unique `id` and token-free `voText`. Coach reply lines that name a player utilize `nameSlot: "start"` or `"end"` with exactly one `{player}` token at the boundary. At least 1 of 3 alternatives per opening names a player.
    - Implemented pure module `src/core/player/conversations.ts`:
      - `checkConversationTriggers`: evaluated at WeekSummary (at most 1 conversation per week) covering playing time (<50% starts in completed fixtures while fit -> 60% chance), unhappy morale (<30 -> 40% chance), contract (yearsLeft === 1 and Ambitious or growth >= 3 -> 30% chance), and praise (last-3 avg rating >= 7.5 -> 20% chance). Deterministic token replacement and priority sorting.
      - `applyConversationReply`: resolves chosen manager replies, applying morale deltas clamped to [0, 100], transfer listing flags, contract extensions (+20% wage, yearsLeft = 3), and promise creation (`{ kind: 'Starter', matchesRemaining: 4, startsCount: 0, targetStarts: 2 }`).
      - `evaluatePromisesAfterMatch`: tracks starter status over a 4-match window in `applyMatchResults`. Fulfilling the promise awards +10 morale and sends thank-you dispatch; breaking the promise penalizes morale by -15, sets `transferListed = true`, and logs an urgent memo.
    - Built atmospheric `src/ui/screens/ConversationModal.tsx` office dialogue component featuring desk view, player dossier tab, portrait, dialogue bubbles, tone pills, predicted effects, and resolution feedback.
    - Wired global store, `advance.ts` week processing, and UI entry points in `InboxScreen` (Respond / Speak with Player button on memos), `HubScreen` (Knock at the Office Door banner), and `WeekSummaryScreen` (Player at the Door banner).
    - Added 13 unit tests in `tests/core/player/conversations.test.ts` covering content integrity, SPEC 1.7 voText/nameSlot rules, trigger conditions, reply resolution, and promise lifecycle.

## 2026-11-22 · M5.5 Board confidence, fans mood, and club finances
- Changed: src/config/balance.ts, src/core/types.ts, src/core/game/advance.ts, src/ui/screens/ClubScreen.tsx, tests/core/game/financesAndBoard.test.ts
- Ran:
  - `npm run check`:
    - `prettier --check .` PASS
    - `tsc --noEmit` PASS
    - `vitest run`: 31 test files passed (207 tests passed in 29.32s) PASS
    - `vite build`: main chunk 1,264 kB / three.js chunk 490 kB, built in 13.22s PASS
- Notes:
  - Implemented SPEC §12.7 Board Confidence, §12.10 Finances, and §12.14 Fan Mood:
    - Added comprehensive constants to `BALANCE` in `src/config/balance.ts`: `finances` (weekly TV income €300k, weekly sponsor income by reputation €100k-€400k, ticket price by reputation €26-€45, operating cost per reputation €50k, season-end prize money €20M down to €2M), `board` (match deltas based on opponent reputation and 3+ goal margin, position vs expectation checks from matchday 4, weekly wage and negative balance penalties, warning threshold < 25, praise threshold >= 80, sacking threshold < 12 from MD6), and `fans` (match deltas for home/away win/draw/loss, margin bonus, derby 2x multiplier, weekly drift to 60).
    - Updated `src/core/game/advance.ts`:
      - Calculated attendance using SPEC §12.10 capacity clamp and gate receipts using reputation-based ticket pricing.
      - Updated matchday board confidence adjustment for both home and away clubs factoring in opponent relative reputation and blowout margins.
      - Applied position vs expectation adjustments (+1 / -1 / -3) starting from matchday 4 across all clubs.
      - Integrated weekly financial ledger updates in `runWeeklyProcessing`: TV rights, sponsorship revenue, payroll deductions, and operating expenses.
      - Added board alerts: single warning inbox memo when confidence drops below 25 (`boardWarningSent`), single commendation inbox memo when confidence hits 80+ (`boardPraiseSent`), and sacking trigger (`next.phase = 'Sacked'`) when confidence drops below 12 from matchday 6 onwards.
      - Applied weekly fan mood drift (+/- 1 towards 60).
      - Added prize money disbursement at season end in `computeSeasonEnd`.
    - Updated `src/ui/screens/ClubScreen.tsx` to read exact sponsor and operating cost values from `BALANCE`.
    - Added 14 unit tests in `tests/core/game/financesAndBoard.test.ts` covering player value and wage calculations, weekly ledger and prize money, board confidence deltas and sacking rules, warning/commendation inbox dispatches, fan mood match deltas and derby doubling.

## 2026-11-23 · M4 Design Review Blockers & Second Pass Captures
- Changed: src/config/balance.ts, src/render3d/lights.ts, src/render3d/stadium.ts, src/render3d/players.ts, src/render3d/MatchScene.ts, src/ui/screens/Match/clock.ts, src/ui/screens/Match/ScoreboardBug.tsx, src/ui/screens/Match/playback.ts, src/ui/screens/MatchScreen.tsx, src/ui/screens/PreMatchScreen.tsx, src/ui/components/TelestratorPitch.tsx, scripts/capture-screens.ts, tests/ui/match/clock.test.ts, docs/screens/M4/*
- Ran:
  - `npm run check`:
    - `prettier --check .` PASS
    - `tsc --noEmit` PASS
    - `vitest run`: 33 test files passed (221 tests passed in 21.08s) PASS
    - `vite build`: main chunk 1,321.55 kB (gzip 291.33 kB <= 350 kB budget) / three.js chunk 489.80 kB, built in 10.82s PASS
- Notes:
  - Addressed all blockers and major items from Claude's M4 design review (`docs/design/REVIEW-M4.md`):
    - **B1 (Pitch and players black):**
      - Resolved geometry occlusion in `src/render3d/stadium.ts`: removed the near-stand roof (`hasRoof = false`), eliminating the 118m wide canopy that blocked the broadcast camera gantry sightline (`x = 0, y = 22, z = -62`) to the pitch plane.
      - Tuned physical lighting in `src/config/balance.ts` and `src/render3d/lights.ts`: set `decay = 2` and tuned `candela = 10000` cd per floodlight bank (yielding mean pitch brightness ~120-130/255 across match captures, matching target grass `#3E6B2F`). Confirmed afternoon directional lighting (`brightness: 143.7/255`).
      - Implemented automated pitch luminance guard in `scripts/capture-screens.ts` failing captures if pitch area luminance is below 35/255 (allowing dimmed overlay for modal dialogs).
    - **B2 (Match clock negative values):**
      - Created pure `src/ui/screens/Match/clock.ts` with `formatMatchClock(t, half)`, strictly deriving time from sim seconds (`t >= 0`), clamping at 0, and rendering stoppage time as `45+X` / `90+X`.
      - Added 8 unit tests in `tests/ui/match/clock.test.ts` covering negative clamp, 0, 59, 60, 2700, and stoppage time. Integrated into `ScoreboardBug.tsx`.
    - **B3 (Capture pipeline overhaul):**
      - Built reusable `scripts/capture-screens.ts <milestone> [filter]` using SwiftShader WebGL flags (`--use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`), virtual time budget, and per-run isolated user data directories.
      - Overwrites existing screenshots on every run.
      - Added query param state routing (`?screen=match&state=...`) in `src/ui/screens/MatchScreen.tsx` for all required match moments: `kickoff`, `goal`, `replay`, `halftime`, `fulltime`, `subs`, `drawers`, `tactical`, `freecam`, `afternoon`, `rain`, `timelapse`.
      - Recaptured all 16 core game screens and all 12 match states at 1280x720 and 1920x1080 (75 total screenshots in `docs/screens/M4/`), with every match frame passing the luminance guard.
    - **M1 (Player name tags):**
      - Overhauled `src/render3d/players.ts` name tags: tags are hidden in normal play, appearing only on the active ball carrier or the commentary player (or all players in tactical view / when `Alt` is held). Formatted in Barlow Condensed 600, >= 12px, on kit-colored chips.
    - **M2 (Pre-Match cleanup):**
      - Fixed Matchday 1 display before incrementing in `src/ui/screens/PreMatchScreen.tsx`.
      - Updated `src/ui/components/TelestratorPitch.tsx` with named duels (player vs player with edge indicator per §13.17.7), opposition markers with kit numbers/surnames, and separated label layout.
    - **M4 (Time-lapse radar tracking):**
      - Added gap interpolation in `src/ui/screens/Match/playback.ts` so the radar tracker smoothly follows play during highlight gaps.

REVIEW REQUESTED: M4 (second pass)

## 2026-11-23 · M4 Design Review Third Pass (S1–S10) and Full-Time Redesign
- Changed: docs/screens/M4/*, scripts/capture-screens.ts, src/config/balance.ts, src/core/match/kits.ts, src/core/match/ratings.ts, src/core/math.ts, src/render3d/choreographer.ts, src/render3d/lights.ts, src/render3d/pitch.ts, src/render3d/players.ts, src/render3d/stadium.ts, src/ui/components/TelestratorPitch.tsx, src/ui/screens/DevGalleryScreen.tsx, src/ui/screens/Match/AssistantDrawer.tsx, src/ui/screens/Match/FullTimeModal.tsx, src/ui/screens/Match/GoalBanner.tsx, src/ui/screens/Match/HalfTimeModal.tsx, src/ui/screens/Match/playback.ts, src/ui/screens/MatchScreen.tsx, src/ui/screens/PreMatchScreen.tsx, src/ui/screens/TacticsScreen.tsx, tests/core/match/kits.test.ts
- Ran:
  - `npm run check`:
    - `prettier --check .` PASS
    - `tsc --noEmit` PASS
    - `vitest run`: 35 test files passed (227 tests passed in 22.64s) PASS
    - `vite build`: main chunk 1,301.31 kB (gzip 281.65 kB <= 350 kB budget) / three.js chunk 489.80 kB, built in 12.11s PASS
- Notes:
  - Addressed all items from Claude's second-pass M4 design review (`docs/design/REVIEW-M4.md`):
    - **S1 (Kit Clash & Colours):** Implemented pure kit contrast resolver `resolveMatchKits` in `src/core/match/kits.ts` with CIELAB Delta E >= 25 check in `src/core/math.ts`. Applied outfield shirt sleeves, collar, side trim, sock cuff trim, and tagged shirt canvas texture with `THREE.SRGBColorSpace` for accurate color rendering. Added 4 unit tests in `tests/core/match/kits.test.ts`.
    - **S2 (Kickoff Formation & Player Positions):** Anchored all outfield players strictly inside their own halves (x <= 51.0 in own frame) in `src/render3d/choreographer.ts`, with kickoff taker at (52.0, 34.0) facing opponent.
    - **S3 (Real Seeded Matches for Capture States):** In `src/ui/screens/MatchScreen.tsx`, synchronously simulate match and preload events when `captureState` query param is present. Goal banner persists on goal frame; replay frame shows real goal replay sequence; halftime and fulltime frames render seeded match moments.
    - **S4 & S10 (SPEC Labels & Telestrator Clearance):** Removed all user-facing SPEC labels from modals and screen components. Moved "THROUGH THE MIDDLE" telestrator annotation in `src/ui/components/TelestratorPitch.tsx` to (138, 170), clearing player #5. Replaced assistant drawer header with Theo Vance portrait and title.
    - **S5, S6, S7 (Lighting, Stand Geometry & Grass Albedo):** Softened spotlight penumbra (0.85) and widened cone angle (pi / 3.0), reduced rain opacity to 0.15, added back wall geometry in `src/render3d/stadium.ts` to occlude sky gap under canopy, and set `pitchTexture.colorSpace = THREE.SRGBColorSpace` to restore rich turf hue.
    - **S8 (Full-Time & Half-Time Broadcast Panels):** Rebuilt `FullTimeModal.tsx` and `HalfTimeModal.tsx` to match approved `docs/design/fulltime/` design reference: split-pane broadcast layout, club badges, 128px tabular scoreline, MOTM print card with halftone portrait and rating stamp, 8 split stat comparison bars, player rating grid ("Your XI, rated"), 2D SVG shot map with xG dot scaling, cumulative xG worm chart, and turning point narrative.
    - **S9 (Tactical Camera Name Tags):** Enlarged name tag sprite scale in `src/render3d/players.ts` (>= 12px tall on broadcast and tactical cameras).
    - **N3 (Ratings Calibration):** Softened extreme player match ratings in `src/core/match/ratings.ts` with compression above 9.0 (`9.0 + (r - 9.0) * 0.35`).
    - Recaptured all 13 match states plus `preMatch` at 1280x720 and 1920x1080 via `scripts/capture-screens.ts`, with all frames passing luminance and geometry guards.

REVIEW REQUESTED: M4 (third pass)

## 2026-11-23 · M5.6 Complete transfer windows, scouting, and recruitment suite
- Changed: src/core/types.ts, src/core/game/newGame.ts, src/core/transfers/scouting.ts, src/state/store.ts, src/ui/screens/TransfersScreen.tsx, tests/core/transfers/transfers.test.ts
- Ran:
  - `npm run check`:
    - `prettier --check .` PASS
    - `tsc --noEmit` PASS
    - `vitest run`: 35 test files passed (229 tests passed in 19.85s) PASS
    - `vite build`: main chunk 1,335.81 kB (gzip 290.10 kB <= 350 kB budget) / three.js chunk 489.80 kB, built in 9.61s PASS
- Notes:
  - Implemented SPEC §11.10 Transfers & Scouting, §12.12 Knowledge & Scouting, and §12.13 Transfer Windows according to approved design reference (`docs/design/scouting/`):
    - **Card Index Drawer (Wooden Box):** Left drawer (`.drawer`) with stacked tactile player cards (`.card`), tabbed by position and club code (`.tab`), name, club, age, OVR band (`.o`), and animated knowledge progress gauge (`.kn`). Filterable by Shortlist, Search (real-time name filter), By Position (ALL/GK/DEF/MID/ATT), Free Agents, and Window Offers. Selected card pulls out with blue outline (`#1F4FBF`) and slight translation.
    - **Scout's Report Sheet (Paper Dossier):** Middle paper document (`.pg.paper`) with authentic letterhead ("Scout's report", file number, user club), procedurally-generated SVG halftone portrait (`<HalftonePortrait />`), complete bio data (age, nationality, foot, height, personality, club, season stats, contract duration), position chips with familiarity, trait chips (unlocked at >= 50% knowledge), large OVR band, and potential stars.
    - **Attributes Grid with Hatched Bands:** Two-column attribute display (Technical and Mental/Physical) showing solid base fill plus hatched unknown range for unscouted players, and exact values when fully scouted.
    - **Tactical Verdict & Scout's Notes:** 3-column verdict box evaluating "Would he start?" (against user's starter in that slot), "Asking price (estimate)" (with club valuation context), and "Would he come?" (evaluating reputation, ambition, and loyalty per §12.13.3). Generates characterful scout quotes based on positional playstyle and attributes.
    - **Starter Comparison:** 6 comparative attribute bars (`.cmp`) measuring the target player against the user's starter in that primary slot in blue (`#1F4FBF`) and navy (`#0B1F3A`).
    - **Interactive Modals & Negotiation Flow:**
      - Make an Offer Modal: Stepper fee input (-/+ 5% steps), asking price guide indicator, and budget headroom validation.
      - Contract Negotiation Modal: Weekly wage stepper, contract duration (1-4 years), and promised squad role (Star, Starter, Rotation, Backup). Validates against wage budget headroom and 26-man squad limit.
      - Offers View: Integrated review and resolution for outgoing bids and incoming AI proposals (Accept, Counter, Reject).
    - **Right Rail & Board Requests:** Live window status panel (Closed / Day 1-2 / Deadline Day), advance day action, board wage budget request button (+10% wage budget per §12.13.6), budget meters, active scout assignments with free slot dispatch, and Theo Vance's contextual advice.
    - Added unit tests in `tests/core/transfers/transfers.test.ts` verifying knowledge percentage calculation, new game shortlist initialization, and board wage budget request behavior.

## 2026-11-23 · M5.7 Club depth: staff, match prep, rest days, dressing room, and injury risk
- Changed: src/config/balance.ts, src/core/club/clubDepth.ts, src/core/game/advance.ts, src/core/game/newGame.ts, src/core/match/engine.ts, src/core/types.ts, src/state/store.ts, src/ui/screens/ClubScreen.tsx, src/ui/screens/SquadScreen.tsx, src/ui/screens/TrainingScreen.tsx, tests/core/club/clubDepth.test.ts, tests/core/game/financesAndBoard.test.ts
- Ran:
  - `npm run check`:
    - `prettier --check .` PASS
    - `tsc --noEmit` PASS
    - `vitest run`: 36 test files passed (245 tests passed in 51.67s) PASS
    - `vite build`: main chunk 1,368.11 kB (gzip 298.82 kB <= 350 kB budget) / three.js chunk 489.80 kB, built in 23.66s PASS
- Notes:
  - Implemented Milestone M5 Task 7 (SPEC §12.17 Club Depth):
    - **Staff System (§12.17.1):** 4 technical staff members per club (assistant Theo Vance fixed at 3★, first-team coach, head of scouting, club physio). Starting stars scaled with reputation. Staff wages computed as `1,500 * stars^2` and deducted weekly in finances. Staff replacement flow active during transfer window rounds with candidate generation (3 options per role) and 4 weeks' severance pay to departing staff member.
    - **Match Preparation (§12.17.2):** `SetPieces`, `Press`, `Wingers`, `Shape` options in training schedule. Applies opposition-tailored tactical modifiers during match engine resolution (SetPieces duel modifier -0.12, Press passing bonus +0.15 against High/Mid press, Wingers containment -0.12, Shape formation familiarity +8). Active prep halves team focus bonus and reduces weekly development by 15%.
    - **Rest Days Regime (§12.17.3):** Per-player weekly rest toggle granting +8 condition and -6 fatigue with development paused. Tracks consecutive rest weeks; fit players (condition >= 90) rested 3 consecutive weeks receive morale -5 penalty ("Wants to train") and an inbox memo.
    - **Individual Training (§12.17.4):** Single focus selectable as Attribute (+focus growth), Role (40% development redirected to role key attributes), or Position retraining (familiarity gain per week scaled by coach stars, capped at 95, triggering inbox memo on reaching 85).
    - **Dressing Room Atmosphere & Hierarchy (§12.17.5):** Evaluates top 3 squad leaders by `leaderScore = (Leader ? 30 : 0) + (captain ? 20 : 0) + (Professional ? 8 : 0) + age * 0.8 + min(apps, 40) * 0.5`. Weekly cohesion (0-100, starting at 55 for user) clamped to `[-6, +6]` change, driven by leader morale drift `(mean - 55) / 10`, match results (win +1, loss -1), broken promises (-5), and new signings (-2). Weekly morale spread pulls non-leaders 10% toward leaders' mean morale. In-match execution modifier `(cohesion - 50) / 1000` scales tactical performance across all phases.
    - **Injury Risk Assessment (§12.17.6):** Display-only Low / Medium / High hazard calculation derived from condition deficit, fatigue load, and physio stars, displaying specific risk factors (Age 30+ load recovery, high fatigue, match conditioning deficit). Rendered as chips in Squad and Training screens.
    - **UI Screen Updates:**
      - `ClubScreen.tsx`: Added `DRESSING_ROOM` tab (cohesion meter, tactical execution modifier, 3 leaders cards, cohesion event history) and `STAFF` tab (4 staff cards with star ratings, wage breakdown, perks, and interactive replacement candidate modal). Included staff payroll in `FINANCES` tab ledger.
      - `TrainingScreen.tsx`: Integrated interactive Match Preparation selector with mechanic breakdown and cost warning, squad individual training table with rest day toggles, grouped focus select (Attribute, Role, Position with current familiarity), and injury risk chips.
      - `SquadScreen.tsx`: Added `LEADER` badge on top 3 squad leaders and dedicated `Risk` column with Low/Med/High chips and hover reasons.
    - Added comprehensive unit test suite in `tests/core/club/clubDepth.test.ts` (16 tests covering all pure logic, formulas, clamping, and edge cases).

## 2026-11-23 · M5.8 Detailed training system: planned week, session library, personal plans, ratings, and screen redesign
- Changed: src/config/balance.ts, src/content/conversations.json, src/core/game/advance.ts, src/core/people/training.ts, src/core/player/condition.ts, src/core/player/conversations.ts, src/core/player/development.ts, src/core/player/injuries.ts, src/core/types.ts, src/core/world/generateWorld.ts, src/state/store.ts, src/ui/screens/TrainingScreen.tsx, tests/core/training/trainingDetail.test.ts
- Ran:
  - `npm run check`:
    - `prettier --check .` PASS
    - `tsc --noEmit` PASS
    - `vitest run`: 37 test files passed (262 tests passed in 31.44s) PASS
    - `vite build`: main chunk 1,412.37 kB (gzip 309.77 kB <= 350 kB budget) / three.js chunk 489.80 kB, built in 20.95s PASS
- Notes:
  - Implemented Milestone M5 Task 8 (SPEC §12.18 Training in detail, approved by the user 22 Nov) according to the approved design reference (`docs/design/training/`):
    - **Session Library & Week Schedule (§12.18.1, §12.18.2):** Created `src/core/people/training.ts` with 17 session definitions spanning 7 categories (Attacking, Defending, Fitness, Tactical, SetPieces, Balanced, Recovery). Structured weekly grid: Day 1 fixed recovery (for >= 60' players; others do small-sided game), Days 2–5 morning and afternoon (8 free slots), Day 6 single match prep slot (Opponent prep, Shape work, Set pieces, Video, Light), Day 7 matchday block.
    - **Week Load & Sharpness Mechanics (§12.18.3):**
      - `weekLoad` = Day 1 recovery (-2) + sum of 8 free slots + Day 6 (default Balanced week = 12).
      - Condition recovery between matchdays adjusted by `+ K.train.loadCond * (12 - weekLoad)` (+0.6 per point). Training injury probability scaled by `weekLoad / 12`.
      - Development volume factor `0.6 + 0.05 * trainingSessions` (where `trainingSessions` are free slots not Rest or Recovery). Attribute candidates derived from session Grows union weighted by position OVR weights.
      - Sharpness window (Days 5–6): Computes category fractions over the 3 slots, applying proportional next-match category bonuses.
    - **Templates & Theo's Recommendation (§12.18.3, §12.18.4):**
      - 8 pre-built templates: Balanced week (default), Tactical, Physical, Attacking, Defensive, Opponent, Recovery, and Custom.
      - `generateTheosWeek`: Auto-detects fatigued starters (> 50 fatigue) to swap load-3 drills for Recovery, boosts Shape work on Day 5 when familiarity is below 70, counters opponent set-piece aerial threats (heading >= 75), and plans Day 6 opponent prep from opponent tactical style. Supports "Let Theo plan every week" auto-advance toggle.
    - **Personal Training Plans & Mentoring (§12.18.5):**
      - Workload control: Light (growth x0.8, injury x0.6, condition +3/wk), Normal, Heavy (growth x1.15, injury x1.6, condition -3/wk, rating +0.2).
      - Extra sessions toggle: Growth x1.15, fatigue +4/wk, injury x1.3, rating +0.2, with a 30% weekly skip chance for Relaxed and Temperamental personalities (morale -3 penalty, "Didn't fancy it").
      - Mentoring pairs (up to 3 pairs): Senior mentor (Leader or age >= 28 Professional) drifts mentee's (age <= 21) morale 20% toward mentor's and grants x1.08 development; mentor development x0.9; mentee morale -6 if mentor loses place for 3 matches.
    - **One-to-One Sessions (§12.18.6):**
      - Weekly 1-on-1 session scene on the training ground with 4 session types: Technique work (growth x1.25 on individual focus), Confidence talk (+6 morale if < 50, +2 otherwise, scaled by personality), Fitness work (+6 condition, -4 fatigue), Video of last match (+0.05 decision-weighted contests ctx).
      - Favourites penalty: Picking the same player 3 weeks running reduces dressing room leaders' morale by -2 and triggers an inbox memo.
    - **Weekly Training Ratings & Conversation Trigger (§12.18.7):**
      - Weekly 1.0–10.0 player training rating based on personality, morale, condition, workload, extra sessions, and normal distribution noise. Ratings >= 7.5 grant development x1.05 and morale +1; ratings <= 5.5 reduce development to x0.95.
      - Added new conversation trigger `training_well` ("Training well, not playing"): Fires at 50% chance when a player sustains >= 7.5 rating for 3 consecutive weeks while starting < 50% of matches. Added 3 openings x 3 replies in `src/content/conversations.json`.
    - **Progress Tracking & Physio Overload Monitoring (§12.18.8, §12.18.9):**
      - Tracks 4-week attribute snapshots with ▲ / ▼ progress indicators, season OVR line, 6-week rating sparklines, and contextual coach's notes from `src/content/training.json`.
      - Identifies overloaded players (fatigue > 60 without Light workload, or extra sessions with fatigue > 50) and sends physio inbox memo with ease-off guidance.
    - **Training Screen Redesign (`src/ui/screens/TrainingScreen.tsx`):**
      - Rebuilt to match `docs/design/training/`: Aluminum frame whiteboard on left with interactive magnets, category color bands, load pips, "THEO" recommendation chips, drawn red "sharp for Saturday" bracket, yellow Theo sticky note with pin and one-click Apply, and bottom session library tray.
      - Load strip under board: Week load meter (green-amber-red with marker at 12), matchday condition forecast, sharpness category breakdown, and squad average rating.
      - Clipboard on right: Players tab (player table with workload L/N/H segmented controls, extra checkboxes, sparklines, risk badges, and one-to-one recommendation callout), One-to-one tab (interactive session dialogue scene), and Progress tab (4-week attribute delta arrows, coach's notes, mentoring pair assignments).
    - Added unit test suite in `tests/core/training/trainingDetail.test.ts` (17 tests covering all calculations, formulas, templates, Theo generation, and conversation triggers).

## 2026-11-23 · M5.9 Set pieces in detail: routines, jobs, takers, whiteboard, and tactical resolution
- Changed: src/config/balance.ts, src/core/game/advance.ts, src/core/game/migrations.ts, src/core/match/aiManager.ts, src/core/match/engine.ts, src/core/match/fouls.ts, src/core/match/setPieces.ts, src/core/match/shots.ts, src/core/match/state.ts, src/core/types.ts, src/core/world/generateWorld.ts, src/render3d/choreographer.ts, src/ui/screens/MatchScreen.tsx, src/ui/screens/PreMatchScreen.tsx, src/ui/screens/TacticsScreen.tsx, tests/core/match/setPiecesDetail.test.ts
- Ran:
  - `npm run check`:
    - `prettier --check .` PASS
    - `tsc --noEmit` PASS
    - `vitest run`: 38 test files passed (272 tests passed in 24.89s) PASS
    - `vite build`: main chunk 1,464.30 kB (gzip 321.36 kB <= 350 kB budget) / three.js chunk 489.80 kB, built in 13.21s PASS
- Notes:
  - Implemented Milestone M5 Task 9 (SPEC §13.20 Set pieces in detail, approved by user 22 Nov):
    - **Corner jobs & auto assignment (§13.20.1):** 7 job types (`nearPost`, `farPost`, `penaltySpot`, `keeperScreen`, `edge`, `short`, `stayBack`) with capacity limits. Aerial header candidates strictly drawn from box jobs (`nearPost`, `farPost`, `penaltySpot`). Auto-job generator assigns best 2 aerial threats by S_air to target zone, next best to other post, best long shooter to edge, and slowest defenders to stayBack.
    - **Routines, predictability & sharpness (§13.20.2):** Up to 3 routines per side (`leftCorners`, `rightCorners`) with targets (`Near`, `Far`, `Spot`, `Short`, `Mixed`), swing selection, user naming, and Pick/Rotate execution. Predictability penalty adds +0.04 * (n - 1) to defending header duel (capped at +0.12). Routine sharpness delivery context `(familiarity - 70) / 300` (range ±0.1). Weekly familiarity updates in `advance.ts` (+15 split equally across routines in use for each practice session; unpractised routines decay by 5 down to 40).
    - **Takers and swing (§13.20.3):** Left corner, right corner, direct free kick, wide free kick, penalty taker order (1, 2, 3), and long throw. Natural swing derived from footedness; forcing swing against natural foot incurs -0.08 delivery context penalty (`forcedPenaltyDeliveryCtx`).
    - **Free kicks by area (§13.20.4):** Central options within 30m (`Shoot` with 85% DIRECT_FK, `CrossNear`, `CrossFar`, `Short`, `Dummy` with xG +0.02 and 20% mistimed recycle, `Mixed`). Wide options (`CrossNear`, `CrossFar`, `ToTheSpot`, `Short`, `Mixed`) re-using box jobs. Deep options (`Quick` with +0.3 progress / 15% rushed turnover, `Long` cross from deep, `Keep`).
    - **Defending set pieces & walls (§13.20.5, §13.20.6):** Corners against marking options (`Zonal`, `ManMark`, `Mixed`), Mark their main man (`markMainMan`), Post men (`None`, `Near`, `Both`), Edge guard (reduces second ball by 10 pts), and Forwards up (0, 1, 2, scaling clearance counter chance up to 35%). Free kick wall options (`Auto`, `Small`, `Big`) with composition bonus from mean heading & strength. Line height on wide FK (`High` with 20% offside, `Normal`, `Deep`).
    - **Tactics screen whiteboard & clipboard sheet (§13.20.7):** Dedicated set-piece whiteboard camera zoom into attacking box or defending box. SVG chalk drawings for curved delivery arcs, run arrows to jobs, and edge shot arrows. Interactive job circles with click/swap player assignment. Clipboard sub-tabs for Our Corners, Their Corners, Our Free Kicks, Their Free Kicks, Takers, familiarity gauge bars, and Gain / Cost trade-offs on every option.
    - **Broadcast report & Assistant advice (§13.20.9):** Pre-Match screen card displaying opponent set-piece aerial threat, target zone, recommended marker & posts with 1-click apply. In-match assistant advice tracking read corner routines and box aerial dominance.
    - Added unit test suite in `tests/core/match/setPiecesDetail.test.ts` (10 tests covering auto-job generation, predictability caps, sharpness delivery context, swing and footedness penalties, free kick tactical branches, wall formulas, corner resolution, default creation, and weekly routine familiarity updating).







## 2026-11-24 · Calibration tuning pass 3, Commentary strip, Club & Squad rebuilds, M4/M5 review items
- Changed: src/config/balance.ts, src/core/match/{actions,engine,setPieces,shots,commentary}.ts, src/core/game/newGame.ts, src/state/store.ts, src/ui/screens/{ClubScreen,SquadScreen,InboxScreen,MatchScreen,PreMatchScreen,HubScreen,TrainingScreen,TacticsScreen}.tsx, src/ui/screens/Match/{GoalBanner,FullTimeModal}.tsx, src/ui/components/TopBar.tsx, scripts/capture-screens.ts
- Ran:
  - `npm run format:check`: All matched files use Prettier code style! PASS
  - `npm run typecheck`: 0 errors PASS
  - `npm run test`: 41 files / 288 tests PASS (0 failures)
  - `npm run build`: built in 25.59s, main chunk 373.73 kB gzip (physics chunk 1.65 MB gzip, lazy) PASS
  - `npm run calibrate`: Baseline (goals 2.48, home win 43.6%, draw 24.6%, away win 31.8%, 0-0 6.4%, sim 15.54 ms) ALL PASS; Depth 1 (max diff ±5.8% pts) ALL PASS; Depth 2 (menBack corners +20.2%, counters +106.4%, familiarity drop 7.6 pts) ALL PASS; Depth 3 (opp DEF 3rd ball wins +36.9%, fatigue PASS, w_high counters +37.3%, dm_drop opp through balls -34.3%, cb_step vs cb_cover tackles +31.4%, no dominant choice ±4.0% pts) ALL PASS
- Notes:
  - **Calibration Tuning:** Re-tuned engine balance in `src/config/balance.ts` and `src/core/match/engine.ts`. Baseline, Tactical Depth 1, Depth 2, and Depth 3 all pass every target. Draw rate 24.6% (target 24–28%), 0–0 rate 6.4% (target 6–10%), opp DEF third ball wins +36.9% (target +30% to +90%), dominant choice delta <= ±5.8% (target <= ±6.0%).
  - **Commentary Strip (T9):** Built `src/core/match/commentary.ts` resolving all 42+ match event types against `src/content/commentary.json`, with player name substitution, weather tokens, scoreline context, and importance weighting. Wired into `MatchScreen.tsx` commentary strip.
  - **Club Screen Rebuild (R4):** Rebuilt `src/ui/screens/ClubScreen.tsx` matching `docs/design/club/` (open ledger book with weekly balance, SVG bar chart, handwritten blue memo, facing page line items, stadium attendance bars, boardroom letter with sack line at 25%, 4 pinned photo staff cards with candidate hiring modal, dressing room cohesion meter with leaders and reasons). Single screen, no tabs, no vertical page scroll.
  - **Squad Screen Rebuild (R5):** Rebuilt `src/ui/screens/SquadScreen.tsx` matching `docs/design/squad/` (left team sheet grouped by GK/DEF/MID/FWD with filter tabs and sorting; right player dossier manila folder with portrait, meta, position chips, trait chips, big OVR + potential stars, RadarChart against role benchmark, season stats, condition/morale/risk, 3-column attribute bars with 4-week delta arrows, yellow coach memo, and action buttons).
  - **Review Items Batch (M4/M5):** T4 (stats & scorers filtered by `t <= currentT` and `t <= 2700` at half-time), T5/R2 (1-based matchday target lookup fixing preseason fixture display), T8 (replay badge on top letterbox bar during replay), T11 (fulltime modal compact fit at 1280), T12 (real out-of-town live scores from league schedule), T13 (rolling xG momentum chart), R1 (`&state=md8` simulated 8 matchdays for captures), R3 (opaque top bar, club name ellipsis at 1280), R6 (AI Best XI lineup initialization for all clubs), R8 (Inbox in-tray filter tabs, overlapping stack, sender badge borders, terms box), R9 (initial scout shortlist seeded from >= 4 clubs plus 1 free agent).

## 2026-11-24 · M5.11 Injury and discipline decisions
- Changed: src/config/balance.ts, src/core/club/clubDepth.ts, src/core/game/advance.ts, src/core/game/newGame.ts, src/core/match/commands.ts, src/core/match/engine.ts, src/core/match/state.ts, src/core/people/incidents.ts, src/core/player/injuries.ts, src/core/types.ts, src/state/store.ts, src/ui/components/DisciplineIncidentModal.tsx, src/ui/components/RushBackModal.tsx, src/ui/components/WarmupScareModal.tsx, src/ui/screens/Match/KnockChoiceCard.tsx, src/ui/screens/ClubScreen.tsx, src/ui/screens/HubScreen.tsx, src/ui/screens/InboxScreen.tsx, src/ui/screens/MatchScreen.tsx, src/ui/screens/PreMatchScreen.tsx, src/ui/screens/SettingsModal.tsx, src/ui/screens/SquadScreen.tsx, src/ui/screens/WeekSummaryScreen.tsx, tests/core/game/advance.test.ts, tests/core/people/decisions.test.ts
- Ran:
  - `npx prettier --check "src/**/*.{ts,tsx}" "tests/**/*.{ts,tsx}"`: All matched files use Prettier code style! PASS
  - `npx tsc --noEmit`: 0 errors PASS
  - `npm test`: 42 files / 299 tests PASS (0 failures)
  - `npx vite build`: built in 14.40s, main chunk 381.90 kB gzip (physics chunk 1.65 MB gzip, lazy) PASS
  - `npx tsx scripts/calibrate.ts --matches 100`: All baseline metrics PASS (goals 2.46, home win 43.0%, draw 28.0%, away win 29.0%, 0-0 7.4%, sim 16.54 ms)
- Notes:
  - Implemented Milestone M5 Task 11 (SPEC §12.19 Injury Decisions & §12.20 Discipline Incidents, v1.7):
    - **In-Match Knocks (§12.19.1):** `KNOCK` dead-ball match event emitted with physio assessment percentage read (`70% + 5% * (physioStars - 1)`, clamped 70–90%). Interactive Choice Card (`KnockChoiceCard.tsx`) with 3 tactical choices:
      - *Take off:* Condition -10, immediate substitution, no matchday layoff.
      - *Play on:* Normalised skill scores -0.3 z-units (-7.5 attrs), in-match hazard ×4, severity roll stepped up one level if injured later.
      - *Carry to half-time:* In first half only, carry-on rules until 45:00, automatic substitution at half-time without consuming an in-play substitution window (`inPlayWindowsUsed` untouched).
      - Match command `KnockCommand` with rewind support. Settings support (`ask`, `always_off`, `play_on_if_late`).
    - **Rushing Players Back (§12.19.2):** Triggered when `p.injury.matchdaysOut === 1`. Manager choice modal (`RushBackModal.tsx`) with Theo Vance dialogue. 'Give him the week' heals naturally. 'Risk him' sets condition to 70 and 'Not fully fit' badge; next 2 matches hazard ×3 scaled by physio factor (`1.2 - 0.08 * stars`), skill -0.1 z-units (-2.5 attrs). Breakdown recurrence sets duration `ceil(original * 1.5)`, fan mood -1, and Theo memo in inbox.
    - **Warm-Up Scares (§12.19.3):** 3% starter chance, doubled if fatigue > 50, scaled by ×0.7 with 4–5★ physio. Choice card (`WarmupScareModal.tsx`) in Pre-Match: 'Start him anyway' (condition -5, match hazard ×2.5, skill -0.1 z-units) vs 'Leave him out' (lineup swap with bench, player morale -2).
    - **Discipline Incidents (§12.20):** Priority hierarchy: `sent_off` (100% on red cards) > `bust_up` (cohesion < 45, 10% chance with Temperamental player) > `press_mouth` (unhappy player, 30% chance) > `late_training` (1.5% base). Max 1 incident per week across squad. Continue flow blocked at WeekSummary until resolved.
    - **Choices & Consequences (§12.20.2):** Fine (1-2 weeks wages deducted from player and paid into club balance; repeat temperamental fine triggers transfer request; star player fine triggers press news article), Drop (dropped from squad, morale loss, cohesion +1), Warn (warning multiplier recorded for 4 weeks), Let Go (squad leader morale -3, cohesion -2).
    - **6-Week Consistency Rule (§12.20.2):** Tracks recent punishments over a 6-week window. Unequal punishment for the same incident type across squad members triggers cohesion -4 penalty and captain memo in inbox.
    - **Player Dossier & UI Updates:** Integrated 'Not fully fit' badge and Disciplinary & Injury Record into `SquadScreen.tsx` dossier; wired modals into `HubScreen.tsx`, `WeekSummaryScreen.tsx`, `PreMatchScreen.tsx`, and `MatchScreen.tsx`; knock response preference added to `SettingsModal.tsx`.
    - Added unit test suite `tests/core/people/decisions.test.ts` (11 tests covering all formulas, knock commands, half-time substitution rules, rush-back offers, warm-up scare probabilities, fines, consistency rule, and advance blocking).

## 2026-11-24 · M6.1 Assistant coach advice engine (Theo Vance)
- Changed: src/config/balance.ts, src/core/people/assistant.ts, src/state/store.ts, src/ui/screens/HubScreen.tsx, src/ui/screens/PreMatchScreen.tsx, src/ui/screens/MatchScreen.tsx, src/ui/screens/Match/AssistantDrawer.tsx, src/ui/screens/Match/HalfTimeModal.tsx, src/ui/screens/PostMatchScreen.tsx, tests/core/people/assistant.test.ts
- Ran:
  - `npx vitest run tests/core/people/assistant.test.ts`: 1 file / 8 tests PASS (0 failures)
  - `npx prettier --check`: All matched files use Prettier code style! PASS
  - `npx vite build`: built in 14.90s, main chunk 390.08 kB gzip PASS
- Notes:
  - Implemented Milestone M6 Task 1 (SPEC §15 The assistant coach):
    - **Advice Engine (`src/core/people/assistant.ts`):** Pure `advise(context, rng)` dispatcher supporting `preMatch`, `week`, `inMatch`, `halfTime`, and `postMatch` contexts, resolving variants and `{player}`, `{lane}`, `{opponent}` tokens from `src/content/assistant.json` with all thresholds in `BALANCE.assistant`.
    - **Pre-Match (§15.2) & Week Tips (§15.3):** Up to 3 priority-sorted pre-match recommendations (`pre_stay_compact`, `pre_take_game`, `pre_go_in_behind`, `pre_play_out_quick`, `pre_attack_weak_side`, `pre_cb_reassure`) with individual Apply + "Apply All" in `PreMatchScreen.tsx`. Weekly tips (`week_rest`, `week_train_tactical`, `week_light_training`, `week_talk_unhappy`, `week_give_minutes`, `week_positive`) wired into `HubScreen.tsx`.
    - **In-Match Rules (§15.4):** Evaluated every 5 match minutes over a 15-minute trailing event window (max 6 per match, 20-minute per-rule cooldown) covering flank exposure (`fb_defensive` / `Narrow`), pressing fatigue, crossing vs tall CBs, high line offsides, tired player sub (`<58` cond), second-yellow risk sub, 70'+ chasing goal, 80'+ see it out, and <35% direct possession. Wired into `MatchScreen.tsx` & `AssistantDrawer.tsx` with live `MatchCommand` Apply and Dismiss buttons.
    - **Half-Time & Post-Match (§15.5):** Half-time xG comparison, danger man press, and worst-starter sub bullets wired into `HalfTimeModal.tsx`; post-match expectation/MVP/deciding-stat summary and recommended next-week training focus Apply wired into `PostMatchScreen.tsx`.
    - **Store Action:** Added `applyAdviceAction(action)` in `src/state/store.ts`.
    - **Unit Tests:** Added `tests/core/people/assistant.test.ts` (8 tests verifying all rule families, cooldowns, caps, live match command application, half-time, and post-match analysis).

## 2026-11-25 · M6.2 Audio engine, buses, crowd danger mix, and procedural synthesis
- Changed: src/config/balance.ts, src/audio/{types,synth,ducking,ambience,engine,matchAudio,index}.ts, src/state/store.ts, src/App.tsx, src/ui/screens/MatchScreen.tsx, src/ui/screens/SettingsModal.tsx, tests/audio/audio.test.ts, tests/core/people/decisions.test.ts
- Ran:
  - `npx prettier --check`: All matched files use Prettier code style! PASS
  - `npx vitest run tests/audio/audio.test.ts`: 1 file / 16 tests PASS (0 failures)
  - `npx vitest run`: 44 test files / 323 tests PASS (0 failures)
  - `npx vite build`: built in 47.42s, main chunk 397.03 kB gzip (physics chunk 1.65 MB gzip, lazy) PASS
- Notes:
  - Implemented Milestone M6 Task 2 (SPEC §17 Audio):
    - **Audio Engine & Routing Buses (§17.1):** Single Web Audio `AudioContext` created and unlocked on user gesture. Hierarchical gain bus routing (`master` -> [`music`, `crowd`, `commentary`, `sfx`]). Dynamic volume sync with `settings.audio` (`master`, `music`, `crowd`, `commentary`, `effects`, `voice` mute toggle). AudioBuffer caching with silent skip on missing manifest files.
    - **Music System (§17.2):** 1.5s crossfading for `title_theme` (TitleScreen), `menu_loop` (-6 dB across all management screens), clean stop during matches, and `season_end`. Complete procedural chord pad/drone synthesizer fallback when mp3 assets are absent.
    - **Match Crowd & Danger Mix (§17.3):** Dynamic crossfading between calm and tense crowd loops derived from match ball coordinates: `danger = 0` (own DEF third) -> `1` (opponent penalty box), smoothed over 1.5s. Home-side attack swell (+3 dB). Random chant generator scheduled every 60–120s.
    - **Spatial Panning & SFX (§17.3, §19.7):** Ball kicks spatially panned relative to camera center via `StereoPannerNode` clamped strictly to `[-0.6, 0.6]`. Dedicated procedural synthesizers for all match cues (short/long/FT whistles, kick pass/shot, header thud, post ping, net rustle, goal roars with -8 dB away attenuation, groan on woodwork/miss, ooh on keeper save, boo on foul) and UI motion sounds (`ui_click`, `ui_confirm`, `ui_error`, `ui_whoosh`, `ui_tick`, `ui_clack`, `ui_paper`, `ui_stamp`, `notification`, `camera_shutter`).
    - **Voice Ducking (§17.4):** Pure gain ramping ducking crowd by -6 dB and music by -10 dB during spoken lines and assistant stingers.
    - **Room Ambience (§17.5):** 0.6s crossfades between room loops (`exterior`, `corridor`, `office`, `boardroom`, `dressing`, `tunnel`, `training`, `press`) balanced at -18 dB against UI sound effects.
    - **UI & Match Integration:** Wired into `App.tsx` (lifecycle & screen routing), `MatchScreen.tsx` (playback event hooks & real-time ball position danger tracking), `SettingsModal.tsx` (real-time volume slider adjustment), and store dispatch.
    - **Unit Tests:** Authored `tests/audio/audio.test.ts` (16 tests verifying bus routing, volume scaling, ducking attenuation, procedural sound synthesis, spatial pan clamping, danger progression from defensive third to penalty box, event dispatching, and offline fallback).


## 2026-11-25 · M6.3 Commentary voice queue, voice chaining, preemption and ducking
- Changed: src/audio/engine.ts, src/audio/voiceQueue.ts, src/audio/index.ts, src/core/match/commentary.ts, src/ui/screens/MatchScreen.tsx, src/ui/screens/Match/CommentaryStrip.tsx, tests/audio/audio.test.ts
- Ran:
  - `npx prettier --check "src/audio/**/*.{ts,tsx}" "src/core/match/commentary.ts" "src/ui/screens/MatchScreen.tsx" "src/ui/screens/Match/CommentaryStrip.tsx" "tests/audio/audio.test.ts"`: All matched files use Prettier code style! PASS
  - `npx vitest run tests/audio/audio.test.ts`: 1 file / 21 tests PASS (0 failures)
  - `npx vite build`: built in 49.54s, main chunk 398.21 kB gzip (physics chunk 1.65 MB gzip, lazy) PASS
- Notes:
  - Implemented Milestone M6 Task 3 (SPEC §17.4 Spoken commentary and voice queue):
    - **Voice Queue System (`src/audio/voiceQueue.ts`):** Priority queue with importance weighting (1: normal events, 2: key events/cards/saves, 3: goals/red cards, 4: urgent safety). 150ms gain fade-out preemption (`BALANCE.audio.voiceFadeOutMs`) when higher-importance line arrives.
    - **Staleness Drop Rule:** Automatically discards queued lines that are older than 3 sim seconds (`BALANCE.audio.voiceMaxDropAgeSimSec`) at the moment playback starts.
    - **Voice Chaining (§17.4, §16.3):** Handles `nameSlot: 'start'` and `'end'` by prepending/appending player name audio (`audio/vo/names/{playerId}.mp3`) with seamless buffer concatenation or sequential scheduling. Chains out-of-town goal (`OTHER_GOAL`) clips with club name audio (`audio/vo/clubs/{clubId}.mp3`).
    - **Caption Synchronization & Procedural Speech Fallback:** Subscribed caption state updater emits live caption lines matching exact spoken timing. When audio files are missing, generates procedural speech cadence (~5 syllables/second, comma 150ms pause, period 300ms pause) and feeds simulated mouth loudness to `AnalyserNode` for 3D face animation.
    - **Voice Ducking Automation:** Automatically ducks crowd bus by -6 dB and music bus by -10 dB over 100ms when speech starts, restoring original levels over 400ms when speech finishes.
    - **Commentary Resolution Integration:** Updated `src/core/match/commentary.ts` to expose full `ResolvedCommentary` payload including importance, nameSlot, voice actor, and player/club audio cues.
    - **Match Integration:** Wired `voiceQueue.speakCommentary()` and `voiceQueue.updateSimTime(ev.t)` into `MatchScreen.tsx` event playback; refactored `CommentaryStrip.tsx` to read synchronized captions directly from `voiceQueue.subscribe()`.
    - **Unit Tests:** Extended `tests/audio/audio.test.ts` to 21 tests covering preemption, stale line dropping, caption subscriber callbacks, assistant stinger, coach dialogue, and ducking lifecycle.

## 2026-11-25 · M6b Club spaces scene manager, unified floor coordinates, nav graph, and talk scenes
- Changed: src/club3d/{types,rooms,nav,walk,lookAround,mouth,faces,people,talkScenes,timeOfDay,ClubScene,ClubSpacesCanvas,index}.ts, src/config/balance.ts, src/App.tsx, tests/club3d/club3d.test.ts
- Ran:
  - `npx prettier --check`: All matched files use Prettier code style! PASS
  - `npx vitest run tests/audio/audio.test.ts tests/club3d/club3d.test.ts`: 2 files / 33 tests PASS (0 failures)
  - `npx vite build`: built in 28.24s, main chunk 408.09 kB gzip (physics chunk 1.65 MB gzip, lazy) PASS
- Notes:
  - Implemented Milestone M6b foundation (SPEC §11.25 Club spaces, §14.11 People & painted faces, §14.12.7 Physics & character controller):
    - **Unified Floor Coordinates & Rooms Geometry (`src/club3d/rooms.ts`):** Defined single connected coordinate space joining Exterior (stadium entrance, car park), Corridor spine (X: -20 to 40, Z: -1.5 to 1.5), Office (Hub, Tactics, Inbox, Club), Boardroom (meeting & reviews), Dressing Room (U of lockers, central tactics stand), Tunnel (leading to pitch light), Press Room (table, mics, backdrop), and outdoor path to Training Ground (two pitches, cones, touchline clipboard). Procedural fallback geometry with collision boxes and door frames.
    - **Navigation Graph & Timed Walks (`src/club3d/nav.ts`, `walk.ts`):** Dijkstra waypoint pathfinding connecting all rooms through corridor junctions. Walk durations strictly clamped to <= 2.5s (`BALANCE.club3d.walkMaxSeconds`). Rapier `KinematicCharacterController` integration (capsule r=0.28, h=1.78, maxStep=0.3, maxSlope=40°, groundSnap=0.2). Space/click instant skip support and setting toggle ("Coach walks between rooms").
    - **Look-Around Camera Controller (`src/club3d/lookAround.ts`):** Right-click drag yaw (±60°) and pitch (-20° to +15°), wheel lean (±1.5m), wall margin clamping (>= 0.3m), and 1.2m minimum distance constraint to character heads. 600ms spring ease-back on release. One-time 4s hint banner.
    - **Faces & Audio-Driven Mouths (`src/club3d/mouth.ts`, `faces.ts`, `people.ts`):** 5 emotional moods (neutral, happy, angry, worried, shocked), blinking scheduler (2–6s), 3–5° listening head tilt, gaze look-at towards speaker (±25° max). `AnalyserNode` RMS loudness mouth mapping with hysteresis and 70ms minimum hold time, with procedural caption-rhythm speech fallback.
    - **Talk Scenes & Team-Talk Reactions (`src/club3d/talkScenes.ts`):** Two-beat pattern (Speaking beat with Space skip -> Choice beat with choice card). Team-talk reaction formulas from real morale changes (morale >= +4 FistPump/SitClap, +1..+3 SitNod, 0 Listen, -1..-3 SitHeadDown, <= -4 ArmsFolded).
    - **Time of Day System (`src/club3d/timeOfDay.ts`):** 4 weekly beats (Monday morning, Wednesday afternoon, Friday evening, Matchday) with 1.2s lighting crossfades and TopBar chip status formatting.
    - **React & Three.js Shell (`src/club3d/ClubScene.ts`, `ClubSpacesCanvas.tsx`):** Wired `<ClubSpacesCanvas />` into `App.tsx` behind management screens with room ambience playback via `audioEngine`.
    - **Unit Tests:** Authored `tests/club3d/club3d.test.ts` (12 tests covering geometry bounds, screen-to-room mappings, nav paths, walk clamps, camera bounds, mouth hysteresis, caption rhythm, face moods, team talk reactions, talk scene state transitions, and time-of-day beats).

## 2026-11-25 · M6b Automated screenshot capture run and verification
- Changed: scripts/capture-screens.ts, src/club3d/{ClubScene,ClubSpacesCanvas,mouth,nav,talkScenes,types,walk}.ts, tests/club3d/club3d.test.ts, docs/screens/M6b/*.png
- Ran:
  - `npx prettier --check`: All matched files use Prettier code style! PASS
  - `npx vitest run tests/audio/audio.test.ts tests/club3d/club3d.test.ts`: 2 files / 33 tests PASS (0 failures)
  - `npx tsx scripts/capture-screens.ts M6b`: 28/28 screenshots captured (1280×720 and 1920×1080 across all 8 rooms and touch states) PASS
- Notes:
  - Captured all required Milestone M6b screenshots in `docs/screens/M6b/`:
    - 3D Rooms: `exterior` (Title/Stand at dusk), `corridor`, `office` (Hub desk), `boardroom` (Board table), `dressing` (U of lockers), `tunnel` (pitch threshold), `training` (training pitches), `press` (press conference table).
    - Framed screens: `tactics-whiteboard`, `preMatch-briefing`.
    - Touch states: `door` (door handle reach), `corridor-brush` (wall brush), `desk-rest` (hand resting on desk edge), `board-reach` (tactics magnet tracking).
  - All screenshots pass the size and rendering guards with no visual truncation.

## 2026-11-25 · M7 Onboarding tutorial, save slots & export/import, season end broadcast flow, and credits
- Changed: src/ui/components/TutorialCoachMark.tsx, src/ui/screens/LoadGameModal.tsx, src/ui/screens/SeasonEndScreen.tsx, src/ui/screens/CreditsModal.tsx, src/state/saves.ts, src/state/store.ts, src/App.tsx, src/ui/components/TopBar.tsx, src/ui/screens/TitleScreen.tsx, src/ui/screens/SquadScreen.tsx, src/ui/screens/ClubScreen.tsx, src/ui/screens/InboxScreen.tsx, src/ui/screens/MatchScreen.tsx, src/ui/components/ErrorBoundary.tsx, src/core/types.ts, src/core/game/advance.ts, src/core/game/newGame.ts, src/core/match/engine.ts, src/core/people/incidents.ts, src/club3d/lookAround.ts, src/club3d/mouth.ts, src/club3d/types.ts, tests/core/people/assistant.test.ts, tests/core/people/decisions.test.ts
- Ran:
  - `npx prettier --check`: PASS
  - `npm run typecheck`: 0 errors PASS
  - `npm run build`: built in 1m 22s PASS
  - `npx vitest run`: 45 test files passed (340 tests passed in 109.63s) PASS
  - Headless E2E browser playthrough: 7/7 steps passed with 0 console errors or exceptions PASS
- Notes:
  - Implemented Milestone M7 (SPEC §11.20, §11.23, §11.24, §12.15–12.16, §20):
    - **Tutorial Coach-Marks (§11.24):** Created `TutorialCoachMark.tsx` featuring paper-texture speech bubble styling with Theo's printed halftone portrait, spotlight cutout, progress counter, 7 sequential steps covering key game concepts (Desk, Next match, Squad/Tactics, Week advance, Pre-match, Match live commands, Post-match), and keyboard shortcuts (`Enter` / Got it, `Esc` / Skip).
    - **Save Slots & Export/Import (§20):** Built `src/state/saves.ts` and `src/ui/screens/LoadGameModal.tsx` managing 4 named save slots (`autosave`, `slot-1`, `slot-2`, `slot-3`) with timestamps, matchday metadata, JSON export (`touchline-save-<club>-md<matchday>.json`), and file import modal.
    - **Season End Broadcast Sequence (§11.20, §12.15–12.16):** Fully overhauled `SeasonEndScreen.tsx` into a 5-step broadcast presentation:
      1. Official Final Meridian League Table with championship badges, promotion/relegation zones.
      2. Season Honours & Team of the Season (Golden Boot, Playmaker, Golden Glove, Young Player, Player of the Season, Manager of the Season, and 4-3-3 Best XI cards).
      3. In Numbers (top scorer, win percentage, clean sheets, biggest win, biggest crowd, signings).
      4. The Verdict (tilted souvenir newspaper "The Local Gazette", Grade Stamp A+..F, board quote, form sparkline, and celebratory confetti).
      5. Share Card (1200x630 HTML5 canvas download on key 'D' or button).
    - **Credits Modal (§11.23):** Built `CreditsModal.tsx` formatted as "Today's team sheet" matchday programme with Starting Eleven, On the bench tools, and special thanks.
    - **Zero Compiler & Runtime Errors:** Eliminated all TypeScript errors across the repository (`tsc --noEmit` clean) and verified end-to-end headless browser navigation across all screens.

## 2026-11-27 · Docs: club3d WIP handoff
- Changed: docs/WIP-club3d.md, docs/PROGRESS.md
- Ran:
  - `npm run typecheck`: 0 errors PASS
  - `vitest run`: 45 test files passed (340/340 tests passed) PASS
  - `npm run build`: built in 2m 32s PASS
- Notes:
  - Documented uncommitted club3d changes committed in 837a82a and handed off to Claude (`docs/WIP-club3d.md`):
    - Explains purpose of SurfaceManager/TacticsBoard, focus views, controls HUD, and camera/movement updates.
    - Outlines next steps: piece dragging/raycasting on 3D surfaces, TV/desk diegetic textures, kinematic collision queries for coach walking, and 2D panel routing.
    - Documents known rough edges: lack of free-roam obstacle collisions, passive texture state, table surface UV rotation, and cursor capture behavior.
    - Confirmed tests stay at 340/340 passing with zero typecheck or build errors.

## 2026-11-27 · club3d WIP handoff
- Changed: docs/WIP-club3d.md, docs/PROGRESS.md
- Ran:
  - `npm run typecheck`: PASS (0 errors)
  - `npm run test`: 45 test files passed (340/340 tests passed in 151.26s) PASS
  - `npm run build`: built in 2m 32s PASS
- Notes:
  - Reviewed commit `837a82a` against current code (including Claude's commits `1cbad51` and `7e162ef`).
  - Authored `docs/WIP-club3d.md` documenting:
    - Purpose of changes in 837a82a (SurfaceManager/TacticsBoard diegetic textures, focus camera controls and lerp, pointer lock, camera-relative movement, 3D-first shell).
    - Unfinished next steps by file (interactive piece dragging, TV/desk surfaces, Rapier character controller collisions, HUD prompts, 2D modal fallbacks).
    - Known half-wired items (free-roam collisions through furniture, passive tactics texture, table UV rotation, pointer lock trapping, unreachable screens).
  - Maintained 340/340 test suite pass and 0 type errors. Handing off club3d tactics table, coach walk, chair seating, and collisions to Claude.

## 2026-12-14 · Docs: Full Front & Back Stadium Exterior Concept
- Changed: docs/design/exterior/CONCEPT-FRONT-BACK.md, docs/PROGRESS.md
- Ran:
  - Audited `docs/design/{ART-DIRECTION,title/README,exterior/README,corridor/README,tunnel/README,site/README,MESHY-QUEUE}.md`, `docs/WIP-club-build.md`, `tools/blender/{build_grounds,build_corridor}.py`, and `src/{club3d,render3d}/` coordinates.
- Notes:
  - Authored `docs/design/exterior/CONCEPT-FRONT-BACK.md` specifying the full two-zone walkable exterior architecture aligned to the existing indoor corridor (`x -17..15, z -3..1.5`), stadium bowl (`PITCH_CENTRE = (10.5, -0.6, 63)`), and training ground (`x 24..132, z -42..-180`):
    - **Zone A (Public Front Plaza & Title Screen):** Shifts facade to `FZ = -11.5` (enclosing the Press Room inside the stand), adds upper stand roof trusses + 4 lattice floodlight pylons snapped to `tunnelModel.ts`, 8 turnstile bays, ticket office, club shop, raised statue island, programme kiosk, wet plaza reflections, and corner pub/terrace backdrop.
    - **Zone B (Back Staff & Players' Compound):** Brick-and-palisade fence with Security Gatehouse, electric boom barrier, reactive Gate Steward, auto-swinging Staff Pass-Gate between Front and Back, `MANAGER` parking bay, Players' Entrance aligned 1-to-1 with Corridor East (`x = 18, z = -0.75`), kit loading bay, and bollard-lit training path.
    - **Matchday Team Bus Arrival:** Full 4-phase choreography (`team_bus.glb`, dynamic club livery, gatehouse boom lift, squad disembark past autograph hunters & photographer, handover outside Players' Entrance steps from the Dressing Room).
    - **Free 3D Asset & Performance Plan:** Inventories existing & new CC0 Poly Haven and CC-BY Sketchfab models (Daniel Zhabotinsky everyday cars + coach bus), `LightPool` / KTX2 / 8 GB RAM budgets, and Meshy hero pass items held for later.

## 2026-12-15 · Manager's House, Miniature Coastal Town of Port Calloway, Drivable Car & Feature Switch (Feature Freeze)
- Changed: tools/blender/{build_manager_car,build_home,build_town}.py, public/assets/models/town/{manager_car,home,town}.glb, public/asset-manifest.json, src/config/constants.ts, src/club3d/{rooms,homeModel,carController,townModel,ClubScene,ClubSpacesCanvas}.ts(x), src/state/store.ts, src/ui/screens/{LoadGameModal,CreditsModal}.tsx, tests/club3d/townAndHome.test.ts, docs/UNVERIFIED.md, docs/PROGRESS.md
- Ran:
  - `npm run typecheck`: PASS (0 errors)
  - `npm test`: **53 test files passed (387/387 tests passed)** (including 5/5 `tests/club3d/townAndHome.test.ts`)
  - `vite build`: PASS (main chunk 216.67 kB gzip <= 350 kB budget, 0 errors)
  - Real-GPU Edge visual verification (`tools/.cache/visual/town/01_*.jpg` – `10_*.jpg`): 10/10 frames captured & visually inspected with 0 console errors/exceptions.
- Master Switch (`ENABLE_TOWN_DRIVING` in `src/config/constants.ts`):
  - Single constant (`ENABLE_TOWN_DRIVING = true`; flip to `false` to disable the entire Home/Town/Driving/Fast-Travel feature and start directly in the Club Back Compound as before, skipping `home.glb`/`town.glb`/`manager_car.glb` loads and hiding Fast Travel & stadium car prompts).
- **What works (verified):**
  - Manager's House (`home.glb`, 4.0 MB KTX2): warm plaster walls, oak beams, living area, TV flush on cabinet with live Meridian Sport table, *Local Gazette* on breakfast table, framed club crest over brick hearth, harbour bay window, default spawn camera clamped inside room bounds (`10_fast_travel_switch_smoke.jpg`), Rapier walk collision (`townAndHome.test.ts`).
  - Port Calloway Town (`town.glb`, 10.2 MB KTX2) & Drivable `KRI 4210` (`manager_car.glb`, 0.9 MB KTX2): smooth metallic clearcoat bodywork, flush lamps, 4 separated steering/rolling wheels, arcade-sim driving (`W/S`, `A/D`, `Space`, `C`, `H`, `E`), 3 yielding ambient AI cars, Supporters' Pub ("The Anchor & Whistle") with banter banner, High Street Club Shop, Harbour Café ("The Quay Coffee House") with Harbour Scout, Victorian Clocktower evening glow, East Stadium Security Gatehouse with rising boom barrier & Gate Steward, `TAB · FAST TRAVEL` clickable menu, and `lastLocation` save/load hooks.
  - Dressing Room Squad & Formation boards (`09_e2e_dressing_boards.jpg`) both render crisply from the front alongside named lockers.
- **What doesn't work yet / remains unverified:**
  - No known hard blockers in automated checks or captured frames, **but** live interactive flows and audio remain unverified — every unverified item across Home/Town/Driving, pre-existing Club 3D chair/locomotion handoff, and the upcoming core-loop full-season playthrough is consolidated in **`docs/UNVERIFIED.md`**.

## 2026-12-15 · 3D Match Black-Screen Blocker, Match Clock/Worker Stall & 3D Visual Fixes (Claude Duet Playtest Follow-up)
- Changed: src/render3d/post.ts, src/ui/screens/MatchScreen.tsx, vite.config.ts, src/club3d/groundsModel.ts, src/club3d/rooms.ts, src/club3d/ClubScene.ts, docs/UNVERIFIED.md, docs/PROGRESS.md
- Ran:
  - `npm run typecheck`: PASS (0 errors)
  - `npm test`: **53 test files passed (387/387 tests passed)** (including full 18-matchday season simulation in `tests/core/game/advance.test.ts`)
  - `npm run build`: PASS (31.52s, main chunk `216.67 kB` gzip, `MatchScreen` chunk shrunk to `49.51 kB` gzip, 0 errors)
  - Real-GPU Edge visual verification (`tools/.cache/visual/match/01_match_live_broadcast.jpg`, `02_match_live_tactical.jpg`, `03_exterior_shop_sign_fixed.jpg`): 3/3 frames visually verified with 0 console errors and 0 `"Multiple instances of Three.js"` warnings.
- **3D Blockers & Visual Bugs Fixed (from Claude Duet's Chrome playtest report):**
  - **Black 3D match screen + GPU crawl (`src/render3d/post.ts`):** Reproduced the exact black-pitch + faint-line-arcs defect in headless Edge (`01_match_5s.jpg`). Root cause was the 4x MSAA `HalfFloatType` `EffectComposer` + `UnrealBloomPass` + `OutputPass` (`renderer.toneMapping = NoToneMapping`) resolving to black on Windows ANGLE D3D11 GPUs while costing ~24 ms/frame. Bypassed the broken composer in `createPostPipeline()` so `MatchScene` renders cleanly via native WebGL2 hardware MSAA + `ACESFilmicToneMapping` + `SRGBColorSpace` (`01_match_live_broadcast.jpg`, `02_match_live_tactical.jpg`).
  - **Match clock crawl / worker lookahead stall / 60 Hz React re-renders (`src/ui/screens/MatchScreen.tsx`):** Clamped negative Frame-1 `rAF` deltas (`Math.max(0, ...)`), replaced modulo-60 worker lookahead requests (skipped during Time-Lapse) with a monotonic `requestedUntilT` watermark, and throttled React `setPlaybackState` sync from 60 Hz to ~10 Hz (immediate on clock second, score, pause, mode, or event changes). Verified live clock advances smoothly (`00:18` -> `02:31` in ~4s real time).
  - **Multiple Three.js instances & room-switch freezes (`vite.config.ts`, `src/club3d/ClubScene.ts`):** Added `resolve.dedupe: ['three']` and `optimizeDeps.include` for Three.js modules (confirmed `THREE MULTI WARNINGS: 0`), and paced Phase-2 background texture uploads (6 textures per frame) while pausing background room upload during coach walks.
  - **Exterior Club Shop sign cut off (`src/club3d/groundsModel.ts`):** Added `maxWidth` padding and adjusted font sizes across `screen_shop_sign`, `screen_ticket_sign`, `screen_turnstile_sign`, and `screen_stadium_name`; visually verified `"CLUB SHOP · OFFICIAL MERCHANDISE"` fits cleanly (`03_exterior_shop_sign_fixed.jpg`).
  - **Town grey box flash (`src/club3d/rooms.ts`):** Excluded `town` from fallback indoor box walls/ceilings/ceiling-light meshes while `town.glb` loads.
- **Already fixed in `5213d94` (Claude Duet tested `@ e7fb6df`):**
  - `npm run build` 5 TypeScript errors in `src/club3d`
  - Home TV `"undefinedP undefined PTS"` (`src/club3d/homeModel.ts` -> `p`/`pts`)
  - Café scout `window.status` check (`src/club3d/townModel.ts` -> `!!this.gs?.window`)
- **Non-3D items handled by Claude Duet on `duet/playtest-fixes` (left untouched on `main` for Claude's merge):**
  - Warm-up scare GK swap (`5aee17e`), keeping played match result (`1061c90`), Full-Time standings/MOTM/minutes (`554dd0e`), Hub next-match/mini-table layout (`f7242ab`), kick-off time alignment (`8ba4d12`), pluralization (`4089f6e`), SPEC label removal (`e1b0dc1`), Scout's report desk fit (`de3b1b5`), Tab menu topbar clearance (`e3da504`), New-Game projected XI labels (`062ac10`), tutorial tip 2 (`4a3ddcd`), live match stats sync (`d5c52c4`), title menu badges (`d31b404`), headline casing (`04d5df4`), `?state=md8` shortcut (`70c512e`). Note: `CreditsModal.tsx` claims audit (#4) & hiding dev gallery link on Title (#11) remain for Claude Duet's non-3D pass.

## 2026-12-16 · Polish Job 1: Accurate credits and DEV-only asset gallery link (`gemini/polish`)
- Changed: src/vite-env.d.ts, src/config/constants.ts, src/ui/screens/CreditsModal.tsx, src/ui/screens/TitleScreen.tsx, docs/PROGRESS.md
- Ran:
  - `npx tsc --noEmit`: PASS (0 errors)
  - Visual check (`tools/.cache/visual/polish_job1_credits.jpg`): PASS (Dev link shown in DEV, Playfair Display removed, ElevenLabs reads "Sound (in progress)", fal.ai credits only the shipped office window views, Meshy credits 3D people, Poly Haven CC0 credited, all 10 Daniel Zhabotinsky CC-BY 4.0 vehicle titles & Sketchfab links listed from `tools/blender/sf_models/*/license.txt`).
- Notes:
  - Added `src/vite-env.d.ts` (`vite/client`) so `TitleScreen.tsx` uses static `import.meta.env.DEV` (stripped cleanly by Vite in production builds while keeping `devGallery` active in dev).

## 2026-12-16 · Polish Job 2: Readable perimeter ad boards (`gemini/polish`)
- Changed: src/render3d/stadium.ts, docs/screens/polish/adboards-{before,after}-{broadcast,reverse,east,west}.jpg, docs/PROGRESS.md
- Ran:
  - `npx vitest run tests/render3d/render3d.test.ts`: PASS (8/8 tests)
  - Before/after visual check across 4 cameras (`docs/screens/polish/adboards-{before,after}-{broadcast,reverse,east,west}.jpg`): PASS.
- Root cause of gibberish:
  1. `createAdBoardCanvas()` drew 12 long sponsor names at `bold 40px` into 170.6 px slots (`2048 / 12`) with no `maxWidth` and no `ctx.clip()`, so adjacent names bled 80+ px on top of each other (e.g., `"RAURA WANYX MOTHELIOZEBHYR"`).
  2. Each `170.6 x 128` canvas slot (`1.33:1`) was stretched onto a `6 m x 1 m` 3D panel (`6:1`), distorting every glyph ~4.5x horizontally.
  3. Fractional repeat (`len / 72` -> `1.569` / `1.056`) sliced panels mid-word at board ends, and the canvas was never redrawn after `Barlow Condensed` finished loading.
- Fix (strictly scoped to `SPONSORS`, ad board mesh block, and `createAdBoardCanvas()`):
  - Replaced with 8 short local-business names (<= 2 words) on a `4096 x 96` canvas (`512 x 96` = `5.33:1` matching `5.4 m x 1.0 m` panels) with per-panel `ctx.clip()` + `maxWidth`, exact integer panel repeats (`Math.round(len / 5.4) / SPONSORS.length`), dark housing on top/end faces, and `document.fonts.ready` redraw.

## 2026-12-16 · Polish Job 3: Responsive non-overlapping Shout menu (`gemini/polish`)
- Changed: src/ui/screens/Match/ShoutWheel.tsx, docs/screens/polish/shout-{1024x768,1280x720,1920x1080}.jpg, docs/PROGRESS.md
- Ran:
  - Live browser geometry & visual check across `1024x768`, `1280x720`, and `1920x1080` (`docs/screens/polish/shout-*.jpg`): PASS (`count: 7`, `overlaps: []`, `outOfBounds: []` at all 3 sizes after live viewport resize).
- Notes:
  - Replaced fixed-radius (`R = 190`, 240 px wide) absolute card placement with a responsive clockwise 3-row CSS grid ring around the center `SHOUT` hub (`[1,2,3]` / `[7, SHOUT, 4]` / `[6,5]`), keeping the existing styling and `1-7`/`Y`/`Esc` keyboard controls.
  - Raised dialog `zIndex` from `40` to `80` after visual review caught the Time-Lapse radar overlay covering Card #3 at `1024x768`.

## 2026-12-16 · Polish Job 4: OpenGame packaging config & local check (`gemini/polish`)
- Changed: opengame.json, docs/PROGRESS.md
- Ran:
  - `npx tsc --noEmit`: PASS (0 errors)
  - `npx vitest run`: PASS (**58/58 test files, 395/395 tests passed**)
  - `npm run build` (and inside `opengame check --build`): PASS (`Dev asset gallery` verified absent from `dist/assets/*.js`: 0 matches)
  - `opengame check --build --json` (`opengame 0.13.28`, prep only — **no deploy**): `ok: true`, 0 blockers in 145 files (`81,557,579 bytes` / `78 MB` uncompressed).
- Full `opengame check --build` findings & notices:
  - **Finding 1 — `size-warn` (inconclusive/heuristic):** `78 MB uncompressed.` Within the limit; notes to check that under 50 MB is needed before the first playable frame (left for Claude).
  - **Finding 2 — `missing-ref` (inconclusive/heuristic):** `31 referenced files are not in the folder.` Sampled by CLI: `assets/images/people/journalist_1.webp`, `journalist_2.webp`, `journalist_3.webp`, `assets/ambience/office_rain.mp3`, `assets/sfx/whistle_short.mp3`, `whistle_long.mp3`, `kick_1.mp3`, `kick_2.mp3`, `post.mp3`, `net.mp3` (missing audio/portrait refs with procedural fallbacks — left for Claude).
  - **Notice 1 — `engine-modal-dialog`:** Calls browser modal dialog (`confirm()` in `src/ui/screens/LoadGameModal.tsx:92` and `window.confirm()` in `src/ui/screens/SettingsModal.tsx:67`), which the OpenGame iframe disallows; flagged to replace with in-game confirmation panels.
  - **Notice 2 — `external-hosts`:** Names 3 external hosts (`sketchfab.com`, `creativecommons.org`, `reactjs.org`) from Credits links / React internals; zero runtime network fetches.
  - **Notice 3 — `platform-engine`:** Built with Three.js r171 and React; single-thread static browser export goes to review playtest.
  - **Notice 4 — `platform-account`:** OpenGame account integration is optional; players keep local progress without signing in.

## 2026-12-16 · Confirm Panels Job 1: Reusable ConfirmPanel component (`gemini/confirm-panels`)
- Changed: src/ui/components/Button.tsx, src/ui/components/ConfirmPanel.tsx, docs/PROGRESS.md
- Ran:
  - `node node_modules/typescript/bin/tsc --noEmit`: PASS (0 errors)
  - `node node_modules/prettier/bin/prettier.cjs --check src/ui/components/ConfirmPanel.tsx src/ui/components/Button.tsx`: PASS
- Notes:
  - Created reusable `ConfirmPanel` (`role="alertdialog"`, `aria-modal="true"`, `aria-labelledby`, `aria-describedby`) rendered via portal above both `Modal.tsx` (`zIndex: 1000`) and `LoadGameModal.tsx` (`zIndex: 9999`) at `zIndex: 11000` with a click-blocking dim backdrop.
  - Focuses the Cancel button (`"Keep it"` by default) on open, restores previous focus on close, traps `Tab`/`Shift+Tab`, and intercepts `Escape` in capture phase (`stopImmediatePropagation`) so parent modals stay open.
  - Guards async `onConfirm` against double-click with a ref + pending button state, closes on completion, keeps the panel open with an inline error banner on rejection, and supports optional `requireText` typed confirmation (e.g., `DELETE`).
  - Upgraded `Button.tsx` to `React.forwardRef` so `ConfirmPanel` focuses the Cancel button directly.

## 2026-12-16 · Confirm Panels Job 2: LoadGameModal confirmation flows (`gemini/confirm-panels`)
- Changed: src/state/saves.ts, src/ui/screens/LoadGameModal.tsx, docs/PROGRESS.md
- Ran:
  - `node node_modules/prettier/bin/prettier.cjs --check src/state/saves.ts src/ui/screens/LoadGameModal.tsx`: PASS
  - `node node_modules/typescript/bin/tsc --noEmit`: PASS (0 errors)
- Notes:
  - Added shared `parseSaveFile`, `buildSaveMeta`, `formatSaveDate`, `getSaveSlotLabel`, and `INVALID_SAVE_FILE_MESSAGE` (`"That file isn't a Touchline save."`) in `src/state/saves.ts`, updating `importSaveFromFile` to return human-readable slot labels and errors.
  - Replaced `confirm()` in `LoadGameModal.tsx` with `ConfirmPanel` across all four flows:
    - **Delete:** `tone="danger"`, title uses slot label (`"Delete Save Slot 2?"`), body shows club, manager, MD, and saved date, toast uses slot label.
    - **Overwrite:** `tone="danger"` when saving into a populated slot (`"Overwrite Save Slot 1?"`), showing both existing and incoming save metadata; empty slots save immediately.
    - **Load over running career:** `tone="neutral"` (`"Load <club>, MD <n>?"` / `"Anything since your last save is lost."`) when `gameState` is active and slot differs from the last synced slot; loads straight away on Title Screen.
    - **Import:** validates via `parseSaveFile`, clears the file input value immediately so re-picking the same file works, and lets the player choose Save Slot 1 / 2 / 3 inside the panel (showing filled slot metadata and warning on overwrite).
  - Guarded `LoadGameModal`'s `Escape` and backdrop handlers so an open `ConfirmPanel` takes `Esc` first without closing the saves modal.

## 2026-12-16 · Confirm Panels Job 3: SettingsModal confirmations & autosave race fix (`gemini/confirm-panels`)
- Changed: src/state/saves.ts, src/ui/screens/SettingsModal.tsx, src/ui/components/ConfirmPanel.tsx, docs/PROGRESS.md
- Ran:
  - `node node_modules/prettier/bin/prettier.cjs --write src/state/saves.ts src/ui/screens/SettingsModal.tsx src/ui/components/ConfirmPanel.tsx`: PASS
  - `node node_modules/typescript/bin/tsc --noEmit`: PASS (0 errors)
  - Native dialog scan (`\b(confirm|alert|prompt)\(` across `src/`): PASS (0 matches)
- Notes:
  - Exported `cancelPendingAutosave()` from `src/state/saves.ts` with generation gating, timer clearing, and `cancelIdleCallback` cleanup so a pending debounced autosave cannot recreate `'autosave'` after deleting all saves.
  - Replaced `window.confirm()` in `SettingsModal.tsx` with `ConfirmPanel` (`tone="danger"`, `requireText="DELETE"`), listing every filled slot's metadata from `listAllSaves()`, canceling pending autosaves before wiping all slots, refreshing store autosave state, and noting when a career is open: `"Your current career stays open until you quit; it will autosave again as you play."`
  - Routed `SettingsModal.tsx` file import through `parseSaveFile` + `importSaveFromFile` with consistent `"That file isn't a Touchline save."` error messages, cleared the file input value immediately so re-selecting the same file works, and added a `ConfirmPanel` when importing over a running career.
  - Cleaned a comment in `ConfirmPanel.tsx` so the native dialog grep returns zero matches across `src/`.

## 2026-12-16 · Confirm Panels Job 4: Unit tests, live verification & OpenGame check (`gemini/confirm-panels`)
- Changed: src/ui/screens/LoadGameModal.tsx, tests/ui/confirmPanel.test.tsx, tests/state/saves.test.ts, docs/screens/confirm/{delete,overwrite,load,import,delete-all}-{1024x768,1280x720,1920x1080}.jpg, docs/PROGRESS.md
- Ran:
  - `node node_modules/prettier/bin/prettier.cjs --check src/ui/screens/LoadGameModal.tsx tests/ui/confirmPanel.test.tsx tests/state/saves.test.ts`: PASS
  - `node node_modules/typescript/bin/tsc --noEmit`: PASS (0 errors)
  - `node node_modules/vitest/vitest.mjs run`: PASS (**61/61 test files, 407/407 tests passed**, +2 files / +11 tests)
  - Native dialog grep (`\b(confirm|alert|prompt)\(` across `src/`): PASS (**0 matches**)
  - Live headless Edge verification (`tools/.cache/capture_confirm.mjs`) against dev server (`http://127.0.0.1:5173`) at `1024x768`, `1280x720`, and `1920x1080`, from Title Screen and inside a career (`?screen=hub&state=md8&tutorial=off`): PASS (0 page errors, 0 native dialogs, 0 overlaps/overflows; verified delete, overwrite, load over running career, import with slot picker & bad-file error toast `"That file isn't a Touchline save."`, delete all with `DELETE` input gate + running-career note + IndexedDB wipe, Title Screen direct load without confirm, plus `Esc` parent isolation, `Tab`/`Shift+Tab` wrap, `Enter` on focused Cancel, and dim-backdrop click; all 15 JPEGs visually inspected in `docs/screens/confirm/`).
  - `npx opengame check --build --json` (prep only — **no deploy**): PASS (`ok: true`, notices: `external-hosts, platform-engine, platform-account`; **`engine-modal-dialog` notice is gone**).
- Commits on `gemini/confirm-panels`:
  - Job 1: `0a75208` — `feat(ui): add reusable in-game ConfirmPanel component`
  - Job 2: `129bd7a` — `feat(ui): replace native confirm and wire ConfirmPanel flows in LoadGameModal`
  - Job 3: `1d78690` — `feat(ui): wire SettingsModal confirm panels and cancelPendingAutosave race fix`
  - Job 4: (this commit) — `test(ui): add ConfirmPanel and saves tests with live multi-size captures`
- Unverified / notes:
  - Refined `LoadGameModal.tsx` `isCurrentUnchanged` guard to also compare `meta.matchday` and `meta.clubId` against `gameState`, caught during live testing when a modified slot had the same key.
  - Headless Edge live verification aborted `.glb` requests so `ClubSpacesCanvas` booted its procedural room immediately behind the modals (the 3D club assets in the working tree are being compressed by Claude in parallel and were left untouched).

## 2026-12-16 · Perf Job 1: Dev-only performance probe (`gemini/perf`)
- Changed: src/dev/perfProbe.ts, src/main.tsx, docs/PROGRESS.md
- Ran:
  - `node node_modules/prettier/bin/prettier.cjs --write src/dev/perfProbe.ts src/main.tsx`: PASS
  - `node node_modules/typescript/bin/tsc --noEmit`: PASS (0 errors)
- Notes:
  - Created `src/dev/perfProbe.ts`, dynamically imported from `src/main.tsx` only when `import.meta.env.DEV && ?perf=1` (tree-shaken completely out of production builds).
  - Exposes `window.__perf` (`reset()`, `mark(label)`, `report()`, `stop()`), reading existing scene globals (`window.__clubScene` / `window.__club3d` and `window.__matchScene`) without adding any globals or edits to game code.
  - Records every `requestAnimationFrame` delta (median FPS, mean FPS, 1% low, p50/p95/p99/max), hitches over 33 ms and 50 ms with room, coach position, nearest corridor door, and `renderer.info.programs.length` before/after, plus 1 Hz samples of draw calls, triangles (accumulated across multi-pass composers), geometries, textures, programs, and `performance.memory.usedJSHeapSize`.

## 2026-12-16 · Perf Jobs 2–4: Hardware benchmarks, docs/PERF.md report & production checks (`gemini/perf`)
- Changed: docs/perf/*.json (58 files), docs/PERF.md, docs/PROGRESS.md
- Ran:
  - Hardware measurements on Intel Core i5-6300U (2C/4T), Intel HD Graphics 520 (D3D11 via ANGLE), 7.88 GiB RAM, Edge 159.0.4402.55 (`headless-gpu` `dpr=1` matching `CAPTURE_GPU=1` + `visible-gpu` desktop window `dpr=1.5`):
    - **Loading (`1920x1080 default`):** Cold FCP `1,464 ms`, title usable `5,544 ms`, `Accept The Job -> club walkable` `82,014 ms`; Warm FCP `296 ms`, title usable `2,231 ms`, `Continue -> club walkable` `91,689 ms`.
    - **Club (`1920x1080` & `1280x720` default, 10 scenes each + `1920x1080 low` office checks + visible corridor):** `3.95–14.99 fps` median at `1080p` (`4.00 fps` visible corridor at `dpr=1.5`); `4.26–20.12 fps` at `720p`. Corridor walk reproduced multi-second door freezes (`4,949.5 ms` near office, `731.3–1,449.6 ms` near boardroom, `4,515.9–4,814.4 ms` near press, `12,680.2 ms` near dressing) directly aligned with mid-walk shader compilation (`programs` `98 -> 112` at 1080p, `99 -> 119` at 720p, `67 -> 88` visible; climbing to `169` by matchday exterior).
    - **Match (all 32 combinations: 8 scenes × `1920x1080`/`1280x720` × `default`/`low` + visible `1080p default`):** `14.95–20.00 fps` on `1080p default` (`8.53 fps` visible), `20.16–30.03 fps` on `720p default`, `30.12–58.82 fps` on `1080p low`, and locked `59.52–59.88 fps` on `720p low`.
    - **Process memory (`Get-Process msedge`):** Club corridor walk `1,443.27 MB` WS / `1,784.54 MB` Private (`1080p default`), cold load `1,297.09 MB` WS / `1,960.32 MB` Private, warm load `1,531.09 MB` WS / `1,625.13 MB` Private, `match-default` (`1080p low`) `1,468.88 MB` WS / `1,210.17 MB` Private; JS heap peaked at `322.50 MB` in Club and `656.37 MB` in `match-rain` (`1080p default`).
  - `node node_modules/typescript/bin/tsc --noEmit`: PASS (0 errors)
  - `node node_modules/vitest/vitest.mjs run --minWorkers=1 --maxWorkers=2`: PASS (**61/61 test files, 407/407 tests passed**; initial 4-worker run hit one CPU-contention flake in `matchPhysics.test.ts` at `2.08 ms` vs `2.0 ms` on 2 cores)
  - `npm run build`: PASS (built in 1m 28s)
  - Production tree-shake grep (`__TOUCHLINE_PERF_PROBE_V1__|startPerfProbe|perfProbe` in `dist/assets/*.js`): PASS (**0 matches**)
- Commits on `gemini/perf`:
  - Job 1: `f62c654` — `feat(dev): add dev-only ?perf=1 performance probe`
  - Job 2: `a965939` — `chore(perf): record raw hardware benchmark JSONs across club, match, loading and visible runs`
  - Job 3: `d4f14e5` — `docs(perf): write hardware performance report in docs/PERF.md`
  - Job 4: (this commit) — `docs(perf): log Job 4 verification checks in PROGRESS.md`
- Unmeasured & why:
  - Remaining `club-*-low` rooms beyond `office-still` and `office-orbit`: `ClubScene` does not read `settings.quality` (identical `87` draws / `53,270` tris confirmed on `office`), and additional `club-*-low` Edge launches timed out during synchronous `warmUp()` under `1.75 GiB` free system RAM.
  - Corridor walk tunnel turnaround & return leg: multi-second shader-compile freezes consumed most of the 30 s capture window, reaching `x = 0.86` (3 doors) at `1080p`, `x = 7.14` (4 doors) at `720p`, and `x = -9.59` (1 door) visible.
  - Windows Edge process memory on `match-default` (`default` quality) and visible runs: PowerShell process filter returned empty on the initial `match-default default` run (JS heap was still recorded via `performance.memory`, and Edge process memory was captured on `match-default low` at both resolutions).

## 2026-12-16 · Speed Step 1: Cap pixel ratio at 1 and verify MSAA (`gemini/speed`)
- Changed: src/club3d/ClubScene.ts, src/render3d/MatchScene.ts, src/config/balance.ts, docs/screens/perf/step1/*.png, docs/PROGRESS.md
- Ran:
  - `node node_modules/typescript/bin/tsc --noEmit`: PASS (0 errors)
  - `node node_modules/vitest/vitest.mjs run --minWorkers=1 --maxWorkers=2`: PASS (61/61 files, 408/408 tests)
  - Visual comparison (`docs/screens/perf/step1/{office,corridor,match}-{before,after}.png` + all 8 baseline room captures via `CAPTURE_GPU=1 node tools/dev/capture.mjs`): PASS — identical look, crisp edges, zero aliasing regression.
  - Measurements (`1920x1080`, `default` quality, Intel HD 520):
    - Headless (`dpr=1/1`): office `5.00 fps` (during Phase 2 background compile, `progs 74->83`), corridor `9.87 fps` (`p50=101.3 ms`, `max=679.4 ms` down from `4,949.5 ms`), match broadcast `14.95 fps` (`p50=66.9 ms`).
    - Visible desktop window (`dpr=1.5/1`, `1275x646` drawing buffer vs `1912x969` before): corridor **`20.04 fps`** (up from `4.00 fps`, `p50 249.8 -> 49.9 ms`, `max 1,416.3 -> 517.3 ms`), match broadcast **`14.97 fps`** (up from `8.53 fps`, `p50 117.2 -> 66.8 ms`).
- Notes:
  - Capped `setPixelRatio(1)` on `ClubScene` and `MatchScene` (constructor + resize handlers) and in `RENDER_CONFIG.quality.{Medium,High}.pixelRatio` while keeping full-window CSS canvas sizing.
  - Verified `src/render3d/post.ts` `createPostPipeline()` returns `null` (native WebGL MSAA only on Medium/High, off on Low; no double-AA).

## 2026-12-16 · Speed Step 2: Shrink club light pool and cut static shadow cost (`gemini/speed`)
- Changed: src/club3d/lightPool.ts, src/club3d/ClubScene.ts, src/club3d/officeModel.ts, src/club3d/roomModel.ts, src/club3d/groundsModel.ts, src/render3d/MatchScene.ts, src/render3d/stadium.ts, docs/screens/perf/step2/*.png, docs/DECISIONS.md, docs/PROGRESS.md
- Ran:
  - `node node_modules/prettier/bin/prettier.cjs --write ...`: PASS
  - `node node_modules/typescript/bin/tsc --noEmit`: PASS (0 errors)
  - `node node_modules/vitest/vitest.mjs run --minWorkers=1 --maxWorkers=2`: PASS (61/61 files, 408/408 tests)
  - Visual comparison (`docs/screens/perf/step2/{office,boardroom,corridor,dressing,press,tunnel,exterior,training,match}-{before,after}.png` via `CAPTURE_GPU=1 node tools/dev/capture.mjs`): PASS — all 9 before/after pairs match in mood, lighting and contrast after tuning area-scaled soft-spot folding for `RectAreaLight` fixtures (fixed an initial slight dimming on the office upper-left wall).
  - Measurements (`1920x1080`, `default`/Medium quality, headless GPU on Intel HD 520):
    - `club-office`: `6.62 -> 15.27 fps` (`2.3x`, `p50=65.5 ms`, `draws=87`, `tris=53,270`, `progs=116->116`)
    - `club-corridor` walk: `7.51 -> 14.95 fps` (`2.0x`, `p50=66.9 ms`, `draws=155`, `tris=195,500`)
    - `club-dressing`: `3.95 -> 8.58 fps` (`2.2x`, `p50=116.5 ms`, `draws=111` down from `269`, `tris=74,492`)
    - `club-press`: `10.02 -> 20.04 fps` (`2.0x`, `p50=49.9 ms`, `draws=45` down from `96`, `tris=61,132`)
    - `club-boardroom`: `10.01 -> 20.00 fps` (`2.0x`, `p50=50.0 ms`, `draws=42` down from `89`, `tris=48,678`)
    - `club-tunnel`: `6.55 fps` (`p50=152.6 ms`, `draws=323`, `tris=583,640`)
    - `club-exterior`: `10.01 -> 20.04 fps` (`2.0x`, `p50=49.9 ms`, `draws=77`, `tris=245,520`)
    - `club-training`: `10.17 -> 27.47 fps` (`2.7x`, `p50=36.4 ms`, `draws=60`, `tris=231,098`)
    - `match-broadcast`: `14.93 fps` (`p50=67.0 ms`, `draws=230`, `tris=190,414`)
- Notes:
  - Reduced `LightPool` `POOL` from `{ point: 8, spot: 5, rect: 2 }` to `{ point: 4, spot: 2, rect: 0 }` (fixed for the session, zero mid-game shader recompiles) and added `LOW_POOL = { point: 3, spot: 1, rect: 0 }` for Step 3.
  - Folded `RectAreaLight` fixtures into wide soft `SpotLight` candidates with area-based candela scaling when `rect === 0`, removing costly LTC fragment shader evaluation on every club pixel while keeping the office window wash intact.
  - Switched `THREE.PCFSoftShadowMap` to `THREE.PCFShadowMap` in both `ClubScene` and `MatchScene`, and disabled `castShadow` on static room architecture (`officeModel.ts`, `roomModel.ts`), alpha-tested foliage (`groundsModel.ts`), and static stadium roof/ad boards (`stadium.ts`), keeping dynamic casters (coach, NPCs, bus, cars, players, ball, goals) intact.

## 2026-12-16 · Speed Step 3: Make Low work everywhere and add Auto GPU detection (`gemini/speed`)
- Changed: src/render3d/quality.ts, src/club3d/grassField.ts, src/club3d/ClubScene.ts, src/club3d/ClubSpacesCanvas.tsx, src/ui/screens/MatchScreen.tsx, src/ui/screens/SettingsModal.tsx, tests/render3d/quality.test.ts, docs/screens/perf/step3/*.png, docs/DECISIONS.md, docs/PROGRESS.md
- Ran:
  - `node node_modules/prettier/bin/prettier.cjs --write ...`: PASS
  - `node node_modules/typescript/bin/tsc --noEmit`: PASS (0 errors)
  - `node node_modules/vitest/vitest.mjs run --minWorkers=1 --maxWorkers=2`: PASS (62/62 files, 414/414 tests; includes 6 new GPU-detection tests in `tests/render3d/quality.test.ts`)
  - Visual comparison (`docs/screens/perf/step3/{office,boardroom,corridor,dressing,press,tunnel,exterior,training,match}-{before,after}.png` + `settings-graphics.png`): PASS — all 9 scenes confirm `Auto -> Low` on Intel HD 520 with preserved lighting mood and edges; Settings → Graphics displays `"Auto (Low)"` with helper note and zero clipping.
  - Measurements (`1920x1080`, `Auto` = `Low`, headless GPU on Intel HD 520):
    - `club-office`: **`29.94 fps`** (`p50=33.4 ms`, `p95=50.0 ms`, `draws=87`, `tris=53,270`, up `4.5x` from `6.62 fps`)
    - `club-corridor` walk: **`20.00 fps`** (`p50=50.0 ms`, `draws=239(max 468)`, `tris=207,964`, up `2.7x` from `7.51 fps`)
    - `club-dressing`: **`11.99 fps`** (`p50=83.4 ms`, `draws=111(max 474)`, `tris=74,492`, up `3.0x` from `3.95 fps`)
    - `club-press`: **`30.03 fps`** (`p50=33.3 ms`, `p95=34.4 ms`, `>50ms=1`, `draws=45`, `tris=61,132`, up `3.0x`)
    - `club-boardroom`: **`30.03 fps`** (`p50=33.3 ms`, `p95=34.8 ms`, `>50ms=0`, `draws=42`, `tris=48,678`, up `3.0x`)
    - `club-tunnel`: **`7.50 fps`** (`p50=133.3 ms`, `draws=323`, `tris=304,640` down from `583,640`)
    - `club-exterior`: **`30.03 fps`** (`p50=33.3 ms`, `draws=77`, `tris=106,020` down from `245,520`, up `3.0x`)
    - `club-training`: **`30.03 fps`** (`p50=33.3 ms`, `draws=60`, `tris=91,598` down from `231,098`, up `3.0x`)
    - `club-exterior-matchday`: **`20.16 fps`** (`p50=49.6 ms`, `draws=126`, `tris=464,880`)
    - `match-broadcast`: **`29.94 fps`** (`p50=33.4 ms`, `draws=195`, `tris=150,869`, up `2.0x` from `14.95 fps`)
    - `match-key`: **`29.76 fps`** (`p50=33.6 ms`, `draws=274`, `tris=201,546`)
    - `match-ext`: **`29.94 fps`** (`p50=33.4 ms`, `draws=228`, `tris=184,836`)
    - `match-full`: **`29.94 fps`** (`p50=33.4 ms`, `draws=245`, `tris=172,356`)
    - `match-rain`: **`29.94 fps`** (`p50=33.4 ms`, `draws=246`, `tris=179,348`)
- Notes:
  - Added `src/render3d/quality.ts` (`detectAutoQuality`, `detectGpuRenderer`, `resolveQuality`, `formatAutoQualityLabel`) probing `WEBGL_debug_renderer_info` once and mapping integrated Intel (HD/UHD/Iris), Mali, Adreno, software renderers, or missing GPU info to `Low` and dedicated GPUs / Apple Silicon to `Medium`.
  - Wired `ClubScene` to accept `quality: QualityPreset`: `Low` disables MSAA and shadows, uses `LOW_POOL = { point: 3, spot: 1, rect: 0 }`, and cuts `GrassField` grid from `230` (`158,700` tris) to `80` (`19,200` tris, slightly wider blades so grass stays lush).
  - Why none hit `45+ fps` at native `1920x1080` (`dpr=1`) on Intel HD 520: at `2.07M` pixels on a 24-EU 2015 iGPU, PBR fragment shading takes `~18–28 ms`, quantizing into D3D11's 2-VSync (`33.3 ms` = `30.0 fps`) bucket (`boardroom` has `p50=33.3 ms, max=36.7 ms, 0` frames over 50 ms); `dressing` (`11.99 fps`) is draw-call bound by 60 individual locker plate/number `CanvasTexture` meshes (`111` draws, `474` with corridor open); `tunnel` (`7.50 fps`) renders the entire `MatchGround` stadium + tunnel + corridor simultaneously (`323` draws, `304,640` tris).

## 2026-12-16 · Speed Step 4: Load-time & memory profiling + safe optimizations (`gemini/speed`)
- Changed: src/dev/perfMark.ts, src/dev/perfProbe.ts, src/render3d/modelLoader.ts, src/club3d/clubAssets.ts, src/club3d/roomCollision.ts, src/club3d/ClubScene.ts, src/club3d/ClubSpacesCanvas.tsx, src/App.tsx, docs/PERF.md, docs/DECISIONS.md, docs/PROGRESS.md, docs/screens/perf/step4/*.png
- Ran:
  - `node node_modules/prettier/bin/prettier.cjs --write ...`: PASS
  - `node node_modules/typescript/bin/tsc --noEmit`: PASS (0 errors)
  - `node node_modules/vitest/vitest.mjs run --minWorkers=1 --maxWorkers=2`: PASS (62/62 files, 414/414 tests)
  - Visual verification (`docs/screens/perf/step4/{title-after,office-after-freed,dressing-after-freed}.png`): PASS — 3D title backdrop renders cleanly; office and dressing room textures are 100% intact after `warmup:cpu-textures-freed:310`.
  - Load & memory measurements (`1920x1080`, `Auto -> Low`, Intel HD 520, Edge headless GPU):
    - Cold Title FCP: `1,464 ms` (baseline) -> `780 ms` (Step 4 before) -> **`320 ms`**
    - Cold Title menu interactive: `5,544 ms` -> `3,817 ms` -> **`1,981 ms`**
    - Cold Title 3D backdrop ready: `90,695 ms` -> `33,308 ms` -> **`17,086 ms`** (`5.3x` faster)
    - Cold `Continue -> club walkable`: `82,014 ms` -> **`15,405 ms`** (`5.3x` faster; meets `<= 20 s` goal)
    - Warm `Continue -> club walkable`: `91,689 ms` -> **`6,552 ms`** (`14x` faster; under `10 s`)
    - Cold Direct Hub (`office`) walkable: `33,169 ms` -> **`25,317 ms`** (Phase 1 models `13.62 s -> 7.56 s`)
    - KTX2 transcodes across all 7 club rooms: `297` -> **`204`** (`-93` duplicate shared-texture transcodes)
    - Cold `Continue -> club walkable` browser memory: **`1,093.3 MB` WS / `1,097.3 MB` Private** (meets `< 1.2 GiB` goal; down from `1,443–1,960 MB`); post-Phase-2 JS heap dropped `274.7 MB` -> **`130.7 MB`** (`1,317.6 MB` WS / `1,399.9 MB` Priv total after all 7 rooms warm up).
- Notes:
  - Added dev-only (`import.meta.env.DEV` + `?perf=1`) timing spans (`src/dev/perfMark.ts` + `perfProbe.ts` `recordSpan`/`getSpans`) covering download, GLB parse, KTX2 transcode, Rapier WASM + collision build, texture GPU upload, offscreen shader compile/draw, Phase 1 end, title ready, and loading curtain lift; full breakdown recorded in `docs/PERF.md` §8.
  - Deferred club init, Rapier collision builds, and `warmUp()` off the Title screen, moved `prefetchClub()` to sequential 1-worker execution after `title:ready-shown` (or Phase 1 end), capped `KTX2Loader` workers at `min(2, hardwareConcurrency)`, deduplicated shared KTX2 URLs in `modelLoader.ts`, and freed CPU-side `CompressedTexture.mipmaps` after Phase 2 completes (with `evictFreedModelCaches()` on `ClubScene.dispose()`).

## 2026-12-16 · Speed Step 5: Final before/after benchmarks, PERF.md update, and production checks (`gemini/speed`)
- Changed: docs/perf/after-*.json (73 files), docs/PERF.md, docs/PROGRESS.md
- Ran:
  - Full `docs/PERF.md` "After" suite (`1920x1080` and `1280x720`, `Auto -> Low` and `Medium`, plus visible `1.5x`-scaled desktop window runs) saved under `docs/perf/after-*.json`:
    - **Club `1920x1080 Auto`:** `boardroom` **`55.87 fps`**, `office` `30.12 fps`, `press` `30.21 fps`, `exterior` `29.94 fps`, `training` `30.03 fps`, `exterior-matchday` `29.76 fps`, `corridor-walk` `20.12 fps`, `dressing` `14.93 fps`, `tunnel` `9.60 fps` (2.4x–3.8x faster than baseline across every room except `tunnel`; JS heap halved from `302–322 MB` to `131–165 MB`).
    - **Club `1280x720 Auto`:** 9/10 rooms locked at **`59.17–59.88 fps`** (`office`, `press`, `boardroom`, `exterior`, `training`, `exterior-matchday` with `0` hitches > 50 ms); `dressing` `30.30 fps` (7.1x faster than baseline `4.26 fps`).
    - **Club `Visible 1.5x Auto` (`1275x646`):** `office` **`58.48 fps`**, `dressing` **`59.17 fps`**, `exterior` `31.95 fps`, `corridor-walk` `20.58 fps` (5.15x faster than baseline `4.00 fps`).
    - **Match `1920x1080 Auto`:** `goal` **`55.56 fps`**, `default`/`key`/`ext`/`full`/`broadcast`/`rain` **`29.67–30.30 fps`** (2x faster than `15 fps` baseline; memory **`1,079.1 MB WS / 764.6 MB Priv`** — under 1.2 GiB); **`1280x720 Auto`**: 6/8 scenes at **`57.80–59.52 fps`** (`1,180.2 MB WS / 881.6 MB Priv`).
    - **Match `Visible 1.5x`:** `default` **`29.94 fps`** on `Auto` (3.5x faster than baseline `8.53 fps`) and **`15.06 fps`** on `Medium` (1.77x faster).
  - `node node_modules/typescript/bin/tsc --noEmit`: PASS (0 errors)
  - `npm run build`: PASS (built in 35.33 s)
  - Production tree-shake grep (`__TOUCHLINE_PERF_PROBE_V1__|startPerfProbe|perfProbe|perfRecordSpan|warmup:cpu-textures-freed|title:ready-shown|loading:curtain-lifted` in `dist/assets/*.js`): PASS (**0 matches**)
  - `node node_modules/vitest/vitest.mjs run --minWorkers=1 --maxWorkers=2`: PASS (62/62 files, 414/414 tests)
- Notes:
  - Added Section 9 ("After — Final Side-by-Side Before/After Results") and updated OpenGame verdict table to `docs/PERF.md`.
  - Branch `gemini/speed` is ready for Claude's review (no push, no merge).

## 2026-12-16 · Title screen cast & plaza path polish (`gemini/speed`)
- Changed: src/club3d/titleLook.ts, src/club3d/ClubSpacesCanvas.tsx, docs/PROGRESS.md
- Ran:
  - `node node_modules/prettier/bin/prettier.cjs --write src/club3d/titleLook.ts src/club3d/ClubSpacesCanvas.tsx`: PASS
  - `node node_modules/typescript/bin/tsc --noEmit`: PASS (0 errors)
  - `node node_modules/vitest/vitest.mjs run tests/club3d --minWorkers=1 --maxWorkers=2`: PASS (8/8 files, 58/58 tests)
  - Visual verification (`tools/.cache/title_check_final/{wide-0..4,staff-mascot-0..1,entrance-photo-0..1,retargeted-walk-0..2,pitchside-mgr-walk-0..1}.jpg`): PASS — all 9 walkers + 3 stationary animated staff/mascot render with real rigged Meshy characters, natural retargeted walk cycles, grounded road-to-plaza curb heights, and zero bench/bin/bollard/statue clipping.
- Notes:
  - Replaced the 9 dark-tinted bald `coach.glb` clones and boxy `BoxGeometry` scarves in `titleLook.ts` with the full cast of rigged 28-joint Meshy models (`pitchside/coach.glb`, `pitchside/manager.glb`, `pitchside/ballboy.glb`, `pitchside/groundsman.glb`, `pitchside/steward.glb`, `pitchside/photographer.glb`, `pitchside/mascot.glb`, plus 1 untinted `coach.glb`).
  - Added `retargetWalkClip()` (quaternion-only bone tracks + hip-height-scaled `Hips.position`) so every Meshy pitchside character walks with its own proportions and planted feet, plus `frontGroundY(z)` for smooth road (`0.02 m`) to Yorkstone plaza (`0.10 m`) curb transitions, and re-routed all 9 paths strictly through clear bollard midpoints around the bins, benches, statue island, lamps, and kiosk.
  - Also enabled `prefetchClub()` during `mode === 'held'` (New Game / Board Meeting) in `ClubSpacesCanvas.tsx` for smoother club-entry progress.

## 2026-12-16 · Realism, grounding, tunnel/dressing speed & 3D-to-2D seam pass (`gemini/speed`)
- Changed: src/club3d/rigUtil.ts, src/club3d/roomCollision.ts, src/club3d/people.ts, src/club3d/groundsModel.ts, src/club3d/trainingDrill.ts, src/club3d/officeModel.ts, src/club3d/roomModel.ts, src/club3d/pressModel.ts, src/club3d/titleLook.ts, src/club3d/teamBus.ts, src/club3d/dressingModel.ts, src/club3d/tunnelModel.ts, src/render3d/stadium.ts, src/club3d/ClubScene.ts, src/club3d/rooms.ts, src/club3d/SurfacePanel.tsx, src/ui/components/Modal.tsx, docs/PROGRESS.md
- Ran:
  - `node node_modules/prettier/bin/prettier.cjs --write ...`: PASS
  - `node node_modules/typescript/bin/tsc --noEmit`: PASS (0 errors)
  - `node node_modules/vitest/vitest.mjs run --minWorkers=1 --maxWorkers=2`: PASS (62/62 files, 414/414 tests)
  - GPU visual & benchmark verification (`tools/.cache/realism_check/`, `tools/.cache/realism_check_v2/`, `tools/.cache/realism_check_final/`):
    - **Tunnel `1920x1080 Auto`:** **`29.94 fps`** deep in tunnel (`p50=33.4 ms`, `p95=35.6 ms`, `95` calls, `104,706` tris) and **`24.27 fps`** near mouth (`104` calls, `95,542` tris) — **3.1x faster** than `9.60 fps` (`323` calls, `304,640` tris) with zero visible pop-in.
    - **Dressing `1920x1080 Auto`:** Locker atlas + merged shirts eliminated 58 `CanvasTexture`s and reduced draw calls from `111` (up to `474`) to **`82`** with crisp locker names/numbers verified close-up; steady-state 1080p stays `14.95 fps` (`p50=66.9 ms`) because `dressing.glb`'s two Poly Haven plastic crates (`static_plastic_crate_01`) account for `36,640` of the room's `71,586` triangles (noted for Claude's asset pass).
    - **3D→2D Seam:** Confirmed crisp Wall TV & Desk Tablet reflections, vignette framing, and click-outside-on-room-margin exit (`isFocused: false, coachVisible: true`, zero head-clip flash).
- Notes:
  - **Cast & Living Props:** Replaced blocky `models/manager.glb` in `people.ts` and bald `models/coach.glb` + box vest/scarf/camera clones in `groundsModel.ts` with real rigged 28-joint Meshy `pitchside/*.glb` characters (`steward`, `photographer`, `groundsman`, `coach`, `manager`, `mascot`) playing native clips via `AnimationMixer`s; added Training Pitch Groundsman, Press Room TV Camera Operator + pulsing red broadcast tally LEDs, Tunnel Steward beside the pitch apron, animated club-colour flags at the Gatehouse and Training Entrance, and real-time ticking office clock hands.
  - **Grounding:** Added shared low-cost radial floor contact shadows (`rigUtil.ts`) across the coach, club NPCs, title plaza cast, exterior cast, training drill, movable room chairs, parked vehicles, and team bus so `Auto (Low)` (dynamic shadows off) stays visually planted.
  - **Performance:** Batched Dressing Room's 30 locker plates, 30 shirt numbers, and ~120 active shirt parts into 2 shared atlas textures + 4 merged meshes; added named stand/corner/pylon groups & instanced roof trusses in `stadium.ts`, geometric sightline occlusion culling in `tunnelModel.ts`, and `z > 19` tunnel grass gating in `ClubScene.ts`.
  - **3D→2D Seam:** Made non-mesh focus camera eases framerate-independent (`0.48–0.52 s` in, `0.42 s` out), delayed coach visibility on focus exit until camera clears the head (`exitLerp >= 0.28`), fixed `desk_hub`'s `surfaceId` (`screen_desk`), added diegetic TV/board screen reflections and click-outside-to-step-back in `SurfacePanel.tsx`, and refined `Modal.tsx` backdrop vignette.

## 2026-12-16 · Live 3D Interactive Stations & Match Realism (`gemini/speed`)
- Changed: src/club3d/ClubScene.ts, src/club3d/ClubSpacesCanvas.tsx, src/club3d/SurfacePanel.tsx, src/club3d/dressingModel.ts, src/club3d/roomCollision.ts, src/club3d/surfaces/SurfaceManager.ts, src/club3d/surfaces/TacticsBoard.ts, src/club3d/surfaces/TacticsTable3D.ts, src/render3d/MatchScene.ts, src/render3d/ball.ts, src/render3d/cameras.ts, src/render3d/choreographer.ts, src/render3d/playerRig.ts, src/render3d/players.ts, src/render3d/turfSpray.ts, src/ui/screens/SquadScreen.tsx, src/ui/screens/TacticsScreen.tsx, tests/render3d/render3d.test.ts, docs/PROGRESS.md
- Ran:
  - `node node_modules/prettier/bin/prettier.cjs --check ...` (18 files): PASS
  - `node node_modules/typescript/bin/tsc --noEmit`: PASS (0 errors)
  - `node node_modules/vitest/vitest.mjs run --minWorkers=1 --maxWorkers=2`: PASS (62/62 files, 414/414 tests)
  - `npm run build`: PASS (`tsc --noEmit && vite build` in 17.58s, main chunk `218.31 kB` gzip)
  - `git diff --check`: PASS
  - Live Edge GPU visual & interactive verification (`tools/.cache/stations_match_check/`, 0 console/page errors):
    - **Tactics 3D (`1280x720` & `1920x1080`):** Inspected `tactics-3d-{initial,selected,swapped,1080}.jpg`, `tactics-2d-toggle.jpg`, `tactics-exit-office.jpg` — 11 starter + 7 bench 3D pawns, defensive line/press/chevron overlays, compact non-overlapping bench chips, right-side-up `BENCH`/`INJURED` board UVs, click-select Player File, click-swap, `2D Board` toggle, and `Esc` return to free roam all verified.
    - **Squad 3D (`1280x720`):** Inspected `squad-3d-{initial,gk,rot1,rot2}.jpg`, `squad-exit.jpg` — rigged `player.glb` showcase stands clear of `THE SQUAD` panel with full boots & contact shadow visible, swaps kit/GK gloves on clicking Brierley, and rotates smoothly on drag.
    - **Training 3D (`1280x720`):** Inspected `training-3d-0.jpg`, `training-3d-1.jpg` — live 9-player rondo drill, ball, cones, and `LIVE SESSION · PITCH 1 RONDO` pill sit cleanly above the docked Training panel.
    - **Match Realism (`1280x720`):** Inspected `match-{kickoff,rain,goal-0,goal-1,replay}.jpg` — player height scaling (`heightCm`), GK gloves, captain armband, height-scaled soft-penumbra ball shadow, broadcast velocity-ahead lead & goal push-in, and dismayed conceding-defender poses verified.
- Notes:
  - Fixed TypeScript/contract mismatches (`heightCm`, `foot`, `FormationSlot.anchor`, `tactics.bench`, `POST` event type), added `PlayerRig.dispose()` + `resetFeet()` cleanup on showcase switches, and updated `tests/render3d/render3d.test.ts` to match the wider soft-penumbra ball shadow.
  - Fixed StrictMode-safe deterministic `screen_table` `Float32Array` UVs in `SurfaceManager.ts` (avoiding double 180° flips across shared geometry and `Uint16Array` quantization).

## 2026-12-17 · Title plaza: remove squatting photographer (`gemini/speed`)
- Changed: src/club3d/titleLook.ts, docs/PROGRESS.md
- Ran:
  - `node node_modules/prettier/bin/prettier.cjs --write src/club3d/titleLook.ts`: PASS
  - `node node_modules/typescript/bin/tsc --noEmit`: PASS (0 errors)
  - `node node_modules/vitest/vitest.mjs run tests/club3d --minWorkers=1 --maxWorkers=2`: PASS (9/9 files, 62/62 tests)
  - `git diff --check`: PASS
  - Live Edge GPU capture (`tools/.cache/title_check_clean/title-clean.jpg`, `1280x720`, 0 console/page errors): visually verified the clean plaza without the crouching photographer.
- Notes:
  - Removed the `pitchside/photographer.glb` load and stationary `Shoot` pose beside the statue island in `titleLook.ts` (which read as an awkward mid-air squat from the title camera), keeping the walkers, welcome steward, and mascot intact.

## 2026-12-18 · Claude session: touchline coach, sound, subs, crowd (where we stopped)
- Commits on main (local, **not pushed**): 35a25cd (Low crowd fuller), 42c5b9b (new crowd artwork). Everything before them is pushed (up to dfc954f).
- Done today:
  - Walk-through doors + front lobby; squad in tracksuits off the bus, kit in the dressing room (folded tracksuits on the bench).
  - ElevenLabs sound: 51 crowd/kick/whistle/footstep/door/room sounds, compressed by `tools/compress/audio_slim.py`, lazy loaded (2.9 MiB). Fixed: the engine had never found any sound file.
  - Office + boardroom windows upright.
  - Coach on the touchline: his own body in the technical area, touchline camera, shout yourself or send Theo (Tab), clipboard while the T panel is open, crowd mood (chip + loudness + a small focus effect), fourth official with the sub board. Encourage / Demand More now actually affect the engine.
  - Subs seated in the dugouts in tracksuit jackets (`render3d/dugoutSubs.ts`).
  - Crowd on Low: ~4,000 fans packed into the front rows instead of 2,000 spread thin.
  - New crowd artwork: 5 Meshy reporters baked into the 13 crowd poses (sheet 9 -> 14 people; Femi dropped, his rig is broken at the legs), everyday coats, fewer scarves, no dark outlines. No Meshy credits spent.
- Checks: tsc clean, 458 tests pass, Low fps unchanged within noise (~26-29 median on the HD 520).
- Pictures in Downloads: `touchline-*.png`, `dugout-subs-tracksuits.png`, `crowd-low-*-closeup.png`, `crowd-new-artwork*.png`, `crowd-sheet-reporters.png`.
- Next:
  1. Push 35a25cd + 42c5b9b (ask the user first).
  2. User to listen to the sounds in a match and in the club.
  3. User to confirm the Friday "Head home for the night" car flow works.
  4. Final `opengame check --build` (assets ~52 MiB, check whether the lazy audio counts toward the 50 MiB), then deploy and enter the jam with the user's approval. Entries close 18 Dec 23:59 PT.

## 2026-12-19 · Playtest round 2, voices and music, sounds wired, opposition orders fixed, pre-deploy checks (Claude)
- Commits on main: ae63db7 … 1bf8f86 (playtest round 2 was pushed at 3d5c998; the 7 commits after it are not pushed yet).
- Changed (main areas): src/club3d/ (ClubScene, pressPeople, squadPeople, staffPeople, trophyCabinet, groundsModel, fanReactions, officeModel, matchdayHum, tunnelModel, titleLook, surfaces/tacticsPhase), src/audio/ (voiceAccent, voPaths, voiceQueue, engine), src/core/match/engine.ts, src/ui/screens/ (MatchScreen, Match/OrderCourier, TacticsScreen, SquadScreen, HubScreen, WeekSummaryScreen, ConversationModal, BoardMeetingScreen, SackedScreen, SeasonEndScreen, ClubScreen), src/state/store.ts, src/ui/components/ (ScreenTransition, BoardSummonsModal), tools/eleven/ (vo.py, voices.json, music.py, music.json, cue.py, commentary_v3.py), tools/compress/audio_slim.py, public/assets/audio/, public/asset-manifest.json, tests (orderCourier, voiceAccent, voPaths, oppTargets).
- Ran:
  - `tsc --noEmit` PASS
  - `vitest run`: 483 tests PASS
  - `vite build` PASS (run it from the `C:\` path: the lowercase `c:` path breaks Vite's HTML proxy on Windows)
  - `opengame check dist`: ok, no blockers (size warning, 57 missing-file warnings that are false: sounds are found through the asset manifest)
  - `npm run calibrate`: baseline all PASS; 4 tactics checks just outside their bands (see below)

### Playtest round 2 (all fixed)
- Press room: questions only on Friday evening and only once he is seated; the camera sits between the coach's and the player's heads facing the reporters; he walks round the top table (no more walking through it), hands rest on the table; standing up is by key (E or F, not WASD) with a confirm while a conference is live; reporters open the door and leave down the corridor; photographers hold real cameras.
- Outside: the plaza photographer has a stool; fans turn, clap and cheer the coach; 14 more matchday fans; turnstiles open and lit with gate numbers; "PLAYERS' ENTRANCE" sign.
- Corridor on matchday: steward, an official and the CEO walking (CEO leaves the boardroom).
- Tunnel line-up only after the team talk; the matchday dressing room comes alive (stand, clap, loosen up) and empties after the talk.
- Dressing room: all 8 bottles moved off the squad board (three.js strips the dot from node names, so `live_bottle.001` is `live_bottle001`).
- Office coat hung on its stand; groundsman on Monday and Wednesday only.
- Opponent report scrolls and has a Back button, with real names and notes from the opponent's style.
- 3D tactics table follows the with/without-ball tab (`surfaces/tacticsPhase.ts`).
- Trophy cabinet: glows when he is near, E opens the doors, ← / → pick each piece with a caption of what was won.
- Club menu at the top edge, also on the desk tablet (the dock is gone).
- Week summary on the office TV: "Stars of the matchday" with the best player walking up to the screen.
- Squad screen: the room's other players are hidden while it is open (no one seen twice); ← / → step through the squad; the wandering player no longer walks up to the coach (his errands were by the squad board).

### Match
- Order courier (`Match/OrderCourier.tsx`): a tactics change shows a card on the right edge, filling over the 30 match seconds it takes to reach the players, then "The players have it".
- **Opposition orders never worked before.** The board saved targets as `opp_<slot>`, the engine compared real player ids, so nothing matched. The engine now resolves them at kick-off and on change (`resolveOppTargets`, test `oppTargets.test.ts`). The board tags now sit on the right player and stack when he has several orders.

### Voices and music (ElevenLabs)
- 1,938 voice lines in all. Commentary on `eleven_v3` with emotion tags by event and intensity (`tools/eleven/cue.py`: shouting goals, gasps at misses, excited dribbles and tackles); everything else on `eleven_flash_v2_5`.
- Voices: Nathaniel as Callum (commentary), Alice as Nadia (co-commentary), Mike (coach, Northern English), Sean as Theo (Scottish), Michelle C as the owner, Chris (physio), Lily / George / Daniel as the three reporters.
- Player lines are recorded once per accent group and picked by nationality (`src/audio/voiceAccent.ts`): English (Ali), Scottish/Irish (Jamie), West African (Chinedu), Brazilian/Iberian (Gustavo), French (Nicolas), Dutch/German/Danish (Domi).
- Music: `title_theme` (75 s), `menu_loop` (60 s), `season_end` (45 s). Nine UI sounds made.
- Slimmed (`audio_slim.py`): voice mono 24 kHz 48 kbps at one loudness (commentary keeps its loud and quiet lines), music stereo 96 kbps. Audio is 30 MB and loads only when played.
- Credits: 25,691 of 40,000 used (resets 2026-12-30). The first, flat commentary set is kept in the user's Downloads.

### Sounds wired
- Already wired: commentary with player and club names, coach team-talk lines, music.
- Added: player lines in their accent (conversations); reporters ask and the coach answers in the press room; Theo's "Gaffer!" when advice pops up (40 s gap), his half-time and full-time openers, and a greeting when the coach first walks into the office each day; the owner at the job interview, budget asks, summons, season verdict and sacking (`voiceQueue.speakClubSet`); UI sounds on toasts and screen changes; club sounds (shutters, mic tap, chair creaks, lockers, car door, phone buzz, knock, matchday crowd hum).
- Code taken from Duet's `duet/voice-music` branch: `voPaths.ts`, the voice queue's line helpers, conversation voices, credits wording, the manifest path test. Its edits to the audio tools and voice map were not taken; the branch is superseded.
- Not wired (no screen shows these lines yet): physio lines, most of Theo's other club lines, training one-to-ones.
- Nobody has listened to the wired sounds in the game yet.

### Engine check
- Baseline over 500 matches: 2.46 goals a game; home 43% / draw 28% / away 29%; shots, passes, fouls, cards, penalties, offsides and injuries in range; strength gaps win by the right amounts; 12 ms per match.
- Tactics checks pass except four just outside their bands: two "no dominant choice" checks (6.8 and 7.4 points vs 6), pressing roles' ball wins (+29% vs +30%), stepping-out centre-backs' through balls conceded (+62.5% vs +60%). Left as is before the deploy.
- Factors the engine ignores or barely uses: derby (flag passed, never read), morale (shooting only), weather (rain only touches passing).

### Size
- Build 84 MB in all; about 33 MB has loaded by the time the title is up and the club rooms are in (measured on the built game). Match models load at the match, audio when played. The 50 MB figure is the target before the first playable frame; the hard limit is 4 GiB.

### Open
- Push the 7 commits, deploy to OpenGame and enter the jam (each needs the user's approval). Entries close 08:59 WAT, 19 Dec.
- Not seen on screen (captures hang on `?state=md8`): the squad view changes, the opposition tags, the order courier.
- Loaders during onboarding pauses: waiting on the user to say which moment.
- 3D desk (phone, hub and scouting on the desk) was planned last; not started.
