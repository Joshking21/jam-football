// The people and kit round the pitch on matchday (stadium pass, 16 Dec): stewards facing the crowd, photographers
// on stools behind the goal lines, ball boys, the two managers in their technical areas, the mascot, the
// groundsman, TV cameras and the physio's kit. Meshy figures cut down and given idle clips by
// tools/blender/build_pitchside.py (public/assets/models/pitchside/). Everyone loads after the match has started;
// until then (or with no files) the touchline is simply empty.
//
// Each figure plays its own idle clip from a random point, at its own pace, and swaps between its idles now and
// then; the game asks for reactions (a goal, a shot, a foul) and the figure blends to that clip and back.
import * as THREE from 'three';
import type { Club } from '../core/types';
import type { QualityPreset } from './types';
import { loadModelAsset, cloneModelScene } from './modelLoader';

type Role = 'steward' | 'photographer' | 'ballboy' | 'mascot' | 'coach' | 'manager' | 'groundsman';
type PropKind = 'tvcamera' | 'physiobag' | 'hamper';
export type PitchsideCue =
  | 'goalHome'
  | 'goalAway'
  | 'shotHome'
  | 'shotAway'
  | 'foulOnHome'
  | 'foulOnAway'
  | 'whistle';

interface Spot {
  role: Role;
  x: number;
  z: number;
  /** Where the figure looks: a point on the ground (it turns to face it). */
  face: [number, number];
  /** Low quality leaves this one out. */
  extra?: boolean;
}

// Pitch 105 x 68 (x along the length). Boards at z = ±38 and x = ±56.5; stand fronts at z = ±40 and x = ±59.
// The tunnel and the technical areas are on the near side (z < 0), under the TV gantry.
const SPOTS: Spot[] = [
  // Stewards between the boards and the stands, facing the crowd.
  { role: 'steward', x: -36, z: 39.1, face: [-36, 60] },
  { role: 'steward', x: 2, z: 39.1, face: [2, 60] },
  { role: 'steward', x: 38, z: 39.1, face: [38, 60], extra: true },
  { role: 'steward', x: -30, z: -39.1, face: [-30, -60], extra: true },
  { role: 'steward', x: 30, z: -39.1, face: [30, -60] },
  { role: 'steward', x: 57.8, z: 20, face: [80, 20] },
  { role: 'steward', x: -57.8, z: -18, face: [-80, -18] },
  { role: 'steward', x: 57.8, z: -22, face: [80, -22], extra: true },
  // Photographers on stools behind the goal lines, either side of the goals.
  { role: 'photographer', x: 54.6, z: -11.5, face: [40, -4] },
  { role: 'photographer', x: 54.9, z: 9.5, face: [40, 2] },
  { role: 'photographer', x: 55.3, z: 14.5, face: [40, 4], extra: true },
  { role: 'photographer', x: -54.6, z: 11, face: [-40, 3] },
  { role: 'photographer', x: -54.9, z: -9.5, face: [-40, -2] },
  { role: 'photographer', x: -55.3, z: -14.8, face: [-40, -5], extra: true },
  // Ball boys at the corners and on the far touchline.
  { role: 'ballboy', x: 55.6, z: 27, face: [30, 10] },
  { role: 'ballboy', x: 55.6, z: -27, face: [30, -10] },
  { role: 'ballboy', x: -55.6, z: 27, face: [-30, 10] },
  { role: 'ballboy', x: -55.6, z: -27, face: [-30, -10] },
  { role: 'ballboy', x: -22, z: 36.9, face: [-22, 0], extra: true },
  { role: 'ballboy', x: 24, z: 36.9, face: [24, 0], extra: true },
  // The technical areas either side of halfway; the home coach is Theo, in the club tracksuit.
  { role: 'coach', x: -8, z: -35.3, face: [-4, 0] },
  { role: 'manager', x: 8.5, z: -35.6, face: [4, 0] },
  // The mascot works the end stand; the groundsman keeps an eye on his pitch from by the tunnel.
  { role: 'mascot', x: -57.6, z: 8, face: [-80, 4] },
  { role: 'groundsman', x: 16, z: -37, face: [10, 0], extra: true },
];

const PROPS: { kind: PropKind; x: number; z: number; face: [number, number] }[] = [
  { kind: 'tvcamera', x: 55.4, z: -4.6, face: [0, -2] },
  { kind: 'tvcamera', x: -55.4, z: 4.6, face: [0, 2] },
  { kind: 'tvcamera', x: 0, z: 36.6, face: [0, 0] },
  // Beside the home dugout (render3d/dugouts.ts: x -12.5..-5.5, z -37.75..-36), in its technical area.
  { kind: 'physiobag', x: -13.1, z: -36.3, face: [-13, 0] },
  { kind: 'hamper', x: -14.0, z: -36.9, face: [-14, 0] },
];

