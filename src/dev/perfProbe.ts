// Dev-only performance probe (activated only via ?perf=1 in DEV builds; tree-shaken out of production).
// Reads existing scene globals (window.__clubScene / window.__club3d / window.__matchScene) without modifying game code.

import type { PerfSpanEntry } from './perfMark';

export const PERF_PROBE_SENTINEL = '__TOUCHLINE_PERF_PROBE_V1__';

export interface CoachPositionSample {
  x: number;
  z: number;
  yaw: number;
}

export interface NearestDoorInfo {
  room: string;
  distM: number;
}

export interface PerfHitch {
  tMs: number;
  dtMs: number;
  over50: boolean;
  room: string | null;
  pos: CoachPositionSample | null;
  nearestDoor: NearestDoorInfo | null;
  programsBefore: number | null;
  programsAfter: number | null;
  programsDelta: number;
  calls: number | null;
  triangles: number | null;
}

export interface PerfSecondSample {
  tMs: number;
  calls: number | null;
  triangles: number | null;
  passes: number | null;
  geometries: number | null;
  textures: number | null;
  programs: number | null;
  heapUsedMB: number | null;
  room: string | null;
  pos: CoachPositionSample | null;
}

export interface PerfMarker {
  label: string;
  tMs: number;
  room: string | null;
  pos: CoachPositionSample | null;
  programs: number | null;
  heapUsedMB: number | null;
}

export interface PerfReport {
  probeId: string;
  url: string;
  viewport: { width: number; height: number; dpr: number };
  activeScene: 'club' | 'match' | 'none';
  rendererPixelRatio: number | null;
  drawingBuffer: { width: number; height: number } | null;
  durationMs: number;
  frameCount: number;
  fpsMedian: number;
  fpsMean: number;
  onePercentLowFps: number;
  frameTimeMs: {
    p50: number;
    p95: number;
    p99: number;
    max: number;
    min: number;
    mean: number;
  };
  hitchesOver33Count: number;
  hitchesOver50Count: number;
  hitches: PerfHitch[];
  rendererSummary: {
    calls: { median: number | null; max: number | null };
    triangles: { median: number | null; max: number | null };
    passes: { median: number | null; max: number | null };
    geometries: { max: number | null };
    textures: { max: number | null };
    programs: {
      start: number | null;
      end: number | null;
      max: number | null;
      delta: number | null;
    };
  };
  heapSummary: {
    available: boolean;
    startMB: number | null;
    endMB: number | null;
    peakMB: number | null;
    deltaMB: number | null;
  };
  samples: PerfSecondSample[];
  markers: PerfMarker[];
  spans: PerfSpanEntry[];
}

export interface PerfProbeApi {
  reset: () => void;
  mark: (label: string) => void;
  recordSpan: (entry: PerfSpanEntry) => void;
  getSpans: () => PerfSpanEntry[];
  report: () => PerfReport;
  stop: () => void;
}

interface AnyRenderer {
  info?: {
    render?: { calls?: number; triangles?: number };
    memory?: { geometries?: number; textures?: number };
    programs?: unknown[];
  };
  domElement?: HTMLCanvasElement;
  getPixelRatio?: () => number;
  render?: (...args: unknown[]) => unknown;
  __perfWrapped?: boolean;
  __perfAcc?: { calls: number; triangles: number; passes: number };
}

interface AnyClubScene {
  renderer?: AnyRenderer;
  currentRoomId?: string;
  getSavedLocation?: () => { room: string; x: number; z: number; yaw: number };
}

interface AnyMatchScene {
  renderer?: AnyRenderer;
}

// Corridor doorway positions matching src/club3d/building.ts DOORWAYS (duplicated here so src/club3d/ is untouched).
const CORRIDOR_DOORS: ReadonlyArray<{ room: string; x: number; z: number }> = [
  { room: 'office', x: -12, z: 1.5 },
  { room: 'boardroom', x: -6.6, z: 1.5 },
  { room: 'dressing', x: 1.5, z: 1.5 },
  { room: 'press', x: -5, z: -3.0 },
  { room: 'tunnel', x: 10.5, z: 1.5 },
];

const INDOOR_ROOMS = new Set(['corridor', 'office', 'boardroom', 'dressing', 'press', 'tunnel']);

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx] ?? 0;
}

