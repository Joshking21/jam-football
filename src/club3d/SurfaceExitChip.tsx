// One way back out of every live surface (desk tablet, wall TV, boards, training dock, tactics table):
// the same chip, the same words, the same place under the panel. "Esc  Back to [Room]".
import React from 'react';
import type { RoomId } from './types';

const ROOM_LABEL: Partial<Record<RoomId, string>> = {
  office: 'Office',
  dressing: 'Dressing Room',
  training: 'Training Ground',
  boardroom: 'Boardroom',
  press: 'Press Room',
  corridor: 'Corridor',
  tunnel: 'Tunnel',
  exterior: 'Grounds',
};

export function roomLabel(room: RoomId | undefined): string {
  return (room && ROOM_LABEL[room]) || 'the Room';
}

/** The thin glass edge every docked surface shares (matches the desk tablet and the wall TV). */
export const SURFACE_GLASS: React.CSSProperties = {
  background: 'rgba(11, 15, 22, 0.92)',
  borderRadius: '6px',
  boxShadow:
    '0 0 0 1px rgba(255,255,255,0.12), inset 0 1px 0 rgba(255,255,255,0.07), inset 0 0 0 1px rgba(0,0,0,0.45), 0 18px 48px rgba(0,0,0,0.6)',
};

interface Props {
  room: RoomId | undefined;
  visible: boolean;
  onExit: () => void;
  /** Absolute under the panel (default), or inline in a toolbar (the tactics table). */
  inline?: boolean;
}

export const SurfaceExitChip: React.FC<Props> = ({ room, visible, onExit, inline }) => (
  <button
    type="button"
    className="surface-exit-chip"
    onClick={onExit}
    style={{
      ...(inline
        ? {}
        : {
            position: 'absolute',
            bottom: 18,
            left: '50%',
            transform: 'translateX(-50%)',
          }),
      pointerEvents: visible ? 'auto' : 'none',
      opacity: visible ? 0.9 : 0,
      transition: 'opacity 220ms ease',
      background: 'rgba(8, 10, 14, 0.82)',
      border: '1px solid rgba(255,255,255,0.14)',
      borderRadius: '4px',
      height: 26,
      padding: '0 12px 0 4px',
      color: '#E9ECEA',
      fontFamily: "var(--font-head, 'Barlow Condensed', sans-serif)",
      fontWeight: 600,
      fontSize: '12px',
      letterSpacing: '0.08em',
      textTransform: 'uppercase',
      cursor: 'pointer',
      display: 'inline-flex',
      alignItems: 'center',
      gap: '8px',
      whiteSpace: 'nowrap',
      backdropFilter: 'blur(6px)',
    }}
  >
    <kbd
      style={{
        background: 'rgba(255,255,255,0.12)',
        borderRadius: '3px',
        padding: '1px 5px',
        fontSize: '10px',
        fontFamily: 'inherit',
        letterSpacing: '0.04em',
      }}
    >
      Esc
    </kbd>
    Back to {roomLabel(room)}
  </button>
);
