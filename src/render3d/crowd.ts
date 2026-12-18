// Implements SPEC §14.2 crowd (v1.8 rebuild, REVIEW-M4 T14; people pass, Dec).
// Supporters are instanced billboards seated on the stand rakes (standLayout.ts): eight different people (skin
// tones, hair, caps, beanies, scarves) drawn into a sprite sheet, each with an arms-up frame. Only the shirt and
// the scarf take a colour (home colours, away colours in their block, dark coats for the rest); faces, hair and
// hands keep their own. They bob gently; the scoring side's sections jump with their arms up for 3 s. All motion and
// frame choice run in the vertex shader: no per-frame CPU work, one draw call.
import * as THREE from 'three';
import { Club, Side } from '../core/types';
import { QualityPreset } from './types';
import { createSafeCanvas } from './canvasHelper';
import { assetUrl } from '../assets/registry';
import { STANDS, treadY, standToWorld, isAwayBlock, hash01, isAisle, SEAT_PITCH, readableColor, inVomitory, type StandDef } from './standLayout';

export interface CrowdBundle {
  group: THREE.Group;
  triggerGoal: (side: Side) => void;
  /** A side's supporters react for a few seconds (shots, saves, misses, fouls: MatchScene maps the events). */
  react: (side: Side, mood: CrowdMood, seconds: number) => void;
  update: (delta: number) => void;
  dispose: () => void;
}

export interface CrowdOptions {
  /** Seats to leave empty (the club walk's notch round the tunnel: see StadiumOptions.notch). */
  notch?: { stand: StandDef['key']; halfWidth: number; height: number };
  /** Stands with nobody in them. */
  omitStands?: StandDef['key'][];
}

const VARIANTS = 8;

/** The baked sheet (public/assets/images/crowd/people.png): one row per fan, one column per pose. */
const FANS = 14;
const POSES = 13;
// Seated poses, then the standing ones (the end stands: tools/blender/build_crowd_sheet.py).
const P = { knees: 0, folded: 1, lean: 2, appeal: 3, clapA: 4, clapB: 5, point: 6, head: 7, up: 8, sIdle: 9, sClapA: 10, sClapB: 11, sUp: 12 } as const;
/** A seated fan's feet are this far below the seat (the tread they sit on). */
const SEAT_DROP = 0.45;
/** A standing fan stands this far in front of the seat (clear of the pan), toward the pitch. */
const STAND_FWD = 0.3;

export type CrowdMood = 'calm' | 'tense' | 'nearMiss' | 'appeal' | 'applause';
const MOOD: Record<CrowdMood, number> = { calm: 0, tense: 1, nearMiss: 2, appeal: 3, applause: 4 };
const CW = 64; // sprite cell
const CH = 128;

/**
 * The sprite sheet: VARIANTS people across, two poses down (seated arms down, arms up). Colour sheet and a mask
 * sheet (red = shirt, green = scarf or beanie: the parts that take a colour).
 */
