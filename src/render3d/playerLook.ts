// Per-player looks on the one player.glb body: height, build, hairstyle, facial hair, tattoos,
// tape, undershirt sleeves and keeper gloves. Everything is chosen from the player's id and data,
// so a player always looks the same. The body has no UVs, so marks are drawn from bind-pose
// position in the shader (like the kit pattern), and the build is a bind-pose reshape before
// skinning, applied to every material of the body so seams never open.
// Bind pose (metres): +Y up, +Z front, +X the player's left; T-pose arms along X at y 1.44.
import * as THREE from 'three';
import type { Player } from '../core/types';
import { RENDER_CONFIG } from '../config/balance';

export type HairStyle =
  | 'cap'
  | 'buzz'
  | 'shaved'
  | 'bald'
  | 'curlyTop'
  | 'afro'
  | 'bun'
  | 'ponytail';
export type Beard = 'none' | 'stubble' | 'short' | 'full';

export interface PlayerLook {
  /** Uniform scale of the whole figure (1 = 1.80 m). */
  height: number;
  /** Torso width, torso depth, limb thickness. */
  build: [number, number, number];
  skin: string;
  hair: string;
  hairStyle: HairStyle;
  beard: Beard;
  /** Tattoo strength 0/1: forearm L, forearm R, upper arm L, upper arm R. */
  tatArms: [number, number, number, number];
  /** Thigh L, thigh R, neck, unused. */
  tatOther: [number, number, number, number];
  /** White wrist tape, left / right. */
  wristTape: [number, number];
  sockTape: boolean;
  /** Undershirt sleeve colour, or null for bare arms. */
  sleeves: string | null;
  /** Keeper gloves colour, or null. */
  gloves: string | null;
}

