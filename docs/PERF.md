# Performance Measurement Report

Measured strictly on real hardware with zero changes to game code (`src/club3d/`, `src/render3d/`, `public/assets/` untouched). All telemetry was collected via the dev-only `?perf=1` probe (`src/dev/perfProbe.ts`), and every raw run is archived under `docs/perf/<scene>-<size>-<quality>.json` (58 files).

---

## 1. Test Machine & Methodology

| Field | Value |
| --- | --- |
| **CPU** | Intel(R) Core(TM) i5-6300U CPU @ 2.40GHz (2 cores / 4 threads) |
| **GPU** | Intel(R) HD Graphics 520 (Driver `27.20.100.8854`) |
| **WebGL Renderer** | `ANGLE (Intel, Intel(R) HD Graphics 520 (0x00001916) Direct3D11 vs_5_0 ps_5_0, D3D11)` |
| **System RAM** | 7.88 GiB (~1.75–1.81 GiB free physical RAM during runs with IDE and Chrome open) |
| **Browser** | Microsoft Edge `159.0.4402.55` |
| **Headless GPU mode (`headless-gpu`)** | Edge `--headless=new --use-angle=d3d11 --enable-gpu --ignore-gpu-blocklist` (same flags as `tools/dev/capture.mjs` with `CAPTURE_GPU=1`), `deviceScaleFactor = 1` |
| **Visible GPU mode (`visible-gpu`)** | Standard visible desktop Edge window (`--use-angle=d3d11 --enable-gpu --ignore-gpu-blocklist`), native Windows DPI (`devicePixelRatio = 1.5`), Windows DWM compositor active |
| **Timing protocol** | Wait for scene ready/warm (`__club3d.isWarm()` + `.club-loading` detached, or `__matchScene` mounted) -> settle 10 s -> `window.__perf.reset()` -> record 30 s bare (20 s each for Match modes/cameras & goal replay; no screenshots during sampling) |

### Measurement Notes & Coverage Gaps
- **`ClubScene` quality preset:** `ClubScene` does not read `settings.quality` (`Auto` vs `Low`). Running `club-office-still` and `club-office-orbit` at `1920x1080 low` produced identical draw calls (`87` / `73–87`) and triangles (`53,270`) as `default`; the remaining `club-*-low` runs timed out during `ClubScene.warmUp()` under `1.75 GiB` free system RAM and are marked unmeasured.
- **Corridor walk distance:** Multi-second shader-compile freezes consumed much of the 30 s window. The coach walked from `x = -15.0` past **office (`-12.0`)**, **boardroom (`-6.6`)**, and **press (`-5.0`)** to `x = 0.86` at `1920x1080 default`; past **office**, **boardroom**, **press**, and **dressing (`1.5`)** to `x = 7.14` at `1280x720 default`; and past **office** to `x = -9.59` in the visible `1920x1080 default` run. The tunnel arch turnaround (`x = 10.5`) and return pass were not reached within the capture window.
- **Match time-of-day:** Default MD1 match renders with floodlights (`evening`/`night` path with `postPipeline` active on `default`, disabled on `low`); rain was measured via `?state=rain` (which adds rain particles and wet grass trample under floodlights).
- **Process memory:** Sampled via Windows `Get-Process msedge` / `Win32_Process` mid-run for `loading-cold`, `loading-warm`, `club-corridor-walk` (`1920x1080` and `1280x720` `default`), and `match-default` (`1920x1080` and `1280x720` `low`). Process memory for `match-default` at `default` quality and visible runs was not captured (JS heap was still recorded via `performance.memory`).

---

## 2. Club Scene Results

### 2.1 Office (standing still)
| Config | FPS med | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | >33 ms | >50 ms | Draws med (max) | Triangles med (max) | Programs | Peak Heap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: | ---: |
| 1920x1080 default (`headless-gpu`) | 11.67 | 85.7 | 100.5 | 101.1 | 115.0 | 328 | 328 | 87 (87) | 53,270 (53,270) | 51 -> 51 | 302.28 MB |
| 1280x720 default (`headless-gpu`) | 20.12 | 49.7 | 51.0 | 51.8 | 66.6 | 586 | 251 | 87 (87) | 53,270 (53,270) | 52 -> 52 | 315.90 MB |
| 1920x1080 low (`headless-gpu`) | 6.00 | 166.7 | 216.9 | 249.8 | 318.7 | 178 | 178 | 87 (87) | 53,270 (53,270) | 52 -> 52 | 320.57 MB |

### 2.2 Office (camera orbiting)
| Config | FPS med | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | >33 ms | >50 ms | Draws med (max) | Triangles med (max) | Programs | Peak Heap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: | ---: |
| 1920x1080 default (`headless-gpu`) | 10.27 | 97.4 | 149.3 | 201.3 | 1,566.4 | 294 | 294 | 74 (87) | 53,270 (71,881) | 52 -> 52 | 295.32 MB |
| 1280x720 default (`headless-gpu`) | 20.04 | 49.9 | 116.3 | 151.2 | 799.5 | 496 | 227 | 75 (88) | 53,272 (72,085) | 53 -> 53 | 296.12 MB |
| 1920x1080 low (`headless-gpu`) | 6.02 | 166.0 | 232.3 | 284.1 | 300.8 | 178 | 177 | 73 (87) | 62,861 (71,869) | 53 -> 53 | 294.47 MB |

### 2.3 Corridor walk (past doors)
| Config | FPS med | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | >33 ms | >50 ms | Draws med (max) | Triangles med (max) | Programs | Peak Heap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: | ---: |
| 1920x1080 default (`headless-gpu`) | 8.50 | 117.7 | 500.1 | 4,814.4 | 4,949.5 | 94 | 92 | 177 (468) | 173,721 (316,302) | 98 -> 112 | 302.58 MB |
| 1280x720 default (`headless-gpu`) | 19.84 | 50.4 | 299.9 | 4,515.9 | 12,680.2 | 87 | 62 | 183 (468) | 165,707 (361,090) | 99 -> 119 | 302.63 MB |
| 1920x1080 default (`visible-gpu`, `dpr=1.5`) | 4.00 | 249.8 | 1,416.3 | 1,416.3 | 1,416.3 | 16 | 16 | 426 (446) | 293,666 (295,930) | 67 -> 88 | 293.17 MB |

### 2.4 Dressing room (standing still)
| Config | FPS med | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | >33 ms | >50 ms | Draws med (max) | Triangles med (max) | Programs | Peak Heap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: | ---: |
| 1920x1080 default (`headless-gpu`) | 3.95 | 253.0 | 272.0 | 366.5 | 949.4 | 116 | 112 | 255 (305) | 268,006 (269,846) | 132 -> 134 | 301.42 MB |
| 1280x720 default (`headless-gpu`) | 4.26 | 234.8 | 300.6 | 397.4 | 1,966.8 | 122 | 119 | 269 (293) | 269,094 (269,166) | 139 -> 141 | 304.10 MB |

### 2.5 Press room (standing still)
| Config | FPS med | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | >33 ms | >50 ms | Draws med (max) | Triangles med (max) | Programs | Peak Heap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: | ---: |
| 1920x1080 default (`headless-gpu`) | 9.94 | 100.6 | 181.8 | 216.5 | 216.8 | 271 | 271 | 74 (74) | 122,548 (122,548) | 136 -> 136 | 302.02 MB |
| 1280x720 default (`headless-gpu`) | 11.66 | 85.8 | 133.3 | 150.0 | 151.2 | 324 | 315 | 74 (215) | 122,548 (354,892) | 143 -> 143 | 303.68 MB |

