import * as THREE from 'three';
import { TacticsBoard } from './TacticsBoard';
import { TacticsTable3D } from './TacticsTable3D';
import type { Club, Player, PlayerId } from '../../core/types';

export class SurfaceManager {
  private tacticsBoard: TacticsBoard | null = null;
  public readonly tactics3D = new TacticsTable3D();
  private roomGroup: THREE.Group | null = null;
  private tableAttachedRoom: THREE.Group | null = null;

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
      if (name === 'screen_table') {
        if (!mesh.geometry.userData.screenTableUvFixed) {
          // office.glb's table screen is UV'd from the TV side (and compressed to Uint16Array).
          // Assign Float32Array UVs deterministically from local (x, z) so BENCH sits bottom-left
          // nearest the coach and INJURED bottom-right, idempotent across StrictMode / shared geometry.
          const pos = mesh.geometry.attributes.position as THREE.BufferAttribute | undefined;
          if (pos) {
            const fixed = new Float32Array(pos.count * 2);
            for (let i = 0; i < pos.count; i++) {
              fixed[i * 2] = pos.getX(i) > 0 ? 0 : 1;
              fixed[i * 2 + 1] = pos.getZ(i) < 0 ? 1 : 0;
            }
            mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(fixed, 2));
          }
          mesh.geometry.userData.screenTableUvFixed = true;
        }
        // Attach the physical 3D magnetic pawns onto the office's screen_table once per room load.
        if (this.roomGroup && this.tableAttachedRoom !== this.roomGroup) {
          this.tableAttachedRoom = this.roomGroup;
          if (this.tactics3D.group.parent) {
            this.tactics3D.group.parent.remove(this.tactics3D.group);
          }
          this.roomGroup.add(this.tactics3D.group);
          // Viewer on the desk side (-11.5, 1.8, 6.5) looking toward screen_table (-13.4, 0.852, 6.5).
          this.tactics3D.attachToTable(mesh, new THREE.Vector3(-11.5, 1.8, 6.5));
          this.tacticsBoard.setOmitPawns(this.tactics3D.group.visible);
        }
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

  /** Toggle physical 3D pawns on screen_table (hidden when viewing the classic flat 2D board overlay). */
  setTable3DVisible(visible: boolean) {
    this.tactics3D.group.visible = visible;
    this.tacticsBoard?.setOmitPawns(visible);
  }

  update(dt: number) {
    if (this.tactics3D.group.visible && this.tactics3D.group.parent) {
      this.tactics3D.update(dt);
    }
  }

  updateTactics(club: Club, players: Record<PlayerId, Player>) {
    if (!this.tacticsBoard) {
      this.tacticsBoard = new TacticsBoard();
    }
    this.tacticsBoard.update(club, players);
    this.tactics3D.updateTactics(club, players);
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
    this.tactics3D.dispose();
    this.roomGroup = null;
    this.tableAttachedRoom = null;
  }
}
