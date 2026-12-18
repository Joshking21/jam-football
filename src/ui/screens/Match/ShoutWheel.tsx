// SPEC §13.21 Touchline shouts in the match HUD: a Shout button (key Y) opens a wheel of the 7
// shouts with their gain and cost; the active shout shows as a chip with a 10-minute ring.
// Also the §13.22 "Ask me first" card when a match-plan rule fires.
import React, { useEffect } from 'react';
import type { ShoutId } from '../../../core/types';

export const SHOUTS: { id: ShoutId; words: string; gain: string; cost: string }[] = [
  {
    id: 'pushForward',
    words: 'Push forward!',
    gain: 'Everyone a step further up.',
    cost: 'Tires them faster; open to the counter.',
  },
  {
    id: 'keepTight',
    words: 'Keep it tight!',
    gain: 'A step deeper; fewer good chances against.',
    cost: 'We create less.',
  },
  {
    id: 'getStuckIn',
    words: 'Get stuck in!',
    gain: 'Harder in the tackle.',
    cost: 'More fouls; hotheads see cards.',
  },
  {
    id: 'calmDown',
    words: 'Calm down!',
    gain: 'Fewer fouls and cards.',
    cost: 'Softer in the tackle.',
  },
  {
    id: 'concentrate',
    words: 'Concentrate!',
    gain: 'Sharper passing, tighter at the back.',
    cost: "Only after 75' or just after conceding; once a half.",
  },
  {
    id: 'encourage',
    words: 'Well done, keep going!',
    gain: 'A lift for ten minutes; good performers get happier.',
    cost: 'Two goals up, they switch off a little.',
  },
  {
    id: 'demandMore',
    words: "That's not good enough!",
    gain: 'A real lift when level or behind, most of all leaders.',
    cost: 'Relaxed lads shrug; hotheads may sulk; if winning, it stings.',
  },
];

export interface ActiveShout {
  id: ShoutId;
  /** Presentation time it takes effect (issued + 10 s) and when it ends (+600 s). */
  startPt: number;
  endPt: number;
}

interface WheelProps {
  open: boolean;
  pt: number;
  active: ActiveShout | null;
  lastEnd: Partial<Record<ShoutId, number>>;
  concentrateAllowed: boolean;
  onPick: (id: ShoutId) => void;
  onClose: () => void;
  /** Who delivers it: the coach from the line, or Theo relays it. */
  by: 'coach' | 'assistant';
  onBy: (by: 'coach' | 'assistant') => void;
  /** He shouted from the line inside the last 5 minutes: his voice has less bite. */
  hoarse: boolean;
}

