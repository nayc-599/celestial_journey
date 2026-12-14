// Phase 17 check: the cursor's effects in every act, and their absence on a touch device.
//   node cursor.mjs [outdir]
import fs from 'node:fs';
import path from 'node:path';
import { open, atRest, ROOT } from './common.mjs';
const out = process.argv[2] || path.join(ROOT, 'perf/shots/cursor'); fs.mkdirSync(out, { recursive: true });
const { page, close } = await open({ width: 1600, height: 900, dpr: 1, query: 'debug=1' });
const errs = []; page.on('pageerror', e => errs.push(e.message));
const st = () => page.evaluate(() => { const a = window.__cj, C = a.cur, L = a._rigS && a._rigS.look; const v = a.astro.position.clone().project(a.camera);
  return { act: a.act, on: C.on, astro: C.astro, planet: C.planet, bandR: +C.bandR.toFixed(1), overlay: +((a._po && a._po.w) || 0).toFixed(2), part: +a.stars.uniforms.uPart.value.toFixed(1),
    boost: C.boost.map(x => +x.toFixed(2)), ax: Math.round((v.x * .5 + .5) * innerWidth), ay: Math.round((-v.y * .5 + .5) * innerHeight), ring: getComputedStyle(C.ring).opacity, cursor: getComputedStyle(a.renderer.domElement).cursor }; });
for (let a = 0; a < 7; a++) {
  if (a > 0) { await page.mouse.move(5, 5); await page.evaluate(() => window.__cj.advance(1)); await page.waitForTimeout(300); await page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 }); }
  await page.waitForTimeout(a === 5 ? 9000 : 4000);
  await page.mouse.move(1300, 700, { steps: 8 }); await page.waitForTimeout(700);
  const away = await st();
  await page.mouse.move(away.ax, away.ay, { steps: 12 }); await page.waitForTimeout(1300);
  const over = await st();
  await page.screenshot({ path: path.join(out, `act-${a + 1}-astro.png`) });
  console.log(a + 1, 'away', JSON.stringify(away)); console.log(a + 1, 'over', JSON.stringify(over));
  if (a === 4) { const p = await page.evaluate(() => { const c = window.__cj, v = c.signals[2].position.clone().project(c.camera); return [(v.x * .5 + .5) * innerWidth, (-v.y * .5 + .5) * innerHeight]; });
    await page.mouse.move(p[0], p[1], { steps: 10 }); await page.waitForTimeout(250); console.log('  planet', JSON.stringify(await st())); await page.screenshot({ path: path.join(out, 'act-5-planet.png') }); }
  if (a === 6) { await page.mouse.move(1000, 600, { steps: 10 }); await page.waitForTimeout(500); console.log('  rings', JSON.stringify(await st())); await page.screenshot({ path: path.join(out, 'act-7-rings.png') }); }
}
console.log(errs.length ? errs : 'no errors');
await close();
