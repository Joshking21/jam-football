// People in motion (src/club3d/motion.ts): clips blended by real speed, legs matched to it, a life layer on top.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { measureClipSpeed, PersonMotion } from '../../src/club3d/motion';

/** A tiny rig: Hips > Spine > Spine1 > Spine2 > Neck > Head, and two feet under the hips. */
function rig() {
  const root = new THREE.Group();
  const names = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head'];
  let parent: THREE.Object3D = root;
  for (const n of names) {
    const b = new THREE.Bone();
    b.name = n;
    b.position.y = n === 'Hips' ? 1 : 0.12;
    parent.add(b);
    parent = b;
  }
  const hips = root.getObjectByName('Hips')!;
  for (const n of ['LeftFoot', 'RightFoot']) {
    const f = new THREE.Bone();
    f.name = n;
    hips.add(f);
  }
  return root;
}

/** An in-place cycle of `duration` s where the planted foot slides back at `speed` m/s (feet swap halfway). */
function cycle(name: string, duration: number, speed: number) {
  const half = duration / 2;
  const stride = speed * half;
  const t = [0, half - 1e-3, half, duration];
  // Left planted (low) the first half sliding back, then lifted forward; right the opposite.
  const lz = [stride / 2, -stride / 2 + 1e-6, -stride / 2, stride / 2];
  const rz = [-stride / 2, stride / 2, stride / 2, -stride / 2];
  const pos = (zs: number[], lowFirst: boolean) =>
    new THREE.VectorKeyframeTrack(
      '',
      t,
      zs.flatMap((z, i) => [0, (i < 2) === lowFirst ? -1 : -0.85, z]),
    );
  const l = pos(lz, true);
  l.name = 'LeftFoot.position';
  const r = pos(rz, false);
  r.name = 'RightFoot.position';
  return new THREE.AnimationClip(name, duration, [l, r]);
}

describe('motion: legs matched to his speed', () => {
  it('measures a clip’s ground speed from the planted foot', () => {
    const speed = measureClipSpeed(rig(), cycle('Walk', 1, 1.45));
    expect(speed).toBeGreaterThan(1.3);
    expect(speed).toBeLessThan(1.6);
  });

  it('stands, walks and jogs by how fast he really moves', () => {
    const root = new THREE.Group();
    const model = rig();
    root.add(model);
    const clips = [new THREE.AnimationClip('Idle', 3, []), cycle('Walk', 1, 1.45), cycle('Run', 0.625, 3.5)];
    const mixer = new THREE.AnimationMixer(model);
    const actions = new Map(clips.map((c) => [c.name, mixer.clipAction(c)]));
    const m = new PersonMotion(root, model, actions, clips);
    const w = (n: string) => actions.get(n)!.getEffectiveWeight();
    const go = (speed: number, secs = 2) => {
      for (let i = 0; i < secs * 60; i++) {
        root.position.z += speed / 60;
        m.update(1 / 60);
        m.beforeMixer();
        mixer.update(1 / 60);
        m.afterMixer(1 / 60);
      }
    };
    go(0);
    expect(w('Idle')).toBeCloseTo(1);
    go(1.5);
    expect(w('Walk')).toBeGreaterThan(0.95);
    // Walking at about the clip's own pace: the legs play at about its own rate.
    expect(actions.get('Walk')!.timeScale).toBeGreaterThan(0.9);
    expect(actions.get('Walk')!.timeScale).toBeLessThan(1.2);
    go(4);
    expect(w('Run')).toBeGreaterThan(0.95);
    // A jump (a skipped walk) is not a sprint.
    root.position.z += 30;
    go(0, 1);
    expect(w('Idle')).toBeGreaterThan(0.9);
  });

  it('breathes: the chest moves while he stands still', () => {
    const root = new THREE.Group();
    const model = rig();
    root.add(model);
    const clips = [new THREE.AnimationClip('Idle', 3, []), cycle('Walk', 1, 1.45)];
    const mixer = new THREE.AnimationMixer(model);
    const actions = new Map(clips.map((c) => [c.name, mixer.clipAction(c)]));
    const m = new PersonMotion(root, model, actions, clips);
    const chest = model.getObjectByName('Spine2')!;
    const seen: number[] = [];
    for (let i = 0; i < 6 * 60; i++) {
      m.update(1 / 60);
      m.beforeMixer();
      mixer.update(1 / 60);
      m.afterMixer(1 / 60);
      seen.push(chest.quaternion.x);
    }
    expect(Math.max(...seen) - Math.min(...seen)).toBeGreaterThan(0.005);
  });

  it('plays a gesture now and then while he stands, and drops it when he moves off', () => {
    const root = new THREE.Group();
    const model = rig();
    root.add(model);
    const clips = [new THREE.AnimationClip('Idle', 3, []), cycle('Walk', 1, 1.45), new THREE.AnimationClip('HandOnHip', 4, [])];
    const mixer = new THREE.AnimationMixer(model);
    const actions = new Map(clips.map((c) => [c.name, mixer.clipAction(c)]));
    const m = new PersonMotion(root, model, actions, clips);
    m.fidgets = ['HandOnHip'];
    const step = (speed: number) => {
      root.position.z += speed / 60;
      m.update(1 / 60);
      m.beforeMixer();
      mixer.update(1 / 60);
      m.afterMixer(1 / 60);
    };
    let seen = false;
    for (let i = 0; i < 25 * 60 && !seen; i++) {
      step(0);
      seen = m.gesture === 'HandOnHip';
    }
    expect(seen).toBe(true);
    for (let i = 0; i < 40; i++) step(0); // into it
    expect(actions.get('HandOnHip')!.getEffectiveWeight()).toBeGreaterThan(0.5);
    expect(actions.get('Idle')!.getEffectiveWeight()).toBeLessThan(0.5);
    for (let i = 0; i < 40; i++) step(1.5); // he walks off: it is gone within a fraction of a second
    expect(m.gesture).toBeNull();
    expect(actions.get('Walk')!.getEffectiveWeight()).toBeGreaterThan(0.9);
  });
});
