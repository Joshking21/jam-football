// Fine grass: real blades round the coach on the club's grass (the stadium pitch, the training pitches, the rough
// round them), so up close the ground is grass, not a green picture of it. One draw call: a fixed grid of blade
// clumps that the vertex shader lays out round a centre (snapped to the grid, so blades never swim as he walks),
// keeps to the grass areas, shortens toward the edge of the patch (melting into the ground texture) and sways in
// the wind. Normals point straight up so the blades light like the ground they stand on.
import * as THREE from 'three';

/** A grass area: a rectangle in world x/z at height y, mown in `stripes` stripes along x (0 = none). */
export interface GrassArea {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  y: number;
  /** Blade height (m): a pitch is mown short, the rough is not. */
  height: number;
  /** Width of a mowing stripe along x (m); 0 = no stripes. */
  stripe: number;
  /** Where the stripes start (x). */
  stripeX0?: number;
  /** Marked as a training pitch (build_grounds.py): touchlines, goal lines, halfway, 15 x 32 m boxes, centre circle. */
  lines?: boolean;
}

const MAX_AREAS = 6;

export class GrassField {
  readonly mesh: THREE.Mesh;
  private uniforms = {
    uCenter: { value: new THREE.Vector3() },
    uOrigin: { value: new THREE.Vector2() },
    uCell: { value: 0.07 },
    uRadius: { value: 8 },
    uTime: { value: 0 },
    uWind: { value: new THREE.Vector2(0.8, 0.6).normalize() },
    uRects: { value: Array.from({ length: MAX_AREAS }, () => new THREE.Vector4(0, 0, -1, -1)) },
    uInfo: { value: Array.from({ length: MAX_AREAS }, () => new THREE.Vector4()) },
    uStripeX0: { value: new Array<number>(MAX_AREAS).fill(0) },
    uRoot: { value: new THREE.Color('#355c27') },
    uTip: { value: new THREE.Color('#79a24c') },
    // The stadium pitch's own texture (lines, stripes): its blades take their colour from the ground under them.
    uGroundMap: { value: null as THREE.Texture | null },
    uGroundRect: { value: new THREE.Vector4(0, 0, -1, -1) },
    uBladeWidth: { value: 0.075 },
  };
  private side: number;

