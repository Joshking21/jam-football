// The home dressing room (docs/design/dressing-room/room/README.md): dressing.glb from tools/blender/build_dressing.py,
// built in world coordinates (x 0..8, z 1.5..11.5). One locker per squad member: the game writes each player's
// surname on the plate and his number on the shirt; lockers beyond the squad stand empty.
//
// Performance: all 30 locker nameplates share one atlas CanvasTexture + 1 merged draw call, all 30 shirt numbers
// share one transparent atlas CanvasTexture + 1 merged draw call, and all active locker shirts merge by material
// into 2 draw calls (turning ~180 per-locker draws and 60 CanvasTextures into 4 draws + 2 textures).
import * as THREE from 'three';
import { GlbRoomModel, clubColors } from './roomModel';
import { TacticsBoard } from './surfaces/TacticsBoard';
import { loadModelAsset } from '../render3d/modelLoader';
import { PlayerRig, type RigKit } from '../render3d/playerRig';
import type { PlayerSteeringState } from '../render3d/choreographer';
import { createContactShadow } from './rigUtil';
import { loadProp, setPropAt } from './props';
import { wonLeague } from './trophyCabinet';
import type { GameState, Player } from '../core/types';
import type { TimeOfDayBeat } from './types';

const SHOWCASE_SKINS = ['#f0c8a4', '#d6a079', '#a8704c', '#6a4330', '#c48d66'];
const SHOWCASE_HAIRS = ['#1e1612', '#3b2a1c', '#6e4a2a', '#c9a45c', '#141414'];

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return Math.abs(h);
}

const LOCKERS = 30;
const PLATE_COLS = 3;
const PLATE_ROWS = 10;
const PLATE_CW = 256;
const PLATE_CH = 64;

const NUM_COLS = 6;
const NUM_ROWS = 5;
const NUM_CW = 128;
const NUM_CH = 128;

/** Merge a list of meshes into one BufferGeometry in `root`'s local space, optionally remapping UVs to an atlas cell. */
function buildMergedGeometry(
  root: THREE.Object3D,
  entries: {
    mesh: THREE.Mesh;
    uvCell?: { col: number; row: number; cols: number; rows: number };
  }[],
): THREE.BufferGeometry | null {
  if (!entries.length) return null;
  root.updateMatrixWorld(true);
  const invRoot = root.matrixWorld.clone().invert();
  const mat4 = new THREE.Matrix4();
  const normMat = new THREE.Matrix3();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();

  let totalVerts = 0;
  let totalIdx = 0;
  for (const { mesh } of entries) {
    const pos = mesh.geometry.getAttribute('position');
    if (!pos) continue;
    totalVerts += pos.count;
    totalIdx += mesh.geometry.index ? mesh.geometry.index.count : pos.count;
  }
  if (!totalVerts) return null;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = new Uint32Array(totalIdx);

  let vOff = 0;
  let iOff = 0;
  for (const { mesh, uvCell } of entries) {
    mesh.updateMatrixWorld(true);
    const geom = mesh.geometry;
    const pos = geom.getAttribute('position');
    if (!pos) continue;
    const norm = geom.getAttribute('normal');
    const uv = geom.getAttribute('uv');

    mat4.multiplyMatrices(invRoot, mesh.matrixWorld);
    normMat.getNormalMatrix(mat4);

    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mat4);
      positions[(vOff + i) * 3] = v.x;
      positions[(vOff + i) * 3 + 1] = v.y;
      positions[(vOff + i) * 3 + 2] = v.z;

      if (norm) {
        n.fromBufferAttribute(norm, i).applyMatrix3(normMat).normalize();
      } else {
        n.set(0, 1, 0);
      }
      normals[(vOff + i) * 3] = n.x;
      normals[(vOff + i) * 3 + 1] = n.y;
      normals[(vOff + i) * 3 + 2] = n.z;

      const u0 = uv ? uv.getX(i) : 0;
      const v0 = uv ? uv.getY(i) : 0;
      if (uvCell) {
        uvs[(vOff + i) * 2] = (uvCell.col + u0) / uvCell.cols;
        uvs[(vOff + i) * 2 + 1] = (uvCell.row + v0) / uvCell.rows;
      } else {
        uvs[(vOff + i) * 2] = u0;
        uvs[(vOff + i) * 2 + 1] = v0;
      }
    }

    if (geom.index) {
      for (let i = 0; i < geom.index.count; i++) {
        indices[iOff + i] = geom.index.getX(i) + vOff;
      }
      iOff += geom.index.count;
    } else {
      for (let i = 0; i < pos.count; i++) {
        indices[iOff + i] = vOff + i;
      }
      iOff += pos.count;
    }
    vOff += pos.count;
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeBoundingSphere();
  return merged;
}

