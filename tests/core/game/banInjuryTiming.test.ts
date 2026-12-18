import { describe, it, expect } from 'vitest';
import { advance, runWeeklyProcessing } from '@/core/game/advance';
import { createNewGame } from '@/core/game/newGame';
import { GameState, PlayerId } from '@/core/types';

/** A user squad man outside the XI and bench, so the sim never needs him. */
function reserve(state: GameState): PlayerId {
  const club = state.clubs[state.userClubId]!;
  const used = new Set([...club.tactics.lineup, ...(club.tactics.bench ?? [])]);
  return club.squad.find((id) => !used.has(id))!;
}

describe('bans and injuries are served on matchdays, not cut the week they start', () => {
  it('a 1-match ban given this week survives the week summary and is served by the next match', () => {
    const s = createNewGame({ userClubId: 'c01' as any, seed: 777 });
    s.matchday = 3;
    const id = reserve(s);
    s.players[id]!.suspendedMatches = 1;
    const afterWeek = runWeeklyProcessing(s);
    expect(afterWeek.players[id]!.suspendedMatches).toBe(1);

    const atMatch = { ...afterWeek, matchday: 4, phase: 'Match' } as GameState;
    const afterMatch = advance(atMatch);
    expect(afterMatch.players[id]!.suspendedMatches).toBe(0);
  });

  it('a 1-week injury picked up this week still misses the next match; an older one heals', () => {
    const s = createNewGame({ userClubId: 'c01' as any, seed: 778 });
    s.matchday = 5;
    const [fresh, old] = s.clubs[s.userClubId]!.squad.slice(-2) as PlayerId[];
    for (const [pid, md] of [
      [fresh!, 5],
      [old!, 4],
    ] as const) {
      const p = s.players[pid]!;
      p.injury = { kind: 'Hamstring strain', matchdaysOut: 1, severity: 'Minor' };
      p.injuryLog = [
        { kind: 'Hamstring strain', matchdaysOut: 1, reInjuries: 0, rushed: false, matchday: md },
      ];
    }
    const next = runWeeklyProcessing(s);
    expect(next.players[fresh!]!.injury?.matchdaysOut).toBe(1);
    expect(next.players[old!]!.injury).toBeNull();
  });
});
