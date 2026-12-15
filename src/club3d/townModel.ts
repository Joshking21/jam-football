// Port Calloway Miniature Coastal Town (docs/design/town/CONCEPT-HOUSE-TOWN-DRIVING.md):
// Loads models/town/town.glb (lazy-loaded only when driving/exploring town), paints all 8 dynamic
// High Street & Stadium signs, runs the player's drivable KRI 4210 (CarController), 3 ambient AI cars
// cruising the loop road, reactive Supporters outside The Anchor & Whistle Pub, Scout at The Quay Coffee House,
// and the Gate Steward + lifting boom barrier at the East Stadium Gateway.
import * as THREE from 'three';
import { GlbRoomModel, BEAT_LIGHT, clubColors } from './roomModel';
import { loadModelAsset, cloneModelScene } from '../render3d/modelLoader';
import { generateCrestSvg, CLUB_EMBLEMS } from '../assets/procedural/crest';
import { CarController } from './carController';
import type { Club, GameState } from '../core/types';
import type { TimeOfDayBeat } from './types';

const TOWN_SKY: Record<TimeOfDayBeat, { colour: string; near: number; far: number }> = {
  monday_morning: { colour: '#b9c6d6', near: 70, far: 360 },
  wednesday_afternoon: { colour: '#e7c9a3', near: 85, far: 400 },
  friday_evening: { colour: '#1b2438', near: 55, far: 310 },
  matchday: { colour: '#0d1424', near: 55, far: 300 },
};

/** Closed outer-lane loop spline for the 3 slow ambient AI town cars (clockwise around Port Calloway). */
const AI_LOOP_PTS = [
  new THREE.Vector3(-68, 0, 30.0),
  new THREE.Vector3(0, 0, 30.0),
  new THREE.Vector3(68, 0, 30.0),
  new THREE.Vector3(70.0, 0, 24.0),
  new THREE.Vector3(70.0, 0, -24.0),
  new THREE.Vector3(68, 0, -30.0),
  new THREE.Vector3(0, 0, -30.0),
  new THREE.Vector3(-68, 0, -30.0),
  new THREE.Vector3(-70.0, 0, -24.0),
  new THREE.Vector3(-70.0, 0, 24.0),
];

