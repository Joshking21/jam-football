// Implements SPEC §8 and §13 TypeScript data models

// --- 8.1 Basics ---
export type ClubId = string; // 'c01'..'c10'
export type PlayerId = string; // 'p0001'..
export type FixtureId = string; // 'f001'..
export type Side = 'home' | 'away';
export type Position =
  | 'GK'
  | 'CB'
  | 'LB'
  | 'RB'
  | 'LWB'
  | 'RWB'
  | 'DM'
  | 'CM'
  | 'AM'
  | 'LM'
  | 'RM'
  | 'LW'
  | 'RW'
  | 'ST';
export type PositionGroup = 'GK' | 'DEF' | 'MID' | 'FWD';
export type Foot = 'Left' | 'Right' | 'Both';
export type Personality =
  | 'Professional'
  | 'Ambitious'
  | 'Leader'
  | 'Relaxed'
  | 'Temperamental'
  | 'Loyal';
export type SquadRole = 'Star' | 'Starter' | 'Rotation' | 'Backup' | 'Prospect';
export type NationCode =
  | 'ENG'
  | 'NGA'
  | 'FRA'
  | 'ESP'
  | 'BRA'
  | 'NED'
  | 'GHA'
  | 'POR'
  | 'GER'
  | 'IRL'
  | 'SEN'
  | 'SCO'
  | 'ARG'
  | 'DEN';

// --- 8.2 Attributes (all integers 1–99) ---
export interface Attributes {
  // technical
  finishing: number;
  longShots: number;
  passing: number;
  crossing: number;
  firstTouch: number;
  dribbling: number;
  tackling: number;
  heading: number;
  setPieces: number;
  // physical
  pace: number;
  stamina: number;
  strength: number;
  // mental
  offTheBall: number;
  positioning: number;
  decisions: number;
  composure: number;
  workRate: number;
  // goalkeeping (outfielders have 1–15 here)
  reflexes: number;
  handling: number;
  oneOnOnes: number;
  aerialCommand: number;
}
export type AttributeKey = keyof Attributes;

// --- 8.3 Player ---
export interface Injury {
  kind: string;
  matchdaysOut: number;
  severity: 'Minor' | 'Moderate' | 'Major';
}

export interface Contract {
  wagePerWeek: number;
  yearsLeft: 1 | 2 | 3 | 4;
  role: SquadRole;
  promisedRole?: SquadRole;
}

export interface PlayerSeasonStats {
  apps: number;
  starts: number;
  minutes: number;
  minutesLastMatch?: number;
  goals: number;
  assists: number;
  yellow: number;
  red: number;
  ratingSum: number;
  ratedApps: number;
  motm: number;
  cleanSheets: number;
  shots: number;
  shotsOnTarget: number;
  keyPasses: number;
  tacklesWon: number;
  interceptions: number;
  saves: number;
  goalsConceded: number;
}

export interface Player {
  id: PlayerId;
  firstName: string;
  lastName: string;
  knownAs?: string;
  nationality: NationCode;
  age: number;
  heightCm: number;
  foot: Foot;
  positions: { pos: Position; familiarity: number }[]; // [0] is primary (100); others 70–95
  attributes: Attributes;
  potential: number; // hidden OVR ceiling at primary position
  personality: Personality;
  clubId: ClubId | null; // null = free agent
  squadNumber: number | null;
  contract: Contract | null; // null for free agents
  condition: number; // 0–100 match readiness
  fatigue: number; // 0–100 accumulated load
  morale: number; // 0–100
  injury: Injury | null;
  suspendedMatches: number;
  yellowAccumulation: number; // resets after each ban
  form: number[]; // last 5 match ratings, newest last
  stats: PlayerSeasonStats;
  transferListed: boolean;
  notForSale: boolean;
  scoutedBy: ClubId[]; // clubs that have full knowledge
  growth: number; // fractional OVR progress carried between weeks
  history: { matchday: number; event: string }[]; // e.g. 'Signed from Ironvale for €4.2M'
  promise?: PlayerPromise | null; // active promise (§12.9)
  traits?: TraitId[];
  traitTraining?: TraitTrainingState;
  opposedTraitWeeks?: number;
  rest?: boolean; // rested this week (§12.17.3)
  consecutiveRestWeeks?: number;
  // SPEC §12.18 Detailed Training properties
  workload?: 'Light' | 'Normal' | 'Heavy';
  extraSessions?: boolean;
  extraSessionsSkipped?: boolean;
  mentorId?: PlayerId | null;
  ratingHistory?: number[]; // last 8 training ratings
  ovrHistory?: number[]; // weekly OVR history for the season
  attrHistory?: { matchday: number; attributes: Record<AttributeKey, number> }[];
  lastTrainingRating?: number;
  consecutiveHighRatingsNotPlaying?: number;
  decisionContextBonus?: number;
  traitProgress?: Record<string, number>;
  // SPEC §12.19 & §12.20 Injury and Discipline Decisions
  knock?: {
    t: number;
    decision?: 'take_off' | 'play_on' | 'carry_to_ht';
    pct: number;
  } | null;
  rushedBack?: {
    matchesLeft: number;
    originalMatchdaysOut: number;
    injuryKind: string;
  } | null;
  carriedKnockWeeks?: number;
  injuryLog?: {
    kind: string;
    matchdaysOut: number;
    reInjuries: number;
    rushed: boolean;
    matchday?: number;
  }[];
  disciplineRecord?: {
    matchday: number;
    incident: string;
    punishment: string;
  }[];
  offenceMultipliers?: {
    incident: string;
    multiplier: number;
    weeksLeft: number;
  }[];
  warmupScare?: boolean;
}

