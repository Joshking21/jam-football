// A match player moved by recorded (motion-capture) clips: one of the three Meshy players (slim, stocky, keeper)
// built by tools/blender/build_match_player.py, all playing the Meshy library moves bought on the slim player (the
// rigs share the Mixamo skeleton, so a clip plays on any of them; only the Hips height is scaled per body).
//  - Locomotion is a blend tree, as broadcast football games do it: idle, walk, jog, run and sprint share one step
//    phase, the two clips either side of his speed are mixed, each at the rate that keeps the feet planted. Backing
//    off has its own clips (straight back, back-left, back-right); a keeper shuffles sideways across his goal.
//  - One-shot moves on top: kicks and headers lined up so the foot or head meets the ball at the director's contact
//    time, slide tackles, keeper saves, a sudden stop from a sprint, celebrations and despair.
//  - Physics (§14.12): a fouled player falls as a Rapier ragdoll (the same one the procedural rig uses) and gets up
//    with a recorded get-up chosen by whether he landed on his back or his front. Bumps between players (found by
//    MatchPhysics from the capsules) rock the body on a spring and play a hit reaction; a hard hit from behind at
//    speed is a stumble.
//  - Each player is his own man: skin tone repainted from his data, height and build from his data, his name and
//    number printed on the back of the shirt.
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { RagdollSegment } from '../physics/ragdoll';
import { cloneModelScene } from './modelLoader';
import type { RagdollReader, RigInput, RigKit } from './playerRig';

/** Each locomotion clip and the ground speed (m/s) it was recorded at: one step cycle covers speed x duration. */
const LOCO: { clip: string; speed: number }[] = [
  { clip: 'Idle', speed: 0 },
  { clip: 'Walk', speed: 1.5 },
  { clip: 'Jog', speed: 3.4 },
  { clip: 'Run', speed: 5.4 },
  { clip: 'Sprint', speed: 7.4 },
];
const BACKPEDAL_SPEED = 1.6;
const SHUFFLE_SPEED = 1.5;
const KICK_FADE = 0.12;
const YAW_SAMPLES = 30;
const _down = new THREE.Vector3(0, -1, 0);
const _flagDir = new THREE.Vector3(-0.18, -0.8, 0.55).normalize();
/** The palm's side in the rest pose (world y): Meshy's A-pose has the palms facing up-and-in. */
const PALM_Y = 1;
/** Bones the ragdoll simulates; the rest keep their last local rotation. */
const RAGDOLL_BONES = [
  'Hips',
  'Spine',
  'Head',
  'LeftArm',
  'LeftForeArm',
  'RightArm',
  'RightForeArm',
  'LeftUpLeg',
  'LeftLeg',
  'RightUpLeg',
  'RightLeg',
];
/** Bones from the waist up: hit reactions play on these only, so the legs keep running. */
const UPPER = /^(Spine|Spine1|Spine2|Neck|Head|HeadTop_End|headfront|(Left|Right)(Shoulder|Arm|ForeArm|Hand|HandMiddle4))\./;

/** A bump between two players, from MatchPhysics: `dir` points away from the other player (world, level). */
export interface MocapBump {
  dirX: number;
  dirZ: number;
  /** Closing speed of the contact, m/s. */
  strength: number;
}

export interface MocapInput extends RigInput {
  bump?: MocapBump | null;
}

/** Where an arm is sent by a gesture (an official's signal). */
export type ArmAim =
  /** Arm straight along a world direction (pointing, flag out, arm up). */
  | { kind: 'dir'; dir: THREE.Vector3 }
  /** The wrist to a world point. */
  | { kind: 'point'; p: THREE.Vector3 }
  /** Fingers at the lips (blowing the whistle). */
  | { kind: 'mouth' };

/**
 * A held signal: `main` is the signalling arm (left or right chosen from the direction, unless `side` says), `off` the
 * other arm. With `flag`, a linesman's flag moves to the signalling hand and lines up with the arm.
 */
export interface Gesture {
  main?: ArmAim | null;
  off?: ArmAim | null;
  side?: 'Left' | 'Right';
  flag?: boolean;
}

type ArmState = { w: number; aim: ArmAim | null };

export interface MocapBody {
  gltf: GLTF;
  /** The shared clips, already matched to this body (Hips height scaled). */
  clips: THREE.AnimationClip[];
  mask: THREE.Texture | null;
  /** Linear-light luminance of the texture's own skin, for repainting it in another tone. */
  skinLum: number;
  /** Keeper gloves on the hands: leave the hands as modelled. */
  gloves?: boolean;
  /** Linear-light mid tone of the texture's red shirt and yellow shorts/socks (default: the players'). */
  kitLum?: [number, number];
  /** Corrections to the model's proportions (Meshy heads and hands come out large): bone scales. */
  tune?: { head?: number; hands?: number };
}

export interface MocapOptions {
  kit?: RigKit;
  heightScale?: number;
  /** Side-steps when moving sideways (keepers always; linesmen along their line). */
  sidestep?: boolean;
  /** A prop held in the right hand (a linesman's flag): stick along its local -Y from the grip at its origin. */
  flag?: THREE.Object3D;
  /** Width and depth of the torso (1 = as modelled). */
  build?: [number, number];
  castShadow?: boolean;
  name?: string;
  number?: number;
  /** A stable per-player number 0..1, to pick between alternative moves. */
  seed?: number;
  /** An official: no sprint-stop lunge when he pulls up. */
  official?: boolean;
}

/** The slim clips matched to another body: same rotations, Hips travel scaled by the ratio of the hip heights. */
export function clipsForBody(clips: THREE.AnimationClip[], ratio: number): THREE.AnimationClip[] {
  return clips.map((c) => {
    const k = c.clone();
    // No scale tracks: the bodies' proportion corrections are bone scales.
    k.tracks = k.tracks.filter((t) => !t.name.endsWith('.scale'));
    for (const t of k.tracks) {
      if (t.name === 'Hips.position') {
        const v = t.values.slice();
        for (let i = 0; i < v.length; i++) v[i] = v[i]! * ratio;
        t.values = v;
      }
    }
    return k;
  });
}

export interface DressedBody {
  root: THREE.Group;
  baseScale: THREE.Vector3;
  bones: Map<string, THREE.Bone>;
  materials: THREE.Material[];
  uniforms: Record<string, THREE.IUniform>[];
  printTex: THREE.Texture | null;
}

/** Club tracksuit colours: the jacket and trousers, and the trim (piping down the legs, the collar, the zip). */
export interface TracksuitColours {
  body: THREE.ColorRepresentation;
  trim: THREE.ColorRepresentation;
}

/**
 * Put a dressed man in the club tracksuit over his kit, in the shader: 'full' (jacket and trousers, travelling),
 * 'top' (the jacket over his kit, a substitute), or 'off' (his kit). His head and hands stay; his boots stay.
 */
export function setTracksuit(d: DressedBody, mode: 'off' | 'full' | 'top', colours?: TracksuitColours) {
  const m = mode === 'full' ? 1 : mode === 'top' ? 2 : 0;
  for (const u of d.uniforms) {
    if (!u.uTrack) continue;
    u.uTrack.value = m;
    if (colours) {
      (u.uTrackBody!.value as THREE.Color).set(colours.body);
      (u.uTrackTrim!.value as THREE.Color).set(colours.trim);
    }
    // No name and number on a tracksuit's back.
    u.uPrintOn!.value = m === 0 && d.printTex ? 1 : 0;
  }
}

/**
 * A copy of a Meshy body dressed as one man: his height and build, the head and hand corrections, the kit in his
 * club's colours with his skin tone, and his name and number on the back. Used by the match rig and the club's people.
 */
export function dressBody(
  body: MocapBody,
  o: Pick<MocapOptions, 'kit' | 'heightScale' | 'build' | 'castShadow' | 'name' | 'number'>,
): DressedBody {
  const kit = o.kit;
  const root = cloneModelScene(body.gltf) as THREE.Group;
  root.name = 'MocapRig';
  const hs = o.heightScale ?? 1;
  const b = o.build ?? [1, 1];
  const baseScale = new THREE.Vector3(hs * b[0], hs, hs * b[1]);
  root.scale.copy(baseScale);
  const bones = new Map<string, THREE.Bone>();
  root.traverse((ob) => {
    const bone = ob as THREE.Bone;
    if (bone.isBone) bones.set(bone.name, bone);
  });
  root.updateMatrixWorld(true);
  const tune = body.tune ?? {};
  if (tune.head) bones.get('Head')?.scale.multiplyScalar(tune.head);
  if (tune.hands) for (const n of ['LeftHand', 'RightHand']) bones.get(n)?.scale.multiplyScalar(tune.hands);
  const printTex = kit && o.number !== undefined ? makePrint(o.name ?? '', o.number, kit.text, kit.shirt) : null;
  const materials: THREE.Material[] = [];
  const uniforms: Record<string, THREE.IUniform>[] = [];
  root.traverse((ob) => {
    const m = ob as THREE.SkinnedMesh;
    if (m.isMesh) {
      m.castShadow = o.castShadow ?? true;
      m.receiveShadow = true;
      m.frustumCulled = false; // skinned bounds don't follow the pose
      if (kit) {
        const { mat, uniforms: u } = kitMaterial(m, bones, kit, body, printTex);
        m.material = mat;
        materials.push(mat);
        uniforms.push(u);
      }
    }
  });
  return { root, baseScale, bones, materials, uniforms, printTex };
}

