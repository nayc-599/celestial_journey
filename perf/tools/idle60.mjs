// Phase 61b: a minute of idle at every rest with the behaviours coming as fast as the scheduler
// allows (its waits shortened, as in lifecheck). Every frame, each arm: is the forearm more than
// 25 deg outward, or the hand further from the body's midline than its elbow. Flagged frames are
// listed by what was playing. Also the elbow gap and the sleeve clearance over the minute.
//   node idle60.mjs [acts] [seconds]      SHEET=<dir>: 12 stills, one every 5 s, at each act named
import fs from 'node:fs';
import { open, atRest } from './common.mjs';
const acts = (process.argv[2] || '0,1,2,3,4,5,6').split(',').map(Number), secs = +(process.argv[3] || 60), sheet = process.env.SHEET || '';
if (sheet) fs.mkdirSync(sheet, { recursive: true });
const NAMES = ['origin', 'about', 'cluster', 'experience', 'projects', 'skills', 'contact'];
const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' });
const errs = new Set(); page.on('pageerror', e => errs.add(e.message));
let bad = 0;
for (const a of acts) {
  await page.evaluate(a => { const c = window.__cj; c.collected = c.collected.map(() => true); if (c.act !== a) c.jumpTo(a); }, a);
  await page.waitForTimeout(400); await page.waitForFunction(atRest, null, { timeout: 90000, polling: 100 }); await page.waitForTimeout(a === 5 ? 9000 : 6000);
  await page.mouse.move(640, 715);
  await page.evaluate(() => { const c = window.__cj, rows = window.__rows = []; window.__rec = true; const L = c.life || c.lifeInit(); L.next = performance.now() + 500;
    window.__iv = setInterval(() => { if (!L.cur && L.next > performance.now() + 600) L.next = performance.now() + 500; }, 100);
    const f = () => { const s = c.armState(); if (s && !c.tr) { const cur = L.cur || L.sig; rows.push({ t: performance.now(), n: cur ? (cur.name || 'pose') : (L.mlook > 0.01 ? 'mlook' : ''), L: [s.L.flare, s.L.handOut, s.L.gap, s.L.clear], R: [s.R.flare, s.R.handOut, s.R.gap, s.R.clear] }); }
      if (window.__rec) requestAnimationFrame(f); }; requestAnimationFrame(f); });
  for (let i = 0; i < 12; i++) { await page.waitForTimeout(secs * 1000 / 12 - (sheet ? 120 : 0)); if (sheet) await page.screenshot({ path: `${sheet}/${NAMES[a]}-${String(i + 1).padStart(2, '0')}.png` }); }
  const rows = await page.evaluate(() => { window.__rec = false; clearInterval(window.__iv); return window.__rows; });
  const cm = await page.evaluate(() => { const c = window.__cj; return (c._arm ? c._arm.cm : 1 / 180) ; });
  const by = {}, seen = new Set(); let fl = 0, ho = 0, wf = -99, wh = -99, gap = 99, clr = 99;
  for (const r of rows) { seen.add(r.n || 'rest'); for (const k of ['L', 'R']) { const v = r[k], f = v[0] > 25, h = v[1] > 0; if (f) fl++; if (h) ho++; wf = Math.max(wf, v[0]); wh = Math.max(wh, v[1]);
      if (!r.n) { gap = Math.min(gap, v[2]); } clr = Math.min(clr, v[3]);
      { const b = by[r.n || 'rest'] || (by[r.n || 'rest'] = { n: 0, f: -99, h: -99, c: 99, all: 0 }); b.all++; b.c = Math.min(b.c, v[3]); if (f || h) b.n++; b.f = Math.max(b.f, v[0]); b.h = Math.max(b.h, v[1]); } } }
  const ok = !fl && !ho; if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FLAG'} act ${a} ${NAMES[a]}: ${rows.length} frames over ${secs} s (${[...seen].join(', ')}); forearm at most ${wf.toFixed(0)} deg outward (limit 25; ${fl} arm-frames over); hand at most ${(wh / cm / (rows.sc || 1)).toFixed(1)} cm further out than its elbow (${ho} arm-frames; negative: nearer the midline); elbow gap at rest at least ${gap.toFixed(1)} cm; clearance at least ${clr.toFixed(1)} cm`);
  for (const n in by) console.log(`       ${n}: ${by[n].n} of ${by[n].all} arm-frames flagged; forearm up to ${by[n].f.toFixed(0)} deg out, hand ${(by[n].h / cm).toFixed(1)} cm outside its elbow at most; clearance at least ${by[n].c.toFixed(1)} cm`);
}
console.log(errs.size ? 'page errors: ' + [...errs].join(' | ') : 'no page errors'); console.log(bad ? bad + ' rests with flagged frames' : 'no frame flagged');
await close();
