import * as THREE from 'three';
import { TacticsBoard } from './TacticsBoard';
import type { Club, Player, PlayerId } from '../../core/types';

export class SurfaceManager {
  private tacticsBoard: TacticsBoard | null = null;
  private roomGroup: THREE.Group | null = null;

  bindToRoom(roomGroup: THREE.Group) {
    this.roomGroup = roomGroup;
    this.applyTextures();
  }

  private findMesh(name: string): THREE.Mesh | null {
    if (!this.roomGroup) return null;
    const obj = this.roomGroup.getObjectByName(name);
    if (obj && (obj as THREE.Mesh).isMesh) return obj as THREE.Mesh;
    return null;
  }

  private applyTextures() {
    if (!this.tacticsBoard) {
      this.tacticsBoard = new TacticsBoard();
    }
    const map = this.tacticsBoard.texture;
    for (const name of ['whiteboard_surface', 'flipchart_surface', 'screen_table']) {
      const mesh = this.findMesh(name);
      if (!mesh) continue;
      if (name === 'screen_table' && !mesh.userData.uvTurned) {
        // office.glb's table screen is UV'd from the TV side. Turn it 180° so the board reads the right way up
        // for the coach at the desk side: bench nearest him, own goal on his left (§11.8 sideways board).
        const uv = mesh.geometry.attributes.uv as THREE.BufferAttribute | undefined;
        if (uv) {
          for (let i = 0; i < uv.count; i++) uv.setXY(i, 1 - uv.getX(i), 1 - uv.getY(i));
          uv.needsUpdate = true;
        }
        mesh.userData.uvTurned = true;
      }
      const current = mesh.material as THREE.MeshBasicMaterial;
      if (current.map === map) continue; // already bound; texture.needsUpdate handles redraws
      current.dispose();
      // A lit screen: unlit and outside tone mapping, so it shows the board's exact colours (§11.25.3)
      mesh.material = new THREE.MeshBasicMaterial({
        map,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
    }
  }

  updateTactics(club: Club, players: Record<PlayerId, Player>) {
    if (!this.tacticsBoard) {
      this.tacticsBoard = new TacticsBoard();
    }
    this.tacticsBoard.update(club, players);
    this.applyTextures();
  }

  /** The live board's width in CSS px, so the table's texture draws its magnets at the same size. */
  setTableBoardWidth(px: number) {
    this.tacticsBoard?.setPixelScale(px / 1050);
  }

  getSurfaceMesh(surfaceId: string): THREE.Mesh | undefined {
    return this.findMesh(surfaceId) ?? undefined;
  }

  dispose() {
    this.tacticsBoard?.dispose();
    this.roomGroup = null;
  }
}
