// Thin a model's animation keys: drop the keys that linear (or slerp) interpolation between their neighbours
// already gives back within the tolerance. The Blender exporter samples every frame, so slow mocap gestures carry
// many redundant keys. Rotation outputs are then stored as normalized int16 (core glTF allows it; three's GLTFLoader
// reads it), half the bytes, error ~3e-5. Run before tools/compress/meshopt_models.mjs.
// Usage: node tools/compress/anim_slim.mjs <in.glb> <out.glb> [tolerance=0.001]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { resample, prune } from '@gltf-transform/functions';
const [src, dst, tol = "0.001"] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
let before = 0, after = 0;
for (const a of doc.getRoot().listAnimations()) for (const s of a.listSamplers()) before += s.getInput().getCount();
await doc.transform(resample({ tolerance: Number(tol) }), prune());
for (const a of doc.getRoot().listAnimations()) for (const s of a.listSamplers()) after += s.getInput().getCount();
// Channels that only ever hold the bone's rest value (bone offsets, unit scale) say nothing: three's mixer falls
// back to the rest pose for a property a clip doesn't animate. Each one costs a channel, a sampler and two
// accessors in the JSON, which with 14 clips x 84 channels was most of the file.
let dropped = 0;
for (const a of doc.getRoot().listAnimations()) {
  for (const ch of a.listChannels()) {
    const node = ch.getTargetNode();
    const path = ch.getTargetPath();
    const rest = node && { translation: node.getTranslation(), rotation: node.getRotation(), scale: node.getScale() }[path];
    if (!rest) continue;
    const v = ch.getSampler().getOutput().getArray();
    let same = true;
    for (let i = 0; i < v.length && same; i++) same = Math.abs(v[i] - rest[i % rest.length]) < 1e-5;
    if (same) {
      const smp = ch.getSampler();
      ch.dispose();
      smp.dispose();
      dropped++;
    }
  }
}
await doc.transform(prune());
console.log('dropped rest-only channels', dropped);
for (const a of doc.getRoot().listAnimations()) {
  for (const ch of a.listChannels()) {
    if (ch.getTargetPath() !== 'rotation') continue;
    const out = ch.getSampler().getOutput();
    const f = out.getArray();
    if (!(f instanceof Float32Array)) continue;
    const q = new Int16Array(f.length);
    for (let i = 0; i < f.length; i++) q[i] = Math.round(Math.max(-1, Math.min(1, f[i])) * 32767);
    out.setArray(q).setNormalized(true);
  }
}
await io.write(dst, doc);
console.log('keys', before, '->', after);
