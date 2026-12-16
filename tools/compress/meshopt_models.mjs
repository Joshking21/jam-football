// Compress the geometry of every model with EXT_meshopt_compression (decoder already set up in
// src/render3d/modelLoader.ts). Room models were ~29 MB of raw float geometry.
//
// POSITION is deliberately NOT quantized: quantizing positions moves a scale + offset onto each mesh's node, and the
// club code reads node positions by name (doors, chairs, seats, hotspots). Normals, tangents, UVs in [0,1], colours
// and skin weights are quantized; everything is then meshopt-encoded (lossless on the quantized data).
//
// Usage: node tools/compress/meshopt_models.mjs [--out <dir>] [glb ...]   (default: every .glb under
// public/assets/models, in place). Files already carrying EXT_meshopt_compression are skipped.
// After a Blender rebuild or a tools/compress/ktx2_models.mjs run, run this again on the rebuilt files.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MODELS = path.join(ROOT, 'public/assets/models');

const args = process.argv.slice(2);
let outDir = null;
const oi = args.indexOf('--out');
if (oi >= 0) {
  outDir = path.resolve(args[oi + 1]);
  args.splice(oi, 2);
  fs.mkdirSync(outDir, { recursive: true });
}

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : e.name.endsWith('.glb') ? [p] : [];
  });
}
const files = args.length ? args.map((f) => path.resolve(f)) : walk(MODELS);

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

let before = 0;
let after = 0;
for (const file of files) {
  const doc = await io.read(file);
  const rel = path.relative(MODELS, file);
  const inBytes = fs.statSync(file).size;
  if (doc.getRoot().listExtensionsUsed().some((e) => e.extensionName === 'EXT_meshopt_compression')) {
    console.log(`skip ${rel} (already meshopt)`);
    continue;
  }
  await doc.transform(
    reorder({ encoder: MeshoptEncoder, target: 'size' }),
    quantize({
      pattern: /^(NORMAL|TANGENT|TEXCOORD_\d+|COLOR_\d+|WEIGHTS_\d+|JOINTS_\d+)$/,
      patternTargets: /^(NORMAL|TANGENT|TEXCOORD_\d+|COLOR_\d+)$/,
      quantizeNormal: 10,
      quantizeTexcoord: 14,
      quantizeColor: 8,
      quantizeWeight: 8,
    }),
  );
  doc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const dest = outDir ? path.join(outDir, rel.replace(/[\\/]/g, '__')) : file;
  await io.write(dest, doc);
  const outBytes = fs.statSync(dest).size;
  before += inBytes;
  after += outBytes;
  console.log(`${rel.padEnd(34)} ${(inBytes / 1e6).toFixed(2)} -> ${(outBytes / 1e6).toFixed(2)} MB`);
}
console.log(`total ${(before / 1e6).toFixed(1)} -> ${(after / 1e6).toFixed(1)} MB`);
