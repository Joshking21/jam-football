// The manager's office (docs/design/office/README.md): office.glb built in Blender, placed on the club floor plan,
// lit by the time of day (§11.25.6), and dressed from the save: the room tells you how the season is going.
//
// Floor plan: the Blender room is 8 m (west-east) x 6.5 m (south-north); its door wall (east) faces the corridor
// (world -z). Blender (bx, by, bz) -> world (OFFICE_CX - by, bz, OFFICE_CZ - bx). Seated at the desk the coach
// faces the TV (world -x); the window (world +z) is on his left and the door (world -z) on his right.
import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { loadModelAsset, cloneModelScene } from '../render3d/modelLoader';
import { loadProp, setPropAt } from './props';
import { assetUrl } from '../assets/registry';
import type { GameState } from '../core/types';
import type { TimeOfDayBeat } from './types';
import { Steam } from './steam';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { scaleLights } from './roomModel';
import { createContactShadow } from './rigUtil';
import { paintCorkboard } from './officeCorkboard';
import { paintTv, tvFeed, TV_W, TV_H } from './officeTv';

export const OFFICE_CX = -12;
export const OFFICE_CZ = 6.5; // 10 x 8 m office (28 Nov): door wall on the corridor at z 1.5

/** Blender office coordinates -> world. */
export function officeToWorld(bx: number, by: number, bz: number): [number, number, number] {
  return [OFFICE_CX - by, bz, OFFICE_CZ - bx];
}

let rectAreaReady = false;

interface BeatLook {
  window: 'day' | 'night';
  windowLight: [string, number];
  down: number;
  lamp: number;
  sconce: number;
  table: number;
  clock: [number, number]; // hh, mm
}

const BEATS: Record<TimeOfDayBeat, BeatLook> = {
  monday_morning: {
    window: 'day',
    windowLight: ['#dfe9ff', 9],
    down: 2.4,
    lamp: 0.4,
    sconce: 0,
    table: 0.5,
    clock: [9, 10],
  },
  wednesday_afternoon: {
    window: 'day',
    windowLight: ['#ffe2bd', 7.5],
    down: 1.4,
    lamp: 0.7,
    sconce: 0.3,
    table: 0.6,
    clock: [15, 20],
  },
  friday_evening: {
    window: 'night',
    windowLight: ['#8fb0ff', 2.4],
    down: 0.55,
    lamp: 3.4,
    sconce: 2.2,
    table: 1.4,
    clock: [19, 45],
  },
  matchday: {
    window: 'night',
    windowLight: ['#a8c2ff', 3.2],
    down: 1.1,
    lamp: 2.4,
    sconce: 1.5,
    table: 1.1,
    clock: [14, 30],
  },
};

export class OfficeModel {
  public readonly ready: Promise<boolean>;
  private model: THREE.Object3D | null = null;
  private lights = new THREE.Group();
  private down: THREE.SpotLight[] = [];
  private sconces: THREE.PointLight[] = [];
  private lamp: THREE.PointLight | null = null;
  private windowLight: THREE.RectAreaLight | null = null;
  private tableLight: THREE.RectAreaLight | null = null;
  private windowMat: THREE.MeshBasicMaterial | null = null;
  private windowTex: { day?: THREE.Texture; night?: THREE.Texture } = {};
  private beat: TimeOfDayBeat | null = null;
  private byName = new Map<string, THREE.Object3D>();
  private clockPivots: { hour: THREE.Object3D; minute: THREE.Object3D } | null = null;
  /** The cork board's painted notes (officeCorkboard.ts), laid over the cork by the door. */
  /** The wall TV left on: Meridian Sports News (officeTv.ts). */
  private tv: {
    ctx: CanvasRenderingContext2D;
    tex: THREE.CanvasTexture;
    feed: ReturnType<typeof tvFeed> | null;
    acc: number;
  } | null = null;
  private cork: { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; key: string } | null = null;
  private paper: { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; headline: string } | null =
    null;
  private phoneLight: THREE.Object3D | null = null;
  /** Folder piles under the desk phone's footprint (hidden for good). */
  private underPhone = new Set<string>();
  private phoneBlink = false;
  private cat: THREE.Object3D | null = null;
  private catLife: CatLife | null = null;
  private t = 0;
  private pendingState: GameState | null = null;

  constructor(private group: THREE.Group) {
    this.ready = this.load();
  }

