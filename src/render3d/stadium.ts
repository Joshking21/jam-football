// Implements SPEC §14.2, §14.10, ART-DIRECTION §4.4: stadium, stands, floodlights, boards.
// v1.8 rebuild (REVIEW-M4 T6, T14): stepped raked stands with front and back walls, roofs with
// lit fascias, corner blocks that close the gaps, and seat colours painted with the crowd so a
// stand reads as full from the TV camera. Animated supporters sit on top (crowd.ts).
import * as THREE from 'three';
import { Club } from '../core/types';
import { QualityPreset } from './types';
import { createSafeCanvas } from './canvasHelper';
import { createStandDetail } from './standDetail';
import {
  STANDS,
  StandDef,
  treadY,
  standDepth,
  standTop,
  standToWorld,
  isAwayBlock,
  isAisle,
  hash01,
  SEAT_PITCH,
  readableColor,
  inVomitory,
} from './standLayout';

export interface StadiumBundle {
  group: THREE.Group;
  floodlightPositions: THREE.Vector3[];
  /** The away end's scoreboard (redrawn only when something changes). */
  setScore: (home: number, away: number, minute: number) => void;
  dispose: () => void;
}

const SPONSORS = [
  'Harbour Brew',
  'Calloway Docks',
  'Redcliff Motors',
  'Marsh Timber',
  'Old Quay Inn',
  'Northsea Rail',
  'Bayside Coaches',
  'Tidewater Tools',
];

/** Share of seats taken (painted crowd). The animated crowd sits on top of these. */
const OCCUPANCY = 0.86;

export interface StadiumOptions {
  /** Stands to leave out (the club walk keeps its own main stand, the building, on the near side). */
  omitStands?: StandDef['key'][];
  /** Leave out the near touchline boards (the club walk has its own, with a gap at the tunnel mouth). */
  omitNearBoards?: boolean;
  /**
   * A block cut out of a stand's low rows round the players' tunnel (the club walk: the tunnel's brick face stands
   * there). Local units: `halfWidth` either side of the stand's centre, up to `height`, filled with a concrete block
   * reaching forward to `front` (local z, negative = toward the pitch). `passage` is the tunnel itself running back
   * under the stand: the back wall is left open there (half its width, up to its height), or it walls the tunnel off.
   */
  notch?: {
    stand: StandDef['key'];
    halfWidth: number;
    height: number;
    front: number;
    passage?: { halfWidth: number; height: number };
  };
  /** Share of seats painted in crowd colours (a cheap crowd for Low quality, under few fans); 0 for none. */
  occupancy?: number;
  /** A crowd is in (seats and concrete in shade). Defaults to occupancy > 0.05; an empty ground is lit as it is. */
  crowd?: boolean;
  /**
   * Real seats (a pan and a back each, ~50k triangles a ground). Default: not on Low, which keeps the painted treads
   * (seat colours in 1.15 m blocks, the seat backs painted on the risers).
   */
  seats?: boolean;
  /**
   * Under floodlights: light bouncing up off the pitch and the roof's downlights reach the stands, which the
   * corner floodlights (aimed at the pitch, from above) never light on their own. 0 by day.
   */
  nightFill?: number;
}

