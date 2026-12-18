// The look of the title (docs/design/title/README.md, look target docs/design/exterior/final.jpg): the club at matchday
// night from the car park. The grounds model is the same one the game walks through; this dresses it for the shot and
// takes it all away again when the title ends:
//  - night light: a weak cold moon, the windows burning warm, soft light round windows, lamps and the doors (glow
//    cards, not a bloom pass: a post pass would draw into a render target, and every material would need a second
//    shader for that, built mid-title);
//  - a sky: deep blue, clouds lit from below by the floodlights over the stand, the four banks coming on in turn;
//  - wet tarmac: puddles that mirror the facade, smeared streaks on the rough asphalt round them (a Reflector that
//    draws only the lit facade, the sky and the lights, at a third of the size);
//  - the club's crest on the gable roundel, fans walking to the turnstiles, gulls crossing;
//  - the plain box cars out of the car park (the Sketchfab cars and the covered car stay).
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { loadModelAsset, cloneModelScene } from '../render3d/modelLoader';
import { generateCrestSvg, CLUB_EMBLEMS } from '../assets/procedural/crest';
import { createContactShadow, pickNativeClip } from './rigUtil';
import { tintMaterial } from '../render3d/pitchside';
import { FanReactions } from './fanReactions';

/** Objects the puddles mirror (the reflection camera sees only this layer). */
const REFLECT = 5;

/** The club on the title: its crest on the gable and its colours on the scarves. */
export interface TitleClub {
  id: string;
  code: string;
  primary: string;
  secondary: string;
}

/** The floodlight pylons at the stadium's corners (snapped to tunnelModel.ts PITCH_CENTRE 10.5, 63). */
const BANKS = [
  new THREE.Vector3(-51.5, 45, 105),
  new THREE.Vector3(72.5, 45, 105),
  new THREE.Vector3(-51.5, 45, 21),
  new THREE.Vector3(72.5, 45, 21),
];
/** When each bank strikes (s after the title shows), with a short flicker as it catches. */
const BANK_AT = [1.1, 1.6, 2.1, 2.6];

/** The facade (tools/blender/build_grounds.py): plane z = -11.5, upper window rows, central entrance bay x = -16. */
const FZ = -11.5;
const WINDOW_ROWS = [5.9, 9.9];
const ENTRANCE_X = -16.0;
const windowXs = () => {
  const xs: number[] = [];
  for (let k = 0; k < 26; k++) {
    const x = -44.3 + k * 2.2;
    if (x <= 13.5 && Math.abs(x - ENTRANCE_X) >= 4.2) xs.push(x);
  }
  return xs;
};
/** Front plaza cast-iron street lamps (light_lamp_0..4) + Back compound poles (light_lamp_5..8). */
const LAMPS: [number, number, number][] = [
  [-41.0, 4.95, -24.4],
  [-29.0, 4.95, -24.4],
  [-16.0, 4.95, -24.4],
  [-3.0, 4.95, -24.4],
  [9.5, 4.95, -24.4],
  [27.4, 7.12, -24.5],
  [41.9, 7.12, -24.5],
  [54.9, 7.12, -24.5],
  [45.9, 7.12, -6.5],
];

/** Legacy procedural box cars (retired; kept as safe guard). */
const BOX_CAR = /^(Car\d|CarGlass|Tyre|Headlamp|Taillamp)$/;
const BOX_CAR_NODE = /^static_(Chrome|BoardWhite)$/;
/** The stand's roof and cladding: a dark mass against the floodlit sky. */
const STAND_MASS = /^(StandRoof|StandCladding)$/;
/** What the puddles mirror: the lit front of the stand, signs, pub backdrop, and what stands over it. */
const MIRRORED =
  /^(Brick|BrickDark|WindowsLit|StoneTrim|ClubPrimary|ClubSecondary|CanopyGlass|GlassDark|StandRoof|StandCladding|PylonSteel|FloodGlow|LampGlow|CoolLedGlow|Bronze|Brass|SteelDark|SignBase|SlateRoof|PubTimber|KioskGreen|FenceGreen|BeaconRed)$/;

/** A small tiling noise (bilinear random grid): clouds, puddles, ripples. */
function noiseTexture(): THREE.DataTexture {
  const n = 128;
  const data = new Uint8Array(n * n * 4);
  let s = 1234567;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 255;
  for (let i = 0; i < n * n * 4; i++) data[i] = rnd();
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** A soft round glow, white, for the glow cards (tinted by their material). */
function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  r.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww; // on the far plane, behind everything
  }