  private async load(): Promise<boolean> {
    const [gltf, catGltf, tableGltf, phone] = await Promise.all([
      loadModelAsset('models/office/office.glb'),
      loadModelAsset('models/office/cat.glb'),
      loadModelAsset('models/office/tactable.glb'),
      loadProp('models/props/deskphone.glb'),
    ]);
    if (!gltf) return false; // the procedural box room stays
    if (!rectAreaReady) {
      RectAreaLightUniformsLib.init();
      rectAreaReady = true;
    }
    // Replace the procedural fallback room (and its ceiling lights).
    for (const child of [...this.group.children]) this.group.remove(child);

    const model = cloneModelScene(gltf);
    model.name = 'OfficeModel';
    model.rotation.y = Math.PI / 2;
    model.position.set(OFFICE_CX, 0, OFFICE_CZ);
    this.group.add(model);
    this.group.add(this.lights);
    this.model = model;
    // The Meshy cat (tools/blender/build_pitchside.py 'cat') takes the Blender stand-in's place on the desk.
    const catSpot = model.getObjectByName('meshy_cat');
    if (catSpot && catGltf) {
      for (const c of catSpot.children) c.visible = false;
      const cat = cloneModelScene(catGltf);
      cat.name = 'meshy_cat_model';
      cat.position.set(0.02, -0.004, -0.03);
      catSpot.add(cat);
      if (catGltf.animations.length) this.catLife = new CatLife(cat, catGltf.animations);
    }
    // The Meshy desk phone in place of the Blender box phone (its call light stays the build's).
    const boxPhone = model.getObjectByName('live_phone');
    if (boxPhone && phone) {
      phone.name = 'meshy_deskphone';
      setPropAt(phone, boxPhone);
      boxPhone.visible = false;
      // The build's folder piles are scattered at random and some lie where the phone stands: those never show.
      model.updateMatrixWorld(true);
      const foot = new THREE.Box3().setFromObject(phone).expandByScalar(0.03);
      foot.min.y = -Infinity;
      foot.max.y = Infinity;
      model.traverse((o) => {
        if (/^live_folder_\d+_\d+$/.test(o.name) && foot.intersectsBox(new THREE.Box3().setFromObject(o))) this.underPhone.add(o.name);
      });
      const handset = model.getObjectByName('live_phone_handset');
      if (handset) handset.visible = false;
    }
    // The tactics table's Meshy cabinet (build_pitchside.py 'tactable'), fitted under the build's bezel and screen
    // (build_office.py: centre Blender (0, 1.4), i.e. model space (0, 0, -1.4)).
    if (tableGltf) {
      const table = cloneModelScene(tableGltf);
      table.name = 'meshy_tactics_table';
      table.position.set(0, 0, -1.4);
      model.add(table);
    }
    model.updateMatrixWorld(true);

    const club = clubColors();
    model.traverse((o) => {
      this.byName.set(o.name, o);
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const n = mesh.name;
      // Static office scenery receives shadows from the coach/NPCs without recasting into the sun shadow map every frame.
      mesh.castShadow = false;
      mesh.receiveShadow = !n.startsWith('light_');
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (mat?.name === 'ClubPrimary') mat.color.set(club.primary);
      if (mat?.name === 'ClubSecondary') mat.color.set(club.secondary);
      // The room's own door copy (sunk in the floor in the build): the corridor's leaf is the door (building.ts).
      if (/^door(_handle|_panel_\d+)?$/.test(n)) mesh.visible = false;
    });

    // The coat on the stand: the build's coat floated 0.85 m off the pole (playtest 18 Dec). It hangs from the hook
    // now: collar at the hook, shoulders, a body to the hem, the sleeves down its sides (build_office.py: the pole at
    // Blender (3.45, -3.45), hooks at 1.8 m; glTF local = (x, z, -y)).
    const oldCoat = this.byName.get('static_CoatWool') as THREE.Mesh | undefined;
    if (oldCoat?.isMesh) {
      oldCoat.visible = false;
      model.add(hungCoat(oldCoat.material as THREE.Material, new THREE.Vector3(3.45, 0, 3.45 - 0.11)));
    }

    // Grounding AO contact shadows under movable chairs so Low mode (no dynamic shadows) still feels planted.
    for (const [name, obj] of this.byName) {
      if (/^(meshy_chair_[a-z0-9]+|live_chair_owner)$/.test(name)) {
        const box = new THREE.Box3().setFromObject(obj);
        if (!box.isEmpty()) {
          const size = box.getSize(new THREE.Vector3());
          const centre = box.getCenter(new THREE.Vector3());
          const localCenter = obj.worldToLocal(new THREE.Vector3(centre.x, 0.014, centre.z));
          const sh = createContactShadow(
            Math.max(0.32, size.x * 0.48),
            Math.max(0.32, size.z * 0.48),
            0.34,
            localCenter.y,
          );
          sh.position.x = localCenter.x;
          sh.position.z = localCenter.z;
          obj.add(sh);
        }
      }
    }

    // Window: unlit picture of the stadium, swapped by time of day.
    const view = this.byName.get('window_view') as THREE.Mesh | undefined;
    if (view) {
      this.windowMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      view.material = this.windowMat;
      const loader = new THREE.TextureLoader();
      for (const k of ['day', 'night'] as const) {
        const url = assetUrl(`images/office/window_${k}.jpg`);
        if (!url) continue;
        loader.load(url, (tex) => {
          tex.flipY = false; // glTF UVs: the view showed upside down
          tex.colorSpace = THREE.SRGBColorSpace;
          this.windowTex[k] = tex;
          if (this.beat) this.applyBeat(this.beat, true);
        });
      }
    }

    this.buildLights();
    this.buildClock();
    this.buildPaper();
    this.buildCork();
    this.buildTv();
    this.buildDeskBlotter(model);
    this.buildSteam();
    this.phoneLight = this.byName.get('live_phone_light') ?? null;
    this.cat = this.byName.get('meshy_cat') ?? null;
    if (this.pendingState) this.applyState(this.pendingState);
    if (this.beat) this.applyBeat(this.beat, true);
    return true;
  }

