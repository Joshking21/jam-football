// Polish review #4: numbers that contradicted each other between the match and the office.
import { describe, it, expect } from 'vitest';
import { createNewGame } from '@/core/game/newGame';
import { advance, matchAttendance, simulateAiFixture } from '@/core/game/advance';
import { simulateInstant } from '@/core/match/engine';
import { buildTeamSheet } from '@/core/game/advance';
import { shotMapPoint, shotMapShots } from '@/ui/screens/Match/shotMap';
import type { GameState } from '@/core/types';

function toMatch(): GameState {
  let s = createNewGame({ seed: 42, userClubId: 'c01', managerName: 'Test' });
  s.tutorial = { ...s.tutorial, done: true };
  let guard = 0;
  while (s.phase !== 'Match' && guard++ < 10) s = advance(s);
  expect(s.phase).toBe('Match');
  return s;
}

function finish(s: GameState): GameState {
  const fixture = s.fixtures.find((f) => f.id === s.pendingMatch!.fixtureId)!;
  const home = s.clubs[fixture.homeId]!;
  const away = s.clubs[fixture.awayId]!;
  const userMatchResult = simulateInstant(
    {
      fixtureId: fixture.id,
      home: buildTeamSheet(home, s.players, 'home'),
      away: buildTeamSheet(away, s.players, 'away'),
      isDerby: false,
      weather: fixture.weather,
      userSide: fixture.homeId === s.userClubId ? 'home' : 'away',
      aiControls: [],
    },
    99,
  );
  return advance(s, { type: 'FINISH_MATCH', userMatchResult });
}

describe('match numbers agree', () => {
  it('the live other scores replay the results that get saved', () => {
    const s = toMatch();
    const others = s.fixtures.filter(
      (f) => f.matchday === s.matchday && f.id !== s.pendingMatch!.fixtureId,
    );
    const live = others.map((f) => simulateAiFixture(s, f));
    const after = finish(s);
    others.forEach((f, i) => {
      const saved = after.fixtures.find((x) => x.id === f.id)!.result!;
      expect([saved.homeGoals, saved.awayGoals]).toEqual([live[i]!.homeGoals, live[i]!.awayGoals]);
      // Goals by half-time never exceed the full-time score.
      const ht = live[i]!.events.filter((e) => e.type === 'GOAL' && e.t < 45 * 60);
      expect(ht.filter((e) => e.side === 'home').length).toBeLessThanOrEqual(saved.homeGoals);
      expect(ht.filter((e) => e.side === 'away').length).toBeLessThanOrEqual(saved.awayGoals);
    });
  });

  it('the match card shows the attendance the ledger charges for', () => {
    const s = toMatch();
    const fixture = s.fixtures.find((f) => f.id === s.pendingMatch!.fixtureId)!;
    const shown = matchAttendance(s, fixture).attendance;
    const after = finish(s);
    expect(after.fixtures.find((f) => f.id === fixture.id)!.result!.attendance).toBe(shown);
  });

  it('plots each shot once, where it was taken, home shooting right', () => {
    const s = toMatch();
    const f = s.fixtures.find((x) => x.matchday === s.matchday)!;
    const res = simulateAiFixture(s, f);
    const plotted = shotMapShots(res.events);
    const shots = res.events.filter((e) => e.type === 'SHOT').length;
    expect(plotted.length).toBe(shots); // each goal is the shot that scored, not a second dot
    expect(plotted.filter((e) => e.type === 'GOAL').length).toBe(res.homeGoals + res.awayGoals);
    for (const e of plotted) {
      const p = shotMapPoint(e);
      if (e.side === 'home') expect(p.x).toBeGreaterThan(52.5);
      else expect(p.x).toBeLessThan(52.5);
      if (e.from) expect(p.x === 1 || p.x === 104).toBe(false); // not stacked on the goal line
    }
    // A second-half shot from the attacker's left stays on the attacker's left after the flip.
    expect(shotMapPoint({ side: 'home', from: { x: 15, y: 60 } })).toEqual({
      x: 90,
      y: (8 / 68) * 54 + 1,
    });
  });
});
