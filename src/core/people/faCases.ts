// League / FA cases against a player (docs/design/CLAUDE-SEASON-TIMELINE-BRIEF.md §2D, track B), kept apart from
// the internal dressing-room incidents (incidents.ts). Rare and seeded: from matchday 3, at least 8 matchdays apart,
// at most 2 a season, never while a discipline incident or another case is open. Two kinds:
//   doping  — a failed test; the League proposes a 4-8 match ban. Accept it, appeal through club counsel (costly, a
//             chance to halve it, a worse look if it fails), or end his time here (transfer-list him).
//   betting — a betting / conduct charge; a 2 match ban and a club fine. Accept, appeal (a chance to clear him, a
//             longer ban if it fails), or back him in public (he loves you for it, fans and board don't).
// The chairman calls the manager in: the case waits on a decision like a discipline incident does.
import type { FACase, FACaseChoice, FACaseType, GameState, InboxItem, NewsItem, Player } from '../types';
import type { Rng } from '../rng';
import { BALANCE } from '../../config/balance';
import { clamp, formatMoney } from '../math';

const B = () => BALANCE.faCases;

/** May a case open this week, and against whom? Null most weeks. */
export function checkForFACase(gs: GameState, rng: Rng): FACase | null {
  const cfg = B();
  if (gs.activeFACase && !gs.activeFACase.resolved) return null;
  if (gs.activeIncident && !gs.activeIncident.resolved) return null;
  if (gs.matchday < cfg.firstMatchday) return null;
  const past = gs.faCaseMatchdays ?? [];
  if (past.length >= cfg.maxPerSeason) return null;
  if (past.some((md) => gs.matchday - md < cfg.minGapMatchdays)) return null;
  if (!rng.chance(cfg.weeklyChance)) return null;

  const club = gs.clubs[gs.userClubId];
  if (!club) return null;
  const squad = club.squad
    .map((id) => gs.players[id])
    .filter((p): p is Player => !!p && !p.injury && (p.suspendedMatches ?? 0) === 0);
  if (!squad.length) return null;
  const weight = (p: Player) =>
    (cfg.personalityMult[p.personality] ?? 1) * (p.morale < cfg.lowMoraleThreshold ? cfg.lowMoraleMult : 1);
  const total = squad.reduce((a, p) => a + weight(p), 0);
  let r = rng.next() * total;
  let who = squad[squad.length - 1]!;
  for (const p of squad) {
    r -= weight(p);
    if (r <= 0) {
      who = p;
      break;
    }
  }
  const type: FACaseType = rng.chance(cfg.dopingShare) ? 'doping' : 'betting';
  return makeCase(gs, who, type, rng);
}

function makeCase(gs: GameState, p: Player, type: FACaseType, rng: Rng): FACase {
  const name = `${p.firstName} ${p.lastName}`;
  if (type === 'doping') {
    const ban = rng.int(B().doping.banMin, B().doping.banMax);
    const what = rng.pick([
      'a banned stimulant in a routine post-match sample',
      'a recreational substance in an out-of-competition test',
      'a prohibited diuretic in a random training-ground test',
    ]);
    return {
      id: `facase_doping_${p.id}_md${gs.matchday}`,
      matchday: gs.matchday,
      type,
      playerId: p.id,
      title: 'League Anti-Doping Case',
      description: `${name} has returned ${what}. The League's panel proposes a ${ban}-match ban. The chairman wants your decision in the boardroom.`,
      ban,
      resolved: false,
    };
  }
  const what = rng.pick([
    'placing bets on league matches through a friend\'s account',
    'passing on team news to a betting syndicate contact',
    'betting on his own bookings over two seasons',
  ]);
  const ban = B().betting.ban;
  return {
    id: `facase_betting_${p.id}_md${gs.matchday}`,
    matchday: gs.matchday,
    type,
    playerId: p.id,
    title: 'FA Betting Charge',
    description: `${name} has been charged with ${what}. The FA proposes a ${ban}-match ban and a ${formatMoney(B().betting.clubFine)} fine for the club. The chairman wants your decision in the boardroom.`,
    ban,
    resolved: false,
  };
}

/** The choices for a case, in the order they are shown. */
export function faCaseChoices(c: FACase): { id: FACaseChoice; label: string; detail: string }[] {
  if (c.type === 'doping') {
    const d = B().doping;
    return [
      { id: 'accept', label: 'Accept the ban', detail: `He serves all ${c.ban} matches. The board and fans respect it; he takes it hard.` },
      { id: 'appeal', label: 'Appeal through club counsel', detail: `${formatMoney(d.appealCost)}. About a ${Math.round(d.appealHalveChance * 100)}% chance to halve it; a longer ban and bad press if it fails.` },
      { id: 'terminate', label: 'End his time here', detail: 'Transfer-list him at once. The board approves; the dressing room is shaken.' },
    ];
  }
  const b = B().betting;
  return [
    { id: 'accept', label: 'Accept the charge', detail: `${c.ban}-match ban and the ${formatMoney(b.clubFine)} fine. Clean and quick.` },
    { id: 'appeal', label: 'Fight it', detail: `${formatMoney(b.appealCost)}. About a ${Math.round(b.appealClearChance * 100)}% chance he is cleared; ${b.appealFailBan} matches if it fails.` },
    { id: 'back', label: 'Back him in public', detail: `He serves the ${c.ban} matches, but knows you stood by him. Fans and board won't like it.` },
  ];
}

