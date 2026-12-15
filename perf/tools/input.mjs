// Drives the transitions with real wheel, key and touch input and reports what the playhead did.
// Phase 37 model: one gesture starts a transition and it plays by itself; scrolling on boosts
// it, scrolling back reverses it; only the haul of transition 5 is scroll-driven.
import { open, atRest } from './common.mjs';
const reduced = process.argv.includes('--reduced');
const { page, close, cdp } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' + (reduced ? '&reduced=1' : ''), haul: 'scroll' });
const errs = new Set();
page.on('pageerror', e => errs.add(e.message + ' @ ' + ((e.stack || '').split('\n')[1] || '').trim()));
const st = () => page.evaluate(() => { const c = window.__cj, t = c.tr; return { act: c.act, tr: t ? { k: t.k, q: +t.q.toFixed(3), target: +t.target.toFixed(3), auto: t.auto, boost: +t.boost.toFixed(2), haul: !!t.haul, nudge: !!t.nudge } : null, locked: c.locked, cue: c._cueOn === '1' }; });
const rest = async () => { await page.waitForTimeout(250); await page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 }); await page.waitForTimeout(500); };
const log = async label => console.log(label.padEnd(64), JSON.stringify(await st()));
await page.mouse.move(640, 360);
const notch = async (n, dy = 100, gap = 60) => { for (let i = 0; i < n; i++) { await page.mouse.wheel(0, dy); await page.waitForTimeout(gap); } };
// Origin -> Observer keeps its own transition
await notch(1); await rest(); await log('wheel at Origin (old transition)');
if (reduced) {
  await page.waitForTimeout(600); await notch(1); await page.waitForTimeout(1500); await rest(); await log('reduced motion: one notch at Observer');
  await page.waitForTimeout(600); await notch(1); await page.waitForTimeout(1500); await rest(); await log('reduced motion: one notch at Cluster');
  await page.waitForTimeout(600); await notch(1, -100); await page.waitForTimeout(1500); await rest(); await log('reduced motion: one notch back');
} else {
  const fail = []; const expect = (ok, what) => { if (!ok) { fail.push(what); console.log('  FAIL: ' + what); } };
  const isRest = () => page.evaluate(`(() => { const a = window.__cj; return !a.nav && !a.jumping && !a.tr && !a.locked && a.ready && !a._nebPend; })()`);
  // a trackpad event as a real one arrives (wheelDeltaY = -3 x deltaY)
  const pad = d => page.evaluate(d => { window.dispatchEvent(new WheelEvent('wheel', { deltaY: d, deltaMode: 0, wheelDeltaY: -3 * d, cancelable: true, bubbles: true })); }, d);
  const drag = async (dy, lift = true) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 640, y: 600 }] });
    for (let i = 1; i <= 18; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 640, y: 600 - dy * i / 18 }] }); await page.waitForTimeout(16); }
    if (lift) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  let a, b;
  // the cue
  await page.waitForTimeout(2600); a = await st(); await log('2.6 s at Observer: the scroll cue');
  expect(a.cue, 'the scroll cue is showing after 2 s at rest');
  // 1. small travel does not start anything; one notch does, and it plays to the end by itself
  await pad(12); await page.waitForTimeout(30); await pad(12); await page.waitForTimeout(400); a = await st(); await log('24 px of trackpad travel');
  expect(!a.tr && a.act === 1, 'less than 40 px starts nothing');
  await page.waitForTimeout(300);
  const t0 = Date.now(); await notch(1); await page.waitForTimeout(700); a = await st(); await log('one notch at Observer, 0.7 s in');
  expect(a.tr && a.tr.k === 2 && a.tr.auto === 1 && a.tr.q > 0.05, 'one notch starts transition 2 and it is playing');
  expect(!a.cue, 'the cue is gone once it starts');
  await page.waitForTimeout(1500); b = await st(); await log('  2.2 s in, no more input');
  expect(b.tr && b.tr.q > a.tr.q + 0.15, 'it keeps playing with no further input');
  await rest(); const tA = (Date.now() - t0) / 1000; await log(`  arrived after ${tA.toFixed(1)} s`);
  expect((await st()).act === 2, 'it arrives at the Cluster');
  expect(tA > 8.0 && tA < 11.0, 'an unboosted transition 2 takes about its auto-play 8.5 s');
  // 2. boost: scrolling on while it plays
  await page.waitForTimeout(300);
  // (one unbroken trackpad stream, sent inside the page: it starts transition 3, boosts it all the
  // way, and keeps arriving for 0.6 s after the arrival)
  const t1 = Date.now();
  const r = await page.evaluate(() => new Promise(done => { const c = window.__cj; let maxB = 0, after = 0, seen = false, arrived = false;
    const iv = setInterval(() => { window.dispatchEvent(new WheelEvent('wheel', { deltaY: 30, deltaMode: 0, wheelDeltaY: -90, cancelable: true, bubbles: true }));
      if (c.tr && !arrived) { seen = true; maxB = Math.max(maxB, c.tr.boost); } else if (seen) { arrived = true; if (++after > 24) { clearInterval(iv); done({ maxB: +maxB.toFixed(2), act: c.act, tr: !!c.tr }); } } }, 25); }));
  const tB = (Date.now() - t1) / 1000 - 0.6; console.log(`a continuous stream through transition 3: ${tB.toFixed(1)} s (auto-play 10.5 s)`.padEnd(64), JSON.stringify(r));
  expect(r.maxB > 1.5 && r.maxB <= 2.2, 'forward scrolling boosts, never past 2.2x');
  expect(tB < 8.5, 'the boosted run is clearly shorter than auto-play');
  expect(r.act === 3 && !r.tr, 'the gesture that was running at the arrival starts nothing, and exactly one act is crossed');
  await rest();
  await pad(10); await page.waitForTimeout(200); await notch(1); await page.waitForTimeout(500); a = await st(); await log('a new gesture 200 ms after a stray delta');
  expect(a.tr && a.tr.k === 4, 'a new gesture is accepted as soon as the old one has ended (no 400 ms gate)');
  // 3. reverse and forward again
  await page.waitForTimeout(1500); a = await st();
  await notch(1, -100); await page.waitForTimeout(900); b = await st(); await log('one notch back while transition 4 plays');
  expect(b.tr && b.tr.auto === -1 && b.tr.q < a.tr.q, 'a backward gesture reverses the playhead');
  await notch(1, 100); await page.waitForTimeout(900); a = await st(); await log('  one notch forward again');
  expect(a.tr && a.tr.auto === 1, 'forward again plays forward');
  await notch(1, -100); await rest(); await log('  one notch back, left alone: plays home');
  expect((await st()).act === 3, 'reversed and left alone it returns to the previous act');
  // 4. keys and NEXT start it the same way
  await page.keyboard.press('ArrowDown'); await page.waitForTimeout(2500); a = await st(); await log('ArrowDown: 2.5 s in'); expect(a.tr && a.tr.auto === 1, 'ArrowDown starts auto-play');
  await rest(); expect((await st()).act === 4, 'ArrowDown arrives at Projects');
  await page.keyboard.press('ArrowUp'); await rest(); await log('ArrowUp: back'); expect((await st()).act === 3, 'ArrowUp plays back');
  await page.click('#nextRef'); await page.waitForTimeout(1200); a = await st(); await log('NEXT clicked'); expect(a.tr && a.tr.k === 4 && a.tr.auto === 1, 'NEXT starts it the same way');
  await rest();
  // 5. the haul: plays to the haul by itself, then waits for pulls
  await page.waitForTimeout(300); await notch(1); await page.waitForTimeout(3500); a = await st(); await log('one notch at Projects, 3.5 s in');
  expect(a.tr && a.tr.k === 5 && a.tr.haul && Math.abs(a.tr.q - 0.17) < 0.01, 'transition 5 plays to the start of the haul and waits');
  await page.waitForTimeout(2800); b = await st(); await log('  2.8 s more without input');
  expect(b.tr && b.tr.nudge && Math.abs(b.tr.q - a.tr.q) < 0.003, 'SCROLL TO PULL pulses after 2.5 s; the playhead has not moved');
  await notch(2, 100, 120); await page.waitForTimeout(900); a = await st(); await log('  two notches');
  expect(a.tr && Math.abs(a.tr.q - b.tr.q - 0.73 / 6) < 0.035, 'two notches are about one pull (0.122 of the transition)');
  await drag(380); await page.waitForTimeout(900); b = await st(); await log('  one touch swipe');
  expect(b.tr && b.tr.q - a.tr.q > 0.06 && b.tr.q - a.tr.q < 0.2, 'a swipe is about one pull');
  await page.waitForTimeout(6300); a = await st(); await log('  6.3 s without input');
  expect(a.tr && a.tr.q > b.tr.q + 0.004, 'after 6 s it pulls slowly on its own');
  let n = 0; while (n < 20 && (await st()).tr && (await st()).tr.haul) { await notch(2, 100, 120); await page.waitForTimeout(500); n++; }
  await log(`  ${n} more double notches: out of the haul`);
  await rest(); expect((await st()).act === 5, 'after the haul it plays on to Skills by itself');
  // 6. transition 6 still waits for the hold
  await page.waitForTimeout(600); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(300);
  await notch(1); await page.waitForTimeout(600);
  for (let i = 0; i < 40 && !((await st()).tr); i++) await page.waitForTimeout(150);
  await page.waitForTimeout(3200); a = await page.evaluate(() => { const t = window.__cj.tr; return t ? { k: t.k, q: +t.q.toFixed(3), auto: t.auto } : null; }); console.log('at the charge of transition 6'.padEnd(64), JSON.stringify(a));
  expect(a && a.k === 6 && a.auto === 0 && Math.abs(a.q - 0.12) < 0.01, 'transition 6 waits at the charge');
  await page.keyboard.down(' '); await page.waitForTimeout(1800); await page.keyboard.up(' '); await rest(); await log('  held Space: sent');
  expect((await st()).act === 6, 'the hold sends it on to Contact');
  console.log(fail.length ? 'FAILED: ' + fail.length : 'all input checks pass');
}
console.log(errs.size ? 'ERRORS:\n' + [...errs].join('\n') : 'no errors');
await close();