/** Height (world y) of a model's Hips in its rest pose. */
export function hipsHeight(gltf: GLTF): number {
  gltf.scene.updateMatrixWorld(true);
  const h = gltf.scene.getObjectByName('Hips');
  return h ? h.getWorldPosition(new THREE.Vector3()).y : 1;
}

type Shot = {
  a: THREE.AnimationAction;
  t: number;
  end: number;
  rate: number;
  w: number;
  fadeIn: number;
  fadeOut: number;
  /** Mirror the body (left-side save played from the right-side clip). */
  mirror: boolean;
  /** Played instead of the legs too (full body) or only on the upper body. */
  upper: boolean;
  name: string;
};

const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _v = new THREE.Vector3();

export class MocapRig {
  public readonly root: THREE.Group;
  private group: THREE.Group;
  private mixer: THREE.AnimationMixer;
  private clips = new Map<string, THREE.AnimationClip>();
  private actions = new Map<string, THREE.AnimationAction>();
  private loco: { action: THREE.AnimationAction; speed: number; dur: number }[] = [];
  private back: THREE.AnimationAction | null = null;
  private backL: THREE.AnimationAction | null = null;
  private backR: THREE.AnimationAction | null = null;
  private shufL: THREE.AnimationAction | null = null;
  private shufR: THREE.AnimationAction | null = null;
  private kick: THREE.AnimationAction | null = null;
  private jump: THREE.AnimationAction | null = null;
  private loop: THREE.AnimationAction | null = null;
  private loopName = '';
  private shot: Shot | null = null;
  private upperShot: Shot | null = null;
  /** Seconds into the kick clip where the foot meets the ball; into the jump where the head is highest. */
  private kickContact = 0.5;
  private jumpApex = 0.6;
  private phase = 0;
  private sidePhase = 0;
  private wKick = 0;
  private wJump = 0;
  private wLoop = 0;
  private wBack = 0;
  private wSide = 0;
  private backSide = 0;
  private lastFacing: number | null = null;
  private lean = 0;
  private headYaw = 0;
  private speedPrev = 0;
  private accel = 0;
  private wasSliding = false;
  private wasDiving = false;
  private diveSide = 1;
  private wDive = 0;
  private diveT = 9;
  private hipH = 1;
  /** Each turn clip's own yaw (rad, from its start) sampled over its length, measured on this body. */
  private turnYaw = new Map<string, number[]>();
  private turnAcc = 0;
  private turnCool = 0;
  private turnFrom = 0;
  /** Each bone's rest (bind) rotation: the hands relax toward it. */
  private restQ = new Map<string, THREE.Quaternion>();
  /** Each hand's palm normal in the hand's own frame (from the bind pose, palms down). */
  private palmLocal = new Map<string, THREE.Vector3>();
  /** Body sway on a spring (pitch, roll), rocked by bumps. */
  private sway = new THREE.Vector2();
  private swayV = new THREE.Vector2();
  private bones = new Map<string, THREE.Bone>();
  private boneOrder: THREE.Bone[] = [];
  private materials: THREE.Material[] = [];
  private uniforms: Record<string, THREE.IUniform>[] = [];
  private printTex: THREE.Texture | null = null;
  private seed: number;
  private isGK: boolean;
  private sidestep: boolean;
  private official: boolean;
  private flag: THREE.Object3D | null = null;
  private flagSide: 'Left' | 'Right' = 'Right';
  // Gestures (officials' signals) and the throw-in hold, posed on the arms by a two-bone reach.
  private gesture: Gesture | null = null;
  private mainSide: 'Left' | 'Right' = 'Right';
  private mainArm: ArmState = { w: 0, aim: null };
  private offArm: ArmState = { w: 0, aim: null };
  private wThrow = 0;
  private throwPitch = 0;
  private baseScale: THREE.Vector3;
  // Ragdoll state.
  private rdOffset = new Map<string, THREE.Quaternion>();
  private inRagdoll = false;
  private fellAlone = false;
  private getupFrom = new Map<THREE.Bone, THREE.Quaternion>();
  private getupHips = new THREE.Vector3();
  private getupW = 1;

  constructor(body: MocapBody, group: THREE.Group, o: MocapOptions = {}) {
    const kit = o.kit;
    this.group = group;
    this.seed = o.seed ?? 0;
    this.isGK = !!kit?.isGK;
    this.sidestep = this.isGK || !!o.sidestep;
    this.official = !!o.official;
    if (o.flag) {
      this.flag = o.flag;
      group.add(o.flag);
    }
    const dressed = dressBody(body, o);
    this.root = dressed.root;
    this.baseScale = dressed.baseScale;
    this.bones = dressed.bones;
    this.materials = dressed.materials;
    this.uniforms = dressed.uniforms;
    this.printTex = dressed.printTex;
    this.root.traverse((ob) => {
      const bone = ob as THREE.Bone;
      if (bone.isBone) {
        this.restQ.set(bone.name, bone.quaternion.clone());
        this.boneOrder.push(bone); // traverse is parent-first
      }
    });
    for (const sd of ['Left', 'Right']) {
      const h = this.bones.get(`${sd}Hand`);
      if (h) this.palmLocal.set(sd, new THREE.Vector3(0, PALM_Y, 0).applyQuaternion(h.getWorldQuaternion(new THREE.Quaternion()).invert()));
    }

    this.mixer = new THREE.AnimationMixer(this.root);
    for (const c of body.clips) this.clips.set(c.name, c);
    const act = (n: string, loop: boolean, upperOnly = false) => {
      let c = this.clips.get(n);
      if (!c) return null;
      if (upperOnly) {
        c = new THREE.AnimationClip(`${n}_upper`, c.duration, c.tracks.filter((t) => UPPER.test(t.name)));
      }
      const a = this.mixer.clipAction(c);
      a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
      a.clampWhenFinished = true;
      a.play();
      a.setEffectiveTimeScale(0); // times are set by hand every frame
      a.setEffectiveWeight(0);
      this.actions.set(upperOnly ? `${n}_upper` : n, a);
      return a;
    };
    for (const l of LOCO) {
      const name = this.clips.has(l.clip) ? l.clip : l.clip === 'Run' ? 'RunBasic' : '';
      const a = name ? act(name, true) : null;
      if (a) this.loco.push({ action: a, speed: l.speed, dur: a.getClip().duration });
    }
    this.back = act('Backpedal', true);
    this.backL = act('BackL', true);
    this.backR = act('BackR', true);
    this.shufL = act('ShuffleL', true);
    this.shufR = act('ShuffleR', true);
    this.kick = act('Kick', false);
    this.jump = act('Jump', false);
    for (const n of ['Slide', 'HitBack', 'SprintStop', 'Fall', 'GetUpBack', 'GetUpFront', 'SaveLeap', 'HighCatch', 'TurnL', 'TurnR'])
      act(n, false);
    for (const n of ['Celebrate', 'Cheer', 'Despair', 'Breath']) act(n, true);
    act('Bump', false, true);
    act('Push', false, true);
    const kc = this.clips.get('Kick');
    if (kc) this.kickContact = contactTime(kc);
    if (this.jump) this.jumpApex = this.apexTime(this.jump);
    for (const n of ['TurnL', 'TurnR']) {
      const a = this.actions.get(n);
      if (a) this.turnYaw.set(n, this.yawCurve(a));
    }
    const hipsBone = this.bones.get('Hips');
    if (hipsBone) {
      this.root.updateMatrixWorld(true);
      this.hipH = hipsBone.getWorldPosition(new THREE.Vector3()).y;
    }
    group.add(this.root);
  }

  /** When in a clip the Hips are highest (a jump's apex), by sampling the clip on this body. */
  private apexTime(a: THREE.AnimationAction): number {
    const hips = this.bones.get('Hips');
    if (!hips) return a.getClip().duration * 0.5;
    a.setEffectiveWeight(1);
    let best = { y: -Infinity, t: 0 };
    const dur = a.getClip().duration;
    for (let i = 0; i <= 30; i++) {
      a.time = (dur * i) / 30;
      this.mixer.update(0);
      if (hips.position.y > best.y) best = { y: hips.position.y, t: a.time };
    }
    a.setEffectiveWeight(0);
    return best.t;
  }

