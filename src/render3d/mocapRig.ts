// A match player moved by recorded (motion-capture) clips instead of the procedural gait: the Meshy player built by
// tools/blender/build_match_player.py, with Meshy library moves. Locomotion is a blend tree, as broadcast football
// games do it: idle, walk, jog, run and sprint share one step phase, and the two clips either side of the player's
// speed are mixed, each played at the rate that matches his ground speed (so the feet don't skate). Backpedalling
// has its own clip. A kick is played as a one-shot lined up so the foot meets the ball at the director's contact
// time. On top: the body leans into turns and the head follows the ball.
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { cloneModelScene } from './modelLoader';
import type { RigInput, RigKit } from './playerRig';

/** Each locomotion clip and the ground speed (m/s) it was recorded at: one step cycle covers speed x duration. */
const LOCO: { clip: string; speed: number }[] = [
  { clip: 'Idle', speed: 0 },
  { clip: 'Walk', speed: 1.5 },
  { clip: 'Jog', speed: 3.4 },
  { clip: 'Run', speed: 5.4 },
  { clip: 'Sprint', speed: 7.4 },
];
const BACKPEDAL_SPEED = 1.6;
const KICK_FADE = 0.12;

type Bone = THREE.Bone | undefined;

export class MocapRig {
  public readonly root: THREE.Group;
  private mixer: THREE.AnimationMixer;
  private loco: { action: THREE.AnimationAction; speed: number; dur: number }[] = [];
  private back: THREE.AnimationAction | null = null;
  private kick: THREE.AnimationAction | null = null;
  private cheer: THREE.AnimationAction | null = null;
  /** Seconds into the kick clip where the foot meets the ball. */
  private kickContact = 0.5;
  private phase = 0;
  private wKick = 0;
  private wCheer = 0;
  private wBack = 0;
  private lastFacing: number | null = null;
  private lean = 0;
  private headYaw = 0;
  private bones: { hips: Bone; spine: Bone; head: Bone; neck: Bone };
  private readonly fwd = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly axisY = new THREE.Vector3(0, 1, 0);

  private materials: THREE.Material[] = [];

  constructor(
    gltf: GLTF,
    group: THREE.Group,
    kit: RigKit | undefined,
    kitMask: THREE.Texture | null,
    heightScale = 1,
    castShadow = true,
  ) {
    this.root = cloneModelScene(gltf) as THREE.Group;
    this.root.name = 'MocapRig';
    this.root.scale.setScalar(heightScale);
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = castShadow;
        m.receiveShadow = true;
        m.frustumCulled = false; // skinned bounds don't follow the pose
        if (kit) {
          m.material = kitMaterial(m.material as THREE.MeshStandardMaterial, m.geometry, kit, kitMask);
          this.materials.push(m.material);
        }
      }
    });
    const bone = (n: string) => this.root.getObjectByName(n) as THREE.Bone | undefined;
    this.bones = { hips: bone('Hips'), spine: bone('Spine1'), head: bone('Head'), neck: bone('Neck') };
    this.mixer = new THREE.AnimationMixer(this.root);
    const clip = (n: string) => gltf.animations.find((a) => a.name === n);
    for (const l of LOCO) {
      const c = clip(l.clip) ?? (l.clip === 'Run' ? clip('RunBasic') : undefined);
      if (!c) continue;
      const action = this.mixer.clipAction(c);
      action.play();
      action.setEffectiveTimeScale(0); // its time is set from the shared step phase
      action.setEffectiveWeight(0);
      this.loco.push({ action, speed: l.speed, dur: c.duration });
    }
    const one = (n: string, loop: boolean) => {
      const c = clip(n);
      if (!c) return null;
      const a = this.mixer.clipAction(c);
      a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
      a.clampWhenFinished = true;
      a.play();
      a.setEffectiveTimeScale(0);
      a.setEffectiveWeight(0);
      return a;
    };
    this.back = one('Backpedal', true);
    this.kick = one('Kick', false);
    this.cheer = one('Celebrate', true);
    const kc = clip('Kick');
    if (kc) this.kickContact = contactTime(kc);
    group.add(this.root);
  }

  public update(dt: number, inp: RigInput) {
    const s = inp.state;
    const vx = s.velocity.x;
    const vz = s.velocity.z;
    const speed = Math.hypot(vx, vz);
    // Forward component of his motion in his own frame (facing +Z rotated by facingAngle).
    this.fwd.set(Math.sin(s.facingAngle), 0, Math.cos(s.facingAngle));
    const along = speed > 0.05 ? (vx * this.fwd.x + vz * this.fwd.z) / speed : 1;
    const backing = along < -0.35 && speed < 3.2 ? 1 : 0;
    this.wBack = approach(this.wBack, backing, 6, dt);

    // The kick: on from just before contact until the follow-through ends.
    const kdt = s.kickDt;
    const kickOn = kdt !== undefined && !s.kickHigh && kdt > -this.kickContact && kdt < 0.55;
    this.wKick = approach(this.wKick, kickOn ? 1 : 0, 1 / KICK_FADE, dt);
    this.wCheer = approach(this.wCheer, s.isCelebrating && speed < 2.5 ? 1 : 0, 3, dt);

    // Locomotion blend: the two clips either side of his speed.
    let lo = 0;
    while (lo < this.loco.length - 2 && speed > this.loco[lo + 1]!.speed) lo++;
    const a = this.loco[lo];
    const b = this.loco[Math.min(lo + 1, this.loco.length - 1)];
    let t = 0;
    if (a && b && b.speed > a.speed) t = THREE.MathUtils.clamp((speed - a.speed) / (b.speed - a.speed), 0, 1);
    // Step rate: cycles per second that keep the feet planted, mixed between the two clips' own rates.
    const rate = (l: { speed: number; dur: number } | undefined) =>
      !l ? 0 : l.speed > 0 ? speed / (l.speed * l.dur) : 1 / l.dur;
    const cyc = (1 - t) * rate(a) + t * rate(b);
    this.phase = (this.phase + dt * (backing ? speed / (BACKPEDAL_SPEED * (this.back?.getClip().duration ?? 1)) : cyc)) % 1;

    const over = Math.max(this.wKick, this.wCheer);
    const locoShare = (1 - over) * (1 - this.wBack);
    this.loco.forEach((l, i) => {
      const w = i === lo ? 1 - t : i === lo + 1 ? t : 0;
      l.action.setEffectiveWeight(w * locoShare);
      l.action.time = this.phase * l.dur;
    });
    if (this.back) {
      this.back.setEffectiveWeight(this.wBack * (1 - over));
      this.back.time = this.phase * this.back.getClip().duration;
    }
    if (this.kick) {
      this.kick.setEffectiveWeight(this.wKick);
      if (kdt !== undefined) this.kick.time = THREE.MathUtils.clamp(this.kickContact + kdt, 0, this.kick.getClip().duration);
    }
    if (this.cheer) {
      this.cheer.setEffectiveWeight(this.wCheer * (1 - this.wKick));
      if (this.wCheer > 0) this.cheer.time = (this.cheer.time + dt) % this.cheer.getClip().duration;
    }
    this.mixer.update(0);

    // Lean into the turn: how fast his facing turns times his speed, as a roll of the whole body.
    if (this.lastFacing !== null && dt > 0) {
      let d = s.facingAngle - this.lastFacing;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      const target = THREE.MathUtils.clamp(-(d / dt) * speed * 0.035, -0.28, 0.28);
      this.lean = approach(this.lean, target, 6, dt);
    }
    this.lastFacing = s.facingAngle;
    this.root.rotation.z = this.lean;

    // Head follows the ball (yaw only, within a comfortable range), less while kicking or sprinting.
    const head = this.bones.head;
    if (head) {
      this.tmp.copy(inp.ball).sub(s.currentPos);
      const want = Math.atan2(this.tmp.x, this.tmp.z) - s.facingAngle;
      const yaw = THREE.MathUtils.clamp(Math.atan2(Math.sin(want), Math.cos(want)), -1.0, 1.0);
      const k = (1 - this.wKick) * (speed > 6 ? 0.4 : 1);
      this.headYaw = approach(this.headYaw, yaw * k, 5, dt);
      this.q.setFromAxisAngle(this.axisY, this.headYaw * 0.6);
      head.quaternion.premultiply(this.q);
      if (this.bones.neck) {
        this.q.setFromAxisAngle(this.axisY, this.headYaw * 0.4);
        this.bones.neck.quaternion.premultiply(this.q);
      }
    }
  }

  public dispose() {
    this.mixer.stopAllAction();
    this.materials.forEach((m) => m.dispose());
    this.root.removeFromParent();
  }
}

