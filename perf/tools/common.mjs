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
      // CJ_INDEX=<file>: serve that file as the page (an earlier build, for before and after stills)
      const alt = process.env.CJ_INDEX && (u === '/' || u === '/index.html'), f = alt ? process.env.CJ_INDEX : path.join(ROOT, u === '/' ? 'index.html' : u);
      if ((!alt && !f.startsWith(ROOT)) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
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

// Phase 43, the glow cap. figureBox: the figure's box on screen from its bones (null if it is
// behind the lens). glowIn: given a screenshot (png or jpeg buffer) of `clip` and that box, the
// share of the padded box that is blown amber (red >= 235, green >= 170, blue < 225: the glow at
// full strength, not the white suit) and the widest connected blown blob that touches the box,
// as a share of the figure's height.
export const GLOW_CAP = { share: 0.06, width: 0.25 };
export const figureBox = page => page.evaluate(() => { const c = window.__cj, T = THREE, v = new T.Vector3(); if (!c.rig) return null; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const n of ['head', 'handL', 'handR', 'footL', 'footR', 'hips', 'spine']) { const b = c.rig[n]; if (!b) continue; b.getWorldPosition(v).project(c.camera); if (v.z > 1 || v.z < -1) return null;
    const x = (v.x * 0.5 + 0.5) * innerWidth, y = (0.5 - v.y * 0.5) * innerHeight; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1, k: c.tr ? c.tr.k : 0, q: c.tr ? c.tr.q : 0, act: c.act, sum: c._trailSum || 0, kk: c._trailK === undefined ? 1 : c._trailK }; });
export function glowClip(box, W = 1280, H = 720) {
  const h = box.y1 - box.y0, pad = 0.18 * h + 2;                       // the helmet and boots reach past the bones
  const clip = { x: Math.floor(box.x0 - pad - h), y: Math.floor(box.y0 - pad - h), width: Math.ceil(box.x1 - box.x0 + 2 * pad + 2 * h), height: Math.ceil(3 * h + 2 * pad) };
  clip.x = Math.max(0, clip.x); clip.y = Math.max(0, clip.y); clip.width = Math.min(W - clip.x, clip.width); clip.height = Math.min(H - clip.y, clip.height);
  if (clip.width < 4 || clip.height < 4 || h < 6) return null;
  return { clip, h: h + 2 * pad, fb: { x0: box.x0 - pad - clip.x, y0: box.y0 - pad - clip.y, x1: box.x1 + pad - clip.x, y1: box.y1 + pad - clip.y } };
}
// buf may be the clip itself or the whole frame (then pass off = clip to read only that part)
// base (optional): the same clip drawn without the figure's own glows; pixels blown there too are not counted
export const glowIn = (page, buf, mime, G, whole, base) => page.evaluate(async ([b64, mime, fb, h, cl, b64b]) => {
  const bmp = await createImageBitmap(await (await fetch('data:' + mime + ';base64,' + b64)).blob());
  const W = cl ? cl.width : bmp.width, H = cl ? cl.height : bmp.height;
  const cv = new OffscreenCanvas(W, H), g = cv.getContext('2d'); g.drawImage(bmp, cl ? -cl.x : 0, cl ? -cl.y : 0);
  const d = g.getImageData(0, 0, W, H).data;
  let d0 = null;
  if (b64b) { const b2 = await createImageBitmap(await (await fetch('data:' + mime + ';base64,' + b64b)).blob()); g.drawImage(b2, 0, 0); d0 = g.getImageData(0, 0, W, H).data; }
  const bl = i => d[i * 4] >= 235 && d[i * 4 + 1] >= 170 && d[i * 4 + 2] < 225 && !(d0 && d0[i * 4] >= 225 && d0[i * 4 + 1] >= 160);
  const seen = new Uint8Array(W * H); let inB = 0, wide = 0;
  const X0 = Math.max(0, Math.floor(fb.x0)), X1 = Math.min(W - 1, Math.ceil(fb.x1)), Y0 = Math.max(0, Math.floor(fb.y0)), Y1 = Math.min(H - 1, Math.ceil(fb.y1));
  for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) { const s0 = y * W + x; if (bl(s0)) inB++; if (seen[s0] || !bl(s0)) continue;
    const st = [s0]; seen[s0] = 1; let bx0 = x, bx1 = x, by0 = y, by1 = y;
    while (st.length) { const i = st.pop(), px = i % W, py = (i - px) / W; bx0 = Math.min(bx0, px); bx1 = Math.max(bx1, px); by0 = Math.min(by0, py); by1 = Math.max(by1, py);
      if (px > 0 && !seen[i - 1] && bl(i - 1)) { seen[i - 1] = 1; st.push(i - 1); } if (px < W - 1 && !seen[i + 1] && bl(i + 1)) { seen[i + 1] = 1; st.push(i + 1); }
      if (py > 0 && !seen[i - W] && bl(i - W)) { seen[i - W] = 1; st.push(i - W); } if (py < H - 1 && !seen[i + W] && bl(i + W)) { seen[i + W] = 1; st.push(i + W); } }
    wide = Math.max(wide, Math.max(bx1 - bx0, by1 - by0) + 1); }
  return { share: inB / Math.max(1, (X1 - X0 + 1) * (Y1 - Y0 + 1)), width: wide / h };
}, [buf.toString('base64'), mime, G.fb, G.h, whole ? G.clip : null, base ? base.toString('base64') : null]);
