// One rest screenshot of a single act, reached with the logbook jump.
//   node shot-act.mjs <act 0-6> <out.png> [waitMs]
import { open, atRest } from './common.mjs';
const act = +process.argv[2], out = process.argv[3], wait = +(process.argv[4] || 6000);
const { page, close } = await open({ width: 1600, height: 900, dpr: 1, query: 'debug=1' });
page.on('pageerror', e => console.log('[pageerror]', e.message));
if (act > 0) { await page.evaluate(a => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(a); }, act); await page.waitForTimeout(400); await page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 }); }
await page.waitForTimeout(wait);
await page.screenshot({ path: out });
console.log(out, JSON.stringify(await page.evaluate(() => ({ act: window.__cj.act, calls: window.__cj.renderer.info.render.calls }))));
await close();
