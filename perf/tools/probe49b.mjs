// Phase 49: turn arm poses stated in degrees (out to the side, forward, elbow bend, and how far
// the forearm's bend leans outward) into the rig's bone offsets, by search on the live rig.
//   node probe49b.mjs            prints the offsets for the named arm shapes below
import { open, atRest } from './common.mjs';
const SHAPES = { floatA: [10, 21, 29, 0.4], floatB: [9, 19, 27, 0.4], leanA: [10, 24, 31, 0.3], leanB: [9, 20, 28, 0.5] };
const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' });
await page.waitForTimeout(250); await page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 });
await page.evaluate(() => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(3); }); await page.waitForTimeout(6000);
const res = await page.evaluate(SHAPES => { const c = window.__cj, T = THREE, R = c.rig, P = b => b.getWorldPosition(new T.Vector3()), D = Math.PI / 180;
  c._boneToolFreeze = true;
  const E = new T.Euler(), Q = new T.Quaternion();
  const set = (k, x, y, z) => { R[k].quaternion.copy(R[k].userData.restQ).multiply(Q.setFromEuler(E.set(x, y, z, 'XYZ'))); };
  ['hips', 'spine', 'neck', 'head', 'shoulderL', 'shoulderR', 'handL', 'handR'].forEach(k => R[k] && set(k, 0, 0, 0));
  set('upperArmL', 0, 0, -1.4); set('upperArmR', 0, 0, -1.4); c.astro.updateMatrixWorld(true);
  const up = P(R.neck).sub(P(R.hips)).normalize(), rt = P(R.upperArmR).sub(P(R.upperArmL)); rt.addScaledVector(up, -rt.dot(up)).normalize(); const fw = new T.Vector3().crossVectors(up, rt).multiplyScalar(c._astroFrontSign || 1);
  const out = {};
  for (const name in SHAPES) for (const [s, sg] of [['L', -1]]) {
    const [o, f, el, lat] = SHAPES[name], od = rt.clone().multiplyScalar(sg);
    const ua = up.clone().multiplyScalar(-1).addScaledVector(od, Math.tan(o * D)).addScaledVector(fw, Math.tan(f * D)).normalize();
    const h = fw.clone().addScaledVector(od, lat); h.addScaledVector(ua, -h.dot(ua)).normalize();
    const fa = ua.clone().multiplyScalar(Math.cos(el * D)).addScaledVector(h, Math.sin(el * D));
    const U = R['upperArm' + s], F = R['foreArm' + s], H = R['hand' + s];
    const err = v => { set('upperArm' + s, v[0], v[1], v[2]); set('foreArm' + s, 0, v[3], 0); U.updateMatrixWorld(true);
      const a = P(F).sub(P(U)).normalize(), b = P(H).sub(P(F)).normalize(); return a.distanceToSquared(ua) + b.distanceToSquared(fa) + 0.002 * v[0] * v[0]; };
    let best = null;
    for (let t = 0; t < 14; t++) {
      let v = [(Math.random() - 0.5) * 1.0, sg * (Math.random() * 2.4 - 1.0), -1.5 + Math.random() * 0.6, sg * (0.1 + Math.random() * 0.8)], e = err(v), st = 0.3;
      while (st > 0.002) { let imp = false; for (let i = 0; i < 4; i++) for (const d of [st, -st]) { const w = v.slice(); w[i] += d; if (i === 3 && w[3] * sg < 0.08) continue; const e2 = err(w); if (e2 < e) { e = e2; v = w; imp = true; } } if (!imp) st *= 0.5; }
      if (!best || e < best.e) best = { e, v };
    }
    err(best.v);
    const a = P(F).sub(P(U)).normalize(), b = P(H).sub(P(F)).normalize();
    const st = c.armState()[s]; out[name + s] = { parts: st.parts, v: best.v.map(x => +x.toFixed(2)), err: +Math.sqrt(best.e).toFixed(3), got: [Math.round(Math.atan2(a.dot(od), -a.dot(up)) / D), Math.round(Math.atan2(a.dot(fw), -a.dot(up)) / D), Math.round(a.angleTo(b) / D)] };
  }
  return out; }, SHAPES);
for (const k in res) console.log(k.padEnd(8), JSON.stringify(res[k]));
await close();
