// The club's people (the Meshy staff, tools/blender/build_pitchside.py): Theo in the office, the dressing room and
// at training; the chairman and the chief executive in the boardroom; a steward walking the corridor and the
// groundsman walking the training-ground touchline. Each stands in his room in world coordinates and only runs
// while his room is on screen. Walkers go up and down their path with Meshy's own walk cycle (in place, moved here),
// stop at each end for a look round, and wait if the coach is in their way.
import * as THREE from 'three';
import { loadModelAsset, cloneModelScene } from '../render3d/modelLoader';
import { tintMaterial } from '../render3d/pitchside';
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
  /** Standing clips to cycle; the first is the usual one. */
  idles: string[];
}

const RED: Partial<Record<Model, true>> = { coach: true, manager: true, ceo: true };
const WALK_SPEED = 1.15; // m/s: matches Meshy's walk cycle stride at timeScale 1

const SPECS: Spec[] = [
  // Office: Theo at the tactics table (centre -13.4, 6.5), on the window side, looking down at the board.
  { id: 'theo_office', model: 'coach', room: 'office', at: [-13.6, 8.35], face: [-13.4, 6.5], idles: ['Watch'] },
  // Dressing room: Theo by the brief board at the front, facing the lockers.
  { id: 'theo_dressing', model: 'coach', room: 'dressing', at: [5.4, 3.2], face: [4, 7.5], idles: ['Watch', 'Shout'] },
  // Boardroom: the chairman at the window, the chief executive beside him.
  { id: 'chairman', model: 'manager', room: 'boardroom', at: [-3.2, 9.85], face: [-3.5, 11], idles: ['Watch'] },
  { id: 'ceo', model: 'ceo', room: 'boardroom', at: [-2.3, 9.2], face: [-3.2, 9.9], idles: ['Watch'] },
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
    idles: ['Watch', 'Easy'],
  },
  // Training: Theo on the touchline coaching; the groundsman walking the pitch just inside the near touchline.
  { id: 'theo_training', model: 'coach', room: 'training', at: [57, -54], face: [48, -72], idles: ['Watch', 'Shout', 'Clap'] },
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
    idles: ['Watch'],
  },
];

interface Person {
  spec: Spec;
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  current: THREE.AnimationAction | null;
  yaw: number;
  /** Path leg: index of the point he's heading for, and his direction along the path. */
  next: number;
  dir: 1 | -1;
  /** Seconds left standing at the end of a leg (0: walking). */
  pause: number;
  /** Seconds until the next idle change. */
  nextIdle: number;
}

const _v = new THREE.Vector3();

export class StaffPeople {
  readonly group = new THREE.Group();
  private people: Person[] = [];
  private materials: THREE.Material[] = [];
  /** People not wanted right now (Theo at training with nobody training). */
  private hidden = new Set<string>();

  constructor(private colour: THREE.Color) {
    this.group.name = 'StaffPeople';
  }

  async load() {
    const models = [...new Set(SPECS.map((s) => s.model))];
    const gltfs = new Map(
      await Promise.all(models.map(async (m) => [m, await loadModelAsset(`models/pitchside/${m}.glb`)] as const)),
    );
    SPECS.forEach((spec, i) => {
      const gltf = gltfs.get(spec.model);
      if (!gltf) return;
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
      const mixer = new THREE.AnimationMixer(body);
      const actions = new Map<string, THREE.AnimationAction>();
      gltf.animations.forEach((clip) => actions.set(clip.name, mixer.clipAction(clip)));
      const root = new THREE.Group();
      root.name = `staff_${spec.id}`;
      root.add(body);
      root.position.set(spec.at[0], 0, spec.at[1]);
      const yaw = Math.atan2(spec.face[0] - spec.at[0], spec.face[1] - spec.at[1]);
      root.rotation.y = yaw;
      const p: Person = {
        spec,
        root,
        mixer,
        actions,
        current: null,
        yaw,
        next: 1,
        dir: 1,
        pause: 2 + ((i * 1.7) % 4),
        nextIdle: 6 + ((i * 3.1) % 9),
      };
      this.play(p, spec.idles[0]!, 0);
      if (p.current) p.current.time = ((i * 0.37) % 1) * p.current.getClip().duration;
      mixer.timeScale = 0.9 + ((i * 0.13) % 0.2);
      mixer.update(0);
      this.group.add(root);
      this.people.push(p);
    });
  }

  private play(p: Person, name: string, fade = 0.35) {
    const a = p.actions.get(name);
    if (!a || a === p.current) return;
    a.reset().play();
    if (p.current) p.current.crossFadeTo(a, fade, false);
    p.current = a;
  }

  /** Hide or show one of them (by id prefix): e.g. Theo off the training pitch when nobody trains. */
  setWanted(id: string, wanted: boolean) {
    if (wanted) this.hidden.delete(id);
    else this.hidden.add(id);
  }

  /** What one of them is doing now (the clip's name), and where he stands: for others to react to. */
  clipOf(id: string): { clip: string | null; at: THREE.Vector3 } | null {
    const p = this.people.find((q) => q.spec.id === id);
    if (!p || !p.root.visible) return null;
    return { clip: p.current?.getClip().name ?? null, at: p.root.position };
  }

  /** Theo shouts at, or claps, what he sees (the training drill's moments). */
  react(id: string, clip: 'Shout' | 'Clap') {
    const p = this.people.find((q) => q.spec.id === id);
    if (!p || p.spec.path) return;
    this.play(p, clip, 0.2);
    p.nextIdle = clip === 'Shout' ? 3 : 2;
  }

  update(dt: number, shown: ReadonlySet<RoomId>, coach: THREE.Vector3 | null) {
    for (const p of this.people) {
      const on = shown.has(p.spec.room) && !this.hidden.has(p.spec.id);
      p.root.visible = on;
      if (!on) continue;
      const path = p.spec.path;
      if (path) this.walk(p, path, dt, coach);
      else {
        p.nextIdle -= dt;
        if (p.nextIdle <= 0) {
          const ids = p.spec.idles;
          // Mostly the usual stance; now and then one of the others.
          const pick = Math.random() < 0.65 || ids.length === 1 ? ids[0]! : ids[1 + Math.floor(Math.random() * (ids.length - 1))]!;
          this.play(p, pick);
          p.nextIdle = 5 + Math.random() * 8;
        }
      }
      p.mixer.update(dt);
    }
  }

  private walk(p: Person, path: [number, number][], dt: number, coach: THREE.Vector3 | null) {
    const pos = p.root.position;
    if (p.pause > 0) {
      p.pause -= dt;
      this.play(p, p.spec.idles[0]!);
      if (p.pause <= 0) this.play(p, 'Walk');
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
      if (ahead > 0 && ahead < 2.2 && cx * cx + cz * cz < 2.2 * 2.2) {
        this.play(p, p.spec.idles[0]!, 0.25);
        return;
      }
    }
    this.play(p, 'Walk', 0.3);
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
