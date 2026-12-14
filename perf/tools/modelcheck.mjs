// Is the real astronaut on screen? Loads the working copy (every act), the built dist/, and two
// forced failures (model blocked outright; model failing once and then loading).
//   node modelcheck.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { serve, ROOT, atRest } from './common.mjs';
const { srv, url } = await serve();
const dist = spawn('node', [path.join(ROOT, 'perf/tools/serve-dist.mjs'), '4791'], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 1200));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const state = () => { const c = window.__cj; let skinned = 0, drawn = 0, bones = 0; if (c.astroModel) c.astroModel.traverse(o => { if (o.isBone) bones++; if (o.isSkinnedMesh) { skinned++; let v = true; for (let p = o; p; p = p.parent) if (!p.visible) v = false; if (v) drawn++; } });
  return { act: c.act, real: !!c.astroModel, skinnedMeshes: skinned, drawn, bones, rigSlots: c.rig ? Object.keys(c.rig).length : 0, clip: !!c.float, standInVisible: (c.astroProcedural || []).some(o => o.visible), fallback: c.astroFallback || null, banner: !!document.getElementById('cj-astro-warn') }; };
const run = async (label, base, { block = 0, acts = false } = {}) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const log = []; let hits = 0, blocked = 0;
  page.on('console', m => { if (/astronaut/i.test(m.text())) log.push(`${m.type()}: ${m.text().slice(0, 170)}`); });
  page.on('pageerror', e => log.push('pageerror: ' + e.message.slice(0, 170)));
  page.on('response', r => { if (/\.glb/.test(r.url())) log.push(`network: ${r.status()} ${r.url().replace(/^https?:\/\/[^/]+/, '')}`); });
  await page.route(/\.glb/, r => { hits++; if (blocked < block) { blocked++; return r.abort(); } return r.continue(); });
  await page.goto(base + '/index.html?debug=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__cj && !window.__cj.introActive && window.__cj.ready, null, { timeout: 120000 });
  console.log(`\n== ${label}`); console.log('  ' + JSON.stringify(await page.evaluate(state)));
  if (acts) for (let a = 1; a < 7; a++) { await page.evaluate(() => window.__cj.advance(1)); await page.waitForTimeout(300); await page.waitForFunction(atRest, null, { timeout: 120000, polling: 100 }); await page.waitForTimeout(1200); console.log('  ' + JSON.stringify(await page.evaluate(state))); }
  console.log('  model requests: ' + hits + (log.length ? '\n  ' + log.join('\n  ') : '\n  (no astronaut messages on the console)'));
  await page.close();
};
await run('working copy, every act', url, { acts: true });
await run('built dist/ (hashed names, Vercel headers)', 'http://127.0.0.1:4791');
await run('model blocked outright (must warn, in console and on screen)', url, { block: 99 });
await run('model fails once, then loads (must recover, no warning)', url, { block: 1 });
await browser.close(); srv.close(); dist.kill(); process.exit(0);
