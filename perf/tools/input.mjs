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
  // Phase 20 model: the target is never more than 0.12 ahead of the picture, the ends pull in
  // only inside 0.07, and anywhere between the playhead holds where it was left.
  const fail = []; const expect = (ok, what) => { if (!ok) { fail.push(what); console.log('  FAIL: ' + what); } };
  const isRest = () => page.evaluate(atRest);
  const until = async (step, max) => { let n = 0; while (n < max) { await step(); n++; await page.waitForTimeout(350); if (await isRest()) break; } return n; };
  const drag = async () => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 640, y: 700 }] });
    for (let y = 700; y >= 0; y -= 35) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 640, y }] }); await page.waitForTimeout(16); }
  };
  // a trackpad event as a real one arrives (wheelDeltaY = -3 x deltaY); the automation channel's own wheel events all look like notches
  const pad = d => page.evaluate(d => { window.dispatchEvent(new WheelEvent('wheel', { deltaY: d, deltaMode: 0, wheelDeltaY: -3 * d, cancelable: true, bubbles: true })); }, d);
  const lift = () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(600);
  await notch(3, 100, 220); await page.waitForTimeout(1500); let a = await st(); await log('3 slow notches at Observer, then pause');
  expect(a.tr && a.tr.q > 0.3 && a.tr.q < 0.7, 'three notches should leave transition 2 part way');
  await page.waitForTimeout(1500); let b = await st(); await log('  still holding after 1.5 s');
  expect(b.tr && Math.abs(b.tr.q - a.tr.q) < 0.002, 'a paused transition holds exactly where it was left');
  let n = await until(() => notch(1, -100, 220), 12); await log(`${n} notches back: home`);
  expect((await st()).act === 1 && !(await st()).tr, 'scrolling back returns to Observer');
  await page.waitForTimeout(500);
  const t0 = Date.now(); await notch(30, 100, 16); await rest(); await log(`hard flick of 30 notches: took ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  expect((await st()).act === 2, 'a hard flick crosses exactly one act');
  await page.waitForTimeout(500);
  n = await until(() => notch(1, 100, 200), 30); await rest(); await log(`${n} steady notches cross Cluster -> Experience`);
  expect((await st()).act === 3, 'notches reach Experience');
  // momentum that keeps arriving must not start the next transition
  await page.waitForTimeout(450);
  for (let i = 0; i < 160; i++) { await pad(30); await page.waitForTimeout(25); if (i === 40) await log('  trackpad stream, mid'); if (i > 60 && await isRest()) break; }
  for (let i = 0; i < 25; i++) { await pad(12); await page.waitForTimeout(30); }      // the tail runs straight on, with no gap
  await page.waitForTimeout(800); await log('trackpad stream with momentum tail (one act only)');
  expect((await st()).act === 4, 'the stream crosses one act and stops');
  await log('  momentum still arriving right after arrival: ignored?');
  expect((await st()).act === 4 && !(await st()).tr, 'leftover momentum does not start the next transition');
  await page.waitForTimeout(600);
  await notch(3, -100, 220); await page.waitForTimeout(1200); await log('scroll back from Projects (scrubs transition 4 in reverse)');
  expect(!!(await st()).tr, 'transition 4 scrubs in reverse');
  n = await until(() => notch(1, -100, 200), 30); await rest(); await log(`  ${n} more notches: back to Experience`);
  expect((await st()).act === 3, 'back at Experience');
  await page.keyboard.press('ArrowDown'); await page.waitForTimeout(3000); await log('ArrowDown: auto-play, 3 s in'); await rest(); await log('  arrived');
  await page.keyboard.press('ArrowUp'); await rest(); await log('ArrowUp: auto-play back');
  expect((await st()).act === 3, 'keys play forward and back');
  await page.keyboard.press('ArrowDown'); await rest();
  // touch: a drag scrubs; lifting the finger mid-way holds
  await drag(); await page.waitForTimeout(900); await log('touch: one full-height drag, finger still down');
  await lift(); await page.waitForTimeout(1200); a = await st(); await log('  finger up (holds mid-scene)');
  expect(a.tr && a.tr.k === 5 && a.tr.q > 0.07 && a.tr.q < 0.93, 'a lifted finger holds transition 5 mid-way');
  n = 1 + await until(async () => { await drag(); await lift(); }, 12); await rest(); await log(`  ${n} drags in all: arrives at Skills`);
  expect((await st()).act === 5, 'touch drags reach Skills');
  console.log(fail.length ? 'FAILED: ' + fail.length : 'all input checks pass');
}
console.log(errs.size ? 'ERRORS:\n' + [...errs].join('\n') : 'no errors');
await close();
