// What the reporters in the press room ask (pressPeople.ts): real questions from src/content/press.json that fit the
// day, with the names filled in. Friday evening is the pre-match press day (the derby questions in a derby week),
// matchday the post-match one (by the last result). A pending press conference (the game's own, answered on the
// pre- or post-match screen) is asked first, by its own journalist.
import type { GameState, Journalist, PressContext, PressQuestion } from '../core/types';
import { getAllPressQuestions, getJournalists, replaceTokens } from '../core/game/press';
import type { TimeOfDayBeat } from './types';

export interface AskedQuestion {
  journalist: Journalist;
  text: string;
  /** The question with its answers (names filled in), for the coach to answer at the top table. */
  question?: PressQuestion;
  /** The game's own pending press conference (full effects; the rest of the room counts for half). */
  pending?: boolean;
}

/** The key that marks a press day as answered (GameState.roomPressDone), so it can't be farmed. */
export function pressDayKey(gs: GameState, beat: TimeOfDayBeat): string {
  return `${gs.matchday}:${beat}`;
}

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

const avg = (xs: number[] | undefined) => (xs && xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** The contexts that fit the day, best first. */
export function pressContexts(gs: GameState, beat: TimeOfDayBeat): PressContext[] {
  const me = gs.userClubId;
  const mine = gs.fixtures.filter((f) => f.homeId === me || f.awayId === me);
  if (beat === 'matchday') {
    const played = mine.filter((f) => f.result).sort((a, b) => b.matchday - a.matchday);
    const last = played[0];
    if (!last?.result) return ['OPENING_DAY', 'TRANSFER_RUMOUR'];
    const home = last.homeId === me;
    const gd = (home ? 1 : -1) * (last.result.homeGoals - last.result.awayGoals);
    const out: PressContext[] = [];
    if (gd >= 3) out.push('POST_BIG_WIN');
    if (gd <= -3) out.push('POST_BIG_LOSS');
    out.push(gd > 0 ? 'POST_WIN' : gd < 0 ? 'POST_LOSS' : 'POST_DRAW');
    // A run of three the same way.
    const run = played.slice(0, 3).map((f) => {
      const r = f.result!;
      return (f.homeId === me ? 1 : -1) * Math.sign(r.homeGoals - r.awayGoals);
    });
    if (run.length === 3 && run.every((x) => x > 0)) out.push('STREAK_WIN');
    if (run.length === 3 && run.every((x) => x < 0)) out.push('STREAK_LOSS');
    out.push(gd >= 0 ? 'PLAYER_PRAISE' : 'PLAYER_CRITICISM');
    return out;
  }
  const next = mine.filter((f) => !f.result).sort((a, b) => a.matchday - b.matchday)[0];
  const out: PressContext[] = [];
  if (next) {
    const h = gs.clubs[next.homeId];
    const a = gs.clubs[next.awayId];
    if (h && a && (h.rivals.includes(a.id) || a.rivals.includes(h.id))) out.push('PRE_DERBY');
  }
  if (!mine.some((f) => f.result)) out.push('OPENING_DAY');
  out.push('TRANSFER_RUMOUR', 'PLAYER_PRAISE');
  return out;
}

/** Up to `n` questions for today, each from a journalist (none asks twice in a row), names filled in. */
export function pressQuestions(gs: GameState, beat: TimeOfDayBeat, n = 3): AskedQuestion[] {
  const journalists = getJournalists();
  const all = getAllPressQuestions();
  const me = gs.clubs[gs.userClubId];
  const mine = gs.fixtures.filter((f) => f.homeId === gs.userClubId || f.awayId === gs.userClubId);
  const ref =
    beat === 'matchday'
      ? mine.filter((f) => f.result).sort((a, b) => b.matchday - a.matchday)[0]
      : mine.filter((f) => !f.result).sort((a, b) => a.matchday - b.matchday)[0];
  const oppId = ref ? (ref.homeId === gs.userClubId ? ref.awayId : ref.homeId) : undefined;
  const squad = Object.values(gs.players)
    .filter((p) => p.clubId === gs.userClubId)
    .sort((a, b) => avg(b.form) - avg(a.form));
  const star = squad[0];
  const tokens = {
    opponent: (oppId && gs.clubs[oppId]?.name) || 'them',
    club: me?.name ?? 'the club',
    player: star ? (star.knownAs ?? star.lastName) : undefined,
    score: ref?.result ? `${ref.result.homeGoals}-${ref.result.awayGoals}` : undefined,
  };
  const out: AskedQuestion[] = [];
  const used = new Set<string>();
  const pending = gs.pendingPress;
  if (pending) {
    out.push({ journalist: pending.journalist, text: pending.question.text, question: pending.question, pending: true });
    used.add(pending.question.id);
  }
  const seed = hash(`${gs.seed}:${gs.matchday}:${beat}`);
  const fits = (q: PressQuestion) =>
    !used.has(q.id) && (!q.text.includes('{player}') || !!tokens.player) && (!q.text.includes('{score}') || !!tokens.score);
  for (const ctx of pressContexts(gs, beat)) {
    const pool = all.filter((q) => q.context.includes(ctx) && fits(q));
    if (!pool.length) continue;
    const q = pool[(seed + out.length * 7) % pool.length]!;
    used.add(q.id);
    const prev = out[out.length - 1]?.journalist.id;
    const choices = journalists.filter((j) => j.id !== prev);
    const journalist = choices[(seed + out.length) % choices.length] ?? journalists[0]!;
    const answers = q.answers.map((a) => ({ ...a, text: replaceTokens(a.text, tokens).replace(/\{player\}/g, 'the lad') }));
    out.push({ journalist, text: replaceTokens(q.text, tokens), question: { ...q, answers } });
    if (out.length >= n) break;
  }
  return out;
}

/**
 * How the room feels, for the reporters' reactions (pressPeople.ts):
 *   shock    a heavy defeat (by 3+), or a League / FA case open against one of his players
 *   hostile  the last game lost, or three without a win
 *   buoyant  a win by 2+, or three wins running, or champions
 *   neutral  anything else (and before a ball is kicked)
 * Friday evening reads the last game too: the week's mood carries into the pre-match press.
 */
export type PressMood = 'shock' | 'hostile' | 'buoyant' | 'neutral';

export function pressMood(gs: GameState): PressMood {
  const me = gs.userClubId;
  const played = gs.fixtures
    .filter((f) => (f.homeId === me || f.awayId === me) && f.result)
    .sort((a, b) => b.matchday - a.matchday);
  const gds = played.slice(0, 3).map((f) => (f.homeId === me ? 1 : -1) * (f.result!.homeGoals - f.result!.awayGoals));
  if (gs.activeFACase) return 'shock';
  if (!gds.length) return 'neutral';
  const last = gds[0]!;
  if (last <= -3) return 'shock';
  if (last < 0 || (gds.length === 3 && gds.every((g) => g <= 0))) return 'hostile';
  if (last >= 2 || (gds.length === 3 && gds.every((g) => g > 0))) return 'buoyant';
  return 'neutral';
}
