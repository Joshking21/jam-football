# The dressing room (3D room concept)

Agreed with the user on 28 Nov 2026. Target picture: `final.jpg`. The plan for the real room, made the same way as the office (`docs/design/office/`): a
Blender blockout first (`tools/blender/dressing_blockout.py`, free), then, once the user agrees the layout, an
optional fal paint pass for the look, and Meshy only for hero pieces. The talk-scene look and rules stay as in
`../README.md` (`talking.png`, `choose.png`) and SPEC §11.25.5.

Renders: `blockout_talk.png` (the default shot), `blockout_briefing.png`, `blockout_front.png`.
`final.jpg` is the fal paint pass of the talk shot (`tools/fal/ref.py dressing-paint`, flux dev image-to-image,
strength 0.74, ~$0.025). Known gaps in it: the name plates are nonsense letters and some numbers repeat (the game
draws the real names and numbers); players wear shorts, not training tops; it is cleaner and less lived-in than the
room should be (add the clutter from the living pieces); the light is flatter than the matchday look.

## Layout (from SPEC §11.25.1)
- One big room, about **10 × 8 m**, 3.2 m ceiling. Painted blockwork, dark tiled floor, a club-colour band.
- **Lockers and a bench in a U**: back wall and both sides, **one open oak locker per squad member** (the user):
  the game spreads the squad round the U, so a locker's width is the U's length divided by the squad size (26 in
  the blockout: 8 + 10 + 8; up to 30 fits). Each has the player's shirt on
  a hanger (name and number drawn by the game in club colours), a name plate, boots under the bench.
- **The middle**: a crest-pattern floor disc in club colours (pattern only, no crest art) under a **ring light**.
  The coach stands here for talks.
- **The front wall** (the U's open side, behind the default camera):
  - the **corridor door** (west), with Theo standing by it and a clock above;
  - the **squad board** (middle), a big wall whiteboard (front wall: the user's choice, so the players stay the
    focus of the default shot);
  - the **tunnel doors** (east), open onto the cold tunnel light, with the referee's **call light** above.
- **The tactics board on a stand**, angled toward the U near the tunnel doors: the pre-match briefing board.
  **During briefings Theo stands at the board** (the user); otherwise he waits by the corridor door.
- The default shot is from the front of the U, slightly raised, past the coach at the players (§11.25.1).

## Screens on live surfaces (the tactics-table method)
Each one works like the office table: the camera eases onto the surface, the live screen is laid exactly on
it (crisp DOM, full interaction), and the room frames it. Walking past, the surface shows a matching texture.

| Surface | Live screen | How you get there |
|---|---|---|
| **Squad board** (front wall) | **Squad** (the full list, sorting, filters) | E at the board; the Squad tab |
| **A locker** | **Player profile**: camera moves to the locker, the profile slides in on the right (like the table's panel) | Click a locker, or a row on the squad board |
| **Board on the stand** | **Pre-Match briefing** (Plan A, key battles, takers, marking) and the **half-time analysis** (Theo's points with Apply) | The briefing beat; E at the stand |
| No surface: a talk scene | **Team talks** (pre-match, half-time, full-time) with the choice card | The talk beat (§11.25.5) |
| Board on the stand, then the squad board | **Half-Time / Full-Time** stats | After the half / the match |

## Living pieces (change with the week and the season)
1. **Shirts by beat:** Friday evening the shirts are hung out for the XI; Monday they're gone and the kit hamper
   overflows with used kit.
2. **Who sits where:** starters on the back wall, subs on the sides; an empty locker for a sold player until the
   name plate changes; the new signing's plate is brighter.
3. **Injured player's locker:** crutches or a boot brace propped in it while he's out.
4. **Captain's peg:** the armband hangs in the captain's locker.
5. **The squad board** keeps the last match's scribbles until Monday.
6. **After a loss:** the orange slices untouched, a water bottle kicked across the floor. **After a win:** music
   speaker on the bench, shirts thrown on the floor.
7. **Monday recovery:** players who played 60'+ in recovery tops with ice packs (§11.25.6).
8. **The call light** over the tunnel doors turns on when the referee calls the teams (matchday).
9. **Mud on the floor** at half-time on a wet night; a mop bucket on Monday.
10. **Superstitions (traits):** a lucky item in one player's locker if he has a superstitious trait (§13.23).

## Who makes what
| Item | Made by |
|---|---|
| Room shell, lockers, bench, boards and stand, hamper, crates, bottles, doors, call light, ring light | Blender (free) |
| Shirts, name plates, numbers, board contents | Drawn by the game (club kit colours, real names) |
| People | The shared rig (§14.11); capsules until then |
| The tunnel beyond the doors | Part of the tunnel room (next concept) |

Names and numbers are sample data.
