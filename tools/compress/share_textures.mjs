// Move every texture out of the .glb files into shared files under public/assets/models/tex/, named by content
// hash, so a texture used by several rooms (red brick in six, wool in four, ...) is downloaded once. The rooms'
// textures were ~42 MB, ~14.5 MB of it the same images embedded again in another room.
//
// The .glb keeps a relative uri ("../tex/red_brick_03_diff-1a2b3c4d.ktx2"), which three's GLTFLoader resolves
// against the model's own URL. Graphics memory is unchanged (each model still uploads its own copy).
//
// Usage: node tools/compress/share_textures.mjs [--models <dir>] [glb ...]
//   default: every .glb under public/assets/models, in place. Run BEFORE tools/compress/meshopt_models.mjs.
// tex/ files no model points to any more are deleted at the end (only on a full run, not with a file list).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
let MODELS = path.join(ROOT, 'public/assets/models');
const mi = args.indexOf('--models');
if (mi >= 0) {
  MODELS = path.resolve(args[mi + 1]);
  args.splice(mi, 2);
}
const TEX = path.join(MODELS, 'tex');
fs.mkdirSync(TEX, { recursive: true });

const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : e.name.endsWith('.glb') ? [p] : [];
  });
const fullRun = args.length === 0;
const files = fullRun ? walk(MODELS) : args.map((f) => path.resolve(f));

await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

const EXT = { 'image/ktx2': '.ktx2', 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const used = new Set();
let moved = 0;
for (const file of files) {
  const before = fs.statSync(file).size;
  const doc = await io.read(file);
  for (const tex of doc.getRoot().listTextures()) {
    const img = tex.getImage();
    if (!img) continue;
    const mime = tex.getMimeType();
    const ext = EXT[mime];
    if (!ext) throw new Error(`${file}: unknown texture type ${mime}`);
    const hash = crypto.createHash('sha1').update(img).digest('hex').slice(0, 10);
    const base = (tex.getName() || path.basename(tex.getURI() || '', path.extname(tex.getURI() || '')) || 'tex')
      .replace(/[^\w.-]+/g, '_')
      .slice(0, 48);
    const name = `${base}-${hash}${ext}`;
    const dest = path.join(TEX, name);
    if (!fs.existsSync(dest)) fs.writeFileSync(dest, img);
    used.add(name);
    tex.setURI(path.relative(path.dirname(file), dest).split(path.sep).join('/'));
    moved++;
  }
  // writeJSON + our own GLB packing: NodeIO.write(.glb) would embed the images again.
  const { json, resources } = await io.writeJSON(doc, { format: 'glb' });
  // Buffer 0 becomes the GLB's BIN chunk. Any other buffer must be an EXT_meshopt_compression fallback
  // (no data at all: the decoder fills it), which glTF allows to have no uri.
  let binData = null;
  (json.buffers || []).forEach((b, i) => {
    if (i === 0) {
      binData = b.uri !== undefined ? resources[b.uri] : null;
      delete json.buffers[0].uri;
    } else if (b.extensions?.EXT_meshopt_compression?.fallback) {
      delete b.uri;
    } else {
      throw new Error(`${file}: unexpected extra buffer ${i}`);
    }
  });
  for (const im of json.images || []) {
    if (im.bufferView !== undefined) throw new Error(`${file}: image still embedded`);
  }
  const jsonBuf = Buffer.from(JSON.stringify(json));
  const jsonPad = Buffer.alloc((4 - (jsonBuf.length % 4)) % 4, 0x20);
  const chunks = [Buffer.concat([jsonBuf, jsonPad])];
  const header = (len, type) => {
    const h = Buffer.alloc(8);
    h.writeUInt32LE(len, 0);
    h.writeUInt32LE(type, 4);
    return h;
  };
  const parts = [header(chunks[0].length, 0x4e4f534a), chunks[0]];
  if (binData && binData.byteLength) {
    const b = Buffer.from(binData);
    const pad = Buffer.alloc((4 - (b.length % 4)) % 4, 0);
    parts.push(header(b.length + pad.length, 0x004e4942), b, pad);
  }
  const body = Buffer.concat(parts);
  const glbHeader = Buffer.alloc(12);
  glbHeader.writeUInt32LE(0x46546c67, 0);
  glbHeader.writeUInt32LE(2, 4);
  glbHeader.writeUInt32LE(12 + body.length, 8);
  fs.writeFileSync(file, Buffer.concat([glbHeader, body]));
  console.log(
    `${path.relative(MODELS, file).padEnd(34)} ${(before / 1e6).toFixed(2)} -> ${(fs.statSync(file).size / 1e6).toFixed(2)} MB`,
  );
}

if (fullRun) {
  for (const f of fs.readdirSync(TEX)) if (!used.has(f)) fs.unlinkSync(path.join(TEX, f));
}
const texBytes = fs.readdirSync(TEX).reduce((s, f) => s + fs.statSync(path.join(TEX, f)).size, 0);
console.log(`${moved} texture slots -> ${fs.readdirSync(TEX).length} shared files, ${(texBytes / 1e6).toFixed(1)} MB`);
