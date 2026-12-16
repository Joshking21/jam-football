// SPEC §11.25.2 Moving between rooms (walk.ts): a tab sends the coach to the room its screen lives in, and he walks
// there for real, from where he stands, along the floor's nav graph (nav.ts), through the corridor and its doors
// (building.ts opens them as he comes up). A click or key skips to the end; a movement key stops him and hands
// back control.
import type { Point3D, RoomId } from './types';
import { NAV_GRAPH, findNavPath, getPathLength, ROOM_KEY_NODES } from './nav';

/**
 * Paces (m/s), matched to the coach's clips (motion.ts measures each clip's stride and sets the cadence) so his
 * feet don't skate: short walks at a walk, long ones at a brisk walk (the QuickWalk clip). He only runs when the
 * player holds Shift: a manager doesn't jog down his own corridor.
 */
export const WALK_PACE = 1.75;
export const BRISK_PACE = 2.0;
export const RUN_PACE = 3.4; // a manager's jog in a suit; the Run clip's stride is 3.1 m/s, so the cadence stays natural
/** He gets going and pulls up like a person (m/s²), not at full pace from the first frame. */
export const WALK_ACCEL = 3.5;
export const WALK_DECEL = 3.0;
/** A walk aims to take about this long; longer routes go at the run pace and take more. */
export const WALK_AIM_SECONDS = 2.5;

export interface WalkStep {
  pos: Point3D;
  facing: number;
  /** His pace this step (the clips follow it: PeopleManager blends Idle/Walk/Run by his real speed). */
  speed: number;
  /** Set on the last step: call it once he has been put there. */
  arrive?: () => void;
}

interface WalkState {
  toRoom: RoomId;
  path: Point3D[];
  /** Distance along the path at each point. */
  at: number[];
  length: number;
  speed: number;
  /** His pace right now: builds up from a standstill and eases off before the end. */
  v: number;
  travelled: number;
  facing: number;
  onComplete: () => void;
}

/** The nav node in `room` nearest to (x, z). */
export function nearestNode(room: RoomId, x: number, z: number): string {
  let best = ROOM_KEY_NODES[room];
  let bestD = Infinity;
  for (const n of Object.values(NAV_GRAPH)) {
    if (n.room !== room) continue;
    const d = Math.hypot(n.pos[0] - x, n.pos[2] - z);
    if (d < bestD) {
      bestD = d;
      best = n.id;
    }
  }
  return best;
}

/** The route from where the coach stands to the room's key spot (his position first). */
export function walkRoute(from: Point3D, fromRoom: RoomId, toRoom: RoomId, toNode?: string): Point3D[] {
  const start = nearestNode(fromRoom, from[0], from[2]);
  const path = findNavPath(start, toNode ?? ROOM_KEY_NODES[toRoom]);
  if (!path.length) return [];
  const first = path[0]!;
  // He starts where he is: drop the first node if he is already on it.
  if (Math.hypot(first[0] - from[0], first[2] - from[2]) < 0.3) path.shift();
  return [[from[0], from[1], from[2]], ...path];
}

export function walkPace(length: number): number {
  return Math.min(BRISK_PACE, Math.max(WALK_PACE, length / WALK_AIM_SECONDS));
}

/** The point `dist` metres along the walk's path. */
function pointAlong(s: WalkState, dist: number): Point3D {
  let i = 1;
  while (i < s.path.length - 1 && s.at[i]! < dist) i++;
  const a = s.path[i - 1]!;
  const b = s.path[i]!;
  const seg = s.at[i]! - s.at[i - 1]!;
  const t = seg > 0 ? Math.min(1, (dist - s.at[i - 1]!) / seg) : 1;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export class CoachWalkController {
  private state: WalkState | null = null;

  /**
   * Start walking to `toRoom` (to the nav node `toNode` instead, when given: a door out of the building); false (and
   * nothing happens) when there is no route.
   */
  public startWalk(
    from: Point3D,
    facing: number,
    fromRoom: RoomId,
    toRoom: RoomId,
    onComplete: () => void,
    toNode?: string,
  ): boolean {
    if (fromRoom === toRoom) return false;
    const path = walkRoute(from, fromRoom, toRoom, toNode);
    const length = getPathLength(path);
    if (path.length < 2 || length <= 0) return false;
    const at = [0];
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1]!;
      const b = path[i]!;
      at.push(at[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
    }
    this.state = { toRoom, path, at, length, speed: walkPace(length), v: 0, travelled: 0, facing, onComplete };
    return true;
  }

  public get destination(): RoomId | null {
    return this.state?.toRoom ?? null;
  }

  /** Jump to the end of the walk: `place` puts him there, then the arrival happens. */
  public skip(place: (end: Point3D) => void) {
    const s = this.state;
    if (!s) return;
    this.state = null;
    const end = s.path[s.path.length - 1];
    if (end) place(end);
    s.onComplete();
  }

  /** Stop where he is; no arrival. */
  public cancel() {
    this.state = null;
  }

  /** Advance the walk; null when not walking. The last step carries the arrival (`arrive`). */
  public update(dt: number): WalkStep | null {
    const s = this.state;
    if (!s) return null;
    // Ease in, ease out: never faster than he can stop in the distance left (a slow last step, not a dead halt).
    const left = s.length - s.travelled;
    const cap = Math.sqrt(2 * WALK_DECEL * left) + 0.35;
    const want = Math.min(s.speed, cap);
    s.v = want > s.v ? Math.min(want, s.v + WALK_ACCEL * dt) : want;
    s.travelled = Math.min(s.length, s.travelled + Math.max(0.35, s.v) * dt);
    const pos = pointAlong(s, s.travelled);
    // He looks where he is going a stride ahead, so he starts turning before a corner (not on it).
    const ahead = pointAlong(s, Math.min(s.length, s.travelled + 1.2));
    const dx = ahead[0] - pos[0];
    const dz = ahead[2] - pos[2];
    const heading = Math.hypot(dx, dz) > 0.05 ? Math.atan2(dx, dz) : s.facing;
    let d = heading - s.facing;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    s.facing += d * Math.min(1, dt * 7);
    const step: WalkStep = { pos, facing: s.facing, speed: s.v };
    if (s.travelled >= s.length) {
      this.state = null;
      step.arrive = s.onComplete;
    }
    return step;
  }

  public isWalking(): boolean {
    return this.state !== null;
  }
}
