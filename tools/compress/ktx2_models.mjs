// Compress the club models' textures to KTX2 (Basis Universal) so they stay compressed on the graphics card:
// ~1 GB of room textures at full size becomes ~200 MB, uploads faster, and every room can stay loaded (the
// loading screen warms them all up front). Colour, roughness and AO maps -> ETC1S (small); normal maps -> UASTC
// with Zstandard (ETC1S makes normals blocky). The game decodes with three's KTX2Loader (src/render3d/modelLoader.ts,
// transcoder in public/libs/basis/).
//
// Usage: node tools/compress/ktx2_models.mjs [glb ...]   (default: every room model + the coach)
// The original goes to tools/.cache/models_src/ (gitignored) the first time; later runs start from that copy, so
// re-running after a Blender rebuild needs the cache entry deleted (or the Blender output copied over it).
// Then run tools/compress/meshopt_models.mjs and tools/compress/share_textures.mjs (in that order) on the result.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRTextureBasisu } from '@gltf-transform/extensions';
import { dedup, listTextureSlots } from '@gltf-transform/functions';
import { encodeToKTX2 } from 'ktx2-encoder';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MODELS = path.join(ROOT, 'public/assets/models');
const CACHE = path.join(ROOT, 'tools/.cache/models_src');
const DEFAULT = ['office', 'boardroom', 'corridor', 'dressing', 'press', 'tunnel', 'grounds'].map((r) =>
  path.join(MODELS, r, `${r}.glb`),
);

async function decode(buf, mime) {
  if (mime === 'image/png') {
    const png = PNG.sync.read(Buffer.from(buf));
    return { width: png.width, height: png.height, data: new Uint8Array(png.data) };
  }
  const img = jpeg.decode(Buffer.from(buf), { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 1024 });
  return { width: img.width, height: img.height, data: new Uint8Array(img.data) };
}

/** Basis wants power-of-two-friendly sizes for mips; ours are 256..2048 already, but guard odd ones. */
function ok(w, h) {
  return w % 4 === 0 && h % 4 === 0;
}

/** Halve an RGBA image (2x2 box filter). Used on the Poly Haven props' 1K normal maps: UASTC normals are ~1 MB at
 * 1K, and on a chair seen across a room 512 px looks the same. */
function halve(img) {
  const w = img.width >> 1;
  const h = img.height >> 1;
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      for (let c = 0; c < 4; c++) {
        const i = (yy, xx) => img.data[((yy * img.width + xx) << 2) + c];
        out[((y * w + x) << 2) + c] = (i(2 * y, 2 * x) + i(2 * y, 2 * x + 1) + i(2 * y + 1, 2 * x) + i(2 * y + 1, 2 * x + 1) + 2) >> 2;
      }
  return { width: w, height: h, data: out };
}

/** Outdoors, the props and cars are seen from metres away: their textures go down to 512 px. The big surfaces he
 * walks over or past (named here) keep their size. */
const SHRINK = {
  [path.join('grounds', 'grounds.glb')]: /grass|tarmac|paving|brick|concrete|planks|leaves|seats|oak|stone|kerb/i,
  [path.join('town', 'town.glb')]: /grass|tarmac|paving|brick|concrete|planks|leaves|oak|stone|kerb/i,
  [path.join('town', 'home.glb')]: /planks|brick|concrete|oak/i,
};

async function compress(file, reusePrev = false) {
  const rel = path.relative(MODELS, file);
  const src = path.join(CACHE, rel);
  fs.mkdirSync(path.dirname(src), { recursive: true });
  // Optional fast-path for geometry-only rebuilds: reuse already-encoded KTX2 buffers from the previous GLB by texture name + slot.
  const prevKtx = new Map();
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  if (reusePrev && fs.existsSync(file)) {
    const prevDoc = await io.read(file);
    for (const t of prevDoc.getRoot().listTextures()) {
      if (t.getMimeType() === 'image/ktx2' && t.getImage()) {
        prevKtx.set(`${t.getName()}|${listTextureSlots(t).sort().join(',')}`, t.getImage());
      }
    }
  }
  if (!fs.existsSync(src)) fs.copyFileSync(file, src);

  const doc = await io.read(src);
  await doc.transform(dedup());
  doc.createExtension(KHRTextureBasisu).setRequired(true);
  let before = 0;
  let after = 0;
  let n = 0;
  for (const tex of doc.getRoot().listTextures()) {
    const mime = tex.getMimeType();
    const img = tex.getImage();
    if (!img || mime === 'image/ktx2') continue;
    const slots = listTextureSlots(tex);
    const normal = slots.some((s) => /normal/i.test(s));
    const colour = slots.some((s) => /baseColor|emissive|diffuse/i.test(s));
    const key = `${tex.getName()}|${slots.sort().join(',')}`;
    let ktx = prevKtx.get(key);
    if (!ktx) {
      let raw = await decode(img, mime);
      if (normal && /_1k$/i.test(tex.getName()) && raw.width >= 1024) raw = halve(raw);
      const keep = SHRINK[rel];
      if (keep && !keep.test(tex.getName()))
        while (raw.width > 256 && raw.height > 256 && raw.width % 2 === 0 && raw.height % 2 === 0) raw = halve(raw);
      if (!ok(raw.width, raw.height)) {
        console.warn(`  skip ${tex.getName()} (${raw.width}x${raw.height})`);
        continue;
      }
      const opts = normal
        ? { isUASTC: true, isNormalMap: true, needSupercompression: true, enableRDO: true, rdoQualityLevel: 1.0 }
        : {
            isUASTC: false,
            qualityLevel: colour ? 200 : 160,
            compressionLevel: 2,
            isPerceptual: colour,
            isSetKTX2SRGBTransferFunc: colour,
          };
      ktx = await encodeToKTX2(raw.data, {
        ...opts,
        generateMipmap: true,
        isKTX2File: true,
        imageDecoder: async () => raw,
      });
    }
    before += img.byteLength;
    after += ktx.byteLength;
    n++;
    tex.setImage(ktx).setMimeType('image/ktx2');
    const uri = tex.getURI();
    if (uri) tex.setURI(uri.replace(/\.(png|jpe?g)$/i, '.ktx2'));
  }
  await io.write(file, doc);
  const size = fs.statSync(file).size;
  console.log(
    `${rel}: ${n} textures ${(before / 1e6).toFixed(1)} -> ${(after / 1e6).toFixed(1)} MB; file ${(fs.statSync(src).size / 1e6).toFixed(1)} -> ${(size / 1e6).toFixed(1)} MB`,
  );
}

const args = process.argv.slice(2);
const reusePrev = args.includes('--reuse-ktx2');
const files = args.filter((a) => a !== '--reuse-ktx2').map((f) => path.resolve(f));
for (const f of files.length ? files : DEFAULT) await compress(f, reusePrev);
