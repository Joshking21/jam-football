// SPEC §11.25.1-11.25.4 ClubScene and scene manager
import * as THREE from 'three';
import type { OfficeModel } from './officeModel';
import type { RoomModelLike } from './roomModel';
import { RoomCollision } from './roomCollision';
import { tickWind } from './wind';
import type { GameState } from '../core/types';
import type { RoomId, FocusView, Hotspot } from './types';
import { ROOM_DEFINITIONS, buildRoomMesh, getRoomForScreen } from './rooms';
import { CoachWalkController } from './walk';
import { LookAroundController } from './lookAround';
import { PeopleManager } from './people';
import { TimeOfDayController } from './timeOfDay';
import { TalkSceneManager } from './talkScenes';
import { SurfaceManager } from './surfaces/SurfaceManager';
import { audioEngine } from '../audio';
import {
  tableCameraPose,
  surfaceFrame,
  surfaceCameraPose,
  easeInOut,
  type ScreenRect,
  type CameraPose,
} from './tableMode';
import { SCREEN_SURFACES } from './liveSurfaces';

/** The follow camera's field of view while walking. */
const ROOM_FOLLOW_FOV = 58;

export class ClubScene {
  private container: HTMLElement;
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
  private onTableSettled?: (settled: boolean) => void;
  // Live surfaces (liveSurfaces.ts): every screen lies on a surface like the table. The panel's aspect comes from
  // the mesh; laid is false when the room has no such mesh yet (the panel is then centred over the room).
  private onSurfaceInfo?: (info: { aspect: number; laid: boolean } | null) => void;
  private pendingFocus: { hotspotId: string; surfaceId: string } | null = null;
  // Collisions per room (roomCollision.ts), built once its model has loaded; null while building or without Rapier.
  private collisions = new Map<RoomId, RoomCollision | null>();
  /** The seat the coach is sitting in (a hotspot with `sit`), if any; a movement key stands him up. */
  private seated: Hotspot | null = null;
  /**
   * Sitting down / standing up in motion (0.8 s): he steps to the seat's mark and turns to face its way, then lowers
   * into it with the SitDown clip (StandUp in reverse); position, facing and height are eased here.
   */
  private sitTween: {
    kind: 'down' | 'up';
    t: number;
    from: THREE.Vector3;
    to: THREE.Vector3;
    yawFrom: number;
    yawTo: number;
    seat: Hotspot;
  } | null = null;
  private exitFrom: CameraPose | null = null;
  private exitLerp = 1;

  // Free Walking State (§24)
  private coachPerson: any = null;
  private currentPrompt: string | null = null;
  private nearestHotspot: any = null;
  private keysDown = {
    w: false,
    a: false,
    s: false,
    d: false,
    shift: false,
  };
  // Free-roam follow camera (GTA-style): free 360° yaw, no spring-back
  private camYaw = 0; // radians; 0 = camera behind coach looking toward -Z
  private camPitch = 0.15; // radians
  private camDist = 3.2; // metres, mouse wheel zooms

