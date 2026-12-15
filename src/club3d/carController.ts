// Accessible arcade-sim Manager's Car controller (docs/design/town/CONCEPT-HOUSE-TOWN-DRIVING.md):
// Drives public/assets/models/town/manager_car.glb (Daniel Zhabotinsky kiri_10, CC-BY) around Port Calloway's
// coastal loop with real front-wheel steering, 4-wheel spin, LightPool-adopted headlights/brake lights,
// smooth kerb/building containment, chase & hood camera modes, and procedural Web Audio engine hum + horn.
import * as THREE from 'three';
import { loadModelAsset, cloneModelScene } from '../render3d/modelLoader';
import { LightPool } from './lightPool';

const MAX_FWD = 18.0; // m/s (~65 km/h — brisk & controllable around the 440 m coastal loop)
const MAX_REV = 6.0;
const ACCEL = 11.5;
const BRAKE = 21.0;
const COAST_DRAG = 4.2;
const WHEEL_RADIUS = 0.34;
const MAX_STEER = 0.48; // radians (~27.5 deg)

export interface DriveInput {
  throttle: number; // 0..1 (W)
  brake: number; // 0..1 (S)
  steer: number; // -1..1 (A = +1 left, D = -1 right)
  handbrake: boolean; // Space
}

export class CarController {
  public readonly group = new THREE.Group();
  public carRoot: THREE.Object3D | null = null;
  private steerFL: THREE.Object3D | null = null;
  private steerFR: THREE.Object3D | null = null;
  private wheels: THREE.Object3D[] = [];
  private headlights: THREE.SpotLight[] = [];
  private brakeMats: THREE.MeshStandardMaterial[] = [];

  // Kinematics (parked neatly kerbside on flat North High Street asphalt outside Manager's Cottage)
  public readonly position = new THREE.Vector3(-52.0, 0, 34.9);
  public yaw = Math.PI / 2; // facing East (+X) along North High Street toward the Pub, Club Shop & Stadium!
  public speed = 0;
  public steerAngle = 0;
  public wheelSpin = 0;
  public hoodCam = false;
  public driving = false;

  // Procedural Web Audio engine hum
  private audioCtx: AudioContext | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;

  constructor() {
    this.group.name = 'live_player_car';
  }

  public async load() {
    const gltf = await loadModelAsset('models/town/manager_car.glb');
    if (!gltf) return;
    const root = cloneModelScene(gltf);
    root.name = 'live_player_car_mesh';
    this.carRoot = root;
    this.group.add(root);

    root.traverse((o) => {
      if (o.name === 'steer_fl') this.steerFL = o;
      if (o.name === 'steer_fr') this.steerFR = o;
      if (/^wheel_(fl|fr|rl|rr)$/.test(o.name)) this.wheels.push(o);
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      m.receiveShadow = true;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        const std = mat as THREE.MeshStandardMaterial;
        if (!std) continue;
        if (/bodymat/i.test(std.name)) {
          std.map = null;
          std.normalMap = null;
          std.color.set('#364956');
          std.roughness = 0.18;
          std.metalness = 0.65;
          std.needsUpdate = true;
        }
        if (std.name === 'CarBrakelamp' && !this.brakeMats.includes(std)) this.brakeMats.push(std);
      }
    });

