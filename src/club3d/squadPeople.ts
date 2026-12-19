// Players in the home dressing room between sessions (not on matchday: then they're lined up in the tunnel). Four of
// the real squad, each at his own locker (the one with his name on it, dressingModel.ts), on the match bodies dressed
// as himself: his skin, height and build, his name and number on the back (render3d/playerBodies.ts, dressBody).
//
// What they do: one sits on the bench at his locker and now and then stands to loosen up; two stand talking in front
// of their lockers, taking turns to speak, the other listening and nodding; one gets up, reads the team sheet, goes to
// the water bottles and back, and sits down again. Moves: the coach's recorded set (idle weight shifts, walk, sit,
// gestures) and the players' (catching breath, shaking out, clapping), matched to each body by bone name.
//
// What makes them feel alive: the life layer (motion.ts: breathing, glances, weight shift), heads that turn to the
// coach when he comes in and to whoever is talking, a nod when he stands by them, eyes on Theo when he shouts, and a
// mood from the last result and each man's morale (heads down and fewer words after a defeat, a clap after a win),
// out of breath after training.
import { audioEngine } from '../audio';
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { GameState, Kit, Player } from '../core/types';
import { resolveMatchKits } from '../core/match/kits';
import { loadModelAsset } from '../render3d/modelLoader';
import { clipsForBody, dressBody, hipsHeight, setTracksuit, type DressedBody, type TracksuitColours } from '../render3d/mocapRig';
import { tracksuitColours } from './squadBodies';
import {
  armsFor,
  bodyFor,
  buildFor,
  loadPlayerBodies,
  type BodyName,
  type PlayerBody,
} from '../render3d/playerBodies';
import { lookForPlayer } from '../render3d/playerLook';
import type { RigKit } from '../render3d/playerRig';
import { PersonMotion, rotateInCharFrame } from './motion';
import { restPalms, restWeight, settleArms } from '../render3d/armRest';
import { reach } from '../render3d/armReach';
import { hipOffset, sitAmount, SIT_CLIP_SECONDS, SIT_REACH } from './sit';
import type { RoomId, TimeOfDayBeat } from './types';

const DEG = Math.PI / 180;
const X = new THREE.Vector3(1, 0, 0);

/** The dressing room (dressing.glb, world coordinates). */
const ROOM = { x0: 0, x1: 8, z0: 1.5, z1: 11.5 };
const BENCH_TOP = 0.4625;
/** The hip joint above the bench top when seated (the seat of the shorts takes the rest). */
const HIP_OVER_SEAT = 0.17;
/** Where the coach's clips were made: his Hips height, for matching the travel and the sit reach. */
const WALK = 1.15;

/** The three runs of lockers (tools/blender/build_dressing.py locker_run): start, along, into the room, count, length. */
const RUNS = [
  { start: [0, 3.0], dir: [0, 1], inward: [1, 0], count: 11, length: 8.4, first: 0 },
  { start: [0.55, 11.5], dir: [1, 0], inward: [0, -1], count: 8, length: 6.9, first: 11 },
  { start: [8, 11.45], dir: [0, -1], inward: [-1, 0], count: 11, length: 8.8, first: 19 },
] as const;

interface Spot {
  /** On the bench in front of the locker: where his hips go when he sits. */
  seat: THREE.Vector3;
  /** Into the room (the way he faces on the bench). */
  fwd: THREE.Vector3;
  /** Along the run. */
  along: THREE.Vector3;
  yaw: number;
}

function lockerSpot(i: number): Spot | null {
  const run = RUNS.find((r) => i >= r.first && i < r.first + r.count);
  if (!run) return null;
  const w = run.length / run.count;
  const u = (i - run.first + 0.5) * w;
  const v = 0.7;
  const seat = new THREE.Vector3(
    run.start[0] + run.dir[0] * u + run.inward[0] * v,
    0,
    run.start[1] + run.dir[1] * u + run.inward[1] * v,
  );
  const fwd = new THREE.Vector3(run.inward[0], 0, run.inward[1]);
  return {
    seat,
    fwd,
    along: new THREE.Vector3(run.dir[0], 0, run.dir[1]),
    yaw: Math.atan2(fwd.x, fwd.z),
  };
}

/** Places the wanderer goes, and what he looks at there. */
const ERRANDS: { at: [number, number]; look: [number, number, number] }[] = [
  { at: [6.0, 2.6], look: [6.0, 1.55, 1.5] }, // the team sheet on the squad board
  { at: [4.8, 2.75], look: [4.8, 0.45, 2.0] }, // the water bottles
  { at: [3.3, 3.6], look: [3.6, 0.1, 3.2] }, // the ball on the floor
];

type Role = 'sitter' | 'talker' | 'wanderer' | 'matchday';
type Pose = 'stand' | 'walk' | 'sitting' | 'seated' | 'rising';

