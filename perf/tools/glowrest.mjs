// Phase 57: the Cluster's glow at rest. Screenshots over a few seconds with the copy hidden and
// the astronaut's own box left out; a pixel is "blown" at luminance 230 of 255 or more. Reports
// the largest connected blown region (its longest side and its area) against the helmet.
//   node glowrest.mjs [outdir] [WxH] [act]
import { open, atRest } from './common.mjs';
import fs from 'node:fs';
const out = process.argv[2] || '', [w, h] = (process.argv[3] || '1280x720').split('x').map(Number), act = +(process.argv[4] || 2);
const { page, close } = await open({ width: w, height: h, dpr: 1, query: 'debug=1' });
await page.evaluate(a => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(a); }, act);
await page.waitForTimeout(400); await page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 }); await page.waitForTimeout(6000);
await page.mouse.move(5, h - 5);
await page.evaluate(() => { const c = window.__cj, L = c.life || c.lifeInit(); L.next = performance.now() + 600000; L.nextPlay = L.next; });
let bad = 0;
for (let n = 0; n < 6; n++) {
  if (out && n === 0) { fs.mkdirSync(out, { recursive: true }); await page.screenshot({ path: `${out}/glowrest-${act}-${w}.png` }); }
  await page.evaluate(() => { document.querySelectorAll('body > *').forEach(e => { if (!e.querySelector('canvas') && e.tagName !== 'CANVAS') { e.dataset.gh = e.style.visibility; e.style.visibility = 'hidden'; } }); const c = window.__cj; if (c.layerRef && c.layerRef.current) c.layerRef.current.style.visibility = 'hidden'; });
  await page.waitForTimeout(120);
  const info = await page.evaluate(() => { const c = window.__cj, T = THREE, v = new T.Vector3(); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    c.astro.traverse(o => { if (!o.isSkinnedMesh || !o.visible) return; const P = o.geometry.attributes.position; for (let i = 0; i < P.count; i += 7) { o.boneTransform(i, v); v.applyMatrix4(o.matrixWorld).project(c.camera); const x = (v.x * 0.5 + 0.5) * innerWidth, y = (0.5 - v.y * 0.5) * innerHeight; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } });
    return { box: [x0, y0, x1, y1], helmet: c.face ? c.face.px : 0 }; });
  const buf = await page.screenshot({ type: 'png' });
  await page.evaluate(() => { document.querySelectorAll('[data-gh]').forEach(e => { e.style.visibility = e.dataset.gh; delete e.dataset.gh; }); const c = window.__cj; if (c.layerRef && c.layerRef.current) c.layerRef.current.style.visibility = ''; });
  const r = await page.evaluate(async ([b64, box]) => {
    const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob()), W = bmp.width, H = bmp.height;
    const cv = new OffscreenCanvas(W, H), g = cv.getContext('2d'); g.drawImage(bmp, 0, 0); const d = g.getImageData(0, 0, W, H).data;
    const bl = i => { const x = i % W, y = (i - x) / W; if (x >= box[0] - 3 && x <= box[2] + 3 && y >= box[1] - 3 && y <= box[3] + 3) return false; return 0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2] >= 230; };
    const seen = new Uint8Array(W * H), blobs = []; let total = 0;
    for (let s0 = 0; s0 < W * H; s0++) { if (seen[s0] || !bl(s0)) continue; const st = [s0]; seen[s0] = 1; let n = 0, bx0 = 1e9, bx1 = -1, by0 = 1e9, by1 = -1;
      while (st.length) { const i = st.pop(), px = i % W, py = (i - px) / W; n++; bx0 = Math.min(bx0, px); bx1 = Math.max(bx1, px); by0 = Math.min(by0, py); by1 = Math.max(by1, py);
        if (px > 0 && !seen[i - 1] && bl(i - 1)) { seen[i - 1] = 1; st.push(i - 1); } if (px < W - 1 && !seen[i + 1] && bl(i + 1)) { seen[i + 1] = 1; st.push(i + 1); }
        if (py > 0 && !seen[i - W] && bl(i - W)) { seen[i - W] = 1; st.push(i - W); } if (py < H - 1 && !seen[i + W] && bl(i + W)) { seen[i + W] = 1; st.push(i + W); } }
      total += n; if (n >= 4) blobs.push({ n, side: Math.max(bx1 - bx0, by1 - by0) + 1, x: Math.round((bx0 + bx1) / 2), y: Math.round((by0 + by1) / 2) }); }
    blobs.sort((a, b) => b.n - a.n); return { blobs: blobs.slice(0, 5), count: blobs.length, total };
  }, [buf.toString('base64'), info.box]);
  const hp = info.helmet, ha = Math.PI * hp * hp / 4, top = r.blobs[0] || { n: 0, side: 0, x: 0, y: 0 };
  const ok = top.side <= hp && top.n <= ha; if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} t+${n}s: helmet ${hp.toFixed(0)} px (${ha.toFixed(0)} px2); ${r.count} blown regions, ${r.total} px in all; largest ` + r.blobs.slice(0, 3).map(b => `${b.side} px long, ${b.n} px2 at ${b.x},${b.y}`).join(' | '));
  await page.waitForTimeout(880);
}
console.log(bad ? bad + ' FAIL' : 'all pass');
await close();
