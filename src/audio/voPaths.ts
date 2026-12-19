// Asset paths for every spoken line and music track (SPEC §17.2, §17.4).
// public/asset-manifest.json lists files relative to public/assets/, so every audio key starts with `audio/`.
// These builders are the single source of the names tools/eleven/vo.py and music.py write; the manifest test
// (tests/audio/voPaths.test.ts) checks each path the game asks for against the manifest.
import type { MusicTrackId } from './types';
import { voiceAccent } from './voiceAccent';

export type VoGroup =
  | 'commentary'
  | 'names'
  | 'clubs'
  | 'coach'
  | 'coach_names'
  | 'assistant'
  | 'owner'
  | 'physio'
  | 'press'
  | 'players';

/** Manifest key of one voice line: `audio/vo/{group}/{id}.mp3`. */
export const voPath = (group: VoGroup, id: string, nationality?: string | null): string =>
  group === 'players'
    ? `audio/vo/players/${voiceAccent(nationality)}/${id}.mp3` // one take per accent group, picked by nationality
    : `audio/vo/${group}/${id}.mp3`;

/** Manifest key of a music track: `audio/music/{track}.mp3`. */
export const musicPath = (track: MusicTrackId): string => `audio/music/${track}.mp3`;

/** The coach's answer to a press question (`vo/coach/press_{questionId}_{answerId}.mp3`). */
export const pressAnswerLineId = (questionId: string, answerId: string): string =>
  `press_${questionId}_${answerId}`;

/** A player's spoken reaction to a coach reply in a conversation. */
export const playerReactionLineId = (replyId: string): string => `${replyId}_reaction`;

/** Any audio path as the manifest key (`crowd/x.mp3` and `audio/crowd/x.mp3` both give `audio/crowd/x.mp3`). */
export const audioManifestKey = (path: string): string =>
  path.startsWith('audio/') ? path : `audio/${path}`;

/** Which voice folder a club.json speaker's lines live in (directors share the owner's folder). */
export const clubSpeakerGroup = (
  speaker: 'coach' | 'assistant' | 'owner' | 'director' | 'physio' | 'player',
): VoGroup =>
  speaker === 'director' ? 'owner' : speaker === 'player' ? 'players' : speaker;
