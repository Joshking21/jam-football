// Matchday executive team bus (docs/design/exterior/CONCEPT-FRONT-BACK.md §4.4):
// Loads models/grounds/team_bus.glb, paints club livery & amber LED destination matrix, spins all 6 wheels
// to real travel distance, slides the kerbside plug door, runs headlights through LightPool, and animates
// the Matchday arrival drive-in + squad disembark into the Back Players' Entrance.
import * as THREE from 'three';
import { loadModelAsset, cloneModelScene } from '../render3d/modelLoader';
import { generateCrestSvg, CLUB_EMBLEMS } from '../assets/procedural/crest';
import { LightPool } from './lightPool';
import { createContactShadow } from './rigUtil';
import type { Club, Player } from '../core/types';
import { resolveMatchKits } from '../core/match/kits';
import { dressPlayer, loadSquadBodies, tracksuitColours, type DressedPlayer } from './squadBodies';
import { setTracksuit } from '../render3d/mocapRig';
import type { BodyName } from '../render3d/playerBodies';

const WHEEL_RADIUS = 0.52;
const WHEEL_RE = /^live_wheel_/;

/** Parked pose in the Back Compound Team Coach Bay (nose pointing west toward Players' Entrance). */
export const BUS_PARK_POS = new THREE.Vector3(34.0, 0, -5.5);
export const BUS_PARK_YAW = -Math.PI / 2;

/** Arrival spline from public front road through the raised Gatehouse boom barrier into the Team Coach Bay. */
const ARRIVAL_POINTS = [
  new THREE.Vector3(-4.0, 0, -31.2),
  new THREE.Vector3(14.5, 0, -27.5),
  new THREE.Vector3(30.0, 0, -26.5),
  new THREE.Vector3(44.5, 0, -18.5),
  new THREE.Vector3(44.5, 0, -6.4),
  new THREE.Vector3(34.0, 0, -5.5),
];

interface DisembarkPlayer {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  man: DressedPlayer;
  /** Sideways offset off the walk line, so the men don't walk inside each other. */
  side: number;
  delay: number;
  t: number;
  done: boolean;
}

export class TeamBusController {
  public readonly group = new THREE.Group();
  private busRoot: THREE.Object3D | null = null;
  private wheels: THREE.Object3D[] = [];
  private door: THREE.Object3D | null = null;
  private doorHome = new THREE.Vector3();
  private amberMats: THREE.MeshStandardMaterial[] = [];
  private primaryMats: THREE.MeshStandardMaterial[] = [];
  private secondaryMats: THREE.MeshStandardMaterial[] = [];
  private headlights: THREE.SpotLight[] = [];
  private curve = new THREE.CatmullRomCurve3(ARRIVAL_POINTS, false, 'centripetal', 0.45);
  private curveLen = 1;

  // Animation state
  private phase: 'hidden' | 'driving' | 'settling' | 'parked' = 'hidden';
  private driveT = 0;
  private driveDur = 4.6;
  private settleT = 0;
  private doorOpen = 0;
  private hazardT = 0;
  private lastPos = new THREE.Vector3();
  private club: Club | null = null;
  private squad: DisembarkPlayer[] = [];
  /** The real squad off the bus: the first six of the club's fit squad, dressed as themselves (squadBodies.ts). */
  private men: DressedPlayer[] = [];
  private menKey = '';

  constructor() {
    this.group.name = 'live_team_bus';
    this.group.visible = false;
    this.curveLen = this.curve.getLength();
  }

  public async load() {
    const gltf = await loadModelAsset('models/grounds/team_bus.glb');
    if (!gltf) return;
    const root = cloneModelScene(gltf);
    root.name = 'live_team_bus_mesh';
    this.busRoot = root;
    const busBox = new THREE.Box3().setFromObject(root);
    if (!busBox.isEmpty()) {
      const busSize = busBox.getSize(new THREE.Vector3());
      const busCentre = busBox.getCenter(new THREE.Vector3());
      const sh = createContactShadow(
        Math.max(1.5, busSize.x * 0.54),
        Math.max(4.5, busSize.z * 0.54),
        0.58,
        0.025,
      );
      sh.position.x = busCentre.x;
      sh.position.z = busCentre.z;
      root.add(sh);
    }
    this.group.add(root);

    root.traverse((o) => {
      if (WHEEL_RE.test(o.name)) this.wheels.push(o);
      if (o.name === 'door_bus_front') {
        this.door = o;
        this.doorHome.copy(o.position);
      }
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        const m = mat as THREE.MeshStandardMaterial;
        if (!m) continue;
        if (m.name === 'ClubPrimary' && !this.primaryMats.includes(m)) this.primaryMats.push(m);
        if (m.name === 'ClubSecondary' && !this.secondaryMats.includes(m))
          this.secondaryMats.push(m);
        if (m.name === 'BusAmber' && !this.amberMats.includes(m)) this.amberMats.push(m);
      }
    });