function medianNullable(values: Array<number | null>): number | null {
  const nums = values.filter((v): v is number => v !== null && Number.isFinite(v));
  if (nums.length === 0) return null;
  nums.sort((a, b) => a - b);
  return round2(percentile(nums, 50));
}

function maxNullable(values: Array<number | null>): number | null {
  let max: number | null = null;
  for (const v of values) {
    if (v !== null && Number.isFinite(v) && (max === null || v > max)) max = v;
  }
  return max === null ? null : round2(max);
}

function readHeapUsedMB(): number | null {
  const mem = (performance as unknown as { memory?: { usedJSHeapSize?: number } }).memory;
  if (!mem || typeof mem.usedJSHeapSize !== 'number') return null;
  return round2(mem.usedJSHeapSize / (1024 * 1024));
}

function getActiveScene(): {
  kind: 'club' | 'match' | 'none';
  renderer: AnyRenderer | null;
  club: AnyClubScene | null;
} {
  const win = window as unknown as {
    __matchScene?: AnyMatchScene;
    __clubScene?: AnyClubScene;
    __club3d?: AnyClubScene;
  };
  const match = win.__matchScene ?? null;
  const club = win.__clubScene ?? win.__club3d ?? null;

  if (match?.renderer && match.renderer.domElement?.isConnected !== false) {
    return { kind: 'match', renderer: match.renderer, club: null };
  }
  if (club?.renderer && club.renderer.domElement?.isConnected !== false) {
    return { kind: 'club', renderer: club.renderer, club };
  }
  if (match?.renderer) return { kind: 'match', renderer: match.renderer, club: null };
  if (club?.renderer) return { kind: 'club', renderer: club.renderer, club };
  return { kind: 'none', renderer: null, club };
}

function readCoachState(club: AnyClubScene | null): {
  room: string | null;
  pos: CoachPositionSample | null;
  nearestDoor: NearestDoorInfo | null;
} {
  if (!club) return { room: null, pos: null, nearestDoor: null };
  let room: string | null = typeof club.currentRoomId === 'string' ? club.currentRoomId : null;
  let pos: CoachPositionSample | null = null;
  if (typeof club.getSavedLocation === 'function') {
    try {
      const loc = club.getSavedLocation();
      if (loc) {
        if (typeof loc.room === 'string') room = loc.room;
        if (typeof loc.x === 'number' && typeof loc.z === 'number') {
          pos = { x: round2(loc.x), z: round2(loc.z), yaw: round2(loc.yaw ?? 0) };
        }
      }
    } catch {
      // Ignore transient location errors while scene is initializing
    }
  }
  let nearestDoor: NearestDoorInfo | null = null;
  if (pos && room && INDOOR_ROOMS.has(room)) {
    let best: NearestDoorInfo | null = null;
    for (const d of CORRIDOR_DOORS) {
      const dist = Math.hypot(pos.x - d.x, pos.z - d.z);
      if (!best || dist < best.distM) {
        best = { room: d.room, distM: round2(dist) };
      }
    }
    nearestDoor = best;
  }
  return { room, pos, nearestDoor };
}

/**
 * Wrap renderer.render once so multi-pass composers (e.g. MatchScene postPipeline) accumulate
 * total draw calls and triangles across every pass in a frame instead of only reporting the final quad.
 */
function ensureRenderAccumulator(renderer: AnyRenderer | null): void {
  if (!renderer || renderer.__perfWrapped || typeof renderer.render !== 'function') return;
  const origRender = renderer.render;
  renderer.__perfAcc = { calls: 0, triangles: 0, passes: 0 };
  renderer.__perfWrapped = true;
  renderer.render = function wrappedPerfRender(this: AnyRenderer, ...args: unknown[]) {
    const out = origRender.apply(this, args);
    const r = this.info?.render;
    if (this.__perfAcc && r) {
      this.__perfAcc.calls += r.calls ?? 0;
      this.__perfAcc.triangles += r.triangles ?? 0;
      this.__perfAcc.passes += 1;
    }
    return out;
  };
}

function readProgramsCount(renderer: AnyRenderer | null): number | null {
  const progs = renderer?.info?.programs;
  return Array.isArray(progs) ? progs.length : null;
}

