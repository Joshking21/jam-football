# Build size audit

Advice only: nothing in the repo was changed for this. Measured on 15 Dec 2026 from `main` at 06ddc49, built with `npx vite build` (the full `npm run build` stops at the type check, see the pull request).

The build output (`dist/`) is **78 MB**. Most of it is room models, and the club downloads all of them behind the loading screen, so every megabyte here is waiting time for a judge on an ordinary connection.

Three changes do most of the work:
1. **Meshopt-compress every room model.** Measured on copies: about 19 MB off the eight biggest models.
2. **Stop shipping the same textures inside several models.** 13.7 MB of the build is textures that already appear in another model (red_brick_03 is in six files, concrete in five, n_wool in four).
3. **Load Rapier's physics code as a real `.wasm` file** instead of the base64 text inside `physics.js`.

None of the models uses `EXT_meshopt_compression` or `KHR_mesh_quantization` yet, although `src/render3d/modelLoader.ts` already sets up the meshopt decoder, so the game can read meshopt files today.

## The 15 biggest files

"Meshopt" below means running gltf-transform's `meshopt` step (level `medium`, which also quantizes) after `dedup` and `prune`. I measured it on copies in a scratch folder. It lowers vertex precision a little, so check each room by eye afterwards (seams, the tunnel slope, sitting heights). After `prune`, also check the coach still animates: prune reported one skin removed from `coach.glb`.

