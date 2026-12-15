// Implements SPEC §11.2 Title screen, to docs/design/title/README.md (the approved reference, title.png).
// The backdrop is the real 3D club at matchday night (ClubSpacesCanvas in title mode, App.tsx); this is the menu over
// it. Continue / New game fly the camera in at the front doors (club3d/titleLink.ts).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@/state/store';
import { GAME_TITLE } from '@/config/constants';
import { Crest } from '@/ui/components/Crest';
import { loadGame } from '@/state/saves';
import type { GameState } from '@/core/types';
import { onTitleReady, titleFlyIn, titleEnter, setVeil } from '@/club3d/titleLink';

const TAGLINE = 'A season in the dugout';
const KICKOFF: Record<string, string> = { Afternoon: '15:00', Evening: '17:30', Night: '19:45' };

const ordinal = (n: number) =>
  n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');

function savedAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (!isFinite(s)) return '';
  if (s < 90) return 'Saved just now';
  if (s < 3600) return `Saved ${Math.round(s / 60)} minutes ago`;
  if (s < 2 * 3600) return 'Saved an hour ago';
  if (s < 86400) return `Saved ${Math.round(s / 3600)} hours ago`;
  if (s < 2 * 86400) return 'Saved yesterday';
  return `Saved ${Math.round(s / 86400)} days ago`;
}

/** What the save says for the Continue card and the "Tonight" chip. */
function readSave(gs: GameState) {
  const club = gs.clubs[gs.userClubId];
  const i = gs.table.findIndex((r) => r.clubId === gs.userClubId);
  const next = gs.fixtures
    .filter((f) => !f.result && (f.homeId === gs.userClubId || f.awayId === gs.userClubId))
    .sort((a, b) => a.matchday - b.matchday)[0];
  const home = next ? gs.clubs[next.homeId] : null;
  const away = next ? gs.clubs[next.awayId] : null;
  return {
    club,
    position: i >= 0 ? i + 1 : null,
    points: i >= 0 ? gs.table[i]?.pts ?? 0 : 0,
    matchday: gs.matchday,
    next:
      next && home && away
        ? {
            home: home.name,
            away: away.name,
            ground: home.stadium?.name ?? '',
            time: KICKOFF[next.kickoff] ?? '',
            night: next.kickoff !== 'Afternoon',
          }
        : null,
  };
}

type Item = { id: string; label: string; keyHint: string; run: () => void };

