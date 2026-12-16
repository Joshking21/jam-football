import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoomCollision } from '../../src/club3d/roomCollision';
import { ROOM_DEFINITIONS } from '../../src/club3d/rooms';
import { SIT_REACH } from '../../src/club3d/sit';
import { PITCH_CENTRE } from '../../src/club3d/tunnelModel';
import { createPitch } from '../../src/render3d/pitch';

async function loadRoom(name: string) {
  const fsModule = 'node:fs';
  const { readFileSync } = await import(fsModule);
  const bytes = readFileSync('public/assets/models/' + name + '/' + name + '.glb');
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  loader.register(() => ({ name: 'KHR_texture_basisu', loadTexture: async () => new THREE.Texture() }));
  vi.stubGlobal('self', globalThis);
  try {
    const { scene } = await loader.parseAsync(Uint8Array.from(bytes).buffer, '');
    scene.traverse((o) => {
      if (/^door_/.test(o.name)) o.visible = false;
    });
    return scene;
  } finally {
    vi.unstubAllGlobals();
  }
}

it('walks through the press entrance, between the seats and onto the stage', async () => {
  const room = await loadRoom('press');
  const collision = (await RoomCollision.create(room))!;
  try {
    let p = new THREE.Vector3(-5, 0.02, -3.01);
    for (let i = 0; i < 210; i++) {
      collision.step(1 / 60);
      p = collision.move(p, new THREE.Vector3(0, 0, -0.033));
    }
    expect(p.z).toBeLessThan(-8.65);
    expect(p.y).toBeGreaterThan(0.25);
    const chair = room.getObjectByName('meshy_chair_coach')!;
    const before = chair.position.z;
    collision.parkCoach();
    collision.tuckChair(new THREE.Vector3(-5.55, 0.26, -10.24), 1, new THREE.Vector3(0, 0, -0.33));
    collision.step(1 / 60);
    expect(chair.position.z - before).toBeCloseTo(-0.33, 1);
  } finally {
    collision.dispose();
  }
}, 20000);

it('stands clear of the dugout bench and walks away toward the pitch', async () => {
  const seat = ROOM_DEFINITIONS.tunnel.hotspots.find((spot) => spot.id === 'seat_dugout')!;
  const room = await loadRoom('tunnel');
  // TunnelModel adds the pitch at runtime. The GLB contains the ramp and the dugouts.
  const pitch = createPitch('dry', 'Low');
  pitch.mesh.position.copy(PITCH_CENTRE);
  room.add(pitch.mesh);
  const collision = (await RoomCollision.create(room))!;
  try {
    const forward = new THREE.Vector3(Math.sin(seat.sit!.yaw), 0, Math.cos(seat.sit!.yaw));
    const mark = new THREE.Vector3(...seat.position).addScaledVector(forward, SIT_REACH);
    expect(collision.isClear(mark)).toBe(true);
    let feet = mark.clone();
    for (let i = 0; i < 40; i++) feet = collision.move(feet, forward.clone().multiplyScalar(0.03));
    expect(feet.z - mark.z).toBeGreaterThan(1);
    expect(feet.y).toBeCloseTo(mark.y, 1);
  } finally {
    pitch.dispose();
    collision.dispose();
  }
}, 20000);

it.each([
  ['press', -5, -3, -1],
  ['dressing', 1.5, 1.5, 1],
] as const)(
  'crosses the open doorway from the corridor into %s',
  async (name, x, z, dir) => {
    const hall = await loadRoom('corridor');
    const room = await loadRoom(name);
    const corridor = (await RoomCollision.create(hall))!;
    const inside = (await RoomCollision.create(room))!;
    try {
      for (const i of [0, 1]) {
        const leaf = hall.getObjectByName('door_' + name + '_' + i + '_leaf') as THREE.Mesh;
        if (!leaf) continue;
        const box = new THREE.Box3().setFromObject(leaf);
        const pivot = new THREE.Group();
        pivot.position.set(i ? box.max.x : box.min.x, 0, (box.min.z + box.max.z) / 2);
        pivot.attach(leaf);
        pivot.rotation.y = (i ? dir : -dir) * THREE.MathUtils.degToRad(82);
        corridor.addDoorLeaf(leaf);
        inside.addDoorLeaf(leaf);
      }
      let feet = new THREE.Vector3(x, 0.02, -0.75);
      for (let i = 0; i < 155; i++) {
        const col = (feet.z - z) * dir > 0 ? inside : corridor;
        col.step(1 / 60);
        feet = col.move(feet, new THREE.Vector3(0, 0, dir * 0.03));
      }
      expect((feet.z - z) * dir).toBeGreaterThan(2);
      expect(feet.y).toBeGreaterThan(-0.05);
    } finally {
      corridor.dispose();
      inside.dispose();
    }
  },
  20000,
);
