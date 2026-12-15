// Phase 45: the personality beats.
//   node beats.mjs shots <outdir>      stills of every beat (three moments each) and of the Origin wave
//   node beats.mjs slow                every beat played at 0.25x: the worst limb and body step per frame, and jumps in or out
import { open, atRest, figureBox } from './common.mjs';
import fs from 'node:fs';
const mode = process.argv[2] || 'shots', out = process.argv[3];
let BEATS = [[1, 'present', 3.4], [1, 'thumb', 2.4], [2, 'nod', 0.75], [2, 'bounce', 0.9], [6, 'salute', 2.2], [2, 'stretch', 4.1], [3, 'tap', 3.4], [2, 'tumble', 10.4], [3, 'look', 7.4], [5, 'look', 7.4], [0, 'look', 7.4]];
// Phase 50: SIG=1 plays each act's signature pose instead (stills at five moments)
const FR = process.env.SIG ? [0.15, 0.32, 0.5, 0.68, 0.85] : [0.3, 0.5, 0.72];
if (process.env.SIG) BEATS = [[0, 'sig', 2.2], [1, 'sig', 2.5], [2, 'sig', 2.4], [3, 'sig', 2.5], [4, 'sig', 2.4], [5, 'sig', 2.2], [6, 'sig', 2.5]].filter(b => !process.env.ACTS || process.env.ACTS.split(',').map(Number).includes(b[0]));
const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1&wave=1' });
const errs = new Set(); page.on('pageerror', e => errs.add(e.message));
const rest = async (ms = 500) => { await page.waitForTimeout(250); await page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 }); await page.waitForTimeout(ms); };
const goAct = async a => { const cur = await page.evaluate(() => window.__cj.act); if (cur !== a) { await page.evaluate(a => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(a); }, a); await rest(a === 5 ? 9000 : 5500); } };
const start = name => page.evaluate(name => { const c = window.__cj, L = c.life || c.lifeInit(); if (L.cur) L.cur = null; L.set = null; L.queue = { name, at: performance.now() }; L.next = performance.now() + 60000; }, name);
if (mode === 'shots') {
  fs.mkdirSync(out, { recursive: true });
  for (const [a, name, dur] of BEATS) {
    await goAct(a); await page.mouse.move(20, 700); await start(name); const t0 = Date.now();
    for (const f of FR) { await page.waitForTimeout(Math.max(0, dur * 1000 * f - (Date.now() - t0))); const b = await figureBox(page); const h = b ? Math.max(60, b.y1 - b.y0) : 200, cx = b ? (b.x0 + b.x1) / 2 : 640, cy = b ? (b.y0 + b.y1) / 2 : 360, w = Math.min(720, 2.6 * h);
      await page.screenshot({ path: `${out}/${a}-${name}-${f}.png`, clip: { x: Math.max(0, Math.min(1280 - w, cx - w / 2)), y: Math.max(0, Math.min(720 - w, cy - w / 2)), width: w, height: w } }); }
    await page.waitForTimeout(dur * 400 + 900);
  }
} else {
  for (const [a, name, dur] of BEATS) {
    await goAct(a); await page.mouse.move(20, 700); await page.waitForTimeout(600);
    const r = await page.evaluate(([name, dur]) => new Promise(res => {
      const c = window.__cj, T = THREE, L = c.life || c.lifeInit(), slots = Object.keys(c.rig).filter(k => c.rig[k] && c.rig[k].isBone), prev = {}, rows = [];
      // quarter speed: the clock the life system reads is slowed
      const pn = performance.now.bind(performance), t00 = pn(); performance.now = () => t00 + (pn() - t00) * 0.25;
      if (L.cur) L.cur = null; L.set = null; L.queue = { name, at: performance.now() }; L.next = performance.now() + 600000;
      const q = new T.Quaternion(), bq = new T.Quaternion(); let n = 0, seen = false, after = 0;
      const step = () => {
        const cur = L.cur && L.cur.name === name; if (cur) seen = true; if (seen && !cur) after++;
        let worst = 0, wk = ''; for (const k of slots) { c.rig[k].getWorldQuaternion(q); if (prev[k]) { const d = 2 * Math.acos(Math.min(1, Math.abs(q.dot(prev[k])))) * 180 / Math.PI; if (d > worst) { worst = d; wk = k; } } (prev[k] || (prev[k] = new T.Quaternion())).copy(q); }
        c.astroTumble.getWorldQuaternion(bq); const body = prev._b ? 2 * Math.acos(Math.min(1, Math.abs(bq.dot(prev._b)))) * 180 / Math.PI : 0; (prev._b || (prev._b = new T.Quaternion())).copy(bq);
        if (n++ > 2) rows.push({ w: worst, k: wk, b: body, on: cur });
        if (after > 90 || n > 60 * (dur * 4 + 8)) { performance.now = pn; return res(rows); }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }), [name, dur]);
    // a jump: a step over 3 deg/frame at quarter speed that is also over 3x both neighbours
    let jumps = 0, worst = { w: 0 }, wb = 0; for (let i = 1; i < r.length - 1; i++) { if (r[i].w > worst.w) worst = r[i]; wb = Math.max(wb, r[i].b); if (r[i].w > 3 && r[i].w > 3 * Math.max(r[i - 1].w, r[i + 1].w, 0.2)) jumps++; }
    const i0 = r.findIndex(x => x.on), i1 = r.length - 1 - [...r].reverse().findIndex(x => x.on), edge = i => Math.max(...r.slice(Math.max(0, i - 3), i + 4).map(x => x.w));
    console.log(`act ${a} ${name.padEnd(8)} ${r.filter(x => x.on).length} frames at 0.25x: worst limb step ${worst.w.toFixed(2)} deg/frame (${worst.k}), worst body step ${wb.toFixed(2)}, jumps ${jumps}; at its start ${i0 >= 0 ? edge(i0).toFixed(2) : 'never started'}, at its end ${i0 >= 0 ? edge(i1).toFixed(2) : '-'}`);
    await page.waitForTimeout(1200);
  }
}
console.log(errs.size ? 'page errors: ' + [...errs].join(' | ') : 'no errors');
await close();
