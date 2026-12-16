// Shared helpers for 28-joint Meshy character clips and lightweight floor contact shadows.
import * as THREE from 'three';

let sharedShadowTex: THREE.CanvasTexture | null = null;
let sharedShadowGeo: THREE.PlaneGeometry | null = null;
const sharedShadowMats = new Map<string, THREE.MeshBasicMaterial>();

function contactShadowTexture(): THREE.CanvasTexture | null {
  if (sharedShadowTex) return sharedShadowTex;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  g.addColorStop(0, 'rgba(0, 0, 0, 0.85)');
  g.addColorStop(0.5, 'rgba(0, 0, 0, 0.42)');
  g.addColorStop(0.8, 'rgba(0, 0, 0, 0.12)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  sharedShadowTex = tex;
  return tex;
}

/**
 * Lightweight soft floor contact shadow decal (1 shared quad + 1 shared 64x64 radial texture).
 * Keeps characters, chairs, and parked vehicles visually grounded even when dynamic shadow maps are off on Low.
 */
export function createContactShadow(
  radiusX = 0.48,
  radiusZ = 0.48,
  opacity = 0.44,
  yOffset = 0.015,
): THREE.Mesh {
  if (!sharedShadowGeo) {
    sharedShadowGeo = new THREE.PlaneGeometry(1, 1);
    sharedShadowGeo.rotateX(-Math.PI / 2);
  }
  const key = opacity.toFixed(2);
  let mat = sharedShadowMats.get(key);
  if (!mat) {
    const map = contactShadowTexture();
    mat = new THREE.MeshBasicMaterial({
      map: map ?? undefined,
      color: map ? 0xffffff : 0x000000,
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    sharedShadowMats.set(key, mat);
  }
  const mesh = new THREE.Mesh(sharedShadowGeo, mat);
  mesh.name = 'contact_shadow';
  mesh.scale.set(radiusX * 2, 1, radiusZ * 2);
  mesh.position.y = yOffset;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 1;
  return mesh;
}

/**
 * Retarget a Walk/Idle/etc. clip from `models/coach.glb` onto any 28-joint Meshy character rig.
 * Keeps quaternion bone rotations and scales only `Hips.position` to the target's native hip height
 * so characters never stretch, shrink, or float off the floor.
 */
export function retargetClipToRig(
  clip: THREE.AnimationClip,
  targetRoot: THREE.Object3D,
  sourceHipsY = 0.996,
): THREE.AnimationClip {
  const targetHips = targetRoot.getObjectByName('Hips');
  const hipScale = targetHips && sourceHipsY > 0.1 ? targetHips.position.y / sourceHipsY : 1;
  const tracks: THREE.KeyframeTrack[] = [];
  for (const tr of clip.tracks) {
    if (tr.name.endsWith('.quaternion')) {
      tracks.push(tr.clone());
    } else if (tr.name === 'Hips.position') {
      const cloned = tr.clone();
      const vals = cloned.values as Float32Array;
      for (let i = 0; i < vals.length; i++) vals[i] = vals[i]! * hipScale;
      tracks.push(cloned);
    }
  }
  return new THREE.AnimationClip(`${clip.name}_retargeted`, clip.duration, tracks);
}

/** Picks the best native clip from a Meshy GLTF so a character never stands frozen in bind pose. */
export function pickNativeClip(
  animations: THREE.AnimationClip[] | undefined,
  preferred: string[] = [
    'Idle',
    'Watch',
    'Talk',
    'Stand',
    'Work',
    'Wave',
    'Shoot',
    'Cheer',
    'Crouch',
  ],
): THREE.AnimationClip | null {
  if (!animations?.length) return null;
  for (const name of preferred) {
    const found = animations.find((a) => a.name === name);
    if (found) return found;
  }
  return animations[0] ?? null;
}

/**
 * Builds a small swaying club-colour corner flag / pennant pole for exterior & training grounds.
 * Call `update(t)` each frame to ripple the flag cloth gently in the coastal breeze.
 */
export function createAnimatedFlag(
  primaryColor: string,
  secondaryColor: string,
  poleHeight = 2.6,
  flagW = 0.72,
  flagH = 0.44,
): { group: THREE.Group; update: (t: number) => void } {
  const group = new THREE.Group();
  group.name = 'live_flag_post';

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.028, poleHeight, 8),
    new THREE.MeshStandardMaterial({ color: '#d8dee6', metalness: 0.55, roughness: 0.35 }),
  );
  pole.position.y = poleHeight / 2;
  pole.castShadow = false;
  group.add(pole);

  const finial = new THREE.Mesh(
    new THREE.SphereGeometry(0.042, 8, 6),
    new THREE.MeshStandardMaterial({ color: '#c9a25a', metalness: 0.7, roughness: 0.3 }),
  );
  finial.position.y = poleHeight + 0.02;
  group.add(finial);

  const geo = new THREE.PlaneGeometry(flagW, flagH, 8, 3);
  geo.translate(flagW / 2, 0, 0);
  const basePos = new Float32Array((geo.attributes.position as THREE.BufferAttribute).array);

  let tex: THREE.CanvasTexture | null = null;
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 80;
    const g = c.getContext('2d');
    if (g) {
      g.fillStyle = primaryColor;
      g.fillRect(0, 0, 128, 80);
      g.fillStyle = secondaryColor;
      g.fillRect(0, 28, 128, 24);
      g.fillStyle = 'rgba(255,255,255,0.16)';
      g.fillRect(0, 0, 14, 80);
      tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
    }
  }
  const cloth = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      map: tex ?? undefined,
      color: tex ? 0xffffff : primaryColor,
      roughness: 0.85,
      side: THREE.DoubleSide,
    }),
  );
  cloth.name = 'live_flag_cloth';
  cloth.position.set(0.02, poleHeight - flagH / 2 - 0.06, 0);
  cloth.castShadow = false;
  group.add(cloth);

  const phase = Math.random() * Math.PI * 2;
  const update = (t: number) => {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const bx = basePos[i * 3]!;
      const by = basePos[i * 3 + 1]!;
      const u = bx / flagW; // 0 at pole, 1 at trailing edge
      const wave =
        Math.sin(t * 4.2 - u * 4.6 + phase) * 0.075 * u +
        Math.sin(t * 7.1 - u * 7.4 + by * 3.0) * 0.025 * u * u;
      pos.setXYZ(i, bx, by + Math.sin(t * 2.3 + phase) * 0.018 * u, wave);
    }
    pos.needsUpdate = true;
  };

  return { group, update };
}