interface Man {
  player: Player;
  body: BodyName;
  role: Role;
  spot: Spot;
  group: THREE.Group;
  dressed: DressedBody;
  /** Each palm's direction in its hand bone, from the rest pose (armRest.restPalms). */
  palms: Map<string, THREE.Vector3>;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  motion: PersonMotion;
  head: THREE.Bone | null;
  /** Standing hips height, and the sit maths for this man (sit.ts). */
  reach: number;
  drop: number;
  pose: Pose;
  /** Seconds into a sit-down / stand-up, or left in the current pose. */
  t: number;
  timer: number;
  /** Walking: where to, and what then. */
  goal: THREE.Vector3 | null;
  then: 'sit' | 'errand' | null;
  errand: number;
  /** Where he stands for his role (the talkers, a spot on the floor). */
  home: THREE.Vector3;
  homeYaw: number;
  yaw: number;
  /** Head: where he looks for a moment (a reaction), and how long for. */
  attention: { at: THREE.Vector3; t: number } | null;
  /** Nods (seated, or when a clip can't play): time left in the nod. */
  nod: number;
  /** Head bowed by mood (radians, + down). */
  bow: number;
  cool: number;
  /** Hands on the thighs while seated (0..1): the coach's sit clip holds a player's arms out stiffly. */
  hands: number;
}

const _f = new THREE.Vector3();
const _l = new THREE.Vector3();
const _t = new THREE.Vector3();
const _k = new THREE.Vector3();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Vector3();
const _h = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _dq = new THREE.Quaternion();

export class SquadPeople {
  readonly group = new THREE.Group();
  private bodies: Record<BodyName, PlayerBody> | null = null;
  private clips: Record<BodyName, THREE.AnimationClip[]> | null = null;
  private men: Man[] = [];
  private key = '';
  private result: 'W' | 'D' | 'L' | null = null;
  private beat: TimeOfDayBeat = 'monday_morning';
  private coachIn = false;
  /** The Squad screen is open: the room's players step out of shot so nobody shows twice next to the showcase. */
  public hidden = false;
  private coachStill = 0;
  private lastCoach = new THREE.Vector3();
  private talkTimer = 3;
  private speaker = 0;
  private theoShouting = false;
  private pending: GameState | null = null;
  /** Matchday: the XI and the bench in kit at their lockers, waiting for the team talk. */
  private matchdayXI = false;
  private talkDone = false;
  /** The starters' folded tracksuits on matchday. */
  private piles: THREE.InstancedMesh | null = null;
  /** The team talk going on: heads on the coach; then the squad's answer (+ fired up, - flat). */
  private talk_: { coach: THREE.Vector3; t: number; mood: number; reacted: boolean } | null = null;

  constructor() {
    this.group.name = 'SquadPeople';
  }

  async load() {
    const [loaded, coach, extras] = await Promise.all([
      loadPlayerBodies(),
      loadModelAsset('models/coach.glb'),
      loadModelAsset('models/pitchside/player_slim.glb').catch(() => null),
    ]);
    if (!loaded || !coach) return;
    this.bodies = loaded.bodies;
    this.clips = {} as Record<BodyName, THREE.AnimationClip[]>;
    for (const name of Object.keys(loaded.bodies) as BodyName[]) {
      this.clips[name] = this.clipsFor(loaded.bodies[name].gltf, coach, loaded.slim, extras);
    }
    if (this.pending) this.applyState(this.pending);
  }

  /** The moves for one body: the coach's set, plus the players' own few that the coach has no match for. */
  private clipsFor(
    body: GLTF,
    coach: GLTF,
    slim: GLTF,
    extras: GLTF | null,
  ): THREE.AnimationClip[] {
    const h = hipsHeight(body);
    const COACH = [
      'Idle',
      'Walk',
      'QuickWalk',
      'Sit',
      'SitDown',
      'StandUp',
      'Agree',
      'Listen',
      'TalkOpen',
      'LookAround',
      'ScratchHead',
      'HandOnHip',
      'RubHands',
    ];
    const fromCoach = clipsForBody(
      coach.animations.filter((c) => COACH.includes(c.name)),
      h / hipsHeight(coach),
    );
    const fromSlim = clipsForBody(
      slim.animations.filter((c) => ['Breath', 'Despair'].includes(c.name)),
      h / hipsHeight(slim),
    );
    const fromExtras = extras
      ? clipsForBody(
          extras.animations.filter((c) => ['Clap', 'Loose'].includes(c.name)),
          h / hipsHeight(extras),
        )
      : [];
    return [...fromCoach, ...fromSlim, ...fromExtras];
  }