function supporterSheets(): { map: THREE.CanvasTexture; mask: THREE.CanvasTexture } {
  const W = CW * VARIANTS;
  const H = CH * 2;
  const c = createSafeCanvas(W, H);
  const m = createSafeCanvas(W, H);
  const ctx = c.getContext('2d');
  const mx = m.getContext('2d');
  const skins = ['#f0c8a4', '#d6a079', '#a8704c', '#6a4330'];
  const hairs = ['#2b2118', '#5a3c22', '#c9a45c', '#8e8c86'];
  if (ctx && mx) {
    for (let v = 0; v < VARIANTS; v++) {
      for (let pose = 0; pose < 2; pose++) {
        const ox = v * CW;
        const oy = pose * CH;
        const skin = skins[(v * 3) % skins.length]!;
        const hair = hairs[(v + 1) % hairs.length]!;
        const both = (fill: string, maskFill: string, draw: (g: CanvasRenderingContext2D) => void) => {
          ctx.fillStyle = fill;
          draw(ctx);
          mx.fillStyle = maskFill;
          draw(mx);
        };
        const shirt = (g: CanvasRenderingContext2D) => {
          g.beginPath();
          g.moveTo(ox + 9, oy + CH);
          g.quadraticCurveTo(ox + 8, oy + 66, ox + 32, oy + 62);
          g.quadraticCurveTo(ox + 56, oy + 66, ox + 55, oy + CH);
          g.closePath();
          g.fill();
        };
        // Arms: down by the sides (seated), or up in a V (a goal).
        const arm = (g: CanvasRenderingContext2D, side: number) => {
          g.beginPath();
          if (pose === 0) {
            g.moveTo(ox + 32 + side * 20, oy + 70);
            g.quadraticCurveTo(ox + 32 + side * 27, oy + 92, ox + 32 + side * 22, oy + 118);
            g.lineTo(ox + 32 + side * 15, oy + 116);
            g.quadraticCurveTo(ox + 32 + side * 19, oy + 92, ox + 32 + side * 13, oy + 74);
          } else {
            g.moveTo(ox + 32 + side * 14, oy + 70);
            g.lineTo(ox + 32 + side * 29, oy + 16);
            g.lineTo(ox + 32 + side * 21, oy + 13);
            g.lineTo(ox + 32 + side * 7, oy + 72);
          }
          g.closePath();
          g.fill();
        };
        // Sleeves take the shirt colour; hands are skin.
        both('#ffffff', '#ff0000', (g) => {
          shirt(g);
          arm(g, -1);
          arm(g, 1);
        });
        ctx.fillStyle = skin;
        for (const side of [-1, 1]) {
          ctx.beginPath();
          if (pose === 0) ctx.arc(ox + 32 + side * 19, oy + 119, 4.5, 0, Math.PI * 2);
          else ctx.arc(ox + 32 + side * 26, oy + 12, 5, 0, Math.PI * 2);
          ctx.fill();
        }
        // Neck and head.
        ctx.fillStyle = skin;
        ctx.fillRect(ox + 27, oy + 52, 10, 12);
        ctx.beginPath();
        ctx.ellipse(ox + 32, oy + 42, 12, 14, 0, 0, Math.PI * 2);
        ctx.fill();
        // A hint of a face in shadow (eyes, the line of the mouth), so they read as people at a glance.
        ctx.fillStyle = 'rgba(40,25,20,0.55)';
        ctx.fillRect(ox + 26, oy + 41, 3, 2);
        ctx.fillRect(ox + 35, oy + 41, 3, 2);
        ctx.fillStyle = 'rgba(60,30,25,0.4)';
        ctx.fillRect(ox + 29, oy + 49, 6, 1.5);
        // Hair or hat, by variant.
        const style = v % VARIANTS;
        if (style === 1) {
          // Bald: nothing.
        } else if (style === 4) {
          // A beanie in the scarf colour.
          both('#ffffff', '#00ff00', (g) => {
            g.beginPath();
            g.ellipse(ox + 32, oy + 36, 13, 10, 0, Math.PI, 0);
            g.fill();
            g.fillRect(ox + 19, oy + 34, 26, 5);
          });
        } else if (style === 5) {
          // A dark cap with a peak.
          ctx.fillStyle = '#1d2026';
          ctx.beginPath();
          ctx.ellipse(ox + 32, oy + 35, 13, 9, 0, Math.PI, 0);
          ctx.fill();
          ctx.fillRect(ox + 20, oy + 34, 24, 3);
        } else {
          ctx.fillStyle = hair;
          ctx.beginPath();
          ctx.ellipse(ox + 32, oy + 34, 13, style === 6 || style === 2 ? 11 : 8, 0, Math.PI, 0);
          ctx.fill();
          if (style === 6 || style === 2) {
            // Longer hair down the sides.
            ctx.fillRect(ox + 19, oy + 33, 4, 20);
            ctx.fillRect(ox + 41, oy + 33, 4, 20);
          }
        }
        // A scarf round the neck on three in eight (the scarf colour).
        if (v % 3 === 0) {
          both('#ffffff', '#00ff00', (g) => {
            g.fillRect(ox + 22, oy + 56, 20, 7);
            if (pose === 0) g.fillRect(ox + 34, oy + 60, 6, 26);
          });
        }
      }
    }
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const mask = new THREE.CanvasTexture(m);
  return { map, mask };
}

export function createCrowd(
  homeClub: Club,
  awayClub: Club,
  quality: QualityPreset = 'Medium',
  opts: CrowdOptions = {},
): CrowdBundle {
  const group = new THREE.Group();
  group.name = 'Crowd';

  // A full house on Medium and High (still one draw call: the cost is the pixels the fans cover, measured Dec 16);
  // Low keeps about 3,600, packed into the front rows the cameras see up close and thinning toward the back, where the
  // seats are painted in crowd colours (StadiumOptions.occupancy) and read as people from across the pitch. (It was
  // 2,000 spread evenly: close to the touchline the front rows looked half empty.)
  const share = quality === 'High' ? 0.95 : quality === 'Medium' ? 0.9 : 0;

  // Collect candidate seats.
  const seats: { pos: THREE.Vector3; yaw: number; away: boolean; phase: number; stand: boolean; front: number }[] = [];
  const tmp = new THREE.Vector3();
  STANDS.forEach((s, sIdx) => {
    if (opts.omitStands?.includes(s.key)) return;
    const notch = opts.notch?.stand === s.key ? opts.notch : undefined;
    const spacing = SEAT_PITCH;
    const n = Math.floor(s.length / spacing);
    for (let r = 0; r < s.rows; r++) {
      for (let i = 0; i < n; i++) {
        const x = -s.length / 2 + (i + 0.5) * spacing;
        if (isAisle(s, x)) continue;
        if (notch && Math.abs(x) < notch.halfWidth && treadY(s, r) < notch.height) continue;
        if (inVomitory(s, x, r, 0.3)) continue;
        const z = r * s.rowDepth + s.rowDepth * 0.55;
        standToWorld(s, x, treadY(s, r), z, tmp);
        const away = isAwayBlock(s, x);
        seats.push({
          pos: tmp.clone(),
          yaw: s.yaw + Math.PI,
          away,
          phase: hash01(sIdx, r, i),
          // The ends stand: the home end (left) almost to a fan, the away supporters in their block of the right.
          stand: (s.key === 'left' && hash01(sIdx, r, i + 977) < 0.86) || (away && hash01(sIdx, r, i + 977) < 0.92),
          // How near the front (1 = the first row): Low fills by this.
          front: 1 - r / Math.max(1, s.rows - 1),
        });
      }
    }
  });
  // Low: nearly full in the first rows, a fifth at the back.
  const lowKeep = (f: number) => 0.1 + 0.8 * f * f * f;
  const chosen = seats.filter((st, i) => hash01(i, 3, 11) < (share > 0 ? share : lowKeep(st.front)));
  const count = chosen.length;

  // One unit quad, feet at the bottom; the shader sizes it for the sheet in use (see uReal).
  const geom = new THREE.PlaneGeometry(1, 1);
  geom.translate(0, 0.5, 0);
  const fallback = supporterSheets();
  const mat = new THREE.MeshLambertMaterial({ map: fallback.map, alphaTest: 0.5, side: THREE.DoubleSide });

  const uniforms = {
    uTime: { value: 0 },
    uJumpTeam: { value: 0 }, // 1 home, 2 away
    uJump: { value: 0 },
    uMask: { value: fallback.mask as THREE.Texture },
    /** 0: the drawn fallback sheet; 1: the baked Meshy fans (people.png), loaded after start. */
    uReal: { value: 0 },
    /** Each side's mood (MOOD codes) and how long it has held, in seconds: x home, y away. */
    uMood: { value: new THREE.Vector2(0, 0) },
    uMoodAge: { value: new THREE.Vector2(0, 0) },
    uFill: { value: 0.55 },
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aPhase;
        attribute float aStand;
        attribute float aTeam;
        attribute float aVar;
        attribute vec3 aShirt;
        attribute vec3 aScarf;
        uniform float uTime;
        uniform float uJumpTeam;
        uniform float uJump;
        uniform float uReal;
        uniform vec2 uMood;
        uniform vec2 uMoodAge;
        varying vec3 vShirt;
        varying vec3 vScarf;
        float h1(float n) { return fract(sin(n) * 43758.5453); }`,
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        float cheering = step(0.5, uJump) * (1.0 - step(0.5, abs(aTeam - uJumpTeam)));
        cheering *= step(0.25 + aPhase * 0.5, uJump); // some a beat late
        // Calm: each fan drifts between watching poses on a clock of their own (3.5 to 8.5 s a pose).
        float period = 3.5 + aPhase * 5.0;
        float slot = floor((uTime + aPhase * 31.0) / period);
        float r = h1(slot * 12.9898 + aPhase * 78.233);
        float pose = r < 0.36 ? ${P.knees}.0 : r < 0.6 ? ${P.folded}.0 : r < 0.8 ? ${P.lean}.0 : r < 0.88 ? ${P.appeal}.0 : r < 0.93 ? ${P.point}.0 : ${P.knees}.0;
        // Reacting: their side's mood, picked up a moment apart (up to 0.8 s).
        bool home = aTeam < 1.5;
        float mood = home ? uMood.x : uMood.y;
        float age = home ? uMoodAge.x : uMoodAge.y;
        float r2 = h1(aPhase * 913.7 + mood * 7.1 + floor(uTime / 9.0));
        float clap = ${P.clapA}.0 + step(0.5, fract(uTime * 2.6 + aPhase * 3.0));
        if (mood > 0.5 && age > aPhase * 0.8) {
          if (mood < 1.5) pose = r2 < 0.55 ? ${P.lean}.0 : r2 < 0.78 ? ${P.point}.0 : r2 < 0.9 ? clap : ${P.lean}.0; // tense
          else if (mood < 2.5) pose = r2 < 0.7 ? ${P.head}.0 : r2 < 0.86 ? ${P.appeal}.0 : ${P.lean}.0; // so close
          else if (mood < 3.5) pose = r2 < 0.45 ? ${P.appeal}.0 : r2 < 0.75 ? ${P.point}.0 : ${P.folded}.0; // ref!
          else pose = r2 < 0.82 ? clap : ${P.up}.0; // applause
        }
        if (cheering > 0.5) pose = ${P.up}.0;
        if (aStand > 0.5) {
          // On their feet: the standing version of whatever they're doing.
          pose = pose == ${P.clapA}.0 ? ${P.sClapA}.0 : pose == ${P.clapB}.0 ? ${P.sClapB}.0 : pose == ${P.up}.0 ? ${P.sUp}.0 : ${P.sIdle}.0;
          // Now and then the home end claps in time, together (7 s in every 41), when nothing else is going on.
          float chant = step(fract(uTime / 41.0), 7.0 / 41.0) * step(aTeam, 1.5) * step(mood, 0.5) * (1.0 - cheering);
          if (chant > 0.5 && aPhase > 0.12) pose = ${P.sClapA}.0 + step(0.5, fract(uTime * 2.1));
        }
        float flip = step(0.5, h1(aPhase * 41.3));
        float u = mix(uv.x, 1.0 - uv.x, flip * uReal);
        float fan = mod(aVar, ${FANS}.0);
        vec2 realUv = vec2((u + pose) / ${POSES}.0, 1.0 - (fan + 1.0 - uv.y) / ${FANS}.0);
        float oldPose = max(cheering, step(${P.head}.0, pose));
        vec2 oldUv = vec2((uv.x + mod(aVar, ${VARIANTS}.0)) / ${VARIANTS}.0, (uv.y + 1.0 - oldPose) * 0.5);
        vMapUv = mix(oldUv, realUv, uReal);
        vShirt = aShirt;
        vScarf = aScarf;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        // The baked fans: a 1 x 2 m frame, feet one step down (legs below the tread they sit on).
        // The drawn ones: 0.5 x 1 m, waist up.
        transformed.xy *= mix(vec2(0.5, 1.0), vec2(1.0, 2.0), uReal);
        transformed.y += mix(-0.08, -${SEAT_DROP} * (1.0 - aStand), uReal);
        transformed.z += ${STAND_FWD} * aStand * uReal;
        float ph = aPhase * 6.2831;
        transformed.y += sin(uTime * 1.7 + ph) * mix(0.03, 0.012, uReal);
        transformed.x += sin(uTime * 0.9 + ph * 1.7) * 0.03 * aStand * uReal; // weight from foot to foot
        transformed.x += sin(uTime * 0.6 + ph * 1.3) * 0.015 * uReal;
        transformed.y += cheering * abs(sin(uTime * 10.5 + ph)) * 0.38 * uJump;
        transformed.x += cheering * sin(uTime * 7.0 + ph) * 0.05;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uMask;
        uniform float uReal;
        uniform float uFill;
        varying vec3 vShirt;
        varying vec3 vScarf;`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec4 mk = texture2D(uMask, vMapUv);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vShirt, mk.r);
        // Baked scarves keep their folds (grey shading times the colour); drawn ones are flat.
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vScarf, diffuseColor.rgb * vScarf, uReal), mk.g);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // Light bounced up off a floodlit pitch: the stands' faces are never black at a night match.
        totalEmissiveRadiance += diffuseColor.rgb * uFill;`,
      );
  };
  mat.customProgramCacheKey = () => 'crowd-people-v4';

  // The baked fans (tools/blender/build_crowd_sheet.py + tools/content/crowd_sheet.py) replace the drawn sheet when
  // they arrive; until then (or if they never do) the drawn crowd stands in.
  let realMap: THREE.Texture | null = null;
  let realMask: THREE.Texture | null = null;
  const peopleUrl = assetUrl('images/crowd/people.png');
  const maskUrl = assetUrl('images/crowd/mask.png');
  if (peopleUrl && maskUrl && typeof document !== 'undefined') {
    const loader = new THREE.TextureLoader();
    Promise.all([loader.loadAsync(peopleUrl), loader.loadAsync(maskUrl)])
      .then(([m, k]) => {
        m.colorSpace = THREE.SRGBColorSpace;
        m.anisotropy = 4;
        k.minFilter = THREE.LinearFilter;
        k.generateMipmaps = false;
        realMap = m;
        realMask = k;
        mat.map = m;
        uniforms.uMask.value = k;
        uniforms.uReal.value = 1;
        mat.needsUpdate = true;
      })
      .catch(() => {
        /* keep the drawn crowd */
      });
  }

  const mesh = new THREE.InstancedMesh(geom, mat, Math.max(1, count));
  mesh.count = count;
  mesh.frustumCulled = false;
  const n = Math.max(1, count);
  const phases = new Float32Array(n);
  const stands = new Float32Array(n);
  const teams = new Float32Array(n);
  const vars = new Float32Array(n);
  const shirts = new Float32Array(n * 3);
  const scarves = new Float32Array(n * 3);

  // Replica shirts under floodlights: a navy or near-black kit still reads as its colour from the far stand.
  const home1 = readableColor(new THREE.Color(homeClub.colors.primary), 0.18);
  const home2 = readableColor(new THREE.Color(homeClub.colors.secondary), 0.18);
  const away1 = readableColor(new THREE.Color(awayClub.colors.primary), 0.18);
  const away2 = readableColor(new THREE.Color(awayClub.colors.secondary), 0.18);
  // What people wear to a game when it isn't the shirt: dark winter coats mostly, some colour, the odd pale one.
  const coats = [
    0x1f2a3d, 0x1a1b1e, 0x33363b, 0x3d4230, 0x7a6248, 0x3c5170, 0x6b6d70, 0x4a2228, 0x1f3a2e, 0x8a6d4a, 0x2a2e36,
    0x3b342e, 0x4a4a4a, 0xb9b2a2,
  ].map((c) => new THREE.Color(c));
  const dummy = new THREE.Object3D();
  chosen.forEach((seat, i) => {
    dummy.position.copy(seat.pos);
    dummy.rotation.set(0, seat.yaw + (seat.phase - 0.5) * 0.3, 0);
    const sc = 0.9 + seat.phase * 0.22;
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    const roll = hash01(i, 5, 2);
    let team = 1;
    let shirt: THREE.Color;
    let scarf: THREE.Color;
    // About half in the shirt or a club coat, the rest in their own coats; a third without a scarf (the scarf area
    // takes the coat's colour, a darker collar). The away block is more uniformly kitted out.
    const coat = coats[Math.floor(hash01(i, 31, 7) * coats.length)]!;
    const sRoll = hash01(i, 41, 3);
    if (seat.away) {
      team = 2;
      shirt = roll < 0.55 ? away1 : roll < 0.7 ? away2 : coat;
      scarf = sRoll < 0.55 ? away1 : sRoll < 0.75 ? away2 : shirt.clone().multiplyScalar(0.8);
    } else {
      shirt = roll < 0.4 ? home1 : roll < 0.52 ? home2 : coat;
      scarf = sRoll < 0.45 ? home1 : sRoll < 0.63 ? home2 : shirt.clone().multiplyScalar(0.8);
    }
    // No two shirts quite the same: washed, faded, new (a tenth either way).
    const k = 0.9 + hash01(i, 23, 9) * 0.2;
    shirts.set([shirt.r * k, shirt.g * k, shirt.b * k], i * 3);
    scarves.set([scarf.r, scarf.g, scarf.b], i * 3);
    phases[i] = seat.phase;
    stands[i] = seat.stand ? 1 : 0;
    teams[i] = team;
    vars[i] = Math.floor(hash01(i, 17, 4) * 120); // mod 8 (drawn) or mod 15 (baked) in the shader: 120 splits evenly both ways
  });
  geom.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
  geom.setAttribute('aStand', new THREE.InstancedBufferAttribute(stands, 1));
  geom.setAttribute('aTeam', new THREE.InstancedBufferAttribute(teams, 1));
  geom.setAttribute('aVar', new THREE.InstancedBufferAttribute(vars, 1));
  geom.setAttribute('aShirt', new THREE.InstancedBufferAttribute(shirts, 3));
  geom.setAttribute('aScarf', new THREE.InstancedBufferAttribute(scarves, 3));
  mesh.instanceMatrix.needsUpdate = true;
  group.add(mesh);

  let celebration = 0;
  const moodLeft = [0, 0]; // seconds each side's mood still holds: [home, away]
  const setMood = (side: Side, mood: CrowdMood, seconds: number) => {
    const k = side === 'home' ? 0 : 1;
    const v = MOOD[mood];
    // A stronger feeling isn't cut short by a weaker one.
    const cur = k === 0 ? uniforms.uMood.value.x : uniforms.uMood.value.y;
    if (moodLeft[k]! > 0.4 && cur === MOOD.nearMiss && mood === 'tense') return;
    if (k === 0) {
      if (uniforms.uMood.value.x !== v) uniforms.uMoodAge.value.x = 0;
      uniforms.uMood.value.x = v;
    } else {
      if (uniforms.uMood.value.y !== v) uniforms.uMoodAge.value.y = 0;
      uniforms.uMood.value.y = v;
    }
    moodLeft[k] = seconds;
  };
  return {
    group,
    triggerGoal: (side: Side) => {
      celebration = 3.0;
      uniforms.uJumpTeam.value = side === 'home' ? 1 : 2;
      // The other end sinks; when the jumping stops the scorers' fans applaud.
      setMood(side === 'home' ? 'away' : 'home', 'nearMiss', 5);
      setMood(side, 'applause', 7);
    },
    react: setMood,
    update: (delta: number) => {
      uniforms.uTime.value += delta;
      celebration = Math.max(0, celebration - delta);
      uniforms.uJump.value = celebration > 0 ? Math.min(1, celebration) : 0;
      uniforms.uMoodAge.value.x += delta;
      uniforms.uMoodAge.value.y += delta;
      for (let k = 0; k < 2; k++) {
        if (moodLeft[k]! <= 0) continue;
        moodLeft[k] = moodLeft[k]! - delta;
        if (moodLeft[k]! <= 0) {
          if (k === 0) uniforms.uMood.value.x = 0;
          else uniforms.uMood.value.y = 0;
        }
      }
    },
    dispose: () => {
      geom.dispose();
      mat.dispose();
      fallback.map.dispose();
      fallback.mask.dispose();
      realMap?.dispose();
      realMask?.dispose();
    },
  };
}
