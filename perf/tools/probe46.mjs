import { open } from './common.mjs';
const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' });
console.log(JSON.stringify(await page.evaluate(() => { const c = window.__cj, T = THREE, out = [], head = c.rig.head, v = new T.Vector3();
  c.astro.updateMatrixWorld(true);
  c.astro.traverse(o => { if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return; const m = o.material, P = o.geometry.attributes.position; if (Array.isArray(m)) { out.push({ name: o.name, multi: m.length }); return; }
    const b = new T.Box3(); const stp = Math.max(1, Math.floor(P.count / 300)); let nHead = 0, n = 0;
    const si = o.geometry.attributes.skinIndex, hi = o.skeleton ? o.skeleton.bones.indexOf(head) : -1;
    for (let i = 0; i < P.count; i += stp) { v.fromBufferAttribute(P, i); if (o.isSkinnedMesh) o.boneTransform(i, v); o.localToWorld(v); head.worldToLocal(v); b.expandByPoint(v); n++; if (si && si.getX(i) === hi) nHead++; }
    out.push({ name: o.name, skinned: !!o.isSkinnedMesh, mat: m.name, map: !!m.map, col: m.color && m.color.getHexString(), verts: P.count, headShare: +(nHead / n).toFixed(2), min: b.min.toArray().map(x => +x.toFixed(3)), max: b.max.toArray().map(x => +x.toFixed(3)), rough: m.roughness, metal: m.metalness, transp: m.transparent }); });
  const hw = head.getWorldPosition(new T.Vector3()); return { headWorld: hw.toArray(), astro: c.astro.position.toArray(), sc: c.astro.scale.x, headScale: head.getWorldScale(new T.Vector3()).x, out }; }), null, 0));
await close();
