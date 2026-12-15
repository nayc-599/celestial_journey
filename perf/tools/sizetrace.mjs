// Phase 53: the astronaut's size through each transition, forwards and backwards. Reports the
// largest change of its scale in one frame, and the step in scale and in position on screen
// between the last frame of the transition and the rest that follows it.
//   node sizetrace.mjs [k,k] [WxH]
import { open, atRest } from './common.mjs';
const ks = (process.argv[2] || '2,3,4,5,6').split(',').map(Number), [w, h] = (process.argv[3] || '1280x720').split('x').map(Number);
const { page, close } = await open({ width: w, height: h, dpr: 1, query: 'debug=1' });
const errs = new Set(); page.on('pageerror', e => errs.add(e.message));
const rest = async ms => { await page.waitForTimeout(300); await page.waitForFunction(atRest, null, { timeout: 90000, polling: 100 }); await page.waitForTimeout(ms); };
const goAct = async a => { const cur = await page.evaluate(() => window.__cj.act); if (cur !== a) { await page.evaluate(a => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(a); }, a); await rest(a === 5 ? 9000 : 6000); } };
let bad = 0;
const run = async dir => {
  await page.evaluate(dir => { const c = window.__cj, T = THREE, rows = window.__rows = [], v = new T.Vector3(); window.__rec = true;
    const snap = () => { v.copy(c.astro.position).project(c.camera); const d = c.astro.position.distanceTo(c.camera.position); return { q: c.tr ? c.tr.q : -1, s: c.astro.scale.x, px: c.astro.scale.x / d, x: v.x, y: v.y, fp: c._fpW || 0 }; };
    rows.push(snap()); c.advance(dir);
    const f = () => { rows.push(snap()); if (window.__rec) requestAnimationFrame(f); }; requestAnimationFrame(f); }, dir);
  await page.waitForTimeout(400); await page.waitForFunction(atRest, null, { timeout: 120000, polling: 100 }); await page.waitForTimeout(1500);
  return page.evaluate(() => { window.__rec = false; return window.__rows; });
};
for (const k of ks) for (const dir of [1, -1]) {
  await goAct(dir > 0 ? k - 1 : k); await page.mouse.move(5, h - 5);
  await page.evaluate(() => { const c = window.__cj, L = c.life || c.lifeInit(); L.next = performance.now() + 600000; L.nextPlay = L.next; });
  const rows = await run(dir);
  let worst = 0, wq = 0, worstPx = 0, wpq = 0, endI = -1;
  for (let i = 1; i < rows.length; i++) { const a = rows[i - 1], b = rows[i]; const ds = Math.abs(Math.log(b.s / a.s)); if (ds > worst) { worst = ds; wq = b.q; }
    const dp = Math.abs(Math.log(b.px / a.px)); if (b.fp < 0.01 && a.fp < 0.01 && dp > worstPx) { worstPx = dp; wpq = b.q; }
    if (a.q >= 0 && b.q < 0 && endI < 0 && i > 5) endI = i; }
  const first = rows[0], st = rows[1], e0 = rows[endI - 1], e1 = rows[endI], eN = rows[rows.length - 1];
  const stepS = Math.abs(e1.s / e0.s - 1) * 100, stepP = Math.hypot((e1.x - e0.x) * w / 2, (e1.y - e0.y) * h / 2), drift = Math.hypot((eN.x - e0.x) * w / 2, (eN.y - e0.y) * h / 2), driftS = Math.abs(eN.s / e0.s - 1) * 100;
  const ok = worst < 0.035 && stepS < 1 && stepP < 6 && driftS < 2; if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} transition ${k} ${dir > 0 ? 'forwards ' : 'backwards'}: scale ${first.s.toFixed(2)} to ${eN.s.toFixed(2)}; largest change in one frame: scale ${(100 * (Math.exp(worst) - 1)).toFixed(2)}% (q ${wq.toFixed(3)}), size on screen ${(100 * (Math.exp(worstPx) - 1)).toFixed(2)}% (q ${wpq.toFixed(3)}); at the end: scale steps ${stepS.toFixed(2)}%, the figure moves ${stepP.toFixed(1)} px in that frame, ${drift.toFixed(1)} px and ${driftS.toFixed(2)}% over the next 1.5 s`);
}
console.log(errs.size ? 'page errors: ' + [...errs].join(' | ') : 'no errors'); console.log(bad ? bad + ' FAIL' : 'all pass');
await close();