### 2.6 Boardroom (standing still)
| Config | FPS med | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | >33 ms | >50 ms | Draws med (max) | Triangles med (max) | Programs | Peak Heap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: | ---: |
| 1920x1080 default (`headless-gpu`) | 14.99 | 66.7 | 85.7 | 87.1 | 88.3 | 423 | 421 | 114 (114) | 145,853 (145,853) | 136 -> 136 | 306.81 MB |
| 1280x720 default (`headless-gpu`) | 14.97 | 66.8 | 100.9 | 117.2 | 150.9 | 416 | 351 | 114 (114) | 145,853 (145,853) | 143 -> 143 | 307.35 MB |

### 2.7 Tunnel (standing still)
| Config | FPS med | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | >33 ms | >50 ms | Draws med (max) | Triangles med (max) | Programs | Peak Heap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: | ---: |
| 1920x1080 default (`headless-gpu`) | 9.81 | 101.9 | 146.7 | 163.4 | 867.2 | 271 | 270 | 87 (138) | 258,255 (269,759) | 142 -> 142 | 307.16 MB |
| 1280x720 default (`headless-gpu`) | 10.26 | 97.5 | 133.3 | 150.0 | 167.2 | 317 | 316 | 87 (87) | 258,255 (258,255) | 144 -> 144 | 307.60 MB |

### 2.8 Exterior (`beat=wednesday_afternoon`)
| Config | FPS med | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | >33 ms | >50 ms | Draws med (max) | Triangles med (max) | Programs | Peak Heap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: | ---: |
| 1920x1080 default (`headless-gpu`) | 10.06 | 99.4 | 105.7 | 117.5 | 716.5 | 299 | 299 | 77 (77) | 245,520 (245,520) | 156 -> 156 | 307.46 MB |
| 1280x720 default (`headless-gpu`) | 11.85 | 84.4 | 122.6 | 151.5 | 153.3 | 325 | 319 | 77 (77) | 245,520 (245,520) | 158 -> 158 | 308.06 MB |

### 2.9 Training ground (`beat=wednesday_afternoon`)
| Config | FPS med | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | >33 ms | >50 ms | Draws med (max) | Triangles med (max) | Programs | Peak Heap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: | ---: |
| 1920x1080 default (`headless-gpu`) | 10.28 | 97.3 | 104.0 | 116.9 | 473.5 | 312 | 311 | 60 (60) | 231,098 (231,098) | 156 -> 156 | 320.64 MB |
| 1280x720 default (`headless-gpu`) | 11.72 | 85.3 | 122.5 | 150.0 | 152.1 | 327 | 321 | 60 (60) | 231,098 (231,098) | 158 -> 158 | 321.02 MB |

### 2.10 Exterior (`beat=matchday`)
| Config | FPS med | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | >33 ms | >50 ms | Draws med (max) | Triangles med (max) | Programs | Peak Heap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: | ---: |
| 1920x1080 default (`headless-gpu`) | 9.89 | 101.1 | 165.3 | 216.9 | 3,483.2 | 238 | 237 | 129 (132) | 649,902 (695,424) | 165 -> 167 | 322.50 MB |
| 1280x720 default (`headless-gpu`) | 9.96 | 100.4 | 148.2 | 2,117.2 | 8,948.7 | 186 | 183 | 126 (132) | 604,380 (695,424) | 167 -> 169 | 322.29 MB |

---

## 3. Match Scene Results

### 3.1 Match default (Broadcast camera, normal speed, 30 s)
| Config | FPS med | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | >33 ms | >50 ms | Draws med (max) | Triangles med (max) | Programs | Peak Heap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: | ---: |
| 1920x1080 default (`headless-gpu`) | 15.06 | 66.4 | 83.6 | 116.8 | 783.2 | 695 | 556 | 245 (297) | 206,330 (238,821) | 30 -> 31 | 304.28 MB |
| 1280x720 default (`headless-gpu`) | 20.16 | 49.6 | 51.3 | 100.2 | 666.8 | 912 | 289 | 247 (297) | 206,348 (237,751) | 30 -> 31 | 309.43 MB |
| 1920x1080 low (`headless-gpu`) | 30.30 | 33.0 | 34.4 | 66.8 | 3,549.4 | 526 | 30 | 233 (283) | 177,817 (207,478) | 26 -> 27 | 308.78 MB |
| 1280x720 low (`headless-gpu`) | 59.88 | 16.7 | 17.2 | 33.5 | 250.0 | 41 | 2 | 244 (284) | 183,898 (215,316) | 26 -> 27 | 314.93 MB |
| 1920x1080 default (`visible-gpu`, `dpr=1.5`) | 8.53 | 117.2 | 366.4 | 1,165.7 | 5,149.7 | 281 | 281 | 249 (298) | 212,116 (245,939) | 25 -> 31 | 281.78 MB |

### 3.2 Match mode: Key highlights (20 s)
| Config | FPS med | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | >33 ms | >50 ms | Draws med (max) | Triangles med (max) | Programs | Peak Heap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: | ---: |
| 1920x1080 default (`headless-gpu`) | 15.02 | 66.6 | 116.9 | 233.3 | 1,017.7 | 282 | 235 | 217 (271) | 191,701 (220,031) | 30 -> 31 | 541.60 MB |
| 1280x720 default (`headless-gpu`) | 28.99 | 34.5 | 50.6 | 66.5 | 67.5 | 422 | 122 | 247 (297) | 201,294 (237,681) | 30 -> 31 | 308.61 MB |
| 1920x1080 low (`headless-gpu`) | 30.30 | 33.0 | 34.1 | 50.4 | 383.3 | 338 | 11 | 232 (279) | 174,995 (207,275) | 26 -> 27 | 532.60 MB |
| 1280x720 low (`headless-gpu`) | 59.88 | 16.7 | 33.4 | 49.8 | 450.2 | 110 | 6 | 212 (263) | 160,334 (195,594) | 26 -> 27 | 289.14 MB |

### 3.3 Match mode: Extended highlights (20 s)
| Config | FPS med | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | >33 ms | >50 ms | Draws med (max) | Triangles med (max) | Programs | Peak Heap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: | ---: |
| 1920x1080 default (`headless-gpu`) | 15.04 | 66.5 | 83.8 | 100.4 | 116.7 | 324 | 266 | 260 (296) | 217,994 (243,097) | 31 -> 31 | 548.64 MB |
| 1280x720 default (`headless-gpu`) | 28.90 | 34.6 | 50.6 | 51.3 | 66.9 | 433 | 119 | 261 (289) | 213,504 (235,477) | 31 -> 31 | 314.44 MB |
| 1920x1080 low (`headless-gpu`) | 30.12 | 33.2 | 35.1 | 50.4 | 66.7 | 149 | 7 | 264 (277) | 201,372 (205,206) | 27 -> 27 | 527.55 MB |
| 1280x720 low (`headless-gpu`) | 59.88 | 16.7 | 33.2 | 33.6 | 33.8 | 63 | 0 | 261 (280) | 197,102 (212,330) | 27 -> 27 | 299.09 MB |