export function createStadium(
  homeClub: Club,
  quality: QualityPreset = 'Medium',
  awayClub?: Club,
  opts: StadiumOptions = {},
): StadiumBundle {
  const occupancy = opts.occupancy ?? OCCUPANCY;
  const realSeats = opts.seats ?? quality !== 'Low';
  const fill = opts.nightFill ?? 0;
  const bounce = new THREE.Color(0xffe9cc); // warm: sodium-white lamps off green grass and a full house
  const group = new THREE.Group();
  group.name = 'Stadium';

  const home1 = new THREE.Color(homeClub.colors.primary);
  const home2 = new THREE.Color(homeClub.colors.secondary);
  const away1 = new THREE.Color(awayClub?.colors.primary ?? '#d9d9d9');
  // Under a crowd the seats are glimpsed in shadow; an empty ground shows them as they are: club-colour plastic,
  // sun-faded seat by seat, on paler concrete.
  const empty = opts.crowd === undefined ? occupancy <= 0.05 : !opts.crowd;
  const seatPlastic = readableColor(home1, 0.21);
  const seatColor = empty ? seatPlastic.clone().lerp(new THREE.Color(0xffffff), 0.08) : seatPlastic.clone().lerp(new THREE.Color(0x1a1d22), 0.2);
  const concrete = new THREE.Color(empty ? 0x6a6c70 : 0x4a4d54);
  const riserColor = new THREE.Color(empty ? 0x55575c : 0x2c2f35);
  const letterColor = home2.clone();
  const aisleColor = new THREE.Color(empty ? 0x8a8c90 : 0x5a5c62);
  const treadColor = new THREE.Color(empty ? 0x74767a : 0x3e4148);
  const nosingColor = new THREE.Color(0xc9a530);

  const standMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.0,
  });
  if (fill > 0) {
    // The seats glow by their own colour (a lit surface, not a lamp): bounce light is per vertex colour.
    standMat.onBeforeCompile = (shader) => {
      shader.uniforms.uStandFill = { value: bounce.clone().multiplyScalar(fill) };
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uStandFill;')
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n#ifdef USE_COLOR\ntotalEmissiveRadiance += vColor.rgb * uStandFill;\n#endif',
        );
    };
    standMat.customProgramCacheKey = () => 'standFill';
  }
  /** A surface's own colour times the bounce light, as emissive (MeshStandardMaterial's emissive is not
   *  multiplied by the colour, so it's done here). */
  const lit = (c: THREE.ColorRepresentation, k = 1) =>
    new THREE.Color(c).multiply(bounce).multiplyScalar(fill * k);
  const concreteMat = new THREE.MeshStandardMaterial({
    color: concrete,
    roughness: 0.92,
    emissive: lit(concrete, 0.9),
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x2a2d33,
    roughness: 0.7,
    metalness: 0.25,
    side: THREE.DoubleSide,
  });
  // The underside of a roof: pale sheeting, lit from below by the pitch and by its own downlights.
  const soffitColor = new THREE.Color(0x8a8c90);
  const soffitMat = new THREE.MeshStandardMaterial({
    color: soffitColor,
    roughness: 0.8,
    emissive: lit(soffitColor, 1.8),
  });
  // The rear wall under the roof catches the downlights: paler, and lit more than open concrete.
  const rearColor = concrete.clone().lerp(new THREE.Color(0x9a958c), 0.35);
  const rearMat = new THREE.MeshStandardMaterial({
    color: rearColor,
    roughness: 0.9,
    emissive: lit(rearColor, 1.6),
  });
  const downlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff4e2,
    emissive: new THREE.Color(0xfff1dc),
    emissiveIntensity: fill > 0 ? 3.0 : 0.0,
  });
  const fasciaMat = new THREE.MeshStandardMaterial({
    color: home1,
    roughness: 0.55,
    metalness: 0.1,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: home2, roughness: 0.5 });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x8a8f98,
    roughness: 0.45,
    metalness: 0.6,
  });
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfff0da,
    emissive: new THREE.Color(0xfff0da),
    emissiveIntensity: 5.0,
    roughness: 0.2,
  });
  const stripMat = new THREE.MeshStandardMaterial({
    color: 0xfff4e2,
    emissive: new THREE.Color(0xfff4e2),
    emissiveIntensity: 1.6,
  });
  const windowMat = new THREE.MeshStandardMaterial({
    color: 0x1a1d22,
    emissive: new THREE.Color(0xffd9a0),
    emissiveIntensity: 0.9,
  });

  // Crowd palette for painted seats: mostly home colours, dark coats, some away in their block.
  const crowdHome = [
    home1,
    home1,
    home2,
    new THREE.Color(0x23262c),
    new THREE.Color(0x3a3530),
    new THREE.Color(0x1c2230),
    new THREE.Color(0x5a4a40),
  ];
  const crowdAway = [
    away1,
    away1,
    away1.clone().lerp(new THREE.Color(0xffffff), 0.3),
    new THREE.Color(0x23262c),
  ];

  const tmp = new THREE.Vector3();
  const geoms: THREE.BufferGeometry[] = [];
  // Vomitories, rails, roof steelwork, exits, hospitality boxes, gantry, scoreboard, rooftops, lamp grids.
  const detail = createStandDetail(homeClub, awayClub, quality, concreteMat, lampMat, fill);
  const fasciaMats: THREE.MeshStandardMaterial[] = [];

  /**
   * The seats, one where each fan sits (SEAT_PITCH along the row, as crowd.ts places them): a pan and a back in
   * club-colour plastic, faded seat by seat, the club's name picked out in the second colour on the far stand. Their
   * own mesh, so the baked AO on the steps still fits. 4 triangles and 8 corners a seat.
   */
  const buildSeats = (
    s: StandDef,
    sIdx: number,
    letters: boolean[] | null,
    cells: number,
    cell: number,
    notch: StadiumOptions['notch'],
  ) => {
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const v = new THREE.Vector3();
    // Four corners (each used twice: indexed), wound to face up or toward the pitch like the treads.
    const quad = (pts: [number, number, number][], c: THREE.Color) => {
      const base = pos.length / 3;
      for (const [x, y, z] of pts) {
        standToWorld(s, x, y, z, v);
        pos.push(v.x, v.y, v.z);
        col.push(c.r, c.g, c.b);
      }
      idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    };
    const half = s.length / 2;
    const n = Math.floor(s.length / SEAT_PITCH);
    const w = 0.23; // half a seat's width
    const tmpC = new THREE.Color();
    for (let r = 0; r < s.rows; r++) {
      const y1 = treadY(s, r);
      const z0 = r * s.rowDepth;
      const pan = y1 + 0.07;
      const top = y1 + Math.min(0.44, s.rowRise - 0.03);
      const zf = z0 + 0.16;
      const zb = z0 + 0.58;
      for (let i = 0; i < n; i++) {
        const x = -half + (i + 0.5) * SEAT_PITCH;
        if (isAisle(s, x)) continue;
        if (notch && Math.abs(x) < notch.halfWidth && y1 < notch.height) continue;
        if (inVomitory(s, x, r, 0.3)) continue;
        const c = Math.min(cells - 1, Math.floor((x + half) / cell));
        // Seen from the pitch the stand's right is local -x: the lettering reads left to right from there.
        const lettered = letters?.[(s.rows - 1 - r) * cells + (cells - 1 - c)];
        if (occupancy > 0.05 && hash01(sIdx + 31, r, i) < occupancy) {
          const pal = isAwayBlock(s, x) ? crowdAway : crowdHome;
          tmpC.copy(pal[Math.floor(hash01(i, r, sIdx + 7) * pal.length)]!);
        } else {
          tmpC.copy(lettered ? letterColor : seatColor).multiplyScalar(0.86 + hash01(i + 3, r, sIdx + 11) * 0.22);
        }
        const a = x - w;
        const b = x + w;
        quad([[a, pan, zf], [b, pan, zf], [b, pan, zb], [a, pan, zb]], tmpC);
        const back = tmpC.clone().multiplyScalar(0.8);
        quad([[a, pan, zb], [b, pan, zb], [b, top, zb], [a, top, zb]], back);
      }
    }
    if (!pos.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    geoms.push(g);
    const mesh = new THREE.Mesh(g, standMat);
    mesh.name = `Seats_${s.key}`;
    mesh.userData.noAO = true;
    mesh.receiveShadow = quality !== 'Low';
    group.add(mesh);
  };

  const buildStand = (s: StandDef, sIdx: number) => {
    const positions: number[] = [];
    const colors: number[] = [];
    // Steps cut away by a vomitory are kept as zero-area triangles, so the vertex count (and the baked AO, which is
    // matched to it vertex for vertex) never changes.
    let collapse = false;
    const quad = (
      a: THREE.Vector3,
      b: THREE.Vector3,
      c: THREE.Vector3,
      d: THREE.Vector3,
      col: THREE.Color,
    ) => {
      // Wound so faces point up (treads) and toward the pitch (risers), i.e. toward the camera.
      for (const v of collapse ? [a, a, a, a, a, a] : [a, c, b, a, d, c]) {
        positions.push(v.x, v.y, v.z);
        colors.push(col.r, col.g, col.b);
      }
    };
    const P = (x: number, y: number, z: number) => standToWorld(s, x, y, z, new THREE.Vector3());
    const half = s.length / 2;
    const cell = 1.15;
    const cells = Math.floor(s.length / cell);
    const letters =
      s.key === 'far' ? seatLettering(seatWord(homeClub.shortName), cells, s.rows) : null;
    // Each row's seat colours (null = an aisle): the treads carry them, and so do the seat backs, which stand
    // against the next row's riser and are most of what you see of a stand from pitch level.
    const notch = opts.notch?.stand === s.key ? opts.notch : undefined;
    let prev: (THREE.Color | null | undefined)[] | null = null;
    for (let r = 0; r < s.rows; r++) {
      const y0 = s.frontWall + r * s.rowRise;
      const y1 = y0 + s.rowRise;
      const z0 = r * s.rowDepth;
      const z1 = z0 + s.rowDepth;
      const row: (THREE.Color | null | undefined)[] = [];
      for (let c = 0; c < cells; c++) {
        const xc = -half + (c + 0.5) * cell;
        if (notch && Math.abs(xc) < notch.halfWidth && y1 < notch.height) {
          row.push(undefined); // under the notch's block: nothing
          continue;
        }
        if (isAisle(s, xc)) {
          row.push(null);
          continue;
        }
        if (realSeats) {
          // Bare concrete tread: the seats on it are their own mesh (buildSeats).
          row.push(treadColor);
          continue;
        }
        const taken = hash01(sIdx, r, c) < occupancy;
        const away = isAwayBlock(s, xc);
        // Seen from the pitch the stand's right is local -x: the lettering reads left to right from there.
        const lettered = letters?.[(s.rows - 1 - r) * cells + (cells - 1 - c)];
        const pal = away ? crowdAway : crowdHome;
        row.push(
          taken
            ? pal[Math.floor(hash01(c, r, sIdx + 7) * pal.length)]!
            : (lettered ? letterColor : seatColor)
                .clone()
                .multiplyScalar(0.86 + hash01(c + 3, r, sIdx + 11) * 0.22),
        );
      }
      const back = y0 + 0.1; // the seat backs stand from just above the tread below
      for (let c = 0; c < cells; c++) {
        const xa = -half + c * cell;
        const xb = xa + cell;
        const col = row[c];
        if (col === undefined) continue;
        collapse = inVomitory(s, (xa + xb) / 2, r) !== null;
        const seatBelow = prev?.[c] ?? null;
        // Riser: concrete; above it the seat backs of the row in front (painted, when there are no real seats).
        if (seatBelow) {
          quad(P(xa, y0, z0), P(xb, y0, z0), P(xb, back, z0), P(xa, back, z0), riserColor);
          // The seat backs of the row in front, painted (a hair darker: in shade); concrete under real seats (the
          // quad stays, so the baked AO still fits vertex for vertex).
          const bc = realSeats ? riserColor : seatBelow.clone().multiplyScalar(0.82);
          quad(P(xa + 0.08, back, z0), P(xb - 0.08, back, z0), P(xb - 0.08, y1, z0), P(xa + 0.08, y1, z0), bc);
          quad(P(xa, back, z0 + 0.01), P(xb, back, z0 + 0.01), P(xb, y1, z0 + 0.01), P(xa, y1, z0 + 0.01), riserColor);
        } else {
          quad(P(xa, y0, z0), P(xb, y0, z0), P(xb, y1, z0), P(xa, y1, z0), riserColor);
        }
        if (!col) {
          // Concrete steps, a yellow nosing on each.
          quad(P(xa, y1, z0), P(xb, y1, z0), P(xb, y1, z1), P(xa, y1, z1), aisleColor);
          quad(
            P(xa, y1 + 0.005, z0),
            P(xb, y1 + 0.005, z0),
            P(xb, y1 + 0.005, z0 + 0.07),
            P(xa, y1 + 0.005, z0 + 0.07),
            nosingColor,
          );
        } else quad(P(xa, y1, z0), P(xb, y1, z0), P(xb, y1, z1), P(xa, y1, z1), col);
      }
      prev = row;
    }
    collapse = false;
    if (realSeats) buildSeats(s, sIdx, letters, cells, cell, notch);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    g.computeVertexNormals();
    geoms.push(g);
    const standGroup = new THREE.Group();
    standGroup.name = `stand_${s.key}`;
    group.add(standGroup);
    const mesh = new THREE.Mesh(g, standMat);
    mesh.receiveShadow = quality !== 'Low';
    standGroup.add(mesh);

    const depth = standDepth(s);
    const top = standTop(s);
    const place = (mesh: THREE.Mesh, x: number, y: number, z: number) => {
      standToWorld(s, x, y, z, mesh.position);
      mesh.rotation.y = s.yaw;
      standGroup.add(mesh);
    };

    // Front wall with a club-colour fascia and a thin trim line (either side of a notch, if there is one).
    const spans: [number, number][] = notch
      ? [
          [-half, -notch.halfWidth],
          [notch.halfWidth, half],
        ]
      : [[-half, half]];
    for (const [a, b] of spans) {
      const front = new THREE.BoxGeometry(b - a, s.frontWall, 0.3);
      const trim = new THREE.BoxGeometry(b - a, 0.12, 0.32);
      geoms.push(front, trim);
      place(new THREE.Mesh(front, fasciaMat), (a + b) / 2, s.frontWall / 2, -0.15);
      place(new THREE.Mesh(trim, trimMat), (a + b) / 2, s.frontWall - 0.1, -0.16);
    }
    if (notch) {
      // The block behind the tunnel's face, up to the first row that runs over it.
      let firstRow = 0;
      while (firstRow < s.rows && s.frontWall + (firstRow + 1) * s.rowRise < notch.height)
        firstRow++;
      const backZ = firstRow * s.rowDepth;
      const blockH = s.frontWall + firstRow * s.rowRise + 0.02;
      const blockD = backZ - notch.front;
      const blockZ = (backZ + notch.front) / 2;
      const addBlock = (w: number, h: number, x: number, y: number) => {
        const g = new THREE.BoxGeometry(w, h, blockD);
        geoms.push(g);
        const m = new THREE.Mesh(g, concreteMat);
        m.receiveShadow = quality !== 'Low';
        place(m, x, y, blockZ);
      };
      const pass = notch.passage;
      if (pass) {
        // The tunnel runs right through it: a block either side and one over the passage.
        const side = notch.halfWidth - pass.halfWidth;
        for (const sx of [-1, 1]) addBlock(side, blockH, sx * (pass.halfWidth + side / 2), blockH / 2);
        if (blockH > pass.height) addBlock(pass.halfWidth * 2, blockH - pass.height, 0, (blockH + pass.height) / 2);
      } else addBlock(notch.halfWidth * 2, blockH, 0, blockH / 2);
    }

    // Back wall up to the roof (or a parapet without one).
    const roofY = top + 5.5;
    const backH = s.roof ? roofY : top + 1.4;
    const backMat = s.roof ? rearMat : concreteMat;
    const pass = notch?.passage;
    if (pass) {
      // Open where the tunnel runs through it: a wall either side and a lintel over the opening.
      const half = (s.length + 0.6) / 2;
      const side = half - pass.halfWidth;
      for (const sx of [-1, 1]) {
        const g = new THREE.BoxGeometry(side, backH, 0.5);
        geoms.push(g);
        place(new THREE.Mesh(g, backMat), sx * (pass.halfWidth + side / 2), backH / 2, depth + 0.25);
      }
      const lintel = new THREE.BoxGeometry(pass.halfWidth * 2, backH - pass.height, 0.5);
      geoms.push(lintel);
      place(new THREE.Mesh(lintel, backMat), 0, (backH + pass.height) / 2, depth + 0.25);
    } else {
      const back = new THREE.BoxGeometry(s.length + 0.6, backH, 0.5);
      geoms.push(back);
      place(new THREE.Mesh(back, backMat), 0, backH / 2, depth + 0.25);
    }

    // Gable ends: close the rake's sides.
    [-1, 1].forEach((side) => {
      const shape = new THREE.Shape();
      shape.moveTo(0, 0);
      shape.lineTo(depth, 0);
      shape.lineTo(depth, backH);
      shape.lineTo(0, s.frontWall);
      shape.closePath();
      const gg = new THREE.ExtrudeGeometry(shape, { depth: 0.4, bevelEnabled: false });
      geoms.push(gg);
      const m = new THREE.Mesh(gg, concreteMat);
      // Shape lies in its XY plane: map shape x → stand z, shape y → height, extrude → stand x.
      standToWorld(s, side * (s.length / 2) + (side > 0 ? 0 : 0.4), 0, 0, m.position);
      m.rotation.set(0, s.yaw - Math.PI / 2, 0);
      standGroup.add(m);
    });

    if (s.roof) {
      // Cantilevered roof from the back wall over the rows, with a club-colour fascia and a light strip.
      const overhang = depth + 3;
      const roof = new THREE.BoxGeometry(s.length + 1, 0.35, overhang);
      geoms.push(roof);
      const roofMesh = new THREE.Mesh(roof, roofMat);
      place(roofMesh, 0, roofY, depth - overhang / 2);
      roofMesh.rotation.x = 0; // flat; the fascia gives it a face
      roofMesh.castShadow = false;
      const fascia = new THREE.BoxGeometry(s.length + 1, 1.3, 0.25);
      geoms.push(fascia);
      // The far stand's fascia carries the ground's name, facing the pitch (and the TV camera).
      let faceMat: THREE.Material = fasciaMat;
      // The ground's name on the main stand; the ends carry their own names (the home end after the nickname).
      const city = homeClub.city.trim().split(/\s+/).pop() ?? homeClub.shortName;
      const standName =
        s.key === 'far'
          ? (homeClub.stadium?.name ?? homeClub.name)
          : s.key === 'left'
            ? `${homeClub.nickname} End`
            : s.key === 'right'
              ? `${city} Road End`
              : null;
      if (standName) {
        const tex = fasciaTexture(standName, home1, home2, s.length + 1);
        if (tex) {
          const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0.1 });
          fasciaMats.push(m);
          faceMat = m;
        }
      }
      // Box faces: +x, -x, +y, -y, +z, -z. The pitch side is local -z.
      place(
        new THREE.Mesh(fascia, [fasciaMat, fasciaMat, fasciaMat, fasciaMat, fasciaMat, faceMat]),
        0,
        roofY - 0.3,
        depth - overhang,
      );
      // Soffit under the sheeting, and two rows of downlights over the seats.
      const soffit = new THREE.PlaneGeometry(s.length + 0.8, overhang - 0.4);
      soffit.rotateX(Math.PI / 2); // faces down
      geoms.push(soffit);
      const soffitMesh = new THREE.Mesh(soffit, soffitMat);
      soffitMesh.userData.noAO = true;
      place(soffitMesh, 0, roofY - 0.19, depth - overhang / 2 + 0.1);
      const lampGeo = new THREE.BoxGeometry(0.9, 0.08, 0.35);
      geoms.push(lampGeo);
      const perRow = Math.floor(s.length / 5);
      const lamps = new THREE.InstancedMesh(lampGeo, downlightMat, perRow * 2);
      const lm = new THREE.Matrix4();
      const lq = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.yaw);
      const one = new THREE.Vector3(1, 1, 1);
      for (let row = 0; row < 2; row++)
        for (let i = 0; i < perRow; i++) {
          const x = -s.length / 2 + (i + 0.5) * (s.length / perRow);
          standToWorld(s, x, roofY - 0.24, depth * (row === 0 ? 0.3 : 0.7), tmp);
          lamps.setMatrixAt(row * perRow + i, lm.compose(tmp, lq, one));
        }
      standGroup.add(lamps);
      const strip = new THREE.BoxGeometry(s.length - 2, 0.12, 0.12);
      geoms.push(strip);
      place(new THREE.Mesh(strip, stripMat), 0, roofY - 0.25, depth - overhang + 0.4);
      // Roof trusses along the back (separate meshes: the baked AO is matched mesh for mesh).
      const trussCount = Math.round(s.length / 14);
      const truss = new THREE.CylinderGeometry(0.18, 0.18, roofY, 8);
      geoms.push(truss);
      for (let i = 0; i <= trussCount; i++) {
        const x = -s.length / 2 + (i / trussCount) * s.length;
        place(new THREE.Mesh(truss, steelMat), x, roofY / 2, depth + 0.6);
      }
    }
  };

  STANDS.forEach((st, i) => {
    if (opts.omitStands?.includes(st.key)) return;
    buildStand(st, i);
    const top = standTop(st);
    detail.addStand(st, st.roof ? top + 5.5 : null, standDepth(st) + 3, opts.notch?.stand === st.key ? opts.notch : undefined);
  });

  // Corner blocks close the gaps between the stands (offices, lit windows).
  const cornersGroup = new THREE.Group();
  cornersGroup.name = 'stadium_corners';
  group.add(cornersGroup);
  const cornerH = 13.5;
  const corner = new THREE.BoxGeometry(17, cornerH, 20);
  const windows = new THREE.BoxGeometry(17.05, 1.1, 20.05);
  geoms.push(corner, windows);
  // Office floors on every face: windows, some lit (more at night), a plinth with doors, a club-colour band.
  const cornerMats = (() => {
    const faceX = cornerFaceMaterial(20, cornerH, 1, home1, fill);
    const faceZ = cornerFaceMaterial(17, cornerH, 2, home1, fill);
    return [faceX, faceX, concreteMat, concreteMat, faceZ, faceZ];
  })();
  [-1, 1].forEach((sx) =>
    [-1, 1].forEach((sz) => {
      detail.addCornerRoof(sx * 65.5, sz * 48, 17, 20, cornerH, new THREE.Vector2(sx * 58.2, sz * 38.8));
      const m = new THREE.Mesh(corner, cornerMats);
      m.position.set(sx * 65.5, cornerH / 2, sz * 48);
      m.receiveShadow = quality !== 'Low';
      cornersGroup.add(m);
      const w = new THREE.Mesh(windows, windowMat);
      w.position.set(sx * 65.5, cornerH - 3.5, sz * 48);
      cornersGroup.add(w);
    }),
  );

  // Floodlight pylons on the corner blocks (SPEC §14.2).
  const pylonsGroup = new THREE.Group();
  pylonsGroup.name = 'stadium_pylons';
  group.add(pylonsGroup);
  const floodlightPositions: THREE.Vector3[] = [
    new THREE.Vector3(-62, 42, -42),
    new THREE.Vector3(62, 42, -42),
    new THREE.Vector3(-62, 42, 42),
    new THREE.Vector3(62, 42, 42),
  ];
  const poleGeom = new THREE.CylinderGeometry(0.5, 1.0, 42, 8);
  const headGeom = new THREE.BoxGeometry(7, 4.2, 1.0);
  const faceGeom = new THREE.PlaneGeometry(6.4, 3.6);
  geoms.push(poleGeom, headGeom, faceGeom);
  // The head's face is the dark grille the lamps sit in (standDetail adds the lamps, lit).
  const grilleMat = new THREE.MeshStandardMaterial({ color: 0x1d2025, roughness: 0.6, metalness: 0.4 });
  const headMatrices: THREE.Matrix4[] = [];
  floodlightPositions.forEach((pos) => {
    const pole = new THREE.Mesh(poleGeom, steelMat);
    // The pole stops under the head (it used to run up through the lamps), set back behind it.
    pole.scale.y = 39.4 / 42;
    pole.position.set(pos.x * 1.012, 39.4 / 2, pos.z * 1.012);
    pole.castShadow = quality === 'High';
    pylonsGroup.add(pole);
    const head = new THREE.Mesh(headGeom, steelMat);
    head.position.copy(pos);
    head.lookAt(tmp.set(0, 0, 0));
    const face = new THREE.Mesh(faceGeom, grilleMat);
    face.position.set(0, 0, 0.51);
    head.add(face);
    pylonsGroup.add(head);
    head.updateMatrix();
    headMatrices.push(head.matrix.clone());
  });
  detail.addFloodlightHeads(headMatrices);

  // Perimeter advertising boards (1 m high, 4 m outside the lines).
  const adCanvas = createAdBoardCanvas();
  const adTexture = new THREE.CanvasTexture(adCanvas);
  adTexture.colorSpace = THREE.SRGBColorSpace;
  adTexture.wrapS = THREE.RepeatWrapping;
  adTexture.wrapT = THREE.ClampToEdgeWrapping;
  adTexture.anisotropy = quality === 'Low' ? 1 : 8;
  const adHousingMat = new THREE.MeshStandardMaterial({ color: 0x11151c, roughness: 0.75 });
  const adMats: THREE.MeshStandardMaterial[] = [adHousingMat];
  const adTextures: THREE.CanvasTexture[] = [adTexture];
  const SLOT_METRES = 5.4; // matches 512x96 canvas panel aspect (5.33:1) so letters are never stretched
  const createAdStrip = (len: number, pos: THREE.Vector3, rotY: number) => {
    const slots = Math.max(1, Math.round(len / SLOT_METRES));
    const tex = adTexture.clone();
    tex.anisotropy = adTexture.anisotropy;
    tex.needsUpdate = true;
    // Exact integer count of whole sponsor panels so no name is ever cut in half at a board edge.
    tex.repeat.set(slots / SPONSORS.length, 1);
    adTextures.push(tex);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.35, // LED boards glow a little
      roughness: 0.4,
    });
    adMats.push(mat);
    const geom = new THREE.BoxGeometry(len, 1.0, 0.15);
    geoms.push(geom);
    // Display LED texture on pitch-facing (+Z) and reverse (-Z) faces only; dark housing on cap/ends.
    const mesh = new THREE.Mesh(geom, [
      adHousingMat,
      adHousingMat,
      adHousingMat,
      adHousingMat,
      mat,
      mat,
    ]);
    mesh.position.copy(pos);
    mesh.position.y = 0.5;
    mesh.rotation.y = rotY;
    mesh.castShadow = false;
    group.add(mesh);
  };
  createAdStrip(113, new THREE.Vector3(0, 0, 38), Math.PI);
  if (!opts.omitNearBoards) {
    const gap = opts.notch?.stand === 'near' ? opts.notch.halfWidth : 0;
    if (gap > 0) {
      // Either side of the tunnel's block.
      const len = 56.5 - gap;
      createAdStrip(len, new THREE.Vector3(-(gap + len / 2), 0, -38), 0);
      createAdStrip(len, new THREE.Vector3(gap + len / 2, 0, -38), 0);
    } else createAdStrip(113, new THREE.Vector3(0, 0, -38), 0);
  }
  createAdStrip(76, new THREE.Vector3(56.5, 0, 0), -Math.PI / 2);
  createAdStrip(76, new THREE.Vector3(-56.5, 0, 0), Math.PI / 2);

  // Redraw boards once web fonts ("Barlow Condensed") finish loading so text never stays on fallback font.
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    void document.fonts.ready.then(() => {
      paintAdBoardCanvas(adCanvas);
      for (const t of adTextures) t.needsUpdate = true;
    });
  }

  // Surround: a dark apron between the boards and the stands so nothing floats.
  const apron = new THREE.PlaneGeometry(150, 110);
  apron.rotateX(-Math.PI / 2);
  geoms.push(apron);
  const apronMat = new THREE.MeshStandardMaterial({
    color: 0x24302a,
    roughness: 0.95,
    emissive: lit(0x24302a, 0.6),
  });
  const apronMesh = new THREE.Mesh(apron, apronMat);
  apronMesh.position.y = -0.02;
  apronMesh.receiveShadow = quality !== 'Low';
  group.add(apronMesh);

  detail.finish(group, geoms);

  return {
    group,
    floodlightPositions,
    setScore: detail.setScore,
    dispose: () => {
      detail.dispose();
      grilleMat.dispose();
      cornerMats.forEach((m) => {
        if (m === concreteMat) return;
        (m.userData.ownTextures as THREE.Texture[] | undefined)?.forEach((t) => t.dispose());
        m.dispose();
      });
      [
        standMat,
        concreteMat,
        roofMat,
        fasciaMat,
        trimMat,
        steelMat,
        lampMat,
        stripMat,
        windowMat,
        soffitMat,
        rearMat,
        downlightMat,
        apronMat,
      ].forEach((m) => m.dispose());
      [...adMats, ...fasciaMats].forEach((m) => {
        m.map?.dispose();
        m.dispose();
      });
      adTexture.dispose();
      geoms.forEach((g) => g.dispose());
    },
  };
}

