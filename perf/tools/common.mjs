// Shared helpers for the perf/reference harnesses. They drive the real page over HTTP and
// never write to the site files.
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.webp': 'image/webp',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.wasm': 'application/wasm', '.pdf': 'application/pdf',
  '.mp3': 'audio/mpeg', '.css': 'text/css', '.woff2': 'font/woff2' };

export function serve(port = 0) {
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      const u = decodeURIComponent(req.url.split('?')[0]);
      const f = path.join(ROOT, u === '/' ? 'index.html' : u);
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(f).pipe(res);
    });
    srv.listen(port, '127.0.0.1', () => resolve({ srv, url: `http://127.0.0.1:${srv.address().port}` }));
  });
}

// Deterministic Math.random so layouts repeat between runs of the same build.
export const SEED_SCRIPT = `(() => {
  const seed = s0 => { let s = s0 >>> 0; Math.random = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  seed(0x9e3779b9);
  // Rock shapes and textures are generated from Math.random right after the scene code first
  // assigns "asteroids". Re-seeding at that exact point makes the rocks identical across builds,
  // whatever ran earlier.
  Object.defineProperty(Object.prototype, 'asteroids', { configurable: true, get() { return undefined; },
    set(v) { seed(0x51ed270b); Object.defineProperty(this, 'asteroids', { value: v, writable: true, configurable: true, enumerable: true }); } });
})();`;

export async function open({ uncapped = false, width = 1440, height = 900, dpr = 2, query = 'debug=1&perf=1', seed = true, throttle = 0, init = '', haul = 'auto' } = {}) {
  // the harness has no hands: unless a tool asks for the real thing (haul: 'scroll'), the haul of
  // transition 5 plays through by itself
  if (haul === 'auto') query += '&haul=auto';
  const { srv, url } = await serve();
  const args = ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
  if (uncapped) args.push('--disable-gpu-vsync', '--disable-frame-rate-limit');
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  if (seed) await page.addInitScript(SEED_SCRIPT);
  if (init) await page.addInitScript(init);
  const cdp = await page.context().newCDPSession(page);
  if (throttle) await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  await page.goto(`${url}/index.html?${query}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => { const a = window.__cj; return a && a.scene && a.camera && !a.introActive && a.ready && !a.locked; }, null, { timeout: 180000, polling: 250 });
  await page.waitForTimeout(1500);
  const close = async () => { await browser.close(); srv.close(); };
  return { page, cdp, browser, close, url };
}

// At rest in an act. Transition 6 waits at its charge for a press-and-hold; the harness has no
// hands, so it plays on through that wait the way a second key press would.
export const atRest = `(() => { const a = window.__cj; if (a.tr && a.tr.k === 6 && !a.tr.auto && a.tr.q > 0.11 && a.tr.q < 0.13) a.advance(1); return !a.nav && !a.jumping && !a.tr && !a.locked && a.ready && !a._nebPend; })()`;
