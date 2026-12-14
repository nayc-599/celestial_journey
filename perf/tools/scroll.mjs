// Scroll to start, scroll to steer (Phase 37): starts every transition with five kinds of input
// and logs each input event against the playhead and the frame time.
//   node scroll.mjs <label> [--k=2,3,4,5,6] [--throttle=4]
// Reports, per run: time from the first input event to the first frame in which the playhead
// moved (and to the first frame in which the camera moved), stops in mid-transition (the
// picture standing still for 100 ms or more, outside the haul of transition 5 and the
// hold-to-send wait of transition 6), peak speed against auto-play, and frame times.
// Writes perf/data/scroll-<label>.json.
import { open, atRest } from './common.mjs';
import fs from 'node:fs';
const label = process.argv[2] || 'run';
const arg = n => (process.argv.find(a => a.startsWith('--' + n + '=')) || '=').split('=')[1];
const KS = (arg('k') || '2,3,4,5,6').split(',').map(Number);
const throttle = +(arg('throttle') || 0);
const { page, close, cdp } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1', throttle, haul: 'scroll' });
const errs = new Set();
page.on('pageerror', e => errs.add(e.message));
const isRest = () => page.evaluate(`(() => { const a = window.__cj; return !a.nav && !a.jumping && !a.tr && !a.locked && a.ready && !a._nebPend; })()`);
const rest = async () => { await page.waitForTimeout(250); await page.waitForFunction(atRest, null, { timeout: 90000, polling: 100 }); await page.waitForTimeout(700); };
const state = () => page.evaluate(() => { const c = window.__cj, t = c.tr; return t ? { k: t.k, q: t.q, haul: !!t.haul, wait: t.k === 6 && !t.auto && !t.go && !t.held, auto: t.auto } : null; });
await page.mouse.move(640, 360);
const wheel = d => page.mouse.wheel(0, d);
// a trackpad stream, dispatched inside the page on its own timer (wheelDeltaY = -3 x deltaY, as a real one reports)
const stream = evs => page.evaluate(evs => new Promise(done => {
  const t0 = performance.now(); let i = 0;
  const go = () => {
    const t = performance.now() - t0;
    while (i < evs.length && evs[i][0] <= t) { const d = evs[i++][1]; window.dispatchEvent(new WheelEvent('wheel', { deltaY: d, deltaMode: 0, wheelDeltaY: -3 * d, cancelable: true, bubbles: true })); }
    if (i < evs.length) setTimeout(go, Math.max(0, evs[i][0] - (performance.now() - t0))); else done();
  };
  go();
}), evs);
const swipe = (sign = 1, t0 = 0) => { const e = []; for (let i = 0; i < 30; i++) e.push([t0 + i * 16.7, sign * Math.max(1, Math.round(22 * Math.sin(Math.PI * (i + 0.5) / 30) + 1))]); for (let i = 0; i < 45; i++) { const d = Math.round(12 * Math.exp(-i / 12)); if (d >= 1) e.push([t0 + 500 + i * 16.7, sign * d]); } return e; };
const drag = async (dy, ms = 300) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 640, y: 560 }] });
  const n = Math.round(ms / 16.7), t0 = Date.now();
  for (let i = 1; i <= n; i++) { const u = i / n, w = i * 16.7 - (Date.now() - t0); if (w > 1) await page.waitForTimeout(w); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 640, y: 560 - dy * (u * u * (3 - 2 * u)) }] }); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
// each input: how it starts the transition, and how it pulls once the haul is reached
const INPUTS = {
  'one wheel notch': { start: () => wheel(100), pull: async () => { await wheel(100); await page.waitForTimeout(120); await wheel(100); } },
  'one trackpad swipe': { start: () => stream(swipe()), pull: () => stream(swipe()) },
  'swipe, then two more (boost)': { start: async () => { await stream(swipe()); await page.waitForTimeout(500); await stream(swipe()); await page.waitForTimeout(300); await stream(swipe()); }, pull: () => stream(swipe()) },
  'notch, back, forward again': { start: async () => { await wheel(100); await page.waitForTimeout(1600); await wheel(-100); await page.waitForTimeout(700); await wheel(100); }, pull: async () => { await wheel(100); await page.waitForTimeout(120); await wheel(100); } },
  'one touch swipe': { start: () => drag(260), pull: () => drag(420, 420) }
};

