# Decisions log

Record every gap or contradiction in the spec you had to resolve (SPEC §0.4).

Format:
```
## YYYY-MM-DD · short title
- Question:
- Choice:
- Why:
- Where: file and balance.ts key
```

## 2026-11-20 · Engine stays three.js (the user's decision)
- Question: switch to Unity (WebGL/WebGPU) or Unreal for more realism?
- Choice: stay on three.js. Unreal has no static web export (Pixel Streaming needs a server and fails the offline first-frame rule). Unity is allowed but would mean rebuilding M0–M3 and losing the HTML/CSS design system.
- Why: 4 weeks left; the jam's warn targets (under 50 MB before play, under 10 s to playable, 45 fps at 1080p) are easier to hit with three.js; realism comes mainly from light, haze and grade (ART-DIRECTION §3) plus baked lighting in the asset tools. Optional later: three.js WebGPURenderer with a WebGL fallback.
- Where: SPEC §4 (stack) unchanged.

## 2026-12-16 · Club light pool drops RectAreaLight (`rect: 0`) via area-scaled soft spots, and static scenery stops casting shadows
- Question: how far can we shrink the fixed club `LightPool` and shadow pass cost without flattening rooms or causing mid-game shader compiles?
- Choice: set the fixed default `LightPool` to `{ point: 4, spot: 2, rect: 0 }` (down from `{ point: 8, spot: 5, rect: 2 }`) and fold any room `RectAreaLight` fixture into a wide soft `SpotLight` (`angle: Math.PI / 2.1`, `penumbra: 0.9`, `distance: 14`, `decay: 1.35`, candela scaled by `max(1.2, sqrt(width * height) * 1.35)`). Switch `PCFSoftShadowMap` to `PCFShadowMap` in both `ClubScene` and `MatchScene`, and disable `castShadow` on static room architecture, alpha-tested foliage, and static stadium roof/ad boards while keeping dynamic casters (coach, NPCs, bus, cars, players, ball, goals).
- Why: removing `RectAreaLight` from the fixed light pool eliminates three.js LTC matrix lookups from every lit club fragment shader, doubling club frame rates on Intel HD 520 (`office` `6.62 -> 15.27 fps`, `training` `10.17 -> 27.47 fps`, `dressing` `3.95 -> 8.58 fps`) while keeping the office window wash and all 8 rooms visually indistinguishable in before/after captures (`docs/screens/perf/step2/`). Keeping the pool counts fixed for the whole session guarantees zero mid-game shader compiles.
- Where: `src/club3d/lightPool.ts`, `src/club3d/ClubScene.ts`, `src/club3d/officeModel.ts`, `src/club3d/roomModel.ts`, `src/club3d/groundsModel.ts`, `src/render3d/MatchScene.ts`, `src/render3d/stadium.ts`.

## 2026-12-16 · Auto GPU quality detection and immutable per-scene quality preset
- Question: how should `Auto` choose between `Low` and `Medium`, and what should happen when the player changes quality in Settings while a 3D scene is already live?
- Choice: probe `WEBGL_debug_renderer_info` (`UNMASKED_RENDERER_WEBGL`) once and map integrated Intel (`HD`/`UHD`/`Iris`, excluding discrete Intel `Arc`), `Mali`, `Adreno`, software renderers, or missing GPU info to `Low`, and everything else to `Medium`. Display the resolved tier directly on the Settings button (`"Auto (Low)"` / `"Auto (Medium)"`). Keep each mounted `ClubScene` and `MatchScene` at the quality it was constructed with, and show `"Quality changes apply next time the scene loads."` in Settings rather than tearing down the active WebGL context mid-session.
- Why: MSAA (`antialias`) and the fixed `LightPool` counts (`LOW_POOL = { point: 3, spot: 1, rect: 0 }` vs `POOL = { point: 4, spot: 2, rect: 0 }`) cannot be switched cleanly without recreating the WebGL context and recompiling every shader, which would flash the loading curtain and risk a half-applied state or context loss on 8 GB laptops. Keeping quality immutable per scene mount guarantees clean state; match scenes pick up any change on the very next match, and club scenes pick it up on next load.
- Where: `src/render3d/quality.ts`, `src/club3d/ClubScene.ts`, `src/club3d/ClubSpacesCanvas.tsx`, `src/club3d/grassField.ts`, `src/ui/screens/MatchScreen.tsx`, `src/ui/screens/SettingsModal.tsx`.

## 2026-12-16 · Defer club warm-up/prefetch off the title screen, deduplicate KTX2 textures, and free CPU mipmaps after Phase 2
- Question: how do we cut cold load time (`82–92 s` -> `<= 20 s`) and memory (`1.5–1.96 GiB` -> `< 1.2 GiB`) safely without breaking background shader warm-up, shared texture UVs (`KHR_texture_transform`), or returning from a match to the club?
- Choice:
  1. Defer `ClubScene` room init, Rapier collision builds, and `warmUp()` while on the Title screen so `grounds.glb` loads uncontested; start sequential 1-worker `prefetchClub()` only after `title:ready-shown` (or Phase 1 end in direct hub), and cancel in-flight `ensureCollision()` when a scene is disposed.
  2. Cap `KTX2Loader` at `min(2, hardwareConcurrency)` workers and deduplicate `ktx2.load(url)` by canonical URL (excluding `blob:`/`data:`) in `modelLoader.ts` (`KHR_texture_transform` clones before mutating `repeat`/`offset`, so sharing base `CompressedTexture` across GLBs is safe).
  3. After Phase 2 finishes uploading and compiling all club rooms, release CPU-side `CompressedTexture.mipmaps` arrays (`releaseUploadedTextureCpuData`), never touching `CanvasTexture` or geometry arrays used by collisions/raycasts/clipping. On `ClubScene.dispose()`, call `evictFreedModelCaches()` so a newly mounted renderer (after returning from `MatchScreen`) reloads fresh mipmaps from warm HTTP cache instead of uploading empty buffers.
- Why: cuts cold `Continue -> club walkable` from `82.0 s` to `15.4 s` (warm `91.7 s -> 6.6 s`), cold 3D title from `90.7 s` to `17.1 s`, KTX2 transcodes from `297` to `204` (`-93` duplicates), cold club-walkable memory to `1,093.3 MB WS / 1,097.3 MB Priv` (`< 1.2 GiB`), and post-Phase-2 JS heap from `274.7 MB` to `130.7 MB`, while keeping all textures visually intact (`docs/screens/perf/step4/`).
- Where: `src/render3d/modelLoader.ts`, `src/club3d/clubAssets.ts`, `src/club3d/ClubScene.ts`, `src/club3d/ClubSpacesCanvas.tsx`, `src/App.tsx`, `src/club3d/roomCollision.ts`, `src/dev/perfMark.ts`, `src/dev/perfProbe.ts`.
