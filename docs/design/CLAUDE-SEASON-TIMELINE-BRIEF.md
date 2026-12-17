# Touchline — Start-to-Finish Season Timeline, Interconnected Systems & Meshy/Blender Asset Brief

**Prepared for:** Claude (Design, 3D Assets, Scene Dressing & Narrative Polish) + Engine Execution
**Date:** 17 December 2026
**Scope Lock:** **Club Grounds Only** (`exterior`, `corridor`, `office`, `boardroom`, `dressing`, `press`, `training`, `tunnel`, plus `MatchScene`). **Coach's `home` and `town` are explicitly out of scope for now.**
**Core Rules:**
- `src/core/**` stays pure (no DOM, React, Three.js, audio, `Date.now()`, or `Math.random()`). Use `createRng(deriveSeed(...))`.
- All gameplay/balance numbers belong in `src/config/balance.ts`.
- All assets load through `src/assets/registry.ts` (`assetUrl(...)`), keeping procedural fallbacks intact.
- Follow `docs/design/ART-DIRECTION.md`: grounded British floodlit football realism, matte materials, zero baked text/logos inside generated models/textures (the game draws text via `CanvasTexture`).

---

## 0. Current Codebase Audit (What Exists vs Partial vs Missing)

| Feature / Beat | Status | Exact Codebase Anchor & Reality |
|---|---|---|
| **Career Start / Job Offer** | Partial (2D only) | `src/core/game/newGame.ts` starts at `phase: 'BoardMeeting'`. `src/ui/screens/BoardMeetingScreen.tsx` renders a 2D letter over dark backdrop; clicking Accept advances directly to `Preseason`. No 3D boardroom signing or Day-0 press unveiling. |
| **Player Signings & Transfers** | Partial (Mid-season only) | `src/core/transfers/transfers.ts` runs 3-round windows (bids, counters, contracts, squad roles, scouting queue, 1.1× Deadline Day). In `src/core/game/advance.ts`, `TransferWindow` only triggers after MD9 — Preseason jumps straight to MD1 with no active Preseason window and no player-unveiling beat. |
| **Matchday Tunnel & Walkout** | Partial (Tunnel only) | `src/club3d/ClubScene.ts` has Team Bus arrival; `src/club3d/tunnelLineup.ts` already lines up 6 players per side in the tunnel (`Wait`/`Loose`/`Clap`). **Missing:** pitch walkout onto the grass, opposing line-up, and pre-match handshakes in `src/render3d/MatchScene.ts`. |
| **Time & Weekly Flow** | Partial (4 Lighting Beats) | `src/club3d/timeOfDay.ts` has 4 discrete beats (`monday_morning`, `wednesday_afternoon`, `friday_evening`, `matchday`), not a ticking clock. Logic advances week-to-week via `PreMatch` → `Match` → `PostMatch` → `WeekSummary`. |
| **Training & Physio Load** | Exists | `src/core/game/advance.ts` builds Theo Vance's weekly schedule, updates tactical/set-piece familiarity, condition/fatigue, and triggers Sam Oduya's overload memo (`requiresAction: true`). |
| **Form → Morale → Cohesion → Tactics** | Partial (Spine Exists) | `src/core/game/advance.ts` stores ratings & 5-match `form`; `src/core/club/clubDepth.ts` derives Top 3 leaders, weekly cohesion (`-6..+6`), 10% non-leader morale pull toward leaders, and `(cohesion - 50) / 1000` in-match tactical execution. **Missing:** single-player terrible ratings (`< 5.8`) directly hitting fan mood, headlines, tactics confidence, or Director summons. |
| **Office Phone & Player Talks** | Partial (Prop + Logic Unlinked) | `src/core/player/conversations.ts` triggers `training_well`, `playing_time`, `unhappy`, `contract`, `praise` (max 1/wk). `src/club3d/officeModel.ts` already blinks `live_phone_light` when `activeConversation` or an action inbox item exists, and toggles `live_letter` at `boardConfidence < 35`. **Missing:** clickable/E-interactable `office_phone` hotspot in `src/club3d/rooms.ts` and red-alert Director summons. |
| **Casual Club NPC Chats** | Missing (Visual only) | `src/club3d/staffPeople.ts` spawns Theo, Chairman, CEO, Steward, Groundsman; `src/club3d/talkScenes.ts` (`TalkSceneManager`) plays voiced/captioned beats — roaming NPCs have no `E` interaction yet. |
| **Cup Competition** | Missing | Strictly 10-club, 18-matchday Meridian League double round-robin. No knockout bracket, extra time, or penalties. |
| **Injuries, Doping & FA Board Cases** | Partial (Internal only) | Injuries (overload, in-match knocks, rush-back breakdown, 3% warmup scare) exist. `src/core/people/incidents.ts` has 4 internal incidents (`sent_off`, `bust_up`, `press_mouth`, `late_training`) + 6-week consistency rule. **Missing:** external League/FA Tribunal cases (doping/recreational substance ban, conduct/betting charge, manager touchline ban). |
| **Monthly Awards (POTM / MOTM)** | Missing | `computeSeasonEnd()` and `src/ui/screens/SeasonEndScreen.tsx` only award end-of-season prizes at MD18 (`live_trophy_shield` for Manager of the Season in `officeModel.ts`). |
| **League / Cup Title Celebration** | Missing (2D recap only) | `SeasonEndScreen.tsx` plays a 5-step 2D broadcast recap (`table` → `awards` → `numbers` → `verdict` → `share`). No 3D pitch trophy lift, podium, confetti/pyro, or dressing-room celebration. |