// --- 8.4 Tactics ---
export type Formation = '4-4-2' | '4-3-3' | '4-2-3-1' | '3-5-2' | '5-3-2' | '4-1-4-1' | '3-4-3';
export type Mentality = 'VeryDefensive' | 'Defensive' | 'Balanced' | 'Attacking' | 'VeryAttacking';
export type PassingStyle = 'Short' | 'Mixed' | 'Direct';
export type Tempo = 'Slow' | 'Normal' | 'Fast';
export type Pressing = 'Low' | 'Mid' | 'High';
export type DefLine = 'Deep' | 'Normal' | 'High';
export type Width = 'Narrow' | 'Normal' | 'Wide';
export type Focus = 'Left' | 'Centre' | 'Right' | 'Mixed';
export type Duty = 'Defend' | 'Support' | 'Attack';

export type RoleId = string; // attacking role ids from src/config/roles.ts (§13.17.2 & §13.19.1)

// SPEC 1.5 additions (§13.19)
export type DefRoleId =
  | 'gk_line'
  | 'gk_sweep'
  | 'cb_hold'
  | 'cb_step'
  | 'cb_cover'
  | 'fb_track'
  | 'fb_press'
  | 'fb_tuck'
  | 'dm_screen'
  | 'dm_win'
  | 'dm_drop'
  | 'cm_hold'
  | 'cm_press'
  | 'cm_track'
  | 'am_screen'
  | 'am_press'
  | 'w_track'
  | 'w_press'
  | 'w_high'
  | 'st_central'
  | 'st_press'
  | 'st_shoulder';

export type DefInstruction =
  | 'closeDownMore'
  | 'standOff'
  | 'tackleHarder'
  | 'stayOnFeet'
  | 'markTighter'
  | 'trackRuns'; // SPEC §13.19.3

export type OnLoss = 'CounterPress' | 'Regroup' | 'Mixed';
export type OnWin = 'Counter' | 'KeepIt' | 'Mixed';
export type Distribution = 'Short' | 'Long' | 'Wide' | 'Mixed';
export type CornersFor = 'NearPost' | 'FarPost' | 'Short' | 'Mixed';
export type CornersAgainst = 'Zonal' | 'ManMark' | 'Mixed';

// SPEC 1.4 additions (§13.18)
export type FinalThird = 'WorkIntoBox' | 'ShootOnSight' | 'Mixed';
export type CrossStyle = 'Low' | 'Whipped' | 'Floated' | 'Mixed';
export type Tackling = 'StayOnFeet' | 'GetStuckIn' | 'Mixed';
export type ForceOpp = 'Inside' | 'Outside' | 'Mixed';
export type TimeWasting = 'Never' | 'WhenAhead';
export type FreeKicks = 'Shoot' | 'Cross' | 'Short' | 'Mixed';
export type CornerSwing = 'Inswinger' | 'Outswinger' | 'Mixed';
export type PostMen = 'None' | 'Near' | 'Both';
export type MenBack = 1 | 2 | 3;

// SPEC §13.20 Detailed Set Pieces types
export type CornerJob =
  | 'nearPost'
  | 'farPost'
  | 'penaltySpot'
  | 'keeperScreen'
  | 'edge'
  | 'short'
  | 'stayBack';

export type CornerTarget = 'Near' | 'Far' | 'Spot' | 'Short' | 'Mixed';
export type CornerSwingChoice = 'Auto' | 'In' | 'Out';

export interface CornerRoutine {
  id: string;
  name: string;
  target: CornerTarget;
  swing: CornerSwingChoice;
  jobs: Record<number, CornerJob>; // slot index (1..10) to job
  familiarity: number; // 0..100
}

export interface CornerRoutinesSide {
  routines: CornerRoutine[]; // up to 3
  activeRoutine: number; // 0 | 1 | 2
  rotate: boolean;
}

export type CentralFreeKickOption =
  | 'Shoot'
  | 'CrossNear'
  | 'CrossFar'
  | 'Short'
  | 'Dummy'
  | 'Mixed';
export type WideFreeKickOption = 'CrossNear' | 'CrossFar' | 'ToTheSpot' | 'Short' | 'Mixed';
export type DeepFreeKickOption = 'Quick' | 'Long' | 'Keep';

export interface FreeKickTactics {
  central: CentralFreeKickOption;
  wide: WideFreeKickOption;
  deep: DeepFreeKickOption;
}

export type ForwardsUp = 0 | 1 | 2;
export type WallOption = 'Auto' | 'Small' | 'Big';
export type LineHeightOption = 'High' | 'Normal' | 'Deep';

