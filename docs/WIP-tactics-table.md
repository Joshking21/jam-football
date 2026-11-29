# WIP: tactics table (Claude, 27 Nov 2026)

Where we stopped. Nothing is committed yet: all of it is in the working tree on `main`.

## The plan (agreed with the user)
Order of work: **1. tactics table** → 2. the coach's walk (M6b 3b) → 3. sitting on chairs → 4. collisions (walls, desk, chairs, door).

Table idea: when the coach uses the table (E near it), the camera eases down to look straight at it, and the **real
Tactics screen's board** (`TacticsScreen.tsx`, all its drag/drop, bench, set pieces, marker) is laid exactly on the
table's screen. The camera is solved so the 3D screen sits right under the DOM board, and the room, bezel and floor
frame it. The clipboard/player file panel slides in on the right. Walking past, the table shows a matching texture.

## Done (uncommitted)
- `tools/blender/build_office.py`: table screen now the board's exact shape, 2.1 m × 1.58 m (1050:790); body,
  bezel and kick sized from it. `office.glb` rebuilt (Blender 5.3).
- `src/club3d/officeModel.ts`: table glow light resized to 2.1 × 1.58.
- `src/club3d/surfaces/TacticsBoard.ts`: rewritten to match the live board (whiteboard colour, pitch lines, club-colour
  magnets with numbers and surnames, bench of 8). Fixed the mirrored text (`flipY = false`). Redraws once fonts load.
- `src/club3d/surfaces/SurfaceManager.ts`: `updateTactics(club, playersRecord)`; screen material unlit and
  `toneMapped: false`; the table's UVs are turned 180° once, so the board reads right from the coach's side.
- `src/club3d/tableMode.ts` (new): `tableCameraPose()` solves the top-down camera (fixed 1.7 m eye height, under the
  3.0 m ceiling, FOV computed) that puts the screen exactly over a DOM rect; `easeInOut()`.
- `src/club3d/ClubScene.ts`: table-mode focus (0.8 s ease from the current shot, slerped), `setTableRect`,
  `setOnTableSettled`, hides the coach while looking down, 0.6 s blend back out on exit (also fixes the old focus exit
  keeping the focus FOV), Esc ignored if the board already used it (`defaultPrevented`).
- `src/club3d/ClubSpacesCanvas.tsx`: renders `<TacticsScreen table={...}>` (lazy) while the table is focused; hides the
  "ESC to exit" label there.
- `src/ui/screens/TacticsScreen.tsx`: optional `table` prop (`TacticsTableMode`). Transparent background, no whiteboard
  frame, board width `min(100%, 74vh × 1050/790)` centred, fades in when settled, glass sheen, "Esc · Back to the
  office" button in place of the marker tray, right panel slides in. Esc listener now in capture phase and calls
  `preventDefault` when it only deselects. Board rect polled every frame (rAF) and reported to the scene.

## Verified (28 Nov)
- Typecheck clean; 348/348 tests pass, incl. `tests/club3d/tableMode.test.ts` (camera pose: rect round trip at
  three window sizes, coach edge at the bottom, turned table, under the ceiling, null cases; `easeInOut`).
- Captures with the live board dimmed to 0.35 at 1280x720, 1000x800 and 1600x900: pitch lines, magnets, names,
  rating badges, LINE/PRESS markers, arrows and bench all sit exactly on the 3D texture (no ghosting). The old ~5 px
  vertical offset is gone.
- Fixed on the way: the texture now copies the live board element for element. Its SVG parts are drawn in board units;
  magnets, names and badges are fixed CSS px on the live board, so the texture draws them at the live scale
  (`TacticsBoard.setPixelScale`, fed by `ClubScene.setTableRect` → `SurfaceManager.setTableBoardWidth`). Added the
  LINE/PRESS markers, width/focus arrows, rating badges, bench names and the injured corner.
- Capture tool moved to `tools/dev/capture.mjs`. On this 8 GB machine, run captures one at a time (first Vite load
  can take minutes; parallel SwiftShader renders starve it).

## Next on the table
1. The user looks by eye in a real browser: the 0.8 s settle, the fade-in, Esc twice (deselect, then leave), the
   walk-away blend. URL: `http://localhost:5199/?club=c01&room=office&beat=wednesday_afternoon` then walk to the
   table and press E (or add `&focus=whiteboard_tactics&screen=tactics` to land on it).
2. Then commit (not pushed): office.glb + tools + club3d + TacticsScreen + test.

## Found along the way (not fixed)
- **Gemini's 837a82a removed every 2D screen from the club world** (`App.tsx` renders only the 3D scene; no TopBar,
  Hub, Squad, Inbox, Club, Training, Transfers, League, Fixtures, PreMatch, PostMatch, WeekSummary). SPEC §11.25.3 says
  every screen stays usable inside its room, with the top bar. Only Tactics is back (via the table). **Ask the user**
  whether to restore the rest as in-room panels, or whether they asked Gemini for the all-3D version.
- `?state=md8` capture save crashes on load: `advance()` throws "Active discipline incident must be resolved before
  continuing" (`src/core/game/advance.ts:1243`). Captures on played-match saves are blocked until fixed (also blocks
  checking the office's living pieces on a played save).
- Tactics board "INJURED" label overlaps the bench dashed line (pre-existing).
- TacticsScreen has hooks after its early `return null` (pre-existing pattern; my rect effect follows it).
