// Playtest fix: the match the player watched must be the result that goes into the table.
import { describe, it, expect } from 'vitest';
import { useStore } from '@/state/store';
import { createNewGame } from '@/core/game/newGame';
import { advance, buildTeamSheet } from '@/core/game/advance';
import { simulateInstant } from '@/core/match/engine';
import type { GameState, MatchResult } from '@/core/types';

function toMatchPhase(): GameState {
  let s = createNewGame({ seed: 42, userClubId: 'c01', managerName: 'Test' });
  s.tutorial = { ...s.tutorial, done: true };
  let guard = 0;
  while (s.phase !== 'Match' && guard++ < 10) s = advance(s);
  expect(s.phase).toBe('Match');
  return s;
}

describe('advanceGame after a played match', () => {
  it('keeps the played result instead of simulating the match again', async () => {
    const s = toMatchPhase();
    const fixtureId = s.pendingMatch!.fixtureId;
    const fixture = s.fixtures.find((f) => f.id === fixtureId)!;
    const home = s.clubs[fixture.homeId]!;
    const away = s.clubs[fixture.awayId]!;
    const real = simulateInstant(
      {
        fixtureId,
        home: buildTeamSheet(home, s.players, 'home'),
        away: buildTeamSheet(away, s.players, 'away'),
        isDerby: false,
        weather: fixture.weather,
        userSide: null,
        aiControls: ['home', 'away'],
      },
      12345,
    );
    // Force a score the instant re-simulation will not produce.
    const played: MatchResult = { ...real, homeGoals: 7, awayGoals: 6 };

    useStore.setState({ gameState: s });
    await useStore.getState().advanceGame({ userMatchResult: played });

    const after = useStore.getState().gameState!;
    const res = after.fixtures.find((f) => f.id === fixture.id)!.result!;
    expect(res.homeGoals).toBe(7);
    expect(res.awayGoals).toBe(6);
  });
});