---

## 1. Canonical Start-to-Finish Season Timeline (Day 0 → Finale)

### Time & Pacing Model: Hybrid Weekly Beat + Soft Objective + Free Roam
Do **not** use a real-time ticking GTA countdown clock (punishes tactical planning and scouting) and do **not** hard-lock room doors behind rigid linear quests. Use the 4 club beats already defined in `src/club3d/timeOfDay.ts`:

1. **`monday_morning` — Fallout, Medical & Discipline/Awards:**
   - Review match report, physio overload alerts, League/FA rulings, and Monthly Awards.
   - If a Player Conversation or Chairman Summons is queued, the office desk phone lights/rings and the compact **Club Agenda** pill points you to your desk phone or Boardroom.
2. **`wednesday_afternoon` — Training, Transfers & Squad Pulse (or Floodlit Cup Midweek):**
   - Training Pitch schedule & drills, Pre-Season/Mid-Season transfer rounds, casual staff/player club chats (max 2 mechanical boosts/week), and **Meridian Cup** midweek knockout ties.
3. **`friday_evening` — Tactics, Set Pieces & Pre-Match Press:**
   - Lock XI, formation, and corner/set-piece routines on the Office Tactics Table or Dressing Room Brief Board.
   - When `shouldTriggerPreMatchPress` is true (Opening Day, Derby, Bad Run, Title Decider, Cup SF/Final, New Signing), journalists populate the Press Room (`pressPeople.ts`).
4. **`matchday` — Bus Arrival → Dressing Room → Tunnel → Pitch Walkout & Handshakes → Match → Post-Match:**
   - Team Bus drops squad → Dressing Room team talk → Tunnel Lineup (`tunnelLineup.ts`) → Pitch Walkout & Handshakes → 3D Match → (If Title/Cup won: 3D Trophy Lift) → Post-Match Dressing Room & Press → `WeekSummary`.

Free room roaming stays open across the club at every beat; pressing **Continue / Advance Beat** (or completing the mandatory anchor action for that beat) advances the week cleanly.

---

### Act 0: Day 0 — Arrival, Signing & Unveiling

1. **Club Selection (`NewGame`):** Pick Meridian League club, Manager Name, seed, tutorial toggle (`src/core/game/newGame.ts`).
2. **Boardroom Contract Signing (`BoardMeeting` — 3D Upgrade):**
   - Spawn seated/standing inside 3D `boardroom` (`seat_board`) across from **Chairman & CEO** (`staffPeople.ts`).
   - Review Season Expectation, Transfer & Wage Budgets, and select opening stance (*Ambitious*, *Balanced*, or *Build & Develop* — sets starting `boardConfidence` vs `fanMood` sensitivity).
   - Signing advances to `UnveilingPress` (replaces jumping silently to `Preseason`).
3. **Unveiling Press Conference (`UnveilingPress` — NEW Phase):**
   - Objective guides coach from Boardroom → Corridor → Press Room (`seat_top_table`).
   - `pressPeople.ts` (Femi, Joe, Priya) ask **3 Day-0 questions**:
     1. *Board Target & Ambition* (sets supporter hype vs expectation pressure).
     2. *Tactical Identity* (nudges squad tactical alignment & initial morale).
     3. *Transfer Window Intent* (excites fans for new signings vs reassures current starters).
   - Prints Day-0 headline onto `officeModel.ts` front-page newspaper (`drawPaper`). Instantly skippable via `Space`/`Esc`.
