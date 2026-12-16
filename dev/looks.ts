// Dev bench for player looks (height, build, hair, beard, ink, tape). Not part of the build.
//   /dev/looks.html?view=front|back|face&seed=0&run=1
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { PlayerRig } from '../src/render3d/playerRig';
import { lookForPlayer } from '../src/render3d/playerLook';
import type { PlayerSteeringState } from '../src/render3d/choreographer';
import type { Player } from '../src/core/types';

const params = new URLSearchParams(location.search);
const view = params.get('view') ?? 'front';
const seed = params.get('seed') ?? '0';
const run = params.has('run');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#40505c');
scene.add(new THREE.HemisphereLight('#cfe3ff', '#2b4020', 1.3));
const sun = new THREE.DirectionalLight('#fff3e0', 2.4);
sun.position.set(6, 12, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 10, bottom: -10 });
scene.add(sun);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 40), new THREE.MeshStandardMaterial({ color: '#3d6b2f', roughness: 0.95 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const POS = ['GK', 'CB', 'CB', 'LB', 'RB', 'DM', 'CM', 'AM', 'LW', 'RW', 'ST', 'ST'];
const KIT = { shirt: '#B3202A', shirt2: '#F5F5F5', shorts: '#F5F5F5', socks: '#B3202A', text: '#FFFFFF', pattern: 'solid' };
const N = Number(params.get('n') ?? 12);
const players = Array.from({ length: N }, (_, i) => {
  const pos = POS[i]!;
  const h = pos === 'GK' ? 192 : pos === 'CB' ? 189 : /W/.test(pos) ? 171 : 180 + ((i * 7) % 9);
  return {
    id: `p${seed}-${i}`,
    age: 18 + ((i * 5 + Number(seed) * 3) % 17),
    heightCm: h,
    positions: [{ pos, familiarity: 100 }],
    lastName: pos,
  } as unknown as Player;
});

const cam = new THREE.PerspectiveCamera(view === 'face' ? 22 : 28, innerWidth / innerHeight, 0.1, 100);

void new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/assets/models/player.glb').then((gltf) => {
  const spacing = view === 'face' ? 0.9 : 1.15;
  const rigs = players.map((p, i) => {
    const isGK = i === 0;
    const look = lookForPlayer(p, isGK, isGK ? '#2E8B57' : KIT.shirt);
    const g = new THREE.Group();
    g.position.set((i - (N - 1) / 2) * spacing, 0, 0);
    if (view === 'back') g.rotation.y = Math.PI;
    g.scale.setScalar(look.height);
    scene.add(g);
    const rig = new PlayerRig(
      { gltf },
      { ...KIT, ...(isGK ? { shirt: '#2E8B57', socks: '#2E8B57' } : {}), skin: look.skin, hair: look.hair, number: i + 1, look },
      g,
      'Right',
      true,
    );
    const state: PlayerSteeringState = {
      currentPos: g.position.clone(),
      targetPos: new THREE.Vector3(),
      velocity: new THREE.Vector3(),
      facingAngle: g.rotation.y,
      speed: 0,
      isKicking: false,
      isTackling: false,
      isDiving: false,
    };
    console.log(p.id, JSON.stringify({ ...look }));
    return { g, rig, state, x0: g.position.x };
  });
  const ball = new THREE.Vector3(0, 0.11, 30);
  if (view === 'face') {
    cam.position.set(0, 1.74, 4.2);
    cam.lookAt(0, 1.68, 0);
  } else {
    cam.position.set(0, 1.25, 15);
    cam.lookAt(0, 0.95, 0);
  }
  let t = 0;
  const step = (dt: number) => {
    t += dt;
    for (const r of rigs) {
      const s = r.state;
      if (run) {
        s.velocity.set(0, 0, 3.5);
        s.currentPos.set(r.x0, 0, ((3.5 * t) % 6) - 3);
        s.facingAngle = 0;
      }
      s.speed = s.velocity.length();
      r.g.position.copy(s.currentPos);
      r.g.rotation.y = s.facingAngle;
      r.rig.update(dt, { state: s, ball, fallen: false });
    }
  };
  for (let k = 0; k < 90; k++) step(1 / 60);
  renderer.render(scene, cam);
  document.title = 'ready';
  const loop = () => {
    step(1 / 60);
    renderer.render(scene, cam);
    requestAnimationFrame(loop);
  };
  if (!params.has('still')) loop();
});
