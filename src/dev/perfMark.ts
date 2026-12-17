// Dev-only performance timing marks (Step 4).
// Every call is guarded by import.meta.env.DEV so production builds eliminate all strings and calls.

export interface PerfSpanEntry {
  phase: string;
  name: string;
  startMs: number;
  endMs: number;
  durationMs: number;
  extra?: Record<string, number | string>;
}

interface PerfWindowHook {
  __perf?: {
    mark?: (label: string) => void;
    recordSpan?: (entry: PerfSpanEntry) => void;
  };
}

export function isPerfEnabled(): boolean {
  if (!import.meta.env.DEV) return false;
  return typeof window !== 'undefined' && Boolean((window as unknown as PerfWindowHook).__perf);
}

export function perfMark(label: string): void {
  if (!import.meta.env.DEV) return;
  if (typeof window === 'undefined') return;
  (window as unknown as PerfWindowHook).__perf?.mark?.(label);
}

export function perfNow(): number {
  if (!import.meta.env.DEV) return 0;
  return typeof performance !== 'undefined' ? performance.now() : 0;
}

export function perfRecordSpan(
  phase: string,
  name: string,
  startMs: number,
  extra?: Record<string, number | string>,
): void {
  if (!import.meta.env.DEV) return;
  if (typeof window === 'undefined') return;
  const hook = (window as unknown as PerfWindowHook).__perf;
  if (!hook) return;
  const endMs = performance.now();
  const durationMs = Math.round((endMs - startMs) * 100) / 100;
  hook.recordSpan?.({
    phase,
    name,
    startMs: Math.round(startMs * 100) / 100,
    endMs: Math.round(endMs * 100) / 100,
    durationMs,
    extra,
  });
  hook.mark?.(`span:${phase}:${name}:${durationMs}ms`);
}
