import { describe, expect, it } from 'vitest';
import { lookForPlayer } from '../../src/render3d/playerLook';
import type { Player } from '../../src/core/types';

const mk = (i: number, pos = 'CM', heightCm = 180, age = 25) =>
  ({ id: `t${i}`, age, heightCm, positions: [{ pos, familiarity: 100 }] }) as unknown as Player;

describe('player looks', () => {
  it('is the same every time for one player', () => {
    expect(lookForPlayer(mk(1), false, '#ff0000')).toEqual(lookForPlayer(mk(1), false, '#ff0000'));
  });

  it('follows height and stays in range', () => {
    expect(lookForPlayer(mk(2, 'GK', 198), true, '#0f0').height).toBeCloseTo(1.1, 2);
    expect(lookForPlayer(mk(3, 'RW', 168), false, '#f00').height).toBeCloseTo(168 / 180, 3);
    for (let i = 0; i < 200; i++) {
      const l = lookForPlayer(mk(i, i % 2 ? 'CB' : 'LW', 168 + (i % 30)), false, '#f00');
      for (const b of l.build) expect(b).toBeGreaterThan(0.85), expect(b).toBeLessThan(1.15);
    }
  });

  it('varies across a squad, and only keepers wear gloves', () => {
    const looks = Array.from({ length: 60 }, (_, i) => lookForPlayer(mk(i), false, '#f00'));
    expect(new Set(looks.map((l) => l.hairStyle)).size).toBeGreaterThanOrEqual(5);
    expect(new Set(looks.map((l) => l.beard)).size).toBe(4);
    expect(looks.some((l) => l.tatArms.some((t) => t > 0))).toBe(true);
    expect(looks.every((l) => l.gloves === null)).toBe(true);
    expect(lookForPlayer(mk(5, 'GK'), true, '#0f0').gloves).not.toBeNull();
  });
});
