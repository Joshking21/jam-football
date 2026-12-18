// The club HUD over the 3D world (SPEC §11.0, §19.6; redesigned 5 Dec with the user: "the header looks so cliché").
// No bar across the top any more. Instead:
//  - a broadcast score bug top-left (crest, where we stand, the balance), in the match graphics' style;
//  - the nine tabs as a rundown that slides down from the top edge (mouse to the top, or Tab), and, at the desk, as
//    the tablet's own app dock (TabletDock, drawn inside the screen by SurfacePanel);
//  - Continue bottom-right; save/load and settings as quiet icons top-right.
// Keys 1-9 still open the tabs from anywhere.
import React, { useEffect, useRef, useState } from 'react';
import { useStore, AppScreen } from '../../state/store';
import { Crest } from './Crest';
import { ContinueButton } from './ContinueButton';
import { ActivityBar } from './ActivityBar';
import { formatMoney } from '../../core/math';
import { Settings, FolderOpen } from 'lucide-react';
import { SCREEN_SURFACES } from '../../club3d/liveSurfaces';
import { useSurfaceFocus } from '../../state/surfaceFocus';

export interface NavTab {
  key: string;
  label: string;
  screen: AppScreen;
  badge?: number;
}

/** Is this screen shown on the coach's tablet at the desk (its tabs then live in the tablet's dock)? */
export function onTablet(screen: string): boolean {
  return SCREEN_SURFACES[screen]?.surfaceId === 'screen_desk';
}

/** The nine tabs and how to open one (shared by the rundown and the tablet dock). */
export function useNavTabs(): { tabs: NavTab[]; open: (s: AppScreen) => void; current: AppScreen } {
  const gameState = useStore((state) => state.gameState);
  const current = useStore((state) => state.screen);
  const setScreen = useStore((state) => state.setScreen);
  const unread = gameState ? gameState.inbox.filter((item) => !item.read).length : 0;
  const tabs: NavTab[] = [
    { key: '1', label: 'Hub', screen: 'hub' },
    { key: '2', label: 'League', screen: 'league' },
    { key: '3', label: 'Fixtures', screen: 'fixtures' },
    { key: '4', label: 'Squad', screen: 'squad' },
    { key: '5', label: 'Tactics', screen: 'tactics' },
    { key: '6', label: 'Training', screen: 'training' },
    { key: '7', label: gameState?.phase === 'TransferWindow' ? 'Transfers' : 'Scouting', screen: 'transfers' },
    { key: '8', label: 'Club', screen: 'club' },
    { key: '9', label: 'Inbox', screen: 'inbox', badge: unread },
  ];
  const open = (target: AppScreen) => {
    if (target === useStore.getState().screen) window.dispatchEvent(new Event('club3d:reopen'));
    else setScreen(target);
  };
  return { tabs, open, current };
}

const Badge: React.FC<{ n: number; on: boolean }> = ({ n, on }) => (
  <span
    style={{
      backgroundColor: on ? 'var(--accent-ink)' : 'var(--accent)',
      color: on ? 'var(--accent)' : 'var(--accent-ink)',
      borderRadius: '10px',
      fontSize: '10px',
      fontWeight: 700,
      padding: '0 5px',
      lineHeight: '15px',
    }}
  >
    {n > 9 ? '9+' : n}
  </span>
);

/** One tab button, in the rundown or the dock. */
const TabButton: React.FC<{ tab: NavTab; active: boolean; onClick: () => void; dock?: boolean }> = ({
  tab,
  active,
  onClick,
  dock,
}) => (
  <button
    type="button"
    onClick={onClick}
    className="hud-tab"
    data-active={active || undefined}
    style={{
      height: dock ? '100%' : '32px',
      padding: dock ? '0 14px' : '0 11px',
      borderRadius: dock ? 0 : 'var(--radius-s)',
      backgroundColor: !dock && active ? 'var(--accent)' : 'transparent',
      color: !dock && active ? 'var(--accent-ink)' : active ? '#FFFFFF' : '#9CA3AF',
      boxShadow: dock && active ? 'inset 0 -2px 0 var(--accent)' : 'none',
      display: 'flex',
      alignItems: 'center',
      gap: '6px',
      fontFamily: 'var(--font-head)',
      fontWeight: 600,
      fontSize: dock ? '13px' : '14px',
      letterSpacing: '0.03em',
      cursor: 'pointer',
      border: 'none',
      whiteSpace: 'nowrap',
    }}
  >
    <span style={{ fontSize: '10px', opacity: 0.55 }}>{tab.key}</span>
    <span>{tab.label}</span>
    {tab.badge !== undefined && tab.badge > 0 && <Badge n={tab.badge} on={!dock && active} />}
  </button>
);

