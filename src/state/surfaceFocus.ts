// Whether the coach is focused on a surface in the club (a desk screen, a board, the tactics table), set by
// club3d/ClubSpacesCanvas.tsx. Theo's guide shrinks to a slim bar then, so it never covers the panel being used.
import { useSyncExternalStore } from 'react';

let focused = false;
const listeners = new Set<() => void>();

export function setSurfaceFocus(v: boolean) {
  if (v === focused) return;
  focused = v;
  listeners.forEach((l) => l());
}

export function useSurfaceFocus(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => focused,
  );
}
