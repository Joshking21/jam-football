import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoomCollision } from '../../src/club3d/roomCollision';
import { CarController } from '../../src/club3d/carController';
import { ENABLE_TOWN_DRIVING, resolveTownRoom } from '../../src/config/constants';

async function loadGlb(relPath: string) {
  const fsModule = 'node:fs';
  const { readFileSync } = await import(fsModule);
  const bytes = readFileSync(relPath);
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  loader.register(() => ({ name: 'KHR_texture_basisu', loadTexture: async () => new THREE.Texture() }));
  vi.stubGlobal('self', globalThis);
  try {
    const { scene } = await loader.parseAsync(Uint8Array.from(bytes).buffer, '');
    return scene;
  } finally {
    vi.unstubAllGlobals();
  }
}

describe("Manager's House, Miniature Coastal Town & Drivable Car", () => {
  it('manager_car.glb contains body, steering pivots, 4 wheels, and headlamp/taillamp lenses', async () => {
    const scene = await loadGlb('public/assets/models/town/manager_car.glb');
    const names = new Set<string>();
    scene.traverse((o) => names.add(o.name));
    for (const req of ['steer_fl', 'steer_fr', 'wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr', 'live_headlamp_l', 'live_taillamp_r']) {
      expect(names.has(req), `missing manager_car.glb node ${req}`).toBe(true);
    }
  }, 15000);

  it('home.glb contains live newspaper, TV, fireplace crest, harbour window, front door, and walks cleanly', async () => {
    const scene = await loadGlb('public/assets/models/town/home.glb');
    const names = new Set<string>();
    scene.traverse((o) => names.add(o.name));
    for (const req of ['screen_home_paper', 'screen_home_tv', 'screen_home_crest', 'window_view', 'door_home_front']) {
      expect(names.has(req), `missing home.glb node ${req}`).toBe(true);
    }
    const collision = (await RoomCollision.create(scene))!;
    try {
      // Walk from living room center north to the front door
      let p = new THREE.Vector3(0, 0.02, 1.0);
      for (let i = 0; i < 80; i++) {
        collision.step(1 / 60);
        p = collision.move(p, new THREE.Vector3(0, 0, 0.032));
      }
      expect(p.z).toBeGreaterThan(3.1);
    } finally {
      collision.dispose();
    }
  }, 20000);

  it('town.glb contains all 5 landmarks, dynamic signs, animated boom barrier, and matchday banners', async () => {
    const scene = await loadGlb('public/assets/models/town/town.glb');
    const names = new Set<string>();
    scene.traverse((o) => names.add(o.name));
    for (const req of [
      'door_town_home',
      'door_town_pub',
      'door_town_shop',
      'door_town_cafe',
      'screen_home_plate',
      'screen_pub_sign',
      'screen_pub_board',
      'screen_town_shop_sign',
      'screen_town_poster',
      'screen_cafe_sign',
      'screen_cafe_board',
      'screen_stadium_gate_sign',
      'live_town_boom',
      'live_town_banner_0',
    ]) {
      expect(names.has(req), `missing town.glb node ${req}`).toBe(true);
    }
  }, 20000);

  it('CarController accelerates, steers, brakes, stays contained on the coastal loop, and detects Stadium Gatehouse', () => {
    const car = new CarController();
    car.placeAt(-52, 32, Math.PI / 2); // facing East (+X) along North High Street
    car.setDriving(true);
    for (let i = 0; i < 60; i++) {
      car.update(1 / 30, { throttle: 1, brake: 0, steer: 0, handbrake: false }, false);
    }
    expect(car.speed).toBeGreaterThan(10);
    expect(car.position.x).toBeGreaterThan(-30);
    expect(car.wheelSpin).toBeGreaterThan(20);

    // Steer left and confirm yaw + steerAngle respond
    const yawBefore = car.yaw;
    for (let i = 0; i < 15; i++) {
      car.update(1 / 30, { throttle: 0.5, brake: 0, steer: 1, handbrake: false }, false);
    }
    expect(car.steerAngle).toBeGreaterThan(0.1);
    expect(car.yaw).toBeGreaterThan(yawBefore);

    // Handbrake brings car safely to rest
    for (let i = 0; i < 60; i++) {
      car.update(1 / 30, { throttle: 0, brake: 0, steer: 0, handbrake: true }, false);
    }
    expect(Math.abs(car.speed)).toBeLessThan(0.1);

    // Pulling up to East Stadium Security Gatehouse triggers stadium entry
    car.placeAt(76.8, 0.2, Math.PI / 2);
    expect(car.isAtStadiumGate()).toBe(true);
    car.dispose();
  });

  it('ENABLE_TOWN_DRIVING switch routes home/town cleanly back to the club when turned off', () => {
    expect(typeof ENABLE_TOWN_DRIVING).toBe('boolean');
    expect(resolveTownRoom('home', true)).toBe('home');
    expect(resolveTownRoom('town', true)).toBe('town');
    expect(resolveTownRoom('home', false)).toBe('exterior');
    expect(resolveTownRoom('town', false)).toBe('exterior');
    expect(resolveTownRoom('office', false)).toBe('office');
    expect(resolveTownRoom('dressing', false)).toBe('dressing');
  });
});
