// Implements SPEC §14.2, §14.8, §14.10 Master Three.js Match Scene Orchestrator
import * as THREE from 'three';
import { Match3DContext, QualityPreset, CameraMode, Player3DVisual } from './types';
import { createPitch, PitchMeshBundle } from './pitch';
import { createGoals, GoalsBundle } from './goals';
import { createStadium, StadiumBundle } from './stadium';
import { createCrowd, CrowdBundle } from './crowd';
import { createStandFlags, StandFlagsBundle } from './standFlags';
import { createBall, BallBundle } from './ball';
import { createPlayers, PlayersBundle, upgradePlayersToRigs } from './players';
import { MocapRig, clipsForBody, dressBody, hipsHeight, type MocapBody } from './mocapRig';
import { bodyFor, buildFor, loadKitMask, loadPlayerBodies } from './playerBodies';
import { makeFlag, refereeColour, REFEREE_SKIN_LUM } from './officialsLook';
import { officialCues, type OfficialCue } from './officialSignals';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { assetUrl } from '../assets/registry';
import { loadModelAsset } from './modelLoader';
import { createCameras, CameraBundle } from './cameras';
import { createPitchside, PitchsideBundle } from './pitchside';
import { createTouchlineCoach, type TouchlineCoach, type TouchlineCue } from './touchlineCoach';
import { createDugoutSubs, type DugoutSubs } from './dugoutSubs';
import { createDugouts, type DugoutsBundle } from './dugouts';
import { createLights, LightsBundle } from './lights';
import { Choreographer, PlayerPaceMap, PlayerSteeringState } from './choreographer';
import { createPostPipeline, PostPipeline } from './post';
import { createStadiumEnvironment, StadiumEnvironment } from './environment';
import { createFloodlightBeams, FloodlightBeams } from './beams';
import { RENDER_CONFIG } from '../config/balance';
import { MatchEvent } from '../core/types';
import { MatchPhysics } from '../physics/matchPhysics';
import { GrassTrample, TrampleStamp } from '../physics/trample';
import { loadStadiumAO } from './stadiumBake';
import { TurfSpray } from './turfSpray';
import { TrophyLift, type TrophyLiftOptions } from './trophyLift';
import { CAMERA } from '../config/render3d';

export class MatchScene {
  public renderer: THREE.WebGLRenderer;
  public scene: THREE.Scene;
  public cameras: CameraBundle;
  public pitch: PitchMeshBundle;
  public goals: GoalsBundle;
  public stadium: StadiumBundle;
  public crowd: CrowdBundle;
  public standFlags: StandFlagsBundle;
  public pitchside: PitchsideBundle;
  /** The user's coach in his technical area (and the touchline camera's anchor). */
  public touchline: TouchlineCoach;
  /** Shirt numbers by player id (the fourth official's board). */
  private squadNumbers = new Map<string, number>();
  private userSide: 'home' | 'away';
  private subs: DugoutSubs;
  private dugouts: DugoutsBundle;
  public ball: BallBundle;
  public players: PlayersBundle;
  public lights: LightsBundle;
  public choreographer: Choreographer;

  private postPipeline: PostPipeline | null = null;
  private environment: StadiumEnvironment | null = null;
  private beams: FloodlightBeams | null = null;

  private container: HTMLElement;
  private animFrameId: number | null = null;
  private clock: THREE.Clock;
  private isDisposed = false;
  private isPaused = false;
  /** The title won: the trophy lift after the last game's final whistle (trophyLift.ts), while it plays. */
  private lift: TrophyLift | null = null;
  /** The broadcast intro before kick-off (startIntro): seconds in, while it plays. */
  private intro: { t: number; dur: number } | null = null;
  private quality: QualityPreset;

  private currentPt = 0;
  private currentEvent: MatchEvent | null = null;
  private currentHalf: 1 | 2 = 1;
  private lastCrowdSeq = -1;
  private lastTriggeredGoalSeq = -1;
  private ballInNet = false;
  /** §14.12 physics; null until Rapier has loaded (or if it can't), then the director drives. */
  private physics: MatchPhysics | null = null;
  /** §14.12.6 grass trample and wear maps. */
  private trample: GrassTrample | null = null;
  private stamps: TrampleStamp[] = [];
  private stampFlip = false;
  private turfSpray: TurfSpray;
  private prevBallY = 0.11;
  private prevBallVy = 0;
  private sprayCooldown = 0;
  private lastWoodworkSeq = -1;
  private tmpQ = new THREE.Quaternion();
  private tmpV = new THREE.Vector3();
  private yawQ = new THREE.Quaternion();
  private upAxis = new THREE.Vector3(0, 1, 0);
  private pendingGoalSide: 'home' | 'away' | null = null;

