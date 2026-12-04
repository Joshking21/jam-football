// Whether the club's loading screen is up (club3d/ClubSpacesCanvas.tsx). Overlays that belong in the club, like
// Theo's tutorial, wait for it. No dependencies, so the title bundle stays free of the 3D code.
import { useSyncExternalStore } from 'react';

// Starts true: the club canvas is lazy-loaded, and the tutorial (only shown in the club) must not flash first.
let loading = true;
const listeners = new Set<() => void>();

export function setClubLoading(v: boolean) {
  if (v === loading) return;
  loading = v;
  listeners.forEach((l) => l());
}

export function useClubLoading(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => loading,
  );
}