### 3.4 Match mode: Full match (20 s)
| Config | FPS med | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | >33 ms | >50 ms | Draws med (max) | Triangles med (max) | Programs | Peak Heap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: | ---: |
| 1920x1080 default (`headless-gpu`) | 19.42 | 51.5 | 82.5 | 84.0 | 101.9 | 338 | 234 | 224 (280) | 196,519 (217,633) | 32 -> 32 | 298.67 MB |
| 1280x720 default (`headless-gpu`) | 30.03 | 33.3 | 50.2 | 50.6 | 83.3 | 486 | 47 | 225 (278) | 191,216 (214,836) | 32 -> 32 | 319.13 MB |
| 1920x1080 low (`headless-gpu`) | 30.86 | 32.4 | 33.9 | 66.3 | 416.8 | 292 | 19 | 230 (288) | 179,188 (217,539) | 27 -> 28 | 299.29 MB |
| 1280x720 low (`headless-gpu`) | 59.88 | 16.7 | 17.1 | 17.6 | 33.8 | 7 | 0 | 207 (272) | 160,522 (196,388) | 28 -> 28 | 299.93 MB |

### 3.5 Match camera: Broadcast (20 s)
| Config | FPS med | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | >33 ms | >50 ms | Draws med (max) | Triangles med (max) | Programs | Peak Heap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: | ---: |
| 1920x1080 default (`headless-gpu`) | 15.11 | 66.2 | 82.6 | 83.8 | 133.2 | 327 | 264 | 270 (296) | 214,830 (240,253) | 32 -> 32 | 303.29 MB |
| 1280x720 default (`headless-gpu`) | 30.03 | 33.3 | 49.8 | 50.5 | 66.6 | 437 | 19 | 266 (296) | 216,715 (240,261) | 32 -> 32 | 320.97 MB |
| 1920x1080 low (`headless-gpu`) | 57.14 | 17.5 | 33.6 | 34.3 | 50.9 | 227 | 1 | 239 (287) | 179,352 (224,131) | 28 -> 28 | 300.24 MB |
| 1280x720 low (`headless-gpu`) | 59.88 | 16.7 | 17.1 | 33.4 | 34.4 | 19 | 0 | 261 (289) | 190,034 (224,171) | 28 -> 28 | 301.92 MB |

### 3.6 Match camera: Tactical (20 s)
| Config | FPS med | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | >33 ms | >50 ms | Draws med (max) | Triangles med (max) | Programs | Peak Heap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: | ---: |
| 1920x1080 default (`headless-gpu`) | 14.95 | 66.9 | 99.7 | 133.6 | 183.3 | 283 | 272 | 418 (424) | 339,266 (346,458) | 32 -> 32 | 307.19 MB |
| 1280x720 default (`headless-gpu`) | 29.94 | 33.4 | 50.2 | 50.6 | 66.7 | 477 | 61 | 417 (424) | 339,394 (346,437) | 32 -> 32 | 280.31 MB |
| 1920x1080 low (`headless-gpu`) | 30.77 | 32.5 | 34.0 | 50.0 | 51.3 | 297 | 6 | 396 (403) | 286,905 (308,078) | 28 -> 28 | 299.62 MB |
| 1280x720 low (`headless-gpu`) | 59.52 | 16.8 | 33.5 | 33.7 | 34.0 | 172 | 0 | 392 (402) | 293,918 (301,078) | 28 -> 28 | 277.04 MB |

### 3.7 Match: Rain + floodlights (`?state=rain`, 30 s)
| Config | FPS med | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | >33 ms | >50 ms | Draws med (max) | Triangles med (max) | Programs | Peak Heap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: | ---: |
| 1920x1080 default (`headless-gpu`) | 19.84 | 50.4 | 68.7 | 100.0 | 216.7 | 516 | 330 | 258 (294) | 209,414 (237,589) | 32 -> 32 | 656.37 MB |
| 1280x720 default (`headless-gpu`) | 30.03 | 33.3 | 50.4 | 83.5 | 133.6 | 637 | 67 | 253 (297) | 206,495 (237,717) | 32 -> 32 | 313.97 MB |
| 1920x1080 low (`headless-gpu`) | 58.14 | 17.2 | 33.7 | 34.9 | 52.1 | 410 | 4 | 241 (283) | 176,850 (207,448) | 27 -> 27 | 312.61 MB |
| 1280x720 low (`headless-gpu`) | 59.88 | 16.7 | 17.1 | 33.1 | 50.1 | 21 | 1 | 247 (282) | 182,237 (207,344) | 27 -> 27 | 318.97 MB |

### 3.8 Match: Goal moment (`?state=replay`, crowd reacting + staff clapping, 20 s)
| Config | FPS med | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | >33 ms | >50 ms | Draws med (max) | Triangles med (max) | Programs | Peak Heap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: | ---: |
| 1920x1080 default (`headless-gpu`) | 20.00 | 50.0 | 68.0 | 133.0 | 683.2 | 354 | 183 | 117 (309) | 104,516 (267,999) | 31 -> 32 | 316.40 MB |
| 1280x720 default (`headless-gpu`) | 29.85 | 33.5 | 50.6 | 83.6 | 1,566.6 | 393 | 84 | 138 (309) | 105,331 (267,999) | 31 -> 32 | 331.69 MB |
| 1920x1080 low (`headless-gpu`) | 58.82 | 17.0 | 34.0 | 50.0 | 549.9 | 224 | 8 | 157 (278) | 138,930 (215,610) | 27 -> 28 | 314.55 MB |
| 1280x720 low (`headless-gpu`) | 59.88 | 16.7 | 17.3 | 33.5 | 466.7 | 35 | 4 | 126 (278) | 102,696 (215,610) | 27 -> 28 | 322.24 MB |

---

## 4. Loading Times & Process Memory

### 4.1 Cold vs Warm Cache (`1920x1080 default`, `headless-gpu`)
| Run | First Contentful Paint | Title Usable (menu interactive) | Enter Flow | Click to Club Walkable (`isWarm()` & `.club-loading` gone) |
| --- | ---: | ---: | --- | ---: |
| Cold (fresh Edge profile, empty cache) | **1,464 ms** (1.46 s) | **5,544 ms** (5.54 s) | `New Game -> Accept The Job` | **82,014 ms** (82.0 s) |
| Warm (same profile, warm HTTP cache) | **296 ms** (0.30 s) | **2,231 ms** (2.23 s) | `Continue` | **91,689 ms** (91.7 s) |

*Note: In an earlier cold probe where the script waited for the 3D title backdrop veil (`.title__night.is-gone`) before clicking New Game, the 3D title scene finished at `90,695 ms`.*

### 4.2 Windows Edge Process Memory (`Get-Process msedge` / `Win32_Process`)
| Run | Edge Total Working Set | Edge Total Private | GPU Process (WS / Private) | Renderer Processes (WS / Private) | JS Heap Peak |
| --- | ---: | ---: | ---: | ---: | ---: |
| `loading-cold-1920x1080-default` | 1,297.09 MB (1.27 GiB) | 1,960.32 MB (1.91 GiB) | 534.28 / 1,131.40 MB | 452.52 / 708.35 MB | n/a |
| `loading-warm-1920x1080-default` | 1,531.09 MB (1.50 GiB) | 1,625.13 MB (1.59 GiB) | 801.35 / 877.50 MB | 470.61 / 657.21 MB | n/a |
| `club-corridor-walk-1920x1080-default` | 1,443.27 MB (1.41 GiB) | 1,784.54 MB (1.74 GiB) | 690.20 / 1,039.75 MB | 474.45 / 625.05 MB | 302.58 MB |
| `club-corridor-walk-1280x720-default` | 1,472.13 MB (1.44 GiB) | 1,737.83 MB (1.70 GiB) | 627.97 / 993.55 MB | 532.30 / 624.44 MB | 302.63 MB |
| `match-default-1920x1080-low` | 1,468.88 MB (1.43 GiB) | 1,210.17 MB (1.18 GiB) | 464.77 / 428.85 MB | 701.87 / 672.47 MB | 308.78 MB |
| `match-default-1280x720-low` | 1,400.36 MB (1.37 GiB) | 1,164.05 MB (1.14 GiB) | 415.53 / 380.74 MB | 710.46 / 679.63 MB | 314.93 MB |

