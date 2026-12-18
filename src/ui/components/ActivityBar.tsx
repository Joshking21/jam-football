// The week's jobs, top-left under the score bug (playtest 18 Dec): what to do today, in order, ticked off as they
// are done, with the next one picked out and a Go button that takes him there (or on to the next day).
// Collapses to one line; hidden while a surface is in use.
import React, { useState } from 'react';
import { useStore, AppScreen } from '../../state/store';
import { useSurfaceFocus } from '../../state/surfaceFocus';
import type { GameState } from '../../core/types';

interface Task {
  id: string;
  label: string;
  /** Where it is done, said under the next task. */
  where: string;
  done: boolean;
  go: () => void;
}

export function weekTasks(
  gs: GameState,
  done: (key: string) => boolean,
  act: {
    open: (s: AppScreen) => void;
    stepDay: () => void;
    advance: () => void;
  },
): { title: string; tasks: Task[] } {
  const day = gs.clubDay ?? 'monday_morning';
  const k = (task: string) => done(`${gs.phase === 'PreMatch' ? day : gs.phase}:${task}`);
  const open = (s: AppScreen) => () => act.open(s);
  switch (gs.phase) {
    case 'BoardMeeting':
      return {
        title: 'Interview day',
        tasks: [{ id: 'job', label: 'Meet the board', where: 'Boardroom', done: false, go: act.advance }],
      };
    case 'Preseason':
      return {
        title: 'Preseason',
        tasks: [
          { id: 'squad', label: 'Meet the squad', where: 'Dressing room', done: k('squad'), go: open('squad') },
          { id: 'tactics', label: 'Set your tactics', where: 'Office · tactics table', done: k('tactics'), go: open('tactics') },
          { id: 'go', label: 'On to matchday 1', where: 'Continue', done: false, go: act.advance },
        ],
      };
    case 'PostMatch':
      return {
        title: 'After the match',
        tasks: [{ id: 'go', label: 'The week in review', where: 'Office TV', done: false, go: act.advance }],
      };
    case 'WeekSummary':
      return {
        title: 'Week in review',
        tasks: [
          { id: 'go', label: `On to matchday ${gs.matchday + 1}`, where: 'Continue', done: false, go: act.advance },
        ],
      };
    case 'TransferWindow':
      return {
        title: 'Transfer window',
        tasks: [
          { id: 'transfers', label: 'Work the market', where: 'Office desk', done: false, go: open('transfers') },
          { id: 'go', label: 'Next day of the window', where: 'Continue', done: false, go: act.advance },
        ],
      };
    case 'PreMatch':
      break;
    default:
      return { title: '', tasks: [] };
  }
  if (day === 'monday_morning')
    return {
      title: 'Monday morning',
      tasks: [
        { id: 'inbox', label: 'Check the inbox', where: 'Office · desk', done: k('inbox'), go: open('inbox') },
        { id: 'squad', label: 'Review the squad', where: 'Dressing room', done: k('squad'), go: open('squad') },
        { id: 'training', label: 'Set the training plan', where: 'Training ground', done: k('training'), go: open('training') },
        { id: 'next', label: 'Advance to Wednesday', where: 'Your car · or Continue', done: false, go: act.stepDay },
      ],
    };
  if (day === 'wednesday_afternoon')
    return {
      title: 'Wednesday · training',
      tasks: [
        {
          id: 'ground',
          label: 'Watch training',
          where: 'Training ground',
          done: k('trainingGround') || k('training'),
          go: open('training'),
        },
        { id: 'tactics', label: 'Fine-tune tactics', where: 'Office · tactics table', done: k('tactics'), go: open('tactics') },
        { id: 'next', label: 'Advance to Friday', where: 'Your car · or Continue', done: false, go: act.stepDay },
      ],
    };
  if (day === 'friday_evening')
    return {
      title: 'Friday evening',
      tasks: [
        ...(gs.pendingPress || k('press')
          ? [
              {
                id: 'press',
                label: 'Press conference',
                where: 'Press room',
                done: !gs.pendingPress,
                go: open('preMatch'),
              },
            ]
          : []),
        { id: 'tactics', label: 'Finalise the XI & tactics', where: 'Office · tactics table', done: k('tactics'), go: open('tactics') },
        { id: 'next', label: 'Head home for matchday', where: 'Your car · or Continue', done: false, go: act.stepDay },
      ],
    };
  const talk = gs.teamTalkMd === gs.matchday;
  return {
    title: 'Matchday',
    tasks: [
      { id: 'talk', label: 'Team talk', where: 'Dressing room', done: talk, go: open('preMatch') },
      { id: 'walk', label: 'Walk out to the match', where: 'Tunnel', done: false, go: act.advance },
    ],
  };
}

export const ActivityBar: React.FC = () => {
  const gs = useStore((st) => st.gameState);
  const week = useStore((st) => st.weekTasks);
  const setScreen = useStore((st) => st.setScreen);
  const stepClubDay = useStore((st) => st.stepClubDay);
  const advanceGame = useStore((st) => st.advanceGame);
  const focus = useSurfaceFocus();
  const [open, setOpen] = useState(true);
  if (!gs || focus) return null;
  const done = (key: string) => week.md === gs.matchday && week.done.includes(key);
  const { title, tasks } = weekTasks(gs, done, {
    open: setScreen,
    stepDay: stepClubDay,
    advance: () => void advanceGame(),
  });
  if (!tasks.length) return null;
  const nextIdx = tasks.findIndex((t) => !t.done);
  const next = tasks[nextIdx];
  const count = tasks.filter((t) => t.done).length;
  return (
    <div className="activity-bar" data-open={open}>
      <button
        className="activity-bar__head"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        title={open ? 'Hide the week’s jobs' : 'Show the week’s jobs'}
      >
        <span className="activity-bar__title">{title}</span>
        <span className="activity-bar__count">
          {count}/{tasks.length}
        </span>
        <span className="activity-bar__chev" aria-hidden>
          {open ? '▴' : '▾'}
        </span>
      </button>
      {open ? (
        <ol className="activity-bar__list">
          {tasks.map((t, i) => {
            const isNext = i === nextIdx;
            return (
              <li key={t.id} className={t.done ? 'is-done' : isNext ? 'is-next' : ''}>
                <span className="activity-bar__tick" aria-hidden>
                  {t.done ? '✓' : i + 1}
                </span>
                <span className="activity-bar__label">
                  {t.label}
                  {isNext && <em>{t.where}</em>}
                </span>
                {isNext && (
                  <button className="activity-bar__go" onClick={t.go}>
                    Go →
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      ) : (
        next && (
          <div className="activity-bar__peek">
            <span>{next.label}</span>
            <button className="activity-bar__go" onClick={next.go}>
              Go →
            </button>
          </div>
        )
      )}
    </div>
  );
};
