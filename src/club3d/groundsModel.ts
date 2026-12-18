// The two-zone club exterior & training ground (docs/design/exterior/CONCEPT-FRONT-BACK.md):
// grounds.glb from tools/blender/build_grounds.py, shared seamlessly by the Exterior (Front Plaza + Back
// Staff Compound) and Training Ground rooms. Manages dynamic club signage (canvas, zero baked text),
// seasonal/beat live props, swinging doors & security boom barrier, bronze legend statue, training rondo,
// Gate Steward & matchday autograph crowd + photographer flash, and the Matchday Team Bus (teamBus.ts).
import * as THREE from 'three';
import { GlbRoomModel, BEAT_LIGHT, clubColors } from './roomModel';
import { addWind } from './wind';
import { loadModelAsset, cloneModelScene } from '../render3d/modelLoader';
import { FanReactions, moodFromResults } from './fanReactions';
import { rotateInCharFrame } from './motion';
import { TrainingDrill, drillForBeat, type DrillKind } from './trainingDrill';
import { loadPlayerBodies, type BodyName, type PlayerBody } from '../render3d/playerBodies';
import type { Player } from '../core/types';
import { TeamBusController } from './teamBus';
import { generateCrestSvg, CLUB_EMBLEMS } from '../assets/procedural/crest';
import { createAnimatedFlag, createContactShadow, pickNativeClip } from './rigUtil';
import { tintMaterial } from '../render3d/pitchside';
import type { Club, GameState } from '../core/types';
import type { TimeOfDayBeat } from './types';

const SKY: Record<TimeOfDayBeat, { colour: string; near: number; far: number }> = {
  monday_morning: { colour: '#b9c6d6', near: 60, far: 420 },
  wednesday_afternoon: { colour: '#e7c9a3', near: 80, far: 480 },
  friday_evening: { colour: '#1b2438', near: 50, far: 380 },
  matchday: { colour: '#0d1424', near: 50, far: 360 },
};