  constructor(ctx: Match3DContext) {
    this.container = ctx.container;
    this.quality = ctx.quality || 'Medium';
    this.clock = new THREE.Clock();

    // 1. Scene setup
    this.scene = new THREE.Scene();
    const timeSlot = ctx.timeSlot || 'night';
    const skyCfg = RENDER_CONFIG.timeSlots[timeSlot];
    this.scene.background = new THREE.Color(skyCfg.skyTop);

    // 2. Renderer setup (SPEC §14.2, §21.2)
    const qualityCfg = RENDER_CONFIG.quality[this.quality];
    this.renderer = new THREE.WebGLRenderer({
      antialias: this.quality !== 'Low',
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.setPixelRatio(Math.min(1, qualityCfg.pixelRatio));
    this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);

    if (qualityCfg.shadows) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
    }

    this.container.appendChild(this.renderer.domElement);

    // 3. Cameras
    const aspect = this.container.clientWidth / this.container.clientHeight;
    this.cameras = createCameras(this.renderer.domElement, aspect);

    // 4. Pitch
    this.pitch = createPitch(ctx.weather, this.quality);
    this.scene.add(this.pitch.mesh);
    try {
      this.trample = new GrassTrample(this.quality, ctx.weather === 'rain');
      this.trample.attach(
        this.pitch.mesh.material as THREE.MeshStandardMaterial,
        ctx.weather === 'rain',
      );
    } catch (e) {
      console.warn('Grass trample skipped:', e);
      this.trample = null;
    }

    // 5. Goals
    this.goals = createGoals();
    this.scene.add(this.goals.group);

    // 6. Stadium (Stands, Floodlights, Sponsors)
    this.stadium = createStadium(ctx.homeClub, this.quality, ctx.awayClub, {
      // Low: a thin crowd (crowd.ts) over painted treads, as before. Medium and High: a full house of fans on real
      // seats (club-colour plastic in shade where nobody sits).
      occupancy: this.quality === 'Low' ? undefined : 0,
      crowd: true,
      nightFill: timeSlot === 'night' ? 0.24 : timeSlot === 'evening' ? 0.14 : 0,
    });
    this.scene.add(this.stadium.group);
    // Baked AO from Blender, if delivered (§14.10); the stadium renders as before without it.
    void loadStadiumAO(this.stadium.group);

    // 7. Crowd
    this.crowd = createCrowd(ctx.homeClub, ctx.awayClub, this.quality);
    this.scene.add(this.crowd.group);
    // Banners on the front walls and flags waved in the home end.
    this.standFlags = createStandFlags(ctx.homeClub, ctx.awayClub, this.quality);
    this.scene.add(this.standFlags.group);
    // 7b. Matchday staff round the pitch (they load in after kick-off).
    this.userSide = ctx.userSide ?? 'home';
    for (const p of [...ctx.homePlayers, ...ctx.awayPlayers]) if (p.squadNumber != null) this.squadNumbers.set(p.id, p.squadNumber);
    this.pitchside = createPitchside(ctx.homeClub, ctx.awayClub, this.quality, this.userSide);
    this.scene.add(this.pitchside.group);
    // 7b'. The user's coach in his technical area, the touchline camera over his shoulder.
    const myClub = this.userSide === 'home' ? ctx.homeClub : ctx.awayClub;
    this.touchline = createTouchlineCoach(this.userSide, myClub.colors.primary);
    this.scene.add(this.touchline.group);
    this.cameras.setCoachAnchor(this.touchline.position);
    // The substitutes in the dugouts, tracksuit jackets on (Low: only the user's bench).
    this.subs = createDugoutSubs(
      ctx.homeClub,
      ctx.awayClub,
      ctx.homeBench ?? [],
      ctx.awayBench ?? [],
      this.quality === 'Low' ? [this.userSide] : ['home', 'away'],
    );
    this.scene.add(this.subs.group);
    // 7c. The dugouts and technical areas, where the managers stand.
    this.dugouts = createDugouts(ctx.homeClub, ctx.awayClub, this.quality);
    this.scene.add(this.dugouts.group);

    // 8. Ball
    this.ball = createBall();
    this.scene.add(this.ball.mesh);
    this.scene.add(this.ball.shadow);
    this.turfSpray = new TurfSpray(ctx.weather === 'rain');
    this.scene.add(this.turfSpray.points);

    // 9. Players
    this.players = createPlayers(
      ctx.homeClub,
      ctx.awayClub,
      ctx.homePlayers,
      ctx.awayPlayers,
      this.quality,
    );
    this.scene.add(this.players.group);
    // §14.12.5 skinned players: swap in player.glb when it loads; the figures stand in until then.
    void loadModelAsset('models/player.glb').then((gltf) => {
      if (gltf && !this.isDisposed) upgradePlayersToRigs(this.players, gltf, this.quality);
      if (gltf && !this.isDisposed) void this.upgradeToMocap();
    });

    // 10. Choreographer initialization
    if (ctx.choreographer) {
      this.choreographer = ctx.choreographer;
    } else {
      const paces: PlayerPaceMap = {};
      [...ctx.homePlayers, ...ctx.awayPlayers].forEach((p) => {
        paces[p.id] = p.attributes.pace;
      });

      const homeLineup =
        (ctx.homeClub.tactics.lineup.filter(Boolean) as string[]).length === 11
          ? (ctx.homeClub.tactics.lineup as string[])
          : ctx.homeClub.squad.slice(0, 11);
      const awayLineup =
        (ctx.awayClub.tactics.lineup.filter(Boolean) as string[]).length === 11
          ? (ctx.awayClub.tactics.lineup as string[])
          : ctx.awayClub.squad.slice(0, 11);

      this.choreographer = new Choreographer(
        {
          formation: ctx.homeClub.tactics.formation,
          mentality: ctx.homeClub.tactics.instructions.mentality,
          passing: ctx.homeClub.tactics.instructions.passing,
          pressing: ctx.homeClub.tactics.instructions.pressing,
          width: ctx.homeClub.tactics.instructions.width,
          line: ctx.homeClub.tactics.instructions.line,
          lineup: homeLineup,
        },
        {
          formation: ctx.awayClub.tactics.formation,
          mentality: ctx.awayClub.tactics.instructions.mentality,
          passing: ctx.awayClub.tactics.instructions.passing,
          pressing: ctx.awayClub.tactics.instructions.pressing,
          width: ctx.awayClub.tactics.instructions.width,
          line: ctx.awayClub.tactics.instructions.line,
          lineup: awayLineup,
        },
        paces,
      );
    }

    // 10b. Physics (§14.12): loads lazily; the director's motion is used until it's ready.
    {
      const ids = [...this.choreographerLineups()];
      const strength: Record<string, number> = {};
      [...ctx.homePlayers, ...ctx.awayPlayers].forEach(
        (p) => (strength[p.id] = p.attributes.strength),
      );
      void MatchPhysics.create(this.choreographer, ids, strength, ctx.weather === 'rain').then(
        (p) => {
          if (this.isDisposed) p?.dispose();
          else {
            this.physics = p;
            // Fouled players fall as ragdolls once their skinned rig exists (§14.12.4).
            if (p) p.rigOf = (pid) => {
              const v = this.players.allPlayers.get(pid);
              return v?.mocap ?? v?.rig;
            };
          }
        },
      );
    }

    // 11. Lighting & Atmosphere
    this.lights = createLights(
      timeSlot,
      ctx.weather,
      this.stadium.floodlightPositions,
      this.quality,
    );
    this.scene.add(this.lights.group);
    if (this.lights.fog) {
      this.scene.fog = this.lights.fog;
    }

    // 12. Realism Pass: Volumetric Floodlight Beams (§14.10)
    if (this.quality !== 'Low' && (timeSlot === 'night' || timeSlot === 'evening')) {
      try {
        this.beams = createFloodlightBeams(this.stadium.floodlightPositions, ctx.weather);
        this.scene.add(this.beams.group);
      } catch (e) {
        console.warn('Floodlight beams creation skipped:', e);
      }
    }

    // 13. Realism Pass: Stadium PMREM Environment Map (§14.10)
    try {
      this.environment = createStadiumEnvironment(
        this.renderer,
        timeSlot,
        this.stadium.floodlightPositions,
      );
      this.scene.environment = this.environment.envMap.texture;
    } catch (e) {
      console.warn('Stadium environment creation skipped:', e);
    }

    // 14. Realism Pass: Post-Processing Pipeline (§14.10)
    const width = this.container.clientWidth || 1280;
    const height = this.container.clientHeight || 720;
    try {
      this.postPipeline = createPostPipeline(
        this.renderer,
        this.scene,
        this.cameras.camera,
        width,
        height,
        this.quality,
      );
    } catch (e) {
      console.warn('Post pipeline creation skipped:', e);
    }

    // 15. Event listeners
    window.addEventListener('resize', this.onWindowResize);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    window.addEventListener('keydown', this.onKeyDown);

    // Start render loop
    this.clock.start();
    this.animate();
  }