  constructor(container: HTMLElement) {
    this.container = container;

    // 1. Three.js Scene & Camera
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070b14);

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
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // 3. Lights & Time of Day
    const sun = new THREE.DirectionalLight(0xe6f0fa, 1.1);
    sun.position.set(-10, 15, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 1024;
    sun.shadow.mapSize.height = 1024;
    this.scene.add(sun);

    const ambient = new THREE.AmbientLight(0x90afcf, 0.4);
    this.scene.add(ambient);

    this.timeOfDayController = new TimeOfDayController();
    this.timeOfDayController.setLights(sun, ambient);

    // 4. Sub-controllers
    this.walkController = new CoachWalkController();
    this.lookAroundController = new LookAroundController();
    this.peopleManager = new PeopleManager();
    this.talkSceneManager = new TalkSceneManager();
    this.surfaceManager = new SurfaceManager();

    // 5. Initial Room setup
    this.loadRoom('office');
    this.lookAroundController.setRoom(ROOM_DEFINITIONS.office);
    audioEngine.setRoom('office');

    // Add 3D Coach to the world
    this.coachPerson = this.peopleManager.createPerson(
      'coach',
      'The Manager',
      'coach',
      [-12, 0, 5.8],
      0,
    );
    this.scene.add(this.coachPerson.group);

    // 6. Bind Input Events
    this.bindEvents();

    // 7. Start Render Loop
    this.lastTime = performance.now();
    this.renderLoop = this.renderLoop.bind(this);
    this.animFrameId = requestAnimationFrame(this.renderLoop);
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

  /** The focused hotspot's surface mesh in the current room, if the room has one. */
  private surfaceMesh(): THREE.Object3D | null {
    const id = this.focusHotspot?.surfaceId;
    if (!this.isFocused || !id) return null;
    return this.loadedRooms.get(this.currentRoomId)?.getObjectByName(id) ?? null;
  }

  /** Tell the panel the focused surface's shape (again once a room's model, and so its mesh, has loaded). */
  private refreshSurfaceInfo() {
    if (!this.isFocused || !this.focusHotspot?.surfaceId) return;
    const mesh = this.surfaceMesh();
    if (mesh && this.coachPerson) this.coachPerson.group.visible = false;
    const frame = mesh ? surfaceFrame(mesh, this.surfaceViewer()) : null;
    this.onSurfaceInfo?.(
      frame ? { aspect: frame.width / frame.height, laid: true } : { aspect: 16 / 10, laid: false },
    );
  }

  private isSurfaceFocus(): boolean {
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
    const target = SCREEN_SURFACES[screen];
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
            ? { position: def.cameraRail.position, target: def.cameraRail.target, fov: def.cameraRail.fov }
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
    // On a live surface the camera is the coach's eyes: hide him so his head isn't in the shot.
    const mesh = this.surfaceMesh();
    if (mesh && this.coachPerson) this.coachPerson.group.visible = false;
    this.refreshSurfaceInfo();
    if (document.pointerLockElement) document.exitPointerLock();
    this.clearKeys();
    if (this.onFocusChange) this.onFocusChange(true, hotspot);
  }

  /** Focus a hotspot in the current room by id (used by ?focus= for captures). */
  public focusById(hotspotId: string) {
    const spot = ROOM_DEFINITIONS[this.currentRoomId]?.hotspots.find((h) => h.id === hotspotId);
    if (spot) this.enterFocus(spot);
  }

  public exitFocus() {
    if (this.isFocused) {
      this.exitFrom = this.currentPose();
      this.exitLerp = 0;
    }
    this.focusTarget = null;
    this.focusHotspot = null;
    this.isFocused = false;
    this.focusLerp = 0;
    this.setTableSettled(false);
    this.onSurfaceInfo?.(null);
    if (this.coachPerson) this.coachPerson.group.visible = true;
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
    let g = this.loadedRooms.get(roomId);
    if (!g) {
      g = buildRoomMesh(roomId);
      g.visible = false;
      this.loadedRooms.set(roomId, g);
      this.scene.add(g);
      const model = g.userData.model as RoomModelLike | undefined;
      g.userData.modelReady = !model;
      const grp = g;
      if (model) void model.ready.then(() => (grp.userData.modelReady = true));
    }
    return g;
  }

  /**
   * Load every room quietly in the background, one at a time, and compile its shaders, so walking into a room never
   * shows black while it loads (docs/WIP-club-build.md §5.1). Collisions are built ahead too.
   */
  private preloading = false;
  private async preloadRooms() {
    if (this.preloading) return;
    this.preloading = true;
    const order: RoomId[] = ['corridor', 'dressing', 'boardroom', 'press', 'tunnel', 'training', 'exterior', 'office'];
    for (const id of order) {
      if (this.isDisposed) return;
      const g = this.roomGroup(id);
      const model = g.userData.model as RoomModelLike | undefined;
      if (model) await model.ready;
      if (this.isDisposed) return;
      // Compile its materials against the scene's lights (visible only for this synchronous call).
      const was = g.visible;
      g.visible = true;
      try {
        this.renderer.compile(g, this.camera, this.scene);
      } catch {
        /* compiling ahead is only an optimisation */
      }
      g.visible = was;
      this.ensureCollision(id, g, false);
      await new Promise((r) => setTimeout(r, 250)); // let the frame rate breathe between rooms
    }
  }

  private loadRoom(roomId: RoomId) {
    const target = this.roomGroup(roomId);
    // Only the current room is visible (§11.25.1). If its model is still loading, the room he came from stays on
    // screen until it is ready, then hands over: never a black room.
    const swap = () => {
      for (const [id, grp] of this.loadedRooms.entries()) grp.visible = id === this.currentRoomId;
    };
    if (target.userData.modelReady) swap();
    else {
      target.visible = false;
      const model = target.userData.model as RoomModelLike | undefined;
      void model?.ready.then(() => this.currentRoomId === roomId && swap());
    }
    if (!this.preloading) setTimeout(() => void this.preloadRooms(), 1500);
    // Indoors there is no sky haze (the grounds set it for the exterior and the training ground).
    if (roomId !== 'exterior' && roomId !== 'training') this.scene.fog = null;


    this.currentRoomId = roomId;
    const def = ROOM_DEFINITIONS[roomId];
    if (def) {
      this.lookAroundController.setRoom(def);
      if (this.coachPerson) {
        this.coachPerson.group.position.set(def.doorPosition[0], 0, def.doorPosition[2]);
      }
    }
    audioEngine.setRoom(roomId);

    const roomGroup = this.loadedRooms.get(roomId);
    if (roomGroup) this.ensureCollision(roomId, roomGroup);
    const pending = this.pendingFocus;
    this.pendingFocus = null;
    if (pending) {
      // Rooms with a model focus once the model (and its surfaces) is in.
      const model = roomGroup?.userData.model as RoomModelLike | undefined;
      if (model) void model.ready.then(() => this.currentRoomId === roomId && this.focusSurface(pending));
      else this.focusSurface(pending);
    }
    if (roomGroup) {
      this.surfaceManager.bindToRoom(roomGroup);
      // The office model loads after the box room: re-bind its live surfaces once it's in.
      const office = roomGroup.userData.model as RoomModelLike | undefined;
      if (office) {
        void office.ready.then((ok) => {
          if (ok && this.currentRoomId === roomId) {
            this.surfaceManager.bindToRoom(roomGroup);
            this.refreshSurfaceInfo();
          }
          if (ok && this.lastGameState) office.applyState?.(this.lastGameState);
        });
      }
    }
  }

  private lastGameState: GameState | null = null;

  /** Lower the coach into a chair: feet on the seat's mark, facing its way, the Sit clip, hips on the seat. */
  private sitDown(seat: Hotspot) {
    const coach = this.coachPerson;
    if (!coach || !seat.sit) return;
    this.seated = seat;
    const floor = seat.position[1];
    const seatY = floor - 0.45 + (seat.sit.seatY ?? 0);
    this.sitTween = {
      kind: 'down',
      t: 0,
      from: coach.group.position.clone(),
      to: new THREE.Vector3(seat.position[0], seatY, seat.position[2]),
      yawFrom: coach.group.rotation.y,
      yawTo: seat.sit.yaw,
      seat,
    };
    this.peopleManager.playClip('coach', 'SitDown');
    this.onInteractionPromptChange?.('[W/A/S/D] · Stand up');
    this.currentPrompt = '[W/A/S/D] · Stand up';
  }

  /** Ease the coach into or out of the chair: rise/fall in the middle of the clip, turn early, settle late. */
  private stepSitTween(dt: number) {
    const tw = this.sitTween;
    const coach = this.coachPerson;
    if (!tw || !coach) return;
    tw.t = Math.min(tw.t + dt / 0.8, 1);

    const turn = easeInOut(Math.min(1, tw.t * 1.8));
    // Over the ground he moves early (sitting) or late (standing); up and down follows the clip's middle.
    const glide = tw.kind === 'down' ? easeInOut(Math.min(1, tw.t * 1.6)) : easeInOut(Math.max(0, tw.t * 1.6 - 0.6));
    const lift = tw.kind === 'down' ? easeInOut(Math.max(0, (tw.t - 0.25) / 0.6)) : easeInOut(Math.min(1, tw.t / 0.6));
    coach.group.position.x = THREE.MathUtils.lerp(tw.from.x, tw.to.x, glide);
    coach.group.position.z = THREE.MathUtils.lerp(tw.from.z, tw.to.z, glide);
    coach.group.position.y = THREE.MathUtils.lerp(tw.from.y, tw.to.y, lift);
    let dyaw = tw.yawTo - tw.yawFrom;
    dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw)); // the short way round
    coach.group.rotation.y = tw.yawFrom + dyaw * turn;
    if (tw.t >= 1) {
      this.sitTween = null;
      this.peopleManager.playClip('coach', tw.kind === 'down' ? 'Sit' : 'Idle');
      coach.group.position.copy(tw.to);
    }
  }

  private standUp() {
    const coach = this.coachPerson;
    const seat = this.seated;
    if (!coach || !seat?.sit) return;
    this.seated = null;
    this.peopleManager.playClip('coach', 'StandUp');
    // Push the chair back and stand where there's room: in front, behind, then either side.
    const yaw = seat.sit.yaw;
    const col = this.collisions.get(this.currentRoomId);
    const tries = [
      [Math.sin(yaw) * 0.6, Math.cos(yaw) * 0.6],
      [-Math.sin(yaw) * 0.65, -Math.cos(yaw) * 0.65],
      [Math.cos(yaw) * 0.7, -Math.sin(yaw) * 0.7],
      [-Math.cos(yaw) * 0.7, Math.sin(yaw) * 0.7],
    ];
    const at = (d: number[]) => new THREE.Vector3(seat.position[0] + d[0]!, seat.position[1], seat.position[2] + d[1]!);
    const spot = tries.map(at).find((p) => !col || col.isClear(p)) ?? at(tries[1]!);
    this.sitTween = {
      kind: 'up',
      t: 0,
      from: coach.group.position.clone(),
      to: spot,
      yawFrom: coach.group.rotation.y,
      yawTo: coach.group.rotation.y,
      seat,
    };
  }

  private ensureCollision(roomId: RoomId, group: THREE.Group, place = true) {
    const existing = this.collisions.get(roomId);
    if (existing) {
      if (place) this.placeCoachInside(roomId);
      return;
    }
    if (this.collisions.has(roomId)) return; // building
    this.collisions.set(roomId, null);
    const model = group.userData.model as RoomModelLike | undefined;
    const ready = model ? model.ready : Promise.resolve(true);
    void ready
      .then(() => RoomCollision.create(group))
      .then((c) => {
        this.collisions.set(roomId, c);
        if (c && place && this.currentRoomId === roomId) this.placeCoachInside(roomId);
      });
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
    for (const grp of this.loadedRooms.values())
      (grp.userData.model as RoomModelLike | undefined)?.applyState?.(gs);
  }

  /** A room the coach walks through on the way somewhere: just show it (no placing, no screens). */
  private showPassingRoom(roomId: RoomId) {
    const g = this.roomGroup(roomId);
    if (!g.userData.modelReady) return; // still loading: keep showing where he is
    for (const [id, grp] of this.loadedRooms.entries()) grp.visible = id === roomId;
    if (roomId !== 'exterior' && roomId !== 'training') this.scene.fog = null;
    // The follow camera keeps to this room's bounds while he walks through it; arrival sets the target room.
    this.currentRoomId = roomId;
    audioEngine.setRoom(roomId);
  }

  public goToRoom(targetRoomId: RoomId, walksEnabled = true) {
    if (this.currentRoomId === targetRoomId) return;

    if (!walksEnabled) {
      this.loadRoom(targetRoomId);
      return;
    }

    const started = this.walkController.startWalk(
      this.currentRoomId,
      targetRoomId,
      walksEnabled,
      () => {
        this.loadRoom(targetRoomId);
      },
      (passing) => this.showPassingRoom(passing),
    );

    if (!started) {
      this.loadRoom(targetRoomId);
    }
  }

  public goToScreen(screen: string, walksEnabled = true) {
    const targetRoom = getRoomForScreen(screen);
    this.goToRoom(targetRoom, walksEnabled);
  }

  private bindEvents() {
    const el = this.renderer.domElement;

    el.addEventListener('contextmenu', (e) => e.preventDefault());

    el.addEventListener('mousedown', (e) => {
      this.lookAroundController.onMouseDown(e.button);
    });

    window.addEventListener('mouseup', (e) => {
      this.lookAroundController.onMouseUp(e.button);
    });

    el.addEventListener('mousemove', (e) => {
      const locked = document.pointerLockElement === el;
      if (this.isFreeRoam && !this.isFocused && (locked || e.buttons === 2)) {
        this.camYaw -= e.movementX * 0.0035;
        this.camPitch = THREE.MathUtils.clamp(this.camPitch + e.movementY * 0.0025, -0.35, 0.9);
        return;
      }
      if (e.buttons === 2) {
        this.lookAroundController.onMouseMove(e.movementX, e.movementY);
      }
    });

    el.addEventListener(
      'wheel',
      (e) => {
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

    window.addEventListener('keydown', (e) => {
      // Ignore if typing in input
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement).tagName)) {
        return;
      }

      if (this.walkController.isWalking()) {
        // Any click or key skips walk (§11.25.2)
        this.walkController.skip();
        return;
      }

      const key = e.key.toLowerCase();
      const move = ClubScene.moveKey(key);
      if (move) {
        this.keysDown[move] = true;
        if (key.startsWith('arrow')) e.preventDefault(); // no page scroll
      }
      if (e.shiftKey) this.keysDown.shift = true;

      if (key === 'e' && this.nearestHotspot?.sit && !this.seated) {
        this.sitDown(this.nearestHotspot);
      } else if (key === 'e') {
        if (this.nearestHotspot && this.nearestHotspot.opens) {
          const opens = this.nearestHotspot.opens as any;
          if (opens.room) {
            this.goToRoom(opens.room, true);
          }
          if (opens.screen && this.onHotspotClick) {
            // Screens open through the store, so the top bar and the panel follow.
            this.onHotspotClick(this.nearestHotspot.id, opens.screen);
          } else if (this.nearestHotspot.focusView) {
            this.enterFocus(this.nearestHotspot);
          }
        }
      }

      if (key === 'escape' && this.isFocused && !e.defaultPrevented) {
        this.exitFocus();
      }

      this.lookAroundController.onKeyDown(e);
    });

    window.addEventListener('keyup', (e) => {
      const move = ClubScene.moveKey(e.key.toLowerCase());
      if (move) this.keysDown[move] = false;
      if (!e.shiftKey) this.keysDown.shift = false;
    });

    el.addEventListener('click', (e) => {
      if (this.walkController.isWalking()) {
        this.walkController.skip();
        return;
      }

      // Click the world to take mouse look (Esc gives the cursor back)
      if (this.isFreeRoam && !this.isFocused && document.pointerLockElement !== el) {
        el.requestPointerLock?.();
      }
    });

    window.addEventListener('resize', this.onResize);
  }

  private static moveKey(key: string): 'w' | 'a' | 's' | 'd' | null {
    if (key === 'w' || key === 'arrowup') return 'w';
    if (key === 's' || key === 'arrowdown') return 's';
    if (key === 'a' || key === 'arrowleft') return 'a';
    if (key === 'd' || key === 'arrowright') return 'd';
    return null;
  }

  private clearKeys = () => {
    this.keysDown.w = this.keysDown.a = this.keysDown.s = this.keysDown.d = false;
    this.keysDown.shift = false;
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
    return surfaceCameraPose(frame, this.tableRect, viewport, level ? 1.15 : undefined);
  }

  private onResize = () => {
    if (!this.container || this.isDisposed) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  /** One frame; a throw is logged and never stops the next frame (a single bad frame mustn't freeze the club). */
  private renderLoop(now: number) {
    if (this.isDisposed) return;
    try {
      this.frame(now);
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
    this.walkController.update(dt);
    tickWind(dt);
    // Chairs he has nudged slide and settle (roomCollision.ts).
    this.collisions.get(this.currentRoomId)?.step(dt);
    const shown = this.loadedRooms.get(this.currentRoomId);
    (shown?.userData.model as RoomModelLike | undefined)?.update?.(dt, this.timeOfDayController.getBeat());

    // 1b. WASD Free Walking (§24) — disabled while focused on a surface
    if (this.coachPerson && !this.walkController.isWalking() && !this.isFocused) {
      // Move relative to where the camera faces
      const fwd = (this.keysDown.w ? 1 : 0) - (this.keysDown.s ? 1 : 0);
      const strafe = (this.keysDown.d ? 1 : 0) - (this.keysDown.a ? 1 : 0);
      const sy = Math.sin(this.camYaw);
      const cy = Math.cos(this.camYaw);
      const dx = -sy * fwd + cy * strafe;
      const dz = -cy * fwd - sy * strafe;

      let isMoving = dx !== 0 || dz !== 0;
      if (isMoving && this.seated && !this.sitTween) this.standUp();
      if (this.sitTween) {
        this.stepSitTween(dt);
        isMoving = false;
      } else if (this.seated) isMoving = false;

      if (isMoving) {
        const moveVec = new THREE.Vector3(dx, 0, dz).normalize();
        const speed = this.keysDown.shift ? 5.8 : 3.4; // m/s
        const deltaPos = moveVec.clone().multiplyScalar(speed * dt);

        const curPos = this.coachPerson.group.position;
        const col = this.collisions.get(this.currentRoomId);
        if (col) {
          // Walls, desks, lockers and closed doors stop him; he slides along them (roomCollision.ts).
          curPos.copy(col.move(curPos, deltaPos));
        } else {
          const b = ROOM_DEFINITIONS[this.currentRoomId].bounds;
          const margin = 0.35;
          curPos.x = THREE.MathUtils.clamp(curPos.x + deltaPos.x, b.min[0] + margin, b.max[0] - margin);
          curPos.z = THREE.MathUtils.clamp(curPos.z + deltaPos.z, b.min[2] + margin, b.max[2] - margin);
        }

        const facing = Math.atan2(moveVec.x, moveVec.z);
        this.coachPerson.group.rotation.y = facing;

        const targetClip = this.keysDown.shift ? 'Run' : 'Walk';
        if (this.coachPerson.currentClip !== targetClip) {
          this.peopleManager.playClip('coach', targetClip);
        }
      } else {
        if (this.coachPerson.currentClip === 'Walk' || this.coachPerson.currentClip === 'Run') {
          this.peopleManager.playClip('coach', 'Idle');
        }
      }

      // Check proximity to Hotspots for [E] prompt
      const def = ROOM_DEFINITIONS[this.currentRoomId];
      if (def) {
        let closest: any = null;
        let minDist = 2.0;

        for (const spot of def.hotspots) {
          const sPos = new THREE.Vector3(...spot.position);
          const dist = this.coachPerson.group.position.distanceTo(sPos);
          if (dist < minDist) {
            minDist = dist;
            closest = spot;
          }
        }

        this.nearestHotspot = closest;
        if (this.seated) closest = null; // seated: the prompt stays "Stand up"
        // In the corridor, the brass lamp over the door the coach is at lights up (§11.25.1).
        if (this.currentRoomId === 'corridor') {
          const model = this.loadedRooms.get('corridor')?.userData.model as
            | { setHoverDoor?: (room: string | null) => void }
            | undefined;
          model?.setHoverDoor?.(closest?.id?.startsWith('door_') ? closest.id.slice(5) : null);
        }
        if (this.currentRoomId === 'office') {
          const model = this.loadedRooms.get('office')?.userData.model as
            | { setDoorOpen?: (open: boolean) => void }
            | undefined;
          model?.setDoorOpen?.(closest?.id === 'office_door');
        }
        const prompt = this.seated ? '[W/A/S/D] · Stand up' : closest ? `[E] · ${closest.name}` : null;
        if (prompt !== this.currentPrompt) {
          this.currentPrompt = prompt;
          if (this.onInteractionPromptChange) {
            this.onInteractionPromptChange(prompt);
          }
        }
      }
    }

    const headPositions = this.peopleManager.getAll().map((p) => {
      return [p.position[0], p.position[1] + 1.62, p.position[2]] as [number, number, number];
    });

    const tablePose = this.isSurfaceFocus() && this.tableRect ? this.surfacePose() : null;
    if (tablePose && this.focusFrom) {
      // Table mode: ease from the starting shot onto the pose that lays the board on the screen (0.8 s)
      this.focusLerp = Math.min(this.focusLerp + dt / 0.8, 1);
      const t = easeInOut(this.focusLerp);
      this.camera.position.lerpVectors(this.focusFrom.position, tablePose.position, t);
      this.camera.quaternion.slerpQuaternions(this.focusFrom.quaternion, tablePose.quaternion, t);
      this.camera.fov = THREE.MathUtils.lerp(this.focusFrom.fov, tablePose.fov, t);
      this.camera.updateProjectionMatrix();
      if (this.focusLerp >= 1) this.setTableSettled(true);
    } else if (this.isSurfaceFocus()) {
      // Waiting a frame for the panel to report where it sits; hold the shot.
    } else if (this.isFocused && this.focusTarget) {
      // Smoothly animate camera to the focus position
      this.focusLerp = Math.min(this.focusLerp + dt * 2.5, 1);
      const t = 1 - Math.pow(1 - this.focusLerp, 3); // ease-out cubic

      const targetPos = new THREE.Vector3(...this.focusTarget.position);
      const targetLook = new THREE.Vector3(...this.focusTarget.target);

      this.camera.position.lerp(targetPos, t * 0.12 + 0.02);
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, this.focusTarget.fov, t * 0.1);
      this.camera.lookAt(targetLook);
      this.camera.updateProjectionMatrix();
      // A screen with no surface mesh yet shows once the shot has settled (centred panel).
      if (this.focusHotspot?.surfaceId && this.focusLerp >= 1) this.setTableSettled(true);
    } else if (this.isFreeRoam && this.coachPerson) {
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
      const camTarget = coachPos.clone().add(camOffset);

      const b = ROOM_DEFINITIONS[this.currentRoomId].bounds;
      const margin = 0.35;
      camTarget.x = THREE.MathUtils.clamp(camTarget.x, b.min[0] + margin, b.max[0] - margin);
      camTarget.y = THREE.MathUtils.clamp(camTarget.y, b.min[1] + margin, b.max[1] - margin);
      camTarget.z = THREE.MathUtils.clamp(camTarget.z, b.min[2] + margin, b.max[2] - margin);

      this.camera.position.lerp(camTarget, 0.15);
      this.camera.lookAt(coachPos.clone().add(new THREE.Vector3(0, 1.25, 0)));
      if (this.exitFrom && this.exitLerp < 1) {
        // Leaving a focus shot: blend out over 0.6 s instead of snapping to the follow camera
        this.exitLerp = Math.min(this.exitLerp + dt / 0.6, 1);
        const t = easeInOut(this.exitLerp);
        const followPos = camTarget.clone();
        const followQuat = this.camera.quaternion.clone();
        this.camera.position.lerpVectors(this.exitFrom.position, followPos, t);
        this.camera.quaternion.slerpQuaternions(this.exitFrom.quaternion, followQuat, t);
        this.camera.fov = THREE.MathUtils.lerp(this.exitFrom.fov, ROOM_FOLLOW_FOV, t);
        if (this.exitLerp >= 1) this.exitFrom = null;
      } else {
        this.camera.fov = ROOM_FOLLOW_FOV;
      }
      this.camera.updateProjectionMatrix();
    } else {
      this.lookAroundController.update(dt, this.camera, headPositions);
    }
    this.peopleManager.update(dt, null, null);

    // 2. Render Scene
    this.renderer.render(this.scene, this.camera);
  }

  public dispose() {
    this.isDisposed = true;
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
    }
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('blur', this.clearKeys);
    if (document.pointerLockElement === this.renderer.domElement) document.exitPointerLock();
    this.surfaceManager.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement) {
      this.renderer.domElement.parentElement.removeChild(this.renderer.domElement);
    }
  }
}
