// A club room built in Blender (tools/blender/build_<room>.py -> public/assets/models/<room>/<room>.glb), placed on
// the floor plan, lit by the time of day (§11.25.6), with the naming contract of the office: screen_* live surfaces,
// window_view, light_* fittings (the game puts real lights at them), live_* pieces the season changes,
// ClubPrimary / ClubSecondary materials tinted to the club. The office keeps its own richer loader (officeModel.ts).
import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { loadModelAsset, cloneModelScene } from '../render3d/modelLoader';
import { assetUrl } from '../assets/registry';
import type { GameState } from '../core/types';
import type { TimeOfDayBeat } from './types';
import { addWind } from './wind';
import { createContactShadow } from './rigUtil';

/** What every room model gives the scene (rooms.ts puts it on group.userData.model). */
export interface RoomModelLike {
  readonly ready: Promise<boolean>;
  applyState?(gs: GameState): void;
  update?(dt: number, beat: TimeOfDayBeat): void;
  /**
   * Seen from the next room through a doorway (building.ts): its lights at `light` x their strength (faded in as the
   * door opens) and its ambient fill at `ambient` x (0, so it doesn't brighten the room the camera is in).
   */
  setPresence?(light: number, ambient: number): void;
  /** Repaint the club-coloured materials from the managed club's colours (a new or loaded career). */
  tintClub?(): void;
}

/** Scale a model's lights from the strengths its time of day set (kept in userData.base). */
export function scaleLights(root: THREE.Object3D, light: number, ambient: number, capture = false) {
  root.traverse((o) => {
    const l = o as THREE.Light;
    if (!l.isLight || l.userData.noPresence) return; // lights a room sets itself (floodlights, the sun)
    if (capture || l.userData.base === undefined) l.userData.base = l.intensity;
    l.intensity =
      l.userData.base * ((l as THREE.HemisphereLight).isHemisphereLight ? ambient : light);
  });
}

export type DayNight = 'day' | 'night';
export const BEAT_LIGHT: Record<TimeOfDayBeat, DayNight> = {
  monday_morning: 'day',
  wednesday_afternoon: 'day',
  friday_evening: 'night',
  matchday: 'night',
};

/** One kind of fitting: the light_* meshes matching `match` get a real light (merged into one when `merge`). */
export interface LightRule {
  match: RegExp;
  kind: 'point' | 'spot';
  color: string;
  distance: number;
  intensity: Record<DayNight, number>;
  /** One light at the centre of all matches (a chandelier), instead of one per fitting. */
  merge?: boolean;
  /** Emissive strength of the fitting's glow, by day and night. */
  glow?: Record<DayNight, number>;
}

export interface RoomModelOptions {
  url: string;
  /** World position of the model's origin, and its turn about Y. */
  position: [number, number, number];
  rotationY: number;
  lights: LightRule[];
  /** A window onto the pitch: a rect light through it, and its picture swapped by time of day. */
  window?: {
    images: Record<DayNight, string>;
    light: {
      width: number;
      height: number;
      color: Record<DayNight, string>;
      intensity: Record<DayNight, number>;
    };
  };
  /** Soft fill so corners never go black. */
  ambient: Record<DayNight, { color: string; intensity: number }>;
  /** The room's own copy of its corridor door, hidden: the corridor's leaves are the doors (building.ts). */
  hide?: RegExp;
}

let rectAreaReady = false;
const CLUB_MAT = /^(ClubPrimary|ClubSecondary|ShirtNumber$)|Navy$/;
const CLUB_MAT_SECOND = /^(ClubSecondary|ShirtNumber$)/;

export class GlbRoomModel implements RoomModelLike {
  public readonly ready: Promise<boolean>;
  protected model: THREE.Object3D | null = null;
  protected byName = new Map<string, THREE.Object3D>();
  private lights = new THREE.Group();
  private ruleLights: {
    rule: LightRule;
    light: THREE.Light;
    glow: THREE.MeshStandardMaterial[];
  }[] = [];
  private windowMat: THREE.MeshBasicMaterial | null = null;
  private windowTex: Partial<Record<DayNight, THREE.Texture>> = {};
  private windowLight: THREE.RectAreaLight | null = null;
  private ambient: THREE.HemisphereLight | null = null;
  protected beat: TimeOfDayBeat | null = null;
  private presence = { light: 1, ambient: 1 };
  private clubMats: { mat: THREE.MeshStandardMaterial; second: boolean }[] = [];

