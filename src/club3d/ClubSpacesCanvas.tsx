// SPEC §11.25 React Canvas integration — GTA-style immersive 3D world
import { audioEngine } from '../audio';
import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { setSurfaceFocus } from '@/state/surfaceFocus';
import { useStore } from '../state/store';
import { ClubScene } from './ClubScene';
import type { Hotspot } from './types';
import type { ScreenRect } from './tableMode';
import type { PawnRef, ProjectedPawnLabel } from './surfaces/TacticsTable3D';
import { deOverlap, estimateChipWidth } from './labelLayout';
import { escapeTaken, installEscapeTracker } from '../ui/escapeStack';
import { PauseMenu } from '../ui/components/PauseMenu';
import { Crest } from '../ui/components/Crest';
import { SurfacePanel, hasSurfacePanel } from './SurfacePanel';
import { isSurfaceScreen } from './liveSurfaces';
import { prefetchClub, onClubDownload } from './clubAssets';
import { setClubLoading } from '../state/clubLoading';
import { setTitleScene, setTitleReady } from './titleLink';
import { splashStage, splashDone } from '../ui/splash';
import type { TitleClub } from './titleLook';
import { CLUBS_DATA } from '../core/world/clubs.data';
import { resolveQuality } from '../render3d/quality';
import { perfMark } from '../dev/perfMark';
import { pressDayKey, type AskedQuestion } from './pressQuestions';
import { PressAnswerCards } from './PressAnswerCards';
import { BoardSummonsModal } from '../ui/components/BoardSummonsModal';
import { FACaseModal } from '../ui/components/FACaseModal';

/**
 * title: the backdrop of the title menu (ClubScene.startTitle). held: kept alive but not drawn under a full-screen 2D
 * screen (new game, board meeting), so the club goes on loading and needs no loading screen after. club: the game.
 */
/**
 * [E] at the press room's top table or the boardroom table (playtest 18 Dec, brief §1.7): open what is due there,
 * or say plainly why the room is quiet, with the board's view when there is no meeting.
 */
function openClubScene(which: string) {
  const st = useStore.getState();
  const gs = st.gameState;
  if (!gs) return;
  if (which === 'press_conference') {
    if (gs.pendingPress && gs.phase === 'PreMatch') st.setScreen('preMatch');
    else
      st.showToast(
        'Press room quiet. The media gather on Friday evenings and after the big matches.',
        'info',
        6000,
      );
    return;
  }
  if (which === 'board_meeting') {
    if (gs.phase === 'BoardMeeting') {
      st.setScreen('boardMeeting');
      return;
    }
    const club = gs.clubs[gs.userClubId];
    if (!club) return;
    const fa = gs.activeFACase && !gs.activeFACase.resolved;
    // The chairman called him in, or a League case waits: the meeting opens at the table.
    if (gs.boardSummons) {
      st.setBoardMeetingOpen('summons');
      return;
    }
    if (fa) {
      st.setBoardMeetingOpen('fa');
      return;
    }
    const conf = Math.round(club.boardConfidence);
    const mood = conf >= 70 ? 'pleased' : conf >= 45 ? 'watching' : 'worried';
    st.showToast(
      fa
        ? `The board want the League case settled first: answer it on your desk. Confidence ${conf}%.`
        : `No meeting today. The board are ${mood} (confidence ${conf}%). They expect: ${club.expectation.label}.`,
      conf < 45 || fa ? 'warning' : 'info',
      7000,
    );
  }
}

const beatTimers = new Set<number>();

export type ClubWorldMode = 'title' | 'held' | 'club';

// The live Tactics screen, laid on the office's touchscreen table while the coach looks down at it (§11.25.3)
const TacticsScreen = lazy(() =>
  import('../ui/screens/TacticsScreen').then((m) => ({ default: m.TacticsScreen })),
);

