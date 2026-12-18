// The club's people (the Meshy staff, tools/blender/build_pitchside.py): Theo in the office, the dressing room and
// at training; the chairman and the chief executive in the boardroom; a steward walking the corridor and the
// groundsman walking the training-ground touchline. Each stands in his room in world coordinates and only runs
// while his room is on screen. Walkers go up and down their path with Meshy's own walk cycle (in place, moved here),
// stop at each end for a look round, and wait if the coach is in their way.
// They move on the coach's own set (coach.glb: an idle with the arms hanging by the sides, walk, small gestures),
// matched by bone name, under the same life layer as the coach (motion.ts: breathing, glances, head turns); their
// own Meshy idles held the hands out in front like a mannequin. Theo keeps his own Shout and Clap.
import * as THREE from 'three';
import { loadModelAsset, cloneModelScene } from '../render3d/modelLoader';
import { tintMaterial } from '../render3d/pitchside';
import { clipsForBody, hipsHeight } from '../render3d/mocapRig';
import { restPalms, restWeight, settleArms, type ArmRest } from '../render3d/armRest';
import { PersonMotion, rotateInCharFrame } from './motion';
import { reach } from '../render3d/armReach';
import type { RoomId } from './types';

type Model = 'coach' | 'manager' | 'ceo' | 'steward' | 'groundsman';

interface Spec {
  id: string;
  model: Model;
  room: RoomId;
  at: [number, number];
  /** Looks toward this point while standing. */
  face: [number, number];
  /** Walks to and fro along this (first point = `at`). */
  path?: [number, number][];
  /** Small gestures he makes now and then while standing (coach.glb clip names). */
  fidgets: string[];
  /** Someone he stands and talks with (their id): they take turns, and look at each other. */
  partner?: string;
  /** How his arms hang at rest: his own build and clothes (armRest.ts). */
  arms: ArmRest;
  /** What he mostly looks at when nothing else takes his eye (x, height, z): Theo at the tactics board. */
  gaze?: [number, number, number];
  /** Pushes the cylinder mower along his path, hands on its handlebar (models/grounds/groundsman_mower.glb). */
  mower?: boolean;
}

const RED: Partial<Record<Model, true>> = { coach: true, manager: true, ceo: true };
const WALK_SPEED = 1.15; // m/s: matches Meshy's walk cycle stride at timeScale 1

/** Theo: a coach's easy stance in a tracksuit top. Chairman: a paunch under a suit jacket, arms rest further out.
 * Chief executive: close by her sides. Steward: a padded coat and hi-vis vest. Groundsman: a working man's hang. */
const THEO: ArmRest = { out: 8, elbow: 14, palmBack: 0.35 };

