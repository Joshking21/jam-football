import { describe, expect, it } from 'vitest';
import { playerVoicePath, voiceAccent } from '../../src/audio/voiceAccent';

describe('voiceAccent', () => {
  it('maps every league nationality to an accent folder', () => {
    expect(voiceAccent('NGA')).toBe('waf');
    expect(voiceAccent('SEN')).toBe('waf');
    expect(voiceAccent('BRA')).toBe('lat');
    expect(voiceAccent('IRL')).toBe('celt');
    expect(voiceAccent('GER')).toBe('neu');
    expect(voiceAccent('FRA')).toBe('fra');
    expect(voiceAccent('ENG')).toBe('eng');
  });
  it('falls back to English for unknown nations', () => {
    expect(voiceAccent('XXX')).toBe('eng');
    expect(voiceAccent(undefined)).toBe('eng');
  });
  it('builds the manifest path', () => {
    expect(playerVoicePath('open_01', 'ghA')).toBe('audio/vo/players/waf/open_01.mp3');
  });
});
