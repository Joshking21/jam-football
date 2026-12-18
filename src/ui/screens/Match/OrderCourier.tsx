// Tactical changes take 30 match seconds to reach the players (engine.applyCommandWithRewind). This card on the right
// edge says what was sent and fills as the word gets out to them, then confirms when they have it.
import React, { useEffect, useState } from 'react';
import type { TeamInstructions } from '../../../core/types';

export interface Order {
  id: number;
  text: string;
  /** Match seconds when it was given. */
  at: number;
}

export const ORDER_DELAY = 30;

const NAMES: Partial<Record<keyof TeamInstructions, string>> = {
  mentality: 'Mentality',
  pressing: 'Pressing',
  line: 'Line',
  tempo: 'Tempo',
  width: 'Width',
  passing: 'Passing',
  tackling: 'Tackling',
  focus: 'Focus',
  onLoss: 'On losing it',
  onWin: 'On winning it',
  crossStyle: 'Crosses',
  finalThird: 'Final third',
  timeWasting: 'Time-wasting',
  offsideTrap: 'Offside trap',
};

const words = (v: unknown) =>
  String(v)
    .replace(/([a-z])([A-Z0-9])/g, '$1 $2')
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());

/** What changed between two sets of instructions, in plain words ("Pressing: high · Tempo: fast"). */
export function describeChange(before: TeamInstructions, after: TeamInstructions): string {
  const parts: string[] = [];
  for (const k of Object.keys(after) as (keyof TeamInstructions)[]) {
    if (JSON.stringify(before[k]) === JSON.stringify(after[k])) continue;
    const name = NAMES[k];
    if (!name || typeof after[k] === 'object') continue;
    parts.push(`${name}: ${words(after[k]).toLowerCase()}`);
  }
  return parts.slice(0, 3).join(' · ') || 'New instructions';
}

export const OrderCourier: React.FC<{ orders: Order[]; pt: number; onDone: (id: number) => void }> = ({
  orders,
  pt,
  onDone,
}) => {
  // Each order shows "received" for a few seconds of real time, then goes.
  const [received, setReceived] = useState<Record<number, number>>({});
  useEffect(() => {
    for (const o of orders) {
      if (pt - o.at >= ORDER_DELAY && !received[o.id]) {
        setReceived((r) => ({ ...r, [o.id]: Date.now() }));
        window.setTimeout(() => onDone(o.id), 3200);
      }
    }
  }, [pt, orders, received, onDone]);

  if (!orders.length) return null;
  return (
    <div
      style={{
        position: 'fixed',
        right: 18,
        top: '38%',
        zIndex: 60,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        width: 270,
        pointerEvents: 'none',
      }}
    >
      {orders.map((o) => {
        const u = Math.min(1, Math.max(0, (pt - o.at) / ORDER_DELAY));
        const done = !!received[o.id];
        return (
          <div
            key={o.id}
            className="order-courier"
            style={{
              background: 'rgba(10, 14, 20, 0.88)',
              border: '1px solid rgba(255,255,255,0.12)',
              borderLeft: `3px solid ${done ? 'var(--win)' : 'var(--accent)'}`,
              borderRadius: 6,
              padding: '9px 12px 10px',
              color: '#fff',
              boxShadow: '0 8px 22px rgba(0,0,0,0.45)',
              animation: 'order-in 0.35s var(--ease-snap)',
            }}
          >
            <div
              style={{
                fontFamily: 'var(--font-head)',
                fontSize: 11,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                color: done ? 'var(--win)' : 'var(--accent-text)',
                marginBottom: 3,
              }}
            >
              {done ? 'The players have it' : 'On its way to the players'}
            </div>
            <div style={{ fontSize: 13, lineHeight: 1.35 }}>{o.text}</div>
            <div style={{ height: 3, background: 'rgba(255,255,255,0.12)', marginTop: 7, borderRadius: 2 }}>
              <div
                style={{
                  height: '100%',
                  width: `${u * 100}%`,
                  background: done ? 'var(--win)' : 'var(--accent)',
                  borderRadius: 2,
                  transition: 'width 0.25s linear',
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};
