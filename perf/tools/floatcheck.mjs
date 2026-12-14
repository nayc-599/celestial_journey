// Phase 25: how much the figure moves at rest. For each act, samples the body's orientation
// and the hands, feet and head (relative to the root) for 12 s and prints the ranges.
//   node floatcheck.mjs [acts=0,1,2,3,4,5,6]
import { open, atRest } from './common.mjs';
const acts = (process.argv[2] || '0,1,2,3,4,5,6').split(',').map(Number);
const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' });
page.on('pageerror', e => console.log('ERR', e.message));
let at = 0;
for (const a of acts) {
  while (at < a) { await page.evaluate(() => window.__cj.advance(1)); await page.waitForTimeout(300); await page.waitForFunction(atRest, null, { timeout: 90000, polling: 100 }); at++; }
  await page.waitForTimeout(4000);
  const r = await page.evaluate(() => new Promise(res => {
    const c = window.__cj, T = window.THREE, t0 = performance.now();
    const lo = {}, hi = {}; const put = (k, v) => { lo[k] = Math.min(lo[k] === undefined ? v : lo[k], v); hi[k] = Math.max(hi[k] === undefined ? v : hi[k], v); };
    const e = new T.Euler(), v = new T.Vector3(), qi = new T.Quaternion();
    let maxStep = 0, prev = null;
    const step = () => {
      e.setFromQuaternion(c.astroTumble.quaternion, 'YXZ'); put('pitch', e.x * 57.3); put('yaw', e.y * 57.3); put('roll', e.z * 57.3);
      qi.copy(c.astro.quaternion).invert();
      const cur = [];
      for (const k of ['handL', 'handR', 'footL', 'footR', 'head']) { c.rig[k].getWorldPosition(v).sub(c.astro.position).applyQuaternion(qi).divideScalar(c.astro.scale.x); put(k + 'x', v.x); put(k + 'y', v.y); put(k + 'z', v.z); cur.push(v.x, v.y, v.z); }
      if (prev) for (let i = 0; i < cur.length; i++) maxStep = Math.max(maxStep, Math.abs(cur[i] - prev[i]));
      prev = cur;
      if (performance.now() - t0 < 12000) requestAnimationFrame(step); else { const o = { fg: +c._fg.toFixed(2), maxStep: +maxStep.toFixed(4) }; for (const k in lo) o[k] = +(hi[k] - lo[k]).toFixed(k.length <= 5 && !/[LR]|head/.test(k) ? 1 : 3); res(o); }
    };
    step();
  }));
  const span = k => Math.hypot(r[k + 'x'], r[k + 'y'], r[k + 'z']).toFixed(3);
  console.log(`act ${a}: float ${r.fg}  body pitch/yaw/roll range ${r.pitch}/${r.yaw}/${r.roll} deg  travel handL ${span('handL')} handR ${span('handR')} footL ${span('footL')} footR ${span('footR')} head ${span('head')}  worst step ${r.maxStep}`);
}
await close();