---

## 5. Hitches (> 50 ms)

On this Intel HD 520 GPU, most `1920x1080 default` scenes have a baseline frame time above 50 ms (`50–253 ms`), so every steady-state frame registers `> 50 ms` (full per-frame arrays are preserved in every file under `docs/perf/`). Below are every **shader-compile hitch (`programsDelta > 0`)** and every **major freeze (`>= 250 ms` in corridor walks, `>= 500 ms` in other scenes)** with exact timestamps, rooms, nearest doorways, and program counts.

### 5.1 Corridor Walk Hitches (The Door-Passing Freeze)

#### `club-corridor-walk-1920x1080-default.json` (92 frames > 50 ms; programs `98 -> 112`)
Door markers: `door:office:out` @ `11,089 ms` (progs 100), `door:boardroom:out` @ `15,485 ms` (progs 102), `door:press:out` @ `22,050 ms` (progs 104).

| Time (ms) | Frame (ms) | Room | Coach X | Nearest Door (dist) | Programs | Program Rise? | Draws | Triangles |
| ---: | ---: | --- | ---: | --- | :---: | :---: | ---: | ---: |
| 390 | 415.5 | corridor | -15.00 | office (3.75 m) | 98 -> 98 | No | 468 | 316,302 |
| 806–2,723 | 299.5–349.7 (×7) | corridor | -14.87 .. -14.00 | office (3.65–3.01 m) | 98 -> 98 | No | 450–468 | 311,370–316,302 |
| **7,673** | **4,949.5** | corridor | -13.84 | **office (2.91 m)** | **98 -> 100** | **Yes (+2)** | 448 | 308,146 |
| 8,589 | 899.5 | corridor | -13.64 | office (2.78 m) | 100 -> 100 | No | 444 | 301,314 |
| 9,055–9,872 | 250.1–316.4 (×5) | corridor | -13.30 .. -12.78 | office (2.60–2.38 m) | 100 -> 100 | No | 293–426 | 236,178–287,450 |
| 10,806 | 467.1 | corridor | -12.20 | office (2.26 m) | 100 -> 100 | No | 191 | 138,761 |
| 11,056 | 250.1 | corridor | -12.02 | office (2.25 m) | 100 -> 100 | No | 188 | 138,725 |
| **14,655** | **731.3** | corridor | -7.79 | **boardroom (2.55 m)** | **100 -> 102** | **Yes (+2)** | 143 | 113,611 |
| **20,937** | **4,814.4** | corridor | -5.63 | **press (2.34 m)** | **102 -> 104** | **Yes (+2)** | 185 | 189,437 |
| 21,787 | 832.9 | corridor | -5.43 | press (2.29 m) | 104 -> 104 | No | 184 | 189,435 |
| 24,020 | 500.1 | corridor | -2.86 | press (3.11 m) | 104 -> 104 | No | 144 | 144,996 |

*(Between `t = 24 s` and `t = 30 s`, as the coach approached the dressing room door at `x = 0.86`, `programs` rose from `104` to `112` (+8) on the final frame right at report teardown.)*

#### `club-corridor-walk-1280x720-default.json` (62 frames > 50 ms; programs `99 -> 119`)
Door markers: `door:office:out` @ `1,736 ms` (progs 99), `door:boardroom:out` @ `3,489 ms` (progs 103), `door:press:out` @ `9,659 ms` (progs 106), `door:dressing:out` @ `24,331 ms` (progs 114).

| Time (ms) | Frame (ms) | Room | Coach X | Nearest Door (dist) | Programs | Program Rise? | Draws | Triangles |
| ---: | ---: | --- | ---: | --- | :---: | :---: | ---: | ---: |
| 287 | 299.9 | corridor | -15.00 | office (3.75 m) | 99 -> 99 | No | 468 | 316,302 |
| **3,154** | **433.9** | corridor | -7.81 | **boardroom (2.55 m)** | **99 -> 101** | **Yes (+2)** | 145 | 113,827 |
| **3,337** | **166.6** | corridor | -7.34 | **boardroom (2.37 m)** | **101 -> 102** | **Yes (+1)** | 192 | 212,882 |
| **3,420** | **83.1** | corridor | -6.95 | **boardroom (2.28 m)** | **102 -> 103** | **Yes (+1)** | 190 | 212,786 |
| **5,070** | **1,449.6** | corridor | -5.81 | **boardroom (2.38 m)** | **103 -> 104** | **Yes (+1)** | 166 | 165,707 |
| **9,586** | **4,515.9** | corridor | -5.41 | **press (2.29 m)** | **104 -> 106** | **Yes (+2)** | 192 | 192,556 |
| **24,167** | **12,680.2** | corridor | 0.90 | **dressing (2.33 m)** | **106 -> 114** | **Yes (+8)** | 355 | 361,090 |
| 25,934 | 584.1 | corridor | 5.81 | dressing (4.86 m) | 114 -> 114 | No | 217 | 266,402 |

*(Between `x = 5.81` and `x = 7.14`, programs rose from `114` to `119` (+5) as the tunnel arch view entered frustum.)*

#### `club-corridor-walk-1920x1080-default-visible.json` (16 frames > 50 ms; programs `67 -> 88`, `dpr = 1.5`)
- Door marker: `door:office:out` @ `6,549 ms` (progs 67); `max = 1,416.3 ms`, sustained `250–950 ms` frames near office (`draws = 404–446`), programs jumped `67 -> 88` (`+21`) as the coach moved past `x = -11.17` toward `boardroom`.

