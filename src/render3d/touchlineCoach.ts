// The user's coach at the match (playtest 18 Dec): his own Meshy body in the suit, the tie in the club colour, standing
// in his technical area in front of the dugout while the game goes on. He paces a few metres along the line with
// play, turns to follow the ball, fidgets between moves, applauds his side's goals and stands with a hand on his hip
// at the other side's. Asked to shout, he strides to the edge of the area and bellows; with the tactics board open
// he holds a clipboard at his waist and looks down at it. The touchline camera hangs over his shoulder (cameras.ts).
//
// Moves: coach.glb's own set (Idle, Walk, HandOnHip, RubHands, ScratchHead, TalkOpen), plus Theo's Shout and Clap
// from the pitchside coach, shared by bone name (same Meshy skeleton): no new download beyond the two models the
// club already loads.
import * as THREE from 'three';
import { applyClubTie } from '../club3d/people';
import { clipsForBody, hipsHeight } from './mocapRig';
import { cloneModelScene, loadModelAsset } from './modelLoader';

export type TouchlineCue = 'goalFor' | 'goalAgainst' | 'chanceFor' | 'chanceAgainst' | 'foulAgainst';

export interface TouchlineCoach {
  group: THREE.Group;
  /** Where he stands (world), for the touchline camera. */
  position: THREE.Vector3;
  update: (dt: number, ball: THREE.Vector3) => void;
  cue: (c: TouchlineCue) => void;
  /** He strides to the line and shouts (the assistant's shouts are pitchside.ts). */
  shout: () => void;
  setClipboard: (on: boolean) => void;
  dispose: () => void;
}

/** The technical areas (render3d/dugouts.ts): in front of each dugout, the touchline at z -34. */
const AREA = { home: { x: -8.6, min: -11.6, max: -5.4 }, away: { x: 8.6, min: 5.4, max: 11.6 } };
const STAND_Z = -35.25;
const LINE_Z = -34.45;
const WALK = 1.25;

