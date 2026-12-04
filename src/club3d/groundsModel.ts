// The club grounds outside the main stand (docs/design/exterior/, docs/design/training/ground/): grounds.glb from
// tools/blender/build_grounds.py, built in world coordinates and shared by the Exterior and the Training Ground rooms
// (the same place: the stand's facade and car park, the path, the training pitches beyond).
import * as THREE from 'three';
import { GlbRoomModel, BEAT_LIGHT, clubColors } from './roomModel';
import { addWind } from './wind';
import { loadModelAsset, cloneModelScene } from '../render3d/modelLoader';
import { rotateInCharFrame } from './motion';
import { TrainingDrill } from './trainingDrill';
import type { GameState } from '../core/types';
import type { TimeOfDayBeat } from './types';

const SKY: Record<TimeOfDayBeat, { colour: string; near: number; far: number }> = {
  monday_morning: { colour: '#b9c6d6', near: 60, far: 420 },
  wednesday_afternoon: { colour: '#e7c9a3', near: 80, far: 480 },
  friday_evening: { colour: '#1b2438', near: 50, far: 380 },
  matchday: { colour: '#0d1424', near: 50, far: 360 },
};

export class GroundsModel extends GlbRoomModel {
  private sun: THREE.DirectionalLight | null = null;
  private windows: THREE.MeshStandardMaterial[] = [];
  private derbyNext = false;
  /** Players in a rondo on the near training pitch (trainingDrill.ts). */
  private drill: TrainingDrill | null = null;

  constructor(group: THREE.Group) {
    super(group, {
      url: 'models/grounds/grounds.glb',
      position: [0, 0, 0],
      rotationY: 0,
      // The blocky stand-in statue: replaced by a cast of a player (loadExtras).
      hide: /^static_Bronze$/,
      lights: [
        {
          match: /^light_lamp_\d+$/,
          kind: 'point',
          color: '#ffc787',
          distance: 22,
          intensity: { day: 0, night: 140 },
          glow: { day: 0.3, night: 9 },
        },
        {
          // The training floodlights: one broad light over the near pitch.
          match: /^light_tgflood_[0-3]$/,
          kind: 'point',
          merge: true,
          color: '#f4f6ff',
          distance: 120,
          intensity: { day: 0, night: 2600 },
          glow: { day: 0.2, night: 18 },
        },
      ],
      ambient: {
        day: { color: '#cfdcef', intensity: 1.1 },
        night: { color: '#3d4a6a', intensity: 0.45 },
      },
    });
  }

