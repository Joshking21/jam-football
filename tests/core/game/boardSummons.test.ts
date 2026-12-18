import { describe, it, expect } from 'vitest';
import { createNewGame } from '@/core/game/newGame';
import {
  afterUserMatch,
  checkBoardSummons,
  resolveSummons,
  summonsReplies,
} from '@/core/game/boardSummons';
import { GameState } from '@/core/types';

const game = (): GameState => createNewGame({ userClubId: 'c01' as any, seed: 4242 });

describe('the chairman’s summons', () => {
  it('calls him in for the halfway review at matchday 9 and his reply moves confidence', () => {
    const gs = game();
    gs.matchday = 9;
    const club = gs.clubs[gs.userClubId]!;
    club.boardConfidence = 60;
    expect(checkBoardSummons(gs, 25)?.kind).toBe('halfway');
    expect(summonsReplies(gs).map((r) => r.id)).toEqual(['funds', 'course', 'honest']);
    const budget = club.transferBudget;
    resolveSummons(gs, 'funds');
    expect(club.transferBudget).toBe(Math.round(budget * 1.2));
    expect(gs.boardSummons).toBeNull();
  });

  it('turns the first fall below the warning line into an ultimatum that is met or missed', () => {
    const met = game();
    met.matchday = 7;
    met.clubs[met.userClubId]!.boardConfidence = 20;
    expect(checkBoardSummons(met, 25)?.kind).toBe('ultimatum');
    resolveSummons(met, 'accept');
    afterUserMatch(met, 3);
    afterUserMatch(met, 1);
    expect(met.boardUltimatum).toBeNull();
    expect(met.clubs[met.userClubId]!.boardConfidence).toBe(30);

    const missed = game();
    missed.matchday = 7;
    missed.clubs[missed.userClubId]!.boardConfidence = 20;
    checkBoardSummons(missed, 25);
    resolveSummons(missed, 'accept');
    afterUserMatch(missed, 0); // 0 + 3 left < 4: can't make it any more
    expect(missed.boardUltimatum?.failed).toBe(true);
  });

  it('a summons ignored until the match costs confidence, and the ultimatum stands on the hard terms', () => {
    const gs = game();
    gs.matchday = 7;
    gs.clubs[gs.userClubId]!.boardConfidence = 20;
    checkBoardSummons(gs, 25);
    afterUserMatch(gs, 3);
    expect(gs.clubs[gs.userClubId]!.boardConfidence).toBe(18);
    expect(gs.boardUltimatum).toMatchObject({ games: 2, pointsNeeded: 4, played: 0 });
  });
});
