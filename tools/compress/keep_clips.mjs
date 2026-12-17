// Keep only the named animations in a model (drops the rest and whatever only they used). Reads and writes
// meshopt-compressed files. For people whose moves are shared by bone name from another body (pressPeople.ts).
// Usage: node tools/compress/keep_clips.mjs <glb> <Clip,Clip,...>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const [file, list] = process.argv.slice(2);
const keep = new Set(list.split(','));
await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(file);
const gone = [];
for (const a of doc.getRoot().listAnimations()) {
  if (keep.has(a.getName())) continue;
  gone.push(a.getName());
  a.dispose();
}
await doc.transform(prune());
await io.write(file, doc);
console.log(file, 'dropped', gone.join(' ') || '(none)');
