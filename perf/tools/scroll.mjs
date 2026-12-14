// Scroll feel: drives transitions 3, 5 and 6 with four kinds of input and logs every input event
// against the target progress, the rendered progress and the frame time.
//   node scroll.mjs <label> [--k=3,5,6] [--throttle=4]
// Writes perf/data/scroll-<label>.json (raw logs) and prints one summary row per run.
import { open, atRest } from './common.mjs';
import fs from 'node:fs';
const label = process.argv[2] || 'run';
const arg = n => (process.argv.find(a => a.startsWith('--' + n + '=')) || '=').split('=')[1];
const KS = (arg('k') || '3,5,6').split(',').map(Number);
const throttle = +(arg('throttle') || 0);
const { page, close, cdp } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1', throttle });
const errs = new Set();
page.on('pageerror', e => errs.add(e.message));
const rest = async () => { await page.waitForTimeout(250); await page.waitForFunction(atRest, null, { timeout: 90000, polling: 100 }); await page.waitForTimeout(700); };
await page.mouse.move(640, 360);

// events are sent on a real clock: [ms offset, deltaY]
const play = async (evs, send) => {
  const t0 = Date.now();
  for (const [t, d] of evs) {
    const w = t - (Date.now() - t0); if (w > 1) await page.waitForTimeout(w);
    await send(d);
  }
};
const wheel = d => page.mouse.wheel(0, d);
// Trackpad streams are dispatched inside the page on its own timer: the automation channel
// cannot send them at 60 Hz, and it stamps every event with a wheel-notch legacy delta. A real
// trackpad reports wheelDeltaY = -3 x deltaY, which is what these carry.
const stream = evs => page.evaluate(evs => new Promise(done => {
  const t0 = performance.now(); let i = 0;
  const go = () => {
    const t = performance.now() - t0;
    while (i < evs.length && evs[i][0] <= t) { const d = evs[i++][1]; window.dispatchEvent(new WheelEvent('wheel', { deltaY: d, deltaMode: 0, wheelDeltaY: -3 * d, cancelable: true, bubbles: true })); }
    if (i < evs.length) setTimeout(go, Math.max(0, evs[i][0] - (performance.now() - t0))); else done();
  };
  go();
}), evs);
const INPUTS = {
  // a notched mouse wheel: 100 px per notch, a notch every 120 ms, in two bursts
  'mouse wheel': async () => { const e = []; for (let i = 0; i < 12; i++) e.push([i * 120 + (i >= 6 ? 350 : 0), 100]); await play(e, wheel); },
  // a slow two-finger swipe: 60 Hz stream of small deltas, bell shaped, with a momentum tail
  'slow trackpad swipe': async () => {
    const e = [];
    for (let s = 0; s < 4; s++) {
      const b = s * 2100;
      for (let i = 0; i < 54; i++) e.push([b + i * 16.7, Math.max(1, Math.round(13 * Math.sin(Math.PI * (i + 0.5) / 54) + 1))]);
      for (let i = 0; i < 50; i++) { const d = Math.round(8 * Math.exp(-i / 14)); if (d >= 1) e.push([b + 900 + i * 16.7, d]); }
    }
    await stream(e);
  },
  // a fast flick: 130 ms of large deltas, then a long decaying momentum tail
  'fast trackpad flick': async () => {
    const e = [];
    for (let s = 0; s < 2; s++) {
      const b = s * 2600;
      for (let i = 0; i < 8; i++) e.push([b + i * 16.7, 60 + i * 12]);
      for (let i = 0; i < 110; i++) { const d = Math.round(150 * Math.exp(-i / 22)); if (d >= 1) e.push([b + 134 + i * 16.7, d]); }
    }
    await stream(e);
  },
  // finger drags of 560 px over 0.6 s, lifted between drags
  'touch drag': async () => {
    for (let s = 0; s < 5; s++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 640, y: 660 }] });
      const t0 = Date.now();
      for (let i = 1; i <= 36; i++) {
        const u = i / 36, y = 660 - 560 * (u * u * (3 - 2 * u));
        const w = i * 16.7 - (Date.now() - t0); if (w > 1) await page.waitForTimeout(w);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 640, y }] });
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(380);
      if (await page.evaluate(atRest)) break;
    }
  }
};

