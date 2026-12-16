// The stands' architecture in detail (Dec 17, user: "the utmost detail on those buildings"). stadium.ts builds the
// rake, the walls and the roof slab; this adds what makes them read as real buildings:
//   - vomitories: tunnel mouths cut into the deck halfway up (landing, side walls with handrails, a lit passage, an
//     exit sign), with the seats and fans taken out round them (standLayout.vomitories)
//   - handrails down every aisle, a rail along the front wall
//   - under the roof: I-section rafters, purlins, a lattice girder along the front edge, loudspeakers, knee braces
//   - on the roof: cantilever trusses that tie back over the rear wall
//   - the rear wall: exits with frames and green signs at each aisle head, precast panel joints; on the main stand a
//     glazed row of hospitality boxes, lit from inside
//   - a live scoreboard on the away end's roof (no gantry on the open near stand: the broadcast camera is there)
//   - corner buildings' rooftops (parapets, plant, a lift overrun, a flag), floodlight lamp grids with catwalks
// Everything is batched per material into a handful of meshes (no per-frame cost); new meshes are marked noAO so the
// baked stadium AO still fits.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Club } from '../core/types';
import { QualityPreset } from './types';
import { createSafeCanvas } from './canvasHelper';
import { StandDef, treadY, standDepth, standTop, vomitories, isAisle, AISLE_EVERY, AISLE_WIDTH, hash01, readableColor } from './standLayout';

const ONE = new THREE.Vector3(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);

/** Geometry collected per material in world space; one merged mesh per material at the end. */
class Batch {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  add(mat: THREE.Material, g: THREE.BufferGeometry, m: THREE.Matrix4): void {
    const ng = g.index ? g.toNonIndexed() : g.clone();
    g.dispose();
    for (const k of Object.keys(ng.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') ng.deleteAttribute(k);
    ng.applyMatrix4(m);
    const list = this.parts.get(mat) ?? [];
    list.push(ng);
    this.parts.set(mat, list);
  }
  build(group: THREE.Group, quality: QualityPreset, out: THREE.BufferGeometry[]): void {
    this.parts.forEach((list, mat) => {
      const g = mergeGeometries(list);
      list.forEach((p) => p.dispose());
      if (!g) return;
      out.push(g);
      const mesh = new THREE.Mesh(g, mat);
      mesh.name = 'StandDetail';
      mesh.userData.noAO = true;
      mesh.receiveShadow = quality !== 'Low';
      group.add(mesh);
    });
    this.parts.clear();
  }
}

const standMatrix = (s: StandDef) => new THREE.Matrix4().makeRotationY(s.yaw).setPosition(s.origin);

/** A box of size w x h x d centred at (x, y, z) in frame M, turned by (rx, ry, rz). */
function box(
  b: Batch,
  mat: THREE.Material,
  M: THREE.Matrix4,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): void {
  const L = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    ONE,
  );
  b.add(mat, new THREE.BoxGeometry(w, h, d), M.clone().multiply(L));
}

/** A square bar of section t between two points in frame M. */
function bar(b: Batch, mat: THREE.Material, M: THREE.Matrix4, p0: THREE.Vector3, p1: THREE.Vector3, t: number): void {
  const d = new THREE.Vector3().subVectors(p1, p0);
  const len = d.length();
  if (len < 1e-4) return;
  const q = new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize());
  const mid = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);
  b.add(mat, new THREE.BoxGeometry(t, len, t), M.clone().multiply(new THREE.Matrix4().compose(mid, q, ONE)));
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------------------------------------------------------
// Painted textures

