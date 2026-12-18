import { describe, expect, it } from 'vitest';
import { createNewGame } from '@/core/game/newGame';
import { pressContexts, pressQuestions } from '@/club3d/pressQuestions';

describe('press room questions', () => {
  it('asks fitting questions with every name filled in, from changing journalists', () => {
    const gs = createNewGame({ seed: 1234, userClubId: 'c01' });
    for (const beat of ['friday_evening', 'matchday'] as const) {
      const qs = pressQuestions(gs, beat, 4);
      expect(qs.length).toBeGreaterThan(0);
      for (const q of qs) expect(q.text).not.toMatch(/\{\w+\}/);
      for (let i = 1; i < qs.length; i++) expect(qs[i]!.journalist.id).not.toBe(qs[i - 1]!.journalist.id);
      expect(new Set(qs.map((q) => q.text)).size).toBe(qs.length);
    }
  });

  it('reads the last result on matchday and the next fixture before it', () => {
    const gs = createNewGame({ seed: 1234, userClubId: 'c01' });
    expect(pressContexts(gs, 'friday_evening')).toContain('OPENING_DAY');
    const f = gs.fixtures.find((x) => x.homeId === 'c01')!;
    f.result = { homeGoals: 4, awayGoals: 0 } as typeof f.result;
    expect(pressContexts(gs, 'matchday').slice(0, 2)).toEqual(['POST_BIG_WIN', 'POST_WIN']);
  });

  it('puts the pending press conference first, from its own journalist', () => {
    const gs = createNewGame({ seed: 1234, userClubId: 'c01' });
    const q = pressQuestions(gs, 'matchday', 3)[0]!;
    gs.pendingPress = { id: 'p', context: 'POST_WIN', journalist: q.journalist, question: { id: 'zz', context: ['POST_WIN'], text: 'Pending?', voText: '', answers: [] } };
    expect(pressQuestions(gs, 'matchday', 3)[0]).toMatchObject({ journalist: q.journalist, text: 'Pending?', pending: true });
  });
});
