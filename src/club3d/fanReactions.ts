// Fans that react (playtest 18 Dec: "the fans everywhere should have some sort of reaction"). The Meshy fans (fan_lad,
// fan_dad, fan_woman30: Wait, Clap, Cheer) on the plaza, at the autograph rope and in the title's turnstile queue:
//  - turn towards the coach when he comes within ~7 m (or towards whatever is worth watching, like the team bus going
//    past), then clap or cheer him once, each a beat after the last; keener after a win, mostly watching after a loss;
//  - burst(): everyone near a spot cheers (the team bus pulling in), staggered;
//  - now and then one starts a short clap on their own, and a neighbour or two joins in (a chant starting).
import * as THREE from 'three';

type Clip = 'Wait' | 'Clap' | 'Cheer';

interface Fan {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: Partial<Record<Clip, THREE.AnimationAction>>;
  base: Clip;
  current: Clip;
  homeYaw: number;
  yaw: number;
  /** Seconds left of a reaction clip, then back to base. */
  busy: number;
  /** Waiting to start a reaction (stagger). */
  delay: number;
  pending: Clip | null;
  pendingFor: number;
  /** No new coach reaction until this falls to 0 (so walking past twice doesn't make them cheer non-stop). */
  cooldown: number;
  noticed: boolean;
  seed: number;
}

const NOTICE = 7; // metres: the coach is seen
const FORGET = 10; // metres: out of mind again
const MAX_TURN = 1.7; // radians either way from where they stand facing

