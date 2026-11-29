// A management screen laid on a live surface (SPEC §11.25.3, liveSurfaces.ts): a DOM panel at the surface's aspect,
// placed under the top bar, whose rect the scene uses to put the surface exactly beneath it. It fades in once the
// camera has settled. Rooms without the surface mesh yet show the same panel centred over the room.
import React, { Suspense, lazy, useEffect, useRef } from 'react';
import type { ScreenRect } from './tableMode';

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

/** Top bar height plus breathing room, and the side and bottom margins the room shows through. */
const TOP = 56 + 18;
const SIDE = 28;
const BOTTOM = 44; // room for the "Esc · back" chip

interface Props {
  screen: string;
  aspect: number;
  laid: boolean;
  settled: boolean;
  onRect: (r: ScreenRect | null) => void;
  onExit: () => void;
}

export const SurfacePanel: React.FC<Props> = ({ screen, aspect, laid, settled, onRect, onExit }) => {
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
  const width = `min(calc(100vw - ${SIDE * 2}px), calc((100vh - ${TOP + BOTTOM}px) * ${aspect.toFixed(4)}))`;

  return (
    <div
      style={{
        position: 'fixed',
        inset: `${TOP}px ${SIDE}px ${BOTTOM}px`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        pointerEvents: 'none',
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
          borderRadius: laid ? '3px' : '6px',
          // On a surface the room is the frame; centred over a room, a soft edge lifts it off the scene.
          boxShadow: laid
            ? '0 0 0 1px rgba(255,255,255,0.06), 0 0 24px rgba(0,0,0,0.35)'
            : '0 0 0 1px rgba(255,255,255,0.1), 0 18px 48px rgba(0,0,0,0.6)',
          opacity: settled ? 1 : 0,
          transform: settled ? 'none' : 'translateY(6px)',
          transition: 'opacity 220ms ease, transform 220ms ease',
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
          bottom: `-${BOTTOM - 8}px`,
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