/** The word a ground spells in its seats: the longest of the club's short name (Port Calloway -> CALLOWAY). */
function seatWord(shortName: string): string {
  return shortName
    .split(/\s+/)
    .reduce((a, b) => (b.length > a.length ? b : a), '')
    .toUpperCase();
}

/**
 * The club's name picked out in seats of the second colour (cells x rows, row 0 at the top, column 0 at the left as
 * seen from the pitch).
 */
function seatLettering(text: string, cells: number, rows: number): boolean[] | null {
  const out: boolean[] = new Array(cells * rows).fill(false);
  const letters = [...text].filter((ch) => BLOCK_FONT[ch]);
  if (!letters.length) return out;
  // Block letters (5 x 7 seats each, scaled to the stand), a seat's gap between them, centred.
  const h = Math.min(rows - 4, Math.round(rows * 0.62));
  const gap = Math.max(1, Math.round(h / 7));
  const w = Math.max(
    3,
    Math.min(
      Math.round((h * 5) / 7),
      Math.floor((cells * 0.86 - gap * (letters.length - 1)) / letters.length),
    ),
  );
  const total = letters.length * w + (letters.length - 1) * gap;
  const x0 = Math.floor((cells - total) / 2);
  const y0 = Math.floor((rows - h) / 2);
  letters.forEach((ch, li) => {
    const glyph = BLOCK_FONT[ch]!;
    const lx = x0 + li * (w + gap);
    for (let y = 0; y < h; y++) {
      const gy = Math.min(6, Math.floor((y / h) * 7));
      for (let x = 0; x < w; x++) {
        const gx = Math.min(4, Math.floor((x / w) * 5));
        if (glyph[gy]![gx] === '#') out[(y0 + y) * cells + lx + x] = true;
      }
    }
  });
  return out;
}