export const TitleScreen: React.FC = () => {
  const setScreen = useStore((s) => s.setScreen);
  const openSettings = useStore((s) => s.openSettings);
  const openCredits = useStore((s) => s.openCredits);
  const openLoadGame = useStore((s) => s.openLoadGame);
  const hasAutosave = useStore((s) => s.hasAutosave);
  const autosaveMeta = useStore((s) => s.autosaveMeta);
  const checkAutosave = useStore((s) => s.checkAutosave);
  const continueAutosave = useStore((s) => s.continueAutosave);
  const showToast = useStore((s) => s.showToast);
  const modalOpen = useStore((s) => s.isSettingsOpen || s.isCreditsOpen || s.isLoadGameOpen);

  const [save, setSave] = useState<ReturnType<typeof readSave> | null>(null);
  const [sceneReady, setSceneReady] = useState(false);
  const [menuIn, setMenuIn] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [focus, setFocus] = useState(0);
  const rows = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    void checkAutosave();
  }, [checkAutosave]);
  useEffect(() => onTitleReady(setSceneReady), []);
  useEffect(() => {
    const t = setTimeout(() => setMenuIn(true), 400);
    return () => clearTimeout(t);
  }, []);
  // The save's standing and next fixture (the meta only has the club and matchday).
  useEffect(() => {
    if (!hasAutosave) {
      setSave(null);
      return;
    }
    let live = true;
    void loadGame('autosave')
      .then((gs) => live && gs && setSave(readSave(gs)))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [hasAutosave, autosaveMeta?.savedAt]);

  /** Fly in at the doors, cut through black, then `then` (which changes screen). */
  const goIn = async (then: () => Promise<void> | void) => {
    if (leaving) return;
    setLeaving(true);
    await titleFlyIn();
    setVeil(true);
    await new Promise((r) => setTimeout(r, 240));
    try {
      await then();
    } finally {
      // The next screen is drawn under the veil; then it lifts.
      requestAnimationFrame(() => requestAnimationFrame(() => setVeil(false)));
    }
  };

  const onContinue = () =>
    goIn(async () => {
      titleEnter();
      const ok = await continueAutosave();
      if (!ok) {
        setLeaving(false);
        showToast('Could not resume the autosave.', 'error');
      }
    });
  const onNewGame = () => goIn(() => setScreen('newGame'));

  const items: Item[] = useMemo(
    () => [
      { id: 'new', label: 'New game', keyHint: 'N', run: onNewGame },
      { id: 'load', label: 'Load', keyHint: 'L', run: openLoadGame },
      { id: 'settings', label: 'Settings', keyHint: 'S', run: openSettings },
      { id: 'credits', label: 'Credits', keyHint: 'C', run: openCredits },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [openLoadGame, openSettings, openCredits, leaving],
  );

  // Keys: Space continues; N/L/S/C pick a row; arrows move between rows, Enter takes the focused one.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (modalOpen || leaving || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement).tagName;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
      const k = e.key.toLowerCase();
      if (k === ' ' && hasAutosave) {
        e.preventDefault();
        void onContinue();
        return;
      }
      const hit = items.find((it) => it.keyHint.toLowerCase() === k);
      if (hit) {
        e.preventDefault();
        hit.run();
        return;
      }
      if (k === 'arrowdown' || k === 'arrowup') {
        e.preventDefault();
        const n = items.length;
        const next = (focus + (k === 'arrowdown' ? 1 : n - 1)) % n;
        setFocus(next);
        rows.current[next]?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const club = save?.club;

  return (
    <div className={`title${menuIn ? ' is-in' : ''}${leaving ? ' is-leaving' : ''}`}>
      {/* Night sky until the club is drawn, then it fades away to show it. */}
      <div className={`title__night${sceneReady ? ' is-gone' : ''}`} aria-hidden />
      <div className="title__shade" aria-hidden />

      <main className="title__menu">
        <h1 className="title__mark">{GAME_TITLE}</h1>
        <div className="title__rule" aria-hidden />
        <p className="title__tagline">{TAGLINE}</p>

        {hasAutosave && autosaveMeta && (
          <button className="title__continue" onClick={() => void onContinue()} disabled={leaving}>
            <span className="title__continue-crest">
              <Crest
                clubId={autosaveMeta.clubId}
                code={club?.code ?? ''}
                primaryColor={club?.colors?.primary}
                secondaryColor={club?.colors?.secondary}
                size={52}
              />
            </span>
            <span className="title__continue-text">
              <span className="title__continue-label">Continue</span>
              <span className="title__continue-line">
                {autosaveMeta.clubName} · {save && save.matchday === 0 ? 'Preseason' : `Matchday ${autosaveMeta.matchday}`}
                {save?.position ? (
                  <>
                    {' · '}
                    <b>
                      {ordinal(save.position)}, {save.points} pts
                    </b>
                  </>
                ) : null}
              </span>
              <span className="title__continue-line">{savedAgo(autosaveMeta.savedAt)}</span>
            </span>
            <kbd className="title__key title__key--wide">Space</kbd>
          </button>
        )}

        <nav className="title__list" aria-label="Main menu">
          {items.map((it, i) => (
            <button
              key={it.id}
              ref={(el) => (rows.current[i] = el)}
              className="title__row"
              onClick={it.run}
              onFocus={() => setFocus(i)}
              onMouseEnter={() => setFocus(i)}
              disabled={leaving}
              style={{ transitionDelay: menuIn ? `${80 + i * 45}ms` : '0ms' }}
            >
              <span className="title__diamond" aria-hidden />
              <span className="title__num">{String(i + 1).padStart(2, '0')}</span>
              <span className="title__label">{it.label}</span>
              <kbd className="title__key">{it.keyHint}</kbd>
            </button>
          ))}
        </nav>

        {(import.meta as { env?: { DEV?: boolean } }).env?.DEV && (
          <button className="title__dev" onClick={() => setScreen('devGallery')}>
            Dev asset gallery
          </button>
        )}
      </main>

      <footer className="title__foot">Desktop · mouse and keyboard</footer>

      {save?.next && (
        <aside className="title__tonight">
          <span className="title__tonight-tag">{save.next.night ? 'Tonight' : 'Next'}</span>
          <span className="title__tonight-match">
            {save.next.home} v {save.next.away}
          </span>
          <span className="title__tonight-meta">
            {[save.next.ground, save.next.time, save.next.night ? 'floodlights on' : ''].filter(Boolean).join(' · ')}
          </span>
        </aside>
      )}
    </div>
  );
};
