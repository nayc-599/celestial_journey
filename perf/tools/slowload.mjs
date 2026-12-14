// First load on a throttled connection: screenshots of the loader, and what was requested.
//   node slowload.mjs <label> [kbps]
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { serve, ROOT } from './common.mjs';
const label = process.argv[2] || 'slow', kbps = +(process.argv[3] || 4000);
const out = path.join(ROOT, 'perf/shots', label); fs.mkdirSync(out, { recursive: true });
const { srv, url } = await serve();
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
const cdp = await p.context().newCDPSession(p);
await cdp.send('Network.enable');
await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: kbps * 125, uploadThroughput: 50000 });
const reqs = []; p.on('requestfinished', async r => { const s = await r.sizes().catch(() => null); reqs.push([r.url().replace(url, ''), s ? s.responseBodySize : 0]); });
p.on('pageerror', e => console.log('[pageerror]', e.message));
const t0 = Date.now();
await p.goto(url + '/index.html?debug=1', { waitUntil: 'domcontentloaded', timeout: 90000 });
for (const t of [1500, 3000]) {
  await p.waitForTimeout(Math.max(0, t - (Date.now() - t0)));
  await p.screenshot({ path: path.join(out, `load-${t}.png`) });
  console.log(t, await p.evaluate(() => { const a = window.__cj; return a && a.scene ? { model: !!a.astroModel, launched: !!a._introLaunched, procVisible: (a.astroProcedural || []).some(o => o.visible), pct: a._loadEl ? a._loadEl.children[2].textContent : null } : 'no scene yet'; }));
}
await p.waitForFunction(() => window.__cj && window.__cj._introLaunched, null, { timeout: 60000 });
console.log('launched after', Date.now() - t0, 'ms');
await p.waitForFunction(() => window.__cj && !window.__cj.introActive, null, { timeout: 60000 });
await p.waitForTimeout(1500);
console.log('requests before any navigation:'); let tot = 0;
for (const [u, n] of reqs) { tot += n; console.log('  ', String(n).padStart(8), u.slice(0, 90)); }
console.log('   total', tot);
console.log('built', await p.evaluate(() => window.__cj.built.join(',')));
await b.close(); srv.close();
