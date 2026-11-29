// The players' tunnel and the pitch at its mouth (docs/design/tunnel/README.md): tunnel.glb from
// tools/blender/build_tunnel.py, built in world coordinates. The tunnel leaves the corridor's arch (x 9..12, z 1.5)
// and slopes down to the mouth (z 26); the pitch's near touchline is at z 29.
import * as THREE from 'three';
import { GlbRoomModel } from './roomModel';
import type { GameState } from '../core/types';
import type { TimeOfDayBeat } from './types';

export class TunnelModel extends GlbRoomModel {
  private founded = 1884;
  private floods: THREE.SpotLight[] = [];

  constructor(group: THREE.Group) {
    super(group, {
      url: 'models/tunnel/tunnel.glb',
      position: [0, 0, 0],
      rotationY: 0,
      lights: [
        {
          match: /^light_cage_\d+$/,
          kind: 'point',
          color: '#ffe2bd',
          distance: 6,
          intensity: { day: 7, night: 7 },
          glow: { day: 6, night: 8 },
        },
      ],
      ambient: {
        day: { color: '#dfe7f2', intensity: 0.9 },
        night: { color: '#5a6a8a', intensity: 0.35 },
      },
    });
  }

  public override applyState(gs: GameState) {
    const club = gs.clubs[gs.userClubId];
    if (club?.founded) this.founded = club.founded;
    this.drawPlate();
  }

  protected override onLoaded() {
    // Floodlights: four spots from the pylon heads onto the centre spot (on at night).
    const centre = new THREE.Vector3(10.5, -0.6, 63);
    for (let i = 0; i < 4; i++) {
      const head = this.byName.get(`light_flood_${i}`);
      if (!head) continue;
      const p = head.getWorldPosition(new THREE.Vector3());
      const s = new THREE.SpotLight('#fff6e8', 0, 260, Math.PI / 6, 0.5, 2);
      s.position.copy(p);
      s.target.position.copy(centre);
      this.group.add(s, s.target);
      this.floods.push(s);
    }
    this.drawPlate();
  }

  protected override applyBeat(beat: TimeOfDayBeat, force = false) {
    super.applyBeat(beat, force);
    const night = beat === 'friday_evening' || beat === 'matchday';
    this.floods.forEach((s) => (s.intensity = night ? 26000 : 0));
  }

  /** The touch plate carries the club's founding year, engraved. */
  private drawPlate() {
    const mesh = this.byName.get('live_plate') as THREE.Mesh | undefined;
    if (!mesh?.isMesh || typeof document === 'undefined') return;
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 320;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 512, 320);
    g.addColorStop(0, '#c9a25a');
    g.addColorStop(0.5, '#f0d49a');
    g.addColorStop(1, '#a8823e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 320);
    ctx.fillStyle = 'rgba(60,40,10,0.75)';
    ctx.font = "700 150px 'Barlow Condensed', serif";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(this.founded), 256, 170);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = false;
    mesh.material = new THREE.MeshStandardMaterial({ map: tex, metalness: 0.9, roughness: 0.25, side: THREE.DoubleSide });
  }
}
