// Phase 53: how tall the astronaut is on screen at every rest (its skinned vertices projected,
// so the whole body, helmet to boots), and a still of each rest.
//   node sizecheck.mjs <outdir> [WxH,WxH...]     default 1280x720,390x844
import { open, atRest } from './common.mjs';
import fs from 'node:fs';
const out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
const sizes = (process.argv[3] || '1280x720,390x844').split(',').map(s => s.split('x').map(Number));
const LIMIT = 0.18; let bad = 0;
export const bodyBox = page => page.evaluate(() => { const c = window.__cj, T = THREE, v = new T.Vector3(); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, n = 0;
  c.astro.updateMatrixWorld(true);
  c.astro.traverse(o => { if (!o.isSkinnedMesh || !o.visible) return; const P = o.geometry.attributes.position; for (let i = 0; i < P.count; i += 7) { o.boneTransform(i, v); v.applyMatrix4(o.matrixWorld).project(c.camera); if (v.z > 1) continue;
    const x = (v.x * 0.5 + 0.5) * innerWidth, y = (0.5 - v.y * 0.5) * innerHeight; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); n++; } });
  return { x0, y0, x1, y1, n, scale: c.astro.scale.x, boost: c.boostOf ? c.boostOf(c.act) : 1, W: innerWidth, H: innerHeight }; });
for (const [w, h] of sizes) {
  const { page, close } = await open({ width: w, height: h, dpr: 1, query: 'debug=1' });
  const errs = new Set(); page.on('pageerror', e => errs.add(e.message));
  console.log(`${w} x ${h}`);
  for (let a = 0; a < 7; a++) {
    if (a > 0) { await page.evaluate(() => window.__cj.advance(1)); await page.waitForTimeout(300); await page.waitForFunction(atRest, null, { timeout: 90000, polling: 100 }); }
    await page.mouse.move(5, h - 5);
    await page.evaluate(() => { const c = window.__cj, L = c.life || c.lifeInit(); L.next = performance.now() + 600000; L.nextPlay = L.next; });
    await page.waitForTimeout(a === 5 ? 9000 : 6500);
    const b = await bodyBox(page), share = (b.y1 - b.y0) / h;
    // does it sit on any of the act's copy or labels?
    const hits = await page.evaluate(b => { const c = window.__cj, res = [];
      c.overlays.forEach(o => { if (o.act !== c.act || !(o.op > 0.2)) return; const rg = document.createRange(); rg.selectNodeContents(o.el); const r = rg.getBoundingClientRect(); if (!r.width) return;
        if (r.left < b.x1 && r.right > b.x0 && r.top < b.y1 && r.bottom > b.y0) res.push((o.el.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 30)); });
      if (c.act === 5 && c.islands) c.islands.forEach(I => I.names.concat([I.cat]).forEach((m, k) => { if (!m.visible) return; const g = m.geometry.parameters, tex = m.material.map, used = tex && tex.used ? tex.used : 1; let l = 1e9, r = -1e9, t = 1e9, bt = -1e9;
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) { const v = new THREE.Vector3(sx * g.width / 2 * used, sy * g.height / 2 * 0.5, 0).applyMatrix4(m.matrixWorld).project(c.camera); const x = (v.x * 0.5 + 0.5) * innerWidth, y = (0.5 - v.y * 0.5) * innerHeight; l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); bt = Math.max(bt, y); }
        if (l < b.x1 && r > b.x0 && t < b.y1 && bt > b.y0) res.push('skills ' + c.NEB[I.cat_i].name + (k < I.names.length ? ': ' + c.NEB[I.cat_i].items[k] : ' heading')); }));
      return res; }, b);
    const inside = b.x0 >= 0 && b.x1 <= w && b.y0 >= 0 && b.y1 <= h, boosted = a >= 2 && a <= 5, ok = share >= LIMIT && (inside || (a === 4 && w >= h)) && (!boosted || !hits.length);     // Projects on a wide window is waist up: the legs are below the frame by design
    if (!ok) bad += 0; if (!ok) bad++;     // acts 0, 1 and 6 keep the places they had: what they sit over is printed, not failed
    console.log(`${ok ? 'ok  ' : 'FAIL'} act ${a}: ${(share * 100).toFixed(1)}% of the frame's height (${(b.y1 - b.y0).toFixed(0)} px), box x ${b.x0.toFixed(0)}..${b.x1.toFixed(0)}, y ${b.y0.toFixed(0)}..${b.y1.toFixed(0)}; scale ${b.scale.toFixed(2)}, boost ${b.boost.toFixed(2)}${inside ? '' : '; partly outside the frame'}${hits.length ? '; over: ' + hits.join(' | ') : ''}`);
    await page.screenshot({ path: `${out}/rest-${w}x${h}-act${a}.png` });
  }
  console.log(errs.size ? 'page errors: ' + [...errs].join(' | ') : 'no errors');
  await close();
}
console.log(bad ? `${bad} FAIL` : 'all pass');
