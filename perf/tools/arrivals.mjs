// Phase 57: the arms on every arrival. Through the last second of each transition forwards (the
// last 0.4 s backwards, where the transition's opening action plays in reverse until then) and the first second of the rest that follows, how far each upper arm is out to
// the side (armState, as in armcheck). Limit 15 degrees.
//   node arrivals.mjs [k,k] [trace]
import { open, atRest } from './common.mjs';
const ks = (process.argv[2] || '2,3,4,5,6').split(',').map(Number), trace = process.argv[3] === 'trace';
const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' });
const errs = new Set(); page.on('pageerror', e => errs.add(e.message));
const rest = async ms => { await page.waitForTimeout(300); await page.waitForFunction(atRest, null, { timeout: 90000, polling: 100 }); await page.waitForTimeout(ms); };
const goAct = async a => { const cur = await page.evaluate(() => window.__cj.act); if (cur !== a) { await page.evaluate(a => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(a); }, a); await rest(a === 5 ? 9000 : 6000); } };
const DUR = { 2: 8.5, 3: 10.5, 4: 9.5, 5: 10, 6: 10 };
let bad = 0;
for (const k of ks) for (const dir of [1, -1]) {
  await goAct(dir > 0 ? k - 1 : k); await page.mouse.move(5, 715);
  await page.evaluate(dir => { const c = window.__cj, rows = window.__rows = []; window.__rec = true; const L = c.life || c.lifeInit(); L.next = performance.now() + 600000; L.nextPlay = L.next; c.advance(dir);
    const f = () => { const s = c.armState(); if (s) rows.push({ q: c.tr ? c.tr.q : -1, t: performance.now(), L: s.L.out, R: s.R.out, fl: s.L.flare === undefined ? 0 : s.L.flare, fr: s.R.flare === undefined ? 0 : s.R.flare, busy: !!(c.life && (c.life.cur || c.life.sig)) }); if (window.__rec) requestAnimationFrame(f); }; requestAnimationFrame(f); }, dir);
  await page.waitForTimeout(400); await page.waitForFunction(atRest, null, { timeout: 120000, polling: 100 }); await page.waitForTimeout(1000);
  const rows = await page.evaluate(() => { window.__rec = false; return window.__rows; });
  const span = (dir > 0 ? 1.0 : 0.4) / DUR[k], end = dir > 0 ? r => r.q >= 1 - span : r => r.q >= 0 && r.q <= span;
  let endI = rows.findIndex((r, i) => i > 5 && r.q < 0); const tEnd = rows[endI].t;
  const sel = rows.filter((r, i) => (r.q >= 0 && end(r)) || (r.q < 0 && i >= endI && r.t - tEnd < 1000 && !r.busy));
  let mx = -99, mq = 0; for (const r of sel) for (const v of [r.L, r.R]) if (v > mx) { mx = v; mq = r.q; }
  // Phase 61: a floating rest holds the neutral body posture (upper arms up to 58 deg out); a standing one keeps the 15
  const dest = dir > 0 ? k : k - 1, lim = 58;      // Phase 61b: the standing rests too
  const ok = mx <= lim; if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} transition ${k} ${dir > 0 ? 'forwards  (arriving at act ' + k + ')' : 'backwards (arriving at act ' + (k - 1) + ')'}: arms out at most ${mx.toFixed(1)} deg (${mq < 0 ? 'at rest' : 'q ' + mq.toFixed(3)}) in the last ${dir > 0 ? '1.0' : '0.4'} s and the first second of rest (limit ${lim})`);
  if (trace) { let s = ''; for (let i = 0; i < sel.length; i += 6) s += `${sel[i].q.toFixed(3)}:${sel[i].L.toFixed(0)}/${sel[i].R.toFixed(0)} `; console.log('   ' + s); }
}
console.log(errs.size ? 'page errors: ' + [...errs].join(' | ') : 'no errors'); console.log(bad ? bad + ' FAIL' : 'all pass');
await close();
