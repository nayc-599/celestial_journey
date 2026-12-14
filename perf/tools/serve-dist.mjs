// Serves dist/ the way vercel.json describes (cache headers, brotli on text), for local checks
// such as Lighthouse.   node serve-dist.mjs [port]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { ROOT } from './common.mjs';
const DIST = path.join(ROOT, 'dist');
const RULES = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')).headers.map(r => ({ re: new RegExp('^' + r.source + '$'), h: r.headers }));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.wasm': 'application/wasm', '.pdf': 'application/pdf', '.json': 'application/json' };
const TEXT = new Set(['.html', '.js', '.json', '.wasm']), br = new Map();
http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]), f = path.join(DIST, u === '/' ? 'index.html' : u);
  if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  const ext = path.extname(f), raw = fs.readFileSync(f), etag = '"' + crypto.createHash('md5').update(raw).digest('hex') + '"';
  const h = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'ETag': etag, 'Cache-Control': 'public, max-age=0, must-revalidate' };
  RULES.forEach(r => { if (r.re.test(u)) r.h.forEach(x => { h[x.key] = x.value; }); });
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, h); res.end(); return; }
  let body = raw;
  if (TEXT.has(ext) && /\bbr\b/.test(req.headers['accept-encoding'] || '')) { if (!br.has(f)) br.set(f, zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } })); body = br.get(f); h['Content-Encoding'] = 'br'; }
  res.writeHead(200, h); res.end(body);
}).listen(+(process.argv[2] || 4173), '127.0.0.1', () => console.log('dist on http://localhost:' + (process.argv[2] || 4173)));