  /** The squad and the last result: who is in, and their mood. Rebuilds only when the four change. */
  applyState(gs: GameState) {
    this.pending = gs;
    if (!this.bodies || !this.clips) return;
    const club = gs.clubs[gs.userClubId];
    if (!club) return;
    const squad = Object.values(gs.players)
      .filter((p) => p.clubId === gs.userClubId)
      .sort((a, b) => (a.squadNumber ?? 99) - (b.squadNumber ?? 99))
      .slice(0, 30);
    const mine = gs.fixtures
      .filter((f) => f.result && (f.homeId === gs.userClubId || f.awayId === gs.userClubId))
      .sort((a, b) => a.matchday - b.matchday);
    const last = mine[mine.length - 1];
    this.result = null;
    if (last?.result) {
      const home = last.homeId === gs.userClubId;
      const us = home ? last.result.homeGoals : last.result.awayGoals;
      const them = home ? last.result.awayGoals : last.result.homeGoals;
      this.result = us > them ? 'W' : us === them ? 'D' : 'L';
    }

    // Matchday: the whole XI and the bench sit at their lockers in kit (playtest 18 Dec, brief §4.2).
    this.matchdayXI = gs.clubDay === 'matchday' && gs.phase === 'PreMatch';
    // After the talk they're out in the tunnel: gone once the coach has left the room.
    this.talkDone = gs.teamTalkMd === gs.matchday;
    if (this.matchdayXI) {
      const ids = [...club.tactics.lineup, ...club.tactics.bench].filter(
        (id): id is string => !!id,
      );
      const taken: THREE.Vector3[] = [];
      const xi: [number, Role][] = [];
      for (const id of ids) {
        if (xi.length >= 14) break;
        const i = squad.findIndex((p) => p.id === id);
        const spot = i >= 0 ? lockerSpot(i) : null;
        // Two runs meet at the corners: a man whose seat would sit in another's lap is left out (a sub, usually).
        if (!spot || taken.some((t) => t.distanceTo(spot.seat) < 0.85)) continue;
        taken.push(spot.seat);
        xi.push([i, 'matchday']);
      }
      const key = 'md:' + xi.map(([i]) => squad[i]!.id).join(',') + club.id;
      for (const m of this.men) m.bow = this.bowFor(m.player);
      if (key === this.key) return;
      this.key = key;
      this.clear();
      const kits = resolveMatchKits(club, club);
      for (const [i, role] of xi) this.add(squad[i]!, i, role, kits.homeOutfield, kits.homeGk);
      // They came off the bus in the club tracksuit and changed here: the starters' tracksuits lie folded on the bench
      // beside them; the substitutes keep the jacket on over their kit, as a bench does.
      const suit = tracksuitColours(club);
      const bench = new Set(club.tactics.bench.filter((id): id is string => !!id));
      const folded: Spot[] = [];
      for (const m of this.men) {
        if (bench.has(m.player.id)) setTracksuit(m.dressed, 'top', suit);
        else {
          const spot = lockerSpot(squad.indexOf(m.player));
          if (spot) folded.push(spot);
        }
      }
      this.foldTracksuits(folded, suit);
      return;
    }

    // Who is in today: a different few each week. A man in each run of lockers (the talkers side by side).
    const fit = (i: number) => !!squad[i] && !squad[i]!.injury;
    const seed = gs.matchday * 7 + mine.length * 3 + (gs.seed % 11);
    const pick = (from: number, to: number, ok: (i: number) => boolean) => {
      const n = to - from;
      for (let k = 0; k < n; k++) {
        const i = from + ((seed * 5 + k * 3) % n);
        if (ok(i)) return i;
      }
      return -1;
    };
    // Kept off the corners, where two runs meet and their men would stand in each other (playtest 18 Dec, ref 12).
    const sitter = pick(2, 10, fit);
    const wanderer = pick(12, 17, fit);
    const talkA = pick(21, 28, (i) => fit(i) && fit(i + 1));
    const cast: [number, Role][] = [
      [sitter, 'sitter'],
      [wanderer, 'wanderer'],
      [talkA, 'talker'],
      [talkA >= 0 ? talkA + 1 : -1, 'talker'],
    ];
    const chosen = cast.filter(([i]) => i >= 0 && squad[i]);
    const key = chosen.map(([i]) => squad[i]!.id).join(',') + club.id;
    for (const m of this.men) m.bow = this.bowFor(m.player);
    if (key === this.key) return;
    this.key = key;
    this.clear();
    const kits = resolveMatchKits(club, club);
    for (const [i, role] of chosen) this.add(squad[i]!, i, role, kits.homeOutfield, kits.homeGk);
    // The two talkers face each other, a little open to the room.
    const [a, b] = this.men.filter((m) => m.role === 'talker');
    if (a && b) {
      const mid = a.spot.seat
        .clone()
        .add(b.spot.seat)
        .multiplyScalar(0.5)
        .addScaledVector(a.spot.fwd, 0.95);
      a.home.copy(mid).addScaledVector(a.spot.along, -0.48);
      b.home.copy(mid).addScaledVector(b.spot.along, 0.48);
      a.homeYaw =
        Math.atan2(b.home.x - a.home.x, b.home.z - a.home.z) -
        18 * DEG * Math.sign(a.spot.along.x || a.spot.along.z);
      b.homeYaw =
        Math.atan2(a.home.x - b.home.x, a.home.z - b.home.z) +
        18 * DEG * Math.sign(a.spot.along.x || a.spot.along.z);
      for (const m of [a, b]) {
        m.group.position.copy(m.home);
        m.yaw = m.homeYaw;
        m.group.rotation.y = m.yaw;
      }
    }
  }

