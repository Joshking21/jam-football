// Polish review #1: Kick Off with an injured starter used to fail silently.
import { describe, it, expect } from 'vitest';
import { createNewGame } from '@/core/game/newGame';
import { advance, validateLineup } from '@/core/game/advance';
import { replaceUnavailablePlayers, describeSwaps } from '@/core/game/lineupFix';
import { useStore } from '@/state/store';
import type { GameState } from '@/core/types';

function toPreMatch(): GameState {
  let s = createNewGame({ seed: 42, userClubId: 'c01', managerName: 'Test' });
  s.tutorial = { ...s.tutorial, done: true };
  let guard = 0;
  while (s.phase !== 'PreMatch' && guard++ < 10) s = advance(s);
  expect(s.phase).toBe('PreMatch');
  return s;
}

function injure(s: GameState, slot: number) {
  const club = s.clubs[s.userClubId]!;
  const id = club.tactics.lineup[slot]!;
  s.players[id]!.injury = { kind: 'Hamstring', matchdaysOut: 2, severity: 'Minor' };
  return id;
}

describe('replaceUnavailablePlayers', () => {
  it('leaves a valid lineup alone', () => {
    const s = toPreMatch();
    const club = s.clubs[s.userClubId]!;
    const r = replaceUnavailablePlayers(club.tactics, club.squad, s.players);
    expect(r.swaps).toEqual([]);
    expect(r.tactics.lineup).toEqual(club.tactics.lineup);
  });

  it('swaps an injured outfield starter and an injured keeper for fit players', () => {
    const s = toPreMatch();
    const club = s.clubs[s.userClubId]!;
    const outfield = injure(s, 5);
    const keeper = injure(s, 0);
    expect(validateLineup(club.tactics, s.players).valid).toBe(false);

    const r = replaceUnavailablePlayers(club.tactics, club.squad, s.players);
    expect(r.swaps.map((x) => x.outId).sort()).toEqual([outfield, keeper].sort());
    expect(r.tactics.lineup).not.toContain(outfield);
    expect(r.tactics.lineup).not.toContain(keeper);
    expect(validateLineup(r.tactics, s.players)).toEqual({ valid: true });
    expect(describeSwaps(r.swaps)).toMatch(/is injured, so \S+ starts\./);
  });

  it('lets Kick Off go ahead with the swap instead of doing nothing', async () => {
    const s = toPreMatch();
    const injured = injure(s, 3);
    useStore.setState({ gameState: s, screen: 'preMatch', toast: null });
    const ok = await useStore.getState().advanceGame();
    expect(ok).toBe(true);
    const after = useStore.getState().gameState!;
    expect(after.phase).toBe('Match');
    expect(after.clubs[after.userClubId]!.tactics.lineup).not.toContain(injured);
    expect(useStore.getState().toast?.message).toMatch(/^Lineup change: /);
  });
});
