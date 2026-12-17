// Implements SPEC §8.9, §9, §11.3 New Game state creation
import { GameState, ClubId, PlayerId } from '../types';
import { SAVE_VERSION } from '@/config/constants';
import worldSnapshot from '../world/world.snapshot.json';
import { ensureWorldTraits } from '../player/traits';
import { WorldSnapshot } from '../world/generateWorld';
import { migrateTactics } from './migrations';
import { createStartingFamiliarity } from './familiarity';
import { initClubStaff } from '../club/clubDepth';
import { pickBestLineup } from '../match/aiManager';
import { Player } from '../types';

export interface NewGameOptions {
  seed: number;
  userClubId: ClubId;
  managerName?: string;
  tutorialEnabled?: boolean;
}

export function createNewGame(options: NewGameOptions): GameState {
  const { seed, userClubId, managerName = 'The Gaffer', tutorialEnabled = true } = options;

  // Deep clone snapshot so mutations in gameplay do not touch snapshot
  const snapshot = JSON.parse(JSON.stringify(worldSnapshot)) as WorldSnapshot;

  // The frozen world snapshot predates traits: give every player his world traits (§13.23).
  ensureWorldTraits(snapshot.players);

  // Ensure all clubs have tactical depth migrated
  for (const club of Object.values(snapshot.clubs)) {
    if (club.tactics) {
      club.tactics = migrateTactics(club.tactics);
    }
    if (!club.familiarity) {
      club.familiarity = createStartingFamiliarity(club.style, club.tactics?.formation ?? '4-4-2');
    }
    if (club.style) {
      club.style = {
        ...club.style,
        onLoss: club.style.onLoss ?? 'Mixed',
        onWin: club.style.onWin ?? 'Mixed',
        distribution: club.style.distribution ?? 'Mixed',
        cornersFor: club.style.cornersFor ?? 'Mixed',
        cornersAgainst: club.style.cornersAgainst ?? 'Mixed',
      };
    }
  }

  if (!snapshot.clubs[userClubId]) {
    throw new Error(`Invalid club ID: ${userClubId}`);
  }

  const userClub = snapshot.clubs[userClubId];

  // Welcome inbox item
  const initialInbox = [
    {
      id: 'm0001',
      matchday: 0,
      kind: 'Board' as const,
      title: `Welcome to ${userClub.name}`,
      body: `The board of ${userClub.name} welcomes you as our new manager. Our target this season is to ${userClub.expectation.label.toLowerCase()}. We back your vision and expect disciplined, focused football.`,
      read: false,
      requiresAction: false,
    },
    {
      id: 'm0002',
      matchday: 0,
      kind: 'Assistant' as const,
      title: 'Squad & Preseason Briefing',
      body: `Welcome, boss. I have prepared your initial squad overview and training schedule. Feel free to review our best XI in Tactics and explore potential signings before matchday 1.`,
      read: false,
      requiresAction: false,
    },
  ];

  // Appointment news item
  const initialNews = [
    {
      id: 'n0001',
      matchday: 0,
      headline:
        managerName === 'The Gaffer'
          ? `${userClub.name} appoint a new manager`
          : `${userClub.name} appoint ${managerName}`,
      body: `${userClub.city} — ${userClub.name} have confirmed the appointment of ${managerName === 'The Gaffer' ? 'a new first-team manager' : `${managerName} as their new first-team manager`}. Supporters at ${userClub.stadium.name} will be hoping for a competitive campaign.`,
      clubIds: [userClubId],
      playerIds: [],
    },
  ];

  // Initialize club depth (staff, cohesion) per SPEC §12.17
  let cIdx = 0;
  for (const c of Object.values(snapshot.clubs)) {
    c.staff = initClubStaff(c.reputation, seed + cIdx * 17);
    c.cohesion = c.id === userClubId ? 55 : 50;
    c.cohesionHistory = [];
    c.prep = 'None';
    cIdx++;
  }

  // Pre-seed an initial shortlist of scout targets from at least 4 clubs + 1 free agent (R9)
  const otherPlayers = Object.values(snapshot.players).filter((p) => p.clubId !== userClubId);
  const initialShortlist: PlayerId[] = [];
  const targetPositions = ['LW', 'ST', 'CB', 'DM', 'GK', 'RB', 'AM'];
  const usedClubs = new Set<string>();

  for (const pos of targetPositions) {
    const candidate = otherPlayers.find(
      (p) =>
        !initialShortlist.includes(p.id) &&
        !usedClubs.has(p.clubId ?? '') &&
        p.positions.some((pp) => pp.pos === pos),
    );
    if (candidate) {
      initialShortlist.push(candidate.id);
      if (candidate.clubId) usedClubs.add(candidate.clubId);
    }
  }

  // Include 1 free agent if available
  const freeAgentId = snapshot.freeAgents?.[0];
  const freeAgentCandidate =
    (freeAgentId ? snapshot.players[freeAgentId] : undefined) ??
    Object.values(snapshot.players).find((p) => !p.clubId);
  if (freeAgentCandidate && !initialShortlist.includes(freeAgentCandidate.id)) {
    initialShortlist.push(freeAgentCandidate.id);
  }

  // Initialize AI Best XI for user club and AI clubs (R6)
  for (const club of Object.values(snapshot.clubs)) {
    const candidates = club.squad
      .map((id) => snapshot.players[id])
      .filter((p): p is Player => p != null)
      .map((p) => ({
        ...p,
        isInjured: p.injury !== null,
        isSuspended: p.suspendedMatches > 0,
      }));
    const best = pickBestLineup(candidates, club.style.formation, club.formationFamiliarity);
    club.tactics.formation = best.formation;
    club.tactics.lineup = [...best.lineup];
    club.tactics.roles = [...best.roles];
    club.tactics.playerInstructions = best.playerInstructions.map((pi) => [...pi]);
    club.tactics.duties = [...best.duties];
    club.tactics.bench = [...best.bench];
  }

  return {
    version: SAVE_VERSION,
    seed,
    createdAt: new Date().toISOString(),
    managerName,
    userClubId,
    matchday: 0,
    phase: 'BoardMeeting',
    clubs: snapshot.clubs,
    players: snapshot.players,
    freeAgents: snapshot.freeAgents,
    fixtures: snapshot.fixtures,
    table: snapshot.table,
    window: null,
    inbox: initialInbox,
    news: initialNews,
    shortlist: initialShortlist,
    pressHistory: [],
    conversationsHistory: [],
    tutorial: { step: 1, done: !tutorialEnabled },
    pendingMatch: null,
    pendingPress: null,
    activePressCondition: null,
    awards: null,
    score: 0,
    counters: { news: 1, inbox: 2, offer: 0 },
  };
}
