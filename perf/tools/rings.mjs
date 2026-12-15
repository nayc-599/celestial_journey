// Phase 51: the tunnel's rings during transition 3. How many are lit at each moment, how many
// of those are behind the astronaut, and when the last one goes out (the timeline's line
// starts at q 0.65).
//   node rings.mjs
import { open, atRest } from './common.mjs';
const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' });
const errs = new Set(); page.on('pageerror', e => errs.add(e.message));
await page.waitForTimeout(250); await page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 });
await page.evaluate(() => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(2); });
await page.waitForTimeout(400); await page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 }); await page.waitForTimeout(5000);
const rows = await page.evaluate(() => new Promise(res => { const c = window.__cj, T = THREE, rows = [], v = new T.Vector3(); c.advance(1);
  const f = () => { const tr = c.tr; if (tr && tr.k === 3 && tr.tun) { const A = c.tunU.uA.value, Tn = tr.tun; let lit = 0, behind = 0, far = 0, mx = 0;
      for (let k = Tn.n0; k < A.length && Tn.cen[k]; k++) { if (A[k] > 0.02) { lit++; const p = v.copy(c.astro.position).sub(Tn.cen[k]).dot(Tn.ax[k]); if (p > 7.5) behind++; if (p < -60) far++; } mx = Math.max(mx, A[k]); }
      let lit0 = 0; for (let k = 0; k < Tn.n0; k++) if (A[k] > 0.02) lit0++;
      rows.push([tr.q, lit + lit0, behind, mx, lit0]); }
    if (c.tr || rows.length < 5) requestAnimationFrame(f); else res(rows); }; f(); }));
let last = 0, worstBehind = 0, peak = 0; for (const r of rows) { if (r[1] > 0) last = r[0]; worstBehind = Math.max(worstBehind, r[2]); peak = Math.max(peak, r[1]); }
for (const q of [0.2, 0.3, 0.4, 0.45, 0.5, 0.55, 0.58, 0.6, 0.62, 0.63, 0.64, 0.65]) { const r = rows.find(r => r[0] >= q); if (r) console.log(`q ${r[0].toFixed(3)}: ${r[1]} rings lit (${r[4]} of them in the straight), ${r[2]} still lit more than 7.5 units behind the astronaut, brightest ${r[3].toFixed(2)}`); }
console.log(`most rings lit at once ${peak}; rings lit behind the astronaut after their fade: ${worstBehind}; last ring out at q ${last.toFixed(3)} (line starts at 0.650) ${last < 0.65 && worstBehind === 0 ? 'ok' : 'FAIL'}`);
console.log(errs.size ? 'page errors: ' + [...errs].join(' | ') : 'no errors');
await close();