export function createTouchlineCoach(side: 'home' | 'away', clubColour: string): TouchlineCoach {
  const group = new THREE.Group();
  group.name = 'TouchlineCoach';
  const position = new THREE.Vector3(AREA[side].x, 0, STAND_Z);
  const area = AREA[side];
  let disposed = false;
  let body: THREE.Object3D | null = null;
  let mixer: THREE.AnimationMixer | null = null;
  const actions = new Map<string, THREE.AnimationAction>();
  let current: THREE.AnimationAction | null = null;
  let head: THREE.Bone | null = null;
  let handL: THREE.Bone | null = null;
  let handR: THREE.Bone | null = null;
  const headRest = new THREE.Quaternion();
  let yaw = 0;
  let paceX = area.x;
  // What he is doing: idling (with a fidget now and then), a one-off reaction, the shout, the clipboard.
  let react: { clip: string; left: number } | null = null;
  let shoutT = -1;
  let clipboard = false;
  let nextFidget = 6 + Math.random() * 6;
  const materials: THREE.Material[] = [];

  // The clipboard: a board with a sheet and a clip, held between his hands.
  const board = new THREE.Group();
  board.name = 'coach_clipboard';
  {
    const wood = new THREE.MeshStandardMaterial({ color: '#6b4a2b', roughness: 0.7 });
    const paper = new THREE.MeshStandardMaterial({ color: '#f1efe6', roughness: 0.9 });
    const clip = new THREE.MeshStandardMaterial({ color: '#9aa0a6', metalness: 0.8, roughness: 0.35 });
    const ink = new THREE.MeshBasicMaterial({ color: clubColour });
    materials.push(wood, paper, clip, ink);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.008, 0.32), wood);
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.002, 0.27), paper);
    p.position.set(0, 0.005, 0.012);
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.012, 0.025), clip);
    c.position.set(0, 0.008, -0.148);
    // A pitch drawn on the sheet: a few marks in the club colour.
    const marks = new THREE.Group();
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(0.009, 10), ink);
      m.rotation.x = -Math.PI / 2;
      m.position.set(((i % 3) - 1) * 0.06, 0.007, 0.07 - Math.floor(i / 3) * 0.07);
      marks.add(m);
    }
    board.add(b, p, c, marks);
  }
  board.visible = false;
  group.add(board);

  void Promise.all([loadModelAsset('models/coach.glb'), loadModelAsset('models/pitchside/coach.glb').catch(() => null)]).then(
    ([coach, theo]) => {
      if (disposed || !coach) return;
      const root = cloneModelScene(coach);
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.castShadow = true;
          m.frustumCulled = false;
        }
      });
      applyClubTie(root, new THREE.Color(clubColour));
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) materials.push(m.material as THREE.Material);
      });
      mixer = new THREE.AnimationMixer(root);
      const shared = theo
        ? clipsForBody(
            theo.animations.filter((c) => c.name === 'Shout' || c.name === 'Clap'),
            hipsHeight(coach) / hipsHeight(theo),
          )
        : [];
      for (const c of [...coach.animations, ...shared]) actions.set(c.name, mixer.clipAction(c));
      head = root.getObjectByName('Head') as THREE.Bone | null;
      handL = root.getObjectByName('LeftHand') as THREE.Bone | null;
      handR = root.getObjectByName('RightHand') as THREE.Bone | null;
      if (head) headRest.copy(head.quaternion);
      body = root;
      group.add(root);
      play('Idle', 0);
    },
  );

  function play(name: string, fade = 0.4, once = false) {
    const next = actions.get(name) ?? actions.get('Idle');
    if (!next || next === current) return;
    next.reset();
    next.paused = false;
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = once;
    next.setEffectiveWeight(1).play();
    if (current) current.crossFadeTo(next, fade, false);
    current = next;
  }

  const tmp = new THREE.Vector3();
  const tmp2 = new THREE.Vector3();

  return {
    group,
    position,
    update: (dt, ball) => {
      if (!body || !mixer) return;
      // Where he wants to be: drifting along his area with play, or out to the line to shout.
      const shouting = shoutT >= 0;
      if (shouting) shoutT += dt;
      const wantX = THREE.MathUtils.clamp(area.x + (ball.x - area.x) * 0.07, area.min, area.max);
      const wantZ = shouting && shoutT < 3.6 ? LINE_Z : STAND_Z;
      if (!clipboard && !shouting) paceX += (wantX - paceX) * Math.min(1, dt * 0.25);
      const dx = (shouting ? paceX : paceX) - position.x;
      const dz = wantZ - position.z;
      const dist = Math.hypot(dx, dz);
      const speed = shouting ? WALK * 1.5 : WALK;
      const moving = dist > 0.12;
      if (moving) {
        const step = Math.min(dist, speed * dt);
        position.x += (dx / dist) * step;
        position.z += (dz / dist) * step;
      }
      // Face the ball (or where he walks, when walking any distance).
      const toBall = Math.atan2(ball.x - position.x, ball.z - position.z);
      const want = moving && dist > 0.6 ? Math.atan2(dx, dz) : toBall;
      let d = want - yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      yaw += THREE.MathUtils.clamp(d, -2.4 * dt, 2.4 * dt);
      group.position.copy(position);
      body.rotation.y = yaw;

      // What his body does.
      if (shouting) {
        if (shoutT > 0.25 && (moving ? dist < 0.4 : true) && shoutT < 3.6) play('Shout', 0.3);
        else if (moving) play(shoutT < 3.6 ? 'QuickWalk' : 'Walk', 0.3);
        if (shoutT > 3.6 && !moving) shoutT = -1;
      } else if (clipboard) {
        // The rub-hands pose held with both hands together at his waist: the board sits between them.
        const a = actions.get('RubHands');
        if (a && current !== a) {
          play('RubHands', 0.4);
          a.time = a.getClip().duration * 0.35;
        }
        if (a) a.paused = a.time > a.getClip().duration * 0.34;
      } else if (react) {
        react.left -= dt;
        play(react.clip, 0.3);
        if (react.left <= 0) react = null;
      } else if (moving) {
        play('Walk', 0.35);
      } else {
        nextFidget -= dt;
        if (nextFidget <= 0) {
          const pick = ['HandOnHip', 'RubHands', 'ScratchHead', 'HandOnHip'][Math.floor(Math.random() * 4)]!;
          react = { clip: pick, left: 3 + Math.random() * 2.5 };
          nextFidget = 9 + Math.random() * 10;
        } else play('Idle', 0.5);
      }
      if (head) head.quaternion.copy(headRest);
      mixer.update(dt);

      // Head: down at the board, else a little toward the ball beyond what the body turned.
      if (head) {
        if (clipboard) head.quaternion.multiply(tmpQ.setFromAxisAngle(X, 0.5));
        else {
          let hd = toBall - yaw;
          hd = Math.atan2(Math.sin(hd), Math.cos(hd));
          head.quaternion.premultiply(tmpQ.setFromAxisAngle(Y, THREE.MathUtils.clamp(hd, -0.6, 0.6) * 0.7));
        }
      }
      board.visible = clipboard;
      if (clipboard && handL && handR) {
        body.updateMatrixWorld(true);
        handL.getWorldPosition(tmp);
        handR.getWorldPosition(tmp2);
        tmp.add(tmp2).multiplyScalar(0.5);
        group.worldToLocal(tmp);
        board.position.copy(tmp).add(tmp2.set(Math.sin(yaw) * 0.08, 0.04, Math.cos(yaw) * 0.08));
        board.rotation.set(0, yaw, 0);
        board.rotateX(-0.75);
      }
    },
    cue: (c) => {
      if (shoutT >= 0 || clipboard) return;
      if (c === 'goalFor') react = { clip: 'Clap', left: 4.5 };
      else if (c === 'goalAgainst') react = { clip: Math.random() < 0.5 ? 'HandOnHip' : 'ScratchHead', left: 4 };
      else if (c === 'chanceAgainst' && Math.random() < 0.5) react = { clip: 'ScratchHead', left: 2.5 };
      else if (c === 'foulAgainst' && Math.random() < 0.6) react = { clip: 'TalkOpen', left: 2.5 };
      else if (c === 'chanceFor' && Math.random() < 0.4) react = { clip: 'RubHands', left: 2 };
    },
    shout: () => {
      react = null;
      shoutT = 0;
    },
    setClipboard: (on) => {
      clipboard = on;
      if (on) react = null;
      else {
        const a = actions.get('RubHands');
        if (a) a.paused = false;
      }
    },
    dispose: () => {
      disposed = true;
      mixer?.stopAllAction();
      materials.forEach((m) => m.dispose());
      group.removeFromParent();
    },
  };
}

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const tmpQ = new THREE.Quaternion();
