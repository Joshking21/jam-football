// Implements SPEC §14.4 3D Match Camera Controller (Broadcast, Tactical, Player, Free Orbit)
// v1.8: the broadcast shot is tighter (about a third of the pitch, like TV), it never pans past
// the penalty areas into the end stands, and goal replays get a low behind-goal camera (§14.7).
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CameraMode } from './types';
import { CAMERA } from '../config/render3d';

export interface CameraBundle {
  camera: THREE.PerspectiveCamera;
  controls?: OrbitControls;
  getMode: () => CameraMode;
  setMode: (mode: CameraMode) => void;
  cycleMode: () => CameraMode;
  setReplay: (on: boolean, attackingGoalX: number) => void;
  /** Subtle damped camera impact jolt (e.g. woodwork clank or net strike). */
  triggerShake: (strength: number) => void;
  /** Gently pushes broadcast zoom in toward the celebrating scorer after a goal. */
  setGoalFocus: (focusPos: THREE.Vector3 | null) => void;
  /** Which bench is ours: the coach (touchline) camera stands in that technical area. */
  setUserSide: (side: 'home' | 'away') => void;
  /** The coach in his technical area: the touchline camera hangs over his shoulder (live, followed each frame). */
  setCoachAnchor: (p: THREE.Vector3 | null) => void;
  update: (
    delta: number,
    ballPos: THREE.Vector3,
    activePlayerPos?: THREE.Vector3,
    ballVel?: THREE.Vector3,
  ) => void;
  handleResize: (width: number, height: number) => void;
  dispose: () => void;
}

