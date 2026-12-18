// The home crowd's mood through a match (playtest 18 Dec): 0 hostile, 0.5 settled, 1 rocking. Goals and chances move
// it, and so does the home coach's touchline: a brave change lifts the ground, sitting back while level or behind
// brings whistles, and a coach on his feet roaring at his side wins them over a little. It drifts back to settled.
// The mood is heard (crowd loudness, how often they sing), seen (the mood chip) and felt: a rocking ground steadies
// the home side, a hostile one tightens them (crowdFocus, read by the engine as a small focus boost).
import type { MatchEvent, Mentality, Side } from '../types';

export const MOOD_START = 0.55;

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** The mood after a match event (sides as engine.ts emits them: SAVE carries the keeper's side). */
export function moodAfterEvent(mood: number, ev: Pick<MatchEvent, 'type' | 'side'>): number {
  const home = ev.side === 'home';
  switch (ev.type) {
    case 'GOAL':
      return clamp01(mood + (home ? 0.24 : -0.18));
    case 'SHOT':
      return clamp01(mood + (home ? 0.025 : -0.01));
    case 'SAVE':
      return clamp01(mood + (home ? 0.01 : 0.015));
    case 'POST':
      return clamp01(mood + (home ? 0.03 : -0.02));
    case 'YELLOW':
    case 'RED':
      // A card against their own winds them up against the referee: louder, angrier.
      return clamp01(mood + (home ? -0.04 : 0.03));
    default:
      return mood;
  }
}

const RANK: Record<Mentality, number> = {
  VeryDefensive: 0,
  Defensive: 1,
  Balanced: 2,
  Attacking: 3,
  VeryAttacking: 4,
};

/**
 * The home crowd's verdict on a change of approach by the home coach. `goalDiff` is the home side's; `minute` the
 * match minute. Returns the new mood and how the stands answer (for the sound and the stands).
 */
export function moodAfterTactics(
  mood: number,
  from: Mentality,
  to: Mentality,
  goalDiff: number,
  minute: number,
): { mood: number; reaction: 'cheer' | 'jeer' | null } {
  const step = RANK[to] - RANK[from];
  if (step === 0) return { mood, reaction: null };
  if (step > 0) return { mood: clamp01(mood + 0.05 + 0.03 * step), reaction: 'cheer' };
  // Shutting up shop with a lead late on is understood; sitting back level or behind is not.
  if (goalDiff > 0 && minute >= 70) return { mood: clamp01(mood + 0.01), reaction: null };
  if (goalDiff > 0) return { mood: clamp01(mood - 0.04), reaction: null };
  return { mood: clamp01(mood - 0.08 - 0.04 * -step), reaction: 'jeer' };
}

/** The home coach on his feet at the line, shouting: the ground likes a manager who cares. */
export function moodAfterCoachShout(mood: number): number {
  return clamp01(mood + 0.03);
}

/** Back toward settled, about a fifth of the gap per match-minute of `seconds` (match time). */
export function moodDrift(mood: number, seconds: number): number {
  const k = 1 - Math.exp(-seconds / 300);
  return mood + (MOOD_START - mood) * k;
}

/** The engine's focus nudge for the home side: +0.03 rocking, -0.03 hostile, nothing when settled. */
export function crowdFocus(mood: number): number {
  return Math.round((mood - 0.5) * 0.06 * 1000) / 1000;
}

export function moodWord(mood: number): string {
  if (mood >= 0.8) return 'Rocking';
  if (mood >= 0.62) return 'Behind them';
  if (mood >= 0.42) return 'Settled';
  if (mood >= 0.25) return 'Restless';
  return 'Hostile';
}

/** Whose side the home crowd is on, for the user: 'for' when it is his crowd. */
export function crowdIsFor(userSide: Side): boolean {
  return userSide === 'home';
}
