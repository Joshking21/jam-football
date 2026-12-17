// A fixed set of lights for the whole club (docs/WIP-club-build.md §8).
//
// Three.js builds a shader for each material per number of lights of each kind. With every room bringing its own
// lights, and doorways showing two or three rooms at once, the club needed ~370 shaders: minutes of loading and a
// freeze whenever a new mix came into view. Now the rooms' lights are fixtures (kept, set by their room as before,
// but never drawn); this pool's lights are the only ones in the scene, always the same number, and each frame they
// take the place of the fixtures that light what the camera sees most. Every material compiles once.
import * as THREE from 'three';

export interface LightPoolCounts {
  point: number;
  spot: number;
  rect: number;
}

/** Default club light pool (Step 2): 4 point + 2 spot + 0 rect (rect fixtures folded into soft spots). */
export const POOL: LightPoolCounts = { point: 4, spot: 2, rect: 0 };
/** Low-quality club light pool (Step 3): 3 point + 1 spot + 0 rect, fixed for the whole session. */
export const LOW_POOL: LightPoolCounts = { point: 3, spot: 1, rect: 0 };

interface Fixture<L extends THREE.Light> {
  light: L;
  pos: THREE.Vector3;
}

interface SpotCandidate {
  pos: THREE.Vector3;
  targetPos: THREE.Vector3;
  color: THREE.Color;
  intensity: number;
  distance: number;
  decay: number;
  angle: number;
  penumbra: number;
}

const _tmpVec = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpForward = new THREE.Vector3();

export class LightPool {
  readonly counts: LightPoolCounts;
  readonly points: THREE.PointLight[] = [];
  readonly spots: THREE.SpotLight[] = [];
  readonly rects: THREE.RectAreaLight[] = [];
  readonly hemi = new THREE.HemisphereLight('#ffffff', '#000000', 0);
  /** The grounds' sun (outdoors); the scene keeps its own sky light too. */
  readonly sun = new THREE.DirectionalLight('#ffffff', 0);

  constructor(scene: THREE.Scene, counts: LightPoolCounts = POOL) {
    this.counts = { ...counts };
    const tag = (l: THREE.Light) => {
      l.userData.pool = true;
      scene.add(l);
      return l;
    };
    for (let i = 0; i < this.counts.point; i++)
      this.points.push(tag(new THREE.PointLight('#ffffff', 0, 1, 1.6)) as THREE.PointLight);
    for (let i = 0; i < this.counts.spot; i++) {
      const s = tag(new THREE.SpotLight('#ffffff', 0, 1)) as THREE.SpotLight;
      scene.add(s.target);
      this.spots.push(s);
    }
    for (let i = 0; i < this.counts.rect; i++)
      this.rects.push(tag(new THREE.RectAreaLight('#ffffff', 0, 1, 1)) as THREE.RectAreaLight);
    tag(this.hemi);
    tag(this.sun);
    scene.add(this.sun.target);
  }

  /** A room's own lights become fixtures: still set by the room, never drawn themselves. */
  static adopt(root: THREE.Object3D) {
    const list: THREE.Light[] = [];
    root.traverse((o) => {
      const l = o as THREE.Light;
      if (!l.isLight || l.userData.pool) return;
      l.userData.fixture = true;
      l.visible = false;
      list.push(l);
    });
    root.userData.fixtures = list;
  }

