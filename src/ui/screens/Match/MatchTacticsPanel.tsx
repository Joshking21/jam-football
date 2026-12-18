// The touchline clipboard (playtest 18 Dec): a compact live tactics panel docked bottom-left, out of the pitch's
// middle. One line of the coach's read of the game, then one-click switches that go straight to the match
// (MatchCommand 'instructions' / 'plan') and into the club's tactics. Opens by itself in the Touchline camera;
// T shows or hides it at any time.
import React from 'react';
import type {
  DefLine,
  Focus,
  Mentality,
  PassingStyle,
  Player,
  Pressing,
  Tactics,
  TeamInstructions,
  Tempo,
  Width,
} from '../../../core/types';

interface Stats {
  goals: number;
  shots: number;
  shotsOnTarget: number;
  possessionSec: number;
  xg: number;
}

export interface MatchTacticsPanelProps {
  open: boolean;
  onToggle: () => void;
  tactics: Tactics;
  /** Match seconds (0..5400+). */
  pt: number;
  us: Stats;
  them: Stats;
  players: Record<string, Player>;
  onInstructions: (next: TeamInstructions) => void;
  onPlan: (plan: 0 | 1 | 2) => void;
  onOpenSubs: () => void;
  onOpenShout: () => void;
}

type Row<K extends keyof TeamInstructions> = {
  key: K;
  label: string;
  options: { v: TeamInstructions[K]; label: string }[];
};

const MENTALITY: Row<'mentality'> = {
  key: 'mentality',
  label: 'Mentality',
  options: [
    { v: 'VeryDefensive' as Mentality, label: 'V.Def' },
    { v: 'Defensive' as Mentality, label: 'Def' },
    { v: 'Balanced' as Mentality, label: 'Bal' },
    { v: 'Attacking' as Mentality, label: 'Att' },
    { v: 'VeryAttacking' as Mentality, label: 'V.Att' },
  ],
};
const ROWS = [
  {
    key: 'pressing',
    label: 'Pressing',
    options: (['Low', 'Mid', 'High'] as Pressing[]).map((v) => ({ v, label: v })),
  } as Row<'pressing'>,
  {
    key: 'tempo',
    label: 'Tempo',
    options: (['Slow', 'Normal', 'Fast'] as Tempo[]).map((v) => ({ v, label: v })),
  } as Row<'tempo'>,
  {
    key: 'passing',
    label: 'Passing',
    options: (['Short', 'Mixed', 'Direct'] as PassingStyle[]).map((v) => ({ v, label: v })),
  } as Row<'passing'>,
  {
    key: 'line',
    label: 'Def line',
    options: (['Deep', 'Normal', 'High'] as DefLine[]).map((v) => ({ v, label: v })),
  } as Row<'line'>,
  {
    key: 'width',
    label: 'Width',
    options: (['Narrow', 'Normal', 'Wide'] as Width[]).map((v) => ({ v, label: v })),
  } as Row<'width'>,
  {
    key: 'focus',
    label: 'Focus',
    options: (['Left', 'Centre', 'Right', 'Mixed'] as Focus[]).map((v) => ({ v, label: v })),
  } as Row<'focus'>,
] as Row<keyof TeamInstructions>[];

/** One line, as Theo would say it from the bench: the score, the clock, the shots, the legs. */
export function coachRead(
  pt: number,
  us: Stats,
  them: Stats,
  tiredest: { name: string; cond: number } | null,
): string {
  const min = Math.floor(pt / 60);
  const diff = us.goals - them.goals;
  const poss = us.possessionSec + them.possessionSec > 0 ? us.possessionSec / (us.possessionSec + them.possessionSec) : 0.5;
  if (tiredest && tiredest.cond < 58 && min >= 55)
    return `${tiredest.name} is running on empty (${tiredest.cond}%). Fresh legs, or drop the press.`;
  if (min < 10 && diff === 0) return 'Early days. Let them settle, watch how they set up.';
  if (diff < 0 && min >= 70) return 'Behind and running out of time: go for it. More men forward, faster.';
  if (diff > 0 && min >= 75) return 'Ahead late on. Calm it down: keep the ball, drop a little deeper.';
  if (diff < 0 && them.shotsOnTarget > us.shotsOnTarget + 2)
    return 'They are getting through too easily. Tighten up before we chase it.';
  if (diff === 0 && poss > 0.58 && us.shots <= them.shots)
    return 'Lots of the ball, nothing to show. Get it wide and into the box quicker.';
  if (poss < 0.4 && min >= 15) return 'We can’t keep the ball. Shorter passes, or press higher to win it back.';
  if (us.xg > them.xg + 0.8 && diff <= 0) return 'We’re making the chances. Keep going, it will come.';
  if (diff > 0) return 'Good so far. Stay organised, don’t give them a way back in.';
  return 'Even game. Look for the change that tips it.';
}

export const MatchTacticsPanel: React.FC<MatchTacticsPanelProps> = ({
  open,
  onToggle,
  tactics,
  pt,
  us,
  them,
  players,
  onInstructions,
  onPlan,
  onOpenSubs,
  onOpenShout,
}) => {
  const ins = tactics.instructions;
  const min = Math.floor(pt / 60);
  let tiredest: { name: string; cond: number } | null = null;
  for (const id of tactics.lineup) {
    const p = id ? players[id] : undefined;
    if (!p) continue;
    const cond = Math.max(35, Math.round(p.condition - min * 0.35));
    if (!tiredest || cond < tiredest.cond) tiredest = { name: p.lastName, cond };
  }
  const read = coachRead(pt, us, them, tiredest);
  const set = <K extends keyof TeamInstructions>(key: K, v: TeamInstructions[K]) => {
    if (ins[key] === v) return;
    onInstructions({ ...ins, [key]: v });
  };
  const plan = tactics.activePlan ?? 0;

  if (!open)
    return (
      <button className="mtp-tab" onClick={onToggle} title="Touchline tactics (T)">
        <span>Tactics</span>
        <kbd>T</kbd>
      </button>
    );

  const seg = <K extends keyof TeamInstructions>(row: Row<K>) => (
    <div className="mtp-row" key={row.key}>
      <span className="mtp-row__label">{row.label}</span>
      <div className="mtp-seg" role="radiogroup" aria-label={row.label}>
        {row.options.map((o) => (
          <button
            key={String(o.v)}
            role="radio"
            aria-checked={ins[row.key] === o.v}
            className={ins[row.key] === o.v ? 'is-on' : ''}
            onClick={() => set(row.key, o.v)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="mtp" role="region" aria-label="Touchline tactics">
      <div className="mtp-head">
        <span className="mtp-title">Touchline</span>
        <span className="mtp-min">{min}&prime;</span>
        <button className="mtp-close" onClick={onToggle} title="Hide (T)">
          ✕
        </button>
      </div>
      <p className="mtp-read">
        <b>Coach’s read</b> {read}
      </p>
      {seg(MENTALITY)}
      {ROWS.map((r) => seg(r))}
      <div className="mtp-row">
        <span className="mtp-row__label">Plan</span>
        <div className="mtp-seg">
          {([0, 1, 2] as const).map((i) => (
            <button
              key={i}
              className={plan === i ? 'is-on' : ''}
              onClick={() => plan !== i && onPlan(i)}
              title={tactics.plans?.[i]?.name ?? `Plan ${'ABC'[i]}`}
            >
              {'ABC'[i]}
            </button>
          ))}
        </div>
      </div>
      <div className="mtp-actions">
        <button onClick={onOpenSubs}>Subs (S)</button>
        <button onClick={onOpenShout}>Shout (Y)</button>
      </div>
    </div>
  );
};