### 5.2 Other Club & Match Shader-Compile and Major (> 500 ms) Hitches
| Scene & Config | Time (ms) | Frame (ms) | Room / Context | Programs | Program Rise? | Draws | Triangles |
| --- | ---: | ---: | --- | :---: | :---: | ---: | ---: |
| `club-office-orbit` 1920x1080 default | 24,065 | 1,566.4 | office (office 4.3 m) | 52 -> 52 | No | 87 | 53,270 |
| `club-office-orbit` 1280x720 default | 11,934 | 799.5 | office (office 4.3 m) | 53 -> 53 | No | 83 | 68,657 |
| `club-dressing` 1920x1080 default | 344 | 350.4 | dressing (1.51 m) | **132 -> 134** | **Yes (+2)** | 283 | 269,606 |
| `club-dressing` 1920x1080 default | 1,343 | 949.4 | dressing (1.51 m) | 134 -> 134 | No | 263 | 268,658 |
| `club-dressing` 1280x720 default | 290 | 299.2 | dressing (1.21 m) | **139 -> 141** | **Yes (+2)** | 281 | 269,762 |
| `club-dressing` 1280x720 default | 6,490 | 1,966.8 | dressing (1.46 m) | 141 -> 141 | No | 269 | 269,094 |
| `club-tunnel` 1920x1080 default | 871 | 867.2 | tunnel (0.80 m) | 142 -> 142 | No | 105 | 260,341 |
| `club-exterior` 1920x1080 default | 693 | 716.5 | exterior | 156 -> 156 | No | 77 | 245,520 |
| `club-exterior-matchday` 1920x1080 default | 3,376 | 3,483.2 | exterior (matchday) | **165 -> 167** | **Yes (+2)** | 132 | 695,424 |
| `club-exterior-matchday` 1280x720 default | 8,931 | 8,948.7 | exterior (matchday) | **167 -> 169** | **Yes (+2)** | 132 | 695,424 |
| `match-default` 1920x1080 default | 13,441 | 699.5 | match | **30 -> 31** | **Yes (+1)** | 148 | 145,791 |
| `match-default` 1920x1080 default | 14,224 | 783.2 | match | 31 -> 31 | No | 137 | 130,834 |
| `match-default` 1280x720 default | 9,285 | 666.8 | match | **30 -> 31** | **Yes (+1)** | 139 | 139,901 |
| `match-default` 1920x1080 low | 6,077 | 3,549.4 | match | 26 -> 26 | No | 233 | 177,817 |
| `match-default` 1920x1080 low | 13,842 | 483.0 | match | **26 -> 27** | **Yes (+1)** | 136 | 124,025 |
| `match-default` 1280x720 low | 7,650 | 250.0 | match | **26 -> 27** | **Yes (+1)** | 132 | 123,813 |
| `match-default` 1920x1080 default (`visible`) | 2,663 | 349.5 | match (visible) | **25 -> 26** | **Yes (+1)** | 242 | 206,127 |
| `match-default` 1920x1080 default (`visible`) | 3,880 | 882.6 | match (visible) | **26 -> 27** | **Yes (+1)** | 213 | 189,142 |
| `match-default` 1920x1080 default (`visible`) | 9,030 | **5,149.7** | match (visible) | **27 -> 30** | **Yes (+3)** | 234 | 201,912 |
| `match-default` 1920x1080 default (`visible`) | 26,311 | 1,916.9 | match (visible) | **30 -> 31** | **Yes (+1)** | 171 | 157,815 |
| `match-goal` 1920x1080 default | 10,236 | 683.2 | match (goal replay) | **31 -> 32** | **Yes (+1)** | 84 | 69,376 |
| `match-goal` 1280x720 default | 11,143 | 1,566.6 | match (goal replay) | **31 -> 32** | **Yes (+1)** | 138 | 105,331 |
| `match-goal` 1920x1080 low | 9,905 | 549.9 | match (goal replay) | **27 -> 28** | **Yes (+1)** | 112 | 80,104 |
| `match-goal` 1280x720 low | 8,575 | 466.7 | match (goal replay) | **27 -> 28** | **Yes (+1)** | 69 | 52,748 |

---

## 6. Against the OpenGame Limits

| OpenGame Limit | Verdict | Measured Number(s) |
| --- | :---: | --- |
| **45 fps median at 1920x1080** | **FAIL** | **Club (`default`, headless):** `3.95–14.99 fps` median across all 10 rooms (`4.00 fps` visible corridor). **Match (`default`, headless):** `14.95–20.00 fps` median (`8.53 fps` visible). Only **Match on `Low` at `1920x1080`** passes on Broadcast (`57.14 fps`), Rain (`58.14 fps`), and Goal (`58.82 fps`), while default/Key/Ext/Full/Tactical on `1920x1080 low` sit at `30.12–30.86 fps`. (`1280x720 low` Match holds `59.52–59.88 fps` across all 8 scenarios.) |
| **First frame within 30 s** | **PASS** (UI) / **FAIL** (3D title scene) | First Contentful Paint is **1.46 s** cold / **0.30 s** warm (PASS). However, the 3D title backdrop veil (`.title__night.is-gone`) took **90.7 s** cold on this GPU. |
| **Playable in 10 s** | **FAIL** (Club walkable) / **PASS** (Title menu) | Title menu becomes interactive in **5.54 s** cold / **2.23 s** warm, but entering the club (`Accept The Job` / `Continue` -> walkable 3D club) took **82.0 s** cold and **91.7 s** warm. |
| **1.2 GiB (1,228.8 MiB) peak memory** | **FAIL** | Edge total process Working Set reached **1,443.27 MB (1.41 GiB)** / Private **1,784.54 MB (1.74 GiB)** during `club-corridor-walk` (`1920x1080 default`), **1,531.09 MB (1.50 GiB)** WS / **1,960.32 MB (1.91 GiB)** Private during loading, and **1,468.88 MB (1.43 GiB)** WS (**1,210.17 MB / 1.18 GiB** Private) during `match-default` (`1920x1080 low`). JS heap alone peaked at **322.50 MB** in Club and **656.37 MB** in `match-rain` (`1920x1080 default`). |

---

## 7. Likely Causes (Backed by Numbers Only)

1. **Mid-game synchronous shader compilation in the Club (primary cause of the corridor door freeze):**
   - Even after `ClubScene.isWarm()` reports `true`, `renderer.info.programs.length` climbs from **51** in the office to **98 -> 112** (`1080p`) / **99 -> 119** (`720p`) during the corridor walk, **132 -> 134** in dressing, **142** in tunnel, **156** in exterior, and **165 -> 169** on matchday exterior — **+118 late shader programs** compiled after warm-up.
   - Every major corridor freeze coincides directly with crossing the `~2.4 m` door-open radius (`office`: `4,949.5 ms`, `+2` programs; `boardroom`: `731.3 ms` / `1,449.6 ms`, `+2..+5` programs; `press`: `4,814.4 ms` / `4,515.9 ms`, `+2` programs; `dressing`: **`12,680.2 ms`**, **`+8` programs**).
   - In `MatchScene`, a `+1` program compile occurs mid-match (`30 -> 31` on Default, `26 -> 27` on Low) and another `+1` on the goal moment (`31 -> 32` / `27 -> 28`), accounting for `250–1,567 ms` hitches (and `+6` compiles / `5,149.7 ms` in the visible run).

2. **Highest draw calls and triangle counts:**
   - **Corridor walk** spikes to **468 draw calls** and **361,090 triangles** when multiple adjacent rooms are open/visible simultaneously (office end: `448–468` draws, `308k–316k` tris; dressing doorway: `355` draws, `361k` tris).
   - **Dressing room** is the slowest stationary room at **3.95 fps (`1080p`) / 4.26 fps (`720p`)** with **255–269 median draw calls** (`305` max) and **268,006–269,094 triangles**. Because halving pixels from 1080p to 720p only improves dressing from `3.95` to `4.26 fps`, its bottleneck is draw-call/pass submission and per-object shading rather than framebuffer fill alone.
   - **Exterior (matchday)** has the highest geometry load in the game at **649,902 median / 695,424 peak triangles** (`129–132` draws) vs `245,520` triangles on Wednesday afternoon (`+404k` triangles on matchday), plus a `3,483–8,949 ms` shader-compile spike (`+2` programs).
   - **Match Tactical camera** is the heaviest match view at **418 median / 424 max draw calls** and **339,266 median / 346,458 max triangles** (vs `245–270` draws and `206k–215k` tris on Broadcast).

