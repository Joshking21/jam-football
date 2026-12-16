// Implements SPEC §14.8 & §18.3 GLTF Model Loader with MeshoptDecoder, caching, and cloning
import * as THREE from 'three';
import { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { assetUrl } from '../assets/registry';

const gltfCache = new Map<string, Promise<GLTF | null>>();
let loader: GLTFLoader | null = null;

let ktx2: KTX2Loader | null = null;

/**
 * Room textures are KTX2 (tools/compress/ktx2_models.mjs): they stay compressed on the graphics card. The loader
 * needs to know which compressed formats this GPU takes; pass the game's renderer, else a throwaway one is asked.
 */
export function initTextureSupport(renderer?: THREE.WebGLRenderer) {
  if (ktx2) return;
  ktx2 = new KTX2Loader().setTranscoderPath('./libs/basis/'); // public/libs/basis (vite base './');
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
    const load = (retry: boolean): void =>
      getLoader().load(
        url,
        (gltf) => resolve(gltf),
        (e) => onProgress?.(e.loaded, e.total),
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
