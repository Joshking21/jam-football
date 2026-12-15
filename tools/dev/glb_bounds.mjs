// World bounds of a model's meshes whose names match a pattern (for placing cameras and props by numbers).
// Usage: node tools/dev/glb_bounds.mjs <file.glb> [regex]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { getBounds } from '@gltf-transform/functions';

const [file, pattern = '.'] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(file);
const want = new RegExp(pattern);
for (const n of doc.getRoot().listNodes()) {
  if (!n.getMesh() || !want.test(n.getName())) continue;
  const b = getBounds(n);
  const f = (v) => v.map((x) => x.toFixed(1).padStart(6)).join(' ');
  console.log(n.getName().padEnd(36), 'min', f(b.min), '  max', f(b.max));
}
