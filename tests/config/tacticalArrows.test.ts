import { describe, expect, it } from 'vitest';
import { computeSlotArrows } from '../../src/config/tacticalArrows';

describe('computeSlotArrows', () => {
  it('draws attacking orders solid and defensive ones dashed', () => {
    const arrows = computeSlotArrows(80, 8, ['sitNarrower'], ['trackRuns']);
    const att = arrows.find((a) => a.kind === 'att')!;
    const def = arrows.find((a) => a.kind === 'def')!;
    expect(att.tag).toBe('CUT IN');
    expect(att.dashed).toBe(false);
    // Cuts inside: ends nearer the middle than it starts.
    expect(Math.abs(att.points.at(-1)![1] - 34)).toBeLessThan(Math.abs(8 - 34));
    expect(def.tag).toBe('TRACK');
    expect(def.dashed).toBe(true);
    expect(def.points.at(-1)![0]).toBeLessThan(80);
  });

  it('keeps every point on the pitch', () => {
    const arrows = computeSlotArrows(102, 66, ['getForward', 'crossFromByline'], ['closeDownMore']);
    for (const a of arrows)
      for (const [x, y] of a.points) {
        expect(x).toBeGreaterThanOrEqual(1);
        expect(x).toBeLessThanOrEqual(104);
        expect(y).toBeGreaterThanOrEqual(1);
        expect(y).toBeLessThanOrEqual(67);
      }
  });

  it('falls back to a subtle role habit when no order is given', () => {
    const arrows = computeSlotArrows(70, 10, [], [], 'inside_forward', 'w_track');
    expect(arrows).toHaveLength(2);
    expect(arrows.every((a) => a.subtle)).toBe(true);
    expect(computeSlotArrows(70, 10, [], [], 'inside_forward', 'w_track', false)).toHaveLength(0);
  });
});
