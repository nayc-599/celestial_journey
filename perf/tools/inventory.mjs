// Per-act inventory: where the draw calls come from, and which lights are live.
import { open, atRest } from './common.mjs';
const { page, close } = await open({ width: 1440, height: 900, dpr: 1 });
const grab = () => page.evaluate(() => {
  const a = window.__cj, T = THREE, names = new Map();
  for (const k of Object.keys(a)) { const v = a[k]; if (v && v.isObject3D) names.set(v, k); }
  const fr = new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(a.camera.projectionMatrix, a.camera.matrixWorldInverse));
  const rows = [];
  a.scene.children.forEach((c, i) => {
    if (!c.visible) return;
    let draws = 0, tris = 0, mats = new Set(), geos = new Set();
    c.traverseVisible(o => { if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.material && o.material.visible !== false) {
      if (o.isSprite && o.material.opacity <= 0) { /* still drawn */ }
      draws++; mats.add(o.material.uuid); if (o.geometry) { geos.add(o.geometry.uuid); const g = o.geometry; tris += o.isMesh ? ((g.index ? g.index.count : g.attributes.position.count) / 3) : 0; } } });
    if (draws) rows.push({ name: names.get(c) || (c.type + '#' + i), draws, tris: Math.round(tris), mats: mats.size, geos: geos.size });
  });
  // group anonymous siblings
  const agg = {}; rows.forEach(r => { const k = r.name.replace(/#\d+$/, ''); const g = agg[k] || (agg[k] = { n: 0, draws: 0, tris: 0, mats: 0 }); g.n++; g.draws += r.draws; g.tris += r.tris; g.mats += r.mats; });
  const lights = []; a.scene.traverse(o => { if (!o.isLight) return; let vis = true, p = o; while (p) { if (!p.visible) vis = false; p = p.parent; } lights.push(`${o.type.replace('Light', '')}${vis ? '' : '(hidden)'} i=${o.intensity.toFixed(2)} ${names.get(o) || (o.parent && names.get(o.parent) ? 'in ' + names.get(o.parent) : '')}`); });
  return { act: a.ACTS[a.act], calls: a.renderer.info.render.calls, programs: a.renderer.info.programs.length, agg, lights };
});
const all = [await grab()];
for (let i = 1; i < 7; i++) { await page.evaluate(() => window.__cj.advance(1)); await page.waitForTimeout(300); await page.waitForFunction(atRest, null, { timeout: 60000 }); await page.waitForTimeout(1500); all.push(await grab()); }
for (const r of all) {
  console.log(`\n== ${r.act}: ${r.calls} calls, ${r.programs} shader programs`);
  console.log('  ' + Object.entries(r.agg).sort((x, y) => y[1].draws - x[1].draws).map(([k, v]) => `${k}${v.n > 1 ? '×' + v.n : ''}: ${v.draws}d/${v.tris}t`).join(' | '));
  console.log('  lights: ' + r.lights.join(' ; '));
}
await close();
