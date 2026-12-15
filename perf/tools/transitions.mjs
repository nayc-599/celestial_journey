// Transition checks and frames.
//   node transitions.mjs log   [k...]        auto-plays each transition and checks every frame
//   node transitions.mjs shots <k> <outdir> [q,q,...]   pinned frames of one transition
import { open, atRest } from './common.mjs';
import fs from 'node:fs';
const mode = process.argv[2] || 'log';
const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' });
const errs = new Set();
page.on('pageerror', e => errs.add(e.message + ' @ ' + ((e.stack || '').split('\n')[1] || '').trim()));
const rest = async (ms = 500) => { await page.waitForTimeout(250); await page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 }); await page.waitForTimeout(ms); };
const goAct = async a => {
  const cur = await page.evaluate(() => window.__cj.act);
  if (cur === a) return;
  await page.evaluate(a => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(a); }, a);
  await rest(a === 5 ? 9000 : 5500);
};
if (mode === 'shots') {
  const k = +process.argv[3], out = process.argv[4], qs = (process.argv[5] || '0,0.1,0.2,0.3,0.4,0.5,0.6,0.7,0.8,0.9,1').split(',').map(Number);
  fs.mkdirSync(out, { recursive: true });
  await goAct(k - 1);
  await page.evaluate(k => { const c = window.__cj; c.trBegin(k, 0); c.tr.pin = 0; }, k);
  if (process.env.CURSOR) { const [cx, cy] = process.env.CURSOR.split(',').map(Number); await page.mouse.move(cx, cy); }   // CURSOR=x,y parks the pointer
  for (const q of qs) {
    await page.evaluate(q => { window.__cj.tr.pin = q; }, q);
    await page.waitForTimeout(450);
    await page.screenshot({ path: `${out}/t${k}-${q.toFixed(3)}.png` });
  }
} else {
  const ks = process.argv.slice(3).map(Number).filter(Boolean);
  for (const k of (ks.length ? ks : [2, 3, 4, 5, 6])) {
    await goAct(k - 1);
    const r = await page.evaluate(k => new Promise(res => {
      const c = window.__cj, T = THREE, rows = [], e = new T.Euler();
      const before = { cam: c.camera.position.toArray(), quat: c.camera.quaternion.toArray(), astro: c.astro.position.toArray() };
      c.advance(1);
      let gated = 0;
      const step = () => {
        if (c.tr) {
          e.setFromQuaternion(c.camera.quaternion, 'YXZ');
          const head = c.rig.head.getWorldPosition(new T.Vector3());
          rows.push({ t: performance.now(), q: c.tr.q, grip: c.T2_GRIP, hold: c.T2_HOLD, armW: c.tr.gripReach || 0, cam: c.camera.position.toArray(), yaw: e.y * 180 / Math.PI, pitch: e.x * 180 / Math.PI, roll: e.z * 180 / Math.PI, astro: c.astro.position.toArray(), sc: c.astro.scale.x, head: head.toArray(), fp: c._fpW || 0, hs: c.tr.haulS || 0 });
          if (k === 6 && !c.tr.auto && c.tr.q > 0.115 && c.tr.q < 0.125 && ++gated > 20) { c.advance(1); }
          requestAnimationFrame(step);
        } else if (!rows.length) { if (++gated > 600) return res({ rows: [], fail: 'transition never started', objs: {}, before, after: {} }); requestAnimationFrame(step); }
        else {
          let n = 0;
          const settle = () => { if (++n < 90) return requestAnimationFrame(settle); res({ rows, before, after: { cam: c.camera.position.toArray(), quat: c.camera.quaternion.toArray(), astro: c.astro.position.toArray(), act: c.act },
            B: { cam: c.tr0 ? 0 : 0 }, objs: { planetoid: c.groundBody ? [c.groundBody.getWorldPosition(new T.Vector3()).toArray(), 62] : null,
              islands: c.islands ? c.islands.map(I => [I.grp.position.toArray(), I.size]) : null, planet: c.planet ? [c.planet.position.toArray(), 9] : null } }); };
          const endCam = c.camera.position.toArray(); rows.endCam = endCam;
          requestAnimationFrame(settle);
        }
      };
      requestAnimationFrame(step);
    }), k);
    if (!r.rows.length) { console.log(`\n== transition ${k}: ${r.fail}`); continue; }
    const R = r.rows, d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    // per-frame deltas, normalised by frame time so a dropped frame does not read as a jump
    const sp = (key) => R.slice(1).map((x, i) => d3(x[key], R[i][key]) / Math.max(1, x.t - R[i].t) * 16.667);
    const jump = (v, key) => { let worst = 0, at = 0; for (let i = 1; i < v.length - 1; i++) { const nb = Math.max(v[i - 1], v[i + 1]); if (v[i] > 0.02 && v[i] / Math.max(nb, 0.004) > worst) { worst = v[i] / Math.max(nb, 0.004); at = R[i + 1].q; } } return `${key} worst delta ratio ${worst.toFixed(2)} at q=${at.toFixed(3)} (max step ${Math.max(...v).toFixed(3)})`; };
    const cv = sp('cam'), av = sp('astro');
    let back = 0, backAt = 0; for (let i = 1; i < R.length; i++) { const dz = R[i].cam[2] - R[i - 1].cam[2]; if (dz > back) { back = dz; backAt = R[i].q; } }
    // where the camera moves backward at all (only the transition 5 pull-back may)
    const bk = R.filter((x, i) => i && x.cam[2] - R[i - 1].cam[2] > 0.0005);
    if (bk.length) console.log(`  backward camera travel: q ${bk[0].q.toFixed(3)}..${bk[bk.length - 1].q.toFixed(3)}, ${bk.reduce((a, x) => a + 0, 0) + (R[R.indexOf(bk[bk.length - 1])].cam[2] - R[R.indexOf(bk[0]) - 1].cam[2]).toFixed(1)} units`);
    if (k === 5) { const F = R.filter(x => x.fp > 0.5); if (F.length) console.log(`  first person: q ${F[0].q.toFixed(3)}..${F[F.length - 1].q.toFixed(3)} (${((F[F.length - 1].t - F[0].t) / 1000).toFixed(2)} s), pulls done at exit ${(F[F.length - 1].hs * 6).toFixed(2)} of 6`); }
    const yaws = R.map(x => x.yaw), rolls = R.map(x => Math.abs(x.roll));
    let minA = 1e9, minAq = 0; for (const x of R) { const d = d3(x.cam, x.head); if (d < minA) { minA = d; minAq = x.q; } }
    const ft = R.slice(1).map((x, i) => x.t - R[i].t);
    console.log(`\n== transition ${k}: ${R.length} frames, ${((R[R.length - 1].t - R[0].t) / 1000).toFixed(2)} s, worst frame ${Math.max(...ft).toFixed(1)} ms`);
    console.log('  start offset from rest', d3(R[0].cam, r.before.cam).toFixed(4), ' end->settled camera drift', d3(R[R.length - 1].cam, r.after.cam).toFixed(4), 'astro', d3(R[R.length - 1].astro, r.after.astro).toFixed(4), 'act', r.after.act);
    console.log('  ' + jump(cv, 'camera')); console.log('  ' + jump(av, 'astronaut'));
    if (k >= 3) console.log(`  camera z: worst backward step ${back.toFixed(4)} at q=${backAt.toFixed(3)};  yaw range ${Math.min(...yaws).toFixed(2)}..${Math.max(...yaws).toFixed(2)} deg;  max |roll| ${Math.max(...rolls).toFixed(2)} deg`);
    else console.log(`  max |roll| ${Math.max(...rolls).toFixed(2)} deg (${(Math.max(...rolls) * Math.PI / 180).toFixed(3)} rad)`);
    console.log(`  camera to helmet: min ${minA.toFixed(2)} at q=${minAq.toFixed(3)}`);
    if (k === 2) {
      // Phase 40: once the arm has hold (T2_GRIP) the lens may only move away from the helmet
      const GQ = R[0].grip || 0.19, HQ = R[0].hold || 0.19;
      let worst = 0, at = 0, n = 0; for (let i = 1; i < R.length; i++) { if (R[i - 1].q < GQ) continue; if (d3(R[i].astro, r.after.astro) < 0.02) break;   /* Phase 48: the check ends when it reaches its Cluster rest */ const dd = d3(R[i].cam, R[i].head) - d3(R[i - 1].cam, R[i - 1].head); if (dd < -1e-4) { n++; (R.badQ || (R.badQ = [])).push(R[i].q.toFixed(3) + ':' + dd.toFixed(4)); } if (dd < worst) { worst = dd; at = R[i].q; } }
      const h = R.find(x => x.q >= GQ);
      console.log(`  camera to helmet after the hold: ${n ? 'FAIL, it decreases in ' + n + ' frames, worst step ' + worst.toFixed(4) + ' at q=' + at.toFixed(3) : 'never decreases'} (at the hold ${h ? d3(h.cam, h.head).toFixed(2) : '?'}, at the end ${d3(R[R.length - 1].cam, R[R.length - 1].head).toFixed(1)})`);
      if (R.badQ && process.env.VERBOSE) console.log('    ' + R.badQ.join(' '));
      let up = 0, upAt = 0; for (let i = 1; i < R.length; i++) { let dy = R[i].yaw - R[i - 1].yaw; if (dy > 180) dy -= 360; if (dy < -180) dy += 360; if (dy > up) { up = dy; upAt = R[i].q; } }
      console.log(`  yaw: worst step back the other way ${up.toFixed(4)} deg at q=${upAt.toFixed(3)}`);
    }
    const O = r.objs, clear = (name, c, rad) => { let m = 1e9, mq = 0; for (const x of R) { const d = d3(x.cam, c); if (d < m) { m = d; mq = x.q; } } console.log(`  clearance ${name}: min ${m.toFixed(1)} (radius ${rad.toFixed(1)}, ${(m / rad).toFixed(2)}x) at q=${mq.toFixed(3)}`); };
    if (k === 2 && O.planetoid) clear('planetoid', O.planetoid[0], 62);
    if ((k === 5 || k === 6) && O.islands) O.islands.forEach((I, i) => clear('platform ' + i, I[0], I[1]));
    if (k === 6 && O.planet) clear('ringed planet', O.planet[0], 9);
    fs.writeFileSync(`/private/tmp/claude-501/s/872437252561/scratchpad/tr${k}.json`, JSON.stringify(r));
  }
}
console.log(errs.size ? 'ERRORS:\n' + [...errs].join('\n') : 'no errors');
await close();