function makeSignMat(
  w: number,
  h: number,
  draw: (g: CanvasRenderingContext2D, w: number, h: number) => void,
  emissive = 0.22,
): THREE.MeshStandardMaterial {
  if (typeof document === 'undefined') return new THREE.MeshStandardMaterial({ color: '#101828', roughness: 0.4 });
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  draw(g, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false; // glTF plane UVs
  return new THREE.MeshStandardMaterial({
    map: tex,
    emissiveMap: tex,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: emissive,
    roughness: 0.35,
    metalness: 0.1,
  });
}

interface AiCar {
  root: THREE.Object3D;
  wheels: THREE.Object3D[];
  u: number;
  speed: number;
  maxSpeed: number;
}

export class TownModel extends GlbRoomModel {
  public readonly car = new CarController();
  private sun: THREE.DirectionalLight | null = null;
  private windows: THREE.MeshStandardMaterial[] = [];
  private beaconMat: THREE.MeshStandardMaterial | null = null;
  private beaconT = 0;
  private boomAngle = 0;
  private gs: GameState | null = null;
  private club: Club | null = null;
  private focusPos = new THREE.Vector3(-52, 0, 36.8);

  // Ambient AI cars + Town NPCs
  private aiCurve = new THREE.CatmullRomCurve3(AI_LOOP_PTS, true, 'catmullrom', 0.25);
  private aiCurveLen = 1;
  private aiCars: AiCar[] = [];
  private npcs: { root: THREE.Object3D; home: THREE.Vector3 }[] = [];

  constructor(group: THREE.Group) {
    super(group, {
      url: 'models/town/town.glb',
      position: [0, 0, 0],
      rotationY: 0,
      lights: [
        {
          match: /^light_town_lamp_\d+$/,
          kind: 'point',
          color: '#ffc98a',
          distance: 26,
          intensity: { day: 0, night: 155 },
          glow: { day: 0.3, night: 9 },
        },
        {
          match: /^light_town_(home|pub_\d+|cafe|gate)$/,
          kind: 'point',
          color: '#ffd296',
          distance: 16,
          intensity: { day: 4, night: 95 },
          glow: { day: 0.8, night: 9 },
        },
      ],
      ambient: {
        day: { color: '#cfdcef', intensity: 1.15 },
        night: { color: '#3b4a6c', intensity: 0.48 },
      },
    });
    this.aiCurveLen = this.aiCurve.getLength();
  }

  public setFocusPosition(p: THREE.Vector3) {
    this.focusPos.copy(p);
  }

  protected override onLoaded() {
    // Distant coastal fields & sea apron so the horizon never clips to void
    const sea = new THREE.Mesh(
      new THREE.PlaneGeometry(1400, 700).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#14293d', roughness: 0.25, metalness: 0.25 }),
    );
    sea.position.set(0, -0.82, -390);
    this.group.add(sea);

    const hills = new THREE.Mesh(
      new THREE.PlaneGeometry(1400, 700).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#3a552a', roughness: 1 }),
    );
    hills.position.set(0, -0.25, 340);
    this.group.add(hills);

    this.sun = new THREE.DirectionalLight('#ffe4c2', 2.4);
    this.sun.userData.noPresence = true;
    this.sun.position.set(-70, 85, -90);
    this.sun.target.position.set(0, 0, 0);
    this.group.add(this.sun, this.sun.target);
    this.group.add(this.car.group);

    this.model?.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m?.name === 'WindowsLit' && !this.windows.includes(m)) this.windows.push(m);
      if (m?.name === 'BeaconRed') this.beaconMat = m;
      // Smooth metallic clearcoat on parked CC-BY Sketchfab cars
      if (m && /bodymat|carpaint/i.test(m.name) && !m.userData.smoothPaint) {
        m.userData.smoothPaint = true;
        m.normalMap = null;
        m.roughness = 0.24;
        m.metalness = 0.45;
        m.needsUpdate = true;
      }
    });

    this.drawAllSigns();
    this.applyLiveBanners();
  }

  protected override async loadExtras() {
    const [_, carGltf, npcGltf] = await Promise.all([
      this.car.load(),
      loadModelAsset('models/town/manager_car.glb'),
      loadModelAsset('models/coach.glb'),
    ]);

    // 1. Spawn 3 slow ambient AI cars cruising clockwise around the coastal town loop
    if (carGltf) {
      const palette = ['#6e1d26', '#2b4764', '#8e969e'];
      palette.forEach((hex, idx) => {
        const root = cloneModelScene(carGltf);
        root.name = `live_ai_car_${idx}`;
        const wheels: THREE.Object3D[] = [];
        root.traverse((o) => {
          if (/^wheel_/.test(o.name)) wheels.push(o);
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = true;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          const cloned = mats.map((mt) => {
            const c = (mt as THREE.MeshStandardMaterial).clone();
            if (/bodymat/i.test(c.name)) {
              c.color.set(hex);
              c.normalMap = null;
              c.roughness = 0.25;
              c.metalness = 0.45;
            }
            return c;
          });
          mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0]!;
        });
        this.group.add(root);
        this.aiCars.push({
          root,
          wheels,
          u: (0.12 + idx * 0.33) % 1,
          speed: 7.0,
          maxSpeed: 6.4 + idx * 0.7,
        });
      });
    }

    // 2. Spawn interactive Town NPCs (Supporters at Pub, Scout at Harbour Cafe, Gate Steward at Stadium Gate)
    if (npcGltf) {
      const cc = clubColors();
      const crowd: [number, number, number, string, string | null][] = [
        [-20.6, 38.8, Math.PI, '#48566a', cc.primary], // Supporter #1 outside The Anchor & Whistle
        [-19.2, 39.2, Math.PI * 0.85, '#5c4b42', cc.secondary], // Supporter #2 outside Pub
        [35.2, 38.6, Math.PI, '#2c353d', null], // Scout / Agent at The Quay Coffee House
        [78.2, -3.2, -Math.PI / 2, '#34414e', '#d4e21a'], // Stadium Gate Steward (high-vis vest)
      ];
      for (const [x, z, yaw, coat, accent] of crowd) {
        const root = cloneModelScene(npcGltf);
        root.position.set(x, 0.1, z);
        root.rotation.y = yaw;
        root.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          m.castShadow = true;
          const mat = (m.material as THREE.MeshStandardMaterial)?.clone?.();
          if (mat) {
            mat.color.set(coat);
            m.material = mat;
          }
        });
        if (accent) {
          const isVest = accent === '#d4e21a';
          const badge = new THREE.Mesh(
            new THREE.BoxGeometry(isVest ? 0.44 : 0.32, isVest ? 0.52 : 0.11, 0.28),
            new THREE.MeshStandardMaterial({ color: accent, roughness: 0.8 }),
          );
          badge.position.set(0, isVest ? 1.24 : 1.44, 0.01);
          root.add(badge);
        }
        this.group.add(root);
        this.npcs.push({ root, home: new THREE.Vector3(x, 0.1, z) });
      }
    }
  }

  public override applyState(gs: GameState) {
    this.gs = gs;
    this.club = gs.clubs[gs.userClubId] ?? null;
    this.drawAllSigns();
    this.applyLiveBanners();
  }

  /** Return a reactive supporter quote at The Anchor & Whistle based on real save form & fan mood. */
  public getPubBanter(): string {
    const mood = this.club?.fanMood ?? 60;
    const clubName = this.club?.shortName ?? 'the lads';
    const pos = (this.gs?.table.findIndex((r) => r.clubId === this.gs?.userClubId) ?? -1) + 1;
    if (mood >= 72 || (pos > 0 && pos <= 4)) {
      return `Supporter at The Anchor & Whistle: "First pint's on us, gaffer! ${clubName} are flying right now!"`;
    }
    if (mood <= 42 || pos >= 15) {
      return `Supporter at The Anchor & Whistle: "Tough spell, boss — get a result this weekend and this place will rock again."`;
    }
    return `Supporter at The Anchor & Whistle: "Afternoon gaffer! Big game coming up at The Lanternworks — we're right behind you."`;
  }

  /** Return a reactive scouting tip at The Quay Coffee House. */
  public getCafeTip(): string {
    const winOpen = this.gs?.window && this.gs.window.status !== 'Closed';
    if (winOpen) {
      return `Harbour Scout at The Quay Coffee House: "Transfer window's live, boss — grab a coffee and check our latest shortlist reports."`;
    }
    return `Harbour Scout at The Quay Coffee House: "Quiet over a flat white, gaffer — I've been watching free agents along the coast for the next window."`;
  }

  private drawAllSigns() {
    if (!this.model) return;
    const cc = clubColors();
    const primary = this.club?.colors.primary ?? cc.primary;
    const secondary = this.club?.colors.secondary ?? cc.secondary;
    const clubName = (this.club?.name ?? 'PORT CALLOWAY FC').toUpperCase();
    const stadiumName = (this.club?.stadium?.name ?? 'THE LANTERNWORKS').toUpperCase();
    const next = this.gs?.fixtures
      .filter((f) => !f.result && (f.homeId === this.gs?.userClubId || f.awayId === this.gs?.userClubId))
      .sort((a, b) => a.matchday - b.matchday)[0];
    const oppName = next
      ? (this.gs?.clubs[next.homeId === this.gs?.userClubId ? next.awayId : next.homeId]?.name ?? 'ASHCOMBE UTD').toUpperCase()
      : 'ASHCOMBE UNITED';

    const setSign = (name: string, mat: THREE.MeshStandardMaterial) => {
      const m = this.byName.get(name) as THREE.Mesh | undefined;
      if (m?.isMesh) m.material = mat;
    };

    setSign(
      'screen_home_plate',
      makeSignMat(384, 128, (g, w, h) => {
        g.fillStyle = '#141c28';
        g.fillRect(0, 0, w, h);
        g.strokeStyle = secondary;
        g.lineWidth = 6;
        g.strokeRect(8, 8, w - 16, h - 16);
        g.fillStyle = '#f8fafc';
        g.textAlign = 'center';
        g.font = "800 34px 'Barlow Condensed', sans-serif";
        g.fillText('14 HARBOUR VIEW', w / 2, 56);
        g.fillStyle = '#cbd5e1';
        g.font = "600 22px 'Barlow Condensed', sans-serif";
        g.fillText("MANAGER'S RESIDENCE", w / 2, 94);
      }),
    );

    setSign(
      'screen_pub_sign',
      makeSignMat(1024, 120, (g, w, h) => {
        g.fillStyle = '#132117';
        g.fillRect(0, 0, w, h);
        g.strokeStyle = '#d4af37';
        g.lineWidth = 6;
        g.strokeRect(8, 8, w - 16, h - 16);
        g.fillStyle = '#f5e6c4';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = "800 54px 'Georgia', serif";
        g.fillText('THE ANCHOR & WHISTLE  ·  EST. 1891', w / 2, h / 2 + 2);
      }, 0.26),
    );

    setSign(
      'screen_pub_board',
      makeSignMat(384, 512, (g, w, h) => {
        g.fillStyle = '#181a1c';
        g.fillRect(0, 0, w, h);
        g.strokeStyle = '#d4af37';
        g.lineWidth = 8;
        g.strokeRect(12, 12, w - 24, h - 24);
        g.fillStyle = '#f8f5ec';
        g.textAlign = 'center';
        g.font = "800 34px 'Barlow Condensed', sans-serif";
        g.fillText('MATCHDAY SPECIAL', w / 2, 74);
        g.fillStyle = '#facc15';
        g.font = "700 26px 'Barlow Condensed', sans-serif";
        g.fillText(`NEXT: VS ${oppName.slice(0, 16)}`, w / 2, 148);
        g.fillStyle = '#e2e8f0';
        g.font = "600 24px 'Georgia', serif";
        g.fillText('CASK ALES & PIE', w / 2, 236);
        g.fillText('HOME FANS WELCOME', w / 2, 286);
        g.fillStyle = '#94a3b8';
        g.font = "700 22px 'Barlow Condensed', sans-serif";
        g.fillText(`FAN MOOD: ${this.club?.fanMood ?? 60}/100`, w / 2, 396);
      }, 0.14),
    );

    setSign(
      'screen_town_shop_sign',
      makeSignMat(1024, 120, (g, w, h) => {
        g.fillStyle = primary;
        g.fillRect(0, 0, w, h);
        g.fillStyle = secondary;
        g.fillRect(0, h - 10, w, 10);
        g.fillStyle = '#f8fafc';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = "800 54px 'Barlow Condensed', sans-serif";
        g.fillText(`${clubName}  ·  HIGH STREET SHOP`, w / 2, h / 2 - 2);
      }, 0.30),
    );

    const posterMat = makeSignMat(512, 720, (g, w, h) => {
      g.fillStyle = '#efe9dc';
      g.fillRect(0, 0, w, h);
      g.fillStyle = primary;
      g.fillRect(0, 0, w, 140);
      g.fillStyle = secondary;
      g.fillRect(0, 140, w, 12);
      g.fillStyle = '#f8fafc';
      g.textAlign = 'center';
      g.font = "800 40px 'Barlow Condensed', sans-serif";
      g.fillText('NEW SEASON KITS OUT NOW', w / 2, 76);
      g.fillStyle = '#14171d';
      g.font = "800 46px 'Barlow Condensed', sans-serif";
      g.fillText(clubName, w / 2, 360);
      g.fillStyle = secondary;
      g.font = "700 32px 'Barlow Condensed', sans-serif";
      g.fillText('NEXT FIXTURE', w / 2, 430);
      g.fillStyle = '#14171d';
      g.font = "800 42px 'Barlow Condensed', sans-serif";
      g.fillText(`V ${oppName}`, w / 2, 495);
    }, 0.30);
    setSign('screen_town_poster', posterMat);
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

    setSign(
      'screen_cafe_sign',
      makeSignMat(1024, 120, (g, w, h) => {
        g.fillStyle = '#5c1a1b';
        g.fillRect(0, 0, w, h);
        g.strokeStyle = '#efe7d6';
        g.lineWidth = 6;
        g.strokeRect(8, 8, w - 16, h - 16);
        g.fillStyle = '#f8f2e4';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = "700 52px 'Georgia', serif";
        g.fillText('THE QUAY COFFEE HOUSE', w / 2, h / 2 + 2);
      }, 0.25),
    );

    setSign(
      'screen_cafe_board',
      makeSignMat(384, 512, (g, w, h) => {
        g.fillStyle = '#1e1b18';
        g.fillRect(0, 0, w, h);
        g.strokeStyle = '#d6c3a5';
        g.lineWidth = 8;
        g.strokeRect(12, 12, w - 24, h - 24);
        g.fillStyle = '#f5ead6';
        g.textAlign = 'center';
        g.font = "800 36px 'Georgia', serif";
        g.fillText('HARBOUR ROAST', w / 2, 78);
        g.font = "600 24px 'Inter', sans-serif";
        g.fillText('ESPRESSO · £2.80', w / 2, 165);
        g.fillText('FLAT WHITE · £3.40', w / 2, 220);
        g.fillText('PASTRIES · £2.90', w / 2, 275);
        g.fillStyle = '#facc15';
        g.font = "700 22px 'Barlow Condensed', sans-serif";
        g.fillText('SCOUTS & AGENTS CORNER', w / 2, 390);
      }, 0.14),
    );

    setSign(
      'screen_stadium_gate_sign',
      makeSignMat(1024, 140, (g, w, h) => {
        g.fillStyle = primary;
        g.fillRect(0, 0, w, h);
        g.fillStyle = secondary;
        g.fillRect(0, h - 10, w, 10);
        g.fillStyle = '#f8fafc';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = "800 54px 'Barlow Condensed', sans-serif";
        g.fillText(`${stadiumName}  ·  PLAYERS & STAFF GATE →`, w / 2, h / 2 - 2);
      }, 0.36),
    );
  }

  private applyLiveBanners() {
    const isMatchday = this.beat === 'matchday';
    for (const [name, obj] of this.byName) {
      if (name.startsWith('live_town_banner_')) obj.visible = isMatchday;
    }
  }

  protected override applyBeat(beat: TimeOfDayBeat, force = false) {
    super.applyBeat(beat, force);
    const night = BEAT_LIGHT[beat] === 'night';
    if (this.sun) {
      this.sun.intensity = night ? 0.25 : beat === 'wednesday_afternoon' ? 2.7 : 2.1;
      this.sun.color.set(night ? '#8fa6d8' : beat === 'wednesday_afternoon' ? '#ffd7a8' : '#f2f4ff');
    }
    this.windows.forEach((m) => (m.emissiveIntensity = night ? 1.25 : 0.10));
    const scene = this.group.parent as THREE.Scene | null;
    if (scene?.isScene) {
      const sky = TOWN_SKY[beat];
      scene.background = new THREE.Color(sky.colour);
      scene.fog = new THREE.Fog(sky.colour, sky.near, sky.far);
    }
    this.applyLiveBanners();
  }

  public override update(dt: number, beat: TimeOfDayBeat) {
    super.update(dt, beat);
    const night = BEAT_LIGHT[beat] === 'night';

    // Blink red harbour crane aviation beacons
    this.beaconT += dt;
    if (this.beaconMat) {
      this.beaconMat.emissiveIntensity = night ? (Math.sin(this.beaconT * 3.8) > 0.2 ? 8.5 : 0.4) : 0.2;
    }

    // Lift East Stadium Gatehouse boom barrier automatically when player or car approaches!
    const gateDist = Math.hypot(this.focusPos.x - 79.2, this.focusPos.z - 0);
    const wantBoom = gateDist < 12.0 ? -1.42 : 0;
    this.boomAngle += (wantBoom - this.boomAngle) * (1 - Math.exp(-5 * dt));
    const boom = this.byName.get('live_town_boom');
    if (boom) boom.rotation.x = this.boomAngle;

    // Gentle NPC head/body turn toward the manager when nearby
    for (const npc of this.npcs) {
      const d = Math.hypot(this.focusPos.x - npc.home.x, this.focusPos.z - npc.home.z);
      if (d < 9.0) {
        const wantYaw = Math.atan2(this.focusPos.x - npc.home.x, this.focusPos.z - npc.home.z);
        let dy = wantYaw - npc.root.rotation.y;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        npc.root.rotation.y += dy * Math.min(1, dt * 3.2);
      }
    }

    // Update the 3 slow ambient AI town cars (pause cleanly if player car or coach is ahead!)
    const pt = new THREE.Vector3();
    const tan = new THREE.Vector3();
    for (const ai of this.aiCars) {
      this.aiCurve.getPointAt(ai.u, pt);
      this.aiCurve.getTangentAt(ai.u, tan);
      const dx = this.focusPos.x - pt.x;
      const dz = this.focusPos.z - pt.z;
      const dist = Math.hypot(dx, dz);
      const ahead = dist < 11.0 && dx * tan.x + dz * tan.z > 0.25 * dist;
      const targetSpd = ahead ? 0 : ai.maxSpeed;
      ai.speed += (targetSpd - ai.speed) * Math.min(1, dt * 4.5);
      ai.u = (ai.u + (ai.speed * dt) / this.aiCurveLen) % 1;
      this.aiCurve.getPointAt(ai.u, pt);
      this.aiCurve.getTangentAt(ai.u, tan);
      ai.root.position.set(pt.x, 0, pt.z);
      ai.root.rotation.y = Math.atan2(tan.x, tan.z);
      const spin = (ai.speed * dt) / 0.34;
      for (const w of ai.wheels) w.rotation.x += spin;
    }
  }
}
