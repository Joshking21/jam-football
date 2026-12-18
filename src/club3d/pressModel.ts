// The press room (docs/design/press/room/README.md): press.glb from tools/blender/build_press.py, built in world
// coordinates (x -10..0, z -11..-3, the door in the corridor wall at x -5). The backdrop is painted with the club's
// crest pattern in its colours; how many TV cameras stand on the riser follows the stakes.
import * as THREE from 'three';
import { GlbRoomModel, clubColors } from './roomModel';
import { loadModelAsset } from '../render3d/modelLoader';
import type { GameState } from '../core/types';
import type { TimeOfDayBeat } from './types';

/** TV cameras on the riser: a bad run brings more (1 normally, up to 4). Their operators: pressPeople.ts. */
export function pressCameraCount(gs: GameState): number {
  const confidence = gs.clubs[gs.userClubId]?.boardConfidence ?? 60;
  return confidence < 35 ? 4 : confidence < 50 ? 3 : 2;
}

export class PressModel extends GlbRoomModel {
  private cameras = 1;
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
    this.cameras = pressCameraCount(gs);
    this.applyLivePieces();
    const code = gs.clubs[gs.userClubId]?.code ?? '';
    if (code !== this.clubCode) {
      this.clubCode = code;
      if (this.model) this.paintBackdrop();
    }
  }

  /** The club's three letters, for the backdrop's crest tiles. */
  private clubCode = '';

  protected override onLoaded() {
    this.paintBackdrop();
    this.raiseCameras();
    this.buildCameraTallies();
    this.applyLivePieces();
  }

  /**
   * The reporters' rows: Meshy's upholstered conference chair (tools/blender/build_pitchside.py presschair; seat top
   * 0.464, built facing +z) in place of the school stacking chairs, one instanced mesh for all of them.
   */
  private async pressChairs() {
    const gltf = await loadModelAsset('models/press/presschair.glb');
    if (!gltf) return;
    let src: THREE.Mesh | null = null;
    gltf.scene.traverse((o) => {
      if (!src && (o as THREE.Mesh).isMesh) src = o as THREE.Mesh;
    });
    if (!src) return;
    const spots: THREE.Object3D[] = [];
    for (let i = 0; i < 24; i++) {
      const o = this.byName.get(`live_chair_${i}`);
      if (o) spots.push(o);
    }
    if (!spots.length) return;
    const mesh = src as THREE.Mesh;
    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrixWorld);
    const inst = new THREE.InstancedMesh(geo, mesh.material as THREE.Material, spots.length);
    inst.name = 'press_chairs';
    inst.castShadow = true;
    inst.receiveShadow = true;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, Math.PI); // facing the stage (-z)
    const local = new THREE.Vector3();
    this.group.updateMatrixWorld(true);
    spots.forEach((o, k) => {
      o.getWorldPosition(local);
      this.group.worldToLocal(local);
      // A touch of disorder: not every chair squared up to the row.
      const jitter = new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, (((k * 37) % 11) - 5) * 0.006);
      m.compose(local, q.clone().multiply(jitter), new THREE.Vector3(1, 1, 1));
      inst.setMatrixAt(k, m);
      o.visible = false;
    });
    inst.instanceMatrix.needsUpdate = true;
    this.group.add(inst);
  }

  protected override async loadExtras() {
    await this.pressChairs();
    // The camera operators and photographers are press-day people (pressPeople.ts).
  }

  /** The build's cameras sit at 1.72 m; on the 0.4 m riser that is the operator's chin. Lift the heads to his eye
   *  and stretch the tripod legs to meet them (legs are 1.15 m cylinders centred at 0.95 m). */
  private raiseCameras() {
    const LIFT = 0.2;
    this.group.traverse((o) => {
      const m = o.name.match(/^live_camera_\d+_(\w+?)(?:[._]\d+)?$/);
      if (!m) return;
      if (m[1] === 'leg') {
        const k = (1.15 + LIFT) / 1.15;
        o.scale.y *= k;
        o.position.y += LIFT / 2;
      } else o.position.y += LIFT;
    });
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

  /**
   * The step-and-repeat backdrop (playtest 18 Dec, brief §5): a staggered grid of tiles in the club's colours, the
   * club crest with its code, the Meridian League wordmark, and the local firms whose boards ring the pitch (all
   * made up for the game, as on the advertising boards).
   */
  private paintBackdrop() {
    const mesh = this.byName.get('screen_backdrop') as THREE.Mesh | undefined;
    if (!mesh?.isMesh || typeof document === 'undefined') return;
    const { primary, secondary } = clubColors();
    const code = (this.clubCode || 'FC').toUpperCase();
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
    const SPONSORS = ['HARBOUR BREW', 'CALLOWAY DOCKS', 'REDCLIFF MOTORS', 'OLD QUAY INN', 'MARSH TIMBER'];
    const W = 300;
    const H = 130;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let n = 0;
    for (let row = 0; row * H < c.height + H; row++)
      for (let col = -1; col * W < c.width + W; col++) {
        const x = col * W + (row % 2 ? W / 2 : 0) + W / 2;
        const y = row * H + H / 2;
        const kind = (col + row * 2 + 30) % 3;
        if (kind === 0) {
          // The crest and the club's code.
          ctx.fillStyle = secondary;
          shield(x - 58, y, 54);
          ctx.fillStyle = primary;
          ctx.font = '700 22px "Barlow Condensed", "Arial Narrow", sans-serif';
          ctx.fillText(code.slice(0, 3), x - 58, y - 2);
          ctx.fillStyle = '#ffffff';
          ctx.font = '700 40px "Barlow Condensed", "Arial Narrow", sans-serif';
          ctx.fillText(code, x + 26, y + 2);
        } else if (kind === 1) {
          ctx.fillStyle = '#ffffff';
          ctx.font = '700 34px "Barlow Condensed", "Arial Narrow", sans-serif';
          ctx.fillText('MERIDIAN', x, y - 16);
          ctx.fillStyle = secondary;
          ctx.font = '600 22px "Barlow Condensed", "Arial Narrow", sans-serif';
          ctx.fillText('L E A G U E', x, y + 18);
        } else {
          ctx.fillStyle = 'rgba(255,255,255,0.82)';
          ctx.font = '600 30px "Barlow Condensed", "Arial Narrow", sans-serif';
          ctx.fillText(SPONSORS[n++ % SPONSORS.length]!, x, y);
        }
      }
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