  constructor(
    protected group: THREE.Group,
    private opts: RoomModelOptions,
  ) {
    this.ready = this.load();
  }

  private async load(): Promise<boolean> {
    const gltf = await loadModelAsset(this.opts.url);
    if (!gltf) return false; // the procedural box room stays
    if (!rectAreaReady) {
      RectAreaLightUniformsLib.init();
      rectAreaReady = true;
    }
    for (const child of [...this.group.children]) this.group.remove(child);
    const model = cloneModelScene(gltf);
    model.rotation.y = this.opts.rotationY;
    model.position.set(...this.opts.position);
    this.group.add(model, this.lights);
    this.model = model;
    model.updateMatrixWorld(true);

    this.clubMats = [];
    model.traverse((o) => {
      this.byName.set(o.name, o);
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const n = mesh.name;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      // Static room scenery receives shadows from dynamic characters without recasting every frame.
      mesh.castShadow = false;
      mesh.receiveShadow = !n.startsWith('light_');
      // The club's colours: ClubPrimary* and the navy pieces (runner, doors, tunnel) take the first, the gold trim and
      // shirt numbers the second. Kept so a new or loaded career repaints them (tintClub).
      if (mat && CLUB_MAT.test(mat.name) && !this.clubMats.some((c) => c.mat === mat))
        this.clubMats.push({ mat, second: CLUB_MAT_SECOND.test(mat.name) });
      // Poly Haven light fittings (the chandelier's bulbs): lit.
      if (mat && /_bulb$/.test(mat.name) && !mat.userData.phBulb) {
        mat.userData.phBulb = true;
        mat.emissive = new THREE.Color('#ffd49a');
        mat.emissiveIntensity = 2.2;
      }
      // Poly Haven plants and shrubs (room_kit.ph_model): cut the leaves out by their alpha, both faces, and let them stir.
      if (mat && /_leaves$|^shrub_/.test(mat.name) && !mat.userData.phLeaves) {
        mat.userData.phLeaves = true;
        mat.transparent = false;
        mat.alphaTest = 0.5;
        mat.depthWrite = true;
        mat.side = THREE.DoubleSide;
        addWind(mat, 0.02, 1.3);
        mat.needsUpdate = true;
      }
    });
    this.tintClub();

    if (this.opts.hide) {
      for (const [n, o] of this.byName)
        if (this.opts.hide.test(n) && (o as THREE.Mesh).isMesh) o.visible = false;
    }
    // Soft floor AO shadows under movable/featured chairs so rooms stay grounded when dynamic shadows are off on Low.
    for (const [n, obj] of this.byName) {
      if (/^(meshy_chair_[a-z0-9]+|live_chair_owner)$/.test(n)) {
        const box = new THREE.Box3().setFromObject(obj);
        if (!box.isEmpty()) {
          const size = box.getSize(new THREE.Vector3());
          const centre = box.getCenter(new THREE.Vector3());
          const floorY = Math.max(0, box.min.y) + 0.014;
          const localCenter = obj.worldToLocal(new THREE.Vector3(centre.x, floorY, centre.z));
          const sh = createContactShadow(
            Math.max(0.3, size.x * 0.46),
            Math.max(0.3, size.z * 0.46),
            0.34,
            localCenter.y,
          );
          sh.position.x = localCenter.x;
          sh.position.z = localCenter.z;
          obj.add(sh);
        }
      }
    }
    this.buildLights();
    this.buildWindow();
    this.onLoaded();
    await this.loadExtras();
    if (this.beat) this.applyBeat(this.beat, true);
    return true;
  }

  /** Rooms add their own live pieces here. */
  protected onLoaded() {}

  /** Pieces that need their own download, in place before the room counts as ready (so the warm-up covers them). */
  protected async loadExtras(): Promise<void> {}