  /** Give the pool to the fixtures of the rooms on screen that matter most from `eye`. */
  update(rooms: THREE.Object3D[], eye: THREE.Vector3) {
    const points: Fixture<THREE.PointLight>[] = [];
    const spotCandidates: SpotCandidate[] = [];
    const rects: Fixture<THREE.RectAreaLight>[] = [];
    let hemi: THREE.HemisphereLight | null = null;
    let sun: THREE.DirectionalLight | null = null;
    for (const room of rooms) {
      for (const l of (room.userData.fixtures ?? []) as THREE.Light[]) {
        if (l.intensity <= 0) continue;
        const pos = l.getWorldPosition(new THREE.Vector3());
        if ((l as THREE.PointLight).isPointLight)
          points.push({ light: l as THREE.PointLight, pos });
        else if ((l as THREE.SpotLight).isSpotLight) {
          const sl = l as THREE.SpotLight;
          spotCandidates.push({
            pos,
            targetPos: sl.target.getWorldPosition(new THREE.Vector3()),
            color: sl.color,
            intensity: sl.intensity,
            distance: sl.distance,
            decay: sl.decay,
            angle: sl.angle,
            penumbra: sl.penumbra,
          });
        } else if ((l as THREE.RectAreaLight).isRectAreaLight) {
          const rl = l as THREE.RectAreaLight;
          if (this.counts.rect > 0) {
            rects.push({ light: rl, pos });
          } else if (this.counts.spot > 0) {
            // Fold RectAreaLight fixtures into soft wide spots when rect pool is 0 (avoids LTC shader cost).
            // Scale candela by the panel's area so large window washes (e.g. office 4.2x1.8 m) keep their room fill.
            rl.getWorldQuaternion(_tmpQuat);
            _tmpForward.set(0, 0, -1).applyQuaternion(_tmpQuat).multiplyScalar(4.0);
            const areaGain = Math.max(1.2, Math.sqrt(Math.max(1, rl.width * rl.height)) * 1.35);
            spotCandidates.push({
              pos,
              targetPos: _tmpVec.copy(pos).add(_tmpForward).clone(),
              color: rl.color,
              intensity: rl.intensity * areaGain,
              distance: 14,
              decay: 1.35,
              angle: Math.PI / 2.1,
              penumbra: 0.9,
            });
          }
        } else if ((l as THREE.HemisphereLight).isHemisphereLight) {
          if (!hemi || l.intensity > hemi.intensity) hemi = l as THREE.HemisphereLight;
        } else if ((l as THREE.DirectionalLight).isDirectionalLight)
          sun = l as THREE.DirectionalLight;
      }
    }
    // What a light gives what the camera sees: its strength over distance, nothing past its reach (+ a margin
    // for what the camera looks at).
    const scoreLight = (pos: THREE.Vector3, intensity: number, distance: number) => {
      const d = pos.distanceTo(eye);
      const reach = distance > 0 ? distance + 6 : Infinity;
      return d > reach ? 0 : intensity / (1 + d * d * 0.15);
    };

    const P = points
      .map((f) => ({ f, s: scoreLight(f.pos, f.light.intensity, f.light.distance) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, this.counts.point)
      .map((x) => x.f);

    this.points.forEach((p, i) => {
      const f = P[i];
      if (!f) return void (p.intensity = 0);
      p.position.copy(f.pos);
      p.color.copy(f.light.color);
      p.intensity = f.light.intensity;
      p.distance = f.light.distance;
      p.decay = f.light.decay;
    });

    const S = spotCandidates
      .map((f) => ({ f, s: scoreLight(f.pos, f.intensity, f.distance) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, this.counts.spot)
      .map((x) => x.f);

    this.spots.forEach((s, i) => {
      const f = S[i];
      if (!f) return void (s.intensity = 0);
      s.position.copy(f.pos);
      s.target.position.copy(f.targetPos);
      s.target.updateMatrixWorld();
      s.color.copy(f.color);
      s.intensity = f.intensity;
      s.distance = f.distance;
      s.decay = f.decay;
      s.angle = f.angle;
      s.penumbra = f.penumbra;
    });

    if (this.counts.rect > 0) {
      const R = rects
        .sort((a, b) => a.pos.distanceTo(eye) - b.pos.distanceTo(eye))
        .slice(0, this.counts.rect);
      this.rects.forEach((r, i) => {
        const f = R[i];
        if (!f) return void (r.intensity = 0);
        r.position.copy(f.pos);
        f.light.getWorldQuaternion(r.quaternion);
        r.width = f.light.width;
        r.height = f.light.height;
        r.color.copy(f.light.color);
        r.intensity = f.light.intensity;
      });
    }
    const h = hemi as THREE.HemisphereLight | null;
    if (h) {
      this.hemi.color.copy(h.color);
      this.hemi.groundColor.copy(h.groundColor);
      this.hemi.intensity = h.intensity;
    } else this.hemi.intensity = 0;
    const d = sun as THREE.DirectionalLight | null;
    if (d) {
      d.getWorldPosition(this.sun.position);
      d.target.getWorldPosition(this.sun.target.position);
      this.sun.target.updateMatrixWorld();
      this.sun.color.copy(d.color);
      this.sun.intensity = d.intensity;
    } else this.sun.intensity = 0;
  }
}
