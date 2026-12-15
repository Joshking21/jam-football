// Implements SPEC §14.10 Floodlight Volumetric Beams & Glare Sprites
import * as THREE from 'three';
import { WeatherType } from './types';
import { RENDER_CONFIG } from '../config/balance';
import { createSafeCanvas } from './canvasHelper';

export interface FloodlightBeams {
  group: THREE.Group;
  dispose: () => void;
}

/**
 * Creates subtle volumetric light cones from the 4 floodlight towers toward the pitch.
 * Medium & High quality only, Night and Evening only.
 */
export function createFloodlightBeams(
  towerPositions: THREE.Vector3[],
  weather: WeatherType,
): FloodlightBeams {
  const group = new THREE.Group();
  const isRain = weather === 'rain';
  const baseOpacity = isRain ? 0.07 : 0.035;

  // Custom vertex & fragment shader for volumetric cone
  const coneVertexShader = `
    varying vec3 vNormal;
    varying vec3 vPosition;
    varying vec2 vUv;
    varying float vWorldY;

    void main() {
      vUv = uv;
      vWorldY = (modelMatrix * vec4(position, 1.0)).y;
      vNormal = normalize(normalMatrix * normal);
      vPosition = (modelViewMatrix * vec4(position, 1.0)).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;

  const coneFragmentShader = `
    uniform vec3 color;
    uniform float opacity;
    varying vec3 vNormal;
    varying vec3 vPosition;
    varying vec2 vUv;
    varying float vWorldY;

    void main() {
      // Every step is guarded: on Windows (ANGLE/D3D) an unguarded pow or normalize here gave NaN pixels, which the
      // bloom spread into a black screen (15 Dec).
      // three's cone has the apex at uv.y = 1 and the base at 0: brightest at the lamp, fading out.
      float y = clamp(vUv.y, 0.0, 1.0);
      float lengthFade = y > 0.0 ? exp2(1.6 * log2(y)) : 0.0;
      // Never reach the pitch or the crowd: gone by 14 m above the ground (REVIEW-M4 T6).
      lengthFade *= smoothstep(14.0, 30.0, vWorldY);

      // Fresnel silhouette edge fade
      float nl = length(vNormal);
      float vl = length(vPosition);
      float d = (nl > 1e-4 && vl > 1e-4) ? abs(dot(vNormal / nl, -vPosition / vl)) : 0.0;
      d = clamp(d, 0.0, 1.0);
      float fresnel = d > 0.0 ? exp2(0.6 * log2(d)) : 0.0;

      float alpha = clamp(opacity * lengthFade * fresnel, 0.0, 1.0);
      gl_FragColor = vec4(color, alpha);
    }
  `;

  const coneGeom = new THREE.ConeGeometry(14, 60, 32, 8, true);
  // Center cone pivot at apex
  coneGeom.translate(0, -30, 0);

  const materials: THREE.ShaderMaterial[] = [];
  const sprites: THREE.Sprite[] = [];

  // Glare sprite texture
  const glareCanvas = createSafeCanvas(128, 128);
  const ctx = glareCanvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255, 255, 230, 1.0)');
    grad.addColorStop(0.2, 'rgba(255, 240, 200, 0.6)');
    grad.addColorStop(0.5, 'rgba(240, 210, 160, 0.2)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const glareTexture = new THREE.CanvasTexture(glareCanvas);

  towerPositions.forEach((pos) => {
    const tx = pos.x;
    const ty = pos.y;
    const tz = pos.z;

    // 1. Volumetric Light Cone
    const mat = new THREE.ShaderMaterial({
      vertexShader: coneVertexShader,
      fragmentShader: coneFragmentShader,
      uniforms: {
        color: { value: new THREE.Color(0xfff3d6) },
        opacity: { value: baseOpacity },
      },
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
    });
    materials.push(mat);

    const cone = new THREE.Mesh(coneGeom, mat);
    cone.position.set(tx, ty, tz);

    // Aim cone toward center quadrant of pitch
    const target = new THREE.Vector3(tx * 0.2, 0, tz * 0.2);
    cone.lookAt(target);
    cone.rotateX(-Math.PI / 2); // align cone axis
    group.add(cone);

    // 2. Camera-facing Glare Sprite at lamp bank
    const spriteMat = new THREE.SpriteMaterial({
      map: glareTexture,
      color: 0xffffff,
      transparent: true,
      blending: THREE.AdditiveBlending,
      opacity: 0.85,
    });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.position.set(tx, ty, tz);
    sprite.scale.set(12, 12, 1);
    sprites.push(sprite);
    group.add(sprite);
  });

  return {
    group,
    dispose: () => {
      coneGeom.dispose();
      materials.forEach((m) => m.dispose());
      glareTexture.dispose();
      sprites.forEach((s) => s.material.dispose());
    },
  };
}