export const ShoutWheel: React.FC<WheelProps> = ({
  open,
  pt,
  active,
  lastEnd,
  concentrateAllowed,
  onPick,
  onClose,
  by,
  onBy,
  hoarse,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      // While the wheel is open, number keys pick a shout (not playback modes).
      if (e.key === 'Escape' || e.key === 'y' || e.key === 'Y') {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        onBy(by === 'coach' ? 'assistant' : 'coach');
        return;
      }
      const n = Number(e.key);
      if (n >= 1 && n <= SHOUTS.length) {
        e.stopPropagation();
        e.preventDefault();
        const s = SHOUTS[n - 1]!;
        if (s.id !== 'concentrate' || concentrateAllowed) onPick(s.id);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose, onPick, concentrateAllowed, by, onBy]);

  if (!open) return null;

  const renderCard = (idx: number) => {
    const s = SHOUTS[idx]!;
    const disabled = s.id === 'concentrate' && !concentrateAllowed;
    const heard = lastEnd[s.id] !== undefined && pt - (lastEnd[s.id] ?? 0) < 900;
    const isActive = active?.id === s.id && pt < active.endPt;
    return (
      <button
        key={s.id}
        type="button"
        className="shout-wheel__card"
        data-shout-card={idx + 1}
        disabled={disabled}
        onClick={() => onPick(s.id)}
        style={{
          textAlign: 'left',
          padding: '11px 13px',
          background: isActive ? '#F2B705' : 'rgba(16,20,28,0.96)',
          color: isActive ? '#111' : '#fff',
          border: isActive ? '1px solid #F2B705' : '1px solid rgba(255,255,255,0.14)',
          borderRadius: 5,
          cursor: disabled ? 'not-allowed' : 'pointer',
          opacity: disabled ? 0.45 : 1,
          boxShadow: '0 6px 18px rgba(0,0,0,0.4)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'flex-start',
          minWidth: 0,
        }}
      >
        <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
          <span style={{ fontFamily: 'var(--font-head)', fontWeight: 700, opacity: 0.6 }}>
            {idx + 1}
          </span>
          <span style={{ fontFamily: 'var(--font-head)', fontWeight: 700, fontSize: 16 }}>
            {s.words}
          </span>
        </div>
        <div style={{ fontSize: 12, marginTop: 4, lineHeight: 1.35 }}>
          <span style={{ color: isActive ? '#1d4d1d' : '#7ED38E' }}>+ </span>
          {s.gain}
        </div>
        <div style={{ fontSize: 12, marginTop: 3, lineHeight: 1.35, opacity: 0.85 }}>
          <span style={{ color: isActive ? '#6b1d1d' : '#F28B82' }}>− </span>
          {heard ? 'Heard it already: half the effect. ' : ''}
          {s.cost}
        </div>
      </button>
    );
  };

  // Clockwise 7-card ring around the central Shout hub:
  // Top row:    [1]   [2]   [3]
  // Middle row: [7]  SHOUT  [4]
  // Bottom row:    [6]   [5]
  return (
    <div
      role="dialog"
      aria-label="Touchline shouts"
      onClick={onClose}
      style={{
        position: 'absolute',
        inset: 0,
        background: 'rgba(5,8,12,0.62)',
        zIndex: 80,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 'clamp(14px, 2.5vh, 28px) clamp(14px, 2.5vw, 32px)',
        overflowY: 'auto',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(940px, 100%)',
          display: 'flex',
          flexDirection: 'column',
          gap: 'clamp(10px, 1.5vh, 16px)',
        }}
      >
        {/* Top row: 1, 2, 3 */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: 'clamp(10px, 1.4vw, 18px)',
            alignItems: 'stretch',
          }}
        >
          {renderCard(0)}
          {renderCard(1)}
          {renderCard(2)}
        </div>

        {/* Middle row: 7, Center Shout Hub, 4 */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: 'clamp(10px, 1.4vw, 18px)',
            alignItems: 'center',
          }}
        >
          {renderCard(6)}
          <div
            style={{
              textAlign: 'center',
              padding: '12px 10px',
              fontFamily: 'var(--font-head)',
              fontWeight: 700,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: '#fff',
              fontSize: 15,
            }}
          >
            Shout
            <div
              role="radiogroup"
              aria-label="Who delivers it"
              style={{ display: 'flex', justifyContent: 'center', gap: 6, marginTop: 8 }}
            >
              {(
                [
                  ['coach', 'Myself'],
                  ['assistant', 'Send Theo'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={by === id}
                  onClick={() => onBy(id)}
                  style={{
                    padding: '5px 10px',
                    borderRadius: 4,
                    border: by === id ? '1px solid #F2B705' : '1px solid rgba(255,255,255,0.2)',
                    background: by === id ? '#F2B705' : 'transparent',
                    color: by === id ? '#111' : '#fff',
                    fontFamily: 'var(--font-head)',
                    fontWeight: 700,
                    fontSize: 13,
                    letterSpacing: '0.04em',
                    cursor: 'pointer',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div
              style={{
                fontFamily: 'var(--font-body)',
                fontWeight: 400,
                letterSpacing: 0,
                textTransform: 'none',
                fontSize: 12,
                opacity: 0.8,
                marginTop: 6,
                lineHeight: 1.35,
              }}
            >
              {by === 'coach'
                ? hoarse
                  ? 'You were just at the line: they hear less of it.'
                  : 'From the line: heard in 5 s, hits harder.'
                : 'Theo relays it: 18 s, a softer touch.'}
              <div style={{ opacity: 0.75, marginTop: 3 }}>1–7 · Tab switches · Esc closes</div>
            </div>
          </div>
          {renderCard(3)}
        </div>

        {/* Bottom row: 6, 5 centered symmetrically */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(6, minmax(0, 1fr))',
            gap: 'clamp(10px, 1.4vw, 18px)',
            alignItems: 'stretch',
          }}
        >
          <div style={{ gridColumn: '2 / span 2', display: 'grid' }}>{renderCard(5)}</div>
          <div style={{ gridColumn: '4 / span 2', display: 'grid' }}>{renderCard(4)}</div>
        </div>
      </div>
    </div>
  );
};

/** The active shout as a chip with a ring that empties over its 10 minutes. */
export const ShoutChip: React.FC<{ active: ActiveShout | null; pt: number }> = ({ active, pt }) => {
  if (!active || pt >= active.endPt) return null;
  const s = SHOUTS.find((x) => x.id === active.id)!;
  const pending = pt < active.startPt;
  const left = pending ? 1 : Math.max(0, (active.endPt - pt) / (active.endPt - active.startPt));
  const C = 2 * Math.PI * 9;
  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        padding: '5px 10px 5px 6px',
        background: 'rgba(12,16,22,0.9)',
        border: '1px solid rgba(255,255,255,0.12)',
        borderRadius: 999,
        color: '#fff',
        fontSize: 12,
      }}
    >
      <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden>
        <circle cx="11" cy="11" r="9" fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="3" />
        <circle
          cx="11"
          cy="11"
          r="9"
          fill="none"
          stroke="#F2B705"
          strokeWidth="3"
          strokeDasharray={`${C * left} ${C}`}
          transform="rotate(-90 11 11)"
        />
      </svg>
      <span style={{ fontFamily: 'var(--font-head)', fontWeight: 700 }}>{s.words}</span>
      {pending && <span style={{ opacity: 0.6 }}>shouting…</span>}
    </div>
  );
};

