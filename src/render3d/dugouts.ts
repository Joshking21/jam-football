// The dugouts and technical areas on the near touchline, either side of halfway: where the manager is seen in the
// match (pitchside.ts puts the two managers in front of them) and on the walk out of the tunnel (club3d/tunnelModel).
// Each dugout: a raised floor, a padded back wall in the club's colour, a row of bucket seats, a curved clear roof on a
// steel frame and clear sides, a HOME / AWAY plate. In front: the technical area marked in dashed white, a crate of
// bottles, a ball bag, a cool box, bibs over seat backs. Halfway: the fourth official's table with the board.
// Built in pitch-local metres (pitch 105 x 68, near touchline z = -34, boards at z = -38), merged per material so the
// whole set costs about a dozen draw calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Club } from '../core/types';
import type { QualityPreset } from './types';

/** Dugout layout (pitch-local). Home on the left of halfway as the near stand sees it (x < 0), away on the right. */
export const DUGOUT = {
  centreX: 9, // each dugout's centre, either side of halfway
  length: 7,
  front: -36.0,
  back: -37.75,
  roofBack: 2.15,
  roofFront: 1.55,
  seats: 11,
  /** The technical area reaches 1 m beyond the dugout each side and to 1 m from the touchline. */
  areaFront: -35.0,
};

/** The fourth official's table: clear of the tunnel mouth (x 0) and the away dugout. */
export const OFFICIAL = { x: 3.4, z: -36.5 };

type Key =
  | 'frame'
  | 'glass'
  | 'back'
  | 'seat'
  | 'seatTrim'
  | 'floor'
  | 'paint'
  | 'crate'
  | 'bottle'
  | 'ball'
  | 'bag'
  | 'cool'
  | 'bib'
  | 'table';