  private bowFor(p: Player): number {
    const mood = this.result === 'L' ? 9 : this.result === 'W' ? -3 : 0;
    return (mood + THREE.MathUtils.clamp((55 - p.morale) / 45, -0.5, 1) * 7) * DEG;
  }

  private add(p: Player, locker: number, role: Role, outfield: Kit, gk: Kit) {
    const spot = lockerSpot(locker);
    if (!spot || !this.bodies || !this.clips) return;
    const isGK = p.positions[0]?.pos === 'GK';
    const kitSrc = isGK ? gk : outfield;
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
    const bodyName = bodyFor(isGK, look, p.age, p.id, new Set(this.men.map((m) => m.body)));
    const body = this.bodies[bodyName];
    const metres = THREE.MathUtils.clamp((p.heightCm || 180) / 100, 1.62, 2.02);
    const heightScale = metres / body.stature;
    const dressed = dressBody(body, {
      kit,
      heightScale,
      build: buildFor(look),
      castShadow: true,
      name: `${p.firstName} ${p.lastName}`,
      number: p.squadNumber ?? undefined,
    });
    const group = new THREE.Group();
    group.name = `squad_${p.lastName}`;
    group.add(dressed.root);
    const clips = this.clips[bodyName];
    const mixer = new THREE.AnimationMixer(dressed.root);
    const actions = new Map<string, THREE.AnimationAction>();
    for (const c of clips) {
      const a = mixer.clipAction(c);
      a.timeScale = 0.95 + Math.random() * 0.1;
      actions.set(c.name, a);
    }
    const motion = new PersonMotion(group, dressed.root, actions, clips);
    motion.fidgets = [];
    const palms = restPalms((n) => dressed.bones.get(n));
    const hips = hipsHeight(body.gltf) * heightScale;
    const man: Man = {
      player: p,
      body: bodyName,
      role,
      spot,
      group,
      dressed,
      mixer,
      actions,
      motion,
      head: dressed.bones.get('Head') ?? null,
      palms,
      reach: SIT_REACH * (hips / 0.9955),
      drop: hips - (BENCH_TOP + HIP_OVER_SEAT * (hips / 0.95)),
      pose: 'stand',
      t: 0,
      timer: 0,
      goal: null,
      then: null,
      errand: Math.floor(Math.random() * ERRANDS.length),
      home: spot.seat.clone().addScaledVector(spot.fwd, 0.6),
      homeYaw: spot.yaw,
      yaw: spot.yaw,
      attention: null,
      nod: 0,
      bow: this.bowFor(p),
      cool: 0,
      hands: 0,
    };
    // The sitter and the wanderer start on the bench; the wanderer gets up sooner.
    if (role !== 'talker') {
      this.seatNow(man);
      man.timer =
        role === 'matchday'
          ? 10 + Math.random() * 55
          : role === 'sitter'
            ? 25 + Math.random() * 30
            : 6 + Math.random() * 10;
    } else {
      group.position.copy(man.home);
      group.rotation.y = man.yaw;
      man.timer = 4;
    }
    mixer.update(Math.random() * 3);
    this.group.add(group);
    this.men.push(man);
  }

  private play(m: Man, name: string, fade = 0.25) {
    const a = m.actions.get(name);
    if (!a) return;
    const once = name === 'SitDown' || name === 'StandUp';
    a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    a.clampWhenFinished = once;
    if (once) a.timeScale = 0; // the pose is set to the hips' moment by hand (sit.ts)
    a.reset().fadeIn(fade).play();
    for (const [n, other] of m.actions) {
      if (
        n !== name &&
        other.enabled &&
        other.getEffectiveWeight() > 0 &&
        !['Idle', 'Walk', 'QuickWalk'].includes(n)
      )
        other.fadeOut(fade);
    }
  }

  private seatNow(m: Man) {
    m.motion.seated = true;
    m.motion.leaveLoco(0);
    this.play(m, 'Sit', 0);
    m.pose = 'seated';
    m.yaw = m.spot.yaw;
    m.group.rotation.y = m.yaw;
    m.group.position.copy(m.spot.seat).setY(-m.drop);
  }

  private mark(m: Man): THREE.Vector3 {
    return m.spot.seat.clone().addScaledVector(m.spot.fwd, m.reach);
  }