  private buildLights() {
    const centre = (objs: THREE.Object3D[]) => {
      const c = new THREE.Vector3();
      objs.forEach((o) => c.add(o.getWorldPosition(new THREE.Vector3())));
      return c.multiplyScalar(1 / objs.length);
    };
    for (const rule of this.opts.lights) {
      const hits = [...this.byName.values()].filter(
        (o) => (o as THREE.Mesh).isMesh && rule.match.test(o.name),
      );
      if (!hits.length) continue;
      const glow = [
        ...new Set(hits.map((h) => (h as THREE.Mesh).material as THREE.MeshStandardMaterial)),
      ].filter((m) => m && 'emissiveIntensity' in m);
      const groups = rule.merge ? [hits] : hits.map((h) => [h]);
      for (const g of groups) {
        const p = centre(g);
        let light: THREE.Light;
        if (rule.kind === 'spot') {
          const spot = new THREE.SpotLight(rule.color, 1, rule.distance, Math.PI / 4, 0.6, 1.5);
          spot.position.copy(p);
          spot.target.position.set(p.x, 0, p.z);
          this.lights.add(spot.target);
          light = spot;
        } else {
          light = new THREE.PointLight(rule.color, 1, rule.distance, 1.6);
          // Below the fitting, clear of its own body (a chandelier's hub, a sconce's plate).
          light.position.copy(p).y -= rule.merge ? 0.4 : 0.12;
        }
        this.lights.add(light);
        this.ruleLights.push({ rule, light, glow });
      }
    }
    const a = this.opts.ambient.night;
    this.ambient = new THREE.HemisphereLight(a.color, '#1a120c', a.intensity);
    this.lights.add(this.ambient);
  }

  private buildWindow() {
    const w = this.opts.window;
    const view = this.byName.get('window_view') as THREE.Mesh | undefined;
    if (!w || !view) return;
    this.windowMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    view.material = this.windowMat;
    const loader = new THREE.TextureLoader();
    for (const k of ['day', 'night'] as const) {
      const url = assetUrl(w.images[k]);
      if (!url) continue;
      loader.load(url, (tex) => {
        tex.flipY = false; // glTF UVs: the view showed upside down
        tex.colorSpace = THREE.SRGBColorSpace;
        this.windowTex[k] = tex;
        if (this.beat) this.applyBeat(this.beat, true);
      });
    }
    // The light through the window: a rect light just inside it, facing into the room.
    const p = view.getWorldPosition(new THREE.Vector3());
    const room = new THREE.Box3().setFromObject(this.model!).getCenter(new THREE.Vector3());
    const dir = room.clone().sub(p).setY(0).normalize();
    this.windowLight = new THREE.RectAreaLight('#ffffff', 1, w.light.width, w.light.height);
    const inside = p.clone().addScaledVector(dir, 2.6);
    this.windowLight.position.set(inside.x, 1.7, inside.z);
    this.windowLight.lookAt(room.x, 1.0, room.z);
    this.lights.add(this.windowLight);
  }

  protected applyBeat(beat: TimeOfDayBeat, force = false) {
    if (!force && beat === this.beat) return;
    this.beat = beat;
    if (!this.model) return;
    const dn = BEAT_LIGHT[beat];
    for (const { rule, light, glow } of this.ruleLights) {
      light.intensity = rule.intensity[dn];
      if (rule.glow) glow.forEach((m) => (m.emissiveIntensity = rule.glow![dn]));
    }
    if (this.ambient) {
      const a = this.opts.ambient[dn];
      this.ambient.color.set(a.color);
      this.ambient.intensity = a.intensity;
    }
    const w = this.opts.window;
    if (w && this.windowLight) {
      this.windowLight.color.set(w.light.color[dn]);
      this.windowLight.intensity = w.light.intensity[dn];
    }
    const tex = this.windowTex[dn];
    if (this.windowMat && tex) {
      this.windowMat.map = tex;
      this.windowMat.needsUpdate = true;
    }
    scaleLights(this.lights, this.presence.light, this.presence.ambient, true);
  }

  public setPresence(light: number, ambient: number) {
    if (light === this.presence.light && ambient === this.presence.ambient) return;
    this.presence = { light, ambient };
    scaleLights(this.lights, light, ambient);
  }

  public update(_dt: number, beat: TimeOfDayBeat) {
    if (beat !== this.beat) this.applyBeat(beat);
  }

  public applyState(_gs: GameState) {}

  public tintClub() {
    const club = clubColors();
    for (const { mat, second } of this.clubMats) mat.color.set(second ? club.secondary : club.primary);
  }
}

export function clubColors(): { primary: string; secondary: string } {
  if (typeof document === 'undefined') return { primary: '#0B1F3A', secondary: '#F2B705' };
  const cs = getComputedStyle(document.documentElement);
  const primary = cs.getPropertyValue('--club-primary').trim() || '#0B1F3A';
  const secondary = cs.getPropertyValue('--club-secondary').trim() || '#F2B705';
  return { primary, secondary };
}
