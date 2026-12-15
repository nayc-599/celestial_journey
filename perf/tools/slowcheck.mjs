// Phase 25: plays transitions at 0.25x and looks for a frame where the body, a limb or the
// lighting on the suit jumps. Also times the fastest whole-body turn (reported at 1x).
//   node slowcheck.mjs [k,k,...]     (k = 2..6; default all)
import { open, atRest } from './common.mjs';
const ks = (process.argv[2] || '2,3,4,5,6').split(',').map(Number);
const RATE = 4;
for (const k of ks) {
  const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' });
  page.on('pageerror', e => console.log('ERR', e.message));
  for (let a = 0; a < k - 1; a++) { await page.evaluate(() => window.__cj.advance(1)); await page.waitForTimeout(300); await page.waitForFunction(atRest, null, { timeout: 90000, polling: 100 }); }
  await page.waitForTimeout(2500);
  const slots = await page.evaluate(() => Object.keys(window.__cj.rig));
  const r = await page.evaluate(RATE => new Promise(res => {
    const c = window.__cj, T = window.THREE, F = [];
    const slots = Object.keys(c.rig), qw = new T.Quaternion(), v = new T.Vector3(), qi = new T.Quaternion(), lp = new T.Vector3();
    const lights = []; c.scene.traverse(o => { if (o.isLight) lights.push(o); });
    c.advance(1);
    let started = false, stall = 0, lastQ = -1, endT = 0;
    const step = () => {
      const tr = c.tr;
      if (tr && !tr._slow) { tr._slow = true; tr.dur *= RATE; }
      if (tr) started = true;
      if (tr && Math.abs(tr.q - lastQ) < 1e-6) { if (++stall > 40 && tr.k === 6 && tr.q > 0.1 && tr.q < 0.13) { c.advance(1); stall = 0; } } else stall = 0;
      lastQ = tr ? tr.q : 1;
      c.astroTumble.getWorldQuaternion(qw);
      const f = { t: performance.now(), q: tr ? tr.q : 1, body: [qw.x, qw.y, qw.z, qw.w], bones: slots.map(s => { const b = c.rig[s].quaternion; return [b.x, b.y, b.z, b.w]; }) };
      { const A = c.armState(); if (A) f.clr = [Math.min(A.L.parts.forearm, A.L.parts.hand), Math.min(A.R.parts.forearm, A.R.parts.hand)]; }   // Phase 49: forearm and hand against the torso, cm
      c.rig.spine.getWorldPosition(v);
      // light arriving at the chest: ambient + every other light, with point-light falloff
      let R = 0, G = 0, B = 0;
      for (const L of lights) { if (!L.visible) continue; let a = L.intensity; if (L.isPointLight) { const d = L.getWorldPosition(lp).distanceTo(v); if (L.distance > 0 && d >= L.distance) a = 0; else { const dd = L.distance > 0 ? Math.pow(Math.max(0, 1 - Math.pow(d / L.distance, 4)), 2) : 1; a *= dd / Math.max(1, Math.pow(d, L.decay || 1) * 0.02 + 1); } } R += L.color.r * a; G += L.color.g * a; B += L.color.b * a; }
      f.light = [R, G, B];
      if (started) F.push(f);
      if (started && !tr) { if (!endT) endT = performance.now(); if (performance.now() - endT > 1500) { res(F); return; } }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    setTimeout(() => res(F), 240000);
  }), RATE);
  const ang = (a, b) => { const d = Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3])); return 2 * Math.acos(d) * 57.2958; };
  const med = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1] || 0; };
  
  const series = { body: [], limb: [], light: [] }, who = [];
  for (let i = 1; i < r.length; i++) {
    series.body.push(ang(r[i].body, r[i - 1].body));
    let m = 0, w = 0; r[i].bones.forEach((b, j) => { const a = ang(b, r[i - 1].bones[j]); if (a > m) { m = a; w = j; } }); series.limb.push(m); who.push(w);
    const L0 = r[i - 1].light, L1 = r[i].light, mx = Math.max(0.2, ...L0, ...L1); series.light.push(Math.max(Math.abs(L1[0] - L0[0]), Math.abs(L1[1] - L0[1]), Math.abs(L1[2] - L0[2])) / mx * 100);
  }
  const ABS = { body: 1.2, limb: 2.0, light: 3 }, UNIT = { body: 'deg', limb: 'deg', light: '%' };
  const out = [];
  for (const key of ['body', 'limb', 'light']) {
    const S = series[key]; let flagged = [];
    for (let i = 0; i < S.length; i++) { const nb = S.slice(Math.max(0, i - 8), i).concat(S.slice(i + 1, i + 9)); if (S[i] > ABS[key] && S[i] > 4 * Math.max(med(nb), 0.02)) flagged.push({ q: +r[i + 1].q.toFixed(3), step: +S[i].toFixed(2), nb: +med(nb).toFixed(2), bone: key === 'limb' ? slots[who[i]] : '' }); }
    const worst = Math.max(...S), wi = S.indexOf(worst);
    out.push(`  ${key}: worst step ${worst.toFixed(2)} ${UNIT[key]}/frame at q=${r[wi + 1].q.toFixed(3)}${key === 'limb' ? ' (' + slots[who[wi]] + ')' : ''}; jumps flagged: ${flagged.length}` + (flagged.length ? '  ' + flagged.slice(0, 6).map(f => `q=${f.q} ${f.bone} ${f.step} (around it ${f.nb})`).join('; ') : ''));
  }
  // Phase 49, arm clearance: a forearm or hand counts as inside the torso or backpack when its
  // surface is more than half its own thickness (3.5 cm) past the torso's
  { let w = 99, wq = 0, ws = '', n = 0; const qs = [];
    for (const f of r) { if (!f.clr) continue; f.clr.forEach((c, i) => { if (c < w) { w = c; wq = f.q; ws = i ? 'right' : 'left'; } }); if (Math.min(...f.clr) < -3.5) { n++; if (qs.length < 6 && (!qs.length || f.q - qs[qs.length - 1] > 0.02)) qs.push(+f.q.toFixed(3)); } }
    out.push(`  arms: nearest a forearm or hand comes to the torso ${w.toFixed(1)} cm (${ws}, q=${wq.toFixed(3)}; 6 means 6 or more); frames with one inside: ${n}` + (n ? '  from q=' + qs.join(', ') : '')); }
  // fastest whole-body turn: shortest time to turn 45 and 90 degrees, converted to 1x
  const fastest = deg => { let best = Infinity, at = 0; for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) { if (ang(r[i].body, r[j].body) >= deg) { const d = (r[j].t - r[i].t) / 1000 / RATE; if (d < best) { best = d; at = r[i].q; } break; } } return best === Infinity ? 'none' : `${best.toFixed(2)} s from q=${at.toFixed(3)}`; };
  console.log(`== transition ${k} at ${1 / RATE}x: ${r.length} frames, ${((r[r.length - 1].t - r[0].t) / 1000).toFixed(1)} s\n` + out.join('\n') + `\n  fastest body turn (at 1x): 45 deg in ${fastest(45)}; 90 deg in ${fastest(90)}; 150 deg in ${fastest(150)}`);
  await close();
}
