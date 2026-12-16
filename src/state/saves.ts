// Implements SPEC §20.1, §20.3, §20.4 Saves management via IndexedDB (idb-keyval)
import { createStore, get, set, del, entries } from 'idb-keyval';
import { GameState } from '@/core/types';
import { SAVE_VERSION } from '@/config/constants';

const savesStore = typeof window !== 'undefined' ? createStore('touchline', 'saves') : undefined;

let hasRequestedPersist = false;

/**
 * On first successful save, call navigator.storage.persist() once (SPEC §20.1).
 */
async function requestPersistence(): Promise<void> {
  if (hasRequestedPersist) return;
  if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) {
    hasRequestedPersist = true;
    try {
      await navigator.storage.persist();
    } catch {
      // Ignore errors per SPEC §20.1
    }
  }
}

/**
 * Check if IndexedDB is available (SPEC §20.1 - e.g. some private browsing modes).
 */
export async function isIndexedDbAvailable(): Promise<boolean> {
  if (typeof window === 'undefined' || !window.indexedDB) return false;
  try {
    const probe = window.indexedDB.open('__touchline_probe');
    return new Promise((resolve) => {
      probe.onsuccess = () => {
        try {
          probe.result.close();
          window.indexedDB.deleteDatabase('__touchline_probe');
        } catch {}
        resolve(true);
      };
      probe.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}

export interface SaveMeta {
  clubId: string;
  clubName: string;
  matchday: number;
  managerName: string;
  savedAt: string;
  version: number;
}

export interface SavePayload {
  meta: SaveMeta;
  state: GameState;
}

export type SaveSlotKey = 'slot-1' | 'slot-2' | 'slot-3' | 'autosave';

export const INVALID_SAVE_FILE_MESSAGE = "That file isn't a Touchline save.";

export const SAVE_SLOT_LABELS: Record<SaveSlotKey, string> = {
  autosave: 'Autosave',
  'slot-1': 'Save Slot 1',
  'slot-2': 'Save Slot 2',
  'slot-3': 'Save Slot 3',
};

export function getSaveSlotLabel(slot: string): string {
  return (SAVE_SLOT_LABELS as Record<string, string>)[slot] ?? slot;
}

export function buildSaveMeta(state: GameState, savedAt = new Date().toISOString()): SaveMeta {
  const userClub = state.clubs[state.userClubId];
  return {
    clubId: state.userClubId,
    clubName: userClub ? userClub.name : state.userClubId,
    matchday: state.matchday,
    managerName: state.managerName,
    savedAt,
    version: SAVE_VERSION,
  };
}

export function formatSaveDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Unknown date';
  return d.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export async function saveGame(slot: SaveSlotKey, state: GameState): Promise<void> {
  if (!savesStore) return;
  const payload: SavePayload = {
    meta: buildSaveMeta(state),
    state,
  };
  await set(slot, payload, savesStore);
  await requestPersistence();
}

export async function loadGame(slot: SaveSlotKey | string): Promise<GameState | null> {
  if (!savesStore) return null;
  const payload = await get<SavePayload>(slot, savesStore);
  return payload ? payload.state : null;
}

export async function getSaveMeta(slot: SaveSlotKey | string): Promise<SaveMeta | null> {
  if (!savesStore) return null;
  const payload = await get<SavePayload>(slot, savesStore);
  return payload ? payload.meta : null;
}

export async function listAllSaves(): Promise<Array<{ slot: string; meta: SaveMeta }>> {
  if (!savesStore) return [];
  const allEntries = await entries<string, SavePayload>(savesStore);
  return allEntries.map(([slot, payload]) => ({
    slot,
    meta: payload.meta,
  }));
}

export async function deleteSaveSlot(slot: string): Promise<void> {
  if (!savesStore) return;
  await del(slot, savesStore);
}

/**
 * Export save slot as JSON file download (SPEC §20.4)
 * Filename format: touchline-save-<club>-md<matchday>.json
 */
export async function exportSaveToFile(slot: SaveSlotKey | string): Promise<boolean> {
  if (!savesStore) return false;
  const payload = await get<SavePayload>(slot, savesStore);
  if (!payload) return false;

  const jsonStr = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const clubId = payload.meta.clubId || 'save';
  const md = payload.meta.matchday ?? 0;
  a.href = url;
  a.download = `touchline-save-${clubId}-md${md}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return true;
}

/**
 * Parse and validate a user-selected JSON save file without writing to storage.
 */
export async function parseSaveFile(
  file: File,
): Promise<{ success: boolean; message: string; state?: GameState; meta?: SaveMeta }> {
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object') {
      return { success: false, message: INVALID_SAVE_FILE_MESSAGE };
    }
    const state = (data.state ?? data) as GameState;
    if (
      !state ||
      typeof state !== 'object' ||
      typeof state.userClubId !== 'string' ||
      !state.userClubId ||
      typeof state.version !== 'number' ||
      !state.clubs ||
      typeof state.clubs !== 'object' ||
      !state.clubs[state.userClubId] ||
      !state.players ||
      typeof state.players !== 'object'
    ) {
      return { success: false, message: INVALID_SAVE_FILE_MESSAGE };
    }
    const rawMeta = data.meta as Partial<SaveMeta> | undefined;
    const meta: SaveMeta =
      rawMeta && typeof rawMeta.clubName === 'string' && typeof rawMeta.matchday === 'number'
        ? {
            clubId: rawMeta.clubId || state.userClubId,
            clubName: rawMeta.clubName,
            matchday: rawMeta.matchday,
            managerName: rawMeta.managerName || state.managerName || 'Manager',
            savedAt: rawMeta.savedAt || new Date().toISOString(),
            version: typeof rawMeta.version === 'number' ? rawMeta.version : SAVE_VERSION,
          }
        : buildSaveMeta(state);
    return { success: true, message: 'Valid save file.', state, meta };
  } catch {
    return { success: false, message: INVALID_SAVE_FILE_MESSAGE };
  }
}

/**
 * Import save from a user-selected JSON File (SPEC §20.4)
 */
export async function importSaveFromFile(
  file: File,
  targetSlot: SaveSlotKey = 'slot-1',
): Promise<{ success: boolean; message: string; state?: GameState; meta?: SaveMeta }> {
  const parsed = await parseSaveFile(file);
  if (!parsed.success || !parsed.state) {
    return { success: false, message: parsed.message };
  }
  await saveGame(targetSlot, parsed.state);
  return {
    success: true,
    message: `Save imported into ${getSaveSlotLabel(targetSlot)}.`,
    state: parsed.state,
    meta: parsed.meta,
  };
}

// --- Debounced Autosave (SPEC §20.3) ---
let autosaveTimer: ReturnType<typeof setTimeout> | null = null;
let autosaveIdleId: number | null = null;
let pendingStateForAutosave: GameState | null = null;
let autosaveGeneration = 0;

/**
 * Cancel any pending debounced or idle-queued autosave (e.g. before deleting all saves).
 */
export function cancelPendingAutosave(): void {
  autosaveGeneration += 1;
  if (autosaveTimer !== null) {
    clearTimeout(autosaveTimer);
    autosaveTimer = null;
  }
  if (
    autosaveIdleId !== null &&
    typeof window !== 'undefined' &&
    typeof (window as any).cancelIdleCallback === 'function'
  ) {
    (window as any).cancelIdleCallback(autosaveIdleId);
  }
  autosaveIdleId = null;
  pendingStateForAutosave = null;
}

export function triggerDebouncedAutosave(state: GameState): void {
  // Never save during a match per SPEC §20.3
  if (state.phase === 'Match') return;

  cancelPendingAutosave();
  pendingStateForAutosave = state;
  const gen = autosaveGeneration;

  autosaveTimer = setTimeout(() => {
    autosaveTimer = null;
    if (gen !== autosaveGeneration || !pendingStateForAutosave) return;
    const stateToSave = pendingStateForAutosave;
    pendingStateForAutosave = null;

    if (
      typeof window !== 'undefined' &&
      typeof (window as any).requestIdleCallback === 'function'
    ) {
      autosaveIdleId = (window as any).requestIdleCallback(
        () => {
          autosaveIdleId = null;
          if (gen !== autosaveGeneration) return;
          saveGame('autosave', stateToSave).catch(() => {});
        },
        { timeout: 1000 },
      );
    } else {
      saveGame('autosave', stateToSave).catch(() => {});
    }
  }, 1000);
}

export function flushAutosaveNow(state: GameState): void {
  if (state.phase === 'Match') return;
  cancelPendingAutosave();
  saveGame('autosave', state).catch(() => {});
}

// Save on visibilitychange to hidden and pagehide (SPEC §20.3)
if (typeof window !== 'undefined') {
  window.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && pendingStateForAutosave) {
      flushAutosaveNow(pendingStateForAutosave);
    }
  });

  window.addEventListener('pagehide', () => {
    if (pendingStateForAutosave) {
      flushAutosaveNow(pendingStateForAutosave);
    }
  });
}
