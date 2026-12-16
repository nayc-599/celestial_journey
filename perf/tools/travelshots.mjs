// Phase 61b: stills from the front and from the side, in the astronaut's own frame, of the moon
// shot (standing before the wave, in the wave, after it) and of drift frames in a transition.
//   node travelshots.mjs <outdir> <tag> moon
//   node travelshots.mjs <outdir> <tag> <k> <q,q,q>         (transition k forwards, at those q)
//   CJ_INDEX=<file> serves an earlier build of the page (for the "before" set)
import fs from 'node:fs';
import { open, atRest, serve } from './common.mjs';
import { chromium } from 'playwright-core';
const out = process.argv[2], tag = process.argv[3], what = process.argv[4], qs = (process.argv[5] || '').split(',').filter(Boolean).map(Number);
fs.mkdirSync(out, { recursive: true });
const VIEW = `(() => { const c = window.__cj, T = THREE, o = c.renderFrame.bind(c);
  c.renderFrame = () => { const V = window.__view;
    if (V && c.rig) { c.astro.updateMatrixWorld(true); const up = c.rig.neck.getWorldPosition(new T.Vector3()).sub(c.rig.hips.getWorldPosition(new T.Vector3())), Lh = up.length() * 3.4; up.normalize();
      const rt = c.rig.upperArmL.getWorldPosition(new T.Vector3()).sub(c.rig.upperArmR.getWorldPosition(new T.Vector3())).normalize(), fr = new T.Vector3().crossVectors(rt, up).normalize();
      if (window.__flip) fr.negate();
      const hp = c.rig.hips.getWorldPosition(new T.Vector3()).addScaledVector(up, 0.05 * Lh), cam = c.camera, D = 1.25 * Lh / (2 * Math.tan(cam.fov * Math.PI / 360));
      cam.position.copy(hp).addScaledVector(V === 'front' ? fr : rt, D); cam.up.copy(up); cam.lookAt(hp); cam.near = Math.min(cam.near, D * 0.2); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); }
    return o(); }; })()`;
const HIDE = '#rootRef > *:not(#canvasRef), #rootRef > *:not(#canvasRef) *, body > *:not(#rootRef) { visibility:hidden !important; }';
if (what === 'moon') {
  const { srv, url } = await serve();
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto(`${url}/index.html?debug=1`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => { const c = window.__cj; return c && c.rig && c._launchT0 && c.renderFrame; }, null, { timeout: 120000, polling: 16 });
  // the launch clock is held at a chosen moment, so the same instant is seen from both sides
  await page.evaluate(() => { const c = window.__cj; window.__hold = 700; const f = () => { if (window.__hold != null && c._launchT0 && c.introActive) c._launchT0 = performance.now() - window.__hold; requestAnimationFrame(f); }; f(); });
  await page.evaluate(VIEW); await page.evaluate(() => { const c = window.__cj, T = THREE; const hp = c.rig.hips.getWorldPosition(new T.Vector3()), up = new T.Vector3(0, 1, 0), rt = c.rig.upperArmL.getWorldPosition(new T.Vector3()).sub(c.rig.upperArmR.getWorldPosition(new T.Vector3())).normalize(), fr = new T.Vector3().crossVectors(rt, up); window.__flip = fr.dot(c.camera.position.clone().sub(hp)) < 0; });
  await page.addStyleTag({ content: HIDE });
  for (const [label, ms] of [['before-wave', 700], ['wave', 2150], ['after-wave', 3280]]) {
    await page.evaluate(ms => { window.__hold = ms; }, ms); await page.waitForTimeout(700);
    for (const v of ['front', 'side']) { await page.evaluate(v => { window.__view = v; }, v); await page.waitForTimeout(300); await page.screenshot({ path: `${out}/${tag}-moon-${label}-${v}.png` }); }
    const s = await page.evaluate(() => { const s = window.__cj.armState(); return ['L', 'R'].map(k => `${k}: out ${s[k].out}, gap ${s[k].gap} cm, forearm ${s[k].fFwd} fwd / ${s[k].flare} out, clear ${s[k].clear}`).join('; '); });
    console.log(`${tag} moon ${label}: ${s}`);
  }
  await browser.close(); srv.close();
} else {
  const k = +what;
  const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.evaluate(VIEW); await page.addStyleTag({ content: HIDE });
  for (const v of ['front', 'side']) {
    await page.evaluate(a => { const c = window.__cj; c.collected = c.collected.map(() => true); window.__view = null; c.jumpTo(a); }, k - 1);
    await page.waitForTimeout(400); await page.waitForFunction(atRest, null, { timeout: 90000, polling: 100 }); await page.waitForTimeout(k - 1 === 5 ? 9000 : 6000);
    await page.evaluate(() => { const c = window.__cj, L = c.life || c.lifeInit(); L.next = performance.now() + 600000; L.nextPlay = L.next; const T = THREE;
      const hp = c.rig.hips.getWorldPosition(new T.Vector3()), up = c.rig.neck.getWorldPosition(new T.Vector3()).sub(hp).normalize(), rt = c.rig.upperArmL.getWorldPosition(new T.Vector3()).sub(c.rig.upperArmR.getWorldPosition(new T.Vector3())).normalize(), fr = new T.Vector3().crossVectors(rt, up);
      if (window.__flip === undefined) { const fw = new T.Vector3(0, 0, c._astroFrontSign || 1).applyQuaternion(c.astroTumble.getWorldQuaternion(new T.Quaternion())); window.__flip = fr.dot(fw) < 0; } });
    await page.evaluate(v => { window.__view = v; window.__cj.advance(1); }, v);
    for (const q of qs) {
      await page.waitForFunction(q => { const c = window.__cj; if (c.tr && c.tr.k === 6 && !c.tr.auto && c.tr.q > 0.11 && c.tr.q < 0.13) c.advance(1); return !c.tr || c.tr.q >= q; }, q, { timeout: 60000, polling: 'raf' });
      await page.screenshot({ path: `${out}/${tag}-t${k}-q${Math.round(q * 100)}-${v}.png` });
      if (v === 'front') { const s = await page.evaluate(() => { const c = window.__cj, s = c.armState(); return `q ${c.tr ? c.tr.q.toFixed(3) : 'done'}: ` + ['L', 'R'].map(k => `${k}: gap ${s[k].gap} cm, forearm ${s[k].fFwd} fwd / ${s[k].flare} out, clear ${s[k].clear}`).join('; '); }); console.log(`${tag} transition ${k} ${s}`); }
    }
    await page.evaluate(() => { window.__view = null; }); await page.waitForFunction(atRest, null, { timeout: 120000, polling: 100 });
  }
  await close();
}
