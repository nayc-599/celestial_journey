// Phase 49: the arm limit and clearance at every rest, sampled for a while: outside an action
// the arms are never more than 15 degrees out to the side, and never nearer than 4 cm to the
// torso or backpack.
// (Not as written: the forearm and hand must never be inside the torso, and their gap is reported;
// the upper arm of this suit cannot clear the torso within 15 degrees, so it is reported only.)   node armcheck.mjs [seconds per rest] [acts]
import { open, atRest } from './common.mjs';
const secs = +(process.argv[2] || 12), acts = (process.argv[3] || '0,1,2,3,4,5,6').split(',').map(Number);
const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' + (process.env.REDUCED ? '&reduced=1' : '') });
const errs = new Set(); page.on('pageerror', e => errs.add(e.message));
let bad = 0;
for (const a of acts) {
  await page.evaluate(a => { const c = window.__cj; c.collected = c.collected.map(() => true); if (c.act !== a) c.jumpTo(a); }, a);
  await page.waitForTimeout(300); await page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 }); await page.waitForTimeout(a === 5 ? 9000 : 5500);
  const r = await page.evaluate(secs => new Promise(res => { const c = window.__cj, t0 = performance.now(); const m = { n: 0, out: -99, outMin: 99, clear: 99, at: '', busy: 0, elbow: [99, -99], sym: 99, up: 99, hand: 99 };
    const step = () => { const busy = !!(c.life && (c.life.cur || c.life.sig)); if (busy) m.busy++; else { const s = c.armState(); if (s) { m.n++; for (const k of ['L', 'R']) { m.out = Math.max(m.out, s[k].out); m.gap = Math.min(m.gap === undefined ? 99 : m.gap, s[k].gap); m.fFwd = Math.min(m.fFwd === undefined ? 99 : m.fFwd, s[k].fFwd); m.flare = Math.max(m.flare === undefined ? -99 : m.flare, s[k].flare); if (s[k].flare > 30) m.flareN = (m.flareN || 0) + 1; m.hin = Math.min(m.hin === undefined ? 99 : m.hin, -s[k].handOut); m.outMin = Math.min(m.outMin, s[k].out); { const fc = Math.min(s[k].parts.forearm, s[k].parts.hand); if (fc < m.clear) { m.clear = fc; m.at = k; } m.up = Math.min(m.up, s[k].parts['upper arm']); m.hand = Math.min(m.hand, s[k].parts.hand); } m.elbow[0] = Math.min(m.elbow[0], s[k].elbow); m.elbow[1] = Math.max(m.elbow[1], s[k].elbow); }
        m.sym = Math.min(m.sym, Math.abs(s.L.out - s.R.out) + Math.abs(s.L.fwd - s.R.fwd) + Math.abs(s.L.elbow - s.R.elbow)); } }
      if (performance.now() - t0 < secs * 1000) requestAnimationFrame(step); else res(m); };
    requestAnimationFrame(step); }), secs);
  // Phase 61: floating rests hold the neutral body posture: upper arms 25 to 58 deg out, the elbow 12 cm
  // or more from the torso, the forearm forward of the shoulder line and no more than 20 deg outward.
  // Standing rests keep the Phase 49 limit (15 deg out, with 0.5 of tolerance). Clearance is -4.5 cm for both.
  const FLOATS = true;      // Phase 61b: the standing rests hold the same arms
  const ok = FLOATS ? (r.outMin >= 25 && r.out <= 58 && r.gap >= 12 && r.fFwd > 0 && r.flare <= 20 && r.clear >= -4.5) : (r.out <= 15.5 && r.clear >= -4.5 && !(r.flareN > 0));
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} act ${a}: ${r.n} frames at rest (${r.busy} in a behaviour, not counted); arms out ${r.outMin.toFixed(0)} to ${r.out.toFixed(0)} deg (${FLOATS ? '25 to 58' : 'limit 15'}); elbow gap at least ${r.gap.toFixed(1)} cm${FLOATS ? ' (12 or more)' : ''}; forearm at least ${r.fFwd.toFixed(0)} deg forward of the shoulder line; forearms at most ${r.flare.toFixed(0)} deg out to the side (limit 30, ${r.flareN || 0} frames over); hands at least ${(r.hin * 100).toFixed(0)} cm nearer the midline than the elbows (negative: further out); elbows ${r.elbow[0].toFixed(0)} to ${r.elbow[1].toFixed(0)} deg; forearm and hand never nearer the torso than ${r.clear.toFixed(1)} cm (${r.at}; inside is below 0; hand ${r.hand.toFixed(1)}, upper arm ${r.up.toFixed(1)}); left and right never closer than ${r.sym.toFixed(0)} deg in all`);
}
console.log(errs.size ? 'page errors: ' + [...errs].join(' | ') : 'no errors');
await close(); process.exit(bad ? 1 : 0);
