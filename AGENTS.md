# Visual verification

For every future change in this project, run the game and visually inspect the affected experience before reporting it complete. For changes behind the scenes, exercise the player-facing flow they influence. For documentation alone, check the rendered document or its formatting.

Exercise the actual controls and inspect the rendered result. For movement or animation, review a recording or a sequence of frames through the whole action, including transitions and recovery. Check for clipping, foot sliding, camera obstruction and broken interactions. Fix issues found within scope and visually retest the result.

Run relevant automated checks as well. In the final response, say what you visually inspected, where to find any saved evidence and what remains unverified. If visual verification is blocked, explain the blocker clearly.

The user prefers autonomous progress. Make routine decisions and continue within the authorized scope. Ask only when input or approval is genuinely required. The user asked about automatic approvals. No Codex settings were changed.

## Restart handoff — December 14, 2026

**Resume here.** The user wants to walk freely into the press room, have a functioning dressing room, see the coach pull a chair out and sit naturally, and have less robotic movement. Implementation is in the working tree on main. Visual review is incomplete. The user paused to restart the editor.

1. Open `tools/.cache/visual/rooms.jpg` and `boards.jpg` in that directory. The squad board looks blank and the briefing board looks dark from the captured angle. Inspect both from the front. Check screen mesh orientation, occlusion by frames, canvas textures and any material replacement when surfaces bind. See `src/club3d/dressingModel.ts` and `tools/blender/build_dressing.py`. Verify both boards show the current squad and formation during free roam and still open with E.
2. Review the existing JPEG sequences in the same directory before recapturing. Files `office-0` through `office-8`, `boardroom-0` through `boardroom-8` and `press-0` through `press-8` show approach, pull, turn, sit and rise. Files `stride0` through `stride8` show walking, running, reversal and braking. These were captured but **had not been visually reviewed** when the user stopped. The state trace in `tools/.cache/scene.json` reached Sit and returned to Idle at all three chairs. Inspect hand contact, feet, cushion height, chair drift and whether he clears the desk on exit. Check both approach sides and the normal follow camera. Test the fixed dugout seat separately if affected by the shared pose changes.
3. Fix any visible defects and visually retest. Verify normal full-game loading on a fresh visit. The full Edge run logged failed GLB fetches and showed placeholders even though later downloads worked. A single delayed TypeError retry was added in `src/render3d/modelLoader.ts`. Its effectiveness is **unverified**. The next full run stalled. Check the console and actual room meshes before judging the result.
4. Rerun automated checks below. Report observed results and outstanding issues. Update this handoff when complete and keep the visual verification rule.

### What changed

- Rebuilt `public/assets/models/press/press.glb` with Blender 5.3 using `tools/blender/build_press.py`. Three rows of fixed reporter chairs, wider aisle and riser gap, shallow stage ramp, separate movable top chairs. Updated `roomCollision.ts` for chair offsets and uphill movement.
- The dressing room already contained lockers, boots and shirts. Added squad and formation canvases in `dressingModel.ts`. The isolated browser run visually confirmed the named lockers, numbered shirts and both door crossings, including the press aisle up to the ramp. The physics test separately confirmed reaching the stage.
- Updated `ClubScene.ts`, `rooms.ts`, `types.ts`, `sit.ts`, `people.ts` and `motion.ts` under `src/club3d/`. Added side approach, arm reach, chair pull, alignment, slower synchronized descent and rise, adjusted hip height and 0.38 m reach, capped turns, pivot steps and braking. The arm reach is procedural. Check it visually against the actual chairs.
- Added `tests/club3d/roomAccess.test.ts` with real GLB geometry and Rapier. All 48 club tests, TypeScript and diff checks passed before the loader retry. No commits were made. Preserve pre-existing title work in App.tsx, ClubScene.ts, ClubSpacesCanvas.tsx, store.ts, TitleScreen.tsx, global.css, titleLink.ts, titleLook.ts, capture.mjs and glb_bounds.mjs. Review `git status --short` before editing.

### Reproduction and checks

Use PowerShell from the project root. Reuse the Vite server if still running. Otherwise start it with the first command. Run the other checks separately.

~~~powershell
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5186 --strictPort
node node_modules/vitest/vitest.mjs run tests/club3d
node node_modules/typescript/bin/tsc --noEmit
git diff --check
~~~

Open `http://127.0.0.1:5186/?screen=hub&room=corridor&tutorial=off`. The dev scene is `window.__club3d`. Use WASD, Shift and E. Press entrance is at x -5, z -3. Dressing entrance is at x 1.5, z 1.5. Try the full flow from the title screen too.

Local screenshots, traces and temporary Edge scripts are in the Git-ignored `tools/.cache/` directory. They should survive an editor restart on this machine. The isolated test used `scene.html` and `scene.mjs` with GPU rendering, 800 × 450, real room assets and keyboard events, 50 ms simulation steps and selected side cameras. It skipped full warm-up and disabled shadows. The browser setup was transient. `scene.js` now contains the seat and stride capture commands, so save it before reusing that file. To reconstruct setup, initialize the asset registry, instantiate ClubScene with warm-up skipped for this isolated check, enable free roam, load office, corridor, press, dressing and boardroom sequentially, await model readiness and collisions, assign clip planes and apply a new c01 game with seed 42. Use the full game for final verification. Old terminal sessions may have ended during restart.