4. **Pre-Season Hub (`Preseason`):**
   - **Office Orientation:** Theo Vance greets coach at `office` desk & tactics table.
   - **Dressing Room Meet-the-Squad:** Inspect `screen_squad_board` and run optional First Team Meeting (`+2..+5` starting cohesion).
   - **3-Round Pre-Season Transfer Window (NEW — reuses `TransferWindow` engine):**
     - Scout shortlist, bid, negotiate wages/roles before MD1.
     - **New Signing Mini-Unveiling:** Any `Starter`/`Star` arrival updates Dressing Room shirt lockup, prints a press headline, adds `fanMood +4`, and flags positional rivals for heightened playing-time watch.
   - **First Training Calibration:** Set training schedule & tactics, then select **Kick Off Season (MD1)**.

---

### Acts 1–3: Complete Season Calendar (18 League MDs + 4 Cup Rounds + 4 Monthly Awards)

| Calendar Point | League Competition | Meridian Cup (Wed Midweek) | Milestones, Transfers & Governance |
|---|---|---|---|
| **Pre-Season** | Prep & Calibration | — | 3D Boardroom Signing → Unveiling Press → Squad Meet → 3-Round Summer Window |
| **MD 1** | Opening Day | — | `OPENING_DAY` Press (`press.ts`), first Matchday Walkout & Handshakes |
| **MD 2–3** | League | — | Early form trends, first fatigue/overload checks, initial player knocks |
| **MD 4** | League | **Cup Round 1** (16 teams: 10 League + 6 guest lower-tier clubs) | **Month 1 Awards:** Player & Manager of the Month |
| **MD 5–7** | League | — | Sacking floor active from MD6 (`boardConfidence < 12`); red desk phone warning calls if `< 40` |
| **MD 8** | League | **Cup Quarter-Final** (8 teams) | **Month 2 Awards:** Player & Manager of the Month |
| **MD 9** | Midpoint | — | **Mid-Season Board Review** (Red Desk Phone → Boardroom) + **3-Round Mid-Season Transfer Window** |
| **MD 10–12** | League | — | New signing integration, promised-minutes deadlines, winter injury/discipline pressure |
| **MD 13** | League | **Cup Semi-Final** (4 teams) | **Month 3 Awards:** Player & Manager of the Month + Title/Relegation Run-In tag |
| **MD 14–16** | League | — | Derbies, 6-pointers, heightened fan/press volatility, potential FA Tribunal peak |
| **MD 17** | Penultimate | **Cup Final** (Showcase between MD17 & MD18) | **Month 4 Awards** + **Cup 3D Trophy Lift** (if won) |
| **MD 18** | Final Day | — | **League 3D Title Celebration** (if 1st) → `SeasonEndScreen` 5-step recap / Board Verdict |

---

### Matchday Sequence (Zero-Overlap Chain inside `Matchday`)
1. **Team Bus Arrival (`exterior`)** — Skippable arrival in `ClubScene.ts`.
2. **Dressing Room (`dressing`)** — Brief board check + Pre-Match Team Talk (`TalkSceneManager`).
3. **Tunnel Lineup (`tunnel`)** — Existing 6-per-side lineup in `tunnelLineup.ts` + referee with match ball.
4. **Pitch Walkout & Handshakes (`MatchScene.ts` — NEW 8–12s skippable intro):**
   - Two columns jog/walk from tunnel to halfway touchline.
   - Line walks past opposing XI with synchronized arm-reach handshakes (`HandShake` / procedural blend).
   - Captains meet referee for coin toss, then players split to kickoff positions. `Space`/`Click` skips straight to whistle.
