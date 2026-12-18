// Matchday in the club walk: both teams lined up along the tunnel walls before kick-off, facing the pitch, with the
// aisle between them clear so the coach walks out through the middle. The men are the real players of both clubs,
// each on his Meshy match body and dressed as himself in his club's kit (squadBodies.ts). Captain first, then the
// keeper, then the rest, the order teams walk out in. Most wait; a few shake out their legs or gee the line up, and
// heads turn to the coach as he walks past.
import * as THREE from 'three';
import type { Club, Player } from '../core/types';
import { resolveMatchKits } from '../core/match/kits';
import { dressPlayer, loadSquadBodies, type DressedPlayer } from './squadBodies';
import type { BodyName } from '../render3d/playerBodies';

/** Tunnel geometry (tools/blender/build_tunnel.py): x 10.5 +- 1.5, the mouth at z 26. */
const TUNNEL_X = 10.5;
const LINE_OFFSET = 0.95; // each line's centre from the tunnel's centre line: a 1.4 m aisle between them
const FRONT_Z = 23.6; // the first man, a couple of metres short of the mouth
const GAP = 1.05;
const PER_SIDE = 6;

export interface TunnelLineup {
  group: THREE.Group;
  /** `coach`: where the coach is (heads turn to him as he passes), or null. */
  update: (dt: number, coach?: THREE.Vector3 | null) => void;
  dispose: () => void;
}

function rand(i: number): number {
  const x = Math.sin(i * 91.7 + 13.1) * 43758.5453;
  return x - Math.floor(x);
}

/** Captain (the first outfield man) at the front, then the keeper, then the rest. */
function walkOutOrder(players: Player[]): Player[] {
  const gk = players.find((p) => p.positions[0]?.pos === 'GK');
  const outfield = players.filter((p) => p !== gk);
  return [outfield[0], gk, ...outfield.slice(1)].filter((p): p is Player => !!p).slice(0, PER_SIDE);
}

interface Man {
  man: DressedPlayer;
  head: THREE.Bone | null;
  headRest: THREE.Quaternion;
  baseYaw: number;
  look: number;
}

/**
 * `floorAt(x, z)` gives the tunnel floor's height there (it slopes down to the pitch).
 */
export function createTunnelLineup(
  home: Club,
  away: Club | null,
  squads: { home: Player[]; away: Player[] },
  floorAt: (x: number, z: number) => number,
): TunnelLineup {
  const group = new THREE.Group();
  group.name = 'lineup_group';
  const kits = resolveMatchKits(home, away ?? home);
  const men: Man[] = [];
  let disposed = false;

  const sides = [
    { x: TUNNEL_X - LINE_OFFSET, outfield: kits.homeOutfield, gk: kits.homeGk, seed: 0, players: squads.home },
    // No opponent known: the visitors' line is left out rather than shown in the home kit.
    ...(away
      ? [{ x: TUNNEL_X + LINE_OFFSET, outfield: kits.awayOutfield, gk: kits.awayGk, seed: 50, players: squads.away }]
      : []),
  ];

  void loadSquadBodies().then((library) => {
    if (!library || disposed) return;
    for (const side of sides) {
      const used = new Set<BodyName>();
      walkOutOrder(side.players).forEach((p, i) => {
        const n = side.seed + i;
        const isGK = p.positions[0]?.pos === 'GK';
        const man = dressPlayer(library, p, isGK ? side.gk : side.outfield, isGK, used);
        const pick = rand(n);
        man.play(pick < 0.55 ? 'Idle' : pick < 0.8 ? 'Loose' : 'Clap', 0);
        man.mixer.update(0);
        // Slight jitter so the lines aren't drilled.
        const x = side.x + (rand(n + 11) - 0.5) * 0.12;
        const z = FRONT_Z - i * GAP + (rand(n + 13) - 0.5) * 0.15;
        man.group.position.set(x, floorAt(x, z), z);
        // Facing the pitch (+z), a little turned now and then.
        const baseYaw = (rand(n + 19) - 0.5) * 0.35;
        man.group.rotation.y = baseYaw;
        man.group.traverse((o) => ((o as THREE.Mesh).isMesh ? ((o as THREE.Mesh).castShadow = false) : null));
        group.add(man.group);
        const head = man.dressed.bones.get('Head') ?? null;
        men.push({ man, head, headRest: head ? head.quaternion.clone() : new THREE.Quaternion(), baseYaw, look: 0 });
      });
    }
  });

  const toCoach = new THREE.Vector3();
  return {
    group,
    update: (dt, coach) => {
      for (const m of men) {
        // From rest each frame: a clip without a head track would otherwise add the turn up frame on frame.
        if (m.head) m.head.quaternion.copy(m.headRest);
        m.man.mixer.update(dt);
        // The coach walking the aisle: the nearest men turn their heads to him (up to ~50 deg), then back.
        let want = 0;
        if (coach) {
          toCoach.copy(coach).sub(m.man.group.position);
          const d = Math.hypot(toCoach.x, toCoach.z);
          if (d < 3.2) {
            const ang = Math.atan2(toCoach.x, toCoach.z) - m.baseYaw;
            want = THREE.MathUtils.clamp(Math.atan2(Math.sin(ang), Math.cos(ang)), -0.9, 0.9);
          }
        }
        m.look += (want - m.look) * Math.min(1, dt * 4);
        if (m.head && Math.abs(m.look) > 0.001) m.head.rotateY(m.look);
      }
    },
    dispose: () => {
      disposed = true;
      group.removeFromParent();
      men.forEach((m) => m.man.mixer.stopAllAction());
    },
  };
}