  private startSit(m: Man) {
    m.motion.seated = true;
    m.motion.leaveLoco();
    this.play(m, 'SitDown');
    m.pose = 'sitting';
    m.t = 0;
  }

  private startRise(m: Man) {
    if (this.coachIn && Math.random() < 0.35) void audioEngine.playSfx('locker_bang', { volume: 0.35 + Math.random() * 0.2 });
    this.play(m, 'StandUp');
    m.pose = 'rising';
    m.t = 0;
  }

  /** The team talk starts: every head on the coach. `mood` is the squad's answer (average morale change). */
  startTeamTalk(coach: THREE.Vector3, mood: number) {
    this.talk_ = { coach: coach.clone().setY(1.65), t: 0, mood, reacted: false };
  }

  endTeamTalk() {
    this.talk_ = null;
  }

  /** During the talk: eyes on him; near the end of his speech, the answer (nods, chins up; heads down if flat). */
  private listen(dt: number) {
    const tk = this.talk_;
    if (!tk) return;
    tk.t += dt;
    this.men.forEach((m, i) => {
      m.attention = { at: tk.coach, t: 0.4 };
      // A small lean in, chin up when it lands well; heads drop when it doesn't.
      const want = tk.mood > 0.5 ? -4 * DEG : tk.mood < -0.5 ? 12 * DEG : 0;
      if (tk.reacted) m.bow += (want - m.bow) * Math.min(1, dt * 2);
      if (!tk.reacted && tk.t > 4.6) {
        const delay = (i % 5) * 0.25;
        window.setTimeout(() => {
          if (!this.talk_) return;
          // Seated, so no clap (the clip is a standing one): a nod each, staggered.
          if (tk.mood >= -0.5) m.nod = 1.1;
        }, delay * 1000);
      }
    });
    if (tk.t > 4.6) tk.reacted = true;
  }

  /** Where each man stands, for the coach's collisions (seated: his knees, in front of the bench). */
  footprints(): { x: number; z: number }[] {
    if (!this.group.visible) return [];
    return this.men.map((m) => {
      const p = m.group.position;
      if (m.pose === 'stand' || m.pose === 'walk') return { x: p.x, z: p.z };
      return { x: p.x + m.spot.fwd.x * 0.25, z: p.z + m.spot.fwd.z * 0.25 };
    });
  }

  private walkTo(m: Man, goal: THREE.Vector3, then: 'sit' | 'errand' | null) {
    m.goal = goal.clone().setY(0);
    m.then = then;
    m.pose = 'walk';
  }

  update(
    dt: number,
    shown: ReadonlySet<RoomId>,
    beat: TimeOfDayBeat,
    coach: THREE.Vector3 | null,
    theo: { clip: string | null; at: THREE.Vector3 } | null,
  ) {
    // One place at a time (brief §4.4): Wednesday afternoon they're out on the training pitch, so the room is empty.
    const on =
      shown.has('dressing') &&
      !this.hidden &&
      beat !== 'wednesday_afternoon' &&
      (beat !== 'matchday') !== this.matchdayXI &&
      !(this.matchdayXI && this.talkDone && !this.coachIn) &&
      this.men.length > 0;
    this.group.visible = on;
    if (!on) {
      this.coachIn = false;
      return;
    }
    if (beat !== this.beat) {
      this.beat = beat;
      // Just off the training pitch on Friday evening: still blowing a bit.
      const blown = beat === 'friday_evening' ? 0.55 : 0;
      for (const m of this.men) m.motion.exertion = Math.max(m.motion.exertion, blown);
    }
    this.react(dt, coach, theo);
    this.talk(dt);
    this.listen(dt);
    for (const m of this.men) {
      this.behave(m, dt, coach);
      m.motion.update(dt);
      m.motion.beforeMixer();
      m.mixer.update(dt);
      m.motion.afterMixer(dt);
      // Standing and walking: arms hanging by his sides, palms to the thighs (not while gesturing or seated).
      settleArms(
        (n) => m.dressed.bones.get(n),
        m.group,
        m.palms,
        m.motion.currentSpeed,
        restWeight(m.motion.gesture, m.motion.gestureWeight) * (1 - m.hands),
        armsFor(m.body),
      );
      this.handsOnThighs(m, dt);
      this.headLayer(m, dt);
    }
  }

