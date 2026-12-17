import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { officialCues, type SignalPlan, type SignalInput } from '../../src/render3d/officialSignals';

const plan = (p: Partial<SignalPlan> & Pick<SignalPlan, 't' | 'type'>): SignalPlan => ({
  side: 'home',
  half: 1,
  kicker: null,
  kickT: p.t + 3,
  celebrateFrom: p.t,
  ...p,
});

// Linesman 0 runs the z < 0 touchline (covers x < 0), linesman 1 the z > 0 touchline (covers x > 0).
const base = (over: Partial<SignalInput>): SignalInput => ({
  pt: 0,
  plans: [],
  ball: new THREE.Vector3(),
  referee: new THREE.Vector3(5, 0, -8),
  linesmen: [new THREE.Vector3(-20, 0, -34.5), new THREE.Vector3(20, 0, 34.5)],
  playerPos: () => null,
  ...over,
});

const mainDir = (c: { gesture: { main?: unknown } | null }) => {
  const m = c.gesture?.main as { kind: string; dir?: THREE.Vector3 } | undefined;
  return m?.kind === 'dir' ? m.dir! : null;
};

describe('Officials signals (Laws of the Game)', () => {
  it('throw-in: the linesman on that touchline raises his flag at 45 deg toward the team awarded it', () => {
    // Home attacks +x in the first half; ball out on the z > 0 touchline.
    const c = officialCues(base({ pt: 11, ball: new THREE.Vector3(15, 2, 34), plans: [plan({ t: 10, type: 'THROW_IN' })] }));
    expect(c.linesmen[0]!.gesture).toBeNull();
    const d = mainDir(c.linesmen[1]!)!;
    expect(c.linesmen[1]!.gesture!.flag).toBe(true);
    expect(d.x).toBeGreaterThan(0.6);
    expect(d.y).toBeGreaterThan(0.6);
    // Second half, home attacks -x: the flag points the other way.
    const c2 = officialCues(base({ pt: 11, ball: new THREE.Vector3(15, 2, 34), plans: [plan({ t: 10, type: 'THROW_IN', half: 2 })] }));
    expect(mainDir(c2.linesmen[1]!)!.x).toBeLessThan(-0.6);
    // Signal dropped once the throw is taken.
    const c3 = officialCues(base({ pt: 13.2, ball: new THREE.Vector3(15, 2, 34), plans: [plan({ t: 10, type: 'THROW_IN' })] }));
    expect(c3.linesmen[1]!.gesture).toBeNull();
  });

  it('offside: flag straight up level with the player, then across at the third he stood in; referee arm up', () => {
    const offender = new THREE.Vector3(38, 0, 30); // near the z > 0 line (the attacking end's linesman)
    const inp = { plans: [plan({ t: 20, type: 'OFFSIDE', kicker: 'p9' })], playerPos: () => offender };
    const up = officialCues(base({ ...inp, pt: 20.5 }));
    const d = mainDir(up.linesmen[1]!)!;
    expect(d.y).toBeGreaterThan(0.95);
    expect(up.linesmen[1]!.target!.x).toBeCloseTo(38);
    expect(up.referee.gesture).toBeNull();
    const across = officialCues(base({ ...inp, pt: 22 }));
    const a = mainDir(across.linesmen[1]!)!;
    expect(a.y).toBeLessThan(-0.5); // near third: flag down
    expect(a.z).toBeLessThan(-0.5); // pointing into the pitch
    expect(mainDir(across.referee)!.y).toBeGreaterThan(0.9); // indirect free kick
    // The far third: flag up across the pitch.
    const far = officialCues(base({ ...inp, pt: 22, playerPos: () => new THREE.Vector3(38, 0, -30) }));
    expect(mainDir(far.linesmen[1]!)!.y).toBeGreaterThan(0.5);
  });

  it('keeps the referee arm up for the free kick after an offside, until it is taken', () => {
    const plans = [plan({ t: 20, type: 'OFFSIDE', kicker: 'p9' }), plan({ t: 23, type: 'FREE_KICK', side: 'away', kickT: 27 })];
    expect(mainDir(officialCues(base({ pt: 26, plans })).referee)!.y).toBeGreaterThan(0.9);
    expect(officialCues(base({ pt: 27.6, plans })).referee.gesture).toBeNull();
  });

  it('foul: whistle first, then the arm up toward the fouled team’s attack', () => {
    const plans = [plan({ t: 30, type: 'FOUL', side: 'away' })]; // away fouled; home (attacks +x) gets it
    expect(officialCues(base({ pt: 30.3, plans })).referee.gesture!.main).toEqual({ kind: 'mouth' });
    const d = mainDir(officialCues(base({ pt: 31.5, plans })).referee)!;
    expect(d.x).toBeGreaterThan(0.5);
    expect(d.y).toBeGreaterThan(0.5);
  });

  it('card: the referee goes to the player, faces him and holds the card up', () => {
    const p = new THREE.Vector3(10, 0, 0);
    const c = officialCues(base({ pt: 42, referee: new THREE.Vector3(13, 0, 0), playerPos: () => p, plans: [plan({ t: 40, type: 'YELLOW', kicker: 'p4' })] }));
    expect(c.referee.card).toBe('yellow');
    expect(mainDir(c.referee)!.y).toBeGreaterThan(0.9);
    expect(c.referee.target!.x).toBeCloseTo(12.2);
    expect(c.referee.face!).toBeCloseTo(-Math.PI / 2);
    const red = officialCues(base({ pt: 42, referee: new THREE.Vector3(13, 0, 0), playerPos: () => p, plans: [plan({ t: 40, type: 'RED', kicker: 'p4' })] }));
    expect(red.referee.card).toBe('red');
  });

  it('corner: the linesman at that end goes to the flag and points down at it', () => {
    const c = officialCues(base({ pt: 51, ball: new THREE.Vector3(52.4, 0.1, 33.9), plans: [plan({ t: 50, type: 'CORNER' })] }));
    expect(c.linesmen[1]!.target!.x).toBeCloseTo(50.5);
    expect(mainDir(c.linesmen[1]!)!.y).toBeLessThan(-0.6);
    // A corner at the far end on the other linesman's line is not signalled by the wrong man.
    const c2 = officialCues(base({ pt: 51, ball: new THREE.Vector3(-52.4, 0.1, 33.9), plans: [plan({ t: 50, type: 'CORNER' })] }));
    expect(c2.linesmen[1]!.gesture).toBeNull();
  });

  it('goal kick: flag held level across the pitch at the goal area; penalty: referee points at the spot', () => {
    const c = officialCues(base({ pt: 61, ball: new THREE.Vector3(-47, 0.1, 5), plans: [plan({ t: 60, type: 'GOAL_KICK', side: 'away' })] }));
    const d = mainDir(c.linesmen[0]!)!;
    expect(Math.abs(d.y)).toBeLessThan(0.1);
    expect(d.z).toBeGreaterThan(0.9);
    expect(c.linesmen[0]!.target!.x).toBeCloseTo(-47);
    const pen = officialCues(base({ pt: 72, referee: new THREE.Vector3(30, 0, 0), plans: [plan({ t: 70, type: 'PENALTY_AWARDED' })] }));
    const pd = mainDir(pen.referee)!;
    expect(pd.x).toBeGreaterThan(0.8); // toward the spot at x = +41.5
    expect(pd.y).toBeLessThan(0);
  });
});
