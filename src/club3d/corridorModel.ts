// The corridor (docs/design/corridor/README.md): corridor.glb from tools/blender/build_corridor.py, built in world
// coordinates (placed at the origin, unturned). Floor plan: docs/WIP-club-build.md §3.
import * as THREE from 'three';
import { GlbRoomModel } from './roomModel';
import { addWind } from './wind';

export class CorridorModel extends GlbRoomModel {
  private hoverLamp: string | null = null;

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

  /** Door leaves on hinges: room -> leaves (pivot at the hinge, the angle that opens it into its room). */
  private doors = new Map<string, { pivot: THREE.Object3D; open: number; angle: number }[]>();
  private openDoor: string | null = null;

  /** Group each door's pieces (door_<room>_<k>_*) onto a pivot at its hinge, so it can swing. */
  protected override onLoaded() {
    // The plants stir in the draught from the doors.
    this.model?.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m?.name === 'Leaf') addWind(m, 0.025, 1.4);
    });
    const parts = new Map<string, THREE.Object3D[]>();
    for (const [name, o] of this.byName) {
      const m = name.match(/^door_([a-z]+)_(\d)_/);
      if (m && (o as THREE.Mesh).isMesh) {
        const key = `${m[1]}_${m[2]}`;
        if (!parts.has(key)) parts.set(key, []);
        parts.get(key)!.push(o);
      }
    }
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
      objs.forEach((o) => pivot.attach(o));
      // Into the room: +z on the pitch side (z 1.5), -z on the car-park side (the press room, z -3.0).
      const intoPlusZ = hinge.z > -0.75;
      const sign = (hingeAtMinX ? -1 : 1) * (intoPlusZ ? 1 : -1);
      if (!this.doors.has(room)) this.doors.set(room, []);
      this.doors.get(room)!.push({ pivot, open: sign * THREE.MathUtils.degToRad(82), angle: 0 });
    }
  }

  public override update(dt: number, beat: Parameters<GlbRoomModel['update']>[1]) {
    super.update(dt, beat);
    for (const [room, leaves] of this.doors) {
      const target = room === this.openDoor ? 1 : 0;
      for (const d of leaves) {
        const goal = d.open * target;
        d.angle += (goal - d.angle) * Math.min(1, dt * (target ? 3.2 : 2.2)); // swing open, ease shut
        d.pivot.rotation.y = d.angle;
      }
    }
  }

  /** The brass lamp over a door lights up while the coach is at it (§11.25.1), and the door swings open. */
  public setHoverDoor(room: string | null) {
    this.openDoor = room;
    if (room === this.hoverLamp) return;
    const set = (r: string | null, on: boolean) => {
      const lamp = r ? (this.byName.get(`light_door_${r}`) as THREE.Mesh | undefined) : undefined;
      const m = lamp?.material as THREE.MeshStandardMaterial | undefined;
      if (!lamp || !m) return;
      if (!lamp.userData.ownMat) {
        lamp.material = m.clone();
        lamp.userData.ownMat = true;
      }
      (lamp.material as THREE.MeshStandardMaterial).emissiveIntensity = on ? 14 : 2;
    };
    set(this.hoverLamp, false);
    set(room, true);
    this.hoverLamp = room;
  }
}
