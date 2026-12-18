// Implements SPEC §7.1, §11.0 Global Shell and Router
import React, { Suspense, useEffect } from 'react';
import { useStore } from './state/store';
import { TitleScreen } from './ui/screens/TitleScreen';
import { Toast } from './ui/components/Toast';
import { TopBar } from './ui/components/TopBar';
import { TutorialCoachMark } from './ui/components/TutorialCoachMark';
import { FpsCounter } from './ui/components/FpsCounter';
import { applySettingsToDom } from './state/settings';
import { audioEngine } from './audio/engine';
import { ErrorBoundary } from './ui/components/ErrorBoundary';

const lazy = <M, K extends keyof M & string>(load: () => Promise<M>, key: K) =>
  React.lazy(() => load().then((m) => ({ default: m[key] as React.ComponentType<any> })));

const DevGalleryScreen = lazy(() => import('./ui/screens/DevGalleryScreen'), 'DevGalleryScreen');
const NewGameScreen = lazy(() => import('./ui/screens/NewGameScreen'), 'NewGameScreen');
const BoardMeetingScreen = lazy(
  () => import('./ui/screens/BoardMeetingScreen'),
  'BoardMeetingScreen',
);
const MatchScreen = lazy(() => import('./ui/screens/MatchScreen'), 'MatchScreen');
const SeasonEndScreen = lazy(() => import('./ui/screens/SeasonEndScreen'), 'SeasonEndScreen');
const SackedScreen = lazy(() => import('./ui/screens/SackedScreen'), 'SackedScreen');
const PlayerProfileModal = lazy(
  () => import('./ui/screens/PlayerProfileModal'),
  'PlayerProfileModal',
);
const ConversationModal = lazy(() => import('./ui/screens/ConversationModal'), 'ConversationModal');
const SettingsModal = lazy(() => import('./ui/screens/SettingsModal'), 'SettingsModal');
const CreditsModal = lazy(() => import('./ui/screens/CreditsModal'), 'CreditsModal');
const LoadGameModal = lazy(() => import('./ui/screens/LoadGameModal'), 'LoadGameModal');
const ClubSpacesCanvas = lazy(() => import('./club3d/ClubSpacesCanvas'), 'ClubSpacesCanvas');
type ClubWorldMode = 'title' | 'held' | 'club';

/** Screens with their own full window and no club world under them. */
const FULL_SCREEN = new Set(['devGallery', 'match', 'seasonEnd', 'sacked']);

export const App: React.FC = () => {
  const screen = useStore((state) => state.screen);
  const setScreen = useStore((state) => state.setScreen);
  const isSettingsOpen = useStore((state) => state.isSettingsOpen);
  const isCreditsOpen = useStore((state) => state.isCreditsOpen);
  const isLoadGameOpen = useStore((state) => state.isLoadGameOpen);
  const closeModal = useStore((state) => state.closeModal);
  const closeLoadGame = useStore((state) => state.closeLoadGame);
  const selectedPlayerId = useStore((state) => state.selectedPlayerId);
  const autosaveChecked = useStore((state) => state.autosaveChecked);
  const settings = useStore((state) => state.settings);

  // Apply initial visual settings (contrast, motion, text size)
  useEffect(() => {
    applySettingsToDom(settings);
    audioEngine.ensureContext();
    audioEngine.updateSettings(settings);
  }, [settings]);

  // Club prefetch is deferred until the 3D title backdrop is drawn (or Phase 1 club warm-up finishes)
  // inside ClubSpacesCanvas.tsx, so background downloads never starve the title or initial club room.

  // Global Audio & Music Lifecycle (SPEC §17.2)
  useEffect(() => {
    if (screen === 'title') {
      audioEngine.playMusic('title_theme');
    } else if (screen === 'match') {
      audioEngine.stopMusic();
    } else if (screen === 'seasonEnd') {
      audioEngine.playMusic('season_end');
    } else {
      audioEngine.playMusic('menu_loop');
    }
  }, [screen]);

  // A soft click under every button press (synth blip, ui sounds have no files: §19.7).
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = (e.target as HTMLElement | null)?.closest('button, [role="button"], a');
      if (el && !(el as HTMLButtonElement).disabled) void audioEngine.playSfx('ui_click', { volume: 0.5 });
    };
    window.addEventListener('click', onClick, true);
    return () => window.removeEventListener('click', onClick, true);
  }, []);

  // Global Keyboard Navigation (SPEC §11.0)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if user is inside a form input
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement).tagName)) {
        return;
      }

      if (e.key === 'Escape') {
        if (selectedPlayerId) {
          useStore.setState({ selectedPlayerId: null });
        } else if (isLoadGameOpen) {
          e.preventDefault();
          closeLoadGame();
        } else if (isSettingsOpen || isCreditsOpen) {
          e.preventDefault();
          closeModal();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSettingsOpen, isCreditsOpen, selectedPlayerId, closeModal]);

  // The club world (club3d/ClubSpacesCanvas.tsx) is one scene from the title on: the title's backdrop, then kept
  // alive (not drawn) under New game and the board meeting while it finishes loading, then the game. It sits first in
  // the same wrapper on all of those screens, so React keeps it instead of building it again.
  const worldMode: ClubWorldMode | null =
    screen === 'title'
      ? 'title'
      : screen === 'newGame' || screen === 'boardMeeting'
        ? 'held'
        : FULL_SCREEN.has(screen)
          ? null
          : 'club';
  // The title waits for the save's club colours before building the world (the rooms are tinted as they load).
  const world =
    worldMode && (worldMode !== 'title' || autosaveChecked) ? (
      <ErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <ClubSpacesCanvas mode={worldMode} />
        </Suspense>
      </ErrorBoundary>
    ) : null;

  const modals = (
    <>
      <SettingsModal />
      <CreditsModal />
    </>
  );

  let page: React.ReactNode;
  if (screen === 'title') {
    page = (
      <>
        <TitleScreen />
        <LoadGameModal />
        {modals}
      </>
    );
  } else if (screen === 'devGallery') {
    page = (
      <>
        <DevGalleryScreen onBackToTitle={() => setScreen('title')} />
        {modals}
      </>
    );
  } else if (screen === 'newGame' || screen === 'boardMeeting') {
    // Full-window 2D screens over the held world.
    page = (
      <>
        <div style={{ position: 'relative', zIndex: 1 }}>
          {screen === 'newGame' ? <NewGameScreen /> : <BoardMeetingScreen />}
        </div>
        {modals}
      </>
    );
  } else if (screen === 'match') {
    page = (
      <>
        <MatchScreen />
        <TutorialCoachMark />
        {modals}
      </>
    );
  } else if (screen === 'seasonEnd') {
    page = (
      <>
        <SeasonEndScreen />
        {modals}
      </>
    );
  } else if (screen === 'sacked') {
    page = (
      <>
        <SackedScreen />
        {modals}
      </>
    );
  } else {
    // The club world: each management screen laid on its surface (club3d/liveSurfaces.ts), the HUD on top (§11.25.3).
    page = (
      <>
        <TopBar />
        {selectedPlayerId && (
          <PlayerProfileModal
            playerId={selectedPlayerId}
            onClose={() => useStore.setState({ selectedPlayerId: null })}
          />
        )}
        <TutorialCoachMark />
        <ConversationModal />
        <LoadGameModal />
        {modals}
      </>
    );
  }

  return (
    <div className="app-shell">
      {world}
      <Suspense fallback={null}>{page}</Suspense>
      <Toast />
      <FpsCounter />
    </div>
  );
};