  /** The body's yaw through a clip (rad, + = turning left like facingAngle), from the line across the hips. */
  private yawCurve(a: THREE.AnimationAction): number[] {
    const l = this.bones.get('LeftUpLeg');
    const r = this.bones.get('RightUpLeg');
    if (!l || !r) return [0, 0];
    a.setEffectiveWeight(1);
    const out: number[] = [];
    const dur = a.getClip().duration;
    let prev = 0;
    let base = 0;
    for (let i = 0; i <= YAW_SAMPLES; i++) {
      a.time = (dur * i) / YAW_SAMPLES;
      this.mixer.update(0);
      this.root.updateMatrixWorld(true);
      const pl = this.root.worldToLocal(l.getWorldPosition(new THREE.Vector3()));
      const pr = this.root.worldToLocal(r.getWorldPosition(new THREE.Vector3()));
      const sx = pl.x - pr.x;
      const sz = pl.z - pr.z;
      let y = Math.atan2(-sz, sx);
      if (i === 0) base = y;
      y -= base;
      y = prev + Math.atan2(Math.sin(y - prev), Math.cos(y - prev)); // unwrap
      out.push(y);
      prev = y;
    }
    a.setEffectiveWeight(0);
    return out;
  }

  private startShot(name: string, o: Partial<Pick<Shot, 'end' | 'rate' | 'fadeIn' | 'fadeOut' | 'mirror'>> & { from?: number; upper?: boolean } = {}) {
    const a = this.actions.get(o.upper ? `${name}_upper` : name);
    if (!a) return false;
    const s: Shot = {
      a,
      t: o.from ?? 0,
      end: Math.min(o.end ?? Infinity, a.getClip().duration),
      rate: o.rate ?? 1,
      w: 0,
      fadeIn: o.fadeIn ?? 0.12,
      fadeOut: o.fadeOut ?? 0.25,
      mirror: o.mirror ?? false,
      upper: !!o.upper,
      name,
    };
    const old = o.upper ? this.upperShot : this.shot;
    if (old && old.a !== a) old.a.setEffectiveWeight(0);
    if (o.upper) this.upperShot = s;
    else this.shot = s;
    return true;
  }

  /** Advance a one-shot; returns its weight (fades in, holds, fades out at the end). */
  private tickShot(s: Shot | null, dt: number): number {
    if (!s) return 0;
    s.t += dt * s.rate;
    const left = (s.end - s.t) / s.rate;
    const inW = s.fadeIn > 0 ? Math.min(1, s.w + dt / s.fadeIn) : 1;
    s.w = Math.min(inW, left <= 0 ? 0 : Math.min(1, left / s.fadeOut));
    s.a.time = THREE.MathUtils.clamp(s.t, 0, s.a.getClip().duration);
    return s.w;
  }

