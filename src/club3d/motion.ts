// SPEC §14.11.1 People in motion: a layer over the clips so a person reads as alive, not as a clip on a loop.
// - Locomotion: Idle / Walk / Run blended by the speed he really moves at (measured from his position each frame),
//   the legs' cycle matched to that speed (each clip's own stride, measured from the clip on load), the clips kept in
//   step so the blend never crosses his feet.
// - Life: visible breathing (faster and deeper after a jog, settling over half a minute), a slow weight shift while
//   standing, glances around now and then, the head turning to what he can use (lookAt), leaning into turns, a lean
//   forward as he sets off and back as he pulls up.
// Offsets are applied in his own frame (forward +Z, up +Y, his left +X) and converted into each bone's parent space,
// so they read the same whatever the rig's bone axes are. Each bone is restored before the mixer runs, so nothing
// accumulates even on a bone a clip doesn't key.
import * as THREE from 'three';

export const LOCO_CLIPS = new Set(['Idle', 'Walk', 'QuickWalk', 'Run']);
/** Motion-capture gestures (Meshy library) he plays now and then while standing: one at a time, over the Idle. */
export const GESTURE_CLIPS = new Set(['LookAround', 'ScratchHead', 'HandOnHip', 'RubHands', 'TalkOpen', 'Listen', 'Agree']);
/** Gestures for anywhere without a list of its own (PersonMotion.fidgets). */
export const DEFAULT_FIDGETS = ['LookAround', 'HandOnHip', 'ScratchHead', 'RubHands'];

/** Gait of an in-place locomotion clip: ground speed (m/s, how fast the planted foot slides back, median), how many
 * stride cycles the clip holds, and where in a cycle (0..1) the left foot comes down, so clips can be kept in step. */
export interface Gait {
  speed: number;
  cycles: number;
  phase0: number;
}

export function measureClipSpeed(root: THREE.Object3D, clip: THREE.AnimationClip): number {
  return measureGait(root, clip).speed;
}

export function measureGait(root: THREE.Object3D, clip: THREE.AnimationClip): Gait {
  const left = root.getObjectByName('LeftFoot');
  const right = root.getObjectByName('RightFoot');
  if (!left || !right) return { speed: 0, cycles: 1, phase0: 0 };
  const mixer = new THREE.AnimationMixer(root);
  const action = mixer.clipAction(clip);
  action.play();
  const n = 120;
  const downs: number[] = [];
  const dt = clip.duration / n;
  const l = new THREE.Vector3();
  const r = new THREE.Vector3();
  const speeds: number[] = [];
  let prev: { leftDown: boolean; p: THREE.Vector3 } | null = null;
  for (let i = 0; i <= n; i++) {
    action.time = i * dt;
    mixer.update(0);
    root.updateMatrixWorld(true);
    left.getWorldPosition(l);
    right.getWorldPosition(r);
    const leftDown = l.y < r.y;
    if (prev && leftDown && !prev.leftDown) downs.push(i / n);
    const p = (leftDown ? l : r).clone();
    if (prev && prev.leftDown === leftDown) speeds.push(Math.hypot(p.x - prev.p.x, p.z - prev.p.z) / dt);
    prev = { leftDown, p };
  }
  action.stop();
  mixer.uncacheRoot(root);
  speeds.sort((a, b) => a - b);
  const cycles = Math.max(1, downs.length);
  const phase0 = ((downs[0] ?? 0) * cycles) % 1;
  return { speed: speeds[speeds.length >> 1] ?? 0, cycles, phase0 };
}

const DEG = Math.PI / 180;
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

/** Bones the layer moves, root to tip (the order matters: each offset is taken in the pose its parent now has). */
const LAYER_BONES = [
  'Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'RightShoulder',
  'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand',
] as const;
type LayerBone = (typeof LAYER_BONES)[number];

