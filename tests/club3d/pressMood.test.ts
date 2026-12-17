import { describe, it, expect } from 'vitest';
import { createNewGame } from '@/core/game/newGame';
import { pressMood } from '@/club3d/pressQuestions';
import type { GameState } from '@/core/types';

/** The user's last games, oldest first, as goal differences from his side. */
function after(gds: number[]): GameState {
  const gs = createNewGame({ seed: 5, userClubId: 'c01' });
  const mine = gs.fixtures.filter((f) => f.homeId === gs.userClubId || f.awayId === gs.userClubId).sort((a, b) => a.matchday - b.matchday);
  gds.forEach((gd, i) => {
    const f = mine[i]!;
    const us = Math.max(gd, 0) + 1;
    const them = Math.max(-gd, 0) + 1;
    const home = f.homeId === gs.userClubId;
    f.result = { ...(f.result ?? {}), homeGoals: home ? us : them, awayGoals: home ? them : us } as never;
  });
  return gs;
}

describe('pressMood', () => {
  it('neutral before a ball is kicked and after a narrow win or a draw', () => {
    expect(pressMood(after([]))).toBe('neutral');
    expect(pressMood(after([1]))).toBe('neutral');
    expect(pressMood(after([0]))).toBe('neutral');
  });
  it('buoyant after a win by two or three wins running', () => {
    expect(pressMood(after([2]))).toBe('buoyant');
    expect(pressMood(after([1, 1, 1]))).toBe('buoyant');
  });
  it('hostile after a defeat or three without a win', () => {
    expect(pressMood(after([-1]))).toBe('hostile');
    expect(pressMood(after([0, -1, 0]))).toBe('hostile');
  });
  it('shock after a hiding or with a League / FA case open', () => {
    expect(pressMood(after([2, -3]))).toBe('shock');
    const gs = after([3]);
    gs.activeFACase = {} as never;
    expect(pressMood(gs)).toBe('shock');
  });
});
