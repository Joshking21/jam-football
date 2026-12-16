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
// OFF for the jam (user, 16 Dec): focus on the club and gameplay. Set back to true to bring the house and town back.
export const ENABLE_TOWN_DRIVING = false;

/** Resolve a requested room ID against the town/driving switch. */
export function resolveTownRoom(room: string | null | undefined, enabled = ENABLE_TOWN_DRIVING): string | null {
  if (!room) return null;
  if (!enabled && (room === 'home' || room === 'town')) return 'exterior';
  return room;
}

export const CREDITS = {
  developer: 'Joshking',
  collaborators: 'Claude (Art, 3D Models, Asset Tools & Design Reviews)',
  sponsors: [
    'ElevenLabs (Sound — in progress)',
    'fal.ai (Office window views & boardroom portraits)',
    'Meshy (Coach, crowd & matchday staff)',
  ],
  sketchfabVehicles: [
    {
      title: "Asti Stradale '89 - Low poly model",
      url: 'https://sketchfab.com/3d-models/asti-stradale-89-low-poly-model-97b15b067111443ebe05840137b49c65',
    },
    {
      title: "Cheetah '84 - Low poly Model",
      url: 'https://sketchfab.com/3d-models/cheetah-84-low-poly-model-c967ab4abbc54ae4b7933fd81a86c99c',
    },
    {
      title: "Compact '07 - Low poly model",
      url: 'https://sketchfab.com/3d-models/compact-07-low-poly-model-25c6874d173a4f6ca63e150bbd505686',
    },
    {
      title: "JDM Sport '99 - Low Poly model",
      url: 'https://sketchfab.com/3d-models/jdm-sport-99-low-poly-model-6dd4ae19c454414d9eed2bc524515d78',
    },
    {
      title: "Kiri '10 - Low poly model",
      url: 'https://sketchfab.com/3d-models/kiri-10-low-poly-model-7fd6e15785fa4aa9bfd6e31eb7c97ba6',
    },
    {
      title: "LCT 3000 '95 - Low poly model",
      url: 'https://sketchfab.com/3d-models/lct-3000-95-low-poly-model-663a0953c038434a918cb85725c88ffa',
    },
    {
      title: "Roadster '00 - Low poly model",
      url: 'https://sketchfab.com/3d-models/roadster-00-low-poly-model-82fd2008ce304df688ec4dfcd42d41ce',
    },
    {
      title: "Saba V12 '95 - Low poly model",
      url: 'https://sketchfab.com/3d-models/saba-v12-95-low-poly-model-3ab977050c334c13b6abb5de078b4957',
    },
    {
      title: "Shvan '92 - Low poly model",
      url: 'https://sketchfab.com/3d-models/shvan-92-low-poly-model-09d718c9cf72401b8534d265a06a803f',
    },
    {
      title: "Thunderbolt '96 - Low Poly Model",
      url: 'https://sketchfab.com/3d-models/thunderbolt-96-low-poly-model-25a4ff2002834ec1b4441c57ecd7ca9f',
    },
  ],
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