  /**
   * Recorded moves (mocapRig.ts): every player swaps his procedural rig for a Meshy body with motion-capture clips:
   * the keeper body in goal, the stocky body for the bigger men (centre-backs, big strikers: build from playerLook),
   * the slim body for the rest. `?mocap=0` keeps the procedural rigs. If a model fails to load, nobody swaps.
   */
  private async upgradeToMocap() {
    if (new URLSearchParams(window.location.search).get('mocap') === '0') return;
    const [loaded, refModel, refMask] = await Promise.all([
      loadPlayerBodies(),
      loadModelAsset('models/players/referee.glb').catch(() => null),
      loadKitMask('referee'),
    ]);
    if (this.isDisposed || !loaded) return;
    const { bodies, slim } = loaded;
    const slimHips = hipsHeight(slim);
    const all = [...this.players.homePlayers, ...this.players.awayPlayers].filter((v) => v.rig && v.rigKit);
    for (const v of all) {
      const kit = v.rigKit!;
      const body = bodies[bodyFor(!!kit.isGK, kit.look, kit.age, v.id)];
      const metres = THREE.MathUtils.clamp((kit.heightCm || 180) / 100, 1.62, 2.02);
      let seed = 0;
      for (let i = 0; i < v.id.length; i++) seed = (seed * 31 + v.id.charCodeAt(i)) % 1000;
      try {
        const rig = new MocapRig(body, v.group, {
          kit,
          heightScale: metres / body.stature,
          // Build on top of the body's own: a little wider or narrower (the stocky body is already broad).
          build: buildFor(kit.look),
          castShadow: this.quality !== 'Low',
          name: v.name,
          number: v.number,
          seed: seed / 1000,
        });
        v.rig?.dispose();
        v.rig = undefined;
        v.mocap = rig;
      } catch (e) {
        console.warn('Recorded-move player failed, keeping the procedural rig:', e);
        return;
      }
    }
    if (refModel) this.officialsToMocap(refModel, refMask, slim, slimHips, all.map((v) => v.rigKit!.shirt));
  }

  /**
   * The referee and linesmen: one Meshy body (shares the players' clips), each official his own skin tone and
   * height; the linesmen side-step along their line with a flag. Kit in the classic colour furthest from every shirt
   * on the pitch (keepers included).
   */
  private officialsToMocap(gltf: GLTF, mask: THREE.Texture | null, slim: GLTF, slimHips: number, shirts: string[]) {
    const box = new THREE.Box3().setFromObject(gltf.scene);
    const stature = Math.max(1, box.max.y - box.min.y);
    const body: MocapBody = {
      gltf,
      clips: clipsForBody(slim.animations, hipsHeight(gltf) / slimHips),
      mask,
      skinLum: REFEREE_SKIN_LUM,
      kitLum: [0.21, 0.61],
      tune: { head: 0.9, hands: 0.88 },
    };
    const colour = refereeColour(shirts);
    const dark = new THREE.Color(colour).getHSL({ h: 0, s: 0, l: 0 }).l < 0.25;
    const offs = [this.players.referee, ...this.players.linesmen];
    const SKINS = ['#C99876', '#8D5A3B', '#E3B896'];
    const HEIGHTS = [1.8, 1.76, 1.84];
    offs.forEach((v, i) => {
      const base = v.rigKit;
      if (!base) return;
      const kit = { ...base, shirt: colour, shirt2: colour, shorts: '#141519', socks: dark ? '#141519' : colour, skin: SKINS[i]!, isGK: false, heightCm: HEIGHTS[i]! * 100 };
      try {
        const rig = new MocapRig(body, v.group, {
          kit,
          heightScale: HEIGHTS[i]! / stature,
          build: [i === 1 ? 1.03 : 1, 1],
          castShadow: this.quality !== 'Low',
          seed: 0.2 + i * 0.3,
          official: true,
          flag: i > 0 ? makeFlag() : undefined,
        });
        v.rig?.dispose();
        v.rig = undefined;
        v.mocap = rig;
      } catch (e) {
        console.warn('Recorded-move official failed, keeping the procedural rig:', e);
      }
    });
    this.buildFourthOfficial(body, stature, colour, dark);
  }

