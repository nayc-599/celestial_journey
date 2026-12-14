// Rebuilds assets/astronaut.glb from assets/source/astronaut_original.glb.
//   node optimize-astronaut.mjs [--ratio=0.7] [--error=0.0008] [--tex=1024] [--q=88] [--no-simplify] [--no-draco]
import path from 'node:path';
import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplify, draco, resample, listTextureSlots } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { ROOT } from './common.mjs';

const arg = (k, d) => { const a = process.argv.find(x => x.startsWith(`--${k}=`)); return a ? +a.split('=')[1] : d; };
const has = k => process.argv.includes(`--${k}`);
const SRC = path.join(ROOT, 'assets/source/astronaut_original.glb'), DST = path.join(ROOT, 'assets/astronaut.glb');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(), 'draco3d.encoder': await draco3d.createEncoderModule() });
const doc = await io.read(SRC);
const root = doc.getRoot();
const tris = () => root.listMeshes().flatMap(m => m.listPrimitives()).reduce((n, p) => n + (p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount()) / 3, 0);
const verts = () => root.listMeshes().flatMap(m => m.listPrimitives()).reduce((n, p) => n + p.getAttribute('POSITION').getCount(), 0);
const names = () => root.listNodes().map(n => n.getName()).sort().join('|');
const before = { nodes: root.listNodes().length, joints: root.listSkins()[0].listJoints().length, names: names(), tris: tris(), verts: verts() };

// 1. the baked clips are never played (astroAnimEnabled = false; every bone is driven procedurally)
root.listAnimations().forEach(a => { a.listChannels().forEach(c => c.dispose()); a.listSamplers().forEach(x => { const i = x.getInput(), o = x.getOutput(); x.dispose(); if (i) i.dispose(); if (o) o.dispose(); }); a.dispose(); });
// 1b. The exporter wrote a different tangent on every face corner, which is the only thing keeping
// 168k vertices apart (36k are distinct by position + normal + UV + skinning). Without a tangent
// attribute three.js derives the tangent frame per pixel, as it does for most glTF models.
// Then merge vertices that agree to well below anything visible (0.1 mm, 0.6 deg, 1/4 texel).
if (!has('keep-tangents')) {
  for (const prim of root.listMeshes().flatMap(m => m.listPrimitives())) {
    const t = prim.getAttribute('TANGENT'); if (t) { prim.setAttribute('TANGENT', null); }
    const sem = prim.listSemantics(), attrs = sem.map(k => prim.getAttribute(k)), n = attrs[0].getCount();
    const Q = { POSITION: 1e4, NORMAL: 100, TEXCOORD_0: 4096, JOINTS_0: 1, WEIGHTS_0: 1000 };
    const arrs = attrs.map(a => a.getArray()), sizes = attrs.map(a => a.getElementSize());
    const map = new Map(), remap = new Uint32Array(n), keep = [];
    for (let i = 0; i < n; i++) {
      let key = '';
      for (let a = 0; a < attrs.length; a++) { const q = Q[sem[a]] || 1000, s = sizes[a], A = arrs[a]; for (let c = 0; c < s; c++) key += Math.round(A[i * s + c] * q) + ','; key += '|'; }
      let j = map.get(key); if (j === undefined) { j = keep.length; map.set(key, j); keep.push(i); }
      remap[i] = j;
    }
    attrs.forEach((a, k) => { const s = sizes[k], src = arrs[k], dst = new src.constructor(keep.length * s); keep.forEach((i, j) => { for (let c = 0; c < s; c++) dst[j * s + c] = src[i * s + c]; }); a.setArray(dst); });
    const old = prim.getIndices().getArray(), idx = new (keep.length > 65535 ? Uint32Array : Uint16Array)(old.length);
    for (let i = 0; i < old.length; i++) idx[i] = remap[old[i]];
    // drop triangles that collapsed
    const good = []; for (let i = 0; i < idx.length; i += 3) if (idx[i] !== idx[i + 1] && idx[i + 1] !== idx[i + 2] && idx[i] !== idx[i + 2]) good.push(idx[i], idx[i + 1], idx[i + 2]);
    prim.getIndices().setArray(new idx.constructor(good));
  }
  console.log('after tangent drop + tolerant weld:', tris(), 'tris', verts(), 'verts');
}
// 2. dedup -> prune -> weld -> resample (resample is a no-op once the clips are gone; kept for the documented order)
await doc.transform(dedup(), prune({ keepLeaves: true, keepAttributes: true }), weld(), resample());
console.log('after dedup/prune/weld:', tris(), 'tris', verts(), 'verts');
// 3. simplify, conservatively, only because the mesh is over ~40k triangles
// Off by default. Tried at ratio 0.7 / error 0.0008 (58k -> 41k triangles): it saved ~40 KB but
// flattened the metal wrist cuffs and faceted the thigh in the 1-unit glove close-up.
if (has('simplify')) {
  await MeshoptSimplifier.ready;
  await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: arg('ratio', 0.7), error: arg('error', 0.0008), lockBorder: true }));
  console.log('after simplify:', tris(), 'tris', verts(), 'verts');
}
// 4. textures: 1024 max, WebP
const size = arg('tex', 1024);
// Encoded directly with sharp so each kind of map gets its own settings. Colour, normal and
// occlusion maps are what the eye reads on the white fabric, so they get high quality; the
// specular/gloss maps only shape highlights, and their alpha (glossiness) is stored lossy-but-high
// instead of lossless, which is where most of their size was.
const SET = { diffuseTexture: { quality: 95 }, normalTexture: { quality: 95 }, occlusionTexture: { quality: 92 }, specularGlossinessTexture: { quality: 88, alphaQuality: arg('aq', 80) } };
doc.createExtension(EXTTextureWebP).setRequired(true);
for (const t of root.listTextures()) {
  const slot = listTextureSlots(t)[0];
  const buf = await sharp(Buffer.from(t.getImage())).resize(size, size, { kernel: 'lanczos3', fit: 'inside', withoutEnlargement: true })
    .webp({ effort: 6, smartSubsample: true, ...(SET[slot] || { quality: 90 }) }).toBuffer();
  t.setImage(new Uint8Array(buf)).setMimeType('image/webp');
}
// 5. Draco last
if (!has('no-draco')) await doc.transform(draco({ method: 'edgebreaker', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12, quantizeGeneric: 12 }));

const after = { nodes: root.listNodes().length, joints: root.listSkins()[0].listJoints().length, names: names() };
if (after.names !== before.names || after.joints !== before.joints) { console.error('SKELETON CHANGED', before.nodes, after.nodes, before.joints, after.joints); process.exit(1); }
await io.write(DST, doc);
console.log(`nodes ${before.nodes} -> ${after.nodes}, joints ${before.joints} -> ${after.joints}, tris ${before.tris} -> ${tris()}, verts ${before.verts} -> ${verts()}`);
console.log('textures:', root.listTextures().map(t => `${t.getMimeType()} ${t.getSize().join('x')} ${(t.getImage().byteLength / 1024).toFixed(0)}KB`).join(', '));
console.log('size:', (fs.statSync(SRC).size / 1048576).toFixed(2), 'MB ->', (fs.statSync(DST).size / 1048576).toFixed(3), 'MB');