export interface DefendingSetPieces {
  cornersAgainst: CornersAgainst;
  markMainMan: PlayerId | 'Auto' | null;
  postMen: PostMen;
  edgeGuard: boolean;
  forwardsUp: ForwardsUp;
  wall: WallOption;
  lineHeight: LineHeightOption;
}

export interface SetPieceTakers {
  leftCorner: PlayerId | null;
  rightCorner: PlayerId | null;
  directFreeKick: PlayerId | null;
  wideFreeKick: PlayerId | null;
  penalties: (PlayerId | null)[]; // 1, 2, 3
  longThrow: PlayerId | null;
}

export interface SetPieceTactics {
  leftCorners: CornerRoutinesSide;
  rightCorners: CornerRoutinesSide;
  freeKicks: FreeKickTactics;
  defending: DefendingSetPieces;
  takers?: SetPieceTakers;
}

export interface TeamInstructions {
  mentality: Mentality;
  passing: PassingStyle;
  tempo: Tempo;
  pressing: Pressing;
  line: DefLine;
  width: Width;
  focus: Focus;
  onLoss: OnLoss;
  onWin: OnWin;
  distribution: Distribution;
  cornersFor: CornersFor;
  cornersAgainst: CornersAgainst;
  // SPEC 1.4 additions (§13.18)
  finalThird: FinalThird;
  crossStyle: CrossStyle;
  offsideTrap: boolean;
  tackling: Tackling;
  forceOpp: ForceOpp;
  timeWasting: TimeWasting;
  freeKicks: FreeKicks;
  cornerSwing: CornerSwing;
  menBack: MenBack;
  postMen: PostMen;
}

export type PlayerInstruction =
  | 'shootMore'
  | 'shootLess'
  | 'dribbleMore'
  | 'dribbleLess'
  | 'crossMore'
  | 'crossLess'
  | 'getForward'
  | 'holdPosition'
  | 'stayWider'
  | 'closeDownMore'
  | 'stayOnFeet'
  | 'longThrows'
  | 'roam'
  | 'sitNarrower'
  | 'crossFromByline'
  | 'crossFromDeep'
  | 'riskyPasses'
  | 'playSafe'; // §13.17.11 & §13.18.9

export interface OppOrder {
  kind: 'tightMark' | 'doubleUp' | 'pressOnBall' | 'showInside' | 'showOutside';
  target: PlayerId;
} // §13.17.3

export interface TacticPlan {
  // §13.18.10 & §13.19.4: Plan A/B/C
  name: string;
  formation: Formation;
  roles?: RoleId[]; // legacy fallback
  attRoles?: RoleId[]; // length 11 (§13.19.4)
  defRoles?: DefRoleId[]; // length 11 (§13.19.4)
  playerInstructions?: PlayerInstruction[][]; // legacy fallback
  attInstructions?: PlayerInstruction[][]; // length 11, each 0–2 (§13.19.4)
  defInstructions?: DefInstruction[][]; // length 11, each 0–1 (§13.19.4)
  instructions: TeamInstructions;
}

export interface Familiarity {
  formation: Record<Formation, number>;
  mentality: Record<string, number>;
  passing: Record<PassingStyle, number>;
  pressing: Record<Pressing, number>;
} // 0–100, per club (§13.18.11)

export interface Tactics {
  formation: Formation;
  lineup: (PlayerId | null)[]; // length 11, index = slot index in formations.ts
  roles?: RoleId[]; // legacy fallback (§13.17.2)
  attRoles?: RoleId[]; // length 11, attacking roles (§13.19.4)
  defRoles?: DefRoleId[]; // length 11, defensive roles (§13.19.4)
  duties?: Duty[]; // legacy fallback
  playerInstructions?: PlayerInstruction[][]; // legacy fallback
  attInstructions?: PlayerInstruction[][]; // length 11, each 0–2 (§13.19.4)
  defInstructions?: DefInstruction[][]; // length 11, each 0–1 (§13.19.4)
  bench: PlayerId[]; // 0–9
  captain: PlayerId | null;
  takers: {
    penalty: PlayerId | null;
    freeKick: PlayerId | null;
    corner: PlayerId | null;
    longThrow: PlayerId | null;
    leftCorner?: PlayerId | null;
    rightCorner?: PlayerId | null;
    directFreeKick?: PlayerId | null;
    wideFreeKick?: PlayerId | null;
    penalties?: (PlayerId | null)[];
  };
  setPieces?: SetPieceTactics;
  instructions: TeamInstructions;
  opposition: OppOrder[]; // 0–3, set per match (cleared after each match)
  // SPEC 1.4 additions (§13.18.10)
  plans?: [TacticPlan, TacticPlan, TacticPlan];
  activePlan?: 0 | 1 | 2;
  matchPlans?: MatchPlanRule[]; // up to 4 rules (§13.22)
  askMeFirst?: boolean; // default true (§13.22)
}

// SPEC §13.21 Touchline Shouts
export type ShoutId =
  | 'pushForward'
  | 'keepTight'
  | 'getStuckIn'
  | 'calmDown'
  | 'concentrate'
  | 'encourage'
  | 'demandMore';

