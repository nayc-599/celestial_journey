// Phase 54/56: scrolling on while a signature pose (and its close-up) is playing. The transition
// must start from the picture that was on screen: no step of the camera, and no arm jump.
//   node midpose.mjs [acts]      (the transition out of each act, started 1.0 s into the pose)
import { open, atRest } from './common.mjs';
const acts = (process.argv[2] || '1,2,3,4,5').split(',').map(Number);
const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' });
const errs = new Set(); page.on('pageerror', e => errs.add(e.message));
let bad = 0;
for (const a of acts) {
  await page.evaluate(a => { const c = window.__cj; c.collected = c.collected.map(() => true); if (c.act !== a) c.jumpTo(a); }, a);
  await page.waitForTimeout(400); await page.waitForFunction(atRest, null, { timeout: 90000, polling: 100 }); await page.waitForTimeout(a === 5 ? 9000 : 6500);
  await page.mouse.move(5, 715);
  const r = await page.evaluate(process_delay => new Promise(res => { const c = window.__cj, T = THREE, names = ['upperArmL', 'foreArmL', 'handL', 'upperArmR', 'foreArmR', 'handR', 'head', 'spine', 'thighL', 'thighR', 'shinL', 'shinR'];
    c.life.sigEnd = -1e9; c.lifeBeat('sig', 30);
    const prev = {}, t0 = performance.now(); let cam = null, st = false, n = 0, wl = 0, wn = '', wq = 0, wc = 0, cu = 0, size0 = 0, wz = 0; const q = new T.Quaternion();
    const f = () => { const t = performance.now() - t0; if (!st && t > (+process_delay)) { st = true; cu = c._cu ? c._cu.w : 0; c.advance(1); }
      if (t > (+process_delay) - 300) { c.astro.updateMatrixWorld(true);
        for (const nm of names) { const b = c.rig[nm]; if (!b) continue; b.getWorldQuaternion(q); if (prev[nm]) { const d = prev[nm].angleTo(q) * 57.3; if (st && d > wl) { wl = d; wn = nm; wq = c.tr ? c.tr.q : -1; } prev[nm].copy(q); } else prev[nm] = q.clone(); }
        const z = c.astro.scale.x / c.astro.position.distanceTo(c.camera.position);
        if (cam) { if (st) { wc = Math.max(wc, c.camera.position.distanceTo(cam) / c.astro.position.distanceTo(c.camera.position) * 100); wz = Math.max(wz, Math.abs(z / size0 - 1) * 100); } cam.copy(c.camera.position); } else cam = c.camera.position.clone(); size0 = z; }
      if (st) n++; if (n < 90) requestAnimationFrame(f); else res({ wl, wn, wq, wc, wz, cu }); }; requestAnimationFrame(f); }), +(process.env.DELAY || 1000));
  const ok = r.wl < 9 && r.wc < 4 && r.wz < 4; if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} act ${a}, scrolling on ${(+(process.env.DELAY || 1000) / 1000).toFixed(1)} s into the pose (close-up at ${r.cu.toFixed(2)}): fastest limb ${r.wl.toFixed(2)} deg a frame (${r.wn}, q ${r.wq.toFixed(3)}); largest camera step ${r.wc.toFixed(2)}% of its distance to the astronaut; largest change of size on screen in one frame ${r.wz.toFixed(2)}%`);
  await page.waitForFunction(atRest, null, { timeout: 120000, polling: 100 });
}
console.log(errs.size ? 'page errors: ' + [...errs].join(' | ') : 'no errors'); console.log(bad ? bad + ' FAIL' : 'all pass');
await close();