  /**
   * The coach's tablet on a leather blotter in the middle of the desk. Its screen is the live surface the Hub, Inbox,
   * Club and Transfers screens lie on (liveSurfaces.ts `screen_desk`): 0.40 x 0.25 m (16:10), so the camera comes
   * down to a real device on a real desk (the user, 5 Dec: the old 1.25 m pad read as an app window floating over
   * the desk). Turned a few degrees as if put down by hand; the focus camera turns with it (tableMode.surfaceFrame).
   * Model space (glTF, y-up): Blender (x, y, z) -> glTF (x, z, -y); desk top at 0.78 m, desk centre z 1.6.
   */
  private buildDeskBlotter(model: THREE.Object3D) {
    const TOP = 0.781;
    const group = new THREE.Group();
    group.name = 'desk_tablet_set';
    group.position.set(0.02, TOP, 1.62);
    model.add(group);

    // Leather blotter with a stitched, darker border (a canvas texture: no download).
    const bl = document.createElement('canvas');
    bl.width = 1024;
    bl.height = 640;
    const g = bl.getContext('2d')!;
    g.fillStyle = '#3a2418';
    g.fillRect(0, 0, bl.width, bl.height);
    for (let i = 0; i < 9000; i++) {
      // Leather grain: tiny light and dark flecks.
      g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.10)' : 'rgba(255,220,180,0.05)';
      g.fillRect(Math.random() * bl.width, Math.random() * bl.height, 2, 2);
    }
    const band = 70;
    g.fillStyle = '#24150e';
    g.fillRect(0, 0, bl.width, band);
    g.fillRect(0, bl.height - band, bl.width, band);
    g.setLineDash([10, 8]);
    g.strokeStyle = 'rgba(214,170,110,0.55)';
    g.lineWidth = 3;
    for (const y of [band - 12, bl.height - band + 12]) {
      g.beginPath();
      g.moveTo(10, y);
      g.lineTo(bl.width - 10, y);
      g.stroke();
    }
    const blTex = new THREE.CanvasTexture(bl);
    blTex.colorSpace = THREE.SRGBColorSpace;
    blTex.anisotropy = 8;
    const blotter = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.004, 0.56),
      new THREE.MeshStandardMaterial({ map: blTex, roughness: 0.6, metalness: 0 }),
    );
    blotter.name = 'desk_blotter';
    blotter.position.y = 0.002;
    blotter.receiveShadow = true;
    group.add(blotter);

    // The tablet: an aluminium body, a black glass front, the screen inside a 12 mm border; set down a little skew.
    const tablet = new THREE.Group();
    tablet.position.set(-0.03, 0.004, 0.02);
    tablet.rotation.y = THREE.MathUtils.degToRad(-4);
    group.add(tablet);
    const W = 0.4;
    const H = 0.25;
    const BZ = 0.012;
    const T = 0.0065;
    const body = new THREE.Mesh(
      new RoundedBoxGeometry(W + BZ * 2, T, H + BZ * 2, 4, 0.006),
      new THREE.MeshStandardMaterial({ color: '#5d6066', roughness: 0.35, metalness: 0.85 }),
    );
    body.name = 'desk_tablet_body';
    body.position.y = T / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    tablet.add(body);
    const glassGeo = new THREE.PlaneGeometry(W + BZ * 2 - 0.004, H + BZ * 2 - 0.004);
    glassGeo.rotateX(-Math.PI / 2);
    const glass = new THREE.Mesh(
      glassGeo,
      new THREE.MeshStandardMaterial({ color: '#07080a', roughness: 0.08, metalness: 0.2 }),
    );
    glass.name = 'desk_tablet_glass';
    glass.position.y = T + 0.0003;
    tablet.add(glass);
    const cam = new THREE.Mesh(
      new THREE.CircleGeometry(0.0022, 16).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#1c2430', roughness: 0.1 }),
    );
    cam.position.set(0, T + 0.0005, -(H / 2 + BZ / 2)); // the front camera in the far border
    tablet.add(cam);

    // The screen asleep (seen while walking round the room): a dim lock screen in the club's colour.
    const ls = document.createElement('canvas');
    ls.width = 800;
    ls.height = 500;
    const c = ls.getContext('2d')!;
    const club = clubColors();
    const grad = c.createLinearGradient(0, 0, ls.width, ls.height);
    grad.addColorStop(0, '#05070b');
    grad.addColorStop(1, club.primary);
    c.fillStyle = grad;
    c.fillRect(0, 0, ls.width, ls.height);
    c.fillStyle = 'rgba(0,0,0,0.55)';
    c.fillRect(0, 0, ls.width, ls.height);
    // A diagonal band in the club's second colour, like a kit sash; no made-up numbers on it.
    c.save();
    c.translate(ls.width * 0.62, 0);
    c.rotate(0.35);
    c.fillStyle = club.secondary;
    c.globalAlpha = 0.28;
    c.fillRect(0, -100, 46, ls.height * 1.6);
    c.restore();
    const lsTex = new THREE.CanvasTexture(ls);
    lsTex.colorSpace = THREE.SRGBColorSpace;
    const screenGeo = new THREE.PlaneGeometry(W, H);
    screenGeo.rotateX(-Math.PI / 2);
    const screen = new THREE.Mesh(
      screenGeo,
      new THREE.MeshStandardMaterial({
        color: '#000000',
        roughness: 0.1,
        emissive: '#ffffff',
        emissiveMap: lsTex,
        emissiveIntensity: 0.35,
      }),
    );
    screen.name = 'screen_desk';
    screen.position.y = T + 0.0006;
    tablet.add(screen);

    group.updateMatrixWorld(true);
    this.byName.set(screen.name, screen);
  }

  // --- Lights ---------------------------------------------------------------------------------------

  private buildLights() {
    const pos = (name: string) => {
      const o = this.byName.get(name);
      return o ? o.getWorldPosition(new THREE.Vector3()) : null;
    };
    for (let i = 0; i < 5; i++) {
      const p = pos(`light_downlight_${i}`);
      if (!p) continue;
      const l = new THREE.SpotLight('#ffe9cf', 1, 6, Math.PI / 3, 0.7, 1.5);
      l.position.copy(p).y -= 0.05;
      l.target.position.set(p.x, 0, p.z);
      this.lights.add(l, l.target);
      this.down.push(l);
    }
    for (let i = 0; i < 2; i++) {
      const p = pos(`light_sconce_${i}`);
      if (!p) continue;
      const l = new THREE.PointLight('#ffb36b', 1, 4, 1.6);
      l.position.copy(p);
      this.lights.add(l);
      this.sconces.push(l);
    }
    const bulb = pos('lamp_bulb');
    if (bulb) {
      this.lamp = new THREE.PointLight('#ffbe78', 1, 3.5, 1.5);
      this.lamp.position.copy(bulb).y += 0.05;
      this.lights.add(this.lamp);
    }
    // The window: light falling in across the room from world +z.
    const [wx, wy, wz] = officeToWorld(-4.85, 0, 1.75);
    this.windowLight = new THREE.RectAreaLight('#ffffff', 1, 4.2, 1.8);
    this.windowLight.position.set(wx, wy, wz);
    this.windowLight.lookAt(OFFICE_CX, 1.1, OFFICE_CZ);
    this.lights.add(this.windowLight);
    const table = pos('screen_table');
    if (table) {
      this.tableLight = new THREE.RectAreaLight('#6fe0b8', 1, 2.1, 1.58);
      this.tableLight.position.copy(table).y += 0.05;
      this.tableLight.lookAt(table.x, 3, table.z);
      this.lights.add(this.tableLight);
    }
  }

  private applyBeat(beat: TimeOfDayBeat, force = false) {
    if (!force && beat === this.beat) return;
    this.beat = beat;
    if (!this.model) return;
    const b = BEATS[beat];
    this.down.forEach((l) => (l.intensity = b.down));
    this.sconces.forEach((l) => (l.intensity = b.sconce));
    if (this.lamp) this.lamp.intensity = b.lamp;
    if (this.windowLight) {
      this.windowLight.color.set(b.windowLight[0]);
      this.windowLight.intensity = b.windowLight[1];
    }
    if (this.tableLight) this.tableLight.intensity = b.table;
    const tex = this.windowTex[b.window];
    if (this.windowMat && tex) {
      this.windowMat.map = tex;
      this.windowMat.color.set(b.window === 'night' ? '#ffffff' : '#f2f2f2');
      this.windowMat.needsUpdate = true;
    }
    // Emissive fittings follow their lights.
    this.setEmissive('WarmBulb', b.lamp > 1 ? 12 : 2);
    this.setEmissive('SconceGlow', b.sconce > 0.5 ? 5 : 0.2);
    this.setClock(...b.clock);
    scaleLights(this.lights, this.presence.light, this.presence.ambient, true);
  }

  private setEmissive(materialName: string, strength: number) {
    this.model?.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m?.name === materialName) m.emissiveIntensity = strength;
    });
  }

  // --- The clock ---------------------------------------------------------------------------------------

  private buildClock() {
    const face = this.byName.get('screen_clock');
    const hour = this.byName.get('live_clock_hour');
    const minute = this.byName.get('live_clock_minute');
    if (!face || !hour || !minute) return;
    const c = face.getWorldPosition(new THREE.Vector3());
    const make = (hand: THREE.Object3D) => {
      const pivot = new THREE.Object3D();
      pivot.position.copy(c);
      this.group.add(pivot);
      pivot.updateMatrixWorld(true);
      pivot.attach(hand);
      return pivot;
    };
    this.clockPivots = { hour: make(hour), minute: make(minute) };
  }

  private setClock(hh: number, mm: number) {
    if (!this.clockPivots) return;
    // The face looks toward world -x; clockwise seen from the front is +x rotation.
    this.clockPivots.minute.rotation.x = (mm / 60) * Math.PI * 2;
    this.clockPivots.hour.rotation.x = (((hh % 12) + mm / 60) / 12) * Math.PI * 2;
  }

  // --- The local paper ---------------------------------------------------------------------------------

  /**
   * A transparent panel over the cork, the size of the board, from the result cards' box (the board itself is merged
   * into the static mesh). The cards and stickers are hidden: the canvas draws them with the real scores.
   */
  private buildCork() {
    const cards = [...this.byName.entries()].filter(([n]) => /^live_result_\d+_\d+$/.test(n)).map(([, o]) => o);
    const parent = cards[0]?.parent;
    if (!parent) return;
    const box = new THREE.Box3();
    for (const o of cards) {
      const m = o as THREE.Mesh;
      if (!m.geometry) continue;
      m.geometry.computeBoundingBox();
      box.union(m.geometry.boundingBox!.clone().applyMatrix4(m.matrix));
    }
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3());
    const canvas = document.createElement('canvas');
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.02, roughness: 0.9 });
    // The cork is 1.5 x 0.95 m (build_office.py); the plane is a touch inside it, a hair proud of the cards' face.
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(1.46, 0.92), mat);
    plane.name = 'cork_notes';
    plane.position.set(box.min.x - 0.002, c.y, c.z);
    plane.rotation.y = -Math.PI / 2; // faces -x, into the room
    parent.add(plane);
    this.cork = { canvas, tex, key: '' };
    for (const [n, o] of this.byName) if (/^live_(result|sticker)_\d+_\d+$/.test(n)) o.visible = false;
  }

  private buildTv() {
    const mesh = this.byName.get('screen_tv') as THREE.Mesh | undefined;
    if (!mesh) return;
    const canvas = document.createElement('canvas');
    canvas.width = TV_W;
    canvas.height = TV_H;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = false; // glTF UVs
    // The plane is built facing the wall (build_office.py turns it 180° about Z): seen from the room, from its back,
    // so it is double-sided and read with u flipped.
    tex.repeat.set(-1, 1);
    tex.offset.set(1, 0);
    tex.anisotropy = 4;
    // A lit screen: unlit and outside tone mapping, a touch under full white so it glows rather than burns.
    mesh.material = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: 0xdddddd, side: THREE.DoubleSide });
    this.tv = { ctx: canvas.getContext('2d')!, tex, feed: null, acc: 1 };
  }

  private buildPaper() {
    const mesh = this.byName.get('screen_paper') as THREE.Mesh | undefined;
    if (!mesh) return;
    const canvas = document.createElement('canvas');
    canvas.width = 768;
    canvas.height = 1024;
    const tex = new THREE.CanvasTexture(canvas);
    tex.flipY = false; // glTF UVs: a canvas drawn the default way up showed mirrored on the desk
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    mesh.material = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92 });
    this.paper = { canvas, tex, headline: '' };
  }

  private drawPaper(headline: string) {
    if (!this.paper || headline === this.paper.headline) return;
    this.paper.headline = headline;
    const ctx = this.paper.canvas.getContext('2d');
    if (!ctx) return;
    const w = 768;
    const h = 1024;
    ctx.fillStyle = '#e4ddcb';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1d1c1a';
    ctx.font = '700 54px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.fillText('THE SALTMERE ECHO', w / 2, 82);
    ctx.fillRect(30, 102, w - 60, 4);
    ctx.font = '600 22px Georgia, serif';
    ctx.fillText('SPORT', w / 2, 140);
    // Headline, wrapped.
    ctx.textAlign = 'left';
    ctx.font = '800 64px Georgia, "Times New Roman", serif';
    const words = headline.toUpperCase().split(/\s+/);
    let line = '';
    let y = 230;
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > w - 70 && line) {
        ctx.fillText(line, 35, y);
        line = word;
        y += 70;
        if (y > 520) break;
      } else line = test;
    }
    if (line && y <= 520) ctx.fillText(line, 35, y);
    // Photo block and columns of body text (not meant to be read).
    ctx.fillStyle = '#8c877c';
    ctx.fillRect(35, y + 30, w * 0.58, 230);
    ctx.fillStyle = '#9b968b';
    for (let col = 0; col < 3; col++) {
      const x0 = 35 + col * ((w - 70) / 3);
      for (let yy = col < 2 ? y + 290 : y + 30; yy < h - 30; yy += 15) {
        const len = ((w - 70) / 3 - 18) * (0.7 + 0.3 * Math.abs(Math.sin(yy * 0.37 + col)));
        ctx.fillRect(x0, yy, len, 5);
      }
    }
    this.paper.tex.needsUpdate = true;
  }

  // --- Living pieces from the save ----------------------------------------------------------------------

  /** Dress the room from the save (folders, mugs, letter, results, trophies, phone, bucket, paper). */
  public applyState(gs: GameState) {
    if (!this.model) {
      this.pendingState = gs;
      return;
    }
    const club = gs.clubs[gs.userClubId];
    if (!club) return;
    const show = (prefix: string, on: boolean) =>
      this.model!.traverse((o) => {
        if (o.name.startsWith(prefix)) o.visible = on;
      });

    // Folder piles grow with the unread inbox.
    const unread = gs.inbox.filter((m) => !m.read).length;
    const folders = [...this.byName.keys()]
      .filter((n) => /^live_folder_\d+_\d+$/.test(n))
      .sort(folderOrder);
    for (const n of this.underPhone) this.byName.get(n)!.visible = false;
    const free = folders.filter((n) => !this.underPhone.has(n));
    const nFolders = Math.min(free.length, 5 + Math.round(unread * 2.2));
    free.forEach((n, i) => (this.byName.get(n)!.visible = i < nFolders));

    // Results, in order: cards for every fixture, a W/D/L sticker once played.
    const mine = gs.fixtures
      .filter((f) => f.homeId === gs.userClubId || f.awayId === gs.userClubId)
      .sort((a, b) => a.matchday - b.matchday);
    const outcome = mine.map((f) => {
      if (!f.result) return null;
      const home = f.homeId === gs.userClubId;
      const us = home ? f.result.homeGoals : f.result.awayGoals;
      const them = home ? f.result.awayGoals : f.result.homeGoals;
      return us > them ? 'W' : us === them ? 'D' : 'L';
    });
    const stickerMat = this.findMaterials(['StickerWin', 'StickerDraw', 'StickerLoss']);
    for (let i = 0; i < 24; i++) {
      const r = Math.floor(i / 4);
      const k = i % 4;
      const card = this.byName.get(`live_result_${r}_${k}`);
      const sticker = this.byName.get(`live_sticker_${r}_${k}`) as THREE.Mesh | undefined;
      if (card) card.visible = !this.cork && i < mine.length;
      if (sticker && this.cork) sticker.visible = false;
      else if (sticker) {
        const o = outcome[i];
        sticker.visible = !!o;
        const m =
          o === 'W'
            ? stickerMat.StickerWin
            : o === 'D'
              ? stickerMat.StickerDraw
              : stickerMat.StickerLoss;
        if (o && m) sticker.material = m;
      }
    }

    // Coffee cups pile up through a losing run (and a heavy inbox).
    let losing = 0;
    for (let i = outcome.length - 1; i >= 0; i--) {
      const o = outcome[i];
      if (o === null) continue;
      if (o === 'L') losing++;
      else break;
    }
    const mugs = Math.min(5, 1 + losing + (unread > 6 ? 1 : 0));
    for (let i = 0; i < 5; i++) {
      show(`live_mug_${i}`, i < mugs);
    }

    // The chairman's sealed letter when the board is losing patience.
    show('live_letter', club.boardConfidence < 35);
    // A leak bucket while money is tight.
    const tight = club.balance < Math.max(0, club.wageBudget * 6);
    show('live_bucket', tight);
    show('live_leak_stain', tight);
    // The phone lights up when someone is waiting to talk.
    this.phoneBlink = !!gs.activeConversation || gs.inbox.some((m) => !m.read && m.requiresAction);
    if (this.phoneLight) this.phoneLight.visible = this.phoneBlink;

    // Trophies: the old cup is the club's; the shield is Manager of the Season; the ball is a hat-trick.
    show('live_trophy_shield', gs.awards?.managerOfTheSeason === gs.userClubId);
    const hatTrick = mine.some((f) => {
      if (!f.result) return false;
      const side = f.homeId === gs.userClubId ? 'home' : 'away';
      const counts = new Map<string, number>();
      for (const s of f.result.scorers) {
        if (s.side !== side || s.ownGoal) continue;
        counts.set(s.playerId, (counts.get(s.playerId) ?? 0) + 1);
      }
      return [...counts.values()].some((c) => c >= 3);
    });
    show('live_match_ball', hatTrick);

    // The back page: the latest story about us, else the latest story.
    const story =
      [...gs.news].reverse().find((n) => n.clubIds.includes(gs.userClubId)) ??
      gs.news[gs.news.length - 1];
    this.drawPaper(story?.headline ?? `${club.name} prepare for the new season`);

    if (this.tv) this.tv.feed = tvFeed(gs, club);

    if (this.cork) {
      const squad = Object.values(gs.players).filter((p) => p.clubId === club.id);
      const key = [
        gs.matchday,
        outcome.join(''),
        squad.map((p) => `${p.injury?.matchdaysOut ?? '-'}${p.suspendedMatches}${p.yellowAccumulation}`).join(''),
        gs.table.map((r) => r.pts).join(','),
      ].join('|');
      if (key !== this.cork.key) {
        this.cork.key = key;
        paintCorkboard(this.cork.canvas, gs, club);
        this.cork.tex.needsUpdate = true;
      }
    }
  }

  private findMaterials(names: string[]) {
    const out: Record<string, THREE.Material> = {};
    this.model?.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m && names.includes(m.name) && !out[m.name]) out[m.name] = m;
    });
    return out;
  }

  // --- Per frame -------------------------------------------------------------------------------------------

  /** Steam off the coach's coffee (the first mug on the desk), while that mug is out. */
  private steam: Steam | null = null;
  private buildSteam() {
    const mug = this.byName.get('live_mug_0');
    if (!mug) return;
    const top = new THREE.Box3().setFromObject(mug);
    const p = new THREE.Vector3(
      (top.min.x + top.max.x) / 2,
      top.max.y + 0.01,
      (top.min.z + top.max.z) / 2,
    );
    this.steam = new Steam(p);
    this.group.add(this.steam.points);
  }

  private presence = { light: 1, ambient: 1 };
  /** Seen from the corridor through the door: its lights fade in with the door (building.ts). */
  public setPresence(light: number, ambient: number) {
    if (light === this.presence.light && ambient === this.presence.ambient) return;
    this.presence = { light, ambient };
    scaleLights(this.lights, light, ambient);
  }

  public update(dt: number, beat: TimeOfDayBeat) {
    if (beat !== this.beat) this.applyBeat(beat);
    if (this.steam) {
      const mug = this.byName.get('live_mug_0');
      this.steam.points.visible = !!mug?.visible;
      if (this.steam.points.visible) this.steam.update(dt);
    }
    if (!this.model) return;
    this.t += dt;
    if (this.phoneLight && this.phoneBlink) this.phoneLight.visible = Math.sin(this.t * 6) > -0.2;
    // The TV: about six frames a second is enough for the ticker and the sweep.
    const tv = this.tv;
    if (tv?.feed) {
      tv.acc += dt;
      if (tv.acc >= 0.16) {
        tv.acc = 0;
        paintTv(tv.ctx, tv.feed, this.t);
        tv.tex.needsUpdate = true;
      }
    }
    if (this.catLife) this.catLife.update(dt);
    else if (this.cat) {
      // The cat breathes in its sleep.
      const s = Math.sin(this.t * 1.6);
      this.cat.scale.set(1, 1 + s * 0.02, 1 + s * 0.012);
    }
    if (this.clockPivots) {
      // The face looks toward world -x; clockwise seen from the front is +x rotation.
      const minDelta = (dt / 60) * ((Math.PI * 2) / 60);
      this.clockPivots.minute.rotation.x += minDelta;
      this.clockPivots.hour.rotation.x += minDelta / 12;
    }
  }
}

