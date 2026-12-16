// Shared stand layout for the stadium (stadium.ts) and the crowd (crowd.ts), v1.8.
// Each stand is a stepped rake. Local frame: x along the stand, +z away from the pitch, y up;
// `origin` is the front-centre at ground level, `yaw` turns local +z to face away from the pitch.
import * as THREE from 'three';

export interface StandDef {
  key: 'far' | 'near' | 'right' | 'left';
  origin: THREE.Vector3;
  yaw: number;
  length: number;
  rows: number;
  rowDepth: number;
  rowRise: number;
  frontWall: number;
  roof: boolean;
}

export const STANDS: StandDef[] = [
  {
    key: 'far',
    origin: new THREE.Vector3(0, 0, 40),
    yaw: 0,
    length: 114,
    rows: 24,
    rowDepth: 0.75,
    rowRise: 0.45,
    frontWall: 1.6,
    roof: true,
  },
  // The near side holds the TV gantry: no roof, so the broadcast camera sees over it.
  {
    key: 'near',
    origin: new THREE.Vector3(0, 0, -40),
    yaw: Math.PI,
    length: 114,
    rows: 24,
    rowDepth: 0.75,
    rowRise: 0.45,
    frontWall: 1.6,
    roof: false,
  },
  {
    key: 'right',
    origin: new THREE.Vector3(59, 0, 0),
    yaw: Math.PI / 2,
    length: 76,
    rows: 20,
    rowDepth: 0.75,
    rowRise: 0.48,
    frontWall: 1.6,
    roof: true,
  },
  {
    key: 'left',
    origin: new THREE.Vector3(-59, 0, 0),
    yaw: -Math.PI / 2,
    length: 76,
    rows: 20,
    rowDepth: 0.75,
    rowRise: 0.48,
    frontWall: 1.6,
    roof: true,
  },
];

/** Height of row r's seat tread (local y). */
export function treadY(s: StandDef, r: number): number {
  return s.frontWall + (r + 1) * s.rowRise;
}

export function standDepth(s: StandDef): number {
  return s.rows * s.rowDepth;
}

export function standTop(s: StandDef): number {
  return treadY(s, s.rows - 1);
}

/** Local → world for a stand. */
export function standToWorld(
  s: StandDef,
  x: number,
  y: number,
  z: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  const c = Math.cos(s.yaw);
  const sn = Math.sin(s.yaw);
  // Rotation about Y: local x → (c, 0, -sn), local z → (sn, 0, c)
  return out.set(s.origin.x + x * c + z * sn, s.origin.y + y, s.origin.z - x * sn + z * c);
}

/** The away supporters' block: the left third of the right-hand end stand. */
export function isAwayBlock(s: StandDef, x: number): boolean {
  return s.key === 'right' && x < -s.length / 6;
}

/** One seat every this many metres along a row: the seats (stadium.ts) and the fans on them (crowd.ts). */
export const SEAT_PITCH = 0.6;

/**
 * A club colour as plastic seats or a replica shirt under floodlights: never darker than `minL` in HSL lightness, so
 * navy reads as navy, not black (hue and saturation kept). Returns a new colour.
 */
export function readableColor(c: THREE.Color, minL = 0.24): THREE.Color {
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  if (hsl.l >= minL) return c.clone();
  // Lifted colours lose a little saturation, or navy turns royal blue.
  return new THREE.Color().setHSL(hsl.h, hsl.s * (0.55 + 0.45 * (hsl.l / minL)), minL);
}

/** Stair aisles up the rake: 1.2 m wide every 14 m along the stand (nobody sits on them). */
export const AISLE_EVERY = 14;
export const AISLE_WIDTH = 1.2;
export function isAisle(s: StandDef, x: number): boolean {
  const u = x + s.length / 2 - AISLE_EVERY / 2;
  const m = ((u % AISLE_EVERY) + AISLE_EVERY) % AISLE_EVERY;
  return m < AISLE_WIDTH && x > -s.length / 2 + 4 && x < s.length / 2 - 4;
}

/** The stadium's seat-colour cell along a row (stadium.ts paints and collapses the steps cell by cell). */
export const STAND_CELL = 1.15;

/**
 * A vomitory: a tunnel mouth cut into the seating deck halfway up, where supporters come up from the concourse. The
 * steps are cut away over `rows` rows between `xa` and `xb` (snapped to whole cells); a landing at row `row0 - 1`'s
 * level runs back to a dark opening under row `row0 + rows`, walled either side.
 */
export interface Vomitory {
  xa: number;
  xb: number;
  row0: number;
  rows: number;
}

const VOM_CACHE = new Map<string, Vomitory[]>();

/** The stand's vomitories: in every other seating block between the aisles, 42% of the way up the rake. */
export function vomitories(s: StandDef): Vomitory[] {
  const hit = VOM_CACHE.get(s.key);
  if (hit) return hit;
  const out: Vomitory[] = [];
  const half = s.length / 2;
  const cells = Math.floor(s.length / STAND_CELL);
  const row0 = Math.floor(s.rows * 0.42);
  for (let k = 1; ; k += 2) {
    const xc = -half + AISLE_EVERY / 2 + AISLE_WIDTH / 2 + AISLE_EVERY / 2 + k * AISLE_EVERY - AISLE_EVERY;
    if (xc > half - 8) break;
    if (xc < -half + 8) continue;
    const c0 = Math.round((xc + half) / STAND_CELL - 1.5);
    if (c0 < 0 || c0 + 3 > cells) continue;
    const xa = -half + c0 * STAND_CELL;
    out.push({ xa, xb: xa + 3 * STAND_CELL, row0, rows: 5 });
  }
  VOM_CACHE.set(s.key, out);
  return out;
}

/** Whether a place at `x` in row `r` is cut away by a vomitory (with `pad` metres round it for its walls). */
export function inVomitory(s: StandDef, x: number, r: number, pad = 0): Vomitory | null {
  for (const v of vomitories(s)) {
    if (r >= v.row0 && r < v.row0 + v.rows && x > v.xa - pad && x < v.xb + pad) return v;
  }
  return null;
}

/** Deterministic hash → [0, 1). */
export function hash01(a: number, b: number, c = 0): number {
  let h =
    Math.imul(a + 0x9e3779b9, 0x85ebca6b) ^
    Math.imul(b + 0x7f4a7c15, 0xc2b2ae35) ^
    Math.imul(c + 0x165667b1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}
