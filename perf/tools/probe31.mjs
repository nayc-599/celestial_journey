import { open, atRest } from './common.mjs';
const k = +process.argv[2], q0 = +process.argv[3], q1 = +process.argv[4], n = +(process.argv[5] || 40);
const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' });
page.on('pageerror', e => console.log('ERR', e.message));
await page.evaluate(a => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(a); }, k - 1);
await page.waitForTimeout(300); await page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 }); await page.waitForTimeout(5000);
await page.evaluate(k => { const c = window.__cj; c.trBegin(k, 0); c.tr.pin = 0; }, k);
let prev = null;
for (let i = 0; i <= n; i++) {
  const q = q0 + (q1 - q0) * i / n;
  await page.evaluate(q => { window.__cj.tr.pin = q; }, q);
  await page.waitForTimeout(120);
  const r = await page.evaluate(() => { const c = window.__cj, o = {}; for (const s of ['upperArmL', 'foreArmL', 'upperArmR', 'foreArmR', 'thighL', 'shinL']) { const b = c.rig[s].quaternion; o[s] = [b.x, b.y, b.z, b.w]; } o.f = c.tr.fly; const v = new THREE.Vector3(); o.hL = c.rig.handL.getWorldPosition(v).sub(c.astro.position).toArray().map(x => +x.toFixed(2)); return o; });
  if (prev) { const ang = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]))) * 57.3;
    console.log(q.toFixed(4), 'ph', (r.f.ph % 1).toFixed(3), 'w', r.f.w.toFixed(2), Object.keys(r).filter(s => s !== 'f' && s !== 'hL').map(s => s + ' ' + ang(r[s], prev[s]).toFixed(1)).join('  '), 'hL', r.hL.join(',')); }
  prev = r;
}
await close();
