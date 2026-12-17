// The title won: after the last game's final whistle the champions walk to a stage at the centre circle, line up
// behind their captain, and he lifts the league cup (Meshy, models/props/leaguecup.glb) over his head with both
// hands (the throw-in hold in mocapRig.ts, his hands reaching for the cup's handles); the rest celebrate on their
// recorded cheers, confetti in the club's colours comes down from two cannons, the crowd goes up and the camera
// circles slowly. The beaten side stand where they finished, heads down. MatchScene drives it; it can be skipped.
import * as THREE from 'three';
import type { PlayerSteeringState } from './choreographer';
import type { Player3DVisual } from './types';
import type { Side } from '../core/types';
import { loadModelAsset, cloneModelScene } from './modelLoader';

/** The stage, centre circle, facing the main stand's camera side (-z). */
const STAGE = new THREE.Vector3(0, 0, 0);
const STAGE_H = 0.3;
const STAGE_W = 7.5;
const STAGE_D = 3.2;
const WALK_SPEED = 1.7;
/** The cup goes up once the captain is on his mark (never before LIFT_MIN, never after LIFT_MAX); over AFTER later. */
const LIFT_MIN = 6.5;
const LIFT_MAX = 13;
const AFTER = 12.5;
/** Everyone reaches his mark in about this long: those far away jog or run (the rig picks the gait by speed). */
const ARRIVE_IN = 5.5;
const CONFETTI = 1400;

export interface TrophyLiftOptions {
  side: Side;
  captainId: string | null;
  primary: string;
  secondary: string;
}

export class TrophyLift {
  readonly group = new THREE.Group();
  t = 0;
  private liftAt = LIFT_MIN;
  private pace = new Map<string, number>();
  private marks = new Map<string, THREE.Vector3>();
  private beaten = new Map<string, THREE.Vector3>();
  private beat = new Map<string, number>();
  private captain: string | null;
  private cup: THREE.Object3D | null = null;
  private grip = new THREE.Vector3();
  private confetti: THREE.Points;
  private vel: Float32Array;
  private spin: Float32Array;
  private fired = false;
  /** Fires once when the cup goes up (crowd, sound). */
  onLift: (() => void) | null = null;

