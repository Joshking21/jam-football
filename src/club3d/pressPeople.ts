// The press room on press days (Friday evening before the match, matchday after it): the game's three journalists
// (src/content/press.json: Priya Natarajan, Joe Kettering, Femi Adebayo-Clarke) on their own Meshy bodies
// (public/assets/models/press/reporter_*.glb, tools/blender/build_match_player.py), sat in the front rows.
//
// Life: Meshy's seated idles (shifting, crossing the legs, glancing at a phone) under the coach's life layer
// (motion.ts: breathing, glances, head turns), each with his own arm rest. They look up when the coach comes in and
// watch him at the top table. When he sits there, they ask the day's questions in turn (pressQuestions.ts): the
// first stands to ask, the rest ask from their seats; the asker's mouth moves with the words (a jaw drop in the
// shader, from the caption's rhythm, mouth.ts) and the question shows as a caption; the others turn to the asker.
// When he leaves the table, they pack up and walk out by the centre aisle, one after another, one texting.
// Three more reporters (Amina, Elena, Gareth) fill the rows; they don't ask, but they react with the rest.
//
// The room's mood (pressQuestions.pressMood, from the last results and any open League / FA case) shows in four
// seated reactions, bought once in Meshy's library and played on every reporter by bone name: after a good run they
// clap him in as he sits; after a defeat some sit with their arms crossed and one wags a finger at an answer; after
// a hiding (or with a case open) a couple sit back with their hands on their heads. A flash going off nearby turns
// their heads for a moment.
//
// The crew: an operator behind each TV camera on the riser (1 to 4, by the stakes: pressModel.pressCameraCount),
// standing with a hand on the pan bar and watching the stage, and two stills photographers on low stools either side
// of the stage, who lift their cameras and fire a flash now and then, more while the coach is at the table. All on
// the Meshy photographer (pitchside), each in his own jacket colour in place of the matchday bib.
import { audioEngine } from '../audio';
import * as THREE from 'three';
import type { GameState, Player } from '../core/types';
import { resolveMatchKits } from '../core/match/kits';
import { dressBody } from '../render3d/mocapRig';
import { armsFor, bodyFor, buildFor, loadPlayerBodies, type BodyName, type PlayerBody } from '../render3d/playerBodies';
import { lookForPlayer } from '../render3d/playerLook';
import type { RigKit } from '../render3d/playerRig';
import { loadModelAsset, cloneModelScene } from '../render3d/modelLoader';
import { clipsForBody, hipsHeight } from '../render3d/mocapRig';
import { restPalms, restWeight, settleArms, type ArmRest } from '../render3d/armRest';
import { PersonMotion } from './motion';
import { MouthAnimator } from './mouth';
import { hipOffset, sitAmount, SIT_CLIP_SECONDS, SIT_REACH } from './sit';
import { pressDayKey, pressMood, pressQuestions, type AskedQuestion, type PressMood } from './pressQuestions';
import type { RoomId, TimeOfDayBeat } from './types';
import { voiceQueue } from '../audio/voiceQueue';
import { pressCameraCount } from './pressModel';

/** press.glb (tools/blender/build_press.py), world coordinates. */
const DOOR_X = -5;
const STAGE_Z = -9.7;
/** The stacking chairs: 3 rows of 8 facing the top table (-z), a 2 m aisle down the middle. */
function chairAt(i: number): THREE.Vector3 {
  const r = Math.floor(i / 8);
  const k = i % 8;
  const side = k < 4 ? -1 : 1;
  const c = k % 4;
  return new THREE.Vector3(DOOR_X + side * (1.3 + c * 0.62), 0, STAGE_Z + 2.65 + r * 0.9);
}
/** The conference chair's seat top (models/press/presschair.glb, measured). */
const SEAT_TOP = 0.464;
/** The hip joint above the seat when sat (the seat of the trousers takes the rest). */
const HIP_OVER_SEAT = 0.13;
/** Where the coach sits at the top table: they look at him there. */
const TOP_TABLE_HEAD = new THREE.Vector3(-5.55, 1.45, -10.2);
// Out through the door (ClubScene opens it as they come up) and away down the corridor, before they are taken off.
const EXIT = [
  new THREE.Vector3(DOOR_X, 0, -6.6),
  new THREE.Vector3(DOOR_X, 0, -3.5),
  new THREE.Vector3(DOOR_X, 0, -1.6),
  new THREE.Vector3(DOOR_X - 6, 0, -1.2),
];
const WALK = 1.2;
type Glb = NonNullable<Awaited<ReturnType<typeof loadModelAsset>>>;

/** The TV cameras on the riser by the door (build_press.py): x of each, the riser's z and top. */
const CAMS_X = [-8.4, -6.9, -3.1, -1.6];
const RISER_Z = -3.75;
const RISER_TOP = 0.4;
const PAN_BAR = new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.55, metalness: 0.4 });
/** The photographers' spots either side of the stage, facing the coach's chair. */
const SNAPPERS = [new THREE.Vector3(-8.75, 0, -8.15), new THREE.Vector3(-1.45, 0, -8.35)];
/** Crew jackets in place of the orange matchday bib: charcoal, navy, black, dark olive, slate, brown. */
const JACKETS = ['#2b2d31', '#1f2a44', '#151618', '#3a3f2c', '#3c4650', '#4a3528'];
/** How much of the seated idle's own movement (shifting, leaning) is laid on its upright first frame. */
const SIT_LIFE = 0.33;

interface Who {
  id: string; // the journalist (press.json), or 'guest' for the player at the top table
  body: string; // models/press/reporter_<body>.glb
  chair: number;
  idle: 'SitIdleF' | 'SitIdleM' | 'Sit';
  arms: ArmRest;
  /** Walks out texting. */
  texts?: boolean;
  /** Fills a seat and reacts, but asks nothing (press.json has three journalists). */
  extra?: boolean;
}

/** Meshy's seated reactions (one purchase, shared by bone name): clap, hands on head, finger wag, arms crossed. */
const REACTIONS = ['SitClap', 'SitHandsHead', 'SitWagNo', 'SitArmsCrossed'] as const;
type Reaction = (typeof REACTIONS)[number];

/** Each as built: Priya sits upright and neat; Joe, heavy, sits back with his arms further out; Femi easy. */
const WHO: Who[] = [
  { id: 'journo_1', body: 'priya', chair: 2, idle: 'SitIdleF', arms: { out: 7, elbow: 12, palmBack: 0.3 } },
  { id: 'journo_2', body: 'joe', chair: 5, idle: 'SitIdleM', arms: { out: 12, elbow: 15, palmBack: 0.3 } },
  { id: 'journo_3', body: 'femi', chair: 9, idle: 'SitIdleM', arms: { out: 7, elbow: 13, palmBack: 0.35 }, texts: true },
  { id: 'extra_amina', body: 'amina', chair: 14, idle: 'SitIdleF', arms: { out: 7, elbow: 12, palmBack: 0.3 }, extra: true },
  { id: 'extra_elena', body: 'elena', chair: 11, idle: 'SitIdleF', arms: { out: 7, elbow: 12, palmBack: 0.3 }, extra: true, texts: true },
  { id: 'extra_gareth', body: 'gareth', chair: 18, idle: 'SitIdleM', arms: { out: 11, elbow: 15, palmBack: 0.3 }, extra: true },
];

