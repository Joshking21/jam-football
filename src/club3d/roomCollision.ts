// Collisions in the club rooms (SPEC §14.12.7, docs/WIP-club-build.md §4): once a room's model has loaded, its
// geometry becomes Rapier trimesh colliders, and the coach is a capsule moved by Rapier's character controller, so
// he slides along walls, desks, lockers and closed doors instead of walking through them, steps over small edges and
// stays on the floor. Lights, screens, decals and small clutter (mugs, pens, papers) don't block.
// If Rapier can't load, ClubScene keeps its bounding-box clamp.
import * as THREE from 'three';
import type RAPIERNS from '@dimforge/rapier3d-compat';
import { loadRapier } from '../physics/matchPhysics';

type R = typeof RAPIERNS;

/** Coach capsule: 1.66 m tall, 0.28 m radius. */
const RADIUS = 0.28;
const HALF = 0.55;
const CENTRE_Y = HALF + RADIUS;

/** Meshes that never block: fittings, live screens, decals, the views outside, line markings. */
const PASS = /^(light_|screen_|window_view|grime|scuff|drip|outside_|tunnel_glow|pitch_|tp\d_|crest_|carpet|runner|rug|doormat)/;
/** Anything smaller than this in every direction is clutter the coach can brush past. */
const MIN_SIZE = 0.3;
/** Chairs the coach can nudge aside: light boxes that slide, turn about the vertical and settle (castors). */
const CHAIR = /^(meshy_chair_[a-z0-9]+|live_chair_owner|live_chair_\d+)$/;

interface Movable {
  obj: THREE.Object3D;
  body: RAPIERNS.RigidBody;
  /** The object's world transform relative to its body's, fixed at creation. */
  offset: THREE.Matrix4;
}

export class RoomCollision {
  private constructor(
    private R: R,
    private world: RAPIERNS.World,
    private body: RAPIERNS.RigidBody,
    private collider: RAPIERNS.Collider,
    private controller: RAPIERNS.KinematicCharacterController,
    private movables: Movable[],
  ) {}

