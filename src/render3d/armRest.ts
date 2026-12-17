// Arms at rest for the Meshy bodies. The library's idles and walks hold the upper arms 20-35 deg out from the body,
// the forearms flared out at the elbow and the palms turned forward or back, which reads as a mannequin. This brings
// each arm in to hang by his side (a few degrees out, more as he runs), the forearm in line with the upper arm (the
// small carrying angle), and turns the palm to face the thigh, a little back. Applied after the mixer, every frame.
import * as THREE from 'three';

/** The palm's side in the rest pose (world y): Meshy's A-pose has the palms facing up-and-in. */
const PALM_Y = 1;

/** Gestures that use the hands: the rest correction eases off while one plays. The rest (Listen, Agree, a look
 * round) leave the arms hanging, and keep it. */
const HAND_GESTURES = new Set(['TalkOpen', 'RubHands', 'ScratchHead', 'HandOnHip', 'Clap', 'Shout', 'Despair', 'Breath']);

/** How much rest correction to apply while `gesture` plays at weight `w`. */
export function restWeight(gesture: string | null, w: number): number {
  return gesture && HAND_GESTURES.has(gesture) ? 1 - w : 1;
}

const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();

/** Each hand's palm direction in its own bone frame, read from the rest pose (call before any clip moves him). */
export function restPalms(bone: (name: string) => THREE.Object3D | undefined | null): Map<string, THREE.Vector3> {
  const out = new Map<string, THREE.Vector3>();
  for (const sd of ['Left', 'Right']) {
    const h = bone(`${sd}Hand`);
    if (!h) continue;
    h.updateWorldMatrix(true, false);
    out.set(sd, new THREE.Vector3(0, PALM_Y, 0).applyQuaternion(h.getWorldQuaternion(new THREE.Quaternion()).invert()));
  }
  return out;
}

/** One character's own way of standing with his arms at rest (each set per character, checked by eye). */
export interface ArmRest {
  /** Upper arm out from the body, standing still (deg): more for a paunch, broad hips or a padded coat. */
  out: number;
  /** Elbow bend at rest (deg): about 12 for a relaxed arm. */
  elbow: number;
  /** Palm turned back from facing the thigh (0: flat to the thigh, 1: facing behind). */
  palmBack: number;
  /** How much to turn the palm to the thigh (0: leave the clip's own palm). The coach's Idle, which every club
   * character stands on, already holds the palms to the thighs; the turn assumes the library's palms-up rest and
   * turned those hands outward, so it stays 0 for them. */
  palmTurn?: number;
}

/**
 * Settle both arms to his own ArmRest. `k` is how much (0: leave the clip alone, e.g. during a gesture), `speed` in m/s (runs keep
 * more of their own swing), `palmLocal` from restPalms.
 */
