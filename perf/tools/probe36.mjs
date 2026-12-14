// Transition 2: which way the lens swings round the helmet, and by how much.
import { open, atRest } from './common.mjs';
const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' });
await page.evaluate(() => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(1); });
await page.waitForTimeout(300); await page.waitForFunction(atRest, null, { timeout: 90000, polling: 100 }); await page.waitForTimeout(800);
console.log(JSON.stringify(await page.evaluate(() => { const c = window.__cj; c.trBegin(2, 0); const t = c.tr; t.pin = 0;
  return { yawA: +t.yawA.toFixed(3), yawB: +t.yawB.toFixed(3), swingDeg: +((t.yawB - t.yawA) * 180 / Math.PI).toFixed(1), grip: t.grip, pitchA: +t.pitchA.toFixed(3), front: c._astroFrontSign, pivot: t.pivot.toArray().map(x => +x.toFixed(2)), Acam: t.A.cam.toArray().map(x => +x.toFixed(2)), Bcam: t.B.cam.toArray().map(x => +x.toFixed(2)), Bastro: t.B.astro.toArray().map(x => +x.toFixed(2)) }; })));
await close();