  constructor(
    private players: Map<string, Player3DVisual>,
    private stateOf: (id: string) => PlayerSteeringState | undefined,
    private opts: TrophyLiftOptions,
  ) {
    this.group.name = 'TrophyLift';
    this.buildStage();
    // The champions' marks: the captain front and centre, two rows behind him on the stage, the rest beside it.
    const mine = [...players.values()].filter((v) => v.side === opts.side && this.stateOf(v.id));
    const cap = mine.find((v) => v.id === opts.captainId) ?? mine.find((v) => v.number !== 1) ?? mine[0];
    this.captain = cap?.id ?? null;
    const others = mine.filter((v) => v !== cap);
    if (cap) this.marks.set(cap.id, new THREE.Vector3(STAGE.x, STAGE_H, STAGE.z - 0.55));
    others.forEach((v, i) => {
      const row = i < 6 ? 0 : 1;
      const k = row === 0 ? i : i - 6;
      const n = row === 0 ? Math.min(6, others.length) : others.length - 6;
      const x = (k - (n - 1) / 2) * 1.05 + (row ? 0.5 : 0);
      this.marks.set(v.id, new THREE.Vector3(STAGE.x + x, STAGE_H, STAGE.z + 0.35 + row * 0.9));
      this.beat.set(v.id, 0.15 + Math.random() * 1.1);
    });
    // The beaten side walk off the middle and stand in a loose line towards their end, heads down.
    const theirs = [...players.values()].filter((v) => v.side !== opts.side && this.stateOf(v.id));
    const away = opts.side === 'home' ? 1 : -1;
    theirs.forEach((v, i) => {
      const x = away * (14 + (i % 3) * 1.6 + Math.random() * 0.8);
      const z = -6 + Math.floor(i / 3) * 3.2 + Math.random();
      this.beaten.set(v.id, new THREE.Vector3(x, 0, z));
    });
    // Confetti: paper squares in the club's two colours and white, waiting above the stage.
    const pos = new Float32Array(CONFETTI * 3);
    const col = new Float32Array(CONFETTI * 3);
    this.vel = new Float32Array(CONFETTI * 3);
    this.spin = new Float32Array(CONFETTI);
    const cs = [new THREE.Color(opts.primary), new THREE.Color(opts.secondary), new THREE.Color('#f4f1ea')];
    for (let i = 0; i < CONFETTI; i++) {
      const c = cs[i % 3]!;
      col.set([c.r, c.g, c.b], i * 3);
      pos[i * 3 + 1] = -50;
      this.spin[i] = Math.random() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.confetti = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ size: 0.07, vertexColors: true, sizeAttenuation: true, transparent: true, depthWrite: false }),
    );
    this.confetti.frustumCulled = false;
    this.group.add(this.confetti);
    void this.loadCup();
  }

  private async loadCup() {
    const gltf = await loadModelAsset('models/props/leaguecup.glb');
    if (!gltf) return;
    this.cup = cloneModelScene(gltf);
    // Silverware should catch the floodlights: more of the sky in it, and a touch of its own glow.
    this.cup.traverse((o) => {
      o.castShadow = true;
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m?.isMeshStandardMaterial) {
        m.envMapIntensity = 2.2;
        m.emissive.copy(m.color).multiplyScalar(0.12);
        if (m.map) m.emissiveMap = m.map;
      }
    });
    this.cup.visible = false;
    this.group.add(this.cup);
  }

  private buildStage() {
    const skirt = new THREE.MeshStandardMaterial({ color: this.opts.primary, roughness: 0.8 });
    const top = new THREE.MeshStandardMaterial({ color: '#1b1c20', roughness: 0.6 });
    const gold = new THREE.MeshStandardMaterial({ color: '#c9a24a', roughness: 0.35, metalness: 0.9 });
    const box = (sx: number, sy: number, sz: number, m: THREE.Material, x: number, y: number, z: number) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m);
      b.position.set(STAGE.x + x, y, STAGE.z + z);
      b.castShadow = true;
      b.receiveShadow = true;
      this.group.add(b);
    };
    box(STAGE_W, STAGE_H - 0.02, STAGE_D, skirt, 0, (STAGE_H - 0.02) / 2, 0.4);
    box(STAGE_W + 0.04, 0.02, STAGE_D + 0.04, top, 0, STAGE_H - 0.01, 0.4);
    box(STAGE_W + 0.05, 0.03, 0.03, gold, 0, STAGE_H - 0.03, 0.4 - STAGE_D / 2 - 0.02);
    // A step at the front, where they climb up.
    box(2.4, STAGE_H / 2, 0.45, top, 0, STAGE_H / 4, 0.4 - STAGE_D / 2 - 0.22);
  }

  get done() {
    return this.t >= this.liftAt + AFTER;
  }

  /** Where the captain's hands reach (the cup's handles); the throw-in hold aims at it as if it were the ball. */
  ballFor(id: string): THREE.Vector3 | null {
    return id === this.captain && this.t > this.liftAt - 1.2 ? this.grip : null;
  }

  update(dt: number, camera: THREE.PerspectiveCamera) {
    this.t += dt;
    for (const v of this.players.values()) {
      const s = this.stateOf(v.id);
      if (!s) continue;
      const mark = this.marks.get(v.id);
      if (!mark) {
        // The beaten side: a slow walk off to the side, then stand, heads down.
        const spot = this.beaten.get(v.id);
        const to = spot ? new THREE.Vector3(spot.x - s.currentPos.x, 0, spot.z - s.currentPos.z) : new THREE.Vector3();
        const dist = to.length();
        if (dist > 0.1) {
          to.normalize();
          s.velocity.copy(to).multiplyScalar(Math.min(1.5, dist * 2));
          s.currentPos.addScaledVector(s.velocity, dt);
          let d = Math.atan2(to.x, to.z) - s.facingAngle;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          s.facingAngle += THREE.MathUtils.clamp(d, -2.5 * dt, 2.5 * dt);
        } else s.velocity.set(0, 0, 0);
        s.speed = s.velocity.length();
        s.currentPos.y = 0;
        v.group.position.copy(s.currentPos);
        v.group.rotation.y = s.facingAngle;
        s.isDismayed = true;
        s.isCelebrating = false;
        s.isKicking = s.isTackling = s.isDiving = false;
        s.throwDt = undefined;
        continue;
      }
      // Walk to the mark (up the step onto the stage), then face the camera side.
      const to = new THREE.Vector3(mark.x - s.currentPos.x, 0, mark.z - s.currentPos.z);
      const dist = to.length();
      if (!this.pace.has(v.id)) this.pace.set(v.id, THREE.MathUtils.clamp(dist / ARRIVE_IN, WALK_SPEED, 6.5));
      const pace = Math.min(this.pace.get(v.id)!, Math.max(WALK_SPEED, dist * 1.2));
      const go = Math.min(dist, pace * dt);
      if (dist > 0.05) {
        to.normalize();
        s.velocity.copy(to).multiplyScalar(dist > 0.3 ? pace : dist * 4);
        s.currentPos.addScaledVector(to, go);
      } else s.velocity.set(0, 0, 0);
      s.speed = s.velocity.length();
      const onStage = Math.abs(s.currentPos.x - STAGE.x) < STAGE_W / 2 && Math.abs(s.currentPos.z - STAGE.z - 0.4) < STAGE_D / 2;
      s.currentPos.y = THREE.MathUtils.lerp(s.currentPos.y, onStage ? STAGE_H : 0, Math.min(1, dt * 8));
      s.targetPos.copy(mark);
      const face = dist > 0.3 ? Math.atan2(to.x, to.z) : Math.PI;
      let d = face - s.facingAngle;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      s.facingAngle += THREE.MathUtils.clamp(d, -3 * dt, 3 * dt);
      s.isKicking = s.isTackling = s.isDiving = false;
      s.isDismayed = false;
      s.faceAngle = Math.PI;
      if (v.id === this.captain) {
        // Hold the lift until he is there.
        if (dist > 0.3 && this.t < LIFT_MAX - 1.5) this.liftAt = Math.max(this.liftAt, this.t + 1.5);
        s.isCelebrating = false;
        s.throwDt = this.t > this.liftAt - 1.2 ? -1 : undefined;
      } else {
        // Each joins in on his own beat, so the cheers don't run in step.
        s.isCelebrating = this.t > this.liftAt + (this.beat.get(v.id) ?? 0);
      }
      v.group.position.copy(s.currentPos);
      v.group.rotation.y = s.facingAngle;
    }
    this.updateCup();
    this.updateConfetti(dt);
    // The camera: in front of the stage, low, circling slowly from one side to the other.
    const a = -0.55 + Math.min(1, this.t / (this.liftAt + AFTER)) * 1.1;
    const k = THREE.MathUtils.smoothstep(this.t, 0, this.liftAt);
    const r = THREE.MathUtils.lerp(17, 10.5, k);
    camera.position.set(STAGE.x + Math.sin(a) * r, THREE.MathUtils.lerp(5.5, 1.9, k), STAGE.z - Math.cos(a) * r);
    camera.lookAt(STAGE.x, THREE.MathUtils.lerp(0.8, 1.75, THREE.MathUtils.smoothstep(this.t, this.liftAt - 1.5, this.liftAt + 0.5)), STAGE.z);
  }

  private updateCup() {
    const cap = this.captain ? this.stateOf(this.captain) : undefined;
    if (!cap || !this.cup) return;
    // Carried at the chest, then up over his head (a pump or two), with the handles where his hands are.
    const up = THREE.MathUtils.smoothstep(this.t, this.liftAt - 0.4, this.liftAt + 0.5);
    const pump = this.t > this.liftAt + 0.5 ? Math.max(0, Math.sin((this.t - this.liftAt) * 2.4)) * 0.08 : 0;
    const fx = Math.sin(cap.facingAngle);
    const fz = Math.cos(cap.facingAngle);
    this.grip.set(cap.currentPos.x + fx * 0.12, cap.currentPos.y + 1.35 + up * 0.8 + pump, cap.currentPos.z + fz * 0.12);
    this.cup.visible = this.t > this.liftAt - 1.2;
    // The handles sit about two thirds up the cup.
    this.cup.position.copy(this.grip).y -= 0.4;
    this.cup.rotation.y = cap.facingAngle + Math.PI;
  }

  private updateConfetti(dt: number) {
    const pos = this.confetti.geometry.getAttribute('position') as THREE.BufferAttribute;
    const p = pos.array as Float32Array;
    if (!this.fired && this.t >= this.liftAt) {
      this.fired = true;
      this.onLift?.();
      for (let i = 0; i < CONFETTI; i++) {
        // Two cannons at the stage's ends, firing up and in.
        const s = i % 2 ? 1 : -1;
        p[i * 3] = STAGE.x + s * (STAGE_W / 2 + 0.4);
        p[i * 3 + 1] = 0.6;
        p[i * 3 + 2] = STAGE.z + 0.4 + (Math.random() - 0.5) * 1.5;
        this.vel[i * 3] = -s * (1.2 + Math.random() * 3.2);
        this.vel[i * 3 + 1] = 9 + Math.random() * 7;
        this.vel[i * 3 + 2] = (Math.random() - 0.5) * 3;
      }
    }
    if (!this.fired) return;
    for (let i = 0; i < CONFETTI; i++) {
      const k = i * 3;
      if (p[k + 1]! < 0.02) continue;
      // Paper: drag pulls it to a slow fall, and it flutters side to side as it goes.
      this.vel[k + 1] = Math.max(this.vel[k + 1]! - 9.8 * dt, -0.9);
      this.vel[k]! *= 1 - Math.min(1, 1.6 * dt);
      this.vel[k + 2]! *= 1 - Math.min(1, 1.6 * dt);
      this.spin[i]! += dt * (2 + (i % 5));
      const flutter = this.vel[k + 1]! < 0 ? Math.sin(this.spin[i]!) * 0.5 : 0;
      p[k] = p[k]! + (this.vel[k]! + flutter) * dt;
      p[k + 1] = Math.max(0.01, p[k + 1]! + this.vel[k + 1]! * dt);
      p[k + 2] = p[k + 2]! + (this.vel[k + 2]! + Math.cos(this.spin[i]! * 0.7) * 0.3) * dt;
    }
    pos.needsUpdate = true;
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
    });
    this.group.removeFromParent();
  }
}
