// Life in the stands (Dec 16, fans touch-up): handmade banners tied over the stands' front walls, and big flags
// waved by fans in the home end (and one or two in the away block). Banners: one canvas atlas, one mesh. Flags: one
// instanced mesh (pole + cloth), all motion in the vertex shader; they wave harder for a few seconds after a goal
// by their side. Nothing here costs CPU per frame beyond two uniforms.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Club, Side } from '../core/types';
import { QualityPreset } from './types';
import { createSafeCanvas } from './canvasHelper';
import { STANDS, treadY, standToWorld, isAisle, isAwayBlock, hash01, readableColor, type StandDef } from './standLayout';

export interface StandFlagsBundle {
  group: THREE.Group;
  triggerGoal: (side: Side) => void;
  update: (delta: number) => void;
  dispose: () => void;
}

/** The word a club's fans chant: the longest word of its short name (Port Calloway -> CALLOWAY). */
function clubWord(c: Club): string {
  const words = c.shortName.toUpperCase().split(/\s+/).filter(Boolean);
  return words.reduce((a, b) => (b.length > a.length ? b : a), words[0] ?? c.code);
}

/** The nickname without its article (The Mariners -> MARINERS). */
function nick(c: Club): string {
  return c.nickname.replace(/^the\s+/i, '').toUpperCase() || clubWord(c);
}

function homeSlogans(c: Club): string[] {
  const w = clubWord(c);
  const n = nick(c);
  return [`${n} TILL I DIE`, `WE ARE ${w}`, `EST. ${c.founded}`, `${w} ARMY`, `IN ${n} WE TRUST`, `${n} HOME & AWAY`, `${w} ${c.founded}`];
}

const BANNER_PX_H = 112; // one atlas row
const ATLAS_W = 1024;
const ATLAS_H = 1024;
const BANNER_H = 0.95; // metres

interface BannerArt {
  /** u0, u1, v0, v1 in the atlas */
  uv: [number, number, number, number];
  /** length in metres */
  length: number;
}

/**
 * Paints a banner on a sheet: cloth in one colour, a hand-painted border and words in the other, a little uneven, with
 * folds and cable ties. Returns where it landed in the atlas.
 */
