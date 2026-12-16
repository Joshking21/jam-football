// Polish review: sprinters loped (long, slow strides). Cadence now drives the stride.
import { describe, it, expect } from 'vitest';
import { gaitTiming } from '../../src/render3d/playerRig';

describe('gaitTiming', () => {
  it('keeps a real jog cadence and makes the sprint quicker, not longer', () => {
    expect(gaitTiming(4).stepRate).toBeCloseTo(2.9, 1);
    const sprint = gaitTiming(8);
    expect(sprint.stepRate).toBeGreaterThan(4);
    expect(sprint.stepRate).toBeLessThanOrEqual(4.6);
    // Old formula: L = 1 + 0.45 * speed = 4.6 m per cycle at 8 m/s.
    expect(sprint.L).toBeLessThan(4.1);
    expect(sprint.L / sprint.T).toBeCloseTo(8, 5); // feet keep up with the body
  });

  it('scales with a per-player cadence and never stalls at walking pace', () => {
    expect(gaitTiming(6, 1.05).stepRate).toBeGreaterThan(gaitTiming(6, 0.95).stepRate);
    expect(gaitTiming(0.2).stepRate).toBeCloseTo(1.8, 5);
  });
});