  public update(dt: number, inp: MocapInput) {
    if (dt <= 0) return;
    const s = inp.state;

    // --- Ragdoll: physics owns the body ---
    if (inp.ragdoll) {
      this.applyRagdoll(inp.ragdoll);
      this.inRagdoll = true;
      return;
    }
    if (this.inRagdoll) {
      this.inRagdoll = false;
      this.beginGetup();
    }
    // Knocked over without a ragdoll (physics busy or failed): a recorded fall, then up off his back.
    if (inp.fallen && !this.fellAlone) {
      this.fellAlone = true;
      this.startShot('Fall', { fadeIn: 0.08, fadeOut: 0.05 });
    } else if (!inp.fallen && this.fellAlone) {
      this.fellAlone = false;
      this.startShot('GetUpBack', { from: 2.2, rate: 1.6, fadeIn: 0.2 });
    }

    const vx = s.velocity.x;
    const vz = s.velocity.z;
    const speed = Math.hypot(vx, vz);
    this.accel = approach(this.accel, (speed - this.speedPrev) / dt, 6, dt);
    // His motion in his own frame (facing +Z rotated by facingAngle): along and to his left.
    const fx = Math.sin(s.facingAngle);
    const fz = Math.cos(s.facingAngle);
    const along = speed > 0.05 ? (vx * fx + vz * fz) / speed : 1;
    const lat = speed > 0.05 ? (vx * fz - vz * fx) / speed : 0; // + = his left
    const backing = along < -0.35 && speed < 3.6 ? 1 : 0;
    this.wBack = approach(this.wBack, backing, 6, dt);
    if (backing) this.backSide = approach(this.backSide, THREE.MathUtils.clamp(lat * 1.6, -1, 1), 4, dt);
    // A keeper sets his feet and shuffles across his goal rather than turning to run.
    const shuffling = this.sidestep && !backing && Math.abs(lat) > 0.75 && speed > 0.3 && speed < 3 ? 1 : 0;
    this.wSide = approach(this.wSide, shuffling, 6, dt);

    // --- Events that start one-shots ---
    const sliding = !!(s.isTackling && s.slide);
    if (sliding && !this.wasSliding) this.startShot('Slide', { from: 0.18, end: 1.15, fadeIn: 0.1 });
    this.wasSliding = sliding;
    if (s.isDiving && !this.wasDiving) {
      const toBall = _v.copy(inp.ball).sub(s.currentPos);
      const side = Math.abs(lat) > 0.3 && speed > 0.5 ? lat : toBall.x * fz - toBall.z * fx;
      this.diveSide = side >= 0 ? 1 : -1;
      this.diveT = 0;
      if (inp.ball.y > 1.9) this.startShot('HighCatch', { from: 0.3, end: 2.4, fadeIn: 0.08 });
      // The leap is recorded to his right; to his left it is played mirrored.
      else this.startShot('SaveLeap', { from: 0.35, end: 1.5, rate: 1.3, fadeIn: 0.06, mirror: this.diveSide > 0 });
    }
    this.wasDiving = s.isDiving;
    // Pulling up from a sprint.
    if (!this.shot && !this.official && this.speedPrev > 5.6 && this.accel < -7 && !s.kickDt) this.startShot('SprintStop', { from: 0.35, end: 1.2, fadeIn: 0.1 });
    // A sharp cut at running pace: plant and turn (the recorded cut turns ~95 deg; see the yaw correction below).
    if (this.lastFacing !== null) {
      let d = s.facingAngle - this.lastFacing;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      // A facing that jumps in one frame (a restart, a time-lapse skip) is not a cut.
      this.turnAcc = Math.abs(d) > 0.6 || dt > 0.1 ? 0 : this.turnAcc * Math.exp(-dt / 0.3) + d;
    }
    this.turnCool -= dt;
    if (!this.shot && this.turnCool <= 0 && speed > 2.6 && speed < 6.8 && !backing && !this.isGK && s.kickDt === undefined &&
        Math.abs(this.turnAcc) > 0.75) {
      this.turnFrom = this.lastFacing ?? s.facingAngle;
      this.turnFrom -= this.turnAcc; // where the turn began
      this.startShot(this.turnAcc > 0 ? 'TurnL' : 'TurnR', { from: 0.05, end: 1.0, rate: THREE.MathUtils.clamp(speed / 3.2, 0.9, 1.5), fadeIn: 0.12, fadeOut: 0.25 });
      this.turnCool = 1.4;
      this.turnAcc = 0;
    }
    this.speedPrev = speed;
    if (inp.bump) this.onBump(inp.bump, s.facingAngle, speed);

    // --- Kicks and headers, lined up on the contact ---
    const kdt = s.kickDt;
    const kickOn = kdt !== undefined && !s.kickHigh && !s.isTackling && kdt > -this.kickContact && kdt < 0.55;
    const headOn = kdt !== undefined && !!s.kickHigh && kdt > -this.jumpApex && kdt < 0.5;
    this.wKick = approach(this.wKick, kickOn ? 1 : 0, 1 / KICK_FADE, dt);
    this.wJump = approach(this.wJump, headOn ? 1 : 0, 1 / KICK_FADE, dt);

    // --- Loops while standing: celebrating, or despair after conceding ---
    let want = '';
    if (s.isCelebrating && speed < 2.5) want = this.seed < 0.5 ? 'Celebrate' : 'Cheer';
    else if (s.isDismayed && speed < 1.8) want = this.seed < 0.5 ? 'Despair' : 'Breath';
    if (want && want !== this.loopName) {
      if (this.loop) this.loop.setEffectiveWeight(0);
      this.loop = this.actions.get(want) ?? null;
      this.loopName = want;
      if (this.loop) this.loop.time = 0;
    }
    this.wLoop = approach(this.wLoop, want ? 1 : 0, 3, dt);
    if (!want && this.wLoop < 0.01) this.loopName = '';

    // While held down after a fall without a ragdoll, stay on the floor at the fall's end.
    if (this.fellAlone && this.shot?.name === 'Fall') this.shot.t = Math.min(this.shot.t, this.shot.end - 0.3);
    const wShot = this.tickShot(this.shot, dt);
    if (this.shot && this.shot.w <= 0 && this.shot.t >= this.shot.end) {
      this.shot.a.setEffectiveWeight(0);
      this.shot = null;
    }
    const wUpper = this.tickShot(this.upperShot, dt);
    if (this.upperShot && this.upperShot.w <= 0 && this.upperShot.t >= this.upperShot.end) {
      this.upperShot.a.setEffectiveWeight(0);
      this.upperShot = null;
    }

    // --- Locomotion blend: the two clips either side of his speed ---
    let lo = 0;
    while (lo < this.loco.length - 2 && speed > this.loco[lo + 1]!.speed) lo++;
    const a = this.loco[lo];
    const b = this.loco[Math.min(lo + 1, this.loco.length - 1)];
    let t = 0;
    if (a && b && b.speed > a.speed) t = THREE.MathUtils.clamp((speed - a.speed) / (b.speed - a.speed), 0, 1);
    const rate = (l: { speed: number; dur: number } | undefined) =>
      !l ? 0 : l.speed > 0 ? speed / (l.speed * l.dur) : 1 / l.dur;
    const cyc = (1 - t) * rate(a) + t * rate(b);
    const backDur = this.back?.getClip().duration ?? 1;
    this.phase = (this.phase + dt * (backing ? speed / (BACKPEDAL_SPEED * backDur) : cyc)) % 1;
    this.sidePhase = (this.sidePhase + dt * (speed / (SHUFFLE_SPEED * (this.shufL?.getClip().duration ?? 1)))) % 1;

    const over = Math.max(this.wKick, this.wJump, this.wLoop, wShot);
    const free = 1 - over;
    const locoShare = free * (1 - this.wBack) * (1 - this.wSide);
    this.loco.forEach((l, i) => {
      const w = i === lo ? 1 - t : i === lo + 1 ? t : 0;
      l.action.setEffectiveWeight(w * locoShare);
      l.action.time = this.phase * l.dur;
    });
    // Backing off: straight back, or back-left / back-right when he drifts sideways as he goes.
    const bs = this.backSide;
    const setLoop = (x: THREE.AnimationAction | null, w: number, ph: number) => {
      if (!x) return;
      x.setEffectiveWeight(w);
      x.time = ph * x.getClip().duration;
    };
    const wb = free * this.wBack * (1 - this.wSide);
    setLoop(this.back, wb * (1 - Math.abs(bs)), this.phase);
    setLoop(this.backL, wb * Math.max(0, bs), this.phase);
    setLoop(this.backR, wb * Math.max(0, -bs), this.phase);
    setLoop(this.shufL, free * this.wSide * (lat > 0 ? 1 : 0), this.sidePhase);
    setLoop(this.shufR, free * this.wSide * (lat > 0 ? 0 : 1), this.sidePhase);

    const shares = [this.wKick, this.wJump, this.wLoop, wShot];
    const sum = shares.reduce((x, y) => x + y, 0) || 1;
    if (this.kick) {
      this.kick.setEffectiveWeight(over * (this.wKick / sum));
      if (kdt !== undefined) this.kick.time = THREE.MathUtils.clamp(this.kickContact + kdt, 0, this.kick.getClip().duration);
    }
    if (this.jump) {
      this.jump.setEffectiveWeight(over * (this.wJump / sum));
      if (kdt !== undefined) this.jump.time = THREE.MathUtils.clamp(this.jumpApex + kdt, 0, this.jump.getClip().duration);
    }
    if (this.loop) {
      this.loop.setEffectiveWeight(over * (this.wLoop / sum));
      if (this.wLoop > 0) this.loop.time = (this.loop.time + dt) % this.loop.getClip().duration;
    }
    if (this.shot) this.shot.a.setEffectiveWeight(over * (wShot / sum));
    // An upper-body reaction outweighs the legs' clips on the bones it has (the mixer averages by weight).
    if (this.upperShot) this.upperShot.a.setEffectiveWeight(wUpper * 1.6);
    this.mixer.update(0);

    // Getting up: blend from where the ragdoll left him into the recorded get-up.
    if (this.getupW < 1) {
      this.getupW = Math.min(1, this.getupW + dt / 0.45);
      const w = smooth(this.getupW);
      this.getupFrom.forEach((q, bone) => {
        _q2.copy(bone.quaternion);
        bone.quaternion.copy(q).slerp(_q2, w);
      });
      const hips = this.bones.get('Hips');
      if (hips) hips.position.lerpVectors(this.getupHips, hips.position, w);
    }

    // Mirror for a save to his left (the clip is recorded to his right); the shirt print is un-mirrored in the shader.
    const mirror = !!(this.shot?.mirror && this.shot.w > 0.01);
    this.root.scale.set(this.baseScale.x * (mirror ? -1 : 1), this.baseScale.y, this.baseScale.z);
    for (const u of this.uniforms) if (u.uMirror) u.uMirror.value = mirror ? 1 : 0;

    // Keeper's save: the body tips toward the ball so the leap becomes a dive.
    const diving = s.isDiving && (this.shot?.name === 'SaveLeap' || this.shot?.name === 'HighCatch');
    this.wDive = approach(this.wDive, diving && this.shot?.name === 'SaveLeap' ? 1 : 0, diving ? 7 : 3, dt);

    // Lean into the turn: how fast his facing turns times his speed, as a roll of the whole body.
    if (this.lastFacing !== null) {
      let d = s.facingAngle - this.lastFacing;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      const target = THREE.MathUtils.clamp(-(d / dt) * speed * 0.035, -0.28, 0.28);
      this.lean = approach(this.lean, target * (1 - over), 6, dt);
    }
    this.lastFacing = s.facingAngle;
    // The bump spring: stiff enough to snap back in ~0.4 s, a little under-damped so he wobbles once.
    const k = 70;
    const c = 2 * Math.sqrt(k) * 0.55;
    this.swayV.x += (-k * this.sway.x - c * this.swayV.x) * dt;
    this.swayV.y += (-k * this.sway.y - c * this.swayV.y) * dt;
    this.sway.addScaledVector(this.swayV, dt);
    this.throwPitch = approach(this.throwPitch, this.throwLean(s.throwDt), 9, dt);
    this.root.rotation.x = this.sway.x + this.throwPitch;
    // During a recorded cut the clip turns the body itself; keep his facing the game's by taking the clip's own turn
    // back out, and let the game's turn arrive on the clip's timing (so the plant and the turn line up).
    let yawFix = 0;
    const tc = this.shot && (this.shot.name === 'TurnL' || this.shot.name === 'TurnR') ? this.turnYaw.get(this.shot.name) : undefined;
    if (tc && this.shot) {
      const f = THREE.MathUtils.clamp(this.shot.t / this.shot.a.getClip().duration, 0, 1) * YAW_SAMPLES;
      const i = Math.min(YAW_SAMPLES - 1, Math.floor(f));
      const at = (x: number) => tc[i]! + (tc[i + 1]! - tc[i]!) * (x - i);
      const c = at(f);
      const c0 = tc[Math.round((0.05 / this.shot.a.getClip().duration) * YAW_SAMPLES)] ?? 0;
      const cEnd = tc[Math.round((this.shot.end / this.shot.a.getClip().duration) * YAW_SAMPLES)] ?? tc[YAW_SAMPLES]!;
      const p = THREE.MathUtils.clamp((c - c0) / (cEnd - c0 || 1), 0, 1);
      let gameTurn = s.facingAngle - this.turnFrom;
      gameTurn = Math.atan2(Math.sin(gameTurn), Math.cos(gameTurn));
      yawFix = (p - 1) * gameTurn - (c - c0);
      yawFix *= this.shot.w;
    }
    this.root.rotation.y = yawFix;
    // The dive: the body rolls about the hips (not the feet) to lie flat in the air, flies toward the ball, then
    // drops onto his side about 0.6 s in.
    this.diveT += dt;
    const roll = -this.diveSide * 1.3 * smooth(this.wDive);
    this.root.rotation.z = this.lean + this.sway.y + roll;
    const h = this.hipH;
    const drop = (h - 0.32) * smooth((this.diveT - 0.35) / 0.35) * smooth(this.wDive);
    const lift = 0.25 * Math.sin(Math.PI * THREE.MathUtils.clamp(this.diveT / 0.7, 0, 1)) * smooth(this.wDive);
    this.root.position.set(
      h * Math.sin(roll) + this.diveSide * 0.9 * smooth(this.diveT / 0.6) * smooth(this.wDive),
      h * (1 - Math.cos(roll)) + lift - drop,
      0,
    );

    // Arms at rest: the library's idle and runs hold the upper arms 20-35 deg out from the body, which reads as a
    // mannequin. Standing, walking and jogging, they are brought in to hang by his sides (a few degrees out, more as
    // he runs) and the wrists straighten. Not during one-off moves or the keeper's ready crouch.
    this.settleArms(speed, (1 - over) * (1 - this.wSide));
    // Signals and the throw-in: arms placed on top of whatever the clips did.
    this.poseArms(dt, s, inp.ball);

    // Head follows the ball (yaw only, within a comfortable range), less while kicking or sprinting. Not with the
    // ball over his head for a throw (its bearing is meaningless there).
    const head = this.bones.get('Head');
    if (head && over < 0.5 && this.wThrow < 0.3) {
      _v.copy(inp.ball).sub(s.currentPos);
      const wantYaw = Math.atan2(_v.x, _v.z) - s.facingAngle;
      const yaw = THREE.MathUtils.clamp(Math.atan2(Math.sin(wantYaw), Math.cos(wantYaw)), -1.0, 1.0);
      const kk = (1 - over * 2) * (speed > 6 ? 0.4 : 1);
      this.headYaw = approach(this.headYaw, yaw * kk, 5, dt);
      _q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, this.headYaw * 0.6);
      head.quaternion.premultiply(_q);
      const neck = this.bones.get('Neck');
      if (neck) {
        _q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, this.headYaw * 0.4);
        neck.quaternion.premultiply(_q);
      }
    }
    if (this.flag) this.placeFlag();
  }

  /** Hold a signal (null to drop it); the arms ease up in ~0.25 s and back down. */
  public setGesture(g: Gesture | null) {
    this.gesture = g;
  }

  /** A wrist's world position and the forearm's direction through it (for a card held in the hand). */
  public handFrame(side: 'Left' | 'Right', pos: THREE.Vector3, dir: THREE.Vector3): boolean {
    if (!this.bones.get(`${side}Hand`)) return false;
    pos.copy(this.P(`${side}Hand`));
    dir.copy(pos).sub(this.P(`${side}ForeArm`)).normalize();
    return true;
  }

  /** The signalling arm's weight (0 = at rest, 1 = fully up). */
  public get signalWeight(): number {
    return this.mainArm.w;
  }

  /** The side holding the signal. */
  public get signalSide(): 'Left' | 'Right' {
    return this.mainSide;
  }

  /** Lean of the whole body for a throw-in (rad, + = forward): back as he winds up, forward through the release. */
  private throwLean(dt: number | undefined): number {
    if (dt === undefined) return 0;
    if (dt < 0) return -0.17 * smooth((dt + 0.75) / 0.6);
    return 0.2 * smooth(dt / 0.12) * (1 - smooth((dt - 0.15) / 0.5));
  }

  /**
   * Official's signals and the throw-in. Each arm is solved as two bones (upper arm, forearm) reaching for a wrist
   * target with the elbow toward a pole, then blended over the clip's pose by its weight.
   */
  private poseArms(dt: number, s: MocapInput['state'], ball: THREE.Vector3) {
    // The throw-in hold: both hands on the ball over his head, then the arms follow it through.
    const tdt = s.throwDt;
    const overhead = tdt !== undefined && tdt < 0 && Math.hypot(ball.x - s.currentPos.x, ball.z - s.currentPos.z) < 0.8;
    const through = tdt !== undefined && tdt >= 0 && tdt < 0.6;
    this.wThrow = approach(this.wThrow, overhead || through ? 1 : 0, overhead || through ? 7 : 3, dt);

    const g = this.gesture;
    const fwd = _v.set(Math.sin(s.facingAngle), 0, Math.cos(s.facingAngle));
    const left = new THREE.Vector3(fwd.z, 0, -fwd.x);
    // The signalling hand: chosen afresh only once the arm is down again (no swapping hands mid-signal).
    if (g?.main && this.mainArm.w < 0.05) {
      let side: 'Left' | 'Right' = g.side ?? 'Right';
      if (!g.side && g.main.kind !== 'mouth') {
        const d = g.main.kind === 'dir' ? g.main.dir : new THREE.Vector3().subVectors(g.main.p, s.currentPos);
        const lat = d.x * left.x + d.z * left.z;
        side = lat > 0.25 * Math.hypot(d.x, d.z) ? 'Left' : 'Right';
      }
      this.mainSide = side;
      if (g.flag && this.flag) this.flagSide = side;
    }
    if (!g?.main && this.mainArm.w < 0.05) this.flagSide = 'Right';
    const ease = (a: ArmState, aim: ArmAim | null | undefined) => {
      if (aim) a.aim = aim;
      a.w = approach(a.w, aim ? 1 : 0, aim ? 4.5 : 3.2, dt);
    };
    ease(this.mainArm, g?.main);
    ease(this.offArm, g?.off);
    if (this.wThrow < 0.01 && this.mainArm.w < 0.01 && this.offArm.w < 0.01) return;

    this.root.updateMatrixWorld(true);
    const fw = new THREE.Vector3(0, 0, 1).applyQuaternion(this.group.getWorldQuaternion(_q)).setY(0).normalize();
    const lw = new THREE.Vector3(fw.z, 0, -fw.x);
    const up = THREE.Object3D.DEFAULT_UP;
    const sides = [['Left', 1], ['Right', -1]] as const;
    if (this.wThrow > 0.01) {
      for (const [sd, sg] of sides) {
        const T = new THREE.Vector3();
        if (overhead || (tdt !== undefined && tdt < 0)) {
          // Palms on the sides of the ball, wrists a little under and behind it.
          T.copy(ball).addScaledVector(lw, sg * 0.13).addScaledVector(up, -0.06).addScaledVector(fw, -0.03);
        } else {
          // Follow-through: arms out in front, dropping as the throw finishes.
          const sh = this.P(`${sd}Arm`);
          const t = tdt ?? 0.6;
          T.copy(sh).addScaledVector(fw, 0.55).addScaledVector(up, 0.3 - t * 0.9).addScaledVector(lw, sg * 0.08);
        }
        const pole = lw.clone().multiplyScalar(sg).addScaledVector(fw, 0.7).addScaledVector(up, -0.2);
        this.reachArm(sd, T, this.wThrow, pole);
      }
    }
    for (const [arm, isMain] of [[this.mainArm, true], [this.offArm, false]] as const) {
      if (arm.w < 0.01 || !arm.aim) continue;
      const sd: 'Left' | 'Right' = isMain ? this.mainSide : this.mainSide === 'Left' ? 'Right' : 'Left';
      const sg = sd === 'Left' ? 1 : -1;
      const sh = this.P(`${sd}Arm`);
      const reach = this.P(`${sd}ForeArm`).distanceTo(sh) + this.P(`${sd}Hand`).distanceTo(this.P(`${sd}ForeArm`));
      const T = new THREE.Vector3();
      let pole: THREE.Vector3;
      if (arm.aim.kind === 'dir') {
        T.copy(sh).addScaledVector(arm.aim.dir, reach * 0.985);
        pole = new THREE.Vector3().copy(_down).addScaledVector(fw, -0.4).addScaledVector(lw, sg * 0.3);
      } else if (arm.aim.kind === 'point') {
        T.copy(arm.aim.p);
        pole = new THREE.Vector3().copy(_down).addScaledVector(lw, sg * 0.6);
      } else {
        // The whistle: the wrist just under and in front of the mouth, the elbow out and down.
        const head = this.P('Head');
        T.copy(head).addScaledVector(fw, 0.15).addScaledVector(up, -0.03).addScaledVector(lw, sg * 0.02);
        pole = lw.clone().multiplyScalar(sg).addScaledVector(_down, 0.9);
      }
      this.reachArm(sd, T, smooth(arm.w), pole);
    }
  }

  /** Two-bone reach: the wrist toward `target` (world), the elbow toward `pole`, blended by `w`. */
  private reachArm(sd: 'Left' | 'Right', target: THREE.Vector3, w: number, pole: THREE.Vector3) {
    const arm = this.bones.get(`${sd}Arm`);
    const fore = this.bones.get(`${sd}ForeArm`);
    const hand = this.bones.get(`${sd}Hand`);
    if (!arm || !fore || !hand || !arm.parent || !fore.parent || w < 0.005) return;
    const qa0 = arm.quaternion.clone();
    const qf0 = fore.quaternion.clone();
    const S = this.P(`${sd}Arm`);
    const E = this.P(`${sd}ForeArm`);
    const H = this.P(`${sd}Hand`);
    const l1 = E.distanceTo(S);
    const l2 = H.distanceTo(E);
    const toT = target.clone().sub(S);
    const d = THREE.MathUtils.clamp(toT.length(), Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.999);
    const dir = toT.lengthSq() > 1e-8 ? toT.normalize() : _down.clone();
    const n = pole.clone().addScaledVector(dir, -pole.dot(dir));
    if (n.lengthSq() < 1e-6) n.copy(_down).addScaledVector(dir, -_down.dot(dir));
    n.normalize();
    const cosA = THREE.MathUtils.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
    const sinA = Math.sqrt(1 - cosA * cosA);
    const E1 = S.clone().addScaledVector(dir, l1 * cosA).addScaledVector(n, l1 * sinA);
    // Upper arm: swing the shoulder-to-elbow line onto the solved elbow.
    this.swingBone(arm, E.clone().sub(S).normalize(), E1.sub(S).normalize());
    arm.updateMatrixWorld(true);
    // Forearm: swing elbow-to-wrist onto the target (clamped to reach).
    const E2 = this.P(`${sd}ForeArm`);
    const H2 = this.P(`${sd}Hand`);
    const T1 = S.clone().addScaledVector(dir, d);
    this.swingBone(fore, H2.sub(E2).normalize(), T1.sub(E2).normalize());
    const qa1 = arm.quaternion.clone();
    const qf1 = fore.quaternion.clone();
    arm.quaternion.copy(qa0).slerp(qa1, w);
    fore.quaternion.copy(qf0).slerp(qf1, w);
    arm.updateMatrixWorld(true);
  }

  /** Rotate a bone (in world terms) so its direction `from` turns onto `to`. */
  private swingBone(bone: THREE.Bone, from: THREE.Vector3, to: THREE.Vector3) {
    if (!bone.parent) return;
    bone.parent.getWorldQuaternion(_q);
    _q2.setFromUnitVectors(from, to);
    const inv = _q.clone().invert();
    bone.quaternion.premultiply(_q).premultiply(_q2).premultiply(inv);
  }

  /**
   * The flag: in the right hand, hanging down a little forward and out; for a signal it moves to the signalling hand
   * and runs on along the arm (the stick from the palm, ~7 cm past the wrist).
   */
  private placeFlag() {
    const sd = this.flagSide;
    const hand = this.bones.get(`${sd}Hand`);
    const f = this.flag;
    if (!hand || !f || !f.parent) return;
    this.root.updateMatrixWorld(true);
    const wrist = this.P(`${sd}Hand`);
    const along = wrist.clone().sub(this.P(`${sd}ForeArm`)).normalize();
    const parentQ = f.parent.getWorldQuaternion(new THREE.Quaternion());
    // In the group's frame he faces +Z and his right is -X; the left hand holds it mirrored.
    const hang = _flagDir.clone();
    if (sd === 'Left') hang.x = -hang.x;
    const sig = this.gesture?.flag || this.mainArm.w > 0.01 ? (this.flagSide === this.mainSide ? smooth(this.mainArm.w) : 0) : 0;
    const armLocal = along.clone().applyQuaternion(parentQ.clone().invert());
    const dirL = hang.lerp(armLocal, sig).normalize();
    const grip = wrist.addScaledVector(along, 0.07 * sig);
    f.parent.worldToLocal(grip);
    f.position.copy(grip);
    f.quaternion.setFromUnitVectors(_down, dirL);
  }

  private settleArms(speed: number, k: number) {
    if (k < 0.01) return;
    const hips = this.bones.get('Hips');
    const neck = this.bones.get('Neck');
    const lUp = this.bones.get('LeftUpLeg');
    const rUp = this.bones.get('RightUpLeg');
    if (!hips || !neck || !lUp || !rUp) return;
    this.root.updateMatrixWorld(true);
    const up = this.P('Neck').sub(this.P('Hips')).normalize();
    const side = this.P('LeftUpLeg').sub(this.P('RightUpLeg'));
    side.addScaledVector(up, -side.dot(up)).normalize();
    const down = up.clone().negate();
    // Hanging angle: ~6 deg standing, ~14 deg at a run (the elbows come out a little as the arms pump).
    const target = THREE.MathUtils.degToRad(6 + 8 * THREE.MathUtils.clamp(speed / 6, 0, 1));
    const keep = 0.15 + 0.5 * THREE.MathUtils.clamp((speed - 3.5) / 3, 0, 1); // runs keep more of their own swing
    for (const [sd, sg] of [['Left', 1], ['Right', -1]] as const) {
      const arm = this.bones.get(`${sd}Arm`);
      const fore = this.bones.get(`${sd}ForeArm`);
      if (!arm || !fore || !arm.parent) continue;
      const a = this.P(`${sd}ForeArm`).sub(this.P(`${sd}Arm`)).normalize();
      const out = Math.atan2(a.dot(side) * sg, a.dot(down));
      const d = (out - target) * (1 - keep) * k;
      if (d > 0.005) {
        const axis = new THREE.Vector3().crossVectors(side.clone().multiplyScalar(sg), down).normalize();
        // World rotation about the body's forward axis, written into the arm's local rotation.
        arm.parent.getWorldQuaternion(_q);
        _q2.setFromAxisAngle(axis, d);
        const pInv = _q.clone().invert();
        arm.quaternion.premultiply(_q).premultiply(_q2).premultiply(pInv);
        arm.updateMatrixWorld(true);
      }
      // The forearm: the library idles flare it out from the elbow; bring it in line with the upper arm, a little
      // further out (the carrying angle).
      const handB = this.bones.get(`${sd}Hand`);
      if (handB) {
        const ua = this.P(`${sd}ForeArm`).sub(this.P(`${sd}Arm`)).normalize();
        const fa = this.P(`${sd}Hand`).sub(this.P(`${sd}ForeArm`)).normalize();
        const outU = Math.atan2(ua.dot(side) * sg, ua.dot(down));
        const outF = Math.atan2(fa.dot(side) * sg, fa.dot(down));
        const df = (outF - (outU + 0.07)) * (1 - keep) * k;
        if (Math.abs(df) > 0.005 && fore.parent) {
          const axis = new THREE.Vector3().crossVectors(side.clone().multiplyScalar(sg), down).normalize();
          fore.parent.getWorldQuaternion(_q);
          _q2.setFromAxisAngle(axis, df);
          fore.quaternion.premultiply(_q).premultiply(_q2).premultiply(_q.clone().invert());
          fore.updateMatrixWorld(true);
        }
        // The palm turned toward the thigh (a little back), by twisting the hand about the forearm.
        const pl = this.palmLocal.get(sd);
        if (pl && handB.parent) {
          const axisF = this.P(`${sd}Hand`).sub(this.P(`${sd}ForeArm`)).normalize();
          const palm = pl.clone().applyQuaternion(handB.getWorldQuaternion(_q));
          const fwd = new THREE.Vector3().crossVectors(side, up); // body forward
          const want = side.clone().multiplyScalar(-sg).addScaledVector(fwd, -0.35);
          palm.addScaledVector(axisF, -palm.dot(axisF));
          want.addScaledVector(axisF, -want.dot(axisF));
          if (palm.lengthSq() > 1e-6 && want.lengthSq() > 1e-6) {
            palm.normalize();
            want.normalize();
            const ang = Math.atan2(new THREE.Vector3().crossVectors(palm, want).dot(axisF), palm.dot(want)) * 0.85 * k;
            handB.parent.getWorldQuaternion(_q);
            _q2.setFromAxisAngle(axisF, ang);
            handB.quaternion.premultiply(_q).premultiply(_q2).premultiply(_q.clone().invert());
          }
        }
      }
    }
  }

  /** A contact with another player: rock away from it on the spring, with a hit reaction or a stumble. */
  private onBump(b: MocapBump, facing: number, speed: number) {
    // The push direction in his own frame: forward (+) / back, and to his left (+) / right.
    const fx = Math.sin(facing);
    const fz = Math.cos(facing);
    const fwd = b.dirX * fx + b.dirZ * fz;
    const left = b.dirX * fz - b.dirZ * fx;
    const s = Math.min(b.strength, 6);
    // Pushed forward = pitched forward (rotation.x +), pushed to his left = rolled left (rotation.z -).
    this.swayV.x += fwd * s * 0.45;
    this.swayV.y += -left * s * 0.45;
    if (this.shot) return;
    if (fwd > 0.6 && speed > 3.5 && s > 3) this.startShot('HitBack', { from: 0.25, end: 1.35, rate: 1.2, fadeIn: 0.08 });
    // Pushed back = he ran into the other man: arms out to hold him off. Otherwise a flinch from the contact.
    else if (s > 2 && fwd < -0.4) this.startShot('Push', { upper: true, from: 1.5, end: 2.6, rate: 1.3, fadeIn: 0.08, fadeOut: 0.3 });
    else if (s > 1.4) this.startShot('Bump', { upper: true, from: 0.05, end: 0.9, fadeIn: 0.06, fadeOut: 0.3 });
  }

  // --- Ragdoll (§14.12.4) ---------------------------------------------------------------------------

  private P(n: string): THREE.Vector3 {
    const b = this.bones.get(n);
    return b ? b.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3();
  }

  /** The current pose as ragdoll segments (world space), and the frame all bodies share. */
  public ragdollSegments(): { segs: RagdollSegment[]; frameQ: THREE.Quaternion } {
    this.root.rotation.set(0, 0, 0);
    this.root.position.y = 0;
    this.root.scale.copy(this.baseScale);
    this.group.updateMatrixWorld(true);
    const frameQ = this.group.getWorldQuaternion(new THREE.Quaternion());
    const P = (n: string) => this.P(n);
    const left = new THREE.Vector3(1, 0, 0).applyQuaternion(frameQ);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(frameQ);
    const hinge = (a: THREE.Vector3, b: THREE.Vector3, fallback: THREE.Vector3) => {
      const c = new THREE.Vector3().crossVectors(a, b);
      return c.length() > 0.05 ? c.normalize() : fallback.clone();
    };
    const segs: RagdollSegment[] = [];
    const spine = P('Spine');
    const neck = P('Neck');
    const head = P('Head');
    segs.push({ bone: 'Hips', from: P('Hips'), to: spine, radius: 0.13, mass: 11 });
    segs.push({ bone: 'Spine', from: spine, to: neck, radius: 0.14, mass: 28, parent: 'Hips', joint: 'ball' });
    const headTop = head.clone().addScaledVector(head.clone().sub(neck).normalize(), 0.2);
    segs.push({ bone: 'Head', from: head, to: headTop, radius: 0.1, mass: 5, parent: 'Spine', joint: 'ball' });
    for (const side of ['Left', 'Right'] as const) {
      const sh = P(`${side}Arm`);
      const el = P(`${side}ForeArm`);
      const wr = P(`${side}Hand`);
      const tip = wr.clone().addScaledVector(wr.clone().sub(el).normalize(), 0.14);
      const ua = el.clone().sub(sh).normalize();
      const fa = tip.clone().sub(el).normalize();
      segs.push({ bone: `${side}Arm`, from: sh, to: el, radius: 0.048, mass: 2.4, parent: 'Spine', joint: 'ball' });
      segs.push({
        bone: `${side}ForeArm`,
        from: el,
        to: tip,
        radius: 0.042,
        mass: 1.8,
        parent: `${side}Arm`,
        joint: 'hinge',
        hingeAxis: hinge(ua, fa, new THREE.Vector3().crossVectors(ua, fwd).normalize()),
        bend: ua.angleTo(fa),
        maxBend: 2.5,
      });
      const hip = P(`${side}UpLeg`);
      const kn = P(`${side}Leg`);
      const an = P(`${side}Foot`);
      const th = kn.clone().sub(hip).normalize();
      const sn = an.clone().sub(kn).normalize();
      segs.push({ bone: `${side}UpLeg`, from: hip, to: kn, radius: 0.075, mass: 9, parent: 'Hips', joint: 'ball' });
      segs.push({
        bone: `${side}Leg`,
        from: kn,
        to: an.clone().add(new THREE.Vector3(0, -0.06, 0)),
        radius: 0.055,
        mass: 5,
        parent: `${side}UpLeg`,
        joint: 'hinge',
        hingeAxis: hinge(th, sn, left),
        bend: th.angleTo(sn),
        maxBend: 2.4,
      });
    }
    // Bone-to-body offsets: every body starts in frameQ.
    const inv = frameQ.clone().invert();
    for (const n of RAGDOLL_BONES) {
      const bone = this.bones.get(n);
      if (bone) this.rdOffset.set(n, inv.clone().multiply(bone.getWorldQuaternion(new THREE.Quaternion())));
    }
    // Whatever was playing stops: the ragdoll is the body now.
    if (this.shot) this.shot.a.setEffectiveWeight(0);
    if (this.upperShot) this.upperShot.a.setEffectiveWeight(0);
    this.shot = this.upperShot = null;
    return { segs, frameQ };
  }

  /** Copies the ragdoll's bodies onto the bones (parents first). */
  private applyRagdoll(rd: RagdollReader) {
    this.root.rotation.set(0, 0, 0);
    this.root.position.y = 0;
    this.root.scale.copy(this.baseScale);
    for (const bone of this.boneOrder) {
      const off = this.rdOffset.get(bone.name);
      const part = off ? rd.part(bone.name) : null;
      if (!part || !bone.parent) continue;
      bone.parent.getWorldQuaternion(_q);
      bone.quaternion.copy(_q.invert()).multiply(_q2.copy(part.q).multiply(off!));
      if (bone.name === 'Hips') bone.position.copy(bone.parent.worldToLocal(_v.copy(part.pos)));
      bone.updateMatrixWorld(true);
    }
  }

  /** Off the floor: the recorded get-up for how he landed (on his back or his front), blended in from that pose. */
  private beginGetup() {
    const hips = this.bones.get('Hips');
    const neck = this.bones.get('Neck');
    const lUp = this.bones.get('LeftUpLeg');
    const rUp = this.bones.get('RightUpLeg');
    let onBack = true;
    if (hips && neck && lUp && rUp) {
      const sp = this.P('Neck').sub(this.P('Hips')).normalize();
      const lr = this.P('LeftUpLeg').sub(this.P('RightUpLeg'));
      // His front: (left - right) x up-the-spine points forward out of the chest.
      onBack = new THREE.Vector3().crossVectors(lr, sp).y > 0;
    }
    this.getupFrom.clear();
    for (const bone of this.boneOrder) this.getupFrom.set(bone, bone.quaternion.clone());
    if (hips) this.getupHips.copy(hips.position);
    this.getupW = 0;
    // The recorded get-ups are slow (6-9 s with a lie-down first): start where he begins to move, played quicker.
    if (onBack) this.startShot('GetUpBack', { from: 1.6, end: 6.2, rate: 1.7, fadeIn: 0.01, fadeOut: 0.4 });
    else this.startShot('GetUpFront', { from: 3.0, end: 8.6, rate: 1.9, fadeIn: 0.01, fadeOut: 0.4 });
  }

  public dispose() {
    this.mixer.stopAllAction();
    this.materials.forEach((m) => m.dispose());
    this.printTex?.dispose();
    this.root.removeFromParent();
  }
}

