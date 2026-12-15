// Playtest fix: the full-time card must show the table as it will be after this matchday.
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { FullTimeModal } from '@/ui/screens/Match/FullTimeModal';
import { createNewGame } from '@/core/game/newGame';
import { advance, buildTeamSheet } from '@/core/game/advance';
import { simulateInstant } from '@/core/match/engine';
import type { GameState, MatchResult } from '@/core/types';

function playMatchdays(n: number): GameState {
  let s = createNewGame({ seed: 7, userClubId: 'c01', managerName: 'Test' });
  s.tutorial = { ...s.tutorial, done: true };
  let guard = 0;
  while (!(s.phase === 'Match' && s.matchday === n) && guard++ < 200) {
    if (s.activeIncident && !s.activeIncident.resolved) s.activeIncident.resolved = true;
    s = advance(s);
  }
  expect(s.phase).toBe('Match');
  return s;
}

function render(s: GameState, result: MatchResult): string {
  const fixture = s.fixtures.find((f) => f.id === s.pendingMatch!.fixtureId)!;
  const projected = advance(s, { type: 'FINISH_MATCH', userMatchResult: result });
  return renderToStaticMarkup(
    React.createElement(FullTimeModal, {
      isOpen: true,
      homeClub: s.clubs[fixture.homeId]!,
      awayClub: s.clubs[fixture.awayId]!,
      matchResult: result,
      userClubId: s.userClubId,
      fixture,
      leagueTable: projected.table,
      prevTable: s.table,
      players: s.players,
      outOfTownScores: [],
      onProceed: () => {},
    }),
  );
}

function userResult(s: GameState): MatchResult {
  const fixture = s.fixtures.find((f) => f.id === s.pendingMatch!.fixtureId)!;
  return simulateInstant(
    {
      fixtureId: fixture.id,
      home: buildTeamSheet(s.clubs[fixture.homeId]!, s.players, 'home'),
      away: buildTeamSheet(s.clubs[fixture.awayId]!, s.players, 'away'),
      isDerby: false,
      weather: fixture.weather,
      userSide: null,
      aiControls: ['home', 'away'],
    },
    99,
  );
}

describe('FullTimeModal standings', () => {
  it('shows the points and position from the table after the match', () => {
    const s = playMatchdays(1);
    const result = userResult(s);
    const projected = advance(s, { type: 'FINISH_MATCH', userMatchResult: result });
    const row = projected.table.find((r) => r.clubId === s.userClubId)!;
    const pos = projected.table.indexOf(row) + 1;
    const html = render(s, result);
    expect(html).toContain(`${row.pts} pts`);
    expect(html).toMatch(new RegExp(`>${pos}<sup`));
    // Matchday 1: no move is claimed from the alphabetical start table.
    expect(html).not.toMatch(/PLACES?</);
    const motm = result.motm ? s.players[result.motm] : undefined;
    if (motm?.squadNumber != null) expect(html).toContain(`No. ${motm.squadNumber} ·`);
  });

  it('shows how many places the club moved later in the season', () => {
    const s = playMatchdays(3);
    const result = userResult(s);
    const projected = advance(s, { type: 'FINISH_MATCH', userMatchResult: result });
    const before = s.table.findIndex((r) => r.clubId === s.userClubId) + 1;
    const after = projected.table.findIndex((r) => r.clubId === s.userClubId) + 1;
    const html = render(s, result);
    if (after < before) expect(html).toContain(`▲ ${before - after} PLACE`);
    else if (after > before) expect(html).toContain(`▼ ${after - before} PLACE`);
    else expect(html).toContain('NO CHANGE');
  });
});