type Pose = 'seated' | 'rising' | 'stand' | 'sitting' | 'walk' | 'gone';

interface Reporter {
  who: Who;
  group: THREE.Group;
  body: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  motion: PersonMotion;
  bones: Map<string, THREE.Object3D>;
  palms: Map<string, THREE.Vector3>;
  head: THREE.Object3D | null;
  /** Seat: the hips' spot (floor level), the stand mark in front of it, facing. */
  seat: THREE.Vector3;
  mark: THREE.Vector3;
  yaw: number;
  reach: number;
  drop: number;
  /** Where the seated idle puts his hips, against the coach's Sit (group space, yaw 0): to line the two up. */
  idleShift: THREE.Vector3;
  pose: Pose;
  t: number;
  path: THREE.Vector3[];
  /** Mouth: open amount (0..1) fed to the shader, and the caption rhythm. */
  mouth: { value: number };
  mouthAnim: MouthAnimator;
  /** Speaking: the words and how far through them (characters). */
  speaking: { text: string; at: number } | null;
  /** Ask the next question standing (else seated). */
  then: 'speak' | null;
  /** The seat's floor height against a press chair's (the top table's chairs stand on the stage). */
  base: number;
  /** Sitting with his arms crossed (a bad day) in place of the seated idle. */
  cross: boolean;
  /** A reaction playing (until `until` s), or one queued to start after `wait` s. */
  react: { name: Reaction; until: number } | null;
  queued: { name: Reaction; wait: number } | null;
  /** Hips under each seated pose against the coach's Sit (the idle's is `idleShift`), and where they are now. */
  shifts: Map<string, THREE.Vector3>;
  shiftNow: THREE.Vector3;
  /** A flash nearby: where, and how long he keeps looking. */
  glance: { at: THREE.Vector3; t: number } | null;
}

/** The player beside the coach at the top table: the press officer's chair (build_press.py: XC + 0.7). */
const GUEST_SEAT = new THREE.Vector3(-4.3, 0, -10.24 + 0.03);
/** The top table's chairs stand on the 0.26 m stage; their tufted seats sit about a press chair's height above it. */
const GUEST_BASE = 0.26;
/** Down off the stage: round the table end, down the front ramp, then the centre aisle out. */
const GUEST_EXIT = [new THREE.Vector3(-2.95, 0, -10.2), new THREE.Vector3(-2.95, 0, -8.75), new THREE.Vector3(-4.6, 0, -7.55)];

/** The floor under him: the stage (0.26 m, z -10.8..-8.6, x -8.5..-1.5), its ramp to -7.8, else the room floor. */
function floorY(x: number, z: number): number {
  if (x < -8.5 || x > -1.5 || z > -7.8 || z < -10.8) return 0;
  if (z <= -8.6) return 0.26;
  return 0.26 * ((-7.8 - z) / 0.8);
}

interface Crew {
  kind: 'operator' | 'snapper';
  /** Operators: which camera (shown when the stakes bring it out). */
  cam: number;
  group: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  motion: PersonMotion | null;
  bones: Map<string, THREE.Object3D>;
  palms: Map<string, THREE.Vector3>;
  arms: ArmRest;
  /** Snappers: shooting (camera up) or resting, and the time to the next flash / change. */
  shooting: boolean;
  next: number;
  flash: THREE.Sprite | null;
  flashT: number;
  /** Snappers: the stills camera in his hands. */
  dslr?: THREE.Group;
  /** Operators: the pan bar and its grip (in the room group, shown with him). */
  bar?: THREE.Mesh[];
}

const _v = new THREE.Vector3();

export class PressPeople {
  private crew: Crew[] = [];
  private cameras = 1;
  readonly group = new THREE.Group();
  private people: Reporter[] = [];
  /** The player at the top table (one of `people` while he is in), and what he is built from. */
  private guest: Reporter | null = null;
  private guestId: string | null = null;
  private bodies: Record<BodyName, PlayerBody> | null = null;
  private coachGltf: Glb | null = null;
  private guestClips = new Map<BodyName, THREE.AnimationClip[]>();
  private beat: TimeOfDayBeat | null = null;
  private state: GameState | null = null;
  private questions: AskedQuestion[] = [];
  /** The press conference: not started, asking question i, or over (they leave once he stands). */
  private session: { i: number; wait: number; asked: number; awaiting: AskedQuestion | null } | null = null;
  /** The photographers fire together for this long (a strong answer). */
  private burstT = 0;
  private over = false;
  private coachWasIn = false;
  private attention = 0;
  private mood: PressMood = 'neutral';
  /** A flash just went off (snappers), for the reporters' heads. */
  private flashAt: THREE.Vector3 | null = null;
  /** Shows a caption (the asker's name and question), or clears it. */
  public onCaption: ((text: string | null) => void) | null = null;
  /** A question waiting for the coach's answer (the answer cards), or null to take them away. */
  public onAsk: ((q: AskedQuestion | null) => void) | null = null;

  constructor() {
    this.group.name = 'PressPeople';
    this.group.visible = false;
  }

