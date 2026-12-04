// One continuous building (docs/WIP-club-build.md §6): the corridor and the rooms off it are all in world
// coordinates, so the coach walks from one into the next through real doorways instead of the screen swapping rooms.
//
// - Which room a point is in: the smallest room whose floor plan holds it (the tunnel's box also covers the stand
//   above the rooms, so smaller rooms win), keeping the current room while he is still inside it.
// - What shows: the room the camera is in and the room the coach is in; from the corridor, every room whose door is
//   open (and the tunnel, whose arch is always open); from a room with its door open, the corridor.
// - Shared walls: each Blender room has its own copy of the wall it shares with the corridor, built just outside
//   its own floor (corridor wall z 1.5..1.6, office wall 1.4..1.5). Seen from one side, the other room is clipped at
//   the wall so its copy never shows through (clip planes; the counts never change, so no shader recompiles).
import type { RoomId, RoomBounds } from './types';

/** Rooms joined by doorways you can walk through. Outside (exterior, training) is still reached by a fade. */
export const INDOOR: ReadonlySet<RoomId> = new Set<RoomId>(['corridor', 'office', 'boardroom', 'dressing', 'press', 'tunnel']);

export interface Doorway {
  room: RoomId;
  /** Centre of the opening on the corridor wall (world x, z). */
  x: number;
  z: number;
  width: number;
  /** 'P' the pitch-side wall (z 1.5, the room is at +z), 'C' the car-park side (z -3.0, the room at -z). */
  side: 'P' | 'C';
  /** An open arch (the tunnel): no door leaves, always open. */
  arch?: boolean;
}

/** The corridor's doorways (tools/blender/build_corridor.py DOORS). */
export const DOORWAYS: readonly Doorway[] = [
  { room: 'office', x: -12, z: 1.5, width: 1.0, side: 'P' },
  { room: 'boardroom', x: -6.6, z: 1.5, width: 1.0, side: 'P' },
  { room: 'dressing', x: 1.5, z: 1.5, width: 1.8, side: 'P' },
  { room: 'press', x: -5, z: -3.0, width: 1.2, side: 'C' },
  { room: 'tunnel', x: 10.5, z: 1.5, width: 3.0, side: 'P', arch: true },
];

export function doorwayOf(room: RoomId): Doorway | undefined {
  return DOORWAYS.find((d) => d.room === room);
}

/** A door opens when the coach comes this close to it (m, on the floor), and shuts once he is further than CLOSE. */
export const DOOR_OPEN_DIST = 2.4;
export const DOOR_CLOSE_DIST = 2.9;

export function doorShouldOpen(d: Doorway, x: number, z: number, wasOpen: boolean): boolean {
  if (d.arch) return true;
  const dist = Math.hypot(x - d.x, z - d.z);
  return dist < (wasOpen ? DOOR_CLOSE_DIST : DOOR_OPEN_DIST);
}

function inside(b: RoomBounds, x: number, z: number, pad = 0): boolean {
  return x >= b.min[0] - pad && x <= b.max[0] + pad && z >= b.min[2] - pad && z <= b.max[2] + pad;
}

function area(b: RoomBounds): number {
  return (b.max[0] - b.min[0]) * (b.max[2] - b.min[2]);
}

/**
 * The room at (x, z): the current room while he is still inside it, else the smallest room that holds the point,
 * else the current room (he is in a doorway's reveal or the model's bounds are tight).
 */
export function roomAt(
  defs: Record<RoomId, { bounds: RoomBounds }>,
  x: number,
  z: number,
  current: RoomId,
  candidates: Iterable<RoomId> = INDOOR,
): RoomId {
  if (inside(defs[current].bounds, x, z)) return current;
  let best: RoomId | null = null;
  let bestArea = Infinity;
  for (const id of candidates) {
    const b = defs[id].bounds;
    if (!inside(b, x, z)) continue;
    const a = area(b);
    if (a < bestArea) {
      bestArea = a;
      best = id;
    }
  }
  return best ?? current;
}

/** Can the camera in `view` stand in for the coach in `coach` (the same room, or either side of one doorway)? */
export function neighbours(a: RoomId, b: RoomId): boolean {
  if (a === b) return true;
  if (a === 'corridor') return !!doorwayOf(b);
  if (b === 'corridor') return !!doorwayOf(a);
  return false;
}

/**
 * The rooms to draw. `open(room)` is how far that room's door stands open (0..1).
 * Outside, only the room he is in.
 */
export function visibleRooms(view: RoomId, coach: RoomId, open: (room: RoomId) => number): RoomId[] {
  if (!INDOOR.has(coach)) return [coach];
  const set = new Set<RoomId>([view, coach]);
  if (set.has('corridor') || set.has('tunnel')) {
    set.add('corridor');
    set.add('tunnel');
    for (const d of DOORWAYS) if (open(d.room) > 0.001) set.add(d.room);
  }
  for (const r of [view, coach]) if (r !== 'corridor' && doorwayOf(r) && open(r) > 0.001) set.add('corridor');
  return [...set];
}

/** No clipping (the plane's constant puts everything on the kept side). */
export const NO_CLIP = 1e5;

/** Corridor: keeps z < pitch and z > carPark. Other rooms: keeps z > keep (pitch side) or z < keep (car-park side). */
export interface CorridorClip {
  pitch: number;
  carPark: number;
}

/**
 * Where the corridor is cut, seen from `view`. Its pitch-side wall stands in the rooms' space (z 1.5..1.6) and its
 * stub of a tunnel runs on to z 7.5; with the real tunnel always shown alongside, the stub is cut at the wall.
 */
export function corridorClip(view: RoomId): CorridorClip {
  let pitch = 1.61; // keep the wall (to 1.6) and the first of the tunnel floor in the arch; drop the stub
  if (view === 'office' || view === 'boardroom' || view === 'dressing') pitch = 1.395; // behind that room's wall
  if (view === 'tunnel') pitch = 1.48;
  const carPark = view === 'press' ? -2.895 : -NO_CLIP; // the press room's wall stands at -3.0..-2.9
  return { pitch, carPark };
}

/** Where a room off the corridor is cut, seen from `view`: at its own floor's edge, so its wall copy goes. */
export function roomClip(room: RoomId, view: RoomId): number {
  const d = doorwayOf(room);
  if (!d) return -NO_CLIP; // outside rooms carry no planes
  if (room === view) return d.side === 'P' ? -NO_CLIP : NO_CLIP;
  if (room === 'tunnel') return 1.61;
  return d.side === 'P' ? 1.501 : -3.001;
}