5. **3D Match (`MatchScene`)** — Tactics, touchline shouts (delayed if manager serving `fa_touchline_ban`), subs, in-match `KNOCK` choices, and Cup **Extra Time + Penalty Shootout** if tied after 90'.
6. **Full-Time / 3D Trophy Celebration (Title Clinched or Cup Final Won):**
   - Skippable 12–15s on-pitch ceremony: halfway podium rises, captain lifts `league_cup.glb` or `meridian_cup.glb`, squad celebrates (`Celebrate`/`Clap`), club-colored confetti & pitchside pyro fire, floodlights sweep.
   - Followed by optional Dressing Room champagne beat (`champagne_bucket.glb`, Chairman congratulates, `boardConfidence`/`fanMood` → 95+) and permanent placement in the **Club Trophy Cabinet / Office Shelf** before `SeasonEndScreen.tsx` opens.
7. **Post-Match Dressing Room & Press → `WeekSummary`**.

---

## 2. "Everything Affects Everything" Interconnected Systems Spec

```mermaid
flowchart TD
    Perf["Player Match Rating < 5.8"] --> Fan["Fan Mood -2..-4 & Newspaper Spotlight"]
    Perf --> Press["Pre/Post Press: PLAYER_CRITICISM"]
    Press -->|"Defend Player"| MoraleUp["Morale +5 (Fans Skeptical)"]
    Press -->|"Publicly Criticize"| MoraleCrash["Morale -10 & press_mouth Risk"]
    Perf --> Morale["Player Morale -4..-8"]
    Morale --> Leaders["Leader Pull & Cohesion (clubDepth.ts)"]
    MoraleCrash --> Leaders
    Leaders -->|"Cohesion < 45"| BustUp["Training Bust-Up Risk"]
    Leaders --> Exec["In-Match Execution: (cohesion - 50) / 1000"]
    Morale -->|"Morale < 35 or Benched 2+ Games"| PhoneAmber["Desk Phone Blinks Amber (1-on-1 Talk)"]
    PhoneAmber -->|"Manager Choice"| Consist["6-Week Consistency Audit (incidents.ts)"]
    Consist -->|"Unfair Treatment (-4 Cohesion)"| Leaders
    Fan --> Board["Board Confidence Formula"]
    Exec -->|"Results Slip"| Board
    Board -->|"Confidence < 40 or FA Crisis"| PhoneRed["Desk Phone Rings Red -> Boardroom Summons"]
```

### A. Poor Individual Performance Ripple (`rating < 5.8` or 2+ Consecutive Poor Shows)
- **Fans & Media:** Home flop by a `Starter`/`Star` reduces `fanMood` (`-2` to `-4`), triggers a targeted news story + `officeModel.ts` front-page headline, and updates Steward crowd chatter.
- **Press Loop:** Hooks directly into `PLAYER_CRITICISM` in `src/core/game/press.ts`. Publicly backing the player protects morale (`+5`, loyalty `+1`) at minor fan cost; criticizing him placates angry fans briefly (`+2`) while risking `-10` morale and a `press_mouth` outburst (`incidents.ts`).
- **Morale, Leaders & Tactics:** If the struggling player is one of the club's **Top 3 Dressing Room Leaders** (`clubDepth.ts`), his drop pulls teammates downward (`10%` weekly leader pull), dragging Cohesion and reducing live match execution by `(cohesion - 50) / 1000`. Dropping him to alter shape triggers standard formation/role familiarity decay until Wednesday training restores it.
- **Player 1-on-1 (`conversations.ts`):** Benched 2+ games (`playing_time`) or morale `< 35` (`unhappy`) activates `activeConversation`, lighting the office phone **Amber** for a desk conversation (promise minutes, demand training graft, or transfer-list — verified under the 6-week consistency check).
- **Director Escalation:** One poor player rating does **not** trigger a Boardroom summons; **sustained result drops**, a **high-fee signing flopping for 4+ straight starts**, or an **FA Tribunal scandal** drops `boardConfidence` below `40`/`25` and rings the phone **Red**.

### B. Director & Staff Signalling (Office Desk Phone + Sealed Letter + Off-Office Pager)
- Wire `office_phone` as an `E`-interactable hotspot in `src/club3d/rooms.ts` linked to `officeModel.ts`:
  - **Amber slow pulse (`live_phone_light`):** Player waiting outside / Theo tactical urgent note / Physio overload warning.
  - **Red urgent pulse + desk ring SFX:** Chairman / Director summons you to `boardroom` (`boardConfidence < 40`, mid-season review at MD9, FA Tribunal crisis, or Sacking warning `< 25`). Answering plays a short line and pins the Boardroom door.