export interface ActiveShoutState {
  shout: ShoutId;
  issuedAtT: number;
  expiresAtT: number;
  isHalfEffect: boolean;
  /** Strength from who delivered it (coach 1.25, or 0.75 shouted again inside 5 minutes; assistant 0.85). */
  power?: number;
}

// SPEC §13.22 Match Plans
export type MatchPlanWhen =
  | 'Losing'
  | 'Drawing'
  | 'Winning1'
  | 'Winning2Plus'
  | 'DownTo10'
  | 'OppDownTo10';

export type MatchPlanAfter = 0 | 45 | 60 | 70 | 75 | 80 | 85;

export type MatchPlanThen = 'PlanA' | 'PlanB' | 'PlanC' | ShoutId;

export interface MatchPlanRule {
  id: string;
  when: MatchPlanWhen;
  after: MatchPlanAfter;
  then: MatchPlanThen;
}

// SPEC §13.23 Player Traits
export type TraitId =
  | 'cutsInside'
  | 'shootsFromDistance'
  | 'getsForward'
  | 'staysBack'
  | 'playsOneTwos'
  | 'killerBalls'
  | 'runsWithBall'
  | 'arrivesLate'
  | 'holdsUp'
  | 'comesDeep'
  | 'attacksAir'
  | 'divesIn';

export interface TraitTrainingState {
  trait: TraitId;
  progress: number; // 0..100
  unlearn: boolean;
}

// --- 8.5 Club ---
export type KitPattern = 'solid' | 'stripes' | 'hoops' | 'halves' | 'sash' | 'chevron';

export interface Kit {
  shirt: string;
  shirt2: string;
  pattern: KitPattern;
  shorts: string;
  socks: string;
  text: string;
}

export type Intensity = 'Light' | 'Normal' | 'Hard';

export type MatchPrep = 'None' | 'SetPieces' | 'Press' | 'Wingers' | 'Shape';

export type IndividualFocus =
  | { type: 'attribute'; attribute: AttributeKey }
  | { type: 'role'; roleId: RoleId }
  | { type: 'position'; position: Position }
  | { type: 'trait'; trait: TraitId; unlearn?: boolean }
  | { type: 'mentor'; mentorId: PlayerId };

// SPEC §12.18 Training Session & Schedule types
export type TrainingSessionId =
  | 'finishing'
  | 'crossing'
  | 'combination'
  | 'dribbling'
  | 'defensive_shape'
  | 'defending_box'
  | 'pressing'
  | 'endurance'
  | 'speed_power'
  | 'shape_work'
  | 'video_analysis'
  | 'opponent_prep'
  | 'set_pieces'
  | 'small_sided'
  | 'recovery'
  | 'rest'
  | 'light';

export type TrainingCategory =
  | 'Attacking'
  | 'Defending'
  | 'Fitness'
  | 'Tactical'
  | 'SetPieces'
  | 'Balanced'
  | 'Recovery'
  | 'None';

export type TrainingSlotKey =
  | 'd2_am'
  | 'd2_pm'
  | 'd3_am'
  | 'd3_pm'
  | 'd4_am'
  | 'd4_pm'
  | 'd5_am'
  | 'd5_pm'
  | 'd6';

export type WeeklyTrainingSchedule = Record<TrainingSlotKey, TrainingSessionId>;

export type TrainingTemplateId =
  | 'balanced'
  | 'tactical'
  | 'physical'
  | 'attacking'
  | 'defensive'
  | 'opponent'
  | 'recovery'
  | 'custom';

export interface PersonalPlayerPlan {
  workload: 'Light' | 'Normal' | 'Heavy';
  extraSessions: boolean;
  mentorId: PlayerId | null;
}

export type OneToOneType = 'Technique' | 'Confidence' | 'Fitness' | 'Video';

export type StaffRole = 'assistant' | 'coach' | 'scout' | 'physio';

export interface StaffMember {
  id: string;
  role: StaffRole;
  name: string;
  stars: 1 | 2 | 3 | 4 | 5;
  wage: number;
}

export interface ClubStaff {
  assistant: StaffMember;
  coach: StaffMember;
  scout: StaffMember;
  physio: StaffMember;
}

export interface TrainingPlan {
  focus: 'Balanced' | 'Attacking' | 'Defending' | 'Fitness' | 'SetPieces' | 'Tactical';
  intensity: Intensity;
  individual: Record<PlayerId, AttributeKey | null>;
  individualFocus?: Record<PlayerId, IndividualFocus | null>;
  prep?: MatchPrep;
  // SPEC §12.18 Training in detail
  schedule?: WeeklyTrainingSchedule;
  customSchedule?: WeeklyTrainingSchedule;
  activeTemplate?: TrainingTemplateId;
  letTheoPlan?: boolean;
  theoSuggestedSlots?: Partial<Record<TrainingSlotKey, boolean>>;
  theosMemo?: { reasons: string[]; opponentPrep?: MatchPrep };
  oneToOneUsedThisWeek?: boolean;
  lastOneToOnePlayerId?: PlayerId | null;
  oneToOneConsecutivePlayerId?: PlayerId | null;
  oneToOneConsecutiveCount?: number;
  playerPlans?: Record<PlayerId, PersonalPlayerPlan>;
}

