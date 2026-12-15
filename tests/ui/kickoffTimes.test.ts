// Playtest fix: the ticker printed "15:00" for every kick-off, even "(Night 15:00)".
import { describe, it, expect } from 'vitest';
import { createNewGame } from '@/core/game/newGame';
import { getPreMatchTickerItems } from '@/ui/components/tickerHelper';
import { KICKOFF_TIME } from '@/ui/kickoffTimes';

describe('pre-match ticker kick-off times', () => {
  it('uses each fixture’s own kick-off time', () => {
    const s = createNewGame({ seed: 11, userClubId: 'c01', managerName: 'Test' });
    const round = s.fixtures.filter((f) => f.matchday === 1);
    for (const f of round) f.kickoff = 'Night';
    const items = getPreMatchTickerItems(s).filter((i) => i.startsWith('MD 1 ·'));
    expect(items.length).toBeGreaterThan(0);
    for (const i of items) {
      expect(i).toContain(`(${KICKOFF_TIME.Night})`);
      expect(i).not.toContain('15:00');
    }
  });
});
