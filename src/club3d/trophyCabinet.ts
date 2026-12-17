// The trophy cabinet in the corridor (pitch-side wall, by the front doors), built here rather than in corridor.glb so
// the glass, the light and what stands inside follow the save:
//   - the league cup (Meshy, models/props/leaguecup.glb) on the middle shelf once the title is won; until then that
//     shelf holds an empty felt plinth with a blank brass plate, waiting
//   - a Manager of the Month plaque (motm.glb) for each one the coach wins, left; a Player of the Month plaque
//     (potm.glb) for each one his players win, right (monthlyAwards.ts), on the top shelf
//   - the club's old cup and a plate (the honours it already had) on the bottom shelf
// Oak carcass and cornice, back lined in the club's colour, glass shelves and doors in thin oak frames, a warm strip
// light under the top. Faces the corridor (-z); world coordinates, like corridor.glb.
import * as THREE from 'three';
import type { GameState } from '../core/types';
import { loadModelAsset, cloneModelScene } from '../render3d/modelLoader';
import { clubColors } from './roomModel';

/** Where build_corridor.py's old cabinet stood: centre x, the wall behind it. */
const CX = -15.9;
const WALL_Z = 1.5;
const W = 1.3;
const D = 0.42;
const H = 2.05;
const PLINTH = 0.12;
const SIDE = 0.04;
/** Shelf tops: bottom deck, middle (the cup), top (plaques). */
const DECK = PLINTH + 0.03;
const SHELF_MID = 0.6;
const SHELF_TOP = 1.36;
const ZB = WALL_Z - 0.02; // back face
const ZF = ZB - D; // front face
const ZM = (ZB + ZF) / 2;

/** Champions: every league game played and top of the table. */
export function wonLeague(gs: GameState): boolean {
  const mine = gs.fixtures.filter((f) => f.homeId === gs.userClubId || f.awayId === gs.userClubId);
  return mine.length > 0 && mine.every((f) => f.result) && gs.table[0]?.clubId === gs.userClubId;
}

/** What stands in the cabinet: the cup, and how many plaques of each. */
export function cabinetContents(gs: GameState): { cup: boolean; motm: number; potm: number } {
  const awards = gs.monthlyAwards ?? [];
  return {
    cup: wonLeague(gs),
    motm: awards.filter((a) => a.motm === gs.userClubId).length,
    potm: awards.filter((a) => a.potmClub === gs.userClubId).length,
  };
}

export class TrophyCabinet {
  readonly group = new THREE.Group();
  private felt = new THREE.MeshStandardMaterial({ color: '#0B1F3A', roughness: 1 });
  private cup: THREE.Object3D | null = null;
  private waiting: THREE.Object3D;
  private motm: THREE.Object3D | null = null;
  private potm: THREE.Object3D | null = null;
  private plaques = new THREE.Group();
  private pending: GameState | null = null;
  private loaded = false;

  constructor() {
    this.group.name = 'TrophyCabinet';
    this.build();
    this.waiting = this.buildWaitingPlinth();
    this.group.add(this.plaques);
    void this.load();
  }

