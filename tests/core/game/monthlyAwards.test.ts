import { describe, it, expect } from 'vitest';
import { createNewGame } from '@/core/game/newGame';
import { applyMonthlyAwards, isAwardMatchday } from '@/core/game/monthlyAwards';
import type { GameState } from '@/core/types';

/** A block of four matchdays where the user's club wins every game and one of its players stars. */
function block(): { gs: GameState; star: string } {
  const gs = createNewGame({ seed: 91, userClubId: 'c01' });
  gs.matchday = 4;
  for (const f of gs.fixtures) {
    if (f.matchday > 4) continue;
    const userHome = f.homeId === gs.userClubId;
    const userAway = f.awayId === gs.userClubId;
    f.result = {
      ...(f.result ?? {}),
      homeGoals: userHome ? 3 : userAway ? 0 : 1,
      awayGoals: userAway ? 3 : 1,
    } as never;
  }
  const star = Object.values(gs.players).find((p) => p.clubId === gs.userClubId && p.positions[0]?.pos !== 'GK')!.id;
  for (const p of Object.values(gs.players)) {
    if (!p.clubId) continue;
    Object.assign(p.stats, { ratedApps: 4, ratingSum: 26, goals: 0, assists: 0, cleanSheets: 0 });
  }
  Object.assign(gs.players[star]!.stats, { ratedApps: 4, ratingSum: 34, goals: 5, assists: 2 });
  return { gs, star };
}

describe('Monthly awards', () => {
  it('only on the four block matchdays', () => {
    expect([4, 8, 13, 17].every(isAwardMatchday)).toBe(true);
    expect(isAwardMatchday(5)).toBe(false);
    const gs = createNewGame({ seed: 91, userClubId: 'c01' });
    gs.matchday = 5;
    expect(applyMonthlyAwards(gs)).toBeNull();
  });

  it('picks the standout player and the unbeaten manager, lifts board and fans, writes news', () => {
    const { gs, star } = block();
    const club = gs.clubs[gs.userClubId]!;
    const board = club.boardConfidence;
    const fans = club.fanMood;
    const award = applyMonthlyAwards(gs)!;
    expect(award).not.toBeNull();
    expect(award.month).toBe(1);
    expect(award.potm).toBe(star);
    expect(award.motm).toBe(gs.userClubId);
    expect(club.boardConfidence).toBeGreaterThan(board);
    expect(club.fanMood).toBeGreaterThan(fans);
    expect(gs.news.some((n) => n.id === 'news_potm_md4')).toBe(true);
    expect(gs.monthlyAwards).toHaveLength(1);
  });

  it('runs once per block, and the next block counts only its own games and stats', () => {
    const { gs, star } = block();
    applyMonthlyAwards(gs);
    expect(applyMonthlyAwards(gs)).toBeNull();
    // Block 2: no new apps for the star, so he cannot win again.
    gs.matchday = 8;
    for (const p of Object.values(gs.players)) {
      if (!p.clubId || p.id === star) continue;
      p.stats.ratedApps += 4;
      p.stats.ratingSum += 26;
    }
    const award = applyMonthlyAwards(gs);
    expect(award?.potm).not.toBe(star);
  });
});