/** Small seeded generator (mulberry32) so each pick is independent and repeatable. */
function rng(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(r: () => number, table: [T, number][]): T {
  const total = table.reduce((s, [, w]) => s + w, 0);
  let x = r() * total;
  for (const [v, w] of table) {
    x -= w;
    if (x <= 0) return v;
  }
  return table[table.length - 1]![0];
}

const GREY = new THREE.Color('#9a9692');

/** The look for a squad player. `kitShirt` tints undershirt sleeves; keepers get gloves. */
export function lookForPlayer(player: Player, isGK: boolean, kitShirt: string): PlayerLook {
  const r = rng(player.id + ':look');
  const tones = RENDER_CONFIG.skinTones;
  const skinIdx = Math.floor(r() * tones.length);
  const dark = skinIdx >= 3;

  // Hair colour follows skin: dark skin mostly near-black hair; light skin anything.
  const hairs = RENDER_CONFIG.hairColors;
  const hairIdx = dark ? (r() < 0.8 ? 0 : 1) : Math.floor(r() * hairs.length);
  const hairCol = new THREE.Color(hairs[hairIdx]);
  if (player.age >= 31) hairCol.lerp(GREY, Math.min(0.55, (player.age - 30) * 0.09) * r());

  const hairStyle = pick<HairStyle>(
    r,
    dark
      ? [
          ['buzz', 26],
          ['shaved', 12],
          ['curlyTop', 22],
          ['afro', 12],
          ['cap', 8],
          ['bald', player.age >= 30 ? 8 : 2],
          ['ponytail', 6],
          ['bun', 4],
        ]
      : [
          ['cap', 30],
          ['buzz', 18],
          ['shaved', 6],
          ['curlyTop', 10],
          ['bald', player.age >= 30 ? 10 : 2],
          ['bun', 8],
          ['ponytail', 8],
          ['afro', 1],
        ],
  );
  const beard = pick<Beard>(r, [
    ['none', player.age < 21 ? 60 : 32],
    ['stubble', 30],
    ['short', player.age < 21 ? 6 : 22],
    ['full', player.age < 21 ? 2 : 14],
  ]);

  // Height from data; build from position and height, plus a little of his own.
  const height = THREE.MathUtils.clamp((player.heightCm || 180) / 180, 0.92, 1.1);
  const pos = player.positions?.[0]?.pos ?? 'CM';
  const posBuild: Record<string, number> = { GK: 0.05, CB: 0.07, ST: 0.04, DM: 0.03 };
  const slim = /W|AM/.test(pos) ? -0.04 : 0;
  const b = (posBuild[pos] ?? 0) + slim + (height - 1) * 0.4 + (r() - 0.5) * 0.08;
  const build: [number, number, number] = [1 + b, 1 + b * 0.9, 1 + b * 0.7];

  // About half the squad has some ink; sleeves come in one arm, sometimes both.
  const inked = r() < 0.5;
  const tatArms: [number, number, number, number] = [0, 0, 0, 0];
  const tatOther: [number, number, number, number] = [0, 0, 0, 0];
  if (inked) {
    const side = r() < 0.5 ? 0 : 1;
    tatArms[side] = r() < 0.75 ? 1 : 0;
    tatArms[1 - side] = r() < 0.3 ? 1 : 0;
    tatArms[2 + side] = r() < 0.5 ? 1 : 0;
    tatArms[3 - side] = r() < 0.25 ? 1 : 0;
    tatOther[side] = r() < 0.2 ? 1 : 0;
    tatOther[2] = r() < 0.12 ? 1 : 0;
    if (!tatArms.some((v) => v > 0)) tatArms[2 + side] = 1;
  }

  const tape = r();
  const wristTape: [number, number] = (
    tape < 0.2 ? [1, 1] : tape < 0.3 ? [1, 0] : tape < 0.4 ? [0, 1] : [0, 0]
  ) as [number, number];
  const sockTape = r() < 0.3;
  const sleeveRoll = r();
  const sleeves = isGK ? null : sleeveRoll < 0.1 ? '#121417' : sleeveRoll < 0.16 ? kitShirt : null;
  const gloves = isGK
    ? pick(r, [
        ['#e8f24a', 1],
        ['#f2f2f2', 1],
        ['#1c1c1c', 1],
        ['#ff7a1a', 1],
      ] as [string, number][])
    : null;

  return {
    height,
    build,
    skin: tones[skinIdx]!,
    hair: '#' + hairCol.getHexString(),
    hairStyle,
    beard,
    tatArms,
    tatOther,
    wristTape,
    sockTape,
    sleeves,
    gloves,
  };
}

/** Officials: plain, average build, short hair. */
export function plainLook(skin: string, hair: string): PlayerLook {
  return {
    height: 1,
    build: [1, 1, 1],
    skin,
    hair,
    hairStyle: 'cap',
    beard: 'none',
    tatArms: [0, 0, 0, 0],
    tatOther: [0, 0, 0, 0],
    wristTape: [0, 0],
    sockTape: false,
    sleeves: null,
    gloves: null,
  };
}

// --- Shader patch -------------------------------------------------------------------------------

const VERT_HEAD = `
varying vec3 vLk;
uniform vec3 uLkBuild;`;

// Reshape in bind pose before skinning. Torso widens/deepens; arms (along X) and lower legs
// thicken about their own axes. Masks fade so no seam opens between regions.
const VERT_BODY = `
vLk = position;
{
  vec3 q = transformed;
  float ax = abs(q.x);
  float armM = smoothstep(0.24, 0.34, ax) * step(1.28, q.y) * (1.0 - step(1.58, q.y));
  float torM = smoothstep(0.86, 0.98, q.y) * (1.0 - smoothstep(1.44, 1.52, q.y)) * (1.0 - armM);
  q.x *= mix(1.0, uLkBuild.x, torM);
  q.z *= mix(1.0, uLkBuild.y, torM);
  q.y = mix(q.y, 1.44 + (q.y - 1.44) * uLkBuild.z, armM);
  q.z = mix(q.z, 0.02 + (q.z - 0.02) * uLkBuild.z, armM);
  float legM = 1.0 - smoothstep(0.70, 0.80, q.y);
  float cx = sign(q.x) * 0.10;
  q.x = mix(q.x, cx + (q.x - cx) * uLkBuild.z, legM);
  q.z = mix(q.z, q.z * uLkBuild.z, legM);
  transformed = q;
}`;

const FRAG_HEAD = `
varying vec3 vLk;
uniform vec4 uLkTatA;
uniform vec4 uLkTatB;
uniform vec2 uLkTape;
uniform float uLkSock;
uniform vec4 uLkSleeve;
uniform vec4 uLkGlove;
uniform vec4 uLkBeard;
uniform vec4 uLkScalp;
float lkHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float lkNoise(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(lkHash(i), lkHash(i + vec3(1,0,0)), f.x), mix(lkHash(i + vec3(0,1,0)), lkHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(lkHash(i + vec3(0,0,1)), lkHash(i + vec3(1,0,1)), f.x), mix(lkHash(i + vec3(0,1,1)), lkHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float lkBand(float x, float a, float b) { return smoothstep(a - 0.004, a + 0.004, x) * (1.0 - smoothstep(b - 0.004, b + 0.004, x)); }`;

// Skin: ink, tape, sleeves, gloves, beard and scalp shading. Region numbers are from build_player.py.
const FRAG_SKIN = `
{
  vec3 p = vLk;
  float ax = abs(p.x);
  float left = step(0.0, p.x);
  float onArm = step(1.30, p.y) * (1.0 - step(1.58, p.y)) * step(0.30, ax);
  // Tattoos: dense artwork (noise cut into shapes) on forearm sleeves, banded upper arms, thighs, neck.
  float n1 = lkNoise(p * vec3(34.0, 30.0, 34.0)) * 0.7 + lkNoise(p * 11.0) * 0.3;
  float lines = 1.0 - smoothstep(0.012, 0.03, abs(fract(n1 * 4.0) - 0.5) * 0.25);
  float fills = smoothstep(0.6, 0.64, lkNoise(p * 19.0 + 7.0));
  float art = max(lines, fills * 0.9);
  float fore = onArm * lkBand(ax, 0.48, 0.665) * mix(uLkTatA.y, uLkTatA.x, left);
  float upper = onArm * lkBand(ax, 0.355, 0.44) * mix(uLkTatA.w, uLkTatA.z, left);
  float upperRing = upper * max(lkBand(ax, 0.36, 0.372), lkBand(ax, 0.425, 0.437));
  float thigh = lkBand(p.y, 0.50, 0.63) * step(ax, 0.22) * step(0.0, p.z + 0.02) * mix(uLkTatB.y, uLkTatB.x, left);
  float neck = lkBand(p.y, 1.48, 1.55) * step(0.02, ax) * step(p.z, 0.03) * uLkTatB.z;
  float ink = max(max(fore, thigh) * art, max(upper * art * 0.8, upperRing));
  ink = max(ink, neck * art);
  diffuseColor.rgb = mix(diffuseColor.rgb, min(diffuseColor.rgb, vec3(0.1, 0.12, 0.16)), ink * 0.8);
  // Undershirt sleeves to the wrist.
  float sleeve = onArm * step(ax, 0.66) * uLkSleeve.a;
  diffuseColor.rgb = mix(diffuseColor.rgb, uLkSleeve.rgb, sleeve);
  // Wrist tape.
  float tape = onArm * lkBand(ax, 0.655, 0.705) * mix(uLkTape.y, uLkTape.x, left);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.86, 0.82), tape);
  // Keeper gloves, with a darker cuff.
  float glove = onArm * step(0.69, ax) * uLkGlove.a;
  vec3 gc = mix(uLkGlove.rgb, uLkGlove.rgb * 0.35, lkBand(ax, 0.69, 0.725));
  diffuseColor.rgb = mix(diffuseColor.rgb, gc, glove);
  // Head, in units of the skull's radii, centred on the skull.
  vec3 h = (p - vec3(0.0, 1.68, 0.005)) / vec3(0.078, 0.118, 0.098);
  float face = step(1.56, p.y);
  // Beard: jaw and chin (front and sides of the lower head), a moustache, speckled for stubble.
  // Top edge: cheekbone height at the sides (sideburns), dropping to below the nose at the front.
  float top = mix(0.05, -0.3, smoothstep(0.35, 0.85, h.z));
  float jaw = (1.0 - smoothstep(top - 0.04, top + 0.04, h.y)) * smoothstep(-0.45, -0.15, h.z)
            * smoothstep(-1.15, -0.95, h.y + uLkBeard.y * 0.2);
  float tache = lkBand(h.y, -0.33, -0.25) * step(abs(h.x), 0.36) * step(0.6, h.z);
  float mouth = lkBand(h.y, -0.45, -0.37) * step(abs(h.x), 0.3) * step(0.65, h.z);
  float speck = mix(1.0, step(0.45, lkNoise(p * 260.0)), uLkBeard.z);
  float beard = max(jaw, tache) * (1.0 - mouth) * face * speck * uLkBeard.x;
  diffuseColor.rgb = mix(diffuseColor.rgb, uLkScalp.rgb, beard);
  // Eyes (soft sockets with a dark iris) and brows in the hair colour.
  vec2 e = vec2((abs(h.x) - 0.36) / 0.17, (h.y - 0.04) / 0.075);
  float front = smoothstep(0.7, 0.85, h.z);
  float socket = (1.0 - smoothstep(0.6, 1.4, length(e))) * front * face;
  float iris = (1.0 - smoothstep(0.35, 0.55, length(e * vec2(1.6, 1.0)))) * front * face;
  diffuseColor.rgb *= 1.0 - socket * 0.28;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.05, 0.05), iris * 0.85);
  float brow = lkBand(h.y - (abs(h.x) - 0.36) * -0.05, 0.15, 0.2) * lkBand(abs(h.x), 0.16, 0.56) * front * face;
  diffuseColor.rgb = mix(diffuseColor.rgb, uLkScalp.rgb * 0.8, brow * 0.9);
  // Scalp: cropped hair drawn on the skin where the hair shell is hidden.
  float scalp = face * smoothstep(0.05, 0.25, h.y + max(-h.z, 0.0) * 0.9 - max(h.z, 0.0) * 0.55) * step(h.z, 0.95);
  diffuseColor.rgb = mix(diffuseColor.rgb, uLkScalp.rgb, scalp * uLkScalp.a * mix(0.7, 1.0, lkNoise(p * 300.0)));
}`;

const FRAG_SOCKS = `
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.88, 0.85), lkBand(vLk.y, 0.385, 0.42) * uLkSock);`;

/** Uniform values a look turns into; shared by every material of one rig. */
function lookUniforms(look: PlayerLook) {
  const scalpAmt: Record<HairStyle, number> = {
    buzz: 0.9,
    shaved: 0.35,
    bald: 0,
    cap: 0,
    curlyTop: 0.8,
    afro: 0,
    bun: 0,
    ponytail: 0,
  };
  const beardAmt: Record<Beard, [number, number, number]> = {
    none: [0, 0, 0],
    stubble: [0.45, 0, 1],
    short: [0.85, 0, 0.35],
    full: [0.95, 1, 0],
  };
  const s = look.sleeves ? new THREE.Color(look.sleeves) : new THREE.Color(0);
  const g = look.gloves ? new THREE.Color(look.gloves) : new THREE.Color(0);
  return {
    uLkBuild: { value: new THREE.Vector3(...look.build) },
    uLkTatA: { value: new THREE.Vector4(...look.tatArms) },
    uLkTatB: { value: new THREE.Vector4(...look.tatOther) },
    uLkTape: { value: new THREE.Vector2(...look.wristTape) },
    uLkSock: { value: look.sockTape ? 1 : 0 },
    uLkSleeve: { value: new THREE.Vector4(s.r, s.g, s.b, look.sleeves ? 1 : 0) },
    uLkGlove: { value: new THREE.Vector4(g.r, g.g, g.b, look.gloves ? 1 : 0) },
    uLkBeard: { value: new THREE.Vector4(...beardAmt[look.beard], 0) },
    uLkScalp: {
      value: (() => {
        const c = new THREE.Color(look.hair);
        return new THREE.Vector4(c.r, c.g, c.b, scalpAmt[look.hairStyle]);
      })(),
    },
  };
}

/**
 * Adds the look to one of the body's materials (by its glb name: Skin, Shirt, Shorts, Socks,
 * Boots, Hair). Keeps any patch already on it (the shirt pattern).
 */
export function patchLookMaterial(m: THREE.Material, name: string, look: PlayerLook) {
  const u = lookUniforms(look);
  const prev = m.onBeforeCompile.bind(m);
  const prevKey = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, renderer) => {
    prev(sh, renderer);
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>' + VERT_HEAD)
      .replace('#include <begin_vertex>', '#include <begin_vertex>' + VERT_BODY);
    let frag = '';
    if (name === 'Skin') frag = FRAG_SKIN;
    else if (name === 'Socks') frag = FRAG_SOCKS;
    if (frag) {
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>' + FRAG_HEAD)
        .replace('#include <color_fragment>', '#include <color_fragment>' + frag);
    }
  };
  m.customProgramCacheKey = () => prevKey() + '|look-' + name;
}

