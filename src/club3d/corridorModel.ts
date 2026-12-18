// The corridor (docs/design/corridor/README.md): corridor.glb from tools/blender/build_corridor.py, built in world
// coordinates (placed at the origin, unturned). Floor plan: docs/WIP-club-build.md §3.
//
// Its door leaves are the building's only doors (the rooms hide their own copies, building.ts): they swing open
// into their room as the coach walks up and shut behind him, and are solid in the collisions (roomCollision.ts).
import * as THREE from 'three';
import { GlbRoomModel } from './roomModel';
import { addWind } from './wind';
import { TrophyCabinet } from './trophyCabinet';
import type { GameState } from '../core/types';
import { paintHonours, paintNotice, paintPoster } from './corridorBoards';

interface Leaf {
  pivot: THREE.Object3D;
  /** The angle that opens it wide into its room (radians). */
  open: number;
  angle: number;
  leaf: THREE.Mesh;
  /** True when `open` swings the leaf toward +z. */
  intoPlusZ: boolean;
  /** Its handle on the corridor side and on the room side (the mirrored copy). */
  handles: { corridor: THREE.Object3D | null; room: THREE.Object3D | null };
}

export class CorridorModel extends GlbRoomModel {
  constructor(group: THREE.Group) {
    super(group, {
      url: 'models/corridor/corridor.glb',
      position: [0, 0, 0],
      rotationY: 0,
      lights: [
        {
          match: /^light_ceiling_\d+$/,
          kind: 'point',
          color: '#ffdcb0',
          distance: 6.5,
          intensity: { day: 9, night: 12 },
          glow: { day: 4, night: 7 },
        },
      ],
      ambient: {
        day: { color: '#e9e2d6', intensity: 0.7 },
        night: { color: '#c9a888', intensity: 0.45 },
      },
    });
  }

  /** Door leaves on hinges, by room. */
  private doors = new Map<string, Leaf[]>();
  private openDoors = new Set<string>();
  /** Per room: -1 while the door is swung the other way (pushed open from the room side, into the corridor). */
  private swingSign = new Map<string, 1 | -1>();

  /**
   * Group each door's pieces (door_<room>_<k>_*) onto a pivot at its hinge, so it can swing, and mirror its panels
   * and handle onto the room side. Door materials carry no clip planes (an open leaf swings into the room).
   */
  /** The trophy cabinet by the front doors (trophyCabinet.ts): what stands in it follows the save. */
  public readonly cabinet = new TrophyCabinet();

  public override applyState(gs: GameState) {
    this.cabinet.applyState(gs);
    this.state = gs;
    this.paintBoards();
  }

  private state: GameState | null = null;
  private boardsKey = '';
  private honoursPanel: THREE.Mesh | null = null;