function materialName(mesh: THREE.Mesh): string {
  const m = mesh.material as THREE.Material | THREE.Material[];
  return Array.isArray(m) ? (m[0]?.name ?? '') : (m?.name ?? '');
}

/** Folders grow pile by pile: all first layers before any second layer. */
function folderOrder(a: string, b: string): number {
  const [, ai, ak] = a.match(/_(\d+)_(\d+)$/)!.map(Number) as [number, number, number];
  const [, bi, bk] = b.match(/_(\d+)_(\d+)$/)!.map(Number) as [number, number, number];
  return ak - bk || ai - bi;
}

function clubColors(): { primary: string; secondary: string } {
  if (typeof document === 'undefined') return { primary: '#8b1a1a', secondary: '#eeeae0' };
  const cs = getComputedStyle(document.documentElement);
  return {
    primary: cs.getPropertyValue('--club-primary').trim() || '#8b1a1a',
    secondary: cs.getPropertyValue('--club-secondary').trim() || '#eeeae0',
  };
}

/**
 * The office cat asleep on the desk (tools/blender/rig_cat.py): always breathing; now and then an ear flicks, the
 * tail tip twitches, it gives a sleepy stretch, and once in a long while it lifts its head to look about and settles.
 * Each clip keys only its own bones (the exporter samples all of them, so the rest are dropped here), so they overlap.
 */
