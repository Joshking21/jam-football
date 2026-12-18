// Monthly awards (docs/design/CLAUDE-SEASON-TIMELINE-BRIEF.md §2E): Player of the Month and Manager of the Month,
// judged on the league games of each block (matchdays up to 4, 8, 13, 17). Pure: no randomness, no clock.
//   POTM: average rating 0.55, goals 0.25, assists 0.15, clean sheets 0.10 (each scaled to the block), at least
//         3 rated appearances in the block. The winner's morale lifts; if he is the user's, the squad's cohesion too.
//         (Players carry no transfer value field, so the brief's +10% value is not applied.)
//   MOTM: points per game in the block, plus a bonus for beating better-known clubs and for goal difference. The
//         user's win lifts the board and the fans, and puts a plaque on the office shelf / in the trophy cabinet.
// Block stats are the season totals minus a snapshot taken at the last award.
import type { AwardCeremony, ClubId, GameState, MonthlyAward, NewsItem, PlayerId } from '../types';
import { BALANCE } from '../../config/balance';
import { clamp } from '../math';

type Snap = [number, number, number, number, number]; // goals, assists, ratingSum, ratedApps, cleanSheets

export function isAwardMatchday(md: number): boolean {
  return (BALANCE.monthlyAwards.matchdays as readonly number[]).includes(md);
}

