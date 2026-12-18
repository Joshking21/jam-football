// Collisions in the club rooms (SPEC §14.12.7, docs/WIP-club-build.md §4): once a room's model has loaded, its
// geometry becomes Rapier trimesh colliders, and the coach is a capsule moved by Rapier's character controller, so
// he slides along walls, desks, lockers and closed doors instead of walking through them, steps over small edges and
// stays on the floor. Lights, screens, decals and small clutter (mugs, pens, papers) don't block.
// If Rapier can't load, ClubScene keeps its bounding-box clamp.
import * as THREE from 'three';
import type RAPIERNS from '@dimforge/rapier3d-compat';
import { loadRapier } from '../physics/matchPhysics';
import { perfNow, perfRecordSpan } from '../dev/perfMark';

type R = typeof RAPIERNS;

/** Coach capsule: 1.66 m tall, 0.28 m radius. */
const RADIUS = 0.28;
const HALF = 0.55;
const CENTRE_Y = HALF + RADIUS;

/** Meshes that never block: fittings, live screens, decals, dynamic outdoor gates/doors/lines, clutter. */
const PASS =
  /^(light_|lineup_|screen_|window_view|grime|scuff|drip|outside_|tunnel_glow|pitch_|tp\d_|crest_|carpet|runner|rug|doormat|door_[a-z]+_\d_|door_front_|door_staff_gate|door_back_staff|sg_|bs_|live_boom_|boom_seg_|boom_tip_|live_statue_|live_banner_|live_kiosk_|live_autograph_|pen_|live_turnstile_shutters|shutter_|live_manager_car|live_staff_car_|live_team_bus|live_matchday_back_crowd|live_gate_steward|live_training_groundsman|live_tunnel_steward|live_press_photog|live_squad_showcase|live_tally_|live_flag_|live_plate_|live_number_|live_shirt_|tactics_pawn_|contact_shadow|crane_beacon|bollard_cap|bus_bay_|mgr_bay_|road_dash|dash_|zebra|ts_queue_|p_bay_|s_bay_|back_doormat)/;
/** Anything smaller than this in every direction is clutter the coach can brush past. */
const MIN_SIZE = 0.3;
/** Chairs the coach can nudge aside: light boxes that slide, turn about the vertical and settle (castors). */
const CHAIR = /^(meshy_chair_[a-z0-9]+|live_chair_owner)$/;
/** An office chair on castors weighs about this (kg); he is a grown man. Rapier's character pushes with his mass. */
const CHAIR_MASS = 12;
const COACH_MASS = 82;
/** Walking into a chair sends it ahead of him a little faster than he walks (so it clears his path), and turns it
 * about the vertical by where on it he hits (rad/s per m/s of shove per m off-centre). */
const SHOVE_LEAD = 1.15;
const SHOVE_TURN = 2.2;

/** Another person's capsule radius (m): with the coach's RADIUS, the closest he comes to them. */
const PERSON_RADIUS = 0.38;

/** A door leaf on its hinge: a thin kinematic box that follows the leaf as it swings (corridorModel.ts). */
interface DoorLeaf {
  mesh: THREE.Mesh;
  body: RAPIERNS.RigidBody;
  /** The leaf's box centre in its own (mesh) space. */
  centre: THREE.Vector3;
}

interface Movable {
  obj: THREE.Object3D;
  body: RAPIERNS.RigidBody;
  /** The object's world transform relative to its body's, fixed at creation. */
  offset: THREE.Matrix4;
  /** Where the body started: the chair's own place (at its desk, table, top table). */
  home: { t: THREE.Vector3; q: THREE.Quaternion };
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

  private doors: DoorLeaf[] = [];
  private doorMeshes = new Set<THREE.Object3D>();
  /** Other people in the room (staff, players): kinematic capsules he walks round, never through. */
  private people: RAPIERNS.RigidBody[] = [];
  private peopleHandles = new Set<number>();