    // Dual headlights adopted into LightPool (zero shader recompiles when toggled on/off)
    for (const sx of [-0.68, 0.68]) {
      const s = new THREE.SpotLight('#fff0d2', 0, 36, Math.PI / 4.8, 0.55, 2);
      s.userData.noPresence = true;
      s.position.set(sx, 0.68, 2.22);
      s.target.position.set(sx * 1.4, 0.1, 14.0);
      root.add(s, s.target);
      this.headlights.push(s);
    }
    LightPool.adopt(this.group);
    this.syncTransform();
  }

  public placeAt(x: number, z: number, yaw: number) {
    this.position.set(x, 0, z);
    this.yaw = yaw;
    this.speed = 0;
    this.steerAngle = 0;
    this.syncTransform();
  }

  public setDriving(active: boolean) {
    this.driving = active;
    if (!active) {
      this.speed = 0;
      this.setEngineVolume(0);
    } else {
      this.ensureAudio();
    }
  }

  public toggleCamera(): boolean {
    this.hoodCam = !this.hoodCam;
    return this.hoodCam;
  }

  /** Friendly double-tone car horn on 'H'. */
  public honk() {
    this.ensureAudio();
    const ctx = this.audioCtx;
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const freq of [415, 523]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.045, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.26);
    }
  }

  /** Step vehicle physics, wheel spin/steering, lights, and safe town road containment. */
  public update(dt: number, input: DriveInput, night: boolean) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    const braking = input.handbrake || (this.speed > 0.3 && input.brake > 0.1);

    if (this.driving) {
      // Acceleration / braking / reverse
      if (input.handbrake) {
        const sgn = Math.sign(this.speed);
        this.speed -= sgn * Math.min(Math.abs(this.speed), BRAKE * 1.35 * dt);
      } else if (input.throttle > 0.05) {
        this.speed = Math.min(MAX_FWD, this.speed + ACCEL * input.throttle * dt);
      } else if (input.brake > 0.05) {
        if (this.speed > 0.4) {
          this.speed = Math.max(0, this.speed - BRAKE * input.brake * dt);
        } else {
          this.speed = Math.max(-MAX_REV, this.speed - ACCEL * 0.65 * input.brake * dt);
        }
      } else {
        const sgn = Math.sign(this.speed);
        this.speed -= sgn * Math.min(Math.abs(this.speed), COAST_DRAG * dt);
      }

      // Speed-sensitive steering (smoothly turns front wheels & rotates car yaw along bicycle arc)
      const targetSteer = input.steer * MAX_STEER * (1 - 0.38 * Math.min(1, Math.abs(this.speed) / MAX_FWD));
      this.steerAngle += (targetSteer - this.steerAngle) * Math.min(1, dt * 10);

      if (Math.abs(this.speed) > 0.05) {
        const wheelbase = 2.65;
        const turnRate = (this.speed / wheelbase) * Math.tan(this.steerAngle);
        this.yaw += turnRate * dt;
      }

      // Advance position & apply smooth town road/building containment
      const nx = this.position.x + Math.sin(this.yaw) * this.speed * dt;
      const nz = this.position.z + Math.cos(this.yaw) * this.speed * dt;
      const clamped = this.containInTown(nx, nz);
      if (clamped.hit) {
        this.speed *= 0.65; // soft kerb bump without dead-stopping or sticking
      }
      this.position.set(clamped.x, 0, clamped.z);
    } else {
      // Gently roll to stop if exited at low speed
      this.speed *= Math.max(0, 1 - dt * 8);
      this.steerAngle *= Math.max(0, 1 - dt * 6);
    }

    // Spin all 4 tyres by exact road distance & steer front knuckles
    this.wheelSpin += (this.speed * dt) / WHEEL_RADIUS;
    if (this.steerFL) this.steerFL.rotation.y = this.steerAngle;
    if (this.steerFR) this.steerFR.rotation.y = this.steerAngle;
    for (const w of this.wheels) w.rotation.x = this.wheelSpin;

    // Subtle body pitch/roll for tactile suspension weight
    if (this.carRoot) {
      const wantPitch = this.driving ? (braking ? 0.025 : input.throttle > 0.1 ? -0.018 : 0) : 0;
      const wantRoll = this.driving ? -this.steerAngle * Math.min(1, Math.abs(this.speed) / 14) * 0.07 : 0;
      this.carRoot.rotation.x += (wantPitch - this.carRoot.rotation.x) * Math.min(1, dt * 8);
      this.carRoot.rotation.z += (wantRoll - this.carRoot.rotation.z) * Math.min(1, dt * 8);
    }

    // Headlights & brake lights
    const headInt = night ? (this.driving ? 360 : 95) : 0;
    for (const l of this.headlights) l.intensity = headInt;
    const brakeEmit = braking ? 9.0 : night ? 2.8 : 0.4;
    for (const m of this.brakeMats) m.emissiveIntensity = brakeEmit;

    // Update engine hum pitch/gain
    if (this.driving) {
      const rpm = 0.2 + Math.min(1, Math.abs(this.speed) / MAX_FWD);
      this.setEnginePitch(52 + rpm * 74, 0.018 + rpm * 0.016);
    }

    this.syncTransform();
  }

  /** Position the driver's door exit spot safely to the left (-X local) of the car. */
  public getExitSpot(): THREE.Vector3 {
    const leftX = Math.cos(this.yaw) * 1.65;
    const leftZ = -Math.sin(this.yaw) * 1.65;
    return new THREE.Vector3(this.position.x + leftX, 0, this.position.z + leftZ);
  }

  /** Check if car nose has pulled up to the East Stadium Security Gatehouse (x >= 76.2, |z| < 4.5). */
  public isAtStadiumGate(): boolean {
    return this.position.x >= 76.2 && Math.abs(this.position.z) < 4.6;
  }

  /** Keep the car smoothly inside the Port Calloway road loop, Manager's driveway, and Stadium Gate spur. */
  private containInTown(x: number, z: number): { x: number; z: number; hit: boolean } {
    let hit = false;
    // Allow East Stadium Gatehouse spur (x up to 81.5 when |z| < 3.6) and Manager's Driveway (z up to 39.2 when x in -55..-49)
    const inGateSpur = Math.abs(z) < 3.6 && x > 74;
    const inDriveway = x > -55.2 && x < -48.8 && z > 34;

    const maxX = inGateSpur ? 81.5 : 75.2;
    const minX = -75.2;
    const maxZ = inDriveway ? 38.6 : 36.2;
    const minZ = -35.2;

    if (x < minX) {
      x = minX;
      hit = true;
    } else if (x > maxX) {
      x = maxX;
      hit = true;
    }
    if (z < minZ) {
      z = minZ;
      hit = true;
    } else if (z > maxZ) {
      z = maxZ;
      hit = true;
    }

    // Keep out of the raised central Town Square rectangle (x -65.5..+65.5, z -25.8..+25.8)
    const sqX = 65.8;
    const sqZ = 26.2;
    if (Math.abs(x) < sqX && Math.abs(z) < sqZ) {
      const dx = sqX - Math.abs(x);
      const dz = sqZ - Math.abs(z);
      if (dx < dz) x = Math.sign(x || 1) * sqX;
      else z = Math.sign(z || 1) * sqZ;
      hit = true;
    }
    return { x, z, hit };
  }

  private syncTransform() {
    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;
  }

  /** Compute chase or hood camera pose behind the car. */
  public updateCamera(camera: THREE.PerspectiveCamera, dt: number, snap = false) {
    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);
    if (this.hoodCam) {
      const targetPos = new THREE.Vector3(this.position.x + fwdX * 0.45, 1.48, this.position.z + fwdZ * 0.45);
      const look = new THREE.Vector3(this.position.x + fwdX * 16, 1.22, this.position.z + fwdZ * 16);
      camera.position.lerp(targetPos, snap ? 1 : Math.min(1, dt * 16));
      camera.lookAt(look);
      camera.fov = THREE.MathUtils.lerp(camera.fov, 60, snap ? 1 : Math.min(1, dt * 6));
      camera.updateProjectionMatrix();
      return;
    }
    const dist = 6.4 + Math.min(1.6, Math.abs(this.speed) * 0.08);
    const desired = new THREE.Vector3(
      this.position.x - fwdX * dist,
      2.65,
      this.position.z - fwdZ * dist,
    );
    const look = new THREE.Vector3(
      this.position.x + fwdX * 4.5,
      1.25,
      this.position.z + fwdZ * 4.5,
    );
    camera.position.lerp(desired, snap ? 1 : 1 - Math.exp(-7.5 * dt));
    camera.lookAt(look);
    camera.fov = THREE.MathUtils.lerp(camera.fov, 54 + Math.min(6, Math.abs(this.speed) * 0.3), snap ? 1 : Math.min(1, dt * 5));
    camera.updateProjectionMatrix();
  }

  private ensureAudio() {
    if (this.audioCtx || typeof window === 'undefined') return;
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = 55;
      filter.type = 'lowpass';
      filter.frequency.value = 180;
      gain.gain.value = 0;
      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start();
      this.audioCtx = ctx;
      this.engineOsc = osc;
      this.engineGain = gain;
    } catch {
      // AudioContext blocked until gesture — ignore silently
    }
  }

  private setEnginePitch(freq: number, gain: number) {
    if (!this.audioCtx || !this.engineOsc || !this.engineGain) return;
    if (this.audioCtx.state === 'suspended') void this.audioCtx.resume();
    const t = this.audioCtx.currentTime;
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
    this.engineGain.gain.setTargetAtTime(gain, t, 0.08);
  }

  private setEngineVolume(gain: number) {
    if (!this.audioCtx || !this.engineGain) return;
    this.engineGain.gain.setTargetAtTime(gain, this.audioCtx.currentTime, 0.08);
  }

  public dispose() {
    try {
      this.engineOsc?.stop();
      void this.audioCtx?.close();
    } catch {}
    this.audioCtx = null;
  }
}