const analyse = (k, L) => {
  const fr = L.fr.filter(f => f[1] === k), ev = L.ev;
  if (fr.length < 5) return { frames: fr.length };
  const dur = { 2: 6, 3: 8, 4: 7, 5: 10, 6: 10 }[k];
  const sign = fr[fr.length - 1][3] >= fr[0][3] ? 1 : -1;
  // an input is "live" while events keep arriving (150 ms, the same window the magnets use)
  let ei = 0; const live = fr.map(f => { while (ei < ev.length && ev[ei][0] <= f[0]) ei++; return ei > 0 && f[0] - ev[ei - 1][0] < 150; });
  let stall = 0, stallAt = 0, run = 0, runT = 0;
  let clip = 0, clipRun = 0, clipMax = 0, jerk = 0, jerkAt = 0, jerks = 0, vmaxSeen = 0;
  const lags = [];
  let ti = 0;
  for (let i = 1; i < fr.length; i++) {
    const f = fr[i], p = fr[i - 1], dq = Math.abs(f[3] - p[3]), behind = Math.abs(f[2] - f[3]);
    // stall: input live, still behind the target, but the picture barely moves
    if (live[i] && behind > 0.004 && dq < 0.00012) { if (!run) runT = p[0]; run = f[0] - runT; if (run > stall) { stall = run; stallAt = f[3]; } } else run = 0;
    const v = Math.abs(f[5]); if (v > vmaxSeen) vmaxSeen = v;
    if (v >= 1.585) { clip++; clipRun += f[4]; if (clipRun > clipMax) clipMax = clipRun; } else clipRun = 0;
    // a jump: speed changing by more than a quarter of the cap between two frames
    const dv = Math.abs(f[5] - p[5]); if (dv > jerk) { jerk = dv; jerkAt = f[3]; } if (dv > 0.4) jerks++;
    // lag: how long ago the target passed the progress now on screen
    if (live[i] && behind > 0.002) {
      while (ti < i && sign * (fr[ti][2] - f[3]) < 0) ti++;
      lags.push(f[0] - fr[ti][0]);
    }
  }
  // dips ("it stops a little"): input still arriving, yet the picture's speed falls below 20% of
  // its own running average (350 ms). Dips where the hand itself had slowed that much are the
  // picture following the hand, and are counted apart.
  let dips = 0, dipsOwn = 0, dipWorst = 1, avgV = 0, avgIn = 0, e2 = 0, lastT = fr[0][0];
  for (let i = 1; i < fr.length; i++) {
    const f = fr[i], h = Math.max(1, f[0] - fr[i - 1][0]), v = Math.abs(f[5]);
    let inp = 0, first = false; while (e2 < ev.length && ev[e2][0] <= f[0]) { inp += Math.abs(ev[e2][1]); if (e2 === 0 || ev[e2][0] - ev[e2 - 1][0] > 150) lastT = ev[e2][0]; e2++; }
    const inRate = inp / h, a = Math.min(1, h / 350);
    // not dips: the hard stop at an act, the hold-to-send gate in transition 6, and the first
    // 200 ms of a new gesture (the picture was standing still because the hand was)
    const stop = f[2] >= 0.999 || f[2] <= 0.001 || (k === 6 && (Math.abs(f[2] - 0.24) < 0.002 || Math.abs(f[2] - 0.12) < 0.002)) || f[0] - lastT < 200;
    if (!stop && live[i] && avgV > 0.08 && v < 0.2 * avgV) { dips++; dipWorst = Math.min(dipWorst, v / avgV); if (inRate >= 0.2 * avgIn) dipsOwn++; }
    avgV += (v - avgV) * a; avgIn += (inRate - avgIn) * a;
  }
  lags.sort((a, b) => a - b);
  const ft = fr.map(f => f[4]).slice(1), sorted = ft.slice().sort((a, b) => a - b);
  // settle: last input event to the picture resting on its target (ignoring the glide home)
  const lastEv = ev.length ? ev[ev.length - 1][0] : 0;
  let settle = 0; for (let i = fr.length - 1; i > 0; i--) { if (Math.abs(fr[i][5]) > 0.02) { settle = fr[i][0] - lastEv; break; } }
  const r = x => +x.toFixed(1);
  return { frames: fr.length, events: ev.length, seconds: r((fr[fr.length - 1][0] - fr[0][0]) / 1000),
    dips, dipsOwn, stallMs: r(stall), stallAt: +stallAt.toFixed(3), lagMedian: r(lags[lags.length >> 1] || 0), lagMax: r(lags[lags.length - 1] || 0), lagOver150: lags.filter(x => x > 150).length,
    clipFrames: clip, clipMaxMs: r(clipMax), peakSpeed: +vmaxSeen.toFixed(2), jumpMax: +jerk.toFixed(2), jumpAt: +jerkAt.toFixed(3), jumps: jerks,
    frameAvg: r(ft.reduce((a, b) => a + b, 0) / ft.length), frameP95: r(sorted[Math.floor(sorted.length * 0.95)]), frameWorst: r(sorted[sorted.length - 1]),
    over17: ft.filter(x => x > 17.7).length, over20: ft.filter(x => x > 20).length, over33: ft.filter(x => x > 33).length, settleMs: r(settle) };
};

const out = { label, throttle, when: new Date().toISOString(), runs: [] };
for (const k of KS) {
  for (const name of Object.keys(INPUTS)) {
    await page.evaluate(a => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(a); }, k - 1);
    await rest();
    await page.evaluate(() => { window.__cj._slog = { ev: [], fr: [] }; });
    await INPUTS[name]();
    // whatever the input left undone is finished by key so the run always ends at rest
    await page.waitForTimeout(1200);
    const mid = await page.evaluate(() => { const c = window.__cj; return c.tr ? +c.tr.q.toFixed(3) : (c.act); });
    if (!(await page.evaluate(atRest))) { await page.keyboard.press('ArrowDown'); }
    await rest();
    const L = await page.evaluate(() => { const l = window.__cj._slog; window.__cj._slog = null; return l; });
    const a = analyse(k, L);
    out.runs.push({ k, input: name, leftAt: mid, ...a, log: L });
    console.log(`T${k} ${name.padEnd(20)} ${String(a.seconds).padStart(5)} s  lag med ${String(a.lagMedian).padStart(6)} max ${String(a.lagMax).padStart(7)}  dips ${a.dips} (hand steady: ${a.dipsOwn})  stall ${a.stallMs} ms  peak ${a.peakSpeed}  frames ${a.frameAvg}/${a.frameP95}/${a.frameWorst}  >20:${a.over20} >33:${a.over33}  left at ${mid}`);
  }
}
fs.mkdirSync(new URL('../data/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL(`../data/scroll-${label}.json`, import.meta.url), JSON.stringify(out));
console.log(errs.size ? [...errs].join('\n') : 'no errors');
await close();
