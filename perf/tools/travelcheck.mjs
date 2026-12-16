// Phase 61b: the arms on every frame of travel. Each transition forwards and backwards, and the
// moon shot (the page's opening: standing, the wave, the launch). On every frame, for each arm:
// the elbow's gap to the torso (12 cm or more), the forearm forward of the shoulder line and no
// more than 20 deg outward, and the sleeve clearance (never under -4.5 cm). The first three are
// read where no action has that arm (the page says which frames those are: a reach, the push,
// the haul, the stroke, the brake, the wave); the clearance is read on every frame.
//   node travelcheck.mjs [k,k|moon] [trace]
import { open, atRest, serve } from './common.mjs';
import { chromium } from 'playwright-core';
const arg = process.argv[2] || '2,3,4,5,6,moon', trace = process.argv[3] === 'trace';
const ks = arg.split(',').filter(x => x !== 'moon').map(Number), moon = arg.split(',').includes('moon');
const DUR = { 2: 8.5, 3: 10.5, 4: 9.5, 5: 10, 6: 10 };
let bad = 0;
const REC = `(() => { const c = window.__cj, rows = window.__rows = []; window.__rec = true;
  const f = () => { const s = c.rig && c.armState && c.armState(); if (s) { const tr = c.tr, intro = c.introActive;
      rows.push({ q: tr ? tr.q : -1, t: performance.now(), intro: intro ? 1 : 0, aL: tr ? (c._armActL || 0) : 0, aR: tr ? (c._armActR || 0) : (intro ? (c._waveW || 0) : 0),
        busy: !!(c.life && (c.life.cur || c.life.sig)), L: [s.L.gap, s.L.fFwd, s.L.flare, s.L.clear, s.L.handIn, s.L.out, s.L.at], R: [s.R.gap, s.R.fFwd, s.R.flare, s.R.clear, s.R.handIn, s.R.out, s.R.at] }); }
    if (window.__rec) requestAnimationFrame(f); }; requestAnimationFrame(f); })()`;
function report(name, rows, where) {
  let n = 0, base = 0, gap = [99, 0, ''], fw = [99, 0, ''], fl = [-99, 0, ''], cl = [99, 0, ''], fails = { gap: 0, fwd: 0, flare: 0, clear: 0 };
  for (const r of rows) for (const k of ['L', 'R']) {
    const v = r[k], act = r['a' + k] > 0.03; n++;
    if (v[3] < cl[0]) cl = [v[3], r, k]; if (v[3] < -4.5) fails.clear++;
    if (act) continue; base++;
    if (v[0] < gap[0]) gap = [v[0], r, k]; if (v[0] < 12) fails.gap++;
    if (v[1] < fw[0]) fw = [v[1], r, k]; if (v[1] <= 0) fails.fwd++;
    if (v[2] > fl[0]) fl = [v[2], r, k]; if (v[2] > 20) fails.flare++;
  }
  const ok = !fails.gap && !fails.fwd && !fails.flare && !fails.clear; if (!ok) bad++;
  const at = a => `${a[2]} at ${where(a[1])}`;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${rows.length} frames, ${base} of ${n} arm-frames with no action on the arm; elbow gap at least ${gap[0].toFixed(1)} cm (${at(gap)}; 12 or more; ${fails.gap} under); forearm at least ${fw[0].toFixed(0)} deg forward (${at(fw)}; ${fails.fwd} not forward); at most ${fl[0].toFixed(0)} deg outward (${at(fl)}; limit 20; ${fails.flare} over); clearance on every frame at least ${cl[0].toFixed(1)} cm (${cl[1] ? cl[1][cl[2]][6] + ', ' : ''}${at(cl)}; limit -4.5; ${fails.clear} under)`);
  if (trace) { let s = ''; const st = Math.max(1, Math.floor(rows.length / 60)); for (let i = 0; i < rows.length; i += st) { const r = rows[i]; s += `${where(r)}: gap ${r.L[0].toFixed(0)}/${r.R[0].toFixed(0)} fw ${r.L[1].toFixed(0)}/${r.R[1].toFixed(0)} fl ${r.L[2].toFixed(0)}/${r.R[2].toFixed(0)} cl ${r.L[3].toFixed(0)}${r.L[6][0]}/${r.R[3].toFixed(0)}${r.R[6][0]} act ${r.aL.toFixed(1)}/${r.aR.toFixed(1)}\n   `; } console.log('   ' + s); }
}
if (ks.length) {
  const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' });
  const errs = new Set(); page.on('pageerror', e => errs.add(e.message));
  const rest = async ms => { await page.waitForTimeout(300); await page.waitForFunction(atRest, null, { timeout: 90000, polling: 100 }); await page.waitForTimeout(ms); };
  const goAct = async a => { const cur = await page.evaluate(() => window.__cj.act); if (cur !== a) { await page.evaluate(a => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(a); }, a); await rest(a === 5 ? 9000 : 6000); } };
  for (const k of ks) for (const dir of [1, -1]) {
    await goAct(dir > 0 ? k - 1 : k); await page.mouse.move(5, 715);
    await page.evaluate(() => { const c = window.__cj, L = c.life || c.lifeInit(); L.next = performance.now() + 600000; L.nextPlay = L.next; });
    await page.waitForFunction(() => { const L = window.__cj.life; return !(L && (L.cur || L.sig)); }, null, { timeout: 30000, polling: 100 }).catch(() => {});
    await page.evaluate(REC); await page.evaluate(dir => window.__cj.advance(dir), dir);
    await page.waitForTimeout(400); await page.waitForFunction(atRest, null, { timeout: 120000, polling: 100 }); await page.waitForTimeout(500);
    const rows = (await page.evaluate(() => { window.__rec = false; return window.__rows; })).filter(r => r.q >= 0);
    report(`transition ${k} ${dir > 0 ? 'forwards ' : 'backwards'}`, rows, r => 'q ' + r.q.toFixed(3));
  }
  console.log(errs.size ? 'page errors: ' + [...errs].join(' | ') : 'no page errors');
  await close();
}
if (moon) {
  const { srv, url } = await serve();
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  await page.goto(`${url}/index.html?debug=1`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => { const c = window.__cj; return c && c.rig && c._launchT0; }, null, { timeout: 120000, polling: 16 });
  const t0 = await page.evaluate(() => window.__cj._launchT0); await page.evaluate(REC);
  await page.waitForFunction(() => !window.__cj.introActive, null, { timeout: 60000, polling: 50 }); await page.waitForTimeout(1500);
  const rows = await page.evaluate(() => { window.__rec = false; return window.__rows; });
  report('the moon shot (standing, the wave, the launch, 1.5 s into Origin)', rows, r => ((r.t - t0) / 1000).toFixed(2) + ' s');
  await browser.close(); srv.close();
}
console.log(bad ? bad + ' FAIL' : 'all pass');