    // Headlight SpotLights parented to the bus nose (adopted into LightPool — zero extra shader compiles).
    for (const sx of [-0.96, 0.96]) {
      const s = new THREE.SpotLight('#fff0d4', 0, 32, Math.PI / 5, 0.55, 2);
      s.userData.noPresence = true;
      s.position.set(sx, 1.0, 6.8);
      s.target.position.set(sx * 1.4, 0.15, 19.0);
      root.add(s, s.target);
      this.headlights.push(s);
    }
    LightPool.adopt(this.group);

    this.placeAt(BUS_PARK_POS, BUS_PARK_YAW);
    if (this.club) this.applyClub(this.club);
  }

  /** Repaint body, stripes, flank crest/name canvas, and front amber LED destination matrix. */
  public applyClub(club: Club) {
    this.club = club;
    if (!this.busRoot) return;
    const pCol = new THREE.Color(club.colors.primary);
    const sCol = new THREE.Color(club.colors.secondary);
    this.primaryMats.forEach((m) => m.color.copy(pCol));
    this.secondaryMats.forEach((m) => m.color.copy(sCol));
    this.drawFlankLivery(club);
    this.drawDestinationLed(club);
  }

  private drawFlankLivery(club: Club) {
    if (typeof document === 'undefined' || !this.busRoot) return;
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 160;
    const g = c.getContext('2d')!;
    g.fillStyle = club.colors.primary;
    g.fillRect(0, 0, c.width, c.height);
    // Subtle secondary swoosh band along bottom edge
    g.fillStyle = club.colors.secondary;
    g.fillRect(0, c.height - 14, c.width, 10);
    g.fillStyle = '#f4f6fa';
    g.font = "800 76px 'Barlow Condensed', sans-serif";
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(club.name.toUpperCase(), 196, 78);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = false; // glTF UVs on Blender plane() meshes
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35, metalness: 0.15 });
    for (const name of ['screen_bus_livery_l', 'screen_bus_livery_r']) {
      const m = this.busRoot.getObjectByName(name) as THREE.Mesh | undefined;
      if (m?.isMesh) m.material = mat;
    }

    const svg = generateCrestSvg(
      club.shortName.slice(0, 3).toUpperCase(),
      club.colors.primary,
      club.colors.secondary,
      CLUB_EMBLEMS[club.id] || 'anchor',
    );
    const img = new Image();
    img.onload = () => {
      g.drawImage(img, 42, 16, 120, 128);
      tex.needsUpdate = true;
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  /** An away day: the LED reads where the bus is going. Null puts back the club's own line. */
  public setDestination(text: string | null) {
    if (this.ledClub) this.drawDestinationLed(this.ledClub, text);
  }

  private ledClub: Club | null = null;

  private drawDestinationLed(club: Club, text: string | null = null) {
    this.ledClub = club;
    if (typeof document === 'undefined' || !this.busRoot) return;
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 72;
    const g = c.getContext('2d')!;
    g.fillStyle = '#07090c';
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#ffb326';
    g.font = "700 38px 'Barlow Condensed', monospace";
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text ?? `${club.shortName.toUpperCase()}  ·  FIRST TEAM`, c.width / 2, c.height / 2 + 2);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = false; // glTF UVs on Blender plane() meshes
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color('#ffaa1d'),
      emissiveIntensity: 1.6,
      roughness: 0.25,
    });
    const m = this.busRoot.getObjectByName('screen_bus_dest') as THREE.Mesh | undefined;
    if (m?.isMesh) m.material = mat;
  }

  public setMatchdayVisible(visible: boolean) {
    this.group.visible = visible;
    if (!visible) {
      this.phase = 'hidden';
      this.clearSquad();
      this.headlights.forEach((l) => (l.intensity = 0));
    } else if (this.phase === 'hidden') {
      this.snapParked();
    }
  }

  /** Jump straight to parked in the Team Coach Bay (default matchday or Reduce Motion). */
  public snapParked() {
    this.group.visible = true;
    this.phase = 'parked';
    this.doorOpen = 1;
    this.placeAt(BUS_PARK_POS, BUS_PARK_YAW);
    if (this.busRoot) this.busRoot.rotation.x = 0;
    this.applyDoor();
    this.headlights.forEach((l) => (l.intensity = 18));
  }

  /** Start the Matchday drive-in from the public road through the Security Gatehouse into the Team Coach Bay. */
  public startArrival() {
    this.group.visible = true;
    this.phase = 'driving';
    this.driveT = 0;
    this.settleT = 0;
    this.doorOpen = 0;
    this.applyDoor();
    this.clearSquad();
    const p0 = this.curve.getPointAt(0);
    const tan0 = this.curve.getTangentAt(0);
    this.placeAt(p0, Math.atan2(tan0.x, tan0.z));
    this.lastPos.copy(p0);
    this.headlights.forEach((l) => (l.intensity = 42));
  }

  /** True while the bus is approaching/crossing the Gatehouse boom barrier (x < 28). */
  public wantsBoomOpen(): boolean {
    if (this.phase !== 'driving' || !this.busRoot) return false;
    return this.busRoot.position.x < 30;
  }

  public isDriving(): boolean {
    return this.phase === 'driving' || this.phase === 'settling';
  }

  public getPosition(out: THREE.Vector3): THREE.Vector3 {
    return this.busRoot ? out.copy(this.busRoot.position) : out.copy(BUS_PARK_POS);
  }

  private placeAt(pos: THREE.Vector3, yaw: number) {
    if (!this.busRoot) return;
    this.busRoot.position.copy(pos);
    this.busRoot.rotation.y = yaw;
  }

  private applyDoor() {
    if (!this.door) return;
    // Kerbside plug door pops out slightly (+X) and slides forward (+Z)
    const out = Math.min(1, this.doorOpen * 2.5) * 0.14;
    const slide = Math.max(0, (this.doorOpen - 0.25) / 0.75) * 0.96;
    this.door.position.set(this.doorHome.x + out, this.doorHome.y, this.doorHome.z + slide);
  }

  /** Who gets off the bus: built ahead of the arrival (the bodies load once, then dressing is quick). */
  public async setSquad(players: Player[], club: Club) {
    const pick = players.slice(0, 6);
    const key = `${club.id}|${pick.map((p) => p.id).join(',')}`;
    if (key === this.menKey) return;
    this.menKey = key;
    const library = await loadSquadBodies();
    if (!library || key !== this.menKey) return;
    const kits = resolveMatchKits(club, club);
    const used = new Set<BodyName>();
    const suit = tracksuitColours(club);
    this.men = pick.map((p) => {
      const isGK = p.positions[0]?.pos === 'GK';
      const man = dressPlayer(library, p, isGK ? kits.homeGk : kits.homeOutfield, isGK, used);
      // Off the bus in the club tracksuit, like a squad arriving on matchday; they change into kit inside.
      setTracksuit(man.dressed, 'full', suit);
      man.group.visible = false;
      return man;
    });
  }

  /** Away day: the squad files out of the Players' Entrance and onto the parked bus, one by one (looping no more). */
  public startBoarding() {
    this.snapParked();
    this.boarding = true;
    this.spawnDisembarkSquad();
    this.squad.forEach((p, i) => (p.delay = 0.6 + i * 1.6));
  }

  /** Back to arriving (home days) and the squad off the stage. */
  public stopBoarding() {
    this.boarding = false;
    this.clearSquad();
  }

  /** True once every man is on board (away day). */
  public allAboard(): boolean {
    return this.boarding && this.squad.every((p) => p.done);
  }

  private boarding = false;

  private spawnDisembarkSquad() {
    this.clearSquad();
    this.men.forEach((man, i) => {
      man.group.visible = false;
      man.play('Walk', 0);
      this.group.add(man.group);
      this.squad.push({
        root: man.group,
        mixer: man.mixer,
        man,
        side: ((i % 3) - 1) * 0.32,
        delay: 0.4 + i * 0.85,
        t: 0,
        done: false,
      });
    });
  }

  private clearSquad() {
    for (const p of this.squad) {
      p.mixer.stopAllAction();
      p.root.visible = false;
      this.group.remove(p.root);
    }
    this.squad = [];
  }

  public update(dt: number, night: boolean) {
    if (!this.group.visible || !this.busRoot) return;
    this.hazardT += dt;

    if (this.phase === 'driving') {
      this.driveT = Math.min(1, this.driveT + dt / this.driveDur);
      // Smooth ease-in-out curve speed (cruises through gate, brakes cleanly into bay)
      const u =
        this.driveT < 0.5
          ? 2 * this.driveT * this.driveT
          : 1 - Math.pow(-2 * this.driveT + 2, 2) / 2;
      const pos = this.curve.getPointAt(u);
      const tan = this.curve.getTangentAt(u);
      const yaw = Math.atan2(tan.x, tan.z);
      const dist = pos.distanceTo(this.lastPos);
      this.lastPos.copy(pos);
      this.placeAt(pos, yaw);
      // Roll all 6 wheels by real arc length
      const dTheta = dist / WHEEL_RADIUS;
      for (const w of this.wheels) w.rotation.x += dTheta;
      if (this.driveT >= 1) {
        this.phase = 'settling';
        this.settleT = 0;
        this.placeAt(BUS_PARK_POS, BUS_PARK_YAW);
      }
    } else if (this.phase === 'settling') {
      this.settleT = Math.min(1, this.settleT + dt / 0.85);
      // Air-brake suspension dip & recovery
      const dip = Math.sin(this.settleT * Math.PI) * Math.exp(-this.settleT * 2.2) * 0.016;
      this.busRoot.rotation.x = dip;
      this.doorOpen = Math.min(1, this.settleT * 1.4);
      this.applyDoor();
      if (this.settleT >= 1) {
        this.busRoot.rotation.x = 0;
        this.phase = 'parked';
        this.doorOpen = 1;
        this.applyDoor();
        this.spawnDisembarkSquad();
      }
    } else if (this.phase === 'parked') {
      this.doorOpen = Math.min(1, this.doorOpen + dt * 1.5);
      this.applyDoor();
      // Update squad players walking from kerbside bus door (28.5, -3.5) into Players' Entrance (18.8, -0.75)
      // Away day: the other way, from the entrance onto the bus.
      const door = new THREE.Vector3(28.5, 0, -3.5);
      const entrance = new THREE.Vector3(18.7, 0, -0.75);
      const start = this.boarding ? entrance : door;
      const end = this.boarding ? door : entrance;
      const walkYaw = Math.atan2(end.x - start.x, end.z - start.z);
      const sideDir = new THREE.Vector3(Math.cos(walkYaw), 0, -Math.sin(walkYaw));
      for (const p of this.squad) {
        if (p.done) continue;
        p.t += dt;
        if (p.t < p.delay) continue;
        p.root.visible = true;
        // ~1.4 m/s, a matchday walk in; they close up to single file at the door.
        const u = Math.min(1, (p.t - p.delay) / 7.4);
        p.root.position.lerpVectors(start, end, u).addScaledVector(sideDir, p.side * (1 - u * u));
        p.root.rotation.y = walkYaw;
        p.mixer.update(dt);
        if (u >= 1) {
          p.done = true;
          p.root.visible = false;
        }
      }
    }

    // Blinking amber hazard markers while parked/settling; warm headlights at night
    const blink =
      this.phase === 'parked' || this.phase === 'settling'
        ? Math.sin(this.hazardT * 7.5) > 0
          ? 5.5
          : 0.4
        : 2.2;
    this.amberMats.forEach((m) => (m.emissiveIntensity = blink));
    const beam = night ? (this.phase === 'driving' ? 46 : 18) : 0;
    this.headlights.forEach((l) => (l.intensity = beam));
  }
}
