import { describe, expect, it } from 'vitest';
import type { Attributes, Foot, Personality, Player, Position } from '../../src/core/types';
import { composeScoutNote } from '../../src/ui/screens/scoutNote';

const POSITIONS: Position[] = ['GK', 'CB', 'LB', 'RWB', 'DM', 'CM', 'AM', 'LM', 'RW', 'ST'];
const FEET: Foot[] = ['Left', 'Right', 'Both'];
const PERSONALITIES: Personality[] = [
  'Professional',
  'Ambitious',
  'Leader',
  'Relaxed',
  'Temperamental',
  'Loyal',
];
const KEYS: (keyof Attributes)[] = [
  'finishing',
  'longShots',
  'passing',
  'crossing',
  'firstTouch',
  'dribbling',
  'tackling',
  'heading',
  'setPieces',
  'pace',
  'stamina',
  'strength',
  'offTheBall',
  'positioning',
  'decisions',
  'composure',
  'workRate',
  'reflexes',
  'handling',
  'oneOnOnes',
  'aerialCommand',
];

function player(i: number, pos: Position, high: keyof Attributes, low: keyof Attributes): Player {
  const attributes = Object.fromEntries(KEYS.map((k) => [k, 10])) as unknown as Attributes;
  attributes[high] = 18;
  attributes[low] = 2;
  return {
    id: `p${i}`,
    positions: [{ pos }],
    attributes,
    foot: FEET[i % 3]!,
    personality: PERSONALITIES[i % 6]!,
  } as unknown as Player;
}

describe("scout's notes (REVIEW-M5 R7)", () => {
  it('always writes a real note with every token filled', () => {
    let i = 0;
    for (const pos of POSITIONS)
      for (const high of KEYS)
        for (const low of KEYS) {
          if (high === low) continue;
          const note = composeScoutNote(player(i++, pos, high, low), i % 100);
          expect(note).not.toMatch(/[{}]/);
          expect(note).not.toMatch(/his either/);
          expect(note).not.toBe('Solid. Nothing stands out either way.');
        }
  });

  it('says "either foot" for a two-footed player', () => {
    const p = player(2, 'CM', 'longShots', 'heading');
    for (let n = 0; n < 60; n++) {
      const note = composeScoutNote({ ...p, id: `both${n}` }, 100);
      if (note.includes('foot')) expect(note).not.toMatch(/(left|right) foot/);
    }
  });
});