const analyse = (k, L) => {
  const ev = L.ev, all = L.fr, i0 = all.findIndex(f => f[1] === k);
  if (i0 < 0 || !ev.length) return { frames: 0 };
  const fr = all.filter(f => f[1] === k), tIn = ev[0][0];
  // the event at which the gesture had done enough to start it: a notch, or 40 px of travel
  let acc = 0, tGo = tIn; for (const e of ev) { acc += Math.abs(e[1]); tGo = e[0]; if (e[4] === 1 || acc >= 40) break; }
  // start of motion: the first frame whose playhead differs from where it stood
  const qa = fr[0][3], mv = fr.find(f => Math.abs(f[3] - qa) > 1e-5 || f !== fr[0] && Math.abs(f[2] - fr[0][2]) > 1e-6) || fr[0];
  const before = all[Math.max(0, i0 - 1)], cm = fr.find(f => Math.hypot(f[7] - before[7], f[8] - before[8], f[9] - before[9]) > 0.002);
  // stops: 100 ms or more with the picture still, away from both ends, not in the haul, not at the charge
  let stops = 0, longest = 0, run = 0, at = 0, haulMs = 0, peak = 0, peakBoost = 1;
  for (let i = 1; i < fr.length; i++) {
    const f = fr[i], h = f[0] - fr[i - 1][0], v = Math.abs(f[5]);
    if (f[12]) haulMs += h;
    if (!f[12] && v > peak) peak = v;
    if (f[14] > peakBoost) peakBoost = f[14];
    const wait = k === 6 && f[13] === 0 && f[2] > 0.115 && f[2] < 0.245;
    const still = v < 0.03 && f[3] > 0.004 && f[3] < 0.996 && !f[12] && !wait;
    if (still) { run += h; if (run >= 100 && run - h < 100) { stops++; at = f[3]; } if (run > longest) longest = run; } else run = 0;
  }
  const ft = fr.map(f => f[4]).slice(1), sorted = ft.slice().sort((a, b) => a - b), r = x => +x.toFixed(1);
  return { frames: fr.length, events: ev.length, seconds: r((fr[fr.length - 1][0] - fr[0][0]) / 1000), startMs: r(mv[0] - tIn), fromThresholdMs: r(mv[0] - tGo), camMs: cm ? r(cm[0] - tIn) : -1,
    stops, longestStillMs: r(longest), stopAt: +at.toFixed(3), haulSeconds: r(haulMs / 1000), peakSpeed: +peak.toFixed(2), peakBoost,
    frameAvg: r(ft.reduce((a, b) => a + b, 0) / ft.length), frameP95: r(sorted[Math.floor(sorted.length * 0.95)]), frameWorst: r(sorted[sorted.length - 1]),
    over20: ft.filter(x => x > 20).length, over33: ft.filter(x => x > 33).length };
};

const out = { label, throttle, when: new Date().toISOString(), runs: [] };
for (const k of KS) {
  for (const name of Object.keys(INPUTS)) {
    await page.evaluate(a => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(a); }, k - 1);
    await rest(); await page.waitForTimeout(400);
    await page.evaluate(() => { window.__cj._slog = { ev: [], fr: [] }; });
    const I = INPUTS[name];
    await I.start();
    // nothing more is sent, except the pulls the haul asks for; transition 6's hold is given by key
    let pulls = 0, ended = 0;
    for (let n = 0; n < 400; n++) {
      const s = await state();
      if (!s) { if (await isRest()) break; await page.waitForTimeout(60); continue; }
      if (s.haul) { await I.pull(); pulls++; await page.waitForTimeout(260); continue; }
      if (s.wait) { await page.keyboard.down(' '); await page.waitForTimeout(1900); await page.keyboard.up(' '); continue; }
      await page.waitForTimeout(80);
    }
    await page.waitForTimeout(300);
    ended = await page.evaluate(() => window.__cj.act);
    const L = await page.evaluate(() => { const l = window.__cj._slog; window.__cj._slog = null; return l; });
    const a = analyse(k, L);
    out.runs.push({ k, input: name, endedAt: ended, pulls, ...a, log: L });
    console.log(`T${k} ${name.padEnd(30)} start ${String(a.startMs).padStart(5)} ms after the first event, ${String(a.fromThresholdMs).padStart(5)} ms after the gesture reached a notch or 40 px  ${String(a.seconds).padStart(5)} s  stops ${a.stops} (longest still ${a.longestStillMs} ms)  peak ${a.peakSpeed}x boost ${a.peakBoost}  frames ${a.frameAvg}/${a.frameP95}/${a.frameWorst}  >20:${a.over20} >33:${a.over33}  ended at act ${ended}${k === 5 ? `  haul ${a.haulSeconds} s, ${pulls} pulls` : ''}`);
  }
}
fs.mkdirSync(new URL('../data/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL(`../data/scroll-${label}.json`, import.meta.url), JSON.stringify(out));
console.log(errs.size ? [...errs].join('\n') : 'no errors');
await close();
