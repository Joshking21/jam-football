// Implements SPEC §11.16–11.18 & §14 Complete 3D Match Day Screen
import { OrderCourier, ORDER_DELAY, describeChange, type Order } from './Match/OrderCourier';
import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { useStore } from '../../state/store';
import {
  MatchEvent,
  MatchResult,
  MatchCommand,
  MatchInput,
  Side,
  PlayerId,
  Player,
} from '../../core/types';
import {
  advance,
  buildTeamSheet,
  matchAttendance,
  simulateAiFixture,
} from '../../core/game/advance';
import { deriveSeed } from '../../core/rng';
import { MatchScene } from '../../render3d/MatchScene';
import { resolveQuality } from '../../render3d/quality';
import { CameraMode, QualityPreset, TimeSlot } from '../../render3d/types';
import { MatchPlayback, PlaybackMode, PlaybackState } from './Match/playback';
import { ScoreboardBug } from './Match/ScoreboardBug';
import { MatchControls } from './Match/MatchControls';
import { CommentaryStrip } from './Match/CommentaryStrip';
import { resolveCommentary } from '../../core/match/commentary';
import { LiveStatsDrawer } from './Match/LiveStatsDrawer';
import { AssistantDrawer, AssistantAdviceItem, OutOfTownScore } from './Match/AssistantDrawer';
import { QuickSubsModal } from './Match/QuickSubsModal';
import { GoalBanner, ReplayOverlay } from './Match/GoalBanner';
import { RadarOverlay } from './Match/RadarOverlay';
import { HalfTimeModal } from './Match/HalfTimeModal';
import { MatchTacticsPanel } from './Match/MatchTacticsPanel';
import { FullTimeModal } from './Match/FullTimeModal';
import { ShoutWheel, ShoutChip, PlanAskCard, ActiveShout, SHOUTS } from './Match/ShoutWheel';
import { KnockChoiceCard } from './Match/KnockChoiceCard';
import type { Mentality, ShoutId } from '../../core/types';
import {
  MOOD_START,
  crowdFocus,
  moodAfterCoachShout,
  moodAfterEvent,
  moodAfterTactics,
  moodDrift,
  moodWord,
} from '../../core/match/crowdMood';
import { TalkTone, getHalfTimeTalkContext } from '../../core/player/talks';
import { createMatch, simulateInstant } from '../../core/match/engine';
import { createDefaultSetPieceTactics } from '../../core/match/setPieces';
import { adviseInMatch, AdviceAction } from '../../core/people/assistant';
import { createRng } from '../../core/rng';
import { audioEngine, matchAudio, voiceQueue } from '../../audio';
import assistantLines from '../../content/assistant.json';
import { wonLeague } from '../../club3d/trophyCabinet';
import { clubColors } from '../../club3d/roomModel';
import type { ClientToWorkerMessage, WorkerToClientMessage } from '../../workers/match.worker';

