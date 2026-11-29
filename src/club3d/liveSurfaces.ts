// Which room and surface each management screen lives on (SPEC §11.25.3, docs/WIP-club-build.md §1).
// The screen is a DOM panel laid exactly over the surface mesh (tableMode.ts solves the camera). A room whose model
// has no such mesh yet shows the panel centred over the room instead.
import type { RoomId } from './types';

export interface ScreenSurface {
  room: RoomId;
  /** The hotspot the coach uses (its focus view is the fallback shot). */
  hotspotId: string;
  /** The mesh the panel lies on, named in the room's glb or made in code. */
  surfaceId: string;
}

export const SCREEN_SURFACES: Record<string, ScreenSurface> = {
  hub: { room: 'office', hotspotId: 'desk_hub', surfaceId: 'screen_desk' },
  inbox: { room: 'office', hotspotId: 'desk_hub', surfaceId: 'screen_desk' },
  club: { room: 'office', hotspotId: 'desk_hub', surfaceId: 'screen_desk' },
  transfers: { room: 'office', hotspotId: 'desk_hub', surfaceId: 'screen_desk' },
  league: { room: 'office', hotspotId: 'wall_tv', surfaceId: 'screen_tv' },
  fixtures: { room: 'office', hotspotId: 'wall_tv', surfaceId: 'screen_tv' },
  weekSummary: { room: 'office', hotspotId: 'wall_tv', surfaceId: 'screen_tv' },
  tactics: { room: 'office', hotspotId: 'whiteboard_tactics', surfaceId: 'screen_table' },
  squad: { room: 'dressing', hotspotId: 'squad_board', surfaceId: 'screen_squad_board' },
  preMatch: { room: 'dressing', hotspotId: 'dressing_board', surfaceId: 'screen_brief_board' },
  fullTime: { room: 'dressing', hotspotId: 'dressing_board', surfaceId: 'screen_brief_board' },
  training: { room: 'training', hotspotId: 'training_clipboard', surfaceId: 'screen_week_board' },
};

/** Screens shown as panels in the club (the rest are full-screen: title, new game, match, season end...). */
export function isSurfaceScreen(screen: string): boolean {
  return screen in SCREEN_SURFACES;
}

/** The screen a hotspot opens when the coach uses it (E / click). */
export function surfaceForHotspot(hotspotId: string): string | null {
  for (const [screen, s] of Object.entries(SCREEN_SURFACES)) if (s.hotspotId === hotspotId) return screen;
  return null;
}
