import fs from 'fs';
import * as THREE from 'three';
const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
globalThis.self = globalThis;
const buf = fs.readFileSync(process.argv[2]);
// strip images so the loader doesn't need a DOM
const len = buf.readUInt32LE(12); const j = JSON.parse(buf.slice(20, 20 + len).toString());
delete j.images; delete j.textures; delete j.samplers; for (const m of j.materials||[]) { m.pbrMetallicRoughness = {baseColorFactor:[1,1,1,1]}; delete m.normalTexture; delete m.occlusionTexture; delete m.emissiveTexture; }
let js = Buffer.from(JSON.stringify(j)); while (js.length % 4) js = Buffer.concat([js, Buffer.from(' ')]);
const binStart = 20 + len; const rest = buf.slice(binStart);
const head = Buffer.alloc(12); head.write('glTF',0); head.writeUInt32LE(2,4);
const jh = Buffer.alloc(8); jh.writeUInt32LE(js.length,0); jh.write('JSON',4);
const out = Buffer.concat([head, jh, js, rest]); out.writeUInt32LE(out.length, 8);
const ab = out.buffer.slice(out.byteOffset, out.byteOffset + out.length);
new GLTFLoader().parse(ab, '', (g) => {
  const root = g.scene;
  for (const clip of g.animations) {
    if (!['Walk','Run','Idle'].includes(clip.name)) continue;
    const mixer = new THREE.AnimationMixer(root); const a = mixer.clipAction(clip); a.play();
    const L = root.getObjectByName('LeftFoot'), R = root.getObjectByName('RightFoot'), H = root.getObjectByName('Hips');
    const N = 120, dt = clip.duration / N; let prev = null; const speeds = []; const rows = [];
    const p = new THREE.Vector3(), q = new THREE.Vector3(), h = new THREE.Vector3();
    for (let i = 0; i <= N; i++) {
      a.time = i * dt; mixer.update(0); root.updateMatrixWorld(true);
      L.getWorldPosition(p); R.getWorldPosition(q); H.getWorldPosition(h);
      const low = p.y < q.y ? p.clone() : q.clone();
      if (prev && prev.side === (p.y < q.y)) speeds.push(Math.hypot(low.x-prev.v.x, low.z-prev.v.z) / dt);
      prev = { side: p.y < q.y, v: low };
      if (i % 20 === 0) rows.push(`t=${a.time.toFixed(2)} L(${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}) R(${q.x.toFixed(2)},${q.y.toFixed(2)},${q.z.toFixed(2)}) hipY ${h.y.toFixed(2)}`);
    }
    speeds.sort((x,y)=>x-y);
    console.log(clip.name, clip.duration, 'median planted-foot speed', speeds[speeds.length>>1]?.toFixed(2)); console.log(rows.join('\n'));
  }
}, (e) => console.error(e));
