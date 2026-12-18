// The squad training on the near training pitch (build_grounds.py 'tp1': x 30..120, z -45..-105, west goal at
// x 30, mouth z -78.66..-71.34). What they do is the session the week's schedule has for this time of day
// (TrainingPlan.schedule; Monday morning = d2_am, Wednesday afternoon = d4_pm, Friday evening = d6 under the lights):
//   rondo     small-sided, combination, dribbling, light: seven round the cone circle, two in bibs chasing
//   shooting  finishing: a feeder squares the ball, the next man in the queue runs onto it and shoots, keeper in goal
//   crossing  crossing / set pieces: balls whipped in from the wing (or the corner flag), attackers attack them
//   shape     shape work, defending, pressing, opponent prep, video: back four and midfield slide with the ball
//   sprints   endurance, speed and power: shuttle runs between cone lines, in waves
//   recovery  a slow jog in pairs round the half
//   (rest: the pitch stays empty)
// The players are the real squad (fit ones only), each with his own look (render3d/playerLook.ts) on the match
// rig (render3d/playerRig.ts: planted feet, kicks and headers timed to contact). Run only while on screen.
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { PlayerRig, type RigKit } from '../render3d/playerRig';
import { MocapRig } from '../render3d/mocapRig';
import { bodyFor, buildFor, type BodyName, type PlayerBody } from '../render3d/playerBodies';
import type { PlayerSteeringState } from '../render3d/choreographer';
import { lookForPlayer, type PlayerLook } from '../render3d/playerLook';
import type { Player, TrainingPlan, TrainingSessionId, TrainingSlotKey } from '../core/types';
import type { TimeOfDayBeat } from './types';

export type DrillKind =
  | 'rondo'
  | 'shooting'
  | 'crossing'
  | 'corners'
  | 'shape'
  | 'press'
  | 'sprints'
  | 'endurance'
  | 'recovery'
  | 'none';

const DRILL: Record<TrainingSessionId, DrillKind> = {
  finishing: 'shooting',
  crossing: 'crossing',
  combination: 'rondo',
  dribbling: 'rondo',
  small_sided: 'rondo',
  light: 'rondo',
  defensive_shape: 'shape',
  defending_box: 'shape',
  shape_work: 'shape',
  opponent_prep: 'shape',
  video_analysis: 'shape',
  pressing: 'press',
  endurance: 'endurance',
  speed_power: 'sprints',
  set_pieces: 'corners',
  recovery: 'recovery',
  rest: 'none',
};

const SLOT: Partial<Record<TimeOfDayBeat, TrainingSlotKey>> = {
  monday_morning: 'd2_am',
  wednesday_afternoon: 'd4_pm',
  friday_evening: 'd6',
};

/** The drill for this time of day from the week's schedule (matchday: nobody out). */
export function drillForBeat(plan: TrainingPlan | undefined, beat: TimeOfDayBeat): DrillKind {
  const slot = SLOT[beat];
  if (!slot) return 'none';
  const id = plan?.schedule?.[slot] ?? (slot === 'd6' ? 'light' : 'small_sided');
  return DRILL[id] ?? 'rondo';
}
import { createContactShadow } from './rigUtil';

const BALL_R = 0.11;
const KICK_LEAD = 0.32;
const GOAL_X = 30;
const GOAL_Z = -75;
const CIRCLE = new THREE.Vector3(50, 0, -62);

interface Actor {
  group: THREE.Group;
  rig: PlayerRig | MocapRig;
  state: PlayerSteeringState;
  home: THREE.Vector3;
  /** Where he looks (null: where he's going). */
  face: THREE.Vector3 | null;
  max: number;
  /** Seconds since his ball contact (undefined: not kicking). */
  kick?: number;
  high?: boolean;
  dive?: number;
  role: string;
}

class Ball {
  readonly mesh: THREE.Mesh;
  private from = new THREE.Vector3();
  private to = new THREE.Vector3();
  private t = 0;
  private dur = 1;
  private h = 0;
  active = false;
  private done: (() => void) | null = null;