export function startPerfProbe(): PerfProbeApi | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  if (params.get('perf') !== '1') return null;

  const win = window as unknown as { __perf?: PerfProbeApi };
  if (win.__perf) return win.__perf;

  let startTime = performance.now();
  let prevFrameTime: number | null = null;
  let lastSampleTime = startTime;
  let rafId: number | null = null;
  let stopped = false;

  let frameTimes: number[] = [];
  let hitches: PerfHitch[] = [];
  let samples: PerfSecondSample[] = [];
  let markers: PerfMarker[] = [];
  const spans: PerfSpanEntry[] = [];

  let prevPrograms: number | null = null;
  let startPrograms: number | null = null;
  let lastCalls: number | null = null;
  let lastTriangles: number | null = null;
  let lastPasses: number | null = null;

  const captureSecondSample = (now: number) => {
    const { renderer, club } = getActiveScene();
    ensureRenderAccumulator(renderer);
    const { room, pos } = readCoachState(club);
    const programs = readProgramsCount(renderer);
    if (startPrograms === null && programs !== null) startPrograms = programs;

    const mem = renderer?.info?.memory;
    const calls = lastCalls ?? renderer?.info?.render?.calls ?? null;
    const triangles = lastTriangles ?? renderer?.info?.render?.triangles ?? null;
    const passes = lastPasses ?? (calls !== null ? 1 : null);

    samples.push({
      tMs: Math.round(now - startTime),
      calls,
      triangles,
      passes,
      geometries: typeof mem?.geometries === 'number' ? mem.geometries : null,
      textures: typeof mem?.textures === 'number' ? mem.textures : null,
      programs,
      heapUsedMB: readHeapUsedMB(),
      room,
      pos,
    });
  };

  const reset = () => {
    startTime = performance.now();
    prevFrameTime = null;
    lastSampleTime = startTime;
    frameTimes = [];
    hitches = [];
    samples = [];
    markers = [];

    const { renderer } = getActiveScene();
    ensureRenderAccumulator(renderer);
    if (renderer?.__perfAcc) {
      renderer.__perfAcc.calls = 0;
      renderer.__perfAcc.triangles = 0;
      renderer.__perfAcc.passes = 0;
    }
    const progs = readProgramsCount(renderer);
    prevPrograms = progs;
    startPrograms = progs;
    lastCalls = null;
    lastTriangles = null;
    lastPasses = null;
    captureSecondSample(startTime);
  };

  const mark = (label: string) => {
    const now = performance.now();
    const { renderer, club } = getActiveScene();
    const { room, pos } = readCoachState(club);
    markers.push({
      label,
      tMs: Math.round(now - startTime),
      room,
      pos,
      programs: readProgramsCount(renderer),
      heapUsedMB: readHeapUsedMB(),
    });
  };

  const tick = (now: number) => {
    if (stopped) return;

    const { renderer, club } = getActiveScene();
    ensureRenderAccumulator(renderer);

    // Harvest per-frame accumulated draw counts (if any render passes happened since last rAF)
    if (renderer?.__perfAcc && renderer.__perfAcc.passes > 0) {
      lastCalls = renderer.__perfAcc.calls;
      lastTriangles = renderer.__perfAcc.triangles;
      lastPasses = renderer.__perfAcc.passes;
      renderer.__perfAcc.calls = 0;
      renderer.__perfAcc.triangles = 0;
      renderer.__perfAcc.passes = 0;
    }

    const currentPrograms = readProgramsCount(renderer);
    if (startPrograms === null && currentPrograms !== null) startPrograms = currentPrograms;

    if (prevFrameTime !== null) {
      const dt = now - prevFrameTime;
      frameTimes.push(dt);

      if (dt > 33) {
        const { room, pos, nearestDoor } = readCoachState(club);
        const programsBefore = prevPrograms;
        const programsAfter = currentPrograms;
        const programsDelta =
          programsBefore !== null && programsAfter !== null ? programsAfter - programsBefore : 0;
        hitches.push({
          tMs: Math.round(now - startTime),
          dtMs: round2(dt),
          over50: dt > 50,
          room,
          pos,
          nearestDoor,
          programsBefore,
          programsAfter,
          programsDelta,
          calls: lastCalls ?? renderer?.info?.render?.calls ?? null,
          triangles: lastTriangles ?? renderer?.info?.render?.triangles ?? null,
        });
      }
    }

    prevFrameTime = now;
    if (currentPrograms !== null) prevPrograms = currentPrograms;

    if (now - lastSampleTime >= 1000) {
      lastSampleTime = now;
      captureSecondSample(now);
    }

    rafId = window.requestAnimationFrame(tick);
  };

  const report = (): PerfReport => {
    const now = performance.now();
    const durationMs = Math.max(0, Math.round(now - startTime));
    const sorted = [...frameTimes].sort((a, b) => a - b);
    const frameCount = sorted.length;
    const sum = sorted.reduce((acc, v) => acc + v, 0);
    const mean = frameCount > 0 ? sum / frameCount : 0;
    const p50 = percentile(sorted, 50);
    const p95 = percentile(sorted, 95);
    const p99 = percentile(sorted, 99);
    const max = frameCount > 0 ? (sorted[frameCount - 1] ?? 0) : 0;
    const min = frameCount > 0 ? (sorted[0] ?? 0) : 0;

    const { kind, renderer } = getActiveScene();
    const endPrograms = readProgramsCount(renderer);
    const allPrograms = samples
      .map((s) => s.programs)
      .concat(endPrograms !== null ? [endPrograms] : []);
    const allHeaps = samples.map((s) => s.heapUsedMB).filter((v): v is number => v !== null);
    const curHeap = readHeapUsedMB();
    if (curHeap !== null) allHeaps.push(curHeap);

    const startMB = allHeaps.length > 0 ? (allHeaps[0] ?? null) : null;
    const endMB = allHeaps.length > 0 ? (allHeaps[allHeaps.length - 1] ?? null) : null;
    const peakMB = allHeaps.length > 0 ? round2(Math.max(...allHeaps)) : null;

    const canvas = renderer?.domElement;

    return {
      probeId: PERF_PROBE_SENTINEL,
      url: window.location.href,
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
        dpr: window.devicePixelRatio || 1,
      },
      activeScene: kind,
      rendererPixelRatio:
        typeof renderer?.getPixelRatio === 'function' ? round2(renderer.getPixelRatio()) : null,
      drawingBuffer:
        canvas && canvas.width > 0 && canvas.height > 0
          ? { width: canvas.width, height: canvas.height }
          : null,
      durationMs,
      frameCount,
      fpsMedian: p50 > 0 ? round2(1000 / p50) : 0,
      fpsMean: durationMs > 0 ? round2((frameCount * 1000) / durationMs) : 0,
      onePercentLowFps: p99 > 0 ? round2(1000 / p99) : 0,
      frameTimeMs: {
        p50: round2(p50),
        p95: round2(p95),
        p99: round2(p99),
        max: round2(max),
        min: round2(min),
        mean: round2(mean),
      },
      hitchesOver33Count: hitches.length,
      hitchesOver50Count: hitches.filter((h) => h.over50).length,
      hitches: [...hitches],
      rendererSummary: {
        calls: {
          median: medianNullable(samples.map((s) => s.calls)),
          max: maxNullable(samples.map((s) => s.calls)),
        },
        triangles: {
          median: medianNullable(samples.map((s) => s.triangles)),
          max: maxNullable(samples.map((s) => s.triangles)),
        },
        passes: {
          median: medianNullable(samples.map((s) => s.passes)),
          max: maxNullable(samples.map((s) => s.passes)),
        },
        geometries: {
          max: maxNullable(samples.map((s) => s.geometries)),
        },
        textures: {
          max: maxNullable(samples.map((s) => s.textures)),
        },
        programs: {
          start: startPrograms,
          end: endPrograms,
          max: maxNullable(allPrograms),
          delta:
            startPrograms !== null && endPrograms !== null ? endPrograms - startPrograms : null,
        },
      },
      heapSummary: {
        available: allHeaps.length > 0,
        startMB,
        endMB,
        peakMB,
        deltaMB: startMB !== null && endMB !== null ? round2(endMB - startMB) : null,
      },
      samples: [...samples],
      markers: [...markers],
      spans: [...spans],
    };
  };

  const recordSpan = (entry: PerfSpanEntry) => {
    spans.push(entry);
  };

  const getSpans = () => [...spans];

  const stop = () => {
    stopped = true;
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    delete win.__perf;
  };

  const api: PerfProbeApi = { reset, mark, recordSpan, getSpans, report, stop };
  win.__perf = api;
  reset();
  rafId = window.requestAnimationFrame(tick);
  return api;
}
