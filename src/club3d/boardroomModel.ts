// The boardroom (docs/design/boardroom/room/README.md): boardroom.glb from tools/blender/build_boardroom.py.
//
// Floor plan: the Blender room is 6.4 m (west-east) x 9 m (south-north), its door in the south wall at Blender
// x = 2.0, the window in the north wall. It sits on the corridor's +z side with its door wall on the corridor:
// Blender (bx, by, bz) -> world (BOARD_CX - bx, bz, BOARD_CZ + by), i.e. the model turned half a turn about Y.
import * as THREE from 'three';
import { GlbRoomModel } from './roomModel';
import { loadProp, setPropAt } from './props';
import type { GameState } from '../core/types';

export const BOARD_CX = -4.6;
export const BOARD_CZ = 6.0;

/** Blender boardroom coordinates -> world. */
export function boardToWorld(bx: number, by: number, bz: number): [number, number, number] {
  return [BOARD_CX - bx, bz, BOARD_CZ + by];
}

export class BoardroomModel extends GlbRoomModel {
  private decanterFull = 1;

  constructor(group: THREE.Group) {
    super(group, {
      url: 'models/boardroom/boardroom.glb',
      hide: /^door(_handle|_panel_\d+)?$/,
      position: [BOARD_CX, 0, BOARD_CZ],
      rotationY: Math.PI,
      lights: [
        {
          // The chandelier: one warm light for its six bulbs.
          match: /^light_chandelier/,
          kind: 'point',
          merge: true,
          color: '#ffc98c',
          distance: 9,
          intensity: { day: 8, night: 20 },
          glow: { day: 2, night: 9 },
        },
        {
          match: /^light_sconce\d*$/,
          kind: 'point',
          color: '#ffb46e',
          distance: 5,
          intensity: { day: 0, night: 4.5 },
          glow: { day: 0.5, night: 5 },
        },
        {
          // Picture lights: glow only (six more lights would cost too much); the chandelier lights the walls.
          match: /^light_portrait_/,
          kind: 'point',
          color: '#ffd29a',
          distance: 1.4,
          intensity: { day: 0, night: 0 },
          glow: { day: 1, night: 3 },
          merge: true,
        },
      ],
      window: {
        images: { day: 'images/office/window_day.jpg', night: 'images/office/window_night.jpg' },
        light: {
          width: 3.8,
          height: 1.9,
          color: { day: '#e6eeff', night: '#8fb0ff' },
          intensity: { day: 9, night: 3.5 },
        },
      },
      ambient: {
        day: { color: '#dfe6f2', intensity: 1.3 },
        night: { color: '#c7a88a', intensity: 0.45 },
      },
    });
  }

  /** The League / FA case file (Meshy folio) before the chairman while a case is open. */
  private folio: THREE.Object3D | null = null;
  private caseOpen = false;

  protected override async loadExtras() {
    const folio = await loadProp('models/props/folio.glb');
    const papers = this.byName.get('live_owner_papers');
    if (folio && papers) {
      folio.name = 'meshy_folio';
      setPropAt(folio, papers, new THREE.Vector3(0.42, 0, 0.12), 0.25);
      this.folio = folio;
    }
    this.applyLivePieces();
  }

  /** The season in the room: the whisky goes down through a losing run; a case file on the table. */
  public override applyState(gs: GameState) {
    this.caseOpen = !!gs.activeFACase;
    const mine = gs.fixtures
      .filter((f) => f.result && (f.homeId === gs.userClubId || f.awayId === gs.userClubId))
      .sort((a, b) => a.matchday - b.matchday);
    let losing = 0;
    for (let i = mine.length - 1; i >= 0; i--) {
      const f = mine[i]!;
      const home = f.homeId === gs.userClubId;
      const us = home ? f.result!.homeGoals : f.result!.awayGoals;
      const them = home ? f.result!.awayGoals : f.result!.homeGoals;
      if (us < them) losing++;
      else break;
    }
    this.decanterFull = Math.max(0.15, 1 - losing * 0.22);
    this.applyLivePieces();
  }

  protected override onLoaded() {
    this.applyLivePieces();
  }

  private applyLivePieces() {
    const whisky = this.byName.get('live_decanter_whisky');
    if (whisky) whisky.scale.y = this.decanterFull;
    if (this.folio) this.folio.visible = this.caseOpen;
  }
}
