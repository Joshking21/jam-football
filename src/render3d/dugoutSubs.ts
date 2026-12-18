// The substitutes in both dugouts (playtest 18 Dec): each the real player on his own Meshy body (club3d/squadBodies),
// seated in a bucket seat with his tracksuit jacket on over his kit, as benches sit. They breathe, turn their heads
// to follow the ball, now and then lean to a neighbour; on a goal for their side they are up off their seats
// clapping, and a man who goes on leaves his seat empty.
import * as THREE from 'three';
import type { Club, Player } from '../core/types';
import { resolveMatchKits } from '../core/match/kits';
import { dressPlayer, loadSquadBodies, tracksuitColours, type DressedPlayer } from '../club3d/squadBodies';
import { hipsHeight, setTracksuit } from './mocapRig';
import { DUGOUT } from './dugouts';
import type { BodyName } from './playerBodies';
import { reach } from './armReach';

/** The seat pan's top (dugouts.ts: pan centred at 0.46, 0.12 thick) and its centre line. */
const SEAT_TOP = 0.52;
const SEAT_Z = DUGOUT.back + 0.62;
/** The hip joint above the seat pan when seated (as squadPeople's bench). */
const HIP_OVER_SEAT = 0.17;

interface Sub {
  player: Player;
  man: DressedPlayer;
  head: THREE.Bone | null;
  headRest: THREE.Quaternion;
  seatY: number;
  side: 'home' | 'away';
  up: number;
  gone: boolean;
}

export interface DugoutSubs {
  group: THREE.Group;
  update: (dt: number, ball: THREE.Vector3) => void;
  goal: (side: 'home' | 'away') => void;
  /** He has gone on: his seat stays empty. */
  subOn: (playerId: string) => void;
  dispose: () => void;
}

export function createDugoutSubs(
  home: Club,
  away: Club,
  homeBench: Player[],
  awayBench: Player[],
  /** Which benches are filled: both, or (Low quality) only the user's. */
  sides: ('home' | 'away')[],
): DugoutSubs {
  const group = new THREE.Group();
  group.name = 'DugoutSubs';
  const subs: Sub[] = [];
  let disposed = false;

  if (sides.length) {
    void loadSquadBodies().then((library) => {
      if (!library || disposed) return;
      const seatX = (side: 'home' | 'away', i: number) => {
        const cx = side === 'home' ? -DUGOUT.centreX : DUGOUT.centreX;
        const pitch = (DUGOUT.length - 0.6) / DUGOUT.seats;
        return cx - DUGOUT.length / 2 + 0.3 + pitch * (i + 0.5);
      };
      const seat = (side: 'home' | 'away', club: Club, bench: Player[]) => {
        const kits = resolveMatchKits(home, away);
        const suit = tracksuitColours(club);
        const used = new Set<BodyName>();
        // Seats from the halfway end outward, leaving the first free for the coaches stepping in and out.
        const order = side === 'home' ? [9, 8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8, 9];
        bench.slice(0, 7).forEach((p, k) => {
          const isGK = p.positions[0]?.pos === 'GK';
          const kit = side === 'home' ? (isGK ? kits.homeGk : kits.homeOutfield) : isGK ? kits.awayGk : kits.awayOutfield;
          const man = dressPlayer(library, p, kit, isGK, used);
          setTracksuit(man.dressed, 'top', suit);
          const scale = man.dressed.baseScale.y;
          const hips = hipsHeight(library.bodies[man.body].gltf) * scale;
          const seatY = -(hips - (SEAT_TOP + HIP_OVER_SEAT * (hips / 0.95)));
          man.group.position.set(seatX(side, order[k]!), seatY, SEAT_Z);
          man.group.rotation.y = 0; // facing the pitch (+z)
          man.play('Sit', 0);
          man.mixer.update(Math.random() * 4);
          const head = man.dressed.bones.get('Head') ?? null;
          group.add(man.group);
          subs.push({ player: p, man, head, headRest: head ? head.quaternion.clone() : new THREE.Quaternion(), seatY, side, up: 0, gone: false });
        });
      };
      if (sides.includes('home')) seat('home', home, homeBench);
      if (sides.includes('away')) seat('away', away, awayBench);
    });
  }

  const q = new THREE.Quaternion();
  const Y = new THREE.Vector3(0, 1, 0);
  return {
    group,
    update: (dt, ball) => {
      for (const s of subs) {
        if (s.gone) continue;
        if (s.up > 0) {
          s.up -= dt;
          if (s.up <= 0) {
            s.man.play('Sit', 0.5);
            s.man.group.position.y = s.seatY;
          }
        }
        if (s.head) s.head.quaternion.copy(s.headRest);
        s.man.mixer.update(dt);
        if (s.up <= 0) handsOnThighs(s);
        // Heads follow the ball (they sit facing +z).
        if (s.head && s.up <= 0) {
          const p = s.man.group.position;
          const a = Math.atan2(ball.x - p.x, ball.z - p.z);
          s.head.quaternion.premultiply(q.setFromAxisAngle(Y, THREE.MathUtils.clamp(a, -1.1, 1.1) * 0.65));
        }
      }
    },
    goal: (side) => {
      for (const s of subs) {
        if (s.gone || s.side !== side) continue;
        // Up off the seat, applauding, then back down.
        s.up = 4 + Math.random() * 1.5;
        s.man.group.position.y = 0;
        s.man.play(s.man.actions.has('Clap') ? 'Clap' : 'Cheer', 0.25);
      }
    },
    subOn: (id) => {
      const s = subs.find((x) => x.player.id === id);
      if (!s) return;
      s.gone = true;
      s.man.group.visible = false;
    },
    dispose: () => {
      disposed = true;
      for (const s of subs) {
        s.man.mixer.stopAllAction();
        s.man.dressed.materials.forEach((m) => m.dispose());
        s.man.dressed.printTex?.dispose();
      }
      group.removeFromParent();
    },
  };
}

const _t = new THREE.Vector3();
const _k = new THREE.Vector3();
const _p = new THREE.Vector3();
const FWD = new THREE.Vector3(0, 0, 1);
const LEFT = new THREE.Vector3(1, 0, 0);

/**
 * Hands at rest on the thighs, as squadPeople's bench: the seated move was made on the coach, whose arms are longer,
 * so on a player's body they hang out in the air. Each hand reaches two thirds of the way down its thigh, elbows
 * out and back. The subs face +z, so their left is +x.
 */
function handsOnThighs(s: { man: DressedPlayer }) {
  const b = s.man.dressed.bones;
  s.man.group.updateMatrixWorld(true);
  for (const sd of ['Left', 'Right'] as const) {
    const hip = b.get(`${sd}UpLeg`);
    const knee = b.get(`${sd}Leg`);
    const arm = b.get(`${sd}Arm`);
    const fore = b.get(`${sd}ForeArm`);
    const hand = b.get(`${sd}Hand`);
    if (!hip || !knee || !arm || !fore || !hand) continue;
    const out = sd === 'Left' ? 1 : -1;
    const target = hip.getWorldPosition(_t).lerp(knee.getWorldPosition(_k), 0.62).addScaledVector(LEFT, out * 0.035);
    target.y += 0.075;
    const pole = _p.copy(FWD).multiplyScalar(-1).addScaledVector(LEFT, out * 0.7).add(_k.set(0, -0.25, 0));
    reach(arm, fore, hand, target, pole, 1);
  }
}