3. **Fill-rate, post-processing, shadows, and uncapped `devicePixelRatio`:**
   - In `MatchScene`, switching from `default` (`Medium`: post-processing + shadow maps) to `Low` at `1920x1080` increases Broadcast median FPS **3.78×** (`15.11 -> 57.14 fps`), Rain **2.93×** (`19.84 -> 58.14 fps`), and Goal **2.94×** (`20.00 -> 58.82 fps`), and at `1280x720 low` holds a flat **59.88 fps** (`p50 = 16.7 ms`, `0` hitches > 50 ms in Ext/Full/Broadcast/Tactical) despite draw calls staying nearly unchanged (`245` -> `244`). This shows `MatchScene` at `default` quality is overwhelmingly **GPU fragment / post-processing / shadow-pass bound** on Intel HD 520.
   - In `ClubScene`, `settings.quality = 'Low'` has no effect (draw calls `87`, triangles `53,270` unchanged), and `ClubScene` sets `pixelRatio = Math.min(window.devicePixelRatio, 2)`. In the visible laptop window (`dpr = 1.5`), rendering at `1.5×` DPR (`2.25×` pixels) plus DWM compositing cut `club-corridor-walk` from `8.50 fps` to **`4.00 fps`** and `match-default` from `15.06 fps` to **`8.53 fps`**.

4. **Memory pressure (GPU process dominates, JS heap does not leak during corridor walk):**
   - Across the 30 s corridor walk itself, JS heap stayed flat (`301.08 -> 295.98 MB` at 1080p, `301.65 -> 297.80 MB` at 720p), showing no rapid JS leak during walking.
   - Total memory exceeds 1.2 GiB primarily due to the **Edge GPU process (`534–801 MB` Working Set / `878–1,131 MB` Private)** holding up to **409 WebGL textures** and **411 geometries** across all preloaded club rooms simultaneously, combined with **452–710 MB** in the renderer process (`302–322 MB` JS heap in Club; up to `656.37 MB` JS heap peak in `match-rain`).

5. **Cold vs warm load time (`82.0 s` vs `91.7 s`):**
   - First Contentful Paint drops `5×` with a warm cache (`1,464 ms -> 296 ms`) and title usability drops `2.5×` (`5,544 ms -> 2,231 ms`), confirming network fetch is fast.
   - Because `Continue` with a warm HTTP cache (`91.7 s`) is no faster than a cold load (`82.0 s`), club loading time is dominated by **CPU/GPU GLB/KTX2 decoding and synchronous shader warm-up**, not download time.

---

## 8. Step 4 Load-Time & Memory Breakdown (`?perf=1` Timing Spans)

Measured on this laptop (`Intel Core i5-6300U 2C/4T`, `Intel HD Graphics 520 D3D11`, `7.88 GiB RAM`, Edge headless GPU `1920x1080`, `Auto -> Low`) with dev-only (`import.meta.env.DEV` + `?perf=1`) spans around model downloads, GLB parsing, KTX2 transcoding, Rapier WASM + collision builds, GPU texture uploads, offscreen shader compile/draws, and title/loading curtain transitions.

### 8.1 Before Step 4 Fixes (`step4-before.json`)
- **Why the 3D title backdrop was slow (`33.3 s` cold after Step 3; `90.7 s` in baseline):**
  1. `src/App.tsx` started `prefetchClub()` (2 parallel workers for all 9 GLBs) `800 ms` after mount — before the title screen even finished downloading `grounds.glb`.
  2. `ClubScene` constructor immediately loaded `office.glb` and started `warmUp()` (`exterior+corridor` + all Phase 2 rooms) even in `mode='title'`.
  3. `ClubScene.loadRoom('exterior')` ran `ensureCollision()` on the title screen (where there is no walking coach), stalling `title:ready-shown` by `13.3–17.2 s` waiting on `rapier-wasm` + `Room_exterior` trimesh building (`1,032 ms`) while fighting KTX2 workers.
  4. `KTX2Loader` had **297** texture transcode calls for only **204** unique URLs (**93 duplicate shared-texture fetches/transcodes/VRAM uploads** across rooms) and defaulted to 4 WASM workers thrashing 2 CPU cores.
  5. Every uploaded `CompressedTexture` retained its CPU-side `mipmaps` (`Uint8Array`) buffers in renderer RAM even after GPU upload (`420` GPU textures, `274.7–293.3 MB` JS heap, `1,785–2,610 MB` Edge Working Set).

### 8.2 Phase-by-Phase Comparison (Before vs After Step 4 Fixes)

| Flow & Metric | Baseline (`PERF.md` §4) | Step 4 Before (`Auto/Low`) | Step 4 After (`Auto/Low`) |
| --- | ---: | ---: | ---: |
| **Cold Title** — First Contentful Paint | 1,464 ms | 780 ms | **320 ms** |
| **Cold Title** — Menu interactive | 5,544 ms | 3,817 ms | **1,981 ms** |
| **Cold Title** — 3D backdrop ready (`title:ready-shown`) | 90,695 ms | 33,308 ms | **17,086 ms** (`grounds.glb` parse `5.39 s`) |
| **Cold `Continue` -> Club walkable** | 82,014 ms | — | **15,405 ms** (Phase 1 warm-up `13.22 s`) |
| **Warm Title** — Menu interactive | 2,231 ms | 2,869 ms | **2,140 ms** |
| **Warm Title** — 3D backdrop ready (`title:ready-shown`) | — | 17,701 ms | **8,918 ms** |
| **Warm `Continue` -> Club walkable** | 91,689 ms | — | **6,552 ms** (Phase 1 warm-up `4.46 s`) |
| **Cold Direct Hub (`office`) -> Club walkable** | — | 33,169 ms | **25,317 ms** (Phase 1 models `7.56 s` vs `13.62 s`) |
| **Unique / Total KTX2 transcodes (all 7 club rooms)** | ~409 | 204 / 297 | **204 / 204** (`-93` duplicates) |
| **All-rooms GLB parse sum (Warm Title + prefetch)** | — | 120,267 ms (cold) | **10,089 ms** warm / **46,679 ms** cold |

### 8.3 Per-Phase Timings (`step4-after.json`, Cold `Title -> Continue -> Club` & Cold Direct Hub)

| Phase | Cold `Title -> Continue -> Club` | Warm `Title -> Continue -> Club` | Cold Direct Hub (`office`) |
| --- | --- | --- | --- |
| Model downloads (GLB) | `grounds` 275 ms, `corridor` 91 ms, `office` 1,327 ms (10 files total 5,602 ms) | 10 files total 1,494 ms | `office` 601 ms, `corridor` 215 ms, `coach` 565 ms |
| GLB parse (+ KTX2 transcode) | `grounds` 5,387 ms, `corridor` 21,386 ms (prefetched during title), `office` 5,978 ms | `grounds` 2,546 ms, `corridor` 3,203 ms, `office` 1,802 ms, `dressing` 953 ms | `office` 3,040 ms, `corridor` 7,322 ms (Phase 1 models total **7,562 ms**) |
| Texture GPU upload (`initTexture`) | `exterior` 24 ms (149 tex), `corridor` 163 ms (66 tex); all 7 rooms **963 ms** | `exterior` 17 ms, `corridor` 145 ms, `office` 172 ms | `office` 192 ms (56 tex), `corridor` 406 ms (59 tex) |
| Rapier WASM + collision build | WASM 1,682 ms; `exterior` 1,235 ms, `corridor` 154 ms; all 7 rooms **1,820 ms** | WASM 960 ms; `exterior` 588 ms, `corridor` 122 ms | WASM 3,459 ms; `office` 231 ms, `corridor` 407 ms |
| Shader compile + offscreen draw | Phase 1 `exterior+corridor` **9,796 ms** (+38 progs); Phase 2 `office` 3,831 ms, `dressing` 2,020 ms, `boardroom` 25 ms, `press` 21 ms, `tunnel` 14,152 ms (+31 progs) | Phase 1 `exterior+corridor` **2,636 ms**; Phase 2 `office` 1,980 ms, `dressing` 791 ms, `boardroom` 19 ms, `press` 17 ms, `tunnel` 7,673 ms | Phase 1 `office+corridor` **11,180 ms** (+32 progs); Phase 2 `exterior+corridor` 5,399 ms |
| Phase 1 total -> Curtain lifted | **13,215 ms** (`Continue` -> walkable **15,405 ms**) | **4,457 ms** (`Continue` -> walkable **6,552 ms**) | **20,406 ms** (nav -> walkable **25,317 ms**) |

