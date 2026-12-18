// Physical 3D magnetic tactics pawns & live tactical overlays standing on the office's screen_table.
// Uses lightweight shared geometries + 1 shared jersey-number atlas texture (~3,200 tris total, < 0.3 ms/frame).
import { getTacticsPhase, onTacticsPhase, type TacticsPhase } from './tacticsPhase';
import * as THREE from 'three';
import { FORMATIONS } from '../../config/formations';
import { getPrimaryOvr, ovrAt } from '../../core/player/ratings';
import type { Club, Player, PlayerId } from '../../core/types';
import { surfaceFrame, type SurfaceFrame } from '../tableMode';
import { createContactShadow } from '../rigUtil';

const BW = 1050;
const BH = 790;
const P = { x: 34, y: 24, w: 982, h: 620 };
const BENCH_Y = 728;
const BENCH_X0 = 160;
const BENCH_DX = 86;
/** The treatment corner, bottom-right of the board (TacticsScreen.tsx TREAT_X). */
const TREAT_X = 966;

const ATLAS_COLS = 6;
const ATLAS_ROWS = 3;
const CELL = 84;

export interface PawnRef {
  kind: 'starter' | 'bench';
  index: number;
}

export interface ProjectedPawnLabel {
  key: string;
  /** 'treat' = an injured or suspended player's card in the treatment corner (not a pawn, can't be dragged). */
  kind: 'starter' | 'bench' | 'treat';
  index: number;
  x: number;
  y: number;
  name: string;
  pos: string;
  ovr: number;
  number: number;
  selected: boolean;
  hovered: boolean;
  dragging: boolean;
  isDropTarget: boolean;
  offPosition: boolean;
  /** 0–100 match readiness. */
  condition: number;
  /** Yellow cards towards the next ban. */
  yellows: number;
  /** Matches left to serve; 0 when available. */
  suspended: number;
  /** Matchdays out injured; 0 when fit. */
  injuredOut: number;
}

interface PawnVisual {
  kind: 'starter' | 'bench';
  index: number;
  group: THREE.Group;
  body: THREE.Mesh;
  ring: THREE.Mesh;
  cap: THREE.Mesh;
  shadow: THREE.Mesh;
  targetLocal: THREE.Vector3;
  currentLocal: THREE.Vector3;
  startLocal: THREE.Vector3;
  moveT: number;
  liftY: number;
  player: Player | null;
  posLabel: string;
  ovr: number;
  offPosition: boolean;
}

export class TacticsTable3D {
  public readonly group = new THREE.Group();
  private frame: SurfaceFrame | null = null;
  private right = new THREE.Vector3(0, 0, -1);
  private up = new THREE.Vector3(-1, 0, 0);
  private normal = new THREE.Vector3(0, 1, 0);

  private pawns: PawnVisual[] = [];
  private hitTargets: THREE.Object3D[] = [];
  private dropRing: THREE.Mesh;
  private defLineMesh: THREE.Mesh;
  private pressZoneMesh: THREE.Mesh;
  private chevronsGroup = new THREE.Group();

  private atlasCanvas: HTMLCanvasElement | null = null;
  private atlasTex: THREE.CanvasTexture | null = null;
  private baseGeo: THREE.CylinderGeometry;
  private domeGeo: THREE.CylinderGeometry;
  private ringGeo: THREE.TorusGeometry;
  private brassMat: THREE.MeshStandardMaterial;
  private starterMat: THREE.MeshStandardMaterial;
  private gkMat: THREE.MeshStandardMaterial;
  private benchMat: THREE.MeshStandardMaterial;
  private rimMat: THREE.MeshStandardMaterial;
  private highlightMat: THREE.MeshBasicMaterial;

  private club: Club | null = null;
  private players: Record<PlayerId, Player> = {};
  private selected: PawnRef | null = null;
  private hovered: PawnRef | null = null;
  private dragging: PawnRef | null = null;
  private dropTarget: PawnRef | null = null;
  private pointerDownPos = new THREE.Vector2();
  private dragStartWorld = new THREE.Vector3();
  private didDrag = false;