export const ClubSpacesCanvas: React.FC<{ mode?: ClubWorldMode }> = ({ mode = 'club' }) => {
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ClubScene | null>(null);
  const [prompt, setPrompt] = useState<string | null>(null);
  const [stewardLine, setStewardLine] = useState<string | null>(null);
  const [pressAsk, setPressAsk] = useState<AskedQuestion | null>(null);
  const [travel, setTravel] = useState<{ stadium: string; fixture: string; id: number } | null>(
    null,
  );
  // Little sounds of the club: the phone buzzes with new mail, a knock when the chairman sends for him.
  const unread = useStore((st) => (st.gameState ? st.gameState.inbox.filter((m) => !m.read).length : 0));
  const summoned = useStore((st) => !!st.gameState?.boardSummons);
  const lastUnread = useRef(unread);
  useEffect(() => {
    if (mode === 'club' && unread > lastUnread.current) void audioEngine.playSfx('notification', { volume: 0.5 });
    lastUnread.current = unread;
  }, [unread, mode]);
  useEffect(() => {
    if (mode === 'club' && summoned) void audioEngine.playSfx('door_knock', { volume: 0.6 });
  }, [summoned, mode]);
  const boardMeetingOpen = useStore((st) => st.boardMeetingOpen);
  const meetingState = useStore((st) => (st.boardMeetingOpen ? st.gameState : null));
  const [focusedHotspot, setFocusedHotspot] = useState<Hotspot | null>(null);
  const [tableSettled, setTableSettled] = useState(false);
  const [tactics3DMode, setTactics3DMode] = useState(true);
  const [selectedPawn, setSelectedPawn] = useState<PawnRef | null>(null);
  const [pawnLabels, setPawnLabels] = useState<ProjectedPawnLabel[]>([]);
  // Crowded lines project close together: nudge overlapping chips apart (a few cheap passes, see labelLayout.ts).
  const labelOffsets = useMemo(
    () =>
      deOverlap(
        pawnLabels.map((l) => {
          const small = l.kind !== 'starter';
          const h = small ? 16 : 20;
          const text = `${l.kind === 'starter' ? l.pos + ' ' : ''}${l.name} ${l.ovr}`;
          return {
            key: l.key,
            x: l.x,
            // Pawn chips sit above their anchor (translate -125%); treatment cards are centred on theirs.
            y: l.kind === 'treat' ? l.y : l.y - 0.75 * h,
            w: estimateChipWidth(text, small) + (l.kind === 'treat' ? 16 : 0),
            h,
          };
        }),
      ),
    [pawnLabels],
  );
  const onBoardRect = useCallback((r: ScreenRect | null) => sceneRef.current?.setTableRect(r), []);
  const exitTable = useCallback(() => sceneRef.current?.exitFocus(), []);
  const toggleTactics3D = useCallback((on: boolean) => {
    setTactics3DMode(on);
    sceneRef.current?.setTactics3DMode(on);
  }, []);
  const atTable = focusedHotspot?.surfaceId === 'screen_table';
  useEffect(() => {
    setSurfaceFocus(!!focusedHotspot);
    return () => setSurfaceFocus(false);
  }, [focusedHotspot]);
  // The surface the focused screen lies on: its aspect, and whether the room has the mesh yet.
  const [surface, setSurface] = useState<{ aspect: number; laid: boolean } | null>(null);

  const screen = useStore((state) => state.screen);
  const setScreen = useStore((state) => state.setScreen);
  const settings = useStore((state) => state.settings);
  const gameState = useStore((state) => state.gameState);
  // Loading the club (clubAssets.ts, ClubScene.warmUp): downloads then the warm-up, one bar; then it fades away.
  const [download, setDownload] = useState(0);
  const [warmth, setWarmth] = useState(0);
  const [loadingGone, setLoadingGone] = useState(false);
  const ready = warmth >= 1;
  useEffect(() => {
    if (ready || mode === 'held') void prefetchClub();
    return onClubDownload(setDownload);
  }, [ready, mode]);
  useEffect(() => {
    setClubLoading(mode === 'club' && !loadingGone);
    return () => setClubLoading(false);
  }, [loadingGone, mode]);
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => {
      if (import.meta.env.DEV) perfMark('loading:curtain-lifted');
      setLoadingGone(true);
    }, 1400); // the last bank, a brief brightening and the 0.9 s fade (club-loading.is-done) play out first
    return () => clearTimeout(t);
  }, [ready]);

  useEffect(() => {
    if (!containerRef.current) return;

    const quality = resolveQuality(useStore.getState().settings.quality);
    const scene = new ClubScene(containerRef.current, quality, modeRef.current === 'title');
    sceneRef.current = scene;
    scene.setFreeRoam(true);
    scene.applySettings(useStore.getState().settings);
    // Dev captures inspect the scene (tools/dev/capture.mjs).
    if ((import.meta as { env?: { DEV?: boolean } }).env?.DEV)
      (window as unknown as { __club3d?: ClubScene }).__club3d = scene;

    scene.setOnHotspotClick((_hotspotId, targetScreen) => {
      if (!targetScreen) return;
      if (targetScreen === 'action:boardBus') {
        // Away day: on the bus, the road, then their ground (the scene changes under the dark of the card).
        const gs = useStore.getState().gameState;
        const next = gs?.fixtures
          .filter((f) => !f.result && (f.homeId === gs.userClubId || f.awayId === gs.userClubId))
          .sort((a, b) => a.matchday - b.matchday)[0];
        const host = next && gs ? gs.clubs[next.homeId] : undefined;
        const mine = gs ? gs.clubs[gs.userClubId] : undefined;
        setTravel(
          host && mine
            ? { stadium: host.stadium.name, fixture: `${host.name} v ${mine.name}`, id: Date.now() }
            : { stadium: 'The away ground', fixture: '', id: Date.now() },
        );
        window.setTimeout(() => {
          scene.arriveAway();
          const st = useStore.getState();
          if (st.gameState)
            st.setGameState({ ...st.gameState, travelledMd: st.gameState.matchday });
        }, 1300);
        return;
      }
      if (targetScreen === 'action:headHome') {
        void audioEngine.playSfx('car_door', { volume: 0.7 });
        // His car: home for the night, on to the next club day (the overnight card plays).
        useStore.getState().stepClubDay();
        return;
      }
      if (targetScreen.startsWith('scene:')) {
        const which = targetScreen.slice(6);
        // A press day: E at the top table takes his seat there, and the room's questions begin.
        if (which === 'press_conference') {
          const gs = useStore.getState().gameState;
          const beat = scene.timeOfDayController.getBeat();
          const pressDay = beat === 'friday_evening';
          if (gs && pressDay && gs.roomPressDone !== pressDayKey(gs, beat)) {
            if (scene.sitAt('seat_top_table')) return;
          }
        }
        // A meeting due in the boardroom: he takes his chair first, then the papers come out.
        if (which === 'board_meeting') {
          const gs = useStore.getState().gameState;
          const due =
            !!gs && (!!gs.boardSummons || (!!gs.activeFACase && !gs.activeFACase.resolved));
          if (due && scene.sitAt('seat_board')) {
            window.setTimeout(() => openClubScene(which), 2200);
            return;
          }
        }
        openClubScene(which);
        return;
      }
      // Using the surface of the screen that is already current re-opens it (after Esc).
      if (targetScreen === useStore.getState().screen) scene.openScreen(targetScreen, false);
      else setScreen(targetScreen as any);
    });

    // The day and time of day for the score bug and the week board (polled: it changes a few times a week).
    const beatTimer = window.setInterval(
      () => useStore.getState().setClubBeat(scene.timeOfDayController.getBeat()),
      500,
    );
    beatTimers.add(beatTimer);
    scene.setOnSurfaceInfo(setSurface);
    scene.setOnWarmProgress(setWarmth);

    scene.setOnInteractionPromptChange((p) => {
      setPrompt(p);
    });
    scene.setOnStewardBanner(setStewardLine);
    scene.setOnPressAsk(setPressAsk);
    scene.setOnLocationChange((loc) => {
      useStore.getState().updateLastLocation(loc);
      if (loc.room === 'training') useStore.getState().markWeekTask('trainingGround');
    });

    scene.setOnTableSettled(setTableSettled);

    // Connect 3D physical tactics pawns directly to the Zustand tactics store.
    scene.surfaceManager.tactics3D.setCallbacks(
      (from, to) => {
        const st = useStore.getState();
        if (from.kind === 'starter' && to.kind === 'starter') {
          st.swapLineupSlots(from.index, to.index);
          st.showToast('Swapped player positions', 'info');
        } else if (from.kind === 'starter' && to.kind === 'bench') {
          st.swapLineupWithBench(from.index, to.index);
          st.showToast('Swapped player to bench', 'info');
        } else if (from.kind === 'bench' && to.kind === 'starter') {
          st.swapLineupWithBench(to.index, from.index);
          st.showToast('Swapped bench player into starting XI', 'info');
        }
        setSelectedPawn(null);
      },
      (ref) => {
        setSelectedPawn(ref);
      },
    );

    scene.setOnFocusChange((focused, hotspot) => {
      setFocusedHotspot(focused ? hotspot : null);
      const shell = document.querySelector('.app-shell');
      if (shell) {
        shell.classList.toggle('surface-focus', focused);
      }
    });

    // Push initial game data to surfaces right after scene init
    const gs = useStore.getState().gameState;
    if (gs) {
      const userClub = gs.clubs[gs.userClubId];
      if (userClub) {
        scene.surfaceManager.updateTactics(userClub, gs.players);
      }
    }

    return () => {
      setTitleScene(null);
      beatTimers.forEach((t) => window.clearInterval(t));
      beatTimers.clear();
      scene.dispose();
      sceneRef.current = null;
    };
  }, [setScreen]);

  // Into the title (on start, or back from New game), and out of it another way than Continue (Load, New game):
  // into the club without the fly-in.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (mode === 'title' && !scene.isTitle()) {
      setTitleScene({ flyIn: () => scene.titleFlyIn(), enter: () => scene.endTitle() });
      splashStage(3);
      void scene
        .startTitle(!!useStore.getState().settings?.reduceMotion, titleClub())
        .then((ok) => {
          if ((import.meta as { env?: { DEV?: boolean } }).env?.DEV)
            console.warn('[title] grounds in:', ok, sceneRef.current === scene);
          // Two frames drawn (its shaders built) before the menu fades it in.
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              if (sceneRef.current === scene && scene.isTitle()) {
                if (import.meta.env.DEV) perfMark('title:ready-shown');
                setTitleReady(true);
                // Now that the title backdrop is on screen, gently prefetch club models one by one.
                setTimeout(() => {
                  if (sceneRef.current === scene) void prefetchClub();
                }, 400);
              }
            }),
          );
        });
    }
    if (mode !== 'title' && scene.isTitle()) {
      scene.endTitle();
      setTitleScene(null);
    }
    if (mode !== 'title') {
      scene.startWarmUp();
    }
    scene.setPaused(mode === 'held');
  }, [mode]);

  // Feed tactics data to the whiteboard surface
  // Feed game data to 3D surface textures
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !gameState) return;
    const userClub = gameState.clubs[gameState.userClubId];
    if (!userClub) return;

    scene.surfaceManager.updateTactics(userClub, gameState.players);
    scene.applyGameState(gameState);
  }, [gameState]);

  // The day of the match week (Continue steps it, store.stepClubDay): the club's light, people and drills follow.
  // The first one after loading is set at once; later steps ease the light (matchday plays the team bus in).
  const shownDayRef = useRef<string | null>(null);
  const clubDay = gameState?.clubDay ?? null;
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !clubDay) return;
    const first = shownDayRef.current === null;
    shownDayRef.current = clubDay;
    scene.setWeekDay(clubDay, !first && !useStore.getState().settings?.reduceMotion);
  }, [clubDay]);

  useEffect(() => {
    const reopen = () => {
      const s = useStore.getState().screen;
      if (isSurfaceScreen(s)) sceneRef.current?.openScreen(s, true);
    };
    const restore = (e: Event) => {
      const loc = (e as CustomEvent).detail as
        | { room: string; x: number; z: number; yaw: number }
        | undefined;
      if (sceneRef.current && loc) sceneRef.current.restoreLocation(loc);
    };
    const onSquadSelect = (e: Event) => {
      const playerId = (e as CustomEvent<{ playerId?: string | null }>).detail?.playerId ?? null;
      sceneRef.current?.setSquadShowcasePlayer(playerId);
    };
    // The team talk was chosen on the briefing board: the club plays it, then Continue walks out.
    const onTeamTalk = (e: Event) => {
      const d = (e as CustomEvent<{ line: string; delta: number; reaction: string }>).detail;
      if (!d) return;
      const scene = sceneRef.current;
      if (!scene) {
        useStore.getState().markTeamTalkGiven();
        return;
      }
      scene.playTeamTalk(d.line, d.delta, () => {
        useStore.getState().markTeamTalkGiven();
        const pct = Math.round(d.delta * 10) / 10;
        useStore
          .getState()
          .showToast(
            `Team talk: squad morale ${pct >= 0 ? '+' : ''}${pct}. Continue to walk out.`,
            pct >= 0 ? 'success' : 'warning',
            7000,
          );
      });
    };
    window.addEventListener('club3d:team-talk', onTeamTalk);
    window.addEventListener('club3d:reopen', reopen);
    window.addEventListener('club3d:restore-location', restore);
    window.addEventListener('club3d:squad-select', onSquadSelect);
    return () => {
      window.removeEventListener('club3d:reopen', reopen);
      window.removeEventListener('club3d:team-talk', onTeamTalk);
      window.removeEventListener('club3d:restore-location', restore);
      window.removeEventListener('club3d:squad-select', onSquadSelect);
    };
  }, []);

  // Controls & Camera / shadows / auto-skip settings go straight to the scene.
  useEffect(() => {
    if (settings) sceneRef.current?.applySettings(settings);
  }, [settings]);

  // The one Esc order (escapeStack.ts): a modal or a screen that used the key wins; then the scene steps back (a
  // surface, a cutscene, a plain chair); the browser's own Esc releases the mouse; otherwise the pause menu opens.
  const [pauseOpen, setPauseOpen] = useState(false);
  useEffect(() => {
    installEscapeTracker();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || mode !== 'club') return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement).tagName)) return;
      if (escapeTaken(e)) return;
      if (sceneRef.current?.handleEscape()) {
        e.preventDefault();
        return;
      }
      if (document.pointerLockElement) return;
      e.preventDefault();
      setPauseOpen(true);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mode]);
  useEffect(() => {
    if (mode !== 'club') setPauseOpen(false);
  }, [mode]);

  const prevModeRef = useRef(mode);
  const prevScreenRef = useRef(screen);

  useEffect(() => {
    const prevMode = prevModeRef.current;
    const prevScreen = prevScreenRef.current;
    prevModeRef.current = mode;
    prevScreenRef.current = screen;
    if (mode !== 'club') return;
    if (sceneRef.current) {
      if (typeof window !== 'undefined') {
        const p = new URLSearchParams(window.location.search);
        const urlRoom = p.get('room');
        const urlFocus = p.get('focus');
        const urlArrival = p.get('arrival');
        // Dev/capture: ?beat=monday_morning|wednesday_afternoon|friday_evening|matchday (§11.25.6).
        const urlBeat = p.get('beat');
        if (
          urlBeat === 'monday_morning' ||
          urlBeat === 'wednesday_afternoon' ||
          urlBeat === 'friday_evening' ||
          urlBeat === 'matchday'
        ) {
          sceneRef.current.timeOfDayController.setBeat(urlBeat, true);
          useStore.getState().setClubDay(urlBeat);
        }
        if (urlArrival === 'bus') {
          sceneRef.current.playMatchdayBusArrival(!!settings?.reduceMotion);
          return;
        }
        if (urlRoom) {
          sceneRef.current.goToRoom(urlRoom as any, false);
          if (urlFocus) sceneRef.current.focusById(urlFocus);
          return;
        }
        if (urlFocus) {
          sceneRef.current.goToScreen(screen, false);
          sceneRef.current.focusById(urlFocus);
          return;
        }
      }
      // Entering club from Title Screen on 'hub': endTitle() already placed the coach at lastLocation / Matchday Bus!
      if (prevMode === 'title' && screen === 'hub') return;
      // Toggling settings while already in club should never teleport the manager away from where they're roaming.
      if (prevMode === mode && prevScreen === screen) return;

      const walksEnabled = settings?.clubNavigation !== 'instant';
      if (isSurfaceScreen(screen)) sceneRef.current.openScreen(screen, walksEnabled);
      else sceneRef.current.goToScreen(screen, walksEnabled);
    }
  }, [screen, settings, mode]);

  // Project crisp 3D pawn name/OVR tags onto the viewport while viewing the 3D physical tactics table.
  useEffect(() => {
    if (!atTable || !tactics3DMode || !tableSettled) {
      setPawnLabels([]);
      return;
    }
    let raf = 0;
    let lastSig = '';
    const tick = () => {
      const labels = sceneRef.current?.getTactics3DLabels() ?? [];
      const sig = labels
        .map(
          (l) =>
            `${l.key}:${l.x.toFixed(0)},${l.y.toFixed(0)},${l.condition},${l.yellows},${l.suspended},${l.selected ? 1 : 0}${l.hovered ? 1 : 0}${l.dragging ? 1 : 0}${l.isDropTarget ? 1 : 0}`,
        )
        .join('|');
      if (sig !== lastSig) {
        lastSig = sig;
        setPawnLabels(labels);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [atTable, tactics3DMode, tableSettled]);

  return (
    <>
      <div
        ref={containerRef}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 0,
          pointerEvents: 'auto',
        }}
      />

      {surface && !atTable && hasSurfacePanel(screen) && (
        <SurfacePanel
          screen={screen}
          aspect={surface.aspect}
          laid={surface.laid}
          settled={tableSettled}
          onRect={onBoardRect}
          onExit={exitTable}
        />
      )}

      {atTable && tactics3DMode && tableSettled && pawnLabels.length > 0 && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 49, pointerEvents: 'none' }}>
          {pawnLabels.map((l) => {
            if (l.kind === 'treat') {
              const injured = l.injuredOut > 0;
              return (
                <div
                  key={l.key}
                  title={
                    injured
                      ? `Injured: ${l.injuredOut} matchday(s) out`
                      : `Suspended: ${l.suspended} match(es)`
                  }
                  style={{
                    position: 'absolute',
                    left: l.x,
                    top: l.y + (labelOffsets.get(l.key) ?? 0),
                    transform: 'translate(-50%, -50%)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '1px 5px 1px 2px',
                    borderRadius: '3px',
                    background: 'rgba(28, 10, 12, 0.88)',
                    border: `1px solid ${injured ? 'rgba(239, 68, 68, 0.85)' : 'rgba(242, 183, 5, 0.85)'}`,
                    color: '#F3F6FB',
                    fontFamily: "var(--font-head, 'Barlow Condensed', sans-serif)",
                    fontSize: '10px',
                    fontWeight: 700,
                    letterSpacing: '0.03em',
                    whiteSpace: 'nowrap',
                    boxShadow: '0 4px 12px rgba(0,0,0,0.45)',
                  }}
                >
                  <span
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: injured ? '50%' : '2px',
                      background: injured ? '#C42B2B' : '#D93A2B',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: injured ? '12px' : '8px',
                      lineHeight: 1,
                    }}
                  >
                    {injured ? '+' : 'S'}
                  </span>
                  <span style={{ maxWidth: '64px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {l.name.toUpperCase()}
                  </span>
                  <span style={{ opacity: 0.75 }}>
                    {injured ? `${l.injuredOut}w` : `${l.suspended}m`}
                  </span>
                </div>
              );
            }
            const isBench = l.kind === 'bench';
            const showBenchPos =
              !isBench || l.hovered || l.selected || l.dragging || l.isDropTarget;
            const lit = l.dragging || l.selected || l.isDropTarget;
            const cond = Math.max(0, Math.min(100, l.condition));
            const condColor = cond >= 80 ? '#3FD38B' : cond >= 65 ? '#F2B705' : '#EF4444';
            return (
              <div
                key={l.key}
                style={{
                  position: 'absolute',
                  left: l.x,
                  top: l.y + (labelOffsets.get(l.key) ?? 0),
                  transform: 'translate(-50%, -125%)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: isBench ? '3px' : '4px',
                  padding: isBench ? '1px 4px 2px' : '2px 7px 3px',
                  borderRadius: '3px',
                  overflow: 'hidden',
                  background: lit
                    ? 'rgba(242, 183, 5, 0.94)'
                    : l.hovered
                      ? 'rgba(20, 28, 42, 0.95)'
                      : 'rgba(10, 14, 22, 0.82)',
                  color: lit ? '#0B0F16' : '#F3F6FB',
                  border: lit
                    ? '1px solid #FFF2A8'
                    : l.offPosition
                      ? '1px solid rgba(239, 68, 68, 0.8)'
                      : '1px solid rgba(255, 255, 255, 0.16)',
                  fontFamily: "var(--font-head, 'Barlow Condensed', sans-serif)",
                  fontSize: isBench ? '10px' : '12px',
                  fontWeight: 700,
                  letterSpacing: '0.03em',
                  whiteSpace: 'nowrap',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.45)',
                  zIndex: lit || l.hovered ? 2 : 1,
                }}
              >
                {showBenchPos && <span style={{ opacity: 0.72 }}>{l.pos}</span>}
                <span
                  style={
                    isBench
                      ? {
                          maxWidth: '60px',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }
                      : undefined
                  }
                >
                  {l.name.toUpperCase()}
                </span>
                <span
                  style={{
                    fontSize: isBench ? '9px' : '10px',
                    padding: '0 3px',
                    borderRadius: '2px',
                    background: lit ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.12)',
                  }}
                >
                  {l.ovr}
                </span>
                {l.suspended > 0 ? (
                  <span
                    title={`Suspended: ${l.suspended} match(es)`}
                    style={{
                      width: 7,
                      height: 10,
                      borderRadius: '1px',
                      background: '#D93A2B',
                      flex: 'none',
                    }}
                  />
                ) : l.yellows > 0 ? (
                  <span
                    title={`${l.yellows} yellow card(s) towards a ban`}
                    style={{
                      minWidth: 8,
                      height: 10,
                      borderRadius: '1px',
                      background: '#F2C230',
                      color: '#1B1A17',
                      fontSize: '8px',
                      lineHeight: '10px',
                      textAlign: 'center',
                      padding: '0 1px',
                      flex: 'none',
                    }}
                  >
                    {l.yellows > 1 ? l.yellows : ''}
                  </span>
                ) : null}
                {/* Condition: a 2px bar along the chip's bottom edge (green fit, amber tired, red worn out). */}
                <span
                  aria-hidden
                  title={`Condition ${Math.round(cond)}%`}
                  style={{
                    position: 'absolute',
                    left: 0,
                    bottom: 0,
                    height: 2,
                    width: `${cond}%`,
                    background: condColor,
                    opacity: 0.9,
                  }}
                />
              </div>
            );
          })}
        </div>
      )}

      {atTable && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            pointerEvents: tactics3DMode ? 'none' : 'auto',
          }}
        >
          <Suspense fallback={null}>
            <TacticsScreen
              table={{
                settled: tableSettled,
                onBoardRect,
                onExit: exitTable,
                mode3D: tactics3DMode,
                onToggleMode3D: toggleTactics3D,
                selectedPawn,
              }}
            />
          </Suspense>
        </div>
      )}

      {mode === 'club' && <DayTransitionCard />}
      {mode === 'club' && travel && <TravelCard travel={travel} onDone={() => setTravel(null)} />}

      {mode === 'club' && !loadingGone && (
        <ClubLoader
          ready={ready}
          progress={ready ? 1 : Math.max(warmth, 0.35 * download + 0.65 * warmth)}
          download={download}
          warmth={warmth}
          gameState={gameState}
        />
      )}

      {/* Interaction HUD: quiet, in the room's own voice (5 Dec, with the top bar: no glowing boxes). */}
      {mode === 'club' && boardMeetingOpen === 'summons' && meetingState && (
        <BoardSummonsModal
          gameState={meetingState}
          onReply={(id) => useStore.getState().resolveBoardSummons(id)}
          onClose={() => useStore.getState().setBoardMeetingOpen(null)}
        />
      )}
      {mode === 'club' &&
        boardMeetingOpen === 'fa' &&
        meetingState?.activeFACase &&
        !meetingState.activeFACase.resolved && (
          <FACaseModal
            faCase={meetingState.activeFACase}
            player={meetingState.players[meetingState.activeFACase.playerId]}
            onChoice={(c) => {
              const st = useStore.getState();
              st.resolveFACaseDecision(c);
              st.setBoardMeetingOpen(null);
            }}
          />
        )}
      {mode === 'club' && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 60, pointerEvents: 'none' }}>
          {prompt && !focusedHotspot && <WorldPrompt text={prompt} />}
          {pressAsk && !focusedHotspot && (
            <PressAnswerCards
              ask={pressAsk}
              onAnswer={(i) => {
                const scene = sceneRef.current;
                const q = scene?.answerPress(i);
                const st = useStore.getState();
                const gs = st.gameState;
                const a = q?.question?.answers[i];
                if (!scene || !q?.question || !a || !gs) return;
                const res = st.answerRoomPress(
                  q.question,
                  a.id,
                  q.journalist,
                  !!q.pending,
                  pressDayKey(gs, scene.timeOfDayController.getBeat()),
                );
                if (res) {
                  const parts = [
                    res.fansDelta && `Fans ${res.fansDelta > 0 ? '+' : ''}${res.fansDelta}`,
                    res.boardDelta && `Board ${res.boardDelta > 0 ? '+' : ''}${res.boardDelta}`,
                    res.squadMoraleDelta &&
                      `Squad ${res.squadMoraleDelta > 0 ? '+' : ''}${res.squadMoraleDelta}`,
                  ].filter(Boolean);
                  if (parts.length) st.showToast(`${a.tone}: ${parts.join(' · ')}`, 'info', 3500);
                }
              }}
            />
          )}
          {stewardLine && (!focusedHotspot || focusedHotspot.id === 'trophy_cabinet') && !pressAsk && (
            <div
              style={{
                position: 'absolute',
                bottom: '76px',
                left: '50%',
                transform: 'translateX(-50%)',
                background: 'rgba(10, 14, 22, 0.88)',
                borderLeft: '3px solid var(--club-secondary, #F2B705)',
                color: '#F3F6FB',
                padding: '8px 18px',
                fontFamily: 'Inter, sans-serif',
                fontSize: settings?.captionSize === 'large' ? '17px' : '13.5px',
                maxWidth: 'min(860px, calc(100vw - 48px))',
                textAlign: 'center',
                letterSpacing: '0.01em',
                borderRadius: '3px',
                boxShadow: '0 6px 22px rgba(0, 0, 0, 0.45)',
              }}
            >
              {stewardLine}
            </div>
          )}

          {/* Focus mode label (the table has its own way back, under the board) */}
          {focusedHotspot && !atTable && !surface && (
            <div
              className="world-chip"
              style={{ position: 'absolute', top: 20, left: '50%', transform: 'translateX(-50%)' }}
            >
              <span>{focusedHotspot.name}</span>
              <Keycap k="Esc" />
              <span style={{ opacity: 0.6 }}>back</span>
            </div>
          )}

          {/* Controls: shown for the first minute in the club, then faded; H brings them back. */}
          {!focusedHotspot && (
            <ControlsHint
              mode={settings?.controlsHint ?? 'auto'}
              dragOnly={settings?.lookMode === 'dragOnly'}
            />
          )}
        </div>
      )}
      {mode === 'club' && pauseOpen && <PauseMenu onClose={() => setPauseOpen(false)} />}
    </>
  );
};