export interface Club {
  id: ClubId;
  name: string;
  shortName: string;
  code: string; // code = 3 letters
  nickname: string;
  city: string;
  founded: number;
  stadium: { name: string; capacity: number };
  colors: { primary: string; secondary: string; text: string };
  kits: { home: Kit; away: Kit; gk: Kit };
  reputation: 2 | 3 | 4 | 5;
  style: TeamInstructions & { formation: Formation };
  managerName: string; // AI manager (fictional)
  rivals: ClubId[];
  balance: number;
  transferBudget: number;
  wageBudget: number; // wageBudget = per week
  expectation: { target: number; acceptable: number; label: string };
  boardConfidence: number; // 0–100
  fanMood: number; // 0–100
  formationFamiliarity: Record<Formation, number>; // 0–100
  familiarity?: Familiarity; // 0–100, per club (§13.18.11)
  tactics: Tactics;
  squad: PlayerId[];
  trainingPlan: TrainingPlan;
  staff?: ClubStaff;
  cohesion?: number; // 0–100, default 55 (§12.17.5)
  cohesionHistory?: { matchday: number; reason: string; delta: number }[];
  prep?: MatchPrep; // for next match only (§12.17.2)
  staffReplacedThisRound?: boolean;
  seasonStats: {
    gateIncome: number;
    tvIncome: number;
    sponsorIncome: number;
    prizeMoney: number;
    wagesPaid: number;
    transferIn: number;
    transferOut: number;
    operating: number;
  };
}

// --- 8.6 Fixtures, results, table ---
export interface Fixture {
  id: FixtureId;
  matchday: number;
  homeId: ClubId;
  awayId: ClubId;
  kickoff: 'Afternoon' | 'Evening' | 'Night';
  weather: 'Clear' | 'Overcast' | 'Rain';
  isDerby: boolean;
  result: MatchResultSummary | null;
}

export interface MatchResultSummary {
  homeGoals: number;
  awayGoals: number;
  scorers: {
    playerId: PlayerId;
    side: Side;
    minuteLabel: string;
    penalty: boolean;
    ownGoal: boolean;
  }[];
  attendance: number;
  motm: PlayerId;
  stats: { home: TeamMatchStats; away: TeamMatchStats };
}

export interface TableRow {
  clubId: ClubId;
  p: number;
  w: number;
  d: number;
  l: number;
  gf: number;
  ga: number;
  gd: number;
  pts: number;
  form: ('W' | 'D' | 'L')[];
}

// --- 8.7 Inbox and news ---
export type InboxKind =
  | 'Board'
  | 'Assistant'
  | 'Medical'
  | 'Transfer'
  | 'Player'
  | 'League'
  | 'Press'
  | 'Fans';

export interface InboxItem {
  id: string;
  matchday: number;
  kind: InboxKind;
  title: string;
  body: string;
  read: boolean;
  requiresAction: boolean;
  action?: {
    type: 'conversation' | 'transferOffer' | 'contract' | 'board';
    refId: string;
  };
}

export interface NewsItem {
  id: string;
  matchday: number;
  headline: string;
  body: string;
  image?: string;
  clubIds: ClubId[];
  playerIds: PlayerId[];
}

// --- 8.8 Transfers ---
export interface TransferOffer {
  id: string;
  playerId: PlayerId;
  fromClubId: ClubId | null;
  toClubId: ClubId;
  fee: number;
  status:
    | 'Pending'
    | 'Accepted'
    | 'Rejected'
    | 'Countered'
    | 'Withdrawn'
    | 'Completed'
    | 'PlayerRefused';
  counterFee?: number;
  createdRound: number;
  bidsMade: number;
  contractOffer?: {
    wagePerWeek: number;
    years: 1 | 2 | 3 | 4;
    role: SquadRole;
  };
}

export interface TransferWindowState {
  kind: 'Preseason' | 'Midseason';
  round: 1 | 2 | 3;
  offers: TransferOffer[];
  scoutingQueue: PlayerId[];
  scoutingDoneThisRound: number;
  boardWageRequestUsed: boolean;
}

// --- 8.9 GameState (the save) ---
export type Phase =
  | 'BoardMeeting'
  | 'Preseason'
  | 'TransferWindow'
  | 'PreMatch'
  | 'Match'
  | 'PostMatch'
  | 'WeekSummary'
  | 'SeasonEnd'
  | 'Sacked';

export interface SeasonAwards {
  playerOfTheSeason: PlayerId;
  goldenBoot: PlayerId;
  playmaker: PlayerId;
  goldenGlove: PlayerId;
  youngPlayer: PlayerId;
  managerOfTheSeason: ClubId;
  teamOfTheSeason: PlayerId[];
}

