// Automatic GPU quality detection and preset resolution (Step 3)
import type { QualityPreset } from './types';

export type QualitySetting = 'Auto' | QualityPreset;

const LOW_GPU_PATTERNS: RegExp[] = [
  // Integrated Intel GPUs (HD, UHD, Iris, Iris Plus, Iris Pro, Iris Xe), excluding discrete Intel Arc
  /\bintel\b.*\b(hd|uhd|iris)\b/i,
  // Mobile / integrated ARM and Qualcomm GPUs
  /\b(mali|adreno)\b/i,
  // Software renderers without hardware GPU acceleration
  /\b(swiftshader|llvmpipe|softpipe|microsoft basic render)\b/i,
];

let cachedRenderer: string | null | undefined = undefined;

/**
 * Maps an unmasked WebGL renderer string to the automatic quality tier.
 * Integrated Intel (HD/UHD/Iris), Mali, Adreno, software renderers, or missing GPU info -> 'Low'.
 * Everything else (discrete NVIDIA/AMD/Intel Arc, Apple Silicon) -> 'Medium'.
 */
export function detectAutoQuality(glRenderer: string | null | undefined): 'Low' | 'Medium' {
  if (!glRenderer) return 'Low';
  const trimmed = glRenderer.trim();
  if (!trimmed) return 'Low';
  for (const pattern of LOW_GPU_PATTERNS) {
    if (pattern.test(trimmed)) return 'Low';
  }
  return 'Medium';
}

/**
 * Probes WEBGL_debug_renderer_info once and caches the unmasked GPU renderer string.
 * Returns null if WebGL or the debug renderer info extension is unavailable.
 */
export function detectGpuRenderer(): string | null {
  if (cachedRenderer !== undefined) return cachedRenderer;
  if (typeof document === 'undefined') {
    cachedRenderer = null;
    return null;
  }
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ??
      (canvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) {
      cachedRenderer = null;
      return null;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const raw = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null;
    cachedRenderer = typeof raw === 'string' && raw.trim() ? raw.trim() : null;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return cachedRenderer;
  } catch {
    cachedRenderer = null;
    return null;
  }
}

/**
 * Resolves a user quality setting ('Auto' | 'Low' | 'Medium' | 'High') to a concrete QualityPreset.
 */
export function resolveQuality(
  setting: QualitySetting | undefined,
  glRenderer?: string | null,
): QualityPreset {
  if (setting === 'Low' || setting === 'Medium' || setting === 'High') {
    return setting;
  }
  const renderer = glRenderer !== undefined ? glRenderer : detectGpuRenderer();
  return detectAutoQuality(renderer);
}

/**
 * Honest UI label for the Auto preset, e.g. "Auto (Low)" or "Auto (Medium)".
 */
export function formatAutoQualityLabel(glRenderer?: string | null): string {
  const resolved = resolveQuality('Auto', glRenderer);
  return `Auto (${resolved})`;
}