  /** `side` clumps along each edge of the patch (side x side clumps, 3 blades each). */
  constructor(areas: GrassArea[], side = 230) {
    this.side = side;
    this.uniforms.uCell.value = (this.uniforms.uRadius.value * 2) / side;
    // Widen blades slightly on lower densities so grass stays lush with far fewer triangles.
    this.uniforms.uBladeWidth.value = 0.075 * THREE.MathUtils.clamp(230 / side, 1, 1.5);
    areas.slice(0, MAX_AREAS).forEach((a, i) => {
      this.uniforms.uRects.value[i]!.set(a.x0, a.z0, a.x1, a.z1);
      this.uniforms.uInfo.value[i]!.set(a.y, a.height, a.stripe, a.lines ? 1 : 0);
      this.uniforms.uStripeX0.value[i] = a.stripeX0 ?? a.x0;
    });

    const blades = 3;
    const n = side * side * blades * 3;
    const pos = new Float32Array(n * 3);
    const cell = new Float32Array(n * 2);
    const blade = new Float32Array(n * 4);
    let v = 0;
    for (let gz = 0; gz < side; gz++) {
      for (let gx = 0; gx < side; gx++) {
        for (let b = 0; b < blades; b++) {
          const turn = b / blades;
          const lean = 0.15 + ((b * 7 + gx * 3 + gz) % 5) * 0.08;
          // A blade: two root corners and the tip.
          for (const [along, sideOf] of [
            [0, -1],
            [0, 1],
            [1, 0],
          ] as const) {
            cell[v * 2] = gx;
            cell[v * 2 + 1] = gz;
            blade[v * 4] = turn;
            blade[v * 4 + 1] = lean;
            blade[v * 4 + 2] = along;
            blade[v * 4 + 3] = sideOf;
            v++;
          }
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aCell', new THREE.BufferAttribute(cell, 2));
    geo.setAttribute('aBlade', new THREE.BufferAttribute(blade, 4));
    // The shader moves everything; the bounds only need to be big enough never to be culled.
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      side: THREE.DoubleSide,
    });
    mat.userData.noClip = true;
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uniforms);
      sh.vertexShader = sh.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute vec2 aCell;
          attribute vec4 aBlade;
          uniform vec3 uCenter;
          uniform vec2 uOrigin;
          uniform float uCell;
          uniform float uRadius;
          uniform float uTime;
          uniform vec2 uWind;
          uniform vec4 uRects[${MAX_AREAS}];
          uniform vec4 uInfo[${MAX_AREAS}];
          uniform float uStripeX0[${MAX_AREAS}];
          uniform sampler2D uGroundMap;
          uniform vec4 uGroundRect;
          uniform float uBladeWidth;
          varying float vT;
          varying float vShade;
          varying vec3 vGround;
          varying float vUseGround;
          varying float vLine;
          // On a training pitch's white lines (0.1 m wide): 1, else 0.
          float pitchLine(vec2 p, vec4 r) {
            float w = 0.06;
            float zc = (r.y + r.w) * 0.5;
            float xm = (r.x + r.z) * 0.5;
            float l = 0.0;
            if (abs(p.y - r.y) < w || abs(p.y - r.w) < w || abs(p.x - r.x) < w || abs(p.x - r.z) < w || abs(p.x - xm) < w) l = 1.0;
            float bx = min(p.x - r.x, r.z - p.x);
            if (abs(bx - 15.0) < w && abs(p.y - zc) < 16.0) l = 1.0;
            if (bx < 15.0 && abs(abs(p.y - zc) - 16.0) < w) l = 1.0;
            if (abs(length(p - vec2(xm, zc)) - 9.15) < w) l = 1.0;
            return l;
          }
          vec2 grassHash(vec2 p) {
            p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
            return fract(sin(p) * 43758.5453);
          }`,
        )
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
        .replace(
          '#include <begin_vertex>',
          `vec2 g = uOrigin + aCell;
          vec2 h = grassHash(g);
          vec2 base = (g + h) * uCell;
          float inside = 0.0;
          float y = 0.0;
          float tall = 0.0;
          float stripe = 0.0;
          vLine = 0.0;
          for (int i = 0; i < ${MAX_AREAS}; i++) {
            vec4 r = uRects[i];
            if (inside < 0.5 && base.x > r.x && base.x < r.z && base.y > r.y && base.y < r.w) {
              inside = 1.0;
              y = uInfo[i].x;
              tall = uInfo[i].y;
              if (uInfo[i].z > 0.0) stripe = mod(floor((base.x - uStripeX0[i]) / uInfo[i].z), 2.0);
              if (uInfo[i].w > 0.5) vLine = pitchLine(base, r);
            }
          }
          float d = length(base - uCenter.xz);
          float fade = 1.0 - smoothstep(uRadius * 0.55, uRadius * 0.98, d);
          float hgt = tall * (0.55 + 0.9 * h.x) * fade * inside;
          float ang = (h.y + aBlade.x) * 6.2831853;
          vec2 dir = vec2(cos(ang), sin(ang));
          vec2 perp = vec2(-dir.y, dir.x);
          float t = aBlade.z;
          vec3 transformed = vec3(base.x, y, base.y);
          transformed.xz += perp * aBlade.w * hgt * uBladeWidth;
          float gust = sin(uTime * 1.6 + base.x * 0.31 + base.y * 0.23) * 0.5 + 0.5;
          gust *= 0.6 + 0.4 * sin(uTime * 0.37 + base.x * 0.05);
          vec2 lean = dir * aBlade.y + uWind * gust * 0.45;
          transformed.xz += lean * hgt * t * t;
          transformed.y += hgt * t * (1.0 - 0.25 * dot(lean, lean));
          vT = t;
          vShade = (stripe > 0.5 ? 1.07 : 0.94) * (0.85 + 0.3 * h.y);
          vUseGround = 0.0;
          if (uGroundRect.z > uGroundRect.x && base.x > uGroundRect.x && base.x < uGroundRect.z && base.y > uGroundRect.y && base.y < uGroundRect.w) {
            vec2 guv = vec2((base.x - uGroundRect.x) / (uGroundRect.z - uGroundRect.x), 1.0 - (base.y - uGroundRect.y) / (uGroundRect.w - uGroundRect.y));
            vGround = texture2D(uGroundMap, guv).rgb;
            vUseGround = 1.0;
            vShade = 0.9 + 0.2 * h.y;
          }`,
        );
      sh.fragmentShader = sh.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform vec3 uRoot;
          uniform vec3 uTip;
          varying float vT;
          varying float vShade;
          varying vec3 vGround;
          varying float vUseGround;
          varying float vLine;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec3 own = mix(uRoot, uTip, vT);
          // On the pitch: the ground's colour (stripes, white lines), darker at the root, catching light at the tip.
          vec3 onGround = vGround * mix(0.84, 1.12, vT);
          own = mix(own, vec3(0.86, 0.87, 0.82) * mix(0.85, 1.05, vT), vLine);
          diffuseColor.rgb = mix(own, onGround, vUseGround) * vShade;`,
        )
        // Both faces light as if facing up (a double-sided blade's back face would otherwise light from below).
        .replace(
          '#include <normal_fragment_begin>',
          `#include <normal_fragment_begin>
          normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);`,
        );
    };
    mat.customProgramCacheKey = () => 'club-grass';

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = 'GrassField';
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
  }

  /** Centre the patch on `at` (the coach), and let the wind blow. */
  update(dt: number, at: THREE.Vector3) {
    const u = this.uniforms;
    u.uTime.value += dt;
    u.uCenter.value.copy(at);
    const cell = u.uCell.value;
    u.uOrigin.value.set(
      Math.floor(at.x / cell) - this.side / 2,
      Math.floor(at.z / cell) - this.side / 2,
    );
  }

  /** Colour the blades inside `rect` (world x0, z0, x1, z1) from `map` laid flat over it (the stadium pitch). */
  setGroundMap(map: THREE.Texture | null, rect?: THREE.Vector4) {
    this.uniforms.uGroundMap.value = map;
    if (rect) this.uniforms.uGroundRect.value.copy(rect);
    else this.uniforms.uGroundRect.value.set(0, 0, -1, -1);
  }

  /** The blade colours (root, tip): to sit on a given ground. */
  setColours(root: THREE.ColorRepresentation, tip: THREE.ColorRepresentation) {
    this.uniforms.uRoot.value.set(root);
    this.uniforms.uTip.value.set(tip);
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/** The club's grass: the stadium pitch (tunnel room), the two training pitches and the rough round them. */
export const CLUB_GRASS: GrassArea[] = [
  // Paths first (the first area a blade falls in wins; height 0 = no blades): the paved walk inside the training
  // ground's gate along the near touchline (build_grounds.py path_touchline).
  { x0: 28.8, x1: 64.0, z0: -44.1, z1: -42.0, y: 0.04, height: 0, stripe: 0 },
  // The paved path from the back compound to the training gate (build_grounds.py path_south).
  { x0: 28.4, x1: 31.6, z0: -42.5, z1: -37.0, y: 0.02, height: 0, stripe: 0 },
  // Stadium: the 115 x 78 m grass round the 105 x 68 pitch, centred on (10.5, 63), 12 stripes (render3d/pitch.ts).
  { x0: -47, x1: 68, z0: 27.2, z1: 102, y: -0.6, height: 0.045, stripe: 115 / 12, stripeX0: -47 },
  // Training pitches (tools/blender/build_grounds.py: 90 x 60 m each, 12 stripes).
  {
    x0: 30,
    x1: 120,
    z0: -105,
    z1: -45,
    y: 0.005,
    height: 0.05,
    stripe: 7.5,
    stripeX0: 30,
    lines: true,
  },
  {
    x0: 30,
    x1: 120,
    z0: -171,
    z1: -111,
    y: 0.005,
    height: 0.05,
    stripe: 7.5,
    stripeX0: 30,
    lines: true,
  },
  // The rough inside the training ground's fence, out to the turf apron at the back compound's edge (z -37.5).
  { x0: 24, x1: 132, z0: -180, z1: -37.5, y: -0.01, height: 0.055, stripe: 0 }, // ankle-deep at most
];
