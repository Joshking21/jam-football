import { describe, expect, it } from 'vitest';
import { deOverlap, estimateChipWidth, type ChipBox } from '../../src/club3d/labelLayout';

const overlaps = (a: ChipBox, b: ChipBox, da: number, db: number) =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y + da - (b.y + db)) < (a.h + b.h) / 2;

describe('tactics pawn chip de-overlap', () => {
  it('leaves chips that do not touch where they are', () => {
    const out = deOverlap([
      { key: 'a', x: 100, y: 100, w: 80, h: 20 },
      { key: 'b', x: 300, y: 100, w: 80, h: 20 },
    ]);
    expect(out.get('a')).toBe(0);
    expect(out.get('b')).toBe(0);
  });

  it('separates a crowded back four so no two chips overlap', () => {
    const boxes: ChipBox[] = [
      { key: 'lb', x: 200, y: 300, w: 90, h: 20 },
      { key: 'cb1', x: 240, y: 304, w: 90, h: 20 },
      { key: 'cb2', x: 280, y: 298, w: 90, h: 20 },
      { key: 'rb', x: 320, y: 302, w: 90, h: 20 },
    ];
    const out = deOverlap(boxes);
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++)
        expect(
          overlaps(boxes[i]!, boxes[j]!, out.get(boxes[i]!.key)!, out.get(boxes[j]!.key)!),
        ).toBe(false);
  });

  it('estimates wider chips for longer names', () => {
    expect(estimateChipWidth('CB OKONKWO-SMITH 71', false)).toBeGreaterThan(
      estimateChipWidth('CB LI 71', false),
    );
  });
});
