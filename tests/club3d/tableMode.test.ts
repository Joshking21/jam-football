import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { easeInOut, surfaceCameraPose, surfaceFrame, tableCameraPose } from '../../src/club3d/tableMode';

// The table's screen: 2.1 m × 1.58 m (the board's 1050:790), lying level at desk height.
function makeScreen(longAlongX: boolean): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(longAlongX ? 2.1 : 1.58, longAlongX ? 1.58 : 2.1);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo);
  mesh.position.set(1.2, 0.82, -0.6);
  mesh.updateMatrixWorld(true);
  return mesh;
}

// Project a world point to CSS pixels through the solved camera.
function toPixels(p: THREE.Vector3, cam: THREE.PerspectiveCamera, vw: number, vh: number) {
  const v = p.clone().project(cam);
  return { x: ((v.x + 1) / 2) * vw, y: ((1 - v.y) / 2) * vh };
}

function solve(longAlongX: boolean, viewer: THREE.Vector3, rect: { x: number; y: number; w: number; h: number }, vw: number, vh: number) {
  const screen = makeScreen(longAlongX);
  const pose = tableCameraPose(screen, viewer, rect, { w: vw, h: vh });
  expect(pose).not.toBeNull();
  const cam = new THREE.PerspectiveCamera(pose!.fov, vw / vh, 0.05, 50);
  cam.position.copy(pose!.position);
  cam.quaternion.copy(pose!.quaternion);
  cam.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(screen);
  const y = box.max.y;
  const corners = [
    new THREE.Vector3(box.min.x, y, box.min.z),
    new THREE.Vector3(box.max.x, y, box.min.z),
    new THREE.Vector3(box.min.x, y, box.max.z),
    new THREE.Vector3(box.max.x, y, box.max.z),
  ].map((c) => toPixels(c, cam, vw, vh));
  const xs = corners.map((c) => c.x);
  const ys = corners.map((c) => c.y);
  return { pose: pose!, cam, screen, box, bounds: { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) } };
}

describe('tableCameraPose', () => {
  const cases = [
    { name: '1600×900 centred', vw: 1600, vh: 900, rect: { x: 263, y: 117, w: 1066, h: 666 } },
    { name: '1280×720 off-centre (panel on the right)', vw: 1280, vh: 720, rect: { x: 120, y: 90, w: 708, h: 533 } },
    { name: 'narrow 1000×800', vw: 1000, vh: 800, rect: { x: 20, y: 200, w: 760, h: 572 } },
  ];

  for (const c of cases) {
    it(`puts the screen exactly over the board rect (${c.name})`, () => {
      // Keep the rect at the board's aspect so the screen can fill it exactly.
      const rect = { ...c.rect, h: c.rect.w * (790 / 1050) };
      const { bounds } = solve(true, new THREE.Vector3(1.2, 1.7, 1.5), rect, c.vw, c.vh);
      expect(bounds.x0).toBeCloseTo(rect.x, 0);
      expect(bounds.x1).toBeCloseTo(rect.x + rect.w, 0);
      expect(bounds.y0).toBeCloseTo(rect.y, 0);
      expect(bounds.y1).toBeCloseTo(rect.y + rect.h, 0);
    });
  }

  it('puts the coach-side edge at the bottom of the image', () => {
    const rect = { x: 200, y: 100, w: 1050, h: 790 };
    const { cam, box } = solve(true, new THREE.Vector3(1.2, 1.7, 1.5), rect, 1600, 1000);
    const nearCoach = toPixels(new THREE.Vector3(1.2, box.max.y, box.max.z), cam, 1600, 1000);
    const farSide = toPixels(new THREE.Vector3(1.2, box.max.y, box.min.z), cam, 1600, 1000);
    expect(nearCoach.y).toBeGreaterThan(farSide.y);
  });

  it('works when the table is turned 90° (short side along x)', () => {
    const rect = { x: 300, y: 80, w: 1050, h: 790 };
    const { bounds } = solve(false, new THREE.Vector3(-1, 1.7, -0.6), rect, 1600, 1000);
    expect(bounds.x0).toBeCloseTo(rect.x, 0);
    expect(bounds.x1).toBeCloseTo(rect.x + rect.w, 0);
    expect(bounds.y0).toBeCloseTo(rect.y, 0);
    expect(bounds.y1).toBeCloseTo(rect.y + rect.h, 0);
  });

  it('keeps the camera under the 3.0 m office ceiling and looking straight down', () => {
    const { pose } = solve(true, new THREE.Vector3(1.2, 1.7, 1.5), { x: 263, y: 117, w: 1066, h: 802 }, 1600, 900);
    expect(pose.position.y).toBeLessThan(3.0);
    const look = new THREE.Vector3(0, 0, -1).applyQuaternion(pose.quaternion);
    expect(look.y).toBeCloseTo(-1, 6);
    expect(pose.fov).toBeGreaterThan(10);
    expect(pose.fov).toBeLessThan(120);
  });

  it('returns null for a collapsed rect or viewport', () => {
    const screen = makeScreen(true);
    expect(tableCameraPose(screen, new THREE.Vector3(), { x: 0, y: 0, w: 4, h: 4 }, { w: 1600, h: 900 })).toBeNull();
    expect(tableCameraPose(screen, new THREE.Vector3(), { x: 0, y: 0, w: 400, h: 300 }, { w: 1600, h: 4 })).toBeNull();
  });
});