function rand(i: number): number {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export class FanReactions {
  private fans: Fan[] = [];
  /** -1 (after a heavy loss) .. +1 (on a winning run): how keen they are. */
  private mood = 0.4;
  private chantT = 6 + Math.random() * 6;
  private tmp = new THREE.Vector3();

  /** Take over a fan's animation. `base` is what they do when nothing is going on. */
  add(root: THREE.Object3D, animations: THREE.AnimationClip[], base: Clip = 'Wait', speed = 1): void {
    const mixer = new THREE.AnimationMixer(root);
    const actions: Fan['actions'] = {};
    for (const name of ['Wait', 'Clap', 'Cheer'] as Clip[]) {
      const clip = animations.find((c) => c.name === name);
      if (!clip) continue;
      const a = mixer.clipAction(clip);
      a.timeScale = speed;
      actions[name] = a;
    }
    const start = actions[base] ? base : actions.Wait ? 'Wait' : (Object.keys(actions)[0] as Clip | undefined);
    if (!start) return;
    const a = actions[start]!;
    a.play();
    a.time = Math.random() * a.getClip().duration;
    const seed = this.fans.length + 1;
    this.fans.push({
      root,
      mixer,
      actions,
      base: start,
      current: start,
      homeYaw: root.rotation.y,
      yaw: root.rotation.y,
      busy: 0,
      delay: 0,
      pending: null,
      pendingFor: 0,
      cooldown: 0,
      noticed: false,
      seed,
    });
  }

  setMood(m: number): void {
    this.mood = THREE.MathUtils.clamp(m, -1, 1);
  }

  /** Everyone within `radius` of `at` cheers, a little after one another (the team bus pulling in). */
  burst(at: THREE.Vector3, radius: number, clip: Clip = 'Cheer'): void {
    for (const f of this.fans) {
      const p = f.root.getWorldPosition(this.tmp);
      const d = Math.hypot(p.x - at.x, p.z - at.z);
      if (d > radius) continue;
      this.queue(f, clip, 0.1 + d * 0.06 + rand(f.seed * 3) * 0.5, 3 + rand(f.seed * 5) * 2.5);
    }
  }

  private queue(f: Fan, clip: Clip, delay: number, dur: number) {
    if (!f.actions[clip]) clip = f.actions.Clap ? 'Clap' : f.base;
    f.pending = clip;
    f.delay = delay;
    f.pendingFor = dur;
  }

  private play(f: Fan, clip: Clip, fade = 0.35) {
    if (clip === f.current || !f.actions[clip]) return;
    const next = f.actions[clip]!;
    next.reset().setEffectiveWeight(1).play();
    f.actions[f.current]?.crossFadeTo(next, fade, false);
    f.current = clip;
  }

  /**
   * `coach`: where the coach is (world), or null. `watch`: something else worth turning to (the bus driving past).
   */
  update(dt: number, coach: THREE.Vector3 | null, watch: THREE.Vector3 | null = null): void {
    // A chant starting: one fan claps a few seconds, a neighbour or two joins.
    this.chantT -= dt;
    if (this.chantT <= 0 && this.fans.length) {
      this.chantT = 9 + Math.random() * 12;
      const lead = this.fans[Math.floor(Math.random() * this.fans.length)]!;
      if (lead.busy <= 0 && !lead.pending) {
        const lp = lead.root.getWorldPosition(new THREE.Vector3());
        this.queue(lead, this.mood > 0.5 && Math.random() < 0.3 ? 'Cheer' : 'Clap', 0, 2.5 + Math.random() * 2);
        for (const f of this.fans) {
          if (f === lead || f.busy > 0 || f.pending) continue;
          const p = f.root.getWorldPosition(this.tmp);
          if (Math.hypot(p.x - lp.x, p.z - lp.z) < 3 && Math.random() < 0.55)
            this.queue(f, 'Clap', 0.4 + Math.random() * 0.9, 2 + Math.random() * 1.5);
        }
      }
    }

    for (const f of this.fans) {
      if (!f.root.visible || f.root.parent?.visible === false) continue;
      const p = f.root.getWorldPosition(this.tmp);
      let target: THREE.Vector3 | null = null;
      if (coach) {
        const d = Math.hypot(coach.x - p.x, coach.z - p.z);
        if (d < NOTICE) {
          target = coach;
          if (!f.noticed) {
            f.noticed = true;
            if (f.cooldown <= 0 && f.busy <= 0 && !f.pending) {
              // Keen after a win: most cheer or clap. After a loss: a few clap, the rest just watch him by.
              const r = rand(f.seed * 7 + Math.floor(performance.now() / 15000));
              // Matchday: nearly everyone greets him (playtest: the fans 'showed no reaction').
              const keen = THREE.MathUtils.clamp(0.7 + this.mood * 0.3, 0.3, 0.95);
              if (r < keen) {
                const clip: Clip = this.mood > 0.1 && r < keen * 0.55 ? 'Cheer' : 'Clap';
                this.queue(f, clip, 0.1 + rand(f.seed * 11) * 0.7, 3 + rand(f.seed * 13) * 2);
              }
              f.cooldown = 8;
            }
          }
        } else if (d > FORGET) f.noticed = false;
      }
      if (!target && watch && Math.hypot(watch.x - p.x, watch.z - p.z) < 22) target = watch;

      // Turn towards it (never further round than MAX_TURN), back to facing front when there is nothing.
      let want = f.homeYaw;
      if (target) {
        const parentYaw = f.root.parent ? f.root.parent.getWorldQuaternion(new THREE.Quaternion()) : null;
        let yaw = Math.atan2(target.x - p.x, target.z - p.z);
        if (parentYaw) yaw -= new THREE.Euler().setFromQuaternion(parentYaw, 'YXZ').y;
        let dy = yaw - f.homeYaw;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        want = f.homeYaw + THREE.MathUtils.clamp(dy, -MAX_TURN, MAX_TURN);
      }
      let dy = want - f.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      f.yaw += dy * Math.min(1, dt * 2.6);
      f.root.rotation.y = f.yaw;

      if (f.cooldown > 0) f.cooldown -= dt;
      if (f.pending) {
        f.delay -= dt;
        if (f.delay <= 0) {
          this.play(f, f.pending);
          f.busy = f.pendingFor;
          f.pending = null;
        }
      } else if (f.busy > 0) {
        f.busy -= dt;
        if (f.busy <= 0) this.play(f, f.base, 0.5);
      }
      f.mixer.update(dt);
    }
  }

  dispose(): void {
    for (const f of this.fans) f.mixer.stopAllAction();
    this.fans = [];
  }
}

/** The fans' mood from the club's last league result (W keen, D middling, L flat), hopeful before the first game. */
export function moodFromResults(lastResult: 'W' | 'D' | 'L' | null, streak = 0): number {
  if (!lastResult) return 0.45;
  const base = lastResult === 'W' ? 0.75 : lastResult === 'D' ? 0.2 : -0.55;
  return THREE.MathUtils.clamp(base + streak * 0.08, -1, 1);
}
