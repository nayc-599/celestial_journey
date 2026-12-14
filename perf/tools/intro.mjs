// Screenshots of the launch sequence at fixed times after it starts.
//   node intro.mjs <label> [ms,ms,...]
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { serve, ROOT } from './common.mjs';
const label = process.argv[2] || 'intro', times = (process.argv[3] || '400,1400,2400,3400').split(',').map(Number);
const out = path.join(ROOT, 'perf/shots', label); fs.mkdirSync(out, { recursive: true });
const { srv, url } = await serve();
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
p.on('pageerror', e => console.log('[pageerror]', e.message));
await p.goto(url + '/index.html?debug=1', { waitUntil: 'domcontentloaded', timeout: 90000 });
await p.waitForFunction(() => window.__cj && window.__cj.introActive && window.__cj.astroModel, null, { timeout: 60000, polling: 30 }).catch(() => console.log('intro not seen with model'));
const t0 = Date.now();
for (const t of times) {
  await p.waitForTimeout(Math.max(0, t - (Date.now() - t0)));
  await p.screenshot({ path: path.join(out, `intro-${t}.png`) });
  console.log(`intro-${t}.png`, await p.evaluate(() => window.__cj.introActive));
}
await b.close(); srv.close();
