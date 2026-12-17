// The club's keys on one card: shown in the pause menu and in Settings > Controls & Camera.
import React from 'react';

const ROWS: { group: string; keys: [string, string][] }[] = [
  {
    group: 'Move',
    keys: [
      ['W A S D', 'Walk'],
      ['Shift', 'Run'],
      ['Click / Right-Drag', 'Look around'],
      ['Wheel', 'Camera closer / further'],
    ],
  },
  {
    group: 'Use',
    keys: [
      ['E', 'Use, open a door, sit down'],
      ['F / W A S D', 'Stand up'],
      ['Esc', 'Step back, then pause'],
      ['Space', 'Skip a cutscene'],
    ],
  },
  {
    group: 'Club',
    keys: [
      ['Tab', 'Club menu'],
      ['1 – 9', 'Jump to a room'],
      ['H', 'Show / hide controls'],
      ['Enter', 'Next tip in the guide'],
    ],
  },
];

export const ControlsReference: React.FC<{ dragOnly?: boolean }> = ({ dragOnly }) => (
  <div className="controls-ref">
    {ROWS.map((row) => (
      <div key={row.group} className="controls-ref__col">
        <div className="controls-ref__group">{row.group}</div>
        {row.keys.map(([k, label]) => (
          <div key={k} className="controls-ref__row">
            <kbd className="world-key">
              {dragOnly && k === 'Click / Right-Drag' ? 'Right-Drag' : k}
            </kbd>
            <span>{label}</span>
          </div>
        ))}
      </div>
    ))}
  </div>
);
