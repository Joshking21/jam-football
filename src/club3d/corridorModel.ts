// The corridor (docs/design/corridor/README.md): corridor.glb from tools/blender/build_corridor.py, built in world
// coordinates (placed at the origin, unturned). Floor plan: docs/WIP-club-build.md §3.
//
// Its door leaves are the building's only doors (the rooms hide their own copies, building.ts): they swing open
// into their room as the coach walks up and shut behind him, and are solid in the collisions (roomCollision.ts).
import * as THREE from 'three';
import { GlbRoomModel } from './roomModel';
import { addWind } from './wind';

interface Leaf {
  pivot: THREE.Object3D;
  /** The angle that opens it wide into its room (radians). */
  open: number;
  angle: number;
  leaf: THREE.Mesh;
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

  /**
   * Group each door's pieces (door_<room>_<k>_*) onto a pivot at its hinge, so it can swing, and mirror its panels
   * and handle onto the room side. Door materials carry no clip planes (an open leaf swings into the room).
   */
  protected override onLoaded() {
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
      for (const o of objs) {
        if (o === leaf) continue;
        const back = o.clone();
        back.name = `${o.name}_back`;
        back.position.z = -o.position.z;
        back.scale.z = -o.scale.z;
        pivot.add(back);
      }
      // Into the room: +z on the pitch side (z 1.5), -z on the car-park side (the press room, z -3.0).
      const intoPlusZ = hinge.z > -0.75;
      const sign = (hingeAtMinX ? -1 : 1) * (intoPlusZ ? 1 : -1);
      if (!this.doors.has(room)) this.doors.set(room, []);
      this.doors.get(room)!.push({ pivot, open: sign * THREE.MathUtils.degToRad(82), angle: 0, leaf });
    }
  }

  public override update(dt: number, beat: Parameters<GlbRoomModel['update']>[1]) {
    super.update(dt, beat);
    for (const [room, leaves] of this.doors) {
      const target = this.openDoors.has(room) ? 1 : 0;
      for (const d of leaves) {
        const goal = d.open * target;
        d.angle += (goal - d.angle) * Math.min(1, dt * (target ? 4.0 : 2.4)); // swing open, ease shut
        if (!target && Math.abs(d.angle) < 0.002) d.angle = 0;
        d.pivot.rotation.y = d.angle;
      }
    }
  }

  /** Open (or let shut) the door to a room; its brass lamp lights while it is open (§11.25.1). */
  public setDoorOpen(room: string, open: boolean) {
    if (open === this.openDoors.has(room)) return;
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