export class DressingModel extends GlbRoomModel {
  private squad: Player[] = [];
  private lastResult: 'W' | 'D' | 'L' | null = null;
  private canvases = new Map<string, { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture }>();
  private tacticsBoard: TacticsBoard | null = null;
  private gameState: GameState | null = null;

  // Batched locker overlays (1 draw call for all 30 plates, 1 for all 30 numbers, <=2 for all active shirts).
  private plateAtlas: {
    canvas: HTMLCanvasElement;
    tex: THREE.CanvasTexture;
    mesh: THREE.Mesh;
  } | null = null;
  private numAtlas: {
    canvas: HTMLCanvasElement;
    tex: THREE.CanvasTexture;
    mesh: THREE.Mesh;
  } | null = null;
  private shirtMeshesByLocker: THREE.Mesh[][] = [];
  private mergedShirtMeshes: THREE.Mesh[] = [];
  private mergedShirtCount = -1;

  // Live 3D Squad Player Showcase (1 shared player.glb rig standing in front of the lockers during Squad screen).
  private showcaseGroup = new THREE.Group();
  private showcaseRig: PlayerRig | null = null;
  private showcaseState: PlayerSteeringState | null = null;
  private showcasePlayerId: string | null = null;
  private showcaseGltf: Awaited<ReturnType<typeof loadModelAsset>> = null;
  private showcaseYaw = Math.PI * 0.48;
  private showcaseActive = false;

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

