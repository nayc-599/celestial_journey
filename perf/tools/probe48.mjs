// Phase 48: transition 2 in numbers at pinned frames: helmet size, where the right arm is on
// screen, the elbow angle, the arm's lengthening. node probe48.mjs <outdir> [q,q,...] [WxH]
import fs from 'fs';
import { open, atRest } from './common.mjs';
const out = process.argv[2], qs = (process.argv[3] || '0.2,0.256,0.296,0.35,0.40,0.45,0.516,0.56,0.60,0.644,0.70,0.76,0.82,0.9,1').split(',').map(Number);
const [W, H] = (process.argv[4] || '1280x720').split('x').map(Number);
fs.mkdirSync(out, { recursive: true });
const { page, close } = await open({ width: W, height: H, dpr: 1, query: 'debug=1' });
const rest = async (ms = 500) => { await page.waitForTimeout(250); await page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 }); await page.waitForTimeout(ms); };
await page.evaluate(() => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(1); }); await rest(5500);
await page.evaluate(() => { const c = window.__cj; c.trBegin(2, 0); c.tr.pin = 0; });
for (const q of qs) {
  await page.evaluate(q => { window.__cj.tr.pin = q; }, q);
  await page.waitForTimeout(450);
  const r = await page.evaluate(() => { const c = window.__cj, T = THREE, R = c.rig, C = c.camera, v = new T.Vector3();
    const P = b => b.getWorldPosition(new T.Vector3()), N = p => { const n = p.clone().project(C); return [+n.x.toFixed(2), +((1 - n.y) / 2).toFixed(2)]; };
    const s = P(R.upperArmR), e = P(R.foreArmR), h = P(R.handR), sl = P(R.upperArmL);
    const ang = e.clone().sub(s).angleTo(e.clone().sub(h)) * 180 / Math.PI;
    const F = c.face, hc = R.head.localToWorld(F.c.clone()), hr = F.R * R.head.getWorldScale(v).x;
    const d = hc.distanceTo(C.position), share = 2 * hr / (2 * d * Math.tan(C.fov * Math.PI / 360));
    const cz = p => +(-p.clone().applyMatrix4(C.matrixWorldInverse).z).toFixed(2);
    return { q: +c.tr.q.toFixed(3), helmet: +share.toFixed(3), helmetAt: N(hc), dist: +d.toFixed(2), sh: N(s), el: N(e), wr: N(h), elbow: +ang.toFixed(0), armK: +(c.tr.armK || 1).toFixed(3), edge: c.tr.gripEdge, miss: c.tr.gripMiss && +c.tr.gripMiss.toFixed(3), depth: { shR: cz(s), shL: cz(sl), wr: cz(h) }, astroPx: +(c.astro.scale.x / d).toFixed(3) }; });
  console.log(JSON.stringify(r));
  await page.screenshot({ path: `${out}/t2-${q.toFixed(3)}.png` });
}
await close();
