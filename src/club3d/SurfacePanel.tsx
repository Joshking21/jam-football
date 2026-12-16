// A management screen laid on a live surface (SPEC §11.25.3, liveSurfaces.ts): a DOM panel at the surface's aspect,
// placed under the top bar, whose rect the scene uses to put the surface exactly beneath it. It fades in once the
// camera has settled. Rooms without the surface mesh yet show the same panel centred over the room.
import React, { Suspense, lazy, useEffect, useRef } from 'react';
import type { ScreenRect } from './tableMode';
import { SCREEN_SURFACES } from './liveSurfaces';
import { TabletDock } from '../ui/components/TopBar';

const lazyScreen = <M,>(load: () => Promise<M>, key: keyof M) =>
  lazy(() => load().then((m) => ({ default: m[key] as unknown as React.ComponentType })));

const SCREENS: Record<string, React.LazyExoticComponent<React.ComponentType>> = {
  hub: lazyScreen(() => import('../ui/screens/HubScreen'), 'HubScreen'),
  inbox: lazyScreen(() => import('../ui/screens/InboxScreen'), 'InboxScreen'),
  club: lazyScreen(() => import('../ui/screens/ClubScreen'), 'ClubScreen'),
  transfers: lazyScreen(() => import('../ui/screens/TransfersScreen'), 'TransfersScreen'),
  league: lazyScreen(() => import('../ui/screens/LeagueScreen'), 'LeagueScreen'),
  fixtures: lazyScreen(() => import('../ui/screens/FixturesScreen'), 'FixturesScreen'),
  weekSummary: lazyScreen(() => import('../ui/screens/WeekSummaryScreen'), 'WeekSummaryScreen'),
  squad: lazyScreen(() => import('../ui/screens/SquadScreen'), 'SquadScreen'),
  preMatch: lazyScreen(() => import('../ui/screens/PreMatchScreen'), 'PreMatchScreen'),
  fullTime: lazyScreen(() => import('../ui/screens/PostMatchScreen'), 'PostMatchScreen'),
  training: lazyScreen(() => import('../ui/screens/TrainingScreen'), 'TrainingScreen'),
};

let reporters = 0;
let lastReporter = 0;

export function hasSurfacePanel(screen: string): boolean {
  return screen in SCREENS;
}

/** Room for the score bug (top-left) and Continue (bottom-right, TopBar.tsx); the room shows through the margins. */
const TOP = 66;
const SIDE = 28;
const BOTTOM = 80; // Continue bottom-right, the "Esc · back" chip bottom-centre

interface Props {
  screen: string;
  aspect: number;
  laid: boolean;
  settled: boolean;
  onRect: (r: ScreenRect | null) => void;
  onExit: () => void;
}

