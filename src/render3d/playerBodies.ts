// The three Meshy player bodies (slim, stocky, keeper: public/assets/models/players/) with their kit masks, ready to
// dress (mocapRig.ts dressBody). Shared by the match (MatchScene) and the club's people (club3d/squadPeople.ts).
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { assetUrl } from '../assets/registry';
import { loadModelAsset } from './modelLoader';
import { clipsForBody, hipsHeight, type MocapBody } from './mocapRig';
import type { PlayerLook } from './playerLook';

export const BODY_NAMES = ['slim', 'stocky', 'keeper'] as const;
export type BodyName = (typeof BODY_NAMES)[number];
export type PlayerBody = MocapBody & { stature: number };

export function loadKitMask(n: string): Promise<THREE.Texture | null> {
  const url = assetUrl(`models/players/${n}_kit.png`);
  return url
    ? new THREE.TextureLoader().loadAsync(url).then((t) => ((t.flipY = false), t)).catch(() => null)
    : Promise.resolve(null);
}

/** The bodies, each with the slim body's clips matched to it; null if a model failed to load. */
export async function loadPlayerBodies(): Promise<{ bodies: Record<BodyName, PlayerBody>; slim: GLTF } | null> {
  const [models, masks] = await Promise.all([
    Promise.all(BODY_NAMES.map((n) => loadModelAsset(`models/players/${n}.glb`))),
    Promise.all(BODY_NAMES.map(loadKitMask)),
  ]);
  if (models.some((m) => !m)) return null;
  const slim = models[0]!;
  const slimHips = hipsHeight(slim);
  // Linear-light luminance of each texture's own skin (tools: measured when the masks were baked).
  const skinLum = { slim: 0.137, stocky: 0.049, keeper: 0.228 };
  // Meshy's heads and hands come out large (head ~0.23 of height from the neck vs ~0.19 real); keeper gloves stay big.
  const TUNE = { slim: { head: 0.9, hands: 0.88 }, stocky: { head: 0.9, hands: 0.85 }, keeper: { head: 0.88 } };
  const bodies = {} as Record<BodyName, PlayerBody>;
  BODY_NAMES.forEach((n, i) => {
    const gltf = models[i]!;
    const box = new THREE.Box3().setFromObject(gltf.scene);
    bodies[n] = {
      gltf,
      clips: clipsForBody(slim.animations, hipsHeight(gltf) / slimHips),
      mask: masks[i] ?? null,
      skinLum: skinLum[n],
      gloves: n === 'keeper',
      tune: TUNE[n],
      stature: Math.max(1, box.max.y - box.min.y),
    };
  });
  return { bodies, slim };
}

/** Which body a man gets: the keeper's in goal, the stocky one for the bigger men, slim for the rest. */
export function bodyFor(isGK: boolean, look: PlayerLook | undefined): BodyName {
  const build = look?.build ?? [1, 1, 1];
  return isGK ? 'keeper' : build[0] >= 1.045 ? 'stocky' : 'slim';
}

/** His torso's width and depth on top of the body's own (the stocky body is already broad). */
export function buildFor(look: PlayerLook | undefined): [number, number] {
  const build = look?.build ?? [1, 1, 1];
  return [
    THREE.MathUtils.clamp(1 + (build[0] - 1) * 0.5, 0.96, 1.05),
    THREE.MathUtils.clamp(1 + (build[1] - 1) * 0.5, 0.96, 1.05),
  ];
}
