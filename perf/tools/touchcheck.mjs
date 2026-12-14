// Phase 17: on a touch device the custom cursor and every cursor effect must be absent.
import { chromium } from 'playwright-core';
import { serve } from './common.mjs';
const { srv, url } = await serve();
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 414, height: 896 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto(`${url}/index.html?debug=1`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => { const a = window.__cj; return a && a.scene && !a.introActive && a.ready && !a.locked; }, null, { timeout: 180000, polling: 250 });
await page.touchscreen.tap(200, 400); await page.waitForTimeout(1200);
console.log(JSON.stringify(await page.evaluate(() => { const a = window.__cj, C = a.cur; return { fine: C.fine, on: C.on, ringEl: !!C.ring, cls: document.documentElement.className, part: a.stars.uniforms.uPart.value, astro: C.astro, look: C.look, canvasCursor: getComputedStyle(a.renderer.domElement).cursor }; })));
console.log(errs.length ? errs : 'no errors');
await browser.close(); srv.close();