  /** Build the colliders for a room's model (world matrices must be current). Resolves null without Rapier. */
  static async create(root: THREE.Object3D): Promise<RoomCollision | null> {
    const R = await loadRapier();
    if (!R) return null;
    root.updateMatrixWorld(true);
    const world = new R.World({ x: 0, y: -9.81, z: 0 });
    const box = new THREE.Box3();
    const size = new THREE.Vector3();
    const v = new THREE.Vector3();
    let count = 0;
    // Chairs become movable bodies (built below); their parts don't go into the static walls and floor.
    const chairs: THREE.Object3D[] = [];
    root.traverse((o) => {
      if (CHAIR.test(o.name)) chairs.push(o);
    });
    const inChair = (o: THREE.Object3D) => {
      for (let p: THREE.Object3D | null = o; p; p = p.parent) if (chairs.includes(p)) return true;
      return false;
    };
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !mesh.visible || PASS.test(mesh.name) || inChair(mesh)) return;
      const mat = mesh.material as THREE.Material | undefined;
      if (mat && (mat as THREE.MeshStandardMaterial).transparent && !/Glass/i.test(mat.name)) return;
      box.setFromObject(mesh).getSize(size);
      if (Math.max(size.x, size.y, size.z) < MIN_SIZE) return;
      const g = mesh.geometry as THREE.BufferGeometry;
      const pos = g.getAttribute('position');
      if (!pos) return;
      const verts = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        verts[i * 3] = v.x;
        verts[i * 3 + 1] = v.y;
        verts[i * 3 + 2] = v.z;
      }
      let idx: Uint32Array;
      if (g.index) idx = new Uint32Array(g.index.array);
      else idx = Uint32Array.from({ length: pos.count }, (_, i) => i);
      world.createCollider(R.ColliderDesc.trimesh(verts, idx));
      count++;
    });
    if (!count) {
      world.free();
      return null;
    }
    const movables: Movable[] = [];
    for (const c of chairs) {
      const b = new THREE.Box3().setFromObject(c);
      if (b.isEmpty()) continue;
      const centre = b.getCenter(new THREE.Vector3());
      const half = b.getSize(new THREE.Vector3()).multiplyScalar(0.5);
      const cb = world.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setTranslation(centre.x, centre.y + 0.01, centre.z)
          .setLinearDamping(5)
          .setAngularDamping(6)
          .enabledRotations(false, true, false),
      );
      world.createCollider(
        R.ColliderDesc.cuboid(Math.max(0.12, half.x * 0.9), Math.max(0.2, half.y), Math.max(0.12, half.z * 0.9))
          .setDensity(35)
          .setFriction(0.25),
        cb,
      );
      const bodyM = new THREE.Matrix4().makeTranslation(centre.x, centre.y + 0.01, centre.z);
      movables.push({ obj: c, body: cb, offset: bodyM.invert().multiply(c.matrixWorld.clone()) });
    }
    const body = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, CENTRE_Y, 0));
    const collider = world.createCollider(R.ColliderDesc.capsule(HALF, RADIUS), body);
    const controller = world.createCharacterController(0.02);
    controller.setApplyImpulsesToDynamicBodies(true); // he pushes chairs out of his way
    controller.enableSnapToGround(0.35);
    controller.setMaxSlopeClimbAngle((40 * Math.PI) / 180);
    controller.enableAutostep(0.22, 0.15, false);
    controller.setSlideEnabled(true);
    world.step(); // build the query structures once; the controller only queries
    return new RoomCollision(R, world, body, collider, controller, movables);
  }

  /**
   * Move the coach's feet from `feet` by `delta` (metres), sliding along anything in the way and settling on the
   * floor. Returns the new feet position.
   */
  move(feet: THREE.Vector3, delta: THREE.Vector3): THREE.Vector3 {
    this.body.setTranslation({ x: feet.x, y: feet.y + CENTRE_Y, z: feet.z }, true);
    this.world.propagateModifiedBodyPositionsToColliders();
    // A little downward pull keeps him on the floor (and down gentle slopes).
    this.controller.computeColliderMovement(this.collider, { x: delta.x, y: delta.y - 0.05, z: delta.z });
    const m = this.controller.computedMovement();
    return new THREE.Vector3(feet.x + m.x, Math.max(feet.y + m.y, -2), feet.z + m.z);
  }

  /** Let the pushed chairs slide and settle, and show them where they are (call once a frame). */
  step(dt: number) {
    if (!this.movables.length) return;
    this.world.timestep = Math.min(dt, 1 / 30);
    this.world.step();
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const parentInv = new THREE.Matrix4();
    for (const mv of this.movables) {
      if (mv.body.isSleeping()) continue;
      const t = mv.body.translation();
      const r = mv.body.rotation();
      q.set(r.x, r.y, r.z, r.w);
      m.compose(new THREE.Vector3(t.x, t.y, t.z), q, new THREE.Vector3(1, 1, 1)).multiply(mv.offset);
      const parent = mv.obj.parent;
      if (parent) m.premultiply(parentInv.copy(parent.matrixWorld).invert());
      m.decompose(mv.obj.position, mv.obj.quaternion, mv.obj.scale);
    }
  }

  /** Is this spot clear for the coach to stand (used to place him inside a doorway)? */
  isClear(feet: THREE.Vector3): boolean {
    let hit = false;
    const shape = new this.R.Capsule(HALF, RADIUS - 0.02);
    this.world.intersectionsWithShape(
      { x: feet.x, y: feet.y + CENTRE_Y + 0.05, z: feet.z },
      { x: 0, y: 0, z: 0, w: 1 },
      shape,
      () => {
        hit = true;
        return false;
      },
      undefined,
      undefined,
      this.collider,
    );
    return !hit;
  }

  dispose() {
    this.world.free();
  }
}