/** Run on the week after an award matchday's games: picks both winners, applies effects, writes news. */
export function applyMonthlyAwards(next: GameState): MonthlyAward | null {
  const md = next.matchday;
  if (!isAwardMatchday(md)) return null;
  if ((next.monthlyAwards ?? []).some((a) => a.matchday === md)) return null;
  const cfg = BALANCE.monthlyAwards;
  const month = (cfg.matchdays as readonly number[]).indexOf(md) + 1;
  const from = month === 1 ? 1 : cfg.matchdays[month - 2]! + 1;
  const snap = (next.awardSnapshot ?? {}) as Record<string, Snap>;

  // Player of the Month
  let best: { id: PlayerId; score: number; block: Snap } | null = null;
  const fresh: Record<string, Snap> = {};
  for (const [id, p] of Object.entries(next.players)) {
    const s = p.stats;
    const now: Snap = [s.goals, s.assists, s.ratingSum, s.ratedApps, s.cleanSheets];
    fresh[id] = now;
    if (!p.clubId) continue;
    const was = snap[id] ?? [0, 0, 0, 0, 0];
    const apps = now[3] - was[3];
    if (apps < cfg.potmMinApps) continue;
    const avg = (now[2] - was[2]) / apps;
    const goals = now[0] - was[0];
    const assists = now[1] - was[1];
    const clean = now[4] - was[4];
    // Each part brought to roughly 0..1 so the weights mean what they say.
    const score =
      cfg.potmWeights.rating * clamp((avg - 6) / 2.5, 0, 1) +
      cfg.potmWeights.goals * clamp(goals / 4, 0, 1) +
      cfg.potmWeights.assists * clamp(assists / 3, 0, 1) +
      cfg.potmWeights.cleanSheets * clamp(clean / 3, 0, 1);
    if (!best || score > best.score || (score === best.score && id < best.id))
      best = { id: id as PlayerId, score, block: [goals, assists, avg, apps, clean] };
  }

  // Manager of the Month
  const table = new Map<
    ClubId,
    { pts: number; gp: number; gd: number; upset: number; w: number; d: number }
  >();
  for (const f of next.fixtures) {
    if (!f.result || f.matchday < from || f.matchday > md) continue;
    for (const side of ['home', 'away'] as const) {
      const id = side === 'home' ? f.homeId : f.awayId;
      const opp = side === 'home' ? f.awayId : f.homeId;
      const gf = side === 'home' ? f.result.homeGoals : f.result.awayGoals;
      const ga = side === 'home' ? f.result.awayGoals : f.result.homeGoals;
      const row = table.get(id) ?? { pts: 0, gp: 0, gd: 0, upset: 0, w: 0, d: 0 };
      row.gp += 1;
      row.gd += gf - ga;
      const pts = gf > ga ? 3 : gf === ga ? 1 : 0;
      row.pts += pts;
      if (pts === 3) row.w += 1;
      else if (pts === 1) row.d += 1;
      const gap = (next.clubs[opp]?.reputation ?? 3) - (next.clubs[id]?.reputation ?? 3);
      if (pts > 0 && gap > 0) row.upset += gap * (pts === 3 ? 1 : 0.4);
      table.set(id, row);
    }
  }
  let motm: { id: ClubId; score: number } | null = null;
  for (const [id, r] of table) {
    if (!r.gp) continue;
    const score = r.pts / r.gp + cfg.motmUpsetBonus * r.upset + cfg.motmGdWeight * r.gd;
    if (!motm || score > motm.score || (score === motm.score && id < motm.id)) motm = { id, score };
  }
  next.awardSnapshot = fresh;
  if (!best || !motm) return null;

  const award: MonthlyAward = {
    matchday: md,
    month,
    potm: best.id,
    potmClub: next.players[best.id]!.clubId!,
    motm: motm.id,
  };
  next.monthlyAwards = [...(next.monthlyAwards ?? []), award];

  const p = next.players[best.id]!;
  p.morale = clamp(p.morale + cfg.potmMorale, 0, 100);
  const user = next.clubs[next.userClubId];
  if (user && p.clubId === user.id)
    user.cohesion = clamp((user.cohesion ?? 50) + cfg.potmCohesion, 0, 100);
  if (user && motm.id === user.id) {
    user.boardConfidence = clamp(user.boardConfidence + cfg.motmBoard, 0, 100);
    user.fanMood = clamp(user.fanMood + cfg.motmFans, 0, 100);
  }
  const name = ['', 'first', 'second', 'third', 'fourth'][month] ?? '';
  const club = next.clubs[award.potmClub];
  const mclub = next.clubs[motm.id];
  const news: NewsItem[] = [
    {
      id: `news_potm_md${md}`,
      matchday: md,
      headline: `${p.firstName} ${p.lastName} named Player of the Month`,
      body: `${club?.name ?? ''}'s ${p.lastName} takes the league's ${name} monthly award.`,
      clubIds: club ? [club.id] : [],
      playerIds: [p.id],
    },
    {
      id: `news_motm_md${md}`,
      matchday: md,
      headline: `${mclub?.id === next.userClubId ? next.managerName : `${mclub?.name ?? ''} boss`} is Manager of the Month`,
      body: `${mclub?.name ?? ''} top the form table for the ${name} block of the season.`,
      clubIds: mclub ? [mclub.id] : [],
      playerIds: [],
    },
  ];
  next.news.unshift(...news);

  // His own award(s): a letter from the League with the block's numbers, and the presentation on the week summary.
  const mine = user && motm.id === user.id;
  const myPlayer = user && p.clubId === user.id;
  if (user && (mine || myPlayer)) {
    const cer: AwardCeremony = { matchday: md, month };
    const lines: string[] = [];
    if (mine) {
      const r = table.get(user.id)!;
      cer.manager = { gp: r.gp, w: r.w, d: r.d, l: r.gp - r.w - r.d, pts: r.pts, gd: r.gd };
      lines.push(
        `Manager of the Month: ${r.w} won, ${r.d} drawn, ${r.gp - r.w - r.d} lost, ${r.pts} points from ${r.gp} games (goal difference ${r.gd >= 0 ? '+' : ''}${r.gd}).`,
      );
    }
    if (myPlayer) {
      const [g, a, avg, apps, cs] = best.block;
      cer.player = { id: p.id, apps, avg, goals: g, assists: a, cleanSheets: cs };
      lines.push(
        `Player of the Month: ${p.firstName} ${p.lastName}, ${avg.toFixed(2)} average over ${apps} games, ${g} goals, ${a} assists${cs ? `, ${cs} clean sheets` : ''}.`,
      );
    }
    next.awardCeremony = cer;
    next.counters.inbox++;
    next.inbox.unshift({
      id: `inbox_${next.counters.inbox}`,
      matchday: md,
      kind: 'League',
      title:
        mine && myPlayer
          ? 'League awards: a double for the club'
          : mine
            ? 'League awards: Manager of the Month'
            : `League awards: ${p.lastName} is Player of the Month`,
      body: `Congratulations from the League on the ${name} block of the season. ${lines.join(' ')} The plaque has been delivered to the club and is going into the trophy cabinet in the corridor.`,
      read: false,
      requiresAction: false,
    });
  }
  return award;
}