export const SurfacePanel: React.FC<Props> = ({
  screen,
  aspect,
  laid,
  settled,
  onRect,
  onExit,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const Screen = SCREENS[screen];

  // Report where the panel sits every frame (cheap), so the camera follows window resizes exactly.
  useEffect(() => {
    const me = ++reporters;
    let raf = 0;
    let last = '';
    const tick = () => {
      const el = ref.current;
      if (el) {
        const r = el.getBoundingClientRect();
        const key = `${r.x.toFixed(1)},${r.y.toFixed(1)},${r.width.toFixed(1)},${r.height.toFixed(1)}`;
        if (key !== last) {
          last = key;
          lastReporter = me;
          onRect({ x: r.x, y: r.y, w: r.width, h: r.height });
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      // Only the panel that reported last clears the rect (a remount may already have reported a new one).
      if (lastReporter === me) onRect(null);
    };
  }, [onRect]);

  if (!Screen) return null;
  // On the desk the screens are the coach's tablet: wider margins let its bezel and the desk round it show, and the
  // glass gets the room's light (the user, 5 Dec: "blend with the desk... look authentic").
  const surfaceId = SCREEN_SURFACES[screen]?.surfaceId;
  const tablet = surfaceId === 'screen_desk' && laid;
  const wallTv = surfaceId === 'screen_tv' && laid;
  const isTraining3D = screen === 'training';
  const isSquad3D = screen === 'squad';
  const boardSurface =
    (surfaceId === 'screen_squad_board' ||
      surfaceId === 'screen_brief_board' ||
      surfaceId === 'screen_week_board') &&
    laid;
  const top = tablet ? `calc(${TOP}px + 3.5vh)` : `${TOP}px`;
  const side = tablet ? `max(${SIDE}px, 7vw)` : `${SIDE}px`;
  const bottom = tablet ? `calc(${BOTTOM}px + 2.5vh)` : `${BOTTOM}px`;
  const width = `min(calc(100vw - 2 * ${side}), calc((100vh - ${top} - ${bottom}) * ${aspect.toFixed(4)}))`;

  // Live 3D Training Pitch dock: keeps the top ~34% panoramic pitch & rondo drill open and live.
  if (isTraining3D) {
    return (
      <div
        style={{
          position: 'fixed',
          inset: 0,
          pointerEvents: 'none',
          zIndex: 50,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'flex-end',
          alignItems: 'center',
          padding: '0 12px 62px 12px',
        }}
      >
        <div
          style={{
            position: 'absolute',
            top: 20,
            left: 375,
            pointerEvents: 'none',
            opacity: settled ? 0.92 : 0,
            transition: 'opacity 220ms ease',
            background: 'rgba(8, 12, 18, 0.72)',
            borderLeft: '3px solid var(--club-secondary, #F2B705)',
            color: '#E9ECEA',
            padding: '6px 12px',
            borderRadius: '3px',
            fontFamily: "var(--font-head, 'Barlow Condensed', sans-serif)",
            fontSize: '12px',
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
          }}
        >
          Live Session · Pitch 1 Rondo
        </div>
        <div
          ref={ref}
          className="surface-panel"
          style={{
            position: 'relative',
            width: 'min(calc(100vw - 24px), 1260px)',
            height: 'min(58vh, 520px)',
            background: 'rgba(11, 15, 22, 0.92)',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            borderRadius: '6px',
            boxShadow: '0 0 0 1px rgba(255,255,255,0.12), 0 18px 48px rgba(0,0,0,0.6)',
            opacity: settled ? 1 : 0,
            transform: settled ? 'translateY(0)' : 'translateY(14px)',
            transition:
              'opacity 220ms cubic-bezier(0.22, 1, 0.36, 1), transform 240ms cubic-bezier(0.22, 1, 0.36, 1)',
            pointerEvents: settled ? 'auto' : 'none',
          }}
        >
          <Suspense fallback={null}>
            <Screen />
          </Suspense>
        </div>
        <button
          type="button"
          onClick={onExit}
          style={{
            position: 'absolute',
            bottom: 18,
            left: '50%',
            transform: 'translateX(-50%)',
            pointerEvents: settled ? 'auto' : 'none',
            opacity: settled ? 0.85 : 0,
            transition: 'opacity 220ms ease',
            background: 'rgba(8, 10, 14, 0.8)',
            border: '1px solid rgba(255,255,255,0.14)',
            borderRadius: '4px',
            padding: '5px 12px',
            color: '#E9ECEA',
            fontFamily: "var(--font-head, 'Barlow Condensed', sans-serif)",
            fontSize: '12px',
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <kbd
            style={{
              background: 'rgba(255,255,255,0.12)',
              borderRadius: '3px',
              padding: '1px 5px',
              fontSize: '10px',
              fontFamily: 'inherit',
            }}
          >
            Esc
          </kbd>
          Back to training ground
        </button>
      </div>
    );
  }

  // Live 3D Squad Player Showcase dock: keeps the left ~30% open for the live 3D player in front of the lockers.
  if (isSquad3D) {
    return (
      <div
        style={{
          position: 'fixed',
          inset: 0,
          pointerEvents: 'none',
          zIndex: 50,
          display: 'flex',
          alignItems: 'stretch',
          justifyContent: 'flex-end',
          padding: `${TOP}px 22px 62px 30vw`,
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: '15vw',
            bottom: 72,
            transform: 'translateX(-50%)',
            pointerEvents: 'none',
            opacity: settled ? 0.82 : 0,
            transition: 'opacity 220ms ease',
            background: 'rgba(8, 12, 18, 0.72)',
            border: '1px solid rgba(255,255,255,0.12)',
            color: '#D8E0EA',
            padding: '4px 12px',
            borderRadius: '999px',
            fontFamily: "var(--font-head, 'Barlow Condensed', sans-serif)",
            fontSize: '11px',
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            whiteSpace: 'nowrap',
          }}
        >
          Drag player to rotate
        </div>
        <div
          ref={ref}
          className="surface-panel"
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            background: 'rgba(11, 15, 22, 0.92)',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            borderRadius: '6px',
            boxShadow: '0 0 0 1px rgba(255,255,255,0.12), 0 18px 48px rgba(0,0,0,0.6)',
            opacity: settled ? 1 : 0,
            transform: settled ? 'translateX(0)' : 'translateX(14px)',
            transition:
              'opacity 220ms cubic-bezier(0.22, 1, 0.36, 1), transform 240ms cubic-bezier(0.22, 1, 0.36, 1)',
            pointerEvents: settled ? 'auto' : 'none',
          }}
        >
          <Suspense fallback={null}>
            <Screen />
          </Suspense>
        </div>
        <button
          type="button"
          onClick={onExit}
          style={{
            position: 'absolute',
            bottom: 18,
            left: '50%',
            transform: 'translateX(-50%)',
            pointerEvents: settled ? 'auto' : 'none',
            opacity: settled ? 0.85 : 0,
            transition: 'opacity 220ms ease',
            background: 'rgba(8, 10, 14, 0.8)',
            border: '1px solid rgba(255,255,255,0.14)',
            borderRadius: '4px',
            padding: '5px 12px',
            color: '#E9ECEA',
            fontFamily: "var(--font-head, 'Barlow Condensed', sans-serif)",
            fontSize: '12px',
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <kbd
            style={{
              background: 'rgba(255,255,255,0.12)',
              borderRadius: '3px',
              padding: '1px 5px',
              fontSize: '10px',
              fontFamily: 'inherit',
            }}
          >
            Esc
          </kbd>
          Back to dressing room
        </button>
      </div>
    );
  }

  return (
    <div
      onClick={(e) => {
        // Clicking the live 3D room margin outside the screen steps smoothly back into free roam.
        if (settled && e.target === e.currentTarget) onExit();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        padding: `${top} ${side} ${bottom}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        pointerEvents: settled ? 'auto' : 'none',
        background: settled
          ? 'radial-gradient(ellipse 72% 72% at 50% 50%, rgba(5, 8, 14, 0) 48%, rgba(5, 8, 14, 0.36) 100%)'
          : 'none',
        transition: 'background 240ms ease',
        zIndex: 50,
      }}
    >
      <div
        ref={ref}
        className="surface-panel"
        style={{
          position: 'relative',
          width,
          aspectRatio: `${aspect}`,
          background: 'var(--bg, #0B0F16)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          // A tablet's display has softly rounded corners (about 1% of its width); the bezel round it is real 3D.
          borderRadius: tablet ? '0.9% / 1.45%' : laid ? '3px' : '6px',
          // On a surface the room is the frame; centred over a room, a soft edge lifts it off the scene.
          boxShadow: tablet
            ? 'none'
            : laid
              ? '0 0 0 1px rgba(255,255,255,0.08), 0 0 28px rgba(0,0,0,0.4)'
              : '0 0 0 1px rgba(255,255,255,0.12), 0 20px 52px rgba(0,0,0,0.62)',
          opacity: settled ? 1 : 0,
          transform: settled ? 'scale(1) translateY(0)' : 'scale(0.985) translateY(5px)',
          transition:
            'opacity 200ms cubic-bezier(0.22, 1, 0.36, 1), transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
          pointerEvents: settled ? 'auto' : 'none',
        }}
      >
        <Suspense fallback={null}>
          <Screen />
        </Suspense>
        {/* The tablet's own app dock: the club's tabs live in the device at the desk. */}
        {tablet && <TabletDock />}
        {tablet && (
          // The glass: a faint sheen across it, the banker's lamp warming the far right corner, the display's edge
          // a touch darker where it meets the bezel. Never takes a click.
          <div
            aria-hidden
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              borderRadius: 'inherit',
              background:
                'radial-gradient(ellipse 60% 70% at 92% 4%, rgba(255,196,128,0.09), rgba(255,196,128,0) 70%),' +
                'linear-gradient(118deg, rgba(255,255,255,0.05) 0%, rgba(255,255,255,0.018) 30%, rgba(255,255,255,0) 46%)',
              boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.55), inset 0 0 22px rgba(0,0,0,0.3)',
              zIndex: 5,
            }}
          />
        )}
        {wallTv && (
          // Subtle anti-glare glass reflection across the wall TV screen.
          <div
            aria-hidden
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              borderRadius: 'inherit',
              background:
                'linear-gradient(125deg, rgba(220,235,255,0.055) 0%, rgba(220,235,255,0.015) 26%, rgba(220,235,255,0) 44%)',
              boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.5), inset 0 0 18px rgba(0,0,0,0.24)',
              zIndex: 5,
            }}
          />
        )}
        {boardSurface && (
          // Overhead room light wash on wall briefing / squad / training boards.
          <div
            aria-hidden
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              borderRadius: 'inherit',
              background:
                'linear-gradient(180deg, rgba(255,248,232,0.045) 0%, rgba(255,248,232,0) 24%, rgba(0,0,0,0.08) 100%)',
              boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.35)',
              zIndex: 5,
            }}
          />
        )}
      </div>
      <button
        type="button"
        onClick={onExit}
        style={{
          position: 'absolute',
          bottom: 18,
          left: '50%',
          transform: 'translateX(-50%)',
          pointerEvents: settled ? 'auto' : 'none',
          opacity: settled ? 0.85 : 0,
          transition: 'opacity 220ms ease',
          background: 'rgba(8, 10, 14, 0.8)',
          border: '1px solid rgba(255,255,255,0.14)',
          borderRadius: '4px',
          color: '#E8ECF2',
          fontFamily: 'var(--font-head)',
          fontWeight: 700,
          fontSize: '12px',
          letterSpacing: '0.1em',
          textTransform: 'uppercase',
          padding: '6px 12px',
          cursor: 'pointer',
        }}
      >
        <span style={{ opacity: 0.6, marginRight: 8 }}>Esc</span>Back to the room
      </button>
    </div>
  );
};
