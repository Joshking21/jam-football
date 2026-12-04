// A fixed set of lights for the whole club (docs/WIP-club-build.md §8).
//
// Three.js builds a shader for each material per number of lights of each kind. With every room bringing its own
// lights, and doorways showing two or three rooms at once, the club needed ~370 shaders: minutes of loading and a
// freeze whenever a new mix came into view. Now the rooms' lights are fixtures (kept, set by their room as before,
// but never drawn); this pool's lights are the only ones in the scene, always the same number, and each frame they
// take the place of the fixtures that light what the camera sees most. Every material compiles once.
import * as THREE from 'three';

export const POOL = { point: 8, spot: 5, rect: 2 };

interface Fixture<L extends THREE.Light> {
  light: L;
  pos: THREE.Vector3;
}

export class LightPool {
  readonly points: THREE.PointLight[] = [];
  readonly spots: THREE.SpotLight[] = [];
  readonly rects: THREE.RectAreaLight[] = [];
  readonly hemi = new THREE.HemisphereLight('#ffffff', '#000000', 0);
  /** The grounds' sun (outdoors); the scene keeps its own sky light too. */
  readonly sun = new THREE.DirectionalLight('#ffffff', 0);

  constructor(scene: THREE.Scene) {
    const tag = (l: THREE.Light) => {
      l.userData.pool = true;
      scene.add(l);
      return l;
    };
    for (let i = 0; i < POOL.point; i++) this.points.push(tag(new THREE.PointLight('#ffffff', 0, 1, 1.6)) as THREE.PointLight);
    for (let i = 0; i < POOL.spot; i++) {
      const s = tag(new THREE.SpotLight('#ffffff', 0, 1)) as THREE.SpotLight;
      scene.add(s.target);
      this.spots.push(s);
    }
    for (let i = 0; i < POOL.rect; i++) this.rects.push(tag(new THREE.RectAreaLight('#ffffff', 0, 1, 1)) as THREE.RectAreaLight);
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
    const spots: Fixture<THREE.SpotLight>[] = [];
    const rects: Fixture<THREE.RectAreaLight>[] = [];
    let hemi: THREE.HemisphereLight | null = null;
    let sun: THREE.DirectionalLight | null = null;
    for (const room of rooms) {
      for (const l of (room.userData.fixtures ?? []) as THREE.Light[]) {
        if (l.intensity <= 0) continue;
        const pos = l.getWorldPosition(new THREE.Vector3());
        if ((l as THREE.PointLight).isPointLight) points.push({ light: l as THREE.PointLight, pos });
        else if ((l as THREE.SpotLight).isSpotLight) spots.push({ light: l as THREE.SpotLight, pos });
        else if ((l as THREE.RectAreaLight).isRectAreaLight) rects.push({ light: l as THREE.RectAreaLight, pos });
        else if ((l as THREE.HemisphereLight).isHemisphereLight) {
          if (!hemi || l.intensity > hemi.intensity) hemi = l as THREE.HemisphereLight;
        } else if ((l as THREE.DirectionalLight).isDirectionalLight) sun = l as THREE.DirectionalLight;
      }
    }
    // What a light gives what the camera sees: its strength over distance, nothing past its reach (+ a margin
    // for what the camera looks at).
    const score = (f: Fixture<THREE.PointLight | THREE.SpotLight>) => {
      const d = f.pos.distanceTo(eye);
      const reach = f.light.distance > 0 ? f.light.distance + 6 : Infinity;
      return d > reach ? 0 : f.light.intensity / (1 + d * d * 0.15);
    };
    const pick = <T extends THREE.PointLight | THREE.SpotLight>(list: Fixture<T>[], n: number) =>
      list
        .map((f) => ({ f, s: score(f) }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s)
        .slice(0, n)
        .map((x) => x.f);

    const P = pick(points, POOL.point);
    this.points.forEach((p, i) => {
      const f = P[i];
      if (!f) return void (p.intensity = 0);
      p.position.copy(f.pos);
      p.color.copy(f.light.color);
      p.intensity = f.light.intensity;
      p.distance = f.light.distance;
      p.decay = f.light.decay;
    });
    const S = pick(spots, POOL.spot);
    this.spots.forEach((s, i) => {
      const f = S[i];
      if (!f) return void (s.intensity = 0);
      s.position.copy(f.pos);
      f.light.target.getWorldPosition(s.target.position);
      s.target.updateMatrixWorld();
      s.color.copy(f.light.color);
      s.intensity = f.light.intensity;
      s.distance = f.light.distance;
      s.decay = f.light.decay;
      s.angle = f.light.angle;
      s.penumbra = f.light.penumbra;
    });
    const R = rects.sort((a, b) => a.pos.distanceTo(eye) - b.pos.distanceTo(eye)).slice(0, POOL.rect);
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
