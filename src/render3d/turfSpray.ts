// Lightweight single-draw-call turf divot & rain water spray particle pool for match realism (< 0.05 ms/frame).
import * as THREE from 'three';

const MAX_PARTICLES = 96;

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

export class TurfSpray {
  public readonly points: THREE.Points;
  private geo: THREE.BufferGeometry;
  private mat: THREE.PointsMaterial;
  private positions: Float32Array;
  private colors: Float32Array;
  private pool: Particle[] = [];
  private cursor = 0;
  private activeCount = 0;
  private wet: boolean;

  constructor(wet = false) {
    this.wet = wet;
    this.positions = new Float32Array(MAX_PARTICLES * 3);
    this.colors = new Float32Array(MAX_PARTICLES * 3);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.positions[i * 3 + 1] = -20; // hidden below pitch when inactive
      this.pool.push({
        active: false,
        x: 0,
        y: -20,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.4,
      });
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.mat = new THREE.PointsMaterial({
      size: wet ? 0.14 : 0.12,
      vertexColors: true,
      transparent: true,
      opacity: wet ? 0.72 : 0.82,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.name = 'TurfSpray';
    this.points.frustumCulled = false;
    this.points.visible = false;
  }

  /** Spawn a compact burst of turf divots or rainwater droplets at world (x, z). */
  public burst(
    x: number,
    z: number,
    dirX: number,
    dirZ: number,
    count = 6,
    power = 1.0,
    waterOnly = false,
  ) {
    const dirLen = Math.hypot(dirX, dirZ);
    const nx = dirLen > 0.05 ? dirX / dirLen : 0;
    const nz = dirLen > 0.05 ? dirZ / dirLen : 0;

    for (let k = 0; k < count; k++) {
      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % MAX_PARTICLES;
      const p = this.pool[idx]!;
      if (!p.active) {
        p.active = true;
        this.activeCount++;
      }
      const spread = (Math.random() - 0.5) * 1.4;
      const speed = (1.4 + Math.random() * 2.2) * power;
      p.x = x + (Math.random() - 0.5) * 0.25;
      p.y = 0.05;
      p.z = z + (Math.random() - 0.5) * 0.25;
      p.vx = (nx * speed + (Math.random() - 0.5) * 1.5 + -nz * spread) * 0.7;
      p.vy = (1.3 + Math.random() * 1.9) * Math.min(1.4, power);
      p.vz = (nz * speed + (Math.random() - 0.5) * 1.5 + nx * spread) * 0.7;
      p.life = 0;
      p.maxLife = 0.26 + Math.random() * 0.24;

      const isWater = waterOnly || (this.wet && Math.random() < 0.65);
      if (isWater) {
        this.colors[idx * 3] = 0.82;
        this.colors[idx * 3 + 1] = 0.9;
        this.colors[idx * 3 + 2] = 0.96;
      } else if (Math.random() < 0.55) {
        // Fresh dark turf blade
        this.colors[idx * 3] = 0.16;
        this.colors[idx * 3 + 1] = 0.38;
        this.colors[idx * 3 + 2] = 0.12;
      } else {
        // Damp earth divot
        this.colors[idx * 3] = 0.34;
        this.colors[idx * 3 + 1] = 0.25;
        this.colors[idx * 3 + 2] = 0.16;
      }
    }
    (this.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    this.points.visible = true;
  }

  public update(dt: number) {
    if (this.activeCount === 0) {
      this.points.visible = false;
      return;
    }
    let alive = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.pool[i]!;
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife || p.y < -0.02) {
        p.active = false;
        this.positions[i * 3 + 1] = -20;
        continue;
      }
      p.vy -= 9.81 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      this.positions[i * 3] = p.x;
      this.positions[i * 3 + 1] = p.y;
      this.positions[i * 3 + 2] = p.z;
      alive++;
    }
    this.activeCount = alive;
    this.points.visible = alive > 0;
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  public dispose() {
    this.geo.dispose();
    this.mat.dispose();
  }
}
