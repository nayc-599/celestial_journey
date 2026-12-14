// Transition 2: how far the right arm is stretched (shoulder to grip point, in arm lengths) and
// how far the lens is from the helmet, at a few points of the push.
import { open, atRest } from './common.mjs';
const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' });
await page.evaluate(() => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(1); });
await page.waitForTimeout(300); await page.waitForFunction(atRest, null, { timeout: 90000, polling: 100 }); await page.waitForTimeout(800);
await page.evaluate(() => { const c = window.__cj; c.trBegin(2, 0); c.tr.pin = 0; });
for (const q of [0.12, 0.19, 0.25, 0.32, 0.40, 0.50, 0.56]) {
  await page.evaluate(q => { window.__cj.tr.pin = q; }, q); await page.waitForTimeout(900);
  console.log(JSON.stringify(await page.evaluate(() => { const c = window.__cj, t = c.tr, T = window.THREE, h = c.rig.head.getWorldPosition(new T.Vector3()), w = c.rig.handR.getWorldPosition(new T.Vector3());
    const n = w.clone().project(c.camera);
    return { q: t.q, reach: +(t.gripReach || 0).toFixed(3), miss: +(t.gripMiss || 0).toFixed(3), camToHelmet: +c.camera.position.distanceTo(h).toFixed(3), arm: +t.armL.toFixed(3), scale: +c.astro.scale.x.toFixed(2), wristNDC: [+n.x.toFixed(2), +n.y.toFixed(2), +n.z.toFixed(2)] }; })));
}
await close();