  /**
   * The fourth official between the technical areas, on the referee's body in the same kit, the electronic board in
   * his hand: it lights up red (off) and green (on) with the shirt numbers at each substitution.
   */
  private buildFourthOfficial(body: MocapBody, stature: number, colour: string, dark: boolean) {
    const base = this.players.referee.rigKit;
    if (!base) return;
    const kit = { ...base, shirt: colour, shirt2: colour, shorts: '#141519', socks: dark ? '#141519' : colour, skin: '#A87452', isGK: false, heightCm: 178 };
    const d = dressBody(body, { kit, heightScale: 1.78 / stature, build: [1.04, 1], castShadow: this.quality !== 'Low' });
    const g = new THREE.Group();
    g.name = 'FourthOfficial';
    g.add(d.root);
    g.position.set(0, 0, -35.7);
    const mixer = new THREE.AnimationMixer(d.root);
    const idle = body.clips.find((c) => c.name === 'Idle');
    if (idle) mixer.clipAction(idle).play();
    // The board: a slim black panel with a handle, its face a canvas he turns toward the pitch.
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.MeshBasicMaterial({ map: tex });
    const frame = new THREE.MeshStandardMaterial({ color: '#16181c', roughness: 0.5, metalness: 0.3 });
    const board = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.27, 0.04), frame);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.23), face);
    screen.position.z = 0.021;
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.16, 8), frame);
    handle.position.y = -0.2;
    board.add(box, screen, handle);
    g.add(board);
    const draw = (off: string, on: string, lit: boolean) => {
      const x = c.getContext('2d')!;
      x.fillStyle = '#050607';
      x.fillRect(0, 0, 256, 128);
      if (!lit) return void (tex.needsUpdate = true);
      x.font = "700 92px 'Barlow Condensed', 'Arial Narrow', sans-serif";
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.shadowBlur = 14;
      x.shadowColor = '#ff3b30';
      x.fillStyle = '#ff4a3d';
      x.fillText(off, 66, 68);
      x.shadowColor = '#34ff6a';
      x.fillStyle = '#4dff7c';
      x.fillText(on, 190, 68);
      tex.needsUpdate = true;
    };
    draw('', '', false);
    this.scene.add(g);
    this.fourth = { group: g, mixer, board, draw, lit: 0, root: d.root, materials: d.materials };
  }

  private fourth: {
    group: THREE.Group;
    mixer: THREE.AnimationMixer;
    board: THREE.Group;
    draw: (off: string, on: string, lit: boolean) => void;
    lit: number;
    root: THREE.Object3D;
    materials: THREE.Material[];
  } | null = null;

  /** Each frame: he breathes and turns with play; the board up at his chest while it is lit, else down at his side. */
  private updateFourth(delta: number, ball: THREE.Vector3) {
    const f = this.fourth;
    if (!f) return;
    f.mixer.update(delta);
    const want = Math.atan2(ball.x * 0.5, 30);
    f.group.rotation.y += (want - f.group.rotation.y) * Math.min(1, delta * 1.5);
    if (f.lit > 0) {
      f.lit -= delta;
      if (f.lit <= 0) f.draw('', '', false);
    }
    const up = f.lit > 0;
    f.board.position.set(up ? 0 : 0.3, up ? 1.95 : 0.9, up ? 0.28 : 0.12);
    f.board.rotation.set(up ? 0 : -0.25, 0, up ? 0 : -1.3);
  }

  private showSubBoard(offNo: number | undefined, onNo: number | undefined) {
    const f = this.fourth;
    if (!f) return;
    f.draw(offNo !== undefined ? String(offNo) : '', onNo !== undefined ? String(onNo) : '', true);
    f.lit = 9;
  }

  private officials = new Map<string, PlayerSteeringState>();
  private card: THREE.Mesh | null = null;
  private cardMats: Record<'yellow' | 'red', THREE.MeshStandardMaterial> | null = null;

  /** The card in the referee's raised hand: shown once the arm is most of the way up, held square to the player. */
  private placeCard(kind: 'yellow' | 'red' | undefined) {
    const rig = this.players.referee.mocap;
    if (!kind || !rig || rig.signalWeight < 0.6) {
      if (this.card) this.card.visible = false;
      return;
    }
    if (!this.card || !this.cardMats) {
      this.cardMats = {
        yellow: new THREE.MeshStandardMaterial({ color: '#F2D21B', roughness: 0.45, side: THREE.DoubleSide }),
        red: new THREE.MeshStandardMaterial({ color: '#D3121F', roughness: 0.45, side: THREE.DoubleSide }),
      };
      this.card = new THREE.Mesh(new THREE.PlaneGeometry(0.075, 0.105), this.cardMats.yellow);
      this.card.castShadow = true;
      this.card.name = 'RefereeCard';
      this.scene.add(this.card);
    }
    const pos = this.tmpCardP;
    const along = this.tmpCardD;
    if (!rig.handFrame(rig.signalSide, pos, along)) return;
    const g = this.players.referee.group;
    const fwd = this.tmpCardF.set(Math.sin(g.rotation.y), 0, Math.cos(g.rotation.y));
    fwd.addScaledVector(along, -fwd.dot(along)).normalize();
    const x = this.tmpCardX.crossVectors(along, fwd).normalize();
    this.card.material = this.cardMats[kind];
    this.card.position.copy(pos).addScaledVector(along, 0.12);
    this.card.quaternion.setFromRotationMatrix(this.tmpCardM.makeBasis(x, along, fwd));
    this.card.visible = true;
  }
  private tmpCardP = new THREE.Vector3();
  private tmpCardD = new THREE.Vector3();
  private tmpCardF = new THREE.Vector3();
  private tmpCardX = new THREE.Vector3();
  private tmpCardM = new THREE.Matrix4();

  /**
   * Officials (§14.2): the referee trails play on the diagonal, ~12 m off the ball; each linesman
   * follows the ball along his touchline. Steered here, so the rig gets a real velocity.
   */
  private officialState(v: Player3DVisual, ball: THREE.Vector3, dt: number, cue?: OfficialCue): PlayerSteeringState {
    let s = this.officials.get(v.id);
    if (!s) {
      s = {
        currentPos: v.group.position.clone(),
        targetPos: v.group.position.clone(),
        velocity: new THREE.Vector3(),
        facingAngle: 0,
        speed: 0,
        isKicking: false,
        isTackling: false,
        isDiving: false,
      };
      this.officials.set(v.id, s);
    }
    const bx = Math.max(-50, Math.min(50, ball.x));
    const bz = Math.max(-32, Math.min(32, ball.z));
    if (v.id === this.players.referee.id) {
      s.targetPos.set(bx - Math.sign(bx || 1) * 8, 0, bz * 0.4 - Math.sign(bz || 1) * 9);
    } else {
      const zLine = v.group.position.z < 0 ? -34.5 : 34.5;
      // Each linesman covers one half: hold the halfway area when play is in the other half.
      const ownHalf = zLine < 0 ? bx < 0 : bx > 0;
      s.targetPos.set(ownHalf ? bx : 0, 0, zLine);
    }
    // A signal can send him somewhere (level with the offside player, to the corner flag, up to a booked player).
    if (cue?.target) s.targetPos.set(cue.target.x, 0, cue.target.z);
    const to = this.tmpV.subVectors(s.targetPos, s.currentPos).setY(0);
    const dist = to.length();
    // Sent by a signal (to a booked player, level with an offside, to the corner flag): a brisk run, not a sprint
    // (pulling up from a sprint plays the players' sprint-stop lunge, which looks absurd on an official).
    const want = dist < 1.5 ? 0 : Math.min(cue?.target ? 5 : 7, dist * 0.6);
    const desired = dist > 1e-3 ? to.multiplyScalar(want / dist) : to.set(0, 0, 0);
    const k = 1 - Math.exp(-3 * dt);
    s.velocity.lerp(desired, k);
    s.speed = s.velocity.length();
    s.currentPos.addScaledVector(s.velocity, dt);
    // Face the ball (officials side-step and backpedal rather than turn their backs on play); the recorded-move
    // officials run where they're going once they're moving properly (a linesman sooner), as real ones do.
    const fx = ball.x - s.currentPos.x;
    const fz = ball.z - s.currentPos.z;
    let face = cue?.face !== undefined && s.speed < 1.5 ? cue.face : Math.atan2(fx, fz);
    if (v.mocap && s.speed > 0.5) {
      const ref = v.id === this.players.referee.id;
      const w = THREE.MathUtils.smoothstep(s.speed, ref ? 2.5 : 1.4, ref ? 4 : 2.4);
      const run = Math.atan2(s.velocity.x, s.velocity.z);
      let dd = run - face;
      dd = Math.atan2(Math.sin(dd), Math.cos(dd));
      face += dd * w;
    }
    let d = face - s.facingAngle;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    s.facingAngle += Math.max(-4 * dt, Math.min(4 * dt, d));
    v.group.position.set(s.currentPos.x, 0, s.currentPos.z);
    v.group.rotation.y = s.facingAngle;
    return s;
  }

  private animate = () => {
    if (this.isDisposed) return;

    this.animFrameId = requestAnimationFrame(this.animate);

    if (this.isPaused) return;

    const delta = Math.min(0.08, this.clock.getDelta());

    if (this.lift) {
      // The trophy lift moves everyone itself; play is over.
      this.lift.update(delta, this.cameras.camera);
    } else {
      // Update choreographer physics, steering and ball flight
      this.choreographer.update(delta, this.currentPt, this.currentEvent, this.currentHalf);

      // Physics acts the plan out (players' true positions are written back into the director).
      this.physics?.step(delta, this.currentPt);
    }

    // Update 3D ball
    const bPos = this.physics ? this.physics.ballPos : this.choreographer.ballPos;
    const bVel = this.physics ? this.physics.ballVel : this.choreographer.ballVelocity;
    this.ball.setPosition(bPos.x, bPos.y, bPos.z);
    this.ball.updateRotation(bVel, delta);

    // Tactile turf / rain spray on firm ball bounces
    this.sprayCooldown = Math.max(0, this.sprayCooldown - delta);
    if (
      this.prevBallY > 0.24 &&
      bPos.y <= 0.18 &&
      this.prevBallVy < -2.4 &&
      this.sprayCooldown <= 0
    ) {
      this.turfSpray.burst(
        bPos.x,
        bPos.z,
        bVel.x,
        bVel.z,
        7,
        Math.min(1.4, Math.abs(this.prevBallVy) * 0.22),
      );
      this.sprayCooldown = 0.14;
    }
    this.prevBallY = bPos.y;
    this.prevBallVy = bVel.y;

    // The net bulges, camera jolts, and the crowd goes up when the ball actually crosses the line.
    const inNet = Math.abs(bPos.x) > 52.7 && Math.abs(bPos.z) < 3.66 && bPos.y < 2.44;
    if (inNet && !this.ballInNet) {
      const impactSpeed = bVel.length();
      this.goals.hitNet(Math.sign(bPos.x) * 52.5, bPos.z, bPos.y, impactSpeed);
      this.cameras.triggerShake(Math.min(0.28, 0.12 + impactSpeed * 0.006));
      if (this.pendingGoalSide) {
        this.crowd.triggerGoal(this.pendingGoalSide);
        this.standFlags.triggerGoal(this.pendingGoalSide);
        this.pitchside.cue(this.pendingGoalSide === 'home' ? 'goalHome' : 'goalAway');
        this.coachCue(this.pendingGoalSide === this.userSide ? 'goalFor' : 'goalAgainst');
        this.subs.goal(this.pendingGoalSide);
      }
      this.pendingGoalSide = null;
    }
    this.ballInNet = inNet;

    // Update 3D player figures from steering states + track celebrating scorer & tackle/shot turf spray
    let celebFocus: THREE.Vector3 | null = null;
    this.players.allPlayers.forEach((visual, pid) => {
      const state = this.intro
        ? this.introState(pid, visual, this.choreographer.getPlayerState(pid), delta)
        : this.choreographer.getPlayerState(pid);
      if (state) {
        visual.group.position.copy(state.currentPos);
        visual.group.rotation.y = state.facingAngle;
        visual.currentSpeed = state.speed;
        visual.isKicking = state.isKicking;
        visual.isTackling = state.isTackling;
        visual.isDiving = state.isDiving;
        if (state.isCelebrating && !celebFocus) celebFocus = state.currentPos;
        if (state.isTackling && this.sprayCooldown <= 0 && state.speed > 2.2) {
          this.turfSpray.burst(
            state.currentPos.x,
            state.currentPos.z,
            state.velocity.x,
            state.velocity.z,
            6,
            1.0,
          );
          this.sprayCooldown = 0.16;
        } else if (state.isKicking && bVel.length() > 15 && this.sprayCooldown <= 0) {
          this.turfSpray.burst(bPos.x, bPos.z, bVel.x, bVel.z, 5, 0.9);
          this.sprayCooldown = 0.18;
        }
      }
    });
    this.turfSpray.update(delta);

    // Skinned rigs: gait with planted feet, kicks, tackles, dives, head look-at (§14.12.5).
    this.players.allPlayers.forEach((visual, pid) => {
      if (visual.mocap) {
        const st = this.intro
          ? this.introStates.get(pid)?.state
          : this.choreographer.getPlayerState(pid);
        if (st)
          visual.mocap.update(delta, {
            state: st,
            ball: this.lift?.ballFor(pid) ?? bPos,
            fallen: !this.lift && (this.physics?.isFallen(pid) ?? false),
            ragdoll: this.physics?.ragdollOf(pid) ?? null,
            bump: this.physics?.bumpOf(pid) ?? null,
          });
        return;
      }
      if (!visual.rig) return;
      const state = this.intro
        ? this.introStates.get(pid)?.state
        : this.choreographer.getPlayerState(pid);
      if (!state) return;
      visual.rig.update(delta, {
        state,
        ball: bPos,
        fallen: this.physics?.isFallen(pid) ?? false,
        ragdoll: this.physics?.ragdollOf(pid) ?? null,
      });
    });
    // Officials' signals (throw-ins, offside, fouls, cards, corners, goal kicks...) from the last seconds of play.
    const ref = this.players.referee;
    const cues = officialCues({
      pt: this.currentPt,
      plans: this.choreographer.plansBetween(this.currentPt - 12, this.currentPt),
      ball: bPos,
      referee: ref.group.position,
      linesmen: this.players.linesmen.map((l) => l.group.position),
      playerPos: (id) => this.choreographer.getPlayerState(id)?.currentPos ?? null,
    });
    [ref, ...this.players.linesmen].forEach((off, i) => {
      const cue = i === 0 ? cues.referee : cues.linesmen[i - 1];
      const st = this.intro
        ? this.introState(off.id, off, this.officials.get(off.id) ?? null, delta)
        : this.officialState(off, bPos, delta, cue);
      if (off.mocap) {
        off.mocap.setGesture(this.intro ? null : (cue?.gesture ?? null));
        off.mocap.update(delta, { state: st, ball: bPos, fallen: false });
      } else if (off.rig) off.rig.update(delta, { state: st, ball: bPos, fallen: false });
    });
    this.placeCard(cues.referee.card);

    // Update scene dynamic parts
    this.goals.update(delta);
    this.crowd.update(delta);
    this.standFlags.update(delta);
    this.pitchside.update(delta, bPos);
    this.touchline.update(delta, bPos);
    this.updateFourth(delta, bPos);
    this.subs.update(delta, bPos);
    this.players.update(delta);

    // Falls (§14.12.4): a knocked-down player follows his body's real rotation.
    if (this.physics) {
      const ph = this.physics;
      this.players.allPlayers.forEach((visual, pid) => {
        if (!ph.isFallen(pid) || visual.rig || visual.mocap) return; // rigs fall as ragdolls
        const state = this.choreographer.getPlayerState(pid);
        this.yawQ.setFromAxisAngle(this.upAxis, state ? state.facingAngle : 0);
        visual.group.quaternion.copy(ph.rotationOf(pid, this.tmpQ)).multiply(this.yawQ);
        visual.group.position.y = Math.max(-0.75, ph.heightOf(pid));
      });
    }
    this.lights.update(delta);

    // Grass: feet, the ball and falls press the turf (§14.12.6).
    if (this.trample) {
      const k = Math.min(3, delta * 60);
      this.stamps.length = 0;
      this.stampFlip = !this.stampFlip;
      this.players.allPlayers.forEach((_v, pid) => {
        const s = this.choreographer.getPlayerState(pid);
        if (!s) return;
        if (this.physics?.isFallen(pid)) {
          this.stamps.push({
            x: s.currentPos.x,
            z: s.currentPos.z,
            r: 0.8,
            s: 0.5 * k,
            wear: 0.012 * k,
          });
          return;
        }
        if (s.isTackling) {
          this.stamps.push({
            x: s.currentPos.x,
            z: s.currentPos.z,
            r: 0.45,
            s: 0.3 * k,
            wear: 0.01 * k,
          });
        }
        if (s.speed > 0.6) {
          // Alternate feet either side of the line of running.
          const side = this.stampFlip ? 0.14 : -0.14;
          const vx = s.velocity.x / s.speed;
          const vz = s.velocity.z / s.speed;
          this.stamps.push({
            x: s.currentPos.x - vz * side,
            z: s.currentPos.z + vx * side,
            r: 0.28,
            s: 0.012 * s.speed * k,
            wear: 0.00012 * s.speed * k,
          });
        }
      });
      const bv = this.physics ? this.physics.ballVel : this.choreographer.ballVelocity;
      if (bPos.y < 0.2 && bv.length() > 1) {
        this.stamps.push({ x: bPos.x, z: bPos.z, r: 0.14, s: 0.12 * k });
      }
      this.trample.update(this.renderer, delta, this.stamps);
    }

    // Update camera target tracking with velocity-ahead broadcast lead & goal celebration push-in
    const ballPos = this.ball.getPosition();
    this.cameras.setGoalFocus(celebFocus);
    // Player cam follows whoever has the ball (falls back to the ball itself).
    const carrierId = this.choreographer.carrierId;
    const carrierPos = carrierId
      ? this.choreographer.getPlayerState(carrierId)?.currentPos
      : undefined;
    if (this.intro) this.stepIntro(delta);
    else if (!this.lift) this.cameras.update(delta, ballPos, carrierPos, bVel);

    // Render frame (via Post-processing composer or standard renderer)
    if (this.postPipeline) {
      this.postPipeline.render();
    } else {
      this.renderer.render(this.scene, this.cameras.camera);
    }
  };

  private onWindowResize = () => {
    if (!this.container || this.isDisposed) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    this.cameras.handleResize(width, height);
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height);
    this.postPipeline?.setSize(width, height);
  };

  private onVisibilityChange = () => {
    this.isPaused = document.hidden;
    if (!document.hidden) {
      this.clock.getDelta(); // reset delta step to avoid huge jump
    }
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'c' || e.key === 'C') {
      this.cameras.cycleMode();
    }
  };

  /** The full event list so far; the director builds one continuous ball timeline from it. */
  private *choreographerLineups(): Generator<string> {
    for (const pid of this.players.allPlayers.keys()) {
      if (this.choreographer.getPlayerState(pid)) yield pid;
    }
  }

  public setEvents(events: MatchEvent[]) {
    this.choreographer.setEvents(events);
  }

  /** Replays use the behind-goal camera (§14.7). */
  public setReplay(on: boolean, attackingGoalX: number) {
    this.cameras.setReplay(on, attackingGoalX);
  }

  /**
   * The broadcast intro before kick-off (playtest 18 Dec, brief §4.3), about 9 s, skippable (skipIntro): a high
   * sweep across the packed far stand, a low tracking shot down the touchline past both teams lined up for the
   * kick-off, then from behind the centre spot up and back into the broadcast camera, where play starts.
   */
  public startIntro() {
    this.intro = { t: 0, dur: 9 };
    this.introStates.clear();
    this.buildIntroLine();
  }

  private buildIntroLine() {
    // Two rows in front of the main stand (z -14), home on the left, away on the right, officials between.
    const row = (side: 'home' | 'away') =>
      [...this.players.allPlayers.values()]
        .filter((v) => v.side === side)
        .sort((a, b) => a.number - b.number);
    const place = (vs: Player3DVisual[], x0: number, x1: number) =>
      vs.forEach((v, i) => {
        const x = vs.length > 1 ? x0 + ((x1 - x0) * i) / (vs.length - 1) : (x0 + x1) / 2;
        this.introLine.set(v.id, new THREE.Vector3(x, 0, -14));
      });
    this.introLine.clear();
    place(row('home'), -13, -2);
    place(row('away'), 2, 13);
    const offs = [this.players.referee, ...this.players.linesmen];
    offs.forEach((o, i) => this.introLine.set(o.id, new THREE.Vector3([0, -1, 1][i] ?? 0, 0, -14)));
    // Officials: where their own state will pick up after the intro (their kick-off spots).
    for (const o of offs) {
      if (!this.officials.has(o.id))
        this.officials.set(o.id, {
          currentPos: o.group.position.clone(),
          targetPos: o.group.position.clone(),
          velocity: new THREE.Vector3(),
          facingAngle: 0,
          speed: 0,
          isKicking: false,
          isTackling: false,
          isDiving: false,
        });
    }
  }

  public skipIntro() {
    // Straight to the kick-off marks: the next frame reads the director's states (and the physics follows them).
    this.intro = null;
    this.introStates.clear();
  }

  private introLine = new Map<string, THREE.Vector3>();
  private introStates = new Map<string, { state: PlayerSteeringState; delay: number }>();

  /**
   * One player's place during the intro: lined up facing the main stand (0-3.4 s), jogging out to his kick-off mark
   * (3.4-7.6 s, each a beat apart), settled on it facing play (7.6-9 s). `target` is the director's state at kick-off.
   */
  private introState(
    pid: string,
    visual: Player3DVisual,
    target: PlayerSteeringState | null | undefined,
    dt: number,
  ): PlayerSteeringState {
    const t = this.intro?.t ?? 9;
    // Players can arrive after startIntro (bodies load async): line everyone up again when one is new.
    if (!this.introLine.has(pid)) this.buildIntroLine();
    const from = this.introLine.get(pid) ?? visual.group.position;
    const to = target?.currentPos ?? from;
    let e = this.introStates.get(pid);
    if (!e) {
      // A stagger from the shirt number, so the rows break up like people, not a drill.
      const seed = (visual.number * 37 + (visual.side === 'away' ? 11 : 0)) % 10;
      e = {
        delay: seed * 0.05,
        state: {
          currentPos: from.clone(),
          targetPos: to.clone(),
          velocity: new THREE.Vector3(),
          facingAngle: Math.PI,
          speed: 0,
          isKicking: false,
          isTackling: false,
          isDiving: false,
        },
      };
      this.introStates.set(pid, e);
    }
    const st = e.state;
    const t0 = 3.4 + e.delay;
    const t1 = 7.6;
    const u = THREE.MathUtils.clamp((t - t0) / (t1 - t0), 0, 1);
    // Ease in and out (smootherstep): a jog that starts and pulls up, no snapping.
    const k = u * u * u * (u * (u * 6 - 15) + 10);
    const prev = this.tmpV.copy(st.currentPos);
    st.currentPos.lerpVectors(from, to, k);
    st.currentPos.y = 0;
    st.targetPos.copy(to);
    st.velocity.subVectors(st.currentPos, prev).divideScalar(Math.max(dt, 1e-3)).setY(0);
    st.speed = st.velocity.length();
    if (u <= 0) st.facingAngle = Math.PI; // lined up, facing the main stand
    else if (st.speed > 0.4) {
      const want = Math.atan2(st.velocity.x, st.velocity.z);
      st.facingAngle += Math.atan2(Math.sin(want - st.facingAngle), Math.cos(want - st.facingAngle)) * Math.min(1, dt * 8);
    } else if (u >= 1) {
      const want = target?.facingAngle ?? st.facingAngle;
      st.facingAngle += Math.atan2(Math.sin(want - st.facingAngle), Math.cos(want - st.facingAngle)) * Math.min(1, dt * 4);
    }
    return st;
  }

  public get introPlaying(): boolean {
    return !!this.intro;
  }

  private stepIntro(dt: number) {
    const it = this.intro;
    if (!it) return;
    it.t += dt;
    const cam = this.cameras.camera;
    const ease = (x: number) => x * x * (3 - 2 * x);
    const t = it.t;
    if (t < 3.6) {
      const u = ease(t / 3.6);
      cam.position.set(THREE.MathUtils.lerp(-46, 30, u), THREE.MathUtils.lerp(30, 24, u), -22);
      cam.lookAt(THREE.MathUtils.lerp(-18, 14, u), 7, 44);
      cam.fov = 42;
    } else if (t < 6.8) {
      const u = ease((t - 3.6) / 3.2);
      const x = THREE.MathUtils.lerp(-24, 8, u);
      cam.position.set(x, 1.6, -35.4);
      cam.lookAt(x + 16, 1.25, -12);
      cam.fov = 36;
    } else if (t < it.dur) {
      const B = CAMERA.broadcast;
      const u = ease(Math.min(1, (t - 6.8) / (it.dur - 6.8)));
      cam.position.set(
        THREE.MathUtils.lerp(-10, 0, u),
        THREE.MathUtils.lerp(2.6, B.height, u),
        THREE.MathUtils.lerp(-4, -B.distance, u),
      );
      cam.lookAt(THREE.MathUtils.lerp(0, 0, u), THREE.MathUtils.lerp(0.8, 0, u), 0);
      cam.fov = THREE.MathUtils.lerp(44, B.fov, u);
    } else {
      this.intro = null;
    }
    cam.updateProjectionMatrix();
  }

  /** The champions lift the league cup (after the last game's final whistle). Skippable: stopTrophyLift. */
  public startTrophyLift(opts: TrophyLiftOptions) {
    if (this.lift) return;
    this.lift = new TrophyLift(this.players.allPlayers, (id) => this.choreographer.getPlayerState(id), opts);
    this.lift.onLift = () => {
      this.crowd.triggerGoal(opts.side);
      this.standFlags.triggerGoal(opts.side);
      this.pitchside.cue(opts.side === 'home' ? 'goalHome' : 'goalAway');
    };
    this.scene.add(this.lift.group);
    this.ball.mesh.visible = false;
    this.ball.shadow.visible = false;
    this.players.allPlayers.forEach((v) => {
      if (v.nameTag) v.nameTag.visible = false;
    });
  }

  public get trophyLiftDone(): boolean {
    return !!this.lift?.done;
  }

  public stopTrophyLift() {
    this.lift?.dispose();
    this.lift = null;
  }

  /** The away end's scoreboard: the score and the match minute. */
  public setScoreboard(home: number, away: number, minute: number) {
    this.stadium.setScore(home, away, minute);
  }

  public updatePlayback(pt: number, event: MatchEvent | null, half: 1 | 2) {
    this.currentPt = pt;
    this.currentEvent = event;
    this.currentHalf = half;

    if (event && event.type === 'GOAL' && event.seq !== this.lastTriggeredGoalSeq) {
      this.lastTriggeredGoalSeq = event.seq;
      this.triggerGoalEvent(event.side);
    }
    if (event && event.type === 'POST' && event.seq !== this.lastWoodworkSeq) {
      this.lastWoodworkSeq = event.seq;
      this.cameras.triggerShake(0.24);
    }
    if (event && event.seq !== this.lastCrowdSeq) {
      this.lastCrowdSeq = event.seq;
      this.crowdReact(event);
    }
  }

  /** The stands react to the play: a shot tenses both ends, a save or miss puts hands on heads, a foul brings
   * appeals, and the side that wins it applauds. Event sides: SAVE and BLOCK carry the defending side, the rest the
   * side that acted (engine.ts emitEvent). */
  private crowdReact(ev: MatchEvent) {
    const other = (s: 'home' | 'away') => (s === 'home' ? 'away' : 'home');
    const c = this.crowd;
    switch (ev.type) {
      case 'SHOT':
        this.pitchside.cue(ev.side === 'home' ? 'shotHome' : 'shotAway');
        this.coachCue(ev.side === this.userSide ? 'chanceFor' : 'chanceAgainst');
        c.react(ev.side, 'tense', 2.5);
        c.react(other(ev.side), 'tense', 2.5);
        break;
      case 'SAVE':
      case 'BLOCK':
        c.react(other(ev.side), 'nearMiss', 3.5);
        c.react(ev.side, 'applause', 3);
        break;
      case 'MISS':
      case 'POST':
        c.react(ev.side, 'nearMiss', ev.type === 'POST' ? 4.5 : 3.5);
        break;
      case 'FOUL':
        this.pitchside.cue(ev.side === 'home' ? 'foulOnAway' : 'foulOnHome');
        if (ev.side !== this.userSide) this.coachCue('foulAgainst');
        c.react(other(ev.side), 'appeal', 3.5);
        c.react(ev.side, 'appeal', 2);
        break;
      case 'YELLOW':
      case 'RED':
      case 'OFFSIDE':
        c.react(ev.side, 'appeal', 3);
        break;
      case 'CORNER':
      case 'FREE_KICK':
      case 'THROUGH_BALL':
      case 'CROSS':
        if (ev.importance >= 1 || ev.type === 'CORNER') c.react(ev.side, 'tense', 3);
        break;
      case 'SUB': {
        const num = (id: string | undefined) => (id ? this.squadNumbers.get(id) : undefined);
        this.showSubBoard(num(ev.playerId), num(ev.targetId));
        if (ev.targetId) this.subs.subOn(ev.targetId);
        break;
      }
      case 'HALF_TIME':
      case 'FULL_TIME':
        this.pitchside.cue('whistle');
        c.react('home', 'applause', 6);
        c.react('away', 'applause', 6);
        break;
    }
  }

  private coachCue(c: TouchlineCue) {
    this.touchline.cue(c);
  }

  /** A touchline shout: the coach strides to the line himself, or his assistant relays it. */
  public coachShout(by: 'coach' | 'assistant') {
    if (by === 'coach') this.touchline.shout();
    else this.pitchside.assistantShout();
  }

  /** The home stands answer the coach's change: on their feet applauding, or whistling and appealing. */
  public crowdVerdict(kind: 'cheer' | 'jeer') {
    if (kind === 'cheer') this.crowd.react('home', 'applause', 4);
    else this.crowd.react('home', 'appeal', 4);
  }

  /** The coach holds his clipboard while the tactics board is open. */
  public setCoachClipboard(on: boolean) {
    this.touchline.setClipboard(on);
  }

  public setCameraMode(mode: CameraMode) {
    this.cameras.setMode(mode);
  }

  public getCameraMode(): CameraMode {
    return this.cameras.getMode();
  }

  public updateNameTags(carrierId: string | null, commentaryId: string | null, showAll: boolean) {
    // No labels over the trophy lift.
    if (this.lift) {
      this.players.updateNameTags(null, null, false);
      return;
    }
    // Label whoever really has the ball, and never two tags on top of each other (REVIEW-M4 T10).
    const carrier = this.choreographer.carrierId ?? carrierId;
    let second = commentaryId && commentaryId !== carrier ? commentaryId : null;
    if (carrier && second) {
      const a = this.choreographer.getPlayerState(carrier);
      const b = this.choreographer.getPlayerState(second);
      if (a && b && a.currentPos.distanceTo(b.currentPos) < 10) second = null;
    }
    this.players.updateNameTags(carrier, second, showAll);
  }

  public setBallPosition(x: number, y: number, z: number) {
    this.ball.setPosition(x, y, z);
  }

  public triggerGoalEvent(scoringSide: 'home' | 'away') {
    // The net and the crowd react when the ball crosses the line (see animate).
    this.pendingGoalSide = scoringSide;
  }

  public dispose() {
    this.isDisposed = true;
    if (this.animFrameId !== null) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }

    window.removeEventListener('resize', this.onWindowResize);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('keydown', this.onKeyDown);

    // Dispose all sub-bundles
    this.pitch.dispose();
    this.goals.dispose();
    this.stadium.dispose();
    this.crowd.dispose();
    this.standFlags.dispose();
    this.pitchside.dispose();
    this.touchline.dispose();
    this.subs.dispose();
    if (this.fourth) {
      this.fourth.mixer.stopAllAction();
      this.fourth.materials.forEach((m) => m.dispose());
      this.scene.remove(this.fourth.group);
    }
    this.dugouts.dispose();
    this.ball.dispose();
    this.turfSpray.dispose();
    this.players.dispose();
    this.cameras.dispose();
    this.lights.dispose();
    this.beams?.dispose();
    this.physics?.dispose();
    this.physics = null;
    this.trample?.dispose();
    this.trample = null;
    this.environment?.dispose();
    this.postPipeline?.dispose();
    if (this.cardMats) Object.values(this.cardMats).forEach((m) => m.dispose());

    // Clean up Three.js scene
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });

    this.renderer.dispose();
    if (this.renderer.domElement && this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }
}
