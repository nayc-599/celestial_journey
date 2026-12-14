// Transition 3: where the tunnel ends and where the two ends of the timeline are.
import { open, atRest } from './common.mjs';
const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' });
await page.evaluate(() => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(2); });
await page.waitForTimeout(300); await page.waitForFunction(atRest, null, { timeout: 90000, polling: 100 }); await page.waitForTimeout(800);
console.log(JSON.stringify(await page.evaluate(() => { const c = window.__cj; c.trBegin(3, 0); const t = c.tr; t.pin = 0; const r = v => v.toArray().map(x => +x.toFixed(2));
  const P = t.pts; return { t0: r(c.cometCurve.getPointAt(0.0001)), t1: r(c.cometCurve.getPointAt(0.9999)), Bastro: r(t.B.astro), Bcam: r(t.B.cam), Acam: r(t.A.cam), p1: r(t.p1), tunC0: r(t.tun.c0), tunEndZ: +(t.tun.c0.z + t.tun.d.z * t.tun.gap * (t.tun.n - 1)).toFixed(2), last: r(P[P.length - 1]), n: P.length, scaleA: t.A.scale, scaleB: t.B.scale }; })));
await close();