const smooth = (cur: number, target: number, rate: number, dt: number) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class PersonMotion {
  private bones = new Map<LayerBone, { bone: THREE.Object3D; saved: THREE.Quaternion }>();
  private actions: Map<string, THREE.AnimationAction>;
  private gaits = new Map<string, Gait>();
  /** Gestures he may play while standing here (ClubScene sets them per room). Empty: none. */
  public fidgets: string[] = DEFAULT_FIDGETS;
  private gest: { name: string; action: THREE.AnimationAction; w: number } | null = null;
  private gestWait = 5 + Math.random() * 5;
  private lastGest = '';
  /** True while Idle/Walk/Run are blended by speed; false while a one-off clip (Sit, SitDown, StandUp) holds him. */
  private loco = true;
  private locoW = 1;
  private lastPos = new THREE.Vector3();
  private lastYaw = 0;
  private hasLast = false;
  private speed = 0;
  private accel = 0;
  private yawRate = 0;
  /** How out of breath (0..1): rises while he runs, settles over half a minute. */
  public exertion = 0;
  private time = Math.random() * 100;
  private breathPhase = Math.random() * Math.PI * 2;
  // Glances: where his head is turned now and where it is going.
  private glance = { yaw: 0, pitch: 0, toYaw: 0, toPitch: 0, next: 2 + Math.random() * 4 };
  private look = { yaw: 0, pitch: 0 };
  /** A world point he turns his head to (a thing he can use), or null. */
  public lookAt: THREE.Vector3 | null = null;
  public seated = false;
  public grip: { hand: 'Left' | 'Right'; point: THREE.Vector3; weight: number } | null = null;

  constructor(
    private group: THREE.Object3D,
    model: THREE.Object3D,
    actions: Map<string, THREE.AnimationAction>,
    clips: THREE.AnimationClip[],
  ) {
    this.actions = actions;
    for (const name of LAYER_BONES) {
      const bone = model.getObjectByName(name);
      if (bone) this.bones.set(name, { bone, saved: bone.quaternion.clone() });
    }
    const fallback: Record<string, number> = { Walk: 1.45, QuickWalk: 2.2, Run: 3.1 };
    for (const n of ['Walk', 'QuickWalk', 'Run']) {
      const c = clips.find((k) => k.name === n);
      if (!c) continue;
      const g = measureGait(model, c);
      if (!g.speed) g.speed = fallback[n] ?? 1.45;
      this.gaits.set(n, g);
    }
    for (const n of GESTURE_CLIPS) {
      const a = actions.get(n);
      if (!a) continue;
      a.setLoop(THREE.LoopOnce, 1);
      a.clampWhenFinished = false;
      a.timeScale = 1;
    }
    for (const n of LOCO_CLIPS) {
      const a = actions.get(n);
      if (!a) continue;
      a.setLoop(THREE.LoopRepeat, Infinity);
      a.enabled = true;
      a.setEffectiveWeight(n === 'Idle' ? 1 : 0);
      a.play();
    }
  }

  /** Back to speed-blended Idle/Walk/Run (from a seat): fade the one-off clips out over `fade` s. */
  public enterLoco(fade = 0.3) {
    if (this.loco) return;
    this.loco = true;
    this.locoW = 0;
    for (const [n, a] of this.actions) {
      if (LOCO_CLIPS.has(n)) {
        a.stopFading();
        a.enabled = true;
        a.setLoop(THREE.LoopRepeat, Infinity);
        a.play();
      } else if (a.enabled && a.getEffectiveWeight() > 0) a.fadeOut(fade); // incl. a finished SitDown/StandUp held
    }
    this.fadeRate = 1 / Math.max(0.01, fade);
  }

  /** A one-off clip takes over (PeopleManager fades it in): the loco clips fade out. */
  public leaveLoco(fade = 0.25) {
    if (!this.loco) return;
    this.loco = false;
    if (this.gest) {
      this.gest.action.fadeOut(fade);
      this.gest = null;
    }
    for (const n of LOCO_CLIPS) {
      const a = this.actions.get(n);
      if (a?.isRunning()) a.fadeOut(fade);
    }
  }

  private fadeRate = 4;

  /** Before the mixer runs: put the layer's bones back to the clip's pose of last frame. */
  public beforeMixer() {
    for (const b of this.bones.values()) b.bone.quaternion.copy(b.saved);
  }

  /** Measure his motion and set the loco blend (before the mixer runs). */
  public update(dt: number) {
    if (dt <= 0) return;
    this.time += dt;
    const p = this.group.getWorldPosition(new THREE.Vector3());
    const yaw = this.group.rotation.y;
    let v = 0;
    let w = 0;
    if (this.hasLast) {
      const d = Math.hypot(p.x - this.lastPos.x, p.z - this.lastPos.z);
      // A jump (a skipped walk, a new room) is a teleport, not a sprint.
      v = d > 1.5 ? 0 : d / dt;
      let dy = yaw - this.lastYaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      w = Math.abs(dy) > 1.2 ? 0 : dy / dt;
    }
    this.lastPos.copy(p);
    this.lastYaw = yaw;
    this.hasLast = true;
    if (this.seated) v = 0;
    const prevSpeed = this.speed;
    this.speed = smooth(this.speed, v, 14, dt);
    this.accel = smooth(this.accel, (this.speed - prevSpeed) / dt, 6, dt);
    this.yawRate = smooth(this.yawRate, w, 8, dt);
    // Out of breath after a jog; it settles over half a minute.
    this.exertion = Math.min(1, Math.max(0, this.exertion + (this.speed > 2.6 ? dt / 10 : -dt / 30)));

    if (!this.loco) return;
    this.locoW = Math.min(1, this.locoW + dt * this.fadeRate);
    // Loco clips must always be looping and live: a stray fade-out or a finished one-shot setting once stopped the
    // Run mid-sprint (he slid on, frozen). Put any that has dropped out straight back.
    for (const n of LOCO_CLIPS) {
      const a = this.actions.get(n);
      if (!a) continue;
      if (a.loop !== THREE.LoopRepeat) a.setLoop(THREE.LoopRepeat, Infinity);
      a.clampWhenFinished = false;
      a.paused = false;
      if (!a.isRunning()) {
        a.stopFading();
        a.enabled = true;
        a.play();
      }
    }
    // Short shuffling steps during a pivot.
    const s = Math.max(this.speed, Math.min(0.34, Math.abs(this.yawRate) * 0.09));
    const moving = smoothstep(0.08, 0.6, s);
    const hasQuick = this.gaits.has('QuickWalk');
    // Walk up to a stroll, QuickWalk for a brisk walk (his own pace between rooms), Run only when asked to hurry.
    const quick = hasQuick ? smoothstep(1.6, 1.95, s) : 0;
    const running = smoothstep(2.2, 2.95, s);
    const g = this.updateGesture(dt, s);
    const keep = (1 - g) * this.locoW;
    const weights: [string, number][] = [
      ['Walk', moving * (1 - quick) * (1 - running)],
      ['QuickWalk', moving * quick * (1 - running)],
      ['Run', moving * running],
    ];
    this.actions.get('Idle')?.setEffectiveWeight((1 - moving) * keep);
    // One cycle rate for all, from the blended stride, and all on one phase, so the blend never crosses his feet.
    let stride = 0;
    let wsum = 0;
    for (const [n, w] of weights) {
      const a = this.actions.get(n);
      const gait = this.gaits.get(n);
      if (!a || !gait) continue;
      a.setEffectiveWeight(w * keep);
      stride += (w + 1e-4) * gait.speed * (a.getClip().duration / gait.cycles);
      wsum += w + 1e-4;
    }
    if (wsum > 0) {
      stride /= wsum;
      const cyclesPerSec = Math.max(0.55, Math.min(2.4, Math.max(s, 0.4) / stride));
      // The heaviest clip leads; the others are put on its step (each clip's own left-foot-down point lined up).
      let lead: { a: THREE.AnimationAction; g: Gait; w: number } | null = null;
      for (const [n, w] of weights) {
        const a = this.actions.get(n);
        const gait = this.gaits.get(n);
        if (!a || !gait) continue;
        a.timeScale = (cyclesPerSec * a.getClip().duration) / gait.cycles;
        if (!lead || w > lead.w) lead = { a, g: gait, w };
      }
      if (lead) {
        const lc = ((lead.a.time / lead.a.getClip().duration) * lead.g.cycles) % 1;
        const step = (lc - lead.g.phase0 + 1) % 1;
        for (const [n] of weights) {
          const a = this.actions.get(n);
          const gait = this.gaits.get(n);
          if (!a || !gait || a === lead.a) continue;
          a.time = (((step + gait.phase0) % 1) / gait.cycles) * a.getClip().duration;
        }
      }
    }
  }

  /** A gesture now and then while he stands: wait, play one through, ease back to the Idle. Returns its weight. */
  private updateGesture(dt: number, s: number): number {
    const still = s < 0.06 && !this.seated && !this.grip;
    const cur = this.gest;
    if (cur) {
      const a = cur.action;
      const left = a.getClip().duration - a.time;
      const hurry = s > 0.15;
      const ending = hurry || left < 0.8 || !a.enabled;
      cur.w = ending ? Math.max(0, cur.w - dt / (hurry ? 0.25 : 0.8)) : Math.min(1, cur.w + dt / 0.6);
      a.setEffectiveWeight(cur.w * this.locoW);
      if (ending && cur.w <= 0) {
        a.stop();
        this.gest = null;
        this.gestWait = 7 + Math.random() * 9;
      }
      return cur.w;
    }
    if (!still) {
      this.gestWait = Math.max(this.gestWait, 3);
      return 0;
    }
    this.gestWait -= dt;
    if (this.gestWait > 0) return 0;
    const pool = this.fidgets.filter((n) => n !== this.lastGest && this.actions.has(n));
    if (!pool.length) {
      this.gestWait = 5;
      return 0;
    }
    const name = pool[Math.floor(Math.random() * pool.length)] ?? pool[0]!;
    const action = this.actions.get(name)!;
    action.reset();
    action.setLoop(THREE.LoopOnce, 1);
    action.timeScale = 1;
    action.setEffectiveWeight(0);
    action.play();
    this.gest = { name, action, w: 0 };
    this.lastGest = name;
    return 0;
  }

  /** Start a gesture now (a reaction), if he stands still and isn't already in one. True if it started. */
  public playGesture(name: string): boolean {
    if (this.gest || this.seated || !this.loco || this.speed > 0.06 || !this.actions.has(name)) return false;
    const action = this.actions.get(name)!;
    action.reset();
    action.setLoop(THREE.LoopOnce, 1);
    action.timeScale = 1;
    action.setEffectiveWeight(0);
    action.play();
    this.gest = { name, action, w: 0 };
    this.lastGest = name;
    return true;
  }

  /** How far into a gesture he is (0: none, 1: fully in it): arm corrections ease off by this. */
  public get gestureWeight(): number {
    return this.gest?.w ?? 0;
  }

  /** Walking speed now (m/s, eased). */
  public get currentSpeed(): number {
    return this.speed;
  }

  /** The gesture playing now (for tests and the dev bench), or null. */
  public get gesture(): string | null {
    return this.gest?.name ?? null;
  }

  /** After the mixer: remember the clip pose, then lay the life on top. */
  public afterMixer(dt: number) {
    for (const b of this.bones.values()) b.saved.copy(b.bone.quaternion);
    const s = this.speed;
    // A gesture carries its own head and hips: the layer's glances and sway step back while it plays.
    const gw = this.gest?.w ?? 0;
    const still = (1 - smoothstep(0.05, 0.5, s)) * (this.seated ? 0 : 1) * (1 - gw);

    // Breathing: ~13 a minute at rest, ~30 after a jog, deeper too. Inhale lifts the chest and shoulders.
    const rate = THREE.MathUtils.lerp(0.22, 0.5, this.exertion);
    this.breathPhase += dt * rate * Math.PI * 2;
    const inhale = 0.5 - 0.5 * Math.cos(this.breathPhase); // 0..1
    const breath = inhale * THREE.MathUtils.lerp(1, 2.4, this.exertion);
    // Bent a touch at the waist when blown, hands-on-hips style recovery read.
    const blown = this.exertion * still;

    // Weight shift while standing: the Idle clip carries the real one (weight on one leg, moving across every ~6 s,
    // feet planted); this only keeps the hips from ever being dead still. The chest counters so the head stays level.
    const sway = (Math.sin(this.time * 0.85) * 0.6 + Math.sin(this.time * 0.37 + 1.3) * 0.4) * 0.35;

    // Glances: every few seconds while standing (or seated), he looks somewhere else for a moment.
    const g = this.glance;
    g.next -= dt;
    if (g.next <= 0) {
      const back = Math.abs(g.toYaw) > 0.05 && Math.random() < 0.6;
      g.toYaw = back ? 0 : (Math.random() * 2 - 1) * 38 * DEG;
      g.toPitch = back ? 0 : (Math.random() * 2 - 1) * 8 * DEG - 2 * DEG;
      g.next = back ? 2.5 + Math.random() * 5 : 1.2 + Math.random() * 2.2;
    }
    const glanceOn = Math.max(still, this.seated ? 1 : 0);
    g.yaw = smooth(g.yaw, g.toYaw * glanceOn, 5, dt);
    g.pitch = smooth(g.pitch, g.toPitch * glanceOn, 5, dt);

    // Looking at a thing he can use (overrides a glance), and the head leading a turn.
    let lookYaw = 0;
    let lookPitch = 0;
    if (this.lookAt) {
      const from = this.group.getWorldPosition(new THREE.Vector3());
      from.y += this.seated ? 1.2 : 1.65;
      const to = this.lookAt.clone().sub(from);
      const local = Math.atan2(to.x, to.z) - this.group.rotation.y;
      const ly = Math.atan2(Math.sin(local), Math.cos(local));
      if (Math.abs(ly) < 110 * DEG) {
        lookYaw = THREE.MathUtils.clamp(ly, -70 * DEG, 70 * DEG);
        lookPitch = THREE.MathUtils.clamp(Math.atan2(-to.y, Math.hypot(to.x, to.z)), -25 * DEG, 30 * DEG);
      }
    }
    const lead = THREE.MathUtils.clamp(this.yawRate * 0.18, -25 * DEG, 25 * DEG);
    const wantYaw = this.lookAt && lookYaw ? lookYaw : g.yaw;
    const wantPitch = this.lookAt && lookYaw ? lookPitch : g.pitch;
    this.look.yaw = smooth(this.look.yaw, wantYaw, 6, dt);
    this.look.pitch = smooth(this.look.pitch, wantPitch, 6, dt);
    const headYaw = this.look.yaw + lead;

    // Leaning: into a turn (more the faster he goes), forward as he sets off, back as he pulls up.
    const turnLean = THREE.MathUtils.clamp(-this.yawRate * s * 2.2 * DEG, -9 * DEG, 9 * DEG);
    const accelLean = THREE.MathUtils.clamp(this.accel * 1.6 * DEG, -6 * DEG, 7 * DEG);

    const rot = (name: LayerBone, axis: THREE.Vector3, angle: number) => {
      if (Math.abs(angle) < 1e-5) return;
      const b = this.bones.get(name)?.bone;
      if (b) rotateInCharFrame(b, this.group, axis, angle);
    };
    rot('Spine', X, (this.grip?.weight ?? 0) * 18 * DEG);
    rot('Spine2', Y, lead * 0.32);
    rot('Hips', Z, sway * 1.6 * DEG * still + turnLean);
    rot('Spine', Z, -sway * 1.1 * DEG * still - turnLean * 0.35);
    rot('Spine', X, accelLean + blown * 6 * DEG);
    rot('Spine1', X, -breath * 0.9 * DEG);
    rot('Spine2', X, -breath * 1.6 * DEG);
    rot('LeftShoulder', Z, breath * 1.8 * DEG);
    rot('RightShoulder', Z, -breath * 1.8 * DEG);
    rot('Neck', Y, headYaw * 0.4);
    rot('Neck', X, this.look.pitch * 0.4 - blown * 3 * DEG);
    rot('Head', Y, headYaw * 0.6);
    rot('Head', X, this.look.pitch * 0.6 + breath * 0.6 * DEG);
    if (this.grip) this.reachTo(this.grip);
  }

  /** Solve one arm so the palm reaches `point` (world), blended by `weight`: a chair back, a camera's pan bar. */
  public reachTo({ hand, point, weight }: NonNullable<PersonMotion['grip']>) {
    const arm = this.bones.get(`${hand}Arm`)?.bone;
    const fore = this.bones.get(`${hand}ForeArm`)?.bone;
    const wrist = this.bones.get(`${hand}Hand`)?.bone;
    if (!arm || !fore || !wrist || !weight) return;
    const shoulder = arm.getWorldPosition(new THREE.Vector3());
    const elbow = fore.getWorldPosition(new THREE.Vector3());
    const palm = wrist.localToWorld(new THREE.Vector3(0, 0.09, 0));
    const a = shoulder.distanceTo(elbow);
    const b = elbow.distanceTo(palm);
    const dir = point.clone().sub(shoulder);
    const d = THREE.MathUtils.clamp(dir.length(), Math.abs(a - b) + 0.001, a + b - 0.001);
    dir.normalize();
    const along = (a * a + d * d - b * b) / (2 * d);
    const bend = new THREE.Vector3(0, -1, 0).projectOnPlane(dir).normalize();
    const upper = dir.clone().multiplyScalar(along).addScaledVector(bend, Math.sqrt(Math.max(0, a * a - along * along)));
    const lower = dir.multiplyScalar(d).sub(upper);
    const aim = (bone: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) => {
      const inv = bone.parent!.getWorldQuaternion(new THREE.Quaternion()).invert();
      const delta = new THREE.Quaternion().setFromUnitVectors(
        from.normalize().applyQuaternion(inv), to.normalize().applyQuaternion(inv),
      );
      bone.quaternion.premultiply(new THREE.Quaternion().slerp(delta, weight));
    };
    aim(arm, elbow.sub(shoulder), upper);
    wrist.localToWorld(palm.set(0, 0.09, 0));
    aim(fore, palm.sub(fore.getWorldPosition(elbow)), lower);
  }
}

const _gq = new THREE.Quaternion();
const _pq = new THREE.Quaternion();
const _r = new THREE.Quaternion();
const _axis = new THREE.Vector3();

/** Rotate `bone` by `angle` about `axis` given in the person's own frame (forward +Z, up +Y, left +X). */
export function rotateInCharFrame(bone: THREE.Object3D, person: THREE.Object3D, axis: THREE.Vector3, angle: number) {
  person.getWorldQuaternion(_gq);
  _axis.copy(axis).applyQuaternion(_gq);
  _r.setFromAxisAngle(_axis, angle);
  if (bone.parent) bone.parent.getWorldQuaternion(_pq);
  else _pq.identity();
  // local' = P^-1 · R · P · local
  bone.quaternion.premultiply(_pq).premultiply(_r).premultiply(_pq.invert());
  bone.updateMatrixWorld(true);
}
