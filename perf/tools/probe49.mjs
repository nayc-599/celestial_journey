// Phase 49: where the arms are at each rest. Out = degrees out to the side from straight down
// (in the torso's own frame), fwd = degrees forward, elbow = bend. Variants: as it is, with the
// floating clip's share at zero, and with the life layer held.  node probe49.mjs [outdir]
import fs from 'fs';
import { open, atRest, figureBox } from './common.mjs';
const out = process.argv[2];
if (out) fs.mkdirSync(out, { recursive: true });
const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' });
const rest = async (ms = 500) => { await page.waitForTimeout(250); await page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 }); await page.waitForTimeout(ms); };
const arms = () => page.evaluate(() => { const c = window.__cj, T = THREE, R = c.rig, P = b => b.getWorldPosition(new T.Vector3());
  c.astro.updateMatrixWorld(true);
  const up = P(R.neck).sub(P(R.hips)).normalize(), rt = P(R.upperArmR).sub(P(R.upperArmL)); rt.addScaledVector(up, -rt.dot(up)).normalize(); const fw = new T.Vector3().crossVectors(up, rt).multiplyScalar(c._astroFrontSign || 1);
  const one = (s, sg) => { const a = P(R['foreArm' + s]).sub(P(R['upperArm' + s])).normalize(), f = P(R['hand' + s]).sub(P(R['foreArm' + s])).normalize(); const d = 180 / Math.PI;
    return { out: Math.round(Math.atan2(a.dot(rt) * sg, -a.dot(up)) * d), fwd: Math.round(Math.atan2(a.dot(fw), -a.dot(up)) * d), elbow: Math.round(a.angleTo(f) * d) }; };
  return { act: c.act, L: one('L', -1), R: one('R', 1) }; });
// the clip's own arm tracks: how far its average pose holds the arms from the bind pose
console.log('clip', JSON.stringify(await page.evaluate(() => { const c = window.__cj, F = c.float; if (!F) return null; return F.bones.filter(o => o.arm).map(o => { const m = o.meanInv.clone().invert(); return o.slot + ':' + Math.round(m.angleTo(o.rest) * 180 / Math.PI); }); })));
for (const a of [0, 1, 2, 3, 4, 5, 6]) {
  await page.evaluate(a => { const c = window.__cj; c.collected = c.collected.map(() => true); if (c.act !== a) c.jumpTo(a); }, a); await rest(a === 5 ? 9000 : 5500);
  const n = await arms();
  await page.evaluate(() => { const c = window.__cj; c.__sh = c.float.bones.map(o => o.share); c.float.bones.forEach(o => o.share = 0); }); await page.waitForTimeout(1500);
  const f = await arms();
  await page.evaluate(() => { const c = window.__cj; c.float.bones.forEach((o, i) => o.share = c.__sh[i]); });
  console.log(JSON.stringify({ act: a, asIs: n, noClip: f }));
  if (out) { await page.screenshot({ path: `${out}/rest-${a}.png` });
    const b = await figureBox(page); if (b) { const h = Math.max(40, b.y1 - b.y0), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, sz = Math.min(700, h * 1.7);
      const clip = { x: Math.max(0, Math.min(1280 - sz, cx - sz / 2)), y: Math.max(0, Math.min(720 - sz, cy - sz / 2)), width: sz, height: sz }; console.log('  height on screen', (h * 1.18 / 720 * 100).toFixed(1) + '%');
      await page.screenshot({ path: `${out}/fig-${a}.png`, clip }); } }
}
await close();
