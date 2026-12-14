import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { ROOT } from './common.mjs';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(path.join(ROOT, 'assets/source/astronaut_original.glb'));
for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
  const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), U = p.getAttribute('TEXCOORD_0'), Tn = p.getAttribute('TANGENT'), J = p.getAttribute('JOINTS_0'), W = p.getAttribute('WEIGHTS_0');
  const n = P.getCount(); if (n < 100) continue;
  const q = (a, i, s) => a.getElement(i, []).map(x => Math.round(x * s)).join(',');
  const sets = { pos: new Set(), posN: new Set(), posNU: new Set(), posNUT: new Set(), posU: new Set(), all: new Set() };
  for (let i = 0; i < n; i++) {
    const a = q(P, i, 1e4), b = q(N, i, 100), c = q(U, i, 4096), d = q(Tn, i, 100);
    sets.pos.add(a); sets.posN.add(a + '|' + b); sets.posU.add(a + '|' + c); sets.posNU.add(a + '|' + b + '|' + c); sets.posNUT.add(a + '|' + b + '|' + c + '|' + d);
    sets.all.add(a + '|' + b + '|' + c + '|' + d + '|' + q(J, i, 1) + '|' + q(W, i, 1000));
  }
  console.log('verts', n, 'indices', p.getIndices().getCount(), Object.fromEntries(Object.entries(sets).map(([k, v]) => [k, v.size])));
}
