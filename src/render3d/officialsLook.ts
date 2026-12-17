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

/**
 * A linesman's flag: a 0.5 m stick held at its end (the origin), running down local -Y, with a red-and-yellow
 * quartered cloth at the far end.
 */
export function makeFlag(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'LinesmanFlag';
  const stick = new THREE.Mesh(
    new THREE.CylinderGeometry(0.011, 0.011, 0.52, 8),
    new THREE.MeshStandardMaterial({ color: '#202226', roughness: 0.5 }),
  );
  stick.position.y = -0.24;
  g.add(stick);
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const x = c.getContext('2d');
  if (x) {
    for (let i = 0; i < 4; i++) {
      x.fillStyle = (i + (i >> 1)) % 2 ? '#E8D21C' : '#D2232A';
      x.fillRect((i % 2) * 16, (i >> 1) * 16, 16, 16);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  const cloth = new THREE.Mesh(
    new THREE.PlaneGeometry(0.3, 0.26),
    new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.8 }),
  );
  // Hangs from the stick's far end, along it.
  cloth.rotation.y = Math.PI / 2;
  cloth.position.set(0, -0.35, 0.15);
  g.add(cloth);
  g.traverse((o) => ((o as THREE.Mesh).castShadow = true));
  return g;
}