  private raycaster = new THREE.Raycaster();
  private tablePlane = new THREE.Plane();
  private tmpV = new THREE.Vector3();
  private tmpV2 = new THREE.Vector3();
  private pulseT = 0;

  private onSwap?: (from: PawnRef, to: PawnRef) => void;
  private onSelect?: (ref: PawnRef | null) => void;

  constructor() {
    this.group.name = 'TacticsTable3D';

    this.baseGeo = new THREE.CylinderGeometry(0.044, 0.048, 0.011, 20);
    this.domeGeo = new THREE.CylinderGeometry(0.036, 0.042, 0.026, 20);
    this.ringGeo = new THREE.TorusGeometry(0.048, 0.0045, 8, 24);
    this.ringGeo.rotateX(Math.PI / 2);

    this.brassMat = new THREE.MeshStandardMaterial({
      color: '#c9a65b',
      metalness: 0.78,
      roughness: 0.28,
    });
    this.starterMat = new THREE.MeshStandardMaterial({
      color: '#1f4fbf',
      metalness: 0.18,
      roughness: 0.35,
    });
    this.gkMat = new THREE.MeshStandardMaterial({
      color: '#1e7b4b',
      metalness: 0.18,
      roughness: 0.35,
    });
    this.benchMat = new THREE.MeshStandardMaterial({
      color: '#323b48',
      metalness: 0.2,
      roughness: 0.42,
    });
    this.rimMat = new THREE.MeshStandardMaterial({
      color: '#f2b705',
      metalness: 0.65,
      roughness: 0.3,
    });
    this.highlightMat = new THREE.MeshBasicMaterial({
      color: '#ffd644',
      transparent: true,
      opacity: 0.92,
    });

    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = ATLAS_COLS * CELL;
      c.height = ATLAS_ROWS * CELL;
      this.atlasCanvas = c;
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      this.atlasTex = tex;
    }