// --- Hair volumes -------------------------------------------------------------------------------

const HEAD_C = new THREE.Vector3(0, 1.68, 0.005);
const volumes = new Map<string, THREE.BufferGeometry>();

/** A lumpy ellipsoid (curls), cached per style; shared by every rig, never disposed. */
function lumpy(
  key: string,
  radii: THREE.Vector3,
  bump: number,
  freq: number,
  keep?: (d: THREE.Vector3) => number,
) {
  const hit = volumes.get(key);
  if (hit) return hit;
  const g = new THREE.IcosahedronGeometry(1, 4);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const d = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    d.fromBufferAttribute(p, i).normalize();
    const n =
      Math.sin(d.x * freq + 1.3) *
      Math.sin(d.y * freq * 1.1 + 0.4) *
      Math.sin(d.z * freq * 0.9 + 2.1);
    const k = (1 + bump * n) * (keep ? keep(d) : 1);
    p.setXYZ(i, d.x * radii.x * k, d.y * radii.y * k, d.z * radii.z * k);
  }
  g.computeVertexNormals();
  volumes.set(key, g);
  return g;
}

/** Meshes (model space, rest pose) to add for a hairstyle, on top of or instead of the cap. */
export function hairVolumes(
  style: HairStyle,
): { geo: THREE.BufferGeometry; pos: THREE.Vector3; rotX?: number }[] {
  switch (style) {
    case 'curlyTop':
      return [
        {
          geo: lumpy('curly', new THREE.Vector3(0.088, 0.058, 0.1), 0.14, 17),
          pos: new THREE.Vector3(0, 1.778, -0.01),
        },
      ];
    case 'afro':
      // Pull the face side inside the skull so the face stays clear.
      return [
        {
          geo: lumpy('afro', new THREE.Vector3(0.122, 0.118, 0.128), 0.07, 21, (d) =>
            d.z > 0.3 && d.y < 0.35 ? 0.55 : d.y < -0.45 ? 0.6 : 1,
          ),
          pos: new THREE.Vector3(0, 1.73, -0.012),
        },
      ];
    case 'bun':
      return [
        {
          geo: lumpy('bun', new THREE.Vector3(0.042, 0.04, 0.042), 0.12, 13),
          pos: new THREE.Vector3(0, 1.79, -0.075),
        },
      ];
    case 'ponytail':
      return [
        {
          geo: lumpy('tie', new THREE.Vector3(0.022, 0.022, 0.022), 0.05, 9),
          pos: new THREE.Vector3(0, 1.72, -0.102),
        },
        {
          geo: lumpy('tail', new THREE.Vector3(0.03, 0.085, 0.026), 0.1, 15),
          pos: new THREE.Vector3(0, 1.64, -0.118),
          rotX: -0.25,
        },
      ];
    default:
      return [];
  }
}

/** Whether the glb's hair shell (a short crop) is shown for this style. */
export function showsHairShell(style: HairStyle): boolean {
  return style === 'cap' || style === 'bun' || style === 'ponytail' || style === 'afro';
}

export { HEAD_C };

const fixedShells = new WeakSet<THREE.BufferGeometry>();

/**
 * player.glb's hair shell was cut back to front: it covers the face to the nose and leaves the
 * nape bare. Turn it 180 degrees about the head's vertical axis (a turn keeps the winding, a
 * mirror would not). Self-checking: a shell that is already right (deeper at the back) is left.
 */
export function fixHairShell(geo: THREE.BufferGeometry) {
  if (fixedShells.has(geo)) return;
  fixedShells.add(geo);
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const c = 0.001;
  if (bb.max.z - c <= c - bb.min.z + 0.005) return;
  const p = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, -p.getX(i), p.getY(i), 2 * c - p.getZ(i));
  p.needsUpdate = true;
  const n = geo.getAttribute('normal') as THREE.BufferAttribute | undefined;
  if (n) {
    for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), n.getY(i), -n.getZ(i));
    n.needsUpdate = true;
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
}
