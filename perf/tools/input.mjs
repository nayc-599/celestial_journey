// Drives the transitions with real wheel, key and touch input and reports what the playhead did.
import { open, atRest } from './common.mjs';
const reduced = process.argv.includes('--reduced');
const { page, close, cdp } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' + (reduced ? '&reduced=1' : '') });
const errs = new Set();
page.on('pageerror', e => errs.add(e.message + ' @ ' + ((e.stack || '').split('\n')[1] || '').trim()));
const st = () => page.evaluate(() => { const c = window.__cj; return { act: c.act, tr: c.tr ? { k: c.tr.k, q: +c.tr.q.toFixed(3), target: +c.tr.target.toFixed(3), auto: c.tr.auto } : null, locked: c.locked }; });
const rest = async () => { await page.waitForTimeout(250); await page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 }); await page.waitForTimeout(500); };
const log = async label => console.log(label.padEnd(58), JSON.stringify(await st()));
await page.mouse.move(640, 360);
const notch = async (n, dy = 100, gap = 60) => { for (let i = 0; i < n; i++) { await page.mouse.wheel(0, dy); await page.waitForTimeout(gap); } };
// Origin -> Observer keeps its own transition
await notch(1); await rest(); await log('wheel at Origin (old transition)');
if (reduced) {
  await page.waitForTimeout(600); await notch(1); await page.waitForTimeout(1500); await rest(); await log('reduced motion: one notch at Observer');
  await page.waitForTimeout(600); await notch(1); await page.waitForTimeout(1500); await rest(); await log('reduced motion: one notch at Cluster');
  await page.waitForTimeout(600); await notch(1, -100); await page.waitForTimeout(1500); await rest(); await log('reduced motion: one notch back');
} else {
  await page.waitForTimeout(600);
  await notch(3); await page.waitForTimeout(1500); await log('3 notches at Observer, then pause (should hold ~0.43)');
  await page.waitForTimeout(1500); await log('  still holding after 1.5 s');
  await notch(1, -100); await notch(1, -100); await page.waitForTimeout(2500); await log('2 notches back (below 0.2: glides to 0)'); await rest(); await log('  at rest');
  await page.waitForTimeout(500);
  const t0 = Date.now(); await notch(30, 100, 16); await rest(); await log(`hard flick of 30 notches: took ${((Date.now() - t0) / 1000).toFixed(1)} s (cap 6/1.6 = 3.75 s min)`);
  await page.waitForTimeout(500);
  await notch(7); await rest(); await log('7 notches at Cluster');
  // momentum that keeps arriving must not start the next transition
  await page.waitForTimeout(450);
  for (let i = 0; i < 80; i++) { await page.mouse.wheel(0, 30); await page.waitForTimeout(30); if (i === 40) await log('  trackpad stream, mid'); }
  await rest(); await log('trackpad stream of 2400 px with momentum tail (one act only)');
  for (let i = 0; i < 25; i++) { await page.mouse.wheel(0, 12); await page.waitForTimeout(40); } await page.waitForTimeout(800); await log('  momentum still arriving right after arrival: ignored?');
  await page.waitForTimeout(600);
  await notch(4, -100); await page.waitForTimeout(1200); await log('scroll back from Projects (scrubs transition 4 in reverse)');
  await notch(4, -100); await rest(); await log('  on back to Experience');
  await page.keyboard.press('ArrowDown'); await page.waitForTimeout(3000); await log('ArrowDown: auto-play, 3 s in'); await rest(); await log('  arrived');
  await page.keyboard.press('ArrowUp'); await rest(); await log('ArrowUp: auto-play back');
  // touch drag: one full-height drag is about half a transition
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 640, y: 700 }] });
  for (let y = 700; y >= 0; y -= 35) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 640, y }] }); await page.waitForTimeout(16); }
  await page.waitForTimeout(900); await log('touch: one full-height drag, finger still down');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(1200); await log('  finger up (holds mid-scene)');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 640, y: 700 }] });
  for (let y = 700; y >= 0; y -= 35) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 640, y }] }); await page.waitForTimeout(16); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(1500); await log('  second drag (transition 5 takes more scroll since Phase 13)');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 640, y: 700 }] });
  for (let y = 700; y >= 0; y -= 35) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 640, y }] }); await page.waitForTimeout(16); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await rest(); await log('  third drag: arrives');
}
console.log(errs.size ? 'ERRORS:\n' + [...errs].join('\n') : 'no errors');
await close();
