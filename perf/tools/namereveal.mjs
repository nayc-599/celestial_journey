// Frame-by-frame capture of the opening (launch, hand-off, name reveal): node namereveal.mjs <outdir>
// Prints each name cell with its opacity at every capture.
import { chromium } from 'playwright-core';
import { serve } from './common.mjs';
const out = process.argv[2];
const { srv, url } = await serve();
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
page.on('pageerror', e => console.log('ERR', e.message));
await page.goto(url + '/index.html?debug=1', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__cj && window.__cj._launchT0, null, { timeout: 60000, polling: 50 });
const names = [];
for (let i = 0; i < 40; i++) {
  const e = await page.evaluate(() => Math.round(performance.now() - window.__cj._launchT0));
  if (e > 1900) { const txt = await page.evaluate(() => [...document.querySelectorAll('#heroName [data-sc]')].map(c => c.textContent + (+getComputedStyle(c).opacity).toFixed(1)).join(' ')); names.push(e + ': ' + txt + ' intro=' + await page.evaluate(() => window.__cj.introActive));
    await page.screenshot({ path: `${out}/f${String(e).padStart(5, '0')}.png` }); }
  else await page.waitForTimeout(100);
  if (e > 7500) break;
}
console.log(names.join('\n'));
await browser.close(); srv.close();
