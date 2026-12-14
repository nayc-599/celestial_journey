// Sits at Origin under a CPU throttle while every later act builds in the background, and
// reports the frame times over that whole stretch.   node bgbuild.mjs [--throttle=4]
import { open, atRest } from './common.mjs';
const throttle = +((process.argv.find(a => a.startsWith('--throttle=')) || '=4').split('=')[1]);
const { page, close } = await open({ throttle });
const reqs = []; page.on('request', r => { if (/draco|jsdelivr/.test(r.url())) reqs.push(r.url()); });
await page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 });
await page.evaluate(() => {
  const F = window.__F = { t: [] };
  const loop = () => { F.t.push(performance.now()); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
});
const t0 = Date.now();
await page.waitForFunction(() => { const a = window.__cj; return a.built[6] && a.built[5] && a.built[4] && (!a.jobs || !a.jobs.length); }, null, { timeout: 300000, polling: 500 });
await page.waitForTimeout(1500);
const out = await page.evaluate(() => {
  const t = window.__F.t, d = []; for (let i = 1; i < t.length; i++) d.push(+(t[i] - t[i - 1]).toFixed(1));
  const s = d.slice().sort((a, b) => a - b), log = window.__cj.buildLog || [];
  return { frames: d.length, avg: +(d.reduce((a, b) => a + b, 0) / d.length).toFixed(2), p95: s[Math.floor(s.length * 0.95)], worst: s[s.length - 1],
    over33: d.filter(x => x > 33), over25: d.filter(x => x > 25).length, steps: log.length,
    slowSteps: log.map((e, i) => [e[0], i, e[1]]).filter(e => e[2] > 8) };
});
console.log(JSON.stringify({ throttle, buildSeconds: (Date.now() - t0) / 1000, ...out, dracoRequests: reqs }));
await close();
