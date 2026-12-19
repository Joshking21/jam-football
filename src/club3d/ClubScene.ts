// SPEC §11.25.1-11.25.4 ClubScene and scene manager
import type { AskedQuestion } from './pressQuestions';
import * as THREE from 'three';
import { loadModelAsset } from '../render3d/modelLoader';
import type { OfficeModel } from './officeModel';
import type { RoomModelLike } from './roomModel';
import { RoomCollision } from './roomCollision';
import { tickWind } from './wind';
import {
  initTextureSupport,
  releaseUploadedTextureCpuData,
  evictFreedModelCaches,
} from '../render3d/modelLoader';
import type { GameState } from '../core/types';
import type { RoomId, FocusView, Hotspot, TimeOfDayBeat } from './types';
import { ROOM_DEFINITIONS, buildRoomMesh, getRoomForScreen } from './rooms';
import { CoachWalkController, WALK_PACE, RUN_PACE } from './walk';
import { LookAroundController } from './lookAround';
import { PeopleManager } from './people';
import { StaffPeople } from './staffPeople';
import { PressPeople } from './pressPeople';
import { SquadPeople } from './squadPeople';
import { DEFAULT_FIDGETS } from './motion';
import { reach } from '../render3d/armReach';
import { clubColors } from './roomModel';
import { TimeOfDayController } from './timeOfDay';
import { TalkSceneManager } from './talkScenes';
import { SurfaceManager } from './surfaces/SurfaceManager';
import { audioEngine, voiceQueue } from '../audio';
import { MatchdayHum } from './matchdayHum';
import {
  tableCameraPose,
  surfaceFrame,
  surfaceCameraPose,
  easeInOut,
  type ScreenRect,
  type CameraPose,
} from './tableMode';
import { SCREEN_SURFACES } from './liveSurfaces';
import type { CorridorModel } from './corridorModel';
import {
  INDOOR,
  DOORWAYS,
  NO_CLIP,
  doorwayOf,
  wantsThroughDoor,
  doorMayShut,
  doorSide,
  roomAt,
  neighbours,
  visibleRooms,
  corridorClip,
  roomClip,
} from './building';
import { LightPool, POOL, LOW_POOL } from './lightPool';
import type { QualityPreset } from '../render3d/types';
import { SKY, type TunnelModel } from './tunnelModel';
import type { DressingModel } from './dressingModel';
import type { ProjectedPawnLabel } from './surfaces/TacticsTable3D';
import type { GroundsModel } from './groundsModel';
import { GrassField, CLUB_GRASS } from './grassField';
import { SIT_CLIP_SECONDS, SIT_REACH, hipOffset, sitAmount } from './sit';
import { TitleLook, type TitleClub } from './titleLook';
import { CLUBS_DATA } from '../core/world/clubs.data';
import { perfMark, perfNow, perfRecordSpan } from '../dev/perfMark';

/** Indoors: a fog too far off to see. The scene always has a fog of the same kind, so shaders never change. */
function noFog(): THREE.Fog {
  return new THREE.Fog(0x000000, 1e5, 1e6);
}

/**
 * The title shot (docs/design/exterior/CONCEPT-FRONT-BACK.md): from the cobbled street across the Front Plaza,
 * looking up at the heritage brick facade, central gable crest, upper stand roof trusses, and 4 lattice floodlight
 * pylons (right of centre so the menu sits cleanly on the left). The fly-in sweeps east around the stand into the
 * Back Staff & Players' Compound.
 */
export const TITLE_SHOT = {
  pos: new THREE.Vector3(-36, 2.8, -36),
  look: new THREE.Vector3(-16, 8.2, -11.5),
  fov: 50,
};
const TITLE_DOOR = {
  pos: new THREE.Vector3(24.5, 2.3, -11.5),
  look: new THREE.Vector3(18.0, 1.5, -0.75),
  fov: 52,
};
/** Seconds the fly-in takes from the front plaza drift around the corner into the back compound. */
export const TITLE_FLY_SECONDS = 1.8;

/** The follow camera's field of view while walking. */
/** Closer than this (metres) to the coach's head, the follow camera would be inside him, so he is hidden. */
const CAMERA_HIDES_COACH_WITHIN = 0.7;
const ROOM_FOLLOW_FOV = 58;
/** Highest the follow camera goes in each room (m): under the ceiling (3.0-3.2) and the dressing room's ring light
 * (2.85; the tunnel's roof slopes, so it keeps the collisions' own limit). */
const CAMERA_CEILING: Partial<Record<RoomId, number>> = {
  office: 2.7,
  boardroom: 2.8,
  corridor: 2.9,
  dressing: 2.5,
  press: 2.9,
};
/** Free-walk paces (m/s), matched to his clips (walk.ts): a brisk walk, and a jog with Shift. */
const FREE_WALK = WALK_PACE;

/**
 * The doors between outside and the corridor (playtest 18 Dec): no [E]. Walk into one and he goes through it, the
 * screen dipping to black inside the frame, and comes out on the far side still walking (the two sides are separate
 * scenes, so the cut hides in the doorway). `at`: the door's middle on the floor; `dir`: the way through;
 * `half`: half its width; then where he comes out, facing which way, the camera behind him, and a caption.
 */
const WALK_DOORS: Record<
  string,
  {
    at: [number, number];
    dir: [number, number];
    half: number;
    to: RoomId;
    spawn: [number, number, number];
    yaw: number;
    camYaw: number;
    caption: string;
  }
> = {
  front_doors: {
    at: [-16.0, -11.6],
    dir: [0, 1],
    half: 1.1,
    to: 'corridor',
    spawn: [-15.9, 0, -0.75],
    yaw: Math.PI / 2,
    camYaw: -Math.PI / 2,
    caption: 'Inside · Reception and the main corridor',
  },
  back_staff_door: {
    at: [18.3, -0.75],
    dir: [-1, 0],
    half: 1.0,
    to: 'corridor',
    spawn: [14.4, 0, -0.75],
    yaw: -Math.PI / 2,
    camYaw: Math.PI / 2,
    caption: 'Inside · The players’ corridor',
  },
  training_side_door: {
    at: [18.3, -0.75],
    dir: [-1, 0],
    half: 1.0,
    to: 'corridor',
    spawn: [14.4, 0, -0.75],
    yaw: -Math.PI / 2,
    camYaw: Math.PI / 2,
    caption: 'Inside · The players’ corridor',
  },
  door_front: {
    at: [-16.8, -0.75],
    dir: [-1, 0],
    half: 1.0,
    to: 'exterior',
    spawn: [-16.0, 0, -14.5],
    yaw: Math.PI,
    camYaw: 0,
    caption: 'Outside · The front plaza',
  },
  door_training: {
    at: [14.9, -0.75],
    dir: [1, 0],
    half: 1.0,
    to: 'exterior',
    spawn: [19.6, 0, -0.75],
    yaw: Math.PI / 2,
    camYaw: -Math.PI / 2,
    caption: 'Outside · The players’ entrance',
  },
};
const DOOR_PASS_OUT = 0.8; // seconds walking into the doorway (the dip to black in its last 0.35 s)
const DOOR_PASS_IN = 0.75; // seconds walking out the other side (back from black in the first 0.4 s)
/** What the coach does with himself while he stands in a room (motion.ts gestures, one now and then). */
const ROOM_FIDGETS: Partial<Record<RoomId, string[]>> = {
  dressing: ['TalkOpen', 'HandOnHip', 'RubHands', 'Agree', 'LookAround'],
  office: ['ScratchHead', 'RubHands', 'LookAround', 'HandOnHip'],
  boardroom: ['Listen', 'Agree', 'RubHands'],
  press: ['Listen', 'Agree', 'TalkOpen'],
  tunnel: ['RubHands', 'LookAround', 'HandOnHip'],
  training: ['HandOnHip', 'TalkOpen', 'LookAround', 'Agree'],
};
const FREE_RUN = RUN_PACE;

/** A door: how long his hand takes to reach the handle (he stands still), then how long it rides the leaf. */
const DOOR_REACH_S = 0.45;
const DOOR_PUSH_S = 0.55;

/** Set once the matchday bus arrival has played (Auto-Skip Repeat Cutscenes). */
const BUS_SEEN_KEY = 'touchline.seen.busArrival';

export class ClubScene {
  private container: HTMLElement;
  public readonly quality: QualityPreset;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private animFrameId: number | null = null;
  private lastTime = 0;

  // Controllers
  public walkController: CoachWalkController;
  public lookAroundController: LookAroundController;
  public peopleManager: PeopleManager;
  public timeOfDayController: TimeOfDayController;
  public talkSceneManager: TalkSceneManager;
  public surfaceManager: SurfaceManager;

  // State
  private currentRoomId: RoomId = 'office';
  private loadedRooms: Map<RoomId, THREE.Group> = new Map();
  private isDisposed = false;
  private raycaster = new THREE.Raycaster();
  private onHotspotClick?: (hotspotId: string, screen?: string) => void;
  private onInteractionPromptChange?: (prompt: string | null) => void;
  private onFreeRoamChange?: (roaming: boolean) => void;
  private onFocusChange?: (focused: boolean, hotspot: Hotspot | null) => void;
  public isFreeRoam = true;

  // Focus camera state
  private focusTarget: FocusView | null = null;
  private focusHotspot: Hotspot | null = null;
  private isFocused = false;
  private focusLerp = 0;
  // Table mode (tableMode.ts): the camera eases from where it was onto the pose that lays the live board on
  // the table's screen; on exit it eases back into the follow camera.
  private focusFrom: CameraPose | null = null;
  private tableRect: ScreenRect | null = null;
  private tableSettled = false;
  /** The TV remote held in view beside the wall TV while the coach watches it (tools/blender/build_remote.py). */
  private tvRemote: THREE.Group | null = null;
  private tvRemoteLoad: Promise<void> | null = null;
  private tvRemoteShow = 0;
  private tvRemotePress: { mesh: THREE.Object3D; t: number; z: number } | null = null;
  /** The inbox at the desk opens on the coach's phone, held up in front of the lens (brief §5). */
  private phoneMode = false;
  private phone: THREE.Group | null = null;
  private phoneLoad: Promise<void> | null = null;
  private phoneShow = 0;
  private onTableSettled?: (settled: boolean) => void;
  // Live surfaces (liveSurfaces.ts): every screen lies on a surface like the table. The panel's aspect comes from
  // the mesh; laid is false when the room has no such mesh yet (the panel is then centred over the room).
  private onSurfaceInfo?: (info: { aspect: number; laid: boolean } | null) => void;
  private pendingFocus: { hotspotId: string; surfaceId: string } | null = null;
  // Collisions per room (roomCollision.ts), built once its model has loaded; null while building or without Rapier.
  private collisions = new Map<RoomId, RoomCollision | null>();
  /** The seat the coach is sitting in (a hotspot with `sit`), if any; a movement key stands him up. */
  private seated: Hotspot | null = null;
  private seatExit: THREE.Vector3 | null = null;
  /**
   * Sitting down / standing up in motion (sit.ts). Down: he walks to the spot in front of the chair (real steps),
   * turns his back to it, then lowers with the SitDown clip while his hips go back and down so his feet stay planted.
   * Up: the same rise in reverse (StandUp); where a desk leaves no room in front, he rises in place and steps out.
   */
  private sitTween: {
    kind: 'down' | 'up';
    phase: 'approach' | 'pull' | 'round' | 'align' | 'turn' | 'sit' | 'step';
    /** Seconds into the phase. */
    t: number;
    seat: Hotspot;
    /** Where his feet stand while he lowers or rises (on the floor). */
    mark: THREE.Vector3;
    /** How far the mark is in front of the seat (SIT_REACH, less when a desk is in the way). */
    reach: number;
    /** His position seated (hips on the seat). */
    seatPos: THREE.Vector3;
    yawFrom: number;
    yawTo: number;
    /** Waypoint beside the backrest, before stepping round to the front. */
    approach?: THREE.Vector3;
    /** Walk round the near corner of the cushion and leave by that same side. */
    exit: THREE.Vector3 | null;
    /** Waypoints first, round furniture in the way (the press top table: up the ramp and round its end). */
    via?: THREE.Vector3[];
  } | null = null;
  private exitFrom: CameraPose | null = null;
  private exitLerp = 1;
  /** Physical 3D angled tactics tabletop mode (default true; player can toggle to flat 2D board anytime). */
  private tactics3DMode = true;
  /** Subtle normalized pointer offset (-1..1) for living camera parallax on angled 3D station views. */
  private mouseNorm = { x: 0, y: 0 };
  private showcaseDragging = false;
  private showcaseLastX = 0;
  private showcasePlayerId: string | null = null;

  // One continuous building (building.ts): the rooms drawn, the room the camera is in, doors, wall clipping.
  private viewRoom: RoomId = 'office';
  private shownRooms: RoomId[] = [];
  private shownKey = '';
  private clipPlanes = new Map<RoomId, THREE.Plane[]>();
  private presence = new Map<RoomId, { light: number; ambient: number }>();
  private doorsOpen = new Set<RoomId>();
  /**
   * A door he is opening (user, 16 Dec): at the door he stops, turns square to it and reaches for the handle
   * (DOOR_REACH_S, held still), then pushes it open away from him with his hand riding the handle (DOOR_PUSH_S).
   */
  private doorOp: {
    room: RoomId;
    t: number;
    side: 1 | -1;
    hand: 'Left' | 'Right';
    handle: THREE.Object3D | null;
    yawFrom: number;
    yawTo: number;
  } | null = null;
  /** Where he is trying to go this frame (on the floor, any length; zero when he isn't). */
  private moveIntent = new THREE.Vector3();
  private doorsAttached = new Set<RoomId>();
  /** The only lights drawn: the rooms' lights are fixtures it stands in for (lightPool.ts). */
  private lightPool: LightPool;
  /** Real grass blades round the coach on the pitches and the rough (grassField.ts). */
  private grass: GrassField;
  private grassGround: THREE.Texture | null = null;

  // Free Walking State (§24)
  private coachPerson: any = null;
  /** Theo, the chairman and CEO, the steward and the groundsman (staffPeople.ts). */
  private staff: StaffPeople | null = null;
  /** The journalists in the press room on press days (pressPeople.ts). */
  public pressPeople: PressPeople | null = null;
  /** Four of the squad in the dressing room between sessions (squadPeople.ts). */
  private squadPeople: SquadPeople | null = null;
  private currentPrompt: string | null = null;
  private nearestHotspot: any = null;
  private keysDown = {
    w: false,
    a: false,
    s: false,
    d: false,
    shift: false,
    space: false,
  };
  // Free-roam follow camera (GTA-style): free 360° yaw, no spring-back
  private skyBeat: string | null = null;
  /** His free-walk velocity (m/s, world): eased toward what the keys ask. */
  private coachVel = new THREE.Vector3();
  private camYaw = 0; // radians; 0 = camera behind coach looking toward -Z
  private lastMouseLookAt = 0; // performance.now() of the last mouse look; auto-align waits for it to go quiet
  private camPitch = 0.15; // radians
  private camDist = 3.2; // metres, mouse wheel zooms
  // Controls & Camera settings (SettingsModal, applySettings).
  private lookSensitivity = 1;
  private invertY = false;
  private lookMode: 'lockAndDrag' | 'dragOnly' = 'lockAndDrag';
  private followDistance: 'close' | 'default' | 'wide' = 'default';
  private shadowsLow = false; // Low quality: no shadows whatever the setting
  private shadowSetting: 'off' | 'standard' | 'high' = 'standard';
  private autoSkipCutscenes = false;

  /**
   * The title (docs/design/title/README.md): the club at matchday night behind the menu, the camera on a slow drift;
   * Continue / New game fly it in at the front doors. No coach and no input meanwhile. Null once in the club.
   */
  private title: {
    t: number;
    fly: { t: number; from: CameraPose; resolve: () => void } | null;
    still: boolean;
    /** The time of day the club had before (put back when the title ends). */
    beat: TimeOfDayBeat;
  } | null = null;
  /** The title shot (a copy of TITLE_SHOT; dev captures move it to frame the scene). */
  public titleShot = {
    pos: TITLE_SHOT.pos.clone(),
    look: TITLE_SHOT.look.clone(),
    fov: TITLE_SHOT.fov,
  };
  /** Under a full-screen 2D screen (new game, board meeting): no frames drawn; loading and warm-up carry on. */
  private paused = false;
  private sun!: THREE.DirectionalLight;
  private ambient!: THREE.AmbientLight;
  /** The title's dressing of the grounds (titleLook.ts): built on the first title, kept for matchday night outdoors too. */
  private titleLook: TitleLook | null = null;
  private exteriorNightActive = false;
  /** Matchday Team Bus Arrival sequence (docs/design/exterior/CONCEPT-FRONT-BACK.md §4.4). */
  private busArrival: { t: number; dur: number; startedBus: boolean } | null = null;
  /** The pre-match team talk in the dressing room, played as a short scene (playTeamTalk). */
  private teamTalk: {
    t: number;
    dur: number;
    line: string;
    mood: number;
    gestureT: number;
    done: (() => void) | null;
  } | null = null;
  private onStewardBanner?: (msg: string | null) => void;
  private stewardMsgTimer = 0;
  private onLocationChange?: (loc: { room: RoomId; x: number; z: number; yaw: number }) => void;
  private locEmitT = 0;
  private lastHudKey = '';
  /** The next follow-camera frame jumps to its spot instead of easing there (after the fly-in). */
  private snapFollow = false;

  constructor(container: HTMLElement, quality: QualityPreset = 'Medium', deferInit = false) {
    this.container = container;
    this.quality = quality;
    const isLow = quality === 'Low';

    // 1. Three.js Scene & Camera
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070b14);
    this.scene.fog = noFog();
    this.lightPool = new LightPool(this.scene, isLow ? LOW_POOL : POOL);
    this.grass = new GrassField(CLUB_GRASS, isLow ? 80 : 230);
    this.scene.add(this.grass.mesh);

    const initialDef = ROOM_DEFINITIONS.office;
    this.camera = new THREE.PerspectiveCamera(
      initialDef.cameraRail.fov,
      container.clientWidth / container.clientHeight,
      0.1,
      200,
    );
    this.camera.position.set(...initialDef.cameraRail.position);
    this.camera.lookAt(new THREE.Vector3(...initialDef.cameraRail.target));

    // 2. Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: !isLow, alpha: false });
    initTextureSupport(this.renderer);
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = !isLow;
    if (!isLow) {
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
    }
    // Rooms seen through a doorway are cut at the shared wall (building.ts).
    this.renderer.localClippingEnabled = true;
    container.appendChild(this.renderer.domElement);

    // 3. Lights & Time of Day
    const sun = new THREE.DirectionalLight(0xe6f0fa, 1.1);
    this.sun = sun;
    sun.position.set(-10, 15, 10);
    sun.castShadow = !isLow;
    this.shadowsLow = isLow;
    if (!isLow) {
      sun.shadow.mapSize.width = 1024;
      sun.shadow.mapSize.height = 1024;
    }
    this.scene.add(sun);

    const ambient = new THREE.AmbientLight(0x90afcf, 0.4);
    this.ambient = ambient;
    this.scene.add(ambient);

    this.timeOfDayController = new TimeOfDayController();
    this.timeOfDayController.setLights(sun, ambient);

    // 4. Sub-controllers
    this.walkController = new CoachWalkController();
    this.lookAroundController = new LookAroundController();
    this.peopleManager = new PeopleManager();
    this.talkSceneManager = new TalkSceneManager();
    this.surfaceManager = new SurfaceManager();

    // 5. Initial Room setup (skipped when starting on the title screen so grounds.glb loads uncontested)
    if (!deferInit) {
      this.loadRoom('office');
      this.lookAroundController.setRoom(ROOM_DEFINITIONS.office);
      audioEngine.setRoom('office');
    }

    // Add 3D Coach to the world
    this.coachPerson = this.peopleManager.createPerson(
      'coach',
      'The Manager',
      'coach',
      [-12, 0, 5.8],
      0,
    );
    if (deferInit) this.coachPerson.group.visible = false;
    this.scene.add(this.coachPerson.group);

    // Everything else warms up behind the loading screen (ClubSpacesCanvas); defer 1 tick so initial room/title is set first.
    if (!deferInit) {
      setTimeout(() => {
        if (!this.isDisposed) this.startWarmUp();
      }, 0);
    }

    // 6. Bind Input Events
    this.bindEvents();