  /** The coach coming in, standing by them, and Theo shouting: who looks where, a nod, a clap after a win. */
  private react(
    dt: number,
    coach: THREE.Vector3 | null,
    theo: { clip: string | null; at: THREE.Vector3 } | null,
  ) {
    const inRoom =
      !!coach && coach.x > ROOM.x0 && coach.x < ROOM.x1 && coach.z > ROOM.z0 && coach.z < ROOM.z1;
    const coachHead = coach ? coach.clone().setY(1.65) : null;
    if (inRoom && !this.coachIn && coachHead) {
      // He walks in: they look up, one after another; after a win one of them claps him in.
      let clapper = this.result === 'W' || this.matchdayXI;
      let risers = this.matchdayXI ? 3 : 0;
      this.men.forEach((m, i) => {
        m.attention = { at: coachHead.clone(), t: 2.2 + i * 0.35 + Math.random() * 1.2 };
        if (clapper && m.pose === 'stand' && m.motion.playGesture('Clap')) clapper = false;
        // Matchday: the gaffer's in. A few get to their feet, clapping, ready for him.
        else if (risers > 0 && m.pose === 'seated' && i % 3 === 1) {
          risers -= 1;
          m.timer = 0.4 + risers * 0.5;
        }
      });
    }
    this.coachIn = inRoom;
    if (!coach || !inRoom) return;
    const moved = coach.distanceTo(this.lastCoach);
    this.lastCoach.copy(coach);
    this.coachStill = moved < 0.01 ? this.coachStill + dt : 0;
    for (const m of this.men) {
      m.cool = Math.max(0, m.cool - dt);
      const d = Math.hypot(coach.x - m.group.position.x, coach.z - m.group.position.z);
      if (d < 2.8 && coachHead) {
        // Near him: eyes on the boss; once he stops by them, a nod.
        m.attention = { at: coachHead.clone(), t: 0.5 };
        // Not all at once: each takes his own moment to acknowledge him.
        const beat = 0.7 + ((m.player.id.charCodeAt(m.player.id.length - 1) * 7) % 10) * 0.12;
        if (this.coachStill > beat && m.cool <= 0) {
          m.cool = 14;
          if (m.pose !== 'stand' || !m.motion.playGesture('Agree')) m.nod = 1.1;
        }
      }
    }
    // Theo raises his voice at the board: every head turns to him, and the seated ones nod along.
    const shouting = theo?.clip === 'Shout';
    if (shouting && theo && !this.theoShouting) {
      const at = theo.at.clone().setY(1.65);
      this.men.forEach((m, i) => {
        m.attention = { at: at.clone(), t: 2.6 + i * 0.2 };
        if (m.pose === 'seated' && Math.random() < 0.6) m.nod = 1.1;
      });
    }
    this.theoShouting = !!shouting;
  }

  /** The talkers take turns: one talks with his hands, the other listens and nods, then they swap. */
  private talk(dt: number) {
    const pair = this.men.filter((m) => m.role === 'talker' && m.pose === 'stand');
    if (pair.length < 2) return;
    const [a, b] = pair as [Man, Man];
    // The boss close by: they break off.
    if (a.attention || b.attention) return;
    this.talkTimer -= dt;
    if (this.talkTimer > 0) return;
    const quiet = this.result === 'L';
    if (Math.random() < 0.65) this.speaker = 1 - this.speaker;
    const talker = this.speaker === 0 ? a : b;
    const listener = talker === a ? b : a;
    talker.motion.playGesture(quiet && Math.random() < 0.5 ? 'Listen' : 'TalkOpen');
    if (Math.random() < 0.5) listener.motion.playGesture(Math.random() < 0.55 ? 'Agree' : 'Listen');
    else listener.nod = Math.random() < 0.5 ? 1.1 : 0;
    this.talkTimer = (quiet ? 7 : 4.5) + Math.random() * 4;
  }

