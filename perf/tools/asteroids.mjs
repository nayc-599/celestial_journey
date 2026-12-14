// Asteroid look reference. Freezes the scene in the Projects and Experience acts and renders the
// three asteroid tiers from fixed cameras, close enough to judge individual rocks.
//   node asteroids.mjs save              -> perf/reference/*.png + asteroids-state.json
//   node asteroids.mjs compare <outdir>  -> re-renders with the saved state and reports pixel diffs
import fs from 'node:fs';
import path from 'node:path';
import { open, ROOT, atRest } from './common.mjs';

const mode = process.argv[2] || 'save';
const REF = path.join(ROOT, 'perf/reference');
const outDir = mode === 'save' ? REF : path.join(ROOT, process.argv[3] || 'perf/after');
fs.mkdirSync(outDir, { recursive: true });
const { page, close } = await open({ width: 1440, height: 900, dpr: 1, query: 'debug=1&perf=1&eager=1' });
const waitRest = () => page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 });
const ACTS = [[3, 'experience'], [4, 'projects']];
let saved = mode === 'compare' ? JSON.parse(fs.readFileSync(path.join(REF, 'asteroids-state.json'), 'utf8')) : { acts: {} };

// in-page helpers -----------------------------------------------------------------------------
const inject = () => page.evaluate(() => {
  const a = window.__cj, T = THREE;
  window.__ast = {
    // works for both the per-mesh field and a later instanced one (via a.asteroidState/Apply)
    state() {
      if (a.asteroidState) return a.asteroidState();
      return a.asteroids.map(m => ({ lane: m.userData.lane, gi: m.userData.gi, scale: m.scale.x, pos: m.position.toArray(),
        quat: m.quaternion.toArray(), color: m.material.color.toArray(), opacity: m.material.opacity }));
    },
    apply(st) {
      if (a.asteroidApply) return a.asteroidApply(st);
      st.forEach((s, i) => { const m = a.asteroids[i]; m.position.fromArray(s.pos); m.quaternion.fromArray(s.quat); m.scale.setScalar(s.scale);
        m.material.color.fromArray(s.color); m.material.opacity = s.opacity; m.visible = true; m.updateMatrixWorld(true); });
    },
    // The shipped build never shows this field (a culling line can only ever turn rocks off), so the
    // reference forces them visible and renders them with their existing geometry and materials.
    freeze() { cancelAnimationFrame(a.raf); a.tick = () => {}; a.hidden = true; if (a.asteroids && !a.asteroidState) a.asteroids.forEach(m => { m.visible = true; }); },
    lights() { const L = []; a.scene.traverse(o => { if (o.isLight) L.push({ type: o.type, visible: o.visible, intensity: +o.intensity.toFixed(4), color: o.color.getHex(), pos: o.getWorldPosition(new T.Vector3()).toArray().map(x => +x.toFixed(3)) }); }); return L; },
    shot(camPos, camLook, only) {
      const cam = new T.PerspectiveCamera(40, 1440 / 900, 0.02, 2400);
      cam.position.fromArray(camPos); cam.lookAt(new T.Vector3().fromArray(camLook)); cam.updateMatrixWorld(true);
      const restore = [];
      const keepAll = new Set(); (a.asteroidObjects ? a.asteroidObjects() : a.asteroids).forEach(m => { let o = m; while (o) { keepAll.add(o); o = o.parent; } });
      if (only) {
        const keep = new Set(); (a.asteroidObjects ? a.asteroidObjects() : a.asteroids).forEach(m => { let o = m; while (o) { keep.add(o); o = o.parent; } });
        a.scene.traverse(o => { if (o === a.scene || o.isLight || keep.has(o)) return; let p = o.parent, under = false; while (p) { if ((a.asteroidObjects ? a.asteroidObjects() : a.asteroids).includes(p)) under = true; p = p.parent; } if (under) return; restore.push([o, o.visible]); o.visible = false; });
      }
      const forced = []; keepAll.forEach(o => { if (!o.visible) { forced.push(o); o.visible = true; } });
      a.renderer.render(a.scene, cam);
      forced.forEach(o => { o.visible = false; });
      const url = a.renderer.domElement.toDataURL('image/png');
      restore.forEach(([o, v]) => { o.visible = v; });
      return url;
    }
  };
});
await inject();