    // 7. Start Render Loop
    this.lastTime = performance.now();
    this.renderLoop = this.renderLoop.bind(this);
    this.animFrameId = requestAnimationFrame(this.renderLoop);
  }

  // --- The title ------------------------------------------------------------------------------------------

  /**
   * Become the title's backdrop: the grounds at matchday night, no coach, no input, the camera drifting (held still
   * with reduce motion). Resolves once the grounds are in (the menu fades the scene in then).
   */
  public startTitle(still: boolean, club: TitleClub): Promise<boolean> {
    if (import.meta.env.DEV) perfMark('title:start');
    const titleT0 = import.meta.env.DEV ? perfNow() : 0;
    this.title = { t: 0, fly: null, still, beat: this.timeOfDayController.getBeat() };
    this.timeOfDayController.setBeat('matchday', true);
    this.loadRoom('exterior');
    if (this.coachPerson) this.coachPerson.group.visible = false;
    if (document.pointerLockElement) document.exitPointerLock();
    this.clearKeys();
    this.titlePose(0, this.camera);
    const group = this.roomGroup('exterior');
    const model = group.userData.model as RoomModelLike | undefined;
    const ready = model ? model.ready : Promise.resolve(true);
    return ready.then((ok) => {
      if (import.meta.env.DEV) perfRecordSpan('title-grounds', 'exterior', titleT0);
      if (!this.title || this.isDisposed) return ok;
      this.titleLook ??= new TitleLook(this.scene, this.camera, {
        sun: this.sun,
        ambient: this.ambient,
      });
      this.titleLook.enable(group, club, this.titleShot.pos);
      return ok;
    });
  }

  public isTitle(): boolean {
    return !!this.title;
  }

  /** The whole club ready (models, textures, collisions, shaders): nothing left to load or compile. */
  public isWarm(): boolean {
    return this.warmth >= 1;
  }

  /** Continue / New game: the camera glides up to the front doors. Resolves on arrival (at once with reduce motion). */
  public titleFlyIn(): Promise<void> {
    const ti = this.title;
    if (!ti || ti.still) return Promise.resolve();
    if (ti.fly) return new Promise((r) => setTimeout(r, TITLE_FLY_SECONDS * 1000));
    return new Promise((resolve) => {
      ti.fly = { t: 0, from: this.currentPose(), resolve };
    });
  }

  /**
   * The day of the match week from the save (Continue steps it). Before the club is entered it becomes the title's
   * day to come back to; on to matchday, the team bus brings the squad in (skippable); other days ease the light.
   */
  public setWeekDay(day: TimeOfDayBeat, animate: boolean) {
    if (this.title) {
      this.title.beat = day;
      return;
    }
    if (day === this.timeOfDayController.getBeat()) return;
    if (day === 'matchday' && animate) {
      this.playMatchdayBusArrival();
      return;
    }
    this.timeOfDayController.setBeat(day, !animate);
    // A new week starts with him pulling into his bay on Monday morning.
    if (day === 'monday_morning' && animate) this.arriveAtCar();
  }

  /** Into the world: Matchday plays Team Bus arrival; saved games resume where saved; new midweek days start at Home. */
  public endTitle() {
    if (!this.title) return;
    const beat = this.title.beat;
    const still = this.title.still;
    this.title = null;
    this.titleLook?.disable();
    this.exteriorNightActive = false;
    this.timeOfDayController.setBeat(beat, true);
    if (beat === 'matchday') {
      this.playMatchdayBusArrival(still);
      this.startWarmUp();
      return;
    }
    const savedLoc = this.lastGameState?.lastLocation;
    if (savedLoc && savedLoc.room in ROOM_DEFINITIONS) {
      this.restoreLocation(savedLoc);
      this.startWarmUp();
      return;
    }
    {
      // Start beside his car in the Back Compound's MANAGER bay.
      this.arriveAtCar();
      this.startWarmUp();
    }
  }

  public setOnStewardBanner(cb: (msg: string | null) => void) {
    this.onStewardBanner = cb;
  }

  private onPressAsk?: (q: AskedQuestion | null) => void;
  /** A reporter's question waiting for the coach's answer at the top table (null: none now). */
  public setOnPressAsk(cb: (q: AskedQuestion | null) => void) {
    this.onPressAsk = cb;
    if (this.pressPeople) this.pressPeople.onAsk = cb;
  }

  /** Sit him in a seat of the room he is in (walks up and sits, as E on the chair does); false if he can't. */
  public sitAt(seatId: string): boolean {
    if (this.seated) return this.seated.id === seatId;
    const seat = ROOM_DEFINITIONS[this.currentRoomId]?.hotspots.find((h) => h.id === seatId);
    if (!seat?.sit) return false;
    this.sitDown(seat);
    return true;
  }

  /** The coach answers the waiting press question; returns it (for the game's effects), or null. */
  public answerPress(index: number): AskedQuestion | null {
    return this.pressPeople?.answer(index) ?? null;
  }

  public setOnLocationChange(
    cb: (loc: { room: RoomId; x: number; z: number; yaw: number }) => void,
  ) {
    this.onLocationChange = cb;
  }

  public getSavedLocation(): { room: RoomId; x: number; z: number; yaw: number } {
    const p = this.coachPerson?.group.position;
    const yaw = this.coachPerson?.group.rotation.y ?? 0;
    return {
      room: this.currentRoomId,
      x: p ? Math.round(p.x * 100) / 100 : 0,
      z: p ? Math.round(p.z * 100) / 100 : 0,
      yaw: Math.round(yaw * 100) / 100,
    };
  }

  public restoreLocation(loc: { room: string; x: number; z: number; yaw: number }) {
    // Saves from before the town was removed may name 'home' or 'town': start those outside the club.
    const room = (loc.room in ROOM_DEFINITIONS ? loc.room : 'exterior') as RoomId;
    this.loadRoom(room, [loc.x, 0, loc.z], loc.yaw);
    if (this.coachPerson) this.coachPerson.group.visible = true;
    this.camYaw = loc.yaw + Math.PI;
    this.camPitch = 0.14;
    this.snapFollow = true;
  }

  /**
   * Matchday Team Bus Arrival (docs/design/exterior/CONCEPT-FRONT-BACK.md §4.4):
   * Front Plaza sweep -> Gatehouse boom lift -> Team Bus drive-in -> Squad disembark -> playable outside Players' Entrance.
   * Press Space or Esc at any point to skip straight to handover outside the Players' Entrance.
   */
  public playMatchdayBusArrival(still = false) {
    this.walkController.cancel();
    this.timeOfDayController.setBeat('matchday', true);
    this.loadRoom('exterior');
    const gModel = this.groundsModel();
    // An away day: the bus leaves from here instead of bringing the squad in.
    const host = this.awayHost();
    if (host) {
      this.playAwayDeparture(host);
      // Already on the road today (a reload after boarding): straight back to their dressing room.
      if (this.lastGameState?.travelledMd === this.lastGameState?.matchday) this.arriveAway();
      return;
    }
    this.awayDeparture = null;
    gModel?.teamBus.stopBoarding();
    gModel?.teamBus.setDestination(null);
    // Auto-Skip Repeat Cutscenes: once seen, the bus is simply parked when you arrive.
    let seen = false;
    try {
      seen = localStorage.getItem(BUS_SEEN_KEY) === '1';
      localStorage.setItem(BUS_SEEN_KEY, '1');
    } catch {
      /* private mode: always play */
    }
    if (still || (seen && this.autoSkipCutscenes)) {
      this.busArrival = null;
      gModel?.teamBus.snapParked();
      this.finishBusArrivalHandover();
      return;
    }
    if (this.coachPerson) this.coachPerson.group.visible = false;
    if (document.pointerLockElement) document.exitPointerLock();
    this.clearKeys();
    this.busArrival = { t: 0, dur: 9.2, startedBus: false };
    this.onInteractionPromptChange?.(null);
    this.currentPrompt = null;
    this.stewardMsgTimer = 9.5;
    this.onStewardBanner?.('Matchday Team Bus Arrival · Press Space or Esc to skip');
  }

  /** The club hosting today's match when he is the away side (matchday only), else null. */
  private awayHost(): import('../core/types').Club | null {
    const gs = this.lastGameState;
    if (!gs) return null;
    const next = gs.fixtures
      .filter((f) => !f.result && (f.homeId === gs.userClubId || f.awayId === gs.userClubId))
      .sort((a, b) => a.matchday - b.matchday)[0];
    if (!next || next.awayId !== gs.userClubId) return null;
    return gs.clubs[next.homeId] ?? null;
  }

  /** Away day: which ground the bus is taking them to, while it waits for him at the door. */
  private awayDeparture: { host: import('../core/types').Club } | null = null;

  /**
   * Away day (playtest critique 18 Dec): the bus waits in the Team Coach Bay with the destination on its LED, the squad
   * files out of the Players' Entrance and onto it in their tracksuits, and he boards last at the door (E).
   */
  private playAwayDeparture(host: import('../core/types').Club) {
    const gModel = this.groundsModel();
    this.busArrival = null;
    this.awayDeparture = { host };
    gModel?.teamBus.setDestination(`AWAY  ·  ${host.shortName.toUpperCase()}`);
    gModel?.teamBus.startBoarding();
    const coach = this.coachPerson;
    if (coach) {
      coach.group.visible = true;
      coach.group.position.set(20.2, 0, -1.6);
      coach.group.rotation.y = Math.atan2(28.5 - 20.2, -3.5 - -1.6);
      this.peopleManager.playClip('coach', 'Idle');
    }
    // Behind him, looking past him to the bus and the squad filing on.
    this.camYaw = Math.atan2(28.5 - 20.2, -3.5 - -1.6) + Math.PI;
    this.camPitch = 0.15;
    this.snapFollow = true;
    this.stewardMsgTimer = 10;
    this.onStewardBanner?.(`Away at ${host.stadium.name} today. The squad are boarding: get on the bus at the door (E).`);
  }

  /** He has boarded (after the travel card): the visitors' dressing room at their ground. */
  public arriveAway() {
    const dep = this.awayDeparture;
    this.awayDeparture = null;
    this.groundsModel()?.teamBus.stopBoarding();
    if (!this.coachPerson) return;
    this.loadRoom('dressing', [3.7, 0, 4.5], 0.12);
    this.peopleManager.playClip('coach', 'Idle');
    this.coachPerson.group.visible = true;
    this.stewardMsgTimer = 8;
    this.onStewardBanner?.(
      dep ? `The visitors' dressing room · ${dep.host.stadium.name}` : `The visitors' dressing room`,
    );
  }

  /**
   * The team talk (playtest 18 Dec, brief §4.1): the coach at the front of the dressing room, the XI and the bench
   * seated at their lockers. Two shots: past the squad onto him as he speaks (the line as a caption), then over his
   * shoulder onto them as it lands: heads up and nods when it goes well, heads down when it doesn't. Space/Esc skips.
   */
  public playTeamTalk(line: string, mood: number, done?: () => void) {
    if (this.title || !this.coachPerson) {
      done?.();
      return;
    }
    if (this.busArrival) this.skipBusArrival();
    if (this.isFocused) this.exitFocus();
    this.exitFrom = null;
    this.loadRoom('dressing', [3.7, 0, 4.5], 0.12);
    this.peopleManager.playClip('coach', 'Idle');
    this.coachPerson.group.visible = true;
    if (document.pointerLockElement) document.exitPointerLock();
    this.clearKeys();
    this.teamTalk = { t: 0, dur: 9.5, line, mood, gestureT: 0, done: done ?? null };
    this.squadPeople?.startTeamTalk(this.coachPerson.group.position, mood);
    this.setPrompt(null);
    this.stewardMsgTimer = 0;
    this.onStewardBanner?.(line ? `“${line}”` : null);
  }

  public skipTeamTalk() {
    if (!this.teamTalk) return;
    this.teamTalk.t = this.teamTalk.dur;
  }

  private stepTeamTalk(dt: number) {
    const tk = this.teamTalk;
    const coach = this.coachPerson;
    if (!tk || !coach) return;
    tk.t += dt;
    // He talks with his hands while the line runs.
    tk.gestureT -= dt;
    if (tk.t < 5 && tk.gestureT <= 0 && coach.motion?.playGesture('TalkOpen')) tk.gestureT = 3.2;
    const c = coach.group.position;
    if (tk.t < 5) {
      // Past the squad onto him: from the back corner of the room, at a seated man's eye height, drifting in.
      const u = easeInOut(Math.min(1, tk.t / 5));
      this.camera.position.set(
        THREE.MathUtils.lerp(6.3, 5.7, u),
        1.42,
        THREE.MathUtils.lerp(9.9, 9.1, u),
      );
      this.camera.lookAt(c.x, 1.42, c.z);
      this.camera.fov = 44;
    } else if (tk.t < tk.dur) {
      // Over his shoulder onto them as it lands.
      if (tk.t - dt < 5) this.onStewardBanner?.(this.talkAnswer(tk.mood));
      const u = easeInOut(Math.min(1, (tk.t - 5) / (tk.dur - 5)));
      this.camera.position.set(c.x - 0.55, 1.78, c.z - 1.05 - 0.25 * u);
      this.camera.lookAt(THREE.MathUtils.lerp(3.6, 4.2, u), 0.95, 9.0);
      this.camera.fov = 52;
    } else {
      this.teamTalk = null;
      this.squadPeople?.endTeamTalk();
      this.onStewardBanner?.(null);
      this.camYaw = coach.group.rotation.y + Math.PI;
      this.snapFollow = true;
      this.camera.fov = ROOM_FOLLOW_FOV;
      this.camera.updateProjectionMatrix();
      tk.done?.();
      return;
    }
    this.camera.updateProjectionMatrix();
  }

  /** How the squad takes it, in a few words for the caption. */
  private talkAnswer(mood: number): string {
    if (mood >= 3) return 'The room is up: nods all round.';
    if (mood > 0.5) return 'Heads up. They’re with you.';
    if (mood >= -0.5) return 'A few nods. Quiet focus.';
    return 'Heads go down. It didn’t land.';
  }

  public skipBusArrival() {
    if (!this.busArrival) return;
    this.busArrival = null;
    this.groundsModel()?.teamBus.snapParked();
    this.finishBusArrivalHandover();
  }

  /** Start a door pass when he walks into one of the WALK_DOORS (heading through it, near its middle). */
  private checkDoorPass() {
    if (this.passCooldown > 0) return;
    if (!this.coachPerson || this.doorPass || this.title || this.busArrival || this.teamTalk) return;
    if (this.seated || this.sitTween || this.isFocused || this.walkController.isWalking()) return;
    if (this.moveIntent.lengthSq() < 0.01) return;
    const def = ROOM_DEFINITIONS[this.currentRoomId];
    if (!def) return;
    const pos = this.coachPerson.group.position;
    const intent = this.moveIntent.clone().normalize();
    for (const spot of def.hotspots) {
      const door = WALK_DOORS[spot.id];
      if (!door) continue;
      const along = (pos.x - door.at[0]) * door.dir[0] + (pos.z - door.at[1]) * door.dir[1];
      const across = Math.abs((pos.x - door.at[0]) * door.dir[1] - (pos.z - door.at[1]) * door.dir[0]);
      const heading = intent.x * door.dir[0] + intent.z * door.dir[1];
      if (along > -1.4 && along < 0.2 && across < door.half && heading > 0.55) {
        this.doorPass = { id: spot.id, phase: 'out', t: 0 };
        void audioEngine.playSfx('door_open', { volume: 0.7 });
        this.coachVel.set(0, 0, 0);
        this.setPrompt(null);
        if (document.pointerLockElement) document.exitPointerLock();
        return;
      }
    }
  }

  /**
   * His footsteps, one per stride from the distance he really covers (walks, runs, room walks, door passes): leather
   * on the hard floors indoors, on paving outside. Longer, louder strides as he speeds up; none while seated.
   */
  private updateFootsteps(dt: number) {
    const coach = this.coachPerson;
    if (!coach || dt <= 0) return;
    const p = coach.group.position;
    const dx = p.x - this.stepFrom.x;
    const dz = p.z - this.stepFrom.z;
    this.stepFrom.copy(p);
    const d = Math.hypot(dx, dz);
    // A jump (a room load, a snap to a seat) is not walking.
    if (d > 0.6 || this.seated || this.sitTween) {
      this.stepAcc = 0;
      return;
    }
    const speed = d / dt;
    if (speed < 0.25) {
      this.stepAcc = Math.min(this.stepAcc, 0.3);
      return;
    }
    this.stepAcc += d;
    const stride = 0.62 + Math.min(speed, 4) * 0.17;
    if (this.stepAcc >= stride) {
      this.stepAcc -= stride;
      const outside = this.currentRoomId === 'exterior' || this.currentRoomId === 'training' || this.currentRoomId === 'tunnel';
      void audioEngine.playSfx(outside ? 'footstep_out' : 'footstep', {
        volume: 0.22 + Math.min(speed / 3.4, 1) * 0.2,
      });
    }
  }

  private veil(opacity: number) {
    if (!this.passVeil) {
      const v = document.createElement('div');
      v.style.cssText = 'position:fixed;inset:0;background:#05070b;pointer-events:none;opacity:0;z-index:55';
      this.container.appendChild(v);
      this.passVeil = v;
    }
    this.passVeil.style.opacity = String(opacity);
  }

  private updateDoorPass(dt: number) {
    if (!this.doorPass) {
      this.passCooldown = Math.max(0, this.passCooldown - dt);
      this.checkDoorPass();
      return;
    }
    const pass = this.doorPass;
    const door = WALK_DOORS[pass.id]!;
    const coach = this.coachPerson;
    if (!coach) {
      this.doorPass = null;
      this.veil(0);
      return;
    }
    pass.t += dt;
    const ease = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b);
    if (pass.phase === 'out') {
      // Square up to the door and walk through it at an easy pace (it has swung open for him: groundsModel).
      const yaw = Math.atan2(door.dir[0], door.dir[1]);
      let d = yaw - coach.group.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      coach.group.rotation.y += d * (1 - Math.exp(-10 * dt));
      const speed = 1.35;
      coach.group.position.x += door.dir[0] * speed * dt;
      coach.group.position.z += door.dir[1] * speed * dt;
      // Drift to the door's middle line so he goes through the opening, not the frame.
      const across = (coach.group.position.x - door.at[0]) * door.dir[1] - (coach.group.position.z - door.at[1]) * door.dir[0];
      const k = 1 - Math.exp(-6 * dt);
      coach.group.position.x -= door.dir[1] * across * k;
      coach.group.position.z += door.dir[0] * across * k;
      if (coach.currentClip !== 'Walk') this.peopleManager.playClip('coach', 'Walk');
      this.veil(ease(DOOR_PASS_OUT - 0.35, DOOR_PASS_OUT, pass.t));
      if (pass.t >= DOOR_PASS_OUT) {
        this.loadRoom(door.to, door.spawn, door.yaw);
        this.camYaw = door.camYaw;
        this.camPitch = 0.14;
        this.snapFollow = true;
        this.peopleManager.playClip('coach', 'Walk');
        this.stewardMsgTimer = 2.4;
        this.onStewardBanner?.(door.caption);
        this.doorPass = { id: pass.id, phase: 'in', t: 0 };
      }
      return;
    }
    // Out the other side, still walking, as the picture comes back.
    const f = new THREE.Vector3(Math.sin(door.yaw), 0, Math.cos(door.yaw));
    const step = f.multiplyScalar(1.3 * (1 - ease(0.45, DOOR_PASS_IN, pass.t) * 0.6) * dt);
    const col = this.collisions.get(this.currentRoomId);
    const pos = coach.group.position;
    pos.copy(col ? col.move(pos, step) : pos.add(step));
    this.veil(1 - ease(0.05, 0.45, pass.t));
    if (pass.t >= DOOR_PASS_IN) {
      this.doorPass = null;
      this.veil(0);
      this.passCooldown = 1.2;
      void audioEngine.playSfx('door_close', { volume: 0.5 });
      // Hand back still moving, so a held key carries straight on and a released one eases him to a stop.
      this.coachVel.set(Math.sin(door.yaw), 0, Math.cos(door.yaw)).multiplyScalar(0.8);
    }
  }

  private finishBusArrivalHandover() {
    const coach = this.coachPerson;
    if (coach) {
      coach.group.visible = true;
      // Right outside kerbside Team Bus door facing the Players & Staff Entrance -> Home Dressing Room
      coach.group.position.set(24.2, 0, -3.5);
      coach.group.rotation.y = Math.atan2(18.5 - 24.2, -0.75 - -3.5);
      this.peopleManager.playClip('coach', 'Idle');
    }
    this.camYaw = Math.PI * 0.62;
    this.camPitch = 0.15;
    this.snapFollow = true;
    this.onInteractionPromptChange?.(null);
    this.currentPrompt = null;
    this.stewardMsgTimer = 0;
    this.onStewardBanner?.(null);
  }

  private groundsModel(): GroundsModel | null {
    const g = this.loadedRooms.get('exterior') ?? this.loadedRooms.get('training');
    return g?.userData.modelReady ? (g.userData.model as GroundsModel) : null;
  }

  private activeClubForLook(): TitleClub {
    const gs = this.lastGameState;
    const c = gs ? gs.clubs[gs.userClubId] : null;
    if (c) {
      return {
        id: c.id,
        code: c.shortName.slice(0, 3).toUpperCase(),
        primary: c.colors.primary,
        secondary: c.colors.secondary,
      };
    }
    const def = CLUBS_DATA[0]!;
    return {
      id: def.id,
      code: def.shortName.slice(0, 3).toUpperCase(),
      primary: def.colors.primary,
      secondary: def.colors.secondary,
    };
  }

  /** Keep floodlit sky, wet puddles, crest, gulls and Front Plaza fans active when walking outdoors on Matchday. */
  private syncExteriorNightLook(beat: TimeOfDayBeat) {
    if (this.title) return;
    const outdoors = this.currentRoomId === 'exterior' || this.currentRoomId === 'training';
    const want = outdoors && beat === 'matchday';
    if (want && !this.exteriorNightActive) {
      const grp = this.loadedRooms.get(this.currentRoomId);
      if (grp?.userData.modelReady) {
        this.titleLook ??= new TitleLook(this.scene, this.camera, {
          sun: this.sun,
          ambient: this.ambient,
        });
        this.titleLook.enable(grp, this.activeClubForLook(), this.camera.position);
        this.exteriorNightActive = true;
      }
    } else if (!want && this.exteriorNightActive) {
      this.titleLook?.disable();
      this.exteriorNightActive = false;
    }
  }

  /** One frame of the 4-phase Matchday Team Bus arrival camera & bus trigger. */
  private stepBusArrival(dt: number) {
    const a = this.busArrival;
    if (!a) return;
    a.t += dt;
    const gm = this.groundsModel();
    if (!a.startedBus && a.t >= 2.2 && gm) {
      a.startedBus = true;
      gm.teamBus.startArrival();
    }
    const busPos = gm
      ? gm.teamBus.getPosition(new THREE.Vector3())
      : new THREE.Vector3(34, 0, -5.5);
    if (a.t < 2.6) {
      // Phase 1: Establishing sweep across the floodlit Front Plaza east toward the Security Gatehouse
      const u = easeInOut(a.t / 2.6);
      this.camera.position.lerpVectors(
        new THREE.Vector3(-32, 3.2, -32),
        new THREE.Vector3(10, 4.6, -28),
        u,
      );
      const look = new THREE.Vector3().lerpVectors(
        new THREE.Vector3(-16, 7.2, -11.5),
        new THREE.Vector3(16, 1.8, -26),
        u,
      );
      this.camera.lookAt(look);
      this.camera.fov = THREE.MathUtils.lerp(50, 52, u);
    } else if (a.t < 7.2) {
      // Phase 2: Wide 3/4 tracking shot as the Team Bus rolls through the raised boom barrier into the Team Coach Bay
      const u = easeInOut((a.t - 2.6) / 4.6);
      this.camera.position.lerpVectors(
        new THREE.Vector3(19.5, 4.2, -16.5),
        new THREE.Vector3(21.5, 2.6, -12.8),
        u,
      );
      this.camera.lookAt(busPos.x - 1.2, 1.85, busPos.z);
      this.camera.fov = 52;
    } else if (a.t < a.dur) {
      // Phase 3: Frame front-right corner of parked Team Bus (amber LED, livery, kerbside disembark, autograph crowd)
      const u = easeInOut((a.t - 7.2) / (a.dur - 7.2));
      this.camera.position.lerpVectors(
        new THREE.Vector3(21.5, 2.6, -12.8),
        new THREE.Vector3(22.8, 2.2, -9.2),
        u,
      );
      const look = new THREE.Vector3().lerpVectors(
        new THREE.Vector3(31.0, 1.7, -5.5),
        new THREE.Vector3(26.5, 1.5, -4.5),
        u,
      );
      this.camera.lookAt(look);
      this.camera.fov = THREE.MathUtils.lerp(52, ROOM_FOLLOW_FOV, u);
    } else {
      this.busArrival = null;
      this.finishBusArrivalHandover();
      return;
    }
    this.camera.updateProjectionMatrix();
  }

  /** Stop drawing (a full-screen 2D screen covers the club); loading and the warm-up go on. */
  public setPaused(paused: boolean) {
    this.paused = paused;
    if (!paused) this.lastTime = performance.now();
  }

  /** The drifting title shot at `t` seconds: about half a degree a second of yaw, a metre of rise and fall. */
  private titlePose(t: number, cam: THREE.PerspectiveCamera) {
    const yaw = 0.075 * Math.sin((t / 95) * Math.PI * 2);
    const shot = this.titleShot;
    const off = shot.pos.clone().sub(shot.look);
    off.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    cam.position.copy(shot.look).add(off);
    cam.position.y += 0.45 * Math.sin((t / 70) * Math.PI * 2 + 1.1);
    cam.position.z += 0.8 * Math.sin((t / 120) * Math.PI * 2);
    cam.fov = shot.fov;
    cam.lookAt(shot.look);
    cam.updateProjectionMatrix();
  }

  /** One title frame: the drift, or the fly-in to the doors. */
  private titleCamera(dt: number) {
    const ti = this.title!;
    if (!ti.still) ti.t += dt;
    if (!ti.fly) {
      this.titlePose(ti.t, this.camera);
      return;
    }
    const f = ti.fly;
    f.t = Math.min(1, f.t + dt / TITLE_FLY_SECONDS);
    // Slow away, then a long glide that settles at the glass.
    const u = f.t < 0.5 ? 4 * f.t ** 3 : 1 - (-2 * f.t + 2) ** 3 / 2;
    const look = new THREE.PerspectiveCamera();
    look.position.copy(TITLE_DOOR.pos);
    look.lookAt(TITLE_DOOR.look);
    // A sweeping arc east around the stand's corner from Front Plaza into Back Compound.
    const mid = new THREE.Vector3(12, 4.8, -26);
    const p1 = new THREE.Vector3().lerpVectors(f.from.position, mid, u);
    const p2 = new THREE.Vector3().lerpVectors(mid, TITLE_DOOR.pos, u);
    this.camera.position.lerpVectors(p1, p2, u);
    this.camera.quaternion.slerpQuaternions(f.from.quaternion, look.quaternion, u);
    this.camera.fov = THREE.MathUtils.lerp(f.from.fov, TITLE_DOOR.fov, u);
    this.camera.updateProjectionMatrix();
    if (f.t >= 1 && f.resolve) {
      const done = f.resolve;
      f.resolve = () => {};
      done();
    }
  }

  public setOnHotspotClick(callback: (hotspotId: string, screen?: string) => void) {
    this.onHotspotClick = callback;
  }

  public setOnInteractionPromptChange(callback: (prompt: string | null) => void) {
    this.onInteractionPromptChange = callback;
  }

  public setOnFreeRoamChange(callback: (roaming: boolean) => void) {
    this.onFreeRoamChange = callback;
  }

  public setOnFocusChange(callback: (focused: boolean, hotspot: Hotspot | null) => void) {
    this.onFocusChange = callback;
  }

  public setOnTableSettled(callback: (settled: boolean) => void) {
    this.onTableSettled = callback;
  }

  public setOnSurfaceInfo(callback: (info: { aspect: number; laid: boolean } | null) => void) {
    this.onSurfaceInfo = callback;
  }

  /** Where the live panel sits on screen (CSS px). The camera lays the surface exactly there. */
  public setTableRect(rect: ScreenRect | null) {
    this.tableRect = rect;
    if (rect && this.isTableFocus()) this.surfaceManager.setTableBoardWidth(rect.w);
  }

  private isTableFocus(): boolean {
    return this.isFocused && this.focusHotspot?.surfaceId === 'screen_table';
  }

  private isAngled3DFocus(): 'tactics3d' | 'training3d' | 'squad3d' | null {
    if (!this.isFocused) return null;
    const id = this.focusHotspot?.surfaceId;
    if (id === 'screen_table' && this.tactics3DMode) return 'tactics3d';
    if (id === 'screen_week_board') return 'training3d';
    if (id === 'screen_squad_board') return 'squad3d';
    return null;
  }

  public setTactics3DMode(on: boolean) {
    if (this.tactics3DMode === on) return;
    this.tactics3DMode = on;
    this.surfaceManager.setTable3DVisible(on);
    if (this.isTableFocus()) {
      this.focusFrom = this.currentPose();
      this.focusLerp = 0;
      this.setTableSettled(false);
    }
  }

  public getTactics3DLabels(): ProjectedPawnLabel[] {
    if (!this.isTableFocus() || !this.tactics3DMode) return [];
    const r = this.renderer.domElement.getBoundingClientRect();
    if (r.width < 10 || r.height < 10) return [];
    return this.surfaceManager.tactics3D.getProjectedLabels(this.camera, r.width, r.height);
  }

  public setSquadShowcasePlayer(playerId: string | null) {
    this.showcasePlayerId = playerId;
    const dressing = this.loadedRooms.get('dressing')?.userData.model as DressingModel | undefined;
    dressing?.setSquadShowcase(this.isAngled3DFocus() === 'squad3d', playerId);
  }

  /** Computes the live angled 3D camera pose for Tactics 3D, Training 3D pitch, or Squad 3D showcase. */
  private angled3DPose(): CameraPose | null {
    const mode = this.isAngled3DFocus();
    if (!mode) return null;
    const aspect = this.camera.aspect || 16 / 9;
    const mx = this.mouseNorm.x;
    const my = this.mouseNorm.y;

    if (mode === 'tactics3d') {
      return this.surfaceManager.tactics3D.getAngledCameraPose(mx, my, aspect);
    }
    if (mode === 'training3d') {
      // Sweeping touchline vantage pitched down so the live 3D rondo drill (50, -62) sits cleanly in the open top strip.
      const pos = new THREE.Vector3(41.5 + mx * 0.4, 4.4 + my * 0.2, -53.8);
      const look = new THREE.Vector3(52.5 + mx * 0.3, -4.6 + my * 0.15, -65.0);
      const m = new THREE.Matrix4().lookAt(pos, look, new THREE.Vector3(0, 1, 0));
      return {
        position: pos,
        quaternion: new THREE.Quaternion().setFromRotationMatrix(m),
        fov: 46,
      };
    }
    if (mode === 'squad3d') {
      // Dressing room showcase: the full player at (2.05, 0, 6.2) head-to-boots in the middle of the screen, between
      // the squad list and his file (SquadScreen's three zones), his lockers behind him.
      const pos = new THREE.Vector3(5.2, 1.2 + my * 0.05, 6.2 + mx * 0.09);
      const look = new THREE.Vector3(2.05, 0.92 + my * 0.03, 6.2 + mx * 0.04);
      const m = new THREE.Matrix4().lookAt(pos, look, new THREE.Vector3(0, 1, 0));
      return {
        position: pos,
        quaternion: new THREE.Quaternion().setFromRotationMatrix(m),
        fov: 45,
      };
    }
    return null;
  }

  /** The focused hotspot's surface mesh in the current room, if the room has one. */
  private surfaceMesh(): THREE.Object3D | null {
    const id = this.focusHotspot?.surfaceId;
    if (!this.isFocused || !id) return null;
    return this.loadedRooms.get(this.currentRoomId)?.getObjectByName(id) ?? null;
  }

  /** Tell the panel the focused surface's shape (again once a room's model, and so its mesh, has loaded). */
  private refreshSurfaceInfo() {
    if (!this.isFocused || !this.focusHotspot?.surfaceId) return;
    const angled = this.isAngled3DFocus();
    const mesh = this.surfaceMesh();
    if ((mesh || angled) && this.coachPerson) this.coachPerson.group.visible = false;
    this.hideDeskCat(this.focusHotspot.surfaceId === 'screen_desk');
    if (angled) {
      if (angled === 'squad3d') {
        const dressing = this.loadedRooms.get('dressing')?.userData.model as
          | DressingModel
          | undefined;
        dressing?.setSquadShowcase(true, this.showcasePlayerId);
      }
      this.onSurfaceInfo?.({ aspect: 16 / 10, laid: false });
      return;
    }
    const frame = mesh ? surfaceFrame(mesh, this.surfaceViewer()) : null;
    this.onSurfaceInfo?.(
      frame ? { aspect: frame.width / frame.height, laid: true } : { aspect: 16 / 10, laid: false },
    );
  }

  private isSurfaceFocus(): boolean {
    if (this.isAngled3DFocus()) return false;
    return this.surfaceMesh() !== null;
  }

  /**
   * A point in front of a surface where the viewer stands: the coach's touch point (raised to eye height, so a
   * desk's near edge is the bottom of the image), else the focus view, else the room's centre.
   */
  private surfaceViewer(): THREE.Vector3 {
    const spot = this.focusHotspot;
    if (spot?.touch) return new THREE.Vector3(...spot.touch.point).add(new THREE.Vector3(0, 1, 0));
    if (spot?.focusView) return new THREE.Vector3(...spot.focusView.position);
    const b = ROOM_DEFINITIONS[this.currentRoomId].bounds;
    return new THREE.Vector3((b.min[0] + b.max[0]) / 2, 1.6, (b.min[2] + b.max[2]) / 2);
  }

  /**
   * Open a management screen where it lives (liveSurfaces.ts): walk to its room if needed, then lay it on its
   * surface. Screens without a surface just go to their room.
   */
  public openScreen(screen: string, walksEnabled = true) {
    if (this.teamTalk) return; // the talk scene owns the coach and the camera
    const target = SCREEN_SURFACES[screen];
    this.phoneMode = screen === 'inbox' && target?.surfaceId === 'screen_desk';
    if (!target) {
      this.goToScreen(screen, walksEnabled);
      return;
    }
    const focus = { hotspotId: target.hotspotId, surfaceId: target.surfaceId };
    if (this.currentRoomId === target.room) {
      this.focusSurface(focus);
      return;
    }
    if (this.isFocused) this.exitFocus();
    this.pendingFocus = focus;
    this.goToRoom(target.room, walksEnabled);
  }

  private focusSurface(f: { hotspotId: string; surfaceId: string }) {
    const def = ROOM_DEFINITIONS[this.currentRoomId];
    const known = def?.hotspots.find((h) => h.id === f.hotspotId);
    // A screen whose hotspot isn't in the room yet still opens: a stand-in hotspot on the room's main shot.
    const spot: Hotspot = known
      ? { ...known, surfaceId: f.surfaceId }
      : {
          id: f.hotspotId,
          name: def?.name ?? f.hotspotId,
          position: def ? (def.cameraRail.target as Hotspot['position']) : [0, 1, 0],
          radius: 1,
          room: this.currentRoomId,
          surfaceId: f.surfaceId,
          focusView: def
            ? {
                position: def.cameraRail.position,
                target: def.cameraRail.target,
                fov: def.cameraRail.fov,
              }
            : undefined,
        };
    if (
      this.isFocused &&
      this.focusHotspot?.id === spot.id &&
      this.focusHotspot?.surfaceId === spot.surfaceId
    ) {
      return;
    }
    this.enterFocus(spot);
  }

  /**
   * The remote beside the wall TV (playtest 18 Dec, brief §5): it rises into view at the right of the screen when
   * the coach settles on the TV, tilted toward him; its buttons change the channel (the League screen listens for
   * 'tv:channel'). Kept in the scene at zero scale once loaded, so its shaders are built before it is first seen.
   */
  private updateTvRemote(dt: number) {
    const want = this.isFocused && this.focusHotspot?.id === 'wall_tv' && this.tableSettled;
    if (want && !this.tvRemoteLoad) {
      this.tvRemoteLoad = loadModelAsset('models/office/tv_remote.glb')
        .then((g) => {
          if (!g) return;
          const root = new THREE.Group();
          root.name = 'tv_remote';
          const model = g.scene;
          model.traverse((o) => {
            const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
            // Not lost in the room's shade so close to the lens: a faint lift on the body, the labels lit.
            if (m && 'emissive' in m && !m.name.startsWith('RemoteLabel') && !m.name.startsWith('Led')) {
              m.emissive = m.color.clone().multiplyScalar(0.35);
              m.emissiveIntensity = 1;
            }
            (o as THREE.Mesh).frustumCulled = false;
          });
          // Built lying face up (its face +Y, its length along -Z): stood up to face the lens.
          model.rotation.x = Math.PI / 2;
          model.scale.setScalar(0.82);
          root.add(model);
          root.scale.setScalar(0);
          this.scene.add(root);
          this.tvRemote = root;
        })
        .catch(() => undefined);
    }
    const r = this.tvRemote;
    if (!r) return;
    this.tvRemoteShow = THREE.MathUtils.clamp(this.tvRemoteShow + (want ? dt / 0.35 : -dt / 0.2), 0, 1);
    const k = this.tvRemoteShow * this.tvRemoteShow * (3 - 2 * this.tvRemoteShow);
    r.visible = true;
    r.scale.setScalar(k < 0.001 ? 0 : 1);
    if (k < 0.001) return;
    // Bottom right of the view, outside the TV's picture: 0.5 m in front of the lens, rising up as it appears.
    const cam = this.camera;
    const halfH = 0.5 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const halfW = halfH * cam.aspect;
    const local = new THREE.Vector3(halfW * 0.86, -halfH * 0.18 - (1 - k) * halfH, -0.5);
    r.position.copy(local.applyQuaternion(cam.quaternion).add(cam.position));
    r.quaternion
      .copy(cam.quaternion)
      .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.18, -0.3, 0.1)));
    // A pressed button sinks for a moment.
    const p = this.tvRemotePress;
    if (p) {
      p.t -= dt;
      p.mesh.position.z = p.z - (p.t > 0 ? 0.0012 : 0);
      if (p.t <= 0) this.tvRemotePress = null;
    }
  }

  /**
   * The coach's phone (models/office/smartphone.glb) held up in front of the lens while the inbox is open at the desk:
   * placed every frame so its display lies exactly under the inbox panel (SurfacePanel's phone variant), rising
   * into view as the panel fades in.
   */
  private updatePhone(dt: number) {
    const want = this.phoneMode && this.isFocused && this.tableSettled && !!this.tableRect;
    if (want && !this.phoneLoad) {
      this.phoneLoad = loadModelAsset('models/office/smartphone.glb')
        .then((g) => {
          if (!g) return;
          const root = new THREE.Group();
          root.name = 'coach_phone';
          const model = g.scene;
          model.traverse((o) => {
            const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
            if (m && 'emissive' in m) {
              m.emissive = m.color.clone().multiplyScalar(0.3);
              m.emissiveIntensity = 1;
            }
            (o as THREE.Mesh).frustumCulled = false;
          });
          // Built lying face up: stood up to face the lens, then moved so the display's centre is the origin.
          model.rotation.x = Math.PI / 2;
          model.updateMatrixWorld(true);
          const screen = model.getObjectByName('phone_screen');
          const c = new THREE.Vector3();
          if (screen) new THREE.Box3().setFromObject(screen).getCenter(c);
          model.position.set(-c.x, -c.y, -c.z);
          root.add(model);
          root.scale.setScalar(0);
          this.scene.add(root);
          this.phone = root;
        })
        .catch(() => undefined);
    }
    const ph = this.phone;
    if (!ph) return;
    this.phoneShow = THREE.MathUtils.clamp(this.phoneShow + (want ? dt / 0.22 : -dt / 0.16), 0, 1);
    const k = this.phoneShow * this.phoneShow * (3 - 2 * this.phoneShow);
    const rect = this.tableRect;
    if (k < 0.001 || !rect) {
      ph.scale.setScalar(0);
      return;
    }
    const cam = this.camera;
    const vw = this.container.clientWidth;
    const vh = this.container.clientHeight;
    const d = 0.35;
    const wpp = (2 * d * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))) / Math.max(1, vh);
    const rise = (1 - k) * 60; // px, up into place as the panel fades in
    const cx = rect.x + rect.w / 2 - vw / 2;
    const cy = rect.y + rect.h / 2 + rise - vh / 2;
    ph.scale.setScalar((rect.h * wpp) / 0.148);
    ph.position.copy(new THREE.Vector3(cx * wpp, -cy * wpp, -d).applyQuaternion(cam.quaternion).add(cam.position));
    ph.quaternion.copy(cam.quaternion);
  }

  /** A click on the remote: true when it hit a button (the channel changes, the button sinks). */
  private tvRemoteClick(x: number, y: number): boolean {
    const r = this.tvRemote;
    if (!r || this.tvRemoteShow < 0.9) return false;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((x - rect.left) / rect.width) * 2 - 1,
      -((y - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = this.raycaster.intersectObject(r, true)[0];
    if (!hit) return false;
    let o: THREE.Object3D | null = hit.object;
    while (o && !/^(btn_|key_)/.test(o.name)) o = o.parent;
    if (!o) return true; // the body: swallow the click
    if (this.tvRemotePress) this.tvRemotePress.mesh.position.z = this.tvRemotePress.z;
    this.tvRemotePress = { mesh: o, t: 0.14, z: o.position.z };
    const ch = o.name.match(/^btn_ch(\d)$/);
    const detail = ch ? Number(ch[1]) : o.name === 'btn_up' ? 'next' : o.name === 'btn_down' ? 'prev' : null;
    if (detail !== null) window.dispatchEvent(new CustomEvent('tv:channel', { detail }));
    if (o.name === 'btn_power') this.exitFocus();
    return true;
  }

  private setTableSettled(v: boolean) {
    if (this.tableSettled === v) return;
    this.tableSettled = v;
    this.onTableSettled?.(v);
  }

  private currentPose(): CameraPose {
    return {
      position: this.camera.position.clone(),
      quaternion: this.camera.quaternion.clone(),
      fov: this.camera.fov,
    };
  }

  public enterFocus(hotspot: Hotspot) {
    let view = hotspot.focusView;
    if (!view) {
      // No authored shot: stand 2.4 m back from the hotspot toward the room's centre, at eye height.
      const b = ROOM_DEFINITIONS[this.currentRoomId].bounds;
      const c = new THREE.Vector3((b.min[0] + b.max[0]) / 2, 1.6, (b.min[2] + b.max[2]) / 2);
      const p = new THREE.Vector3(...hotspot.position);
      const dir = c.clone().sub(p).setY(0).normalize();
      const pos = p.clone().addScaledVector(dir, 2.4).setY(1.6);
      view = { position: [pos.x, pos.y, pos.z], target: hotspot.position, fov: 45 };
    }
    this.focusTarget = view;
    this.focusHotspot = hotspot;
    this.isFocused = true;
    this.focusLerp = 0;
    this.focusFrom = this.currentPose();
    this.setTableSettled(false);
    // On a live surface or angled 3D view the camera is the coach's eyes: hide him so his head isn't in the shot.
    const mesh = this.surfaceMesh();
    const angled = this.isAngled3DFocus();
    if ((mesh || angled) && this.coachPerson) this.coachPerson.group.visible = false;
    this.hideDeskCat(hotspot.surfaceId === 'screen_desk');
    if (angled === 'squad3d') {
      const dressing = this.loadedRooms.get('dressing')?.userData.model as
        | DressingModel
        | undefined;
      dressing?.setSquadShowcase(true, this.showcasePlayerId);
    }
    this.surfaceManager.setTable3DVisible(
      !(hotspot.surfaceId === 'screen_table' && !this.tactics3DMode),
    );
    this.refreshSurfaceInfo();
    if (document.pointerLockElement) document.exitPointerLock();
    this.clearKeys();
    if (this.onFocusChange) this.onFocusChange(true, hotspot);
  }

  /**
   * The office cat sleeps on the desk beside the tablet. In the top-down tablet shot it sits right under the lens
   * and reads as a dark blob in the corner, so it steps out of that one shot and is back when he leaves the desk.
   */
  private hideDeskCat(hide: boolean) {
    const cat = this.loadedRooms.get('office')?.getObjectByName('meshy_cat');
    if (cat) cat.visible = !hide;
  }

  /** Focus a hotspot in the current room by id (used by ?focus= for captures). */
  public focusById(hotspotId: string) {
    const spot = ROOM_DEFINITIONS[this.currentRoomId]?.hotspots.find((h) => h.id === hotspotId);
    if (spot) this.enterFocus(spot);
  }

  /** In the trophy cabinet: pick out piece `i` and caption what it is. */
  private cabinetPick(i: number) {
    const cab = this.corridorModel()?.cabinet;
    const it = cab?.select(i);
    this.onStewardBanner?.(
      it ? `${it.title} — ${it.detail}   [← / →] next   [Esc] close` : null,
    );
  }

  public exitFocus() {
    if (this.focusHotspot?.id === 'trophy_cabinet') {
      this.corridorModel()?.cabinet.setOpen(false);
      this.onStewardBanner?.(null);
    }
    // Off the training clipboard he is on the touchline by the week board, watching the session, not back at the
    // side door where a skipped walk left him (playtest 18 Dec, ref 05).
    if (this.isFocused && this.focusHotspot?.id === 'training_clipboard' && this.coachPerson) {
      const c = this.coachPerson.group.position;
      if (Math.hypot(c.x - 35.2, c.z + 45.0) > 4) {
        c.set(35.2, 0, -45.0);
        this.coachPerson.group.rotation.y = Math.atan2(50 - 35.2, -62 + 45.0);
        this.coachVel.set(0, 0, 0);
        this.camYaw = this.coachPerson.group.rotation.y + Math.PI;
      }
    }
    if (this.isFocused) {
      this.exitFrom = this.currentPose();
      this.exitLerp = 0;
    } else if (this.coachPerson) {
      this.coachPerson.group.visible = true;
    }
    this.phoneMode = false;
    this.focusTarget = null;
    this.focusHotspot = null;
    this.isFocused = false;
    this.focusLerp = 0;
    this.setTableSettled(false);
    this.onSurfaceInfo?.(null);
    this.hideDeskCat(false);
    const dressing = this.loadedRooms.get('dressing')?.userData.model as DressingModel | undefined;
    dressing?.setSquadShowcase(false);
    this.surfaceManager.setTable3DVisible(true);
    if (!this.exitFrom && this.coachPerson) this.coachPerson.group.visible = true;
    if (this.onFocusChange) this.onFocusChange(false, null);
  }

  public setFreeRoam(roaming: boolean) {
    this.isFreeRoam = roaming;
    if (this.onFreeRoamChange) {
      this.onFreeRoamChange(roaming);
    }
  }

  /** A room's group, built (and its model loading) if it isn't yet; `userData.modelReady` once its model is in. */
  private roomGroup(roomId: RoomId): THREE.Group {
    // The training ground is part of grounds.glb: one group, one model, one set of collisions with the exterior
    // (a second copy loaded late, with a box floor 9 cm above the field and no collisions, stalled him at the gate).
    if (roomId === 'training') {
      const ext = this.roomGroup('exterior');
      this.loadedRooms.set('training', ext);
      return ext;
    }
    let g = this.loadedRooms.get(roomId);
    if (!g) {
      g = buildRoomMesh(roomId);
      LightPool.adopt(g); // the box room's lights, until its model replaces them
      g.visible = false;
      this.loadedRooms.set(roomId, g);
      this.scene.add(g);
      const model = g.userData.model as RoomModelLike | undefined;
      g.userData.modelReady = !model;
      const grp = g;
      const id = roomId;
      if (model)
        void model.ready.then(() => {
          grp.userData.modelReady = true;
          LightPool.adopt(grp);
          this.assignClip(id);
        });
    }
    return g;
  }

  /**
   * Get the whole club ready before he walks in (docs/WIP-club-build.md §7), behind the loading screen: every room's
   * model in (fetched from the title screen on, clubAssets.ts), its textures onto the graphics card, its collisions
   * built, and the shaders for each room and each set of rooms seen together through doorways (their programs depend
   * on how many lights are on). After this nothing loads, uploads or compiles mid-game.
   */
  private warmth = 0;
  private warmStarted = false;
  private onWarm?: (fraction: number) => void;
  public setOnWarmProgress(cb: (fraction: number) => void) {
    this.onWarm = cb;
    cb(this.warmth);
  }
  private setWarmth(f: number) {
    this.warmth = f;
    this.onWarm?.(f);
  }

  /** Begin club warm-up once (called immediately in club mode, or on leaving the title screen). */
  public startWarmUp() {
    if (this.warmStarted || this.isDisposed) return;
    this.warmStarted = true;
    setTimeout(() => {
      if (!this.isDisposed) void this.warmUp();
    }, 0);
  }

  private async warmUp() {
    // Two-phase priority warm-up:
    // Phase 1 (behind loading screen, ~5-10s): warm ONLY the active room + corridor so the player enters fast.
    // Phase 2 (background): gently warm the remaining rooms one-by-one while the player is already playing
    // (skipping duplicate 'training' since it shares grounds.glb with 'exterior').
    const allRooms: RoomId[] = [
      'exterior',
      'corridor',
      'office',
      'dressing',
      'boardroom',
      'press',
      'tunnel',
    ];
    const startRoom: RoomId = this.currentRoomId === 'training' ? 'exterior' : this.currentRoomId;
    const first: RoomId[] = [...new Set<RoomId>([startRoom, 'corridor'])];
    const rest: RoomId[] = allRooms.filter((r) => !first.includes(r));

    const steps = first.length * 2 + 1;
    let done = 0;
    const tick = () => this.setWarmth(Math.min(0.999, ++done / steps));
    const breathe = (ms = 0) => new Promise((r) => setTimeout(r, ms));
    const uploaded = new Set<THREE.Texture>();
    // The club's people download alongside the rooms; their shaders compile before the curtain lifts.
    const staffReady = (async () => {
      const staff = new StaffPeople(new THREE.Color(clubColors().primary));
      await staff.load();
      if (this.isDisposed) return;
      this.scene.add(staff.group);
      staff.group.traverse((o) => (o.visible = true));
      try {
        await this.renderer.compileAsync(staff.group, this.camera, this.scene);
      } catch {
        /* compiled on first sight instead */
      }
      this.staff = staff;
    })();
    const squadReady = (async () => {
      const squad = new SquadPeople();
      await squad.load();
      if (this.isDisposed) return;
      if (this.lastGameState) squad.applyState(this.lastGameState);
      this.scene.add(squad.group);
      try {
        await this.renderer.compileAsync(squad.group, this.camera, this.scene);
      } catch {
        /* compiled on first sight instead */
      }
      this.squadPeople = squad;
    })();
    void squadReady.catch((e) => console.warn('[club3d] squad people failed:', e));
    const pressReady = (async () => {
      const press = new PressPeople();
      await press.load();
      if (this.isDisposed) return;
      if (this.lastGameState) press.applyState(this.lastGameState);
      press.onAsk = (q) => this.onPressAsk?.(q);
      press.onCaption = (text) => {
        this.onStewardBanner?.(text);
        // Held while the question is asked and answered; cleared by the next one or when they leave.
        this.stewardMsgTimer = text ? 14 : 0;
      };
      this.scene.add(press.group);
      try {
        await this.renderer.compileAsync(press.group, this.camera, this.scene);
      } catch {
        /* compiled on first sight instead */
      }
      this.pressPeople = press;
    })();
    void pressReady.catch((e) => console.warn('[club3d] press people failed:', e));

    const uploadRoom = async (id: RoomId, paced = false) => {
      if (this.isDisposed) return;
      const tUp = import.meta.env.DEV ? perfNow() : 0;
      const g = this.roomGroup(id);
      this.assignClip(id);
      const pendingTex: THREE.Texture[] = [];
      g.traverse((o) => {
        const mats = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (!mats) return;
        for (const m of Array.isArray(mats) ? mats : [mats]) {
          for (const v of Object.values(m)) {
            const t = v as THREE.Texture | null;
            if (t && t.isTexture && !uploaded.has(t)) {
              uploaded.add(t);
              pendingTex.push(t);
            }
          }
        }
      });
      for (let i = 0; i < pendingTex.length; i++) {
        if (this.isDisposed) return;
        this.renderer.initTexture(pendingTex[i]!);
        if (paced && (i + 1) % 6 === 0) await breathe(16);
      }
      if (import.meta.env.DEV) {
        perfRecordSpan('tex-upload', id, tUp, { count: pendingTex.length });
      }
      await this.ensureCollision(id, g, false);
    };

    const warmT0 = import.meta.env.DEV ? perfNow() : 0;
    if (import.meta.env.DEV) {
      perfMark(`warmup:start:${first.join('+')}:title=${Boolean(this.title)}`);
    }

    try {
      // Phase 1: Priority room(s) only — guaranteed to release loading curtain via finally.
      const p1ModelsT0 = import.meta.env.DEV ? perfNow() : 0;
      await Promise.all(
        first.map(async (id) => {
          const model = this.roomGroup(id).userData.model as RoomModelLike | undefined;
          if (model) await model.ready;
          tick();
        }),
      );
      if (import.meta.env.DEV) {
        perfRecordSpan('warmup-p1-models', first.join('+'), p1ModelsT0);
      }
      for (const id of first) {
        await uploadRoom(id);
        tick();
        await breathe(0);
      }

      // Quick shader compile pass for the ready priority room(s) before releasing the loading screen.
      if (!this.isDisposed) {
        for (const id of first) this.surfaceManager.bindToRoom(this.roomGroup(id));
        this.surfaceManager.bindToRoom(this.roomGroup(this.currentRoomId));
        this.compileRooms(first, true);
        await staffReady;
        tick();
      }
    } catch (e) {
      console.warn('[club3d] warm-up phase 1 failed:', e);
    } finally {
      if (import.meta.env.DEV) {
        perfRecordSpan('warmup-phase1-total', first.join('+'), warmT0);
        perfMark('warmup:phase1-end');
      }
      this.setWarmth(1);
    }

    // Phase 2: Quietly warm remaining indoor rooms in the background, yielding while walking so room switches never freeze.
    for (const id of rest) {
      if (this.isDisposed) return;
      await breathe(500);
      while (!this.isDisposed && this.walkController.isWalking()) await breathe(300);
      if (this.isDisposed) return;
      const g = this.roomGroup(id);
      const model = g.userData.model as RoomModelLike | undefined;
      if (model) await model.ready;
      while (!this.isDisposed && this.walkController.isWalking()) await breathe(300);
      await uploadRoom(id, true);
      if (this.lastGameState) model?.applyState?.(this.lastGameState);
      // Its shaders too, as it is seen from the corridor through its door (the freeze walking past a room was this
      // compile happening the first time a door opened). Done while he stands still if he soon does, else anyway.
      for (
        let waited = 0;
        waited < 2500 &&
        !this.isDisposed &&
        (this.walkController.isWalking() || this.coachVel.lengthSq() > 0.01);
        waited += 100
      )
        await breathe(100);
      if (this.isDisposed) return;
      this.surfaceManager.bindToRoom(g);
      this.compileRooms([id, 'corridor']);
    }
    // All club rooms are now uploaded and compiled on this renderer: release CPU-side KTX2 mipmap buffers
    // to trim renderer RAM while keeping GPU textures intact (evictFreedModelCaches handles dispose/remount).
    if (!this.isDisposed) {
      let freed = 0;
      for (const tex of uploaded) {
        if (releaseUploadedTextureCpuData(tex)) freed++;
      }
      if (import.meta.env.DEV) perfMark(`warmup:cpu-textures-freed:${freed}`);
    }
  }

  /** Rooms whose shaders have been built (compileRooms). */
  private compiled = new Set<RoomId>();

  /**
   * Build the shaders for these rooms seen together: draw them once off-screen with everything in them shown and
   * nothing culled (three's compile() ignores clip planes, and the programs depend on them). Textures not yet on
   * the graphics card go up first. `all`: also the grass (behind the loading screen).
   */
  private compileRooms(ids: RoomId[], all = false) {
    if (this.isDisposed) return;
    for (const id of ids) this.assignClip(id);
    const restore: (() => void)[] = [];
    for (const id of ids) {
      const g = this.loadedRooms.get(id);
      if (!g) continue;
      const was = g.visible;
      g.visible = !!g.userData.modelReady;
      restore.push(() => (g.visible = was));
      g.traverse((o) => {
        if (o !== g && !o.visible && !(o as THREE.Light).isLight) {
          o.visible = true;
          restore.push(() => (o.visible = false));
        }
        if (o.frustumCulled) {
          o.frustumCulled = false;
          restore.push(() => (o.frustumCulled = true));
        }
      });
    }
    // Only these rooms: the others hidden for the draw.
    const warmed = new Set(ids.map((id) => this.loadedRooms.get(id)));
    for (const g of new Set(this.loadedRooms.values())) {
      if (warmed.has(g) || !g.visible) continue;
      g.visible = false;
      restore.push(() => (g.visible = true));
    }
    if (all) {
      const grassWas = this.grass.mesh.visible;
      this.grass.mesh.visible = true;
      restore.push(() => (this.grass.mesh.visible = grassWas));
    }
    this.lightPool.update([...this.loadedRooms.values()], this.camera.position);
    const target = new THREE.WebGLRenderTarget(64, 64);
    const tDraw = import.meta.env.DEV ? perfNow() : 0;
    const progsBefore = import.meta.env.DEV ? (this.renderer.info.programs?.length ?? 0) : 0;
    try {
      this.renderer.setRenderTarget(target);
      this.renderer.render(this.scene, this.camera);
      for (const id of ids)
        if (this.loadedRooms.get(id)?.userData.modelReady) this.compiled.add(id);
      if (import.meta.env.DEV) {
        const progsAfter = this.renderer.info.programs?.length ?? 0;
        perfRecordSpan('shader-compile-draw', ids.join('+'), tDraw, {
          programsBefore: progsBefore,
          programsAfter: progsAfter,
          compiled: progsAfter - progsBefore,
        });
      }
    } catch (e) {
      console.warn('[club3d] warm-up draw failed:', e);
    } finally {
      this.renderer.setRenderTarget(null);
      target.dispose();
      restore.forEach((r) => r());
      this.shownKey = '';
    }
  }

  /** Before a door opens onto a room not yet warmed (he is still reaching for the handle): build it now. */
  private ensureCompiled(room: RoomId) {
    if (this.compiled.has(room) || !this.loadedRooms.get(room)?.userData.modelReady) return;
    this.surfaceManager.bindToRoom(this.roomGroup(room));
    this.compileRooms([room, 'corridor']);
  }

  // --- The building: clip planes, what shows, doors -----------------------------------------------------

  private planesFor(roomId: RoomId): THREE.Plane[] {
    let p = this.clipPlanes.get(roomId);
    if (!p) {
      const d = doorwayOf(roomId);
      if (roomId === 'corridor')
        p = [
          new THREE.Plane(new THREE.Vector3(0, 0, -1), NO_CLIP),
          new THREE.Plane(new THREE.Vector3(0, 0, 1), NO_CLIP),
        ];
      else if (d) p = [new THREE.Plane(new THREE.Vector3(0, 0, d.side === 'P' ? 1 : -1), NO_CLIP)];
      else p = [];
      this.clipPlanes.set(roomId, p);
    }
    return p;
  }

  /** Give a room's materials its clip planes (again after it clones a material; the count never changes). */
  private assignClip(roomId: RoomId) {
    const g = this.loadedRooms.get(roomId);
    const planes = this.planesFor(roomId);
    if (!g || !planes.length) return;
    g.traverse((o) => {
      const mats = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!mats) return;
      for (const m of Array.isArray(mats) ? mats : [mats]) {
        if (!m.userData.noClip && m.clippingPlanes !== planes) m.clippingPlanes = planes;
      }
    });
  }

  /** Cut each room at the wall it shares with the corridor, as seen from `view`. */
  private setClip(view: RoomId) {
    const c = corridorClip(view);
    const cp = this.clipPlanes.get('corridor');
    if (cp) {
      cp[0]!.constant = c.pitch; // keeps z < pitch
      cp[1]!.constant = -c.carPark; // keeps z > carPark
    }
    for (const d of DOORWAYS) {
      const p = this.clipPlanes.get(d.room)?.[0];
      if (!p) continue;
      const k = roomClip(d.room, view);
      p.constant = d.side === 'P' ? -k : k;
    }
  }

  private corridorModel(): CorridorModel | null {
    const g = this.loadedRooms.get('corridor');
    return g?.userData.modelReady ? (g.userData.model as CorridorModel) : null;
  }

  /** How far a room's door stands open (the tunnel's arch: always). */
  private openness = (room: RoomId): number => {
    const d = doorwayOf(room);
    if (!d) return 0;
    if (d.arch) return 1;
    return this.corridorModel()?.doorOpenness(room) ?? 0;
  };

  /** The door leaves are solid: the corridor's collisions get them all, each room its own. */
  private attachDoors() {
    const corridor = this.corridorModel();
    if (!corridor) return;
    for (const [room, col] of this.collisions) {
      if (!col || this.doorsAttached.has(room)) continue;
      const leaves =
        room === 'corridor'
          ? corridor.doorLeaves()
          : doorwayOf(room)
            ? corridor.doorLeaves(room)
            : [];
      leaves.forEach((l) => col.addDoorLeaf(l));
      this.doorsAttached.add(room);
    }
  }

  /** He has walked up to a shut door: stop, square up to it, reach for its handle. */
  private beginDoorOp(d: (typeof DOORWAYS)[number], corridor: CorridorModel) {
    const coach = this.coachPerson!;
    const p = coach.group.position;
    const side = doorSide(d, p.z);
    const corridorSide = d.side === 'P' ? side < 0 : side > 0;
    const handle = corridor.doorHandle(d.room, corridorSide, p.x);
    const yaw = coach.group.rotation.y;
    // Which hand: the side of him the handle is on (a person facing +z has +x on their left).
    const hp = handle
      ? handle.getWorldPosition(new THREE.Vector3())
      : new THREE.Vector3(d.x, 1, d.z);
    const left = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const hand = hp.clone().sub(p).dot(left) > 0 ? 'Left' : 'Right';
    // Face through the door (toward -side along z), turned a touch toward the handle.
    const square = side > 0 ? Math.PI : 0;
    const toHandle = Math.atan2(hp.x - p.x, hp.z - p.z);
    const lean = Math.atan2(Math.sin(toHandle - square), Math.cos(toHandle - square));
    const yawTo = square + THREE.MathUtils.clamp(lean, -0.35, 0.35) * 0.5;
    this.doorOp = { room: d.room, t: 0, side, hand, handle, yawFrom: yaw, yawTo };
    // A room not yet warmed builds its shaders now, while he is still reaching (no hitch as the door swings).
    this.ensureCompiled(d.room);
  }

  /** The reach, the push and the let-go (see doorOp). */
  private stepDoorOp(dt: number, corridor: CorridorModel | null) {
    const op = this.doorOp;
    const coach = this.coachPerson;
    if (!op || !coach) return;
    op.t += dt;
    const g = coach.group;
    // Square up to the door over the reach.
    const k = THREE.MathUtils.smoothstep(op.t, 0, DOOR_REACH_S * 0.8);
    const dy = Math.atan2(Math.sin(op.yawTo - op.yawFrom), Math.cos(op.yawTo - op.yawFrom));
    if (op.t <= DOOR_REACH_S) g.rotation.y = op.yawFrom + dy * k;
    // The push: once his hand is on the handle, the door swings away from him.
    if (op.t >= DOOR_REACH_S && !this.doorsOpen.has(op.room)) {
      this.doorsOpen.add(op.room);
      corridor?.setDoorOpen(op.room, true, op.side < 0);
      void audioEngine.playSfx('door_open', { volume: 0.65 });
    }
    // Hand to the handle, riding it as the leaf starts to swing, then letting go.
    const weight =
      THREE.MathUtils.smoothstep(op.t, 0.05, DOOR_REACH_S) *
      (1 -
        THREE.MathUtils.smoothstep(
          op.t,
          DOOR_REACH_S + DOOR_PUSH_S * 0.45,
          DOOR_REACH_S + DOOR_PUSH_S,
        ));
    if (coach.motion && op.handle) {
      const point = op.handle.getWorldPosition(new THREE.Vector3());
      // A hand at arm's length: the handle swings away faster than he follows, so he lets go as it pulls clear.
      coach.motion.grip = { point, hand: op.hand, weight };
    }
    if (op.t >= DOOR_REACH_S + DOOR_PUSH_S) {
      if (coach.motion) coach.motion.grip = null;
      this.doorOp = null;
    }
  }

  /** While he reaches for a handle he stands still (free walking and room walks both wait). */
  private get holdingForDoor(): boolean {
    return !!this.doorOp && this.doorOp.t < DOOR_REACH_S;
  }

  /**
   * Once a frame: the room he is in follows him through doorways, doors open as he comes up to them and shut
   * behind him, and the rooms either side of an open door are drawn, each cut at their shared wall.
   */
  private updateBuilding(dt: number) {
    const coach = this.coachPerson;
    if (!coach) return;
    const p = coach.group.position;
    if (INDOOR.has(this.currentRoomId)) {
      const r = roomAt(ROOM_DEFINITIONS, p.x, p.z, this.currentRoomId);
      if (r !== this.currentRoomId) this.enterRoom(r);
    }
    this.refreshGroundCollision();
    const indoor = INDOOR.has(this.currentRoomId);
    const corridor = this.corridorModel();
    this.stepDoorOp(dt, corridor);
    // The reporters filing out open the press room door themselves and it stays open while they pass.
    const pressOut = !!this.pressPeople?.nearDoor();
    if (pressOut && corridor && !this.doorsOpen.has('press')) {
      this.doorsOpen.add('press');
      corridor.setDoorOpen('press', true, true);
      void audioEngine.playSfx('door_open', { volume: 0.4 });
    }
    for (const d of DOORWAYS) {
      if (d.arch) continue;
      const isOpen = this.doorsOpen.has(d.room);
      if (pressOut && d.room === 'press') continue;
      // He walks up to it and into it: reach for the handle (stepDoorOp opens it once his hand is on it).
      if (
        !isOpen &&
        indoor &&
        !this.doorOp &&
        corridor &&
        this.moveIntent.lengthSq() > 0 &&
        wantsThroughDoor(d, p.x, p.z, this.moveIntent.x, this.moveIntent.z)
      ) {
        this.beginDoorOp(d, corridor);
        continue;
      }
      if (!isOpen || this.doorOp?.room === d.room) continue;
      // Keep the door clear of the follow camera until it has crossed behind him.
      const camera = this.camera.position;
      const crossing =
        this.isFreeRoam &&
        Math.abs(camera.x - d.x) < d.width / 2 &&
        (camera.z - d.z) * (p.z - d.z) <= 0;
      if (!indoor || (!crossing && doorMayShut(d, p.x, p.z))) {
        this.doorsOpen.delete(d.room);
        corridor?.setDoorOpen(d.room, false);
        void audioEngine.playSfx('door_close', { volume: 0.45 });
      }
    }
    this.attachDoors();

    // The camera's room: where it stands, when that is beside his; else his.
    let view = this.currentRoomId;
    if (indoor) {
      const c = this.camera.position;
      const v = roomAt(
        ROOM_DEFINITIONS,
        c.x,
        c.z,
        INDOOR.has(this.viewRoom) ? this.viewRoom : this.currentRoomId,
      );
      if (neighbours(v, this.currentRoomId)) view = v;
    }
    this.viewRoom = view;

    const want = visibleRooms(view, this.currentRoomId, this.openness).filter(
      (r) => !!this.loadedRooms.get(r)?.userData.modelReady,
    );
    // Never a black room: while his room is still loading, keep showing what was there.
    const shown =
      want.includes(this.currentRoomId) || !this.shownRooms.length ? want : this.shownRooms;
    const key = [...shown].sort().join(',');
    if (key !== this.shownKey) {
      this.shownKey = key;
      this.shownRooms = shown;
      // Rooms can share a group (exterior + training): visible if any of its ids is shown.
      const showG = new Set(shown.map((r) => this.loadedRooms.get(r)));
      for (const g of new Set(this.loadedRooms.values())) g.visible = showG.has(g);
      shown.forEach((r) => this.assignClip(r));
    }
    this.setClip(view);
    const tunnel = this.loadedRooms.get('tunnel')?.userData.model as TunnelModel | undefined;
    tunnel?.setCoachZ(p.z);
    tunnel?.showGround(
      this.currentRoomId === 'tunnel' ||
        view === 'tunnel' ||
        (this.currentRoomId === 'corridor' && Math.abs(p.x - 10.5) < 3),
    );

    // Lights: the camera's room in full; a room seen through a door has its lights fade in with the door and no
    // ambient fill (that would brighten the room the camera is in).
    const k = Math.min(1, dt * 5);
    for (const r of shown) {
      let light = 1;
      let ambient = 1;
      if (r !== view) {
        ambient = 0;
        if (r === 'tunnel' || view === 'tunnel') light = 1;
        // The corridor stays drawn behind a shut door (its leaf is the door): keep the leaf lit.
        else light = r === 'corridor' ? Math.max(0.55, this.openness(view)) : this.openness(r);
      }
      let cur = this.presence.get(r);
      if (!cur) {
        cur = { light, ambient };
        this.presence.set(r, cur);
      }
      cur.light += (light - cur.light) * k;
      cur.ambient += (ambient - cur.ambient) * k;
      if (Math.abs(cur.light - light) < 0.01) cur.light = light;
      if (Math.abs(cur.ambient - ambient) < 0.01) cur.ambient = ambient;
      (this.loadedRooms.get(r)?.userData.model as RoomModelLike | undefined)?.setPresence?.(
        cur.light,
        cur.ambient,
      );
    }
  }

  /** The collisions the follow camera must stay inside: his room's, and the rooms he can see into. */
  private cameraWorlds(): RoomCollision[] {
    const rooms = new Set<RoomId>([this.currentRoomId]);
    if (INDOOR.has(this.currentRoomId) && this.coachPerson) {
      const x = this.coachPerson.group.position.x;
      for (const r of this.shownRooms) {
        // The tunnel's model includes the stand over the rooms: only near its arch.
        if (r === 'tunnel' && this.currentRoomId !== 'tunnel' && (x < 8 || x > 13)) continue;
        if (this.currentRoomId === 'tunnel' && r !== 'corridor') continue;
        rooms.add(r);
      }
    }
    return [...rooms].map((r) => this.collisions.get(r)).filter((c): c is RoomCollision => !!c);
  }

  /**
   * He is now in this room (walked in, or put there): its collisions, camera, sound and live surfaces. `arrive`
   * when it is where he was going: a screen waiting for this room opens.
   */
  private theoGreeted: TimeOfDayBeat | null = null;

  private enterRoom(roomId: RoomId, arrive = false) {
    const roomGroup = this.roomGroup(roomId);
    // Indoors there is no sky haze (exterior and training set their own outdoor sky/fog).
    if (roomId !== 'exterior' && roomId !== 'training') this.scene.fog = noFog();
    const changed = roomId !== this.currentRoomId;
    this.currentRoomId = roomId;
    const def = ROOM_DEFINITIONS[roomId];
    if (def && (changed || arrive)) {
      this.lookAroundController.setRoom(def);
      audioEngine.setRoom(roomId);
    }
    // Theo at his desk greets the boss the first time he walks into the office each day (SPEC §17.4).
    const beat = this.timeOfDayController.getBeat();
    if (changed && roomId === 'office' && !this.title && beat !== 'matchday' && this.theoGreeted !== beat) {
      this.theoGreeted = beat;
      const morning = beat.endsWith('morning');
      const pick = morning ? ['greet_1', 'greet_2', 'greet_4'][Math.floor(Math.random() * 3)]! : 'greet_3';
      const text = { greet_1: 'Morning, gaffer.', greet_2: "Morning, boss. Coffee's on.", greet_3: 'All right, gaffer. Busy week.', greet_4: "Morning. I've got a few things for you." }[pick]!;
      window.setTimeout(() => {
        if (this.currentRoomId === 'office') voiceQueue.speakLine({ group: 'assistant', lineId: pick, text, speaker: 'Theo Vance' });
      }, 1100);
    }
    if (!this.title) {
      this.ensureCollision(roomId, roomGroup, false);
    }
    if (arrive) {
      const pending = this.pendingFocus;
      this.pendingFocus = null;
      if (pending) {
        // Rooms with a model focus once the model (and its surfaces) is in.
        const model = roomGroup.userData.model as RoomModelLike | undefined;
        if (model)
          void model.ready.then(() => this.currentRoomId === roomId && this.focusSurface(pending));
        else this.focusSurface(pending);
      }
    }
    if (changed || arrive) {
      this.surfaceManager.bindToRoom(roomGroup);
      // The room's model may load after the box room: re-bind its live surfaces once it's in.
      const model = roomGroup.userData.model as RoomModelLike | undefined;
      if (model) {
        void model.ready.then((ok) => {
          if (ok && this.currentRoomId === roomId) {
            this.surfaceManager.bindToRoom(roomGroup);
            this.refreshSurfaceInfo();
          }
          if (ok && this.lastGameState) model.applyState?.(this.lastGameState);
        });
      }
    }
  }

  /** Put him in a room without walking (outside, skipped walks, test URLs), with optional exact spawn override. */
  private loadRoom(roomId: RoomId, spawn?: [number, number, number], yaw?: number) {
    this.walkController.cancel();
    this.enterRoom(roomId, true);
    const def = ROOM_DEFINITIONS[roomId];
    if (def && this.coachPerson) {
      this.seated = null;
      this.sitTween = null;
      if (spawn) {
        this.coachPerson.group.position.set(spawn[0], spawn[1], spawn[2]);
        if (yaw !== undefined) this.coachPerson.group.rotation.y = yaw;
      } else {
        this.coachPerson.group.position.set(def.doorPosition[0], 0, def.doorPosition[2]);
        if (roomId === 'exterior') {
          // Face north-west from the MANAGER bay toward the Players & Staff Entrance & Team Coach Bay
          this.coachPerson.group.rotation.y = Math.atan2(
            18.5 - def.doorPosition[0],
            -0.75 - def.doorPosition[2],
          );
          this.camYaw = Math.PI - 0.18;
          this.camPitch = 0.14;
          this.snapFollow = true;
        }
        if (!this.title) {
          this.ensureCollision(roomId, this.roomGroup(roomId), true);
        }
      }
      this.onLocationChange?.(this.getSavedLocation());
    }
  }

  private lastGameState: GameState | null = null;

  /** The seat's facing as a floor direction (yaw as the walk's facing: atan2(dx, dz)). */
  private static seatForward(seat: Hotspot) {
    const yaw = seat.sit!.yaw;
    return new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  }

  /** How far in front of the seat his feet can stand: a full thigh's length, or less when a desk is in the way. */
  private standReach(seat: Hotspot): number {
    if (seat.sit?.pull) return SIT_REACH;
    const col = this.collisions.get(this.currentRoomId);
    const fwd = ClubScene.seatForward(seat);
    for (const r of [SIT_REACH, 0.3, 0.15]) {
      const p = new THREE.Vector3(...seat.position).addScaledVector(fwd, r);
      if (!col || col.isClear(p, true)) return r;
    }
    return 0;
  }

  /** Sit the coach in a chair: walk to the spot in front of it, turn his back to it, lower with his feet planted. */
  private sitDown(seat: Hotspot) {
    const coach = this.coachPerson;
    if (!coach || !seat.sit || this.sitTween) return;
    this.seated = seat;
    const floor = seat.position[1];
    const fwd = ClubScene.seatForward(seat);
    const centre = new THREE.Vector3(...seat.position).addScaledVector(fwd, -(seat.sit.pull ?? 0));
    const side = new THREE.Vector3(fwd.z, 0, -fwd.x);
    const col = this.collisions.get(this.currentRoomId);
    const reach = this.standReach(seat);
    const mark = centre.clone().addScaledVector(fwd, reach);
    const back = seat.sit.backrest;
    const pull = seat.sit.pull ?? 0;
    const paths = back
      ? [-1, 1]
          .map((sign) => {
            const offset = side.clone().multiplyScalar(sign * (back.halfWidth + 0.46));
            const approach = centre
              .clone()
              .add(offset)
              .addScaledVector(fwd, pull / 2 - back.back + 0.19);
            const exit = mark.clone().add(offset).addScaledVector(fwd, -0.09);
            return { approach, exit };
          })
          .filter(
            ({ approach, exit }) =>
              !col || (col.isClear(approach, true) && col.isClear(exit, true)),
          )
      : [];
    const distance = (path: (typeof paths)[number]) =>
      path.approach.distanceToSquared(coach.group.position);
    const path = paths.sort((a, b) => distance(a) - distance(b))[0];
    this.seatExit = path?.exit ?? null;
    this.sitTween = {
      kind: 'down',
      phase: 'approach',
      t: 0,
      seat,
      mark,
      reach,
      seatPos: centre.setY(floor - 0.32 + (seat.sit.seatY ?? 0)), // Hip joint sits above the cushion.
      yawFrom: coach.group.rotation.y,
      yawTo: seat.sit.yaw,
      approach: path?.approach,
      exit: this.seatExit,
      via: this.seatVia(seat),
    };
    this.coachVel.set(0, 0, 0);
    this.collisions.get(this.currentRoomId)?.parkCoach();
    this.peopleManager.playClip('coach', 'Idle'); // his legs follow the pace he really walks at (motion.ts)
    this.currentPrompt = this.seatedPrompt();
    this.onInteractionPromptChange?.(this.currentPrompt);
  }

  /** The way to a seat round what stands between: in front of the press top table, up its ramp and round the end. */
  private seatVia(seat: Hotspot): THREE.Vector3[] | undefined {
    if (seat.id !== 'seat_top_table') return undefined;
    const p = this.coachPerson!.group.position;
    if (p.z < -9.4) return undefined; // already behind the table
    const out: THREE.Vector3[] = [];
    if (p.z > -7.9) out.push(new THREE.Vector3(-4.6, 0, -7.55));
    out.push(new THREE.Vector3(-2.95, 0.26, -8.85), new THREE.Vector3(-2.95, 0.26, -10.3));
    return out;
  }

  /** Walk him toward `to` at an easy pace that settles over the last half metre; true once there. */
  private stepToward(to: THREE.Vector3, dt: number): boolean {
    const g = this.coachPerson!.group;
    const dx = to.x - g.position.x;
    const dz = to.z - g.position.z;
    const d = Math.hypot(dx, dz);
    g.position.y += (to.y - g.position.y) * Math.min(1, dt * 8);
    if (d < 0.03) {
      g.position.set(to.x, to.y, to.z);
      return true;
    }
    const step = Math.min(d, Math.min(1.3, 0.3 + d * 2) * dt);
    g.position.x += (dx / d) * step;
    g.position.z += (dz / d) * step;
    if (d > 0.12) {
      let a = Math.atan2(dx, dz) - g.rotation.y;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      g.rotation.y += a * (1 - Math.exp(-10 * dt));
    }
    return false;
  }

  /** One frame of sitting down or standing up (see sitTween). */
  private stepSitTween(dt: number) {
    const tw = this.sitTween;
    const coach = this.coachPerson;
    if (!tw || !coach) return;
    const g = coach.group;
    tw.t += dt;
    const pull = tw.seat.sit?.pull ?? 0;
    const forward = ClubScene.seatForward(tw.seat);
    const home = new THREE.Vector3(...tw.seat.position);
    const uPull = Math.min(1, tw.t / (0.85 + pull * 0.65));
    const pulling = tw.phase === 'pull';
    const travel = THREE.MathUtils.smoothstep(uPull, 0.34, 0.78);
    if (pull) {
      const approaching = tw.phase === 'approach' && tw.approach;
      const amount = pulling ? travel : approaching ? 0 : 1;
      this.collisions
        .get(this.currentRoomId)
        ?.tuckChair(
          home,
          approaching ? 1 - Math.exp(-8 * dt) : 1,
          forward.clone().multiplyScalar(-pull * amount),
        );
    }
    const next = (phase: NonNullable<ClubScene['sitTween']>['phase']) => {
      tw.phase = phase;
      tw.t = 0;
    };

    if (tw.phase === 'approach' && tw.via?.length) {
      const w = tw.via[0]!;
      if (Math.hypot(w.x - g.position.x, w.z - g.position.z) < 0.25) tw.via.shift();
      else this.stepToward(w, dt);
      return;
    }
    if (tw.phase === 'approach' && tw.approach) {
      if (this.stepToward(tw.approach, dt)) {
        tw.yawFrom = g.rotation.y;
        next('pull');
      }
      return;
    }
    if (pulling) {
      const side = new THREE.Vector3(forward.z, 0, -forward.x);
      const sign = Math.sign(g.position.clone().sub(home).dot(side));
      const angle = tw.yawTo - (sign * Math.PI) / 2 - tw.yawFrom;
      g.rotation.y =
        tw.yawFrom +
        Math.atan2(Math.sin(angle), Math.cos(angle)) * THREE.MathUtils.smoothstep(uPull, 0, 0.34);
      const back = tw.seat.sit?.backrest;
      if (coach.motion && back) {
        const point = home
          .addScaledVector(side, sign * back.halfWidth)
          .addScaledVector(forward, -back.back - pull * travel);
        point.y += back.height + 0.025;
        const weight =
          THREE.MathUtils.smoothstep(uPull, 0.06, 0.34) *
          (1 - THREE.MathUtils.smoothstep(uPull, 0.78, 1));
        coach.motion.grip = { point, hand: sign < 0 ? 'Left' : 'Right', weight };
      }
      if (uPull >= 1) next('round');
      return;
    }
    if (tw.phase === 'round') {
      if (!tw.exit || this.stepToward(tw.exit, dt)) next('align');
      return;
    }
    if (tw.phase === 'approach' || tw.phase === 'align') {
      if (this.stepToward(tw.mark, dt) || tw.t > 4) {
        g.position.copy(tw.mark);
        tw.yawFrom = g.rotation.y;
        next('turn');
      }
      return;
    }
    if (tw.phase === 'turn') {
      // His back to the chair, the short way round; a bigger turn takes a little longer.
      let dyaw = tw.yawTo - tw.yawFrom;
      dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
      const u = Math.min(1, tw.t / (0.2 + (Math.abs(dyaw) / Math.PI) * 0.5));
      g.rotation.y = tw.yawFrom + dyaw * easeInOut(u);
      if (u >= 1) {
        next('sit');
        this.peopleManager.playClip('coach', 'SitDown');
        void audioEngine.playSfx('chair_creak', { volume: 0.55 });
      }
      return;
    }
    if (tw.phase === 'sit') {
      const u = Math.min(1, tw.t / SIT_CLIP_SECONDS);
      // Hold the clip to the same moment as the hips, so the legs and the body can't drift apart.
      const act = coach.actions?.get(tw.kind === 'down' ? 'SitDown' : 'StandUp');
      if (act) act.time = u * act.getClip().duration;
      const fwd = ClubScene.seatForward(tw.seat);
      const off = hipOffset(sitAmount(tw.kind, u), tw.reach, tw.mark.y - tw.seatPos.y);
      g.position.set(
        tw.mark.x - fwd.x * off.back,
        tw.mark.y - off.down,
        tw.mark.z - fwd.z * off.back,
      );
      g.rotation.y = tw.yawTo;
      if (u < 1) return;
      if (tw.kind === 'down') {
        this.sitTween = null;
        g.position.copy(tw.seatPos);
        this.peopleManager.playClip('coach', 'Sit');
      } else {
        this.peopleManager.playClip('coach', 'Idle');
        if (tw.exit) next('step');
        else this.sitTween = null;
      }
      return;
    }
    // 'step': risen at a desk, he steps out to where there's room.
    if (!tw.exit || this.stepToward(tw.exit, dt) || tw.t > 3) this.sitTween = null;
  }

  /** The crowd next door on matchday (matchdayHum.ts). */
  private matchdayHum = new MatchdayHum();

  /** True while a press-conference stand-up waits for his yes. */
  private standConfirm = false;

  /** Getting up the way he sat down (a key, not walking off); mid press conference he is asked first. */
  private requestStand() {
    if (!this.seated || this.sitTween) return;
    const live = this.seated.id === 'seat_top_table' && !!this.pressPeople?.inConference;
    if (live && !this.standConfirm) {
      this.standConfirm = true;
      this.currentPrompt = this.seatedPrompt();
      this.onInteractionPromptChange?.(this.currentPrompt);
      return;
    }
    this.standConfirm = false;
    this.standUp();
  }

  private standUp() {
    const coach = this.coachPerson;
    const seat = this.seated;
    if (!coach || !seat?.sit || this.sitTween) return;
    this.seated = null;
    void audioEngine.playSfx('chair_creak', { volume: 0.45, rate: 1.08 });
    const fwd = ClubScene.seatForward(seat);
    const reach = this.standReach(seat);
    const mark = new THREE.Vector3(...seat.position).addScaledVector(
      fwd,
      reach - (seat.sit.pull ?? 0),
    );
    // Too little room in front (a desk): after rising he steps out to one side, or back past the chair.
    let exit = this.seatExit;
    this.seatExit = null;
    if (!exit && (reach < 0.3 || seat.sit.pull)) {
      const col = this.collisions.get(this.currentRoomId);
      const side = new THREE.Vector3(fwd.z, 0, -fwd.x);
      const tries = [
        side.clone().multiplyScalar(0.7),
        side.clone().multiplyScalar(-0.7),
        fwd.clone().multiplyScalar(-0.8),
      ];
      const spots = tries.map((d) => mark.clone().add(d));
      exit = spots.find((p) => !col || col.isClear(p)) ?? null;
    }
    this.sitTween = {
      kind: 'up',
      phase: 'sit',
      t: 0,
      seat,
      mark,
      reach,
      seatPos: coach.group.position.clone(),
      yawFrom: coach.group.rotation.y,
      yawTo: coach.group.rotation.y,
      exit,
    };
    this.peopleManager.playClip('coach', 'StandUp');
  }

  private collisionJobs = new Map<RoomId, Promise<void>>();
  /** The tunnel model's ground build each room's collisions were made from (see refreshGroundCollision). */
  private collisionVersion = new Map<RoomId, number>();

  /**
   * The tunnel's pitch and stands are built by code once the club is known, which can be after its collisions
   * were made: then the pitch is not solid and he sinks through it. Rebuild them when the ground has changed.
   */
  private refreshGroundCollision() {
    const group = this.loadedRooms.get('tunnel');
    const model = group?.userData.model as TunnelModel | undefined;
    const job = this.collisionJobs.get('tunnel');
    if (!group || !model || !job || !this.collisions.get('tunnel')) return;
    if (this.collisionVersion.get('tunnel') === model.groundVersion) return;
    const old = this.collisions.get('tunnel')!;
    this.collisionVersion.set('tunnel', model.groundVersion);
    void RoomCollision.create(group).then((c) => {
      if (!c) return;
      this.collisions.set('tunnel', c);
      this.doorsAttached.delete('tunnel');
      old.dispose();
    });
  }
  /** A room's collisions, built once its model is in (resolves when built; `place` puts him inside its door). */
  private ensureCollision(roomId: RoomId, group: THREE.Group, place = true): Promise<void> {
    if (roomId === 'training') {
      // Shared with the exterior (same grounds model): the same collision world under both ids.
      const shared = this.ensureCollision('exterior', group, false).then(() => {
        this.collisions.set('training', this.collisions.get('exterior') ?? null);
        this.doorsAttached.add('training');
      });
      if (!this.collisions.has('training'))
        this.collisions.set('training', this.collisions.get('exterior') ?? null);
      this.doorsAttached.add('training');
      return shared;
    }
    const job = this.collisionJobs.get(roomId);
    if (job) {
      if (place)
        void job.then(() => this.currentRoomId === roomId && this.placeCoachInside(roomId));
      return job;
    }
    this.collisions.set(roomId, null);
    const model = group.userData.model as RoomModelLike | undefined;
    const ready = model ? model.ready : Promise.resolve(true);
    let version = 0;
    const built = ready
      .then(() => {
        if (this.isDisposed) return null;
        version = (model as { groundVersion?: number } | undefined)?.groundVersion ?? 0;
        return RoomCollision.create(group);
      })
      .then((c) => {
        if (this.isDisposed) return;
        this.collisions.set(roomId, c);
        this.collisionVersion.set(roomId, version);
        if (c && place && this.currentRoomId === roomId) this.placeCoachInside(roomId);
      });
    this.collisionJobs.set(roomId, built);
    return built;
  }

  /** Step from the doorway toward the room's centre until the coach's capsule is clear of walls and furniture. */
  private placeCoachInside(roomId: RoomId) {
    const col = this.collisions.get(roomId);
    const def = ROOM_DEFINITIONS[roomId];
    if (!col || !def || !this.coachPerson) return;
    const door = new THREE.Vector3(def.doorPosition[0], 0, def.doorPosition[2]);
    const b = def.bounds;
    const centre = new THREE.Vector3((b.min[0] + b.max[0]) / 2, 0, (b.min[2] + b.max[2]) / 2);
    const dir = centre.clone().sub(door).setY(0).normalize();
    for (let d = 0.5; d <= 3.0; d += 0.2) {
      const p = door.clone().addScaledVector(dir, d);
      if (col.isClear(p)) {
        this.coachPerson.group.position.copy(p);
        return;
      }
    }
  }

  /** The office dresses itself from the save (folders, results, letter, trophies, paper...). */
  public applyGameState(gs: GameState) {
    this.lastGameState = gs;
    this.squadPeople?.applyState(gs);
    this.pressPeople?.applyState(gs);
    for (const grp of new Set(this.loadedRooms.values())) {
      const model = grp.userData.model as RoomModelLike | undefined;
      model?.tintClub?.();
      model?.applyState?.(gs);
    }
  }

  /**
   * Send him to a room. Indoors he walks there from where he stands (a click or key skips); out of the building he
   * walks to the door, then steps outside.
   */
  public goToRoom(targetRoomId: RoomId, walksEnabled = true) {
    if (this.teamTalk) return;
    this.walkController.cancel();
    if (this.currentRoomId === targetRoomId) {
      this.enterRoom(targetRoomId, true);
      return;
    }
    const coach = this.coachPerson;
    if (!walksEnabled || !coach || !INDOOR.has(this.currentRoomId)) {
      this.loadRoom(targetRoomId);
      return;
    }
    if (this.seated || this.sitTween) {
      // Up out of the chair and away.
      this.seated = null;
      this.sitTween = null;
      coach.group.position.y = 0;
    }
    const outside = !INDOOR.has(targetRoomId);
    const exitNode = targetRoomId === 'exterior' ? 'node_corridor_west' : 'node_corridor_east';
    const p = coach.group.position;
    this.coachVel.set(0, 0, 0);
    const started = this.walkController.startWalk(
      [p.x, p.y, p.z],
      coach.group.rotation.y,
      this.currentRoomId,
      targetRoomId,
      () => {
        this.setPrompt(null); // the skip hint goes once he is there
        if (outside) this.loadRoom(targetRoomId);
        else this.enterRoom(targetRoomId, true);
      },
      outside ? exitNode : undefined,
    );
    if (!started) this.loadRoom(targetRoomId);
    // No [E] prompts while he walks: say how to skip it instead (the next [E] shows once he stops).
    else this.setPrompt('[Space] · Skip the walk, or click');
  }

  private setPrompt(prompt: string | null) {
    if (prompt === this.currentPrompt) return;
    this.currentPrompt = prompt;
    this.onInteractionPromptChange?.(prompt);
  }

  /** Skip the rest of a walk: he is put at its end and arrives. */
  private skipWalk() {
    const coach = this.coachPerson;
    this.walkController.skip((end) => coach?.group.position.set(end[0], end[1], end[2]));
    if (coach && (coach.currentClip === 'Walk' || coach.currentClip === 'Run'))
      this.peopleManager.playClip('coach', 'Idle');
  }

  public goToScreen(screen: string, walksEnabled = true) {
    const targetRoom = getRoomForScreen(screen);
    this.goToRoom(targetRoom, walksEnabled);
  }

  private bindEvents() {
    const el = this.renderer.domElement;

    el.addEventListener('contextmenu', (e) => e.preventDefault());

    el.addEventListener('mousedown', (e) => {
      if (this.title) return;
      if (e.button === 0 && this.tvRemoteClick(e.clientX, e.clientY)) return;
      if (e.button === 0 && this.isAngled3DFocus() === 'tactics3d') {
        const r = el.getBoundingClientRect();
        const ndc = new THREE.Vector2(
          ((e.clientX - r.left) / r.width) * 2 - 1,
          -((e.clientY - r.top) / r.height) * 2 + 1,
        );
        if (this.surfaceManager.tactics3D.onPointerDown(ndc, this.camera)) {
          el.style.cursor = 'grabbing';
          return;
        }
      }
      if (e.button === 0 && this.isAngled3DFocus() === 'squad3d') {
        this.showcaseDragging = true;
        this.showcaseLastX = e.clientX;
        el.style.cursor = 'grabbing';
        return;
      }
      this.lookAroundController.onMouseDown(e.button);
    });

    window.addEventListener('mouseup', (e) => {
      if (this.surfaceManager.tactics3D.onPointerUp()) {
        el.style.cursor = '';
      }
      if (this.showcaseDragging) {
        this.showcaseDragging = false;
        el.style.cursor = '';
      }
      this.lookAroundController.onMouseUp(e.button);
    });

    window.addEventListener('mousemove', (e) => {
      if (this.title) return;
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      this.mouseNorm.x = THREE.MathUtils.clamp((e.clientX / w) * 2 - 1, -1, 1);
      this.mouseNorm.y = THREE.MathUtils.clamp((e.clientY / h) * 2 - 1, -1, 1);
      if (this.showcaseDragging) {
        const dx = e.clientX - this.showcaseLastX;
        this.showcaseLastX = e.clientX;
        const dressing = this.loadedRooms.get('dressing')?.userData.model as
          | DressingModel
          | undefined;
        dressing?.rotateShowcase(dx * 0.012);
      }
      if (this.isAngled3DFocus() === 'tactics3d') {
        const r = el.getBoundingClientRect();
        const ndc = new THREE.Vector2(
          ((e.clientX - r.left) / r.width) * 2 - 1,
          -((e.clientY - r.top) / r.height) * 2 + 1,
        );
        const hit = this.surfaceManager.tactics3D.onPointerMove(ndc, this.camera);
        el.style.cursor = this.surfaceManager.tactics3D.isDragging()
          ? 'grabbing'
          : hit
            ? 'grab'
            : '';
      }
    });

    el.addEventListener('mousemove', (e) => {
      if (this.title) return;
      const locked = document.pointerLockElement === el;
      if (this.isFreeRoam && !this.isFocused && (locked || e.buttons === 2)) {
        const k = this.lookSensitivity;
        if (e.movementX || e.movementY) this.lastMouseLookAt = performance.now();
        this.camYaw -= e.movementX * 0.0035 * k;
        this.camPitch = THREE.MathUtils.clamp(
          this.camPitch + e.movementY * 0.0025 * k * (this.invertY ? -1 : 1),
          -0.35,
          0.9,
        );
        return;
      }
      if (e.buttons === 2) {
        this.lookAroundController.onMouseMove(e.movementX, e.movementY);
      }
    });

    el.addEventListener(
      'wheel',
      (e) => {
        if (this.title) return;
        if (this.isFreeRoam && !this.isFocused) {
          this.camDist = THREE.MathUtils.clamp(this.camDist + e.deltaY * 0.003, 1.6, 6);
          return;
        }
        this.lookAroundController.onWheel(e.deltaY);
      },
      { passive: true },
    );

    // Releasing held keys when the tab loses focus avoids a stuck walk
    window.addEventListener('blur', this.clearKeys);
    document.addEventListener('visibilitychange', this.onVisibility);

    window.addEventListener('keydown', (e) => {
      // Ignore if typing in input
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement).tagName)) {
        return;
      }
      if (this.title) return; // the menu's keys
      if (this.busArrival) {
        // Esc goes through handleEscape (the one Esc order, ClubSpacesCanvas); Space skips here.
        if (e.key === ' ') {
          e.preventDefault();
          this.skipBusArrival();
        }
        return;
      }
      if (this.teamTalk) {
        if (e.key === ' ') {
          e.preventDefault();
          this.skipTeamTalk();
        }
        return;
      }

      const key = e.key.toLowerCase();
      if (key === 'escape') return; // handled by handleEscape()
      if (this.walkController.isWalking()) {
        if (ClubScene.moveKey(key)) {
          // A movement key stops the walk where he is and hands him back.
          this.walkController.cancel();
          this.pendingFocus = null;
        } else {
          // Any other key skips the walk (§11.25.2)
          this.skipWalk();
          return;
        }
      }

      // Looking into the trophy cabinet: left / right go along the pieces; nothing walks him off.
      if (this.isFocused && this.focusHotspot?.id === 'trophy_cabinet') {
        const cab = this.corridorModel()?.cabinet;
        const step = key === 'arrowright' || key === 'd' ? 1 : key === 'arrowleft' || key === 'a' ? -1 : 0;
        if (cab && step) {
          e.preventDefault();
          this.cabinetPick(cab.selectedIndex + step);
        } else if (key === 'e') this.exitFocus();
        return;
      }

      const move = ClubScene.codeMove(e.code) ?? ClubScene.moveKey(key);
      if (move) {
        this.keysDown[move] = true;
        if (e.code.startsWith('Arrow') || key.startsWith('arrow')) e.preventDefault(); // no page scroll
      }
      // Shift is tracked by physical key, so releasing another key (or one Shift of two) never drops the run.
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.shiftCodes.add(e.code);
      if (e.shiftKey || this.shiftCodes.size) this.keysDown.shift = true;
      if (e.key === ' ') this.keysDown.space = true;

      // Seated (UX brief §2A): at a work desk [E] uses the desk and [F] / WASD stand; in a plain chair
      // [E], [F] or Space stand too (Esc as well, through handleEscape). WASD standing is in the update loop.
      if (this.seated && !this.sitTween) {
        const station = this.seatStation();
        if (key === 'e' && station) {
          this.useHotspot(station);
        } else if (key === 'f' || (!station && (key === 'e' || key === ' '))) {
          if (key === ' ') e.preventDefault();
          this.requestStand();
        }
        this.lookAroundController.onKeyDown(e);
        return;
      }

      if (key === 'e' && this.nearestHotspot?.sit && !this.seated) {
        this.sitDown(this.nearestHotspot);
      } else if (key === 'e' && this.nearestHotspot) {
        this.useHotspot(this.nearestHotspot);
      }

      this.lookAroundController.onKeyDown(e);
    });

    window.addEventListener('keyup', (e) => {
      const move = ClubScene.codeMove(e.code) ?? ClubScene.moveKey(e.key.toLowerCase());
      if (move) this.keysDown[move] = false;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.shiftCodes.delete(e.code);
      if (e.key === 'Shift' && !e.code) this.shiftCodes.clear();
      this.keysDown.shift = this.shiftCodes.size > 0;
      if (e.key === ' ') this.keysDown.space = false;
    });

    el.addEventListener('click', (e) => {
      if (this.title) return;
      if (this.walkController.isWalking()) {
        this.skipWalk();
        return;
      }

      // Click the world to take mouse look (Esc gives the cursor back)
      if (
        this.lookMode === 'lockAndDrag' &&
        this.isFreeRoam &&
        !this.isFocused &&
        document.pointerLockElement !== el
      ) {
        el.requestPointerLock?.();
      }
    });

    window.addEventListener('resize', this.onResize);
  }

  /** Controls, camera and shadow settings, applied live (SettingsModal → ClubSpacesCanvas). */
  public applySettings(s: {
    lookSensitivity?: number;
    invertY?: boolean;
    lookMode?: 'lockAndDrag' | 'dragOnly';
    followDistance?: 'close' | 'default' | 'wide';
    shadows?: 'off' | 'standard' | 'high';
    autoSkipCutscenes?: boolean;
  }) {
    this.autoSkipCutscenes = !!s.autoSkipCutscenes;
    this.lookSensitivity = THREE.MathUtils.clamp(s.lookSensitivity ?? 1, 0.4, 2);
    this.invertY = !!s.invertY;
    this.lookMode = s.lookMode ?? 'lockAndDrag';
    if (this.lookMode === 'dragOnly' && document.pointerLockElement === this.renderer.domElement)
      document.exitPointerLock?.();
    const follow = s.followDistance ?? 'default';
    if (follow !== this.followDistance) {
      this.followDistance = follow;
      this.camDist = follow === 'close' ? 2.4 : follow === 'wide' ? 4.6 : 3.2;
    }
    if (this.shadowsLow || !this.sun || s.shadows === this.shadowSetting) return;
    this.shadowSetting = s.shadows ?? 'standard';
    const on = (s.shadows ?? 'standard') !== 'off';
    const size = s.shadows === 'high' ? 2048 : 1024;
    this.renderer.shadowMap.enabled = on;
    this.sun.castShadow = on;
    if (this.sun.shadow.mapSize.width !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null as unknown as THREE.WebGLRenderTarget;
    }
    this.renderer.shadowMap.needsUpdate = true;
    // Materials compiled with or without shadows need a recompile when that flips.
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(m)) m.forEach((x) => (x.needsUpdate = true));
      else if (m) m.needsUpdate = true;
    });
  }

  /** The desk-type thing a seat is for (sitting at the desk, the board table, the press top table). */
  private static readonly SEAT_STATIONS: Record<string, string> = {
    seat_desk: 'desk_hub',
    seat_board: 'board_table',
    seat_top_table: 'press_table',
  };

  private tableHands = 0;
  private _coachPalms: Map<string, THREE.Vector3> | null = null;
  private scoot = 0;
  private scootBase = new THREE.Vector3();
  private scootSeat: Hotspot | null = null;
  private coachBones: Map<string, THREE.Object3D> | null = null;

  /**
   * Seated at the desk, the board table or the press top table, his forearms rest on the table top in front of him
   * instead of hanging open in the air (playtest 18 Dec, ref 10): both wrists to the table, elbows back and out.
   */
  private handsOnTable(dt: number) {
    const id = this.seated ? ClubScene.SEAT_STATIONS[this.seated.id as string] : undefined;
    const spot = id
      ? ROOM_DEFINITIONS[this.currentRoomId]?.hotspots.find((h) => h.id === id)
      : undefined;
    const want = spot?.touch && !this.sitTween ? 1 : 0;
    this.tableHands = THREE.MathUtils.clamp(this.tableHands + (want ? dt * 1.6 : -dt * 4), 0, 1);
    const g = this.coachPerson?.group as THREE.Group | undefined;
    // Seated, he shuffles the chair back in to the table (he pulled it out to sit); rising, it goes back out.
    const seat = this.seated ?? this.scootSeat;
    const pull = seat?.sit?.pull ?? 0;
    if (g && seat && pull) {
      const fwdS = ClubScene.seatForward(seat);
      const wantScoot = this.seated && !this.sitTween && want ? 1 : 0;
      if (wantScoot && this.scoot === 0) {
        this.scootBase.copy(g.position);
        this.scootSeat = seat;
      }
      const before = this.scoot;
      this.scoot = THREE.MathUtils.clamp(this.scoot + (wantScoot ? dt * 1.3 : -dt * 2.5), 0, 1);
      const span = Math.min(pull, 0.38) * 0.85;
      const e = THREE.MathUtils.smoothstep(this.scoot, 0, 1);
      if (this.seated && !this.sitTween)
        g.position.copy(this.scootBase).addScaledVector(fwdS, span * e);
      if (this.scoot > 0 || before > 0)
        this.collisions
          .get(this.currentRoomId)
          ?.tuckChair(
            new THREE.Vector3(...seat.position),
            1,
            fwdS.clone().multiplyScalar(-pull + span * e),
          );
      if (this.scoot === 0 && !this.seated) this.scootSeat = null;
    }
    if (!g || this.tableHands <= 0 || !spot?.touch) return;
    if (!this.coachBones) {
      this.coachBones = new Map();
      g.traverse((o) => {
        if ((o as THREE.Bone).isBone) this.coachBones!.set(o.name, o);
      });
    }
    const yaw = g.rotation.y;
    const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const left = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const hips = this.coachBones.get('Hips');
    if (!hips) return;
    const base = hips.getWorldPosition(new THREE.Vector3());
    const top = spot.touch.point[1] + 0.065;
    for (const sd of ['Left', 'Right'] as const) {
      const arm = this.coachBones.get(`${sd}Arm`);
      const fore = this.coachBones.get(`${sd}ForeArm`);
      const hand = this.coachBones.get(`${sd}Hand`);
      if (!arm || !fore || !hand) continue;
      const out = sd === 'Left' ? 1 : -1;
      const target = base
        .clone()
        .addScaledVector(fwd, 0.47)
        .addScaledVector(left, out * 0.19)
        .setY(top);
      const pole = left
        .clone()
        .multiplyScalar(out * 0.8)
        .addScaledVector(fwd, -0.5)
        .add(new THREE.Vector3(0, -0.4, 0));
      reach(arm, fore, hand, target, pole, this.tableHands);
      // Palm flat on the table, turned a little inward (the rest pose has the palms up, so read it from the bind).
      const palm = this.coachPalms.get(sd);
      if (palm) {
        const hq = hand.getWorldQuaternion(new THREE.Quaternion());
        // Twist only, about the forearm: the wrist stays where the reach put it, the palm rolls to face down.
        const axis = hand
          .getWorldPosition(new THREE.Vector3())
          .sub(fore.getWorldPosition(new THREE.Vector3()))
          .normalize();
        const now = palm.clone().applyQuaternion(hq).projectOnPlane(axis).normalize();
        const down = new THREE.Vector3(0, -1, 0)
          .addScaledVector(left, -out * 0.25)
          .projectOnPlane(axis)
          .normalize();
        const angle = Math.atan2(now.clone().cross(down).dot(axis), now.dot(down));
        const turn = new THREE.Quaternion().setFromAxisAngle(axis, angle);
        const parentQ = hand.parent!.getWorldQuaternion(new THREE.Quaternion());
        const wanted = turn.multiply(hq);
        const local = parentQ.invert().multiply(wanted);
        hand.quaternion.slerp(local, this.tableHands);
      }
    }
  }

  /** Each hand's palm direction in its own frame, from the skin's bind pose (palms up in Meshy's rest pose). */
  private get coachPalms(): Map<string, THREE.Vector3> {
    if (this._coachPalms) return this._coachPalms;
    const out = new Map<string, THREE.Vector3>();
    let skinned: THREE.SkinnedMesh | null = null;
    (this.coachPerson?.group as THREE.Group | undefined)?.traverse((o) => {
      if (!skinned && (o as THREE.SkinnedMesh).isSkinnedMesh) skinned = o as THREE.SkinnedMesh;
    });
    const sk = (skinned as THREE.SkinnedMesh | null)?.skeleton;
    if (!sk) return out;
    for (const sd of ['Left', 'Right']) {
      const i = sk.bones.findIndex((b) => b.name === `${sd}Hand`);
      if (i < 0) continue;
      const q = new THREE.Quaternion();
      new THREE.Matrix4()
        .copy(sk.boneInverses[i]!)
        .invert()
        .decompose(new THREE.Vector3(), q, new THREE.Vector3());
      out.set(sd, new THREE.Vector3(0, 1, 0).applyQuaternion(q.invert()));
    }
    this._coachPalms = out;
    return out;
  }

  /** The usable station in front of his seat (one that opens a screen or a close-up), or null for a plain chair. */
  private seatStation(): Hotspot | null {
    const id = this.seated ? ClubScene.SEAT_STATIONS[this.seated.id as string] : undefined;
    if (!id) return null;
    const def = ROOM_DEFINITIONS[this.currentRoomId];
    const spot = def?.hotspots.find((h) => h.id === id) ?? null;
    const opens = spot?.opens as any;
    return spot && opens && (opens.screen || opens.scene || spot.focusView) ? spot : null;
  }

  /** The prompt while seated: at a desk, use it or stand; in a plain chair, stand. */
  private seatedPrompt(): string {
    const station = this.seatStation();
    if (this.standConfirm) return '[F] · Yes, leave the press conference [Esc] · Stay';
    return station ? `[E] · Use ${station.name} [F] · Stand up` : '[E] · Stand up';
  }

  /** What [E] on a hotspot does: go through a door, open a screen, or look closer. */
  private useHotspot(hotspot: Hotspot) {
    if (hotspot.id === 'trophy_cabinet') {
      this.enterFocus(hotspot);
      if (this.coachPerson) this.coachPerson.group.visible = false; // the camera stands where he does
      const cab = this.corridorModel()?.cabinet;
      if (cab) {
        cab.setOpen(true);
        this.cabinetPick(0);
      }
      return;
    }
    if (hotspot.opens?.action) {
      if (this.hotspotAvailable(hotspot)) this.onHotspotClick?.(hotspot.id, `action:${hotspot.opens.action}`);
      return;
    }
    if (hotspot.opens) {
      const id = hotspot.id as string;
      const opens = hotspot.opens as any;
      // Exact two-door alignment between Exterior (Front & Back) and Corridor (West & East), :
      if (id === 'front_doors') {
        this.loadRoom('corridor', [-15.5, 0, -0.75], Math.PI / 2);
        this.camYaw = -Math.PI / 2;
        this.snapFollow = true;
      } else if (id === 'back_staff_door' || id === 'training_side_door') {
        this.loadRoom('corridor', [14.0, 0, -0.75], -Math.PI / 2);
        this.camYaw = Math.PI / 2;
        this.snapFollow = true;
      } else if (id === 'door_front') {
        this.loadRoom('exterior', [-16.0, 0, -14.8], Math.PI);
        this.camYaw = 0;
        this.snapFollow = true;
      } else if (id === 'door_training') {
        this.loadRoom('exterior', [20.2, 0, -0.75], Math.PI / 2);
        this.camYaw = -Math.PI / 2;
        this.snapFollow = true;
      } else if (opens.room) {
        this.goToRoom(opens.room, true);
      }
      if (opens.screen && this.onHotspotClick) {
        // Screens open through the store, so the top bar and the panel follow.
        this.onHotspotClick(hotspot.id, opens.screen);
      } else if (opens.scene && this.onHotspotClick) {
        // A scene (a press conference, a board meeting): the UI decides whether one is due, or says why not.
        this.onHotspotClick(hotspot.id, `scene:${opens.scene}`);
      } else if (hotspot.focusView) {
        this.enterFocus(hotspot);
      }
    }
  }

  /** Spots that only work at times: his car takes him home on a club day before matchday, not on matchday itself. */
  private hotspotAvailable(spot: Hotspot): boolean {
    if (spot.id === 'team_bus_door') return !!this.awayDeparture;
    if (spot.id !== 'manager_car') return true;
    const gs = this.lastGameState;
    return (
      !!gs &&
      gs.phase === 'PreMatch' &&
      (gs.clubDay ?? 'monday_morning') !== 'matchday' &&
      this.timeOfDayController.getBeat() !== 'matchday' &&
      !this.busArrival
    );
  }

  /** Arrive for the day at his car in the MANAGER bay (live_manager_car at 22.5, -12.0), facing the staff entrance. */
  private arriveAtCar() {
    const spot: [number, number, number] = [21.0, 0, -10.2];
    this.loadRoom('exterior', spot, Math.atan2(18.5 - spot[0], -0.75 - spot[2]));
    if (this.coachPerson) this.coachPerson.group.visible = true;
    this.camYaw = Math.PI - 0.18;
    this.camPitch = 0.14;
    this.snapFollow = true;
  }

  /**
   * The scene's part of the one Esc order (escapeStack.ts): skip the bus arrival or a walk, leave a surface, or
   * stand up from a plain chair. Returns false when there's nothing to step back from (the caller opens the pause menu).
   */
  public handleEscape(): boolean {
    if (this.title) return true; // the title menu owns its keys
    if (this.busArrival) {
      this.skipBusArrival();
      return true;
    }
    if (this.teamTalk) {
      this.skipTeamTalk();
      return true;
    }
    if (this.walkController.isWalking()) {
      this.skipWalk();
      return true;
    }
    if (this.isFocused) {
      this.exitFocus();
      return true;
    }
    if (this.standConfirm) {
      this.standConfirm = false;
      this.currentPrompt = this.seatedPrompt();
      this.onInteractionPromptChange?.(this.currentPrompt);
      return true;
    }
    if (this.seated && !this.sitTween && !this.seatStation()) {
      this.requestStand();
      return true;
    }
    return false;
  }

  private static moveKey(key: string): 'w' | 'a' | 's' | 'd' | null {
    if (key === 'w' || key === 'arrowup') return 'w';
    if (key === 's' || key === 'arrowdown') return 's';
    if (key === 'a' || key === 'arrowleft') return 'a';
    if (key === 'd' || key === 'arrowright') return 'd';
    return null;
  }

  /** Movement by physical key (WASD / arrows), so the layout or a held Shift never changes what a key does. */
  private static codeMove(code: string): 'w' | 'a' | 's' | 'd' | null {
    if (code === 'KeyW' || code === 'ArrowUp') return 'w';
    if (code === 'KeyS' || code === 'ArrowDown') return 's';
    if (code === 'KeyA' || code === 'ArrowLeft') return 'a';
    if (code === 'KeyD' || code === 'ArrowRight') return 'd';
    return null;
  }

  private shiftCodes = new Set<string>();
  private blockedFrames = 0;
  /** Going through one of the WALK_DOORS (null when not). */
  private doorPass: { id: string; phase: 'out' | 'in'; t: number } | null = null;
  /** Footsteps: where he was last frame and how far he has come since the last step. */
  private stepFrom = new THREE.Vector3();
  private stepAcc = 0;
  private passVeil: HTMLDivElement | null = null;
  /** Seconds before another pass can start (no bouncing straight back through the door just used). */
  private passCooldown = 0;

  private onVisibility = () => {
    if (document.hidden) this.clearKeys();
  };

  private clearKeys = () => {
    this.keysDown.w = this.keysDown.a = this.keysDown.s = this.keysDown.d = false;
    this.shiftCodes.clear();
    this.keysDown.shift = false;
    this.keysDown.space = false;
  };

  private surfacePose(): CameraPose | null {
    const mesh = this.surfaceMesh();
    const spot = this.focusHotspot;
    if (!mesh || !spot || !this.tableRect) return null;
    const viewport = { w: this.container.clientWidth, h: this.container.clientHeight };
    if (spot.surfaceId === 'screen_table') {
      const viewer = new THREE.Vector3(...(spot.touch?.point ?? spot.position));
      return tableCameraPose(mesh, viewer, this.tableRect, viewport);
    }
    const frame = surfaceFrame(mesh, this.surfaceViewer());
    if (!frame) return null;
    // Level surfaces (the desk) are seen from just above; walls from where the view is comfortable.
    const level = Math.abs(frame.normal.y) > 0.7;
    // On the phone the view is the seated coach's own: across the desk into the office, eyes a little down, the phone
    // held up in front of it (updatePhone). Seen straight down the desk's props read as flat slabs.
    if (this.phoneMode && level) {
      const fwd = frame.up.clone().setY(0).normalize();
      const position = frame.centre.clone().addScaledVector(fwd, -0.62);
      position.y = frame.centre.y + 0.46;
      const look = position.clone().add(fwd.clone().multiplyScalar(3)).add(new THREE.Vector3(0, -0.55, 0));
      const m = new THREE.Matrix4().lookAt(position, look, new THREE.Vector3(0, 1, 0));
      return { position, quaternion: new THREE.Quaternion().setFromRotationMatrix(m), fov: 56 };
    }
    return surfaceCameraPose(frame, this.tableRect, viewport, level ? 1.15 : undefined);
  }

  private onResize = () => {
    if (!this.container || this.isDisposed) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h);
  };

  /** One frame; a throw is logged and never stops the next frame (a single bad frame mustn't freeze the club). */
  private renderLoop(now: number) {
    if (this.isDisposed) return;
    try {
      if (this.paused) this.lastTime = now;
      else this.frame(now);
    } catch (e) {
      console.error('[club3d] frame failed:', e);
      this.lastTime = now;
    }
    if (!this.isDisposed) this.animFrameId = requestAnimationFrame(this.renderLoop);
  }

  private frame(now: number) {
    const dt = Math.min((now - this.lastTime) / 1000, 0.1);
    this.lastTime = now;

    // 1. Update Controllers
    this.timeOfDayController.update(dt);
    tickWind(dt);
    // Chairs he has nudged slide and settle, door leaves follow their swing (roomCollision.ts): in every room on
    // screen, since the camera keeps out of their walls and doors too.
    for (const r of new Set<RoomId>([this.currentRoomId, ...this.shownRooms]))
      this.collisions.get(r)?.step(dt);
    // Every room on screen keeps up with the time of day; the corridor always (its doors swing).
    const beat = this.timeOfDayController.getBeat();
    // The sky by time of day: seen from the pitch, outside and through the front doors (indoor rooms are closed).
    if (beat !== this.skyBeat) {
      this.skyBeat = beat;
      this.scene.background = new THREE.Color(SKY[beat]);
    }
    // Wire coach position to GroundsModel (doors, Staff Pass-Gate, Security Boom, Gate Steward) & seamless Exterior<->Training walk.
    const gm = this.groundsModel();
    if (gm) {
      gm.setOnStewardLine((line) => {
        this.stewardMsgTimer = 4.5;
        this.onStewardBanner?.(line);
      });
      if (
        this.coachPerson &&
        (this.currentRoomId === 'exterior' || this.currentRoomId === 'training')
      ) {
        const cp = this.coachPerson.group.position;
        gm.setCoachPosition(cp);
        if (!this.title && !this.busArrival) {
          if (this.currentRoomId === 'exterior' && cp.z < -41.6) this.enterRoom('training', false);
          else if (this.currentRoomId === 'training' && cp.z > -39.8)
            this.enterRoom('exterior', false);
        }
      }
    }
    if (this.stewardMsgTimer > 0) {
      this.stewardMsgTimer -= dt;
      if (this.stewardMsgTimer <= 0) this.onStewardBanner?.(null);
    }
    this.syncExteriorNightLook(beat);
    if (!this.title && !this.busArrival) {
      this.locEmitT += dt;
      if (this.locEmitT >= 3.0) {
        this.locEmitT = 0;
        this.onLocationChange?.(this.getSavedLocation());
      }
    }

    const updated = new Set<THREE.Group>();
    for (const r of new Set<RoomId>([...this.shownRooms, 'corridor', this.currentRoomId])) {
      const g = this.loadedRooms.get(r);
      if (!g || updated.has(g)) continue;
      updated.add(g);
      if (g.userData.modelReady)
        (g.userData.model as RoomModelLike | undefined)?.update?.(dt, beat);
    }
    this.surfaceManager.update(dt);

    // Grass blades round him when he is out on grass (pitch near tunnel mouth z > 19, grounds, training).
    const coachZ = this.coachPerson?.group.position.z ?? 0;
    const onGrass =
      (this.currentRoomId === 'tunnel' && coachZ > 19) ||
      this.currentRoomId === 'exterior' ||
      this.currentRoomId === 'training';
    this.grass.mesh.visible = onGrass && !!this.coachPerson && !this.title;
    const tunnelModel = this.loadedRooms.get('tunnel')?.userData.model as TunnelModel | undefined;
    if (tunnelModel) tunnelModel.coachPos = this.coachPerson && !this.title ? this.coachPerson.group.position : null;
    if (this.grass.mesh.visible) {
      this.grass.update(dt, this.coachPerson!.group.position);
      const tunnel = this.loadedRooms.get('tunnel')?.userData.model as TunnelModel | undefined;
      const ground = tunnel?.groundMap?.();
      if (ground && ground.map !== this.grassGround) {
        this.grassGround = ground.map;
        this.grass.setGroundMap(ground.map, ground.rect);
      }
    }

    // 1a. A walk to another room (a tab): he walks the route for real.
    // He stops for a door handle on the way (the walk waits while he reaches).
    const step = this.title || this.holdingForDoor ? null : this.walkController.update(dt);
    this.moveIntent.set(0, 0, 0);
    if (step && !step.arrive) this.moveIntent.set(Math.sin(step.facing), 0, Math.cos(step.facing));
    if (step && this.coachPerson) {
      this.coachPerson.group.position.set(...step.pos);
      this.coachPerson.group.rotation.y = step.facing;
      const clip = step.arrive ? 'Idle' : step.speed > 4.5 ? 'Run' : 'Walk';
      if (this.coachPerson.currentClip !== clip) this.peopleManager.playClip('coach', clip);
      step.arrive?.();
    }

    // 1b. WASD Free Walking (§24) — disabled while driving, focused on a surface, or during Matchday bus arrival
    if (
      this.coachPerson &&
      !this.title &&
      !this.busArrival &&
      !this.teamTalk &&
      !this.walkController.isWalking() &&
      !this.isFocused &&
      !this.doorPass
    ) {
      // Move relative to where the camera faces
      const fwd = (this.keysDown.w ? 1 : 0) - (this.keysDown.s ? 1 : 0);
      const strafe = (this.keysDown.d ? 1 : 0) - (this.keysDown.a ? 1 : 0);
      const sy = Math.sin(this.camYaw);
      const cy = Math.cos(this.camYaw);
      const dx = -sy * fwd + cy * strafe;
      const dz = -cy * fwd - sy * strafe;

      let isMoving = dx !== 0 || dz !== 0;
      if (isMoving && !this.seated && !this.sitTween) this.moveIntent.set(dx, 0, dz);
      // Reaching for a door handle: he stops to take it (his legs ease to a stand).
      if (this.holdingForDoor) isMoving = false;
      // A movement key on the way to the chair: he changes his mind and walks off.
      if (isMoving && this.sitTween?.kind === 'down' && this.sitTween.phase !== 'sit') {
        this.sitTween = null;
        this.seated = null;
      }
      if (this.coachPerson.motion && !this.doorOp) this.coachPerson.motion.grip = null;
      if (this.sitTween) {
        this.stepSitTween(dt);
        isMoving = false;
      } else if (this.seated) isMoving = false;

      // He gets going and pulls up over a few steps, and turns through the angle instead of snapping round
      // (motion.ts reads the speed he really moves at and plays his legs to it).
      const wantSpeed = isMoving ? (this.keysDown.shift ? FREE_RUN : FREE_WALK) : 0;
      const want = isMoving
        ? new THREE.Vector3(dx, 0, dz).normalize().multiplyScalar(wantSpeed)
        : new THREE.Vector3();
      const vel = this.coachVel;
      const rate = isMoving ? (vel.length() < wantSpeed ? 3.2 : 4) : 6;
      // Brake into a reversal and pivot before driving forward.
      const yaw = this.coachPerson.group.rotation.y;
      const alignment = (want.x * Math.sin(yaw) + want.z * Math.cos(yaw)) / (wantSpeed || 1);
      const drive = THREE.MathUtils.smoothstep(alignment, -0.85, 0.65);
      vel.lerp(want.clone().multiplyScalar(drive), 1 - Math.exp(-(alignment < 0 ? 9 : rate) * dt));
      if (!isMoving && vel.length() < 0.06) vel.set(0, 0, 0);
      if (this.seated || this.sitTween) vel.set(0, 0, 0);

      if (vel.lengthSq() > 0) {
        const deltaPos = vel.clone().multiplyScalar(dt);
        const curPos = this.coachPerson.group.position;
        const before = curPos.clone();
        const col = this.collisions.get(this.currentRoomId);
        if (col) {
          // Walls, desks, lockers and closed doors stop him; he slides along them (roomCollision.ts). So do the
          // people in the room: he walks round them, never through (playtest 18 Dec, ref 14).
          col.setPeople([
            ...(this.staff?.footprints(this.currentRoomId) ?? []),
            ...(this.currentRoomId === 'dressing' ? (this.squadPeople?.footprints() ?? []) : []),
          ]);
          curPos.copy(col.move(curPos, deltaPos));
        } else {
          const b = ROOM_DEFINITIONS[this.currentRoomId].bounds;
          const margin = 0.35;
          curPos.x = THREE.MathUtils.clamp(
            curPos.x + deltaPos.x,
            b.min[0] + margin,
            b.max[0] - margin,
          );
          curPos.z = THREE.MathUtils.clamp(
            curPos.z + deltaPos.z,
            b.min[2] + margin,
            b.max[2] - margin,
          );
        }
        // Blocked by a wall: his pace drops to what he really managed, so he doesn't walk on the spot into it.
        const moved = Math.hypot(curPos.x - before.x, curPos.z - before.z) / Math.max(dt, 1e-4);
        // Only after 2+ blocked frames: a one-frame snag on a ground seam or kerb must not kill a sprint.
        if (moved < vel.length() * 0.35) this.blockedFrames++;
        else this.blockedFrames = 0;
        if (this.blockedFrames >= 2)
          vel.multiplyScalar(Math.max(0.2, moved / Math.max(vel.length(), 1e-4)));
      }
      if (isMoving) {
        const facing = Math.atan2(want.x, want.z);
        let d = facing - this.coachPerson.group.rotation.y;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        const turn = THREE.MathUtils.clamp(d * (1 - Math.exp(-9 * dt)), -5.6 * dt, 5.6 * dt);
        this.coachPerson.group.rotation.y += turn;
      }
      const clip = vel.length() > 0.05 ? (this.keysDown.shift ? 'Run' : 'Walk') : 'Idle';
      if (!this.seated && !this.sitTween && this.coachPerson.currentClip !== clip)
        this.peopleManager.playClip('coach', clip);

      // Check proximity to Hotspots for [E] prompt
      const def = ROOM_DEFINITIONS[this.currentRoomId];
      if (def) {
        let closest: any = null;
        let minDist = 2.0;

        for (const spot of def.hotspots) {
          // The doors to outside: walk into them (WALK_DOORS), no [E].
          if (spot.id in WALK_DOORS) continue;
          // Doors you walk through (they open by themselves) need no [E].
          if (spot.opens?.room && INDOOR.has(spot.opens.room) && INDOOR.has(this.currentRoomId))
            continue;
          if (!this.hotspotAvailable(spot)) continue;
          const sPos = new THREE.Vector3(...spot.position);
          const dist = this.coachPerson.group.position.distanceTo(sPos);
          // Action spots (his car) use their own reach, on the floor (the spot is at door-handle height).
          const flat = Math.hypot(
            this.coachPerson.group.position.x - spot.position[0],
            this.coachPerson.group.position.z - spot.position[2],
          );
          if (spot.opens?.action && flat < spot.radius && flat < minDist + 0.4) {
            minDist = flat;
            closest = spot;
          } else if (dist < minDist) {
            minDist = dist;
            closest = spot;
          }
        }

        this.nearestHotspot = closest;
        // He turns his head to the thing he can use.
        this.peopleManager.setLookAt(
          'coach',
          closest ? new THREE.Vector3(...(closest.position as [number, number, number])) : null,
        );
        if (this.seated) closest = null; // seated: the prompt stays "Stand up"
        const prompt = this.seated ? this.seatedPrompt() : closest ? `[E] · ${closest.name}` : null;
        if (prompt !== this.currentPrompt) {
          this.currentPrompt = prompt;
          if (this.onInteractionPromptChange) {
            this.onInteractionPromptChange(prompt);
          }
        }
      }
    }

    this.updateDoorPass(dt);
    this.updateBuilding(dt);
    this.updateFootsteps(dt);
    this.updateTvRemote(dt);
    this.updatePhone(dt);

    const headPositions = this.peopleManager.getAll().map((p) => {
      return [p.position[0], p.position[1] + 1.62, p.position[2]] as [number, number, number];
    });

    const angledPose = this.angled3DPose();
    const tablePose = this.isSurfaceFocus() && this.tableRect ? this.surfacePose() : null;
    if (this.title) {
      this.titleCamera(dt);
      this.titleLook?.update(dt);
    } else if (this.teamTalk) {
      this.stepTeamTalk(dt);
    } else if (this.busArrival) {
      this.stepBusArrival(dt);
      if (this.exteriorNightActive) this.titleLook?.update(dt);
    } else if (angledPose && this.focusFrom) {
      // Live 3D angled station (3D Tactics Table, Training Pitch, Squad Showcase): smooth ease in, then subtle parallax.
      this.focusLerp = Math.min(this.focusLerp + dt / 0.52, 1);
      const t = easeInOut(this.focusLerp);
      if (this.focusLerp < 1) {
        this.camera.position.lerpVectors(this.focusFrom.position, angledPose.position, t);
        this.camera.quaternion.slerpQuaternions(
          this.focusFrom.quaternion,
          angledPose.quaternion,
          t,
        );
        this.camera.fov = THREE.MathUtils.lerp(this.focusFrom.fov, angledPose.fov, t);
      } else {
        const k = 1 - Math.exp(-8 * dt);
        this.camera.position.lerp(angledPose.position, k);
        this.camera.quaternion.slerp(angledPose.quaternion, k);
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, angledPose.fov, k);
      }
      this.camera.updateProjectionMatrix();
      if (this.focusLerp >= 1) this.setTableSettled(true);
    } else if (tablePose && this.focusFrom) {
      // Table/surface mode: ease cleanly from the follow shot onto the exact surface pose (0.52 s).
      this.focusLerp = Math.min(this.focusLerp + dt / 0.52, 1);
      const t = easeInOut(this.focusLerp);
      this.camera.position.lerpVectors(this.focusFrom.position, tablePose.position, t);
      this.camera.quaternion.slerpQuaternions(this.focusFrom.quaternion, tablePose.quaternion, t);
      this.camera.fov = THREE.MathUtils.lerp(this.focusFrom.fov, tablePose.fov, t);
      this.camera.updateProjectionMatrix();
      if (this.focusLerp >= 1) this.setTableSettled(true);
    } else if (this.isSurfaceFocus()) {
      // Waiting a frame for the panel to report where it sits; hold the shot.
    } else if (this.isFocused && this.focusTarget) {
      // Framerate-independent ease onto the authored station shot (0.48 s).
      this.focusLerp = Math.min(this.focusLerp + dt / 0.48, 1);
      const t = easeInOut(this.focusLerp);

      const targetPos = new THREE.Vector3(...this.focusTarget.position);
      const targetLook = new THREE.Vector3(...this.focusTarget.target);
      const targetQuat = new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().lookAt(targetPos, targetLook, this.camera.up),
      );

      if (this.focusFrom) {
        this.camera.position.lerpVectors(this.focusFrom.position, targetPos, t);
        this.camera.quaternion.slerpQuaternions(this.focusFrom.quaternion, targetQuat, t);
        this.camera.fov = THREE.MathUtils.lerp(this.focusFrom.fov, this.focusTarget.fov, t);
      } else {
        this.camera.position.copy(targetPos);
        this.camera.quaternion.copy(targetQuat);
        this.camera.fov = this.focusTarget.fov;
      }
      this.camera.updateProjectionMatrix();
      // A screen with no surface mesh yet shows once the shot has settled (centred panel).
      if (this.focusHotspot?.surfaceId && this.focusLerp >= 1) this.setTableSettled(true);
    } else if (this.isFreeRoam && this.coachPerson) {
      // Gentle auto-align (GTA-style): while he walks forward or turns and the mouse has been still for 1.2 s,
      // the camera swings round behind where he faces. Never while backpedalling or during mouse look.
      const coachYaw = this.coachPerson.group.rotation.y;
      const keyWalk =
        (this.keysDown.w || this.keysDown.a || this.keysDown.d) &&
        !(this.keysDown.s && !this.keysDown.w);
      const walking = keyWalk || this.walkController.isWalking();
      if (
        walking &&
        !this.seated &&
        !this.sitTween &&
        this.coachVel.lengthSq() > 0.04 &&
        performance.now() - this.lastMouseLookAt > 1200
      ) {
        const want = coachYaw + Math.PI;
        const diff = Math.atan2(Math.sin(want - this.camYaw), Math.cos(want - this.camYaw));
        // About 2 rad/s for a real turn, slower for a small angle, so holding W+D drifts round gently
        // instead of spinning (camera-relative keys keep his facing ahead of the camera).
        const speed = Math.min(2.2, 1.3 * Math.abs(diff));
        this.camYaw += Math.sign(diff) * Math.min(Math.abs(diff), speed * dt);
      }
      const orbitYaw = this.camYaw;
      const orbitPitch = this.camPitch;

      const dist = this.camDist;
      const height = 1.4 + Math.sin(orbitPitch) * dist;
      const horizDist = dist * Math.cos(orbitPitch);

      const camOffset = new THREE.Vector3(
        Math.sin(orbitYaw) * horizDist,
        height,
        Math.cos(orbitYaw) * horizDist,
      );

      const coachPos = this.coachPerson.group.position;
      // Over-the-shoulder framing: the camera's pivot sits 0.34 m to the right of the look axis,
      // so he stands left of centre and doors, desks and people ahead stay in view.
      const lookFwd = new THREE.Vector3(-Math.sin(orbitYaw), 0, -Math.cos(orbitYaw));
      const camRight = new THREE.Vector3(Math.cos(orbitYaw), 0, -Math.sin(orbitYaw));
      const head = coachPos.clone().add(new THREE.Vector3(0, 1.4, 0));
      let shoulder = 0.34;
      const worlds = this.cameraWorlds();
      for (const w of worlds) {
        const hit = w.castRay(head, camRight, 0.46);
        if (hit < 0.46) shoulder = Math.min(shoulder, hit - 0.12); // a wall at his right shoulder: slide the pivot in
      }
      shoulder = Math.max(0, shoulder);
      const side = camRight.clone().multiplyScalar(shoulder);
      const camTarget = coachPos.clone().add(camOffset).add(side);

      // The camera stays on his side of walls and doors: pulled in along the line to his shoulders (a spring arm).
      // Smoothing is framerate-independent; the pull-in from a wall stays fast.
      let follow = 1 - Math.exp(-10 * dt);
      if (worlds.length) {
        const pivot = head.clone().add(side);
        const dir = camTarget.clone().sub(pivot);
        const len = dir.length();
        dir.divideScalar(len || 1);
        let reach = len;
        for (const w of worlds) reach = Math.min(reach, w.castRay(pivot, dir, len));
        if (reach < len) {
          camTarget.copy(pivot).addScaledVector(dir, Math.max(0.25, reach - 0.22));
          follow = 1 - Math.exp(-42 * dt); // in quickly (about half the gap per frame at 60 fps), never through the wall
        }
      }
      if (!worlds.length) {
        const b = ROOM_DEFINITIONS[this.currentRoomId].bounds;
        const margin = 0.35;
        camTarget.x = THREE.MathUtils.clamp(camTarget.x, b.min[0] + margin, b.max[0] - margin);
        camTarget.y = THREE.MathUtils.clamp(camTarget.y, b.min[1] + margin, b.max[1] - margin);
        camTarget.z = THREE.MathUtils.clamp(camTarget.z, b.min[2] + margin, b.max[2] - margin);
      }

      // Indoors the camera stays under the ceiling and its lights: dragged up high it went through the dressing
      // room's ring light, a white slab across the corner of the screen (playtest 18 Dec, ref 12).
      const ceiling = CAMERA_CEILING[this.currentRoomId];
      if (ceiling !== undefined) camTarget.y = Math.min(camTarget.y, ceiling);
      // At the press top table: over his and the player's heads from the backdrop, onto the reporters' faces.
      const pressSeat = this.seated?.id === 'seat_top_table' && !this.sitTween;
      if (pressSeat) {
        camTarget.set(coachPos.x + 0.62, 1.9, -10.8);
        follow = 1 - Math.exp(-3 * dt);
      }
      this.camera.position.lerp(camTarget, this.snapFollow ? 1 : follow);
      this.snapFollow = false;
      // Aim a little ahead of him along the look axis, keeping the shoulder offset.
      this.camera.lookAt(
        pressSeat
          ? new THREE.Vector3(coachPos.x + 0.62, 1.1, -5.2)
          : coachPos
              .clone()
              .add(new THREE.Vector3(0, 1.5, 0))
              .addScaledVector(lookFwd, 0.75)
              .add(side),
      );
      if (this.exitFrom && this.exitLerp < 1) {
        // Leaving a focus shot: blend back to the follow camera over 0.42 s and reveal coach once clear of his head.
        this.exitLerp = Math.min(this.exitLerp + dt / 0.42, 1);
        const t = easeInOut(this.exitLerp);
        if (this.exitLerp >= 0.28 && this.coachPerson && !this.coachPerson.group.visible) {
          this.coachPerson.group.visible = true;
        }
        const followPos = camTarget.clone();
        const followQuat = this.camera.quaternion.clone();
        this.camera.position.lerpVectors(this.exitFrom.position, followPos, t);
        this.camera.quaternion.slerpQuaternions(this.exitFrom.quaternion, followQuat, t);
        this.camera.fov = THREE.MathUtils.lerp(this.exitFrom.fov, ROOM_FOLLOW_FOV, t);
        if (this.exitLerp >= 1) {
          this.exitFrom = null;
          if (this.coachPerson) this.coachPerson.group.visible = true;
        }
      } else {
        // With a wall or locker right behind him the arm pulls the camera into his head: hide him until it is clear.
        if (this.coachPerson) {
          this.coachPerson.group.visible =
            this.camera.position.distanceTo(head) > CAMERA_HIDES_COACH_WITHIN;
        }
        this.camera.fov = ROOM_FOLLOW_FOV;
      }
      this.camera.updateProjectionMatrix();
      if (this.exteriorNightActive) this.titleLook?.update(dt);
    } else {
      this.lookAroundController.update(dt, this.camera, headPositions);
      if (this.exteriorNightActive) this.titleLook?.update(dt);
    }
    const coachMotion = this.coachPerson?.motion;
    if (coachMotion) coachMotion.fidgets = ROOM_FIDGETS[this.currentRoomId] ?? DEFAULT_FIDGETS;
    this.peopleManager.update(dt, null, null);
    this.handsOnTable(dt);
    this.matchdayHum.update(
      !this.title && this.timeOfDayController.getBeat() === 'matchday',
      this.currentRoomId,
    );
    {
      const cab = this.corridorModel()?.cabinet;
      const cp = this.coachPerson?.group.position;
      if (cab && cp) {
        cab.setNear(this.currentRoomId === 'corridor' && Math.hypot(cp.x + 15.9, cp.z - 0.85) < 2.4);
        cab.update(dt);
      }
    }
    if (this.staff) {
      const shown = new Set<RoomId>([this.currentRoomId, ...this.shownRooms]);
      if (shown.has('exterior')) shown.add('training'); // the training pitch is in view from outside
      this.staff.setWanted('theo_training', !!this.groundsModel()?.hasDrill);
      // The groundsman mows by day midweek; on matchday he's at the stadium, and nobody mows in the dark.
      {
        const b = this.timeOfDayController.getBeat();
        this.staff.setWanted('groundsman', b === 'monday_morning' || b === 'wednesday_afternoon');
        const md = b === 'matchday';
        for (const id of ['steward_tunnel', 'official_corridor', 'ceo_corridor']) this.staff.setWanted(id, md);
        this.staff.setWanted('ceo', !md);
      }
      this.staff.update(dt, shown, this.coachPerson?.group.position ?? null);
    }
    if (this.squadPeople) {
      const shown = new Set<RoomId>([this.currentRoomId, ...this.shownRooms]);
      this.squadPeople.hidden = this.isFocused && this.isAngled3DFocus() === 'squad3d';
      this.squadPeople.update(
        dt,
        shown,
        this.timeOfDayController.getBeat(),
        this.coachPerson?.group.position ?? null,
        this.staff?.clipOf('theo_dressing') ?? null,
      );
    }
    if (this.pressPeople) {
      const shown = new Set<RoomId>([this.currentRoomId, ...this.shownRooms]);
      this.pressPeople.update(
        dt,
        shown,
        this.timeOfDayController.getBeat(),
        this.coachPerson?.group.position ?? null,
        this.seated?.id === 'seat_top_table' && !this.sitTween, // questions once he is in the chair
      );
    }

    // 2. Render Scene: the pool of lights goes to what the camera sees.
    this.lightPool.update(
      this.shownRooms.map((r) => this.loadedRooms.get(r)).filter((g): g is THREE.Group => !!g),
      this.camera.position,
    );
    this.renderer.render(this.scene, this.camera);
  }

  public dispose() {
    this.matchdayHum.dispose();
    this.isDisposed = true;
    this.passVeil?.remove();
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
    }
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('blur', this.clearKeys);
    document.removeEventListener('visibilitychange', this.onVisibility);
    if (document.pointerLockElement === this.renderer.domElement) document.exitPointerLock();
    this.surfaceManager.dispose();
    this.grass.dispose();
    this.squadPeople?.dispose();
    this.pressPeople?.dispose();
    this.renderer.dispose();
    evictFreedModelCaches();
    if (this.renderer.domElement.parentElement) {
      this.renderer.domElement.parentElement.removeChild(this.renderer.domElement);
    }
  }
}
