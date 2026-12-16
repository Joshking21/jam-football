import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createNewGame } from '@/core/game/newGame';

const mockSet = vi.fn(async () => undefined);
const mockGet = vi.fn(async () => undefined);
const mockDel = vi.fn(async () => undefined);
const mockEntries = vi.fn(async () => []);
const mockCreateStore = vi.fn(() => ({ __mockStore: true }));

vi.mock('idb-keyval', () => ({
  createStore: mockCreateStore,
  set: mockSet,
  get: mockGet,
  del: mockDel,
  entries: mockEntries,
}));

describe('saves.ts — cancelPendingAutosave & save file validation', () => {
  const originalWindow = globalThis.window;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetModules();
    mockSet.mockClear();
    mockGet.mockClear();
    mockDel.mockClear();
    mockEntries.mockClear();
    mockCreateStore.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
    if (originalWindow === undefined) {
      delete (globalThis as any).window;
    } else {
      (globalThis as any).window = originalWindow;
    }
  });

  it('cancels a pending debounced autosave before the 1s timer fires', async () => {
    (globalThis as any).window = {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };

    const { triggerDebouncedAutosave, cancelPendingAutosave } = await import('@/state/saves');
    const state = createNewGame({ seed: 11, userClubId: 'c01', managerName: 'Boss' });

    triggerDebouncedAutosave(state);
    vi.advanceTimersByTime(500);
    cancelPendingAutosave();

    await vi.advanceTimersByTimeAsync(5000);
    expect(mockSet).not.toHaveBeenCalled();
  });

  it('cancels a pending autosave even after the timer queues requestIdleCallback', async () => {
    const idleCallbacks = new Map<number, () => void>();
    let nextIdleId = 1;
    const cancelIdleCallback = vi.fn((id: number) => {
      idleCallbacks.delete(id);
    });
    const requestIdleCallback = vi.fn((cb: () => void) => {
      const id = nextIdleId++;
      idleCallbacks.set(id, cb);
      return id;
    });

    (globalThis as any).window = {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      requestIdleCallback,
      cancelIdleCallback,
    };

    const { triggerDebouncedAutosave, cancelPendingAutosave } = await import('@/state/saves');
    const state = createNewGame({ seed: 12, userClubId: 'c01', managerName: 'Boss' });

    triggerDebouncedAutosave(state);
    vi.advanceTimersByTime(1000);
    expect(requestIdleCallback).toHaveBeenCalledTimes(1);

    // Grab the callback before cancel to also prove the generation guard blocks late execution
    const queuedCb = Array.from(idleCallbacks.values())[0];
    cancelPendingAutosave();
    expect(cancelIdleCallback).toHaveBeenCalledTimes(1);

    queuedCb?.();
    await vi.advanceTimersByTimeAsync(1000);
    expect(mockSet).not.toHaveBeenCalled();
  });

  it('writes autosave normally when not cancelled', async () => {
    (globalThis as any).window = {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };

    const { triggerDebouncedAutosave } = await import('@/state/saves');
    const state = createNewGame({ seed: 13, userClubId: 'c01', managerName: 'Boss' });

    triggerDebouncedAutosave(state);
    await vi.advanceTimersByTimeAsync(1050);

    expect(mockSet).toHaveBeenCalledTimes(1);
    expect((mockSet.mock.calls[0] as unknown as [string])[0]).toBe('autosave');
  });

  it('rejects corrupt or non-Touchline JSON with a human-readable message', async () => {
    (globalThis as any).window = {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };

    const { parseSaveFile, INVALID_SAVE_FILE_MESSAGE } = await import('@/state/saves');

    const badJsonFile = { text: async () => '{not valid json' } as File;
    const res1 = await parseSaveFile(badJsonFile);
    expect(res1.success).toBe(false);
    expect(res1.message).toBe(INVALID_SAVE_FILE_MESSAGE);

    const wrongShapeFile = { text: async () => JSON.stringify({ hello: 'world' }) } as File;
    const res2 = await parseSaveFile(wrongShapeFile);
    expect(res2.success).toBe(false);
    expect(res2.message).toBe(INVALID_SAVE_FILE_MESSAGE);
  });
});