- Retain `live_letter` (chairman's sealed ultimatum on desk at `< 35`) and show a minimal corner **Club Pager alert** when walking outside `office` so alerts are never missed.

### C. Casual Club NPC Chats (Anti-Farmable Morale & Intel)
- Make roaming NPCs (`staffPeople.ts` + dressing room/corridor players) `E`-interactable via `TalkSceneManager` (`src/club3d/talkScenes.ts`).
- **Anti-Farming Cap:** Maximum **2 mechanical chats per week** (further chats return pure flavor dialogue with zero stat changes).
- **Meaningful Role Effects:**
  - **Dressing Room / Corridor Players:** `+2` personal morale (3-week cooldown per player) + **locker-room leak intel** (warns early about morale cliques or unhappy teammates).
  - **Groundsman:** Next home match pitch/weather read + `+1` club harmony.
  - **Physio (Sam Oduya):** Early knock/fatigue warning before muscle tears happen.
  - **Theo Vance:** 1 tactical counter-note for next opponent.
  - **Steward / Kitman:** Live supporter temperature read.

### D. Injuries, Doping / Drug Bans & External League Board / FA Cases
Keep internal dressing-room incidents separate from external League governance in `src/core/people/incidents.ts`:
- **Track A — Medical (Existing + Connected):** Overload memos, in-match `KNOCK` decisions (`take_off` / `play_on` / `carry_to_ht`), `RushBack` recurrence risk, and 3% warmup scares. Injuries feed fan anxiety and press depth questions.
- **Track B — External League Board / FA Tribunal Cases (NEW, seeded, rare: max 1 per 8 MDs, max 2/season):**
  1. `fa_doping_ban` — Failed anti-doping / recreational substance screen (`4–8` matchday ban). Choices in **Boardroom with Chairman**:
     - *Accept ban & suspend internally* → Board Ethics `+5`, Fan Respect `+3`, player out for full term.
     - *Appeal via club counsel* → Costs `£75,000`, `45%` chance to halve ban; failed appeal incurs extra press/fan hit.
     - *Terminate / Transfer-list immediately* → Squad Cohesion `-6`, Board Ethics `+8`, wage relief.
  2. `fa_conduct_charge` — Betting / off-field social conduct ruling (`2` MD ban + club fine/appeal).
  3. `fa_touchline_ban` — Triggered if manager repeatedly attacks match officials in press conferences (`1` matchday exiled to stands; Theo executes touchline shouts with tactical delay).

### E. Monthly Awards (`Player of the Month` & `Manager of the Month`)
- Evaluated purely from **League fixtures** at **MD4, MD8, MD13, MD17**:
  - **POTM:** Composite score `(avgRating * 0.55 + goals * 0.25 + assists * 0.15 + cleanSheets * 0.10)`, minimum 3 league appearances in the block. Winner gains `+8` morale, `+10%` transfer value, news + office paper feature; if user's player, `+2` team cohesion & rival scouting ping.
  - **MOTM:** Block PPG weighted by opponent reputation upset bonus and goal difference. Winner gains `+6` `boardConfidence`, `+5` `fanMood`, news feature, and a physical plaque placed in the Trophy Cabinet / Office Shelf.

### F. Meridian Cup (4-Round Knockout)
- **16-team bracket:** 10 Meridian League clubs + 6 seeded lower-tier guest clubs (single-leg ties, seeded R1 draw).
- Tag fixtures with `competition: 'league' | 'cup'` and `cupRound?: 'R1' | 'QF' | 'SF' | 'Final'`.
- Ties level at 90' resolve via **Extra Time (2×15') + Penalty Shootout** in match simulation.
- **Shared state:** Fitness, fatigue, injuries, cards/suspensions, and morale carry between Cup & League; League Standings & Monthly Awards read `competition === 'league'` only.

---

## 3. Anti-Overlap & Collision-Avoidance Invariants ("Nothing Goes Over Nothing")