/** A 5 x 7 block alphabet for seat lettering. */
const BLOCK_FONT: Record<string, string[]> = {
  A: [' ### ', '#   #', '#   #', '#####', '#   #', '#   #', '#   #'],
  B: ['#### ', '#   #', '#   #', '#### ', '#   #', '#   #', '#### '],
  C: [' ####', '#    ', '#    ', '#    ', '#    ', '#    ', ' ####'],
  D: ['#### ', '#   #', '#   #', '#   #', '#   #', '#   #', '#### '],
  E: ['#####', '#    ', '#    ', '#### ', '#    ', '#    ', '#####'],
  F: ['#####', '#    ', '#    ', '#### ', '#    ', '#    ', '#    '],
  G: [' ####', '#    ', '#    ', '#  ##', '#   #', '#   #', ' ####'],
  H: ['#   #', '#   #', '#   #', '#####', '#   #', '#   #', '#   #'],
  I: ['#####', '  #  ', '  #  ', '  #  ', '  #  ', '  #  ', '#####'],
  J: ['  ###', '   # ', '   # ', '   # ', '   # ', '#  # ', ' ##  '],
  K: ['#   #', '#  # ', '# #  ', '##   ', '# #  ', '#  # ', '#   #'],
  L: ['#    ', '#    ', '#    ', '#    ', '#    ', '#    ', '#####'],
  M: ['#   #', '## ##', '# # #', '# # #', '#   #', '#   #', '#   #'],
  N: ['#   #', '##  #', '# # #', '#  ##', '#   #', '#   #', '#   #'],
  O: [' ### ', '#   #', '#   #', '#   #', '#   #', '#   #', ' ### '],
  P: ['#### ', '#   #', '#   #', '#### ', '#    ', '#    ', '#    '],
  Q: [' ### ', '#   #', '#   #', '#   #', '# # #', '#  # ', ' ## #'],
  R: ['#### ', '#   #', '#   #', '#### ', '# #  ', '#  # ', '#   #'],
  S: [' ####', '#    ', '#    ', ' ### ', '    #', '    #', '#### '],
  T: ['#####', '  #  ', '  #  ', '  #  ', '  #  ', '  #  ', '  #  '],
  U: ['#   #', '#   #', '#   #', '#   #', '#   #', '#   #', ' ### '],
  V: ['#   #', '#   #', '#   #', '#   #', '#   #', ' # # ', '  #  '],
  W: ['#   #', '#   #', '#   #', '# # #', '# # #', '## ##', '#   #'],
  X: ['#   #', '#   #', ' # # ', '  #  ', ' # # ', '#   #', '#   #'],
  Y: ['#   #', '#   #', ' # # ', '  #  ', '  #  ', '  #  ', '  #  '],
  Z: ['#####', '    #', '   # ', '  #  ', ' #   ', '#    ', '#####'],
};