function plateTexture(word: string, bg: string, fg: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = fg;
  ctx.font = '700 44px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(word, 128, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The fourth official's board: a red number off, a green number on, lit. */
function boardTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#07090c';
  ctx.fillRect(0, 0, 256, 128);
  ctx.font = '700 84px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ff3b2f';
  ctx.fillText('7', 70, 68);
  ctx.fillStyle = '#3dff6a';
  ctx.fillText('14', 180, 68);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export interface DugoutsBundle {
  group: THREE.Group;
  dispose: () => void;
}

/**
 * `back`: where the dugouts' back walls stand (pitch-local z). The match puts them against the boards; the club walk
 * brings them forward, in front of the brick face round the tunnel (z -36.85).
 */
export function createDugouts(
  home: Club,
  away: Club | null | undefined,
  quality: QualityPreset = 'Medium',
  back: number = DUGOUT.back,
): DugoutsBundle {
  const group = new THREE.Group();
  group.name = 'Dugouts';
  const parts = new Map<Key, THREE.BufferGeometry[]>();
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const put = (
    key: Key,
    g: THREE.BufferGeometry,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) => {
    // Every part the same layout for merging: indexed, with normals and uvs.
    const geo = g.index ? g : g.setIndex([...Array(g.getAttribute('position').count).keys()]);
    q.setFromEuler(e.set(rx, ry, rz));
    geo.applyMatrix4(m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1)));
    let list = parts.get(key);
    if (!list) parts.set(key, (list = []));
    list.push(geo);
  };
  const box = (
    key: Key,
    sx: number,
    sy: number,
    sz: number,
    x: number,
    y: number,
    z: number,
    rx = 0,
  ) => put(key, new THREE.BoxGeometry(sx, sy, sz), x, y, z, rx);
  const rbox = (
    key: Key,
    sx: number,
    sy: number,
    sz: number,
    r: number,
    x: number,
    y: number,
    z: number,
    rx = 0,
  ) => put(key, new RoundedBoxGeometry(sx, sy, sz, 2, r), x, y, z, rx);
  const tube = (key: Key, pts: THREE.Vector3[], r: number) =>
    put(
      key,
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 4, r, 6, false),
      0,
      0,
      0,
    );

  const depth = DUGOUT.front - DUGOUT.back; // positive
  const front = back + depth;
  // The technical area runs to 1 m from the touchline, or half a metre past dugouts brought forward.
  const D = { ...DUGOUT, back, front, areaFront: Math.max(front + 0.5, DUGOUT.areaFront) };
  // The roof's curve over a dugout's depth: from the back wall's top, forward and down to the front edge.
  const roofAt = (u: number, x: number) => {
    const z = D.back + depth * u;
    const y = D.roofBack + (D.roofFront - D.roofBack) * u * u + 0.18 * Math.sin(Math.PI * u);
    return new THREE.Vector3(x, y, z);
  };

  const dugout = (cx: number) => {
    const half = D.length / 2;
    const zMid = (D.front + D.back) / 2;
    // Raised floor (rubber), the padded back wall, a plinth under the seats.
    box('floor', D.length, 0.1, depth + 0.1, cx, 0.05, zMid);
    box('back', D.length, D.roofBack, 0.12, cx, D.roofBack / 2, D.back + 0.06);
    box('frame', D.length, 0.3, 0.5, cx, 0.25, D.back + 0.4);
    // Bucket seats in a row, each a padded pan, a back and a headrest; a thin trim in the second colour.
    const pitch = (D.length - 0.6) / D.seats;
    for (let i = 0; i < D.seats; i++) {
      const x = cx - half + 0.3 + pitch * (i + 0.5);
      rbox('seat', 0.5, 0.12, 0.48, 0.04, x, 0.46, D.back + 0.62);
      rbox('seat', 0.5, 0.72, 0.1, 0.04, x, 0.84, D.back + 0.36, -0.14);
      rbox('seatTrim', 0.36, 0.05, 0.11, 0.02, x, 1.18, D.back + 0.31, -0.14);
    }
    // Steel frame: posts at the corners, rails along the roof's front and back edges, ribs over the roof.
    for (const sx of [-1, 1]) {
      const x = cx + sx * half;
      box('frame', 0.07, D.roofFront, 0.07, x, D.roofFront / 2, D.front - 0.04);
      box('frame', 0.07, D.roofBack, 0.07, x, D.roofBack / 2, D.back + 0.04);
      const rib: THREE.Vector3[] = [];
      for (let k = 0; k <= 8; k++) rib.push(roofAt(k / 8, x));
      tube('frame', rib, 0.035);
      // Clear sides: the profile under the roof's curve.
      const shape = new THREE.Shape();
      shape.moveTo(D.back, 0.1);
      shape.lineTo(D.front, 0.1);
      for (let k = 8; k >= 0; k--) {
        const p = roofAt(k / 8, x);
        shape.lineTo(p.z, p.y - 0.02);
      }
      const side = new THREE.ShapeGeometry(shape);
      // Shape is drawn in (z, y): turn it into the x = const plane.
      side.applyMatrix4(new THREE.Matrix4().set(0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1));
      side.computeVertexNormals();
      put('glass', side, x - sx * 0.01, 0, 0);
    }
    tube('frame', [roofAt(0, cx - half), roofAt(0, cx + half)], 0.04);
    tube('frame', [roofAt(1, cx - half), roofAt(1, cx + half)], 0.04);
    // The curved clear roof.
    const roofPts: THREE.Vector3[] = [];
    const cols = 10;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let k = 0; k <= cols; k++) {
      const a = roofAt(k / cols, cx - half);
      const b = roofAt(k / cols, cx + half);
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
      roofPts.push(a);
      if (k < cols) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
    }
    const roof = new THREE.BufferGeometry();
    roof.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    roof.setAttribute(
      'uv',
      new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2),
    );
    roof.setIndex(idx);
    roof.computeVertexNormals();
    put('glass', roof, 0, 0, 0);

    // The technical area: dashed white lines, 1 m past the dugout each side, to 1 m from the touchline.
    const x0 = cx - half - 1;
    const x1 = cx + half + 1;
    const dash = (ax: number, az: number, bx: number, bz: number) => {
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.floor(len / 0.6);
      for (let k = 0; k < n; k++) {
        const t = (k + 0.25) / n;
        const l = Math.min(0.35, len / n);
        const g = new THREE.PlaneGeometry(ax === bx ? 0.08 : l, ax === bx ? l : 0.08);
        g.rotateX(-Math.PI / 2);
        put('paint', g, ax + (bx - ax) * t, 0.014, az + (bz - az) * t);
      }
    };
    dash(x0, D.areaFront, x1, D.areaFront);
    dash(x0, D.areaFront, x0, D.front);
    dash(x1, D.areaFront, x1, D.front);

    // In front: a crate of bottles, the ball bag, a cool box; bibs over a few seat backs.
    const crateX = cx + (cx < 0 ? half - 0.7 : -half + 0.7);
    box('crate', 0.42, 0.24, 0.3, crateX, 0.12, D.front + 0.35);
    for (let r = 0; r < 2; r++)
      for (let c = 0; c < 3; c++) {
        put(
          'bottle',
          new THREE.CylinderGeometry(0.032, 0.035, 0.24, 8),
          crateX - 0.13 + c * 0.13,
          0.3,
          D.front + 0.28 + r * 0.14,
        );
      }
    const bagX = cx + (cx < 0 ? -half + 0.6 : half - 0.6);
    put('bag', new THREE.CylinderGeometry(0.26, 0.2, 0.42, 10), bagX, 0.21, D.front + 0.45);
    for (const [dx, dy, dz] of [
      [-0.09, 0.5, 0.02],
      [0.1, 0.5, -0.05],
      [0, 0.66, 0.06],
      [0.02, 0.5, 0.14],
    ] as const)
      put('ball', new THREE.SphereGeometry(0.11, 12, 8), bagX + dx, dy, D.front + 0.45 + dz);
    rbox('cool', 0.55, 0.38, 0.36, 0.03, bagX + (cx < 0 ? 0.75 : -0.75), 0.19, D.front + 0.4);
    for (const i of [1, 2, 6]) {
      const x = cx - half + 0.3 + pitch * (i + 0.5);
      box('bib', 0.42, 0.34, 0.03, x, 1.02, D.back + 0.44, -0.14);
    }
  };
  dugout(-D.centreX);
  dugout(D.centreX);

  // The fourth official's table between the tunnel and the away dugout, the board on it.
  const TX = OFFICIAL.x;
  const TZ = OFFICIAL.z;
  box('table', 1.3, 0.05, 0.6, TX, 0.74, TZ);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) box('frame', 0.04, 0.72, 0.04, TX + sx * 0.6, 0.36, TZ + sz * 0.26);
  box('frame', 0.62, 0.36, 0.06, TX + 0.15, 0.95, TZ - 0.1, -0.2);

  const home1 = new THREE.Color(home.colors.primary);
  const home2 = new THREE.Color(home.colors.secondary);
  const shadows = quality !== 'Low';
  const mats: Record<Key, THREE.Material> = {
    frame: new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.45, metalness: 0.6 }),
    // Named Glass: the club walk's collisions keep transparent things only when they are glass (roomCollision).
    glass: new THREE.MeshStandardMaterial({
      name: 'DugoutGlass',
      color: 0xd8e6ee,
      roughness: 0.08,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    back: new THREE.MeshStandardMaterial({
      color: home1.clone().multiplyScalar(0.85),
      roughness: 0.75,
    }),
    seat: new THREE.MeshStandardMaterial({ color: home1, roughness: 0.5 }),
    seatTrim: new THREE.MeshStandardMaterial({ color: home2, roughness: 0.5 }),
    floor: new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.95 }),
    paint: new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.8 }),
    crate: new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.7 }),
    bottle: new THREE.MeshStandardMaterial({ color: home2, roughness: 0.3 }),
    ball: new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.45 }),
    bag: new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.85 }),
    cool: new THREE.MeshStandardMaterial({ color: home1, roughness: 0.4 }),
    bib: new THREE.MeshStandardMaterial({ color: 0xf06a1a, roughness: 0.8 }),
    table: new THREE.MeshStandardMaterial({ color: 0xe8e8e4, roughness: 0.6 }),
  };
  // The away dugout takes the visitors' colours (neutral when there is no opponent: the club walk midweek).
  const away1 = new THREE.Color(away?.colors.primary ?? '#4a4f57');
  const away2 = new THREE.Color(away?.colors.secondary ?? '#c9ccd1');

  const geoms: THREE.BufferGeometry[] = [];
  const extra: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  for (const [key, list] of parts) {
    // The away dugout's club-coloured parts get their own material (same shader).
    const awayKeys: Key[] = ['back', 'seat', 'seatTrim', 'bottle', 'cool'];
    const split = awayKeys.includes(key);
    const sides = split
      ? [
          list.filter(
            (g) => (g.boundingBox ?? (g.computeBoundingBox(), g.boundingBox!)).max.x <= 0.5,
          ),
          list.filter((g) => g.boundingBox!.max.x > 0.5),
        ]
      : [list];
    sides.forEach((ls, i) => {
      if (!ls.length) return;
      const merged = mergeGeometries(ls, false);
      ls.forEach((g) => g.dispose());
      if (!merged) return;
      geoms.push(merged);
      let mat = mats[key];
      if (split && i === 1) {
        const m = (mat as THREE.MeshStandardMaterial).clone();
        m.color.copy(
          key === 'back'
            ? away1.clone().multiplyScalar(0.85)
            : key === 'seatTrim' || key === 'bottle'
              ? away2
              : away1,
        );
        extra.push(m);
        mat = m;
      }
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = `dugout_${key}`;
      mesh.castShadow = shadows && key !== 'glass' && key !== 'paint';
      mesh.receiveShadow = shadows;
      group.add(mesh);
    });
  }

  // HOME / AWAY plates on the roofs' front rails; the lit board on the table.
  const plate = (word: string, x: number, bg: THREE.Color, fg: THREE.Color) => {
    const tex = plateTexture(word, `#${bg.getHexString()}`, `#${fg.getHexString()}`);
    if (tex) textures.push(tex);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
    extra.push(mat);
    const g = new THREE.PlaneGeometry(1.6, 0.4);
    geoms.push(g);
    const m = new THREE.Mesh(g, mat);
    const p = roofAt(1, x);
    // Mounted on the roof's front rail, above the opening.
    m.position.set(x, p.y + 0.24, D.front + 0.03);
    m.name = 'dugout_plate';
    group.add(m);
  };
  plate('HOME', -D.centreX, home1, home2);
  plate('AWAY', D.centreX, away1, away2);
  const boardTex = boardTexture();
  if (boardTex) textures.push(boardTex);
  const boardMat = new THREE.MeshStandardMaterial({
    color: 0x000000,
    emissive: 0xffffff,
    emissiveMap: boardTex,
    emissiveIntensity: boardTex ? 1.4 : 0,
  });
  extra.push(boardMat);
  const bg = new THREE.PlaneGeometry(0.56, 0.3);
  geoms.push(bg);
  const board = new THREE.Mesh(bg, boardMat);
  board.position.set(OFFICIAL.x + 0.15, 0.96, OFFICIAL.z - 0.065);
  board.rotation.x = -0.2;
  board.name = 'dugout_board';
  group.add(board);

  return {
    group,
    dispose: () => {
      geoms.forEach((g) => g.dispose());
      Object.values(mats).forEach((m) => m.dispose());
      extra.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