/** Helper to draw a crisp enamel/illuminated architectural sign canvas (never baked into assets). */
function makeSignMaterial(
  w: number,
  h: number,
  draw: (g: CanvasRenderingContext2D, w: number, h: number) => void,
  emissive = 0.16,
): THREE.MeshStandardMaterial {
  if (typeof document === 'undefined')
    return new THREE.MeshStandardMaterial({ color: '#101828', roughness: 0.4 });
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  draw(g, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false; // glTF UVs on Blender plane() meshes
  return new THREE.MeshStandardMaterial({
    map: tex,
    emissiveMap: tex,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: emissive,
    roughness: 0.35,
    metalness: 0.1,
  });
}

export class GroundsModel extends GlbRoomModel {
  private sun: THREE.DirectionalLight | null = null;
  private windows: THREE.MeshStandardMaterial[] = [];
  private derbyNext = false;
  private trophyWon = false;
  private sacked = false;
  private club: Club | null = null;
  private nextOpponent: {
    name: string;
    matchday: number;
    isHome: boolean;
    kickOff: string;
  } | null = null;

  /** Players in a rondo on the near training pitch (trainingDrill.ts). */
  private drill: TrainingDrill | null = null;
  /** The match's Meshy bodies for the drill (playerBodies.ts). */
  private bodies: Record<BodyName, PlayerBody> | null = null;
  private drillKey = '';
  /** Someone is training right now (Theo goes out to the touchline). */
  get hasDrill() {
    return !!this.drill;
  }
  private playerGltf: Awaited<ReturnType<typeof loadModelAsset>> = null;
  private squadFit: Player[] = [];
  /** Executive matchday Team Bus & squad disembark controller (teamBus.ts). */
  public readonly teamBus = new TeamBusController();

  // Animated proximity doors & security boom
  private staffGateAngle = 0;
  private frontDoorAngle = 0;
  private backDoorAngle = 0;
  private backLeaves: [THREE.Group, THREE.Group] | null = null;
  private boomAngle = 0;
  private coachPos = new THREE.Vector3(20.6, 0, -9.8);

  // Matchday autograph crowd & photographer flash + Gate Steward
  private matchdayCrowd = new THREE.Group();
  private flashLight: THREE.PointLight | null = null;
  private flashT = 0;
  private nextFlash = 2.6;
  private steward: THREE.Object3D | null = null;
  private stewardGreetedBeat: TimeOfDayBeat | null = null;
  private onStewardLine?: (line: string) => void;
  private beaconMat: THREE.MeshStandardMaterial | null = null;
  private beaconT = 0;
  private gableCrest: THREE.Mesh | null = null;
  private castMixers: THREE.AnimationMixer[] = [];
  /** The matchday fans (plaza, autograph rope): they turn to the coach and clap or cheer, cheer the bus in. */
  private fanReactions = new FanReactions();
  private busWasDriving = false;
  private busTmp = new THREE.Vector3();
  private flags: { group: THREE.Group; update: (t: number) => void }[] = [];

  constructor(group: THREE.Group) {
    super(group, {
      url: 'models/grounds/grounds.glb',
      position: [0, 0, 0],
      rotationY: 0,
      // Hide the stand-in statue cylinder once the real cast loads in loadExtras.
      hide: /^static_Bronze$/,
      lights: [
        {
          match: /^light_lamp_\d+$/,
          kind: 'point',
          color: '#ffc787',
          distance: 24,
          intensity: { day: 0, night: 150 },
          glow: { day: 0.3, night: 9 },
        },
        {
          match: /^light_canopy_[01]$/,
          kind: 'point',
          color: '#ffcf8f',
          distance: 16,
          intensity: { day: 4, night: 95 },
          glow: { day: 0.5, night: 9 },
        },
        {
          match: /^light_canopy_2$/,
          kind: 'point',
          color: '#edf3ff',
          distance: 14,
          intensity: { day: 6, night: 85 },
          glow: { day: 1.5, night: 8 },
        },
        {
          match: /^light_gate_\d+$/,
          kind: 'point',
          color: '#ffcf8a',
          distance: 12,
          intensity: { day: 4, night: 55 },
          glow: { day: 1, night: 7 },
        },
        {
          match: /^light_bollard_\d+$/,
          kind: 'point',
          color: '#ffc478',
          distance: 9,
          intensity: { day: 0, night: 26 },
          glow: { day: 0.2, night: 7 },
        },
        {
          // The training floodlights: one broad light over the near pitch.
          match: /^light_tgflood_[0-3]$/,
          kind: 'point',
          merge: true,
          color: '#f4f6ff',
          distance: 120,
          intensity: { day: 0, night: 2600 },
          glow: { day: 0.2, night: 18 },
        },
      ],
      ambient: {
        day: { color: '#cfdcef', intensity: 1.1 },
        night: { color: '#3d4a6a', intensity: 0.45 },
      },
    });
    this.matchdayCrowd.name = 'live_matchday_back_crowd';
    this.matchdayCrowd.visible = false;
  }

  public setOnStewardLine(cb: (line: string) => void) {
    this.onStewardLine = cb;
  }

  /**
   * The Players & Staff Entrance: grounds.glb has one 1.92 m slab pivoting at its middle (it spun like a revolving
   * divider). Hide it and hang two 0.95 m leaves on the jambs (z -1.71 and +0.21), with a dark vestibule behind.
   */
  /**
   * Behind the front doors: the reception lobby glimpsed when they open (the model has solid brick there). A warm,
   * dim interior painted on a plane just inside the frame: a lit floor, a desk's edge, light falling from above.
   */
  private buildFrontLobby() {
    const door = this.byName.get('door_front_l');
    const parent = door?.parent;
    if (!door || !parent) return;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const g = c.getContext('2d')!;
    const wall = g.createLinearGradient(0, 0, 0, 256);
    wall.addColorStop(0, '#120e0a');
    wall.addColorStop(0.62, '#2a2016');
    wall.addColorStop(1, '#3b2c1c');
    g.fillStyle = wall;
    g.fillRect(0, 0, 256, 256);
    // Light from the reception's ceiling, pooling on the floor.
    const pool = g.createRadialGradient(128, 250, 6, 128, 250, 150);
    pool.addColorStop(0, 'rgba(255, 214, 150, 0.55)');
    pool.addColorStop(1, 'rgba(255, 214, 150, 0)');
    g.fillStyle = pool;
    g.fillRect(0, 0, 256, 256);
    // The reception desk's front, low across the middle distance, and its lit top edge.
    g.fillStyle = '#1b140d';
    g.fillRect(40, 176, 176, 38);
    g.fillStyle = 'rgba(255, 220, 170, 0.5)';
    g.fillRect(40, 174, 176, 3);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const lobby = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 2.7),
      new THREE.MeshBasicMaterial({ map: tex }),
    );
    lobby.name = 'door_front_lobby';
    // Just inside the door line (the facade at z -11.6, the building to +z), facing out to the plaza.
    const world = new THREE.Vector3(-16.0, 1.35, -11.25);
    parent.updateMatrixWorld(true);
    lobby.position.copy(parent.worldToLocal(world));
    lobby.rotation.y = Math.PI;
    parent.add(lobby);
  }

  private buildBackDoors() {
    const old = this.byName.get('door_back_staff');
    if (!old) return;
    const mat = (n: string) => (this.byName.get(n) as THREE.Mesh | undefined)?.material as THREE.Material | undefined;
    const steelDark = mat('bs_leaf') ?? new THREE.MeshStandardMaterial({ color: '#2a2f36' });
    const glass = mat('bs_glass_l') ?? steelDark;
    const steel = mat('bs_push') ?? steelDark;
    old.visible = false;
    old.traverse((o) => (o.visible = false));
    const parent = old.parent ?? this.group;
    const leaf = (hingeZ: number, dir: 1 | -1, name: string) => {
      const g = new THREE.Group();
      g.name = `door_back_staff_${name}`;
      g.position.set(18.3, 0, hingeZ);
      const slab = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.24, 0.94), steelDark);
      slab.name = `door_back_staff_${name}_slab`;
      slab.position.set(0, 1.12, dir * 0.475);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1.35, 0.38), glass);
      pane.name = `door_back_staff_${name}_glass`;
      pane.position.set(0.04, 1.38, dir * 0.5);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.7), steel);
      bar.name = `door_back_staff_${name}_push`;
      bar.position.set(0.06, 1.05, dir * 0.5);
      g.add(slab, pane, bar);
      parent.add(g);
      return g;
    };
    const vestibule = new THREE.Mesh(
      new THREE.PlaneGeometry(1.92, 2.24),
      new THREE.MeshBasicMaterial({ color: '#0d0f12' }),
    );
    vestibule.name = 'door_back_staff_vestibule';
    vestibule.rotation.y = Math.PI / 2; // faces +x, out of the building
    vestibule.position.set(18.2, 1.12, -0.75);
    parent.add(vestibule);
    this.backLeaves = [leaf(-1.71, 1, 'south'), leaf(0.21, -1, 'north')];
  }

  public setCoachPosition(p: THREE.Vector3) {
    this.coachPos.copy(p);
  }

  protected override onLoaded() {
    // Distant fields out to the coastal haze.
    const field = new THREE.Mesh(
      new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#3d5a2c', roughness: 1 }),
    );
    // Just under the rough (-0.01): at -0.09 it left a 9 cm pit between the back compound and the training rough.
    field.position.set(40, -0.025, -60);
    field.receiveShadow = true;
    this.group.add(field);
    // Turf apron round the training fence, flush with the rough (top -0.01): stepping off path_south lands on it.
    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(112, 0.04, 6.2),
      new THREE.MeshStandardMaterial({ color: '#3f5e2d', roughness: 1 }),
    );
    apron.name = 'ground_turf_apron';
    apron.position.set(78, -0.03, -39.6);
    apron.receiveShadow = true;
    this.group.add(apron);
    this.buildBackDoors();
    this.buildFrontLobby();

    this.sun = new THREE.DirectionalLight('#ffe2c0', 2.5);
    this.sun.userData.noPresence = true;
    this.sun.position.set(-60, 80, -120);
    this.sun.target.position.set(40, 0, -60);
    this.group.add(this.sun, this.sun.target);

    this.group.add(this.teamBus.group);
    this.group.add(this.matchdayCrowd);

    this.model?.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m?.name === 'WindowsLit' && !this.windows.includes(m)) this.windows.push(m);
      if (m?.name === 'BeaconRed') this.beaconMat = m;
      if (m?.name === 'CarGlass') {
        m.roughness = 0.28;
        m.metalness = 0;
      }
      // Give shrunk Sketchfab car body paint materials a clean smooth clearcoat (eliminates 256 px normal-map tiling on hoods)
      if (m && /bodymat|carpaint/i.test(m.name) && !m.userData.smoothPaint) {
        m.userData.smoothPaint = true;
        m.normalMap = null;
        m.roughness = 0.24;
        m.metalness = 0.45;
        m.needsUpdate = true;
      }
      if (m?.name === 'FoliageLeaves' && !m.userData.cut) {
        m.userData.cut = true;
        m.transparent = false;
        m.alphaTest = 0.45;
        m.depthWrite = true;
        m.side = THREE.DoubleSide;
        m.needsUpdate = true;
        (o as THREE.Mesh).castShadow = false;
      }
      if (m && /^Foliage/.test(m.name)) addWind(m, 0.28, 10);
      if (m?.name === 'Net') addWind(m, 0.05, 2.4);
      // Matchday cloth banners gently ripple in the harbour breeze.
      if (o.name.includes('banner') && o.name.endsWith('_cloth') && m && !m.userData.bannerWind) {
        m.userData.bannerWind = true;
        addWind(m, 0.08, 4.5);
      }
    });

    // Grounding AO shadows under parked vehicles so Low mode (shadows off) keeps cars planted on tarmac.
    for (const [name, obj] of this.byName) {
      if (name === 'live_manager_car' || /^live_staff_car_\d+$/.test(name)) {
        const box = new THREE.Box3().setFromObject(obj);
        if (!box.isEmpty()) {
          const size = box.getSize(new THREE.Vector3());
          const centre = box.getCenter(new THREE.Vector3());
          const localCenter = obj.worldToLocal(new THREE.Vector3(centre.x, 0.022, centre.z));
          const sh = createContactShadow(
            Math.max(1.0, size.x * 0.56),
            Math.max(1.0, size.z * 0.56),
            0.52,
            localCenter.y,
          );
          sh.position.x = localCenter.x;
          sh.position.z = localCenter.z;
          obj.add(sh);
        }
      }
    }

    // Swaying club-colour pennants at the Security Gatehouse & Training Ground entrance.
    this.buildFlags();

    this.drawAllSigns();
    this.applyLivePieces();
  }

  private buildFlags() {
    for (const f of this.flags) this.group.remove(f.group);
    this.flags = [];
    const cc = clubColors();
    const primary = this.club?.colors.primary ?? cc.primary;
    const secondary = this.club?.colors.secondary ?? cc.secondary;
    const spots: [number, number, number, number][] = [
      [16.8, 0, -21.1, 3.0], // beside Security Gatehouse (clear of brick fence pier)
      [34.2, 0, -42.4, 2.7], // Training Ground entrance
    ];
    for (const [x, y, z, h] of spots) {
      const f = createAnimatedFlag(primary, secondary, h, 0.78, 0.46);
      f.group.position.set(x, y, z);
      f.group.rotation.y = Math.PI * 0.15;
      this.group.add(f.group);
      this.flags.push(f);
    }
  }

  /**
   * Loads the cast bronze legend statue (on the raised plaza island at -23.5, 1.91, -19.5), the training ground
   * rondo drill, the Matchday Team Bus (team_bus.glb), Gate Steward, and matchday autograph hunters.
   */
  protected override async loadExtras() {
    const [
      playerGltf,
      stewardGltf,
      photoGltf,
      groundsmanGltf,
      ballboyGltf,
      pitchCoachGltf,
      pitchMgrGltf,
      mascotGltf,
    ] = await Promise.all([
      loadModelAsset('models/player.glb'),
      loadModelAsset('models/pitchside/steward.glb'),
      loadModelAsset('models/pitchside/photographer.glb'),
      loadModelAsset('models/pitchside/groundsman.glb'),
      loadModelAsset('models/pitchside/ballboy.glb'),
      loadModelAsset('models/pitchside/coach.glb'),
      loadModelAsset('models/pitchside/manager.glb'),
      loadModelAsset('models/pitchside/mascot.glb'),
    ]);

    // 1. Load Matchday Team Bus (team_bus.glb)
    await this.teamBus.load();
    if (this.club) this.teamBus.applyClub(this.club);

    // 2. Training drill (the squad on their match bodies) + Bronze Statue from player.glb
    if (playerGltf) {
      this.playerGltf = playerGltf;
      this.bodies = (await loadPlayerBodies().catch(() => null))?.bodies ?? null;
      this.loadEquipment();
      this.refreshDrill();
      this.buildBronzeStatue(playerGltf);
    }

    // 3. Real rigged Meshy Gate Steward, Training Groundsman & Matchday Autograph Pen Cast
    if (stewardGltf) this.buildGateSteward(stewardGltf);
    if (groundsmanGltf) this.buildTrainingGroundsman(groundsmanGltf);
    // Matchday fans (playtest 18 Dec, brief §2): the plaza full of supporters, and fans at the autograph rope in
    // place of the staff who stood there.
    const fans = (
      await Promise.all(
        ['fan_lad', 'fan_dad', 'fan_woman30'].map((n) =>
          loadModelAsset(`models/grounds/${n}.glb`).catch(() => null),
        ),
      )
    ).filter((g): g is NonNullable<typeof g> => !!g);
    this.buildAutographPenCrowd({
      ballboy: ballboyGltf,
      groundsman: fans[1] ?? groundsmanGltf,
      coach: fans[0] ?? pitchCoachGltf,
      manager: fans[2] ?? pitchMgrGltf,
      mascot: mascotGltf,
      photographer: photoGltf,
    });
    if (fans.length) this.buildPlazaFans(fans);
    void pitchCoachGltf;
    void pitchMgrGltf;
    this.applyLivePieces();
  }

  /**
   * The training kit on the near pitch (models/training/training_equipment_pack.glb, Meshy, split into item_0 a
   * mannequin with the ball bag at its feet, item_1 a free-kick mannequin, item_2 a pair of hurdles): a four-man
   * wall in front of the west goal, the bag by Theo's spot on the touchline, a line of hurdles for the sprints.
   */
  private async loadEquipment() {
    const gltf = await loadModelAsset('models/training/training_equipment_pack.glb').catch(
      () => null,
    );
    if (!gltf) return;
    const item = (n: number) => gltf.scene.getObjectByName(`item_${n}`);
    const kit = new THREE.Group();
    kit.name = 'training_kit';
    const place = (src: THREE.Object3D | undefined, x: number, z: number, yaw: number) => {
      if (!src) return;
      const o = src.clone();
      o.position.set(x, 0, z);
      o.rotation.set(0, yaw, 0);
      o.traverse((m) => ((m as THREE.Mesh).isMesh ? ((m as THREE.Mesh).castShadow = true) : null));
      kit.add(o);
    };
    // The wall: shoulder to shoulder 9 m out from the goal, facing the free kick (+x).
    for (let k = 0; k < 4; k++) place(item(1), 39.2, -76.9 + k * 0.62, Math.PI / 2);
    place(item(0), 60.5, -47.6, Math.PI * 0.85);
    for (let k = 0; k < 3; k++) place(item(2), 84 + k * 3.4, -54, 0);
    this.group.add(kit);
  }

  private drillBeat: TimeOfDayBeat | null = null;

  /** Today's session from the week's schedule, played by the fit squad (rebuilt when either changes). */
  private refreshDrill(beat: TimeOfDayBeat | null = this.beat) {
    if (!this.playerGltf || !beat) return;
    this.drillBeat = beat;
    let kind = drillForBeat(this.club?.trainingPlan, beat);
    const forced = import.meta.env.DEV ? new URLSearchParams(location.search).get('drill') : null;
    if (forced) kind = forced as DrillKind;
    const key = `${kind}|${this.club?.id ?? ''}|${this.squadFit.map((p) => p.id).join(',')}`;
    if (key === this.drillKey) return;
    this.drillKey = key;
    if (this.drill) {
      this.group.remove(this.drill.group);
      this.drill.dispose();
      this.drill = null;
    }
    if (kind === 'none' || this.squadFit.length < 6) return;
    const club = clubColors();
    this.drill = new TrainingDrill(
      this.playerGltf,
      this.squadFit,
      kind,
      club.primary,
      club.secondary,
      this.bodies,
    );
    this.group.add(this.drill.group);
    this.drill.update(1 / 60);
  }

  private buildBronzeStatue(gltf: NonNullable<Awaited<ReturnType<typeof loadModelAsset>>>) {
    const root = cloneModelScene(gltf);
    const run = gltf.animations.find((a) => a.name === 'Run');
    if (run) {
      const mixer = new THREE.AnimationMixer(root);
      const a = mixer.clipAction(run);
      a.play();
      a.time = run.duration * 0.32;
      mixer.update(0);
    }
    root.updateMatrixWorld(true);
    const bone = (n: string) => root.getObjectByName(n);
    const X = new THREE.Vector3(1, 0, 0);
    const Z = new THREE.Vector3(0, 0, 1);
    const turn = (n: string, axis: THREE.Vector3, deg: number) => {
      const b = bone(n);
      if (b) rotateInCharFrame(b, root, axis, THREE.MathUtils.degToRad(deg));
    };
    turn('Spine1', X, -8);
    turn('Spine2', X, -6);
    turn('Neck', X, -14);
    turn('Head', X, -10);
    turn('RightArm', Z, -150);
    turn('RightForeArm', Z, -25);
    turn('LeftArm', Z, 55);
    turn('LeftForeArm', X, -30);
    root.updateMatrixWorld(true);

    const parts: THREE.BufferGeometry[] = [];
    const v = new THREE.Vector3();
    root.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isMesh) return;
      const src = m.geometry;
      const pos = src.getAttribute('position');
      const out = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        if (m.isSkinnedMesh) m.applyBoneTransform(i, v);
        v.applyMatrix4(m.matrixWorld);
        out.set([v.x, v.y, v.z], i * 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(out, 3));
      if (src.index) g.setIndex(src.index.clone());
      parts.push(g);
    });
    if (!parts.length) return;

    let count = 0;
    parts.forEach((g) => (count += g.getAttribute('position').count));
    const merged = new Float32Array(count * 3);
    const index: number[] = [];
    let at = 0;
    for (const g of parts) {
      const p = g.getAttribute('position');
      merged.set(p.array as Float32Array, at * 3);
      if (g.index) for (let i = 0; i < g.index.count; i++) index.push(g.index.getX(i) + at);
      else for (let i = 0; i < p.count; i++) index.push(i + at);
      at += p.count;
      g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(merged, 3));
    geo.setIndex(index);
    geo.computeBoundingBox();
    const bb = geo.boundingBox!;
    const s = 2.3 / (bb.max.y - bb.min.y);
    geo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
    geo.scale(s, s, s);
    geo.computeVertexNormals();

    const n = geo.getAttribute('normal');
    const pp = geo.getAttribute('position');
    const col = new Float32Array(pp.count * 3);
    const bronze = new THREE.Color('#7a5532');
    const verd = new THREE.Color('#4f7d6c');
    const c = new THREE.Color();
    for (let i = 0; i < pp.count; i++) {
      const mottle =
        0.5 +
        0.5 *
          Math.sin(pp.getX(i) * 9.1 + pp.getY(i) * 6.3) *
          Math.sin(pp.getZ(i) * 7.7 - pp.getY(i) * 3.1);
      const k = THREE.MathUtils.clamp(Math.max(0, n.getY(i)) * 0.85 + mottle * 0.45 - 0.2, 0, 0.9);
      c.copy(bronze).lerp(verd, k);
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const statue = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.42 }),
    );
    statue.name = 'statue_legend';
    statue.castShadow = true;
    statue.receiveShadow = true;
    // Raised octagonal plinth cap (build_grounds.py): (-23.5, 1.91, -19.5), facing the front street (-Z).
    statue.position.set(-23.5, 1.91, -19.5);
    statue.rotation.y = Math.PI;
    this.group.add(statue);
  }

  private buildGateSteward(gltf: NonNullable<Awaited<ReturnType<typeof loadModelAsset>>>) {
    const root = cloneModelScene(gltf);
    root.name = 'live_gate_steward';
    // Posted just east of the gatehouse & boom pedestal (gatehouse spans x 14.25..16.75, z -24..-21.8).
    root.position.set(17.4, 0, -24.4);
    root.rotation.y = Math.PI * 0.85;
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      m.receiveShadow = true;
    });
    root.add(createContactShadow(0.46, 0.46, 0.46, 0.018));
    const clip = pickNativeClip(gltf.animations, ['Watch', 'Stand', 'Idle']);
    if (clip) {
      const mixer = new THREE.AnimationMixer(root);
      const act = mixer.clipAction(clip);
      act.play();
      mixer.update(Math.random() * clip.duration);
      this.castMixers.push(mixer);
    }
    this.group.add(root);
    this.steward = root;
  }

  private buildTrainingGroundsman(gltf: NonNullable<Awaited<ReturnType<typeof loadModelAsset>>>) {
    const root = cloneModelScene(gltf);
    root.name = 'live_training_groundsman';
    // Tending the edge of the near training pitch, clear of the rondo drill (50, -62, r=6.6) and coach spawn (30, -44).
    root.position.set(41.2, 0, -55.0);
    root.rotation.y = Math.PI * 0.28;
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      m.receiveShadow = true;
    });
    root.add(createContactShadow(0.46, 0.46, 0.44, 0.02));
    const clip = pickNativeClip(gltf.animations, ['Work', 'Stand', 'Idle']);
    if (clip) {
      const mixer = new THREE.AnimationMixer(root);
      const act = mixer.clipAction(clip);
      act.timeScale = 0.85;
      act.play();
      mixer.update(Math.random() * clip.duration);
      this.castMixers.push(mixer);
    }
    this.group.add(root);
  }

  /**
   * The front plaza on matchday: a queue at the turnstiles, a queue at the kiosk hatch, and knots of supporters
   * chatting, waiting, now and then clapping. Kept off the statue's island and the walk to the front doors (x -16).
   */
  private buildPlazaFans(fans: NonNullable<Awaited<ReturnType<typeof loadModelAsset>>>[]) {
    const spots: [number, number, number, string][] = [
      // The turnstiles (facade z -11.55, x -33): a queue facing them.
      [-33.0, -12.9, 0, 'Wait'],
      [-33.2, -13.7, 0.1, 'Wait'],
      [-32.9, -14.5, -0.1, 'Wait'],
      [-33.3, -15.3, 0.2, 'Clap'],
      [-32.8, -16.1, 0, 'Wait'],
      // The kiosk hatch (-8.5, -20.15): two waiting.
      [-8.6, -21.3, Math.PI, 'Wait'],
      [-8.4, -22.1, Math.PI, 'Wait'],
      // A knot by the statue's island, talking.
      [-28.6, -16.6, 2.2, 'Wait'],
      [-27.4, -17.4, -2.6, 'Clap'],
      [-28.9, -17.8, 1.0, 'Wait'],
      // By the club shop end.
      [-3.6, -15.2, 1.9, 'Wait'],
      [-2.6, -15.9, -1.3, 'Cheer'],
      // Further out, heading in.
      [-11.6, -25.0, 0.2, 'Wait'],
      [-21.0, -26.4, -0.3, 'Wait'],
      // Matchday welcome for the team bus: a loose double row along the plaza kerb, facing the road it drives in on
      // (they watch it go past and cheer it in: fanReactions).
      [-5.66, -24.35, 2.93, 'Wait'],
      [-4.18, -23.55, 3.21, 'Clap'],
      [-2.70, -24.35, 3.00, 'Wait'],
      [-1.62, -23.55, 3.28, 'Cheer'],
      [-0.14, -24.35, 3.07, 'Wait'],
      [0.94, -23.55, 3.35, 'Clap'],
      [2.42, -24.35, 3.14, 'Wait'],
      [3.90, -23.55, 2.93, 'Cheer'],
      [4.98, -24.35, 3.21, 'Wait'],
      [6.46, -23.55, 3.00, 'Clap'],
      [7.54, -24.35, 3.28, 'Wait'],
      [9.02, -23.55, 3.07, 'Cheer'],
      [10.50, -24.35, 3.35, 'Wait'],
      [11.58, -23.55, 3.14, 'Clap'],
      [13.06, -24.35, 2.93, 'Wait'],
      [14.14, -23.55, 3.21, 'Cheer'],
      // Behind the autograph rope by the players' drop-off, where the coach walks in (playtest: 'limited fans').
      [22.6, -11.35, 0.15, 'Wait'],
      [24.0, -11.5, -0.1, 'Clap'],
      [25.4, -11.3, 0.05, 'Wait'],
      [26.9, -11.55, 0.2, 'Cheer'],
      [28.2, -11.35, -0.15, 'Wait'],
      [29.5, -11.5, 0.1, 'Clap'],
      [23.3, -12.3, 0.0, 'Wait'],
      [27.6, -12.35, 0.1, 'Wait'],
      // A second queue at the turnstiles and more on the plaza.
      [-30.6, -12.9, 0, 'Wait'],
      [-30.8, -13.7, 0.1, 'Wait'],
      [-30.5, -14.5, -0.1, 'Clap'],
      [-19.4, -19.2, 1.4, 'Wait'],
      [-18.3, -19.8, -1.8, 'Wait'],
      [-12.8, -17.6, 0.6, 'Cheer'],
    ];
    // Their red jackets and hats in the club's colours (most in the main colour, every third in the second), one
    // tinted material per model and colour.
    const { primary, secondary } = clubColors();
    const cols = [new THREE.Color(primary), new THREE.Color(secondary)];
    const tinted = new Map<string, THREE.Material>();
    spots.forEach(([x, z, yaw, clipName], i) => {
      const gltf = fans[i % fans.length]!;
      const root = cloneModelScene(gltf);
      root.name = `live_plaza_fan_${i}`;
      const ci = i % 3 === 2 ? 1 : 0;
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const src = mesh.material as THREE.Material;
        const key = `${src.uuid}:${ci}`;
        if (!tinted.has(key)) tinted.set(key, tintMaterial(src, cols[ci]!, null));
        mesh.material = tinted.get(key)!;
      });
      root.position.set(x, 0, z);
      root.rotation.y = yaw;
      // A little height variety, as a crowd has.
      root.scale.setScalar(0.94 + ((i * 37) % 11) * 0.012);
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = false;
        m.receiveShadow = true;
      });
      root.add(createContactShadow(0.45, 0.45, 0.44, 0.018));
      // Turns to the coach, claps or cheers him, cheers the bus in (fanReactions.ts).
      this.fanReactions.add(
        root,
        gltf.animations,
        clipName === 'Clap' || clipName === 'Cheer' ? clipName : 'Wait',
        0.9 + ((i * 13) % 7) * 0.03,
      );
      this.matchdayCrowd.add(root);
    });
  }

  private buildAutographPenCrowd(cast: {
    ballboy: Awaited<ReturnType<typeof loadModelAsset>>;
    groundsman: Awaited<ReturnType<typeof loadModelAsset>>;
    coach: Awaited<ReturnType<typeof loadModelAsset>>;
    manager: Awaited<ReturnType<typeof loadModelAsset>>;
    mascot: Awaited<ReturnType<typeof loadModelAsset>>;
    photographer: Awaited<ReturnType<typeof loadModelAsset>>;
  }) {
    const spots: {
      x: number;
      z: number;
      gltf: Awaited<ReturnType<typeof loadModelAsset>>;
      preferred: string[];
    }[] = [
      { x: 23.8, z: -10.1, gltf: cast.coach ?? cast.manager, preferred: ['Cheer', 'Talk', 'Stand', 'Idle'] },
      { x: 25.3, z: -10.0, gltf: cast.mascot, preferred: ['Wave', 'Cheer', 'Idle'] },
      { x: 26.8, z: -10.2, gltf: cast.groundsman, preferred: ['Clap', 'Stand', 'Work', 'Idle'] },
      { x: 28.4, z: -10.0, gltf: cast.manager ?? cast.coach, preferred: ['Wait', 'Talk', 'Stand', 'Idle'] },
      { x: 30.1, z: -10.1, gltf: cast.photographer, preferred: ['Shoot', 'Crouch', 'Idle'] },
    ];
    for (const s of spots) {
      if (!s.gltf) continue;
      const root = cloneModelScene(s.gltf);
      root.position.set(s.x, 0, s.z);
      root.rotation.y = 0; // facing +Z toward the Team Bus drop-off bay
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = false;
        m.receiveShadow = true;
      });
      root.add(createContactShadow(0.45, 0.45, 0.44, 0.018));
      const isFan = ['Wait', 'Clap', 'Cheer'].every((n) => s.gltf!.animations.some((c) => c.name === n));
      if (isFan) {
        const base = s.preferred.find((n) => n === 'Wait' || n === 'Clap' || n === 'Cheer') as
          | 'Wait'
          | 'Clap'
          | 'Cheer'
          | undefined;
        this.fanReactions.add(root, s.gltf.animations, base === 'Cheer' ? 'Clap' : (base ?? 'Wait'));
        this.matchdayCrowd.add(root);
        continue;
      }
      const clip = pickNativeClip(s.gltf.animations, s.preferred);
      if (clip) {
        const mixer = new THREE.AnimationMixer(root);
        const act = mixer.clipAction(clip);
        act.timeScale = 0.9 + Math.random() * 0.18;
        act.play();
        mixer.update(Math.random() * clip.duration);
        this.castMixers.push(mixer);
        // The photographer shoots seated: a stool under his hips (he sat on thin air).
        if (s.gltf === cast.photographer) {
          root.updateMatrixWorld(true);
          let hips: THREE.Object3D | undefined;
          root.traverse((o) => {
            if (!hips && /hips$/i.test(o.name)) hips = o;
          });
          const at = hips ? root.worldToLocal(hips.getWorldPosition(new THREE.Vector3())) : null;
          if (at && at.y > 0.25 && at.y < 0.85) {
            const st = photoStool(Math.max(0.3, at.y - 0.1));
            st.position.set(at.x, 0, at.z - 0.05);
            root.add(st);
          }
        }
      }
      this.matchdayCrowd.add(root);
    }
    this.flashLight = new THREE.PointLight('#ffffff', 0, 16, 2);
    this.flashLight.userData.noPresence = true;
    this.flashLight.position.set(30.1, 1.65, -9.5);
    this.matchdayCrowd.add(this.flashLight);
  }

  /** Draw every architectural sign & poster from real club & fixture data (zero baked text). */
  private drawAllSigns() {
    if (!this.model) return;
    const cc = clubColors();
    const primary = this.club?.colors.primary ?? cc.primary;
    const secondary = this.club?.colors.secondary ?? cc.secondary;
    const stadiumName = (this.club?.stadium?.name ?? 'THE LANTERNWORKS').toUpperCase();
    const clubName = (this.club?.name ?? 'PORT CALLOWAY FC').toUpperCase();
    const founded = this.club?.founded ?? 1884;

    const setSign = (meshName: string, mat: THREE.MeshStandardMaterial) => {
      const m = this.byName.get(meshName) as THREE.Mesh | undefined;
      if (m?.isMesh) m.material = mat;
    };

    // 1. Stadium Canopy Fascia Name
    setSign(
      'screen_stadium_fascia',
      makeSignMaterial(
        1024,
        140,
        (g, w, h) => {
          g.fillStyle = primary;
          g.fillRect(0, 0, w, h);
          g.fillStyle = secondary;
          g.fillRect(0, h - 10, w, 10);
          g.fillRect(0, 0, w, 6);
          g.fillStyle = '#f5f6f8';
          g.font = "800 68px 'Barlow Condensed', sans-serif";
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(stadiumName, w / 2, h / 2 + 2, w - 72);
        },
        0.38,
      ),
    );

    // 2. Turnstile Enamel Band
    setSign(
      'screen_turnstile_sign',
      makeSignMaterial(
        1024,
        96,
        (g, w, h) => {
          g.fillStyle = primary;
          g.fillRect(0, 0, w, h);
          g.fillStyle = secondary;
          g.fillRect(0, h - 8, w, 8);
          // One gate number over each of the eight bays (the band spans 17.5 m; bays every 2.4 m), and the word
          // TURNSTILES between the middle two: short, read at a glance across the plaza.
          g.fillStyle = '#f5f6f8';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.font = "800 50px 'Barlow Condensed', sans-serif";
          for (let k = 0; k < 8; k++) {
            if (k === 3 || k === 4) continue;
            const x = w / 2 + ((k - 3.5) * 2.4 * w) / 17.5;
            g.fillText(`A${k + 1}`, x, h / 2 - 2);
          }
          g.font = "700 40px 'Barlow Condensed', sans-serif";
          g.fillText('T U R N S T I L E S', w / 2, h / 2 - 2);
        },
        0.12,
      ),
    );

    // 3. Ticket Office & Club Shop Fascias
    setSign(
      'screen_ticket_sign',
      makeSignMaterial(
        512,
        96,
        (g, w, h) => {
          g.fillStyle = primary;
          g.fillRect(0, 0, w, h);
          g.fillStyle = secondary;
          g.fillRect(0, h - 8, w, 8);
          g.fillStyle = '#f5f6f8';
          g.font = "700 44px 'Barlow Condensed', sans-serif";
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText('TICKET OFFICE', w / 2, h / 2 - 2, w - 56);
        },
        0.24,
      ),
    );
    setSign(
      'screen_shop_sign',
      makeSignMaterial(
        768,
        96,
        (g, w, h) => {
          g.fillStyle = primary;
          g.fillRect(0, 0, w, h);
          g.fillStyle = secondary;
          g.fillRect(0, h - 8, w, 8);
          g.fillStyle = '#f5f6f8';
          g.font = "700 40px 'Barlow Condensed', sans-serif";
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText('CLUB SHOP  ·  OFFICIAL MERCHANDISE', w / 2, h / 2 - 2, w - 64);
        },
        0.28,
      ),
    );

    // 4. Illuminated Next Match Poster Cabinet
    const opp = this.nextOpponent;
    const posterMat = makeSignMaterial(
      512,
      720,
      (g, w, h) => {
        g.fillStyle = '#efe9dc';
        g.fillRect(0, 0, w, h);
        g.fillStyle = primary;
        g.fillRect(0, 0, w, 148);
        g.fillStyle = secondary;
        g.fillRect(0, 148, w, 12);
        g.fillStyle = '#f4f6fa';
        g.font = "800 38px 'Barlow Condensed', sans-serif";
        g.textAlign = 'center';
        g.fillText('NEXT HOME FIXTURE', w / 2, 62);
        g.font = "700 28px 'Barlow Condensed', sans-serif";
        g.fillText(`MERIDIAN LEAGUE · MD ${opp?.matchday ?? 1}`, w / 2, 114);
        g.fillStyle = '#14171d';
        g.font = "800 50px 'Barlow Condensed', sans-serif";
        g.fillText(clubName, w / 2, 340);
        g.fillStyle = secondary;
        g.font = "700 32px 'Barlow Condensed', sans-serif";
        g.fillText('V', w / 2, 405);
        g.fillStyle = '#14171d';
        g.font = "800 50px 'Barlow Condensed', sans-serif";
        g.fillText((opp?.name ?? 'ASHCOMBE UNITED').toUpperCase(), w / 2, 470);
        g.fillStyle = '#555049';
        g.font = "600 26px 'Inter', sans-serif";
        g.fillText(`${stadiumName} · ${opp?.kickOff ?? '19:45'}`, w / 2, 620);
      },
      0.34,
    );
    setSign('screen_exterior_poster', posterMat);
    if (this.club && typeof Image !== 'undefined' && posterMat.map) {
      const svg = generateCrestSvg(
        this.club.shortName.slice(0, 3).toUpperCase(),
        primary,
        secondary,
        CLUB_EMBLEMS[this.club.id] || 'anchor',
      );
      const img = new Image();
      img.onload = () => {
        const tex = posterMat.map as THREE.CanvasTexture;
        const ctx = (tex.image as HTMLCanvasElement).getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 206, 178, 100, 108);
          tex.needsUpdate = true;
        }
      };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }

    // 5. Statue Bronze Tribute Plaque
    setSign(
      'screen_statue_plaque',
      makeSignMaterial(
        512,
        256,
        (g, w, h) => {
          const grad = g.createLinearGradient(0, 0, w, h);
          grad.addColorStop(0, '#5a4326');
          grad.addColorStop(0.5, '#7e6036');
          grad.addColorStop(1, '#49351d');
          g.fillStyle = grad;
          g.fillRect(0, 0, w, h);
          g.strokeStyle = '#d4b378';
          g.lineWidth = 8;
          g.strokeRect(14, 14, w - 28, h - 28);
          g.fillStyle = '#f2deb4';
          g.font = "700 44px 'Barlow Condensed', serif";
          g.textAlign = 'center';
          g.fillText(clubName, w / 2, 92);
          g.font = "600 32px 'Georgia', serif";
          g.fillText(`EST. ${founded} · CLUB LEGEND`, w / 2, 168);
        },
        0.08,
      ),
    );

    // 6. Back Compound & Security Signage
    const utilitySign = (line1: string, line2?: string, bg = primary, accent = secondary) =>
      makeSignMaterial(
        512,
        160,
        (g, w, h) => {
          g.fillStyle = bg;
          g.fillRect(0, 0, w, h);
          g.strokeStyle = accent;
          g.lineWidth = 8;
          g.strokeRect(6, 6, w - 12, h - 12);
          g.fillStyle = '#f4f6fa';
          g.font = "800 44px 'Barlow Condensed', sans-serif";
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          if (line2) {
            g.fillText(line1, w / 2, h * 0.36);
            g.fillStyle = '#cbd5e1';
            g.font = "700 28px 'Barlow Condensed', sans-serif";
            g.fillText(line2, w / 2, h * 0.72);
          } else {
            g.fillText(line1, w / 2, h / 2);
          }
        },
        0.18,
      );

    setSign(
      'screen_staff_only_sign',
      utilitySign('PLAYERS & STAFF ONLY', 'NO PUBLIC ACCESS', '#121923', '#d97706'),
    );
    setSign('screen_back_door_sign', utilitySign("PLAYERS' ENTRANCE"));
    setSign('screen_manager_bay_sign', utilitySign('FIRST TEAM MANAGER', 'RESERVED BAY'));
    setSign(
      'screen_training_sign',
      utilitySign('TRAINING PITCHES →', undefined, '#14261c', '#d4e21a'),
    );

    // 7. Permanent gable roundel crest (visible during daytime free-roam; TitleLook layers its glowing night disc 1 cm forward)
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = c.height = 512;
      const g = c.getContext('2d')!;
      g.fillStyle = primary;
      g.beginPath();
      g.arc(256, 256, 256, 0, Math.PI * 2);
      g.fill();
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0.12 });
      if (!this.gableCrest) {
        this.gableCrest = new THREE.Mesh(new THREE.CircleGeometry(0.92, 48), mat);
        this.gableCrest.name = 'gable_crest_day';
        this.gableCrest.position.set(-16.0, 13.3, -11.91);
        this.gableCrest.rotation.y = Math.PI;
        this.group.add(this.gableCrest);
      } else {
        (this.gableCrest.material as THREE.Material).dispose();
        this.gableCrest.material = mat;
      }
      if (typeof Image !== 'undefined') {
        const code = (this.club?.shortName ?? 'PCF').slice(0, 3).toUpperCase();
        const emblem = CLUB_EMBLEMS[this.club?.id ?? 'c01'] || 'anchor';
        const img = new Image();
        img.onload = () => {
          g.drawImage(img, 64, 52, 384, 408);
          tex.needsUpdate = true;
        };
        img.src =
          'data:image/svg+xml;charset=utf-8,' +
          encodeURIComponent(generateCrestSvg(code, primary, secondary, emblem));
      }
    }
  }

  public override update(dt: number, beat: TimeOfDayBeat) {
    super.update(dt, beat);
    if (beat !== this.drillBeat) this.refreshDrill(beat);
    this.drill?.update(dt);
    const night = BEAT_LIGHT[beat] === 'night';
    this.teamBus.update(dt, night);

    // Blink harbour crane red aviation warning beacons at ~0.6 Hz & animate rigged cast + flags
    this.beaconT += dt;
    for (const mx of this.castMixers) mx.update(dt);
    // Fans: watch the team bus drive in, cheer it as it stops; otherwise the coach as he passes.
    const busDriving = this.teamBus.isDriving();
    const busAt = busDriving ? this.teamBus.getPosition(this.busTmp) : null;
    if (this.busWasDriving && !busDriving) this.fanReactions.burst(this.teamBus.getPosition(this.busTmp), 18);
    this.busWasDriving = busDriving;
    this.fanReactions.update(dt, this.matchdayCrowd.visible ? this.coachPos : null, busAt);
    for (const f of this.flags) f.update(this.beaconT);
    if (this.beaconMat) {
      this.beaconMat.emissiveIntensity = night
        ? Math.sin(this.beaconT * 3.8) > 0.25
          ? 8.5
          : 0.4
        : 0.2;
    }

    // Proximity-animated Staff Pass-Gate, Front Glass Doors, Back Players' Door & Security Boom Barrier
    const ease = 1 - Math.exp(-6 * dt);
    const p = this.coachPos;

    const sgDist = Math.hypot(p.x - 15.0, p.z - -19.0);
    const sgWant = sgDist < 2.8 ? -1.42 : 0; // swings 81 deg into Back Compound
    this.staffGateAngle += (sgWant - this.staffGateAngle) * ease;
    const sg = this.byName.get('door_staff_gate');
    if (sg) sg.rotation.y = this.staffGateAngle;

    const fdDist = Math.hypot(p.x - -16.0, p.z - -11.8);
    const fdWant = fdDist < 3.0 ? 1.25 : 0;
    this.frontDoorAngle += (fdWant - this.frontDoorAngle) * ease;
    const dfl = this.byName.get('door_front_l');
    const dfr = this.byName.get('door_front_r');
    if (dfl) dfl.rotation.y = -this.frontDoorAngle;
    if (dfr) dfr.rotation.y = this.frontDoorAngle;

    const bdDist = Math.hypot(p.x - 18.3, p.z - -0.75);
    const bdWant = bdDist < 2.8 || this.teamBus.isDriving() ? 1.35 : 0;
    this.backDoorAngle += (bdWant - this.backDoorAngle) * ease;
    // Double leaves hinged at the jambs, both swinging out (+x) toward the bus bay.
    if (this.backLeaves) {
      this.backLeaves[0].rotation.y = this.backDoorAngle;
      this.backLeaves[1].rotation.y = -this.backDoorAngle;
    }

    const boomDist = Math.hypot(p.x - 15.0, p.z - -27.5);
    const boomWant = this.teamBus.wantsBoomOpen() || boomDist < 4.5 ? 1.42 : 0;
    this.boomAngle += (boomWant - this.boomAngle) * (1 - Math.exp(-4.5 * dt));
    const boom = this.byName.get('live_boom_arm');
    if (boom) boom.rotation.x = this.boomAngle;

    // Gate Steward turns smoothly toward the coach & offers a quiet greeting once per beat
    if (this.steward) {
      const dist = Math.hypot(p.x - 17.4, p.z - -24.4);
      if (dist < 10) {
        const wantYaw = Math.atan2(p.x - 17.4, p.z - -24.4);
        let dy = wantYaw - this.steward.rotation.y;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        this.steward.rotation.y += dy * Math.min(1, dt * 3.5);
      }
      if (dist < 4.8 && this.stewardGreetedBeat !== beat && this.onStewardLine) {
        this.stewardGreetedBeat = beat;
        this.onStewardLine(this.stewardGreeting(beat));
      }
    }

    // Matchday press photographer camera flash behind the autograph rope
    if (this.matchdayCrowd.visible && this.flashLight) {
      this.flashT += dt;
      if (this.flashT >= this.nextFlash) {
        this.flashLight.intensity = 180;
        this.flashT = 0;
        this.nextFlash = 3.5 + Math.random() * 4.2;
      } else if (this.flashLight.intensity > 0) {
        this.flashLight.intensity = Math.max(0, this.flashLight.intensity - dt * 1100);
      }
    }
  }

  private stewardGreeting(beat: TimeOfDayBeat): string {
    if (beat === 'matchday')
      return 'Gate Steward: "Big crowd building out front, gaffer. Good luck tonight."';
    if (beat === 'friday_evening')
      return 'Gate Steward: "Late one tonight, boss? Floodlights are all checked."';
    if (beat === 'wednesday_afternoon')
      return 'Gate Steward: "Afternoon boss — lads are already out on pitch one."';
    return 'Gate Steward: "Morning boss. Sharp air off the harbour today."';
  }

  protected override applyBeat(beat: TimeOfDayBeat, force = false) {
    super.applyBeat(beat, force);
    const night = BEAT_LIGHT[beat] === 'night';
    if (this.sun) {
      this.sun.intensity = night ? 0.25 : beat === 'wednesday_afternoon' ? 2.8 : 2.0;
      this.sun.color.set(
        night ? '#8fa6d8' : beat === 'wednesday_afternoon' ? '#ffd7a8' : '#f2f4ff',
      );
    }
    this.windows.forEach((m) => (m.emissiveIntensity = night ? 1.15 : 0.06));
    const scene = this.group.parent as THREE.Scene | null;
    if (scene?.isScene) {
      const sky = SKY[beat];
      scene.background = new THREE.Color(sky.colour);
      scene.fog = new THREE.Fog(sky.colour, sky.near, sky.far);
    }
    this.applyLivePieces();
  }

  public clearSky() {
    const scene = this.group.parent as THREE.Scene | null;
    if (scene?.isScene) scene.fog = new THREE.Fog(0x000000, 1e5, 1e6);
  }

  public override applyState(gs: GameState) {
    this.club = gs.clubs[gs.userClubId] ?? null;
    this.sacked = gs.phase === 'Sacked';
    const next = gs.fixtures
      .filter((f) => !f.result && (f.homeId === gs.userClubId || f.awayId === gs.userClubId))
      .sort((a, b) => a.matchday - b.matchday)[0];
    this.derbyNext = !!next?.isDerby;
    if (next) {
      const isHome = next.homeId === gs.userClubId;
      const oppClub = gs.clubs[isHome ? next.awayId : next.homeId];
      this.nextOpponent = {
        name: oppClub?.name ?? 'Opponent',
        matchday: next.matchday,
        isHome,
        kickOff:
          next.kickoff === 'Night' ? '19:45' : next.kickoff === 'Evening' ? '17:30' : '15:00',
      };
    }
    // Show floral wreaths at statue after finishing 1st or completing a trophy-worthy season
    this.trophyWon = gs.phase === 'SeasonEnd';
    // How keen the fans are: the last league result, and the run it is part of.
    const played = gs.fixtures
      .filter((f) => f.result && (f.homeId === gs.userClubId || f.awayId === gs.userClubId))
      .sort((a, b) => b.matchday - a.matchday);
    const res = (f: (typeof played)[number]) => {
      const mine = f.homeId === gs.userClubId ? f.result!.homeGoals : f.result!.awayGoals;
      const theirs = f.homeId === gs.userClubId ? f.result!.awayGoals : f.result!.homeGoals;
      return mine > theirs ? 'W' : mine < theirs ? 'L' : 'D';
    };
    const last = played[0] ? res(played[0]) : null;
    let streak = 0;
    for (const f of played) {
      if (res(f) !== last) break;
      streak += last === 'W' ? 1 : last === 'L' ? -1 : 0;
    }
    this.fanReactions.setMood(moodFromResults(last, streak));
    this.squadFit = Object.values(gs.players)
      .filter((p) => p.clubId === gs.userClubId && !p.injury)
      .sort((a, b) => (a.squadNumber ?? 99) - (b.squadNumber ?? 99));
    this.refreshDrill();
    if (this.club) {
      this.teamBus.applyClub(this.club);
      void this.teamBus.setSquad(this.squadFit, this.club);
    }
    this.drawAllSigns();
    this.applyLivePieces();
  }

  private applyLivePieces() {
    const beat = this.beat ?? 'monday_morning';
    const isMatchday = beat === 'matchday';

    // Statue seasonal props
    const scarf = this.byName.get('live_statue_scarf');
    if (scarf) scarf.visible = this.derbyNext;
    const wreaths = this.byName.get('live_statue_wreaths');
    if (wreaths) wreaths.visible = this.trophyWon;

    // Front Plaza Matchday vs Midweek state
    const shutters = this.byName.get('live_turnstile_shutters');
    if (shutters) shutters.visible = !isMatchday;
    const hatch = this.byName.get('live_kiosk_hatch');
    if (hatch) hatch.rotation.x = isMatchday ? -1.25 : 0;
    for (const [name, obj] of this.byName) {
      if (name.startsWith('live_banner_matchday_')) obj.visible = isMatchday;
    }

    // Back Compound: Manager's car (present midweek, empty on Matchday or Sacked!)
    const mgrCar = this.byName.get('live_manager_car');
    if (mgrCar) mgrCar.visible = !isMatchday && !this.sacked;

    // Staff car occupancy varies realistically by weekly beat
    const staffShow =
      beat === 'wednesday_afternoon'
        ? 5
        : beat === 'monday_morning'
          ? 3
          : beat === 'matchday'
            ? 2
            : 1;
    for (const idx of [0, 1, 3, 4, 6]) {
      const car = this.byName.get(`live_staff_car_${idx}`);
      if (car) car.visible = [0, 1, 3, 4, 6].indexOf(idx) < staffShow;
    }

    // Matchday Autograph Pen, Crowd & Team Bus
    const pen = this.byName.get('live_autograph_pen');
    if (pen) pen.visible = isMatchday;
    this.matchdayCrowd.visible = isMatchday;
    this.teamBus.setMatchdayVisible(isMatchday);
  }
}

/** A plain three-legged stool, the seat top at `h` (the matchday photographer's). */
function photoStool(h: number): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: '#1d1e21', roughness: 0.6, metalness: 0.3 });
  const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.04, 14), mat);
  seat.position.y = h - 0.02;
  g.add(seat);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, h - 0.04, 6), mat);
    l.position.set(Math.cos(a) * 0.12, (h - 0.04) / 2, Math.sin(a) * 0.12);
    g.add(l);
  }
  return g;
}
