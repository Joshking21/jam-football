// The pull-out tunnel cover at the mouth (the concertina extension players walk out under): pleated fabric in the
// club's colour over a frame of steel hoops, a stripe of the second colour down each side, rails along the ground.
// It replaces the bare hoops in tunnel.glb (tools/blender/build_tunnel.py), which were too low to walk under.
import * as THREE from 'three';

/** Where it stands (world, the tunnel model's frame): from the stand's brick face to just short of the touchline. */
export const COVER = {
  x: 10.5,
  z0: 26.32,
  z1: 28.7,
  y: -0.6, // pitch level
  halfWidth: 1.8,
  height: 2.55,
  hoops: 8,
};

const ARC = 28; // segments round the arch
const PLEAT = 5; // segments between two hoops

/** A point on the arch at angle `t` (0 = right foot, PI = left foot), drawn in `k` of full size (pleats sag in). */
function arch(t: number, k: number, z: number, out: THREE.Vector3): THREE.Vector3 {
  return out.set(COVER.x + Math.cos(t) * COVER.halfWidth * k, COVER.y + Math.sin(t) * COVER.height * k, z);
}

/**
 * The fabric between angles t0..t1, pleated between hoops; `inset` pulls it in (negative: out). One-sided: `outward`
 * faces the outside (the club's colour), otherwise the inside (the dark lining).
 */
function fabric(t0: number, t1: number, inset: number, outward: boolean): THREE.BufferGeometry {
  const rows = (COVER.hoops - 1) * PLEAT + 1;
  const cols = Math.max(2, Math.round(((t1 - t0) / Math.PI) * ARC) + 1);
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const v = new THREE.Vector3();
  for (let r = 0; r < rows; r++) {
    const f = r / (rows - 1);
    const z = COVER.z0 + (COVER.z1 - COVER.z0) * f;
    // Fabric hangs in between two hoops: a soft sag inward, deepest midway.
    const between = (r % PLEAT) / PLEAT;
    const k = 1 - 0.028 * Math.sin(Math.PI * between) - inset;
    for (let c = 0; c < cols; c++) {
      const t = t0 + ((t1 - t0) * c) / (cols - 1);
      arch(t, k, z, v);
      pos.push(v.x, v.y, v.z);
      uv.push(c / (cols - 1), f);
    }
  }
  for (let r = 0; r < rows - 1; r++)
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      if (outward) idx.push(a, a + 1, a + cols, a + 1, a + cols + 1, a + cols);
      else idx.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A steel hoop at z, following the arch just inside the fabric. */
function hoop(z: number, r: number): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= ARC; i++) pts.push(arch((i / ARC) * Math.PI, 0.985, z, new THREE.Vector3()));
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), ARC * 2, r, 6, false);
}

export class TunnelCover {
  readonly group = new THREE.Group();
  private readonly cloth: THREE.MeshStandardMaterial;
  private readonly stripe: THREE.MeshStandardMaterial;
  private readonly lining: THREE.MeshStandardMaterial;
  private readonly geoms: THREE.BufferGeometry[] = [];
  private readonly mats: THREE.Material[] = [];

  constructor() {
    this.group.name = 'TunnelCover';
    this.cloth = new THREE.MeshStandardMaterial({ color: '#1d2a44', roughness: 0.6 });
    this.stripe = new THREE.MeshStandardMaterial({ color: '#d9b347', roughness: 0.55 });
    // The inside is a dark lining (a pale one catches the tunnel's lights and glares).
    this.lining = new THREE.MeshStandardMaterial({ color: '#16181c', roughness: 0.95 });
    const steel = new THREE.MeshStandardMaterial({ color: '#3a3f47', roughness: 0.45, metalness: 0.6 });
    this.mats.push(this.cloth, this.stripe, this.lining, steel);
    const add = (g: THREE.BufferGeometry, m: THREE.Material, name: string) => {
      this.geoms.push(g);
      const mesh = new THREE.Mesh(g, m);
      mesh.name = name;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      return mesh;
    };
    add(fabric(0, Math.PI, 0, true), this.cloth, 'tunnel_cover_fabric');
    add(fabric(0, Math.PI, 0.006, false), this.lining, 'tunnel_cover_lining');
    // A band of the second colour low down each side, just proud of the fabric.
    add(fabric(0.42, 0.62, -0.004, true), this.stripe, 'tunnel_cover_stripe');
    add(fabric(Math.PI - 0.62, Math.PI - 0.42, -0.004, true), this.stripe, 'tunnel_cover_stripe');
    for (let i = 0; i < COVER.hoops; i++) {
      const z = COVER.z0 + ((COVER.z1 - COVER.z0) * i) / (COVER.hoops - 1);
      // The last hoop is the heavier end frame.
      add(hoop(z, i === COVER.hoops - 1 ? 0.05 : 0.03), steel, 'tunnel_cover_hoop');
    }
    // The rails it runs out on, along the ground each side.
    for (const s of [-1, 1]) {
      const g = new THREE.BoxGeometry(0.09, 0.07, COVER.z1 - COVER.z0 + 0.1);
      const m = add(g, steel, 'tunnel_cover_rail');
      m.position.set(COVER.x + s * (COVER.halfWidth - 0.02), COVER.y + 0.035, (COVER.z0 + COVER.z1) / 2);
    }
  }

  /** The club's colours: the fabric in the first (lifted a touch so a dark navy still reads), the band in the second. */
  setColours(primary: string, secondary: string) {
    this.cloth.color.set(primary).lerp(new THREE.Color('#8090a8'), 0.12);
    this.stripe.color.set(secondary);
  }

  dispose() {
    this.geoms.forEach((g) => g.dispose());
    this.mats.forEach((m) => m.dispose());
  }
}