  constructor(geo: THREE.BufferGeometry, mat: THREE.Material) {
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.castShadow = true;
  }

  get pos() {
    return this.mesh.position;
  }

  /** Off it goes: along the ground (h 0) or in an arc h metres high; done() on arrival. */
  launch(to: THREE.Vector3, dur: number, h = 0, done: (() => void) | null = null) {
    this.from.copy(this.mesh.position);
    this.to.copy(to);
    if (this.to.y < BALL_R) this.to.y = BALL_R;
    this.t = 0;
    this.dur = Math.max(0.15, dur);
    this.h = h;
    this.active = true;
    this.done = done;
  }

  hold(p: THREE.Vector3) {
    this.active = false;
    this.mesh.position.copy(p).setY(Math.max(BALL_R, p.y));
  }

  update(dt: number) {
    if (!this.active) return;
    this.t += dt;
    const k = Math.min(1, this.t / this.dur);
    const p = this.mesh.position;
    p.lerpVectors(this.from, this.to, k);
    p.y += 4 * this.h * k * (1 - k);
    this.mesh.rotation.x += (dt * this.from.distanceTo(this.to)) / this.dur / BALL_R;
    if (k >= 1) {
      this.active = false;
      const d = this.done;
      this.done = null;
      d?.();
    }
  }
}

