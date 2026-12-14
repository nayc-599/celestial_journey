// Close-up of every act pose and every beat pose, via __poseDebug(x, true).
//   node poses.mjs <outdir>
import { open } from './common.mjs';
import fs from 'node:fs';
const out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
const { page, close } = await open({ width: 900, height: 900, dpr: 1, query: 'debug=1' });
const errs = new Set(); page.on('pageerror', e => errs.add(e.message + ' @ ' + ((e.stack || '').split('\n')[1] || '').trim()));
await page.evaluate(() => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(3); });
await page.waitForTimeout(5000);
for (let a = 0; a <= 6; a++) { await page.evaluate(a => window.__poseDebug(a, true), a); await page.waitForTimeout(2600); await page.screenshot({ path: `${out}/act${a}.png` }); }
await page.evaluate(() => window.__poseDebug(5, true)); await page.waitForTimeout(1500);
for (const b of ['GRAB', 'PUSH', 'OPEN', 'LIGHT', 'CAST', 'HAUL', 'LAND', 'ABSORB', 'SEND', 'TRANSIT']) { await page.evaluate(b => window.__poseDebug(b, true), b); await page.waitForTimeout(2600); await page.screenshot({ path: `${out}/beat-${b}.png` }); }
console.log(errs.size ? 'ERRORS:\n' + [...errs].join('\n') : 'no errors');
await close();
