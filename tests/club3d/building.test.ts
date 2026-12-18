// One continuous building (src/club3d/building.ts) and the real walk between rooms (src/club3d/walk.ts).
import { describe, it, expect } from 'vitest';
import {
  roomAt,
  visibleRooms,
  corridorClip,
  roomClip,
  wantsThroughDoor,
  doorMayShut,
  doorSide,
  doorwayOf,
  DOORWAYS,
  NO_CLIP,
} from '../../src/club3d/building';
import { CoachWalkController, walkRoute, walkPace, BRISK_PACE, WALK_PACE } from '../../src/club3d/walk';
import { ROOM_DEFINITIONS } from '../../src/club3d/rooms';

describe('building: which room he is in', () => {
  it('crosses from the corridor into each room through its doorway', () => {
    for (const d of DOORWAYS) {
      const into = d.side === 'P' ? 0.3 : -0.3;
      expect(roomAt(ROOM_DEFINITIONS, d.x, d.z + into, 'corridor')).toBe(d.room);
      expect(roomAt(ROOM_DEFINITIONS, d.x, d.z - into, d.room)).toBe('corridor');
    }
  });

  it('the small rooms win over the tunnel, whose box covers the stand above them', () => {
    expect(roomAt(ROOM_DEFINITIONS, -12, 6, 'corridor')).toBe('office');
    expect(roomAt(ROOM_DEFINITIONS, 4, 6, 'corridor')).toBe('dressing');
    expect(roomAt(ROOM_DEFINITIONS, 10.5, 12, 'corridor')).toBe('tunnel');
  });

  it('keeps the room he is in while he is inside it', () => {
    expect(roomAt(ROOM_DEFINITIONS, 10.5, 1.5, 'tunnel')).toBe('tunnel');
    expect(roomAt(ROOM_DEFINITIONS, -12, 1.5, 'office')).toBe('office');
  });
});

describe('building: what shows', () => {
  const shut = () => 0;
  const officeOpen = (r: string) => (r === 'office' ? 1 : 0);

  it('a room with its door shut still shows the corridor (its door leaf)', () => {
    expect(visibleRooms('office', 'office', shut).sort()).toEqual(['corridor', 'office']);
  });

  it('the corridor through an open door, and the room from the corridor', () => {
    expect(visibleRooms('office', 'office', officeOpen).sort()).toEqual(['corridor', 'office']);
    const fromCorridor = visibleRooms('corridor', 'corridor', officeOpen);
    expect(fromCorridor).toContain('office');
    expect(fromCorridor).toContain('tunnel'); // the arch is always open
    expect(fromCorridor).not.toContain('boardroom');
  });

  it('outside, only where he is', () => {
    expect(visibleRooms('exterior', 'exterior', () => 1)).toEqual(['exterior']);
  });
});

describe('building: shared walls', () => {
  it('from the corridor each room is cut at its own floor edge, its wall copy gone', () => {
    expect(roomClip('office', 'corridor')).toBeCloseTo(1.501);
    expect(roomClip('press', 'corridor')).toBeCloseTo(-3.001);
  });

  it('a room is never cut seen from inside it', () => {
    expect(roomClip('office', 'office')).toBe(-NO_CLIP);
    expect(roomClip('press', 'press')).toBe(NO_CLIP);
  });

  it('the corridor drops its tunnel stub, and its wall behind a room seen from inside', () => {
    expect(corridorClip('corridor').pitch).toBeCloseTo(1.61);
    expect(corridorClip('office').pitch).toBeLessThan(1.4);
    expect(corridorClip('press').carPark).toBeGreaterThan(-3.0);
  });

  it('a door opens only when he is at it and walking into it', () => {
    const d = doorwayOf('office')!; // wall z 1.5, room at +z
    // At the door from the corridor, walking in (+z): yes.
    expect(wantsThroughDoor(d, -12, 0.9, 0, 1)).toBe(true);
    // Same spot, walking along the corridor or away: no.
    expect(wantsThroughDoor(d, -12, 0.9, 1, 0)).toBe(false);
    expect(wantsThroughDoor(d, -12, 0.9, 0, -1)).toBe(false);
    // Coming up the corridor 2 m off: no (it used to swing open from 2.4 m).
    expect(wantsThroughDoor(d, -12, -0.5, 0, 1)).toBe(false);
    // Off to the side of the opening: no.
    expect(wantsThroughDoor(d, -13.4, 1.0, 0, 1)).toBe(false);
    // From inside the office, walking out (-z): yes.
    expect(wantsThroughDoor(d, -12, 2.2, 0.2, -1)).toBe(true);
    expect(doorSide(d, 2.2)).toBe(1);
    expect(doorSide(d, 0.9)).toBe(-1);
    // The arch never needs opening.
    expect(wantsThroughDoor(doorwayOf('tunnel')!, 10.5, 1.0, 0, 1)).toBe(false);
  });

  it('an open door shuts once he has walked on', () => {
    const d = doorwayOf('office')!;
    expect(doorMayShut(d, -12, 1.9)).toBe(false); // in the doorway
    expect(doorMayShut(d, -12, 3.4)).toBe(true); // well into the office
    expect(doorMayShut(d, -15, 0.8)).toBe(true); // off down the corridor
  });
});

describe('walk: he walks from where he stands', () => {
  it('starts at his feet and ends at the room', () => {
    const route = walkRoute([-11, 0, 6], 'office', 'dressing');
    expect(route[0]).toEqual([-11, 0, 6]);
    expect(route[route.length - 1]).toEqual([4, 0, 6.5]);
  });

  it('a long route is a brisk walk, never a run', () => {
    expect(walkPace(40)).toBe(BRISK_PACE);
    expect(walkPace(2)).toBe(WALK_PACE);
  });

  it('moves along the route and arrives once', () => {
    const w = new CoachWalkController();
    let arrived = 0;
    expect(w.startWalk([-11.8, 0, 5], 0, 'office', 'boardroom', () => arrived++)).toBe(true);
    let last = null;
    for (let i = 0; i < 1500 && w.isWalking(); i++) {
      const step = w.update(1 / 60);
      step?.arrive?.();
      last = step;
    }
    expect(arrived).toBe(1);
    expect(last!.pos[0]).toBeCloseTo(-4.65);
    expect(last!.pos[2]).toBeCloseTo(3.2);
  });

  it('he builds up pace and slows before the end', () => {
    const w = new CoachWalkController();
    w.startWalk([-11.8, 0, 5], 0, 'office', 'boardroom', () => {});
    const speeds: number[] = [];
    for (let i = 0; i < 1500 && w.isWalking(); i++) speeds.push(w.update(1 / 60)!.speed);
    expect(speeds[0]).toBeLessThan(0.2);
    expect(Math.max(...speeds)).toBeGreaterThan(WALK_PACE);
    expect(speeds[speeds.length - 1]).toBeLessThan(1);
  });

  it('a skip puts him at the end before arriving', () => {
    const w = new CoachWalkController();
    const seen: number[][] = [];
    w.startWalk([-11.8, 0, 5], 0, 'office', 'press', () => seen.push([1]));
    w.skip((end) => seen.unshift(end));
    expect(seen[0]).toEqual([-5, 0, -7.0]);
    expect(seen.length).toBe(2);
    expect(w.isWalking()).toBe(false);
  });
});
