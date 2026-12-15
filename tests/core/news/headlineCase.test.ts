// Playtest fix: headline templates are in capitals, so club and player names must be too.
import { describe, it, expect } from 'vitest';
import { generateMatchNews, generateTransferNews } from '@/core/news/news';
import { createNewGame } from '@/core/game/newGame';

describe('news headlines', () => {
  const s = createNewGame({ seed: 7, userClubId: 'c01', managerName: 'Test' });
  const home = s.clubs.c01!;
  const away = s.clubs.c02!;

  it('match headlines are all capitals', () => {
    const result = { homeGoals: 3, awayGoals: 0, scorers: [], motm: null } as never;
    const item = generateMatchNews(s, result, home, away, false, 'f_test');
    expect(item.headline).toBe(item.headline.toUpperCase());
  });

  it('transfer headlines are all capitals', () => {
    const player = Object.values(s.players)[0]!;
    const item = generateTransferNews(player, away, home, 2_000_000, false, 3);
    expect(item.headline).toBe(item.headline.toUpperCase());
  });
});
