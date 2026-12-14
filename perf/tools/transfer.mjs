// Phase 18: transfer size of a first visit through every act, and of a return visit, measured
// on the built site (dist/) served with the headers from vercel.json. Text responses are brotli
// compressed the way Vercel's edge does; everything else goes out as stored.
//   node build.mjs && node perf/tools/transfer.mjs
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { ROOT, atRest } from './common.mjs';
const DIST = path.join(ROOT, 'dist');
const RULES = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')).headers.map(r => ({ re: new RegExp('^' + r.source + '$'), h: r.headers }));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.wasm': 'application/wasm', '.pdf': 'application/pdf', '.json': 'application/json' };
const TEXT = new Set(['.html', '.js', '.json', '.wasm']), brCache = new Map(), seenHeaders = {};
const srv = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]), f = path.join(DIST, u === '/' ? 'index.html' : u);
  if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  const ext = path.extname(f), raw = fs.readFileSync(f), etag = '"' + crypto.createHash('md5').update(raw).digest('hex') + '"';
  const h = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'ETag': etag, 'Cache-Control': 'public, max-age=0, must-revalidate' };
  RULES.forEach(r => { if (r.re.test(u)) r.h.forEach(x => { h[x.key] = x.value; }); });
  seenHeaders[u.startsWith('/_a/') ? '/_a/*' : u] = h['Cache-Control'];
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, h); res.end(); return; }
  let body = raw;
  if (TEXT.has(ext) && /\bbr\b/.test(req.headers['accept-encoding'] || '')) {
    if (!brCache.has(f)) brCache.set(f, zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }));
    body = brCache.get(f); h['Content-Encoding'] = 'br';
  }
  res.writeHead(200, h); res.end(body);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const url = `http://localhost:${srv.address().port}`;   // localhost, so brotli is offered as it is over https
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const visit = async label => {
  const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page), reqs = new Map(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await cdp.send('Network.enable');
  cdp.on('Network.responseReceived', e => reqs.set(e.requestId, { url: e.response.url, status: e.response.status, cache: e.response.fromDiskCache || e.response.fromPrefetchCache || false, bytes: 0 }));
  cdp.on('Network.requestServedFromCache', e => { const r = reqs.get(e.requestId); if (r) r.cache = true; else reqs.set(e.requestId, { url: '', status: 0, cache: true, bytes: 0 }); });
  cdp.on('Network.loadingFinished', e => { const r = reqs.get(e.requestId); if (r) r.bytes = e.encodedDataLength; });
  await page.goto(url + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => { const a = window.__cj || window.cj; return document.readyState === 'complete'; }, null, { timeout: 60000 });
  // no debug handle on the production page: drive it the way a visitor does, with the keyboard
  await page.waitForTimeout(16000);                       // launch plays out
  for (let a = 1; a < 7; a++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(a === 6 ? 4000 : 0); if (a === 6) await page.keyboard.press('ArrowDown'); await page.waitForTimeout(14000); }
  const all = [...reqs.values()].filter(r => r.url && !r.url.startsWith('data:') && !r.url.startsWith('blob:'));
  const own = all.filter(r => r.url.startsWith(url)), other = all.filter(r => !r.url.startsWith(url));
  const sum = l => l.reduce((n, r) => n + (r.cache ? 0 : r.bytes), 0);
  console.log(`\n== ${label}: ${all.length} requests, ${(sum(all) / 1024).toFixed(0)} KB transferred  (own origin ${(sum(own) / 1024).toFixed(0)} KB, third party ${(sum(other) / 1024).toFixed(0)} KB)`);
  all.sort((a, b) => b.bytes - a.bytes).forEach(r => console.log('  ' + String(r.cache ? 'cache' : r.status).padEnd(6) + String(r.cache ? 0 : Math.round(r.bytes / 1024)).padStart(6) + ' KB  ' + r.url.replace(url, '').slice(0, 90)));
  console.log(errs.length ? errs : '  no page errors');
  const shot = path.join(ROOT, 'perf/shots', `transfer-${label.replace(/\W+/g, '-')}.png`); fs.mkdirSync(path.dirname(shot), { recursive: true }); await page.screenshot({ path: shot });
  await page.close();
};
await visit('first visit'); await visit('return visit');
console.log('\nCache-Control served:'); Object.entries(seenHeaders).forEach(([k, v]) => console.log('  ' + k.padEnd(34) + v));
await browser.close(); srv.close();
