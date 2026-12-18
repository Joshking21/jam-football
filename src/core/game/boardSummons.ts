// The chairman's summons (playtest critique 18 Dec): the board call the coach into the boardroom at the season's
// halfway point and when their confidence first falls below the warning line, instead of only writing to him.
//   halfway    a review of where the club stands against the target; his reply moves confidence (or the budget)
//   ultimatum  points from the next games, or he is out: 4 from 2, or 5 from 3 if he asks for their backing
// Ignoring a summons until the next match counts against him. Pure functions on a cloned GameState.
import type { BoardSummons, BoardUltimatum, GameState } from '../types';
import { clamp } from '../math';

export interface SummonsReply {
  id: string;
  /** What he says, in his voice. */
  text: string;
  /** What it will do, said plainly under the reply. */
  effect: string;
}

const memo = (gs: GameState, title: string, body: string, requiresAction = false) => {
  gs.counters.inbox++;
  gs.inbox.unshift({
    id: `inbox_${gs.counters.inbox}`,
    matchday: gs.matchday,
    kind: 'Board',
    title,
    body,
    read: false,
    requiresAction,
  });
};

/** The user's league position (1-based). */
export function leaguePosition(gs: GameState): number {
  const i = gs.table.findIndex((r) => r.clubId === gs.userClubId);
  return i < 0 ? gs.table.length : i + 1;
}

/**
 * At the week summary: call him in. The first fall below the warning line brings the ultimatum (it replaces the
 * old written final warning); matchday 9 brings the halfway review. Returns the summons made, if any.
 */
export function checkBoardSummons(gs: GameState, warningThreshold: number): BoardSummons | null {
  const club = gs.clubs[gs.userClubId];
  if (!club || gs.boardSummons || gs.boardUltimatum) return null;
  const chair = 'Chairman';
  if (club.boardConfidence < warningThreshold && !gs.boardWarningSent) {
    gs.boardWarningSent = true;
    gs.boardSummons = { kind: 'ultimatum', matchday: gs.matchday };
    memo(
      gs,
      `${chair}: My boardroom. Before the next game.`,
      `The board of ${club.name} have run out of patience with recent results. Come and see us in the boardroom before the next match. We need to talk about your future.`,
      true,
    );
    return gs.boardSummons;
  }
  if (gs.matchday === 9) {
    gs.boardSummons = { kind: 'halfway', matchday: gs.matchday };
    memo(
      gs,
      `${chair}: Halfway review, boardroom`,
      `We're halfway through the season. The board would like an hour with you in the boardroom before the next match: where we stand against "${club.expectation.label}", and what comes next.`,
      true,
    );
    return gs.boardSummons;
  }
  return null;
}

/** The chairman's opening words for the meeting. */
export function summonsBrief(gs: GameState): { title: string; lines: string[] } {
  const club = gs.clubs[gs.userClubId]!;
  const s = gs.boardSummons;
  const pos = leaguePosition(gs);
  const pts = gs.table.find((r) => r.clubId === gs.userClubId)?.pts ?? 0;
  const conf = Math.round(club.boardConfidence);
  const ord = (n: number) =>
    `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;
  if (s?.kind === 'ultimatum') {
    return {
      title: 'The board want results',
      lines: [
        `Sit down. You know why you're here.`,
        `${ord(pos)} with ${pts} points. We asked you for "${club.expectation.label}". Confidence in this room is at ${conf}%.`,
        `Four points from the next two games. Get them, and we'll talk about the summer. Don't, and we'll be making a change.`,
      ],
    };
  }
  const delta = club.expectation.target - pos;
  const verdict =
    delta >= 2
      ? 'You are ahead of where we hoped to be. The board are delighted.'
      : delta >= 0
        ? 'You are where we asked you to be. Keep it there.'
        : delta >= -2
          ? 'A little behind where we wanted. Nothing that can’t be put right.'
          : 'Well short of what we agreed. The second half has to be better.';
  return {
    title: 'Halfway review',
    lines: [
      `Halfway. ${ord(pos)} on ${pts} points; the target was "${club.expectation.label}".`,
      verdict,
      `The window opens after this week. What do you need from us?`,
    ],
  };
}

