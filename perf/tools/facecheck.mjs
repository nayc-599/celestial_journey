// Phase 46: the LED face. Stills of every expression close up (About Me) and at each act's own
// resting distance, and what the face costs per frame.
//   node facecheck.mjs <outdir>
import { open, atRest, figureBox } from './common.mjs';
import fs from 'node:fs';
const out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' });
const errs = new Set(); page.on('pageerror', e => errs.add(e.message));
const rest = async (ms = 500) => { await page.waitForTimeout(250); await page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 }); await page.waitForTimeout(ms); };
const goAct = async a => { const cur = await page.evaluate(() => window.__cj.act); if (cur !== a) { await page.evaluate(a => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(a); }, a); await rest(a === 5 ? 9000 : 5500); } };
// hold an expression on, whatever the life system says
const force = n => page.evaluate(n => { const c = window.__cj; if (!c._fw) { c._fw = c.faceWant.bind(c); } c.faceWant = n === null ? c._fw : () => n; }, n);
const info = await page.evaluate(() => { const c = window.__cj, F = c.face || c.faceInit(); return F.off ? 'no visor found' : 'face built'; });
console.log(info);
const NAMES = ['happy', 'eyes', 'blink', 'wink', 'spiral', 'pulse', 'heart'];
for (const a of [1, 0, 2, 3, 4, 5, 6]) {
  await goAct(a); await page.mouse.move(20, 700);
  await page.evaluate(() => { const c = window.__cj, L = c.life || c.lifeInit(); L.next = performance.now() + 600000; L.nextPlay = L.next; });
  for (const n of (a === 1 ? NAMES : ['eyes', 'heart'])) {
    await force(n); await page.waitForTimeout(n === 'blink' ? 180 : 700);
    const hd = await page.evaluate(() => { const c = window.__cj, T = THREE, v = c.rig.head.getWorldPosition(new T.Vector3()), d = v.distanceTo(c.camera.position); v.project(c.camera); return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (0.5 - v.y * 0.5) * innerHeight, px: c.pxPerUnit(d) * c.astro.scale.x }; });
    const w = Math.max(40, Math.min(360, hd.px * 1.3));
    await page.screenshot({ path: `${out}/act${a}-${n}.png`, clip: { x: Math.max(0, Math.min(1280 - w, hd.x - w / 2)), y: Math.max(0, Math.min(720 - w, hd.y - w * 0.4)), width: w, height: w } });
    if (n === 'eyes') console.log(`act ${a}: one figure-unit is ${hd.px.toFixed(0)} px at rest`);
  }
  await force(null); await page.waitForTimeout(600);
}
// cost: the face's own update, timed over 600 frames with an animated expression on, and how often it redrew
await goAct(1); await force('pulse');
const cost = await page.evaluate(() => new Promise(res => { const c = window.__cj, f = c.faceUpdate.bind(c); let t = 0, n = 0, worst = 0; const d0 = c.face.draws;
  c.faceUpdate = (a, b, d) => { const t0 = performance.now(); f(a, b, d); const e = performance.now() - t0; t += e; worst = Math.max(worst, e); if (++n >= 600) { c.faceUpdate = f; res({ avg: t / n, worst, draws: c.face.draws - d0, n }); } }; }));
console.log(`face update over ${cost.n} frames with the heartbeat scrolling: ${cost.avg.toFixed(4)} ms a frame on average, worst ${cost.worst.toFixed(3)} ms; the canvas was redrawn ${cost.draws} times`);
await force(null);
console.log(errs.size ? 'page errors: ' + [...errs].join(' | ') : 'no errors');
await close();
