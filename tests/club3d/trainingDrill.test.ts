import { describe, expect, it } from 'vitest';
import { drillForBeat } from '../../src/club3d/trainingDrill';
import type { TrainingPlan, WeeklyTrainingSchedule } from '../../src/core/types';

const week: WeeklyTrainingSchedule = {
  d2_am: 'finishing',
  d2_pm: 'rest',
  d3_am: 'pressing',
  d3_pm: 'rest',
  d4_am: 'endurance',
  d4_pm: 'set_pieces',
  d5_am: 'shape_work',
  d5_pm: 'rest',
  d6: 'light',
};
const plan = { schedule: week } as unknown as TrainingPlan;

describe('training ground follows the schedule', () => {
  it('shows the session booked for the time of day', () => {
    expect(drillForBeat(plan, 'monday_morning')).toBe('shooting');
    expect(drillForBeat(plan, 'wednesday_afternoon')).toBe('corners');
    expect(drillForBeat(plan, 'friday_evening')).toBe('rondo');
  });
  it('is empty on matchday and on a rest slot', () => {
    expect(drillForBeat(plan, 'matchday')).toBe('none');
    const rest = { schedule: { ...week, d2_am: 'rest' } } as unknown as TrainingPlan;
    expect(drillForBeat(rest, 'monday_morning')).toBe('none');
  });
  it('falls back to a small-sided game with no schedule', () => {
    expect(drillForBeat(undefined, 'monday_morning')).toBe('rondo');
  });
});
