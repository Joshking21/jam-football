// The home dressing room (docs/design/dressing-room/room/README.md): dressing.glb from tools/blender/build_dressing.py,
// built in world coordinates (x 0..8, z 1.5..11.5). One locker per squad member: the game writes each player's
// surname on the plate and his number on the shirt; lockers beyond the squad stand empty.
import * as THREE from 'three';
import { GlbRoomModel, clubColors } from './roomModel';
import { TacticsBoard } from './surfaces/TacticsBoard';
import type { GameState, Player } from '../core/types';

const LOCKERS = 30;

export class DressingModel extends GlbRoomModel {
  private squad: Player[] = [];
  private lastResult: 'W' | 'D' | 'L' | null = null;
  private canvases = new Map<string, { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture }>();
  private tacticsBoard: TacticsBoard | null = null;
  private gameState: GameState | null = null;

  constructor(group: THREE.Group) {
    super(group, {
      url: 'models/dressing/dressing.glb',
      hide: /^door_dressing_\d/,
      position: [0, 0, 0],
      rotationY: 0,
      lights: [
        {
          match: /^light_ring/,
          kind: 'point',
          merge: true,
          color: '#fff4e6',
          distance: 9,
          intensity: { day: 22, night: 26 },
          glow: { day: 8, night: 10 },
        },
        {
          match: /^light_panel_\d+$/,
          kind: 'point',
          color: '#fff1e0',
          distance: 5.5,
          intensity: { day: 5, night: 6 },
          glow: { day: 5, night: 6 },
        },
      ],
      ambient: {
        day: { color: '#e8ebf0', intensity: 0.75 },
        night: { color: '#dcd6cc', intensity: 0.6 },
      },
    });
  }

  public override applyState(gs: GameState) {
    this.gameState = gs;
    this.squad = Object.values(gs.players)
      .filter((p) => p.clubId === gs.userClubId)
      .sort((a, b) => (a.squadNumber ?? 99) - (b.squadNumber ?? 99))
      .slice(0, LOCKERS);
    const mine = gs.fixtures
      .filter((f) => f.result && (f.homeId === gs.userClubId || f.awayId === gs.userClubId))
      .sort((a, b) => a.matchday - b.matchday);
    const last = mine[mine.length - 1];
    if (last?.result) {
      const home = last.homeId === gs.userClubId;
      const us = home ? last.result.homeGoals : last.result.awayGoals;
      const them = home ? last.result.awayGoals : last.result.homeGoals;
      this.lastResult = us > them ? 'W' : us === them ? 'D' : 'L';
    }
    this.applyLivePieces();
    this.applyBoard();
  }

  protected override onLoaded() {
    this.applyLivePieces();
    this.applyBoard();
  }

  private applyBoard() {
    const gs = this.gameState;
    const club = gs?.clubs[gs.userClubId];
    if (!gs || !club || !this.model || typeof document === 'undefined') return;
    this.paint('screen_squad_board', 1536, 864, (ctx, w, h) => {
      ctx.fillStyle = '#edf1ef';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = club.colors.primary;
      ctx.fillRect(0, 0, w, 114);
      ctx.fillStyle = club.colors.text;
      ctx.font = "700 62px 'Barlow Condensed', sans-serif";
      ctx.fillText(club.name.toUpperCase(), 36, 78, w - 370);
      ctx.fillText('SQUAD', w - 235, 78, 200);
      ctx.font = "700 43px 'Barlow Condensed', sans-serif";
      this.squad.forEach((player, i) => {
        const x = Math.floor(i / 10) * (w / 3);
        const y = 132 + (i % 10) * 72;
        if (i % 2 === 0) {
          ctx.fillStyle = '#dbe4e5';
          ctx.fillRect(x + 12, y, w / 3 - 24, 70);
        }
        ctx.fillStyle = '#1f4fbf';
        ctx.fillText(String(player.squadNumber ?? i + 1), x + 32, y + 50, 54);
        ctx.fillStyle = '#1e2a38';
        ctx.fillText(player.lastName.toUpperCase(), x + 100, y + 50, 284);
        ctx.fillStyle = '#425976';
        ctx.fillText(player.positions[0]?.pos ?? '', x + 397, y + 50, 92);
      });
    });
    const mesh = this.byName.get('screen_brief_board') as THREE.Mesh | undefined;
    if (!mesh?.isMesh) return;
    if (!this.tacticsBoard) {
      this.tacticsBoard = new TacticsBoard();
      this.tacticsBoard.setPixelScale(0.6);
      mesh.material = new THREE.MeshBasicMaterial({
        map: this.tacticsBoard.texture,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
    }
    this.tacticsBoard.update(club, gs.players);
  }

  private applyLivePieces() {
    if (!this.model) return;
    const club = clubColors();
    for (let i = 0; i < LOCKERS; i++) {
      const p = this.squad[i];
      const used = !!p;
      for (const [name, o] of this.byName)
        if (name === `live_shirt_${i}` || name.startsWith(`live_shirt_${i}_`)) o.visible = used;
      this.paint(`live_plate_${i}`, 512, 96, (ctx, w, h) => {
        ctx.fillStyle = '#dcd5c2';
        ctx.fillRect(0, 0, w, h);
        if (!p) return;
        ctx.fillStyle = '#1b1c20';
        ctx.font = `700 ${Math.round(h * 0.62)}px 'Barlow Condensed', sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(p.lastName.toUpperCase(), w / 2, h / 2 + 2, w * 0.92);
      });
      const num = this.byName.get(`live_number_${i}`);
      if (num) num.visible = used;
      if (used)
        this.paint(
          `live_number_${i}`,
          256,
          256,
          (ctx, w, h) => {
            ctx.clearRect(0, 0, w, h);
            ctx.fillStyle = club.secondary;
            ctx.font = `700 ${Math.round(h * 0.82)}px 'Barlow Condensed', sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(String(p.squadNumber ?? i + 1), w / 2, h / 2 + 6);
          },
          true,
        );
    }
    // After a win the music comes out; after a defeat nobody touches the oranges.
    const speaker = this.byName.get('live_speaker');
    if (speaker) speaker.visible = this.lastResult === 'W';
  }

  /** Draw onto a live mesh through its own canvas texture. */
  private paint(
    name: string,
    w: number,
    h: number,
    draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
    transparent = false,
  ) {
    const mesh = this.byName.get(name) as THREE.Mesh | undefined;
    if (!mesh?.isMesh || typeof document === 'undefined') return;
    let entry = this.canvases.get(name);
    if (!entry) {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.flipY = false; // glTF UVs
      entry = { canvas, tex };
      this.canvases.set(name, entry);
      mesh.material = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.55,
        transparent,
        alphaTest: transparent ? 0.3 : 0,
        side: THREE.DoubleSide,
      });
    }
    draw(entry.canvas.getContext('2d')!, w, h);
    entry.tex.needsUpdate = true;
  }
}
