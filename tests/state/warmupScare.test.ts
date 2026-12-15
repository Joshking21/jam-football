// Playtest fix: leaving a player out after a warm-up scare must not put a keeper in an outfield slot.
import { describe, it, expect } from 'vitest';
import { useStore } from '@/state/store';
import { createNewGame } from '@/core/game/newGame';
import { validateLineup } from '@/core/game/advance';
import type { GameState } from '@/core/types';

function setup(): GameState {
  const game = createNewGame({ seed: 42, userClubId: 'c01', managerName: 'Test' });
  const club = game.clubs[game.userClubId]!;
  // Put a keeper first on the bench, as the auto-pick usually does.
  const gkOnBench = club.tactics.bench.find((id) => game.players[id]?.positions[0]?.pos === 'GK');
  expect(gkOnBench).toBeDefined();
  club.tactics.bench = [gkOnBench!, ...club.tactics.bench.filter((id) => id !== gkOnBench)];
  return game;
}

describe('resolveWarmupScare leave_out', () => {
  it('replaces an outfield starter with an outfield bench player', () => {
    const game = setup();
    const club = game.clubs[game.userClubId]!;
    const scared = club.tactics.lineup[5]!;
    game.pendingWarmupScare = { playerId: scared, matchday: 1 };
    useStore.setState({ gameState: game });

    useStore.getState().resolveWarmupScare('leave_out');

    const after = useStore.getState().gameState!;
    const t = after.clubs[after.userClubId]!.tactics;
    const sub = after.players[t.lineup[5]!]!;
    expect(t.lineup[5]).not.toBe(scared);
    expect(sub.positions[0]?.pos).not.toBe('GK');
    expect(t.bench).toContain(scared);
    expect(validateLineup(t, after.players).valid).toBe(true);
  });

  it('replaces the starting keeper with the bench keeper', () => {
    const game = setup();
    const club = game.clubs[game.userClubId]!;
    const keeper = club.tactics.lineup[0]!;
    game.pendingWarmupScare = { playerId: keeper, matchday: 1 };
    useStore.setState({ gameState: game });

    useStore.getState().resolveWarmupScare('leave_out');

    const after = useStore.getState().gameState!;
    const t = after.clubs[after.userClubId]!.tactics;
    expect(after.players[t.lineup[0]!]!.positions.some((p) => p.pos === 'GK')).toBe(true);
    expect(validateLineup(t, after.players).valid).toBe(true);
  });
});