`;
const SKY_FRAG = /* glsl */ `
  uniform float uTime;
  uniform sampler2D uNoise;
  uniform vec3 uBankDir[4];
  uniform float uBankOn[4];
  varying vec3 vDir;
  float fbm(vec2 p) {
    float a = 0.5, s = 0.0;
    for (int i = 0; i < 5; i++) { s += a * texture2D(uNoise, p).r; p = p * 2.03 + 0.17; a *= 0.5; }
    return s;
  }
  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;
    // Deep blue overhead to a murky blue-grey at the horizon (linear values: the output is converted to sRGB).
    vec3 col = mix(vec3(0.020, 0.032, 0.062), vec3(0.0025, 0.004, 0.012), smoothstep(0.0, 0.75, h));
    // The floodlights over the stand: light thrown up into the damp air, strongest low and toward each bank.
    vec2 flat2 = normalize(d.xz + 1e-5);
    float flood = 0.0;
    for (int i = 0; i < 4; i++) {
      float k = max(dot(flat2, uBankDir[i].xz), 0.0);
      flood += uBankOn[i] * (pow(k, 7.0) * exp(-max(h - 0.05, 0.0) * 3.2) + 0.25 * pow(k, 2.0) * exp(-max(h, 0.0) * 6.0));
    }
    // Clouds on a ceiling overhead, drifting in off the sea, their bellies lit by the floodlights and the town.
    vec2 uv = d.xz / (max(h, 0.0) + 0.16) * 0.11 + vec2(uTime * 0.0021, uTime * 0.0009);
    float c = fbm(uv);
    float cloud = smoothstep(0.43, 0.8, c) * smoothstep(-0.03, 0.1, h);
    float body = smoothstep(0.5, 0.95, fbm(uv * 1.7 + 3.1));
    vec3 lit = vec3(0.032, 0.040, 0.060) * (0.7 + 0.6 * body) + flood * vec3(0.55, 0.52, 0.44) + (1.0 - h) * vec3(0.012, 0.010, 0.010);
    col = mix(col, lit, cloud * 0.92);
    col += flood * vec3(0.42, 0.42, 0.40) * (1.0 - 0.5 * cloud);
    // A few stars in the breaks.
    vec2 sp = d.xz / (h + 0.3) * 60.0;
    float star = step(0.9965, texture2D(uNoise, floor(sp) / 128.0).g) * (1.0 - cloud) * smoothstep(0.15, 0.5, h);
    col += star * 0.35;
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

const GLOW_VERT = /* glsl */ `
  attribute float aBright;
  varying vec2 vUv;
  varying float vBright;
  void main() {
    vUv = uv;
    vBright = aBright;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;
const GLOW_FRAG = /* glsl */ `
  uniform sampler2D uGlow;
  uniform vec3 uColor;
  uniform float uStrength;
  varying vec2 vUv;
  varying float vBright;
  void main() {
    float a = texture2D(uGlow, vUv).a * uStrength * vBright;
    gl_FragColor = vec4(uColor, a); // additive: adds colour x a
    #include <colorspace_fragment>
  }
