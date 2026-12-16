import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoomCollision } from '../../src/club3d/roomCollision';

async function loadGlb(relPath: string) {
  const fsModule = 'node:fs';
  const { readFileSync } = await import(fsModule);
  const bytes = readFileSync('public/assets/models/' + relPath);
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

describe('Two-zone Exterior & Matchday Team Bus (CONCEPT-FRONT-BACK.md)', () => {
  it('grounds.glb contains all required front, back, signage, gate, and live nodes', async () => {
    const scene = await loadGlb('grounds/grounds.glb');
    const required = [
      'door_front_l',
      'door_front_r',
      'door_staff_gate',
      'door_back_staff',
      'live_boom_arm',
      'live_turnstile_shutters',
      'live_kiosk_hatch',
      'live_statue_scarf',
      'live_statue_wreaths',
      'live_manager_car',
      'live_autograph_pen',
      'screen_stadium_fascia',
      'screen_turnstile_sign',
      'screen_ticket_sign',
      'screen_shop_sign',
      'screen_exterior_poster',
      'screen_statue_plaque',
      'screen_staff_only_sign',
      'screen_back_door_sign',
      'screen_manager_bay_sign',
      'screen_training_sign',
      'screen_week_board',
    ];
    for (const name of required) {
      expect(scene.getObjectByName(name), `missing ${name} in grounds.glb`).toBeTruthy();
    }
  }, 20000);

  it('team_bus.glb contains all 6 rotating wheels, kerbside door, livery, and LED destination meshes', async () => {
    const scene = await loadGlb('grounds/team_bus.glb');
    const required = [
      'live_wheel_fl',
      'live_wheel_fr',
      'live_wheel_rl1',
      'live_wheel_rr1',
      'live_wheel_rl2',
      'live_wheel_rr2',
      'door_bus_front',
      'screen_bus_livery_l',
      'screen_bus_livery_r',
      'screen_bus_dest',
      'live_bus_exhaust',
    ];
    for (const name of required) {
      expect(scene.getObjectByName(name), `missing ${name} in team_bus.glb`).toBeTruthy();
    }
  }, 15000);

  it('walks smoothly from Back Compound through Staff Pass-Gate onto Front Plaza and down to Training Gate', async () => {
    const scene = await loadGlb('grounds/grounds.glb');
    const col = (await RoomCollision.create(scene))!;
    try {
      // 1. Walk from MANAGER bay (20.6, -9.8) north to Back Players' Entrance (19.5, -0.75)
      let p = new THREE.Vector3(20.6, 0.08, -9.8);
      for (let i = 0; i < 160; i++) {
        col.step(1 / 60);
        p = col.move(p, new THREE.Vector3(-0.008, 0, 0.056));
      }
      expect(p.z).toBeGreaterThan(-2.0);
      expect(p.y).toBeGreaterThan(-0.15);

      // 2. Walk from Back Compound (18.5, -19.0) west through Staff Pass-Gate (x = 15, z = -19) onto Front Plaza
      p = new THREE.Vector3(18.5, 0.08, -19.0);
      for (let i = 0; i < 200; i++) {
        col.step(1 / 60);
        p = col.move(p, new THREE.Vector3(-0.045, 0, 0));
      }
      expect(p.x).toBeLessThan(11.0); // cleanly crossed x = 15 pass-gate onto Front Plaza!

      // 3. Walk south along Training Path (x = 30, z = -14 -> -45) through Training Ground Gate (z = -42)
      p = new THREE.Vector3(30.0, 0.08, -14.0);
      for (let i = 0; i < 650; i++) {
        col.step(1 / 60);
        p = col.move(p, new THREE.Vector3(0, 0, -0.05));
      }
      expect(p.z).toBeLessThan(-43.0);
    } finally {
      col.dispose();
    }
  }, 30000);
});