  /** Each man's day: sitting, standing up, an errand, back to his seat. */
  private behave(m: Man, dt: number, coach: THREE.Vector3 | null) {
    const g = m.group;
    m.timer -= dt;
    switch (m.pose) {
      case 'seated':
        if (m.timer <= 0) {
          this.startRise(m);
        }
        return;
      case 'sitting':
      case 'rising': {
        m.t += dt;
        const u = Math.min(1, m.t / SIT_CLIP_SECONDS);
        const kind = m.pose === 'sitting' ? 'down' : 'up';
        const act = m.actions.get(kind === 'down' ? 'SitDown' : 'StandUp');
        if (act) act.time = u * act.getClip().duration;
        const off = hipOffset(sitAmount(kind, u), m.reach, m.drop);
        const mark = this.mark(m);
        g.position.set(
          mark.x - m.spot.fwd.x * off.back,
          -off.down,
          mark.z - m.spot.fwd.z * off.back,
        );
        g.rotation.y = m.yaw = m.spot.yaw;
        if (u < 1) return;
        if (kind === 'down') {
          this.seatNow(m);
          m.timer = m.role === 'sitter' ? 40 + Math.random() * 35 : 18 + Math.random() * 20;
        } else {
          g.position.copy(mark);
          m.motion.seated = false;
          m.motion.enterLoco(0.3);
          m.pose = 'stand';
          const free = m.role === 'wanderer' ? this.errandAwayFrom(m, coach) : null;
          if (free) {
            this.walkTo(m, new THREE.Vector3(free.at[0], 0, free.at[1]), 'errand');
          } else {
            // On his feet for a bit: shake the legs out, hands on hips, a look round.
            m.timer = 7 + Math.random() * 6;
            m.motion.fidgets = this.standFidgets();
          }
        }
        return;
      }
      case 'walk': {
        if (!m.goal) {
          m.pose = 'stand';
          return;
        }
        const to = m.goal.clone().sub(g.position).setY(0);
        const dist = to.length();
        // The coach in his way: stop and let him by.
        if (coach) {
          const cx = coach.x - g.position.x;
          const cz = coach.z - g.position.z;
          const ahead = (cx * to.x + cz * to.z) / Math.max(dist, 1e-3);
          if (ahead > 0 && ahead < 1.6 && cx * cx + cz * cz < 1.6 * 1.6) return;
        }
        const want = Math.atan2(to.x, to.z);
        let d = want - m.yaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        m.yaw += THREE.MathUtils.clamp(d, -2.6 * dt, 2.6 * dt);
        g.rotation.y = m.yaw;
        if (Math.abs(d) < 0.7)
          g.position.addScaledVector(to.normalize(), Math.min(dist, WALK * dt));
        if (dist > 0.04) return;
        m.goal = null;
        if (m.then === 'sit') {
          m.yaw = m.spot.yaw;
          g.rotation.y = m.yaw;
          this.startSit(m);
          return;
        }
        m.pose = 'stand';
        m.timer = 6 + Math.random() * 6;
        m.motion.fidgets = this.standFidgets();
        if (m.then === 'errand') {
          const e = ERRANDS[m.errand % ERRANDS.length]!;
          m.attention = { at: new THREE.Vector3(...e.look), t: m.timer * 0.7 };
          // Squared up to what he came for.
          m.yaw = Math.atan2(e.look[0] - e.at[0], e.look[2] - e.at[1]);
          g.rotation.y = m.yaw;
        }
        m.then = null;
        return;
      }
      case 'stand': {
        if (m.role === 'talker') {
          m.motion.fidgets = [];
          return;
        }
        // Turning to face where he stands (after an errand the yaw is already set).
        if (m.timer > 0) return;
        m.motion.fidgets = [];
        if (m.role === 'wanderer' && Math.random() < 0.45) {
          m.errand = (m.errand + 1 + Math.floor(Math.random() * 2)) % ERRANDS.length;
          const e = this.errandAwayFrom(m, coach);
          if (e) {
            this.walkTo(m, new THREE.Vector3(e.at[0], 0, e.at[1]), 'errand');
            return;
          }
        }
        const mark = this.mark(m);
        if (g.position.distanceTo(mark) > 0.05) this.walkTo(m, mark, 'sit');
        else this.startSit(m);
        return;
      }
    }
  }

  /** His next errand, but never one that takes him up to the boss (the errands are by the squad board, where the
   *  coach stands to open the Squad screen: he'd look like he was following him). Null = none free, sit back down. */
  private errandAwayFrom(m: Man, coach: THREE.Vector3 | null) {
    for (let k = 0; k < ERRANDS.length; k++) {
      const e = ERRANDS[(m.errand + k) % ERRANDS.length]!;
      if (!coach || !this.coachIn || Math.hypot(coach.x - e.at[0], coach.z - e.at[1]) > 3) {
        m.errand = (m.errand + k) % ERRANDS.length;
        return e;
      }
    }
    return null;
  }

  private standFidgets(): string[] {
    const base = ['LookAround', 'HandOnHip', 'ScratchHead', 'RubHands'];
    if (this.beat === 'wednesday_afternoon' || this.beat === 'friday_evening')
      base.push('Breath', 'Loose');
    else base.push('Loose');
    // Matchday nerves: up on his toes, clapping the lads on, a word to the man beside him.
    if (this.matchdayXI) base.push('Loose', 'Clap', 'Clap', 'TalkOpen', 'RubHands');
    if (this.result === 'L' && !this.matchdayXI) base.push('Despair');
    return base;
  }