/** The club's name across a roof fascia, on the club colour. */
function fasciaTexture(
  name: string,
  primary: THREE.Color,
  secondary: THREE.Color,
  length: number,
): THREE.Texture | null {
  const w = 2048;
  const hgt = Math.max(32, Math.round((w * 1.3) / length));
  const canvas = createSafeCanvas(w, hgt);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = `#${primary.getHexString()}`;
  ctx.fillRect(0, 0, w, hgt);
  ctx.fillStyle = `#${secondary.getHexString()}`;
  ctx.fillRect(0, hgt - Math.max(2, hgt * 0.08), w, Math.max(2, hgt * 0.08));
  ctx.font = `700 ${Math.round(hgt * 0.62)}px "Barlow Condensed", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name.toUpperCase().split('').join(String.fromCharCode(8202)), w / 2, hgt * 0.47);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const AD_PALETTES: [string, string, string][] = [
  ['#132238', '#f2b705', '#f8fafc'],
  ['#1f2d24', '#86efac', '#f8fafc'],
  ['#2e1a1f', '#fca5a5', '#f8fafc'],
  ['#1e293b', '#38bdf8', '#f8fafc'],
  ['#2a2117', '#fbbf24', '#f8fafc'],
  ['#1a2536', '#e2e8f0', '#f8fafc'],
  ['#231c32', '#c4b5fd', '#f8fafc'],
  ['#172a2a', '#5eead4', '#f8fafc'],
];

function paintAdBoardCanvas(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = '#0b111c';
  ctx.fillRect(0, 0, w, h);
  const blockWidth = w / SPONSORS.length;
  ctx.font = '700 50px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  SPONSORS.forEach((sponsor, i) => {
    const x = i * blockWidth;
    const [bg, accent, fg] = AD_PALETTES[i % AD_PALETTES.length]!;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 4, 4, blockWidth - 8, h - 8);
    ctx.clip();
    ctx.fillStyle = bg;
    ctx.fillRect(x + 4, 4, blockWidth - 8, h - 8);
    ctx.fillStyle = accent;
    ctx.fillRect(x + 4, h - 10, blockWidth - 8, 6);
    ctx.fillStyle = fg;
    ctx.fillText(sponsor.toUpperCase(), x + blockWidth / 2, h / 2 - 1, blockWidth - 56);
    ctx.restore();
  });
}

function createAdBoardCanvas(): HTMLCanvasElement {
  // 4096 x 96 -> 8 panels of 512 x 96 (5.33:1), matching the 5.4 m x 1.0 m 3D board panels cleanly.
  const canvas = createSafeCanvas(4096, 96);
  paintAdBoardCanvas(canvas);
  return canvas;
}

export { treadY };

/**
 * A corner building's face: office floors (3.2 m) of windows, some lit, over a darker plinth with double doors and a
 * band in the club's colour. Lit windows glow through the emissive map, more at night.
 */
function cornerFaceMaterial(wM: number, hM: number, seed: number, club: THREE.Color, fill: number): THREE.MeshStandardMaterial {
  const ppm = 24;
  const W = Math.round(wM * ppm);
  const H = Math.round(hM * ppm);
  const c = createSafeCanvas(W, H);
  const e = createSafeCanvas(W, H);
  const g = c.getContext('2d');
  const ge = e.getContext('2d');
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
  if (!g || !ge) return mat;
  ge.fillStyle = '#000';
  ge.fillRect(0, 0, W, H);
  g.fillStyle = '#8b857b';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 900; i++) {
    const v = 120 + Math.floor(hash01(i, seed, 91) * 40);
    g.fillStyle = `rgba(${v},${v - 3},${v - 9},0.22)`;
    g.fillRect(hash01(i, seed, 92) * W, hash01(i, seed, 93) * H, 3, 3);
  }
  const y = (m: number) => H - m * ppm; // metres up -> canvas y
  // Plinth: dark brick-red base with two pairs of doors and a canopy.
  g.fillStyle = '#4a3b34';
  g.fillRect(0, y(3.6), W, 3.6 * ppm);
  for (const dx of [0.3, 0.7]) {
    const x0 = W * dx - 1.1 * ppm;
    g.fillStyle = '#1c2026';
    g.fillRect(x0, y(2.4), 2.2 * ppm, 2.4 * ppm);
    g.fillStyle = '#9aa4ad';
    g.fillRect(x0 + 1.1 * ppm - 1, y(2.4), 2, 2.4 * ppm);
    ge.fillStyle = '#3a3226';
    ge.fillRect(x0, y(2.4), 2.2 * ppm, 2.4 * ppm);
    g.fillStyle = '#2a2d33';
    g.fillRect(x0 - 0.4 * ppm, y(2.75), 3.0 * ppm, 0.25 * ppm);
  }
  g.fillStyle = `#${club.getHexString()}`;
  g.fillRect(0, y(3.9), W, 0.3 * ppm);
  // Office floors.
  const bayW = 2.0;
  const bays = Math.floor(wM / bayW);
  const pad = (wM - bays * bayW) / 2;
  for (let f = 0, base = 4.2; base + 2.6 < hM - 0.6; f++, base += 3.2) {
    g.fillStyle = 'rgba(60,56,50,0.55)';
    g.fillRect(0, y(base) - 2, W, 3); // floor line
    for (let b = 0; b < bays; b++) {
      const x0 = (pad + b * bayW + 0.25) * ppm;
      const ww = (bayW - 0.5) * ppm;
      const y0 = y(base + 2.6);
      const hh = 1.75 * ppm;
      const lit = hash01(b, f, seed * 13 + 7) < 0.4;
      if (lit) {
        const warm = g.createLinearGradient(0, y0, 0, y0 + hh);
        warm.addColorStop(0, '#fff0c8');
        warm.addColorStop(1, '#d9b980');
        g.fillStyle = warm;
        ge.fillStyle = hash01(b, f, seed + 3) < 0.5 ? '#ffe2a8' : '#f4d090';
        ge.fillRect(x0, y0, ww, hh);
      } else {
        const glass = g.createLinearGradient(0, y0, 0, y0 + hh);
        glass.addColorStop(0, '#5d6b7a');
        glass.addColorStop(1, '#262d36');
        g.fillStyle = glass;
      }
      g.fillRect(x0, y0, ww, hh);
      // Frame and a mullion; a blind in some.
      g.fillStyle = '#2b2e33';
      g.fillRect(x0, y0, ww, 2);
      g.fillRect(x0, y0 + hh - 3, ww, 3);
      g.fillRect(x0 + ww / 2 - 1, y0, 2, hh);
      if (hash01(b, f, seed + 5) < 0.25) {
        g.fillStyle = 'rgba(220,214,200,0.85)';
        g.fillRect(x0, y0, ww, hh * 0.4);
        ge.fillStyle = '#000';
        ge.fillRect(x0, y0, ww, hh * 0.4);
      }
      // Sill.
      g.fillStyle = '#a49e94';
      g.fillRect(x0 - 2, y0 + hh, ww + 4, 3);
    }
  }
  // Coping.
  g.fillStyle = '#5a5650';
  g.fillRect(0, 0, W, 0.35 * ppm);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const em = new THREE.CanvasTexture(e);
  em.colorSpace = THREE.SRGBColorSpace;
  mat.map = map;
  mat.emissiveMap = em;
  mat.emissive = new THREE.Color(0xffffff);
  mat.emissiveIntensity = 0.12 + fill * 3.2;
  mat.userData.ownTextures = [map, em];
  return mat;
}