const V = (x: number, z: number, y = 0) => new THREE.Vector3(x, y, z);
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export class TrainingDrill {
  readonly group = new THREE.Group();
  readonly kind: DrillKind;
  private actors: Actor[] = [];
  private balls: Ball[] = [];
  private props: THREE.Object3D[] = [];
  private ballGeo = new THREE.SphereGeometry(BALL_R, 16, 12);
  private ballMat = new THREE.MeshStandardMaterial({ color: '#f4f4f0', roughness: 0.45 });
  private timers: { at: number; fn: () => void }[] = [];
  private clock = 0;
  private tick: (dt: number) => void = () => {};

  /**
   * `bodies`: the match's Meshy bodies (render3d/playerBodies.ts) with recorded moves, as in a match (playtest 18 Dec,
   * ref 05: the old Blender figure read as cardboard). Without them, the procedural rig on `gltf`.
   */
  constructor(
    gltf: GLTF,
    squad: Player[],
    kind: DrillKind,
    primary: string,
    secondary: string,
    bodies: Record<BodyName, PlayerBody> | null = null,
  ) {
    this.group.name = 'TrainingDrill';
    this.kind = kind;
    const gk = squad.filter((p) => p.positions[0]?.pos === 'GK');
    const out = squad.filter((p) => p.positions[0]?.pos !== 'GK');
    const pos = (p: Player) => p.positions[0]?.pos ?? 'CM';
    const defs = out.filter((p) => ['CB', 'LB', 'RB', 'LWB', 'RWB'].includes(pos(p)));
    const mids = out.filter((p) => ['DM', 'CM', 'AM', 'LM', 'RM'].includes(pos(p)));
    const fwds = out.filter((p) => ['LW', 'RW', 'ST'].includes(pos(p)));
    const used = new Set<string>();
    const take = (pool: Player[], n: number) => {
      const r: Player[] = [];
      for (const p of [...pool, ...out]) {
        if (r.length >= n) break;
        if (!used.has(p.id)) {
          used.add(p.id);
          r.push(p);
        }
      }
      return r;
    };
    const kit = (bib: boolean): Omit<RigKit, 'skin' | 'hair'> => ({
      shirt: bib ? '#7bd12a' : primary,
      shirt2: bib ? '#7bd12a' : secondary,
      shorts: '#15181d',
      socks: primary,
      text: secondary,
      pattern: 'solid',
    });
    const add = (
      p: Player | undefined,
      at: THREE.Vector3,
      role: string,
      bib = false,
      keeper = false,
    ) => {
      if (!p) return null;
      const group = new THREE.Group();
      group.position.copy(at);
      const shirt = keeper ? '#d9d22e' : bib ? '#7bd12a' : primary;
      const look: PlayerLook = lookForPlayer(p, keeper, shirt);
      const k: RigKit = {
        ...kit(bib),
        ...(keeper ? { shirt: '#d9d22e', shirt2: '#1b1d22', socks: '#1b1d22' } : {}),
        skin: look.skin,
        hair: look.hair,
        look,
        isGK: keeper,
        age: p.age,
      };
      let rig: PlayerRig | MocapRig;
      if (bodies) {
        const body = bodies[bodyFor(keeper, look, p.age, p.id)];
        const metres = THREE.MathUtils.clamp((p.heightCm || 180) / 100, 1.62, 2.02);
        let seed = 0;
        for (let i = 0; i < p.id.length; i++) seed = (seed * 31 + p.id.charCodeAt(i)) % 1000;
        rig = new MocapRig(body, group, {
          kit: k,
          heightScale: metres / body.stature,
          build: buildFor(look),
          castShadow: true,
          name: p.knownAs ?? p.lastName,
          number: p.squadNumber ?? undefined,
          seed: seed / 1000,
        });
      } else {
        group.scale.setScalar(look.height);
        rig = new PlayerRig({ gltf }, k, group, p.foot ?? 'Right', true);
      }
      group.add(createContactShadow(0.44, 0.44, 0.42, 0.02));
      const state: PlayerSteeringState = {
        currentPos: at.clone(),
        targetPos: at.clone(),
        velocity: new THREE.Vector3(),
        facingAngle: 0,
        speed: 0,
        isKicking: false,
        isTackling: false,
        isDiving: false,
      };
      this.group.add(group);
      const a: Actor = { group, rig, state, home: at.clone(), face: null, max: 2, role };
      this.actors.push(a);
      return a;
    };

    if (kind === 'rondo') this.rondo(take(out, 9), add);
    else if (kind === 'shooting')
      this.shooting(gk[0], take(fwds, 1)[0], take([...fwds, ...mids], 6), add);
    else if (kind === 'crossing' || kind === 'corners')
      this.crossing(
        kind === 'corners',
        gk[0],
        take([...mids, ...defs], 1)[0],
        take(fwds.concat(mids), 3),
        take(defs, 2),
        add,
      );
    else if (kind === 'shape' || kind === 'press')
      this.shape(kind === 'press', take(defs, 4), take(mids, 4), take(fwds, 3), add);
    else if (kind === 'sprints' || kind === 'endurance')
      this.sprints(kind === 'endurance', take(out, 8), add);
    else if (kind === 'recovery') this.recovery(take(out, 10), add);

    // Settle everyone facing the right way before the first frame.
    for (const a of this.actors) {
      const f = a.face ?? a.state.targetPos;
      a.state.facingAngle = Math.atan2(f.x - a.state.currentPos.x, f.z - a.state.currentPos.z) || 0;
      a.group.rotation.y = a.state.facingAngle;
    }
  }

  // ------------------------------------------------------------------------------------------------ helpers

  private ball(at: THREE.Vector3) {
    const b = new Ball(this.ballGeo, this.ballMat);
    b.hold(at);
    this.group.add(b.mesh);
    this.balls.push(b);
    return b;
  }

  private after(sec: number, fn: () => void) {
    this.timers.push({ at: this.clock + sec, fn });
  }

  /** A cone (the drills' own markers; the rondo uses the build's circle). */
  private cone(x: number, z: number, colour = '#f06a12') {
    const c = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.28, 10),
      new THREE.MeshStandardMaterial({ color: colour, roughness: 0.6 }),
    );
    c.position.set(x, 0.14, z);
    this.group.add(c);
    this.props.push(c);
  }

  /** The ball at a player's feet, a step in front of him toward `toward`. */
  private feet(a: Actor, toward: THREE.Vector3, out = new THREE.Vector3()) {
    const d = toward.clone().sub(a.state.currentPos).setY(0);
    if (d.lengthSq() < 1e-4) d.set(0, 0, 1);
    return out.copy(a.state.currentPos).addScaledVector(d.normalize(), 0.45).setY(BALL_R);
  }

  /** He strikes the ball `lead` seconds from now: wind-up now, contact then. */
  private strike(a: Actor, lead: number, high = false) {
    a.kick = -lead;
    a.high = high;
  }

  // ------------------------------------------------------------------------------------------------ drills

  private rondo(
    ps: Player[],
    add: (p: Player | undefined, at: THREE.Vector3, role: string, bib?: boolean) => Actor | null,
  ) {
    const OUTER = Math.max(3, ps.length - 2);
    const ring: Actor[] = [];
    const mid: Actor[] = [];
    ps.forEach((p, i) => {
      const inner = i >= OUTER;
      const a = (i / OUTER) * Math.PI * 2 + 0.2;
      const at = inner
        ? CIRCLE.clone().add(V(i === OUTER ? -1.2 : 1.2, 0.4))
        : CIRCLE.clone().add(V(Math.cos(a) * 6.6, Math.sin(a) * 6.6));
      const act = add(p, at, inner ? 'press' : 'ring', inner);
      if (act) (inner ? mid : ring).push(act);
    });
    if (ring.length < 3) return;
    const ball = this.ball(this.feet(ring[0]!, CIRCLE));
    let from = 0;
    let to = 0;
    const pass = () => {
      // Across the circle, not to the man next to him (a small ring: anyone else).
      const far = ring
        .map((_, k) => k)
        .filter(
          (k) =>
            k !== from &&
            (ring.length < 5 ||
              (Math.abs(k - from) !== 1 && Math.abs(k - from) !== ring.length - 1)),
        );
      const next = far[Math.floor(Math.random() * far.length)] ?? (from + 1) % ring.length;
      to = next;
      const passer = ring[from]!;
      this.strike(passer, KICK_LEAD);
      this.after(KICK_LEAD, () => {
        const end = this.feet(ring[to]!, CIRCLE);
        ball.launch(end, Math.max(0.35, ball.pos.distanceTo(end) / 10.5), 0, () => {
          from = to;
          this.after(0.45 + Math.random() * 0.5, pass);
        });
      });
    };
    this.after(0.5, pass);
    this.tick = () => {
      const b = ball.pos;
      if (!ball.active) ball.hold(this.feet(ring[from]!, CIRCLE));
      for (const a of ring) {
        a.state.targetPos
          .copy(a.home)
          .addScaledVector(b.clone().sub(a.home).setY(0).normalize(), 0.5);
        a.face = b;
        a.max = 1.6;
      }
      mid.forEach((a, k) => {
        a.state.targetPos
          .copy(b)
          .lerp(CIRCLE, 0.35 + 0.25 * k)
          .setY(0);
        a.face = b;
        a.max = 3.8;
      });
    };
  }

  private shooting(
    keeper: Player | undefined,
    feederP: Player | undefined,
    shooters: Player[],
    add: (
      p: Player | undefined,
      at: THREE.Vector3,
      role: string,
      bib?: boolean,
      keeper?: boolean,
    ) => Actor | null,
  ) {
    const gk = add(keeper, V(GOAL_X + 0.8, GOAL_Z), 'keeper', false, true);
    const feeder = add(feederP, V(45, -85), 'feeder', true);
    const queue = shooters
      .map((p, i) => add(p, V(53 + i * 1.3, -69.5), 'shooter'))
      .filter(Boolean) as Actor[];
    if (!feeder || !queue.length) return;
    // A pile of balls by the feeder; the ones that go in collect in the net until someone clears them.
    for (let k = 0; k < 5; k++)
      this.ball(V(45.6 + (k % 3) * 0.25, -85.9 - Math.floor(k / 3) * 0.25, BALL_R));
    const STRIKE = V(46.5, -75.5);
    let netted: Ball[] = [];
    const rep = () => {
      const s = queue.shift()!;
      queue.push(s);
      // Feeder rolls one square; the shooter times his run onto it.
      const ball = this.ball(this.feet(feeder, STRIKE));
      s.face = null;
      s.state.targetPos.copy(STRIKE).add(V(0.6, 0.6));
      s.max = 5.5;
      this.strike(feeder, KICK_LEAD);
      this.after(KICK_LEAD, () => {
        const roll = 1.3;
        ball.launch(STRIKE.clone().setY(BALL_R), roll, 0);
        this.strike(s, roll);
        this.after(roll, () => {
          const save = gk && Math.random() < 0.35;
          const tz = GOAL_Z + rnd(-3.2, 3.2);
          const ty = rnd(0.25, 1.9);
          const dur = STRIKE.distanceTo(V(GOAL_X, tz)) / 24;
          if (gk) {
            gk.state.targetPos.set(GOAL_X + 0.8, 0, save ? tz : GOAL_Z + (tz - GOAL_Z) * 0.4);
            gk.max = 6;
            if (Math.abs(tz - GOAL_Z) > 1.2) this.after(dur * 0.35, () => (gk.dive = 0.9));
          }
          if (save) {
            ball.launch(V(GOAL_X + 0.9, tz, Math.min(ty, 1.4)), dur, 0.1, () =>
              ball.launch(V(GOAL_X + 3 + rnd(0, 3), tz + rnd(-3, 3)), 0.9, 0.6),
            );
          } else {
            ball.launch(V(GOAL_X - 0.6, tz, ty), dur, 0.15, () => {
              ball.launch(V(GOAL_X - 1.4 + rnd(0, 0.4), tz + rnd(-0.4, 0.4)), 0.35, 0);
              netted.push(ball);
            });
          }
          this.after(dur + 1.2, () => {
            if (gk) gk.state.targetPos.set(GOAL_X + 0.8, 0, GOAL_Z);
            // The loose ones are left where they stop; too many in the net and they vanish (cleared).
            if (netted.length > 6) {
              for (const b of netted) {
                this.group.remove(b.mesh);
                this.balls.splice(this.balls.indexOf(b), 1);
              }
              netted = [];
            }
            const loose = this.balls.filter((b) => !netted.includes(b) && b.pos.x < 40);
            if (loose.length > 4) {
              const b = loose[0]!;
              this.group.remove(b.mesh);
              this.balls.splice(this.balls.indexOf(b), 1);
            }
          });
          // Back to the end of the queue.
          this.after(0.9, () => {
            s.max = 2.2;
            s.face = null;
          });
        });
      });
      this.after(4.2, rep);
    };
    this.after(1, rep);
    this.tick = () => {
      queue.forEach((a, i) => {
        if (i === queue.length - 1 && a.max > 3) return; // the one on his run
        a.state.targetPos.copy(V(53 + i * 1.3, -69.5));
        if (a.max <= 3)
          a.face = a.state.currentPos.distanceTo(a.state.targetPos) < 0.6 ? STRIKE : null;
      });
      if (gk) gk.face = V(50, -75);
      feeder.face = STRIKE;
    };
  }

  private crossing(
    corner: boolean,
    keeper: Player | undefined,
    crosserP: Player | undefined,
    attackers: Player[],
    defenders: Player[],
    add: (
      p: Player | undefined,
      at: THREE.Vector3,
      role: string,
      bib?: boolean,
      keeper?: boolean,
    ) => Actor | null,
  ) {
    const gk = add(keeper, V(GOAL_X + 0.8, GOAL_Z), 'keeper', false, true);
    const SPOT = corner ? V(30.7, -104.4) : V(41, -99);
    const crosser = add(crosserP, SPOT, 'crosser');
    const ATT = [V(47, -81), V(48.5, -74.5), V(45.5, -69)];
    const att = attackers.map((p, i) => add(p, ATT[i]!.clone(), 'att')).filter(Boolean) as Actor[];
    const def = defenders
      .map((p, i) => add(p, ATT[i]!.clone().add(V(-1.2, 0.5)), 'def', true))
      .filter(Boolean) as Actor[];
    if (!crosser || !att.length) return;
    for (let k = 0; k < 4; k++)
      this.ball(SPOT.clone().add(V(0.7 + (k % 2) * 0.25, 0.6 + Math.floor(k / 2) * 0.25)));
    const rep = () => {
      const target = V(rnd(35, 40), rnd(-80, -71));
      const runner = att[Math.floor(Math.random() * att.length)]!;
      const ball = this.ball(this.feet(crosser, target));
      crosser.face = target;
      const flight = corner ? 1.55 : 1.25;
      this.strike(crosser, KICK_LEAD);
      // The runs start as he shapes to cross: the chosen man to the ball, the others to the posts.
      att.forEach((a, i) => {
        a.state.targetPos.copy(a === runner ? target : V(36 + i * 1.5, GOAL_Z + (i - 1) * 3.5));
        a.max =
          a === runner ? target.distanceTo(a.state.currentPos) / (flight + KICK_LEAD) + 0.3 : 4;
        a.face = null;
      });
      this.after(KICK_LEAD, () => {
        ball.launch(target.clone().setY(1.95), flight, corner ? 4.5 : 3.4);
        this.strike(runner, flight, true);
        this.after(flight, () => {
          const tz = GOAL_Z + rnd(-3, 3);
          const save = gk && Math.random() < 0.3;
          const dur = target.distanceTo(V(GOAL_X, tz)) / 14;
          if (gk) {
            gk.state.targetPos.set(GOAL_X + 0.8, 0, save ? tz : GOAL_Z + (tz - GOAL_Z) * 0.3);
            gk.max = 6;
            if (save && Math.abs(tz - GOAL_Z) > 1.2) gk.dive = 0.8;
          }
          if (save) {
            ball.launch(V(GOAL_X + 0.9, tz, 1.0), dur, 0.2, () =>
              ball.launch(V(GOAL_X + 4, tz + rnd(-4, 4)), 0.9, 0.8),
            );
          } else {
            ball.launch(V(GOAL_X - 0.6, tz, rnd(0.3, 1.6)), dur, 0.2, () =>
              ball.launch(V(GOAL_X - 1.3, tz), 0.35, 0),
            );
          }
          this.after(1.6, () => {
            if (gk) gk.state.targetPos.set(GOAL_X + 0.8, 0, GOAL_Z);
            att.forEach((a, i) => {
              a.state.targetPos.copy(ATT[i]!);
              a.max = 2.2;
            });
            if (this.balls.length > 9) {
              const b = this.balls.splice(4, 1)[0]!;
              this.group.remove(b.mesh);
            }
          });
        });
      });
      this.after(6.5, rep);
    };
    this.after(1.5, rep);
    this.tick = () => {
      // Markers stay goal-side of their man.
      def.forEach((d, i) => {
        const a = att[i];
        if (!a) return;
        d.state.targetPos.copy(a.state.currentPos).lerp(V(GOAL_X, GOAL_Z), 0.08);
        d.max = 4.5;
        d.face = this.balls[this.balls.length - 1]?.pos ?? null;
      });
      if (gk) gk.face = this.balls[this.balls.length - 1]?.pos ?? V(50, -75);
    };
  }

  private shape(
    press: boolean,
    defsP: Player[],
    midsP: Player[],
    fwdsP: Player[],
    add: (p: Player | undefined, at: THREE.Vector3, role: string, bib?: boolean) => Actor | null,
  ) {
    const DZ = [-86, -79, -71, -64];
    const def = defsP.map((p, i) => add(p, V(40, DZ[i]!), 'def')).filter(Boolean) as Actor[];
    const mid = midsP.map((p, i) => add(p, V(49, DZ[i]!), 'mid')).filter(Boolean) as Actor[];
    const FZ = [-63, -75, -87];
    const fwd = fwdsP.map((p, i) => add(p, V(63, FZ[i]!), 'fwd', true)).filter(Boolean) as Actor[];
    if (fwd.length < 2) return;
    for (const z of [-60, -90]) for (const x of [38, 64]) this.cone(x, z);
    const ball = this.ball(this.feet(fwd[0]!, V(50, -75)));
    let holder = 0;
    const pass = () => {
      let next = holder;
      while (next === holder) next = Math.floor(Math.random() * fwd.length);
      const end = fwd[next]!;
      this.strike(fwd[holder]!, KICK_LEAD);
      this.after(KICK_LEAD, () => {
        const to = this.feet(end, ball.pos);
        ball.launch(to, ball.pos.distanceTo(to) / 9, 0, () => {
          holder = next;
          // Now and then the man on the ball carries it at the line before the next pass.
          const carry = Math.random() < 0.4;
          if (carry) end.state.targetPos.copy(end.home).add(V(-rnd(3, 6), rnd(-2, 2)));
          this.after(carry ? 2.6 : 1.4 + Math.random(), () => {
            end.state.targetPos.copy(end.home);
            pass();
          });
        });
      });
    };
    this.after(1, pass);
    this.tick = () => {
      const h = fwd[holder]!;
      if (!ball.active) ball.hold(this.feet(h, V(40, GOAL_Z)));
      const b = ball.pos;
      const slide = (b.z - GOAL_Z) * 0.55;
      const step = Math.max(0, 63 - b.x) * 0.45;
      // The two lines slide across with the ball, keep their gaps, and step up as it comes on.
      def.forEach((a, i) => {
        a.state.targetPos.set(40 + step * 0.5, 0, DZ[i]! * 0.82 + GOAL_Z * 0.18 + slide);
        a.face = b;
        a.max = 3.2;
      });
      // Pressing: the nearest midfielder goes to the ball, the rest cover behind him.
      let near = -1;
      if (press) {
        let best = 99;
        mid.forEach((a, i) => {
          const d = a.state.currentPos.distanceTo(b);
          if (d < best) {
            best = d;
            near = i;
          }
        });
      }
      mid.forEach((a, i) => {
        if (i === near) {
          a.state.targetPos.copy(b).add(V(-1.6, 0)).setY(0);
          a.max = 5;
        } else {
          a.state.targetPos.set(49 + step * 0.6, 0, DZ[i]! * 0.78 + GOAL_Z * 0.22 + slide);
          a.max = 3.4;
        }
        a.face = b;
      });
      for (const f of fwd) {
        f.face = f === h ? V(40, GOAL_Z) : b;
        f.max = 3;
      }
    };
  }

  private sprints(
    endurance: boolean,
    ps: Player[],
    add: (p: Player | undefined, at: THREE.Vector3, role: string) => Actor | null,
  ) {
    const lanes = ps
      .map((p, i) => add(p, V(40, -62 - i * 3.2), 'runner'))
      .filter(Boolean) as Actor[];
    lanes.forEach((a, i) => {
      this.cone(39, -62 - i * 3.2, '#f2d21b');
      this.cone(endurance ? 75 : 62, -62 - i * 3.2, '#f2d21b');
    });
    const far = endurance ? 75 : 62;
    const fast = endurance ? 4.6 : 7.6;
    const waves = [lanes.filter((_, i) => i % 2 === 0), lanes.filter((_, i) => i % 2 === 1)];
    let w = 0;
    const go = () => {
      const group = waves[w % 2]!;
      w++;
      for (const a of group) {
        a.state.targetPos.set(far, 0, a.home.z);
        a.max = fast * rnd(0.92, 1.05);
        a.face = null;
      }
      const out = (far - 40) / fast;
      this.after(out + 0.6, () => {
        for (const a of group) {
          a.state.targetPos.copy(a.home);
          a.max = endurance ? 3.6 : 2.4;
        }
      });
      this.after(endurance ? out * 0.7 : out + 1.5, go);
    };
    this.after(1, go);
    this.tick = () => {
      for (const a of lanes)
        if (a.state.speed < 0.4 && a.state.currentPos.distanceTo(a.home) < 1)
          a.face = V(far, a.home.z);
    };
  }

  private recovery(
    ps: Player[],
    add: (p: Player | undefined, at: THREE.Vector3, role: string) => Actor | null,
  ) {
    // A loop round the near half, jogged slowly in pairs.
    const LOOP = [V(36, -58), V(66, -58), V(66, -92), V(36, -92)];
    const per = (pts: THREE.Vector3[]) => {
      let L = 0;
      for (let k = 0; k < pts.length; k++) L += pts[k]!.distanceTo(pts[(k + 1) % pts.length]!);
      return L;
    };
    const L = per(LOOP);
    const at = (d: number, side: number) => {
      d = ((d % L) + L) % L;
      for (let k = 0; k < LOOP.length; k++) {
        const a = LOOP[k]!;
        const b = LOOP[(k + 1) % LOOP.length]!;
        const s = a.distanceTo(b);
        if (d <= s) {
          const dir = b.clone().sub(a).normalize();
          return a
            .clone()
            .lerp(b, d / s)
            .add(V(-dir.z * side * 0.6, dir.x * side * 0.6));
        }
        d -= s;
      }
      return LOOP[0]!.clone();
    };
    const pairs = ps
      .map((p, i) => ({ a: add(p, at(Math.floor(i / 2) * 9, i % 2 ? 1 : -1), 'jog'), i }))
      .filter((x) => x.a);
    let d0 = 0;
    this.tick = (dt) => {
      d0 += dt * 2.1;
      for (const { a, i } of pairs) {
        a!.state.targetPos.copy(at(d0 + Math.floor(i / 2) * 9 + 1.2, i % 2 ? 1 : -1));
        a!.max = 2.6;
        a!.face = null;
      }
    };
  }

  // ------------------------------------------------------------------------------------------------ frame

  update(dt: number) {
    dt = Math.min(dt, 0.05);
    this.clock += dt;
    for (let k = this.timers.length - 1; k >= 0; k--) {
      const tm = this.timers[k]!;
      if (tm.at <= this.clock) {
        this.timers.splice(k, 1);
        tm.fn();
      }
    }
    this.tick(dt);
    for (const b of this.balls) b.update(dt);
    const ball = this.balls[this.balls.length - 1]?.pos ?? CIRCLE;
    for (const a of this.actors) {
      const s = a.state;
      const to = s.targetPos.clone().sub(s.currentPos).setY(0);
      const dist = to.length();
      const want =
        dist > 0.03
          ? to.normalize().multiplyScalar(Math.min(a.max, dist * 2.2))
          : new THREE.Vector3();
      s.velocity.lerp(want, 1 - Math.exp(-5 * dt));
      s.currentPos.addScaledVector(s.velocity, dt);
      s.speed = s.velocity.length();
      // Face where he looks, or where he runs; turn like a player (not snapping).
      let face = s.facingAngle;
      if (a.face) face = Math.atan2(a.face.x - s.currentPos.x, a.face.z - s.currentPos.z);
      else if (s.speed > 0.5) face = Math.atan2(s.velocity.x, s.velocity.z);
      let d = face - s.facingAngle;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      const rate = s.speed > 3 ? 7 : 5;
      s.facingAngle += Math.max(-rate * dt, Math.min(rate * dt, d));
      // Kicks and headers, timed to contact.
      if (a.kick !== undefined) {
        a.kick += dt;
        if (a.kick > 0.45) a.kick = undefined;
      }
      s.isKicking = a.kick !== undefined;
      s.kickDt = a.kick;
      s.kickHigh = a.high && a.kick !== undefined;
      if (a.dive !== undefined) {
        a.dive -= dt;
        if (a.dive <= 0) a.dive = undefined;
      }
      s.isDiving = a.dive !== undefined;
      a.group.position.set(s.currentPos.x, 0, s.currentPos.z);
      a.group.rotation.y = s.facingAngle;
      a.rig.update(dt, { state: s, ball: this.nearestBall(s.currentPos) ?? ball, fallen: false });
    }
  }

  private nearestBall(p: THREE.Vector3) {
    let best: THREE.Vector3 | null = null;
    let bd = 9;
    for (const b of this.balls) {
      const d = b.pos.distanceToSquared(p);
      if (d < bd) {
        bd = d;
        best = b.pos;
      }
    }
    return best;
  }

  dispose() {
    this.actors.forEach((a) => a.rig.dispose());
    this.ballGeo.dispose();
    this.ballMat.dispose();
    for (const p of this.props) {
      const m = p as THREE.Mesh;
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}