/** The dark mouth of a vomitory: a passage running back under the stand, lit along its ceiling. */
function tunnelTexture(): THREE.CanvasTexture {
  const c = createSafeCanvas(96, 128);
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = '#060708';
    g.fillRect(0, 0, 96, 128);
    // The far end, lit, small in the middle: the passage's depth.
    const far = g.createLinearGradient(0, 40, 0, 110);
    far.addColorStop(0, '#2b2620');
    far.addColorStop(1, '#14120f');
    g.fillStyle = far;
    g.fillRect(30, 44, 36, 62);
    // Walls converging on it, a touch lighter than the void.
    g.fillStyle = '#121214';
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(30, 44);
    g.lineTo(30, 106);
    g.lineTo(0, 128);
    g.fill();
    g.beginPath();
    g.moveTo(96, 0);
    g.lineTo(66, 44);
    g.lineTo(66, 106);
    g.lineTo(96, 128);
    g.fill();
    // The ceiling light line running away from us.
    g.strokeStyle = 'rgba(255,222,170,0.85)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(48, 4);
    g.lineTo(48, 44);
    g.stroke();
    g.fillStyle = 'rgba(255,214,160,0.18)';
    g.fillRect(0, 108, 96, 20); // floor catching the light
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * The main stand's hospitality boxes: four 4 m bays of glazing, mullions and a transom, warm rooms behind with
 * ceiling lights, panelled back walls, people standing with drinks, some blinds half down. Tiles along the stand.
 */
function glazingTexture(primary: string): THREE.CanvasTexture {
  const W = 1024;
  const H = 256;
  const c = createSafeCanvas(W, H);
  const g = c.getContext('2d');
  if (g) {
    const bay = W / 4;
    for (let k = 0; k < 4; k++) {
      const x0 = k * bay;
      // Room: ceiling, panelled back wall, carpet.
      g.fillStyle = '#e8dcc4';
      g.fillRect(x0, 0, bay, H * 0.2);
      const wall = g.createLinearGradient(0, H * 0.2, 0, H * 0.8);
      wall.addColorStop(0, k % 2 ? '#7a5638' : '#6a4a30');
      wall.addColorStop(1, '#3e2b1c');
      g.fillStyle = wall;
      g.fillRect(x0, H * 0.2, bay, H * 0.6);
      g.fillStyle = primary;
      g.globalAlpha = 0.55;
      g.fillRect(x0, H * 0.8, bay, H * 0.2);
      g.globalAlpha = 1;
      // Panelling lines and a framed shirt or picture.
      g.strokeStyle = 'rgba(30,18,10,0.5)';
      g.lineWidth = 2;
      for (let p = 1; p < 5; p++) {
        g.beginPath();
        g.moveTo(x0 + (p * bay) / 5, H * 0.22);
        g.lineTo(x0 + (p * bay) / 5, H * 0.78);
        g.stroke();
      }
      g.fillStyle = 'rgba(240,230,210,0.8)';
      g.fillRect(x0 + bay * 0.38, H * 0.3, bay * 0.18, H * 0.2);
      g.fillStyle = primary;
      g.fillRect(x0 + bay * 0.4, H * 0.32, bay * 0.14, H * 0.16);
      // Ceiling lights.
      g.fillStyle = '#fff6dc';
      for (let l = 0; l < 3; l++) {
        g.beginPath();
        g.ellipse(x0 + bay * (0.2 + l * 0.3), H * 0.12, 14, 5, 0, 0, Math.PI * 2);
        g.fill();
      }
      // People: heads, shoulders, a glass here and there.
      const n = 2 + Math.floor(hash01(k, 71) * 4);
      for (let i = 0; i < n; i++) {
        const px = x0 + bay * (0.12 + hash01(k, i, 72) * 0.76);
        const ph = H * (0.5 + hash01(k, i, 73) * 0.08);
        g.fillStyle = `rgba(${28 + i * 6},${22 + i * 4},${20 + i * 3},0.92)`;
        g.beginPath();
        g.arc(px, ph, 11, 0, Math.PI * 2);
        g.fill();
        g.beginPath();
        g.moveTo(px - 26, H);
        g.quadraticCurveTo(px - 24, ph + 16, px, ph + 14);
        g.quadraticCurveTo(px + 24, ph + 16, px + 26, H);
        g.fill();
        if (hash01(k, i, 74) < 0.5) {
          g.fillStyle = 'rgba(255,240,200,0.7)';
          g.fillRect(px + 16, ph + 30, 5, 10);
        }
      }
      // Blinds half down in some.
      if (hash01(k, 75) < 0.4) {
        const drop = H * (0.25 + hash01(k, 76) * 0.25);
        g.fillStyle = '#cfc7b6';
        g.fillRect(x0, 0, bay, drop);
        g.strokeStyle = 'rgba(0,0,0,0.12)';
        for (let y = 4; y < drop; y += 6) {
          g.beginPath();
          g.moveTo(x0, y);
          g.lineTo(x0 + bay, y);
          g.stroke();
        }
      }
      // Glass: a sky sheen across it.
      const sheen = g.createLinearGradient(x0, 0, x0 + bay, H);
      sheen.addColorStop(0, 'rgba(200,215,235,0.16)');
      sheen.addColorStop(0.45, 'rgba(200,215,235,0.02)');
      sheen.addColorStop(1, 'rgba(200,215,235,0.1)');
      g.fillStyle = sheen;
      g.fillRect(x0, 0, bay, H);
      // Frame: mullions at the bay ends and halfway, a transom at the top light.
      g.fillStyle = '#1c1f24';
      g.fillRect(x0, 0, 7, H);
      g.fillRect(x0 + bay / 2 - 2, 0, 4, H);
      g.fillRect(x0, H * 0.24, bay, 4);
      g.fillRect(x0, 0, bay, 5);
      g.fillRect(x0, H - 6, bay, 6);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** Precast concrete panels: 3 m x 1.5 m with joints, rust and rain streaks. One 6 m x 6 m tile. */
function panelTexture(): THREE.CanvasTexture {
  const S = 256;
  const c = createSafeCanvas(S, S);
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = '#9a958c';
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 600; i++) {
      const v = 140 + Math.floor(hash01(i, 81) * 30);
      g.fillStyle = `rgba(${v},${v - 4},${v - 10},0.25)`;
      g.fillRect(hash01(i, 82) * S, hash01(i, 83) * S, 2 + hash01(i, 84) * 5, 2 + hash01(i, 85) * 5);
    }
    // Streaks under the horizontal joints.
    for (let i = 0; i < 18; i++) {
      const x = hash01(i, 86) * S;
      const y = Math.floor(hash01(i, 87) * 4) * (S / 4) + 3;
      const grd = g.createLinearGradient(0, y, 0, y + 30 + hash01(i, 88) * 40);
      grd.addColorStop(0, i % 3 ? 'rgba(70,64,56,0.35)' : 'rgba(120,70,40,0.35)');
      grd.addColorStop(1, 'rgba(70,64,56,0)');
      g.fillStyle = grd;
      g.fillRect(x, y, 2 + hash01(i, 89) * 3, 70);
    }
    g.fillStyle = 'rgba(40,38,34,0.75)';
    for (let k = 0; k <= 4; k++) g.fillRect(0, (k * S) / 4 - 1, S, 2); // 1.5 m courses
    for (let k = 0; k <= 2; k++) g.fillRect((k * S) / 2 - 1, 0, 2, S); // 3 m panels
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  return t;
}

interface ScoreState {
  home: number;
  away: number;
  minute: number;
}

function paintScoreboard(c: HTMLCanvasElement, home: Club, away: Club, st: ScoreState): void {
  const g = c.getContext('2d');
  if (!g) return;
  const W = c.width;
  const H = c.height;
  g.fillStyle = '#05070a';
  g.fillRect(0, 0, W, H);
  // LED grain.
  g.fillStyle = 'rgba(255,255,255,0.035)';
  for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1);
  const chip = (x: number, col1: string, col2: string, code: string) => {
    g.fillStyle = col1;
    g.fillRect(x, H * 0.2, W * 0.26, H * 0.42);
    g.fillStyle = col2;
    g.fillRect(x, H * 0.6, W * 0.26, H * 0.04);
    g.fillStyle = '#ffffff';
    g.font = `800 ${Math.round(H * 0.3)}px "Barlow Condensed", Impact, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(code, x + W * 0.13, H * 0.42);
  };
  chip(W * 0.04, home.colors.primary, home.colors.secondary, home.code);
  chip(W * 0.7, away.colors.primary, away.colors.secondary, away.code);
  g.fillStyle = '#ffd34d';
  g.font = `800 ${Math.round(H * 0.46)}px "Barlow Condensed", Impact, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(`${st.home} - ${st.away}`, W / 2, H * 0.42);
  g.fillStyle = '#e8eef5';
  g.font = `700 ${Math.round(H * 0.18)}px "Barlow Condensed", Impact, sans-serif`;
  g.fillText(`${Math.min(st.minute, 90)}'`, W / 2, H * 0.83);
}

// ---------------------------------------------------------------------------------------------------------------

export interface StandDetailKit {
  /** Adds one stand's detail. roofY is null for an open stand. */
  addStand: (s: StandDef, roofY: number | null, overhang: number, notch?: { halfWidth: number; height: number }) => void;
  /** The roof of the corner buildings: centre (x, z), size, height. */
  addCornerRoof: (cx: number, cz: number, w: number, d: number, h: number, flagCorner: THREE.Vector2) => void;
  /** Lamp grids and catwalks on the floodlight heads (their world matrices; head 7 x 4.2 m, face at +z 0.51). */
  addFloodlightHeads: (heads: THREE.Matrix4[]) => void;
  /** Builds the batched meshes into the group. */
  finish: (group: THREE.Group, geoms: THREE.BufferGeometry[]) => void;
  setScore: (home: number, away: number, minute: number) => void;
  dispose: () => void;
}

export function createStandDetail(
  homeClub: Club,
  awayClub: Club | undefined,
  quality: QualityPreset,
  concrete: THREE.Material,
  lensMat: THREE.Material,
  fill: number,
): StandDetailKit {
  const full = quality !== 'Low';
  const batch = new Batch();
  const extra: THREE.Object3D[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const keep = <T extends THREE.Material>(m: T): T => (mats.push(m), m);
  const bounce = new THREE.Color(0xffe9cc);

  const steel = keep(new THREE.MeshStandardMaterial({ color: 0x343940, roughness: 0.55, metalness: 0.45 }));
  const galv = keep(new THREE.MeshStandardMaterial({ color: 0xa9afb5, roughness: 0.38, metalness: 0.7 }));
  const dark = keep(new THREE.MeshStandardMaterial({ color: 0x17191d, roughness: 0.8 }));
  const tunnelTex = tunnelTexture();
  texs.push(tunnelTex);
  const tunnelMat = keep(new THREE.MeshBasicMaterial({ map: tunnelTex }));
  const exitMat = keep(new THREE.MeshBasicMaterial({ color: 0x23d17a }));
  const redLight = keep(new THREE.MeshBasicMaterial({ color: 0xff2a1a }));
  const flagMat = keep(
    new THREE.MeshStandardMaterial({ color: readableColor(new THREE.Color(homeClub.colors.primary), 0.18), side: THREE.DoubleSide, roughness: 0.9 }),
  );
  const panelTex = panelTexture();
  texs.push(panelTex);

  let scoreCanvas: HTMLCanvasElement | null = null;
  let scoreTex: THREE.CanvasTexture | null = null;
  const score: ScoreState = { home: 0, away: 0, minute: 0 };

  const addStand: StandDetailKit['addStand'] = (s, roofY, overhang, notch) => {
    const M = standMatrix(s);
    const half = s.length / 2;
    const depth = standDepth(s);
    const top = standTop(s);
    const rise = s.rowRise;
    const rowZ = (r: number) => r * s.rowDepth;
    const inNotch = (x: number, y: number) => !!notch && Math.abs(x) < notch.halfWidth + 0.3 && y < notch.height + 0.5;

    // --- Vomitories -----------------------------------------------------------------------------------------
    for (const v of vomitories(s)) {
      const floorY = s.frontWall + v.row0 * rise;
      const zf = rowZ(v.row0);
      const zb = rowZ(v.row0 + v.rows);
      const w = v.xb - v.xa;
      const xc = (v.xa + v.xb) / 2;
      const openH = v.rows * rise;
      // Landing, level with the row in front.
      box(batch, concrete, M, w, 0.12, zb - zf, xc, floorY - 0.06, (zf + zb) / 2);
      // The mouth: the passage running back under the rows behind.
      const mouth = new THREE.PlaneGeometry(w, openH);
      mouth.rotateY(Math.PI); // faces the pitch (local -z)
      batch.add(tunnelMat, mouth, M.clone().multiply(new THREE.Matrix4().makeTranslation(xc, floorY + openH / 2, zb + 0.02)));
      // Side walls, their tops following the rake a metre above the seats, with a handrail on each.
      const frontTop = floorY + 1.0;
      const backTop = treadY(s, v.row0 + v.rows - 1) + 0.95;
      for (const [wx, side] of [
        [v.xa - 0.11, -1],
        [v.xb + 0.11, 1],
      ] as const) {
        const shape = new THREE.Shape();
        shape.moveTo(zf, floorY - 0.12);
        shape.lineTo(zb, floorY - 0.12);
        shape.lineTo(zb, backTop);
        shape.lineTo(zf, frontTop);
        shape.closePath();
        const eg = new THREE.ExtrudeGeometry(shape, { depth: 0.22, bevelEnabled: false });
        eg.translate(0, 0, -0.11);
        // Shape x -> stand z, shape y -> up, extrusion -> stand x (a proper rotation: no mirroring).
        const basis = new THREE.Matrix4().makeBasis(V(0, 0, 1), V(0, 1, 0), V(-1, 0, 0)).setPosition(wx, 0, 0);
        batch.add(concrete, eg, M.clone().multiply(basis));
        if (full) {
          const r0 = V(wx, frontTop + 0.12, zf + 0.05);
          const r1 = V(wx, backTop + 0.12, zb - 0.05);
          bar(batch, galv, M, r0, r1, 0.05);
          for (let k = 0; k <= 3; k++) {
            const p = r0.clone().lerp(r1, k / 3);
            bar(batch, galv, M, V(p.x, p.y - 0.14, p.z), p, 0.035);
          }
        }
        void side;
      }
      // Lintel trim and a green exit sign over the mouth.
      box(batch, concrete, M, w + 0.44, 0.16, 0.2, xc, floorY + openH + 0.02, zb - 0.05);
      box(batch, exitMat, M, 0.7, 0.2, 0.04, xc, floorY + openH - 0.25, zb - 0.02);
      // A crush barrier across the front of the landing.
      if (full) {
        bar(batch, galv, M, V(v.xa, floorY + 1.0, zf + 0.12), V(v.xb, floorY + 1.0, zf + 0.12), 0.055);
        for (const px of [v.xa + 0.3, xc, v.xb - 0.3]) bar(batch, galv, M, V(px, floorY, zf + 0.12), V(px, floorY + 1.0, zf + 0.12), 0.05);
      }
    }

    // --- Aisle handrails and the front rail -----------------------------------------------------------------
    if (full) {
      for (let x0 = -half + AISLE_EVERY / 2; x0 < half; x0 += AISLE_EVERY) {
        const xc = x0 + AISLE_WIDTH / 2;
        if (!isAisle(s, xc)) continue;
        let r0 = 0;
        while (r0 < s.rows && inNotch(xc, treadY(s, r0))) r0++;
        if (r0 >= s.rows - 2) continue;
        const p0 = V(xc, treadY(s, r0) + 0.9, rowZ(r0) + 0.35);
        const p1 = V(xc, treadY(s, s.rows - 1) + 0.9, rowZ(s.rows - 1) + 0.35);
        bar(batch, galv, M, p0, p1, 0.05);
        for (let r = r0; r < s.rows; r += 3) {
          const y = treadY(s, r);
          const z = rowZ(r) + 0.35;
          const t = (r - r0) / Math.max(1, s.rows - 1 - r0);
          bar(batch, galv, M, V(xc, y, z), V(xc, p0.y + (p1.y - p0.y) * t, z), 0.045);
        }
      }
      const railY = s.frontWall + 0.95;
      const spans: [number, number][] = notch ? [[-half, -notch.halfWidth], [notch.halfWidth, half]] : [[-half, half]];
      for (const [a, b] of spans) {
        bar(batch, galv, M, V(a + 0.2, railY, -0.12), V(b - 0.2, railY, -0.12), 0.055);
        bar(batch, galv, M, V(a + 0.2, railY - 0.45, -0.12), V(b - 0.2, railY - 0.45, -0.12), 0.035);
        for (let x = a + 0.4; x < b - 0.2; x += 2.4) bar(batch, galv, M, V(x, s.frontWall, -0.12), V(x, railY, -0.12), 0.045);
      }
    }

    // --- The rear wall --------------------------------------------------------------------------------------
    const wallH = (roofY ?? top + 1.4) - top;
    const zw = depth - 0.012;
    if (roofY !== null) {
      // Precast panels above the last row (their own texture tile, 6 m square).
      const pt = panelTex.clone();
      pt.repeat.set(s.length / 6, wallH / 6);
      pt.needsUpdate = true;
      texs.push(pt);
      const rearCol = new THREE.Color(0xb4ada2);
      const pm = keep(
        new THREE.MeshStandardMaterial({
          map: pt,
          color: rearCol,
          roughness: 0.9,
          emissive: rearCol.clone().multiply(bounce).multiplyScalar(fill * 1.6),
          emissiveMap: pt,
        }),
      );
      const pg = new THREE.PlaneGeometry(s.length, wallH);
      pg.rotateY(Math.PI);
      const pmesh = new THREE.Mesh(pg, pm);
      pmesh.applyMatrix4(M.clone().multiply(new THREE.Matrix4().makeTranslation(0, top + wallH / 2, zw)));
      pmesh.userData.noAO = true;
      extra.push(pmesh);
    }
    // Exits at each aisle head: a dark doorway, a steel frame, a green sign.
    for (let x0 = -half + AISLE_EVERY / 2; x0 < half; x0 += AISLE_EVERY) {
      const xc = x0 + AISLE_WIDTH / 2;
      if (!isAisle(s, xc)) continue;
      const dh = Math.min(2.3, wallH - 0.5);
      const door = new THREE.PlaneGeometry(1.5, dh);
      door.rotateY(Math.PI);
      batch.add(tunnelMat, door, M.clone().multiply(new THREE.Matrix4().makeTranslation(xc, top + dh / 2, zw - 0.01)));
      if (full) {
        box(batch, steel, M, 0.1, dh + 0.1, 0.12, xc - 0.8, top + dh / 2, zw - 0.04);
        box(batch, steel, M, 0.1, dh + 0.1, 0.12, xc + 0.8, top + dh / 2, zw - 0.04);
        box(batch, steel, M, 1.7, 0.1, 0.12, xc, top + dh + 0.05, zw - 0.04);
      }
      box(batch, exitMat, M, 0.6, 0.2, 0.04, xc, top + dh + 0.32, zw - 0.03);
    }

    // The main stand: a row of glazed hospitality boxes over the exits, lit from inside.
    if (s.key === 'far' && roofY !== null) {
      const gy0 = top + 2.75;
      const gy1 = roofY - 0.55;
      const gt = glazingTexture(homeClub.colors.primary);
      gt.repeat.set((s.length - 2) / 16, 1);
      texs.push(gt);
      const gm = keep(
        new THREE.MeshStandardMaterial({
          map: gt,
          emissiveMap: gt,
          emissive: new THREE.Color(0xffffff),
          emissiveIntensity: 0.25 + fill * 2.6,
          roughness: 0.18,
          metalness: 0.15,
        }),
      );
      const gg = new THREE.PlaneGeometry(s.length - 2, gy1 - gy0);
      gg.rotateY(Math.PI);
      const gmesh = new THREE.Mesh(gg, gm);
      gmesh.applyMatrix4(M.clone().multiply(new THREE.Matrix4().makeTranslation(0, (gy0 + gy1) / 2, zw - 0.03)));
      gmesh.userData.noAO = true;
      extra.push(gmesh);
      // The boxes' floor slab with a club-colour edge, and a sill.
      box(batch, concrete, M, s.length - 1.6, 0.32, 0.5, 0, gy0 - 0.16, zw - 0.25);
      box(batch, steel, M, s.length - 1.6, 0.06, 0.08, 0, gy1 + 0.02, zw - 0.06);
      if (full) {
        // Glass balustrade posts along the slab's edge.
        for (let x = -half + 1.2; x < half - 1; x += 2) bar(batch, galv, M, V(x, gy0, zw - 0.48), V(x, gy0 + 1.0, zw - 0.48), 0.04);
        bar(batch, galv, M, V(-half + 1, gy0 + 1.0, zw - 0.48), V(half - 1, gy0 + 1.0, zw - 0.48), 0.05);
      }
    }

    // --- Under and over the roof ------------------------------------------------------------------------------
    if (roofY !== null && full) {
      const under = roofY - 0.19;
      const zFront = depth - overhang;
      const bays = Math.round(s.length / 14);
      // I-section rafters every 7 m, back wall to the front edge.
      for (let i = 0; i <= bays * 2; i++) {
        const x = -half + (i / (bays * 2)) * s.length;
        const len = overhang - 0.4;
        const zc = depth - len / 2;
        box(batch, steel, M, 0.12, 0.62, len, x, under - 0.31, zc);
        box(batch, steel, M, 0.34, 0.05, len, x, under - 0.62, zc);
      }
      // Purlins across, every 2.4 m.
      for (let z = depth - 1.2; z > zFront + 1.2; z -= 2.4) box(batch, steel, M, s.length, 0.16, 0.1, 0, under - 0.08, z);
      // The front girder: a lattice under the fascia, the length of the stand.
      const zg = zFront + 0.85;
      const gTop = roofY - 0.45;
      const gBot = roofY - 2.05;
      bar(batch, steel, M, V(-half, gTop, zg), V(half, gTop, zg), 0.16);
      bar(batch, steel, M, V(-half, gBot, zg), V(half, gBot, zg), 0.16);
      const n = Math.round(s.length / 2.2);
      for (let i = 0; i < n; i++) {
        const xa = -half + (i / n) * s.length;
        const xb = -half + ((i + 1) / n) * s.length;
        bar(batch, steel, M, V(xa, i % 2 ? gTop : gBot, zg), V(xb, i % 2 ? gBot : gTop, zg), 0.08);
        if (i % 2 === 0) bar(batch, steel, M, V(xa, gBot, zg), V(xa, gTop, zg), 0.07);
      }
      // Loudspeaker clusters hung from the girder, aimed down at the rows.
      for (let x = -half + 7; x < half - 3; x += 14) {
        box(batch, dark, M, 0.5, 0.75, 0.5, x, gBot - 0.5, zg + 0.2, -0.45, 0, 0);
        box(batch, dark, M, 0.5, 0.75, 0.5, x + 0.55, gBot - 0.5, zg + 0.2, -0.45, 0.35, 0);
        bar(batch, steel, M, V(x + 0.27, gBot, zg), V(x + 0.27, gBot - 0.15, zg + 0.1), 0.05);
      }
      // Knee braces from the back columns into the roof.
      for (let i = 0; i <= bays; i++) {
        const x = -half + (i / bays) * s.length;
        bar(batch, steel, M, V(x, roofY - 3.2, depth + 0.6), V(x, under - 0.62, depth - 2.6), 0.16);
      }
      // Cantilever trusses on the roof, tied back over the rear wall.
      for (let i = 0; i <= bays; i++) {
        const x = -half + (i / bays) * s.length;
        const back = depth + 0.45;
        const front = zFront + 1.4;
        const apex = V(x, roofY + 3.1, back);
        const base = V(x, roofY + 0.2, back);
        const tip = V(x, roofY + 0.32, front);
        bar(batch, steel, M, base, apex, 0.2);
        bar(batch, steel, M, apex, tip, 0.2);
        bar(batch, steel, M, base, tip, 0.14);
        const segs = 6;
        for (let k = 1; k < segs; k++) {
          const t0 = (k - 1) / segs;
          const t1 = k / segs;
          const bt = base.clone().lerp(tip, t1);
          const tt = apex.clone().lerp(tip, t1);
          const tb = apex.clone().lerp(tip, t0);
          bar(batch, steel, M, bt, tt, 0.08);
          bar(batch, steel, M, tb, bt, 0.07);
        }
        // Back stay down to the concourse wall outside.
        bar(batch, steel, M, apex, V(x, roofY - 4, back + 3.2), 0.14);
      }
    }

    // --- The scoreboard on the away end's roof (live: setScore) ---------------------------------------------------
    if (s.key === 'right' && roofY !== null && awayClub) {
      const sw = 12;
      const sh = 3.8;
      const sx = 9;
      const sy = roofY + 0.5 + sh / 2;
      const sz = depth - overhang + 1.0;
      scoreCanvas = createSafeCanvas(512, 162);
      paintScoreboard(scoreCanvas, homeClub, awayClub, score);
      scoreTex = new THREE.CanvasTexture(scoreCanvas);
      scoreTex.colorSpace = THREE.SRGBColorSpace;
      // Redrawn once the web font is in, so the score never stays in the fallback face.
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        const cv = scoreCanvas;
        const tx = scoreTex;
        void document.fonts.ready.then(() => {
          paintScoreboard(cv, homeClub, awayClub, score);
          tx.needsUpdate = true;
        });
      }
      texs.push(scoreTex);
      const sm = keep(new THREE.MeshBasicMaterial({ map: scoreTex }));
      const sg = new THREE.PlaneGeometry(sw, sh);
      sg.rotateY(Math.PI);
      const smesh = new THREE.Mesh(sg, sm);
      smesh.applyMatrix4(M.clone().multiply(new THREE.Matrix4().makeTranslation(sx, sy, sz - 0.32)));
      smesh.userData.noAO = true;
      extra.push(smesh);
      box(batch, dark, M, sw + 0.5, sh + 0.5, 0.6, sx, sy, sz);
      for (const lx of [sx - 4, sx + 4]) {
        bar(batch, steel, M, V(lx, roofY + 0.1, sz + 0.2), V(lx, sy - sh / 2, sz + 0.2), 0.25);
        bar(batch, steel, M, V(lx, roofY + 0.1, sz + 3), V(lx, sy + sh / 2 - 0.4, sz + 0.3), 0.16);
      }
    }
  };

  const addCornerRoof: StandDetailKit['addCornerRoof'] = (cx, cz, w, d, h, flagCorner) => {
    const M = new THREE.Matrix4();
    // Parapet round the roof.
    box(batch, concrete, M, w + 0.1, 0.9, 0.3, cx, h + 0.45, cz - d / 2 + 0.15);
    box(batch, concrete, M, w + 0.1, 0.9, 0.3, cx, h + 0.45, cz + d / 2 - 0.15);
    box(batch, concrete, M, 0.3, 0.9, d, cx - w / 2 + 0.15, h + 0.45, cz);
    box(batch, concrete, M, 0.3, 0.9, d, cx + w / 2 - 0.15, h + 0.45, cz);
    // Plant: air-handling units with dark fan tops, a lift overrun, ducts.
    const sx = Math.sign(cx);
    const sz = Math.sign(cz);
    for (let i = 0; i < 3; i++) {
      const ux = cx + sx * (2.5 + i * 2.6);
      const uz = cz + sz * 5.5;
      box(batch, galv, M, 2.2, 1.3, 1.5, ux, h + 0.65, uz);
      box(batch, dark, M, 1.6, 0.06, 1.0, ux, h + 1.32, uz);
    }
    box(batch, concrete, M, 3.2, 2.6, 3.2, cx - sx * 3.5, h + 1.3, cz + sz * 4);
    box(batch, galv, M, 6.5, 0.5, 0.5, cx + sx * 4, h + 0.4, cz + sz * 3.4);
    // A flag on a pole at the pitch-side corner (the club's colour, caught by the wind).
    const fx = flagCorner.x;
    const fz = flagCorner.y;
    bar(batch, galv, M, V(fx, h, fz), V(fx, h + 9, fz), 0.12);
    const fg = new THREE.PlaneGeometry(2.4, 1.5, 6, 1);
    const pos = fg.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const u = (pos.getX(i) + 1.2) / 2.4;
      pos.setZ(i, Math.sin(u * 5.2) * 0.18 * u);
    }
    fg.translate(1.2, 0, 0);
    batch.add(
      flagMat,
      fg,
      new THREE.Matrix4().compose(V(fx, h + 8.2, fz), new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(-fz, -fx) + 0.6), ONE),
    );
  };

  const addFloodlightHeads: StandDetailKit['addFloodlightHeads'] = (heads) => {
    const cols = 6;
    const rows = 3;
    const per = cols * rows;
    const housing = new THREE.InstancedMesh(new THREE.BoxGeometry(0.88, 0.88, 0.62), steel, per * heads.length);
    const lens = new THREE.InstancedMesh(new THREE.CircleGeometry(0.36, 16), lensMat, per * heads.length);
    const m = new THREE.Matrix4();
    let n = 0;
    heads.forEach((H, hi) => {
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) {
          const x = -2.85 + i * 1.14;
          const y = -1.32 + j * 1.32;
          // Each lamp aimed at its own patch of the pitch.
          const q = new THREE.Quaternion().setFromEuler(new THREE.Euler((hash01(hi, j, i) - 0.5) * 0.22, (hash01(hi, i, j + 9) - 0.5) * 0.3, 0));
          housing.setMatrixAt(n, m.compose(V(x, y, 0.82), q, ONE).premultiply(H));
          const lm = new THREE.Matrix4().compose(V(x, y, 0.82), q, ONE).multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.32));
          lens.setMatrixAt(n, lm.premultiply(H));
          n++;
        }
      // A catwalk under the head with a rail, and the red aircraft light on top.
      box(batch, steel, H, 7.6, 0.12, 1.4, 0, -2.45, 0.45);
      bar(batch, galv, H, V(-3.8, -1.45, 1.12), V(3.8, -1.45, 1.12), 0.06);
      for (let x = -3.7; x <= 3.7; x += 1.85) bar(batch, galv, H, V(x, -2.4, 1.12), V(x, -1.45, 1.12), 0.05);
      box(batch, redLight, H, 0.25, 0.25, 0.25, 0, 2.25, 0);
    });
    housing.instanceMatrix.needsUpdate = true;
    lens.instanceMatrix.needsUpdate = true;
    housing.frustumCulled = false;
    lens.frustumCulled = false;
    extra.push(housing, lens);
  };

  return {
    addStand,
    addCornerRoof,
    addFloodlightHeads,
    finish: (group, geoms) => {
      batch.build(group, quality, geoms);
      extra.forEach((o) => {
        if (o instanceof THREE.Mesh) geoms.push(o.geometry);
        group.add(o);
      });
    },
    setScore: (home, away, minute) => {
      if (!scoreCanvas || !scoreTex || !awayClub) return;
      if (home === score.home && away === score.away && minute === score.minute) return;
      score.home = home;
      score.away = away;
      score.minute = minute;
      paintScoreboard(scoreCanvas, homeClub, awayClub, score);
      scoreTex.needsUpdate = true;
    },
    dispose: () => {
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}