/**
 * The club on the title: the save's, else the first job offered to a new manager (Port Calloway). Its crest goes on
 * the gable, its colours on the fans' scarves.
 */
function titleClub(): TitleClub {
  const st = useStore.getState();
  const id = st.autosaveMeta?.clubId ?? 'c01';
  const raw = CLUBS_DATA.find((c) => c.id === id) ?? CLUBS_DATA[0]!;
  return {
    id: raw.id,
    code: raw.code,
    primary: raw.colors.primary,
    secondary: raw.colors.secondary,
  };
}

/** A key as a small keycap. */
const Keycap: React.FC<{ k: string }> = ({ k }) => <kbd className="world-key">{k}</kbd>;

/**
 * What E (or a movement key) does here, low in the frame: a keycap and the action in plain words. Takes the
 * scene's "[E] · Sit at the desk" / "[W/A/S/D] · Stand up" and lays it out.
 */
const WorldPrompt: React.FC<{ text: string }> = ({ text }) => {
  // One or more "[KEY] · label" pairs ("[E] · Use Manager Desk [F / WASD] · Stand up").
  const pairs = [...text.matchAll(/\[([^\]]+)\]\s*·\s*([^[]*)/g)].map(
    (m) => [m[1]!, m[2]!.trim()] as const,
  );
  const shown = pairs.length ? pairs : ([['E', text]] as const);
  return (
    <div
      className="world-chip world-prompt"
      style={{ position: 'absolute', bottom: 92, left: '50%', transform: 'translateX(-50%)' }}
    >
      {shown.map(([key, label], i) => (
        <React.Fragment key={i}>
          {i > 0 && <span style={{ opacity: 0.35, margin: '0 2px' }}>|</span>}
          <Keycap k={key === 'W/A/S/D' ? 'WASD' : key} />
          <span>{label}</span>
        </React.Fragment>
      ))}
    </div>
  );
};

