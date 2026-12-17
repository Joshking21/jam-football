// Where a shot goes on the full-time / half-time shot map (viewBox 105 x 56, pitch inset by 1).
// Plotted from where the shot was taken (`from`), not where it ended up (`to`, the goal line), and
// always with the home team shooting right. Flipping ends turns the point round the centre spot so
// a shot from the attacker's left stays on his left (polish review: every shot sat on the goal line).
import type { MatchEvent } from '@/core/types';

export function shotMapPoint(e: Pick<MatchEvent, 'side' | 'from' | 'to'>): {
  x: number;
  y: number;
} {
  const isHome = e.side === 'home';
  const at = e.from ?? e.to;
  if (!at) return { x: isHome ? 88 : 17, y: 28 };
  let { x, y } = at;
  if ((isHome && x < 52.5) || (!isHome && x > 52.5)) {
    x = 105 - x;
    y = 68 - y;
  }
  return { x: Math.min(104, Math.max(1, x)), y: (Math.min(68, Math.max(0, y)) / 68) * 54 + 1 };
}

/**
 * The attempts to plot, one per shot. The engine logs a goal as a SHOT (with where it was taken
 * and its xG) followed by a bare GOAL at the same moment; plotting both drew every goal twice, the
 * second time at a made-up spot by the goal and with a made-up 0.45 xG. Here the SHOT that scored
 * comes back as type 'GOAL' and the bare GOAL is dropped. A GOAL with no shot before it stays.
 */
export function shotMapShots(events: MatchEvent[]): MatchEvent[] {
  const out: MatchEvent[] = [];
  for (const e of events) {
    if (e.type === 'SHOT') out.push(e);
    else if (e.type === 'GOAL') {
      const last = out[out.length - 1];
      if (last && last.type === 'SHOT' && last.side === e.side && e.t - last.t <= 5) {
        out[out.length - 1] = {
          ...last,
          type: 'GOAL',
          minuteLabel: e.minuteLabel ?? last.minuteLabel,
        };
      } else out.push(e);
    }
  }
  return out;
}