  async load() {
    const [coach, ...gltfs] = await Promise.all([
      loadModelAsset('models/coach.glb'),
      ...WHO.map((w) => loadModelAsset(`models/press/reporter_${w.body}.glb`)),
    ]);
    if (!coach) return;
    const COACH = ['Idle', 'Walk', 'QuickWalk', 'Sit', 'SitDown', 'StandUp', 'TalkOpen', 'Listen', 'Agree', 'LookAround'];
    // The reactions from the first body that carries them, shared with the rest by bone name.
    const donor = gltfs.find((g) => g && REACTIONS.every((n) => g.animations.some((c) => c.name === n)));
    WHO.forEach((who, i) => {
      const gltf = gltfs[i];
      if (!gltf) return;
      const own = gltf.animations.filter((c) => ['SitIdleF', 'SitIdleM', 'SitTalk', 'Phone', 'TextWalk'].includes(c.name));
      const ownReact = gltf.animations.filter((c) => (REACTIONS as readonly string[]).includes(c.name));
      const react = ownReact.length === REACTIONS.length || !donor
        ? ownReact
        : clipsForBody(donor.animations.filter((c) => (REACTIONS as readonly string[]).includes(c.name)), hipsHeight(gltf) / hipsHeight(donor));
      let clips = [...clipsForBody(coach.animations.filter((c) => COACH.includes(c.name)), hipsHeight(gltf) / hipsHeight(coach)), ...own, ...react];
      // Femi walks out texting: his walk is Meshy's texting walk.
      if (who.texts) {
        const tw = own.find((c) => c.name === 'TextWalk');
        if (tw) {
          const w = tw.clone();
          w.name = 'Walk';
          clips = [...clips.filter((c) => c.name !== 'Walk' && c.name !== 'QuickWalk'), w];
        }
      }
      const body = cloneModelScene(gltf);
      const bones = new Map<string, THREE.Object3D>();
      const mouth = { value: 0 };
      body.traverse((o) => {
        if ((o as THREE.Bone).isBone) bones.set(o.name, o);
        const mesh = o as THREE.SkinnedMesh;
        if (mesh.isSkinnedMesh) {
          mesh.castShadow = true;
          mesh.material = addMouth(mesh, mouth);
        }
      });
      const palms = restPalms((n) => bones.get(n));
      const group = new THREE.Group();
      group.name = `reporter_${who.body}`;
      group.add(body);
      const mixer = new THREE.AnimationMixer(body);
      const actions = new Map<string, THREE.AnimationAction>();
      for (const c of clips) actions.set(c.name, mixer.clipAction(c));
      // Meshy's seated idles start upright and spend most of their run hunched over the knees (a 'thinking' idle):
      // held at their upright first frame, with a third of the clip's movement laid on top so he still shifts.
      for (const n of ['SitIdleF', 'SitIdleM']) {
        const c = clips.find((k) => k.name === n);
        if (!c) continue;
        const add = THREE.AnimationUtils.makeClipAdditive(c.clone(), 0);
        add.name = `${n}Add`;
        actions.set(add.name, mixer.clipAction(add, undefined, THREE.AdditiveAnimationBlendMode));
      }
      const motion = new PersonMotion(group, body, actions, clips);
      motion.fidgets = [];
      const hips = hipsHeight(gltf);
      const seatChair = chairAt(who.chair);
      // Facing the top table (-z): the hips over the seat a touch back from its centre.
      const yaw = Math.PI;
      const seat = seatChair.clone().add(new THREE.Vector3(0, 0, 0.02));
      const reach = SIT_REACH * (hips / 0.9955);
      const mark = seat.clone().add(new THREE.Vector3(0, 0, -reach));
      const r: Reporter = {
        who,
        group,
        body,
        mixer,
        actions,
        motion,
        bones,
        palms,
        head: bones.get('Head') ?? null,
        seat,
        mark,
        yaw,
        reach,
        drop: hips - (SEAT_TOP + HIP_OVER_SEAT * (hips / 0.95)),
        idleShift: this.measureShift(body, mixer, actions, who.idle),
        shifts: new Map(REACTIONS.map((n) => [n, this.measureShift(body, mixer, actions, n, true)])),
        shiftNow: new THREE.Vector3(),
        cross: false,
        react: null,
        queued: null,
        glance: null,
        pose: 'seated',
        t: 0,
        path: [],
        mouth,
        mouthAnim: new MouthAnimator(),
        speaking: null,
        then: null,
        base: 0,
      };
      this.group.add(group);
      this.people.push(r);
      this.seatNow(r, 0);
    });
    const [photo, ground] = await Promise.all([
      loadModelAsset('models/pitchside/photographer.glb'),
      loadModelAsset('models/pitchside/groundsman.glb'),
    ]);
    if (photo) this.buildCrew(photo, coach, ground ?? photo);
    const bodies = await loadPlayerBodies();
    this.coachGltf = coach;
    this.bodies = bodies?.bodies ?? null;
    if (this.state && this.beat) this.placeGuest(this.state, this.beat);
  }

  /** Friday: the captain beside him; matchday: the man in form. Fit players only. */
  private guestFor(gs: GameState, beat: TimeOfDayBeat): Player | null {
    const club = gs.clubs[gs.userClubId];
    if (!club) return null;
    const squad = Object.values(gs.players).filter((p) => p.clubId === gs.userClubId && !p.injury);
    if (!squad.length) return null;
    const avg = (f: number[]) => (f.length ? f.reduce((a, b) => a + b, 0) / f.length : 0);
    if (beat === 'friday_evening') {
      const cap = squad.find((p) => p.id === club.tactics.captain);
      if (cap) return cap;
    }
    return [...squad].sort((a, b) => avg(b.form) - avg(a.form) || a.id.localeCompare(b.id))[0] ?? null;
  }

  private placeGuest(gs: GameState, beat: TimeOfDayBeat) {
    const p = this.bodies && this.coachGltf ? this.guestFor(gs, beat) : null;
    if ((p?.id ?? null) === this.guestId && (this.guest || !p)) return;
    if (this.guest) {
      this.guest.mixer.stopAllAction();
      this.group.remove(this.guest.group);
      this.people = this.people.filter((r) => r !== this.guest);
      this.guest = null;
    }
    this.guestId = p?.id ?? null;
    if (!p || !this.bodies || !this.coachGltf) return;
    const club = gs.clubs[gs.userClubId]!;
    const kits = resolveMatchKits(club, club);
    const isGK = p.positions[0]?.pos === 'GK';
    const kitSrc = isGK ? kits.homeGk : kits.homeOutfield;
    const look = lookForPlayer(p, isGK, kitSrc.shirt);
    const kit: RigKit = {
      shirt: kitSrc.shirt,
      shirt2: kitSrc.shirt2,
      shorts: kitSrc.shorts,
      socks: kitSrc.socks,
      text: kitSrc.text,
      pattern: kitSrc.pattern,
      skin: look.skin,
      hair: look.hair,
      number: p.squadNumber ?? undefined,
      look,
      heightCm: p.heightCm,
      isGK,
    };
    const bodyName = bodyFor(isGK, look, p.age, p.id, new Set());
    const body = this.bodies[bodyName];
    const heightScale = THREE.MathUtils.clamp((p.heightCm || 180) / 100, 1.62, 2.02) / body.stature;
    const dressed = dressBody(body, { kit, heightScale, build: buildFor(look), castShadow: true, name: `${p.firstName} ${p.lastName}`, number: p.squadNumber ?? undefined });
    let clips = this.guestClips.get(bodyName);
    if (!clips) {
      const COACH = ['Idle', 'Walk', 'Sit', 'SitDown', 'StandUp', 'Agree', 'Listen', 'LookAround'];
      clips = clipsForBody(this.coachGltf.animations.filter((c) => COACH.includes(c.name)), hipsHeight(body.gltf) / hipsHeight(this.coachGltf));
      this.guestClips.set(bodyName, clips);
    }
    const group = new THREE.Group();
    group.name = `press_guest_${p.lastName}`;
    group.add(dressed.root);
    const mixer = new THREE.AnimationMixer(dressed.root);
    const actions = new Map<string, THREE.AnimationAction>();
    for (const c of clips) actions.set(c.name, mixer.clipAction(c));
    const sit = clips.find((c) => c.name === 'Sit');
    if (sit) {
      const add = THREE.AnimationUtils.makeClipAdditive(sit.clone(), 0);
      add.name = 'SitAdd';
      actions.set(add.name, mixer.clipAction(add, undefined, THREE.AdditiveAnimationBlendMode));
    }
    const motion = new PersonMotion(group, dressed.root, actions, clips);
    motion.fidgets = [];
    const hips = hipsHeight(body.gltf) * heightScale;
    // The table is close in front: he stands up with the chair pushed back, not a full step forward.
    const reach = 0.16;
    const seat = GUEST_SEAT.clone();
    const r: Reporter = {
      who: { id: 'guest', body: bodyName, chair: -1, idle: 'Sit', arms: armsFor(bodyName) },
      group,
      body: dressed.root,
      mixer,
      actions,
      motion,
      bones: dressed.bones as Map<string, THREE.Object3D>,
      palms: restPalms((n) => dressed.bones.get(n)),
      head: dressed.bones.get('Head') ?? null,
      seat,
      mark: seat.clone().add(new THREE.Vector3(0, GUEST_BASE, reach)),
      yaw: 0,
      reach,
      drop: hips - (SEAT_TOP + HIP_OVER_SEAT * (hips / 0.95)),
      idleShift: new THREE.Vector3(),
      shifts: new Map(),
      shiftNow: new THREE.Vector3(),
      cross: false,
      react: null,
      queued: null,
      glance: null,
      pose: 'seated',
      t: 0,
      path: [],
      mouth: { value: 0 },
      mouthAnim: new MouthAnimator(),
      speaking: null,
      then: null,
      base: GUEST_BASE,
    };
    this.group.add(group);
    this.people.push(r);
    this.guest = r;
    this.seatNow(r, 0);
  }