const CONTROLS_MS = 60_000;

/**
 * The controls strip, for the first minute of a session in the club (or always, or never: Settings > Gameplay); H
 * toggles it. Once it fades, a small "[H] Controls" pill stays bottom-left so the keys are never lost.
 */
const ControlsHint: React.FC<{ mode: 'auto' | 'always' | 'minimal'; dragOnly: boolean }> = ({
  mode,
  dragOnly,
}) => {
  const [shown, setShown] = useState(mode !== 'minimal');
  useEffect(() => {
    setShown(mode !== 'minimal');
    const t = mode === 'auto' ? setTimeout(() => setShown(false), CONTROLS_MS) : 0;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      )
        return;
      if (e.key === 'h' || e.key === 'H') setShown((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      if (t) clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [mode]);
  const items: [string, string][] = [
    ['WASD', 'Walk'],
    ['Shift', 'Run'],
    [dragOnly ? 'Right-Drag' : 'Click / Right-Drag', 'Look'],
    ['Wheel', 'Zoom'],
    ['E', 'Use / Sit'],
    ['Tab', 'Menu'],
    ['1–9', 'Quick Jump'],
    ['Space', 'Skip'],
    ['H', 'Hide'],
  ];
  return (
    <>
      <div
        className="world-controls"
        style={{
          position: 'absolute',
          bottom: 26,
          left: '50%',
          maxWidth: 'calc(100vw - 340px)',
          flexWrap: 'wrap',
          justifyContent: 'center',
          rowGap: '8px',
          transform: `translateX(-50%) translateY(${shown ? 0 : 8}px)`,
          opacity: shown ? 1 : 0,
          transition: 'opacity 600ms ease, transform 600ms ease',
        }}
      >
        {items.map(([k, label]) => (
          <span key={k}>
            <Keycap k={k} />
            {label}
          </span>
        ))}
      </div>
      <button
        type="button"
        className="world-controls-pill"
        onClick={() => setShown(true)}
        style={{
          position: 'absolute',
          left: 20,
          bottom: 22,
          opacity: shown ? 0 : 0.85,
          pointerEvents: shown ? 'none' : 'auto',
          transition: 'opacity 400ms ease',
        }}
      >
        <Keycap k="H" />
        Controls
      </button>
    </>
  );
};

/**
 * The club's loading screen: a broadcast-style card over floodlight beams and a faint half-pitch, the club's crest,
 * the wordmark, one bar and the stage in words. Drawn in CSS/SVG only (no downloads); still under reduced motion.
 */
/** One floodlight pylon of the loader: mast, a 5 x 3 lamp head, its halo and the beam onto the pitch. */
const CL_BANKS: { x: number; y: number; s: number; rot: number; beam: string }[] = [
  { x: 250, y: 760, s: 1, rot: -6, beam: '-60,-560 60,-560 520,180 -260,180' },
  { x: 690, y: 720, s: 0.82, rot: -3, beam: '-50,-470 50,-470 360,220 -220,220' },
  { x: 1230, y: 720, s: 0.82, rot: 3, beam: '-50,-470 50,-470 220,220 -360,220' },
  { x: 1670, y: 760, s: 1, rot: 6, beam: '-60,-560 60,-560 260,180 -520,180' },
];
const CL_ORDER = [0, 3, 1, 2]; // the corner pylons first, as in the splash
const CL_LAMPS = Array.from({ length: 15 }, (_, i) => ({
  x: -40 + (i % 5) * 16.5,
  y: -16 + Math.floor(i / 5) * 14.5,
}));
const CL_STRIPES = [
  'M100 888 L315 888 L240 1080 L0 1080 Z',
  'M315 888 L530 888 L480 1080 L240 1080 Z',
  'M530 888 L745 888 L720 1080 L480 1080 Z',
  'M745 888 L960 888 L960 1080 L720 1080 Z',
  'M960 888 L1175 888 L1200 1080 L960 1080 Z',
  'M1175 888 L1390 888 L1440 1080 L1200 1080 Z',
  'M1390 888 L1605 888 L1680 1080 L1440 1080 Z',
  'M1605 888 L1820 888 L1920 1080 L1680 1080 Z',
];

/**
 * The club's warm-up (every room's textures, collisions and shaders) as the first-frame splash's night ground, now
 * the user's own: the stadium name on the fascia, the crest in the sky, seats in the club colour, and one bank of
 * floodlights on per quarter of real progress (the next one warming amber). Ready lights the last bank, a brief
 * brightening, and the club fades in underneath.
 */
function ClubLoader({
  ready,
  progress,
  download,
  warmth,
  gameState,
}: {
  ready: boolean;
  progress: number;
  download: number;
  warmth: number;
  gameState: ReturnType<typeof useStore.getState>['gameState'];
}) {
  // A start straight into the club: the first-frame splash hands over to this one (same ground, now the club's).
  useEffect(() => splashDone(), []);
  const club = gameState ? gameState.clubs[gameState.userClubId] : undefined;
  const p = Math.min(1, Math.max(0, progress));
  const pct = Math.round(p * 100);
  const lit = ready ? 4 : Math.min(3, 1 + Math.floor(p * 3));
  const stage = ready
    ? 'Kick-off'
    : download < 0.999
      ? 'Opening the stadium gates'
      : warmth < 0.55
        ? 'Preparing the dressing room'
        : 'Checking the pitch & floodlights';
  const primary = club?.colors.primary ?? '#13203a';
  const accent = club?.colors.secondary ?? '#f2c14e';
  const name = (club?.name ?? '').toUpperCase();
  const stadium = (club?.stadium?.name ?? 'Matchday').toUpperCase();
  return (
    <div
      className={`club-loading${ready ? ' is-done' : ''}`}
      aria-busy={!ready}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-valuetext={`${pct}% · ${stage}`}
      style={{ '--cl-accent': accent } as React.CSSProperties}
    >
      <svg
        className="cl-scene"
        viewBox="0 0 1920 1080"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden
      >
        <defs>
          <linearGradient id="cl-beam" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fff3d4" stopOpacity=".2" />
            <stop offset="1" stopColor="#fff3d4" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="cl-halo">
            <stop offset="0" stopColor="#fff3d4" stopOpacity=".5" />
            <stop offset=".35" stopColor="#ffd98a" stopOpacity=".1" />
            <stop offset="1" stopColor="#ffd98a" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="cl-dim" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#000" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity=".55" />
          </linearGradient>
          <pattern id="cl-seats" width="14" height="9" patternUnits="userSpaceOnUse">
            <rect width="14" height="9" fill="#0d121c" />
            <rect x="2" y="2" width="9" height="3" fill="#121a27" />
          </pattern>
          <clipPath id="cl-pitch">
            <path d="M100 888 L1820 888 L1920 1080 L0 1080 Z" />
          </clipPath>
        </defs>

        <rect width="1920" height="1080" fill="#080c15" />
        <rect y="560" width="1920" height="200" fill="#0d1320" opacity=".8" />
        <rect y="640" width="1920" height="120" fill="#121a28" opacity=".7" />

        {CL_BANKS.map((b, i) => {
          const k = CL_ORDER.indexOf(i);
          return (
            <g
              key={i}
              className={`cl-bank${k < lit ? ' is-on' : ''}${k === lit ? ' is-warm' : ''}`}
              transform={`translate(${b.x} ${b.y})`}
            >
              <polygon className="cl-beam" points={b.beam} fill="url(#cl-beam)" />
              <g transform={`scale(${b.s})`}>
                <path d="M-9 0 L-3 -520 L3 -520 L9 0 Z" fill="#0a0f18" />
                <path
                  d="M-8 -20 L6 -70 L-7 -120 L5 -170 L-6 -220 L5 -270 L-5 -320 L4 -370 L-4 -420 L3 -470"
                  stroke="#151c29"
                  strokeWidth="2"
                  fill="none"
                />
              </g>
              <g transform={`translate(0 ${-548 * b.s}) rotate(${b.rot}) scale(${b.s})`}>
                <circle className="cl-halo" r="190" fill="url(#cl-halo)" />
                <rect x="-46" y="-22" width="92" height="50" fill="#0a0f18" />
                {CL_LAMPS.map((l, j) => (
                  <rect
                    key={j}
                    className="cl-lamp"
                    x={l.x}
                    y={l.y}
                    width="13"
                    height="11"
                    rx="1.5"
                  />
                ))}
              </g>
            </g>
          );
        })}

        {/* The stand: seats washed in the club colour, its name on the roof fascia over a strip of the second colour. */}
        <path d="M120 640 L1800 640 L1800 668 L120 668 Z" fill="#0c111b" />
        <path d="M140 668 L1780 668 L1820 880 L100 880 Z" fill="url(#cl-seats)" />
        <path d="M140 668 L1780 668 L1820 880 L100 880 Z" fill={primary} opacity=".22" />
        <path d="M100 640 L1820 640 L1840 610 L80 610 Z" fill="#0f1521" />
        <rect x="80" y="604" width="1760" height="6" fill="#161e2d" />
        <rect
          className="cl-fade"
          x="120"
          y="640"
          width="1680"
          height="3"
          fill={accent}
          opacity={lit ? 0.55 : 0.15}
        />
        <text
          className="cl-text cl-fade"
          x="960"
          y="634"
          textAnchor="middle"
          fontSize="21"
          fontWeight="600"
          letterSpacing="14"
          fill={lit ? '#7c8597' : '#2b3446'}
        >
          {stadium}
        </text>
        <rect x="936" y="842" width="48" height="38" fill="#1a2232" />
        <rect
          className="cl-fade"
          x="944"
          y="850"
          width="32"
          height="30"
          fill={lit >= 2 ? '#d8b56a' : '#2a2416'}
        />
        <path d="M100 880 L1820 880 L1820 888 L100 888 Z" fill="#0a0e16" />
        <g clipPath="url(#cl-pitch)">
          <rect y="888" width="1920" height="192" fill="#0f1d14" />
          <g className="cl-fade" opacity={(lit / 4) * 0.9}>
            {CL_STRIPES.map((d, i) => (
              <path key={i} d={d} fill={i % 2 ? '#3a6a3e' : '#2f5a34'} />
            ))}
          </g>
          <g
            className="cl-fade"
            opacity={lit >= 3 ? 1 : 0}
            stroke="#e9eee4"
            strokeOpacity=".7"
            fill="none"
            strokeWidth="2.4"
          >
            <path d="M150 902 L1770 902" />
            <path d="M960 902 L960 1080" />
            <ellipse cx="960" cy="1040" rx="250" ry="70" />
          </g>
          <rect y="888" width="1920" height="192" fill="url(#cl-dim)" />
        </g>

        {/* Crest, the club, and the loading line. */}
        {club && (
          <foreignObject className="cl-in" x="900" y="196" width="120" height="120">
            <div style={{ width: 120, height: 120, display: 'grid', placeItems: 'center' }}>
              <Crest
                clubId={club.id}
                code={club.code}
                primaryColor={club.colors.primary}
                secondaryColor={club.colors.secondary}
                size={104}
              />
            </div>
          </foreignObject>
        )}
        <g className="cl-in cl-text" style={{ animationDelay: '120ms' }}>
          <text
            x="960"
            y="360"
            textAnchor="middle"
            fontSize="20"
            fontWeight="600"
            letterSpacing="10"
            fill="rgba(236,230,216,.55)"
          >
            FLOODLIT · A SEASON IN THE DUGOUT
          </text>
          <text
            x="960"
            y="468"
            textAnchor="middle"
            fontSize="118"
            fontWeight="700"
            letterSpacing="10"
            fill="#ece6d8"
            {...(name.length > 18 ? { textLength: 1240, lengthAdjust: 'spacingAndGlyphs' } : {})}
          >
            {name}
          </text>
          {[0, 1, 2, 3].map((i) => (
            <rect
              key={i}
              className={`cl-pip${i < lit ? ' is-on' : ''}`}
              x={912 + i * 22}
              y="508"
              width="18"
              height="3"
            />
          ))}
          <text
            x="960"
            y="540"
            textAnchor="middle"
            fontSize="15"
            fontWeight="600"
            letterSpacing="5"
            fill="rgba(236,230,216,.62)"
          >
            {stage.toUpperCase()} · {pct}%
          </text>
        </g>

        <rect className="cl-flash" width="1920" height="1080" fill="#fff3d4" />
      </svg>
    </div>
  );
}

/** The road to an away ground: the bus pulls out under the dark, their stadium's name comes up, and he is there. */
function TravelCard({
  travel,
  onDone,
}: {
  travel: { stadium: string; fixture: string; id: number };
  onDone: () => void;
}) {
  useEffect(() => {
    const t = window.setTimeout(onDone, 3600);
    return () => window.clearTimeout(t);
  }, [travel, onDone]);
  return (
    <div key={travel.id} className="day-card travel-card" role="status" aria-live="polite">
      <div className="day-card__night">On the road</div>
      <div className="day-card__next">
        <span>{travel.stadium}</span>
        <i aria-hidden />
        <b>Away day</b>
      </div>
      {travel.fixture && <div className="travel-card__fixture">{travel.fixture}</div>}
    </div>
  );
}

/**
 * Overnight between two club days (store.dayTransition): "MONDAY NIGHT" fades to "WEDNESDAY 14:30 · TRAINING DAY"
 * in about 1.2 s; a click or any key skips it.
 */
function DayTransitionCard() {
  const card = useStore((st) => st.dayTransition);
  const clear = useStore((st) => st.clearDayTransition);
  useEffect(() => {
    if (!card) return;
    const t = window.setTimeout(clear, 1250);
    const skip = () => clear();
    window.addEventListener('keydown', skip, { once: true });
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', skip);
    };
  }, [card, clear]);
  if (!card) return null;
  return (
    <div key={card.id} className="day-card" onClick={clear} role="status" aria-live="polite">
      <div className="day-card__night">{card.night}</div>
      <div className="day-card__next">
        <span>{card.next}</span>
        <i aria-hidden />
        <b>{card.label}</b>
      </div>
    </div>
  );
}