  /**
   * Where the other people in the room stand this frame (feet, world). Each is a capsule of PERSON_RADIUS, so he
   * keeps PERSON_RADIUS + his own radius (about 0.66 m) from their centre (playtest 18 Dec, ref 14). The camera ray
   * ignores them.
   */
  setPeople(feet: readonly { x: number; z: number; y?: number }[]) {
    while (this.people.length < feet.length) {
      const b = this.world.createRigidBody(
        this.R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -50, 0),
      );
      this.world.createCollider(this.R.ColliderDesc.capsule(HALF, PERSON_RADIUS), b);
      this.people.push(b);
      this.peopleHandles.add(b.handle);
    }
    this.people.forEach((b, i) => {
      const f = feet[i];
      b.setTranslation(
        f ? { x: f.x, y: (f.y ?? 0) + CENTRE_Y, z: f.z } : { x: 0, y: -50, z: 0 },
        true,
      );
    });
  }

  /** Make a door leaf solid here: it blocks while shut and swings out of the way as it opens. */
  addDoorLeaf(mesh: THREE.Mesh) {
    if (this.doorMeshes.has(mesh)) return;
    this.doorMeshes.add(mesh);
    const g = mesh.geometry as THREE.BufferGeometry;
    if (!g.boundingBox) g.computeBoundingBox();
    const bb = g.boundingBox!;
    const centre = bb.getCenter(new THREE.Vector3());
    const half = bb.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    const body = this.world.createRigidBody(this.R.RigidBodyDesc.kinematicPositionBased());
    this.world.createCollider(
      this.R.ColliderDesc.cuboid(
        Math.max(half.x, 0.02),
        Math.max(half.y, 0.02),
        Math.max(half.z, 0.02),
      ),
      body,
    );
    this.doors.push({ mesh, body, centre });
    this.syncDoors(true);
  }

  private syncDoors(teleport = false) {
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    for (const d of this.doors) {
      d.mesh.updateWorldMatrix(true, false);
      d.mesh.matrixWorld.decompose(p, q, s);
      p.copy(d.centre).applyMatrix4(d.mesh.matrixWorld);
      if (teleport) {
        d.body.setTranslation({ x: p.x, y: p.y, z: p.z }, true);
        d.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
      } else {
        d.body.setNextKinematicTranslation({ x: p.x, y: p.y, z: p.z });
        d.body.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
      }
    }
  }

  /**
   * How far a ray from `from` along the unit `dir` gets before it meets a wall, door or piece of furniture (up to
   * `max`). The camera uses it to stay on the coach's side of walls.
   */
  castRay(from: THREE.Vector3, dir: THREE.Vector3, max: number): number {
    const ray = new this.R.Ray(
      { x: from.x, y: from.y, z: from.z },
      { x: dir.x, y: dir.y, z: dir.z },
    );
    const hit = this.world.castRay(
      ray,
      max,
      true,
      this.R.QueryFilterFlags.EXCLUDE_DYNAMIC,
      undefined,
      this.collider,
      undefined,
      this.people.length
        ? (c: { parent(): { handle: number } | null }) =>
            !this.peopleHandles.has(c.parent()?.handle ?? -1)
        : undefined,
    );
    return hit ? hit.timeOfImpact : max;
  }

  /** Build the colliders for a room's model (world matrices must be current). Resolves null without Rapier. */
  static async create(root: THREE.Object3D): Promise<RoomCollision | null> {
    const t0 = import.meta.env.DEV ? perfNow() : 0;
    const R = await loadRapier();
    if (!R) return null;
    const tWasm = import.meta.env.DEV ? perfNow() : 0;
    if (import.meta.env.DEV && tWasm - t0 > 1) {
      perfRecordSpan('rapier-wasm', root.name || 'room', t0);
    }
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
      if (mat && (mat as THREE.MeshStandardMaterial).transparent && !/Glass/i.test(mat.name))
        return;
      box.setFromObject(mesh).getSize(size);
      if (Math.max(size.x, size.y, size.z) < MIN_SIZE) return;
      // Flat zero-thickness horizontal floor planes (e.g. TunnelModel's pitch PlaneGeometry):
      // Rapier's character controller can slip through a 0-thickness trimesh when feet start at exact surface y
      // (within the 0.02 m skin offset). Represent flat floor planes as a solid 10 cm slab whose top face sits at y.
      if (size.y < 0.005 && size.x >= MIN_SIZE && size.z >= MIN_SIZE) {
        const c = box.getCenter(new THREE.Vector3());
        world.createCollider(
          R.ColliderDesc.cuboid(size.x * 0.5, 0.05, size.z * 0.5).setTranslation(
            c.x,
            c.y - 0.05,
            c.z,
          ),
        );
        count++;
        return;
      }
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
        R.ColliderDesc.cuboid(
          Math.max(0.12, half.x * 0.9),
          Math.max(0.2, half.y),
          Math.max(0.12, half.z * 0.9),
        )
          .setMass(CHAIR_MASS)
          .setFriction(0.25),
        cb,
      );
      const bodyM = new THREE.Matrix4().makeTranslation(centre.x, centre.y + 0.01, centre.z);
      movables.push({
        obj: c,
        body: cb,
        offset: bodyM.invert().multiply(c.matrixWorld.clone()),
        home: {
          t: new THREE.Vector3(centre.x, centre.y + 0.01, centre.z),
          q: new THREE.Quaternion(),
        },
      });
    }
    const body = world.createRigidBody(
      R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, CENTRE_Y, 0),
    );
    const collider = world.createCollider(R.ColliderDesc.capsule(HALF, RADIUS), body);
    const controller = world.createCharacterController(0.02);
    controller.setApplyImpulsesToDynamicBodies(true); // he pushes chairs out of his way
    controller.setCharacterMass(COACH_MASS);
    controller.enableSnapToGround(0.35);
    controller.setMaxSlopeClimbAngle((40 * Math.PI) / 180);
    controller.enableAutostep(0.22, 0.15, false);
    controller.setSlideEnabled(true);
    world.step(); // build the query structures once; the controller only queries
    if (import.meta.env.DEV) {
      perfRecordSpan('rapier-collision', root.name || 'room', tWasm);
    }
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
    this.controller.computeColliderMovement(this.collider, {
      x: delta.x,
      y: delta.y - Math.min(0.05, Math.hypot(delta.x, delta.z) * 0.25),
      z: delta.z,
    });
    const m = this.controller.computedMovement();
    this.shoveChairs(feet, delta);
    return new THREE.Vector3(feet.x + m.x, Math.max(feet.y + m.y, -2), feet.z + m.z);
  }

  /**
   * A chair he walks into rolls ahead of him and swings aside, instead of stopping him dead: Rapier's own character
   * impulses are tiny against a body the controller has already slid him around. The chair takes his walking
   * direction at a little more than his pace, turned by how far off its centre he caught it.
   */
  private shoveChairs(feet: THREE.Vector3, delta: THREE.Vector3) {
    const n = this.controller.numComputedCollisions();
    if (!n || !this.movables.length) return;
    const dt = this.world.timestep || 1 / 60;
    const speed = Math.hypot(delta.x, delta.z) / dt;
    if (speed < 0.05) return;
    const dir = new THREE.Vector3(delta.x, 0, delta.z).normalize();
    for (let i = 0; i < n; i++) {
      const handle = this.controller.computedCollision(i)?.collider?.parent()?.handle;
      const mv = handle === undefined ? null : this.movables.find((x) => x.body.handle === handle);
      if (!mv) continue;
      const t = mv.body.translation();
      // Only what is in front of him (not a chair he is backing away from).
      const to = new THREE.Vector3(t.x - feet.x, 0, t.z - feet.z);
      if (to.dot(dir) <= 0) continue;
      const v = dir.clone().multiplyScalar(speed * SHOVE_LEAD);
      mv.body.setLinvel({ x: v.x, y: 0, z: v.z }, true);
      // Off-centre hits turn it: the side offset of the chair from his line of travel.
      const side = to.x * dir.z - to.z * dir.x;
      mv.body.setAngvel(
        { x: 0, y: THREE.MathUtils.clamp(side, -0.5, 0.5) * speed * SHOVE_TURN, z: 0 },
        true,
      );
    }
  }

  /**
   * Bring the chair that belongs at `seat` (its starting place within 0.9 m) back toward that place by `k` (0..1 of
   * the way, call each frame): he has pushed it about walking round; as he sits he pulls it in. True if there is one.
   */
  tuckChair(seat: THREE.Vector3, k: number, offset = new THREE.Vector3()): boolean {
    let best: Movable | null = null;
    let bestD = 0.9;
    for (const mv of this.movables) {
      const d = Math.hypot(mv.home.t.x - seat.x, mv.home.t.z - seat.z);
      if (d < bestD) {
        bestD = d;
        best = mv;
      }
    }
    if (!best) return false;
    const t = best.body.translation();
    const r = best.body.rotation();
    const p = new THREE.Vector3(t.x, t.y, t.z).lerp(best.home.t.clone().add(offset), k);
    const q = new THREE.Quaternion(r.x, r.y, r.z, r.w).slerp(best.home.q, k);
    best.body.setTranslation({ x: p.x, y: p.y, z: p.z }, true);
    best.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    best.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    best.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    return true;
  }

  /** Take his walking body out of the room while he sits (so it can't keep shoving the chair he is in). */
  parkCoach() {
    this.body.setTranslation({ x: 0, y: -50, z: 0 }, true);
  }

  /** Let the pushed chairs slide and settle, and show them where they are (call once a frame). */
  step(dt: number) {
    if (!this.movables.length && !this.doors.length) return;
    this.syncDoors();
    this.world.timestep = Math.max(1 / 240, Math.min(dt, 1 / 30));
    this.world.step();
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const parentInv = new THREE.Matrix4();
    for (const mv of this.movables) {
      if (mv.body.isSleeping()) continue;
      const t = mv.body.translation();
      const r = mv.body.rotation();
      q.set(r.x, r.y, r.z, r.w);
      m.compose(new THREE.Vector3(t.x, t.y, t.z), q, new THREE.Vector3(1, 1, 1)).multiply(
        mv.offset,
      );
      const parent = mv.obj.parent;
      if (parent) m.premultiply(parentInv.copy(parent.matrixWorld).invert());
      m.decompose(mv.obj.position, mv.obj.quaternion, mv.obj.scale);
    }
  }

  /**
   * Is this spot clear for the coach to stand (used to place him inside a doorway, and in front of a chair)?
   * `ignoreChairs`: the movable chairs don't count (the one he is about to sit in is always "in the way").
   */
  isClear(feet: THREE.Vector3, ignoreChairs = false): boolean {
    let hit = false;
    const skip = ignoreChairs ? new Set(this.movables.map((m) => m.body.handle)) : null;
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
      undefined,
      skip
        ? (c: { parent(): { handle: number } | null }) => !skip.has(c.parent()?.handle ?? -1)
        : undefined,
    );
    return !hit;
  }

  dispose() {
    this.world.free();
  }
}