class CatLife {
  private mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private timers = new Map<string, number>();
  private static OWN: Record<string, string[]> = {
    Breathe: ['body'],
    EarFlick: ['ear.R', 'earR'],
    EarFlickL: ['ear.L', 'earL'],
    TailTwitch: ['tail.3', 'tail.4', 'tail3', 'tail4'],
    LookUp: ['neck', 'head', 'ear.R', 'ear.L', 'earR', 'earL'],
    Stretch: ['neck', 'head', 'body'],
  };
  /** Seconds between plays: [min, max]. */
  private static EVERY: Record<string, [number, number]> = {
    EarFlick: [7, 18],
    EarFlickL: [9, 22],
    TailTwitch: [10, 26],
    Stretch: [45, 90],
    LookUp: [60, 140],
  };

  constructor(root: THREE.Object3D, clips: THREE.AnimationClip[]) {
    this.mixer = new THREE.AnimationMixer(root);
    for (const c of clips) {
      const own = CatLife.OWN[c.name];
      if (!own) continue;
      const clip = c.clone();
      // Track names are 'bone.property'; three's sanitizer turns 'ear.R' into 'earR'.
      clip.tracks = clip.tracks.filter((t) => own.includes(t.name.slice(0, t.name.lastIndexOf('.'))));
      const a = this.mixer.clipAction(clip);
      if (c.name === 'Breathe') {
        a.play();
        a.time = Math.random() * clip.duration;
      } else {
        a.setLoop(THREE.LoopOnce, 1);
        a.clampWhenFinished = false;
        const [lo, hi] = CatLife.EVERY[c.name]!;
        this.timers.set(c.name, lo * 0.3 + Math.random() * hi * 0.5);
      }
      this.actions.set(c.name, a);
    }
  }