function approach(v: number, target: number, rate: number, dt: number) {
  return v + (target - v) * Math.min(1, rate * dt);
}

function smooth(x: number) {
  const t = THREE.MathUtils.clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
}

/** The moment of contact in a kick clip: the fastest swing of either thigh. */
function contactTime(clip: THREE.AnimationClip): number {
  let best = { v: -1, t: clip.duration * 0.5 };
  for (const tr of clip.tracks) {
    if (!/(Left|Right)UpLeg\.quaternion$/.test(tr.name)) continue;
    const times = tr.times;
    const vals = tr.values;
    for (let i = 1; i < times.length; i++) {
      const dot = Math.abs(
        vals[i * 4]! * vals[i * 4 - 4]! +
          vals[i * 4 + 1]! * vals[i * 4 - 3]! +
          vals[i * 4 + 2]! * vals[i * 4 - 2]! +
          vals[i * 4 + 3]! * vals[i * 4 - 1]!,
      );
      const ang = (2 * Math.acos(Math.min(1, dot))) / Math.max(1e-4, times[i]! - times[i - 1]!);
      if (ang > best.v) best = { v: ang, t: times[i]! };
    }
  }
  return best.t;
}

/** Name over number, as printed on the back of the shirt (white on transparent, tinted by the shader). */
function makePrint(name: string, number: number, text: string, shirt: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 256;
  const g = cv.getContext('2d');
  if (!g) return null;
  // The kit's text colour, unless it would vanish on the shirt.
  const tc = new THREE.Color(text);
  const sc = new THREE.Color(shirt);
  const lum = (c: THREE.Color) => 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
  const ink = Math.abs(lum(tc) - lum(sc)) > 0.25 ? tc : lum(sc) > 0.5 ? new THREE.Color('#111111') : new THREE.Color('#ffffff');
  g.fillStyle = '#' + ink.getHexString();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const surname = (name.split(' ').slice(-1)[0] ?? '').toUpperCase();
  let fs = 34;
  g.font = `700 ${fs}px "Arial Narrow", Arial, sans-serif`;
  while (fs > 18 && g.measureText(surname).width > 230) {
    fs -= 2;
    g.font = `700 ${fs}px "Arial Narrow", Arial, sans-serif`;
  }
  g.fillText(surname, 128, 30);
  g.font = `800 170px "Arial Narrow", Arial, sans-serif`;
  g.fillText(String(number), 128, 158);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * The Meshy players wear a red shirt with yellow shorts and socks. Which texels are kit and which are skin is baked
 * into a mask (public/assets/models/players/<body>_kit.png: red = shirt, green = shorts and socks, blue = skin; made
 * from the texture by colour). Kit texels are repainted in the club's kit and skin in his own tone, keeping their
 * light and shade (folds, seams, the face). Below the knee is socks, above it shorts: told apart by bind-pose height.
 * The name and number are printed on the back of the shirt, placed from the skeleton's bind pose.
 */
function kitMaterial(
  mesh: THREE.SkinnedMesh,
  bones: Map<string, THREE.Bone>,
  kit: RigKit,
  body: MocapBody,
  print: THREE.Texture | null,
) {
  const src = mesh.material as THREE.MeshStandardMaterial;
  const m = src.clone();
  const geo = mesh.geometry;
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const size = bb.getSize(new THREE.Vector3());
  // The height axis: the longest side of the bind-pose box.
  const ax = size.x >= size.y && size.x >= size.z ? 0 : size.y >= size.z ? 1 : 2;
  const up = new THREE.Vector3().setComponent(ax, 1);
  const lo = bb.min.getComponent(ax);
  const hi = bb.max.getComponent(ax);
  // Bones in the mesh's own (bind) space, from the skeleton's inverse bind matrices.
  const inBind = (n: string) => {
    const i = mesh.skeleton?.bones.findIndex((b) => b.name === n) ?? -1;
    if (i < 0 || !bones.has(n)) return null;
    const mat = mesh.skeleton.boneInverses[i]!.clone().invert();
    return new THREE.Vector3().setFromMatrixPosition(mat).applyMatrix4(mesh.bindMatrixInverse);
  };
  const hips = inBind('Hips');
  const lSh = inBind('LeftArm');
  const rSh = inBind('RightArm');
  const foot = inBind('LeftFoot');
  const toe = inBind('LeftToeBase');
  const fwd = new THREE.Vector3(0, 0, 1);
  if (foot && toe) {
    fwd.subVectors(toe, foot).addScaledVector(up, -toe.clone().sub(foot).dot(up)).normalize();
  }
  const right = new THREE.Vector3().crossVectors(fwd, up).normalize();
  // The hands, past each wrist along the forearm: the texture's colour mask misses most of them (pale palms), so they
  // are repainted from the skeleton instead. Not a keeper's gloves.
  const wrist = (side: string) => {
    const w = inBind(`${side}Hand`);
    const e = inBind(`${side}ForeArm`);
    if (!w || !e) return { p: new THREE.Vector3(), d: new THREE.Vector3(0, 0, 0) };
    // d: along the forearm, its length the forearm's (bind units vary by model).
    return { p: w, d: w.clone().sub(e) };
  };
  const wl = wrist('Left');
  const wr = wrist('Right');
  const hands = !body.gloves && wl.d.lengthSq() > 0 && wr.d.lengthSq() > 0 ? 1 : 0;
  // Print box on the back: across the shoulders' width, from the small of the back to just under the collar.
  const shH = lSh && rSh ? (lSh.dot(up) + rSh.dot(up)) / 2 : lo + (hi - lo) * 0.82;
  const hpH = hips ? hips.dot(up) : lo + (hi - lo) * 0.55;
  const halfW = lSh && rSh ? lSh.distanceTo(rSh) * 0.34 : 0.13;
  const centre = lSh && rSh ? lSh.clone().add(rSh).multiplyScalar(0.5).dot(right) : 0;
  // Tracksuit lines (bind-space heights): the collar halfway up the neck, the jacket's hem just over the hips.
  const head = inBind('Head');
  const torso = Math.max(1e-4, shH - hpH);
  const collar = head ? shH + (head.dot(up) - shH) * 0.62 : shH + torso * 0.12;
  const u = {
    uShirt: { value: new THREE.Color(kit.shirt) },
    uShorts: { value: new THREE.Color(kit.shorts) },
    uSocks: { value: new THREE.Color(kit.socks) },
    uSkin: { value: new THREE.Color(kit.skin) },
    uSkinRef: { value: body.skinLum },
    uKitRef: { value: new THREE.Vector2(...(body.kitLum ?? [0.106, 0.34])) },
    uAxis: { value: up },
    uFwd: { value: fwd },
    uRight: { value: right },
    uKitMask: { value: body.mask },
    uKnee: { value: lo + (hi - lo) * 0.3 },
    uPrint: { value: print },
    uPrintOn: { value: print ? 1 : 0 },
    // x: half width, y: centre across, z: bottom, w: top (bind-space heights).
    uPrintBox: {
      value: new THREE.Vector4(halfW, centre, hpH + (shH - hpH) * 0.22, shH - (shH - hpH) * 0.08),
    },
    uMirror: { value: 0 },
    uWristL: { value: wl.p },
    uWristR: { value: wr.p },
    uArmL: { value: wl.d },
    uArmR: { value: wr.d },
    uHands: { value: hands },
    uTrack: { value: 0 },
    uTrackBody: { value: new THREE.Color('#1b2230') },
    uTrackTrim: { value: new THREE.Color('#ffffff') },
    // x: collar, y: hem, z: torso length, w: centre across (bind space).
    uTrackLines: { value: new THREE.Vector4(collar, hpH + torso * 0.1, torso, centre) },
  };
  if (!body.mask) return { mat: m, uniforms: u as Record<string, THREE.IUniform> };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBP;\nvarying vec3 vBN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBP = position; vBN = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uShirt; uniform vec3 uShorts; uniform vec3 uSocks; uniform vec3 uSkin; uniform float uSkinRef; uniform vec2 uKitRef;
uniform vec3 uAxis; uniform vec3 uFwd; uniform vec3 uRight; uniform float uKnee;
uniform sampler2D uKitMask; uniform sampler2D uPrint; uniform float uPrintOn; uniform vec4 uPrintBox; uniform float uMirror;
uniform vec3 uWristL; uniform vec3 uWristR; uniform vec3 uArmL; uniform vec3 uArmR; uniform float uHands;
uniform float uTrack; uniform vec3 uTrackBody; uniform vec3 uTrackTrim; uniform vec4 uTrackLines;
varying vec3 vBP; varying vec3 vBN;`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{
  vec3 km = texture2D(uKitMask, vMapUv).rgb;
  vec3 c = diffuseColor.rgb;
  // Light and shade of each part relative to its own mid tone (linear light: red shirt ~0.106, yellow ~0.34).
  float lum = dot(c, vec3(0.299, 0.587, 0.114));
  float h = dot(vBP, uAxis);
  vec3 low = h < uKnee ? uSocks : uShorts;
  c = mix(c, uShirt * clamp(lum / uKitRef.x, 0.0, 2.2), km.r);
  c = mix(c, low * clamp(lum / uKitRef.y, 0.0, 2.2), km.g);
  // Past each wrist (in forearm lengths), within a forearm's length of it.
  vec3 dl = vBP - uWristL; vec3 dr = vBP - uWristR;
  float fl2 = dot(uArmL, uArmL); float fr2 = dot(uArmR, uArmR);
  // Along the forearm's line past the wrist (in forearm lengths) and close to that line: the hand, not the thigh
  // or shorts it hangs beside in the rest pose.
  float al = dot(dl, uArmL) / fl2; float ar = dot(dr, uArmR) / fr2;
  float pl = length(dl - uArmL * al) / sqrt(fl2); float pr = length(dr - uArmR * ar) / sqrt(fr2);
  float hand = uHands * max(
    smoothstep(0.04, 0.1, al) * (1.0 - smoothstep(0.8, 0.95, al)) * (1.0 - smoothstep(0.28, 0.36, pl)),
    smoothstep(0.04, 0.1, ar) * (1.0 - smoothstep(0.8, 0.95, ar)) * (1.0 - smoothstep(0.28, 0.36, pr)));
  c = mix(c, uSkin * clamp(lum / uSkinRef, 0.0, 1.8), km.b * 0.9);
  // The texture's palms are far paler than its arms: keep the hands' shading but squash it toward his tone.
  c = mix(c, uSkin * clamp(pow(lum / uSkinRef, 0.3), 0.75, 1.12), hand * 0.95);
  if (uTrack > 0.5) {
    // Everything the kit mask covers (shirt, shorts, socks, the arms' and neck's skin) under the collar, bar the hands.
    float cloth = max(km.r, max(km.g, km.b)) * (1.0 - smoothstep(0.3, 0.6, hand)) * step(h, uTrackLines.x);
    if (uTrack > 1.5) cloth *= step(uTrackLines.y, h);
    // Light and shade from whatever was painted there, each against its own mid tone, eased (tracksuits are matt).
    float wsum = km.r + km.g + km.b + 1e-3;
    float sh = (km.r * lum / uKitRef.x + km.g * lum / uKitRef.y + km.b * lum / uSkinRef) / wsum;
    sh = clamp(pow(sh, 0.7), 0.5, 1.35);
    vec3 n = normalize(vBN);
    float across = dot(vBP, uRight) - uTrackLines.w;
    float T = uTrackLines.z;
    // Piping down the outside of each leg, the collar band and the front zip, in the trim colour.
    float piping = step(h, uTrackLines.y) * step(0.0, across * dot(n, uRight)) * smoothstep(0.95, 0.985, abs(dot(n, uRight)));
    float band = step(uTrackLines.x - T * 0.035, h);
    float zip = step(uTrackLines.y, h) * step(abs(across), T * 0.012) * step(0.55, dot(n, uFwd)) * 0.7;
    vec3 suit = mix(uTrackBody, uTrackTrim, max(piping, max(band, zip)));
    c = mix(c, suit * sh, cloth);
  }
  if (uPrintOn > 0.5 && km.r > 0.5 && dot(normalize(vBN), uFwd) < -0.3) {
    float across = (dot(vBP, uRight) - uPrintBox.y) / uPrintBox.x;
    if (uMirror > 0.5) across = -across;
    vec2 p = vec2(0.5 + 0.5 * across, (h - uPrintBox.z) / (uPrintBox.w - uPrintBox.z));
    if (p.x > 0.0 && p.x < 1.0 && p.y > 0.0 && p.y < 1.0) {
      vec4 pr = texture2D(uPrint, vec2(p.x, p.y));
      c = mix(c, pr.rgb * clamp(lum / uKitRef.x, 0.5, 1.3), pr.a);
    }
  }
  diffuseColor.rgb = c;
}`,
      );
  };
  m.customProgramCacheKey = () => 'mocap-kit-8';
  return { mat: m, uniforms: u as Record<string, THREE.IUniform> };
}
