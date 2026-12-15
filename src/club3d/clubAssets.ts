// Getting the club ready before the player walks in (docs/WIP-club-build.md §7). The title screen starts fetching
// every room model in the background (prefetchClub), so by the time a club is picked most of it is here; the club
// then warms everything up behind its loading screen (ClubScene.warmUp: textures onto the graphics card, shaders,
// collisions), after which no room ever loads mid-game.
import { loadModelAsset } from '../render3d/modelLoader';

/** Every model the club needs, ordered by first encounter (title/exterior -> corridor/office -> indoor rooms). */
export const CLUB_MODELS: readonly { path: string; bytes: number }[] = [
  { path: 'models/grounds/grounds.glb', bytes: 14.0e6 },
  { path: 'models/grounds/team_bus.glb', bytes: 0.2e6 },
  { path: 'models/coach.glb', bytes: 1.5e6 },
  { path: 'models/corridor/corridor.glb', bytes: 11.5e6 },
  { path: 'models/office/office.glb', bytes: 8.4e6 },
  { path: 'models/dressing/dressing.glb', bytes: 7.2e6 },
  { path: 'models/boardroom/boardroom.glb', bytes: 5.9e6 },
  { path: 'models/press/press.glb', bytes: 5.0e6 },
  { path: 'models/tunnel/tunnel.glb', bytes: 2.0e6 },
];

const TOTAL = CLUB_MODELS.reduce((s, m) => s + m.bytes, 0);
const loaded = new Map<string, number>();
const listeners = new Set<(fraction: number) => void>();
let started: Promise<void> | null = null;

function report() {
  let got = 0;
  for (const m of CLUB_MODELS) got += Math.min(m.bytes, loaded.get(m.path) ?? 0);
  const f = got / TOTAL;
  listeners.forEach((l) => l(f));
}

/** How much of the club has downloaded, 0..1, now and as it changes. Returns the unsubscribe. */
export function onClubDownload(cb: (fraction: number) => void): () => void {
  listeners.add(cb);
  report();
  return () => listeners.delete(cb);
}

/** Fetch (and decode) every club model, two at a time, in the order the player meets them. Safe to call again. */
export function prefetchClub(): Promise<void> {
  if (started) return started;
  const queue = [...CLUB_MODELS];
  const worker = async () => {
    for (let m = queue.shift(); m; m = queue.shift()) {
      const item = m;
      await loadModelAsset(item.path, (got, total) => {
        // Scale by the real total once the server says it.
        loaded.set(item.path, total > 0 ? (got / total) * item.bytes : got);
        report();
      });
      loaded.set(item.path, item.bytes);
      report();
    }
  };
  started = Promise.all([worker(), worker()]).then(() => undefined);
  return started;
}
