import { describe, it, expect } from 'vitest';
import { describeChange } from '../../src/ui/screens/Match/OrderCourier';

describe('describeChange', () => {
  it('names what changed in plain words', () => {
    const before = { mentality: 'Balanced', pressing: 'Mid', tempo: 'Normal' } as any;
    const after = { mentality: 'VeryAttacking', pressing: 'High', tempo: 'Normal' } as any;
    expect(describeChange(before, after)).toBe('Mentality: very attacking · Pressing: high');
  });
  it('falls back when nothing readable changed', () => {
    const t = { mentality: 'Balanced' } as any;
    expect(describeChange(t, t)).toBe('New instructions');
  });
});
