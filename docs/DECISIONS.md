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
