// Real players for any club scene (the team bus, the tunnel line-up): each on the Meshy match body that suits him,
// dressed as himself (skin, height, build, name and number on the back, his club's kit) with render3d/playerBodies +
// mocapRig.dressBody, the same way the dressing room (squadPeople.ts) and the training drill do. The bodies and their
// moves load once and are shared.
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Club, Kit, Player } from '../core/types';
import { loadModelAsset } from '../render3d/modelLoader';
import { clipsForBody, dressBody, hipsHeight, type DressedBody, type TracksuitColours } from '../render3d/mocapRig';
import { bodyFor, buildFor, loadPlayerBodies, type BodyName, type PlayerBody } from '../render3d/playerBodies';
import { lookForPlayer } from '../render3d/playerLook';
import type { RigKit } from '../render3d/playerRig';

export interface DressedPlayer {
  /** Place and turn this; the body inside is scaled to his height. */
  group: THREE.Group;
  dressed: DressedBody;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  body: BodyName;
  /** Play one of: Idle, Walk, QuickWalk, Clap, Loose, Wait, Breath (whichever the set has), crossfading. */
  play(name: string, fade?: number): void;
}

interface Library {
  bodies: Record<BodyName, PlayerBody>;
  clips: Record<BodyName, THREE.AnimationClip[]>;
}

let lib: Promise<Library | null> | null = null;

function clipsFor(body: GLTF, coach: GLTF, slim: GLTF, extras: GLTF | null): THREE.AnimationClip[] {
  const h = hipsHeight(body);
  const fromCoach = clipsForBody(
    coach.animations.filter((c) => ['Idle', 'Walk', 'QuickWalk', 'LookAround', 'RubHands', 'Sit'].includes(c.name)),
    h / hipsHeight(coach),
  );
  const fromSlim = clipsForBody(
    slim.animations.filter((c) => ['Breath', 'Cheer'].includes(c.name)),
    h / hipsHeight(slim),
  );
  const fromExtras = extras
    ? clipsForBody(
        extras.animations.filter((c) => ['Clap', 'Loose', 'Wait'].includes(c.name)),
        h / hipsHeight(extras),
      )
    : [];
  return [...fromCoach, ...fromSlim, ...fromExtras];
}

/** The shared bodies and moves (null if the models can't load: callers then show no players). */
export function loadSquadBodies(): Promise<Library | null> {
  if (!lib) {
    lib = Promise.all([
      loadPlayerBodies(),
      loadModelAsset('models/coach.glb'),
      loadModelAsset('models/pitchside/player_slim.glb').catch(() => null),
    ])
      .then(([loaded, coach, extras]) => {
        if (!loaded || !coach) return null;
        const clips = {} as Record<BodyName, THREE.AnimationClip[]>;
        for (const n of Object.keys(loaded.bodies) as BodyName[])
          clips[n] = clipsFor(loaded.bodies[n].gltf, coach, loaded.slim, extras);
        return { bodies: loaded.bodies, clips };
      })
      .catch(() => null);
  }
  return lib;
}

/** Dress `p` in `kitSrc` (his club's outfield or keeper kit). `used` avoids the same body twice in a row of men. */
export function dressPlayer(
  library: Library,
  p: Player,
  kitSrc: Kit,
  isGK: boolean,
  used?: Set<BodyName>,
): DressedPlayer {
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
  const bodyName = bodyFor(isGK, look, p.age, p.id, used ?? new Set());
  used?.add(bodyName);
  const body = library.bodies[bodyName];
  const metres = THREE.MathUtils.clamp((p.heightCm || 180) / 100, 1.62, 2.02);
  const dressed = dressBody(body, {
    kit,
    heightScale: metres / body.stature,
    build: buildFor(look),
    castShadow: true,
    name: `${p.firstName} ${p.lastName}`,
    number: p.squadNumber ?? undefined,
  });
  const group = new THREE.Group();
  group.name = `player_${p.lastName}`;
  group.add(dressed.root);
  const mixer = new THREE.AnimationMixer(dressed.root);
  const actions = new Map<string, THREE.AnimationAction>();
  for (const c of library.clips[bodyName]) {
    const a = mixer.clipAction(c);
    a.timeScale = 0.94 + Math.random() * 0.12;
    actions.set(c.name, a);
  }
  let current: THREE.AnimationAction | null = null;
  const play = (name: string, fade = 0.35) => {
    const next = actions.get(name) ?? actions.get('Idle') ?? null;
    if (!next || next === current) return;
    next.reset().setEffectiveWeight(1).play();
    if (current) current.crossFadeTo(next, fade, false);
    else next.time = Math.random() * next.getClip().duration;
    current = next;
  };
  return { group, dressed, mixer, actions, body: bodyName, play };
}

/**
 * The club's travel tracksuit: a dark jacket and trousers in the club's colour (its primary taken down toward
 * night-navy, or the secondary when that is the darker), trimmed in the other colour. Dark tracksuits on the road are
 * the norm; a pale or bright primary still reads through as a tint.
 */
export function tracksuitColours(club: Club): TracksuitColours {
  const p = new THREE.Color(club.colors.primary);
  const s = new THREE.Color(club.colors.secondary);
  const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  const [dark, light] = lum(p) <= lum(s) ? [p, s] : [s, p];
  // Down to a deep tracksuit shade whatever the colour, keeping its hue.
  const body = dark.clone().lerp(new THREE.Color('#0d1118'), lum(dark) > 0.06 ? 0.55 : 0.2);
  const trim = lum(light) - lum(body) < 0.12 ? new THREE.Color('#e9ecef') : light;
  return { body, trim };
}
