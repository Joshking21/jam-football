// One clock for every screen: the ticker, the Hub and the title screen all read kick-off times here.
import type { Fixture } from '@/core/types';

export const KICKOFF_TIME: Record<Fixture['kickoff'], string> = {
  Afternoon: '15:00',
  Evening: '17:30',
  Night: '19:45',
};