  /** Seated: each hand rests on its thigh near the knee, elbows easing back and out (two-bone reach). */
  private handsOnThighs(m: Man, dt: number) {
    let want = 0;
    if (m.pose === 'seated') want = 1;
    else if (m.pose === 'sitting' || m.pose === 'rising') {
      const u = Math.min(1, m.t / SIT_CLIP_SECONDS);
      want = sitAmount(m.pose === 'sitting' ? 'down' : 'up', u);
    }
    m.hands = m.pose === 'seated' ? Math.min(1, m.hands + dt * 3) : want;
    if (m.hands < 0.01) return;
    const b = m.dressed.bones;
    // Sat at ease, not to attention: the back rounds a little and the shoulders drop forward.
    const spine = b.get('Spine');
    const spine1 = b.get('Spine1');
    if (spine) rotateInCharFrame(spine, m.group, X, 7 * DEG * m.hands);
    if (spine1) rotateInCharFrame(spine1, m.group, X, 5 * DEG * m.hands);
    const yaw = m.group.rotation.y;
    const fwd = _f.set(Math.sin(yaw), 0, Math.cos(yaw));
    const left = _l.set(Math.cos(yaw), 0, -Math.sin(yaw));
    for (const sd of ['Left', 'Right'] as const) {
      const hip = b.get(`${sd}UpLeg`);
      const knee = b.get(`${sd}Leg`);
      const arm = b.get(`${sd}Arm`);
      const fore = b.get(`${sd}ForeArm`);
      const hand = b.get(`${sd}Hand`);
      if (!hip || !knee || !arm || !fore || !hand) continue;
      const out = sd === 'Left' ? 1 : -1;
      // On the top of the thigh, two thirds of the way to the knee, a touch to the outside.
      const target = hip
        .getWorldPosition(_t)
        .lerp(knee.getWorldPosition(_k), 0.62)
        .addScaledVector(left, out * 0.035);
      target.y += 0.075;
      const pole = _p
        .copy(fwd)
        .multiplyScalar(-1)
        .addScaledVector(left, out * 0.7)
        .add(_k.set(0, -0.25, 0));
      reach(arm, fore, hand, target, pole, m.hands);
    }
  }

  /** Where he looks, a nod, his head bowed by mood: on top of the clip and the life layer. */
  private headLayer(m: Man, dt: number) {
    let target: THREE.Vector3 | null = null;
    if (m.attention) {
      m.attention.t -= dt;
      if (m.attention.t <= 0) m.attention = null;
      else target = m.attention.at;
    }
    if (!target && m.role === 'talker') {
      const other = this.men.find((o) => o !== m && o.role === 'talker');
      if (other) target = other.group.position.clone().setY(1.62);
    }
    m.motion.lookAt = target;
    if (!m.head) return;
    let pitch = m.bow * (target ? 0.35 : 1);
    if (m.nod > 0) {
      m.nod = Math.max(0, m.nod - dt);
      // Two nods, the first deeper.
      const k = 1.1 - m.nod;
      pitch += Math.max(0, Math.sin(k * Math.PI * 3.6)) * (k < 0.55 ? 11 : 7) * DEG;
    }
    if (Math.abs(pitch) > 1e-4) rotateInCharFrame(m.head, m.group, X, pitch);
  }

  /** A folded tracksuit (trousers, the jacket on top, its trim showing) on the bench at each of these lockers. */
  private foldTracksuits(spots: Spot[], suit: TracksuitColours) {
    if (!spots.length) return;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0 });
    // Per pile: trousers, jacket, the jacket's collar band.
    const parts: { size: [number, number, number]; y: number; turn: number; off: [number, number]; trim: boolean }[] = [
      { size: [0.3, 0.045, 0.24], y: 0.0225, turn: 0, off: [0, 0], trim: false },
      { size: [0.32, 0.05, 0.25], y: 0.07, turn: 0.09, off: [0.01, -0.005], trim: false },
      { size: [0.3, 0.012, 0.035], y: 0.1, turn: 0.09, off: [0.012, -0.11], trim: true },
    ];
    const mesh = new THREE.InstancedMesh(geo, mat, spots.length * parts.length);
    mesh.name = 'folded_tracksuits';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const body = new THREE.Color(suit.body);
    const trim = new THREE.Color(suit.trim);
    const o = new THREE.Object3D();
    let k = 0;
    for (const sp of spots) {
      // On the bench at his side, back toward the locker, so his thigh doesn't sit in it.
      const base = sp.seat.clone().addScaledVector(sp.along, 0.27).addScaledVector(sp.fwd, -0.12);
      const lean = (k % 5) * 0.07 - 0.12;
      for (const pt of parts) {
        o.position
          .copy(base)
          .addScaledVector(sp.along, pt.off[0])
          .addScaledVector(sp.fwd, pt.off[1]);
        o.position.y = BENCH_TOP + pt.y;
        o.rotation.set(0, sp.yaw + lean + pt.turn, 0);
        o.scale.set(...pt.size);
        o.updateMatrix();
        mesh.setMatrixAt(k, o.matrix);
        mesh.setColorAt(k, pt.trim ? trim : body);
        k++;
      }
    }
    this.group.add(mesh);
    this.piles = mesh;
  }

  private clear() {
    if (this.piles) {
      this.piles.removeFromParent();
      this.piles.geometry.dispose();
      (this.piles.material as THREE.Material).dispose();
      this.piles = null;
    }
    for (const m of this.men) {
      m.mixer.stopAllAction();
      m.dressed.materials.forEach((x) => x.dispose());
      m.dressed.printTex?.dispose();
      m.group.removeFromParent();
    }
    this.men = [];
  }

  dispose() {
    this.clear();
  }
}
