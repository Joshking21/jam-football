// The press room (docs/design/press/room/README.md): press.glb from tools/blender/build_press.py, built in world
// coordinates (x -10..0, z -11..-3, the door in the corridor wall at x -5). The backdrop is painted with the club's
// crest pattern in its colours; how many TV cameras stand on the riser follows the stakes.
import * as THREE from 'three';
import { GlbRoomModel, clubColors } from './roomModel';
import { loadModelAsset, cloneModelScene } from '../render3d/modelLoader';
import { createContactShadow, pickNativeClip } from './rigUtil';
import type { GameState } from '../core/types';
import type { TimeOfDayBeat } from './types';

export class PressModel extends GlbRoomModel {
  private cameras = 1;
  private photogMixer: THREE.AnimationMixer | null = null;
  private tallyMats: { idx: number; mat: THREE.MeshStandardMaterial }[] = [];
  private tallyT = 0;

  constructor(group: THREE.Group) {
    super(group, {
      url: 'models/press/press.glb',
      hide: /^door_press$/,
      position: [0, 0, 0],
      rotationY: 0,
      lights: [
        {
          match: /^light_panel_\d+$/,
          kind: 'point',
          color: '#fff1e0',
          distance: 6,
          intensity: { day: 5, night: 5 },
          glow: { day: 5, night: 5 },
        },
        {
          // The TV key light on the top table: the two softboxes as one.
          match: /^light_softbox_\d+$/,
          kind: 'point',
          merge: true,
          color: '#fff6ea',
          distance: 6,
          intensity: { day: 16, night: 16 },
          glow: { day: 9, night: 9 },
        },
      ],
      ambient: {
        day: { color: '#e6e8ee', intensity: 0.6 },
        night: { color: '#d8d2c8', intensity: 0.5 },
      },
    });
  }

  public override applyState(gs: GameState) {
    // A derby or a bad run brings more cameras (1 normally, up to 4).
    const confidence = gs.clubs[gs.userClubId]?.boardConfidence ?? 60;
    this.cameras = confidence < 35 ? 4 : confidence < 50 ? 3 : 1;
    this.applyLivePieces();
  }

  protected override onLoaded() {
    this.paintBackdrop();
    this.buildCameraTallies();
    this.applyLivePieces();
  }

  protected override async loadExtras() {
    // Station a real rigged broadcast camera operator behind camera 0 on the raised riser (clear of the aisle).
    const cam0 = this.byName.get('live_camera_0_body');
    const photoGltf = await loadModelAsset('models/pitchside/photographer.glb');
    if (!cam0 || !photoGltf || !this.model) return;
    const box = new THREE.Box3().setFromObject(cam0);
    if (box.isEmpty()) return;
    const centre = box.getCenter(new THREE.Vector3());
    const root = cloneModelScene(photoGltf);
    root.name = 'live_press_photog';
    // Riser top sits at y = 0.40; stand slightly behind (+z) the tripod facing the stage (-z).
    root.position.set(centre.x, 0.4, centre.z + 0.56);
    root.rotation.y = Math.PI;
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      m.receiveShadow = true;
    });
    root.add(createContactShadow(0.42, 0.42, 0.42, 0.015));
    const clip = pickNativeClip(photoGltf.animations, ['Shoot', 'Crouch', 'Stand', 'Idle']);
    if (clip) {
      const mixer = new THREE.AnimationMixer(root);
      const act = mixer.clipAction(clip);
      act.timeScale = 0.75;
      act.play();
      this.photogMixer = mixer;
    }
    this.group.add(root);
  }

  private buildCameraTallies() {
    this.tallyMats = [];
    for (let k = 0; k < 4; k++) {
      const body = this.byName.get(`live_camera_${k}_body`);
      if (!body) continue;
      const box = new THREE.Box3().setFromObject(body);
      if (box.isEmpty()) continue;
      const mat = new THREE.MeshStandardMaterial({
        color: '#ff2b2b',
        emissive: '#ff2b2b',
        emissiveIntensity: 3.5,
        roughness: 0.3,
      });
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), mat);
      led.name = `live_tally_${k}`;
      led.position.set(
        (box.min.x + box.max.x) / 2,
        box.max.y + 0.02,
        (box.min.z + box.max.z) / 2 - 0.14,
      );
      this.group.add(led);
      this.byName.set(led.name, led);
      this.tallyMats.push({ idx: k, mat });
    }
  }

  public override update(dt: number, beat: TimeOfDayBeat) {
    super.update(dt, beat);
    this.photogMixer?.update(dt);
    this.tallyT += dt;
    for (const t of this.tallyMats) {
      const active = t.idx < this.cameras;
      t.mat.emissiveIntensity = active ? 2.6 + Math.sin(this.tallyT * 3.2 + t.idx) * 1.4 : 0;
    }
  }

  private applyLivePieces() {
    for (const [name, o] of this.byName) {
      const m = name.match(/^live_(?:camera|tally)_(\d+)/);
      if (m) o.visible = Number(m[1]) < this.cameras;
    }
  }

  /** The step-and-repeat backdrop: a lattice of simple shield shapes in the club's colours (no text). */
  private paintBackdrop() {
    const mesh = this.byName.get('screen_backdrop') as THREE.Mesh | undefined;
    if (!mesh?.isMesh || typeof document === 'undefined') return;
    const { primary, secondary } = clubColors();
    const c = document.createElement('canvas');
    c.width = 2048;
    c.height = 782;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = primary;
    ctx.fillRect(0, 0, c.width, c.height);
    const shield = (x: number, y: number, s: number) => {
      ctx.beginPath();
      ctx.moveTo(x - s * 0.5, y - s * 0.55);
      ctx.lineTo(x + s * 0.5, y - s * 0.55);
      ctx.lineTo(x + s * 0.5, y + s * 0.05);
      ctx.quadraticCurveTo(x + s * 0.45, y + s * 0.45, x, y + s * 0.65);
      ctx.quadraticCurveTo(x - s * 0.45, y + s * 0.45, x - s * 0.5, y + s * 0.05);
      ctx.closePath();
      ctx.fill();
    };
    ctx.fillStyle = secondary;
    const step = 150;
    for (let row = 0; row * (step * 0.75) < c.height + step; row++)
      for (let col = -1; col * step < c.width + step; col++)
        shield(col * step + (row % 2 ? step / 2 : 0) + 40, row * step * 0.75 + 50, 46);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = false;
    mesh.material = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.6,
      side: THREE.DoubleSide,
    });
  }
}