export function settleArms(
  bone: (name: string) => THREE.Object3D | undefined | null,
  root: THREE.Object3D,
  palmLocal: Map<string, THREE.Vector3>,
  speed: number,
  k: number,
  rest: ArmRest,
) {
  if (k < 0.01) return;
  const P = (n: string) => {
    const b = bone(n);
    return b ? b.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3();
  };
  if (!bone('Hips') || !bone('Neck') || !bone('LeftUpLeg') || !bone('RightUpLeg')) return;
  root.updateMatrixWorld(true);
  const up = P('Neck').sub(P('Hips')).normalize();
  const side = P('LeftUpLeg').sub(P('RightUpLeg'));
  side.addScaledVector(up, -side.dot(up)).normalize();
  const down = up.clone().negate();
  // Hanging angle: ~6 deg standing, ~14 deg at a run (the elbows come out a little as the arms pump).
  const target = THREE.MathUtils.degToRad(rest.out + 8 * THREE.MathUtils.clamp(speed / 6, 0, 1));
  const keep = 0.15 + 0.5 * THREE.MathUtils.clamp((speed - 3.5) / 3, 0, 1);
  for (const [sd, sg] of [['Left', 1], ['Right', -1]] as const) {
    const arm = bone(`${sd}Arm`);
    const fore = bone(`${sd}ForeArm`);
    if (!arm || !fore || !arm.parent) continue;
    const a = P(`${sd}ForeArm`).sub(P(`${sd}Arm`)).normalize();
    const out = Math.atan2(a.dot(side) * sg, a.dot(down));
    const d = (out - target) * (1 - keep) * k;
    if (d > 0.005) {
      const axis = new THREE.Vector3().crossVectors(side.clone().multiplyScalar(sg), down).normalize();
      // World rotation about the body's forward axis, written into the arm's local rotation.
      arm.parent.getWorldQuaternion(_q);
      _q2.setFromAxisAngle(axis, d);
      const pInv = _q.clone().invert();
      arm.quaternion.premultiply(_q).premultiply(_q2).premultiply(pInv);
      arm.updateMatrixWorld(true);
    }
    // The forearm in line with the upper arm, a little further out (the carrying angle).
    const handB = bone(`${sd}Hand`);
    if (!handB) continue;
    const ua = P(`${sd}ForeArm`).sub(P(`${sd}Arm`)).normalize();
    const fa = P(`${sd}Hand`).sub(P(`${sd}ForeArm`)).normalize();
    const outU = Math.atan2(ua.dot(side) * sg, ua.dot(down));
    const outF = Math.atan2(fa.dot(side) * sg, fa.dot(down));
    const df = (outF - (outU + 0.07)) * (1 - keep) * k;
    if (Math.abs(df) > 0.005 && fore.parent) {
      const axis = new THREE.Vector3().crossVectors(side.clone().multiplyScalar(sg), down).normalize();
      fore.parent.getWorldQuaternion(_q);
      _q2.setFromAxisAngle(axis, df);
      fore.quaternion.premultiply(_q).premultiply(_q2).premultiply(_q.clone().invert());
      fore.updateMatrixWorld(true);
    }
    // The elbow eased straight: the library idles bend it 25-35 deg, holding the forearm out in front; a relaxed arm
    // hanging by the side bends about 12 deg (his own rest.elbow).
    {
      const fwd = new THREE.Vector3().crossVectors(side, up);
      const ua2 = P(`${sd}ForeArm`).sub(P(`${sd}Arm`)).normalize();
      const fa2 = P(`${sd}Hand`).sub(P(`${sd}ForeArm`)).normalize();
      const fU = Math.atan2(ua2.dot(fwd), ua2.dot(down));
      const fF = Math.atan2(fa2.dot(fwd), fa2.dot(down));
      const de = (fF - (fU + THREE.MathUtils.degToRad(rest.elbow))) * (1 - keep) * k;
      if (de > 0.005 && fore.parent) {
        const axis = new THREE.Vector3().crossVectors(down, fwd).normalize();
        fore.parent.getWorldQuaternion(_q);
        _q2.setFromAxisAngle(axis, -de);
        fore.quaternion.premultiply(_q).premultiply(_q2).premultiply(_q.clone().invert());
        fore.updateMatrixWorld(true);
      }
    }
    // The wrist straight: the hand along the forearm, not cocked out or in. Meshy's rig has no finger joints, only
    // the fingertip end (HandMiddle4).
    const hand2 = bone(`${sd}HandMiddle1`) ?? bone(`${sd}HandIndex1`) ?? bone(`${sd}HandMiddle4`);
    if (hand2 && handB.parent) {
      const f = P(`${sd}Hand`).sub(P(`${sd}ForeArm`)).normalize();
      const h = P(hand2.name).sub(P(`${sd}Hand`)).normalize();
      const bend = new THREE.Vector3().crossVectors(h, f);
      const ang = Math.asin(Math.min(1, bend.length()));
      if (ang > 0.02) {
        handB.parent.getWorldQuaternion(_q);
        _q2.setFromAxisAngle(bend.normalize(), ang * 0.8 * k);
        handB.quaternion.premultiply(_q).premultiply(_q2).premultiply(_q.clone().invert());
        handB.updateMatrixWorld(true);
      }
    }
    // The palm turned toward the thigh (a little back), by twisting the hand about the forearm.
    const pl = palmLocal.get(sd);
    const turn = rest.palmTurn ?? 0;
    if (pl && handB.parent && turn > 0) {
      const axisF = P(`${sd}Hand`).sub(P(`${sd}ForeArm`)).normalize();
      const palm = pl.clone().applyQuaternion(handB.getWorldQuaternion(_q));
      const fwd = new THREE.Vector3().crossVectors(side, up); // body forward
      const want = side.clone().multiplyScalar(-sg).addScaledVector(fwd, -rest.palmBack);
      palm.addScaledVector(axisF, -palm.dot(axisF));
      want.addScaledVector(axisF, -want.dot(axisF));
      if (palm.lengthSq() > 1e-6 && want.lengthSq() > 1e-6) {
        palm.normalize();
        want.normalize();
        const ang = Math.atan2(new THREE.Vector3().crossVectors(palm, want).dot(axisF), palm.dot(want)) * turn * k;
        handB.parent.getWorldQuaternion(_q);
        _q2.setFromAxisAngle(axisF, ang);
        handB.quaternion.premultiply(_q).premultiply(_q2).premultiply(_q.clone().invert());
      }
    }
  }
}
