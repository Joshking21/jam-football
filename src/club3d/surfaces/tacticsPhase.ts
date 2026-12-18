// The Tactics board's ball phase (with / without the ball), shared with the 3D tactics table so its pawns take the
// same shape as the board's magnets.
export type TacticsPhase = 'withBall' | 'withoutBall';

let phase: TacticsPhase = 'withBall';
const listeners = new Set<(p: TacticsPhase) => void>();

export function getTacticsPhase(): TacticsPhase {
  return phase;
}

export function setTacticsPhase(p: TacticsPhase): void {
  if (p === phase) return;
  phase = p;
  for (const l of listeners) l(p);
}

export function onTacticsPhase(l: (p: TacticsPhase) => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
