// Getting the club ready before the player walks in (docs/WIP-club-build.md §7). The title screen starts fetching
// every room model in the background (prefetchClub), so by the time a club is picked most of it is here; the club
// then warms everything up behind its loading screen (ClubScene.warmUp: textures onto the graphics card, shaders,
// collisions), after which no room ever loads mid-game.
import { loadModelAsset } from '../render3d/modelLoader';

/**
 * Every model the club needs, ordered by first encounter (title/exterior -> corridor/office -> indoor rooms).
 * `glb`: the model file; `bytes`: it plus its textures, which since 16 Dec are separate shared files
 * (public/assets/models/tex/, tools/compress/share_textures.mjs) fetched after the model itself. Re-measure after a
 * rebuild (sizes in bytes; shared textures counted with each model that uses them).
 */
export const CLUB_MODELS: readonly { path: string; glb: number; bytes: number }[] = [
  { path: 'models/grounds/grounds.glb', glb: 3.57e6, bytes: 9.63e6 },
  { path: 'models/grounds/team_bus.glb', glb: 0.1e6, bytes: 0.1e6 },
  { path: 'models/coach.glb', glb: 0.56e6, bytes: 0.86e6 },
  { path: 'models/corridor/corridor.glb', glb: 1.49e6, bytes: 9.44e6 },
  { path: 'models/office/office.glb', glb: 1.12e6, bytes: 6.78e6 },
  { path: 'models/dressing/dressing.glb', glb: 1.35e6, bytes: 5.17e6 },
  { path: 'models/boardroom/boardroom.glb', glb: 1.01e6, bytes: 4.74e6 },
  { path: 'models/press/press.glb', glb: 0.37e6, bytes: 3.13e6 },
  { path: 'models/tunnel/tunnel.glb', glb: 0.32e6, bytes: 1.53e6 },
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
        // The model file is only its share of the item; the textures land when the load resolves.
        loaded.set(item.path, total > 0 ? (got / total) * item.glb : Math.min(got, item.glb));
        report();
      });
      loaded.set(item.path, item.bytes);
      report();
    }
  };
  started = Promise.all([worker(), worker()]).then(() => undefined);
  return started;
}
