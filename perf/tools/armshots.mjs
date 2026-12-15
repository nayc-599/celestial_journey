// Phase 49: the arms at pinned frames of a transition: clearance of each part, and a still.
//   node armshots.mjs <k> <outdir> q,q,...
import fs from 'fs';
import { open, atRest, figureBox } from './common.mjs';
const k = +process.argv[2], out = process.argv[3], qs = process.argv[4].split(',').map(Number);
fs.mkdirSync(out, { recursive: true });
const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' });
await page.evaluate(a => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(a); }, k - 1);
await page.waitForTimeout(300); await page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 }); await page.waitForTimeout(k === 6 ? 9000 : 5500);
await page.evaluate(k => { const c = window.__cj; c.trBegin(k, 0); c.tr.pin = 0; }, k);
for (const q of qs) {
  await page.evaluate(q => { window.__cj.tr.pin = q; }, q); await page.waitForTimeout(900);
  const s = await page.evaluate(() => window.__cj.armState());
  console.log(q, JSON.stringify(s && { L: s.L.parts, R: s.R.parts, outL: s.L.out, outR: s.R.out }));
  const b = await figureBox(page); let clip;
  if (b) { const h = Math.max(60, b.y1 - b.y0), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, sz = Math.min(700, h * 1.8); clip = { x: Math.max(0, Math.min(1280 - sz, cx - sz / 2)), y: Math.max(0, Math.min(720 - sz, cy - sz / 2)), width: sz, height: sz }; }
  await page.screenshot({ path: `${out}/t${k}-${q.toFixed(3)}.png`, clip });
}
await close();