function approach(v: number, target: number, rate: number, dt: number) {
  return v + (target - v) * Math.min(1, rate * dt);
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
      const ang = 2 * Math.acos(Math.min(1, dot)) / Math.max(1e-4, times[i]! - times[i - 1]!);
      if (ang > best.v) best = { v: ang, t: times[i]! };
    }
  }
  return best.t;
}

/**
 * The Meshy player wears a red shirt and yellow shorts and socks. Which texels are kit is baked into a mask
 * (public/assets/models/players/<name>_kit.png: red = shirt, green = shorts and socks; made from the texture by
 * colour), and those are repainted in the club's kit keeping their light and shade (folds, seams). Below the knee is
 * socks, above it shorts: told apart by bind-pose height.
 */
function kitMaterial(src: THREE.MeshStandardMaterial, geo: THREE.BufferGeometry, kit: RigKit, mask: THREE.Texture | null) {
  const m = src.clone();
  if (!mask) return m;
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const size = bb.getSize(new THREE.Vector3());
  // The height axis: the longest side of the bind-pose box.
  const ax = size.x >= size.y && size.x >= size.z ? 0 : size.y >= size.z ? 1 : 2;
  const lo = bb.min.getComponent(ax);
  const hi = bb.max.getComponent(ax);
  const u = {
    uShirt: { value: new THREE.Color(kit.shirt) },
    uShorts: { value: new THREE.Color(kit.shorts) },
    uSocks: { value: new THREE.Color(kit.socks) },
    uAxis: { value: new THREE.Vector3().setComponent(ax, 1) },
    uKitMask: { value: mask },
    // Sock tops at ~30% of his height.
    uKnee: { value: lo + (hi - lo) * 0.3 },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uAxis;\nvarying float vH;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvH = dot(position, uAxis);');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uShirt; uniform vec3 uShorts; uniform vec3 uSocks; uniform float uKnee;\nuniform sampler2D uKitMask; varying float vH;',
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{
  vec2 km = texture2D(uKitMask, vMapUv).rg;
  vec3 c = diffuseColor.rgb;
  // Light and shade of the cloth relative to its own mid tone (linear light: red shirt ~0.106, yellow ~0.34).
  float lum = dot(c, vec3(0.299, 0.587, 0.114));
  vec3 low = vH < uKnee ? uSocks : uShorts;
  c = mix(c, uShirt * clamp(lum / 0.106, 0.0, 2.2), km.r);
  c = mix(c, low * clamp(lum / 0.34, 0.0, 2.2), km.g);
  diffuseColor.rgb = c;
}`,
      );
  };
  m.customProgramCacheKey = () => 'mocap-kit';
  return m;
}
