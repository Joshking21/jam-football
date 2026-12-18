import { describe, expect, it } from 'vitest';
import {
  MOOD_START,
  crowdFocus,
  moodAfterEvent,
  moodAfterTactics,
  moodDrift,
  moodWord,
} from '../../src/core/match/crowdMood';

describe('crowd mood', () => {
  it('home goals lift it, away goals sink it', () => {
    expect(moodAfterEvent(0.5, { type: 'GOAL', side: 'home' })).toBeGreaterThan(0.7);
    expect(moodAfterEvent(0.5, { type: 'GOAL', side: 'away' })).toBeLessThan(0.35);
  });
  it('sitting back while level brings jeers, a late lead does not', () => {
    const level = moodAfterTactics(0.55, 'Balanced', 'Defensive', 0, 60);
    expect(level.reaction).toBe('jeer');
    expect(level.mood).toBeLessThan(0.55);
    const late = moodAfterTactics(0.55, 'Balanced', 'Defensive', 1, 85);
    expect(late.reaction).toBeNull();
    expect(late.mood).toBeGreaterThanOrEqual(0.55);
  });
  it('going for it is cheered', () => {
    const r = moodAfterTactics(0.5, 'Balanced', 'VeryAttacking', -1, 70);
    expect(r.reaction).toBe('cheer');
    expect(r.mood).toBeGreaterThan(0.6);
  });
  it('drifts back to settled and maps to a focus nudge', () => {
    expect(Math.abs(moodDrift(1, 3000) - MOOD_START)).toBeLessThan(0.01);
    expect(crowdFocus(1)).toBeCloseTo(0.03);
    expect(crowdFocus(0)).toBeCloseTo(-0.03);
    expect(moodWord(0.9)).toBe('Rocking');
    expect(moodWord(0.1)).toBe('Hostile');
  });
});