### 8.4 Browser Process Memory per Phase (`step4-after.json`, Edge `Win32_Process`)

| Milestone | Edge Total WS | Edge Total Private | GPU Process (WS / Priv) | Renderer (WS / Priv) | JS Heap |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cold Title menu usable | 674.7 MB | 462.9 MB | 205.7 / 205.9 MB | 231.4 / 171.4 MB | — |
| **Cold `Continue` -> Club walkable** | **1,093.3 MB (1.07 GiB)** | **1,097.3 MB (1.07 GiB)** | 407.3 / 478.0 MB | 431.0 / 525.9 MB | 192.7 MB |
| Cold after Phase 2 (+311 CPU textures freed) | 1,317.6 MB (1.29 GiB) | 1,399.9 MB (1.37 GiB) | 651.4 / 745.5 MB | 413.7 / 563.8 MB | **130.7 MB** |
| Warm Title menu usable | 745.5 MB | 605.6 MB | — | — | — |
| Warm Title 3D backdrop ready | 1,076.7 MB (1.05 GiB) | — | — | — | 98.3 MB |
| **Warm `Continue` -> Club walkable** | 1,320.3 MB (1.29 GiB) | **1,098.6 MB (1.07 GiB)** | — | — | 215.7 MB |
| Warm after Phase 2 (+311 CPU textures freed) | 1,702.6 MB (1.66 GiB) | 1,510.4 MB (1.47 GiB) | — | — | **130.3 MB** |
| Cold Direct Hub (`office`, walkable) | 1,374.7 MB (1.34 GiB) | **1,108.1 MB (1.08 GiB)** | 518.2 / 490.1 MB | 582.5 / 512.2 MB | **134.8 MB** |

*Summary against Step 4 goals: Cold `Continue -> club walkable` is now **15.41 s** (warm **6.55 s**), meeting the `<= 20 s` goal, and Cold club-walkable browser memory is **1,093.3 MB WS / 1,097.3 MB Private** (under `1.2 GiB`). Once Phase 2 warms all 7 club rooms in the background, GPU VRAM for all 374 active room textures pushes Edge total memory to **1,317.6 MB WS / 1,399.9 MB Private** cold (still ~89–171 MB above 1.2 GiB total browser footprint, even after freeing 311 CPU-side mipmap buffers which cut JS heap from `274.7 MB` to `130.7 MB`).*

---

## 9. After — Final Side-by-Side Before/After Results (`gemini/speed`)

Measured on the exact same machine (`Intel Core i5-6300U`, `Intel HD Graphics 520`, `7.88 GiB RAM`, Edge `159.0.4402.55`) after Steps 1–4 (`d89ea3b`, `a9069a9`, `fb33b88`, `49d1014`). Default `Auto` now detects Intel HD 520 via `WEBGL_debug_renderer_info` and selects **`Low`** automatically (`"Auto (Low)"`). All raw JSONs are archived in `docs/perf/after-<scene>-<size>-<quality>.json` (73 files).

### 9.1 Club Scenes — Before vs After (`1920x1080` Headless GPU)

| Scene | Before `default` (FPS / p50 / Heap) | After `Medium` (FPS / p50 / Heap) | After `Auto -> Low` (FPS / p50 / Draws / Tris / Heap) | Gain (`default` -> `Auto`) |
| --- | ---: | ---: | ---: | :---: |
| `club-office-still` | 11.67 fps / 85.7 ms / 302.3 MB | 10.11 fps / 98.9 ms / 159.0 MB | **30.12 fps** / 33.2 ms / 87 / 53,270 / **143.4 MB** | **2.58×** |
| `club-office-orbit` | 10.27 fps / 97.4 ms / 295.3 MB | 14.77 fps / 67.7 ms / 159.8 MB | **30.12 fps** / 33.2 ms / 74 / 55,894 / **131.2 MB** | **2.93×** |
| `club-corridor-walk` | 8.50 fps / 117.7 ms / 302.6 MB | 7.13 fps / 140.2 ms / 166.6 MB | **20.12 fps** / 49.7 ms / 133 (468) / 108,223 / **136.9 MB** | **2.37×** |
| `club-dressing` | 3.95 fps / 253.0 ms / 301.4 MB | 6.69 fps / 149.4 ms / 162.8 MB | **14.93 fps** / 67.0 ms / 113 (472) / 74,708 / **143.2 MB** | **3.78×** |
| `club-press` | 9.94 fps / 100.6 ms / 302.0 MB | 14.79 fps / 67.6 ms / 163.0 MB | **30.21 fps** / 33.1 ms / 45 / 61,132 / **138.8 MB** | **3.04×** |
| `club-boardroom` | 14.99 fps / 66.7 ms / 306.8 MB | 11.75 fps / 85.1 ms / 164.3 MB | **55.87 fps** / 17.9 ms / 42 / 48,678 / **141.1 MB** | **3.73×** |
| `club-tunnel` | 9.81 fps / 101.9 ms / 307.2 MB | 10.12 fps / 98.8 ms / 166.4 MB | **9.60 fps** / 104.2 ms / 323 / 304,640 / **141.5 MB** | 0.98× |
| `club-exterior` | 10.06 fps / 99.4 ms / 307.5 MB | 20.33 fps / 49.2 ms / 172.0 MB | **29.94 fps** / 33.4 ms / 77 / 106,020 / **151.3 MB** | **2.98×** |
| `club-training` | 10.28 fps / 97.3 ms / 320.6 MB | 25.71 fps / 38.9 ms / 184.0 MB | **30.03 fps** / 33.3 ms / 60 / 91,598 / **161.9 MB** | **2.92×** |
| `club-exterior-matchday` | 9.89 fps / 101.1 ms / 322.5 MB | 20.00 fps / 50.0 ms / 187.6 MB | **29.76 fps** / 33.6 ms / 129 / 510,402 / **165.5 MB** | **3.01×** |

### 9.2 Club Scenes — Before vs After (`1280x720` Headless GPU & Visible `1.5×` Desktop Window)

