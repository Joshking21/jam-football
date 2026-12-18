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
  private doors: { pivot: THREE.Group; side: number }[] = [];
  private strip: THREE.MeshStandardMaterial | null = null;
  private oldCup: THREE.Object3D | null = null;
  private plate: THREE.Object3D | null = null;
  /** What can be picked out, in shelf order, with what it says. */
  private items: { obj: THREE.Object3D; title: string; detail: string }[] = [];
  private selected = -1;
  private open = 0;
  private wantOpen = false;
  private near = 0;
  private wantNear = false;
  private halo: THREE.Sprite;
  private t = 0;

  constructor() {
    this.group.name = 'TrophyCabinet';
    this.build();
    this.waiting = this.buildWaitingPlinth();
    this.group.add(this.plaques);
    // A soft glow behind the trophy picked out.
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,226,160,0.9)');
    grad.addColorStop(0.4, 'rgba(255,200,110,0.35)');
    grad.addColorStop(1, 'rgba(255,190,90,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    this.halo = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
    );
    this.halo.visible = false;
    this.group.add(this.halo);
    void this.load();
  }

  /** The coach is close: the cabinet's light comes up to draw him over. */
  setNear(near: boolean) {
    this.wantNear = near;
  }

  /** Doors open (he is looking in) or shut; shutting drops the pick. */
  setOpen(open: boolean) {
    this.wantOpen = open;
    if (!open) this.select(-1);
  }

  get itemCount(): number {
    return this.items.length;
  }

  /** Pick out item `i` (wraps; -1 none): its glow and a little lift. Returns its words. */
  select(i: number): { title: string; detail: string } | null {
    const prev = this.items[this.selected];
    if (prev) prev.obj.scale.setScalar(prev.obj.userData.baseScale ?? 1);
    if (i < 0 || !this.items.length) {
      this.selected = -1;
      this.halo.visible = false;
      return null;
    }
    this.selected = ((i % this.items.length) + this.items.length) % this.items.length;
    const it = this.items[this.selected]!;
    it.obj.userData.baseScale ??= it.obj.scale.x;
    it.obj.scale.setScalar(it.obj.userData.baseScale * 1.08);
    const box = new THREE.Box3().setFromObject(it.obj);
    const centre = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    this.group.worldToLocal(centre);
    this.halo.position.set(centre.x, centre.y, ZB - 0.03);
    this.halo.scale.setScalar(Math.max(0.28, Math.max(size.x, size.y) * 1.9));
    this.halo.visible = true;
    return { title: it.title, detail: it.detail };
  }

  get selectedIndex(): number {
    return this.selected;
  }

  update(dt: number) {
    this.t += dt;
    this.open += ((this.wantOpen ? 1 : 0) - this.open) * Math.min(1, dt * 3);
    this.near += ((this.wantNear || this.wantOpen ? 1 : 0) - this.near) * Math.min(1, dt * 4);
    const e = this.open * this.open * (3 - 2 * this.open);
    for (const d of this.doors) d.pivot.rotation.y = d.side * e * 1.75;
    if (this.strip) this.strip.emissiveIntensity = 2.2 + this.near * (3.2 + Math.sin(this.t * 3) * 0.6);
    if (this.halo.visible)
      (this.halo.material as THREE.SpriteMaterial).opacity = 0.75 + Math.sin(this.t * 2.4) * 0.2;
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
    this.strip = strip;
    box(W - 2 * SIDE - 0.04, 0.012, 0.02, strip, CX, H - 0.06, ZF + 0.05, false);
    // Two glass doors in oak frames, brass knobs by the meeting stiles.
    const doorW = (W - 2 * SIDE) / 2;
    const doorH = H - PLINTH - 0.08;
    const doorY = PLINTH + 0.03 + doorH / 2;
    // Each door hangs on its outer stile (a pivot there), so it can swing open toward the corridor.
    for (const s of [-1, 1]) {
      const z = ZF - 0.012;
      const hingeX = CX + s * (W / 2 - SIDE);
      const pivot = new THREE.Group();
      pivot.position.set(hingeX, 0, z);
      this.group.add(pivot);
      const x = CX + s * doorW / 2;
      const into = (m: THREE.Mesh) => {
        this.group.remove(m);
        m.position.x -= hingeX;
        m.position.z -= z;
        pivot.add(m);
        return m;
      };
      into(box(doorW - 0.05, doorH - 0.05, 0.006, glass, x, doorY, z, false));
      into(box(0.028, doorH, 0.024, oak, x - doorW / 2 + 0.014, doorY, z));
      into(box(0.028, doorH, 0.024, oak, x + doorW / 2 - 0.014, doorY, z));
      into(box(doorW, 0.028, 0.024, oak, x, doorY + doorH / 2 - 0.014, z));
      into(box(doorW, 0.04, 0.024, oak, x, doorY - doorH / 2 + 0.02, z));
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 8), brass);
      knob.position.set(CX + s * 0.045 - hingeX, doorY - 0.05, -0.022);
      pivot.add(knob);
      this.doors.push({ pivot, side: s });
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
    this.oldCup = old;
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
    this.plate = plate;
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

    // What each piece is, for when he picks it out.
    const club = gs.clubs[gs.userClubId];
    const awards = gs.monthlyAwards ?? [];
    const ord = ['', 'first', 'second', 'third', 'fourth'];
    const items: { obj: THREE.Object3D; title: string; detail: string }[] = [];
    const mine = awards.filter((a) => a.motm === gs.userClubId);
    const theirs = awards.filter((a) => a.potmClub === gs.userClubId);
    let k = 0;
    for (const p of this.plaques.children) {
      const isMotm = k < Math.min(c.motm, 4);
      const a = isMotm ? mine[k] : theirs[k - Math.min(c.motm, 4)];
      if (isMotm)
        items.push({ obj: p, title: 'Manager of the Month', detail: `The league's ${ord[a?.month ?? 0] ?? ''} award of the season, to you (matchday ${a?.matchday ?? '?'}).` });
      else {
        const pl = a ? gs.players[a.potm] : undefined;
        items.push({ obj: p, title: 'Player of the Month', detail: `${pl ? `${pl.firstName} ${pl.lastName}` : 'One of your players'}, the league's ${ord[a?.month ?? 0] ?? ''} award (matchday ${a?.matchday ?? '?'}).` });
      }
      k++;
    }
    if (c.cup && this.cup) items.push({ obj: this.cup, title: 'Meridian League Champions', detail: `${club?.name ?? 'The club'}: champions, won this season under you.` });
    else items.push({ obj: this.waiting, title: 'An empty plinth', detail: 'Kept for the league trophy. The brass plate is blank until somebody wins it.' });
    if (this.oldCup) items.push({ obj: this.oldCup, title: 'The old cup', detail: `${club?.name ?? 'The club'}'s honours from before your time. Founded ${club?.founded ?? ''}.` });
    if (this.plate) items.push({ obj: this.plate, title: 'Commemorative plate', detail: 'Presented to the club for its centenary season.' });
    this.items = items;
    if (this.selected >= items.length) this.select(-1);
  }
}