/** Idle clips each role drifts between, and the reaction clips the game can ask for. */
const IDLES: Record<Role, string[]> = {
  steward: ['Watch', 'Easy'],
  photographer: ['Rest', 'Shoot'],
  ballboy: ['Sit'],
  mascot: ['Wave'],
  coach: ['Watch'],
  manager: ['Watch'],
  groundsman: ['Watch'],
};

/** Marker colours the game recolours (as in the crowd): red = club shirt/jacket/tie, yellow = the mascot's kit. */
const TINT: Partial<Record<Role | PropKind, { red?: 'home' | 'away'; yellow?: 'home' }>> = {
  ballboy: { red: 'home' },
  coach: { red: 'home' },
  manager: { red: 'away' },
  mascot: { yellow: 'home' },
  hamper: { red: 'home' },
};

interface Figure {
  role: Role;
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  current: THREE.AnimationAction | null;
  idle: string;
  /** Seconds left on a reaction; 0 = idling. */
  reactLeft: number;
  /** Seconds until the next idle change. */
  nextIdle: number;
  /** Behind which goal (photographers): +1 / -1, 0 for the rest. */
  end: number;
}

export interface PitchsideBundle {
  group: THREE.Group;
  update: (delta: number, ball: THREE.Vector3) => void;
  cue: (cue: PitchsideCue) => void;
  /** The user's assistant (Theo, or the away bench's man) relays a shout from the edge of the area. */
  assistantShout: () => void;
  dispose: () => void;
}

/**
 * `yellowFrom`: where the yellow hue band starts (linear-light hue). The staff's lemon hi-vis sits at 0.12+; the
 * Meshy players' golden shorts sit at 0.085-0.1, with skin below 0.06.
 */
export function tintMaterial(
  src: THREE.Material,
  red: THREE.Color | null,
  yellow: THREE.Color | null,
  yellowFrom = 0.1,
  /** Players: fabric yellows are far more saturated than skin, so gate on that and keep folds in shadow too. */
  deep = false,
): THREE.Material {
  const m = (src as THREE.MeshStandardMaterial).clone();
  const uRed = { value: red ?? new THREE.Color(1, 0, 0) };
  const uYel = { value: yellow ?? new THREE.Color(1, 1, 0) };
  const flags = `${red ? 1 : 0}${yellow ? 1 : 0}-${yellowFrom}-${deep ? 1 : 0}`;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRed = uRed;
    sh.uniforms.uYel = uYel;
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uRed;
uniform vec3 uYel;
vec3 psHsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + 1e-5)), d / (q.x + 1e-5), q.x);
}`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{
  vec3 c = diffuseColor.rgb;
  vec3 h = psHsv(c);
  float sat = smoothstep(0.42, 0.6, h.y) * smoothstep(0.08, 0.18, h.z);
  ${
    red
      ? // Only strong, bright reds: skin in shadow and lips are red-hued at 0.4-0.6 saturation and went club colour.
        // Judged on the texture's own (sRGB) values, where those thresholds were measured.
        `vec3 hs = psHsv(pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)));
  float kr = smoothstep(0.58, 0.7, hs.y) * smoothstep(0.2, 0.32, hs.z) * max(1.0 - smoothstep(0.02, 0.045, hs.x), smoothstep(0.93, 0.955, hs.x));
  diffuseColor.rgb = mix(diffuseColor.rgb, uRed * clamp(h.z / 0.6, 0.0, 1.5), kr);`
      : ''
  }
  ${
    yellow
      ? `float ky = ${deep ? 'smoothstep(0.66, 0.76, h.y) * smoothstep(0.015, 0.04, h.z)' : 'sat'} * smoothstep(${yellowFrom.toFixed(3)}, ${(yellowFrom + 0.02).toFixed(3)}, h.x) * (1.0 - smoothstep(0.18, 0.2, h.x));
  diffuseColor.rgb = mix(diffuseColor.rgb, uYel * clamp(h.z / 0.75, 0.0, 1.5), ky);`
      : ''
  }
}`,
      );
  };
  m.customProgramCacheKey = () => `pitchside-tint-${flags}`;
  return m;
}

