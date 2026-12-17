// Screen-space de-overlap for the 3D tactics table's pawn chips: pawns in a back four or a crowded midfield project
// close together, so their name chips stacked on top of each other. A few cheap passes nudge overlapping chips apart
// vertically (the upper one up, the lower one down); x never moves, so each chip stays over its own pawn.

export interface ChipBox {
  key: string;
  x: number; // centre
  y: number; // centre
  w: number;
  h: number;
}

/** Rough chip width for a label in the 12px condensed head font (no DOM measuring every frame). */
export function estimateChipWidth(text: string, small: boolean): number {
  return Math.round(text.length * (small ? 5.6 : 6.6) + (small ? 26 : 38));
}

/** Returns a vertical offset (px) per key so no two chips overlap after `passes` sweeps (18 chips: trivial). */
export function deOverlap(boxes: ChipBox[], passes = 4, gap = 2): Map<string, number> {
  const items = boxes.map((b) => ({ ...b, dy: 0 }));
  for (let pass = 0; pass < passes; pass++) {
    items.sort((a, b) => a.y + a.dy - (b.y + b.dy));
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i]!;
        const b = items[j]!;
        const overlapX = (a.w + b.w) / 2 + gap - Math.abs(a.x - b.x);
        if (overlapX <= 0) continue;
        const ay = a.y + a.dy;
        const by = b.y + b.dy;
        const overlapY = (a.h + b.h) / 2 + gap - Math.abs(by - ay);
        if (overlapY <= 0) continue;
        // a is the upper chip (sorted by y): move it up and b down by half the overlap each.
        const upper = ay <= by ? a : b;
        const lower = upper === a ? b : a;
        upper.dy -= overlapY / 2;
        lower.dy += overlapY / 2;
      }
    }
  }
  return new Map(items.map((it) => [it.key, it.dy]));
}