const report = [];
let prevAct = 0;
for (const [act, name] of ACTS) {
  // freezing stops the frame loop for good, so every act after the first starts from a fresh load
  if (prevAct) {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => { const a = window.__cj; return a && a.scene && a.camera && !a.introActive && a.ready && !a.locked; }, null, { timeout: 180000, polling: 250 });
    await page.waitForTimeout(1500); await inject(); prevAct = 0;
  }
  for (let i = prevAct; i < act; i++) { await page.evaluate(() => window.__cj.advance(1)); await page.waitForTimeout(300); await waitRest(); }
  prevAct = act;
  await page.waitForTimeout(2500);
  let S;
  if (mode === 'save') {
    S = await page.evaluate(() => {
      const a = window.__cj, T = THREE; window.__ast.freeze();
      const st = window.__ast.state();
      const cam = a.camera.position.clone();
      // specimen per tier: the largest rock of that tier; a second view on the next largest
      const shots = [];
      [0, 1, 2].forEach(lane => {
        const L = st.map((s, i) => ({ s, i })).filter(x => x.s.lane === lane).sort((x, y) => y.s.scale - x.s.scale);
        [0, 1].forEach(k => {
          const sp = L[k].s, p = new T.Vector3().fromArray(sp.pos);
          const dir = cam.clone().sub(p).normalize();
          shots.push({ name: `tier${lane}-rock${k}-close`, lane, index: L[k].i, camPos: p.clone().addScaledVector(dir, sp.scale * 7.5).toArray(), camLook: sp.pos });
        });
        const sp = L[0].s, p = new T.Vector3().fromArray(sp.pos), dir = cam.clone().sub(p).normalize();
        shots.push({ name: `tier${lane}-group`, lane, index: L[0].i, camPos: p.clone().addScaledVector(dir, lane === 2 ? 1.4 : 16).add(new T.Vector3(0, lane === 2 ? 0.1 : 1.5, 0)).toArray(), camLook: sp.pos });
      });
      return { state: st, shots, lights: window.__ast.lights(), restCam: { pos: cam.toArray(), look: null } };
    });
    saved.acts[name] = S;
  } else {
    S = saved.acts[name];
    await page.evaluate(st => { window.__ast.freeze(); window.__ast.apply(st); }, S.state);
    // REF_BG=<p>: render with the background and fog colour of journey position p. The Phase 0
    // Projects references were taken with the frame loop already frozen in Experience, so they
    // carry Experience's backdrop (p = 0.433); this reproduces that to isolate the rocks.
    if (process.env.REF_BG && name === 'projects') await page.evaluate(p => { const c = window.__cj, T = THREE; const bg = new T.Color(0x140a24).lerp(new T.Color(0x0e1030), c.smooth(p, 0.25, 0.62)); c.renderer.setClearColor(bg, 1); c.scene.fog.color.copy(bg); }, +process.env.REF_BG);
    const lightsNow = await page.evaluate(() => window.__ast.lights());
    fs.writeFileSync(path.join(outDir, `${name}-lights.json`), JSON.stringify({ reference: S.lights, now: lightsNow }, null, 1));
  }
  for (const sh of S.shots) {
    const url = await page.evaluate(([p, l]) => window.__ast.shot(p, l, true), [sh.camPos, sh.camLook]);
    const file = `${name}-${sh.name}.png`;
    fs.writeFileSync(path.join(outDir, file), Buffer.from(url.split(',')[1], 'base64'));
    if (mode === 'compare') {
      const ref = 'data:image/png;base64,' + fs.readFileSync(path.join(REF, file)).toString('base64');
      const d = await page.evaluate(([A, B]) => new Promise(res => {
        const load = u => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = u; });
        Promise.all([load(A), load(B)]).then(([ia, ib]) => {
          const c = document.createElement('canvas'); c.width = ia.width; c.height = ia.height; const g = c.getContext('2d', { willReadFrequently: true });
          g.drawImage(ia, 0, 0); const da = g.getImageData(0, 0, c.width, c.height).data;
          g.clearRect(0, 0, c.width, c.height); g.drawImage(ib, 0, 0); const db = g.getImageData(0, 0, c.width, c.height).data;
          let sum = 0, max = 0, n = 0, changed = 0;
          for (let i = 0; i < da.length; i += 4) { const e = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2])); sum += e; if (e > max) max = e; if (e > 8) changed++; n++; }
          res({ meanAbs: +(sum / n).toFixed(4), max, pctOver8: +(100 * changed / n).toFixed(4) });
        });
      }), [ref, url]);
      report.push({ file, ...d });
      console.log(file.padEnd(40), JSON.stringify(d));
    } else console.log('saved', file);
  }
}
if (mode === 'save') fs.writeFileSync(path.join(REF, 'asteroids-state.json'), JSON.stringify(saved));
else fs.writeFileSync(path.join(outDir, 'asteroid-diff.json'), JSON.stringify(report, null, 1));
await close();
