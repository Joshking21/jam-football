// @ts-nocheck: reads files with node:fs (the app tsconfig has no Node types); vitest runs it fine.
import { describe, it, expect } from 'vitest';
// SPEC §17.2/§17.4: every voice and music path the game asks for must be a real file in public/asset-manifest.json.
// (We once shipped an engine that asked for `crowd/...` while the manifest said `audio/crowd/...`: nothing ever played.)
// The requested paths below are built with the same builders the engine uses (src/audio/voPaths.ts), from the same
// content files tools/eleven/vo.py voices. A group left out on purpose goes in SKIPPED with the reason.
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  voPath,
  musicPath,
  audioManifestKey,
  pressAnswerLineId,
  playerReactionLineId,
  clubSpeakerGroup,
  VoGroup,
} from '@/audio/voPaths';

const ROOT = resolve(__dirname, '../..');
const read = (p: string) => JSON.parse(readFileSync(resolve(ROOT, p), 'utf-8'));
const manifest: { files: Record<string, { bytes: number }> } = read('public/asset-manifest.json');
const has = (key: string) => key in manifest.files;

/** Groups deliberately not voiced in this build (falls back to captions + synth). Keep the reason. */
const SKIPPED: Partial<Record<VoGroup | 'music', string>> = {};

type Req = { group: VoGroup | 'music'; key: string };

function requested(): Req[] {
  const out: Req[] = [];
  // Player lines exist once per accent group: ask for each (one nation stands for each group).
  const add = (group: VoGroup, id: string) => {
    if (group !== 'players') return void out.push({ group, key: voPath(group, id) });
    for (const nat of ['ENG', 'SCO', 'NGA', 'BRA', 'FRA', 'NED']) out.push({ group, key: voPath(group, id, nat) });
  };
  const content = (n: string) => read(`src/content/${n}`);

  for (const l of content('commentary.json').lines) add('commentary', l.id);
  const world = read('src/core/world/world.snapshot.json');
  for (const id of Object.keys(world.players)) {
    add('names', id);
    add('coach_names', id);
  }
  const clubs = Array.isArray(world.clubs) ? world.clubs.map((c: { id: string }) => c.id) : Object.keys(world.clubs);
  for (const id of clubs) add('clubs', id);

  const talks = content('talks.json');
  for (const ctx of Object.values(talks) as Record<string, { managerLines?: { id: string }[] }>[])
    for (const tone of Object.values(ctx)) for (const l of tone.managerLines ?? []) add('coach', l.id);

  for (const q of content('press.json').questions) {
    add('press', q.id);
    for (const a of q.answers) add('coach', pressAnswerLineId(q.id, a.id));
  }

  const convs = content('conversations.json');
  for (const kind of Object.values(convs) as { openings?: { id: string; replies?: { id: string; playerReaction?: string }[] }[] }[])
    for (const o of kind.openings ?? []) {
      add('players', o.id);
      for (const r of o.replies ?? []) {
        add('coach', r.id);
        if (r.playerReaction) add('players', playerReactionLineId(r.id));
      }
    }

  for (const l of content('club.json').lines) add(clubSpeakerGroup(l.speaker), l.id);
  for (const l of content('training.json').oneToOne) add(l.speaker === 'coach' ? 'coach' : 'players', l.id);

  const assistant = content('assistant.json');
  for (const k of ['stingers', 'greetings', 'halfTimeOpeners', 'postMatchOpeners'])
    for (const l of assistant[k] ?? []) add('assistant', l.id);
  // speakAssistantStinger asks for stinger_1..6 by number.
  for (let i = 1; i <= 6; i++) add('assistant', `stinger_${i}`);

  for (const t of ['title_theme', 'menu_loop', 'season_end'] as const) out.push({ group: 'music', key: musicPath(t) });
  return out;
}

describe('audio paths against the asset manifest', () => {
  const reqs = requested();

  it('builds manifest-style keys (audio/...)', () => {
    expect(voPath('coach', 'x')).toBe('audio/vo/coach/x.mp3');
    expect(voPath('players', 'x', 'GHA')).toBe('audio/vo/players/waf/x.mp3');
    expect(musicPath('menu_loop')).toBe('audio/music/menu_loop.mp3');
    expect(audioManifestKey('music/title_theme.mp3')).toBe('audio/music/title_theme.mp3');
    expect(audioManifestKey('audio/sfx/ui_click.mp3')).toBe('audio/sfx/ui_click.mp3');
    for (const r of reqs) expect(r.key.startsWith('audio/')).toBe(true);
  });

  const groups = [...new Set(reqs.map((r) => r.group))];
  for (const g of groups) {
    const keys = [...new Set(reqs.filter((r) => r.group === g).map((r) => r.key))];
    const fn = SKIPPED[g] ? it.skip : it;
    fn(`every ${g} path the game asks for is in the manifest (${keys.length})`, () => {
      const missing = keys.filter((k) => !has(k));
      expect(missing.slice(0, 10)).toEqual([]);
    });
  }

  it('every voice file in the manifest is one the game asks for (no wrong names or folders)', () => {
    const asked = new Set(reqs.map((r) => r.key));
    const orphans = Object.keys(manifest.files).filter(
      (k) => (k.startsWith('audio/vo/') || k.startsWith('audio/music/')) && !asked.has(k),
    );
    expect(orphans).toEqual([]);
  });

  it('every voice and music file on disk is a real, non-empty MP3', () => {
    for (const r of reqs) {
      if (!has(r.key)) continue;
      const file = resolve(ROOT, 'public/assets', r.key);
      expect(existsSync(file)).toBe(true);
      const b = readFileSync(file);
      expect(b.length).toBeGreaterThan(1000);
      // ID3 tag or an MPEG audio frame sync.
      const id3 = b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33;
      const sync = b[0] === 0xff && (b[1]! & 0xe0) === 0xe0;
      expect(id3 || sync).toBe(true);
    }
  });
});
