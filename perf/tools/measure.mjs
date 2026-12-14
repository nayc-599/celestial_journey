// Per-act rest and per-transition frame measurements.
//   node measure.mjs <label> [--uncapped] [--throttle=4]
// Writes perf/data/<label>.json
import fs from 'node:fs';
import path from 'node:path';
import { open, ROOT, atRest } from './common.mjs';

const label = process.argv[2] || 'run';
const uncapped = process.argv.includes('--uncapped');
const throttle = +((process.argv.find(a => a.startsWith('--throttle=')) || '=0').split('=')[1]);
const { page, close } = await open({ uncapped, throttle });

const gpu = await page.evaluate(() => { const gl = window.__cj.renderer.getContext(); const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown'; });

// independent frame collector (does not rely on the overlay's own window)
await page.evaluate(() => {
  const F = window.__F = { t: [], on: false };
  const loop = () => { if (F.on) F.t.push(performance.now()); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
});
const start = () => page.evaluate(() => { window.__F.t = []; window.__F.on = true; });
const stop = () => page.evaluate(() => {
  const F = window.__F; F.on = false;
  const d = []; for (let i = 1; i < F.t.length; i++) d.push(F.t[i] - F.t[i - 1]);
  d.sort((a, b) => a - b);
  const sum = d.reduce((a, b) => a + b, 0), n = d.length || 1;
  const a = window.__cj, I = a.renderer.info, P = window.__perf || {};
  const r = x => +x.toFixed(2);
  return { frames: d.length, fps: r(1000 / (sum / n)), avg: r(sum / n), p95: r(d[Math.floor(n * 0.95)] || 0), worst: r(d[d.length - 1] || 0),
    over33: d.filter(x => x > 33).length, over20: d.filter(x => x > 20).length,
    scriptAvg: r(P.js || 0), scriptWorst: r(P.jsWorst || 0),
    calls: I.render.calls, tris: I.render.triangles, textures: I.memory.textures, geometries: I.memory.geometries,
    heapMB: performance.memory ? r(performance.memory.usedJSHeapSize / 1048576) : null, pixelRatio: a.renderer.getPixelRatio() };
});
const waitRest = async () => { await page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 }); };

const NAMES = await page.evaluate(() => window.__cj.ACTS);
const out = { label, uncapped, throttle, gpu, viewport: '1440x900 @2x', when: new Date().toISOString(), rest: [], transitions: [] };

// rest at act 0
await start(); await page.waitForTimeout(4000); out.rest[0] = { act: NAMES[0], ...(await stop()) };
for (let a = 1; a < NAMES.length; a++) {
  await start();
  // the Skills act takes its platform hops first, so keep advancing until the act changes
  for (let n = 0; n < 4; n++) {
    await page.evaluate(() => window.__cj.advance(1));
    await page.waitForTimeout(300);
    await waitRest();
    if (await page.evaluate(() => window.__cj.act) >= a) break;
    await page.waitForTimeout(700);
  }
  out.transitions.push({ name: `${NAMES[a - 1]} -> ${NAMES[a]}`, ...(await stop()) });
  await page.waitForTimeout(1200);         // let the arrival settle out of the rest sample
  await start(); await page.waitForTimeout(4000); out.rest[a] = { act: NAMES[a], ...(await stop()) };
}
fs.mkdirSync(path.join(ROOT, 'perf/data'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'perf/data', label + '.json'), JSON.stringify(out, null, 1));
console.log('GPU:', gpu);
const row = r => `${(r.act || r.name).padEnd(28)} fps ${String(r.fps).padStart(6)} avg ${String(r.avg).padStart(6)} p95 ${String(r.p95).padStart(6)} worst ${String(r.worst).padStart(6)} >33:${String(r.over33).padStart(3)} js ${String(r.scriptAvg).padStart(5)} calls ${String(r.calls).padStart(4)} tris ${String(r.tris).padStart(8)} tex ${r.textures} geo ${r.geometries} heap ${r.heapMB}`;
out.rest.forEach(r => console.log('REST ', row(r)));
out.transitions.forEach(r => console.log('TRANS', row(r)));
await close();
