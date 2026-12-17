// SPEC §11.25 React Canvas integration — GTA-style immersive 3D world
import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { useStore } from '../state/store';
import { ClubScene } from './ClubScene';
import type { Hotspot } from './types';
import type { ScreenRect } from './tableMode';
import type { PawnRef, ProjectedPawnLabel } from './surfaces/TacticsTable3D';
import { SurfacePanel, hasSurfacePanel } from './SurfacePanel';
import { isSurfaceScreen } from './liveSurfaces';
import { prefetchClub, onClubDownload } from './clubAssets';
import { setClubLoading } from '../state/clubLoading';
import { setTitleScene, setTitleReady } from './titleLink';
import type { TitleClub } from './titleLook';
import { CLUBS_DATA } from '../core/world/clubs.data';
import { ENABLE_TOWN_DRIVING } from '../config/constants';
import { resolveQuality } from '../render3d/quality';
import { perfMark } from '../dev/perfMark';

/**
 * title: the backdrop of the title menu (ClubScene.startTitle). held: kept alive but not drawn under a full-screen 2D
 * screen (new game, board meeting), so the club goes on loading and needs no loading screen after. club: the game.
 */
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
  const [driveHud, setDriveHud] = useState<{
    driving: boolean;
    speedKmh: number;
    hoodCam: boolean;
    fastTravelOpen: boolean;
    room: string;
  }>({ driving: false, speedKmh: 0, hoodCam: false, fastTravelOpen: false, room: 'office' });
  const [focusedHotspot, setFocusedHotspot] = useState<Hotspot | null>(null);
  const [tableSettled, setTableSettled] = useState(false);
  const [tactics3DMode, setTactics3DMode] = useState(true);
  const [selectedPawn, setSelectedPawn] = useState<PawnRef | null>(null);
  const [pawnLabels, setPawnLabels] = useState<ProjectedPawnLabel[]>([]);
  const onBoardRect = useCallback((r: ScreenRect | null) => sceneRef.current?.setTableRect(r), []);
  const exitTable = useCallback(() => sceneRef.current?.exitFocus(), []);
  const toggleTactics3D = useCallback((on: boolean) => {
    setTactics3DMode(on);
    sceneRef.current?.setTactics3DMode(on);
  }, []);
  const atTable = focusedHotspot?.surfaceId === 'screen_table';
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
    }, 500);
    return () => clearTimeout(t);
  }, [ready]);

  useEffect(() => {
    if (!containerRef.current) return;

    const quality = resolveQuality(useStore.getState().settings.quality);
    const scene = new ClubScene(containerRef.current, quality, modeRef.current === 'title');
    sceneRef.current = scene;
    scene.setFreeRoam(true);
    // Dev captures inspect the scene (tools/dev/capture.mjs).
    if ((import.meta as { env?: { DEV?: boolean } }).env?.DEV)
      (window as unknown as { __club3d?: ClubScene }).__club3d = scene;

    scene.setOnHotspotClick((_hotspotId, targetScreen) => {
      if (!targetScreen) return;
      // Using the surface of the screen that is already current re-opens it (after Esc).
      if (targetScreen === useStore.getState().screen) scene.openScreen(targetScreen, false);
      else setScreen(targetScreen as any);
    });

    scene.setOnSurfaceInfo(setSurface);
    scene.setOnWarmProgress(setWarmth);

    scene.setOnInteractionPromptChange((p) => {
      setPrompt(p);
    });
    scene.setOnStewardBanner(setStewardLine);
    scene.setOnDriveHudChange(setDriveHud);
    scene.setOnLocationChange((loc) => useStore.getState().updateLastLocation(loc));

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
    window.addEventListener('club3d:reopen', reopen);
    window.addEventListener('club3d:restore-location', restore);
    window.addEventListener('club3d:squad-select', onSquadSelect);
    return () => {
      window.removeEventListener('club3d:reopen', reopen);
      window.removeEventListener('club3d:restore-location', restore);
      window.removeEventListener('club3d:squad-select', onSquadSelect);
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement).tagName)) {
        return;
      }
      if (e.key === 'Escape' && focusedHotspot && !e.defaultPrevented) {
        sceneRef.current?.exitFocus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [focusedHotspot]);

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
        const urlDrive = p.get('drive');
        // Dev/capture: ?beat=monday_morning|wednesday_afternoon|friday_evening|matchday (§11.25.6).
        const urlBeat = p.get('beat');
        if (
          urlBeat === 'monday_morning' ||
          urlBeat === 'wednesday_afternoon' ||
          urlBeat === 'friday_evening' ||
          urlBeat === 'matchday'
        ) {
          sceneRef.current.timeOfDayController.setBeat(urlBeat, true);
        }
        if (urlArrival === 'bus') {
          sceneRef.current.playMatchdayBusArrival(!!settings?.reduceMotion);
          return;
        }
        if (urlRoom) {
          sceneRef.current.goToRoom(urlRoom as any, false);
          if (urlDrive === '1' && urlRoom === 'town') {
            setTimeout(() => sceneRef.current?.enterCar(), 1200);
          }
          if (urlFocus) sceneRef.current.focusById(urlFocus);
          return;
        }
        if (urlFocus) {
          sceneRef.current.goToScreen(screen, false);
          sceneRef.current.focusById(urlFocus);
          return;
        }
      }
      // Entering club from Title Screen on 'hub': endTitle() already placed the coach at lastLocation / home / Matchday Bus!
      if (prevMode === 'title' && screen === 'hub') return;
      // Right after finishing the initial Board Meeting in a New Game, wake up at Home so the manager drives to the club!
      if (
        ENABLE_TOWN_DRIVING &&
        prevScreen === 'boardMeeting' &&
        screen === 'hub' &&
        !useStore.getState().gameState?.lastLocation
      ) {
        sceneRef.current.goToRoom('home', false);
        return;
      }
      // Toggling settings while already in club should never teleport the manager away from where they're roaming.
      if (prevMode === mode && prevScreen === screen) return;

      const walksEnabled = settings?.reduceMotion ? false : true;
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
            `${l.key}:${l.x.toFixed(0)},${l.y.toFixed(0)},${l.selected ? 1 : 0}${l.hovered ? 1 : 0}${l.dragging ? 1 : 0}${l.isDropTarget ? 1 : 0}`,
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
            const isBench = l.kind === 'bench';
            const showBenchPos =
              !isBench || l.hovered || l.selected || l.dragging || l.isDropTarget;
            return (
              <div
                key={l.key}
                style={{
                  position: 'absolute',
                  left: l.x,
                  top: l.y,
                  transform: 'translate(-50%, -125%)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: isBench ? '3px' : '4px',
                  padding: isBench ? '1px 4px' : '2px 7px',
                  borderRadius: '3px',
                  background:
                    l.dragging || l.selected || l.isDropTarget
                      ? 'rgba(242, 183, 5, 0.94)'
                      : l.hovered
                        ? 'rgba(20, 28, 42, 0.95)'
                        : 'rgba(10, 14, 22, 0.82)',
                  color: l.dragging || l.selected || l.isDropTarget ? '#0B0F16' : '#F3F6FB',
                  border:
                    l.dragging || l.selected || l.isDropTarget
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
                    background:
                      l.dragging || l.selected || l.isDropTarget
                        ? 'rgba(0,0,0,0.16)'
                        : 'rgba(255,255,255,0.12)',
                  }}
                >
                  {l.ovr}
                </span>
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

      {mode === 'club' && !loadingGone && (
        <div
          className={`club-loading${ready ? ' is-done' : ''}`}
          aria-busy={!ready}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(
            (ready ? 1 : Math.max(warmth, 0.35 * download + 0.65 * warmth)) * 100,
          )}
        >
          <div className="club-loading__logo">TOUCHLINE</div>
          <div className="club-loading__track">
            <div
              className="club-loading__bar"
              style={{
                transform: `scaleX(${ready ? 1 : Math.max(warmth, 0.35 * download + 0.65 * warmth)})`,
              }}
            />
          </div>
          <div className="club-loading__club">
            {gameState ? gameState.clubs[gameState.userClubId]?.name : ''}
          </div>
        </div>
      )}

      {/* Interaction HUD: quiet, in the room's own voice (5 Dec, with the top bar: no glowing boxes). */}
      {mode === 'club' && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 60, pointerEvents: 'none' }}>
          {prompt && !focusedHotspot && <WorldPrompt text={prompt} />}
          {stewardLine && !focusedHotspot && (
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
                fontSize: '13.5px',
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

          {/* Driving HUD: crisp tabular speedometer + minimal key strip when behind the wheel in Port Calloway */}
          {ENABLE_TOWN_DRIVING && driveHud.driving && !focusedHotspot && (
            <div
              style={{
                position: 'absolute',
                bottom: '22px',
                left: '24px',
                display: 'flex',
                alignItems: 'center',
                gap: '14px',
                background: 'rgba(10, 14, 22, 0.86)',
                borderLeft: '3px solid var(--club-secondary, #F2B705)',
                color: '#F3F6FB',
                padding: '9px 16px',
                borderRadius: '3px',
                fontFamily: "'Barlow Condensed', sans-serif",
                boxShadow: '0 6px 22px rgba(0, 0, 0, 0.45)',
              }}
            >
              <div
                style={{ display: 'flex', alignItems: 'baseline', gap: '4px', minWidth: '72px' }}
              >
                <span
                  style={{
                    fontSize: '28px',
                    fontWeight: 800,
                    fontVariantNumeric: 'tabular-nums',
                    lineHeight: 1,
                  }}
                >
                  {driveHud.speedKmh}
                </span>
                <span style={{ fontSize: '12px', opacity: 0.7, letterSpacing: '0.06em' }}>
                  KM/H
                </span>
              </div>
              <div
                style={{
                  fontSize: '13px',
                  fontFamily: 'Inter, sans-serif',
                  opacity: 0.85,
                  letterSpacing: '0.01em',
                }}
              >
                W/S Drive · A/D Steer · Space Brake · C {driveHud.hoodCam ? 'Chase' : 'Hood'} · H
                Horn · E Step Out · Tab Fast Travel
              </div>
            </div>
          )}

          {/* Quiet Fast Travel hint & clickable menu when at Home, in Port Calloway Town, or Stadium Exterior */}
          {ENABLE_TOWN_DRIVING &&
            !focusedHotspot &&
            (driveHud.room === 'home' ||
              driveHud.room === 'town' ||
              driveHud.room === 'exterior') && (
              <div
                style={{ position: 'absolute', top: '68px', right: '20px', pointerEvents: 'auto' }}
              >
                <button
                  type="button"
                  onClick={() => sceneRef.current?.setFastTravelOpen(!driveHud.fastTravelOpen)}
                  style={{
                    background: 'rgba(10, 14, 22, 0.82)',
                    border: '1px solid rgba(255, 255, 255, 0.16)',
                    color: '#F3F6FB',
                    padding: '6px 12px',
                    borderRadius: '3px',
                    fontFamily: "'Barlow Condensed', sans-serif",
                    fontSize: '13px',
                    letterSpacing: '0.06em',
                    cursor: 'pointer',
                  }}
                >
                  TAB · FAST TRAVEL
                </button>
                {driveHud.fastTravelOpen && (
                  <div
                    style={{
                      marginTop: '6px',
                      background: 'rgba(10, 14, 22, 0.94)',
                      border: '1px solid rgba(255, 255, 255, 0.16)',
                      borderRadius: '4px',
                      padding: '8px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '5px',
                      minWidth: '210px',
                      boxShadow: '0 10px 28px rgba(0, 0, 0, 0.55)',
                    }}
                  >
                    {(
                      [
                        ['home', "Manager's House"],
                        ['stadium', 'The Lanternworks Stadium'],
                        ['pub', 'The Anchor & Whistle Pub'],
                        ['shop', 'High Street Club Shop'],
                        ['cafe', 'The Quay Coffee House'],
                      ] as const
                    ).map(([dest, label]) => (
                      <button
                        key={dest}
                        type="button"
                        onClick={() => sceneRef.current?.fastTravel(dest)}
                        style={{
                          textAlign: 'left',
                          background: 'rgba(255, 255, 255, 0.06)',
                          border: 'none',
                          color: '#F3F6FB',
                          padding: '7px 10px',
                          borderRadius: '3px',
                          fontFamily: 'Inter, sans-serif',
                          fontSize: '13px',
                          cursor: 'pointer',
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

          {/* Controls: shown for the first minute in the club, then faded; H brings them back. */}
          {!focusedHotspot && !driveHud.driving && <ControlsHint />}
        </div>
      )}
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
  const m = /^\[([^\]]+)\]\s*·\s*(.*)$/.exec(text);
  const key = m ? m[1]! : 'E';
  const label = m ? m[2]! : text;
  return (
    <div
      className="world-chip world-prompt"
      style={{ position: 'absolute', bottom: 92, left: '50%', transform: 'translateX(-50%)' }}
    >
      <Keycap k={key === 'W/A/S/D' ? 'WASD' : key} />
      <span>{label}</span>
    </div>
  );
};

const CONTROLS_MS = 60_000;

/** The controls, for the first minute of a session in the club; then they fade, and H toggles them. */
const ControlsHint: React.FC = () => {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setShown(false), CONTROLS_MS);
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
      clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, []);
  const items: [string, string][] = [
    ['WASD', 'Walk'],
    ['Shift', 'Run'],
    ['Click', 'Look'],
    ['Wheel', 'Zoom'],
    ['E', 'Use'],
    ['Esc', 'Cursor'],
  ];
  return (
    <div
      className="world-controls"
      style={{
        position: 'absolute',
        bottom: 26,
        left: '50%',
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
  );
};