/** His possible replies to the summons. */
export function summonsReplies(gs: GameState): SummonsReply[] {
  const club = gs.clubs[gs.userClubId]!;
  const s = gs.boardSummons;
  if (s?.kind === 'ultimatum') {
    return [
      {
        id: 'accept',
        text: 'You’ll have your four points.',
        effect: '4 points from 2 games. Make it: board +10. Miss it: sacked.',
      },
      {
        id: 'backing',
        text: 'Give me three games and your backing, and I’ll turn it round.',
        effect: '5 points from 3 games. Make it: board +6. Miss it: sacked.',
      },
    ];
  }
  const ahead = club.expectation.target - leaguePosition(gs) >= 0;
  return [
    {
      id: 'funds',
      text: 'Back me in January. A bit more in the budget and we push on.',
      effect:
        club.boardConfidence >= 55
          ? 'They trust you: transfer budget +20%.'
          : 'On these results they may say no (board -3 if they do).',
    },
    {
      id: 'course',
      text: 'We’re on course. Leave it with me.',
      effect: ahead ? 'Board +3.' : 'Bold, when you’re behind: board -2.',
    },
    {
      id: 'honest',
      text: 'It’s been harder than we hoped. Here’s what I’m changing.',
      effect: ahead ? 'Board +1.' : 'They respect honesty: board +2.',
    },
  ];
}

/** He answers the summons: the effects, a minute for the inbox, and the summons is closed. Returns what was said back. */
export function resolveSummons(gs: GameState, replyId: string): string {
  const club = gs.clubs[gs.userClubId];
  const s = gs.boardSummons;
  if (!club || !s) return '';
  gs.boardSummons = null;
  let answer = '';
  if (s.kind === 'ultimatum') {
    const backing = replyId === 'backing';
    gs.boardUltimatum = {
      startMatchday: gs.matchday,
      games: backing ? 3 : 2,
      pointsNeeded: backing ? 5 : 4,
      played: 0,
      points: 0,
      reward: backing ? 6 : 10,
    };
    answer = backing
      ? 'Three games, five points. You have our backing until then.'
      : 'Four points from two. We’ll be watching.';
    memo(
      gs,
      'Board ultimatum',
      `${answer} (The board will review your position after matchday ${gs.matchday + gs.boardUltimatum.games}.)`,
    );
    return answer;
  }
  const ahead = club.expectation.target - leaguePosition(gs) >= 0;
  if (replyId === 'funds') {
    if (club.boardConfidence >= 55) {
      club.transferBudget = Math.round(club.transferBudget * 1.2);
      answer = 'Done. The extra is in the January budget. Spend it well.';
    } else {
      club.boardConfidence = clamp(club.boardConfidence - 3, 0, 100);
      answer = 'Not on these results. Earn it first.';
    }
  } else if (replyId === 'course') {
    club.boardConfidence = clamp(club.boardConfidence + (ahead ? 3 : -2), 0, 100);
    answer = ahead
      ? 'Good. Keep doing what you’re doing.'
      : 'Confidence is one thing. The table says otherwise.';
  } else {
    club.boardConfidence = clamp(club.boardConfidence + (ahead ? 1 : 2), 0, 100);
    answer = 'Thank you for being straight with us.';
  }
  memo(gs, 'Halfway review: minutes', `The chairman: “${answer}”`);
  return answer;
}

/**
 * After the user's game: a summons not answered by now lapses (it counts against him; an ultimatum still stands, on
 * the hard terms), and an ultimatum running counts the points. Call once per matchday with the user's points.
 */
export function afterUserMatch(gs: GameState, userPoints: number): void {
  const club = gs.clubs[gs.userClubId];
  if (!club) return;
  if (gs.boardSummons) {
    const kind = gs.boardSummons.kind;
    gs.boardSummons = null;
    club.boardConfidence = clamp(club.boardConfidence - 2, 0, 100);
    if (kind === 'ultimatum') {
      gs.boardUltimatum = {
        startMatchday: gs.matchday,
        games: 2,
        pointsNeeded: 4,
        played: 0,
        points: 0,
        reward: 10,
      };
      memo(
        gs,
        'Chairman: You didn’t come',
        'You were asked to the boardroom and didn’t come. The terms stand anyway: four points from the next two games.',
      );
      return; // this game doesn't count: the ultimatum starts now
    }
    memo(
      gs,
      'Chairman: You didn’t come',
      'The board waited for you in the boardroom. They noticed.',
    );
  }
  const u: BoardUltimatum | null | undefined = gs.boardUltimatum;
  if (!u || u.failed) return;
  u.played += 1;
  u.points += userPoints;
  const left = u.games - u.played;
  if (u.points >= u.pointsNeeded) {
    club.boardConfidence = clamp(club.boardConfidence + u.reward, 0, 100);
    gs.boardUltimatum = null;
    gs.boardWarningSent = false; // a later slump brings a new meeting
    memo(
      gs,
      'Board: Ultimatum met',
      `${u.points} points. The board are satisfied, for now. Confidence restored.`,
    );
  } else if (left <= 0 || u.points + left * 3 < u.pointsNeeded) {
    u.failed = true;
    memo(
      gs,
      'Board: Ultimatum missed',
      `${u.points} points from ${u.played}. The board will meet tonight.`,
    );
  }
}
