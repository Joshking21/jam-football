// SPEC §11.25 React Canvas integration — GTA-style immersive 3D world
import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { useStore } from '../state/store';
import { ClubScene } from './ClubScene';
import type { Hotspot } from './types';
import type { ScreenRect } from './tableMode';
import { SurfacePanel, hasSurfacePanel } from './SurfacePanel';
import { isSurfaceScreen } from './liveSurfaces';
import { prefetchClub, onClubDownload } from './clubAssets';
import { setClubLoading } from '../state/clubLoading';

// The live Tactics screen, laid on the office's touchscreen table while the coach looks down at it (§11.25.3)
const TacticsScreen = lazy(() =>
  import('../ui/screens/TacticsScreen').then((m) => ({ default: m.TacticsScreen })),
);

export const ClubSpacesCanvas: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ClubScene | null>(null);
  const [prompt, setPrompt] = useState<string | null>(null);
  const [focusedHotspot, setFocusedHotspot] = useState<Hotspot | null>(null);
  const [tableSettled, setTableSettled] = useState(false);
  const onBoardRect = useCallback((r: ScreenRect | null) => sceneRef.current?.setTableRect(r), []);
  const exitTable = useCallback(() => sceneRef.current?.exitFocus(), []);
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
    void prefetchClub();
    return onClubDownload(setDownload);
  }, []);
  useEffect(() => {
    setClubLoading(!loadingGone);
    return () => setClubLoading(false);
  }, [loadingGone]);
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => setLoadingGone(true), 500);
    return () => clearTimeout(t);
  }, [ready]);

  useEffect(() => {
    if (!containerRef.current) return;

    const scene = new ClubScene(containerRef.current);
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

    scene.setOnTableSettled(setTableSettled);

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
      scene.dispose();
      sceneRef.current = null;
    };
  }, [setScreen]);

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
    window.addEventListener('club3d:reopen', reopen);
    return () => window.removeEventListener('club3d:reopen', reopen);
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

  useEffect(() => {
    if (sceneRef.current) {
      if (typeof window !== 'undefined') {
        const p = new URLSearchParams(window.location.search);
        const urlRoom = p.get('room');
        const urlFocus = p.get('focus');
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
      const walksEnabled = settings?.reduceMotion ? false : true;
      if (isSurfaceScreen(screen)) sceneRef.current.openScreen(screen, walksEnabled);
      else sceneRef.current.goToScreen(screen, walksEnabled);
    }
  }, [screen, settings]);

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

      {atTable && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 50 }}>
          <Suspense fallback={null}>
            <TacticsScreen table={{ settled: tableSettled, onBoardRect, onExit: exitTable }} />
          </Suspense>
        </div>
      )}

      {!loadingGone && (
        <div className={`club-loading${ready ? ' is-done' : ''}`} aria-busy={!ready} role="progressbar"
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((0.6 * download + 0.4 * warmth) * 100)}>
          <div className="club-loading__logo">TOUCHLINE</div>
          <div className="club-loading__track">
            <div className="club-loading__bar" style={{ transform: `scaleX(${0.6 * download + 0.4 * warmth})` }} />
          </div>
          <div className="club-loading__club">
            {gameState ? gameState.clubs[gameState.userClubId]?.name : ''}
          </div>
        </div>
      )}

      {/* Interaction HUD */}
      <div
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 60,
          pointerEvents: 'none',
        }}
      >
        {prompt && !focusedHotspot && (
          <div
            style={{
              position: 'absolute',
              bottom: '72px',
              left: '50%',
              transform: 'translateX(-50%)',
              background: 'rgba(8, 10, 14, 0.92)',
              border: '2px solid #F2B705',
              boxShadow: '0 0 20px rgba(242, 183, 5, 0.4)',
              color: '#FFFFFF',
              padding: '10px 22px',
              fontFamily: 'Barlow Condensed, sans-serif',
              fontWeight: 800,
              fontSize: '18px',
              letterSpacing: '0.12em',
              textTransform: 'uppercase' as const,
              pointerEvents: 'none' as const,
              zIndex: 20,
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
            }}
          >
            <span style={{ color: '#F2B705' }}>INTERACT:</span>
            <span>{prompt}</span>
          </div>
        )}

        {/* Focus mode label (the table has its own way back, under the board) */}
        {focusedHotspot && !atTable && !surface && (
          <div
            style={{
              position: 'absolute',
              top: '20px',
              left: '50%',
              transform: 'translateX(-50%)',
              background: 'rgba(8, 10, 14, 0.85)',
              border: '1px solid rgba(242, 183, 5, 0.5)',
              color: '#F2B705',
              padding: '8px 24px',
              fontFamily: 'Barlow Condensed, sans-serif',
              fontWeight: 700,
              fontSize: '16px',
              letterSpacing: '0.1em',
              textTransform: 'uppercase' as const,
              borderRadius: '4px',
            }}
          >
            {focusedHotspot.name} &middot; <span style={{ color: '#aaa' }}>ESC to exit</span>
          </div>
        )}

        {/* Controls HUD — bottom center */}
        {!focusedHotspot && (
          <div
            style={{
              position: 'absolute',
              bottom: '16px',
              left: '50%',
              transform: 'translateX(-50%)',
              background: 'rgba(7, 12, 24, 0.85)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              borderRadius: '6px',
              color: '#FFFFFF',
              padding: '6px 16px',
              fontFamily: 'Barlow Condensed, sans-serif',
              fontSize: '13px',
              letterSpacing: '0.06em',
              pointerEvents: 'auto' as const,
              display: 'flex',
              alignItems: 'center',
              gap: '14px',
              boxShadow: '0 2px 12px rgba(0, 0, 0, 0.5)',
            }}
          >
            <span>
              <b>WASD / Arrows</b> Move
            </span>
            <span>
              <b>Shift</b> Run
            </span>
            <span>
              <b>Click</b> Mouse look
            </span>
            <span>
              <b>Wheel</b> Zoom
            </span>
            <span>
              <b>E</b> Interact
            </span>
            <span>
              <b>Esc</b> Free cursor
            </span>
          </div>
        )}
      </div>
    </>
  );
};
