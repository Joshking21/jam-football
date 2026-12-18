// Two-bone arm reach (shoulder, elbow, wrist): put a hand on something (a thigh when seated, a mower's handlebar, a
// table top). Applied on top of the clip each frame, by weight.
import * as THREE from 'three';

const _s = new THREE.Vector3();
const _e = new THREE.Vector3();
const _h = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _dq = new THREE.Quaternion();

/** Turn `bone` so that its child, now along `from` (world), lies along `to`, by weight `w`. */
export function aim(bone: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, w: number) {
  bone.parent!.getWorldQuaternion(_q).invert();
  const a = from.clone().applyQuaternion(_q).normalize();
  const b = to.clone().applyQuaternion(_q).normalize();
  _dq.setFromUnitVectors(a, b);
  bone.quaternion.premultiply(new THREE.Quaternion().slerp(_dq, w));
  bone.updateMatrixWorld(true);
}

/** Two-bone arm reach: the wrist to `target`, the elbow bent toward `pole`. */
export function reach(
  arm: THREE.Object3D,
  fore: THREE.Object3D,
  hand: THREE.Object3D,
  target: THREE.Vector3,
  pole: THREE.Vector3,
  w: number,
) {
  arm.getWorldPosition(_s);
  fore.getWorldPosition(_e);
  hand.getWorldPosition(_h);
  const a = _s.distanceTo(_e);
  const bl = _e.distanceTo(_h);
  const dir = target.clone().sub(_s);
  const d = THREE.MathUtils.clamp(dir.length(), Math.abs(a - bl) + 1e-3, a + bl - 1e-3);
  dir.normalize();
  const along = (a * a + d * d - bl * bl) / (2 * d);
  const bend = pole.clone().projectOnPlane(dir).normalize();
  const elbow = _s
    .clone()
    .addScaledVector(dir, along)
    .addScaledVector(bend, Math.sqrt(Math.max(0, a * a - along * along)));
  aim(arm, _e.clone().sub(_s), elbow.sub(_s), w);
  fore.getWorldPosition(_e);
  hand.getWorldPosition(_h);
  aim(fore, _h.clone().sub(_e), target.clone().sub(_e), w);
}