`;

interface Fan {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  path: THREE.Vector3[];
  /** Metres along the path. */
  at: number;
  length: number;
  speed: number;
  /** Seconds before setting off again (after going through the turnstiles). */
  wait: number;
  /** Walk clip's native pace (m/s) for foot-locked playback speed. */
  clipPace: number;
  /** If true, loops seamlessly along the path without disappearing (e.g. patrolling steward). */
  patrol?: boolean;
}

interface PlazaStaff {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
}

/** Ground surface height across Front Plaza (y 0.10), tarmac road (y 0.02), and south pavement (y 0.10). */
function frontGroundY(z: number): number {
  const s = (a: number, b: number, x: number) => {
    const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  if (z <= -37.25) return 0.1;
  if (z < -36.95) return THREE.MathUtils.lerp(0.1, 0.02, s(-37.25, -36.95, z));
  if (z <= -25.25) return 0.02;
  if (z < -24.95) return THREE.MathUtils.lerp(0.02, 0.1, s(-25.25, -24.95, z));
  return 0.1;
}

/**
 * Retarget a Walk clip from coach.glb onto any matching 28-joint Meshy skeleton:
 * keeps all bone quaternion rotations, drops non-Hips translation/scale tracks so each character keeps
 * its own proportions, and scales Hips vertical bounce proportionally to the target's rest hip height.
 */
function retargetWalkClip(
  sourceClip: THREE.AnimationClip,
  targetRoot: THREE.Object3D,
  sourceHipsY: number,
): THREE.AnimationClip {
  const targetHips = targetRoot.getObjectByName('Hips');
  const restX = targetHips ? targetHips.position.x : 0;
  const restY = targetHips ? targetHips.position.y : sourceHipsY;
  const restZ = targetHips ? targetHips.position.z : 0;
  const ratio = sourceHipsY > 0.01 ? restY / sourceHipsY : 1;

  const tracks: THREE.KeyframeTrack[] = [];
  for (const track of sourceClip.tracks) {
    if (track.name.endsWith('.quaternion')) {
      tracks.push(track.clone());
    } else if (track.name === 'Hips.position' && track instanceof THREE.VectorKeyframeTrack) {
      const vals = new Float32Array(track.values.length);
      for (let i = 0; i < track.values.length; i += 3) {
        vals[i] = restX + track.values[i]! * ratio;
        vals[i + 1] = track.values[i + 1]! * ratio;
        vals[i + 2] = restZ + track.values[i + 2]! * ratio;
      }
      tracks.push(new THREE.VectorKeyframeTrack(track.name, Float32Array.from(track.times), vals));
    }
  }
  return new THREE.AnimationClip(`${sourceClip.name}_retargeted`, sourceClip.duration, tracks);
}

interface Gull {
  group: THREE.Group;
  wings: [THREE.Object3D, THREE.Object3D];
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  dur: number;
  phase: number;
}

export class TitleLook {
  private root = new THREE.Group();
  private noise = noiseTexture();
  private glowTex = glowTexture();
  private sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private skyUniforms = {
    uTime: { value: 0 },
    uNoise: { value: this.noise as THREE.Texture },
    uBankDir: { value: BANKS.map(() => new THREE.Vector3()) },
    uBankOn: { value: [0, 0, 0, 0] },
  };
  /** The wet ground's shader inputs (installed on the Tarmac and Paving materials once; uWet 0 = dry). */
  private wet = {
    uWet: { value: 0 },
    uReflTex: { value: null as THREE.Texture | null },
    uReflMatrix: { value: new THREE.Matrix4() },
    uWetNoise: { value: this.noise as THREE.Texture },
  };
  private reflector: Reflector | null = null;
  private reflectorInv = new THREE.Matrix4();
  private t = 0;
  private undo: (() => void)[] = [];
  private fans: Fan[] = [];
  private staff: PlazaStaff[] = [];
  /** The turnstile queue: chants, and heads turn to whoever walks past (fanReactions.ts). */
  private queue = new FanReactions();
  private watchTmp = new THREE.Vector3();
  private gulls: Gull[] = [];
  private gullWait = 3;
  private enabled = false;

  constructor(
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    private lights: { sun: THREE.DirectionalLight; ambient: THREE.AmbientLight },
  ) {
    this.root.name = 'title_look';
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(180, 48, 24),
      new THREE.ShaderMaterial({
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        uniforms: this.skyUniforms,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    );
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    this.sky.layers.enable(REFLECT);
    this.root.add(this.sky);
  }

  /** Dress the grounds for the title (their model loaded). */
  public enable(grounds: THREE.Object3D, club: TitleClub, viewFrom: THREE.Vector3) {
    if (this.enabled) return;
    this.enabled = true;
    this.t = 0;
    this.scene.add(this.root);

    // The banks' directions from where the shot stands.
    BANKS.forEach((b, i) =>
      this.skyUniforms.uBankDir.value[i]!.set(b.x - viewFrom.x, 0, b.z - viewFrom.z).normalize(),
    );
    this.skyUniforms.uBankOn.value = [0, 0, 0, 0];

    // Moonlight and a little cold fill; the lamps and windows do the rest.
    const { sun, ambient } = this.lights;
    const was = {
      sc: sun.color.clone(),
      si: sun.intensity,
      sp: sun.position.clone(),
      ac: ambient.color.clone(),
      ai: ambient.intensity,
    };
    sun.color.set('#7d92c6');
    sun.intensity = 0.32;
    sun.position.set(-40, 60, 40);
    ambient.color.set('#1b2640');
    ambient.intensity = 0.28;
    this.undo.push(() => {
      sun.color.copy(was.sc);
      sun.intensity = was.si;
      sun.position.copy(was.sp);
      ambient.color.copy(was.ac);
      ambient.intensity = was.ai;
    });

    // Matchday night: the turnstiles are open for the queue (not shuttered like a midweek), each bay lit inside.
    const shutters = grounds.getObjectByName('live_turnstile_shutters');
    if (shutters?.visible) {
      shutters.visible = false;
      this.undo.push(() => (shutters.visible = true));
    }
    for (let k = 0; k < 8; k++) {
      const glow = new THREE.Mesh(
        new THREE.PlaneGeometry(1.7, 2.5),
        new THREE.MeshBasicMaterial({ color: '#ffcf8a', transparent: true, opacity: 0.55, depthWrite: false }),
      );
      glow.position.set(-41.4 + k * 2.4, 1.3, -12.035); // on the booth's face, behind the bars
      glow.rotation.y = Math.PI;
      this.root.add(glow);
    }

    // The model: windows burning, box cars away, the lit front mirrored, the ground wet.
    const seen = new Set<THREE.Material>();
    grounds.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const m = mesh.material as THREE.MeshStandardMaterial;
      const name = m?.name ?? '';
      if ((BOX_CAR.test(name) || BOX_CAR_NODE.test(mesh.name)) && mesh.visible) {
        mesh.visible = false;
        this.undo.push(() => (mesh.visible = true));
      }
      if (MIRRORED.test(name) || /^light_lamp_/.test(mesh.name)) {
        mesh.layers.enable(REFLECT);
        this.undo.push(() => mesh.layers.disable(REFLECT));
      }
      if (STAND_MASS.test(name) && !seen.has(m)) {
        seen.add(m);
        const c = m.color.clone();
        m.color.multiplyScalar(0.3);
        this.undo.push(() => m.color.copy(c));
      }
      if (name === 'WindowsLit' && !seen.has(m)) {
        seen.add(m);
        this.varyWindows(m);
        const e = { c: m.emissive.clone(), i: m.emissiveIntensity };
        m.emissive.set('#ffc27a');
        m.emissiveIntensity = 1.9;
        this.undo.push(() => {
          m.emissive.copy(e.c);
          m.emissiveIntensity = e.i;
        });
      }
      if ((name === 'Tarmac' || name === 'Paving') && !seen.has(m)) {
        seen.add(m);
        this.makeWet(m);
      }
    });
    // Every light lights the mirrored world too (lights follow the camera's layers).
    this.scene.traverse((o) => {
      if ((o as THREE.Light).isLight && !o.layers.isEnabled(REFLECT)) {
        o.layers.enable(REFLECT);
        this.undo.push(() => o.layers.disable(REFLECT));
      }
    });

    this.buildReflector();
    this.buildGlows();
    this.buildCrest(club);
    void this.buildFans(club);
    this.wet.uWet.value = 1;
  }

  public disable() {
    if (!this.enabled) return;
    this.enabled = false;
    this.wet.uWet.value = 0;
    this.undo.reverse().forEach((u) => u());
    this.undo = [];
    this.scene.remove(this.root);
    // Everything but the sky was built for this showing.
    for (const child of [...this.root.children]) {
      if (child === this.sky) continue;
      this.root.remove(child);
      child.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && !(o as THREE.SkinnedMesh).isSkinnedMesh) {
          m.geometry.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((x) => x.dispose());
        }
      });
    }
    this.reflector?.getRenderTarget().dispose();
    this.reflector = null;
    this.fans.forEach((f) => f.mixer.stopAllAction());
    this.fans = [];
    this.staff.forEach((s) => s.mixer.stopAllAction());
    this.staff = [];
    this.queue.dispose();
    this.queue = new FanReactions();
    this.gulls = [];
  }

  public update(dt: number) {
    if (!this.enabled) return;
    this.t += dt;
    const t = this.t;
    this.sky.position.copy(this.camera.position);
    this.skyUniforms.uTime.value = t;
    // The banks strike one after another, flickering as they catch, then settle.
    const on = this.skyUniforms.uBankOn.value;
    for (let i = 0; i < 4; i++) {
      const s = t - BANK_AT[i]!;
      on[i] =
        s < 0
          ? 0
          : s < 0.35
            ? Math.sin(s * 90) > -0.2
              ? 0.35 + s * 1.2
              : 0.08
            : Math.min(1, 0.75 + (s - 0.35) * 0.5);
    }
    if (this.reflector) this.reflectorInv.copy(this.reflector.matrixWorld).invert();
    this.wet.uReflMatrix.value.multiplyMatrices(
      (this.reflector?.material as THREE.ShaderMaterial | undefined)?.uniforms.textureMatrix!
        .value ?? new THREE.Matrix4(),
      this.reflectorInv,
    );
    this.updateFans(dt);
    for (const s of this.staff) s.mixer.update(dt);
    // The queue watches the nearest passer-by within a few metres.
    let watch: THREE.Vector3 | null = null;
    let best = 6;
    for (const f of this.fans) {
      if (!f.root.visible) continue;
      const d = Math.hypot(f.root.position.x + 32.6, f.root.position.z + 14.9);
      if (d < best) {
        best = d;
        watch = this.watchTmp.copy(f.root.position);
      }
    }
    this.queue.update(dt, null, watch);
    this.updateGulls(dt);
  }

  /** The wet look on a ground material: its shader gains the puddles and the mirror (uWet 0 leaves it dry). */
  private makeWet(m: THREE.MeshStandardMaterial) {
    if (m.userData.wet) return;
    m.userData.wet = true;
    const w = this.wet;
    const scale = m.name === 'Paving' ? 1.6 : 1.0;
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, w);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWetWorld;')
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nvWetWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vWetWorld;
          uniform float uWet;
          uniform sampler2D uReflTex;
          uniform mat4 uReflMatrix;
          uniform sampler2D uWetNoise;`,
        )
        .replace(
          '#include <opaque_fragment>',
          `#include <opaque_fragment>
          if (uWet > 0.001) {
            vec2 q = vWetWorld.xz * ${scale.toFixed(2)};
            float n1 = texture2D(uWetNoise, q * 0.016).r;
            float n2 = texture2D(uWetNoise, q * 0.05 + 0.37).g;
            float puddle = smoothstep(0.56, 0.66, n1 * 0.8 + n2 * 0.2);
            vec4 rp = uReflMatrix * vec4(vWetWorld, 1.0);
            vec2 ruv = rp.xy / rp.w;
            vec2 ripple = (texture2D(uWetNoise, q * 0.7).rg - 0.5) * mix(0.012, 0.004, puddle);
            // Rough wet asphalt smears the lights into long streaks toward you; a puddle holds a clear picture.
            float spread = mix(0.022, 0.0025, puddle);
            vec3 refl = vec3(0.0);
            for (int i = -3; i <= 3; i++) refl += texture2D(uReflTex, ruv + ripple + vec2(0.0, float(i) * spread)).rgb;
            refl /= 7.0;
            float k = uWet * mix(0.22, 0.9, puddle);
            gl_FragColor.rgb = gl_FragColor.rgb * (1.0 - uWet * (0.18 + 0.5 * puddle)) + refl * k;
          }`,
        );
    };
    m.customProgramCacheKey = () => 'wet-ground';
    m.needsUpdate = true;
  }

  /**
   * The windows are one merged mesh with one material: each gets its own life in the shader from where it is (a
   * 2.2 m bay by a 4 m storey): rooms lit brighter or dimmer, a few dark, warmer and cooler bulbs, the light falling
   * from the ceiling, and blinds half down in some. Only the emissive changes, so by day nothing shows.
   */
  private varyWindows(m: THREE.MeshStandardMaterial) {
    if (m.userData.varied) return;
    m.userData.varied = true;
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWinWorld;')
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nvWinWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vWinWorld;
          float winHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          {
            vec2 cell = vec2(floor((vWinWorld.x + vWinWorld.z) / 2.2 + 0.5), floor(vWinWorld.y / 4.0));
            float r = winHash(cell);
            float lit = r < 0.12 ? 0.04 : 0.55 + 0.6 * winHash(cell + 7.3);
            vec3 tint = mix(vec3(1.0, 0.82, 0.62), vec3(0.92, 0.95, 1.0), step(0.82, winHash(cell + 3.1)));
            float inY = fract(vWinWorld.y / 4.0);
            float fall = mix(0.7, 1.15, smoothstep(0.2, 0.8, inY));
            float blind = winHash(cell + 11.0) < 0.3 ? mix(1.0, 0.35, step(0.62, inY)) * (0.85 + 0.15 * step(0.5, fract(vWinWorld.y * 9.0))) : 1.0;
            totalEmissiveRadiance *= lit * tint * fall * blind;
          }`,
        );
    };
    m.customProgramCacheKey = () => 'lit-windows';
    m.needsUpdate = true;
  }

  /** The mirror under the Front Plaza, road, and Back Compound: draws only REFLECT layer at 1/3 screen size. */
  private buildReflector() {
    const w = Math.max(64, Math.round(window.innerWidth / 3));
    const h = Math.max(64, Math.round(window.innerHeight / 3));
    const r = new Reflector(new THREE.PlaneGeometry(116, 48), {
      textureWidth: w,
      textureHeight: h,
      multisample: 0,
      clipBias: 0.002,
    });
    r.rotation.x = -Math.PI / 2;
    r.position.set(4, 0.004, -22);
    r.renderOrder = -1000; // drawn first: the ground then reads this frame's mirror
    const mat = r.material as THREE.ShaderMaterial;
    mat.colorWrite = false;
    mat.depthWrite = false;
    r.camera.layers.set(REFLECT);
    r.updateMatrixWorld(true);
    this.root.add(r);
    this.reflector = r;
    this.wet.uReflTex.value = r.getRenderTarget().texture;
  }

  /** Soft light round the windows, the lamp heads and the doors. */
  private buildGlows() {
    const card = (
      n: number,
      color: string,
      strength: number,
      place: (i: number, m: THREE.Object3D) => number,
    ) => {
      const geo = new THREE.PlaneGeometry(1, 1);
      const bright = new Float32Array(n);
      const mat = new THREE.ShaderMaterial({
        vertexShader: GLOW_VERT,
        fragmentShader: GLOW_FRAG,
        uniforms: {
          uGlow: { value: this.glowTex },
          uColor: { value: new THREE.Color(color) },
          uStrength: { value: strength },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      });
      const mesh = new THREE.InstancedMesh(geo, mat, n);
      const o = new THREE.Object3D();
      for (let i = 0; i < n; i++) {
        bright[i] = place(i, o);
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
      }
      geo.setAttribute('aBright', new THREE.InstancedBufferAttribute(bright, 1));
      mesh.frustumCulled = false;
      mesh.layers.enable(REFLECT);
      this.root.add(mesh);
      return mesh;
    };
    // Windows: a warm haze on the brick round each; not every room is lit as brightly.
    const xs = windowXs();
    const wins: [number, number][] = [];
    for (const y of WINDOW_ROWS) for (const x of xs) wins.push([x, y]);
    let s = 99;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    card(wins.length, '#ffb460', 0.3, (i, o) => {
      const [x, y] = wins[i]!;
      o.position.set(x, y, FZ - 0.12);
      o.rotation.set(0, Math.PI, 0);
      o.scale.set(3.4, 4.6, 1);
      return 0.55 + rnd() * 0.6;
    });
    // Lamp heads: a hot core and a wide halo in the damp air.
    card(LAMPS.length * 2, '#ffc887', 1, (i, o) => {
      const [x, y, z] = LAMPS[i >> 1]!;
      o.position.set(x, y - 0.15, z);
      o.lookAt(this.camera.position.x, y, this.camera.position.z);
      const big = i % 2 === 0;
      o.scale.setScalar(big ? 3.6 : 0.9);
      return big ? 0.45 : 1.6;
    });
    // The entrance: light spilling out under the canopy.
    card(1, '#ffcf8f', 0.6, (_i, o) => {
      o.position.set(ENTRANCE_X, 2.0, FZ - 0.45);
      o.rotation.set(0, Math.PI, 0);
      o.scale.set(7, 5, 1);
      return 1;
    });
  }

  /** The club's crest on the gable's roundel (build_grounds.py crest_disc, its face at z -3.69). */
  private buildCrest(club: TitleClub) {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d')!;
    g.fillStyle = club.primary;
    g.beginPath();
    g.arc(256, 256, 256, 0, Math.PI * 2);
    g.fill();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color('#ffffff'),
      emissiveIntensity: 0.22,
      roughness: 0.55,
      metalness: 0.1,
      transparent: true,
    });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.92, 48), mat);
    disc.position.set(ENTRANCE_X, 13.3, FZ - 0.42);
    disc.rotation.y = Math.PI;
    disc.layers.enable(REFLECT);
    this.root.add(disc);
    const svg = generateCrestSvg(
      club.code,
      club.primary,
      club.secondary,
      CLUB_EMBLEMS[club.id] || 'anchor',
    );
    const img = new Image();
    img.onload = () => {
      g.drawImage(img, 64, 52, 384, 408);
      tex.needsUpdate = true;
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  /**
   * Matchnight supporters, club staff, and mascot arriving across the Front Plaza: uses the full cast of rigged
   * Meshy characters (supporters in varied coats with untouched skin, stewards, groundsman, coaches, ballboy,
   * photographer, and club mascot) on obstacle-free paths that follow the road-to-plaza curb height cleanly.
   */
  private async buildFans(club: TitleClub) {
    const [
      coachGltf,
      stewardGltf,
      groundsmanGltf,
      pitchCoachGltf,
      pitchMgrGltf,
      ballboyGltf,
      mascotGltf,
      fanLadGltf,
      fanDadGltf,
      fanWomanGltf,
    ] = await Promise.all([
      loadModelAsset('models/coach.glb'),
      loadModelAsset('models/pitchside/steward.glb'),
      loadModelAsset('models/pitchside/groundsman.glb'),
      loadModelAsset('models/pitchside/coach.glb'),
      loadModelAsset('models/pitchside/manager.glb'),
      loadModelAsset('models/pitchside/ballboy.glb'),
      loadModelAsset('models/pitchside/mascot.glb'),
      loadModelAsset('models/grounds/fan_lad.glb').catch(() => null),
      loadModelAsset('models/grounds/fan_dad.glb').catch(() => null),
      loadModelAsset('models/grounds/fan_woman30.glb').catch(() => null),
    ]);
    if (!this.enabled) return;

    const coachWalk = coachGltf?.animations.find((a) => a.name === 'Walk') ?? null;
    const sourceHipsY = coachGltf?.scene.getObjectByName('Hips')?.position.y ?? 0.996;
    const V = (x: number, z: number) => new THREE.Vector3(x, frontGroundY(z), z);

    const prepMesh = (root: THREE.Object3D) => {
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = false;
        m.frustumCulled = false;
        m.layers.enable(REFLECT);
      });
    };

    type WalkerSpec = {
      gltf: typeof coachGltf;
      retarget: boolean;
      path: THREE.Vector3[];
      speed: number;
      clipPace: number;
      patrol?: boolean;
    };

    // Open-air routes only (playtest 18 Dec): nobody walks up to the turnstile booths or the shut front doors (they
    // popped out against the brick). Every route keeps to z <= -13.8, starts and ends off camera (x <= -50 or x >= 13),
    // crosses the bollard line (z = -24.75) only at clear gaps (-38.0, -14.2), and keeps clear of the statue island
    // and benches (x -28.8..-18.2, z -22.5..-16.5), the kiosk (x -10.2..-6.8, z -20.8..-17.6), bins (z -23.8),
    // lamps (z -24.4), the canopy posts (z -14.75) and the people standing on the plaza.
    const walkers: WalkerSpec[] = [
      {
        // Club Coach: westbound along the plaza's south pavement, past the lamps.
        gltf: pitchCoachGltf ?? coachGltf,
        retarget: true,
        path: [V(14.0, -23.25), V(-52.0, -23.25)],
        speed: 1.32,
        clipPace: 1.45,
      },
      {
        // Overcoat Manager / VIP: eastbound on the plaza side of the same pavement.
        gltf: pitchMgrGltf ?? coachGltf,
        retarget: true,
        path: [V(-52.0, -22.6), V(14.0, -22.6)],
        speed: 1.3,
        clipPace: 1.45,
      },
      {
        // Young Fan in a red tracksuit: eastbound on the far pavement across the road.
        gltf: ballboyGltf ?? coachGltf,
        retarget: true,
        path: [V(-52.0, -38.2), V(14.0, -38.2)],
        speed: 1.42,
        clipPace: 1.45,
      },
      {
        // Groundsman: westbound on the far pavement.
        gltf: groundsmanGltf ?? coachGltf,
        retarget: true,
        path: [V(14.0, -38.7), V(-52.0, -38.7)],
        speed: 1.35,
        clipPace: 1.45,
      },
      {
        // Smart-suited guest: crosses the road at the west gap, up past the queues and away west along the stand.
        gltf: coachGltf,
        retarget: false,
        path: [V(-52.0, -38.2), V(-41.0, -38.2), V(-38.0, -34.0), V(-38.0, -18.3), V(-41.0, -18.3), V(-52.0, -18.3)],
        speed: 1.28,
        clipPace: 1.45,
      },
      {
        // Staff member: crosses at the centre gap, then east along the stand front under the canopy's lee.
        gltf: pitchMgrGltf ?? coachGltf,
        retarget: true,
        path: [V(14.0, -38.7), V(-6.0, -38.7), V(-14.2, -32.0), V(-14.2, -16.2), V(-11.0, -16.2), V(14.0, -16.2)],
        speed: 1.3,
        clipPace: 1.45,
      },
      {
        // Coaching staff: west along the stand front from the east end, round the statue's north side, off west.
        gltf: pitchCoachGltf ?? coachGltf,
        retarget: true,
        path: [V(14.0, -15.9), V(-10.0, -15.9), V(-17.6, -16.0), V(-29.4, -16.1), V(-31.0, -17.6), V(-52.0, -17.6)],
        speed: 1.36,
        clipPace: 1.45,
      },
      {
        // Young supporter: westbound plaza pavement, a little behind the coach.
        gltf: ballboyGltf ?? coachGltf,
        retarget: true,
        path: [V(14.0, -23.25), V(-52.0, -23.25)],
        speed: 1.4,
        clipPace: 1.45,
      },
      {
        // Patrolling hi-vis steward: up and down in front of the queues (behind them, the turnstiles).
        gltf: stewardGltf ?? coachGltf,
        retarget: true,
        path: [V(-46.0, -16.9), V(-30.5, -16.9), V(-46.0, -16.9)],
        speed: 1.18,
        clipPace: 1.45,
        patrol: true,
      },
    ];

    walkers.forEach((spec, i) => {
      if (!spec.gltf) return;
      const root = cloneModelScene(spec.gltf);
      prepMesh(root);
      root.add(createContactShadow(0.45, 0.45, 0.44, 0.018));
      root.updateMatrixWorld(true);

      const mixer = new THREE.AnimationMixer(root);
      let clip: THREE.AnimationClip | null = null;
      if (spec.retarget && coachWalk) {
        clip = retargetWalkClip(coachWalk, root, sourceHipsY);
      } else {
        clip = spec.gltf.animations.find((a) => a.name === 'Walk') ?? coachWalk;
      }
      if (clip) {
        const act = mixer.clipAction(clip);
        act.play();
        act.time = (i * 0.37) % Math.max(0.1, clip.duration);
      }

      let length = 0;
      for (let k = 1; k < spec.path.length; k++)
        length += spec.path[k]!.distanceTo(spec.path[k - 1]!);
      const fan: Fan = {
        root,
        mixer,
        path: spec.path,
        at: (i / walkers.length) * length * 0.85,
        length,
        speed: spec.speed,
        wait: 0,
        clipPace: spec.clipPace,
        patrol: spec.patrol,
      };
      this.root.add(root);
      this.fans.push(fan);
    });

    // Live animated stationary staff & mascot on the plaza (using their own native Meshy clips)
    const stationarySpecs: Array<{
      gltf: typeof coachGltf;
      clipNames: string[];
      pos: [number, number, number];
      yaw: number;
      tint?: number;
    }> = [
      {
        // Steward standing welcome duty beside the Main Entrance (well separated from the patrolling steward)
        gltf: stewardGltf,
        clipNames: ['Watch', 'Easy'],
        pos: [-13.4, 0.1, -14.2],
        yaw: -2.65,
      },
      // Supporters (not players) queuing and chatting at the turnstiles, facing the gates; jackets in club colours.
      { gltf: fanLadGltf, clipNames: ['Wait'], pos: [-34.2, 0.1, -14.3], yaw: 0, tint: 0 },
      { gltf: fanDadGltf, clipNames: ['Clap', 'Wait'], pos: [-34.0, 0.1, -15.3], yaw: 0.12, tint: 0 },
      { gltf: fanWomanGltf, clipNames: ['Wait'], pos: [-31.8, 0.1, -14.5], yaw: -0.35, tint: 1 },
      { gltf: fanLadGltf, clipNames: ['Clap', 'Wait'], pos: [-31.0, 0.1, -15.5], yaw: -0.6, tint: 0 },
      {
        // Club mascot waving warmly to arriving supporters beside the statue
        gltf: mascotGltf,
        clipNames: ['Wave', 'Clap'],
        pos: [-22.0, 0.1, -15.6],
        yaw: -2.55,
      },
    ];

    const tinted = new Map<string, THREE.Material>();
    stationarySpecs.forEach((s, i) => {
      if (!s.gltf) return;
      const root = cloneModelScene(s.gltf);
      if (s.tint !== undefined) {
        const col = new THREE.Color(s.tint ? club.secondary : club.primary);
        root.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          const src = mesh.material as THREE.Material;
          const key = `${src.uuid}:${s.tint}`;
          if (!tinted.has(key)) tinted.set(key, tintMaterial(src, col, null));
          mesh.material = tinted.get(key)!;
        });
      }
      prepMesh(root);
      root.add(createContactShadow(0.45, 0.45, 0.46, 0.018));
      root.position.set(...s.pos);
      root.rotation.y = s.yaw;
      root.updateMatrixWorld(true);
      if (s.tint !== undefined) {
        // A supporter: the queue's reactions drive them (no fixed loop).
        this.queue.add(root, s.gltf.animations, s.clipNames[0] === 'Clap' ? 'Clap' : 'Wait');
        this.root.add(root);
        return;
      }
      const mixer = new THREE.AnimationMixer(root);
      const clip =
        pickNativeClip(s.gltf.animations, [...s.clipNames, 'Wait', 'Idle']) ?? s.gltf.animations[0];
      if (clip) {
        const act = mixer.clipAction(clip);
        act.play();
        act.time = (i * 0.5) % Math.max(0.1, clip.duration);
      }
      this.root.add(root);
      this.staff.push({ root, mixer });
    });

    this.updateFans(0);
  }

  private updateFans(dt: number) {
    for (const f of this.fans) {
      if (f.wait > 0) {
        f.wait -= dt;
        f.root.visible = false;
        continue;
      }
      f.at += f.speed * dt;
      if (f.at >= f.length) {
        if (f.patrol) {
          f.at -= f.length;
        } else {
          // Through the turnstiles; another supporter sets off from the street shortly after.
          f.at = 0;
          f.wait = 2 + Math.random() * 4;
          f.root.visible = false;
          continue;
        }
      }
      f.root.visible = true;
      f.mixer.update(dt * (f.speed / f.clipPace));
      let d = f.at;
      for (let k = 1; k < f.path.length; k++) {
        const a = f.path[k - 1]!;
        const b = f.path[k]!;
        const seg = a.distanceTo(b);
        if (d <= seg) {
          f.root.position.lerpVectors(a, b, d / seg);
          f.root.position.y = frontGroundY(f.root.position.z);
          const yaw = Math.atan2(b.x - a.x, b.z - a.z);
          let dy = yaw - f.root.rotation.y;
          dy = Math.atan2(Math.sin(dy), Math.cos(dy));
          f.root.rotation.y += dt > 0 ? dy * Math.min(1, dt * 5) : dy;
          break;
        }
        d -= seg;
      }
    }
  }

  /** A gull or two crossing high over the stand, every 8-14 s. */
  private updateGulls(dt: number) {
    this.gullWait -= dt;
    if (this.gullWait <= 0) {
      this.gullWait = 8 + Math.random() * 6;
      const n = Math.random() < 0.6 ? 2 : 1;
      const dir = Math.random() < 0.5 ? 1 : -1;
      const y = 21 + Math.random() * 7;
      const z = -2 + Math.random() * 10;
      for (let k = 0; k < n; k++)
        this.gulls.push(this.makeGull(dir, y + k * 1.4, z + k * 2.5, k * 0.9));
    }
    for (const g of [...this.gulls]) {
      g.t += dt;
      const u = g.t / g.dur;
      if (u >= 1) {
        this.root.remove(g.group);
        this.gulls.splice(this.gulls.indexOf(g), 1);
        continue;
      }
      g.group.position.lerpVectors(g.from, g.to, Math.max(0, u));
      g.group.position.y += Math.sin(g.t * 0.9 + g.phase) * 0.6;
      // Flap in bursts, glide between.
      const flap = Math.sin(g.t * 9 + g.phase) * (Math.sin(g.t * 0.8 + g.phase) > 0 ? 0.55 : 0.08);
      g.wings[0].rotation.x = -0.15 - flap;
      g.wings[1].rotation.x = 0.15 + flap;
    }
  }

  private makeGull(dir: number, y: number, z: number, delay: number): Gull {
    const mat = new THREE.MeshStandardMaterial({
      color: '#c9ccd2',
      roughness: 0.9,
      side: THREE.DoubleSide,
      emissive: '#3a3d44',
      emissiveIntensity: 0.4,
    });
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.09, 0.32, 3, 6).rotateZ(Math.PI / 2),
      mat,
    );
    const wing = () => {
      const pivot = new THREE.Object3D();
      const shape = new THREE.Shape([
        new THREE.Vector2(0, -0.08),
        new THREE.Vector2(0.78, 0.06),
        new THREE.Vector2(0.3, 0.16),
        new THREE.Vector2(0, 0.12),
      ]);
      // Span along +z (across the line of flight, which is x), chord along x.
      const m = new THREE.Mesh(
        new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2).rotateY(-Math.PI / 2),
        mat,
      );
      pivot.add(m);
      return pivot;
    };
    const l = wing();
    const r = wing();
    r.scale.z = -1;
    group.add(body, l, r);
    // Body along x: they fly sideways across the shot.
    group.rotation.y = dir > 0 ? 0 : Math.PI;
    group.scale.setScalar(1.5);
    group.traverse((o) => o.layers.enable(REFLECT));
    this.root.add(group);
    const from = new THREE.Vector3(-dir * 70, y, z);
    const to = new THREE.Vector3(dir * 70, y + (Math.random() - 0.5) * 4, z + 6);
    return {
      group,
      wings: [l, r],
      from,
      to,
      t: -delay,
      dur: 15 + Math.random() * 5,
      phase: Math.random() * 6,
    };
  }
}
