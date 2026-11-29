// A thread of steam off a hot drink (docs/WIP-club-build.md §5): a few soft sprites that rise, drift with the room's
// air, widen and fade, then start again. Cheap: one Points object, 24 particles.
import * as THREE from 'three';

let sprite: THREE.Texture | null = null;
function steamSprite(): THREE.Texture {
  if (sprite) return sprite;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.18)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  sprite = new THREE.CanvasTexture(c);
  return sprite;
}

export class Steam {
  readonly points: THREE.Points;
  private ages: Float32Array;
  private seeds: Float32Array;
  private t = 0;
  private static readonly N = 24;
  private static readonly LIFE = 2.6;

  constructor(private origin: THREE.Vector3) {
    const n = Steam.N;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute('size', new THREE.BufferAttribute(new Float32Array(n), 1));
    this.ages = new Float32Array(n);
    this.seeds = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      this.ages[i] = (i / n) * Steam.LIFE;
      this.seeds[i] = Math.random() * 10;
    }
    const mat = new THREE.PointsMaterial({
      map: steamSprite(),
      size: 0.06,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  setOrigin(p: THREE.Vector3) {
    this.origin.copy(p);
  }

  update(dt: number) {
    this.t += dt;
    const pos = this.points.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < Steam.N; i++) {
      this.ages[i]! += dt;
      if (this.ages[i]! > Steam.LIFE) this.ages[i] = 0;
      const a = this.ages[i]! / Steam.LIFE; // 0..1 through its life
      const s = this.seeds[i]!;
      // Rises ~0.3 m, curling as it goes and leaning with the draught.
      const curl = Math.sin(this.t * 1.3 + s + a * 5) * 0.025 * a;
      pos.setXYZ(
        i,
        this.origin.x + curl + a * 0.03,
        this.origin.y + a * 0.32,
        this.origin.z + Math.cos(this.t * 1.1 + s * 1.7 + a * 4) * 0.02 * a,
      );
    }
    pos.needsUpdate = true;
    // Fade as a whole with a slow breathing so it never reads as a loop.
    (this.points.material as THREE.PointsMaterial).opacity = 0.32 + Math.sin(this.t * 0.6) * 0.08;
  }
}
