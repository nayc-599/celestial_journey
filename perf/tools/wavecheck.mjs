// Phase 58: the wave. On a first load and on a reload: when it starts after the loader has gone
// (the launch clock starts as the loader goes), how long it lasts, and how many times the hand
// goes side to side. Then a click on the astronaut at Origin plays it again.
//   node wavecheck.mjs [outdir]
import { serve } from './common.mjs';
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const out = process.argv[2] || ''; if (out) fs.mkdirSync(out, { recursive: true });
const { srv, url } = await serve();
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const errs = new Set(); page.on('pageerror', e => errs.add(e.message));
let bad = 0; const expect = (ok, msg) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + msg); };
const REC = `(() => { const rows = window.__w = []; const f = () => { const c = window.__cj; if (c && c.rig && c.rig.handR && c._launchT0) { const T = THREE, v = new T.Vector3(), r = new T.Vector3(); c.rig.handR.getWorldPosition(v); c.rig.upperArmR.getWorldPosition(r); v.sub(r); const rt = new T.Vector3(1, 0, 0).applyQuaternion(c.camera.quaternion);
  const L = c.life, sig = !!(L && L.cur && L.cur.name === 'sig'); rows.push([performance.now() - c._launchT0, c._waveW || (sig ? L.armW : 0) || 0, v.dot(rt) / (c.astro.scale.x || 1), v.y / (c.astro.scale.x || 1), c.introActive ? 1 : 0, c._loadEl ? +getComputedStyle(c._loadEl).opacity : 0]); } requestAnimationFrame(f); }; requestAnimationFrame(f); })()`;
const analyse = (rows, label) => { const on = rows.filter(r => r[1] > 0.02); if (!on.length) { expect(false, label + ': no wave'); return; }
  const t0 = on[0][0], t1 = on[on.length - 1][0], full = rows.filter(r => r[1] > 0.9);
  // side to side: turning points of the hand's sideways place while the arm is fully up
  let turns = 0, dir = 0, lastX = full[0][2], ext = lastX; for (const r of full) { const dx = r[2] - ext; if (dir >= 0 && dx < -0.03) { if (dir > 0) turns++; dir = -1; ext = r[2]; } else if (dir <= 0 && dx > 0.03) { if (dir < 0) turns++; dir = 1; ext = r[2]; } else if ((dir > 0 && r[2] > ext) || (dir < 0 && r[2] < ext)) ext = r[2]; }
  const xs = full.map(r => r[2]), sweep = Math.max(...xs) - Math.min(...xs), loaderAt = rows.find(r => r[0] >= t0), lo = loaderAt ? loaderAt[5] : 0;
  return { t0, dur: t1 - t0, waves: (turns + 1) / 2, sweep, lo, raised: Math.max(...full.map(r => r[3])) }; };
for (const label of ['first load', 'reload']) {
  if (label === 'first load') await page.goto(url + '/index.html?debug=1', { waitUntil: 'domcontentloaded' }); else await page.reload({ waitUntil: 'domcontentloaded' });
  await page.evaluate(REC);
  if (out && label === 'first load') { await page.waitForFunction(() => window.__cj && window.__cj._launchT0, null, { timeout: 120000, polling: 50 }); for (let i = 0; i < 8; i++) { await page.waitForTimeout(i === 0 ? 1150 : 300); await page.screenshot({ path: `${out}/wave-${i}.png` }); } }
  await page.waitForFunction(() => { const a = window.__cj; return a && a.scene && !a.introActive && a.ready && !a.locked; }, null, { timeout: 180000, polling: 200 });
  const rows = await page.evaluate(() => window.__w.filter(r => r[4] === 1));
  const r = analyse(rows, label); if (!r) continue;
  expect(r.t0 > 900 && r.t0 < 1150 && r.dur > 1900 && r.dur < 2400 && r.waves >= 3 && r.waves <= 4.5 && r.lo < 0.05, `${label}: the wave starts ${(r.t0 / 1000).toFixed(2)} s after the loader goes (loader opacity then ${r.lo.toFixed(2)}), lasts ${(r.dur / 1000).toFixed(2)} s, ${r.waves.toFixed(1)} waves side to side, each ${(r.sweep * 100).toFixed(0)}% of a body unit wide`);
}
// a click on the astronaut at Origin
await page.waitForTimeout(9000);
await page.evaluate(() => { window.__w.length = 0; });
const pt = await page.evaluate(() => { const c = window.__cj, v = new THREE.Vector3(); c.rig.spine.getWorldPosition(v).project(c.camera); return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (0.5 - v.y * 0.5) * innerHeight }; });
await page.mouse.move(pt.x, pt.y, { steps: 5 }); await page.waitForTimeout(400); await page.mouse.click(pt.x, pt.y); await page.waitForTimeout(3800);
{ const rows = await page.evaluate(() => window.__w); const r = analyse(rows, 'click');
  if (r) expect(r.dur > 1700 && r.dur < 2500 && r.waves >= 3 && r.waves <= 4.5, `a click on the astronaut at Origin: it waves again, ${(r.dur / 1000).toFixed(2)} s, ${r.waves.toFixed(1)} waves`); }
console.log(errs.size ? 'page errors: ' + [...errs].join(' | ') : 'no errors'); console.log(bad ? bad + ' FAIL' : 'all pass');
await browser.close(); srv.close();