export const MatchScreen: React.FC = () => {
  const gameState = useStore((state) => state.gameState);
  const advanceGame = useStore((state) => state.advanceGame);
  const performTeamTalk = useStore((state) => state.performTeamTalk);
  const updateUserTactics = useStore((state) => state.updateUserTactics);
  const showToast = useStore((state) => state.showToast);
  const settings = useStore((state) => state.settings);

  // Scene & Playback Refs
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<MatchScene | null>(null);
  const playbackRef = useRef<MatchPlayback | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(performance.now());
  const isAltHeldRef = useRef<boolean>(false);

  // UI Reactive States
  const [hudVisible, setHudVisible] = useState(true);
  // The touchline clipboard (MatchTacticsPanel): T toggles. While it is open the coach holds his clipboard and
  // looks down at it (the Touchline camera shows him over his shoulder).
  const [tacticsOpen, setTacticsOpen] = useState(false);
  const [cameraMode, setCameraMode] = useState<CameraMode>('broadcast');
  useEffect(() => {
    sceneRef.current?.setCoachClipboard(tacticsOpen);
  }, [tacticsOpen]);
  // Tactical changes still on their way to the players (OrderCourier).
  const [orders, setOrders] = useState<Order[]>([]);
  const orderSeq = useRef(0);
  const sendOrder = (text: string) => {
    const at = playbackRef.current?.pt ?? 0;
    // A newer order replaces one still on its way.
    setOrders((list) => [...list.filter((o) => at - o.at >= ORDER_DELAY), { id: ++orderSeq.current, text, at }]);
  };
  if (import.meta.env.DEV) (window as unknown as { __sendOrder?: typeof sendOrder }).__sendOrder = sendOrder;
  const dropOrder = useCallback((id: number) => setOrders((list) => list.filter((o) => o.id !== id)), []);
  const [playbackState, setPlaybackState] = useState<PlaybackState>({
    pt: 0,
    half: 1,
    paused: false,
    mode: 'key',
    fullSpeed: 4,
    speedMultiplier: 1.0,
    isTimeLapse: false,
    timeLapseProgress: 0,
    isInsideHighlight: true,
    isReplay: false,
    currentEvent: null,
    score: { home: 0, away: 0 },
    lastGoalEvent: null,
  });

  // Touchline shouts (§13.21) and match-plan prompts (§13.22)
  const [shoutOpen, setShoutOpen] = useState(false);
  // Who delivers a shout (the coach at the line, or Theo), and when the coach last went to the line himself.
  const [shoutBy, setShoutBy] = useState<'coach' | 'assistant'>('coach');
  const [coachShoutPt, setCoachShoutPt] = useState(-99999);
  // The home crowd's mood (core/match/crowdMood.ts): heard, shown in a chip, and sent to the engine as focus.
  const moodRef = useRef({ mood: MOOD_START, t: 0, sentFocus: 0 });
  const [moodShown, setMoodShown] = useState(MOOD_START);
  const setCrowdMood = (mood: number, t: number) => {
    const m = moodRef.current;
    m.mood = mood;
    m.t = t;
    audioEngine.setCrowdMood(mood);
    setMoodShown((prev) => (Math.abs(prev - mood) > 0.015 ? mood : prev));
    const focus = crowdFocus(mood);
    if (Math.abs(focus - m.sentFocus) >= 0.005 && workerRef.current) {
      m.sentFocus = focus;
      const command: MatchCommand = { kind: 'crowd', side: 'home', focus, issuedAtT: t };
      workerRef.current.postMessage({ type: 'command', command } satisfies ClientToWorkerMessage);
    }
  };
  /** The home crowd's verdict on a change of approach (only the home coach's changes are theirs to judge). */
  const judgeTactics = (from: Mentality, to: Mentality) => {
    if (userSide !== 'home' || from === to) return;
    const pt = playbackRef.current?.pt ?? 0;
    const sc = playbackRef.current?.score ?? { home: 0, away: 0 };
    const m = moodRef.current;
    const r = moodAfterTactics(moodDrift(m.mood, Math.max(0, pt - m.t)), from, to, sc.home - sc.away, Math.floor(pt / 60));
    setCrowdMood(r.mood, pt);
    if (r.reaction === 'cheer') {
      void audioEngine.playCrowd('chant');
      sceneRef.current?.crowdVerdict('cheer');
    } else if (r.reaction === 'jeer') {
      void audioEngine.playCrowd('boo_foul', { volume: 0.85 });
      sceneRef.current?.crowdVerdict('jeer');
      showToast('The home end whistles: they want you to go for it', 'info');
    }
  };
  const [activeShout, setActiveShout] = useState<ActiveShout | null>(null);
  const [shoutLastEnd, setShoutLastEnd] = useState<Partial<Record<ShoutId, number>>>({});
  const [concentrateHalf, setConcentrateHalf] = useState<number | null>(null);
  const [planAsk, setPlanAsk] = useState<{
    text: string;
    then: string;
    prevPlan: 0 | 1 | 2;
    deadline: number;
  } | null>(null);
  const [planAskLeft, setPlanAskLeft] = useState(0);
  const planAskRef = useRef<typeof planAsk>(null);

  // In-Match Knock state (§12.19.1)
  const handledKnockTRef = useRef<number | null>(null);
  const [handledKnockT, setHandledKnockT] = useState<number | null>(null);

  // Overlays & Drawers
  const [statsOpen, setStatsOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [subsOpen, setSubsOpen] = useState(false);
  const [isHalfTime, setIsHalfTime] = useState(false);
  const [isFullTime, setIsFullTime] = useState(false);
  const [matchResult, setMatchResult] = useState<MatchResult | null>(null);

  // Goal banner
  const [currentGoalBanner, setCurrentGoalBanner] = useState<{
    scorerName: string;
    minuteLabel: string;
    side: Side;
  } | null>(null);

  // Out of town scores & Assistant advices
  const [outOfTownScores, setOutOfTownScores] = useState<OutOfTownScore[]>([]);
  const [adviceList, setAdviceList] = useState<AssistantAdviceItem[]>([]);

  // Theo's voice: "Gaffer!" when a new piece of advice pops up (not more than every 40 s), and a word to open
  // the half-time and full-time talks (SPEC §17.4). Captions only if a file is missing.
  const adviceCountRef = useRef(0);
  const lastStingerRef = useRef(-1e9);
  useEffect(() => {
    const grew = adviceList.length > adviceCountRef.current;
    adviceCountRef.current = adviceList.length;
    if (!grew || performance.now() - lastStingerRef.current < 40000) return;
    lastStingerRef.current = performance.now();
    voiceQueue.speakAssistantStinger(1 + Math.floor(Math.random() * 6));
  }, [adviceList.length]);
  const theoOpener = (list: { id: string; text: string }[] | undefined) => {
    const l = list?.[Math.floor(Math.random() * list.length)];
    if (l) voiceQueue.speakLine({ group: 'assistant', lineId: l.id, text: l.text, speaker: 'Theo Vance', importance: 3 });
  };
  useEffect(() => {
    if (isHalfTime) theoOpener(assistantLines.halfTimeOpeners);
  }, [isHalfTime]);
  useEffect(() => {
    if (isFullTime) theoOpener(assistantLines.postMatchOpeners);
  }, [isFullTime]);

  // Set-piece & tactical assistant tracking refs (§13.20.9, §15.4)
  const oppCornerHeadersRef = useRef<number[]>([]);
  const hasAdvisedDropForwardRef = useRef<boolean>(false);
  const ourCornerCountRef = useRef<number>(0);
  const hasAdvisedRotateRef = useRef<boolean>(false);
  const lastAdviceEvalMinRef = useRef<number>(0);
  const firedAdviceHistoryRef = useRef<Record<string, number>>({});
  const totalAdviceFiredRef = useRef<number>(0);

  // Substitution tracking
  const [subsUsed, setSubsUsed] = useState(0);
  const [windowsUsed, setWindowsUsed] = useState(0);

  if (!gameState || !gameState.pendingMatch) return null;

  const pending = gameState.pendingMatch;
  const fixture = gameState.fixtures.find((f) => f.id === pending.fixtureId);
  // One crowd figure for the match cards and the ledger (advance.ts matchAttendance).
  const matchAtt = fixture
    ? (fixture.result?.attendance ?? matchAttendance(gameState, fixture).attendance)
    : undefined;
  if (!fixture) return null;

  const homeClub = gameState.clubs[fixture.homeId];
  const awayClub = gameState.clubs[fixture.awayId];
  const userClub = gameState.clubs[gameState.userClubId];
  if (!homeClub || !awayClub || !userClub) return null;

  const userSide: Side = fixture.homeId === gameState.userClubId ? 'home' : 'away';

  const captureState =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('state') : null;

  // The broadcast intro is on (Space, Esc or a click skips it).
  const [introOn, setIntroOnState] = useState(false);
  const introOnRef = useRef(false);
  const setIntroOn = (on: boolean) => {
    introOnRef.current = on;
    setIntroOnState(on);
  };
  useEffect(() => {
    if (!introOn) return;
    const skip = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== ' ' && e.key !== 'Escape' && e.key !== 'Enter')
        return;
      e.preventDefault();
      e.stopImmediatePropagation();
      sceneRef.current?.skipIntro();
    };
    window.addEventListener('keydown', skip, true);
    window.addEventListener('pointerdown', skip, true);
    return () => {
      window.removeEventListener('keydown', skip, true);
      window.removeEventListener('pointerdown', skip, true);
    };
  }, [introOn]);

  // 1. Initialize Worker & Scene & Playback
  useEffect(() => {
    if (!containerRef.current) return;

    // A. Create Playback controller
    const playback = new MatchPlayback({
      onGoal: (ev) => {
        const scorer = ev.playerId ? gameState.players[ev.playerId] : null;
        const scorerName = scorer
          ? (scorer.knownAs ?? `${scorer.firstName} ${scorer.lastName}`)
          : 'Unknown Scorer';
        setCurrentGoalBanner({
          scorerName,
          minuteLabel: ev.minuteLabel,
          side: ev.side,
        });
      },
      onHalfTime: () => {
        setIsHalfTime(true);
      },
      onFullTime: () => {
        setIsFullTime(true);
      },
      onEventStarted: (ev) => {
        // Trigger spatial match audio and crowd reactions (§17.3)
        const cameraX = sceneRef.current?.cameras?.camera?.position?.x ?? 52.5;
        matchAudio.onEvent(ev, userSide, cameraX);
        {
          const m = moodRef.current;
          setCrowdMood(moodAfterEvent(moodDrift(m.mood, Math.max(0, ev.t - m.t)), ev), ev.t);
        }

        // Trigger commentary voice queue and caption synchronization (§17.4)
        voiceQueue.updateSimTime(ev.t);
        voiceQueue.speakCommentary(ev, gameState.players, {
          weather: fixture.weather,
          isDerby: false,
          homeScore: playbackRef.current?.score.home ?? 0,
          awayScore: playbackRef.current?.score.away ?? 0,
        });

        if (ev.type === 'MATCH_PLAN_TRIGGERED' && ev.side === userSide && ev.data) {
          const whenText: Record<string, string> = {
            Losing: 'Losing',
            Drawing: 'Level',
            Winning1: 'Winning by one',
            Winning2Plus: 'Two or more up',
            DownTo10: 'Down to ten',
            OppDownTo10: "They're down to ten",
          };
          const then = String(ev.data.then);
          const planIdx = then === 'PlanA' ? 0 : then === 'PlanB' ? 1 : then === 'PlanC' ? 2 : -1;
          const planName =
            planIdx >= 0
              ? (userClub.tactics.plans?.[planIdx as 0 | 1 | 2]?.name ?? `Plan ${'ABC'[planIdx]}`)
              : null;
          const shoutWords = SHOUTS.find((x) => x.id === then)?.words;
          const action = planName ? `Switch to ${planName}?` : `Shout "${shoutWords}"?`;
          const text = `${whenText[String(ev.data.when)] ?? 'As planned'} after ${ev.data.after}'. ${action}`;
          if (ev.data.askMeFirst) {
            playbackRef.current?.pause();
            const ask = {
              text,
              then,
              prevPlan: (userClub.tactics.activePlan ?? 0) as 0 | 1 | 2,
              deadline: performance.now() + 6000,
            };
            planAskRef.current = ask;
            setPlanAsk(ask);
          } else {
            showToast(
              planName ? `${planName} on, as planned` : `"${shoutWords}", as planned`,
              'info',
            );
          }
        }
        if (ev.type === 'SHOUT' && ev.side === userSide && ev.data?.shout) {
          const id = String(ev.data.shout) as ShoutId;
          setActiveShout((prev) =>
            prev && prev.id === id && Math.abs(prev.startPt - ev.t) < 15
              ? prev
              : { id, startPt: ev.t, endPt: ev.t + 600 },
          );
        }
        // Evaluate assistant in-match rules (§15.4)
        if (ev.type === 'YELLOW' && ev.side === userSide) {
          const p = ev.playerId ? gameState.players[ev.playerId] : null;
          if (p) {
            const pName = p.knownAs ?? `${p.firstName} ${p.lastName}`;
            setAdviceList((prev) => [
              {
                id: `card-${ev.seq}`,
                text: `${pName} is on a booking. Keep him on his feet.`,
                reason: 'Prevent reckless tackles and avoid a second yellow.',
              },
              ...prev.slice(0, 4),
            ]);
          }
        }

        // Assistant in-match set-piece advice (§13.20.9)
        if (ev.type === 'CORNER') {
          const evMinute = Math.floor(ev.t / 60);
          if (ev.side !== userSide) {
            oppCornerHeadersRef.current.push(evMinute);
            const recent = oppCornerHeadersRef.current.filter((m) => m >= evMinute - 20);
            if (recent.length >= 3 && !hasAdvisedDropForwardRef.current) {
              hasAdvisedDropForwardRef.current = true;
              setAdviceList((prev) => [
                {
                  id: `sp-drop-forward-${ev.seq}`,
                  text: "Drop a forward back, they're winning everything at corners",
                  reason: 'Opponent has won 3+ corner aerial duels in our box.',
                  onApply: () => {
                    const sp = userClub.tactics.setPieces ?? createDefaultSetPieceTactics();
                    updateUserTactics({
                      setPieces: {
                        ...sp,
                        defending: { ...sp.defending, forwardsUp: 0 },
                      },
                    });
                  },
                },
                ...prev.slice(0, 4),
              ]);
            }
          } else {
            ourCornerCountRef.current++;
            if (ourCornerCountRef.current >= 3 && !hasAdvisedRotateRef.current) {
              hasAdvisedRotateRef.current = true;
              setAdviceList((prev) => [
                {
                  id: `sp-rotate-${ev.seq}`,
                  text: "They've read our routine. Rotate?",
                  reason: 'Predictability penalty builds up after 3+ uses of the same routine.',
                  onApply: () => {
                    const sp = userClub.tactics.setPieces ?? createDefaultSetPieceTactics();
                    updateUserTactics({
                      setPieces: {
                        ...sp,
                        leftCorners: { ...sp.leftCorners, rotate: true },
                        rightCorners: { ...sp.rightCorners, rotate: true },
                      },
                    });
                  },
                },
                ...prev.slice(0, 4),
              ]);
            }
          }
        }
      },
    });
    playbackRef.current = playback;
    audioEngine.startMatchAudio();

    // B. Build Match3DContext
    const homeSheet = buildTeamSheet(homeClub, gameState.players, 'home');
    const awaySheet = buildTeamSheet(awayClub, gameState.players, 'away');

    const homePlayers = homeClub.tactics.lineup
      .map((id) => (id ? gameState.players[id] : null))
      .filter((p): p is Player => Boolean(p));
    const awayPlayers = awayClub.tactics.lineup
      .map((id) => (id ? gameState.players[id] : null))
      .filter((p): p is Player => Boolean(p));
    const benchOf = (c: typeof homeClub) =>
      c.tactics.bench.map((id) => (id ? gameState.players[id] : null)).filter((p): p is Player => Boolean(p));

    const captureState =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('state')
        : null;

    const quality: QualityPreset = resolveQuality(settings.quality);
    const timeSlot: TimeSlot =
      captureState === 'afternoon'
        ? 'afternoon'
        : ((fixture.kickoff?.toLowerCase() ?? 'evening') as TimeSlot);
    const weather = captureState === 'rain' ? 'rain' : fixture.weather === 'Rain' ? 'rain' : 'dry';

    // C. Initialize 3D Scene
    const scene = new MatchScene({
      container: containerRef.current,
      homeClub,
      awayClub,
      homePlayers,
      awayPlayers,
      weather,
      timeSlot,
      quality,
      userSide,
      homeBench: benchOf(homeClub),
      awayBench: benchOf(awayClub),
    });
    sceneRef.current = scene;
    scene.cameras.setUserSide(userSide);
    // The broadcast intro before kick-off (MatchScene.startIntro), the clock held until it ends. Not for capture
    // states that jump into the match (half-time, full time, events); ?intro=0 turns it off.
    {
      const q = new URLSearchParams(window.location.search);
      const cs = q.get('state');
      if (q.get('intro') !== '0' && (!cs || /^md\d+$/.test(cs))) {
        scene.startIntro();
        setIntroOn(true);
      }
    }
    if ((import.meta as { env?: { DEV?: boolean } }).env?.DEV) {
      (window as unknown as { __matchScene?: MatchScene }).__matchScene = scene;
      (window as unknown as { __matchPlayback?: MatchPlayback }).__matchPlayback = playback;
    }

    const input: MatchInput = {
      fixtureId: fixture.id,
      home: homeSheet,
      away: awaySheet,
      isDerby: homeClub.rivals.includes(awayClub.id),
      weather: fixture.weather,
      userSide,
      aiControls: userSide === 'home' ? ['away'] : ['home'],
    };

    const matchSeed = deriveSeed(gameState.seed, 'match-sim', fixture.id);

    // Apply capture states if specified in URL query (?state=...)
    // REVIEW-M4 S3: Execute real seeded engine simulation up-front so headless captures get
    // authentic match events, real goals, real replay windows, real HT/FT stats, and real positions.
    if (captureState) {
      const sim = createMatch(input, matchSeed);
      const allEvents = sim.runToEnd();
      const realResult = sim.result();
      setMatchResult(realResult);
      playback.addEvents(allEvents);

      const firstGoal = allEvents.find((e) => e.type === 'GOAL') ?? allEvents[0];

      if (captureState.startsWith('ev:')) {
        // Dev capture: ?state=ev:<TYPE>:<n> opens just before the n-th event of that type (officials' signals).
        const [, type, n] = captureState.split(':');
        const hit = allEvents.filter((e) => e.type === type)[Number(n) || 0];
        const t = hit ? Math.max(0, hit.t - 2) : 0;
        playback.seek(t);
        setPlaybackState((prev) => ({ ...prev, pt: t, half: hit?.half ?? 1, score: playback.getScoreAt(t) }));
      } else if (captureState === 'kickoff') {
        playback.seek(0);
        setPlaybackState((prev) => ({ ...prev, pt: 0, half: 1, score: { home: 0, away: 0 } }));
      } else if (captureState === 'goal') {
        if (firstGoal) {
          const t = firstGoal.t;
          playback.seek(t);
          const scorer = firstGoal.playerId ? gameState.players[firstGoal.playerId] : null;
          const scorerName = scorer
            ? (scorer.knownAs ?? `${scorer.firstName} ${scorer.lastName}`)
            : 'Whitlock';
          setCurrentGoalBanner({
            scorerName,
            minuteLabel: firstGoal.minuteLabel,
            side: firstGoal.side,
          });
          const scoreAtGoal = playback.getScoreAt(t);
          setPlaybackState((prev) => ({
            ...prev,
            pt: t,
            score: scoreAtGoal,
            lastGoalEvent: firstGoal,
          }));
        }
      } else if (captureState === 'replay') {
        if (firstGoal) {
          const replayStart = Math.max(0, firstGoal.t - 3);
          playback.seek(replayStart);
          playback.isReplay = true;
          playback.replayEndT = firstGoal.t + 10;
          playback.replayResumePt = firstGoal.t;
          setPlaybackState((prev) => ({
            ...prev,
            pt: replayStart,
            isReplay: true,
          }));
        }
      } else if (captureState === 'halftime') {
        playback.seek(2700);
        const scoreHT = playback.getScoreAt(2700);
        setIsHalfTime(true);
        setPlaybackState((prev) => ({
          ...prev,
          pt: 2700,
          half: 1,
          score: scoreHT,
        }));
      } else if (captureState === 'fulltime') {
        playback.seek(5400);
        setIsFullTime(true);
        setPlaybackState((prev) => ({
          ...prev,
          pt: 5400,
          half: 2,
          score: { home: realResult.homeGoals, away: realResult.awayGoals },
        }));
      } else if (captureState === 'subs') {
        playback.seek(3600);
        setSubsOpen(true);
      } else if (captureState === 'drawers') {
        playback.seek(1800);
        setStatsOpen(true);
        setAssistantOpen(true);
      } else if (captureState === 'tactical') {
        playback.seek(1200);
        scene.setCameraMode('tactical');
        setCameraMode('tactical');
      } else if (captureState === 'freecam') {
        playback.seek(1200);
        scene.setCameraMode('player');
        setCameraMode('player');
      } else if (captureState === 'afternoon') {
        playback.seek(1500);
      } else if (captureState === 'rain') {
        playback.seek(1500);
      } else if (captureState === 'timelapse') {
        playback.seek(1620);
        playback.isTimeLapse = true;
        playback.timeLapseProgress = 0.55;
        setPlaybackState((prev) => ({
          ...prev,
          pt: 1620,
          isTimeLapse: true,
          timeLapseProgress: 0.55,
          speedMultiplier: 60,
        }));
      }
    }

    // D. Initialize Match Worker. Capture states already simulated the whole match above, so the
    // worker would only add every event a second time (doubled goals and stats).
    const worker = captureState
      ? null
      : new Worker(new URL('../../workers/match.worker.ts', import.meta.url), {
          type: 'module',
        });
    workerRef.current = worker;

    if (worker) {
      worker.onmessage = (e: MessageEvent<WorkerToClientMessage>) => {
        const msg = e.data;
        if (msg.type === 'events') {
          playback.addEvents(msg.events);
        } else if (msg.type === 'result') {
          setMatchResult(msg.result);
        } else if (msg.type === 'error') {
          console.error('Match worker error:', msg.message);
        }
      };

      worker.postMessage({
        type: 'start',
        input,
        seed: matchSeed,
        lookaheadSec: 300,
      } satisfies ClientToWorkerMessage);
    }

    // E. Initialize simulated out-of-town scores
    const otherFixtures = gameState.fixtures
      .filter((f) => f.matchday === fixture.matchday && f.id !== fixture.id)
      .slice(0, 4);

    // The other games are the same deterministic results Continue will save (advance.ts), replayed
    // minute by minute, so half-time and full-time scores always agree (polish review).
    const otherGoals = otherFixtures.map((f) => {
      if (f.result) return { f, goals: null as null | { min: number; side: 'home' | 'away' }[] };
      const res = simulateAiFixture(gameState, f);
      const goals = res.events
        .filter((e) => e.type === 'GOAL')
        .map((e) => ({ min: Math.floor(e.t / 60), side: e.side }));
      return { f, goals };
    });
    const scoresAt = (minute: number): OutOfTownScore[] =>
      otherGoals.map(({ f, goals }) => {
        const upTo = goals?.filter((g) => g.min < minute || minute >= 90) ?? [];
        return {
          fixtureId: f.id,
          homeClub: gameState.clubs[f.homeId]!,
          awayClub: gameState.clubs[f.awayId]!,
          homeScore: goals ? upTo.filter((g) => g.side === 'home').length : f.result!.homeGoals,
          awayScore: goals ? upTo.filter((g) => g.side === 'away').length : f.result!.awayGoals,
          minute,
        };
      });
    const startMinute =
      captureState === 'fulltime'
        ? 90
        : captureState === 'halftime'
          ? 45
          : Math.min(90, Math.max(1, Math.floor((playbackRef.current?.pt ?? 0) / 60)));
    let lastScoreMinute = startMinute;
    const initialScores = scoresAt(startMinute);
    setOutOfTownScores(initialScores);

    // F. Main Render & Playback Loop
    let lastT = performance.now();
    let requestedUntilT = 300;
    let lastUiSyncMs = 0;
    let lastUiKey = '';
    const frameLoop = (now: number) => {
      const realDelta = Math.max(0, Math.min(0.1, (now - lastT) / 1000));
      lastT = now;

      // Update Playback Clock
      const holding = scene.introPlaying;
      if (!holding && introOnRef.current) {
        introOnRef.current = false;
        setIntroOn(false);
      }
      const state = playback.update(holding ? 0 : realDelta);
      const uiKey = `${Math.floor(state.pt)}|${state.half}|${state.paused}|${state.mode}|${state.fullSpeed}|${state.isTimeLapse}|${state.isReplay}|${state.score.home}-${state.score.away}|${state.currentEvent?.seq ?? -1}`;
      if (uiKey !== lastUiKey || now - lastUiSyncMs >= 100) {
        lastUiKey = uiKey;
        lastUiSyncMs = now;
        setPlaybackState(state);
      }

      // In-match knock pause (§12.19.1)
      if (
        state.currentEvent?.type === 'KNOCK' &&
        state.currentEvent.side === userSide &&
        (gameState?.knocksSetting ?? 'ask') === 'ask' &&
        handledKnockTRef.current !== state.currentEvent.t &&
        !state.paused
      ) {
        playback.togglePause();
      }

      // Evaluate §15.4 in-match assistant rules every 5 match minutes
      const curMatchMin = Math.floor(state.pt / 60);
      if (
        curMatchMin >= 5 &&
        curMatchMin % 5 === 0 &&
        curMatchMin > lastAdviceEvalMinRef.current &&
        totalAdviceFiredRef.current < 6
      ) {
        lastAdviceEvalMinRef.current = curMatchMin;
        const evsSoFar = playback.getEvents().filter((e) => e.t <= state.pt);
        const ourYellows: Record<string, number> = {};
        const liveCondition: Record<string, number> = {};
        for (const id of userClub.tactics.lineup) {
          if (id && gameState.players[id]) {
            // Estimate live condition decay from elapsed minutes if engine snapshot isn't directly read
            liveCondition[id] = Math.max(
              35,
              Math.round(gameState.players[id]!.condition - curMatchMin * 0.35),
            );
          }
        }
        for (const ev of evsSoFar) {
          if (ev.type === 'YELLOW' && ev.side === userSide && ev.playerId) {
            ourYellows[ev.playerId] = (ourYellows[ev.playerId] ?? 0) + 1;
          }
        }
        const oppSheet = userSide === 'home' ? awaySheet : homeSheet;
        const newAdvices = adviseInMatch(
          {
            kind: 'inMatch',
            currentT: state.pt,
            minute: curMatchMin,
            ourSide: userSide,
            ourScore: userSide === 'home' ? state.score.home : state.score.away,
            oppScore: userSide === 'home' ? state.score.away : state.score.home,
            ourInstructions: userClub.tactics.instructions,
            ourLineup: userClub.tactics.lineup,
            ourBench: userClub.tactics.bench,
            ourRoles: userClub.tactics.roles ?? [],
            subsUsed,
            windowsUsed,
            liveCondition,
            ourYellows,
            events: evsSoFar,
            players: gameState.players,
            oppSheet,
            firedHistory: firedAdviceHistoryRef.current,
            totalFiredInMatch: totalAdviceFiredRef.current,
          },
          createRng(deriveSeed(gameState.seed, 'im-advice', `${fixture.id}-${curMatchMin}`)),
        );
        if (newAdvices.length > 0) {
          const adv = newAdvices[0]!;
          firedAdviceHistoryRef.current[adv.ruleId] = curMatchMin;
          totalAdviceFiredRef.current += 1;
          const applyFn = adv.apply
            ? () => {
                const act: AdviceAction = adv.apply!;
                if (act.type === 'setInstructions') {
                  sendOrder(
                    describeChange(userClub.tactics.instructions, { ...userClub.tactics.instructions, ...act.instructions }),
                  );
                  const command: MatchCommand = {
                    kind: 'instructions',
                    side: userSide,
                    instructions: { ...userClub.tactics.instructions, ...act.instructions },
                    issuedAtT: state.pt,
                  };
                  workerRef.current?.postMessage({
                    type: 'command',
                    command,
                  } satisfies ClientToWorkerMessage);
                  updateUserTactics({
                    instructions: { ...userClub.tactics.instructions, ...act.instructions },
                  });
                } else if (act.type === 'setPlayerRole') {
                  const nextRoles = [...(userClub.tactics.roles ?? [])];
                  nextRoles[act.slot] = act.role;
                  const command: MatchCommand = {
                    kind: 'formation',
                    side: userSide,
                    formation: userClub.tactics.formation,
                    lineup: userClub.tactics.lineup,
                    roles: nextRoles,
                    issuedAtT: state.pt,
                  };
                  workerRef.current?.postMessage({
                    type: 'command',
                    command,
                  } satisfies ClientToWorkerMessage);
                  updateUserTactics({ roles: nextRoles });
                } else if (act.type === 'substitute') {
                  const command: MatchCommand = {
                    kind: 'sub',
                    side: userSide,
                    outId: act.outId,
                    inId: act.inId,
                    slot: Math.max(0, userClub.tactics.lineup.indexOf(act.outId)),
                    issuedAtT: state.pt,
                  };
                  workerRef.current?.postMessage({
                    type: 'command',
                    command,
                  } satisfies ClientToWorkerMessage);
                } else if (act.type === 'issueShout') {
                  const command: MatchCommand = {
                    kind: 'shout',
                    side: userSide,
                    shout: act.shout,
                    issuedAtT: state.pt,
                  };
                  workerRef.current?.postMessage({
                    type: 'command',
                    command,
                  } satisfies ClientToWorkerMessage);
                }
                setAdviceList((prev) =>
                  prev.map((item) => (item.id === adv.id ? { ...item, applied: true } : item)),
                );
                showToast('Applied assistant recommendation', 'success');
              }
            : undefined;
          setAdviceList((prev) => [
            {
              id: adv.id,
              text: adv.text,
              reason: adv.reason,
              onApply: applyFn,
              onDismiss: () => setAdviceList((p) => p.filter((x) => x.id !== adv.id)),
            },
            ...prev.slice(0, 5),
          ]);
        }
      }

      // Update 3D Scene: the director reads the whole event list for a continuous ball timeline.
      scene.setEvents(playback.getEvents());
      const replayGoal = state.isReplay ? state.lastGoalEvent : null;
      scene.setReplay(
        Boolean(replayGoal),
        replayGoal?.side === 'home'
          ? state.half === 1
            ? 52.5
            : -52.5
          : state.half === 1
            ? -52.5
            : 52.5,
      );
      scene.updatePlayback(state.pt, state.currentEvent, state.half);
      scene.setScoreboard(state.score.home, state.score.away, Math.floor(state.pt / 60));

      // Update name tags visibility (SPEC §14, M1)
      const ballCarrierId = state.currentEvent?.playerId ?? null;
      const commentaryPlayerId =
        state.currentEvent?.targetId ??
        state.currentEvent?.opponentId ??
        state.currentEvent?.playerId ??
        null;
      const showAllTags = scene.getCameraMode() === 'tactical' || isAltHeldRef.current;
      scene.updateNameTags(ballCarrierId, commentaryPlayerId, showAllTags);

      // Update 3D ball position during time-lapse (M4)
      if (state.isTimeLapse) {
        const interpBall = playback.getBallPosition(state.pt);
        const sceneX = interpBall.x - 52.5;
        const sceneZ = interpBall.y - 34;
        scene.setBallPosition(sceneX, 0.11, sceneZ);
      }

      // Update crowd danger mix (§17.3)
      const ballPos = playback.getBallPosition(state.pt);
      const attackingSide = state.currentEvent?.side ?? userSide;
      matchAudio.updateBall(ballPos.x, ballPos.y, attackingSide, userSide);

      // Out of town scores follow the clock (one update per match minute).
      const scoreMinute = Math.min(90, Math.floor(state.pt / 60));
      if (state.pt > 0 && scoreMinute !== lastScoreMinute) {
        lastScoreMinute = scoreMinute;
        setOutOfTownScores(scoresAt(scoreMinute));
      }

      // Request next events chunk monotonically so high-speed Time-Lapse never skips a modulo boundary
      if (workerRef.current && state.pt + 240 > requestedUntilT && requestedUntilT < 6000) {
        requestedUntilT = Math.min(
          6000,
          Math.max(requestedUntilT + 300, Math.ceil(state.pt + 420)),
        );
        workerRef.current.postMessage({
          type: 'need',
          untilT: requestedUntilT,
        } satisfies ClientToWorkerMessage);
      }

      animFrameRef.current = requestAnimationFrame(frameLoop);
    };

    animFrameRef.current = requestAnimationFrame(frameLoop);

    return () => {
      voiceQueue.cancel();
      audioEngine.stopMatchAudio();
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
      }
      scene.dispose();
      worker?.terminate();
    };
  }, []);

  // Keyboard Shortcuts per SPEC §11.0
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Alt') {
        isAltHeldRef.current = true;
      }
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement).tagName)) return;

      const playback = playbackRef.current;
      const scene = sceneRef.current;
      if (!playback) return;

      if (e.key === ' ' || e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        playback.togglePause();
      } else if (e.key === '1') {
        playback.setMode('key');
      } else if (e.key === '2') {
        playback.setMode('extended');
      } else if (e.key === '3') {
        playback.setMode('full');
      } else if (e.key === '+' || e.key === '=') {
        const next = playback.fullSpeed === 2 ? 4 : playback.fullSpeed === 4 ? 8 : 2;
        playback.setFullSpeed(next);
      } else if (e.key === 'c' || e.key === 'C') {
        if (scene) {
          scene.cameras.cycleMode();
          setCameraMode(scene.getCameraMode());
        }
      } else if (e.key === 'r' || e.key === 'R') {
        if (playback.lastGoalEvent) {
          playback.triggerGoalReplay(playback.lastGoalEvent);
        }
      } else if (e.key === 't' || e.key === 'T') {
        setTacticsOpen((prev) => !prev);
      } else if (e.key === 'y' || e.key === 'Y') {
        setShoutOpen((prev) => !prev);
      } else if (e.key === 's' || e.key === 'S') {
        setSubsOpen((prev) => !prev);
      } else if (e.key === 'h' || e.key === 'H') {
        setHudVisible((prev) => !prev);
      } else if (e.key === 'f' || e.key === 'F') {
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen().catch(() => {});
        } else {
          document.exitFullscreen().catch(() => {});
        }
      } else if (e.key === 'i' || e.key === 'I') {
        handleFinishInstant();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt') {
        isAltHeldRef.current = false;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  // §13.21: send a shout; it takes effect 10 s later and lasts 10 minutes.
  const handleShout = (id: ShoutId) => {
    const playback = playbackRef.current;
    if (!playback) return;
    const pt = playback.pt;
    if (workerRef.current) {
      const command: MatchCommand = { kind: 'shout', side: userSide, shout: id, issuedAtT: pt, by: shoutBy };
      workerRef.current.postMessage({ type: 'command', command } satisfies ClientToWorkerMessage);
    }
    setShoutLastEnd((prev) =>
      activeShout && pt < activeShout.endPt ? { ...prev, [activeShout.id]: pt } : prev,
    );
    const lag = shoutBy === 'coach' ? 5 : 18;
    setActiveShout({ id, startPt: pt + lag, endPt: pt + lag + 600 });
    sceneRef.current?.coachShout(shoutBy);
    if (shoutBy === 'coach') {
      setCoachShoutPt(pt);
      if (userSide === 'home') setCrowdMood(moodAfterCoachShout(moodRef.current.mood), pt);
    }
    if (id === 'concentrate') setConcentrateHalf(playback.half);
    setShoutOpen(false);
  };

  const concentrateAllowed = (() => {
    const pt = playbackState.pt;
    if (concentrateHalf === playbackState.half) return false;
    const g = playbackState.lastGoalEvent;
    const justConceded = !!g && g.side !== userSide && pt - g.t <= 300;
    return pt >= 4500 || justConceded;
  })();

  // §13.22 "Ask me first": Apply keeps what the plan did; Skip undoes a plan switch.
  const resolvePlanAsk = useCallback(
    (apply: boolean) => {
      const ask = planAskRef.current;
      if (!ask) return;
      planAskRef.current = null;
      setPlanAsk(null);
      if (!apply && ask.then.startsWith('Plan') && workerRef.current && playbackRef.current) {
        const command: MatchCommand = {
          kind: 'plan',
          side: userSide,
          plan: ask.prevPlan,
          issuedAtT: playbackRef.current.pt,
        };
        workerRef.current.postMessage({ type: 'command', command } satisfies ClientToWorkerMessage);
        showToast('Staying with the current plan', 'info');
      }
      playbackRef.current?.resume();
    },
    [userSide, showToast],
  );

  useEffect(() => {
    if (!planAsk) return;
    const id = window.setInterval(() => {
      const left = (planAsk.deadline - performance.now()) / 1000;
      setPlanAskLeft(left);
      if (left <= 0) resolvePlanAsk(true);
    }, 200);
    return () => window.clearInterval(id);
  }, [planAsk, resolvePlanAsk]);

  const handleFinishInstant = () => {
    if (!workerRef.current || !playbackRef.current) return;
    workerRef.current.postMessage({
      type: 'finishInstant',
    } satisfies ClientToWorkerMessage);

    playbackRef.current.pause();
    showToast('Simulating instantly to full-time...', 'info');

    setTimeout(() => {
      setIsFullTime(true);
    }, 200);
  };

  const handleConfirmSub = (outId: PlayerId, inId: PlayerId) => {
    if (!workerRef.current || !playbackRef.current) return;
    const slot = userClub.tactics.lineup.findIndex((id) => id === outId);
    if (slot < 0) return;

    const command: MatchCommand = {
      kind: 'sub',
      side: userSide,
      outId,
      inId,
      slot,
      issuedAtT: playbackRef.current.pt,
    };

    workerRef.current.postMessage({
      type: 'command',
      command,
    } satisfies ClientToWorkerMessage);

    setSubsUsed((prev) => prev + 1);
    setWindowsUsed((prev) => prev + 1);
    showToast('Tactical substitution submitted', 'info');
  };

  const handleResumeSecondHalf = (talkTone?: TalkTone) => {
    setIsHalfTime(false);
    if (talkTone && gameState) {
      const isHome = gameState.userClubId === homeClub.id;
      const userGoals = isHome ? playbackState.score.home : playbackState.score.away;
      const oppGoals = isHome ? playbackState.score.away : playbackState.score.home;
      const htContext = getHalfTimeTalkContext(userGoals, oppGoals);
      const res = performTeamTalk(htContext, talkTone);
      if (res) {
        showToast(`Team Talk (${talkTone}): ${res.squadReaction}`, 'success');
      }
    }
    if (playbackRef.current) {
      playbackRef.current.resumeSecondHalf();
    }
  };

  const handleProceedToPostMatch = async () => {
    await advanceGame({ userMatchResult: matchResult });
  };

  const starters = userClub.tactics.lineup
    .map((id) => (id ? gameState.players[id] : null))
    .filter((p): p is Player => p !== null);
  const bench = userClub.tactics.bench
    .map((id) => (id ? gameState.players[id] : null))
    .filter((p): p is Player => p !== null);

  const ballPos = sceneRef.current?.ball.getPosition() ?? { x: 0, y: 0.11, z: 0 };
  const absBallX = ballPos.x + 52.5;
  const absBallY = ballPos.z + 34;

  const mockStats = {
    goals: 0,
    shots: 0,
    shotsOnTarget: 0,
    xg: 0,
    possessionSec: 0,
    passes: 0,
    passesCompleted: 0,
    corners: 0,
    fouls: 0,
    offsides: 0,
    yellow: 0,
    red: 0,
    tackles: 0,
    interceptions: 0,
    saves: 0,
    bigChances: 0,
  };

  const fullHomeStats = matchResult ? matchResult.stats.home : mockStats;
  const fullAwayStats = matchResult ? matchResult.stats.away : mockStats;

  // The worker only sends the final result at the end of the match, so until then read the events
  // received so far; without this the live stats, half-time card and xG chart showed zeros while
  // the score and commentary moved on.
  const eventsSoFar = matchResult?.events ?? playbackRef.current?.getEvents() ?? [];
  // Possession before the final stats exist: each side's share of pass attempts.
  const passShare = (evs: MatchEvent[], side: 'home' | 'away') => {
    const passes = evs.filter((e) => e.type === 'PASS' || e.type === 'PASS_FAIL');
    return passes.length ? passes.filter((e) => e.side === side).length / passes.length : 0.5;
  };
  const passCounts = (evs: MatchEvent[], side: 'home' | 'away') => ({
    passes: evs.filter((e) => e.side === side && (e.type === 'PASS' || e.type === 'PASS_FAIL'))
      .length,
    passesCompleted: evs.filter((e) => e.side === side && e.type === 'PASS').length,
  });

  // Filter stats up to current playback time (T4)
  const liveStats = useMemo(() => {
    if (eventsSoFar.length === 0) return { home: fullHomeStats, away: fullAwayStats };
    const filtered = eventsSoFar.filter((e) => e.t <= playbackState.pt);
    const homeEvents = filtered.filter((e) => e.side === 'home');
    const awayEvents = filtered.filter((e) => e.side === 'away');
    const homeShots = homeEvents.filter((e) => e.shot != null);
    const awayShots = awayEvents.filter((e) => e.shot != null);
    const homeXg = homeShots.reduce((s, e) => s + (e.shot?.xg ?? 0), 0);
    const awayXg = awayShots.reduce((s, e) => s + (e.shot?.xg ?? 0), 0);
    const frac = Math.min(1, Math.max(0.02, playbackState.pt / 5400));
    const homePoss = matchResult
      ? Math.round(fullHomeStats.possessionSec * frac)
      : Math.round(playbackState.pt * passShare(filtered, 'home'));
    const awayPoss = matchResult
      ? Math.round(fullAwayStats.possessionSec * frac)
      : Math.round(playbackState.pt * passShare(filtered, 'away'));
    const homePasses = matchResult ? {} : passCounts(filtered, 'home');
    const awayPasses = matchResult ? {} : passCounts(filtered, 'away');

    return {
      home: {
        ...fullHomeStats,
        goals: homeEvents.filter((e) => e.type === 'GOAL').length,
        shots: homeShots.length,
        shotsOnTarget: homeShots.filter((e) => e.shot?.onTarget).length,
        xg: homeXg,
        ...homePasses,
        possessionSec: homePoss,
        corners: homeEvents.filter((e) => e.type === 'CORNER').length,
        fouls: homeEvents.filter((e) => e.type === 'FOUL').length,
        yellow: homeEvents.filter((e) => e.type === 'YELLOW').length,
        red: homeEvents.filter((e) => e.type === 'RED').length,
      },
      away: {
        ...fullAwayStats,
        goals: awayEvents.filter((e) => e.type === 'GOAL').length,
        shots: awayShots.length,
        shotsOnTarget: awayShots.filter((e) => e.shot?.onTarget).length,
        xg: awayXg,
        ...awayPasses,
        possessionSec: awayPoss,
        corners: awayEvents.filter((e) => e.type === 'CORNER').length,
        fouls: awayEvents.filter((e) => e.type === 'FOUL').length,
        yellow: awayEvents.filter((e) => e.type === 'YELLOW').length,
        red: awayEvents.filter((e) => e.type === 'RED').length,
      },
    };
    // eventsSoFar grows inside the playback object; pt moves with it.
  }, [matchResult, playbackState.pt, fullHomeStats, fullAwayStats]);

  // Half-time stats (events with t <= 2700) (T4)
  const htStats = useMemo(() => {
    if (eventsSoFar.length === 0) return { home: fullHomeStats, away: fullAwayStats };
    const filtered = eventsSoFar.filter((e) => e.t <= 2700);
    const homeEvents = filtered.filter((e) => e.side === 'home');
    const awayEvents = filtered.filter((e) => e.side === 'away');
    const homeShots = homeEvents.filter((e) => e.shot != null);
    const awayShots = awayEvents.filter((e) => e.shot != null);
    const homeXg = homeShots.reduce((s, e) => s + (e.shot?.xg ?? 0), 0);
    const awayXg = awayShots.reduce((s, e) => s + (e.shot?.xg ?? 0), 0);

    return {
      home: {
        ...fullHomeStats,
        goals: homeEvents.filter((e) => e.type === 'GOAL').length,
        shots: homeShots.length,
        shotsOnTarget: homeShots.filter((e) => e.shot?.onTarget).length,
        xg: homeXg,
        ...(matchResult ? {} : passCounts(filtered, 'home')),
        possessionSec: matchResult
          ? Math.round(fullHomeStats.possessionSec * 0.5)
          : Math.round(2700 * passShare(filtered, 'home')),
        corners: homeEvents.filter((e) => e.type === 'CORNER').length,
        fouls: homeEvents.filter((e) => e.type === 'FOUL').length,
        yellow: homeEvents.filter((e) => e.type === 'YELLOW').length,
        red: homeEvents.filter((e) => e.type === 'RED').length,
      },
      away: {
        ...fullAwayStats,
        goals: awayEvents.filter((e) => e.type === 'GOAL').length,
        shots: awayShots.length,
        shotsOnTarget: awayShots.filter((e) => e.shot?.onTarget).length,
        xg: awayXg,
        ...(matchResult ? {} : passCounts(filtered, 'away')),
        possessionSec: matchResult
          ? Math.round(fullAwayStats.possessionSec * 0.5)
          : Math.round(2700 * passShare(filtered, 'away')),
        corners: awayEvents.filter((e) => e.type === 'CORNER').length,
        fouls: awayEvents.filter((e) => e.type === 'FOUL').length,
        yellow: awayEvents.filter((e) => e.type === 'YELLOW').length,
        red: awayEvents.filter((e) => e.type === 'RED').length,
      },
    };
  }, [matchResult, fullHomeStats, fullAwayStats, isHalfTime]);

  // Rolling xG momentum history (T13)
  const momentumHistory = useMemo(() => {
    if (eventsSoFar.length === 0) return [];
    const currentT = playbackState.pt;
    const history: { minute: number; homeXg: number; awayXg: number }[] = [];
    const maxMinute = Math.min(90, Math.max(5, Math.ceil(currentT / 60)));
    for (let m = 5; m <= maxMinute; m += 5) {
      const tMin = (m - 5) * 60;
      const tMax = m * 60;
      const segEvents = eventsSoFar.filter((e) => e.t >= tMin && e.t < tMax);
      const hXg = segEvents
        .filter((e) => e.side === 'home' && e.shot)
        .reduce((s, e) => s + (e.shot?.xg ?? 0), 0);
      const aXg = segEvents
        .filter((e) => e.side === 'away' && e.shot)
        .reduce((s, e) => s + (e.shot?.xg ?? 0), 0);
      history.push({ minute: m, homeXg: Number(hXg.toFixed(2)), awayXg: Number(aXg.toFixed(2)) });
    }
    return history;
  }, [matchResult?.events, playbackState.pt]);

  // At full time, run the same deterministic step Continue will run, so the card shows the
  // table and other scores the office will show (the live table only updates after Continue).
  const fullTimeProjection = useMemo(() => {
    if (!isFullTime || !matchResult || gameState.phase !== 'Match') return null;
    try {
      return advance(gameState, { type: 'FINISH_MATCH', userMatchResult: matchResult });
    } catch {
      return null;
    }
  }, [isFullTime, matchResult, gameState]);
  // The title won on the last day: the trophy lift plays before the full-time card (skippable). Dev: ?lift=1.
  const [lift, setLift] = useState<'none' | 'playing' | 'done'>('none');
  const liftTimer = useRef(0);
  useEffect(() => {
    if (!isFullTime || lift !== 'none') return;
    const force = import.meta.env.DEV && new URLSearchParams(window.location.search).has('lift');
    if (!force && !fullTimeProjection) return;
    const scene = sceneRef.current;
    if (!scene || !(force || (fullTimeProjection && wonLeague(fullTimeProjection)))) {
      setLift('done');
      return;
    }
    const c = clubColors();
    const start = () => {
      scene.startTrophyLift({ side: userSide, captainId: userClub?.tactics.captain ?? null, primary: c.primary, secondary: c.secondary });
      setLift('playing');
    };
    // Dev: ?lift=<seconds> starts it that long after the whistle (captures need it at a known moment).
    const delay = force ? Number(new URLSearchParams(window.location.search).get('lift')) || 0 : 0;
    if (delay > 0) {
      if (!liftTimer.current) liftTimer.current = window.setTimeout(start, delay * 1000);
      return;
    }
    start();
  }, [isFullTime, lift, fullTimeProjection, userSide, userClub]);
  useEffect(() => {
    if (lift !== 'playing') return;
    const id = window.setInterval(() => {
      if (sceneRef.current?.trophyLiftDone) setLift('done');
    }, 250);
    return () => window.clearInterval(id);
  }, [lift]);

  const fullTimeScores = fullTimeProjection
    ? outOfTownScores.map((s) => {
        const res = fullTimeProjection.fixtures.find((f) => f.id === s.fixtureId)?.result;
        return res ? { ...s, homeScore: res.homeGoals, awayScore: res.awayGoals, minute: 90 } : s;
      })
    : outOfTownScores;

  return (
    <div
      style={{
        position: 'relative',
        width: '100vw',
        height: '100vh',
        overflow: 'hidden',
        background: '#0A0E14',
      }}
    >
      {/* 3D WebGL Canvas Container */}
      <div
        ref={containerRef}
        style={{
          width: '100%',
          height: '100%',
          position: 'absolute',
          inset: 0,
        }}
      />

      {/* The broadcast intro's caption: the fixture, the ground, and how to skip it. */}
      {introOn && (
        <div
          style={{
            position: 'absolute',
            left: 48,
            bottom: 64,
            zIndex: 40,
            pointerEvents: 'none',
            animation: 'coach-in 600ms ease-out both',
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'stretch',
              boxShadow: '0 10px 30px rgba(0,0,0,0.45)',
            }}
          >
            <div
              style={{
                background: brighterKit(homeClub.colors),
                width: 8,
              }}
            />
            <div
              style={{
                background: 'rgba(10,13,18,0.92)',
                padding: '12px 20px 12px 16px',
                fontFamily: 'Barlow Condensed, sans-serif',
                textTransform: 'uppercase',
              }}
            >
              <div
                style={{
                  fontSize: 13,
                  letterSpacing: '0.18em',
                  color: '#C9D2DC',
                  fontWeight: 600,
                }}
              >
                Meridian League · Matchday {fixture.matchday} · {homeClub.stadium.name}
              </div>
              <div
                style={{
                  fontSize: 30,
                  fontWeight: 700,
                  letterSpacing: '0.04em',
                  color: '#FFFFFF',
                  marginTop: 2,
                }}
              >
                {homeClub.name} <span style={{ color: '#8C97A4', fontWeight: 600 }}>v</span>{' '}
                {awayClub.name}
              </div>
            </div>
            <div
              style={{
                background: brighterKit(awayClub.colors),
                width: 8,
              }}
            />
          </div>
          <div
            style={{
              marginTop: 10,
              fontSize: 12,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: 'rgba(232,236,242,0.7)',
            }}
          >
            Space · skip to kick-off
          </div>
        </div>
      )}

      {/* Broadcast HUD Overlays */}
      {hudVisible && !introOn && (
        <>
          {/* Touchline shouts (§13.21): button, active chip, wheel; match-plan prompt (§13.22) */}
          <div
            style={{
              position: 'absolute',
              left: 24,
              bottom: 96,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              gap: 8,
              zIndex: 20,
            }}
          >
            <ShoutChip active={activeShout} pt={playbackState.pt} />
            <button
              onClick={() => setShoutOpen((v) => !v)}
              style={{
                fontFamily: 'var(--font-head)',
                fontWeight: 700,
                fontSize: 13,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                padding: '8px 14px',
                background: 'rgba(12,16,22,0.9)',
                color: '#fff',
                border: '1px solid rgba(255,255,255,0.16)',
                borderRadius: 4,
                cursor: 'pointer',
              }}
            >
              Shout <span style={{ opacity: 0.55, marginLeft: 6 }}>Y</span>
            </button>
          </div>
          {/* The home end's mood: what your touchline does moves it, and it moves your players (crowdMood.ts). */}
          <div
            className="crowd-mood"
            title="The home crowd: goals, chances and your touchline move it; a loud ground steadies the home side"
            style={{
              position: 'absolute',
              top: 134,
              left: 24,
              zIndex: 30,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '6px 10px',
              background: 'rgba(10,13,18,0.82)',
              border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: 4,
              color: '#fff',
              fontFamily: 'var(--font-head)',
              fontSize: 12,
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              pointerEvents: 'auto',
            }}
          >
            <span style={{ opacity: 0.6 }}>{userSide === 'home' ? 'Home end' : 'Their crowd'}</span>
            <span
              aria-hidden
              style={{ width: 54, height: 5, borderRadius: 3, background: 'rgba(255,255,255,0.14)', overflow: 'hidden' }}
            >
              <span
                style={{
                  display: 'block',
                  height: '100%',
                  width: `${Math.round(moodShown * 100)}%`,
                  background: moodShown >= 0.62 ? '#7ED38E' : moodShown >= 0.42 ? '#F2B705' : '#F28B82',
                  transition: 'width 0.8s ease, background 0.8s ease',
                }}
              />
            </span>
            <span>{moodWord(moodShown)}</span>
          </div>
          <ShoutWheel
            open={shoutOpen}
            pt={playbackState.pt}
            active={activeShout}
            lastEnd={shoutLastEnd}
            concentrateAllowed={concentrateAllowed}
            onPick={handleShout}
            onClose={() => setShoutOpen(false)}
            by={shoutBy}
            onBy={setShoutBy}
            hoarse={playbackState.pt - coachShoutPt < 300}
          />
          {planAsk && (
            <PlanAskCard
              text={planAsk.text}
              secondsLeft={planAskLeft}
              onApply={() => resolvePlanAsk(true)}
              onSkip={() => resolvePlanAsk(false)}
            />
          )}

          {/* In-Match Knock Choice Card (§12.19.1) */}
          {(() => {
            const evt = playbackState.currentEvent;
            if (
              evt?.type === 'KNOCK' &&
              evt.side === userSide &&
              evt.playerId &&
              (gameState?.knocksSetting ?? 'ask') === 'ask' &&
              handledKnockT !== evt.t
            ) {
              const player = gameState?.players[evt.playerId];
              if (!player) return null;
              const pct = evt.knock?.pct ?? 80;
              return (
                <KnockChoiceCard
                  player={player}
                  pct={pct}
                  isFirstHalf={playbackState.half === 1}
                  onChoice={(decision) => {
                    const command: MatchCommand = {
                      kind: 'knock',
                      side: userSide,
                      playerId: evt.playerId!,
                      decision,
                      issuedAtT: playbackState.pt,
                    };
                    workerRef.current?.postMessage({
                      type: 'command',
                      command,
                    } satisfies ClientToWorkerMessage);
                    handledKnockTRef.current = evt.t;
                    setHandledKnockT(evt.t);
                    if (playbackRef.current?.paused) {
                      playbackRef.current?.togglePause();
                    }
                  }}
                />
              );
            }
            return null;
          })()}

          {/* Top Left Scoreboard Bug */}
          <ScoreboardBug
            homeClub={homeClub}
            awayClub={awayClub}
            homeScore={playbackState.score.home}
            awayScore={playbackState.score.away}
            pt={playbackState.pt}
            half={playbackState.half}
          />

          {/* Top Right Match Controls */}
          <MatchControls
            paused={playbackState.paused}
            mode={playbackState.mode}
            fullSpeed={playbackState.fullSpeed}
            cameraMode={cameraMode}
            statsOpen={statsOpen}
            assistantOpen={assistantOpen}
            onTogglePause={() => playbackRef.current?.togglePause()}
            onSelectMode={(m) => playbackRef.current?.setMode(m)}
            onCycleFullSpeed={() => {
              const cur = playbackRef.current?.fullSpeed ?? 4;
              const next = cur === 2 ? 4 : cur === 4 ? 8 : 2;
              playbackRef.current?.setFullSpeed(next);
            }}
            onCycleCamera={() => {
              if (sceneRef.current) {
                sceneRef.current.cameras.cycleMode();
                setCameraMode(sceneRef.current.getCameraMode());
              }
            }}
            tacticsOpen={tacticsOpen}
            onTouchline={() => {
              const scene = sceneRef.current;
              if (!scene) return;
              const next = scene.getCameraMode() === 'coach' ? 'broadcast' : 'coach';
              scene.setCameraMode(next);
              setCameraMode(next);
            }}
            onToggleTactics={() => setTacticsOpen((v) => !v)}
            onToggleStats={() => setStatsOpen((prev) => !prev)}
            onToggleAssistant={() => setAssistantOpen((prev) => !prev)}
            onInstantResult={handleFinishInstant}
            onToggleFullscreen={() => {
              if (!document.fullscreenElement) {
                document.documentElement.requestFullscreen().catch(() => {});
              } else {
                document.exitFullscreen().catch(() => {});
              }
            }}
          />

          {/* Tactical changes on their way to the players (30 match seconds), on the right edge */}
          <OrderCourier orders={orders} pt={playbackState.pt} onDone={dropOrder} />

          {/* Touchline clipboard: live tactical switches (T) */}
          <MatchTacticsPanel
            open={tacticsOpen}
            onToggle={() => setTacticsOpen((v) => !v)}
            tactics={userClub.tactics}
            pt={playbackState.pt}
            us={userSide === 'home' ? liveStats.home : liveStats.away}
            them={userSide === 'home' ? liveStats.away : liveStats.home}
            players={gameState.players}
            onInstructions={(next) => {
              sendOrder(describeChange(userClub.tactics.instructions, next));
              judgeTactics(userClub.tactics.instructions.mentality, next.mentality);
              const command: MatchCommand = {
                kind: 'instructions',
                side: userSide,
                instructions: next,
                issuedAtT: playbackRef.current?.pt ?? playbackState.pt,
              };
              workerRef.current?.postMessage({ type: 'command', command } satisfies ClientToWorkerMessage);
              updateUserTactics({ instructions: next });
            }}
            onPlan={(plan) => {
              const command: MatchCommand = {
                kind: 'plan',
                side: userSide,
                plan,
                issuedAtT: playbackRef.current?.pt ?? playbackState.pt,
              };
              workerRef.current?.postMessage({ type: 'command', command } satisfies ClientToWorkerMessage);
              const p = userClub.tactics.plans?.[plan];
              if (p) judgeTactics(userClub.tactics.instructions.mentality, p.instructions.mentality);
              updateUserTactics({ activePlan: plan, ...(p ? { instructions: p.instructions } : {}) });
              sendOrder(`Switch to ${p?.name ?? `Plan ${'ABC'[plan]}`}`);
            }}
            onOpenSubs={() => setSubsOpen(true)}
            onOpenShout={() => setShoutOpen(true)}
          />

          {/* Bottom Commentary Caption Strip */}
          {(() => {
            const commentary = playbackState.currentEvent
              ? resolveCommentary(playbackState.currentEvent, gameState.players, {
                  weather: fixture.weather,
                  isDerby: false,
                  homeScore: playbackState.score.home,
                  awayScore: playbackState.score.away,
                })
              : null;
            return (
              <CommentaryStrip
                text={commentary?.text ?? ''}
                importance={commentary?.importance ?? playbackState.currentEvent?.importance ?? 0}
              />
            );
          })()}

          {/* 2D Radar Time-Lapse Overlay during highlights gaps (M4) */}
          {playbackState.isTimeLapse && (
            <RadarOverlay
              ballX={playbackRef.current?.getBallPosition(playbackState.pt).x ?? absBallX}
              ballY={playbackRef.current?.getBallPosition(playbackState.pt).y ?? absBallY}
              speedMultiplier={playbackState.speedMultiplier}
              timeLapseProgress={playbackState.timeLapseProgress}
            />
          )}

          {/* Left Live Stats & Momentum Drawer */}
          <LiveStatsDrawer
            isOpen={statsOpen}
            onClose={() => setStatsOpen(false)}
            homeClub={homeClub}
            awayClub={awayClub}
            homeStats={liveStats.home}
            awayStats={liveStats.away}
            momentumHistory={momentumHistory}
          />

          {/* Right Assistant Advice & Around the League Drawer */}
          <AssistantDrawer
            isOpen={assistantOpen}
            onClose={() => setAssistantOpen(false)}
            adviceList={adviceList}
            outOfTownScores={outOfTownScores}
          />

          {/* Quick Substitutions Modal */}
          <QuickSubsModal
            isOpen={subsOpen}
            onClose={() => setSubsOpen(false)}
            starters={starters}
            bench={bench}
            subsUsed={subsUsed}
            subsAllowed={5}
            windowsUsed={windowsUsed}
            windowsAllowed={3}
            onConfirmSub={handleConfirmSub}
          />

          {/* Goal Banner */}
          {currentGoalBanner && (
            <GoalBanner
              scorerName={currentGoalBanner.scorerName}
              minuteLabel={currentGoalBanner.minuteLabel}
              scoringClub={currentGoalBanner.side === 'home' ? homeClub : awayClub}
              onDismiss={() => setCurrentGoalBanner(null)}
              persistent={Boolean(captureState)}
            />
          )}

          {/* Goal Replay Overlay */}
          {playbackState.isReplay && (
            <ReplayOverlay onSkip={() => playbackRef.current?.cancelReplay()} />
          )}
        </>
      )}

      {/* Half-Time Screen */}
      <HalfTimeModal
        isOpen={isHalfTime}
        homeClub={homeClub}
        awayClub={awayClub}
        homeScore={htStats.home.goals}
        awayScore={htStats.away.goals}
        homeStats={htStats.home}
        awayStats={htStats.away}
        events={matchResult?.events}
        userClubId={gameState.userClubId}
        fixture={fixture}
        attendance={matchAtt}
        players={gameState.players}
        outOfTownScores={outOfTownScores}
        onSecondHalf={handleResumeSecondHalf}
        onOpenSubs={() => setSubsOpen(true)}
        onOpenTactics={() => setTacticsOpen(true)}
        onApplyAdvice={(act) => {
          const pt = playbackRef.current?.pt ?? 2700;
          if (act.type === 'setInstructions') {
            const command: MatchCommand = {
              kind: 'instructions',
              side: userSide,
              instructions: { ...userClub.tactics.instructions, ...act.instructions },
              issuedAtT: pt,
            };
            workerRef.current?.postMessage({
              type: 'command',
              command,
            } satisfies ClientToWorkerMessage);
            updateUserTactics({
              instructions: { ...userClub.tactics.instructions, ...act.instructions },
            });
          } else if (act.type === 'substitute') {
            const command: MatchCommand = {
              kind: 'sub',
              side: userSide,
              outId: act.outId,
              inId: act.inId,
              slot: Math.max(0, userClub.tactics.lineup.indexOf(act.outId)),
              issuedAtT: pt,
            };
            workerRef.current?.postMessage({
              type: 'command',
              command,
            } satisfies ClientToWorkerMessage);
          }
          showToast('Applied half-time recommendation', 'success');
        }}
      />

      {lift === 'playing' && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 18,
            padding: '0 0 6vh',
            zIndex: 40,
          }}
        >
          <div style={{ textAlign: 'center', color: '#fff', textShadow: '0 2px 18px rgba(0,0,0,0.55)' }}>
            <div style={{ font: '600 13px/1 var(--font-body)', letterSpacing: '0.32em', opacity: 0.85 }}>
              MERIDIAN LEAGUE
            </div>
            <div style={{ font: '800 clamp(28px, 4vw, 56px)/1.05 var(--font-head)', letterSpacing: '0.04em', marginTop: 10 }}>
              CHAMPIONS
            </div>
            <div style={{ font: '500 16px/1.3 var(--font-body)', marginTop: 8, opacity: 0.9 }}>{userClub?.name}</div>
          </div>
          <button
            type="button"
            onClick={() => setLift('done')}
            style={{
              pointerEvents: 'auto',
              padding: '10px 22px',
              borderRadius: 999,
              border: '1px solid rgba(255,255,255,0.35)',
              background: 'rgba(10,12,16,0.55)',
              color: '#fff',
              font: '600 13px/1 var(--font-body)',
              letterSpacing: '0.12em',
              cursor: 'pointer',
            }}
          >
            SKIP
          </button>
        </div>
      )}

      {/* Full-Time Screen */}
      <FullTimeModal
        isOpen={isFullTime && lift === 'done'}
        homeClub={homeClub}
        awayClub={awayClub}
        matchResult={matchResult}
        userClubId={gameState.userClubId}
        fixture={fixture}
        attendance={matchAtt}
        leagueTable={fullTimeProjection?.table ?? gameState.table}
        prevTable={gameState.table}
        players={gameState.players}
        outOfTownScores={fullTimeScores}
        onProceed={handleProceedToPostMatch}
      />
    </div>
  );
};

/** The lighter of a club's two colours: a navy-and-gold club shows gold on the dark caption, not navy. */
function brighterKit(c: { primary: string; secondary: string }): string {
  const lum = (hex: string) => {
    const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
    if (Number.isNaN(n)) return 0;
    return 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
  };
  return lum(c.primary) >= 60 || lum(c.primary) >= lum(c.secondary) ? c.primary : c.secondary;
}