  private buildCrew(photo: Glb, coach: Glb, other: Glb) {
    // Two faces on the riser: odd cameras are worked by the second body, so no two operators side by side match.
    const coachMoves = coach.animations.filter((c) => ['Idle', 'LookAround'].includes(c.name));
    const fromCoach = (b: Glb) => clipsForBody(coachMoves, hipsHeight(b) / hipsHeight(coach));
    const own = photo.animations.filter((c) => c.name === 'Rest' || c.name === 'Shoot');
    const flashTex = glowTexture();
    const make = (kind: Crew['kind'], k: number): Crew => {
      const src = kind === 'operator' && k % 2 === 1 ? other : photo;
      const body = cloneModelScene(src);
      const bones = new Map<string, THREE.Object3D>();
      body.traverse((o) => {
        if ((o as THREE.Bone).isBone) bones.set(o.name, o);
        const mesh = o as THREE.SkinnedMesh;
        if (mesh.isMesh) {
          mesh.castShadow = true;
          mesh.material = jacketMaterial(mesh.material as THREE.Material, JACKETS[(k * 2 + (kind === 'snapper' ? 1 : 0)) % JACKETS.length]!);
        }
      });
      const group = new THREE.Group();
      group.name = `press_${kind}_${k}`;
      group.add(body);
      const mixer = new THREE.AnimationMixer(body);
      const actions = new Map<string, THREE.AnimationAction>();
      const clips = kind === 'operator' ? fromCoach(src) : own;
      for (const c of clips) actions.set(c.name, mixer.clipAction(c));
      const c: Crew = {
        kind,
        cam: k,
        group,
        mixer,
        actions,
        motion: null,
        bones,
        palms: restPalms((n) => bones.get(n)),
        arms: src === photo ? { out: 9, elbow: 13, palmBack: 0.3 } : { out: 10, elbow: 16, palmBack: 0.4 },
        shooting: false,
        next: 2 + Math.random() * 4,
        flash: null,
        flashT: 0,
      };
      if (kind === 'operator') {
        c.motion = new PersonMotion(group, body, actions, clips);
        c.motion.fidgets = [];
        // On the riser behind his camera, facing the stage.
        group.position.set(CAMS_X[k]! + 0.06, RISER_TOP, RISER_Z + 0.4);
        // The pan bar: from the fluid head back and out to his left hand (the build has the head, not the bar).
        const from = new THREE.Vector3(CAMS_X[k]!, 1.76, RISER_Z + 0.02);
        const to = new THREE.Vector3(CAMS_X[k]! - 0.36, 1.4, RISER_Z + 0.46);
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, from.distanceTo(to), 6), PAN_BAR);
        bar.position.copy(from).add(to).multiplyScalar(0.5);
        bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
        const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.12, 8), PAN_BAR);
        grip.position.copy(to).addScaledVector(to.clone().sub(from).normalize(), -0.06);
        grip.quaternion.copy(bar.quaternion);
        this.group.add(bar, grip);
        c.bar = [bar, grip];
        group.rotation.y = Math.PI;
        const idle = actions.get('Idle');
        if (idle) idle.time = Math.random() * idle.getClip().duration;
        // The camera-top LED panel, lit while his camera is on: a soft glow at the lens end.
        const led = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, color: 0xfff1dc, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 }));
        led.scale.setScalar(0.32);
        led.position.set(0, 1.66 - RISER_TOP, -0.95);
        group.add(led);
      } else {
        // Sat on a low stool, the clip's own seated pose; the stool under his hips.
        const spot = SNAPPERS[k]!;
        group.position.copy(spot);
        group.rotation.y = Math.atan2(TOP_TABLE_HEAD.x - spot.x, TOP_TABLE_HEAD.z - spot.z);
        const rest = actions.get('Rest');
        rest?.play();
        mixer.update(0);
        body.updateMatrixWorld(true);
        const hips = bones.get('Hips')?.getWorldPosition(new THREE.Vector3());
        const box = new THREE.Box3();
        body.traverse((o) => {
          const sm = o as THREE.SkinnedMesh;
          if (sm.isSkinnedMesh) {
            sm.computeBoundingBox();
            box.union(sm.boundingBox!.clone().applyMatrix4(sm.matrixWorld));
          }
        });
        const lift = box.isEmpty() ? 0 : spot.y - box.min.y;
        body.position.y += lift;
        if (hips) group.add(stool(Math.max(0.3, hips.y + lift - spot.y - 0.1)));
        const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
        flash.scale.setScalar(0.9);
        flash.visible = false;
        this.group.add(flash);
        c.flash = flash;
        // His camera: a stills body with a lens and a flash gun, held between his hands each frame.
        c.dslr = stillsCamera();
        this.group.add(c.dslr);
      }
      this.group.add(group);
      return c;
    };
    for (let k = 0; k < CAMS_X.length; k++) this.crew.push(make('operator', k));
    for (let k = 0; k < SNAPPERS.length; k++) this.crew.push(make('snapper', k));
  }

  private updateCrew(dt: number, coachHead: THREE.Vector3 | null, atTable: boolean) {
    const look = coachHead ?? TOP_TABLE_HEAD;
    for (const c of this.crew) {
      const on = c.kind === 'snapper' || c.cam < this.cameras;
      c.group.visible = on;
      if (c.bar) for (const m of c.bar) m.visible = on;
      if (!on) continue;
      if (c.kind === 'operator' && c.motion) {
        c.motion.lookAt = look;
        c.motion.update(dt);
        c.motion.beforeMixer();
        c.mixer.update(dt);
        c.motion.afterMixer(dt);
        settleArms((n) => c.bones.get(n), c.group, c.palms, 0, 1, c.arms);
        // The left hand on the pan bar, behind and left of the head.
        // Left hand round the pan bar grip (he faces -z, so his left is -x), right hand on the lens's zoom rocker.
        c.motion.reachTo({ hand: 'Left', point: _v.set(CAMS_X[c.cam]! - 0.33, 1.43, RISER_Z + 0.43), weight: 1 });
        c.motion.reachTo({ hand: 'Right', point: _v.set(CAMS_X[c.cam]! + 0.13, 1.82, RISER_Z - 0.06), weight: 1 });
        continue;
      }
      // Photographers: rest, then a spell with the camera up and a few frames fired; more often at the table.
      c.next -= dt;
      // A strong answer: every camera goes up at once and fires fast.
      if (this.burstT > 0 && !c.shooting) c.next = 0;
      if (c.next <= 0) {
        c.shooting = !c.shooting;
        const shoot = c.actions.get('Shoot');
        const rest = c.actions.get('Rest');
        const [a, b] = c.shooting ? [shoot, rest] : [rest, shoot];
        if (a && b) {
          a.reset().play();
          b.crossFadeTo(a, 0.45, false);
        }
        c.next = c.shooting ? 3 + Math.random() * 4 : atTable ? 2 + Math.random() * 4 : 7 + Math.random() * 10;
        c.flashT = c.shooting ? 0.7 + Math.random() * 0.8 : 0;
      }
      if (c.dslr) {
        const l = c.bones.get('LeftHand');
        const r = c.bones.get('RightHand');
        if (l && r) {
          l.getWorldPosition(_v);
          r.getWorldPosition(c.dslr.position);
          c.dslr.position.add(_v).multiplyScalar(0.5);
          const yaw = c.group.rotation.y;
          c.dslr.position.add(_v.set(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(0.04));
          this.group.worldToLocal(c.dslr.position);
          c.dslr.rotation.set(c.shooting ? 0 : 0.9, yaw, 0, 'YXZ');
        }
      }
      if (c.shooting && c.flash) {
        c.flashT -= dt;
        if (c.flashT <= 0) {
          // A frame: the flash fires from the camera at his face.
          const head = c.bones.get('Head');
          if (head) {
            head.getWorldPosition(c.flash.position);
            c.flash.position.add(_v.set(Math.sin(c.group.rotation.y), 0.12, Math.cos(c.group.rotation.y)).multiplyScalar(0.22));
          }
          (c.flash.material as THREE.SpriteMaterial).opacity = 1;
          if (this.coachNear) void audioEngine.playSfx('camera_shutter', { volume: 0.3 + Math.random() * 0.2 });
          c.flash.visible = true;
          this.flashAt = c.flash.position.clone();
          c.flashT = this.burstT > 0 ? 0.12 + Math.random() * 0.25 : atTable ? 0.6 + Math.random() * 1.8 : 1.5 + Math.random() * 3;
        }
      }
      if (c.flash?.visible) {
        const m = c.flash.material as THREE.SpriteMaterial;
        m.opacity = Math.max(0, m.opacity - dt * 14);
        if (m.opacity <= 0) c.flash.visible = false;
      }
      c.mixer.update(dt);
    }
  }

  /** The Hips under the seated idle against under the coach's Sit, both from a group at the origin facing +z. */
  private measureShift(body: THREE.Object3D, mixer: THREE.AnimationMixer, actions: Map<string, THREE.AnimationAction>, idle: string, mid = false) {
    const hipsAt = (name: string, at = 0) => {
      const a = actions.get(name);
      if (!a) return null;
      mixer.stopAllAction();
      a.reset().play();
      a.time = at * a.getClip().duration;
      mixer.update(0);
      body.updateMatrixWorld(true);
      const h = body.getObjectByName('Hips');
      const p = h ? h.getWorldPosition(new THREE.Vector3()) : null;
      a.stop();
      return p;
    };
    const sit = hipsAt('Sit');
    // A reaction: where its hips sit half way through (they hardly move in these seated clips).
    const id = hipsAt(idle, mid ? 0.5 : 0);
    return sit && id ? sit.sub(id) : new THREE.Vector3();
  }

  /** Who is in and what they will ask: on press days only. */
  applyState(gs: GameState) {
    this.state = gs;
    this.cameras = pressCameraCount(gs);
    this.mood = pressMood(gs);
    // Mid-conference the questions stay as asked (answering the pending one changes the state).
    if (this.beat && !this.session) {
      this.questions = pressQuestions(gs, this.beat);
      this.placeGuest(gs, this.beat);
    }
  }

  private reset(beat: TimeOfDayBeat) {
    this.beat = beat;
    this.session = null;
    this.over = false;
    this.onCaption?.(null);
    this.onAsk?.(null);
    if (this.state) {
      this.questions = pressQuestions(this.state, beat);
      this.placeGuest(this.state, beat);
    }
    // A bad day: every other reporter sits with his arms crossed.
    let k = 0;
    for (const r of this.people) {
      r.group.visible = true;
      r.speaking = null;
      r.react = null;
      r.queued = null;
      r.cross = r !== this.guest && (this.mood === 'hostile' || this.mood === 'shock') && k++ % 2 === 0;
      this.seatNow(r, 0);
    }
    // Already answered today (this visit or before a reload): the room has emptied.
    if (this.state && this.state.roomPressDone === pressDayKey(this.state, beat)) {
      this.over = true;
      for (const r of this.people) r.pose = 'gone';
    }
  }

  /**
   * The coach answers the question waiting (by its index among the answers): the room reacts to what he said
   * (warm words clapped, fighting talk met with wagging fingers and a burst of flashes, a dull one with crossed
   * arms), his words show as the caption, and the next question follows. Returns the question answered.
   */
  answer(index: number): AskedQuestion | null {
    const s = this.session;
    const q = s?.awaiting;
    const a = q?.question?.answers[index];
    if (!s || !q || !a) return null;
    s.awaiting = null;
    this.onAsk?.(null);
    this.onCaption?.(`You: “${a.text}”`);
    // His answer in his own voice (captions-only if the file is missing).
    voiceQueue.cancel();
    if (q.question) voiceQueue.speakPressAnswer(q.question.id, a.id, a.text);
    const e = a.effects;
    const warmth = (e.fans ?? 0) + (e.squadMorale ?? 0);
    const spicy = /combative|defiant|dismissive|furious|aggressive|blunt|critical|ruthless|cheeky|challenging|frustrated|stubborn|bold|psychological/i.test(a.tone);
    const free = this.free().sort(() => Math.random() - 0.5);
    if (spicy) {
      this.burstT = 2.2;
      free.slice(0, 2).forEach((r, k) => (r.queued = { name: k === 0 ? 'SitWagNo' : 'SitHandsHead', wait: 0.5 + k * 0.7 }));
    } else if (warmth >= 3) {
      this.burstT = 1;
      free.slice(0, 3).forEach((r, k) => (r.queued = { name: 'SitClap', wait: 0.4 + k * 0.3 }));
    } else if (warmth < 0 || (e.board ?? 0) < 0) {
      free.slice(0, 2).forEach((r, k) => (r.queued = { name: 'SitArmsCrossed', wait: 0.6 + k * 0.8 }));
    } else {
      this.burstT = 0.6;
    }
    // The answer reads on screen, then the next hand goes up.
    s.wait = 2.5 + a.text.length / 18;
    return q;
  }

  /** The reporters who can react now: sat, quiet, nothing playing. */
  private free(): Reporter[] {
    return this.people.filter((p) => p !== this.guest && p.pose === 'seated' && !p.speaking && !p.react && !p.queued && !this.over);
  }

  /** As he sits at the top table: clapped in after a good run, hands on heads after a hiding. */
  private greet() {
    void audioEngine.playSfx('mic_tap', { volume: 0.5 });
    const free = this.free();
    if (this.mood === 'buoyant') {
      free.forEach((r, k) => {
        if (Math.random() < 0.8) r.queued = { name: 'SitClap', wait: 0.2 + k * 0.25 + Math.random() * 0.4 };
      });
    } else if (this.mood === 'shock') {
      free.sort(() => Math.random() - 0.5).slice(0, 2).forEach((r, k) => (r.queued = { name: 'SitHandsHead', wait: 0.6 + k * 1.1 }));
    }
  }

  /** While an answer comes: on a bad day, someone not asking shakes a finger at it now and then. */
  private answerReaction(asker: Reporter) {
    if (this.mood !== 'hostile' && this.mood !== 'shock') return;
    if (Math.random() > 0.55) return;
    const r = this.free().filter((p) => p !== asker).sort(() => Math.random() - 0.5)[0];
    if (r) r.queued = { name: Math.random() < 0.75 ? 'SitWagNo' : 'SitHandsHead', wait: 3.5 + Math.random() * 2 };
  }

  private startReaction(r: Reporter, name: Reaction) {
    const a = r.actions.get(name);
    if (!a) return;
    a.reset().setLoop(THREE.LoopOnce, 1);
    a.clampWhenFinished = true;
    a.timeScale = 1;
    a.fadeIn(0.35).play();
    for (const n of [r.who.idle, `${r.who.idle}Add`, 'SitArmsCrossed']) {
      const o = r.actions.get(n);
      if (o && o !== a && o.enabled) o.fadeOut(0.35);
    }
    r.react = { name, until: a.getClip().duration - 0.35 };
  }

  update(dt: number, shown: ReadonlySet<RoomId>, beat: TimeOfDayBeat, coach: THREE.Vector3 | null, coachAtTable: boolean) {
    const pressDay = beat === 'friday_evening';
    const on = shown.has('press') && pressDay && this.people.length > 0;
    this.group.visible = on;
    if (!pressDay) return;
    if (beat !== this.beat) this.reset(beat);
    if (!on) return;
    const inRoom = !!coach && coach.x > -10 && coach.x < 0 && coach.z > -11 && coach.z < -3;
    this.coachNear = inRoom;
    if (inRoom && !this.coachWasIn) this.attention = 3 + Math.random() * 2;
    this.coachWasIn = inRoom;
    this.attention = Math.max(0, this.attention - dt);
    this.conference(dt, coachAtTable);
    this.burstT = Math.max(0, this.burstT - dt);
    const coachHead = coach ? coach.clone().setY(coachAtTable ? TOP_TABLE_HEAD.y : 1.65) : null;
    this.updateCrew(dt, inRoom ? coachHead : null, coachAtTable);
    const asker = this.people.find((p) => p.speaking);
    // A flash: the reporters nearest it glance across (one in three of those within 4 m).
    if (this.flashAt) {
      for (const r of this.people) {
        if (r === this.guest || r.speaking || r.pose !== 'seated') continue;
        if (r.group.position.distanceTo(this.flashAt) < 4 && Math.random() < 0.33) r.glance = { at: this.flashAt.clone(), t: 0.5 + Math.random() * 0.4 };
      }
      this.flashAt = null;
    }
    for (const r of this.people) {
      if (r.pose === 'gone') {
        r.group.visible = false;
        continue;
      }
      this.behave(r, dt);
      // Where he looks: the one speaking, else the coach at the table (or as he comes in), else his own glances.
      if (r.glance) {
        r.glance.t -= dt;
        if (r.glance.t <= 0) r.glance = null;
      }
      if (r.glance) r.motion.lookAt = r.glance.at;
      else if (asker && asker !== r && asker.head) r.motion.lookAt = asker.head.getWorldPosition(new THREE.Vector3());
      else if (coachHead && (coachAtTable || this.attention > 0) && r.pose !== 'walk') r.motion.lookAt = coachHead;
      else r.motion.lookAt = null;
      this.speak(r, dt);
      r.motion.update(dt);
      r.motion.beforeMixer();
      r.mixer.update(dt);
      r.motion.afterMixer(dt);
      const seatedK = r.pose === 'seated' || r.pose === 'sitting' || r.pose === 'rising' ? 0 : 1;
      settleArms((n) => r.bones.get(n), r.group, r.palms, r.motion.currentSpeed, restWeight(r.motion.gesture, r.motion.gestureWeight) * seatedK, r.who.arms);
    }
  }

  /** The questions in turn while he sits at the top table; when he gets up after one at least, they leave. */
  private conference(dt: number, atTable: boolean) {
    if (this.over) return;
    if (!atTable) {
      if (this.session && this.session.asked > 0 && !this.people.some((p) => p.speaking)) this.leave();
      return;
    }
    if (!this.session) {
      this.session = { i: 0, wait: 2.5, asked: 0, awaiting: null };
      this.thanked = false;
      this.greet();
    }
    const s = this.session;
    if (s.awaiting) return;
    if (this.people.some((p) => p.speaking || p.pose === 'rising' || p.pose === 'sitting' || p.then)) return;
    s.wait -= dt;
    if (s.wait > 0) return;
    if (s.i >= this.questions.length) {
      // All answered: thanks from the front row, and the room starts to pack up once he stands.
      if (!this.thanked && s.asked > 0) {
        this.thanked = true;
        this.onCaption?.('That’s all we have time for. Thank you, gaffer.');
      }
      return;
    }
    const q = this.questions[s.i]!;
    const askers = this.people.filter((p) => p !== this.guest && !p.who.extra);
    const r = askers.find((p) => p.who.id === q.journalist.id) ?? askers[s.i % askers.length];
    if (!r) return;
    s.i += 1;
    s.asked += 1;
    this.onCaption?.(`${q.journalist.name}, ${q.journalist.outlet}: “${q.text}”`);
    if (q.question) voiceQueue.speakPressQuestion(q.question.id, q.question.voText, q.text);
    // The first question is asked standing; the rest from the seat.
    if (s.asked === 1 && r.pose === 'seated') {
      r.then = 'speak';
      r.speaking = null;
      this.pendingText.set(r, q.text);
      this.startRise(r);
    } else {
      r.speaking = { text: q.text, at: 0 };
      this.play(r, 'SitTalk', 0.4);
    }
    this.answerReaction(r);
    // Then the coach's answer: he picks it (the answer cards); a question without answers just gets a pause.
    if (q.question?.answers.length) {
      s.awaiting = q;
      this.onAsk?.(q);
    }
    s.wait = 6 + Math.random() * 3;
  }

  private thanked = false;
  /** The coach is in the room (the shutters are heard). */
  private coachNear = false;

  /** Someone walking out within reach of the corridor door (ClubScene holds it open for them). */
  nearDoor(): boolean {
    return this.people.some(
      (r) => r.pose === 'walk' && r.group.visible && Math.hypot(r.group.position.x - DOOR_X, r.group.position.z + 3.1) < 1.7,
    );
  }

  /** A conference under way: questions still to come or one waiting for his answer. */
  get inConference(): boolean {
    return !!this.session && !this.over && !this.thanked && this.session.asked > 0;
  }

  private pendingText = new Map<Reporter, string>();

  /** They pack up and go, one after another. */
  private leave() {
    this.over = true;
    this.onCaption?.(null);
    this.onAsk?.(null);
    this.people.forEach((r, k) => {
      r.t = -(0.8 + k * 1.6 + Math.random() * 0.8);
      r.path = r === this.guest
        ? [...GUEST_EXIT.map((p) => p.clone()), ...EXIT.map((p) => p.clone())]
        : [r.mark.clone(), new THREE.Vector3(DOOR_X, 0, r.mark.z), ...EXIT.map((p) => p.clone())];
    });
    // The player goes first, with the coach.
    if (this.guest) this.guest.t = -0.4;
  }

  private speak(r: Reporter, dt: number) {
    if (!r.speaking) {
      r.mouth.value += (0 - r.mouth.value) * Math.min(1, dt * 12);
      return;
    }
    // About 14 characters a second, like the captions.
    r.speaking.at += dt * 14;
    const shape = r.mouthAnim.updateFromCaption(r.speaking.text, Math.floor(r.speaking.at), dt);
    const want = shape === 'wide' ? 1 : shape === 'open' ? 0.7 : shape === 'small' ? 0.35 : 0;
    r.mouth.value += (want - r.mouth.value) * Math.min(1, dt * 18);
    if (r.speaking.at >= r.speaking.text.length + 6) {
      r.speaking = null;
      r.mouthAnim.reset();
      if (r.pose === 'stand') this.startSit(r);
      else if (r.pose === 'seated') this.restPose(r, 0.6);
    }
  }

  private behave(r: Reporter, dt: number) {
    const g = r.group;
    switch (r.pose) {
      case 'seated': {
        // Leaving: wait his turn, then get up.
        if (this.over && r.path.length) {
          r.react = null;
          r.queued = null;
          r.t += dt;
          if (r.t >= 0) this.startRise(r);
          return;
        }
        if (r.queued && !r.speaking) {
          r.queued.wait -= dt;
          if (r.queued.wait <= 0) {
            this.startReaction(r, r.queued.name);
            r.queued = null;
          }
        }
        if (r.react) {
          r.react.until -= dt;
          if (r.react.until <= 0) {
            r.react = null;
            this.restPose(r, 0.5);
          }
        }
        // The hips follow the pose playing (each seated clip sits a little differently on the chair).
        const want = (r.react && r.shifts.get(r.react.name)) || (r.cross && r.shifts.get('SitArmsCrossed')) || r.idleShift;
        r.shiftNow.lerp(want, Math.min(1, dt * 3));
        const shift = r.shiftNow.clone().applyAxisAngle(THREE.Object3D.DEFAULT_UP, r.yaw);
        g.position.copy(r.seat).setY(r.base - r.drop).add(shift);
        return;
      }
      case 'sitting':
      case 'rising': {
        r.t += dt;
        const u = Math.min(1, r.t / SIT_CLIP_SECONDS);
        const kind = r.pose === 'sitting' ? 'down' : 'up';
        const act = r.actions.get(kind === 'down' ? 'SitDown' : 'StandUp');
        if (act) act.time = u * act.getClip().duration;
        const off = hipOffset(sitAmount(kind, u), r.reach, r.drop);
        const fx = Math.sin(r.yaw);
        const fz = Math.cos(r.yaw);
        g.position.set(r.mark.x - fx * off.back, r.base - off.down, r.mark.z - fz * off.back);
        g.rotation.y = r.yaw;
        if (u < 1) return;
        if (kind === 'down') {
          this.seatNow(r, 0.5);
          return;
        }
        g.position.copy(r.mark);
        r.motion.seated = false;
        r.motion.enterLoco(0.3);
        if (r.then === 'speak') {
          r.pose = 'stand';
          r.then = null;
          const text = this.pendingText.get(r) ?? '';
          this.pendingText.delete(r);
          r.speaking = { text, at: 0 };
          r.motion.playGesture('TalkOpen');
        } else {
          r.pose = 'walk';
        }
        return;
      }
      case 'stand':
        // Asking: a hand out now and then while he talks.
        if (r.speaking && !r.motion.gesture && Math.random() < dt / 2.5) r.motion.playGesture(Math.random() < 0.7 ? 'TalkOpen' : 'Listen');
        return;
      case 'walk': {
        const goal = r.path[0];
        if (!goal) {
          r.pose = 'gone';
          return;
        }
        _v.copy(goal).sub(g.position).setY(0);
        const dist = _v.length();
        const want = Math.atan2(_v.x, _v.z);
        let d = want - r.yaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        r.yaw += THREE.MathUtils.clamp(d, -2.6 * dt, 2.6 * dt);
        g.rotation.y = r.yaw;
        if (Math.abs(d) < 0.7) g.position.addScaledVector(_v.normalize(), Math.min(dist, WALK * dt));
        g.position.y = floorY(g.position.x, g.position.z);
        if (dist < 0.06) r.path.shift();
        return;
      }
      default:
    }
  }

  private play(r: Reporter, name: string, fade = 0.25) {
    const a = r.actions.get(name);
    if (!a) return;
    const once = name === 'SitDown' || name === 'StandUp';
    a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    a.clampWhenFinished = once;
    a.timeScale = once ? 0 : 1;
    a.reset().fadeIn(fade).play();
    for (const [n, other] of r.actions) {
      if (n !== name && other.enabled && other.getEffectiveWeight() > 0 && !['Idle', 'Walk', 'QuickWalk'].includes(n))
        other.fadeOut(fade);
    }
  }

  /** Sat on his chair: the seated idle, hips lined up with where the coach's Sit puts them. */
  private seatNow(r: Reporter, fade: number) {
    r.motion.seated = true;
    r.motion.leaveLoco(0);
    this.restPose(r, fade);
    r.shiftNow.copy((r.cross && r.shifts.get('SitArmsCrossed')) || r.idleShift);
    r.pose = 'seated';
    r.yaw = r.who.id === 'guest' ? 0 : Math.PI;
    r.group.rotation.y = r.yaw;
    const shift = r.idleShift.clone().applyAxisAngle(THREE.Object3D.DEFAULT_UP, r.yaw);
    r.group.position.copy(r.seat).setY(r.base - r.drop).add(shift);
    r.group.visible = true;
  }

  /** Sat still: the seated idle held upright with some of its life on top, or the arms crossed (held at the end). */
  private restPose(r: Reporter, fade: number) {
    const cross = r.cross ? r.actions.get('SitArmsCrossed') : undefined;
    if (cross) {
      this.play(r, 'SitArmsCrossed', fade);
      cross.setLoop(THREE.LoopOnce, 1);
      cross.clampWhenFinished = true;
      cross.time = cross.getClip().duration * 0.999;
      cross.timeScale = 0;
      return;
    }
    this.play(r, r.who.idle, fade);
    const idle = r.actions.get(r.who.idle);
    if (idle) {
      idle.time = 0;
      idle.timeScale = 0;
    }
    const add = r.actions.get(`${r.who.idle}Add`);
    if (add) {
      add.reset().setLoop(THREE.LoopRepeat, Infinity).play();
      add.setEffectiveWeight(SIT_LIFE);
      add.time = Math.random() * add.getClip().duration;
    }
  }

  private startSit(r: Reporter) {
    r.motion.seated = true;
    r.motion.leaveLoco();
    this.play(r, 'SitDown');
    r.pose = 'sitting';
    r.t = 0;
  }

  private startRise(r: Reporter) {
    // From the idle's hip spot back to the coach's Sit, which the StandUp starts from.
    r.group.position.copy(r.seat).setY(r.base - r.drop);
    this.play(r, 'StandUp', 0.3);
    r.pose = 'rising';
    r.t = 0;
  }

  dispose() {
    for (const r of this.people) r.mixer.stopAllAction();
  }
}

