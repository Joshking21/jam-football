# Club3D WIP Handoff (Gemini)

### Purpose of changes in 837a82a
- **SurfaceManager & TacticsBoard**: Canvas-to-texture renderer drawing pitch, lineup, roles, and instructions onto 3D whiteboard/table meshes (`whiteboard_surface`, `flipchart_surface`, `screen_table`).
- **ClubScene**: Added surface manager binding, focus camera mode (`enterFocus`/`exitFocus` with cubic ease-out lerp), pointer lock for 360° mouse look, camera-relative WASD movement, and mouse-wheel zoom.
- **ClubSpacesCanvas**: Switched to immersive 3D-first shell with focus header, controls HUD, and Esc-to-exit handler.
- **rooms.ts & types.ts**: Added `FocusView` and `surfaceId` to hotspots (`whiteboard_tactics`, `desk_hub`, `wall_tv`); added room props and lighting.
- **App.tsx, TopBar.tsx, global.css**: Made shell transparent with blurred TopBar so the 3D space is the primary view rather than a background under 2D HTML panels.

### Intended next steps (unfinished)
- `src/club3d/surfaces/TacticsBoard.ts`: Interactive piece dragging via raycast UV picking and texture rotation alignment.
- `src/club3d/surfaces/SurfaceManager.ts`: Diegetic textures for TV (league standings/fixtures) and desk (inbox letters/scouting files).
- `src/club3d/ClubScene.ts`: Rapier kinematic collisions for coach walking so walls/furniture are solid, plus sit/stand chair animations.
- `src/club3d/ClubSpacesCanvas.tsx`: Interactive HUD prompt when near surfaces and hotkey toggle for full 2D screen modal fallbacks.
- `src/App.tsx`: Route fallback management screens (squad, transfers, club) until each has its own diegetic 3D surface.

### Known broken or half-wired items
- **Free-roam collisions**: Coach walks through walls and furniture (no collision sweep/character controller queries in free-roam step).
- **Tactics board interaction**: Passive texture only; no drag-and-drop piece manipulation or hover feedback on magnets.
- **Table UV rotation**: The board rendered on `screen_table` in `office.glb` may be rotated 90°/180° relative to the coach's view.
- **Pointer lock trapping**: Cursor capture on click can trap the player if they don't know Esc releases it; conflicts with TopBar clicks.
- **Unreachable screens**: Disabling 2D panels in `App.tsx` left screens without 3D surfaces (squad, training, club, transfers) inaccessible.
