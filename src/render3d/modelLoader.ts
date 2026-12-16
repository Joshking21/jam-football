// Implements SPEC §14.8 & §18.3 GLTF Model Loader with MeshoptDecoder, caching, and cloning
import * as THREE from 'three';
import { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { assetUrl } from '../assets/registry';
import { isPerfEnabled, perfNow, perfRecordSpan } from '../dev/perfMark';

const gltfCache = new Map<string, Promise<GLTF | null>>();
const ktx2Cache = new Map<string, Promise<THREE.CompressedTexture>>();
const freedKtx2Urls = new Set<string>();
let loader: GLTFLoader | null = null;

let ktx2: KTX2Loader | null = null;

function canonicalTexUrl(url: string): string | null {
  if (!url || url.startsWith('blob:') || url.startsWith('data:')) return null;
  try {
    return typeof window !== 'undefined' ? new URL(url, window.location.href).href : url;
  } catch {
    return url;
  }
}

/**
 * Mark a KTX2 texture's CPU-side mipmap buffers as released after GPU upload.
 * If the active WebGLRenderer is later disposed (e.g. entering MatchScreen and returning to Club),
 * call evictFreedModelCaches() so the next renderer reloads fresh mipmaps from HTTP cache.
 */
export function releaseUploadedTextureCpuData(tex: THREE.Texture): boolean {
  const ct = tex as THREE.CompressedTexture;
  if (!ct.isCompressedTexture || !Array.isArray(ct.mipmaps) || ct.mipmaps.length === 0) {
    return false;
  }
  ct.mipmaps.length = 0;
  ct.userData.__cpuFreed = true;
  if (typeof ct.userData.__ktx2Key === 'string') {
    freedKtx2Urls.add(ct.userData.__ktx2Key);
  }
  return true;
}

/**
 * Evict cached KTX2 textures and GLTF entries whose CPU-side mipmap data was released,
 * so a newly mounted WebGLRenderer (e.g. returning from a match) never uploads empty mipmaps.
 */
export function evictFreedModelCaches(): void {
  if (freedKtx2Urls.size === 0) return;
  for (const key of freedKtx2Urls) {
    ktx2Cache.delete(key);
  }
  freedKtx2Urls.clear();
  // Evict GLTF cache entries so cloned scenes bind freshly loaded textures on the new renderer.
  gltfCache.clear();
}

/**
 * Room textures are KTX2 (tools/compress/ktx2_models.mjs): they stay compressed on the graphics card. The loader
 * needs to know which compressed formats this GPU takes; pass the game's renderer, else a throwaway one is asked.
 */
export function initTextureSupport(renderer?: THREE.WebGLRenderer) {
  if (ktx2) return;
  const workerCap =
    typeof navigator !== 'undefined' && navigator.hardwareConcurrency
      ? Math.min(2, Math.max(1, navigator.hardwareConcurrency))
      : 2;
  ktx2 = new KTX2Loader()
    .setTranscoderPath('./libs/basis/') // public/libs/basis (vite base './')
    .setWorkerLimit(workerCap);

  // Deduplicate shared KTX2 textures (public/assets/models/tex/) across GLBs so each file is fetched,
  // transcoded, and uploaded to VRAM once per renderer session instead of once per room.
  const origLoad = ktx2.load.bind(ktx2);
  ktx2.load = (url, onLoad, onProgress, onError) => {
    const key = canonicalTexUrl(url);
    const short = import.meta.env.DEV ? url.split('/').slice(-2).join('/') : '';
    if (key) {
      const existing = freedKtx2Urls.has(key) ? undefined : ktx2Cache.get(key);
      if (existing) {
        const placeholder = new THREE.CompressedTexture([], 0, 0);
        existing.then(
          (tex) => onLoad?.(tex),
          (err) => onError?.(err),
        );
        return placeholder;
      }
      const t0 = import.meta.env.DEV && isPerfEnabled() ? perfNow() : 0;
      const promise = new Promise<THREE.CompressedTexture>((resolve, reject) => {
        origLoad(
          url,
          (tex) => {
            tex.userData.__ktx2Key = key;
            if (import.meta.env.DEV && t0 > 0) perfRecordSpan('ktx2', short, t0);
            resolve(tex);
          },
          onProgress,
          (err) => {
            ktx2Cache.delete(key);
            reject(err);
          },
        );
      });
      ktx2Cache.set(key, promise);
      const placeholder = new THREE.CompressedTexture([], 0, 0);
      promise.then(
        (tex) => onLoad?.(tex),
        (err) => onError?.(err),
      );
      return placeholder;
    }

    if (import.meta.env.DEV && isPerfEnabled()) {
      const t0 = perfNow();
      return origLoad(
        url,
        (tex) => {
          perfRecordSpan('ktx2', short, t0);
          onLoad(tex);
        },
        onProgress,
        onError,
      );
    }
    return origLoad(url, onLoad, onProgress, onError);
  };

  if (renderer) {
    ktx2.detectSupport(renderer);
    return;
  }
  const probe = new THREE.WebGLRenderer({ canvas: document.createElement('canvas') });
  ktx2.detectSupport(probe);
  probe.dispose();
  probe.forceContextLoss();
}

function getLoader(): GLTFLoader {
  if (!loader) {
    loader = new GLTFLoader();
    try {
      loader.setMeshoptDecoder(MeshoptDecoder);
    } catch (e) {
      console.warn('MeshoptDecoder initialization skipped:', e);
    }
    try {
      initTextureSupport();
      if (ktx2) loader.setKTX2Loader(ktx2);
    } catch (e) {
      console.warn('KTX2 texture support skipped:', e);
    }
  }
  return loader;
}

/**
 * Loads a GLTF model asset if listed in the asset manifest registry.
 * Caches loaded models so each file is only fetched once per session.
 * Returns null if the asset is missing or fails to load, falling back to procedural meshes.
 */
export function loadModelAsset(
  path: string,
  onProgress?: (loaded: number, total: number) => void,
): Promise<GLTF | null> {
  const url = assetUrl(path);
  if (!url) {
    return Promise.resolve(null); // Missing in registry: procedural fallback
  }
  // In-flight loads are shared too: the title screen's prefetch and the club never fetch a file twice.
  const cached = gltfCache.get(path);
  if (cached) return cached;
  const p = new Promise<GLTF | null>((resolve) => {
    // A failed initial fetch would otherwise leave a placeholder for the entire visit,
    // even if background prefetch subsequently succeeds. Keep the original callers waiting.
    const load = (retry: boolean): void => {
      const fetchStart = import.meta.env.DEV ? perfNow() : 0;
      let downloadDone = 0;
      getLoader().load(
        url,
        (gltf) => {
          if (import.meta.env.DEV) {
            if (downloadDone > 0) {
              perfRecordSpan('glb-parse', path, downloadDone);
            } else {
              perfRecordSpan('model-total', path, fetchStart);
            }
          }
          resolve(gltf);
        },
        (e) => {
          if (import.meta.env.DEV && downloadDone === 0 && e.total > 0 && e.loaded >= e.total) {
            downloadDone = perfNow();
            perfRecordSpan('download', path, fetchStart, { bytes: e.total });
          }
          onProgress?.(e.loaded, e.total);
        },
        (err) => {
          if (retry && err instanceof TypeError) {
            setTimeout(() => load(false), 250);
            return;
          }
          console.warn(`Failed to load 3D model asset "${path}", using procedural fallback.`, err);
          gltfCache.delete(path);
          resolve(null);
        },
      );
    };
    load(true);
  });
  gltfCache.set(path, p);
  return p;
}

/**
 * Clones a cached GLTF scene with properly cloned skeletons and bone bindings (§14.8, §18.3).
 */
export function cloneModelScene(gltf: GLTF): THREE.Group {
  return SkeletonUtils.clone(gltf.scene) as THREE.Group;
}