export interface FACaseResult {
  next: GameState;
  summary: string;
}

/** The manager's decision: the ban served, money spent, morale, cohesion, board and fans moved, news written. */
export function resolveFACase(gs: GameState, choice: FACaseChoice, rng: Rng): FACaseResult {
  const next = JSON.parse(JSON.stringify(gs)) as GameState;
  const c = next.activeFACase;
  const club = next.clubs[next.userClubId];
  const p = c ? next.players[c.playerId] : undefined;
  if (!c || !club || !p) return { next: gs, summary: '' };
  const name = `${p.firstName} ${p.lastName}`;
  const board = (d: number) => (club.boardConfidence = clamp(club.boardConfidence + d, 0, 100));
  const fans = (d: number) => (club.fanMood = clamp(club.fanMood + d, 0, 100));
  const morale = (d: number) => (p.morale = clamp(p.morale + d, 0, 100));
  const ban = (n: number) => (p.suspendedMatches = Math.max(p.suspendedMatches ?? 0, n));
  let summary = '';
  let headline = '';

  if (c.type === 'doping') {
    const d = B().doping;
    if (choice === 'appeal') {
      club.balance -= d.appealCost;
      if (rng.chance(d.appealHalveChance)) {
        const n = Math.max(1, Math.ceil(c.ban / 2));
        ban(n);
        summary = `Appeal upheld in part: ${name}'s ban cut to ${n} matches.`;
        headline = `${p.lastName} ban halved on appeal`;
      } else {
        ban(c.ban + d.appealFailExtraBan);
        board(d.appealFailBoard);
        fans(d.appealFailFans);
        summary = `Appeal dismissed: ${name} now serves ${c.ban + d.appealFailExtraBan} matches.`;
        headline = `${club.shortName ?? club.name} appeal thrown out as ${p.lastName} ban extended`;
      }
    } else if (choice === 'terminate') {
      ban(c.ban);
      p.transferListed = true;
      morale(-40);
      club.cohesion = clamp((club.cohesion ?? 50) + d.terminateCohesion, 0, 100);
      board(d.terminateBoard);
      summary = `${name} is banned for ${c.ban} matches and transfer-listed.`;
      headline = `${club.shortName ?? club.name} cut ties with ${p.lastName} after failed test`;
    } else {
      ban(c.ban);
      board(d.acceptBoard);
      fans(d.acceptFans);
      morale(d.acceptMorale);
      summary = `${name} accepts a ${c.ban}-match ban.`;
      headline = `${p.lastName} banned for ${c.ban} matches after failed test`;
    }
  } else {
    const b = B().betting;
    if (choice === 'appeal') {
      club.balance -= b.appealCost;
      if (rng.chance(b.appealClearChance)) {
        summary = `${name} is cleared: the charge is dropped.`;
        headline = `${p.lastName} cleared of betting charge`;
        morale(5);
      } else {
        ban(b.appealFailBan);
        club.balance -= b.clubFine;
        board(b.appealFailBoard);
        summary = `Charge proven: ${name} banned for ${b.appealFailBan} matches, and the club is fined.`;
        headline = `${p.lastName} ban increased as betting appeal fails`;
      }
    } else if (choice === 'back') {
      ban(c.ban);
      club.balance -= b.clubFine;
      morale(b.backMorale);
      fans(b.backFans);
      board(b.backBoard);
      summary = `You backed ${name} in public. He serves ${c.ban} matches.`;
      headline = `Manager stands by ${p.lastName} despite betting charge`;
    } else {
      ban(c.ban);
      club.balance -= b.clubFine;
      morale(b.acceptMorale);
      board(b.acceptBoard);
      summary = `${name} accepts a ${c.ban}-match ban; the club pays the fine.`;
      headline = `${p.lastName} banned for ${c.ban} matches over betting`;
    }
  }

  c.resolved = true;
  c.outcome = summary;
  if (!p.disciplineRecord) p.disciplineRecord = [];
  p.disciplineRecord.push({ matchday: next.matchday, incident: c.title, punishment: summary });
  const news: NewsItem = {
    id: `news_${c.id}`,
    matchday: next.matchday,
    headline,
    body: summary,
    clubIds: [club.id],
    playerIds: [p.id],
  };
  next.news.unshift(news);
  const memo: InboxItem = {
    id: `memo_${c.id}`,
    matchday: next.matchday,
    kind: 'Board',
    title: c.title + ': decided',
    body: summary,
    read: false,
    requiresAction: false,
  };
  next.inbox.unshift(memo);
  next.activeFACase = null;
  return { next, summary };
}
