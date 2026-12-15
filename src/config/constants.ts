// Implements SPEC §5, §11.2, §11.23 constants

export const GAME_TITLE = 'TOUCHLINE';
export const GAME_SUBTITLE = 'OpenGame Game Jam Edition';
export const GAME_VERSION = '1.0.0';
export const SAVE_VERSION = 1;
export const WORLD_SEED = 20261118;
export const CURRENCY = '€';

/**
 * Single master switch for Manager's House, Port Calloway Miniature Town,
 * drivable KRI 4210 saloon, and Fast Travel.
 * Set to `false` to disable the entire house/town/driving feature and start in the club as before.
 */
export const ENABLE_TOWN_DRIVING = true;

/** Resolve a requested room ID against the town/driving switch. */
export function resolveTownRoom(room: string | null | undefined, enabled = ENABLE_TOWN_DRIVING): string | null {
  if (!room) return null;
  if (!enabled && (room === 'home' || room === 'town')) return 'exterior';
  return room;
}

export const CREDITS = {
  developer: 'Joshking',
  collaborators: 'Claude (Art, 3D Models, Asset Tools & Design Reviews)',
  sponsors: ['ElevenLabs (Voice & Sound)', 'fal (Generative Visuals)', 'Meshy (3D Models)'],
  libraries: [
    { name: 'React & React DOM', license: 'MIT' },
    { name: 'three.js', license: 'MIT' },
    { name: 'Zustand', license: 'MIT' },
    { name: 'idb-keyval', license: 'Apache-2.0' },
    { name: 'Lucide React', license: 'ISC' },
    { name: 'Barlow Condensed', license: 'SIL OFL 1.1' },
    { name: 'Inter', license: 'SIL OFL 1.1' },
  ],
};