export interface GameState {
  version: number; // SAVE_VERSION
  seed: number; // save seed
  createdAt: string; // ISO string from UI layer
  managerName: string;
  userClubId: ClubId;
  matchday: number; // 0 = preseason, 1..18
  phase: Phase;
  clubs: Record<ClubId, Club>;
  players: Record<PlayerId, Player>;
  freeAgents: PlayerId[];
  fixtures: Fixture[];
  table: TableRow[]; // always sorted
  window: TransferWindowState | null;
  inbox: InboxItem[];
  news: NewsItem[];
  pressHistory: string[]; // question ids already asked
  /** The press day answered at the 3D top table ('<matchday>:<beat>'), so the room can't be farmed. */
  roomPressDone?: string;
  /** The matchday he took the team bus to an away ground. */
  travelledMd?: number;
  conversationsHistory: string[];
  activeConversation?: ActiveConversation | null; // pending player conversation (§12.9)
  tutorial: { step: number; done: boolean };
  pendingMatch: { fixtureId: FixtureId } | null;
  pendingPress?: PendingPressConference | null;
  activePressCondition?: ActivePressCondition | null;
  focusBoost?: number; // team-wide z-unit boost from pre-match team talk (§12.8)
  awards: SeasonAwards | null;
  boardWarningSent?: boolean;
  /** The chairman has called him to the boardroom (core/game/boardSummons.ts), until he goes or the next match. */
  boardSummons?: BoardSummons | null;
  /** The board's ultimatum after a summons: points needed from the next few games, and how it is going. */
  boardUltimatum?: BoardUltimatum | null;
  boardPraiseSent?: boolean;
  shortlist?: PlayerId[];
  scoutedThisMatchday?: PlayerId[];
  score: number; // leaderboard score, computed at season end
  matchRedCardPlayerIds?: PlayerId[];
  /** Last saved 3D club/town/home location so loading a save resumes right where the player left off. */
  lastLocation?: { room: string; x: number; z: number; yaw: number };
  counters: { news: number; inbox: number; offer: number };
  // SPEC §12.19 & §12.20 Decisions state
  activeIncident?: DisciplineIncident | null;
  /** A League / FA case waiting on the manager (the chairman's summons), and the matchdays cases were opened. */
  activeFACase?: FACase | null;
  monthlyAwards?: MonthlyAward[];
  /** The user's monthly award(s) to present on the week summary (AwardCeremony), until he has seen it. */
  awardCeremony?: AwardCeremony | null;
  /** Season totals at the last monthly award (goals, assists, rating sum, rated apps, clean sheets). */
  awardSnapshot?: Record<string, [number, number, number, number, number]>;
  faCaseMatchdays?: number[];
  recentPunishments?: RecentPunishment[];
  pendingRushBack?: RushBackOffer | null;
  pendingWarmupScare?: WarmupScare | null;
  knocksSetting?: 'ask' | 'always_off' | 'play_on_if_late';
  weekDecisionsLog?: string[];
  /** The day of the match week in the club (Continue steps Mon -> Wed -> Fri -> matchday; Kick Off only on matchday). */
  clubDay?: 'monday_morning' | 'wednesday_afternoon' | 'friday_evening' | 'matchday';
  /** The matchday whose pre-match team talk has been given in the dressing room (then Continue walks out). */
  teamTalkMd?: number;
}

// --- 8.10 Press Conference Types (SPEC §12.6, §16.2) ---
export type PressContext =
  | 'PRE_DERBY'
  | 'POST_WIN'
  | 'POST_BIG_WIN'
  | 'POST_DRAW'
  | 'POST_LOSS'
  | 'POST_BIG_LOSS'
  | 'POST_UPSET_WIN'
  | 'STREAK_WIN'
  | 'STREAK_LOSS'
  | 'PLAYER_PRAISE'
  | 'PLAYER_CRITICISM'
  | 'TRANSFER_RUMOUR'
  | 'OPENING_DAY';

export interface BoardSummons {
  kind: 'halfway' | 'ultimatum';
  matchday: number;
}

export interface BoardUltimatum {
  startMatchday: number;
  games: number;
  pointsNeeded: number;
  played: number;
  points: number;
  /** Board confidence gained if he makes it. */
  reward: number;
  failed?: boolean;
}

export interface Journalist {
  id: string;
  name: string;
  outlet: string;
  portrait: string;
  initials: string;
}

export interface PressAnswerEffects {
  fans?: number;
  board?: number;
  squadMorale?: number;
  playerMorale?: number;
  targetPlayerId?: PlayerId;
  conditionalRisk?: string;
  nextMatchCondition?: {
    type: 'win' | 'lose' | 'draw';
    fansDelta: number;
    boardDelta: number;
  };
}

export interface PressAnswer {
  id: string;
  tone: string;
  text: string;
  voText: string;
  effects: PressAnswerEffects;
}

export interface PressQuestion {
  id: string;
  context: PressContext[];
  text: string;
  voText: string;
  answers: PressAnswer[];
}

export interface PendingPressConference {
  id: string;
  context: PressContext;
  journalist: Journalist;
  question: PressQuestion;
  resolvedAnswerId?: string;
  targetPlayerName?: string;
  targetPlayerId?: PlayerId;
}

export interface ActivePressCondition {
  type: 'win' | 'lose' | 'draw';
  fansDelta: number;
  boardDelta: number;
}

