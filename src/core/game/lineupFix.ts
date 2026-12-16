// Kick-off safety net: an injured, suspended or exhausted starter used to make
// Kick Off fail with only a brief toast. Before the match starts, each one is
// swapped for the best available player for that slot (bench first in spirit,
// whole squad in practice), and the bench is cleared of anyone unavailable.
import { BALANCE } from '@/config/balance';
import { FORMATIONS } from '@/config/formations';
import { Player, PlayerId, Tactics } from '../types';
import { scorePlayerForSlot } from '../match/aiManager';
import { getPrimaryOvr } from '../player/ratings';

export type UnavailableReason = 'injured' | 'suspended' | 'too tired';

export interface LineupSwap {
  slot: number;
  outId: PlayerId;
  outName: string;
  inId: PlayerId | null;
  inName: string | null;
  reason: UnavailableReason;
}

function whyUnavailable(p: Player, starter: boolean): UnavailableReason | null {
  if (p.injury !== null) return 'injured';
  if (p.suspendedMatches > 0) return 'suspended';
  if (starter && p.condition < BALANCE.condition.selectionMinimum) return 'too tired';
  return null;
}

const isKeeper = (p: Player) => p.positions[0]?.pos === 'GK';

/**
 * Returns a copy of `tactics` with every unavailable starter replaced, plus the
 * list of changes so the UI can say who came in. Leaves a valid lineup alone.
 */
export function replaceUnavailablePlayers(
  tactics: Tactics,
  squad: PlayerId[],
  players: Record<PlayerId, Player>,
): { tactics: Tactics; swaps: LineupSwap[] } {
  const slots = FORMATIONS[tactics.formation]?.slots ?? [];
  const lineup = [...tactics.lineup];
  let bench = [...tactics.bench];
  const swaps: LineupSwap[] = [];

  const free = (id: PlayerId) => {
    const p = players[id];
    return !!p && !lineup.includes(id) && whyUnavailable(p, true) === null;
  };

  for (let i = 0; i < lineup.length; i++) {
    const id = lineup[i];
    const p = id ? players[id] : undefined;
    if (!id || !p) continue;
    const reason = whyUnavailable(p, true);
    if (!reason) continue;

    const pos = slots[i]?.position ?? p.positions[0]?.pos ?? 'CM';
    let best: Player | null = null;
    let bestScore = -1;
    for (const cid of squad) {
      if (!free(cid)) continue;
      const c = players[cid]!;
      // Same keeper rules as validateLineup: a keeper in goal, never outfield.
      if (pos === 'GK' ? !c.positions.some((x) => x.pos === 'GK') : isKeeper(c)) continue;
      const score = scorePlayerForSlot(c, pos);
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }

    lineup[i] = best?.id ?? null;
    if (best) bench = bench.filter((b) => b !== best!.id);
    swaps.push({
      slot: i,
      outId: id,
      outName: p.lastName,
      inId: best?.id ?? null,
      inName: best?.lastName ?? null,
      reason,
    });
  }

  // The bench may not hold anyone unavailable either; refill it from the squad.
  const benchSize = bench.length;
  bench = bench.filter((b) => {
    const p = players[b];
    return p && !lineup.includes(b) && whyUnavailable(p, false) === null;
  });
  if (bench.length < benchSize) {
    const spare = squad
      .filter((id) => !lineup.includes(id) && !bench.includes(id))
      .map((id) => players[id])
      .filter((p): p is Player => !!p && whyUnavailable(p, false) === null)
      .sort((a, b) => getPrimaryOvr(b) - getPrimaryOvr(a));
    for (const p of spare) {
      if (bench.length >= benchSize) break;
      bench.push(p.id);
    }
  }

  return { tactics: { ...tactics, lineup, bench }, swaps };
}

/** One plain line for the player, e.g. "Bradshaw is injured, so Okafor starts." */
export function describeSwaps(swaps: LineupSwap[]): string {
  return swaps
    .map((s) =>
      s.inName
        ? `${s.outName} is ${s.reason}, so ${s.inName} starts.`
        : `${s.outName} is ${s.reason} and nobody fit is free to take the place.`,
    )
    .join(' ');
}