export function createCameras(domElement: HTMLElement, aspectRatio: number): CameraBundle {
  const B = CAMERA.broadcast;
  const camera = new THREE.PerspectiveCamera(B.fov, aspectRatio, 0.5, 400);

  let currentMode: CameraMode = 'broadcast';
  let replayOn = false;
  let replayGoalX = 52.5;
  const lookTarget = new THREE.Vector3(0, 0, 0);
  const currentPos = new THREE.Vector3(0, B.height, -B.distance);
  const targetCamPos = new THREE.Vector3();
  const targetLook = new THREE.Vector3();
  let shakeMag = 0;
  let shakeT = 0;
  let goalFocus: THREE.Vector3 | null = null;
  let userSide: 'home' | 'away' = 'home';
  let coachPace = 0;
  let coachAnchor: THREE.Vector3 | null = null;
  let coachSide = -1;
  const coachLook = new THREE.Vector3();
  const smoothLead = new THREE.Vector3();
  const orbitShift = new THREE.Vector3();
  camera.position.copy(currentPos);
  camera.lookAt(lookTarget);

  // Initialize OrbitControls for Free Orbit mode
  const controls = new OrbitControls(camera, domElement);
  controls.enabled = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.05;
  controls.minDistance = 8;
  controls.maxDistance = 70; // far enough to see a whole half, close enough to keep the ball readable
  controls.maxPolarAngle = (85 * Math.PI) / 180; // Never under the ground plane

  const modes: CameraMode[] = ['broadcast', 'coach', 'tactical', 'player', 'orbit'];

  const setMode = (newMode: CameraMode) => {
    currentMode = newMode;
    controls.enabled = newMode === 'orbit';
    if (newMode === 'orbit') {
      controls.target.copy(lookTarget);
    }
  };

  const cycleMode = (): CameraMode => {
    const nextIdx = (modes.indexOf(currentMode) + 1) % modes.length;
    const nextMode = modes[nextIdx] ?? 'broadcast';
    setMode(nextMode);
    return currentMode;
  };

  const setFov = (fov: number, delta: number) => {
    const next = camera.fov + (fov - camera.fov) * Math.min(1, delta * 3.5);
    if (Math.abs(next - camera.fov) > 0.01) {
      camera.fov = next;
      camera.updateProjectionMatrix();
    }
  };

  return {
    camera,
    controls,
    getMode: () => currentMode,
    setMode,
    cycleMode,
    setReplay: (on: boolean, attackingGoalX: number) => {
      if (on && !replayOn) {
        // Cut, don't glide, into the replay angle.
        replayGoalX = attackingGoalX;
        const R = CAMERA.replay;
        const dir = Math.sign(replayGoalX) || 1;
        currentPos.set(replayGoalX + dir * R.behindGoal, R.height, R.side);
        lookTarget.set(replayGoalX - dir * 12, 1, 0);
      }
      replayOn = on;
    },
    triggerShake: (strength: number) => {
      shakeMag = Math.max(shakeMag, Math.min(0.45, strength));
    },
    setGoalFocus: (focusPos: THREE.Vector3 | null) => {
      goalFocus = focusPos ? focusPos.clone() : null;
    },
    setCoachAnchor: (p) => {
      coachAnchor = p;
    },
    setUserSide: (side) => {
      userSide = side;
    },
    update: (
      delta: number,
      ballPos: THREE.Vector3,
      activePlayerPos?: THREE.Vector3,
      ballVel?: THREE.Vector3,
    ) => {
      if (currentMode === 'orbit' && !replayOn) {
        // Keep the ball in frame: the orbit centre follows the ball, and the camera moves with it, so the
        // angle and distance the user dragged to stay the same.
        orbitShift.copy(controls.target);
        controls.target.x += (ballPos.x - controls.target.x) * Math.min(1, delta * 3);
        controls.target.z += (ballPos.z - controls.target.z) * Math.min(1, delta * 3);
        controls.target.y = 0.5;
        orbitShift.subVectors(controls.target, orbitShift);
        camera.position.add(orbitShift);
        controls.update();
        return;
      }

      let damp = Math.min(1, delta * 4.0);

      // Smooth velocity-ahead lead so broadcast camera anticipates fast switches and through-balls.
      const leadX = ballVel ? THREE.MathUtils.clamp(ballVel.x * 0.34, -6.5, 6.5) : 0;
      const leadZ = ballVel ? THREE.MathUtils.clamp(ballVel.z * 0.24, -3.5, 3.5) : 0;
      smoothLead.x += (leadX - smoothLead.x) * Math.min(1, delta * 3.0);
      smoothLead.z += (leadZ - smoothLead.z) * Math.min(1, delta * 3.0);

      if (replayOn) {
        // Low behind-goal camera, slightly off-centre, tracking the ball (§14.7).
        const R = CAMERA.replay;
        const dir = Math.sign(replayGoalX) || 1;
        targetCamPos.set(replayGoalX + dir * R.behindGoal, R.height, R.side + ballPos.z * 0.25);
        targetLook.set(ballPos.x, Math.max(0.6, ballPos.y * 0.6), ballPos.z);
        setFov(R.fov, delta * 3);
        damp = Math.min(1, delta * 6.0);
      } else if (currentMode === 'broadcast') {
        // Main TV camera on the near side, anticipating play with velocity lead and zooming smoothly on goals.
        const focus = goalFocus ?? ballPos;
        const lookX = THREE.MathUtils.clamp(focus.x + (goalFocus ? 0 : smoothLead.x), -48, 48);
        const lookZ = THREE.MathUtils.clamp(
          focus.z * (goalFocus ? 0.85 : 0.75) + (goalFocus ? 0 : smoothLead.z),
          -28,
          28,
        );
        const camX = THREE.MathUtils.clamp(lookX * B.followX, -B.maxX, B.maxX);
        targetCamPos.set(camX, B.height, -B.distance);
        targetLook.set(lookX, goalFocus ? 1.0 : 0, lookZ);
        const inBox = Math.abs(ballPos.x) > 36 && Math.abs(ballPos.z) < 20;
        const targetFov = goalFocus ? Math.max(20, B.fovBox - 4.5) : inBox ? B.fovBox : B.fov;
        setFov(targetFov, delta);
      } else if (currentMode === 'coach' && coachAnchor) {
        // Over the coach's shoulder (playtest 18 Dec): hanging behind and above his head at the front of the stand,
        // the man himself in the foreground and the game beyond him. The view turns with play, but only so far: he
        // stays in the shot; the far end opens out as the camera lifts and widens.
        const c = coachAnchor;
        const focus = goalFocus ?? ballPos;
        const off = THREE.MathUtils.clamp(focus.x - c.x, -34, 34);
        const far = Math.abs(off) / 34;
        // High enough to clear the dugout roof behind him, looking down past his shoulder: he sits in the lower
        // third, the pitch fills the rest.
        // A three-quarter view from behind him, on the side away from play, so the line from the lens to the ball
        // passes beside his shoulder rather than through his head.
        const away = off >= 0 ? -1 : 1;
        coachSide += (away - coachSide) * Math.min(1, delta * 0.8);
        coachLook.set(c.x + off * 0.5, 0, THREE.MathUtils.clamp(focus.z * 0.3 - 21, -28, -9));
        targetCamPos.set(c.x + coachSide * 4.6, 3.8 + far * 0.6, c.z - 3.35);
        targetLook.copy(coachLook);
        setFov(56 + far * 6, delta);
        damp = Math.min(1, delta * 2.2);
      } else if (currentMode === 'coach') {
        // The coach's own view: standing in his technical area at eye height, pacing a couple of metres along the
        // touchline with play, turning to follow the ball across the pitch; tighter when it is in a box.
        const baseX = userSide === 'home' ? -9 : 9;
        const paceWant = THREE.MathUtils.clamp((ballPos.x - baseX) * 0.06, -2.2, 2.2);
        coachPace += (paceWant - coachPace) * Math.min(1, delta * 0.6);
        targetCamPos.set(baseX + coachPace, 1.72, -35.0);
        const focus = goalFocus ?? ballPos;
        targetLook.set(
          THREE.MathUtils.clamp(focus.x + smoothLead.x * 0.5, -54, 54),
          Math.max(0.4, focus.y * 0.5),
          THREE.MathUtils.clamp(focus.z, -32, 34),
        );
        const inBox = Math.abs(ballPos.x) > 36 && Math.abs(ballPos.z) < 20;
        setFov(inBox || goalFocus ? 40 : 48, delta);
        damp = Math.min(1, delta * 5.0);
      } else if (currentMode === 'tactical') {
        // Tactical: high, whole pitch visible.
        targetCamPos.set(ballPos.x * 0.25, 72, -32);
        targetLook.set(ballPos.x * 0.25, 0, 0);
        setFov(48, 10);
      } else if (currentMode === 'player') {
        // Player cam: follows the ball carrier from 12 m behind, 5 m up.
        const focus = activePlayerPos || ballPos;
        targetCamPos.set(focus.x, focus.y + 5.5, focus.z - 12);
        targetLook.set(focus.x, focus.y + 1.2, focus.z + 4);
        setFov(50, 10);
      }

      currentPos.lerp(targetCamPos, damp);
      lookTarget.lerp(targetLook, damp);

      camera.position.copy(currentPos);
      if (shakeMag > 0.002) {
        shakeT += delta * 42;
        camera.position.x += Math.sin(shakeT * 1.1) * shakeMag;
        camera.position.y += Math.cos(shakeT * 1.5) * shakeMag * 0.75;
        shakeMag *= Math.exp(-7.5 * delta);
      } else {
        shakeMag = 0;
      }
      camera.lookAt(lookTarget);
    },
    handleResize: (width: number, height: number) => {
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    },
    dispose: () => {
      controls.dispose();
    },
  };
}