  private build() {
    const oak = new THREE.MeshStandardMaterial({ color: '#5a3a22', roughness: 0.55 });
    const oakDark = new THREE.MeshStandardMaterial({ color: '#3b2516', roughness: 0.6 });
    const brass = new THREE.MeshStandardMaterial({ color: '#b8913f', roughness: 0.35, metalness: 0.9 });
    const glass = new THREE.MeshStandardMaterial({
      color: '#dfeaf0',
      roughness: 0.05,
      metalness: 0.1,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });
    const box = (sx: number, sy: number, sz: number, m: THREE.Material, x: number, y: number, z: number, shadow = true) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m);
      mesh.position.set(x, y, z);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      return mesh;
    };
    // Plinth (set back a touch), sides, top with a cornice, back lined in felt.
    box(W - 0.04, PLINTH, D - 0.03, oakDark, CX, PLINTH / 2, ZM + 0.015);
    box(W, 0.03, D, oak, CX, PLINTH + 0.015, ZM);
    for (const s of [-1, 1]) box(SIDE, H - PLINTH, D, oak, CX + s * (W / 2 - SIDE / 2), PLINTH + (H - PLINTH) / 2, ZM);
    box(W, 0.05, D, oak, CX, H - 0.025, ZM);
    box(W + 0.06, 0.035, D + 0.04, oakDark, CX, H + 0.0175, ZM - 0.02);
    box(W + 0.1, 0.025, D + 0.06, oak, CX, H + 0.047, ZM - 0.03);
    box(W - 2 * SIDE, H - PLINTH - 0.05, 0.015, this.felt, CX, PLINTH + (H - PLINTH) / 2, ZB - 0.0075, false);
    // Glass shelves with a thin brass front lip.
    for (const y of [SHELF_MID, SHELF_TOP]) {
      box(W - 2 * SIDE, 0.012, D - 0.06, glass, CX, y - 0.006, ZM + 0.01, false);
      box(W - 2 * SIDE, 0.008, 0.008, brass, CX, y - 0.006, ZF + 0.04, false);
    }
    // The strip light under the top, and its glow on the felt.
    const strip = new THREE.MeshStandardMaterial({ color: '#000000', emissive: '#ffd9a0', emissiveIntensity: 2.2 });
    box(W - 2 * SIDE - 0.04, 0.012, 0.02, strip, CX, H - 0.06, ZF + 0.05, false);
    // Two glass doors in oak frames, brass knobs by the meeting stiles.
    const doorW = (W - 2 * SIDE) / 2;
    const doorH = H - PLINTH - 0.08;
    const doorY = PLINTH + 0.03 + doorH / 2;
    for (const s of [-1, 1]) {
      const x = CX + s * doorW / 2;
      const z = ZF - 0.012;
      box(doorW - 0.05, doorH - 0.05, 0.006, glass, x, doorY, z, false);
      box(0.028, doorH, 0.024, oak, x - doorW / 2 + 0.014, doorY, z);
      box(0.028, doorH, 0.024, oak, x + doorW / 2 - 0.014, doorY, z);
      box(doorW, 0.028, 0.024, oak, x, doorY + doorH / 2 - 0.014, z);
      box(doorW, 0.04, 0.024, oak, x, doorY - doorH / 2 + 0.02, z);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 8), brass);
      knob.position.set(CX + s * 0.045, doorY - 0.05, z - 0.022);
      this.group.add(knob);
    }
    // The old club cup on the bottom deck (the honours the club already had) and a round plate beside it.
    const gold = new THREE.MeshStandardMaterial({ color: '#c9a24a', roughness: 0.3, metalness: 0.95 });
    const pts = [
      [0, 0], [0.06, 0], [0.06, 0.02], [0.02, 0.04], [0.018, 0.12], [0.05, 0.16], [0.08, 0.26], [0.075, 0.27], [0.068, 0.27], [0.045, 0.165], [0, 0.155],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const old = new THREE.Mesh(new THREE.LatheGeometry(pts, 28), gold);
    old.position.set(CX - 0.3, DECK, ZM + 0.02);
    old.castShadow = true;
    this.group.add(old);
    for (const s of [-1, 1]) {
      const h = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.006, 6, 16, Math.PI * 1.1), gold);
      h.position.set(CX - 0.3 + s * 0.085, DECK + 0.21, ZM + 0.02);
      h.rotation.z = s > 0 ? -Math.PI / 2 : Math.PI / 2 + Math.PI * 0.1;
      this.group.add(h);
    }
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.012, 40), gold);
    plate.rotation.x = Math.PI / 2 - 0.22;
    plate.position.set(CX + 0.28, DECK + 0.15, ZB - 0.06);
    this.group.add(plate);
    const stand = box(0.06, 0.02, 0.08, oakDark, CX + 0.28, DECK + 0.01, ZB - 0.05);
    stand.castShadow = false;
  }

  /** The middle shelf before the title: a felt-topped oak plinth with a blank brass plate, keeping the spot. */
  private buildWaitingPlinth(): THREE.Object3D {
    const g = new THREE.Group();
    const oak = new THREE.MeshStandardMaterial({ color: '#3b2516', roughness: 0.6 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.08, 32), oak);
    base.position.y = 0.04;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.006, 32), this.felt);
    top.position.y = 0.083;
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.03, 0.003),
      new THREE.MeshStandardMaterial({ color: '#b8913f', roughness: 0.4, metalness: 0.9 }),
    );
    plate.position.set(0, 0.04, -0.118);
    plate.rotation.x = 0.08;
    g.add(base, top, plate);
    g.position.set(CX, SHELF_MID, ZM);
    this.group.add(g);
    return g;
  }

  private async load() {
    const [cup, motm, potm] = await Promise.all([
      loadModelAsset('models/props/leaguecup.glb'),
      loadModelAsset('models/props/motm.glb'),
      loadModelAsset('models/props/potm.glb'),
    ]);
    if (cup) {
      this.cup = cloneModelScene(cup);
      this.cup.position.set(CX, SHELF_MID, ZM);
      this.cup.rotation.y = Math.PI;
      this.cup.traverse((o) => (o.castShadow = true));
      this.cup.visible = false;
      this.group.add(this.cup);
    }
    this.motm = motm ? cloneModelScene(motm) : null;
    this.potm = potm ? cloneModelScene(potm) : null;
    this.loaded = true;
    if (this.pending) this.applyState(this.pending);
  }

  applyState(gs: GameState) {
    this.felt.color.set(clubColors().primary).multiplyScalar(0.7);
    if (!this.loaded) {
      this.pending = gs;
      return;
    }
    this.pending = null;
    const c = cabinetContents(gs);
    if (this.cup) this.cup.visible = c.cup;
    this.waiting.visible = !c.cup || !this.cup;
    this.plaques.clear();
    // Up to four of each, Manager of the Month from the left, Player of the Month from the right, a little apart.
    const put = (src: THREE.Object3D | null, n: number, side: -1 | 1) => {
      if (!src) return;
      for (let i = 0; i < Math.min(n, 4); i++) {
        const p = src.clone();
        p.position.set(CX + side * (0.5 - i * 0.13), SHELF_TOP, ZM + 0.04 - (i % 2) * 0.05);
        p.rotation.y = Math.PI - side * 0.12;
        this.plaques.add(p);
      }
    };
    put(this.motm, c.motm, -1);
    put(this.potm, c.potm, 1);
  }
}
