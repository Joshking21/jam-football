import { describe, expect, it } from 'vitest';
import { MatchEngine } from '@/core/match/engine';
import { createTestMatchInput } from './testHelper';

describe('opposition orders given on the board', () => {
  it("pin an 'opp_<slot>' target to the man in that slot of the other side", () => {
    const input = createTestMatchInput(70, 70, {
      opposition: [
        { kind: 'tightMark', target: 'opp_9' },
        { kind: 'pressOnBall', target: 'opp_9' },
        { kind: 'doubleUp', target: 'opp_5' },
      ],
    });
    const awayLineup = input.away.tactics.lineup;
    const engine = new MatchEngine(input, 7, false);
    const opp = (engine as unknown as { homeTeam: { opposition: { kind: string; target: string }[] } }).homeTeam.opposition;
    expect(opp).toEqual([
      { kind: 'tightMark', target: awayLineup[9] },
      { kind: 'pressOnBall', target: awayLineup[9] },
      { kind: 'doubleUp', target: awayLineup[5] },
    ]);
  });
});