/**
 * A jaw for a Meshy body (no jaw bone): in the bind pose, the chin and lower lip below the mouth line drop with
 * `open` (0..1), and the gap between the lips darkens. The mouth is found from the mesh itself: the nose tip is the
 * face's most forward point above the Head joint; the mouth line a fixed fraction of the head's height below it.
 */
function addMouth(mesh: THREE.SkinnedMesh, open: { value: number }): THREE.Material {
  const src = mesh.material as THREE.MeshStandardMaterial;
  const mat = src.clone();
  const sk = mesh.skeleton;
  const bindPos = (name: string) => {
    const i = sk.bones.findIndex((b) => b.name === name);
    if (i < 0) return null;
    const m = sk.boneInverses[i]!.clone().invert();
    // Bind (world) space to the geometry's own space.
    return new THREE.Vector3().setFromMatrixPosition(m).applyMatrix4(mesh.bindMatrixInverse);
  };
  const head = bindPos('Head');
  const top = bindPos('HeadTop_End');
  const toe = bindPos('LeftToeBase');
  const foot = bindPos('LeftFoot');
  const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (!head || !top || !pos) return mat;
  const hh = top.distanceTo(head);
  const fwdSign = toe && foot && toe.z < foot.z ? -1 : 1;
  // The nose tip: most forward vertex near the face's centre line, between the Head joint and the brow.
  let nose: THREE.Vector3 | null = null;
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    if (Math.abs(p.x - head.x) > 0.12 * hh || p.y < head.y + 0.05 * hh || p.y > head.y + 0.6 * hh) continue;
    if (!nose || p.z * fwdSign > nose.z * fwdSign) nose = p.clone();
  }
  if (!nose) return mat;
  const mouthY = nose.y - 0.2 * hh;
  const uniforms = {
    uOpen: open,
    uMouth: { value: new THREE.Vector4(head.x, mouthY, nose.z, hh) },
    uFwd: { value: fwdSign },
  };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uOpen;\nuniform vec4 uMouth;\nuniform float uFwd;\nvarying float vLipGap;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          float hh = uMouth.w;
          float dx = abs(position.x - uMouth.x);
          float front = smoothstep(-0.55 * hh, -0.25 * hh, (position.z - uMouth.z) * uFwd);
          float below = 1.0 - smoothstep(uMouth.y - 0.025 * hh, uMouth.y + 0.01 * hh, position.y);
          float chin = smoothstep(uMouth.y - 0.42 * hh, uMouth.y - 0.25 * hh, position.y);
          float wide = 1.0 - smoothstep(0.22 * hh, 0.42 * hh, dx);
          float w = front * below * chin * wide;
          transformed.y -= uOpen * 0.055 * hh * w;
          transformed.z -= uOpen * 0.015 * hh * w * uFwd;
          // The lips' gap: just at the line, across the mouth's width only.
          float line = 1.0 - smoothstep(0.0, 0.03 * hh, abs(position.y - uMouth.y + 0.008 * hh));
          vLipGap = uOpen * line * front * (1.0 - smoothstep(0.1 * hh, 0.17 * hh, dx));
        }`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLipGap;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= 1.0 - 0.75 * clamp(vLipGap, 0.0, 1.0);');
  };
  mat.customProgramCacheKey = () => 'reporter-mouth';
  return mat;
}

/** A soft round glow for the camera flash. */
function glowTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  if (x) {
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.18, 'rgba(235,242,255,0.85)');
    g.addColorStop(0.5, 'rgba(200,215,255,0.18)');
    g.addColorStop(1, 'rgba(200,215,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(c);
}

/** A plain low stool: the seat top at `h`. */
function stool(h: number): THREE.Group {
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
  g.traverse((o) => ((o as THREE.Mesh).castShadow = true));
  return g;
}

/**
 * The photographer's orange matchday bib as a plain jacket of `hex`: only strong, bright oranges, judged on the
 * texture's own (sRGB) values (measured: none of the skin passes), keeping the folds' shading.
 */
function jacketMaterial(src: THREE.Material, hex: string): THREE.Material {
  const m = (src as THREE.MeshStandardMaterial).clone();
  const col = { value: new THREE.Color(hex) };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uJacket = col;
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uJacket;
vec3 jkHsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + 1e-5)), d / (q.x + 1e-5), q.x);
}`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{
  vec3 hs = jkHsv(pow(max(diffuseColor.rgb, vec3(0.0)), vec3(1.0 / 2.2)));
  float k = smoothstep(0.01, 0.025, hs.x) * (1.0 - smoothstep(0.11, 0.13, hs.x)) * smoothstep(0.62, 0.72, hs.y) * smoothstep(0.28, 0.4, hs.z);
  // Hi-vis yellow (the groundsman body works a camera too): a press crew wears no tabard.
  k = max(k, smoothstep(0.13, 0.145, hs.x) * (1.0 - smoothstep(0.23, 0.26, hs.x)) * smoothstep(0.5, 0.62, hs.y) * smoothstep(0.4, 0.52, hs.z));
  diffuseColor.rgb = mix(diffuseColor.rgb, uJacket * (0.55 + 0.9 * hs.z), k);
}`,
      );
  };
  m.customProgramCacheKey = () => 'press-crew-jacket';
  return m;
}

/** A press photographer's camera: body, grip, lens and a flash gun on top (faces +z, about 0.3 m long). */
function stillsCamera(): THREE.Group {
  const g = new THREE.Group();
  const black = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.55, metalness: 0.2 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x0b1520, roughness: 0.1, metalness: 0.6 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.11, 0.08), black);
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.042, 0.17, 16), black);
  lens.rotation.x = Math.PI / 2;
  lens.position.set(0, -0.005, 0.12);
  const front = new THREE.Mesh(new THREE.CircleGeometry(0.034, 16), glass);
  front.position.set(0, -0.005, 0.206);
  const gun = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 0.06), black);
  gun.position.set(0, 0.1, 0.01);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.045, 0.02), new THREE.MeshStandardMaterial({ color: 0xe8e8e8, emissive: 0x333333 }));
  head.position.set(0, 0.105, 0.045);
  g.add(body, lens, front, gun, head);
  return g;
}