// --- 13. Match Engine Types ---
export type ShotContext =
  | 'PENALTY'
  | 'ONE_ON_ONE'
  | 'SIX_YARD'
  | 'BOX_CENTRAL'
  | 'BOX_WIDE'
  | 'HEADER'
  | 'REBOUND'
  | 'OUTSIDE_CENTRAL'
  | 'OUTSIDE_WIDE'
  | 'DIRECT_FK';

export interface TeamSheet {
  clubId: ClubId;
  side: Side;
  tactics: Tactics;
  familiarity: number; // 0–100 for tactics.formation
  areaFamiliarity?: Familiarity; // 0–100, per club (§13.18.11)
  players: Record<
    PlayerId,
    {
      attributes: Attributes;
      positions: Player['positions'];
      condition: number;
      fatigue: number;
      morale: number;
      personality: Personality;
      name: string;
      shirt: number;
      foot?: Foot;
      traits?: TraitId[];
      isRushedBack?: boolean;
      rushPhysioFactor?: number;
      hasWarmupScare?: boolean;
      breakdownInjury?: { kind: string; matchdaysOut: number } | null;
    }
  >;
  trainingBonus: { attack: number; defence: number; setPieces: number }; // z-units, §12.3
  focusBoost: number; // from team talk, §12.8
  cohesion?: number; // §12.17.5
  prep?: MatchPrep; // §12.17.2
  physioStars?: number;
}

export interface MatchInput {
  fixtureId: FixtureId;
  home: TeamSheet;
  away: TeamSheet;
  isDerby: boolean;
  weather: Fixture['weather'];
  userSide: Side | null;
  aiControls: Side[]; // sides run by aiManager
  knocksSetting?: 'ask' | 'always_off' | 'play_on_if_late';
}

export type MatchEventType =
  | 'KICKOFF'
  | 'PASS'
  | 'PASS_FAIL'
  | 'INTERCEPTION'
  | 'LONG_BALL'
  | 'AERIAL_DUEL'
  | 'SWITCH'
  | 'DRIBBLE'
  | 'DRIBBLE_FAIL'
  | 'TACKLE'
  | 'FOUL'
  | 'FREE_KICK'
  | 'CROSS'
  | 'CLAIM'
  | 'CLEARANCE'
  | 'THROUGH_BALL'
  | 'OFFSIDE'
  | 'SHOT'
  | 'BLOCK'
  | 'SAVE'
  | 'MISS'
  | 'POST'
  | 'GOAL'
  | 'CORNER'
  | 'THROW_IN'
  | 'GOAL_KICK'
  | 'YELLOW'
  | 'RED'
  | 'INJURY'
  | 'KNOCK'
  | 'SUB'
  | 'TACTIC_CHANGE'
  | 'MATCH_PLAN_TRIGGERED'
  | 'SHOUT'
  | 'PENALTY_AWARDED'
  | 'ADDED_TIME'
  | 'HALF_TIME'
  | 'FULL_TIME';

export interface MatchEvent {
  seq: number;
  t: number; // match clock seconds since kickoff
  minuteLabel: string; // '23', '45+2', '90+4'
  half: 1 | 2;
  type: MatchEventType;
  side: Side;
  playerId?: PlayerId;
  targetId?: PlayerId;
  opponentId?: PlayerId;
  from?: { x: number; y: number };
  to?: { x: number; y: number };
  duration: number; // sim seconds this event spans
  height?: 'ground' | 'lofted' | 'high';
  shot?: {
    context: ShotContext;
    xg: number;
    onTarget: boolean;
    bodyPart: 'Foot' | 'Head';
    target?: { y: number; z: number };
  };
  importance: 0 | 1 | 2 | 3; // 0 routine, 1 notable, 2 chance/card, 3 goal/red/penalty
  commentaryKey?: string;
  scoreAfter: { home: number; away: number };
  /** Extra detail for SHOUT and MATCH_PLAN_TRIGGERED events (§13.21, §13.22). */
  data?: Record<string, string | number | boolean>;
  knock?: { pct: number; decision?: 'take_off' | 'play_on' | 'carry_to_ht' };
}

export interface TeamMatchStats {
  goals: number;
  shots: number;
  shotsOnTarget: number;
  xg: number;
  possessionSec: number;
  passes: number;
  passesCompleted: number;
  corners: number;
  fouls: number;
  offsides: number;
  yellow: number;
  red: number;
  tackles: number;
  interceptions: number;
  saves: number;
  bigChances: number;
  countersStarted?: number;
  countersConceded?: number;
  countersConcededAfterCorner?: number;
  ballWinsMidAtt?: number;
  ballWinsOppDefThird?: number;
}

export interface PlayerMatchLine {
  playerId: PlayerId;
  side: Side;
  minutes: number;
  rating: number;
  goals: number;
  assists: number;
  shots: number;
  shotsOnTarget: number;
  keyPasses: number;
  passes: number;
  passesCompleted: number;
  dribbles: number;
  tackles: number;
  interceptions: number;
  saves: number;
  yellow: number;
  red: number;
  injured: boolean;
  conditionEnd: number;
  aerialDuelsWon?: number;
  throughBallsConceded?: number;
}

