// Matchday in the club walk: both teams lined up along the tunnel walls before kick-off, facing the pitch, with the
// aisle between them clear so the coach walks out through the middle. The figures are the Meshy players (slim,
// stocky, keeper: tools/blender/build_pitchside.py), made in red shirts and yellow shorts/socks so they take any
// club's kit with the staff's tint (pitchside.ts). Each plays its own idle at its own pace; heights vary a little.
import * as THREE from 'three';
import type { Club } from '../core/types';
import { resolveMatchKits } from '../core/match/kits';
import { cloneModelScene, loadModelAsset } from '../render3d/modelLoader';
import { tintMaterial } from '../render3d/pitchside';

type Body = 'player_slim' | 'player_stocky' | 'player_keeper';

/** Tunnel geometry (tools/blender/build_tunnel.py): x 10.5 +- 1.5, the mouth at z 26. */
const TUNNEL_X = 10.5;
const LINE_OFFSET = 0.95; // each line's centre from the tunnel's centre line: a 1.4 m aisle between them
const FRONT_Z = 23.6; // the first man, a couple of metres short of the mouth
const GAP = 1.05;
/** Captain first, then the keeper, then the rest: the order teams walk out in. */
const ORDER: Body[] = ['player_stocky', 'player_keeper', 'player_slim', 'player_stocky', 'player_slim', 'player_slim'];

export interface TunnelLineup {
  group: THREE.Group;
  update: (dt: number) => void;
  dispose: () => void;
}

function rand(i: number): number {
  const x = Math.sin(i * 91.7 + 13.1) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * `floorAt(x, z)` gives the tunnel floor's height there (it slopes down to the pitch).
 */
export function createTunnelLineup(
  home: Club,
  away: Club | null,
  floorAt: (x: number, z: number) => number,
): TunnelLineup {
  const group = new THREE.Group();
  group.name = 'lineup_group';
  const kits = resolveMatchKits(home, away ?? home);
  const mixers: THREE.AnimationMixer[] = [];
  const materials: THREE.Material[] = [];
  let disposed = false;

  const sides = [
    { x: TUNNEL_X - LINE_OFFSET, outfield: kits.homeOutfield, gk: kits.homeGk, seed: 0 },
    // No opponent known: the visitors' line is left out rather than shown in the home kit.
    ...(away ? [{ x: TUNNEL_X + LINE_OFFSET, outfield: kits.awayOutfield, gk: kits.awayGk, seed: 50 }] : []),
  ];

  const bodies = [...new Set(ORDER)];
  for (const body of bodies) {
    void loadModelAsset(`models/pitchside/${body}.glb`).then((gltf) => {
      if (!gltf || disposed) return;
      for (const side of sides) {
        ORDER.forEach((b, i) => {
          if (b !== body) return;
          const n = side.seed + i;
          const kit = body === 'player_keeper' ? side.gk : side.outfield;
          const red = new THREE.Color(kit.shirt);
          const yellow = new THREE.Color(kit.shorts);
          const root = cloneModelScene(gltf);
          root.traverse((o) => {
            const mesh = o as THREE.Mesh;
            if (!mesh.isMesh) return;
            mesh.name = `lineup_${body}_${n}`;
            mesh.castShadow = false;
            const m = tintMaterial(mesh.material as THREE.Material, red, yellow, 0.062, true);
            materials.push(m);
            mesh.material = m;
          });
          const mixer = new THREE.AnimationMixer(root);
          // Mostly waiting; a few shake out or gee the line up.
          const pick = rand(n);
          const clipName = pick < 0.55 ? 'Wait' : pick < 0.8 ? 'Loose' : 'Clap';
          const clip = gltf.animations.find((c) => c.name === clipName) ?? gltf.animations[0];
          if (clip) {
            const a = mixer.clipAction(clip);
            a.play();
            a.time = rand(n + 7) * clip.duration;
            mixer.timeScale = 0.85 + rand(n + 3) * 0.3;
          }
          mixer.update(0);
          mixers.push(mixer);
          // Slight jitter so the lines aren't drilled, and a few centimetres of height either way.
          const x = side.x + (rand(n + 11) - 0.5) * 0.12;
          const z = FRONT_Z - i * GAP + (rand(n + 13) - 0.5) * 0.15;
          root.scale.setScalar(0.96 + rand(n + 17) * 0.08);
          root.position.set(x, floorAt(x, z), z);
          // Facing the pitch (+z), a little turned now and then.
          root.rotation.y = (rand(n + 19) - 0.5) * 0.35;
          group.add(root);
        });
      }
    });
  }

  return {
    group,
    update: (dt) => {
      for (const m of mixers) m.update(dt);
    },
    dispose: () => {
      disposed = true;
      group.removeFromParent();
      materials.forEach((m) => m.dispose());
      mixers.forEach((m) => m.stopAllAction());
    },
  };
}
