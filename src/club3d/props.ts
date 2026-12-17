// Meshy props set down in the rooms on a marker from the room's Blender build (tools/blender/build_pitchside.py
// props: origin at the base centre, front +z). The prop stands where the marker's bounding box stands, on the same
// surface, turned like the marker, nudged by a world offset.
import * as THREE from 'three';
import { loadModelAsset, cloneModelScene } from '../render3d/modelLoader';

const _box = new THREE.Box3();
const _c = new THREE.Vector3();

export async function loadProp(url: string): Promise<THREE.Object3D | null> {
  const gltf = await loadModelAsset(url);
  if (!gltf) return null;
  const prop = cloneModelScene(gltf);
  prop.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return prop;
}

/** Put `prop` beside the room's marker `anchor` (same parent), its base on the marker's base. */
export function setPropAt(prop: THREE.Object3D, anchor: THREE.Object3D, offset = new THREE.Vector3(), yaw = 0) {
  const parent = anchor.parent;
  if (!parent) return;
  let top: THREE.Object3D = anchor;
  while (top.parent) top = top.parent;
  top.updateMatrixWorld(true);
  _box.setFromObject(anchor).getCenter(_c);
  const world = new THREE.Vector3(_c.x, _box.min.y, _c.z).add(offset);
  parent.add(prop);
  prop.position.copy(parent.worldToLocal(world));
  prop.quaternion.copy(anchor.quaternion);
  prop.rotateY(yaw);
}