export interface MatchResult {
  fixtureId: FixtureId;
  homeGoals: number;
  awayGoals: number;
  events: MatchEvent[];
  stats: { home: TeamMatchStats; away: TeamMatchStats };
  players: PlayerMatchLine[];
  motm: PlayerId;
  injuries: { playerId: PlayerId; injury: Injury }[];
}

export type MatchCommand =
  | {
      kind: 'instructions';
      side: Side;
      instructions: TeamInstructions;
      playerInstructions?: PlayerInstruction[][];
      attInstructions?: PlayerInstruction[][];
      defInstructions?: DefInstruction[][];
      issuedAtT: number;
    }
  | {
      kind: 'formation';
      side: Side;
      formation: Formation;
      lineup: (PlayerId | null)[];
      roles?: RoleId[];
      attRoles?: RoleId[];
      defRoles?: DefRoleId[];
      playerInstructions?: PlayerInstruction[][];
      attInstructions?: PlayerInstruction[][];
      defInstructions?: DefInstruction[][];
      duties?: Duty[];
      issuedAtT: number;
    }
  | {
      kind: 'opposition';
      side: Side;
      orders: OppOrder[];
      issuedAtT: number;
    }
  | {
      kind: 'sub';
      side: Side;
      outId: PlayerId;
      inId: PlayerId;
      slot: number;
      issuedAtT: number;
    }
  | {
      kind: 'plan';
      side: Side;
      plan: 0 | 1 | 2;
      issuedAtT: number;
    }
  | {
      kind: 'shout';
      side: Side;
      shout: ShoutId;
      issuedAtT: number;
      /** Who delivers it: the coach himself at the line (quicker, stronger, tires with use) or the assistant. */
      by?: 'coach' | 'assistant';
    }
  | {
      /** The home crowd's mood as a focus nudge for the home side (core/match/crowdMood.ts crowdFocus). */
      kind: 'crowd';
      side: Side;
      focus: number;
      issuedAtT: number;
    }
  | {
      kind: 'knock';
      side: Side;
      playerId: PlayerId;
      decision: 'take_off' | 'play_on' | 'carry_to_ht';
      issuedAtT: number;
    };

// --- 8.11 Player Conversation Types (SPEC §12.9, §16.4, §12.18.7) ---
export type ConversationType = 'playing_time' | 'contract' | 'unhappy' | 'praise' | 'training_well';

export interface PlayerPromise {
  kind: 'Starter';
  matchesRemaining: number;
  startsCount: number;
  targetStarts: number;
}

export interface ConversationReplyOption {
  id: string;
  text: string;
  voText: string;
  nameSlot?: 'start' | 'end';
  tone: string;
  playerReaction: string;
  moraleDelta: number;
  transferList?: boolean;
  contractRenewal?: boolean;
  promise?: {
    kind: 'Starter';
    matches: number;
    targetStarts: number;
  };
}

export interface ConversationOpening {
  id: string;
  text: string;
  voText: string;
  replies: ConversationReplyOption[];
}

export interface ActiveConversation {
  id: string;
  type: ConversationType;
  playerId: PlayerId;
  opening: ConversationOpening;
}

// --- 8.12 Discipline & Injury Decision Types (SPEC §12.19, §12.20) ---
export type DisciplineIncidentType = 'late_training' | 'sent_off' | 'press_mouth' | 'bust_up';

export interface DisciplineIncident {
  id: string;
  matchday: number;
  type: DisciplineIncidentType;
  playerIds: PlayerId[];
  title: string;
  description: string;
  resolved: boolean;
  chosenPunishment?: string;
  headline?: string;
}

/** A monthly award (core/game/monthlyAwards.ts). */
export interface AwardCeremony {
  matchday: number;
  month: number;
  /** His Manager of the Month block: played, won, drawn, lost, points, goal difference. */
  manager?: { gp: number; w: number; d: number; l: number; pts: number; gd: number };
  /** His player's Player of the Month block. */
  player?: { id: PlayerId; apps: number; avg: number; goals: number; assists: number; cleanSheets: number };
}

export interface MonthlyAward {
  matchday: number;
  month: number;
  potm: PlayerId;
  potmClub: ClubId;
  motm: ClubId;
}

/** A League / FA case against one of the user's players (core/people/faCases.ts). */
export type FACaseType = 'doping' | 'betting';
export type FACaseChoice = 'accept' | 'appeal' | 'terminate' | 'back';
export interface FACase {
  id: string;
  matchday: number;
  type: FACaseType;
  playerId: PlayerId;
  title: string;
  description: string;
  /** The ban the League proposes (matches). */
  ban: number;
  resolved: boolean;
  /** What was decided and what came of it (set when resolved). */
  outcome?: string;
}

export interface RecentPunishment {
  playerId: PlayerId;
  incidentType: DisciplineIncidentType;
  punishmentLevel: number; // 1: let_go, 2: warn, 3: fine or drop
  matchday: number;
}

export interface RushBackOffer {
  playerId: PlayerId;
  matchday: number;
  originalMatchdaysOut: number;
  injuryKind: string;
  resolved?: boolean;
  decision?: 'wait' | 'risk';
}

export interface WarmupScare {
  playerId: PlayerId;
  matchday: number;
  resolved?: boolean;
  decision?: 'start' | 'leave_out';
}