  /** The poster, the noticeboard and the honours board, from the save (corridorBoards.ts); redrawn when they change. */
  private paintBoards() {
    const gs = this.state;
    if (!gs || !this.model || typeof document === 'undefined') return;
    const club = gs.clubs[gs.userClubId];
    if (!club) return;
    const key = [
      gs.matchday,
      gs.pendingMatch?.fixtureId ?? '',
      gs.table.map((r) => r.clubId + r.pts).join(''),
      gs.monthlyAwards?.length ?? 0,
      gs.awards ? 1 : 0,
      club.id,
    ].join('|');
    if (key === this.boardsKey) return;
    this.boardsKey = key;
    const lay = (name: string, tex: THREE.Texture | null) => {
      const mesh = this.byName.get(name) as THREE.Mesh | undefined;
      if (!mesh?.isMesh || !tex) return;
      const old = mesh.material as THREE.MeshStandardMaterial;
      if (old.userData?.board) old.map?.dispose();
      const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 });
      m.userData.board = true;
      mesh.material = m;
    };
    lay('screen_poster', paintPoster(gs, club, false));
    lay('screen_noticeboard', paintNotice(gs, club, false));
    // The honours board: a panel over the oak face, the modelled gilt lines hidden under it.
    // (The board and its gilt title are merged with the other oak and gold in the glb: the ten gilt lines,
    // live_honours_line_*, give its place. Build_corridor.py: the board 1.5 x 1.4 m centred 1.9 m up, the lines
    // centred 0.05 m left of it.)
    const lines = [...this.byName].filter(([n]) => n.startsWith('live_honours_line_')).map(([, o]) => o);
    if (lines.length > 0) {
      const tex = paintHonours(gs, club, true);
      if (!this.honoursPanel) {
        const box = new THREE.Box3();
        for (const o of lines) box.expandByObject(o);
        const centre = box.getCenter(new THREE.Vector3());
        // The face toward the corridor's middle (z = 0 runs down it), just proud of the gilt title strip.
        const front = centre.z > 0 ? box.min.z - 0.006 : box.max.z + 0.006;
        const panel = new THREE.Mesh(
          new THREE.PlaneGeometry(1.5, 1.4),
          new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.05 }),
        );
        panel.position.set(centre.x + 0.05, 1.9, front);
        panel.rotation.y = centre.z > 0 ? Math.PI : 0;
        panel.name = 'honours_panel';
        this.group.add(panel);
        this.honoursPanel = panel;
        for (const [name, o] of this.byName)
          if (name.startsWith('live_honours_line_')) o.visible = false;
      }
      const mat = this.honoursPanel.material as THREE.MeshStandardMaterial;
      mat.map?.dispose();
      mat.map = tex;
      mat.needsUpdate = true;
    }
  }

  protected override onLoaded() {
    this.group.add(this.cabinet.group);
    this.boardsKey = '';
    this.paintBoards();
    // The plants stir in the draught from the doors.
    this.model?.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m?.name === 'Leaf') addWind(m, 0.025, 1.4);
    });
    const parts = new Map<string, THREE.Mesh[]>();
    for (const [name, o] of this.byName) {
      const m = name.match(/^door_([a-z]+)_(\d)_/);
      if (m && (o as THREE.Mesh).isMesh) {
        const key = `${m[1]}_${m[2]}`;
        if (!parts.has(key)) parts.set(key, []);
        parts.get(key)!.push(o as THREE.Mesh);
      }
    }
    const noClip = new Map<THREE.Material, THREE.Material>();
    const own = (mesh: THREE.Mesh) => {
      const m = mesh.material as THREE.Material;
      if (!noClip.has(m)) {
        const c = m.clone();
        c.userData.noClip = true;
        noClip.set(m, c);
      }
      mesh.material = noClip.get(m)!;
    };
    for (const [key, objs] of parts) {
      const [room, k] = key.split('_') as [string, string];
      const leaf = objs.find((o) => o.name.endsWith('_leaf')) ?? objs[0]!;
      const box = new THREE.Box3().setFromObject(leaf);
      const double = parts.has(`${room}_1`);
      // Single doors hinge on the side away from the handle (-x); double doors on their outer edges.
      const hingeAtMinX = !double || k === '0';
      const hinge = new THREE.Vector3(hingeAtMinX ? box.min.x : box.max.x, 0, (box.min.z + box.max.z) / 2);
      const pivot = new THREE.Object3D();
      pivot.position.copy(hinge);
      this.group.add(pivot);
      pivot.updateMatrixWorld(true);
      objs.forEach((o) => {
        own(o);
        pivot.attach(o);
      });
      // The room side: the same panels and handle, mirrored through the leaf's middle (the pivot's z = 0).
      const handles: Leaf['handles'] = { corridor: null, room: null };
      for (const o of objs) {
        if (o === leaf) continue;
        const back = o.clone();
        back.name = `${o.name}_back`;
        back.position.z = -o.position.z;
        back.scale.z = -o.scale.z;
        pivot.add(back);
        if (o.name.endsWith('_handle')) {
          handles.corridor = o;
          handles.room = back;
        }
      }
      // Into the room: +z on the pitch side (z 1.5), -z on the car-park side (the press room, z -3.0).
      const intoPlusZ = hinge.z > -0.75;
      const sign = (hingeAtMinX ? -1 : 1) * (intoPlusZ ? 1 : -1);
      if (!this.doors.has(room)) this.doors.set(room, []);
      this.doors.get(room)!.push({ pivot, open: sign * THREE.MathUtils.degToRad(82), angle: 0, leaf, intoPlusZ, handles });
    }
  }

  public override update(dt: number, beat: Parameters<GlbRoomModel['update']>[1]) {
    super.update(dt, beat);
    for (const [room, leaves] of this.doors) {
      const target = this.openDoors.has(room) ? 1 : 0;
      const flip = this.swingSign.get(room) ?? 1;
      for (const d of leaves) {
        const goal = d.open * target * flip;
        d.angle += (goal - d.angle) * Math.min(1, dt * (target ? 4.0 : 2.4)); // swing open, ease shut
        if (!target && Math.abs(d.angle) < 0.002) d.angle = 0;
        d.pivot.rotation.y = d.angle;
      }
    }
  }

  /**
   * Open (or let shut) the door to a room; its brass lamp lights while it is open (§11.25.1). `towardPlusZ`: which
   * way he pushes it (away from him); left out, it opens into its room. It only changes direction once shut.
   */
  public setDoorOpen(room: string, open: boolean, towardPlusZ?: boolean) {
    if (open === this.openDoors.has(room)) return;
    const leaf = this.doors.get(room)?.[0];
    if (open && leaf && towardPlusZ !== undefined && this.doorOpenness(room) < 0.02) {
      this.swingSign.set(room, towardPlusZ === leaf.intoPlusZ ? 1 : -1);
    }
    if (open) this.openDoors.add(room);
    else this.openDoors.delete(room);
    const lamp = this.byName.get(`light_door_${room}`) as THREE.Mesh | undefined;
    const m = lamp?.material as THREE.MeshStandardMaterial | undefined;
    if (!lamp || !m) return;
    if (!lamp.userData.ownMat) {
      lamp.material = m.clone();
      lamp.userData.ownMat = true;
    }
    (lamp.material as THREE.MeshStandardMaterial).emissiveIntensity = open ? 14 : 2;
  }

  /**
   * The handle he takes hold of to open a room's door, on his side (`corridorSide`), the one nearest to x on a double
   * door. It moves with the leaf as it swings.
   */
  public doorHandle(room: string, corridorSide: boolean, x: number): THREE.Object3D | null {
    let best: THREE.Object3D | null = null;
    let bestD = Infinity;
    const p = new THREE.Vector3();
    for (const d of this.doors.get(room) ?? []) {
      const h = corridorSide ? d.handles.corridor : d.handles.room;
      if (!h) continue;
      const dist = Math.abs(h.getWorldPosition(p).x - x);
      if (dist < bestD) {
        bestD = dist;
        best = h;
      }
    }
    return best;
  }

  /** How far the door to a room stands open: 0 shut .. 1 wide (0 for a room without a door). */
  public doorOpenness(room: string): number {
    const d = this.doors.get(room)?.[0];
    return d ? Math.min(1, Math.abs(d.angle / d.open)) : 0;
  }

  /** The leaves of a room's door, for that room's collisions (every leaf without `room`). */
  public doorLeaves(room?: string): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const [r, leaves] of this.doors) if (!room || r === room) leaves.forEach((d) => out.push(d.leaf));
    return out;
  }
}