1. **Single Authoritative State Machine:** Extend `GamePhase` cleanly (`BoardMeeting` → `UnveilingPress` → `Preseason` → `[PreMatch (Mon/Wed/Fri beats) ↔ TransferWindow / CupMatch → Match → PostMatch → WeekSummary]` → `CupFinal?` → `Celebration?` → `SeasonEnd` / `Sacked`). Rooms read strictly from `(phase, weekBeat, activeAgenda)`.
2. **Monday Event Priority Queue (Max 1 Major Interruption per Beat):**
   1. Board Ultimatum / Sacking / Mid-Season Review (Boardroom)
   2. External League/FA Tribunal Case (Boardroom + Red Phone)
   3. Internal Club Discipline Incident (`sent_off`, `bust_up`, `press_mouth`, `late_training`)
   4. Player 1-on-1 Conversation (suppressed if that player is already in #2 or #3)
   5. Monthly Award / Physio Overload Inbox Notice (non-blocking)
   Lower-priority triggers defer cleanly to `wednesday_afternoon` or next week — **two modals or talks never stack**.
3. **Single Pure Selector `getClubAgenda(state)`:** Drives **all three** cues simultaneously (Office Desk Phone light/ring, 3D Room Door Objective Pin, and HUD Club Agenda Pill) so UI, audio, and 3D props never contradict each other.
4. **Injured / Suspended / Banned Lockout Guard:** Any player with `injury !== null` or `suspendedMatches > 0` (including FA doping/conduct bans) is excluded from `playing_time` talks, physio overload alerts, and `tunnelLineup.ts` matchday selections.
5. **Competition Isolation vs Shared Consequence:** Cup matches never corrupt league table points, GD, or POTM/MOTM math, while cards/injuries/morale strictly carry across both.
6. **Universal Cinematic Skip (`Space` / `Esc`):** Unveiling Press, Bus Arrival, Pitch Walkout & Handshakes, and Trophy Lift all exit cleanly to the playable hub/kickoff without leaving orphaned animations or hidden inputs.

---

## 4. Exact File & Build Map

### Phase 1 — Core Timeline, Agenda, Phone, Poor-Form Ripple, Awards & FA Cases
- `src/core/types.ts` — Add `UnveilingPress`, `Celebration` phases; `WeekBeat`; `competition` & `cupRound` on `Fixture`; `MonthlyAwardRecord`; `fa_doping_ban` / `fa_conduct_charge` / `fa_touchline_ban` on `DisciplineIncidentType`; `casualChatsUsedThisWeek` & `touchlineBanMatches`.
- `src/config/balance.ts` — Add thresholds for poor-rating fan/morale penalties (`< 5.8`), phone red-alert board threshold (`< 40`), FA tribunal costs/odds/durations, POTM/MOTM weights, and casual-chat weekly cap (`2`).
- `src/core/game/agenda.ts` *(new pure selector)* — Implement `getClubAgenda(state)` + weekly priority queue.
- `src/core/game/advance.ts` & `src/core/game/newGame.ts` — Wire `UnveilingPress`, `Preseason` 3-round `TransferWindow`, poor-form fan/news/press/board ripples, MD4/8/13/17 monthly award triggers, and Monday priority queue.
- `src/core/people/incidents.ts` & `src/core/game/press.ts` — Add Track B FA cases + Day-0 Unveiling press questions + referee-criticism tracker for `fa_touchline_ban`.
- `src/club3d/rooms.ts`, `src/club3d/officeModel.ts`, `src/club3d/ClubScene.ts` — Add `office_phone` hotspot, amber/red phone states, 3D Boardroom framing for `BoardMeeting`, and trophy/award visibility slots.

### Phase 2 — Matchday Rituals, Cup & Celebration Spectacle
- `src/render3d/MatchScene.ts` & `src/render3d/choreographer.ts` — Add skippable 8–12s Pre-Match Pitch Walkout + Handshakes + Coin Toss, and skippable 12–15s On-Pitch Trophy Lift + Podium + Confetti/Pyro.
- `src/core/match/` & `src/core/game/cup.ts` *(new)* — 16-team Meridian Cup draw/progression + Extra Time & Penalty Shootout simulation.
- `src/club3d/staffPeople.ts`, `src/club3d/dressingModel.ts`, `src/club3d/ClubSpacesCanvas.tsx` — Wire E-interactable capped NPC chats via `TalkSceneManager` + Trophy Cabinet / Dressing Room locker updates for signings & champagne celebration.

---

## 5. Meshy AI vs Blender Asset Manifest (Trophy Room, Realism & Season Events)

### Already Built — DO NOT REGENERATE
Verified present in `public/assets/models/` and `docs/design/MESHY-QUEUE.md`:
- **People:** `coach.glb`, `manager.glb`, `player_slim.glb`, `player_stocky.glb`, `player_keeper.glb`, `referee.glb`, `ceo.glb`, `chairman`/`suit-man` & `suit-woman`, `theo`/`tracksuit`, `groundsman.glb`, `steward.glb`, `photographer.glb`, `ballboy.glb`, `mascot.glb`, `reporter_femi.glb`, `reporter_joe.glb`, `reporter_priya.glb`, 6 fan archetypes (`MESHY-QUEUE.md`).
- **Props/Rooms:** `office/cat.glb`, `office/tactable.glb`, `pitchside/tvcamera.glb`, `pitchside/hamper.glb`, `pitchside/physiobag.glb`, `grounds/team_bus.glb`, `press/presschair.glb`, `club/locker.glb`, `club/whiteboard.glb`, `club/desk.glb`, `club/board_table.glb`.

**Remaining Meshy Credit Budget:** **~470 credits** (30 credits/model; +5 if rigged). Stick strictly to `tools/fal/ref.py` + `tools/meshy/image3d.py` for organic/sculpted close-up hero objects, and **Blender (0 credits)** for glass cabinets, architectural rooms, podiums, and dynamic `CanvasTexture` boards.

### Tier 1 — Priority Meshy AI Props (240 credits total for 8 models, Leaves 230 Buffer)

| # | Target Path | Credits | Why Meshy & Where Used |
|---|---|---|---|
| 1 | `public/assets/models/trophies/league_cup.glb` | 30 | **Meridian League Championship Trophy.** Hero two-handled sculpted silver cup on dark mahogany plinth with engraved laurel rim (no readable words). Used in On-Pitch Trophy Lift + Trophy Cabinet `slot_league_cup`. |
| 2 | `public/assets/models/trophies/meridian_cup.glb` | 30 | **Meridian Cup Knockout Trophy.** Distinct tall fluted silver chalice with domed lid on dark oak pedestal. Used in Cup Final Lift + Trophy Cabinet `slot_meridian_cup`. |
| 3 | `public/assets/models/trophies/monthly_potm.glb` | 30 | **Player of the Month Trophy.** Sculpted brushed-pewter & antique-brass football-on-wave plinth award (small tabletop scale). Displayed in Trophy Cabinet `slot_potm_1..4` & Dressing Room/Office. |
| 4 | `public/assets/models/trophies/monthly_motm.glb` | 30 | **Manager of the Month Award.** Heavy brushed-brass architectural obelisk/shield trophy on walnut base (replaces reusing one generic shield for everything). Placed in Office Shelf & Trophy Cabinet `slot_motm_1..4`. |
| 5 | `public/assets/models/office/desk_phone.glb` | 30 | **Office Desk Telephone.** Tactile matte-black weighted British office desk phone with handset, coiled cord, and clean raised status bezel where Blender attaches emissive `live_phone_light` (Amber = player/staff, Red = Chairman). |
| 6 | `public/assets/models/press/mic_cluster.glb` | 30 | **Press Desk Microphone Array.** 6–8 realistic broadcast microphones on short tabletop stands with plain unbranded matte foam flags (used on `press_table` for Unveiling Press, Signing Press, and Post-Match). |
| 7 | `public/assets/models/celebration/champagne_bucket.glb` | 30 | **Title Celebration Ice Bucket & Bottle.** Hammered silver champagne cooler filled with ice + dark green bottle with foil neck (appears in Dressing Room celebration beat after winning League or Cup). |
| 8 | `public/assets/models/boardroom/signing_folio.glb` | 30 | **Contract Folio, Fountain Pen & Wax-Sealed Envelope.** Open dark-leather contract folder + brass fountain pen + crimson wax-sealed dossier (used on Boardroom table for Day-0 Contract Signing AND FA/League Tribunal briefings). |

*(Note: `exterior/legend_statue.glb` from `MESHY-QUEUE.md` stays queued at 30 credits if desired for the stadium entrance plaza.)*

### Tier 2 — Optional / If Credits Allow (30 credits each)

| # | Target Path | Credits | Why Meshy & Where Used |
|---|---|---|---|
| 9 | `public/assets/models/trophies/golden_boot.glb` | 30 | Sculpted antique-bronze football boot mounted on dark oak plinth for Season End Golden Boot winner (`Trophy Cabinet`). |
| 10 | `public/assets/models/trophies/golden_glove.glb` | 30 | Sculpted bronze goalkeeper glove on dark oak plinth for Season End Golden Glove winner (`Trophy Cabinet`). |
| 11 | `public/assets/models/tunnel/matchball_plinth.glb` | 30 | Carved walnut & brass pedestal holding matchball for Tunnel exit / Pitch Walkout centerpiece & Office hat-trick ball stand. |
| 12 | `public/assets/models/press/unveiling_scarf.glb` | 30 | Folded/draped wool supporter scarf in flat key colours (dynamically club-tinted in code) laid across press table for Manager & Signing unveilings. |

### Tier 3 — Build in Blender (0 Meshy Credits — Clean Geometry / Glass / Dynamic Text)
- **Club Trophy Cabinet (`corridor` recessed wall or `office` alcove):** Dark oak frame, velvet shelf backing, **clear glass doors** (glass fails in Meshy — must be Blender), subtle warm cabinet spot lighting, and named empty sockets (`slot_league_cup`, `slot_meridian_cup`, `slot_motm_1..4`, `slot_potm_1..4`, `slot_golden_boot`, `slot_golden_glove`, `slot_mots_shield`, `slot_hat_trick_ball`).
- **On-Pitch Trophy Lift Podium & Club Step-and-Repeat Board:** Steel truss/timber stage at halfway with dynamic `CanvasTexture` displaying winning club crest & colours.
- **Press Room Step-and-Repeat Backdrop + Nameplates + Injury/Notice Board:** Dynamic `CanvasTexture` only (never baked AI text).
- **Stadium Confetti & Pyro Emitters:** Procedural Three.js `InstancedMesh` confetti strips tinted to club primary/secondary hexes + warm amber spark particles.

### Ready-to-Use `tools/fal/ref.py` Reference Prompts (ART-DIRECTION Compliant)
> Keep every prompt starting with `"A real DSLR studio product photograph"` on a **plain neutral mid-grey backdrop, soft even diffused lighting, no text, no engravings, no logos, no watermarks, matte/brushed realistic metals and timber**:

- **`league_cup`:** `"A real DSLR studio product photograph of a traditional British two-handled silver football championship trophy cup with ornate curved handles, subtle laurel rim embossing and a stepped dark mahogany wooden plinth base, brushed sterling silver patina, plain neutral grey background, soft even studio lighting, no text, no engraving, no logos."`
- **`meridian_cup`:** `"A real DSLR studio product photograph of a tall slender silver knockout football cup urn with a removable domed crown finial lid and delicate fluted body on a round dark walnut base, realistic brushed metal, plain neutral grey background, soft diffused lighting, no text, no logos."`
- **`monthly_potm`:** `"A real DSLR studio product photograph of a modern compact football Player of the Month desktop trophy featuring a sculpted dark pewter and antique brass geometric football mounted on a chamfered dark oak plinth, realistic brushed metal, plain neutral grey background, even studio lighting, no text, no logos."`
- **`monthly_motm`:** `"A real DSLR studio product photograph of a sleek Manager of the Month architectural desk award crafted from heavy brushed brass and dark slate stone mounted on a walnut base, understated British football league styling, plain neutral grey background, even lighting, no text, no logos."`
- **`desk_phone`:** `"A real DSLR studio product photograph of a solid matte-black British office desk telephone with angled keypad, heavy handset resting on cradle, black coiled cord and a single small unlit circular indicator lens at the top right corner, realistic worn matte ABS plastic, plain neutral grey background, even lighting, no text, no numbers, no logos."`
- **`mic_cluster`:** `"A real DSLR studio product photograph of seven broadcast press conference microphones mounted on short matte-black metal tabletop stands clustered tightly together, fitted with plain unbranded foam windscreens in muted charcoal, navy and burgundy, realistic rubber and metal, plain neutral grey background, soft even lighting, no logos, no text."`
- **`champagne_bucket`:** `"A real DSLR studio product photograph of a classic hammered stainless steel champagne ice bucket filled with clear ice cubes holding an unopened dark green glass champagne bottle wrapped in plain gold foil neck, subtle condensation, plain neutral grey background, soft studio lighting, no label text, no logos."`
- **`signing_folio`:** `"A real DSLR studio product photograph of an open dark oxblood leather executive contract folder with blank cream parchment paper pages inside, a brass-and-black resin fountain pen resting across the page, and a plain manila envelope sealed with red wax beside it, overhead three-quarter angle, plain neutral grey background, soft even lighting, no readable text, no logos."`
