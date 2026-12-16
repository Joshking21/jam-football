// Players training on the near training pitch: a rondo round the cone circle (build_grounds.py: 16 cones, r 6, at
// x 50, z -62). Seven on the circle pass the ball across it; two in bibs in the middle chase it. They are the match
// players' rig (render3d/playerRig.ts: planted feet, IK kicks timed to contact, heads following the ball), so the
// training ground looks like the club the coach manages. Cheap: a few rigs and a ball, run only while on screen.
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { PlayerRig, type RigKit } from '../render3d/playerRig';
import type { PlayerSteeringState } from '../render3d/choreographer';
import { createContactShadow } from './rigUtil';

const CENTRE = new THREE.Vector3(50, 0, -62);
const RADIUS = 6.6;
const OUTER = 7;
const BALL_R = 0.11;
const PASS_SPEED = 10.5;
const KICK_LEAD = 0.32; // the passer's kick starts this long before contact

interface Drill {
  group: THREE.Group;
  rig: PlayerRig;
  state: PlayerSteeringState;
  home: THREE.Vector3;
  inner: boolean;
}

const SKINS = ['#f0c8a4', '#d6a079', '#a8704c', '#6a4330', '#c48d66'];
const HAIRS = ['#1e1612', '#3b2a1c', '#6e4a2a', '#c9a45c', '#141414'];

export class TrainingDrill {
  readonly group = new THREE.Group();
  private players: Drill[] = [];
  private ball: THREE.Mesh;
  private from = 0;
  private to = 1;
  /** Seconds into the current pass (negative: the passer is shaping to kick). */
  private t = -KICK_LEAD;
  private flight = 1;
  private start = new THREE.Vector3();
  private end = new THREE.Vector3();
  private seed = 1;

  constructor(gltf: GLTF, primary: string, secondary: string) {
    this.group.name = 'TrainingDrill';
    const training: RigKit = {
      shirt: primary,
      shirt2: secondary,
      shorts: '#15181d',
      socks: primary,
      text: secondary,
      pattern: 'solid',
      skin: SKINS[0]!,
      hair: HAIRS[0]!,
    };
    for (let i = 0; i < OUTER + 2; i++) {
      const inner = i >= OUTER;
      const a = (i / OUTER) * Math.PI * 2 + 0.2;
      const home = inner
        ? CENTRE.clone().add(new THREE.Vector3(i === OUTER ? -1.2 : 1.2, 0, 0.4))
        : CENTRE.clone().add(new THREE.Vector3(Math.cos(a) * RADIUS, 0, Math.sin(a) * RADIUS));
      const group = new THREE.Group();
      group.position.copy(home);
      const kit: RigKit = {
        ...training,
        // The two in the middle wear the green bibs from the pile by the gate.
        shirt: inner ? '#7bd12a' : training.shirt,
        shirt2: inner ? '#7bd12a' : training.shirt2,
        skin: SKINS[(i * 3) % SKINS.length]!,
        hair: HAIRS[(i * 2) % HAIRS.length]!,
      };
      const rig = new PlayerRig({ gltf }, kit, group, i % 4 === 1 ? 'Left' : 'Right', true);
      group.add(createContactShadow(0.44, 0.44, 0.42, 0.02));
      const toC = CENTRE.clone().sub(home);
      const state: PlayerSteeringState = {
        currentPos: home.clone(),
        targetPos: home.clone(),
        velocity: new THREE.Vector3(),
        facingAngle: Math.atan2(toC.x, toC.z),
        speed: 0,
        isKicking: false,
        isTackling: false,
        isDiving: false,
      };
      group.rotation.y = state.facingAngle;
      this.group.add(group);
      this.players.push({ group, rig, state, home, inner });
    }
    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_R, 16, 12),
      new THREE.MeshStandardMaterial({ color: '#f4f4f0', roughness: 0.45 }),
    );
    this.ball.castShadow = true;
    this.group.add(this.ball);
    this.setPass(0, 3);
  }

  private rand() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  /** The ball at a player's feet: a step in front of him toward the circle's middle. */
  private feet(i: number, out: THREE.Vector3) {
    const p = this.players[i]!;
    const toC = CENTRE.clone().sub(p.state.currentPos).setY(0).normalize();
    return out.copy(p.state.currentPos).addScaledVector(toC, 0.45).setY(BALL_R);
  }

  private setPass(from: number, to: number) {
    this.from = from;
    this.to = to;
    this.t = -KICK_LEAD;
    this.feet(from, this.start);
    this.feet(to, this.end);
    this.flight = Math.max(0.35, this.start.distanceTo(this.end) / PASS_SPEED);
  }

  update(dt: number) {
    dt = Math.min(dt, 0.05);
    this.t += dt;
    // The pass: held at the passer's feet until contact, then rolled across to the receiver.
    if (this.t < 0) this.feet(this.from, this.start);
    const k = THREE.MathUtils.clamp(this.t / this.flight, 0, 1);
    this.ball.position.lerpVectors(this.start, this.end, k);
    this.ball.rotation.x += (dt * PASS_SPEED * (this.t > 0 && k < 1 ? 1 : 0)) / BALL_R;
    if (k >= 1 && this.t > this.flight + 0.45 + this.rand() * 0.5) {
      // A touch, then on to someone not next to him.
      let next = this.to;
      while (
        next === this.to ||
        Math.abs(next - this.to) === 1 ||
        Math.abs(next - this.to) === OUTER - 1
      )
        next = Math.floor(this.rand() * OUTER);
      this.setPass(this.to, next);
    }

    const ball = this.ball.position;
    this.players.forEach((p, i) => {
      const s = p.state;
      // The middle two press the ball's path; the circle shuffle a little toward where it's going.
      if (p.inner) {
        const lane = this.start.clone().lerp(this.end, 0.35 + 0.3 * (i - OUTER));
        s.targetPos.copy(lane).lerp(CENTRE, 0.35).setY(0);
      } else {
        s.targetPos.copy(p.home).addScaledVector(ball.clone().sub(p.home).setY(0).normalize(), 0.5);
      }
      const to = s.targetPos.clone().sub(s.currentPos).setY(0);
      const dist = to.length();
      const max = p.inner ? 3.8 : 1.6;
      const want = to.normalize().multiplyScalar(Math.min(max, dist * 2.2));
      s.velocity.lerp(want, 1 - Math.exp(-5 * dt));
      s.currentPos.addScaledVector(s.velocity, dt);
      s.speed = s.velocity.length();
      // Face the ball, turning like a player (not snapping).
      const face = Math.atan2(ball.x - s.currentPos.x, ball.z - s.currentPos.z);
      let d = face - s.facingAngle;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      s.facingAngle += Math.max(-5 * dt, Math.min(5 * dt, d));
      // The passer's kick, timed to contact.
      const passing = i === this.from && this.t < 0.4;
      s.isKicking = passing;
      s.kickDt = passing ? this.t : undefined;
      p.group.position.set(s.currentPos.x, 0, s.currentPos.z);
      p.group.rotation.y = s.facingAngle;
      p.rig.update(dt, { state: s, ball, fallen: false });
    });
  }

  dispose() {
    this.players.forEach((p) => p.rig.dispose());
    this.ball.geometry.dispose();
    (this.ball.material as THREE.Material).dispose();
  }
}
