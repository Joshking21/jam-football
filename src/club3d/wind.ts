// Wind in the club (docs/WIP-club-build.md §5): leaves and anything soft sway in gusts that roll across the grounds,
// bending more the higher a point is above the ground. Done in the vertex shader (no CPU cost per vertex), so it
// works on merged static meshes too. ClubScene advances the shared clock once a frame.
import * as THREE from 'three';

const uniforms = {
  uWindTime: { value: 0 },
  uWindDir: { value: new THREE.Vector2(0.8, 0.6).normalize() },
};

/** Advance the wind clock (seconds). */
export function tickWind(dt: number) {
  uniforms.uWindTime.value += dt;
}

/**
 * Make a material sway. `amp` is the sway in metres at `height` metres above the floor (a tall tree ~0.25 at 10 m,
 * a corridor plant ~0.02 at 1.5 m). Applied once per material.
 */
export function addWind(mat: THREE.Material, amp: number, height: number, floorY = 0) {
  const m = mat as THREE.MeshStandardMaterial & { userData: { wind?: boolean } };
  if (m.userData.wind) return;
  m.userData.wind = true;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    prev?.call(m, shader, renderer);
    shader.uniforms.uWindTime = uniforms.uWindTime;
    shader.uniforms.uWindDir = uniforms.uWindDir;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWindTime;\nuniform vec2 uWindDir;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          vec4 wp = modelMatrix * vec4(transformed, 1.0);
          float h = clamp((wp.y - ${floorY.toFixed(2)}) / ${height.toFixed(2)}, 0.0, 1.5);
          float along = dot(wp.xz, uWindDir);
          // A slow gust rolling across the ground, a quicker flutter on top.
          float gust = 0.55 + 0.45 * sin(uWindTime * 0.35 - along * 0.05);
          float sway = sin(uWindTime * 1.7 - along * 0.23) * gust + sin(uWindTime * 4.3 + wp.x * 1.7 + wp.z * 1.3) * 0.18;
          vec3 push = vec3(uWindDir.x, 0.0, uWindDir.y) * sway * ${amp.toFixed(3)} * h * h;
          vec4 lp = inverse(modelMatrix) * vec4(push, 0.0);
          transformed += lp.xyz;
        }`,
      );
  };
  m.customProgramCacheKey = () => `wind-${amp}-${height}-${floorY}`;
  m.needsUpdate = true;
}