  private champagne: THREE.Object3D | null = null;
  private celebrate = false;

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
      this.celebrate = us - them >= 3;
    }
    if (wonLeague(gs)) this.celebrate = true;
    if (this.champagne) this.champagne.visible = this.celebrate;
    this.applyLivePieces();
    this.applyBoard();
    if (this.showcaseActive && !this.showcaseRig && this.showcaseGltf) {
      this.rebuildShowcaseRig();
    }
  }

  protected override onLoaded() {
    this.buildLockerBatches();
    this.applyLivePieces();
    this.applyBoard();
    this.showcaseGroup.name = 'live_squad_showcase';
    // Standing cleanly in the dressing room aisle in front of the west lockers (x = 2.05, z = 6.2).
    this.showcaseGroup.position.set(2.05, 0, 6.2);
    this.showcaseGroup.visible = this.showcaseActive;
    this.showcaseGroup.add(createContactShadow(0.46, 0.46, 0.46, 0.015));
    this.group.add(this.showcaseGroup);
  }

  protected override async loadExtras() {
    const [showcase, champagne] = await Promise.all([loadModelAsset('models/player.glb'), loadProp('models/props/champagne.glb')]);
    this.showcaseGltf = showcase;
    // Champagne by the water bottles after a title or a big win (trophyCabinet.wonLeague; a win by 3+).
    const bottle = this.byName.get('live_bottle');
    if (champagne && bottle) {
      champagne.name = 'meshy_champagne';
      setPropAt(champagne, bottle, new THREE.Vector3(-0.3, 0, 0.05));
      this.champagne = champagne;
      champagne.visible = this.celebrate;
    }
    if (this.showcaseActive) this.rebuildShowcaseRig();
  }

  /** Show or hide the live 3D player showcase in the dressing room for the Squad screen. */
  public setSquadShowcase(active: boolean, playerId?: string | null) {
    this.showcaseActive = active;
    this.showcaseGroup.visible = active;
    if (playerId !== undefined && playerId !== this.showcasePlayerId) {
      this.showcasePlayerId = playerId;
      if (active) this.rebuildShowcaseRig();
    } else if (active && !this.showcaseRig) {
      this.rebuildShowcaseRig();
    }
  }

  public rotateShowcase(deltaYaw: number) {
    this.showcaseYaw += deltaYaw;
  }

  private rebuildShowcaseRig() {
    if (!this.showcaseGltf || !this.gameState) return;
    const gs = this.gameState;
    const club = gs.clubs[gs.userClubId];
    if (!club) return;
    const pid = this.showcasePlayerId ?? club.tactics.captain ?? this.squad[0]?.id;
    const player = pid ? gs.players[pid] : this.squad[0];
    if (!player) return;

    // Remove previous rig children (keep contact_shadow at index 0) and dispose old GPU resources
    if (this.showcaseRig) {
      this.showcaseRig.dispose();
      this.showcaseRig = null;
    }
    for (const c of [...this.showcaseGroup.children]) {
      if (c.name !== 'contact_shadow') this.showcaseGroup.remove(c);
    }
    const isGk = player.positions[0]?.pos === 'GK';
    const h = hashStr(player.id);
    const kit: RigKit = {
      shirt: isGk ? '#1e7b4b' : club.colors.primary,
      shirt2: club.colors.secondary,
      shorts: isGk ? '#14181e' : club.colors.secondary,
      socks: isGk ? '#1e7b4b' : club.colors.primary,
      text: club.colors.text || '#ffffff',
      pattern: 'solid',
      skin: SHOWCASE_SKINS[h % SHOWCASE_SKINS.length]!,
      hair: SHOWCASE_HAIRS[(h >> 3) % SHOWCASE_HAIRS.length]!,
      number: player.squadNumber ?? 9,
      heightCm: player.heightCm,
      isGK: isGk,
      isCaptain: club.tactics.captain === player.id,
    };
    const rigHolder = new THREE.Group();
    this.showcaseGroup.add(rigHolder);
    this.showcaseRig = new PlayerRig(
      { gltf: this.showcaseGltf },
      kit,
      rigHolder,
      player.foot ?? 'Right',
      false,
    );
    this.showcaseState = {
      currentPos: new THREE.Vector3(2.05, 0, 6.2),
      targetPos: new THREE.Vector3(2.05, 0, 6.2),
      velocity: new THREE.Vector3(),
      facingAngle: this.showcaseYaw,
      speed: 0,
      isKicking: false,
      isTackling: false,
      isDiving: false,
    };
  }

  public override update(dt: number, beat: TimeOfDayBeat) {
    super.update(dt, beat);
    if (this.showcaseActive && this.showcaseRig && this.showcaseState) {
      this.showcaseYaw += dt * 0.14; // gentle turntable breath
      this.showcaseGroup.rotation.y = this.showcaseYaw;
      this.showcaseState.facingAngle = this.showcaseYaw;
      this.showcaseRig.resetFeet();
      this.showcaseRig.update(dt, {
        state: this.showcaseState,
        ball: new THREE.Vector3(5.05, 1.55, 6.05),
        fallen: false,
      });
    }
  }

  /** Build the shared plate & number atlas meshes and index shirt meshes once on load. */
  private buildLockerBatches() {
    if (!this.model || typeof document === 'undefined') return;

    const plateEntries: {
      mesh: THREE.Mesh;
      uvCell: { col: number; row: number; cols: number; rows: number };
    }[] = [];
    const numEntries: {
      mesh: THREE.Mesh;
      uvCell: { col: number; row: number; cols: number; rows: number };
    }[] = [];

    this.shirtMeshesByLocker = Array.from({ length: LOCKERS }, () => []);

    for (let i = 0; i < LOCKERS; i++) {
      const plate = this.byName.get(`live_plate_${i}`) as THREE.Mesh | undefined;
      if (plate?.isMesh) {
        plateEntries.push({
          mesh: plate,
          uvCell: {
            col: i % PLATE_COLS,
            row: Math.floor(i / PLATE_COLS),
            cols: PLATE_COLS,
            rows: PLATE_ROWS,
          },
        });
        plate.visible = false;
      }
      const num = this.byName.get(`live_number_${i}`) as THREE.Mesh | undefined;
      if (num?.isMesh) {
        numEntries.push({
          mesh: num,
          uvCell: {
            col: i % NUM_COLS,
            row: Math.floor(i / NUM_COLS),
            cols: NUM_COLS,
            rows: NUM_ROWS,
          },
        });
        num.visible = false;
      }
      for (const [name, o] of this.byName) {
        if (
          (name === `live_shirt_${i}` || name.startsWith(`live_shirt_${i}_`)) &&
          (o as THREE.Mesh).isMesh
        ) {
          this.shirtMeshesByLocker[i]!.push(o as THREE.Mesh);
          o.visible = false;
        }
      }
    }

    const plateGeo = buildMergedGeometry(this.group, plateEntries);
    if (plateGeo) {
      const canvas = document.createElement('canvas');
      canvas.width = PLATE_COLS * PLATE_CW;
      canvas.height = PLATE_ROWS * PLATE_CH;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.flipY = false;
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.55,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(plateGeo, mat);
      mesh.name = 'live_plate_merged';
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.plateAtlas = { canvas, tex, mesh };
    }

    const numGeo = buildMergedGeometry(this.group, numEntries);
    if (numGeo) {
      const canvas = document.createElement('canvas');
      canvas.width = NUM_COLS * NUM_CW;
      canvas.height = NUM_ROWS * NUM_CH;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.flipY = false;
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.55,
        transparent: true,
        alphaTest: 0.3,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(numGeo, mat);
      mesh.name = 'live_number_merged';
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.numAtlas = { canvas, tex, mesh };
    }
  }

  /** Merge all active locker shirt meshes by material (<=2 draw calls instead of ~120). */
  private rebuildMergedShirts(count: number) {
    if (count === this.mergedShirtCount) return;
    this.mergedShirtCount = count;
    for (const m of this.mergedShirtMeshes) {
      this.group.remove(m);
      m.geometry.dispose();
    }
    this.mergedShirtMeshes = [];

    const byMat = new Map<THREE.Material, { mesh: THREE.Mesh }[]>();
    for (let i = 0; i < count; i++) {
      for (const sm of this.shirtMeshesByLocker[i] ?? []) {
        const mat = Array.isArray(sm.material) ? sm.material[0] : sm.material;
        if (!mat) continue;
        let list = byMat.get(mat);
        if (!list) {
          list = [];
          byMat.set(mat, list);
        }
        list.push({ mesh: sm });
      }
    }

    let idx = 0;
    for (const [mat, list] of byMat) {
      const geo = buildMergedGeometry(this.group, list);
      if (!geo) continue;
      const merged = new THREE.Mesh(geo, mat);
      merged.name = `live_shirt_merged_${idx++}`;
      merged.castShadow = false;
      merged.receiveShadow = true;
      this.group.add(merged);
      this.mergedShirtMeshes.push(merged);
    }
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

    // 1. Repaint all 30 locker nameplates into the single atlas canvas.
    if (this.plateAtlas) {
      const ctx = this.plateAtlas.canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#dcd5c2';
        ctx.fillRect(0, 0, this.plateAtlas.canvas.width, this.plateAtlas.canvas.height);
        ctx.fillStyle = '#1b1c20';
        ctx.font = `700 ${Math.round(PLATE_CH * 0.62)}px 'Barlow Condensed', sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let i = 0; i < LOCKERS; i++) {
          const p = this.squad[i];
          if (!p) continue;
          const col = i % PLATE_COLS;
          const row = Math.floor(i / PLATE_COLS);
          ctx.fillText(
            p.lastName.toUpperCase(),
            col * PLATE_CW + PLATE_CW / 2,
            row * PLATE_CH + PLATE_CH / 2 + 2,
            PLATE_CW * 0.92,
          );
        }
        this.plateAtlas.tex.needsUpdate = true;
      }
    }

    // 2. Repaint all active squad numbers into the single transparent atlas canvas.
    if (this.numAtlas) {
      const ctx = this.numAtlas.canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, this.numAtlas.canvas.width, this.numAtlas.canvas.height);
        ctx.fillStyle = club.secondary;
        ctx.font = `700 ${Math.round(NUM_CH * 0.78)}px 'Barlow Condensed', sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let i = 0; i < LOCKERS; i++) {
          const p = this.squad[i];
          if (!p) continue;
          const col = i % NUM_COLS;
          const row = Math.floor(i / NUM_COLS);
          ctx.fillText(
            String(p.squadNumber ?? i + 1),
            col * NUM_CW + NUM_CW / 2,
            row * NUM_CH + NUM_CH / 2 + 3,
          );
        }
        this.numAtlas.tex.needsUpdate = true;
      }
    }

    // 3. Merge active locker shirts (rebuilt only when squad count changes).
    this.rebuildMergedShirts(this.squad.length);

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
