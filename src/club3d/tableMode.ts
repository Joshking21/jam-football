// Live surfaces (SPEC §11.25.3, docs/WIP-club-build.md): a screen is a DOM panel laid exactly over a flat mesh in the
// room (the office's tactics table, its TV, the desk blotter, the dressing room boards...). The camera looks
// straight at the surface, so it is a flat rectangle in the image; this solves for the camera that puts that
// rectangle exactly over the panel's DOM rect. The DOM stays on top (crisp text, full interaction) and the room
// frames it.
import * as THREE from 'three';

export interface ScreenRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CameraPose {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  fov: number;
}

/** A flat surface in world space: centre, facing (toward the camera), image up, size in metres. */
export interface SurfaceFrame {
  centre: THREE.Vector3;
  normal: THREE.Vector3;
  up: THREE.Vector3;
  width: number;
  height: number;
}

/** Height of the camera above the table. Kept low enough to stay under the office ceiling (3.0 m). */
const EYE_HEIGHT = 1.7;
/** Wall surfaces: the field of view the camera aims for (it moves in or out to get it). */
const WALL_FOV = 40;

/**
 * The frame of a flat mesh: its thinnest local axis is the normal (turned toward `viewer`). Image up is world up
 * for a wall; for a level surface (a table, a desk) it points away from the viewer along the nearest edge axis, so
 * the edge nearest the coach is the bottom of the image.
 */
export function surfaceFrame(mesh: THREE.Object3D, viewer: THREE.Vector3): SurfaceFrame | null {
  const m = mesh as THREE.Mesh;
  mesh.updateWorldMatrix(true, false);
  let box: THREE.Box3;
  if (m.isMesh && m.geometry) {
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    box = m.geometry.boundingBox!.clone();
  } else {
    box = new THREE.Box3().setFromObject(mesh);
    box.applyMatrix4(mesh.matrixWorld.clone().invert());
  }
  const size = box.getSize(new THREE.Vector3());
  const mw = mesh.matrixWorld;
  const centre = box.getCenter(new THREE.Vector3()).applyMatrix4(mw);
  // World vectors spanning the box along each local axis.
  const e = new THREE.Matrix3().setFromMatrix4(mw);
  const axes = [
    new THREE.Vector3(size.x, 0, 0).applyMatrix3(e),
    new THREE.Vector3(0, size.y, 0).applyMatrix3(e),
    new THREE.Vector3(0, 0, size.z).applyMatrix3(e),
  ];
  const order = [0, 1, 2].sort((a, b) => axes[a]!.length() - axes[b]!.length());
  const thin = order[0]!;
  const a1 = axes[order[1]!]!;
  const a2 = axes[order[2]!]!;
  if (a1.length() < 1e-4 || a2.length() < 1e-4) return null;
  // The normal: the cross of the two big axes (robust for a zero-thickness plane), toward the viewer.
  const normal = new THREE.Vector3().crossVectors(a1, a2).normalize();
  if (axes[thin]!.length() > 1e-6) normal.copy(axes[thin]!).normalize();
  // For a box with thickness, the face toward the viewer is the surface.
  const toViewer = viewer.clone().sub(centre);
  if (normal.dot(toViewer) < 0) normal.negate();
  centre.addScaledVector(normal, axes[thin]!.length() / 2);

  let upAxis: THREE.Vector3;
  let sideAxis: THREE.Vector3;
  if (Math.abs(normal.y) > 0.7) {
    // Level: image up points away from the viewer along whichever big axis is closer to that direction.
    const away = centre.clone().sub(viewer).setY(0);
    const pick = Math.abs(away.dot(a1)) / a1.length() >= Math.abs(away.dot(a2)) / a2.length();
    upAxis = (pick ? a1 : a2).clone();
    sideAxis = (pick ? a2 : a1).clone();
    if (upAxis.dot(away) < 0) upAxis.negate();
  } else {
    const pick = Math.abs(a1.y) / a1.length() >= Math.abs(a2.y) / a2.length();
    upAxis = (pick ? a1 : a2).clone();
    sideAxis = (pick ? a2 : a1).clone();
    if (upAxis.y < 0) upAxis.negate();
  }
  return {
    centre,
    normal,
    up: upAxis.clone().normalize(),
    width: sideAxis.length(),
    height: upAxis.length(),
  };
}

/**
 * The camera pose that puts the surface exactly over `rect` (CSS px) in a `viewport`. The surface fills the rect's
 * height (the panel is drawn at the surface's aspect). `distance` fixes how far the camera stands off the surface;
 * without it the camera stands where the field of view is WALL_FOV.
 */
export function surfaceCameraPose(
  frame: SurfaceFrame,
  rect: ScreenRect,
  viewport: { w: number; h: number },
  distance?: number,
): CameraPose | null {
  if (rect.w < 8 || rect.h < 8 || viewport.h < 8) return null;
  const back = frame.normal.clone(); // the camera looks along -back, straight at the surface
  const up = frame.up.clone();
  const right = new THREE.Vector3().crossVectors(up, back).normalize();
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, back));

  // World metres per CSS pixel on the surface, then the distance / field of view that gives it.
  const s = frame.height / rect.h;
  const halfView = (s * viewport.h) / 2;
  const d = distance ?? halfView / Math.tan(THREE.MathUtils.degToRad(WALL_FOV / 2));
  const fov = THREE.MathUtils.radToDeg(2 * Math.atan(halfView / d));

  // Slide the camera so the surface's centre lands on the rect's centre.
  const dx = rect.x + rect.w / 2 - viewport.w / 2;
  const dy = rect.y + rect.h / 2 - viewport.h / 2;
  const position = frame.centre
    .clone()
    .addScaledVector(back, d)
    .addScaledVector(right, -dx * s)
    .addScaledVector(up, dy * s);
  return { position, quaternion, fov };
}

/**
 * The tactics table (kept for its tests and callers): a level screen seen from EYE_HEIGHT, the coach's edge at the
 * bottom of the image.
 * @param towardViewer  a world point on the side the coach stands
 */
export function tableCameraPose(
  screen: THREE.Object3D,
  towardViewer: THREE.Vector3,
  rect: ScreenRect,
  viewport: { w: number; h: number },
): CameraPose | null {
  if (rect.w < 8 || rect.h < 8 || viewport.h < 8) return null;
  const frame = surfaceFrame(screen, towardViewer.clone().setY(towardViewer.y + 5));
  if (!frame) return null;
  // The viewer for "away" must be at the table's height for the level case; recompute up from the real viewer.
  const away = frame.centre.clone().sub(towardViewer).setY(0);
  if (frame.up.dot(away) < 0) frame.up.negate();
  return surfaceCameraPose(frame, rect, viewport, EYE_HEIGHT);
}

/** Smoothstep-like ease used for the camera's settle onto a surface (and back). */
export function easeInOut(t: number): number {
  const c = THREE.MathUtils.clamp(t, 0, 1);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}