/** §13.22 "Ask me first": "Losing after 70'. Switch to Plan B?" with Apply / Skip and a 6 s countdown. */
export const PlanAskCard: React.FC<{
  text: string;
  secondsLeft: number;
  onApply: () => void;
  onSkip: () => void;
}> = ({ text, secondsLeft, onApply, onSkip }) => (
  <div
    role="alertdialog"
    aria-label="Match plan"
    style={{
      position: 'absolute',
      left: '50%',
      top: 96,
      transform: 'translateX(-50%) rotate(-0.4deg)',
      width: 420,
      background: '#EFEBE3',
      color: '#1B1A17',
      padding: '14px 16px',
      boxShadow: '0 10px 30px rgba(0,0,0,0.45)',
      zIndex: 45,
    }}
  >
    <div
      style={{
        fontFamily: 'var(--font-head)',
        fontWeight: 700,
        fontSize: 11,
        letterSpacing: '0.1em',
        textTransform: 'uppercase',
        opacity: 0.6,
      }}
    >
      Match plan
    </div>
    <div
      style={{
        fontFamily: 'var(--font-head)',
        fontWeight: 700,
        fontSize: 20,
        margin: '4px 0 12px',
      }}
    >
      {text}
    </div>
    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
      <button
        onClick={onApply}
        style={{
          fontFamily: 'var(--font-head)',
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: '0.06em',
          padding: '8px 14px',
          border: 'none',
          background: '#1B1A17',
          color: '#EFEBE3',
          cursor: 'pointer',
        }}
      >
        Apply
      </button>
      <button
        onClick={onSkip}
        style={{
          fontFamily: 'var(--font-head)',
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: '0.06em',
          padding: '8px 14px',
          border: '1.5px solid #1B1A17',
          background: 'transparent',
          color: '#1B1A17',
          cursor: 'pointer',
        }}
      >
        Skip
      </button>
      <span style={{ flex: 1 }} />
      <span style={{ fontSize: 12, opacity: 0.7 }}>
        Applies in {Math.max(0, Math.ceil(secondsLeft))}s
      </span>
    </div>
  </div>
);
