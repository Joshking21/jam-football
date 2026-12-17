// The three Meshy player bodies (slim, stocky, keeper: public/assets/models/players/) with their kit masks, ready to
// dress (mocapRig.ts dressBody). Shared by the match (MatchScene) and the club's people (club3d/squadPeople.ts).
import * as THREE from 'three';
import type { ArmRest } from './armRest';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { assetUrl } from '../assets/registry';
import { loadModelAsset } from './modelLoader';
import { clipsForBody, hipsHeight, type MocapBody } from './mocapRig';
import type { HairStyle, PlayerLook } from './playerLook';
import { RENDER_CONFIG } from '../config/balance';

/**
 * The bodies. Each outfield body has its own face, hair and frame (the texture's), so a man gets the one closest to
 * him: skin tone (index into RENDER_CONFIG.skinTones, 0 lightest), hairstyles it can pass for, and its frame.
 */
interface BodySpec {
  /** Linear-light luminance of the texture's own skin (tools/content/player_kit_mask.py). */
  skinLum: number;
  /** Linear-light mid tone of the texture's red shirt and yellow shorts (default: the first players'). */
  kitLum?: [number, number];
  /** Meshy heads and hands come out large: bone scales. */
  tune: { head?: number; hands?: number };
  skinIdx: number;
  hair: HairStyle[];
  frame: 'slim' | 'medium' | 'big';
  /** Only for men this old or older / younger. */
  minAge?: number;
  maxAge?: number;
  /** How his arms hang at rest off the pitch (the club rooms; armRest.ts): his own build. */
  arms: ArmRest;
}

const SPECS = {
  slim: { skinLum: 0.137, tune: { head: 0.9, hands: 0.88 }, skinIdx: 2, hair: ['cap', 'curlyTop'], frame: 'slim', arms: { out: 6, elbow: 11, palmBack: 0.35 } },
  stocky: { skinLum: 0.049, tune: { head: 0.9, hands: 0.85 }, skinIdx: 4, hair: ['buzz', 'shaved'], frame: 'big', arms: { out: 10, elbow: 13, palmBack: 0.35 } },
  keeper: { skinLum: 0.228, tune: { head: 0.88 }, skinIdx: 1, hair: [], frame: 'big', arms: { out: 9, elbow: 12, palmBack: 0.3 } },
  // The bodies added 17 Dec (tests-ai/P8-players, Meshy second account): a face and hair each.
  twists: { skinLum: 0.0573, kitLum: [0.206, 0.584], tune: { head: 0.9, hands: 0.88 }, skinIdx: 5, hair: ['afro', 'curlyTop', 'buzz'], frame: 'medium', arms: { out: 7, elbow: 12, palmBack: 0.35 } },
  ginger: { skinLum: 0.2889, kitLum: [0.162, 0.537], tune: { head: 0.9, hands: 0.86 }, skinIdx: 0, hair: ['cap', 'buzz'], frame: 'big', arms: { out: 9, elbow: 12, palmBack: 0.3 } },
  bun: { skinLum: 0.144, kitLum: [0.208, 0.568], tune: { head: 0.9, hands: 0.88 }, skinIdx: 1.5, hair: ['bun', 'ponytail'], frame: 'medium', arms: { out: 7, elbow: 11, palmBack: 0.35 } },
  veteran: { skinLum: 0.2196, kitLum: [0.15, 0.611], tune: { head: 0.9, hands: 0.86 }, skinIdx: 0.5, hair: ['bald', 'shaved'], frame: 'big', minAge: 29, arms: { out: 10, elbow: 14, palmBack: 0.3 } },
  fade: { skinLum: 0.2616, kitLum: [0.173, 0.603], tune: { head: 0.9, hands: 0.88 }, skinIdx: 0.5, hair: ['cap', 'buzz'], frame: 'slim', maxAge: 27, arms: { out: 6, elbow: 11, palmBack: 0.4 } },
} satisfies Record<string, BodySpec>;

export const BODY_NAMES = Object.keys(SPECS) as (keyof typeof SPECS)[];
export type BodyName = keyof typeof SPECS;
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
  const bodies = {} as Record<BodyName, PlayerBody>;
  BODY_NAMES.forEach((n, i) => {
    const gltf = models[i]!;
    const box = new THREE.Box3().setFromObject(gltf.scene);
    const spec: BodySpec = SPECS[n];
    bodies[n] = {
      gltf,
      clips: clipsForBody(slim.animations, hipsHeight(gltf) / slimHips),
      mask: masks[i] ?? null,
      skinLum: spec.skinLum,
      kitLum: spec.kitLum,
      gloves: n === 'keeper',
      tune: spec.tune,
      stature: Math.max(1, box.max.y - box.min.y),
    };
  });
  return { bodies, slim };
}

/**
 * Which body a man gets: the keeper's in goal; otherwise the outfield body nearest him in skin tone, hair and frame
 * (his own skin tone is painted on, but the face and hair are the body's), with a little of his id so that equals
 * spread across the bodies.
 */
export function bodyFor(
  isGK: boolean,
  look: PlayerLook | undefined,
  age = 25,
  id = '',
  /** Bodies already in view (a small room): another fits better unless none is close. */
  avoid?: ReadonlySet<BodyName>,
): BodyName {
  if (isGK) return 'keeper';
  const tones = RENDER_CONFIG.skinTones as readonly string[];
  const skin = Math.max(0, tones.findIndex((t) => t.toLowerCase() === (look?.skin ?? '').toLowerCase()));
  const big = (look?.build?.[0] ?? 1) >= 1.045;
  const small = (look?.build?.[0] ?? 1) <= 0.975;
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 997;
  let best: BodyName = 'slim';
  let bestScore = Infinity;
  BODY_NAMES.forEach((n, k) => {
    if (n === 'keeper') return;
    const sp: BodySpec = SPECS[n];
    if (sp.minAge !== undefined && age < sp.minAge) return;
    if (sp.maxAge !== undefined && age > sp.maxAge) return;
    let score = 1.6 * Math.abs(sp.skinIdx - skin);
    if (look && sp.hair.includes(look.hairStyle)) score -= 1.5;
    if (big) score += sp.frame === 'big' ? -1.2 : sp.frame === 'slim' ? 1.5 : 0;
    else if (small) score += sp.frame === 'slim' ? -0.8 : sp.frame === 'big' ? 1.2 : 0;
    else if (sp.frame === 'big') score += 0.8;
    score += (((h * (k + 3)) % 11) / 11) * 2.2; // 0..2.2: spreads men of a tone across its bodies
    if (avoid?.has(n)) score += 3;
    if (score < bestScore) {
      bestScore = score;
      best = n;
    }
  });
  return best;
}

/** His torso's width and depth on top of the body's own (the stocky body is already broad). */
export function buildFor(look: PlayerLook | undefined): [number, number] {
  const build = look?.build ?? [1, 1, 1];
  return [
    THREE.MathUtils.clamp(1 + (build[0] - 1) * 0.5, 0.96, 1.05),
    THREE.MathUtils.clamp(1 + (build[1] - 1) * 0.5, 0.96, 1.05),
  ];
}

/** How this body's arms hang at rest in the club rooms (its own ArmRest). */
export function armsFor(n: BodyName): ArmRest {
  return SPECS[n].arms;
}
