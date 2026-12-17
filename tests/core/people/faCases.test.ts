import { describe, it, expect } from 'vitest';
import { createNewGame } from '@/core/game/newGame';
import { checkForFACase, faCaseChoices, resolveFACase } from '@/core/people/faCases';
import { createRng } from '@/core/rng';
import { BALANCE } from '@/config/balance';
import type { GameState } from '@/core/types';

const always = () => ({ ...createRng(1), chance: () => true });

function game(matchday = 6): GameState {
  const gs = createNewGame({ seed: 77, userClubId: 'c01' });
  gs.matchday = matchday;
  return gs;
}

describe('League / FA cases', () => {
  it('never opens before matchday 3, while another is open, or within 8 matchdays of the last', () => {
    expect(checkForFACase(game(2), always() as never)).toBeNull();
    const open = game();
    open.activeFACase = checkForFACase(open, always() as never);
    expect(open.activeFACase).not.toBeNull();
    expect(checkForFACase(open, always() as never)).toBeNull();
    const recent = game(10);
    recent.faCaseMatchdays = [4];
    expect(checkForFACase(recent, always() as never)).toBeNull();
    const full = game(17);
    full.faCaseMatchdays = [3, 11];
    expect(checkForFACase(full, always() as never)).toBeNull();
  });

  it('is rare: about one a season at most across many seeds', () => {
    let opened = 0;
    const gs = game(8);
    for (let seed = 0; seed < 400; seed++) {
      if (checkForFACase(gs, createRng(seed))) opened++;
    }
    expect(opened / 400).toBeGreaterThan(BALANCE.faCases.weeklyChance * 0.5);
    expect(opened / 400).toBeLessThan(BALANCE.faCases.weeklyChance * 1.6);
  });

  it('accepting a doping ban suspends him for the full ban and lifts the board', () => {
    const gs = game();
    const c = checkForFACase(gs, always() as never)!;
    gs.activeFACase = { ...c, type: 'doping', ban: 6 };
    const board = gs.clubs.c01!.boardConfidence;
    const { next } = resolveFACase(gs, 'accept', createRng(5));
    expect(next.players[c.playerId]!.suspendedMatches).toBe(6);
    expect(next.clubs.c01!.boardConfidence).toBeGreaterThan(board);
    expect(next.activeFACase).toBeNull();
    expect(next.news[0]!.playerIds).toContain(c.playerId);
  });

  it('a doping appeal costs money and either halves the ban or lengthens it', () => {
    const gs = game();
    const c = checkForFACase(gs, always() as never)!;
    gs.activeFACase = { ...c, type: 'doping', ban: 6 };
    const bal = gs.clubs.c01!.balance;
    const won = resolveFACase(gs, 'appeal', { ...createRng(1), chance: () => true } as never).next;
    const lost = resolveFACase(gs, 'appeal', { ...createRng(1), chance: () => false } as never).next;
    expect(won.players[c.playerId]!.suspendedMatches).toBe(3);
    expect(lost.players[c.playerId]!.suspendedMatches).toBe(6 + BALANCE.faCases.doping.appealFailExtraBan);
    expect(won.clubs.c01!.balance).toBe(bal - BALANCE.faCases.doping.appealCost);
  });

  it('backing a player on a betting charge raises his morale and costs fans and board', () => {
    const gs = game();
    const c = checkForFACase(gs, always() as never)!;
    gs.activeFACase = { ...c, type: 'betting', ban: 2 };
    const p = gs.players[c.playerId]!;
    p.morale = 50;
    const club = gs.clubs.c01!;
    const { next } = resolveFACase(gs, 'back', createRng(2));
    expect(next.players[c.playerId]!.morale).toBe(50 + BALANCE.faCases.betting.backMorale);
    expect(next.clubs.c01!.fanMood).toBeLessThanOrEqual(club.fanMood);
    expect(next.clubs.c01!.boardConfidence).toBeLessThan(club.boardConfidence);
    expect(faCaseChoices(gs.activeFACase!).map((x) => x.id)).toEqual(['accept', 'appeal', 'back']);
  });
});