/** A plain stool for the seated (photographers, ball boys): the seat top at `h`. */
function makeStool(h: number, mat: THREE.Material, geoms: THREE.BufferGeometry[]): THREE.Group {
  const g = new THREE.Group();
  const seat = new THREE.CylinderGeometry(0.17, 0.17, 0.04, 14);
  const leg = new THREE.CylinderGeometry(0.014, 0.014, h - 0.04, 6);
  geoms.push(seat, leg);
  const s = new THREE.Mesh(seat, mat);
  s.position.y = h - 0.02;
  g.add(s);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const l = new THREE.Mesh(leg, mat);
    l.position.set(Math.cos(a) * 0.12, (h - 0.04) / 2, Math.sin(a) * 0.12);
    g.add(l);
  }
  return g;
}

function hash(i: number): number {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export function createPitchside(
  home: Club,
  away: Club | undefined,
  quality: QualityPreset = 'Medium',
  /** The user's bench: its man stands aside as the assistant, the coach himself takes the front (touchlineCoach). */
  userSide: 'home' | 'away' = 'home',
): PitchsideBundle {
  const group = new THREE.Group();
  group.name = 'Pitchside';
  const homeCol = new THREE.Color(home.colors.primary);
  const awayCol = new THREE.Color(away?.colors.primary ?? '#d9d9d9');
  const figures: Figure[] = [];
  const materials: THREE.Material[] = [];
  const geoms: THREE.BufferGeometry[] = [];
  const stoolMat = new THREE.MeshStandardMaterial({
    color: 0x2a2c30,
    roughness: 0.6,
    metalness: 0.5,
  });
  materials.push(stoolMat);
  let disposed = false;
  const tmpBox = new THREE.Box3();
  const tmpV = new THREE.Vector3();

  const tinted = (root: THREE.Object3D, kind: Role | PropKind) => {
    const t = TINT[kind];
    if (!t) return;
    const red = t.red === 'home' ? homeCol : t.red === 'away' ? awayCol : null;
    const yellow = t.yellow === 'home' ? homeCol : null;
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const m = tintMaterial(mesh.material as THREE.Material, red, yellow);
      materials.push(m);
      mesh.material = m;
    });
  };

  const place = (root: THREE.Object3D, x: number, z: number, face: [number, number]) => {
    root.position.set(x, 0, z);
    // The figures (and props) face +z as built.
    root.rotation.y = Math.atan2(face[0] - x, face[1] - z);
  };

  const assistantRole: Role = userSide === 'home' ? 'coach' : 'manager';
  const spots = (quality === 'Low' ? SPOTS.filter((s) => !s.extra) : SPOTS).map((s) =>
    // Beside the coach, a step back toward the dugout's far end.
    s.role === assistantRole ? { ...s, x: s.x + (userSide === 'home' ? -2.6 : 2.6), z: s.z - 0.5 } : s,
  );
  const roles = [...new Set(spots.map((s) => s.role))];

  roles.forEach((role) => {
    void loadModelAsset(`models/pitchside/${role}.glb`).then((gltf) => {
      if (!gltf || disposed) return;
      spots
        .filter((s) => s.role === role)
        .forEach((spot) => {
          const i = figures.length;
          const root = cloneModelScene(gltf);
          root.traverse((o) => {
            const mesh = o as THREE.Mesh;
            if (mesh.isMesh) {
              mesh.castShadow = quality === 'High';
              mesh.frustumCulled = true;
            }
          });
          tinted(root, role);
          const mixer = new THREE.AnimationMixer(root);
          const actions = new Map<string, THREE.AnimationAction>();
          gltf.animations.forEach((clip) => actions.set(clip.name, mixer.clipAction(clip)));
          const idles = IDLES[role].filter((n) => actions.has(n));
          const idle =
            idles[Math.floor(hash(i + 3) * idles.length)] ?? gltf.animations[0]?.name ?? '';
          const f: Figure = {
            role,
            root,
            mixer,
            actions,
            current: null,
            idle,
            reactLeft: 0,
            nextIdle: 8 + hash(i + 9) * 18,
            end: role === 'photographer' ? Math.sign(spot.x) : 0,
          };
          const a = actions.get(idle);
          if (a) {
            a.play();
            a.time = hash(i) * a.getClip().duration; // nobody in step with anybody
            mixer.timeScale = 0.88 + hash(i + 17) * 0.24;
            f.current = a;
          }
          mixer.update(0);
          // Ground the posed figure (the seated clips lower the hips): its lowest point on the turf.
          root.updateMatrixWorld(true);
          tmpBox.makeEmpty();
          root.traverse((o) => {
            const sm = o as THREE.SkinnedMesh;
            if (sm.isSkinnedMesh) {
              sm.computeBoundingBox();
              tmpBox.union(sm.boundingBox!.clone().applyMatrix4(sm.matrixWorld));
            }
          });
          const lift = tmpBox.isEmpty() ? 0 : -tmpBox.min.y;
          const holder = new THREE.Group();
          root.position.y = lift;
          holder.add(root);
          if (role === 'photographer' || role === 'ballboy') {
            // The stool goes under the hips: the hip bone's height, less the seat padding.
            const hips = root.getObjectByName('Hips');
            if (hips) {
              hips.getWorldPosition(tmpV);
              holder.add(makeStool(Math.max(0.3, tmpV.y - 0.1), stoolMat, geoms));
            }
          }
          place(holder, spot.x, spot.z, spot.face);
          f.root = holder;
          group.add(holder);
          figures.push(f);
        });
    });
  });

  const propKinds = [...new Set(PROPS.map((p) => p.kind))];
  propKinds.forEach((kind) => {
    void loadModelAsset(`models/pitchside/${kind}.glb`).then((gltf) => {
      if (!gltf || disposed) return;
      PROPS.filter((p) => p.kind === kind).forEach((p) => {
        const root = gltf.scene.clone(true);
        tinted(root, kind);
        root.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (mesh.isMesh) mesh.castShadow = quality === 'High';
        });
        place(root, p.x, p.z, p.face);
        group.add(root);
      });
    });
  });

  const play = (f: Figure, name: string, fade = 0.5) => {
    const next = f.actions.get(name);
    if (!next || next === f.current) return;
    next.reset();
    next.time = Math.random() * next.getClip().duration;
    next.play();
    if (f.current) next.crossFadeFrom(f.current, fade, false);
    f.current = next;
  };

  const react = (pred: (f: Figure) => boolean, clip: string, seconds: number, chance = 1) => {
    figures.forEach((f, i) => {
      if (!pred(f) || !f.actions.has(clip) || hash(i + seconds * 31 + (Date.now() % 997)) > chance)
        return;
      play(f, clip, 0.35);
      f.reactLeft = seconds * (0.8 + hash(i + 5) * 0.4);
    });
  };

  return {
    group,
    update: (delta, ball) => {
      for (const f of figures) {
        if (f.reactLeft > 0) {
          f.reactLeft -= delta;
          if (f.reactLeft <= 0) play(f, f.idle, 0.8);
        } else if (f.end !== 0) {
          // Photographers raise the camera when play comes towards their goal.
          const want = Math.sign(ball.x) === f.end && Math.abs(ball.x) > 22 ? 'Shoot' : 'Rest';
          if (want !== f.idle) {
            f.idle = want;
            play(f, want, 0.6);
          }
        } else {
          f.nextIdle -= delta;
          if (f.nextIdle <= 0) {
            const idles = IDLES[f.role].filter((n) => f.actions.has(n));
            f.idle = idles[Math.floor(Math.random() * idles.length)] ?? f.idle;
            play(f, f.idle, 1.2);
            f.nextIdle = 10 + Math.random() * 20;
          }
        }
        f.mixer.update(delta);
      }
    },
    cue: (cue) => {
      switch (cue) {
        case 'goalHome':
          react(
            (f) => f.role === 'coach' || f.role === 'mascot' || f.role === 'ballboy',
            'Clap',
            6,
          );
          break;
        case 'goalAway':
          react((f) => f.role === 'manager', 'Clap', 6);
          break;
        case 'shotHome':
        case 'foulOnHome':
          react((f) => f.role === 'coach', 'Shout', 3, 0.7);
          break;
        case 'shotAway':
        case 'foulOnAway':
          react((f) => f.role === 'manager', 'Clap', 2.5, 0.35);
          break;
        case 'whistle':
          react(
            (f) => f.role === 'ballboy' || f.role === 'coach' || f.role === 'manager',
            'Clap',
            4,
          );
          break;
      }
    },
    assistantShout: () => {
      const f = figures.find((x) => x.role === assistantRole);
      if (!f) return;
      play(f, f.actions.has('Shout') ? 'Shout' : 'Clap', 0.3);
      f.reactLeft = 3.2;
    },
    dispose: () => {
      disposed = true;
      figures.forEach((f) => f.mixer.stopAllAction());
      materials.forEach((m) => m.dispose());
      geoms.forEach((g) => g.dispose());
    },
  };
}
