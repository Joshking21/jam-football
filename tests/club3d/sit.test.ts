// Sitting down with the feet planted (src/club3d/sit.ts): the hips follow the clip's thighs so the feet stay put.
import { describe, it, expect } from 'vitest';
import { SIT_REACH, hipOffset, sitAmount } from '../../src/club3d/sit';

describe('sitAmount follows the SitDown / StandUp keys', () => {
  it('starts and ends on the keys', () => {
    expect(sitAmount('down', 0)).toBeCloseTo(0);
    expect(sitAmount('down', 1)).toBeCloseTo(1);
    expect(sitAmount('up', 0)).toBeCloseTo(1);
    expect(sitAmount('up', 1)).toBeCloseTo(0);
    // Frame 9 of 24 is 0.35 seated in SitDown; frame 16 is 0.35 in StandUp.
    expect(sitAmount('down', 8 / 23)).toBeCloseTo(0.35);
    expect(sitAmount('up', 15 / 23)).toBeCloseTo(0.35);
  });

  it('only ever moves one way (no bob as he lowers or rises)', () => {
    let prevDown = -1;
    let prevUp = 2;
    for (let i = 0; i <= 100; i++) {
      const d = sitAmount('down', i / 100);
      const u = sitAmount('up', i / 100);
      expect(d).toBeGreaterThanOrEqual(prevDown - 1e-9);
      expect(u).toBeLessThanOrEqual(prevUp + 1e-9);
      prevDown = d;
      prevUp = u;
    }
  });
});

describe('hipOffset keeps the feet planted', () => {
  it('lands exactly on the seat', () => {
    const end = hipOffset(1, SIT_REACH, 0.45);
    expect(end.back).toBeCloseTo(SIT_REACH);
    expect(end.down).toBeCloseTo(0.45);
    const start = hipOffset(0, SIT_REACH, 0.45);
    expect(start.back).toBeCloseTo(0);
    expect(start.down).toBeCloseTo(0);
  });

  it('moves the hips back by what the thighs swing the knees forward', () => {
    // Knee ahead of the hip = thigh * sin(angle); with the shin upright, the foot is under the knee.
    const angle = (88 * 0.5 * Math.PI) / 180;
    const knee = SIT_REACH * Math.sin(angle) / Math.sin((88 * Math.PI) / 180);
    expect(hipOffset(0.5, SIT_REACH, 0.45).back).toBeCloseTo(knee);
  });

  it('goes back early and down late, like a real sit', () => {
    const half = hipOffset(0.5, SIT_REACH, 0.45);
    expect(half.back / SIT_REACH).toBeGreaterThan(0.6);
    expect(half.down / 0.45).toBeLessThan(0.4);
  });

  it('with no room in front (a desk) the hips only go down', () => {
    expect(hipOffset(0.7, 0, 0.45).back).toBe(0);
  });
});