const SPECS: Spec[] = [
  // Office: Theo at the tactics table (centre -13.4, 6.5), on the window side, looking down at the board.
  {
    id: 'theo_office',
    model: 'coach',
    room: 'office',
    at: [-13.6, 8.35],
    face: [-13.4, 6.5],
    fidgets: ['ScratchHead', 'RubHands', 'LookAround', 'HandOnHip'],
    arms: THEO,
    gaze: [-13.4, 0.9, 6.6],
  },
  // Dressing room: Theo by the brief board at the front, facing the lockers.
  {
    id: 'theo_dressing',
    model: 'coach',
    room: 'dressing',
    at: [5.4, 3.2],
    face: [4, 7.5],
    fidgets: ['HandOnHip', 'LookAround', 'RubHands'],
    arms: THEO,
  },
  // Boardroom: the chairman at the window, the chief executive beside him.
  {
    id: 'chairman',
    model: 'manager',
    room: 'boardroom',
    at: [-3.2, 9.85],
    face: [-3.5, 11],
    fidgets: ['HandOnHip', 'LookAround'],
    partner: 'ceo',
    arms: { out: 11, elbow: 14, palmBack: 0.3 },
  },
  {
    id: 'ceo',
    model: 'ceo',
    room: 'boardroom',
    at: [-2.3, 9.2],
    face: [-3.2, 9.9],
    fidgets: ['RubHands', 'LookAround'],
    partner: 'chairman',
    arms: { out: 8, elbow: 12, palmBack: 0.25 },
  },
  // Corridor: a steward walking its length (32 x 4.5 m, z -3.0..1.5), keeping to the car-park side.
  {
    id: 'steward_corridor',
    model: 'steward',
    room: 'corridor',
    at: [-13.5, -1.9],
    face: [0, -1.9],
    path: [
      [-13.5, -1.9],
      [12.5, -1.9],
    ],
    fidgets: ['LookAround'],
    arms: { out: 13, elbow: 14, palmBack: 0.35 },
  },
  // Matchday in the corridor (ClubScene shows these on matchday only): a steward on the tunnel arch, a club official
  // and the chief executive (out of the boardroom for the day) walking it.
  {
    id: 'steward_tunnel',
    model: 'steward',
    room: 'corridor',
    at: [12.7, 0.9],
    face: [10.5, 0.2],
    fidgets: ['LookAround', 'HandOnHip'],
    arms: { out: 13, elbow: 14, palmBack: 0.35 },
  },
  {
    id: 'official_corridor',
    model: 'manager',
    room: 'corridor',
    at: [11.5, 0.35],
    face: [-14, 0.35],
    path: [
      [11.5, 0.35],
      [-14, 0.35],
    ],
    fidgets: ['LookAround'],
    arms: { out: 11, elbow: 14, palmBack: 0.3 },
  },
  {
    id: 'ceo_corridor',
    model: 'ceo',
    room: 'corridor',
    at: [-10, -0.7],
    face: [8, -0.7],
    path: [
      [-10, -0.7],
      [8, -0.7],
    ],
    fidgets: ['RubHands', 'LookAround'],
    arms: { out: 8, elbow: 12, palmBack: 0.25 },
  },
  // Training: Theo on the touchline coaching; the groundsman walking the pitch just inside the near touchline.
  {
    id: 'theo_training',
    model: 'coach',
    room: 'training',
    at: [57, -54],
    face: [48, -72],
    fidgets: ['HandOnHip', 'LookAround'],
    arms: THEO,
  },
  {
    id: 'groundsman',
    model: 'groundsman',
    room: 'training',
    at: [38, -46.3],
    face: [60, -60],
    path: [
      [38, -46.3],
      [104, -46.3],
    ],
    fidgets: ['LookAround', 'ScratchHead'],
    arms: { out: 10, elbow: 16, palmBack: 0.4 },
    // Mowing the touchline strip, up and back (playtest polish brief, 18 Dec: the groundsman with his mower).
    mower: true,
  },
];

interface Person {
  spec: Spec;
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  motion: PersonMotion;
  head: THREE.Object3D | null;
  bones: Map<string, THREE.Object3D>;
  palms: Map<string, THREE.Vector3>;
  yaw: number;
  /** Path leg: index of the point he's heading for, and his direction along the path. */
  next: number;
  dir: 1 | -1;
  /** Seconds left standing at the end of a leg (0: walking). */
  pause: number;
  /** Seconds he keeps looking at the coach, once he has noticed him. */
  noticed: number;
  /** Was the coach near last frame (so a fresh arrival is noticed once, not every frame). */
  near: boolean;
  /** His own clock (seconds), for slow habits like looking away from his work now and then. */
  clock: number;
}

const _v = new THREE.Vector3();
const _h = new THREE.Vector3();
const _t = new THREE.Vector3();
const _k = new THREE.Vector3();
const _x = new THREE.Vector3();
const DEG = Math.PI / 180;
/** Their own Meshy clips they keep (Theo's touchline calls); everything else comes from the coach's set. */
const OWN = ['Shout', 'Clap'];
const COACH = [
  'Idle',
  'Walk',
  'QuickWalk',
  'Agree',
  'Listen',
  'TalkOpen',
  'LookAround',
  'ScratchHead',
  'HandOnHip',
  'RubHands',
];

