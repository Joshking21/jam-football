// Theo's visual guide (UX brief §4, replaces the 2D-era coach marks of SPEC §11.24): a small card bottom-left that
// never blocks the club. Eight club-first tips, each shown in its room; Enter or Next moves on, Hide Guide puts it
// away (Settings > Gameplay > Replay Visual Guide brings it back). Esc never touches it: Esc is for stepping back.
import React, { useEffect, useState } from 'react';
import { useStore, TUTORIAL_STEP_COUNT } from '@/state/store';
import { useClubLoading } from '@/state/clubLoading';
import { useSurfaceFocus } from '@/state/surfaceFocus';
import { Portrait } from './Portrait';
import { modalOpen } from '../escapeStack';

interface GuideStep {
  step: number;
  /** Screens the tip belongs to; undefined = anywhere in the club. */
  screens?: string[];
  headline: string;
  text: string;
}

/** Screens that aren't the club world (no tip that says "anywhere in the club" shows there). */
const NOT_CLUB = new Set([
  'title',
  'newGame',
  'boardMeeting',
  'match',
  'seasonEnd',
  'sacked',
  'devGallery',
]);

export const GUIDE_STEPS: GuideStep[] = [
  {
    step: 1,
    headline: 'Boardroom & Unveiling Press',
    text: 'Sign your contract with the Chairman, then step into the Press Room for your unveiling. Space skips any cutscene.',
  },
  {
    step: 2,
    headline: 'Moving Around Your Club',
    text: 'Walk with WASD (Shift to run) and look with Right-Drag or a click. Press E at glowing spots, doors and chairs (F or WASD to stand), or Tab and 1–9 to jump rooms.',
  },
  {
    step: 3,
    headline: 'Office Desk, Phone & Club Agenda',
    text: 'Watch the Club Agenda pill top-left and the light on your desk phone. Amber means a player or staff member wants a word; red means the Chairman wants you in the Boardroom.',
  },
  {
    step: 4,
    screens: ['tactics'],
    headline: '3D Tactics Table',
    text: 'Drag the 3D pawns to swap starters or bring on bench players, click a pawn for its role, or switch to the 2D board for Set Pieces and the Match Plan.',
  },
  {
    step: 5,
    screens: ['training'],
    headline: 'Training Ground',
    text: "Plan the week's drills on the clipboard or let me plan it. Keep an eye on Sam Oduya's overload warnings.",
  },
  {
    step: 6,
    screens: ['preMatch'],
    headline: 'Pre-Match Dressing Room',
    text: 'Read the opposition notes and give your team talk before you walk out to the tunnel.',
  },
  {
    step: 7,
    screens: ['match'],
    headline: 'Matchday Touchline',
    text: 'Set the match speed (1x, 2x or Key), shout from the touchline, make live subs and decide on knocks.',
  },
  {
    step: 8,
    screens: ['weekSummary'],
    headline: 'Week Summary & Governance',
    text: 'Follow results, finances, the monthly awards races, and Board and FA rulings here after each round.',
  },
];

const fits = (g: GuideStep, screen: string) =>
  g.screens ? g.screens.includes(screen) : !NOT_CLUB.has(screen);

export const TutorialCoachMark: React.FC = () => {
  const tutorial = useStore((s) => s.gameState?.tutorial);
  const screen = useStore((s) => s.screen);
  const advanceTutorial = useStore((s) => s.advanceTutorial);
  const setTutorialStep = useStore((s) => s.setTutorialStep);
  const skipTutorial = useStore((s) => s.skipTutorial);
  const club = useStore((s) => (s.gameState ? s.gameState.clubs[s.gameState.userClubId] : null));
  const clubLoading = useClubLoading();
  const surfaceFocus = useSurfaceFocus();
  const [readOpen, setReadOpen] = useState(false);
  useEffect(() => setReadOpen(false), [screen]);

  // The current tip if it belongs here; else a later tip for this room (you reached it first), never an earlier one.
  const shown =
    tutorial && !tutorial.done
      ? (GUIDE_STEPS.find((g) => g.step === tutorial.step && fits(g, screen)) ??
        GUIDE_STEPS.find((g) => g.step > tutorial.step && g.screens && fits(g, screen)) ??
        null)
      : null;
  const visible = !!shown && !clubLoading;

  const next = () => {
    if (!shown || !tutorial) return;
    if (shown.step === tutorial.step) advanceTutorial();
    else setTutorialStep(shown.step + 1);
  };

  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || modalOpen()) return;
      const el = e.target as HTMLElement;
      if (el !== document.body && el.tagName !== 'CANVAS') return; // a focused button or field keeps its Enter
      e.preventDefault();
      next();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!visible || !shown) return null;

  // On a desk screen, a board or the tactics table the card shrinks to a slim bar top-centre, in the strip above the panels,
  // so it never covers the panel in use. "Read" opens the full tip in that same corner.
  const docked = surfaceFocus && screen !== 'match';
  if (docked && !readOpen) {
    return (
      <aside className="coach-card coach-card--slim" aria-label="Theo's guide">
        <Portrait
          initials="TV"
          primaryColor={club?.colors.primary}
          secondaryColor={club?.colors.secondary}
          size={26}
        />
        <span className="coach-card__slim-title">
          Theo · <strong>{shown.headline}</strong>
        </span>
        <button type="button" className="coach-card__hide" onClick={() => setReadOpen(true)}>
          Read
        </button>
        <button type="button" className="coach-card__next" onClick={next}>
          {shown.step === TUTORIAL_STEP_COUNT ? 'Done' : 'Next'}
        </button>
      </aside>
    );
  }

  return (
    <aside
      className={docked ? 'coach-card coach-card--top' : 'coach-card'}
      aria-label="Theo's guide"
      style={docked ? undefined : { bottom: screen === 'match' ? 120 : 96 }}
    >
      <div className="coach-card__head">
        <Portrait
          initials="TV"
          primaryColor={club?.colors.primary}
          secondaryColor={club?.colors.secondary}
          size={40}
        />
        <div>
          <div className="coach-card__who">Theo Vance · Assistant Manager</div>
          <div className="coach-card__headline">{shown.headline}</div>
        </div>
      </div>
      <p className="coach-card__text">{shown.text}</p>
      <div className="coach-card__foot">
        <div
          className="coach-card__dots"
          aria-label={`Tip ${shown.step} of ${TUTORIAL_STEP_COUNT}`}
        >
          {GUIDE_STEPS.map((g) => (
            <span
              key={g.step}
              className={g.step === shown.step ? 'is-on' : g.step < shown.step ? 'is-past' : ''}
            />
          ))}
        </div>
        {docked && (
          <button type="button" className="coach-card__hide" onClick={() => setReadOpen(false)}>
            Close
          </button>
        )}
        <button type="button" className="coach-card__hide" onClick={skipTutorial}>
          Hide Guide
        </button>
        <button type="button" className="coach-card__next" onClick={next}>
          {shown.step === TUTORIAL_STEP_COUNT ? 'Done' : 'Next'} <kbd>Enter</kbd>
        </button>
      </div>
    </aside>
  );
};
