import { open, atRest } from './common.mjs';
const k = +process.argv[2], qa = +process.argv[3], qb = +process.argv[4], bone = process.argv[5] || 'foreArmL';
const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' });
page.on('pageerror', e => console.log('ERR', e.message));
await page.evaluate(a => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(a); }, k - 1);
await page.waitForTimeout(300); await page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 }); await page.waitForTimeout(5000);
const r = await page.evaluate(([qa, qb, bone]) => new Promise(res => {
  const c = window.__cj, F = []; c.advance(1); let p = null;
  const step = () => { const tr = c.tr; if (!tr) { if (F.length) return res(F); return requestAnimationFrame(step); }
    if (!tr._slow) { tr._slow = true; tr.dur *= 4; }
    const b = c.rig[bone].quaternion, u = c.rig[bone.replace('fore', 'upper')].quaternion, cur = [b.x, b.y, b.z, b.w, u.x, u.y, u.z, u.w];
    if (tr.q > qa && tr.q < qb && p) { const a = (i) => 2 * Math.acos(Math.min(1, Math.abs(cur[i] * p[i] + cur[i + 1] * p[i + 1] + cur[i + 2] * p[i + 2] + cur[i + 3] * p[i + 3]))) * 57.3;
      F.push([tr.q.toFixed(4), (tr.fly.ph % 1).toFixed(3), tr.fly.tuck.toFixed(3), tr.fly.head.toFixed(2), a(0).toFixed(2), a(4).toFixed(2), c._fgArm.toFixed(2)].join(' ')); }
    p = cur; if (tr.q > qb) return res(F); requestAnimationFrame(step); };
  requestAnimationFrame(step);
}), [qa, qb, bone]);
console.log('q ph tuck head fore upper fgArm'); console.log(r.filter((_, i) => i % 2 === 0).join('\n'));
await close();