  protected override onLoaded() {
    // The fields round the grounds, out to the haze (the model only covers the club's own land).
    const field = new THREE.Mesh(
      new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#3d5a2c', roughness: 1 }),
    );
    field.position.set(40, -0.09, -60);
    field.receiveShadow = true;
    this.group.add(field);
    this.sun = new THREE.DirectionalLight('#ffe2c0', 2.5);
    this.sun.userData.noPresence = true;
    this.sun.position.set(-60, 80, -120);
    this.sun.target.position.set(40, 0, -60);
    this.group.add(this.sun, this.sun.target);
    this.model?.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m?.name === 'WindowsLit' && !this.windows.includes(m)) this.windows.push(m);
      // Trees sway in the wind off the harbour; the nets breathe a little.
      // Leaf cards (build_grounds.py tree()): cut out by the leaves' alpha, both faces, no sorting needed.
      // Car windows are dead flat: mirror-smooth glass turned the sun into one big glowing pane. A little
      // roughness and no metal keeps a soft sheen instead.
      if (m?.name === 'CarGlass') {
        m.roughness = 0.28;
        m.metalness = 0;
      }
      if (m?.name === 'FoliageLeaves' && !m.userData.cut) {
        m.userData.cut = true;
        m.transparent = false;
        m.alphaTest = 0.45;
        m.depthWrite = true;
        m.side = THREE.DoubleSide;
        m.needsUpdate = true;
        (o as THREE.Mesh).castShadow = true;
      }
      if (m && /^Foliage/.test(m.name)) addWind(m, 0.28, 10);
      if (m?.name === 'Net') addWind(m, 0.05, 2.4);
    });
    this.applyLivePieces();
  }

  /**
   * The bronze of the club legend by the entrance (docs/design/exterior/README.md): a player caught mid-stride,
   * larger than life, cast from the match player's rig (its Run clip, frozen) and baked to plain geometry, on the
   * plinth the model leaves for it. Verdigris gathers where rain runs and sits.
   */
  protected override async loadExtras() {
    const gltf = await loadModelAsset('models/player.glb');
    if (!gltf) return;
    // The squad training: the match rig in the club's training kit.
    const club = clubColors();
    this.drill = new TrainingDrill(gltf, club.primary, club.secondary);
    this.group.add(this.drill.group);
    this.drill.update(1 / 60);
    const root = cloneModelScene(gltf);
    const run = gltf.animations.find((a) => a.name === 'Run');
    if (run) {
      const mixer = new THREE.AnimationMixer(root);
      const a = mixer.clipAction(run);
      a.play();
      a.time = run.duration * 0.32;
      mixer.update(0);
    }
    root.updateMatrixWorld(true);
    // The celebration: right fist punched at the sky, left arm flung out, chest and chin up.
    const bone = (n: string) => root.getObjectByName(n);
    const X = new THREE.Vector3(1, 0, 0);
    const Z = new THREE.Vector3(0, 0, 1);
    const turn = (n: string, axis: THREE.Vector3, deg: number) => {
      const b = bone(n);
      if (b) rotateInCharFrame(b, root, axis, THREE.MathUtils.degToRad(deg));
    };
    turn('Spine1', X, -8);
    turn('Spine2', X, -6);
    turn('Neck', X, -14);
    turn('Head', X, -10);
    turn('RightArm', Z, -150);
    turn('RightForeArm', Z, -25);
    turn('LeftArm', Z, 55);
    turn('LeftForeArm', X, -30);
    root.updateMatrixWorld(true);
    const parts: THREE.BufferGeometry[] = [];
    const v = new THREE.Vector3();
    root.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isMesh) return;
      const src = m.geometry;
      const pos = src.getAttribute('position');
      const out = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        if (m.isSkinnedMesh) m.applyBoneTransform(i, v);
        v.applyMatrix4(m.matrixWorld);
        out.set([v.x, v.y, v.z], i * 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(out, 3));
      if (src.index) g.setIndex(src.index.clone());
      parts.push(g);
    });
    if (!parts.length) return;
    // One geometry, feet on the plinth, 2.3 m tall, facing the car park.
    let count = 0;
    parts.forEach((g) => (count += g.getAttribute('position').count));
    const merged = new Float32Array(count * 3);
    const index: number[] = [];
    let at = 0;
    for (const g of parts) {
      const p = g.getAttribute('position');
      merged.set(p.array as Float32Array, at * 3);
      if (g.index) for (let i = 0; i < g.index.count; i++) index.push(g.index.getX(i) + at);
      else for (let i = 0; i < p.count; i++) index.push(i + at);
      at += p.count;
      g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(merged, 3));
    geo.setIndex(index);
    geo.computeBoundingBox();
    const bb = geo.boundingBox!;
    const s = 2.3 / (bb.max.y - bb.min.y);
    geo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
    geo.scale(s, s, s);
    geo.computeVertexNormals();
    // Verdigris: green-blue on the tops (where rain sits) and in a slow mottle; warm bronze elsewhere.
    const n = geo.getAttribute('normal');
    const pp = geo.getAttribute('position');
    const col = new Float32Array(pp.count * 3);
    const bronze = new THREE.Color('#7a5532');
    const verd = new THREE.Color('#4f7d6c');
    const c = new THREE.Color();
    for (let i = 0; i < pp.count; i++) {
      const mottle = 0.5 + 0.5 * Math.sin(pp.getX(i) * 9.1 + pp.getY(i) * 6.3) * Math.sin(pp.getZ(i) * 7.7 - pp.getY(i) * 3.1);
      const k = THREE.MathUtils.clamp(Math.max(0, n.getY(i)) * 0.85 + mottle * 0.45 - 0.2, 0, 0.9);
      c.copy(bronze).lerp(verd, k);
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const statue = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.42 }),
    );
    statue.name = 'statue_legend';
    statue.castShadow = true;
    statue.receiveShadow = true;
    // The plinth (build_grounds.py): centred on (-6.5, -7.3), its cap at 1.91 m.
    statue.position.set(-6.5, 1.91, -7.3);
    statue.rotation.y = Math.PI;
    this.group.add(statue);
  }

  public override update(dt: number, beat: TimeOfDayBeat) {
    super.update(dt, beat);
    this.drill?.update(dt);
  }

  protected override applyBeat(beat: TimeOfDayBeat, force = false) {
    super.applyBeat(beat, force);
    const night = BEAT_LIGHT[beat] === 'night';
    if (this.sun) {
      this.sun.intensity = night ? 0.25 : beat === 'wednesday_afternoon' ? 2.8 : 2.0;
      this.sun.color.set(night ? '#8fa6d8' : beat === 'wednesday_afternoon' ? '#ffd7a8' : '#f2f4ff');
    }
    this.windows.forEach((m) => (m.emissiveIntensity = night ? 0.9 : 0.06));
    // Outdoors: the sky and a light sea haze by time of day (the indoor rooms are closed boxes).
    const scene = this.group.parent as THREE.Scene | null;
    if (scene?.isScene) {
      const sky = SKY[beat];
      scene.background = new THREE.Color(sky.colour);
      scene.fog = new THREE.Fog(sky.colour, sky.near, sky.far);
    }
  }

  /** Leaving the grounds: indoor rooms don't want the haze. */
  public clearSky() {
    const scene = this.group.parent as THREE.Scene | null;
    // A fog too far off to see, not none: the shaders expect one (lightPool.ts).
    if (scene?.isScene) scene.fog = new THREE.Fog(0x000000, 1e5, 1e6);
  }

  /** Before a derby a scarf is tied round the statue (docs/design/exterior/README.md). */
  public override applyState(gs: GameState) {
    const next = gs.fixtures
      .filter((f) => !f.result && (f.homeId === gs.userClubId || f.awayId === gs.userClubId))
      .sort((a, b) => a.matchday - b.matchday)[0];
    this.derbyNext = !!next?.isDerby;
    this.applyLivePieces();
  }

  private applyLivePieces() {
    const scarf = this.byName.get('live_statue_scarf');
    if (scarf) scarf.visible = this.derbyNext;
  }
}