describe('surfaceCameraPose (walls)', () => {
  // A wall TV, 2.1 x 1.18 m, on a wall facing -x (as the office TV), centred at 1.75 m.
  function tv(): THREE.Mesh {
    const geo = new THREE.PlaneGeometry(2.1, 1.18);
    const mesh = new THREE.Mesh(geo);
    mesh.position.set(-15.1, 1.75, 5.5);
    mesh.rotation.y = Math.PI / 2; // the plane's +z normal turns to +x, into the room
    mesh.updateMatrixWorld(true);
    return mesh;
  }

  it('lays a wall screen exactly over the panel, upright and unmirrored', () => {
    const mesh = tv();
    const frame = surfaceFrame(mesh, new THREE.Vector3(-12, 1.6, 5.5))!;
    expect(frame.up.y).toBeCloseTo(1, 6);
    expect(frame.normal.x).toBeCloseTo(1, 6);
    const vw = 1600;
    const vh = 900;
    const rect = { x: 240, y: 110, w: 1180, h: 1180 * (1.18 / 2.1) };
    const pose = surfaceCameraPose(frame, rect, { w: vw, h: vh })!;
    const cam = new THREE.PerspectiveCamera(pose.fov, vw / vh, 0.05, 50);
    cam.position.copy(pose.position);
    cam.quaternion.copy(pose.quaternion);
    cam.updateMatrixWorld(true);
    // The TV's top-left corner as seen from the room (looking -x, +z is on the viewer's left).
    const topLeft = toPixels(new THREE.Vector3(-15.1, 1.75 + 0.59, 5.5 + 1.05), cam, vw, vh);
    const bottomRight = toPixels(new THREE.Vector3(-15.1, 1.75 - 0.59, 5.5 - 1.05), cam, vw, vh);
    expect(topLeft.x).toBeCloseTo(rect.x, 0);
    expect(topLeft.y).toBeCloseTo(rect.y, 0);
    expect(bottomRight.x).toBeCloseTo(rect.x + rect.w, 0);
    expect(bottomRight.y).toBeCloseTo(rect.y + rect.h, 0);
    expect(pose.position.x).toBeGreaterThan(-15.1); // in front of the wall, inside the room
  });
});

describe('easeInOut', () => {
  it('runs 0 → 1, clamps, and is symmetric', () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(-1)).toBe(0);
    expect(easeInOut(2)).toBe(1);
    expect(easeInOut(0.5)).toBeCloseTo(0.5, 9);
    expect(easeInOut(0.25) + easeInOut(0.75)).toBeCloseTo(1, 9);
  });
});