    // Drop target magnetic ring
    this.dropRing = new THREE.Mesh(
      new THREE.RingGeometry(0.048, 0.064, 28).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: '#ffd644',
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.dropRing.visible = false;
    this.dropRing.position.y = 0.006;
    this.group.add(this.dropRing);

    // 3D glowing Defensive Line bar & Pressing Trigger Zone
    this.defLineMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.012, 0.004, 1.0),
      new THREE.MeshBasicMaterial({
        color: '#3b82f6',
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
      }),
    );
    this.defLineMesh.position.y = 0.004;
    this.group.add(this.defLineMesh);

    this.pressZoneMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.32, 1.0).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: '#ef4444',
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.pressZoneMesh.position.y = 0.003;
    this.group.add(this.pressZoneMesh);

    // Subtle attacking chevrons pointing toward attacking goal (+X in local table space)
    const chevMat = new THREE.MeshBasicMaterial({
      color: '#f2b705',
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const chevShape = new THREE.Shape();
    chevShape.moveTo(-0.025, -0.04);
    chevShape.lineTo(0.025, 0);
    chevShape.lineTo(-0.025, 0.04);
    chevShape.lineTo(-0.01, 0.04);
    chevShape.lineTo(0.04, 0);
    chevShape.lineTo(-0.01, -0.04);
    chevShape.closePath();
    const chevGeo = new THREE.ShapeGeometry(chevShape).rotateX(-Math.PI / 2);
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(chevGeo, chevMat);
      m.position.set(-0.08 + i * 0.08, 0.004, 0);
      this.chevronsGroup.add(m);
    }
    this.group.add(this.chevronsGroup);

    // Create 11 starter pawns + 7 bench pawns (18 total, matching ATLAS_COLS * ATLAS_ROWS = 18)
    for (let idx = 0; idx < 18; idx++) {
      const kind: 'starter' | 'bench' = idx < 11 ? 'starter' : 'bench';
      const slotIndex = kind === 'starter' ? idx : idx - 11;
      const scale = kind === 'starter' ? 1.0 : 0.82;
      const pawnGroup = new THREE.Group();
      pawnGroup.name = `tactics_pawn_${kind}_${slotIndex}`;
      pawnGroup.userData.pawnRef = { kind, index: slotIndex } as PawnRef;

      const base = new THREE.Mesh(this.baseGeo, this.brassMat);
      base.position.y = 0.0055;
      base.scale.set(scale, 1, scale);
      pawnGroup.add(base);

      const body = new THREE.Mesh(
        this.domeGeo,
        kind === 'bench' ? this.benchMat : slotIndex === 0 ? this.gkMat : this.starterMat,
      );
      body.position.y = 0.022;
      body.scale.set(scale, kind === 'starter' ? 1.0 : 0.82, scale);
      body.userData.pawnRef = pawnGroup.userData.pawnRef;
      pawnGroup.add(body);

      const ring = new THREE.Mesh(this.ringGeo, this.rimMat);
      ring.position.y = 0.01;
      ring.scale.setScalar(scale);
      pawnGroup.add(ring);

      // Top jersey-number cap UV-mapped to cell `idx` of the shared atlas
      const col = idx % ATLAS_COLS;
      const row = Math.floor(idx / ATLAS_COLS);
      const capGeo = new THREE.CircleGeometry(0.035 * scale, 20);
      capGeo.rotateX(-Math.PI / 2);
      const uv = capGeo.attributes.uv as THREE.BufferAttribute;
      for (let k = 0; k < uv.count; k++) {
        const u0 = uv.getX(k);
        const v0 = uv.getY(k);
        // CanvasTexture default flipY = true: row 0 is at v in [1 - 1/ROWS, 1]
        const uNew = (col + u0) / ATLAS_COLS;
        const vNew = 1 - (row + (1 - v0)) / ATLAS_ROWS;
        uv.setXY(k, uNew, vNew);
      }
      uv.needsUpdate = true;
      const capMat = new THREE.MeshBasicMaterial({
        map: this.atlasTex ?? undefined,
        color: 0xffffff,
        toneMapped: false,
      });
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.y = kind === 'starter' ? 0.0365 : 0.034;
      cap.userData.pawnRef = pawnGroup.userData.pawnRef;
      pawnGroup.add(cap);

      const shadow = createContactShadow(0.056 * scale, 0.056 * scale, 0.45, 0.002);
      pawnGroup.add(shadow);

      this.group.add(pawnGroup);
      this.hitTargets.push(body, cap);

      this.pawns.push({
        kind,
        index: slotIndex,
        group: pawnGroup,
        body,
        ring,
        cap,
        shadow,
        targetLocal: new THREE.Vector3(),
        currentLocal: new THREE.Vector3(),
        startLocal: new THREE.Vector3(),
        moveT: 1,
        liftY: 0,
        player: null,
        posLabel: '',
        ovr: 0,
        offPosition: false,
      });
    }
  }

  public setCallbacks(
    onSwap: (from: PawnRef, to: PawnRef) => void,
    onSelect: (ref: PawnRef | null) => void,
  ) {
    this.onSwap = onSwap;
    this.onSelect = onSelect;
  }

  public setSelected(ref: PawnRef | null) {
    this.selected = ref;
  }

  public isDragging(): boolean {
    return !!this.dragging;
  }

  /** Aligns this 3D tabletop group onto the exact world transform of `screen_table`. */
  public attachToTable(screenMesh: THREE.Object3D, viewerFromDesk: THREE.Vector3) {
    const f = surfaceFrame(screenMesh, viewerFromDesk);
    if (!f) return;
    this.frame = f;
    this.normal.copy(f.normal);
    this.up.copy(f.up);
    this.right.crossVectors(this.up, this.normal).normalize();

    // Local space: +X = board right (own goal -> attacking goal), +Y = surface normal (up), +Z = board down (top -> bench).
    const basis = new THREE.Matrix4().makeBasis(
      this.right.clone(),
      this.normal.clone(),
      this.up.clone().negate(),
    );
    this.group.position.copy(f.centre);
    this.group.quaternion.setFromRotationMatrix(basis);
    this.group.updateMatrixWorld(true);

    // Table plane in world space for pointer dragging
    this.tablePlane.setFromNormalAndCoplanarPoint(this.normal, f.centre);

    // Scale defensive line & pressing zone to pitch height
    const pitchH = (P.h / BH) * f.height;
    this.defLineMesh.scale.z = pitchH * 0.94;
    this.pressZoneMesh.scale.z = pitchH * 0.94;

    if (this.club) this.syncPositions(true);
  }

  /** Converts 1050x790 board coords into local tabletop metres (+X right, +Z down). */
  private boardToLocal(bx: number, by: number, out: THREE.Vector3): THREE.Vector3 {
    const w = this.frame?.width ?? 2.1;
    const h = this.frame?.height ?? 1.58;
    const x = (bx / BW - 0.5) * w;
    const z = (by / BH - 0.5) * h;
    return out.set(x, 0, z);
  }

  private phase: TacticsPhase = getTacticsPhase();
  private phaseOff = onTacticsPhase((p) => {
    this.phase = p;
    this.syncPositions(false);
  });

  public updateTactics(club: Club, players: Record<PlayerId, Player>) {
    const first = !this.club;
    this.club = club;
    this.players = players;

    // Tint pawns to club primary/secondary
    this.starterMat.color.set(club.colors.primary || '#1f4fbf');
    this.rimMat.color.set(club.colors.secondary || '#f2b705');
    this.syncPositions(first);
    this.redrawAtlas();
  }

  private syncPositions(instant: boolean) {
    if (!this.club) return;
    const t = this.club.tactics;
    const form = FORMATIONS[t.formation] ?? FORMATIONS['4-4-2'];

    // Update 3D tactical pitch overlays (defensive line + pressing zone + attacking chevrons)
    const defFrac =
      t.instructions.line === 'High' ? 0.33 : t.instructions.line === 'Deep' ? 0.16 : 0.24;
    const pressFrac =
      t.instructions.pressing === 'High' ? 0.8 : t.instructions.pressing === 'Low' ? 0.52 : 0.65;

    const pitchCenterY = P.y + P.h * 0.5;
    this.boardToLocal(P.x + defFrac * P.w, pitchCenterY, this.tmpV);
    this.defLineMesh.position.set(this.tmpV.x, 0.004, this.tmpV.z);

    this.boardToLocal(P.x + pressFrac * P.w, pitchCenterY, this.tmpV);
    this.pressZoneMesh.position.set(this.tmpV.x, 0.003, this.tmpV.z);

    this.boardToLocal(P.x + P.w * 0.52, pitchCenterY, this.tmpV);
    this.chevronsGroup.position.set(this.tmpV.x, 0.004, this.tmpV.z);
    // With the ball: the attacking arrows; without it: the defensive line and the pressing zone.
    const withBall = this.phase === 'withBall';
    this.chevronsGroup.visible = withBall;
    this.defLineMesh.visible = !withBall;
    this.pressZoneMesh.visible = !withBall;

    // Update all 18 pawns
    for (let i = 0; i < 11; i++) {
      const p = this.pawns[i]!;
      const slot = form.slots[i];
      const pid = t.lineup[i];
      const player = pid ? (this.players[pid] ?? null) : null;
      p.player = player;
      p.posLabel = slot?.position ?? '';
      p.ovr = player && slot ? ovrAt(player, slot.position) : player ? getPrimaryOvr(player) : 0;
      p.offPosition = !!player && !!slot && !player.positions.some((r) => r.pos === slot.position);
      p.group.visible = !!player;

      if (slot) {
        const nx = slot.anchor.x / 105;
        // Out of possession the block drops, as the board's magnets do (TacticsScreen defNormX).
        const lineShift = t.instructions.line === 'High' ? 0.04 : t.instructions.line === 'Deep' ? -0.03 : 0;
        const defNx = Math.max(0.05, Math.min(0.94, 0.07 + (nx - 0.05) * 0.62 + lineShift));
        const bx = P.x + (withBall ? nx : defNx) * P.w;
        const by = P.y + (slot.anchor.y / 68) * P.h;
        this.boardToLocal(bx, by, this.tmpV);
        if (instant) {
          p.currentLocal.copy(this.tmpV);
          p.targetLocal.copy(this.tmpV);
          p.startLocal.copy(this.tmpV);
          p.moveT = 1;
          p.group.position.copy(this.tmpV);
        } else if (p.targetLocal.distanceTo(this.tmpV) > 0.003) {
          p.startLocal.copy(p.currentLocal);
          p.targetLocal.copy(this.tmpV);
          p.moveT = 0;
        }
      }
    }

    for (let bi = 0; bi < 7; bi++) {
      const p = this.pawns[11 + bi]!;
      const pid = (t.bench ?? [])[bi];
      const player = pid ? (this.players[pid] ?? null) : null;
      p.player = player;
      p.posLabel = player?.positions[0]?.pos ?? 'SUB';
      p.ovr = player ? getPrimaryOvr(player) : 0;
      p.offPosition = false;
      p.group.visible = !!player;

      const bx = BENCH_X0 + bi * BENCH_DX;
      this.boardToLocal(bx, BENCH_Y, this.tmpV);
      if (instant) {
        p.currentLocal.copy(this.tmpV);
        p.targetLocal.copy(this.tmpV);
        p.startLocal.copy(this.tmpV);
        p.moveT = 1;
        p.group.position.copy(this.tmpV);
      } else if (p.targetLocal.distanceTo(this.tmpV) > 0.003) {
        p.startLocal.copy(p.currentLocal);
        p.targetLocal.copy(this.tmpV);
        p.moveT = 0;
      }
    }
  }

  private redrawAtlas() {
    if (!this.atlasCanvas || !this.atlasTex || !this.club) return;
    const ctx = this.atlasCanvas.getContext('2d');
    if (!ctx) return;
    const primary = this.club.colors.primary || '#1f4fbf';
    const secondary = this.club.colors.secondary || '#f2b705';
    const textCol = this.club.colors.text || '#ffffff';

    ctx.clearRect(0, 0, this.atlasCanvas.width, this.atlasCanvas.height);

    for (let idx = 0; idx < 18; idx++) {
      const p = this.pawns[idx]!;
      const col = idx % ATLAS_COLS;
      const row = Math.floor(idx / ATLAS_COLS);
      const cx = col * CELL + CELL / 2;
      const cy = row * CELL + CELL / 2;
      const r = CELL * 0.46;

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = p.kind === 'bench' ? '#242b36' : p.index === 0 ? '#1e7b4b' : primary;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = p.kind === 'bench' ? secondary : secondary;
      ctx.stroke();

      if (p.player) {
        const num = String(p.player.squadNumber ?? p.index + 1);
        ctx.fillStyle = p.kind === 'bench' ? '#eef2f6' : textCol;
        ctx.font = "800 34px 'Barlow Condensed', system-ui, sans-serif";
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(num, cx, cy + 2);
      }
      ctx.restore();
    }
    this.atlasTex.needsUpdate = true;
  }

  /** Computes a cinematic angled 3/4 camera looking across the 3D table, framed inside the left ~66% of the viewport. */
  public getAngledCameraPose(
    mouseNormX = 0,
    mouseNormY = 0,
    aspect = 16 / 9,
  ): { position: THREE.Vector3; quaternion: THREE.Quaternion; fov: number } | null {
    if (!this.frame) return null;
    // Slight shift along +right moves the table visually to the left ~65% so the right-hand Tactics controls stay clear.
    const shiftRight = aspect > 1.45 ? 0.36 : 0.32;
    const target = this.frame.centre
      .clone()
      .addScaledVector(this.right, shiftRight)
      .addScaledVector(this.up, -0.04);

    // Angled ~52° from horizontal on the desk side (-up) with subtle mouse parallax (±0.07 m)
    const backDist = aspect > 1.45 ? 1.56 : 1.72;
    const height = aspect > 1.45 ? 1.54 : 1.66;
    const pos = target
      .clone()
      .addScaledVector(this.up, -backDist)
      .addScaledVector(this.normal, height)
      .addScaledVector(this.right, mouseNormX * 0.065)
      .addScaledVector(this.up, mouseNormY * 0.045);

    const lookAt = target
      .clone()
      .addScaledVector(this.right, mouseNormX * 0.02)
      .addScaledVector(this.up, mouseNormY * 0.015);

    const m = new THREE.Matrix4().lookAt(pos, lookAt, this.normal);
    const quaternion = new THREE.Quaternion().setFromRotationMatrix(m);
    return { position: pos, quaternion, fov: 44 };
  }

  private pickPawn(ndc: THREE.Vector2, camera: THREE.Camera): PawnRef | null {
    this.raycaster.setFromCamera(ndc, camera);
    const hits = this.raycaster.intersectObjects(this.hitTargets, false);
    for (const h of hits) {
      if (!h.object.parent?.visible) continue;
      const ref = h.object.userData.pawnRef as PawnRef | undefined;
      if (ref) return ref;
    }
    return null;
  }

  private raycastTableLocal(ndc: THREE.Vector2, camera: THREE.Camera, out: THREE.Vector3): boolean {
    this.raycaster.setFromCamera(ndc, camera);
    const hit = this.raycaster.ray.intersectPlane(this.tablePlane, this.tmpV);
    if (!hit) return false;
    out.copy(hit);
    this.group.worldToLocal(out);
    return true;
  }

  private findNearestPawn(localPos: THREE.Vector3, exclude: PawnRef): PawnRef | null {
    let best: PawnRef | null = null;
    let bestD = 0.22; // generous 22 cm magnetic snap radius on the 2.1 m table
    for (const p of this.pawns) {
      if (!p.group.visible) continue;
      if (p.kind === exclude.kind && p.index === exclude.index) continue;
      const d = Math.hypot(localPos.x - p.targetLocal.x, localPos.z - p.targetLocal.z);
      if (d < bestD) {
        bestD = d;
        best = { kind: p.kind, index: p.index };
      }
    }
    return best;
  }

  public onPointerMove(ndc: THREE.Vector2, camera: THREE.Camera): boolean {
    if (!this.group.visible) return false;
    if (this.dragging) {
      if (ndc.distanceTo(this.pointerDownPos) > 0.014) this.didDrag = true;
      if (this.didDrag && this.raycastTableLocal(ndc, camera, this.tmpV2)) {
        const idx =
          this.dragging.kind === 'starter' ? this.dragging.index : 11 + this.dragging.index;
        const p = this.pawns[idx]!;
        const w = (this.frame?.width ?? 2.1) * 0.5;
        const h = (this.frame?.height ?? 1.58) * 0.5;
        p.currentLocal.x = THREE.MathUtils.clamp(this.tmpV2.x, -w, w);
        p.currentLocal.z = THREE.MathUtils.clamp(this.tmpV2.z, -h, h);
        this.dropTarget = this.findNearestPawn(p.currentLocal, this.dragging);
      }
      return true;
    }
    this.hovered = this.pickPawn(ndc, camera);
    return !!this.hovered;
  }

  public onPointerDown(ndc: THREE.Vector2, camera: THREE.Camera): boolean {
    if (!this.group.visible) return false;
    const hit = this.pickPawn(ndc, camera);
    if (!hit) return false;
    this.dragging = hit;
    this.hovered = hit;
    this.dropTarget = null;
    this.didDrag = false;
    this.pointerDownPos.copy(ndc);
    this.raycastTableLocal(ndc, camera, this.dragStartWorld);
    return true;
  }

  public onPointerUp(): boolean {
    if (!this.dragging) return false;
    const from = this.dragging;
    const target = this.dropTarget;
    const wasDrag = this.didDrag;
    this.dragging = null;
    this.dropTarget = null;
    this.didDrag = false;

    const idx = from.kind === 'starter' ? from.index : 11 + from.index;
    const p = this.pawns[idx]!;
    p.startLocal.copy(p.currentLocal);
    p.moveT = 0;

    if (wasDrag) {
      if (target && this.onSwap) {
        this.onSwap(from, target);
      }
      return true;
    }

    // Pure click: select or swap with previously selected pawn
    if (this.selected) {
      if (this.selected.kind === from.kind && this.selected.index === from.index) {
        this.selected = null;
        this.onSelect?.(null);
      } else {
        const prev = this.selected;
        this.selected = null;
        this.onSelect?.(null);
        this.onSwap?.(prev, from);
      }
    } else {
      this.selected = from;
      this.onSelect?.(from);
    }
    return true;
  }

  public update(dt: number) {
    this.pulseT += dt;
    const ease = 1 - Math.exp(-14 * dt);

    // Subtle attacking chevron flow
    this.chevronsGroup.children.forEach((c, i) => {
      const m = (c as THREE.Mesh).material as THREE.MeshBasicMaterial;
      m.opacity = 0.2 + 0.22 * Math.max(0, Math.sin(this.pulseT * 3.2 - i * 0.9));
    });

    // Drop target ring pulse
    if (this.dropTarget) {
      const idx =
        this.dropTarget.kind === 'starter' ? this.dropTarget.index : 11 + this.dropTarget.index;
      const tp = this.pawns[idx]!;
      this.dropRing.visible = true;
      this.dropRing.position.set(tp.targetLocal.x, 0.006, tp.targetLocal.z);
      const s = 1.0 + Math.sin(this.pulseT * 10) * 0.1;
      this.dropRing.scale.setScalar(s);
    } else {
      this.dropRing.visible = false;
    }

    for (const p of this.pawns) {
      if (!p.group.visible) continue;
      const isDrag =
        !!this.dragging &&
        this.didDrag &&
        this.dragging.kind === p.kind &&
        this.dragging.index === p.index;
      const isHover =
        !!this.hovered && this.hovered.kind === p.kind && this.hovered.index === p.index;
      const isSel =
        !!this.selected && this.selected.kind === p.kind && this.selected.index === p.index;

      let hop = 0;
      if (!isDrag && p.moveT < 1) {
        p.moveT = Math.min(1, p.moveT + dt / 0.36);
        const k = 1 - Math.pow(1 - p.moveT, 3);
        p.currentLocal.lerpVectors(p.startLocal, p.targetLocal, k);
        hop = Math.sin(p.moveT * Math.PI) * 0.032;
      }

      const wantLift = isDrag ? 0.068 : isSel ? 0.022 : isHover ? 0.016 : 0;
      p.liftY += (wantLift - p.liftY) * ease;

      p.group.position.set(p.currentLocal.x, p.liftY + hop, p.currentLocal.z);
      // Keep contact shadow anchored on the tabletop even when pawn lifts!
      p.shadow.position.y = -(p.liftY + hop) + 0.002;
      const baseScale = p.kind === 'starter' ? 1.0 : 0.82;
      const shExpand = 1 + (p.liftY + hop) * 6;
      p.shadow.scale.set(0.112 * baseScale * shExpand, 1, 0.112 * baseScale * shExpand);

      // Subtle tilt while dragging
      p.group.rotation.z = isDrag ? Math.sin(this.pulseT * 5) * 0.06 : 0;
      p.ring.material = isSel || isHover || isDrag ? this.highlightMat : this.rimMat;
    }
  }

  /** Projects all visible 3D pawns into crisp CSS screen coordinates for lightweight HTML name chips. */
  public getProjectedLabels(
    camera: THREE.Camera,
    viewportW: number,
    viewportH: number,
  ): ProjectedPawnLabel[] {
    if (!this.group.visible) return [];
    const out: ProjectedPawnLabel[] = [];
    const world = new THREE.Vector3();
    this.group.updateMatrixWorld(true);

    for (const p of this.pawns) {
      if (!p.group.visible || !p.player) continue;
      world.set(p.group.position.x, p.group.position.y + 0.048, p.group.position.z);
      this.group.localToWorld(world);
      world.project(camera);
      if (world.z > 1) continue;
      const x = (world.x * 0.5 + 0.5) * viewportW;
      const y = (-world.y * 0.5 + 0.5) * viewportH;

      const selected =
        !!this.selected && this.selected.kind === p.kind && this.selected.index === p.index;
      const hovered =
        !!this.hovered && this.hovered.kind === p.kind && this.hovered.index === p.index;
      const dragging =
        !!this.dragging &&
        this.didDrag &&
        this.dragging.kind === p.kind &&
        this.dragging.index === p.index;
      const isDropTarget =
        !!this.dropTarget && this.dropTarget.kind === p.kind && this.dropTarget.index === p.index;

      out.push({
        key: `${p.kind}-${p.index}`,
        kind: p.kind,
        index: p.index,
        x,
        y,
        name: p.player.lastName,
        pos: p.posLabel,
        ovr: p.ovr,
        number: p.player.squadNumber ?? p.index + 1,
        selected,
        hovered,
        dragging,
        isDropTarget,
        offPosition: p.offPosition,
        condition: p.player.condition,
        yellows: p.player.yellowAccumulation,
        suspended: p.player.suspendedMatches,
        injuredOut: p.player.injury ? p.player.injury.matchdaysOut : 0,
      });
    }

    // Treatment corner: up to four cards for injured or suspended squad players, so the 3D table says what the
    // 2D board says. Two columns by two rows under the INJURED label.
    const unavailable = (this.club?.squad ?? [])
      .map((id) => this.players[id])
      .filter((pl): pl is Player => !!pl && (!!pl.injury || pl.suspendedMatches > 0))
      .slice(0, 4);
    unavailable.forEach((pl, i) => {
      const bx = TREAT_X - 18 + (i % 2) * 52;
      const by = BENCH_Y - 26 + Math.floor(i / 2) * 40;
      this.boardToLocal(bx, by, world);
      world.y = 0.01;
      this.group.localToWorld(world);
      world.project(camera);
      if (world.z > 1) return;
      out.push({
        key: `treat-${pl.id}`,
        kind: 'treat',
        index: i,
        x: (world.x * 0.5 + 0.5) * viewportW,
        y: (-world.y * 0.5 + 0.5) * viewportH,
        name: pl.lastName,
        pos: pl.positions[0]?.pos ?? '',
        ovr: getPrimaryOvr(pl),
        number: pl.squadNumber ?? 0,
        selected: false,
        hovered: false,
        dragging: false,
        isDropTarget: false,
        offPosition: false,
        condition: pl.condition,
        yellows: pl.yellowAccumulation,
        suspended: pl.suspendedMatches,
        injuredOut: pl.injury ? pl.injury.matchdaysOut : 0,
      });
    });
    return out;
  }

  public dispose() {
    this.phaseOff();
    this.baseGeo.dispose();
    this.domeGeo.dispose();
    this.ringGeo.dispose();
    this.brassMat.dispose();
    this.starterMat.dispose();
    this.gkMat.dispose();
    this.benchMat.dispose();
    this.rimMat.dispose();
    this.highlightMat.dispose();
    this.atlasTex?.dispose();
  }
}
