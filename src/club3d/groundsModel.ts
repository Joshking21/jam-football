// The club grounds outside the main stand (docs/design/exterior/, docs/design/training/ground/): grounds.glb from
// tools/blender/build_grounds.py, built in world coordinates and shared by the Exterior and the Training Ground rooms
// (the same place: the stand's facade and car park, the path, the training pitches beyond).
import * as THREE from 'three';
import { GlbRoomModel, BEAT_LIGHT } from './roomModel';
import { addWind } from './wind';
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

  constructor(group: THREE.Group) {
    super(group, {
      url: 'models/grounds/grounds.glb',
      position: [0, 0, 0],
      rotationY: 0,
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
    this.sun.position.set(-60, 80, -120);
    this.sun.target.position.set(40, 0, -60);
    this.group.add(this.sun, this.sun.target);
    this.model?.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m?.name === 'WindowsLit' && !this.windows.includes(m)) this.windows.push(m);
      // Trees sway in the wind off the harbour; the nets breathe a little.
      if (m && /^Foliage/.test(m.name)) addWind(m, 0.28, 10);
      if (m?.name === 'Net') addWind(m, 0.05, 2.4);
    });
    this.applyLivePieces();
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
    if (scene?.isScene) scene.fog = null;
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
