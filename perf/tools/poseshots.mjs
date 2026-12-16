// Phase 61: stills of the rest pose from the front and from the side, in the astronaut's own
// frame, with the page's copy hidden; and the pose's numbers (arm out and forward, elbow bend,
// elbow gap to the torso, forearm direction, hand place, hip and knee bend).
//   node poseshots.mjs <outdir> <tag> [acts]        (default acts: the floating rests 0,2,3,4,6)
import fs from 'node:fs';
import { open, atRest } from './common.mjs';
const out = process.argv[2], tag = process.argv[3] || 'pose', acts = (process.argv[4] || '0,2,3,4,6').split(',').map(Number);
fs.mkdirSync(out, { recursive: true });
const NAMES = ['origin', 'about', 'cluster', 'experience', 'projects', 'skills', 'contact'];
const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' });
page.on('pageerror', e => console.log('[pageerror]', e.message));
await page.evaluate(() => {
  const c = window.__cj, T = THREE, o = c.renderFrame.bind(c), v = new T.Vector3(), m = new T.Matrix4();
  c.renderFrame = () => {
    const V = window.__view;
    if (V && c.rig) { const K = c.lifeFrame(), hp = c.rig.hips.getWorldPosition(new T.Vector3()), cam = c.camera, D = 3.9 * K.L * 1.25 / (2 * Math.tan(cam.fov * Math.PI / 360));
      const dir = V === 'front' ? K.fr : K.rt; hp.addScaledVector(K.up, 0.05 * K.L);
      cam.position.copy(hp).addScaledVector(dir, D); cam.up.copy(K.up); cam.lookAt(hp); cam.near = Math.min(cam.near, D * 0.2); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); }
    return o();
  };
});
for (const act of acts) {
  if (act > 0) { await page.evaluate(a => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(a); }, act); await page.waitForTimeout(400); await page.waitForFunction(atRest, null, { timeout: 90000, polling: 100 }); }
  if (act === 4) await page.waitForFunction(() => { const C = window.__cj.car; return C && !C.turning && !C.away; }, null, { timeout: 30000, polling: 100 }).catch(() => {});
  // let any arrival pose or wave end, and keep the scheduler quiet
  for (let k = 0; k < 40; k++) { await page.mouse.move(1270 - (k % 5), 8); if (await page.evaluate(() => { const c = window.__cj, L = c.life || (c.lifeInit && c.lifeInit()); if (L) { L.next = performance.now() + 600000; L.nextPlay = L.next; } return !(L && (L.cur || L.queue)); })) break; await page.waitForTimeout(400); }
  await page.waitForTimeout(act === 0 ? 5000 : 2500);
  // the numbers over 6 s
  const r = await page.evaluate(() => new Promise(res => { const c = window.__cj, t0 = performance.now(), m = {}, D = 180 / Math.PI, T = THREE;
    const mm = (k, v) => { const a = m[k] || (m[k] = [1e9, -1e9]); a[0] = Math.min(a[0], v); a[1] = Math.max(a[1], v); };
    const bend = (a, b, d) => { const pa = a.getWorldPosition(new T.Vector3()), pb = b.getWorldPosition(new T.Vector3()), pd = d.getWorldPosition(new T.Vector3()); return pb.clone().sub(pa).angleTo(pd.clone().sub(pb)) * D; };
    const f = () => { const s = c.armState(), R = c.rig; for (const k of ['L', 'R']) for (const n of ['out', 'fwd', 'elbow', 'flare', 'fFwd', 'gap', 'clear', 'handH', 'handFwd', 'handIn']) mm(n + k, s[k][n]);
      const up = R.neck.getWorldPosition(new T.Vector3()).sub(R.hips.getWorldPosition(new T.Vector3())).normalize();
      for (const k of ['L', 'R']) { const th = R['shin' + k].getWorldPosition(new T.Vector3()).sub(R['thigh' + k].getWorldPosition(new T.Vector3())).normalize(); mm('hip' + k, th.angleTo(up.clone().negate()) * D); mm('knee' + k, bend(R['thigh' + k], R['shin' + k], R['foot' + k])); }
      { const a = R.footL.getWorldPosition(new T.Vector3()), b = R.footR.getWorldPosition(new T.Vector3()), sL = R.upperArmL.getWorldPosition(new T.Vector3()), sR = R.upperArmR.getWorldPosition(new T.Vector3()); mm('feet', a.distanceTo(b) / sL.distanceTo(sR)); }
      if (performance.now() - t0 < 6000) requestAnimationFrame(f); else res(m); }; requestAnimationFrame(f); }));
  const g = k => r[k].map(v => v.toFixed(Math.abs(v) < 3 ? 2 : 0)).join('..');
  console.log(`${tag} act ${act} ${NAMES[act]}:`);
  for (const k of ['L', 'R']) console.log(`   ${k}: upper arm out ${g('out' + k)} deg, forward ${g('fwd' + k)} deg; elbow bent ${g('elbow' + k)} deg; elbow gap ${g('gap' + k)} cm; forearm forward ${g('fFwd' + k)} deg, outward ${g('flare' + k)} deg; hand height ${g('handH' + k)} (0 hips, 1 neck), ${g('handFwd' + k)} cm forward, ${g('handIn' + k)} cm from the midline; clearance ${g('clear' + k)} cm; hip ${g('hip' + k)} deg, knee ${g('knee' + k)} deg`);
  console.log(`   feet apart ${g('feet')} of the shoulder width`);
  await page.addStyleTag({ content: '#rootRef > *:not(#canvasRef), #rootRef > *:not(#canvasRef) *, body > *:not(#rootRef) { visibility:hidden !important; }' }).then(async h => {
    for (const v of ['front', 'side']) { await page.evaluate(v => { window.__view = v; }, v); await page.waitForTimeout(350); await page.screenshot({ path: `${out}/${tag}-${NAMES[act]}-${v}.png` }); }
    await page.evaluate(() => { window.__view = null; }); await h.evaluate(n => n.remove());
  });
  await page.waitForTimeout(300);
}
await close();