export class StaffPeople {
  readonly group = new THREE.Group();
  private people: Person[] = [];
  private materials: THREE.Material[] = [];
  /** People not wanted right now (Theo at training with nobody training). */
  private hidden = new Set<string>();
  /** Talking pairs: who speaks, and for how much longer. */
  private talks = new Map<string, { speaker: string; left: number }>();

  constructor(private colour: THREE.Color) {
    this.group.name = 'StaffPeople';
  }

  async load() {
    const models = [...new Set(SPECS.map((s) => s.model))];
    const [coach, ...loaded] = await Promise.all([
      loadModelAsset('models/coach.glb'),
      ...models.map((m) => loadModelAsset(`models/pitchside/${m}.glb`)),
    ]);
    const gltfs = new Map(models.map((m, i) => [m, loaded[i]] as const));
    const mowerGltf = SPECS.some((sp) => sp.mower)
      ? await loadModelAsset('models/grounds/groundsman_mower.glb')
      : null;
    const coachClips = coach ? coach.animations.filter((c) => COACH.includes(c.name)) : [];
    const clipCache = new Map<Model, THREE.AnimationClip[]>();
    SPECS.forEach((spec, i) => {
      const gltf = gltfs.get(spec.model);
      if (!gltf) return;
      let clips = clipCache.get(spec.model);
      if (!clips) {
        const mine = gltf.animations.filter((c) => OWN.includes(c.name));
        clips = coach
          ? [...clipsForBody(coachClips, hipsHeight(gltf) / hipsHeight(coach)), ...mine]
          : gltf.animations;
        clipCache.set(spec.model, clips);
      }
      const body = cloneModelScene(gltf);
      body.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.castShadow = true;
        if (RED[spec.model]) {
          const m = tintMaterial(mesh.material as THREE.Material, this.colour, null);
          this.materials.push(m);
          mesh.material = m;
        }
      });
      const bones = new Map<string, THREE.Object3D>();
      body.traverse((o) => {
        if ((o as THREE.Bone).isBone) bones.set(o.name, o);
      });
      const palms = restPalms((n) => bones.get(n));
      const mixer = new THREE.AnimationMixer(body);
      const actions = new Map<string, THREE.AnimationAction>();
      for (const c of clips) {
        const a = mixer.clipAction(c);
        a.timeScale = 0.92 + ((i * 0.13) % 0.16);
        actions.set(c.name, a);
      }
      const root = new THREE.Group();
      root.name = `staff_${spec.id}`;
      root.add(body);
      root.position.set(spec.at[0], 0, spec.at[1]);
      if (spec.mower && mowerGltf) {
        // The machine faces -x as built (handlebar at +x): turned to run ahead of him, its grips at his hands.
        const mower = cloneModelScene(mowerGltf);
        mower.position.set(0, 0, 0.92);
        mower.rotation.y = Math.PI / 2;
        mower.traverse((o) =>
          (o as THREE.Mesh).isMesh ? ((o as THREE.Mesh).castShadow = true) : null,
        );
        root.add(mower);
      }
      const yaw = Math.atan2(spec.face[0] - spec.at[0], spec.face[1] - spec.at[1]);
      root.rotation.y = yaw;
      const motion = new PersonMotion(root, body, actions, clips);
      motion.fidgets = spec.fidgets;
      const p: Person = {
        spec,
        root,
        mixer,
        actions,
        motion,
        head: body.getObjectByName('Head') ?? null,
        bones,
        palms,
        yaw,
        next: 1,
        dir: 1,
        pause: 2 + ((i * 1.7) % 4),
        noticed: 0,
        near: false,
        clock: i * 7.3,
      };
      // Each idle starts at its own point so two of them never breathe in step.
      const idle = actions.get('Idle');
      if (idle) idle.time = ((i * 0.37) % 1) * idle.getClip().duration;
      motion.update(1 / 60);
      motion.beforeMixer();
      mixer.update(0);
      motion.afterMixer(1 / 60);
      this.restArms(p);
      this.group.add(root);
      this.people.push(p);
    });
  }

  /** Hide or show one of them (by id prefix): e.g. Theo off the training pitch when nobody trains. */
  setWanted(id: string, wanted: boolean) {
    if (wanted) this.hidden.delete(id);
    else this.hidden.add(id);
  }

  /** What one of them is doing now (the gesture's name, else Idle), and where he stands: for others to react to. */
  clipOf(id: string): { clip: string | null; at: THREE.Vector3 } | null {
    const p = this.people.find((q) => q.spec.id === id);
    if (!p || !p.root.visible) return null;
    return { clip: p.motion.gesture ?? 'Idle', at: p.root.position };
  }

  /** Theo shouts at, or claps, what he sees (the training drill's moments). */
  react(id: string, clip: 'Shout' | 'Clap') {
    const p = this.people.find((q) => q.spec.id === id);
    if (!p || p.spec.path) return;
    p.motion.playGesture(clip);
  }

  /** Where the people in a room stand, for the coach's collisions. */
  footprints(room: RoomId): { x: number; z: number }[] {
    return this.people
      .filter((p) => p.root.visible && p.spec.room === room)
      .map((p) => ({ x: p.root.position.x, z: p.root.position.z }));
  }

  update(dt: number, shown: ReadonlySet<RoomId>, coach: THREE.Vector3 | null) {
    const coachHead = coach ? _h.copy(coach).setY(1.65) : null;
    for (const p of this.people) {
      const on = shown.has(p.spec.room) && !this.hidden.has(p.spec.id);
      p.root.visible = on;
      if (!on) continue;
      const path = p.spec.path;
      if (path) this.walk(p, path, dt, coach);
      this.attend(p, dt, coachHead);
      p.motion.update(dt);
      p.motion.beforeMixer();
      p.mixer.update(dt);
      p.motion.afterMixer(dt);
      this.restArms(p);
      this.pushMower(p);
    }
    this.talk(dt);
  }

  /**
   * Where he looks: at the coach for a few seconds when he comes close (and again now and then while he stays), at
   * his partner while they talk, else wherever the life layer's glances take him.
   */
  private attend(p: Person, dt: number, coachHead: THREE.Vector3 | null) {
    const pos = p.root.position;
    const near = !!coachHead && Math.hypot(coachHead.x - pos.x, coachHead.z - pos.z) < 3.2;
    if (near && !p.near) p.noticed = 2.5 + Math.random() * 2;
    else if (near && p.noticed <= 0 && Math.random() < dt / 9)
      p.noticed = 1.5 + Math.random() * 1.5;
    p.near = near;
    p.noticed = Math.max(0, p.noticed - dt);
    if (p.noticed > 0 && coachHead) {
      p.motion.lookAt = (p.motion.lookAt ?? new THREE.Vector3()).copy(coachHead);
      return;
    }
    const mate = p.spec.partner && this.people.find((q) => q.spec.id === p.spec.partner);
    if (mate && mate.root.visible && mate.head) {
      const t = this.talks.get(this.pairKey(p));
      // Listening: eyes on the speaker; speaking: on the listener most of the time.
      if (t && (t.speaker !== p.spec.id || Math.sin(t.left * 1.3) > -0.4)) {
        p.motion.lookAt = (p.motion.lookAt ?? new THREE.Vector3()).copy(
          mate.head.getWorldPosition(_v),
        );
        return;
      }
    }
    // His usual thing to look at, except for a glance away now and then.
    const g = p.spec.gaze;
    if (g && Math.sin((p.clock += dt) * 0.21) > -0.55) {
      p.motion.lookAt = (p.motion.lookAt ?? new THREE.Vector3()).set(g[0], g[1], g[2]);
      return;
    }
    p.motion.lookAt = null;
  }

  /** Arms hanging by his sides, wrists straight, palms to the thighs; eased off while he gestures or claps. */
  private restArms(p: Person) {
    settleArms(
      (n) => p.bones.get(n),
      p.root,
      p.palms,
      p.motion.currentSpeed,
      restWeight(p.motion.gesture, p.motion.gestureWeight),
      p.spec.arms,
    );
  }

  private pairKey(p: Person): string {
    return [p.spec.id, p.spec.partner ?? ''].sort().join('+');
  }

  /** Standing pairs talk in turns: one speaks with his hands (TalkOpen), the other listens and now and then agrees. */
  private talk(dt: number) {
    for (const p of this.people) {
      if (!p.spec.partner || !p.root.visible || p.spec.id > p.spec.partner) continue;
      const mate = this.people.find((q) => q.spec.id === p.spec.partner);
      if (!mate || !mate.root.visible) continue;
      const key = this.pairKey(p);
      let t = this.talks.get(key);
      if (!t) {
        t = { speaker: Math.random() < 0.5 ? p.spec.id : mate.spec.id, left: 0 };
        this.talks.set(key, t);
      }
      t.left -= dt;
      if (t.left > 0) continue;
      // A new turn: usually the other one answers; sometimes a pause with nobody speaking.
      t.speaker =
        Math.random() < 0.75 ? (t.speaker === p.spec.id ? mate.spec.id : p.spec.id) : t.speaker;
      t.left = 4 + Math.random() * 5;
      const speaker = t.speaker === p.spec.id ? p : mate;
      const listener = speaker === p ? mate : p;
      if (speaker.noticed > 0) continue;
      speaker.motion.playGesture(Math.random() < 0.7 ? 'TalkOpen' : 'Listen');
      // The listener answers a beat later, not on the same frame.
      if (Math.random() < 0.55)
        setTimeout(
          () => listener.motion.playGesture(Math.random() < 0.6 ? 'Agree' : 'Listen'),
          900 + Math.random() * 900,
        );
    }
  }

  /** His hands on the mower's handlebar (the grips 0.45 m ahead of him, 0.2 m either side), leaning into it. */
  private pushMower(p: Person) {
    if (!p.spec.mower) return;
    const spine = p.bones.get('Spine');
    if (spine) rotateInCharFrame(spine, p.root, _x.set(1, 0, 0), 6 * DEG);
    for (const sd of ['Left', 'Right'] as const) {
      const arm = p.bones.get(`${sd}Arm`);
      const fore = p.bones.get(`${sd}ForeArm`);
      const hand = p.bones.get(`${sd}Hand`);
      if (!arm || !fore || !hand) continue;
      const out = sd === 'Left' ? 1 : -1;
      const target = p.root.localToWorld(_t.set(out * 0.2, 0.92, 0.42));
      const pole = p.root
        .localToWorld(_k.set(out * 0.6, 0.6, -0.4))
        .sub(p.root.getWorldPosition(_v))
        .normalize();
      reach(arm, fore, hand, target, pole, 1);
    }
  }

  private walk(p: Person, path: [number, number][], dt: number, coach: THREE.Vector3 | null) {
    const pos = p.root.position;
    if (p.pause > 0) {
      p.pause -= dt;
      return;
    }
    const [tx, tz] = path[p.next]!;
    _v.set(tx - pos.x, 0, tz - pos.z);
    const dist = _v.length();
    // Someone in the way (the coach): stop and wait for him to pass.
    if (coach) {
      const cx = coach.x - pos.x;
      const cz = coach.z - pos.z;
      const ahead = (cx * _v.x + cz * _v.z) / Math.max(dist, 1e-3);
      if (ahead > 0 && ahead < 2.2 && cx * cx + cz * cz < 2.2 * 2.2) return;
    }
    const want = Math.atan2(_v.x, _v.z);
    let d = want - p.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    p.yaw += Math.max(-2.5 * dt, Math.min(2.5 * dt, d));
    p.root.rotation.y = p.yaw;
    // Walk only once he's roughly facing the way (turning on the spot at the ends).
    if (Math.abs(d) < 0.6) {
      const step = Math.min(dist, WALK_SPEED * dt);
      pos.addScaledVector(_v.normalize(), step);
    }
    if (dist < 0.05) {
      if (p.next + p.dir >= path.length || p.next + p.dir < 0) p.dir = p.dir === 1 ? -1 : 1;
      p.next += p.dir;
      p.pause = 2.5 + Math.random() * 3;
    }
  }

  dispose() {
    for (const m of this.materials) m.dispose();
    for (const p of this.people) p.mixer.stopAllAction();
  }
}
