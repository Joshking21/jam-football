// The match officials on the Meshy referee body: the linesman's flag and the referee kit colour for the match.
import * as THREE from 'three';

/** Linear-light luminance of the referee texture's own skin (measured when his kit mask was baked). */
export const REFEREE_SKIN_LUM = 0.15;

/** Classic referee colours, first choice first. */
const KIT_COLOURS = ['#16181C', '#E3E934', '#1E9E6A', '#D2232A', '#3A7BD5'];

/** The referee colour furthest from every shirt on the pitch; black unless another is clearly further. */
export function refereeColour(shirts: string[]): string {
  const a = new THREE.Color();
  const b = new THREE.Color();
  const far = (c: string) =>
    Math.min(
      ...shirts.map((x) => {
        a.set(c);
        b.set(x);
        return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
      }),
    );
  return KIT_COLOURS.reduce((best, c) => (far(c) > far(best) + 0.08 ? c : best), KIT_COLOURS[0]!);
}

/** The flag cloth's pattern: red and yellow checks, a stitched hem and a faint weave. */
function flagTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 96;
  const x = c.getContext('2d');
  if (x) {
    const cols = 4;
    const rows = 3;
    for (let r = 0; r < rows; r++)
      for (let k = 0; k < cols; k++) {
        x.fillStyle = (r + k) % 2 ? '#F0D417' : '#D4202B';
        x.fillRect((k * 128) / cols, (r * 96) / rows, 128 / cols, 96 / rows);
      }
    // Weave: fine light and dark threads.
    for (let y = 0; y < 96; y += 2) {
      x.fillStyle = 'rgba(0,0,0,0.06)';
      x.fillRect(0, y, 128, 1);
    }
    for (let v = 0; v < 128; v += 2) {
      x.fillStyle = 'rgba(255,255,255,0.04)';
      x.fillRect(v, 0, 1, 96);
    }
    // Hem round the free edges, with stitching.
    x.strokeStyle = 'rgba(0,0,0,0.22)';
    x.lineWidth = 3;
    x.strokeRect(1.5, 1.5, 125, 93);
    x.strokeStyle = 'rgba(255,255,255,0.35)';
    x.lineWidth = 1;
    x.setLineDash([2, 2]);
    x.strokeRect(4.5, 4.5, 119, 87);
    // The sleeve the stick runs through (the cloth's stick edge is u = 1).
    x.setLineDash([]);
    x.fillStyle = 'rgba(0,0,0,0.25)';
    x.fillRect(118, 0, 10, 96);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * A linesman's flag: a 0.5 m stick held at its end (the origin), running down local -Y, with a foam grip, an end cap
 * and a red-and-yellow checked cloth at the far end that ripples in the air, harder the faster the flag moves.
 */
export function makeFlag(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'LinesmanFlag';
  const dark = new THREE.MeshStandardMaterial({ color: '#1A1C20', roughness: 0.85 });
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.015, 0.13, 10), dark);
  grip.position.y = -0.045;
  g.add(grip);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 6), dark);
  cap.position.y = 0.02;
  g.add(cap);
  const stick = new THREE.Mesh(
    new THREE.CylinderGeometry(0.008, 0.008, 0.42, 8),
    new THREE.MeshStandardMaterial({ color: '#2A2D33', roughness: 0.35, metalness: 0.6 }),
  );
  stick.position.y = -0.31;
  g.add(stick);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6), dark);
  tip.position.y = -0.52;
  g.add(tip);

  const uniforms = { uTime: { value: 0 }, uWind: { value: 0.15 } };
  const mat = new THREE.MeshStandardMaterial({ map: flagTexture(), side: THREE.DoubleSide, roughness: 0.75 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uniforms.uTime;
    sh.uniforms.uWind = uniforms.uWind;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uWind;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        // u = 1 at the stick, 0 at the free edge: the free edge moves most.
        float free = pow(1.0 - uv.x, 1.4);
        float ph = (1.0 - uv.x) * 9.0 - uTime * (6.0 + 10.0 * uWind) + uv.y * 1.7;
        transformed.z += free * (0.012 + 0.05 * uWind) * sin(ph);
        transformed.z += free * 0.02 * uWind * sin(ph * 0.5 + 1.3);
        // Slack: with little air the free corner droops a touch.
        transformed.y -= free * (1.0 - uv.y) * 0.03 * (1.0 - uWind);`,
      );
  };
  mat.customProgramCacheKey = () => 'linesman-flag';
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.3, 14, 8), mat);
  // Hangs from the stick's far end, along it.
  cloth.rotation.y = Math.PI / 2;
  cloth.position.set(0, -0.36, 0.2);
  // Air speed from how fast the flag moves through the world, eased.
  const last = new THREE.Vector3();
  const now = new THREE.Vector3();
  let lastT = -1;
  cloth.onBeforeRender = () => {
    const t = performance.now() / 1000;
    cloth.getWorldPosition(now);
    if (lastT > 0) {
      const dt = Math.max(1e-3, t - lastT);
      const v = Math.min(8, now.distanceTo(last) / dt);
      const want = Math.min(1, 0.15 + v / 6);
      uniforms.uWind.value += (want - uniforms.uWind.value) * Math.min(1, dt * 3);
    }
    uniforms.uTime.value = t;
    last.copy(now);
    lastT = t;
  };
  g.add(cloth);
  g.traverse((o) => ((o as THREE.Mesh).castShadow = true));
  return g;
}
