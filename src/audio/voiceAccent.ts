// Player voice lines are recorded once per accent group (public/assets/audio/vo/players/<accent>/<lineId>.mp3).
// The speaking player's nationality picks the folder. Same map as tools/eleven/voices.json "_accents".
export type VoiceAccent = 'eng' | 'celt' | 'waf' | 'lat' | 'fra' | 'neu';

const ACCENT_BY_NATION: Record<string, VoiceAccent> = {
  ENG: 'eng', SCO: 'celt', IRL: 'celt', WAL: 'celt',
  NGA: 'waf', GHA: 'waf', SEN: 'waf', CIV: 'waf', CMR: 'waf',
  BRA: 'lat', POR: 'lat', ESP: 'lat', ARG: 'lat', URU: 'lat', COL: 'lat', MEX: 'lat',
  FRA: 'fra', BEL: 'fra',
  NED: 'neu', GER: 'neu', DEN: 'neu', SWE: 'neu', NOR: 'neu',
};

export function voiceAccent(nationality: string | undefined | null): VoiceAccent {
  return (nationality && ACCENT_BY_NATION[nationality.toUpperCase()]) || 'eng';
}

/** Manifest-relative path of a player's voice line, e.g. audio/vo/players/waf/open_01.mp3 */
export function playerVoicePath(lineId: string, nationality: string | undefined | null): string {
  return `audio/vo/players/${voiceAccent(nationality)}/${lineId}.mp3`;
}