  update(dt: number) {
    for (const [name, left] of this.timers) {
      const t = left - dt;
      if (t > 0) {
        this.timers.set(name, t);
        continue;
      }
      const a = this.actions.get(name)!;
      // The head moves are never two at once.
      const busy = (name === 'LookUp' || name === 'Stretch') && [this.actions.get('LookUp'), this.actions.get('Stretch')].some((x) => x?.isRunning());
      if (!busy) a.reset().play();
      const [lo, hi] = CatLife.EVERY[name]!;
      this.timers.set(name, busy ? 3 : lo + Math.random() * (hi - lo));
    }
    this.mixer.update(dt);
  }
}

/** A wool overcoat hanging from a coat stand's hook at `at` (floor point under the hook): width along x. */
function hungCoat(mat: THREE.Material, at: THREE.Vector3): THREE.Group {
  const g = new THREE.Group();
  const prof = [
    [0.0, 1.8], [0.05, 1.79], [0.09, 1.76], [0.19, 1.7], [0.21, 1.62], [0.205, 1.4],
    [0.21, 1.15], [0.225, 0.92], [0.23, 0.86], [0.0, 0.86],
  ].map(([r, y]) => new THREE.Vector2(r!, y!));
  const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 24), mat);
  body.scale.set(1, 1, 0.42);
  g.add(body);
  for (const side of [-1, 1]) {
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.058, 0.56, 10), mat);
    sleeve.position.set(side * 0.205, 1.38, 0.0);
    sleeve.rotation.z = side * 0.05;
    sleeve.scale.z = 0.8;
    g.add(sleeve);
  }
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.025, 8, 16), mat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.77;
  collar.scale.set(1, 0.7, 1);
  g.add(collar);
  g.position.copy(at);
  g.traverse((o) => ((o as THREE.Mesh).receiveShadow = true));
  return g;
}