function paintBanner(
  ctx: CanvasRenderingContext2D,
  row: number,
  text: string,
  cloth: string,
  ink: string,
  seed: number,
): BannerArt {
  const y0 = row * BANNER_PX_H;
  const h = BANNER_PX_H - 8;
  ctx.font = `900 ${Math.round(h * 0.6)}px Impact, "Arial Black", sans-serif`;
  const textW = ctx.measureText(text).width;
  const w = Math.min(ATLAS_W - 4, Math.round(textW + h * 1.3));
  const x0 = 2;
  // Cloth, with soft vertical folds.
  ctx.fillStyle = cloth;
  ctx.fillRect(x0, y0 + 4, w, h);
  for (let i = 0; i < 9; i++) {
    const fx = x0 + hash01(seed, i, 1) * w;
    const fw = 6 + hash01(seed, i, 2) * 22;
    const g = ctx.createLinearGradient(fx - fw, 0, fx + fw, 0);
    const k = hash01(seed, i, 3) < 0.5 ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.10)';
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, k);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(fx - fw, y0 + 4, fw * 2, h);
  }
  // A painted border, not ruler-straight.
  ctx.strokeStyle = ink;
  ctx.lineWidth = 5;
  ctx.beginPath();
  const inset = 9;
  ctx.moveTo(x0 + inset, y0 + 4 + inset);
  ctx.lineTo(x0 + w - inset, y0 + 4 + inset + (hash01(seed, 4) - 0.5) * 3);
  ctx.lineTo(x0 + w - inset, y0 + 4 + h - inset);
  ctx.lineTo(x0 + inset, y0 + 4 + h - inset + (hash01(seed, 5) - 0.5) * 3);
  ctx.closePath();
  ctx.stroke();
  // The words, letter by letter: each a touch off level and size, as painted by hand.
  ctx.fillStyle = ink;
  ctx.textBaseline = 'middle';
  let cx = x0 + (w - textW) / 2;
  const cy = y0 + 4 + h / 2 + 2;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    const cw = ctx.measureText(ch).width;
    ctx.save();
    ctx.translate(cx + cw / 2, cy + (hash01(seed, i, 7) - 0.5) * 5);
    ctx.rotate((hash01(seed, i, 8) - 0.5) * 0.09);
    const s = 0.94 + hash01(seed, i, 9) * 0.1;
    ctx.scale(s, s);
    ctx.fillText(ch, -cw / 2, 0);
    ctx.restore();
    cx += cw;
  }
  // Cable ties at the corners.
  ctx.fillStyle = '#15171a';
  for (const tx of [x0 + 5, x0 + w - 5]) {
    for (const ty of [y0 + 8, y0 + h]) {
      ctx.beginPath();
      ctx.arc(tx, ty, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const length = (w / h) * BANNER_H;
  return { uv: [x0 / ATLAS_W, (x0 + w) / ATLAS_W, 1 - (y0 + 4 + h) / ATLAS_H, 1 - (y0 + 4) / ATLAS_H], length };
}

export function createStandFlags(home: Club, away: Club, quality: QualityPreset = 'Medium'): StandFlagsBundle {
  const group = new THREE.Group();
  group.name = 'StandFlags';
  const disposables: { dispose: () => void }[] = [];
  const stand = (k: StandDef['key']) => STANDS.find((s) => s.key === k)!;

  // --- Banners over the front walls ---------------------------------------------------------------------------
  const canvas = createSafeCanvas(ATLAS_W, ATLAS_H);
  const ctx = canvas.getContext('2d');
  const h1 = home.colors.primary;
  const h2 = home.colors.secondary;
  // Where they hang (stand, x along it). The far stand faces the broadcast camera; the home end gets two; the away
  // fans tie one in their block of the right stand.
  const spots: { s: StandDef; x: number; away: boolean }[] = [
    { s: stand('far'), x: -38, away: false },
    { s: stand('far'), x: -9, away: false },
    { s: stand('far'), x: 21, away: false },
    { s: stand('far'), x: 45, away: false },
    { s: stand('left'), x: -18, away: false },
    { s: stand('left'), x: 14, away: false },
    { s: stand('near'), x: 30, away: false },
    { s: stand('right'), x: -27, away: true },
  ];
  const slogans = homeSlogans(home);
  const bannerPos: number[] = [];
  const bannerUv: number[] = [];
  const bannerIdx: number[] = [];
  if (ctx) {
    const v = new THREE.Vector3();
    spots.forEach((spot, i) => {
      const text = spot.away ? `${nick(away)} ON TOUR` : slogans[i % slogans.length]!;
      // Alternate which colour is the cloth; a few on white sheets, as bedsheet banners are.
      const sheet = hash01(i, 41) < 0.25;
      const cloth = spot.away ? away.colors.primary : sheet ? '#ece8df' : i % 2 ? h2 : h1;
      const ink = spot.away ? away.colors.secondary : sheet ? h1 : i % 2 ? h1 : h2;
      const art = paintBanner(ctx, i, text, cloth, ink, i * 13 + 5);
      const s = spot.s;
      const L = Math.min(art.length, 9);
      // A strip of 16 x 2 quads tied to the front barrier and hung over the wall, just proud of the fascia (local z
      // -0.3): low enough to cover the wall's top, high enough to clear the advertising boards from the cameras.
      const segs = 16;
      const top = s.frontWall + 0.8;
      const base = bannerPos.length / 3;
      for (let j = 0; j <= segs; j++) {
        const t = j / segs;
        const x = spot.x - L / 2 + t * L;
        for (let k = 0; k <= 2; k++) {
          const y = top - (k / 2) * BANNER_H;
          standToWorld(s, x, y, -0.33, v);
          bannerPos.push(v.x, v.y, v.z);
          // Seen from the pitch the stand's right is local -x: the words run from +x to -x.
          bannerUv.push(art.uv[1] - t * (art.uv[1] - art.uv[0]), art.uv[3] - (k / 2) * (art.uv[3] - art.uv[2]));
        }
      }
      for (let j = 0; j < segs; j++) {
        for (let k = 0; k < 2; k++) {
          const a = base + j * 3 + k;
          const b = a + 3;
          // Facing the pitch (local -z): the stand's yaw turns local +z away from it.
          bannerIdx.push(a, a + 1, b, b, a + 1, b + 1);
        }
      }
    });
  }
  const bannerTex = new THREE.CanvasTexture(canvas);
  bannerTex.colorSpace = THREE.SRGBColorSpace;
  bannerTex.anisotropy = 4;
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.Float32BufferAttribute(bannerPos, 3));
  bg.setAttribute('uv', new THREE.Float32BufferAttribute(bannerUv, 2));
  bg.setIndex(bannerIdx);
  bg.computeVertexNormals();
  const bannerUniforms = { uTime: { value: 0 } };
  const bannerMat = new THREE.MeshLambertMaterial({
    map: bannerTex,
    side: THREE.DoubleSide,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: bannerTex,
    emissiveIntensity: 0.22, // pitch bounce at night: the words still read
  });
  bannerMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = bannerUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        // Tied at the top: the bottom hem stirs in the wind, a few centimetres.
        float hang = 1.0 - uv.y;
        float w = sin(position.x * 1.3 + position.z * 1.3 + uTime * 1.6) * 0.5 + sin(position.x * 3.1 - uTime * 2.3) * 0.5;
        transformed.y += w * 0.025 * hang;`,
      );
  };
  bannerMat.customProgramCacheKey = () => 'stand-banners-v1';
  const banners = new THREE.Mesh(bg, bannerMat);
  banners.name = 'Banners';
  group.add(banners);
  disposables.push(bg, bannerMat, bannerTex);

  // --- Flags waved in the stands ------------------------------------------------------------------------------
  const flagCount = quality === 'High' ? 16 : quality === 'Medium' ? 12 : 0;
  const flagUniforms = { uTime: { value: 0 }, uGoal: { value: new THREE.Vector2(0, 0) }, uFill: { value: 0.5 } };
  let flagMesh: THREE.InstancedMesh | null = null;
  if (flagCount > 0) {
    // Cloth: x 0..1.5 (the fly), y 0..-1 (down from the pole top); pole: a thin square stick, base at the hands.
    const cloth = new THREE.PlaneGeometry(1.5, 1.0, 12, 5);
    cloth.translate(0.75, -0.5, 0);
    const pole = new THREE.BoxGeometry(0.035, 2.7, 0.035);
    pole.translate(0, 1.15, 0);
    const part = (g: THREE.BufferGeometry, v: number) =>
      g.setAttribute('aPart', new THREE.Float32BufferAttribute(new Array(g.attributes.position!.count).fill(v), 1));
    part(cloth, 1);
    part(pole, 0);
    const fg = mergeGeometries([cloth.toNonIndexed(), pole.toNonIndexed()])!;
    cloth.dispose();
    pole.dispose();

    const fm = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    fm.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, flagUniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute float aPart;
          attribute float aPhase;
          attribute float aTeam;
          attribute float aStyle;
          attribute vec3 aColA;
          attribute vec3 aColB;
          uniform float uTime;
          uniform vec2 uGoal;
          varying vec2 vFlag;
          varying float vPart;
          varying float vStyle;
          varying vec3 vColA;
          varying vec3 vColB;
          varying float vShade;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float goal = aTeam < 1.5 ? uGoal.x : uGoal.y;
          float ph = aPhase * 6.2831;
          // Waved side to side from the hands, a beat of its own; faster and wider after a goal.
          float th = uTime * (2.0 + aPhase * 0.9 + goal * 2.4) + ph;
          float ang = sin(th) * (0.38 + goal * 0.3);
          float vel = cos(th);
          vec3 p = position;
          vShade = 1.0;
          if (aPart > 0.5) {
            float u = position.x;
            float h = -position.y;
            // The cloth streams away from the way the pole is moving, and hangs for a moment as it turns.
            float d = clamp(-vel * 1.7, -1.0, 1.0);
            vec2 dir = normalize(vec2(d, -(1.0 - abs(d)) * 0.85 - 0.06));
            float rip = sin(u * 4.2 - uTime * (7.0 + goal * 4.0) + ph);
            p.xy = vec2(0.0, 2.45 - h * 0.95) + dir * u;
            p.z = rip * 0.13 * (u / 1.5);
            vShade = 0.82 + 0.18 * cos(u * 4.2 - uTime * (7.0 + goal * 4.0) + ph);
            vFlag = vec2(u / 1.5, h);
          } else {
            vFlag = vec2(0.0);
          }
          float c = cos(ang);
          float s = sin(ang);
          p.xy = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
          transformed = p;
          vPart = aPart;
          vStyle = aStyle;
          vColA = aColA;
          vColB = aColB;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uFill;
          varying vec2 vFlag;
          varying float vPart;
          varying float vStyle;
          varying vec3 vColA;
          varying vec3 vColB;
          varying float vShade;`,
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          vec3 fc;
          if (vStyle < 0.5) fc = vFlag.x < 0.5 ? vColA : vColB;                         // halves
          else if (vStyle < 1.5) fc = abs(vFlag.y - 0.5) < 0.17 ? vColB : vColA;       // a band across
          else fc = (vFlag.x + vFlag.y * 0.7) < 0.85 ? vColA : vColB;                  // diagonal
          diffuseColor.rgb = vPart > 0.5 ? fc * vShade : vec3(0.55, 0.56, 0.58);`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          totalEmissiveRadiance += diffuseColor.rgb * uFill * vPart;`,
        );
    };
    fm.customProgramCacheKey = () => 'stand-flags-v1';

    const mesh = new THREE.InstancedMesh(fg, fm, flagCount);
    mesh.frustumCulled = false;
    const phase = new Float32Array(flagCount);
    const team = new Float32Array(flagCount);
    const style = new Float32Array(flagCount);
    const colA = new Float32Array(flagCount * 3);
    const colB = new Float32Array(flagCount * 3);
    const hc1 = readableColor(new THREE.Color(h1), 0.18);
    const hc2 = readableColor(new THREE.Color(h2), 0.18);
    const ac1 = readableColor(new THREE.Color(away.colors.primary), 0.18);
    const ac2 = readableColor(new THREE.Color(away.colors.secondary), 0.18);
    const dummy = new THREE.Object3D();
    const v = new THREE.Vector3();
    const awayFlags = flagCount >= 14 ? 2 : 1;
    for (let i = 0; i < flagCount; i++) {
      const isAway = i < awayFlags;
      // Home flags: the home end (left stand) and the far side; away: their block of the right stand.
      const s = isAway ? stand('right') : i % 3 === 0 ? stand('far') : stand('left');
      let x = 0;
      for (let tries = 0; tries < 12; tries++) {
        const r01 = hash01(i, 61, tries);
        x = isAway ? -s.length / 2 + 5 + r01 * (s.length / 3 - 9) : -s.length / 2 + 6 + r01 * (s.length - 12);
        if (!isAisle(s, x) && isAway === isAwayBlock(s, x)) break;
      }
      const row = 4 + Math.floor(hash01(i, 62) * (s.rows - 7));
      standToWorld(s, x, treadY(s, row) + 0.7, row * s.rowDepth + 0.41, v);
      dummy.position.copy(v);
      dummy.rotation.set(0, s.yaw + Math.PI, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      phase[i] = hash01(i, 63);
      team[i] = isAway ? 2 : 1;
      style[i] = Math.floor(hash01(i, 64) * 3);
      const [a, b] = isAway ? [ac1, ac2] : hash01(i, 65) < 0.5 ? [hc1, hc2] : [hc2, hc1];
      colA.set([a.r, a.g, a.b], i * 3);
      colB.set([b.r, b.g, b.b], i * 3);
    }
    fg.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phase, 1));
    fg.setAttribute('aTeam', new THREE.InstancedBufferAttribute(team, 1));
    fg.setAttribute('aStyle', new THREE.InstancedBufferAttribute(style, 1));
    fg.setAttribute('aColA', new THREE.InstancedBufferAttribute(colA, 3));
    fg.setAttribute('aColB', new THREE.InstancedBufferAttribute(colB, 3));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.name = 'Flags';
    group.add(mesh);
    flagMesh = mesh;
    disposables.push(fg, fm);
  }

  const goalLeft = [0, 0];
  return {
    group,
    triggerGoal: (side: Side) => {
      goalLeft[side === 'home' ? 0 : 1] = 10;
    },
    update: (delta: number) => {
      bannerUniforms.uTime.value += delta;
      flagUniforms.uTime.value += delta;
      for (let k = 0; k < 2; k++) goalLeft[k] = Math.max(0, goalLeft[k]! - delta);
      // Eases in and out over a couple of seconds.
      flagUniforms.uGoal.value.set(Math.min(1, goalLeft[0]! / 2), Math.min(1, goalLeft[1]! / 2));
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
      flagMesh?.dispose();
    },
  };
}