| # | File | Size | What's in it | How to shrink it |
|---|---|---|---|---|
| 1 | `assets/models/grounds/grounds.glb` | 13.36 MB | 141k triangles; 7.3 MB geometry (mostly the Sketchfab cars), 5.8 MB textures | Meshopt: **13.36 → 8.26 MB** measured. Then halve `n_grass` (a 1024² UASTC normal map, 1.3 MB, and the same file is in town.glb) to 512², as `ktx2_models.mjs` already does for the Poly Haven 1K normals: about 1 MB off. |
| 2 | `assets/models/corridor/corridor.glb` | 10.93 MB | 90k triangles; 7.6 MB textures, 3.3 MB geometry | Meshopt: **10.93 → 8.64 MB** measured. Halve `n_tng_boards` (1024² normal, 650 KB, also in dressing.glb) to 512²: about 0.5 MB off per copy. The rest is Poly Haven textures shared with other rooms (see the note on shared textures below). |
| 3 | `assets/models/town/town.glb` | 9.68 MB | 105k triangles; 5.0 MB geometry, 4.6 MB textures | Meshopt: **9.68 → 6.31 MB** measured. Its `n_grass`, red_brick_03 and concrete maps are copies of the ones in grounds.glb: share them instead (note below). |
| 4 | `assets/models/office/office.glb` | 8.05 MB | 57k triangles; 5.4 MB textures, 2.5 MB geometry | Meshopt: **8.05 → 6.20 MB** measured. `n_rug` (327 KB) and the two potted-plant normal maps (about 250 KB each) can go to 256²: the rug is seen from a standing height and the plants are small. |
| 5 | `assets/models/dressing/dressing.glb` | 6.87 MB | 237 nodes, 61k triangles; 3.6 MB textures, 3.2 MB geometry | Meshopt: **6.87 → 4.59 MB** measured. Halve `n_tng_boards` as in the corridor. The lockers repeat one shape per squad member: making them one instanced mesh (`EXT_mesh_gpu_instancing`, which gltf-transform's `instance` step writes) cuts both download and draw calls. |
| 6 | `assets/models/boardroom/boardroom.glb` | 5.62 MB | 51k triangles; 3.5 MB textures, 2.0 MB geometry | Meshopt: **5.62 → 4.30 MB** measured. The chandelier's normal map (270 KB) can drop to 256²: it's above eye level. |
| 7 | `assets/models/press/press.glb` | 4.73 MB | 18k triangles; 3.8 MB of JPEG textures | The only room still on JPEG: it was never run through `tools/compress/ktx2_models.mjs`. Running it puts the press room in line with the others (smaller in graphics memory, and dirty_carpet, concrete_block_wall, wood_floor_worn and mocha_oak_veneer at 0.55 to 0.95 MB each as JPEGs should come down). Meshopt alone only gets 4.72 → 4.24 MB here, because the geometry is small. |
| 8 | `assets/physics-*.js` | 4.14 MB (1.65 MB gzip) | `@dimforge/rapier3d-compat`, whose WebAssembly is stored inside the JS as base64 text | Switch to `@dimforge/rapier3d` (same version, same API), which ships the `.wasm` as its own file, and add `vite-plugin-wasm` and `vite-plugin-top-level-await`. Base64 adds a third to the size, so expect about 3.1 MB, and the browser can compile the wasm while it downloads. It's already a lazy chunk, so this mostly helps the club's first load. Larger option, after the jam: the club's walls only need simple box collisions, so the club could skip Rapier altogether and leave it to the match. |
| 9 | `assets/models/town/home.glb` | 3.85 MB | 31k triangles; 2.4 MB textures (65 images) | Meshopt: **3.85 → 3.00 MB** measured. Half its texture weight is red_brick_03 and concrete, which are also in five other models (note below). |
| 10 | `assets/models/tunnel/tunnel.glb` | 1.94 MB | 12k triangles; 1.2 MB textures | Meshopt: **1.94 → 1.37 MB** measured. red_brick_03 and concrete again. |
| 11 | `assets/models/coach.glb` | 1.42 MB | One skinned mesh, 15k triangles, 6 animations; 1.0 MB geometry, three JPEG textures | Meshopt: **1.40 → 0.74 MB** measured; check the animations afterwards (see above). The three textures could go through the KTX2 step like the rooms (about 0.3 MB now). |
| 12 | `assets/index-*.js` | 0.93 MB (217 KB gzip) | The app's first chunk: React, the store and the whole match engine (`core/match/engine.ts` alone is 163 KB of source) | The engine is pulled in by `src/core/game/advance.ts`, which calls `simulateInstant` for the other fixtures on the main thread. `src/workers/season.worker.ts` already runs `simulateInstant`, so moving that call into the worker (or a dynamic `import()` in advance.ts) takes the engine out of the first download and off the main thread. Roughly 120 to 150 KB off the first load. |
| 13 | `assets/models/town/manager_car.glb` | 0.90 MB | One Sketchfab car, 7k triangles, 13 textures | Meshopt: **0.90 → 0.71 MB** measured. Its badge and number-plate textures could go to 256²: they're a few pixels on screen. |
| 14 | `assets/three-*.js` | 0.55 MB (148 KB gzip) | three.js core and WebGL renderer | Leave it. It's already tree-shaken and shared by the club and the match; there's no second copy. The real three.js weight elsewhere is one add-on, see "Just outside the 15" below. |
| 15 | `libs/basis/basis_transcoder.wasm` | 0.50 MB | Decoder for the KTX2 textures | Needed as long as the rooms use KTX2, and three ships no smaller build. Nothing to cut in the file; check that the jam host serves `.wasm` with gzip or brotli, which roughly halves it. |

## Just outside the 15

`assets/ClubSpacesCanvas-*.js` (0.44 MB): 306 KB of its source is `three/examples/jsm/lights/RectAreaLightTexturesLib.js`, the lookup tables three needs as soon as any `RectAreaLight` is used. If the club's rect area lights can become spot or point lights (the fixed light pool in `src/club3d/lightPool.ts` is the place), that chunk drops by more than half.

## Note on shared textures

Each room model carries its own copy of the Poly Haven textures it uses, so a player who loads the whole club downloads red_brick_03 six times. 13.7 MB of the build is such copies. The biggest: n_grass (1.3 MB, 2 copies), n_tng_boards (650 KB, 2), red_brick_03 normal and colour (267 KB and 241 KB, 6 each), n_wool (254 KB, 4), concrete (213 KB, 5).

The fix is to keep the shared textures as separate `.ktx2` files that every model points to by URI (glTF allows external images in a `.glb`). The browser then downloads each one once and caches it. This means a change to the export step in `tools/blender/` or `tools/compress/ktx2_models.mjs`, and new files in `public/assets/`, so it belongs with whoever owns the asset pipeline. A smaller first step with no pipeline change: halve n_grass and n_tng_boards to 512², which on its own saves about 2.9 MB across their four copies.

## How I measured

- Sizes: `find dist -type f` after `npx vite build`.
- What's inside each model: the glTF JSON chunk of each `.glb` (images, bufferViews, triangle counts, extensions used) and the KTX2 headers (size and compression of each texture).
- What's inside each JS chunk: a second build with source maps into a scratch folder outside the repo.
- Meshopt numbers: gltf-transform 4.5 with `meshoptimizer` from `node_modules`, run on copies in a scratch folder.