| Scene | Before `1280x720 default` | After `1280x720 Auto` (FPS / p50 / >50 ms / Heap) | Before `Visible 1.5×` | After `Visible 1.5× Auto` (`buf=1275x646`) |
| --- | ---: | ---: | ---: | ---: |
| `club-office-still` | 20.12 fps | **59.88 fps** / 16.7 ms / **0** / 155.1 MB | — | **58.48 fps** / 17.1 ms / 130.4 MB |
| `club-office-orbit` | 20.04 fps | **59.88 fps** / 16.7 ms / 2 / 155.0 MB | — | — |
| `club-corridor-walk` | 19.84 fps | **59.17 fps** / 16.9 ms / 106 / 163.7 MB | 4.00 fps | **20.58 fps** / 48.6 ms / 135.5 MB (**5.15×**) |
| `club-dressing` | 4.26 fps | **30.30 fps** / 33.0 ms / 11 / 169.1 MB (**7.11×**) | — | **59.17 fps** / 16.9 ms / 137.6 MB |
| `club-press` | 11.66 fps | **59.88 fps** / 16.7 ms / **0** / 159.4 MB (**5.14×**) | — | — |
| `club-boardroom` | 14.97 fps | **59.88 fps** / 16.7 ms / **0** / 163.1 MB (**4.00×**) | — | — |
| `club-tunnel` | 10.26 fps | **59.88 fps** / 16.7 ms / 4 / 166.5 MB (**5.84×**) | — | — |
| `club-exterior` | 11.85 fps | **59.88 fps** / 16.7 ms / **0** / 160.4 MB (**5.05×**) | — | **31.95 fps** / 31.3 ms / 138.5 MB |
| `club-training` | 11.72 fps | **59.88 fps** / 16.7 ms / **0** / 172.7 MB (**5.11×**) | — | — |
| `club-exterior-matchday` | 9.96 fps | **59.88 fps** / 16.7 ms / **0** / 183.5 MB (**6.01×**) | — | — |

### 9.3 Match Scenes — Before vs After (`1920x1080`, `1280x720`, & Visible `1.5×`)

| Scene | Before `1080p default` | After `1080p Medium` | After `1080p Auto -> Low` (FPS / p50 / Heap) | After `720p Auto` | Before `Visible 1.5×` | After `Visible 1.5× Auto` / `Medium` |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `match-default` | 15.06 fps | 14.97 fps | **30.03 fps** / 33.3 ms / **113.9 MB** | **59.52 fps** | 8.53 fps | **29.94 fps** (**3.51×**) / **15.06 fps** |
| `match-key` | 15.02 fps | 15.02 fps | **29.94 fps** / 33.4 ms / **72.8 MB** | **59.17 fps** | — | — |
| `match-ext` | 15.04 fps | 15.02 fps | **30.03 fps** / 33.3 ms / **75.7 MB** | **57.80 fps** | — | — |
| `match-full` | 19.42 fps | 15.04 fps | **29.94 fps** / 33.4 ms / **79.4 MB** | **59.17 fps** | — | — |
| `match-broadcast` | 15.11 fps | 14.99 fps | **29.67 fps** / 33.7 ms / **79.9 MB** | **58.82 fps** | — | 14.95 fps / 15.02 fps |
| `match-tactical` | 14.95 fps | 14.90 fps | **19.92 fps** / 50.2 ms / **84.9 MB** | **30.21 fps** | — | — |
| `match-rain` | 19.84 fps | 19.96 fps | **30.30 fps** / 33.0 ms / **164.2 MB** | **30.03 fps** | — | — |
| `match-goal` | 20.00 fps | 19.80 fps | **55.56 fps** / 18.0 ms / **184.8 MB** | **58.48 fps** | — | — |

### 9.4 Memory — Before vs After (`Win32_Process` Edge Footprint & JS Heap)

| Scenario | Before (WS / Private / JS Heap) | After `Auto -> Low` (WS / Private / JS Heap) | Delta |
| --- | ---: | ---: | :---: |
| Cold `Continue -> Club walkable` | 1,297.1 MB / 1,960.3 MB / ~302 MB | **1,093.3 MB / 1,097.3 MB / 192.7 MB** | **-204 MB WS / -863 MB Priv** |
| Cold Club after Phase 2 (all 7 rooms) | 1,443.3 MB / 1,784.5 MB / 302.6 MB | **1,317.6 MB / 1,399.9 MB / 130.7 MB** | **-126 MB WS / -385 MB Priv / -172 MB Heap** |
| `match-default` (`1920x1080`) | 1,468.9 MB / 1,210.2 MB / 308.8 MB | **1,079.1 MB / 764.6 MB / 113.9 MB** | **-390 MB WS / -446 MB Priv / -195 MB Heap** |
| `match-default` (`1280x720`) | 1,400.4 MB / 1,164.1 MB / 314.9 MB | **1,180.2 MB / 881.6 MB / 121.1 MB** | **-220 MB WS / -283 MB Priv / -194 MB Heap** |

### 9.5 Updated Verdict Against the OpenGame Limits

| OpenGame Limit | Before Verdict | After Verdict | Measured Numbers (`Intel HD 520`, `Auto -> Low`) |
| --- | :---: | :---: | --- |
| **45 fps median at 1920x1080** | **FAIL** | **PARTIAL / FAIL on 1080p HD 520** (**PASS at 720p & visible 1.5× rooms**) | At native `1920x1080` (`dpr=1`), **boardroom (`55.87 fps`)** and **match-goal (`55.56 fps`)** pass; most rooms (`office` `30.12`, `press` `30.21`, `exterior` `29.94`, `training` `30.03`, `exterior-matchday` `29.76`) and match modes (`default`/`key`/`ext`/`full`/`broadcast`/`rain` `29.67–30.30 fps`) sit in D3D11's 2-VSync `33.3 ms` (`30 fps`) bucket due to Intel HD 520 24-EU 1080p PBR fragment throughput (`2.07M` px), while `corridor-walk` (`20.12`), `match-tactical` (`19.92`), `dressing` (`14.93`, 60 individual locker `CanvasTexture` meshes), and `tunnel` (`9.60`, `323` draws / `304k` tris rendering full `MatchGround`) remain below 30 fps. At `1280x720 Auto`, **9/10 club rooms (`59.17–59.88 fps`)** and **6/8 match scenes (`57.80–59.52 fps`)** pass easily; in a real `1.5×`-scaled visible laptop window (`1275x646`), `office` (`58.48 fps`) and `dressing` (`59.17 fps`) pass. |
| **First frame within 30 s** | **PASS (UI) / FAIL (3D title)** | **PASS** | Cold FCP **0.32 s**, cold 3D title backdrop ready **17.09 s** (down from `90.7 s` — **5.3× faster**), warm 3D title **8.92 s**. |
| **Playable in 10 s** (Step 4 goal: `<= 20 s` Continue -> walkable) | **FAIL** (`82.0 s` / `91.7 s`) | **PASS (Warm & Step 4 Cold goal)** / **FAIL (Cold 10 s)** | Title menu interactive in **1.98 s** cold / **2.14 s** warm. `Continue -> club walkable`: **15.41 s** cold (meets `<= 20 s` Step 4 goal, down from `82.0 s`) and **6.55 s** warm (meets `<= 10 s` OpenGame limit, down from `91.7 s`). |
| **1.2 GiB (1,228.8 MiB) peak memory** | **FAIL** (`1.41–1.91 GiB`) | **PASS (Match & Cold Club entry)** / **Borderline after Phase 2** | **PASS:** Cold `Continue -> club walkable` **1,093.3 MB WS / 1,097.3 MB Private** (`1.07 GiB`), `match-default 1080p Auto` **1,079.1 MB WS / 764.6 MB Private** (`1.05 GiB`), `match-default 720p Auto` **1,180.2 MB WS / 881.6 MB Private** (`1.15 GiB`). **Over limit after all 7 Phase 2 rooms warm up:** `1,317.6 MB WS / 1,399.9 MB Private` cold (`1.29–1.37 GiB`, dominated by GPU VRAM for all 374 simultaneous room textures even after freeing 311 CPU mipmaps). |
