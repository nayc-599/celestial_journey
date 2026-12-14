// Skeleton + pose dump and close-up shots of the astronaut, for before/after comparison.
//   node rig.mjs <outdir>
import fs from 'node:fs';
import path from 'node:path';
import { open, ROOT, atRest } from './common.mjs';
const out = path.join(ROOT, process.argv[2] || 'perf/astronaut/run');
fs.mkdirSync(out, { recursive: true });
const { page, close } = await open({ width: 1200, height: 900, dpr: 1 });
const logs = []; page.on('console', m => { const t = m.text(); if (t.includes('[astronaut]')) logs.push(t); });
await page.evaluate(() => window.__cj.advance(1)); await page.waitForTimeout(300);
await page.waitForFunction(atRest, null, { timeout: 60000 }); await page.waitForTimeout(2500);
const data = await page.evaluate(() => {
  const a = window.__cj, T = THREE, r = x => +x.toFixed(5);
  cancelAnimationFrame(a.raf); a.tick = () => {}; a.hidden = true;
  const bones = []; a.astroModel.traverse(o => { if (o.isBone) bones.push(o); });
  const nodes = []; a.astroModel.traverse(o => nodes.push(`${o.type}:${o.name}<-${o.parent ? o.parent.name : ''}`));
  const meshes = []; a.astroModel.traverse(o => { if (o.isMesh) meshes.push({ name: o.name, skinned: !!o.isSkinnedMesh, verts: o.geometry.attributes.position.count, tris: (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3, bones: o.skeleton ? o.skeleton.bones.length : 0, material: o.material.type,
    maps: ['map', 'normalMap', 'aoMap', 'specularMap', 'glossinessMap', 'roughnessMap', 'metalnessMap', 'emissiveMap'].filter(k => o.material[k]).map(k => `${k}:${o.material[k].image.width}x${o.material[k].image.height}`) }); });
  const gs = a.astroModel.children[0];
  const res = { boneCount: bones.length, hierarchy: bones.map(b => `${b.name}<-${b.parent ? b.parent.name : ''}`), nodes, meshes,
    rest: Object.fromEntries(bones.map(b => [b.name, { q: (b.userData.restQ || b.quaternion).toArray().map(r), p: b.position.toArray().map(r), s: b.scale.toArray().map(r) }])),
    slots: Object.fromEntries(Object.keys(a.rig).map(k => [k, a.rig[k].name])),
    normalise: { scale: r(gs.scale.x), offset: gs.position.toArray().map(r), frontSign: a._astroFrontSign, astroHeight: r(a.astroHeight) }, poses: {} };
  for (let act = 0; act <= a.LAST; act++) {
    a.poseDebug(act); a.applyRigPose(1000);         // fixed time, so drift is identical every run
    a.astro.updateMatrixWorld(true);
    res.poses[act] = Object.fromEntries(bones.map(b => { const q = new T.Quaternion(), p = new T.Vector3(); b.getWorldQuaternion(q); b.getWorldPosition(p); a.astro.worldToLocal(p); return [b.name, { lq: b.quaternion.toArray().map(r), wp: p.toArray().map(r) }]; }));
  }
  return res;
});
data.poseDebugLog = logs.filter(l => l.includes('__poseDebug'));
fs.writeFileSync(path.join(out, 'rig.json'), JSON.stringify(data, null, 1));

// close-ups, in the Observer lighting, Observer pose (1) and Reach pose (4)
const shots = await page.evaluate(() => {
  const a = window.__cj, T = THREE, outp = {};
  const bone = n => { let f = null; a.astroModel.traverse(o => { if (o.isBone && o.name === n) f = o; }); return f.getWorldPosition(new T.Vector3()); };
  const front = new T.Vector3(0, 0, (a._astroFrontSign || 1) >= 0 ? 1 : -1).applyQuaternion(a.astroTumble.getWorldQuaternion(new T.Quaternion()));
  const up = new T.Vector3(0, 1, 0).applyQuaternion(a.astroTumble.getWorldQuaternion(new T.Quaternion()));
  const right = new T.Vector3().crossVectors(up, front).normalize();
  const hide = []; a.scene.children.forEach(o => { if (o !== a.astro && !o.isLight) { hide.push([o, o.visible]); o.visible = false; } });
  // neutral, repeatable light for judging surface detail (test-only; the page is not saved)
  const L1 = new T.DirectionalLight(0xffffff, 1.6), L2 = new T.AmbientLight(0xffffff, 0.55); a.scene.add(L1, L2);
  const snap = (name, target, dir, dist) => {
    const cam = new T.PerspectiveCamera(35, 1200 / 900, 0.02, 200); cam.up.copy(up);
    cam.position.copy(target).addScaledVector(dir.clone().normalize(), dist); cam.lookAt(target);
    L1.position.copy(cam.position).addScaledVector(up, 2).addScaledVector(right, 1.5); L1.target.position.copy(target); L1.target.updateMatrixWorld();
    a.renderer.render(a.scene, cam); outp[name] = a.renderer.domElement.toDataURL('image/png');
  };
  const s = a.astro.scale.x;
  for (const act of [1, 4]) {
    a.poseDebug(act); a.applyRigPose(1000); a.astro.updateMatrixWorld(true);
    const head = bone('head42'), spine = bone('Spine_16'), hl = bone('L_Wrist12'), hr = bone('R_Wrist46'), kn = bone('L_Knee83');
    snap(`pose${act}-body-front`, spine, front, 6.2 * s);
    snap(`pose${act}-body-back`, spine, front.clone().negate(), 6.2 * s);
    snap(`pose${act}-helmet-visor`, head.clone().addScaledVector(up, 0.12 * s), front.clone().addScaledVector(right, 0.25), 1.5 * s);
    snap(`pose${act}-helmet-side`, head.clone().addScaledVector(up, 0.12 * s), right.clone().addScaledVector(front, 0.3), 1.5 * s);
    snap(`pose${act}-glove-left`, hl, front.clone().addScaledVector(right, 0.5).addScaledVector(up, 0.3), 1.0 * s);
    snap(`pose${act}-glove-right`, hr, front.clone().addScaledVector(right, -0.5).addScaledVector(up, 0.3), 1.0 * s);
    snap(`pose${act}-torso-seams`, spine.clone().addScaledVector(up, 0.15 * s), front, 1.8 * s);
    snap(`pose${act}-knee-seams`, kn, front.clone().addScaledVector(right, 0.4), 1.3 * s);
  }
  a.scene.remove(L1, L2); hide.forEach(([o, v]) => { o.visible = v; });
  return outp;
});
for (const [k, v] of Object.entries(shots)) fs.writeFileSync(path.join(out, k + '.png'), Buffer.from(v.split(',')[1], 'base64'));
console.log('bones', data.boneCount, 'meshes', JSON.stringify(data.meshes), 'normalise', JSON.stringify(data.normalise), 'shots', Object.keys(shots).length);
await close();