/** The tablet's app dock along the bottom of its screen (SurfacePanel draws it inside the desk screens). */
export const TabletDock: React.FC = () => {
  const { tabs, open, current } = useNavTabs();
  return (
    <nav
      aria-label="Club"
      style={{
        flex: '0 0 40px',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'stretch',
        gap: '2px',
        background: 'rgba(6, 8, 12, 0.94)',
        borderTop: '1px solid rgba(255, 255, 255, 0.07)',
        position: 'relative',
        zIndex: 4,
      }}
    >
      {tabs.map((t) => (
        <TabButton key={t.key} tab={t} active={current === t.screen} onClick={() => open(t.screen)} dock />
      ))}
    </nav>
  );
};

const DAY_TIME: Record<string, { day: string; time: string; title: string }> = {
  monday_morning: { day: 'Mon', time: '09:30', title: 'Monday morning · day 2 of 7' },
  wednesday_afternoon: { day: 'Wed', time: '14:30', title: 'Wednesday afternoon · day 4 of 7' },
  friday_evening: { day: 'Fri', time: '19:00', title: 'Friday evening · day 6 of 7' },
  matchday: { day: 'Sat', time: 'Matchday', title: 'Saturday · matchday' },
};

export const TopBar: React.FC = () => {
  const gameState = useStore((state) => state.gameState);
  const currentScreen = useStore((state) => state.screen);
  const openSettings = useStore((state) => state.openSettings);
  const openLoadGame = useStore((state) => state.openLoadGame);
  const advanceGame = useStore((state) => state.advanceGame);
  const { tabs, open } = useNavTabs();
  const userClub = gameState ? gameState.clubs[gameState.userClubId] : null;
  const clubBeat = useStore((state) => state.clubBeat);
  // Day and time in the club (playtest polish brief §4: "MD 1 · Wed (Day 4/7) · 14:30").
  const dayTime = clubBeat ? DAY_TIME[clubBeat] : null;

  // Where we stand: "Preseason" / "MD 7/18 · 3rd · 14 pts".
  let standing = '';
  if (gameState && userClub) {
    const i = gameState.table.findIndex((r) => r.clubId === userClub.id);
    const pos = i >= 0 ? i + 1 : 1;
    const pts = i >= 0 && gameState.table[i] ? gameState.table[i].pts : 0;
    const sfx = pos % 10 === 1 && pos !== 11 ? 'st' : pos % 10 === 2 && pos !== 12 ? 'nd' : pos % 10 === 3 && pos !== 13 ? 'rd' : 'th';
    const atMatch = currentScreen === 'preMatch' || currentScreen === 'match' || Boolean(gameState.pendingMatch);
    const md = gameState.matchday === 0 && atMatch ? 1 : gameState.matchday;
    // No league position before a ball is kicked: everyone is level on 0.
    standing = md === 0 ? 'Preseason' : `MD ${md}/18 · ${pos}${sfx} · ${pts} pts`;
  }

  // The rundown: hidden until the mouse reaches the top edge or Tab is pressed (with nothing focused); never on the
  // tablet, whose dock has the same tabs. Walking round the club with a desk screen as the current page still gets it.
  const surfaceFocus = useSurfaceFocus();
  const tablet = onTablet(currentScreen) && surfaceFocus;
  const [peek, setPeek] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    setPeek(true);
  };
  const hideSoon = (ms = 450) => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setPeek(false), ms);
  };
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (e.clientY <= 10) show();
    };
    window.addEventListener('mousemove', onMove);
    return () => window.removeEventListener('mousemove', onMove);
  }, []);
  useEffect(() => setPeek(false), [currentScreen]);

  // Keys: 1-9 open tabs; Tab (nothing focused) shows or hides the rundown.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Tab' && (el === document.body || el.tagName === 'CANVAS')) {
        e.preventDefault();
        setPeek((p) => !p);
        return;
      }
      const num = parseInt(e.key, 10);
      if (num >= 1 && num <= 9) {
        const tab = tabs[num - 1];
        if (tab) {
          e.preventDefault();
          open(tab.screen);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tabs]);

  // The match week in the club: Continue steps through the days, then the team talk, then the walk out.
  const stepClubDay = useStore((state) => state.stepClubDay);
  const setScreen = useStore((state) => state.setScreen);
  const clubDay = gameState?.clubDay ?? 'monday_morning';
  const talkGiven = !!gameState && gameState.teamTalkMd === gameState.matchday;
  const weekStep: { label: string; go: () => void } =
    clubDay === 'monday_morning'
      ? { label: 'To Wednesday', go: stepClubDay }
      : clubDay === 'wednesday_afternoon'
        ? { label: 'To Friday', go: stepClubDay }
        : clubDay === 'friday_evening'
          ? { label: 'To matchday', go: stepClubDay }
          : talkGiven
            ? { label: 'Walk out', go: () => void advanceGame() }
            : {
                label: 'Team talk',
                // Already the pre-match screen (left with Esc): back onto the dressing-room board.
                go: () =>
                  currentScreen === 'preMatch'
                    ? window.dispatchEvent(new Event('club3d:reopen'))
                    : setScreen('preMatch'),
              };

  // Continue says what it will do (advance.ts): never "Go to Hub" when you are already there.
  const phase = gameState?.phase;
  const md = gameState?.matchday ?? 0;
  const continueLabel =
    phase === 'BoardMeeting'
      ? 'Take the job'
      : phase === 'Preseason'
        ? 'To matchday 1'
        : phase === 'PreMatch'
          ? weekStep.label
          : phase === 'Match'
            ? 'Back to the match'
            : phase === 'PostMatch'
              ? 'The week in review'
              : phase === 'WeekSummary'
                ? md === 9
                  ? 'Open the transfer window'
                  : md >= 18
                    ? 'End of the season'
                    : `To matchday ${md + 1}`
                : phase === 'TransferWindow'
                  ? (gameState?.window?.round ?? 1) >= 3
                    ? 'Close the window'
                    : (gameState?.window?.round ?? 1) === 2
                      ? 'To deadline day'
                      : 'To day 2 of the window'
                  : 'Continue';

  const iconButton: React.CSSProperties = {
    width: '30px',
    height: '30px',
    borderRadius: 'var(--radius-s)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: 'rgba(232, 236, 242, 0.7)',
    background: 'rgba(8, 10, 14, 0.55)',
    border: '1px solid rgba(255, 255, 255, 0.1)',
    backdropFilter: 'blur(8px)',
    cursor: 'pointer',
  };

  return (
    <div className="club-hud" style={{ userSelect: 'none' }}>
      <ActivityBar />
      {/* Score bug, top-left: the club's colour block with the crest, then the standing, then the money. */}
      <div
        className="club-hud-bug"
        style={{
          position: 'fixed',
          top: 16,
          left: 20,
          zIndex: 70,
          display: 'flex',
          alignItems: 'stretch',
          height: 38,
          background: 'rgba(10, 14, 20, 0.88)',
          backdropFilter: 'blur(10px)',
          border: '1px solid rgba(255, 255, 255, 0.13)',
          borderRadius: 6,
          overflow: 'hidden',
          boxShadow: '0 8px 26px rgba(0, 0, 0, 0.45)',
          fontFamily: 'var(--font-head)',
        }}
      >
        {userClub ? (
          <>
            <div
              title={userClub.name}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '0 12px 0 8px',
                background: 'var(--club-primary, #13203a)',
                borderRight: '3px solid var(--club-secondary, #f2b705)',
              }}
            >
              <Crest
                clubId={userClub.id}
                code={userClub.code}
                primaryColor={userClub.colors.primary}
                secondaryColor={userClub.colors.secondary}
                size={26}
              />
              <span style={{ fontWeight: 700, fontSize: 16, color: '#FFFFFF', letterSpacing: '0.04em' }}>
                {userClub.code ?? userClub.name.slice(0, 3).toUpperCase()}
              </span>
            </div>
            {standing && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  padding: '0 14px',
                  fontWeight: 600,
                  fontSize: 14,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  color: '#F1F3F6',
                  whiteSpace: 'nowrap',
                }}
              >
                {standing}
              </div>
            )}
            {dayTime && standing !== 'Preseason' && (
              <div
                title={dayTime.title}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '0 12px',
                  borderLeft: '1px solid rgba(255,255,255,0.12)',
                  fontWeight: 600,
                  fontSize: 13,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  color: '#C9D2DC',
                  whiteSpace: 'nowrap',
                }}
              >
                <span style={{ color: '#F1F3F6' }}>{dayTime.day}</span>
                <span className="tabular-nums">{dayTime.time}</span>
              </div>
            )}
            <div
              className="stat-number tabular-nums"
              title="Balance"
              style={{
                display: 'flex',
                alignItems: 'center',
                padding: '0 14px',
                background: 'rgba(0, 0, 0, 0.35)',
                borderLeft: '1px solid rgba(255, 255, 255, 0.08)',
                fontWeight: 700,
                fontSize: 15,
                color: userClub.balance >= 0 ? '#FFFFFF' : '#E0675A',
                whiteSpace: 'nowrap',
              }}
            >
              {formatMoney(userClub.balance)}
            </div>
          </>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', padding: '0 14px', fontWeight: 700, color: '#FFF' }}>
            FLOODLIT
          </div>
        )}
      </div>
      {(
        // A quiet pull-tab at the top edge: says the menu is there and opens it on a click (H, controls, lives
        // bottom-left with the controls strip).
        <button
          type="button"
          className="club-menu-handle"
          onClick={() => (peek ? setPeek(false) : show())}
          aria-expanded={peek}
          style={{ opacity: peek ? 0 : undefined, pointerEvents: peek ? 'none' : 'auto' }}
        >
          <kbd>Tab</kbd>
          Club Menu
        </button>
      )}

      {/* The rundown: slides down from the top edge (on the desk tablet too: playtest 18 Dec, it replaces the dock). */}
      {(
        <nav
          aria-label="Club"
          onMouseEnter={show}
          onMouseLeave={() => hideSoon()}
          style={{
            position: 'fixed',
            // Below the score bug (top 16 + 38 high), so the standing and money stay readable.
            top: 62,
            left: '50%',
            zIndex: 71,
            display: 'flex',
            gap: '2px',
            padding: '4px',
            background: 'rgba(10, 14, 20, 0.9)',
            backdropFilter: 'blur(10px)',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            borderRadius: 8,
            boxShadow: '0 10px 30px rgba(0, 0, 0, 0.5)',
            transform: `translate(-50%, ${peek ? '0' : 'calc(-100% - 80px)'})`,
            transition: 'transform var(--dur-med, 240ms) var(--ease-snap, ease)',
            pointerEvents: peek ? 'auto' : 'none',
          }}
        >
          {tabs.map((t) => (
            <TabButton key={t.key} tab={t} active={currentScreen === t.screen} onClick={() => open(t.screen)} />
          ))}
        </nav>
      )}

      {/* Quiet corner: save/load and settings. */}
      <div style={{ position: 'fixed', top: 18, right: 20, zIndex: 70, display: 'flex', gap: 8 }}>
        <button type="button" onClick={openLoadGame} aria-label="Save or Load Game" title="Career saves" style={iconButton}>
          <FolderOpen size={15} />
        </button>
        <button type="button" onClick={openSettings} aria-label="Settings" title="Settings" style={iconButton}>
          <Settings size={15} />
        </button>
      </div>

      {/* Continue, bottom-right, where the eye ends up. */}
      {gameState && (
        <div style={{ position: 'fixed', right: 24, bottom: 22, zIndex: 70 }}>
          <ContinueButton
            label={continueLabel}
            onClick={() => (phase === 'PreMatch' ? weekStep.go() : void advanceGame())}
          />
        </div>
      )}
    </div>
  );
};
