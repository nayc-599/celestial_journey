// Phase 57: the camera is never inside, or clipped by, the astronaut. Every frame of every
// transition, forwards and backwards: the astronaut's drawn skinned vertices are grouped by the
// part they belong to (head, torso, each arm, each leg) and boxed in camera space; a frame is
// flagged if a part's box crosses the near plane inside the view, or holds the camera itself,
// while that part is drawn (visible, opacity over 3%, the head not shrunk away).
//   node nearcheck.mjs [k,k] [WxH]
import { open, atRest } from './common.mjs';
const ks = (process.argv[2] || '2,3,4,5,6').split(',').map(Number), [w, h] = (process.argv[3] || '1280x720').split('x').map(Number);
const { page, close } = await open({ width: w, height: h, dpr: 1, query: 'debug=1' });
const errs = new Set(); page.on('pageerror', e => errs.add(e.message));
const rest = async ms => { await page.waitForTimeout(300); await page.waitForFunction(atRest, null, { timeout: 90000, polling: 100 }); await page.waitForTimeout(ms); };
const goAct = async a => { const cur = await page.evaluate(() => window.__cj.act); if (cur !== a) { await page.evaluate(a => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(a); }, a); await rest(a === 5 ? 9000 : 6000); } };
await page.evaluate(() => {
  const c = window.__cj, T = THREE, v = new T.Vector3();
  const part = n => /head|neck/i.test(n) ? 'head' : (/arm|hand|shoulder|thumb|index|middle|ring|pinky/i.test(n) ? (/(^L_|L$|Left|_L\b|\.L)/.test(n) ? 'armL' : 'armR') : (/thigh|shin|leg|foot|toe/i.test(n) ? (/(^L_|L$|Left|_L\b|\.L)/.test(n) ? 'legL' : 'legR') : 'torso'));
  const meshes = []; c.astro.traverse(o => { if (!o.isSkinnedMesh) return; const P = o.geometry.attributes.position, SI = o.geometry.attributes.skinIndex, SW = o.geometry.attributes.skinWeight, idx = [], grp = [];
    for (let i = 0; i < P.count; i += 4) { let b = 0, bw = -1; for (let j = 0; j < 4; j++) { const wt = SW.array[i * 4 + j]; if (wt > bw) { bw = wt; b = SI.array[i * 4 + j]; } } idx.push(i); grp.push(part(o.skeleton.bones[b].name)); }
    meshes.push({ o, idx, grp }); });
  window.__parts = [...new Set(meshes.flatMap(m => m.grp))];
  window.__near = () => {
    const cam = c.camera, th = Math.tan(cam.fov * Math.PI / 360), n = cam.near, hx = n * th * cam.aspect, hy = n * th, B = {};
    const headOff = c.rig && c.rig.head && c.rig.head.scale.x < 0.01;
    for (const m of meshes) { let o = m.o, vis = true; while (o) { if (!o.visible) { vis = false; break; } o = o.parent; }
      const mat = m.o.material; if (!vis || (mat.transparent && mat.opacity <= 0.03)) continue;
      for (let j = 0; j < m.idx.length; j++) { const g = m.grp[j]; if (g === 'head' && headOff) continue;
        m.o.boneTransform(m.idx[j], v); v.applyMatrix4(m.o.matrixWorld).applyMatrix4(cam.matrixWorldInverse);
        const b = B[g] || (B[g] = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9]); if (v.x < b[0]) b[0] = v.x; if (v.x > b[1]) b[1] = v.x; if (v.y < b[2]) b[2] = v.y; if (v.y > b[3]) b[3] = v.y; const d = -v.z; if (d < b[4]) b[4] = d; if (d > b[5]) b[5] = d; } }
    const hit = []; let gap = 1e9, close = false;
    for (const g in B) { const b = B[g]; const lat = b[0] <= hx && b[1] >= -hx && b[2] <= hy && b[3] >= -hy;
      if ((lat && b[4] <= n && b[5] >= n) || (b[0] <= 0 && b[1] >= 0 && b[2] <= 0 && b[3] >= 0 && b[4] <= 0 && b[5] >= 0)) close = true;
      if (lat && b[4] > n) gap = Math.min(gap, b[4] - n); }
    if (close) {
      // a part's box reaches the lens: look at the real surface. Every drawn vertex in camera
      // space; "clip" if one is within the near rectangle's reach of the lens, "inside" if two
      // rays from the lens each cross the surface an odd number of times.
      const R = 2.2 * Math.hypot(n, hx, hy), d1 = [0.31, 0.87, 0.38], d2 = [-0.62, 0.21, -0.75]; let c1 = 0, c2 = 0, clip = null;
      const ray = (d, a, b, c) => { const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2], e2x = c[0] - a[0], e2y = c[1] - a[1], e2z = c[2] - a[2];
        const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x, det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-12) return 0;
        const u = -(a[0] * px + a[1] * py + a[2] * pz) / det; if (u < 0 || u > 1) return 0;
        const qx = -a[1] * e1z + a[2] * e1y, qy = -a[2] * e1x + a[0] * e1z, qz = -a[0] * e1y + a[1] * e1x, w2 = (d[0] * qx + d[1] * qy + d[2] * qz) / det; if (w2 < 0 || u + w2 > 1) return 0;
        return (e2x * qx + e2y * qy + e2z * qz) / det > 0 ? 1 : 0; };
      for (const m of meshes) { let o = m.o, vis = true; while (o) { if (!o.visible) { vis = false; break; } o = o.parent; }
        const mat = m.o.material; if (!vis || (mat.transparent && mat.opacity <= 0.03)) continue;
        const P = m.o.geometry.attributes.position, N = P.count, W = m.w || (m.w = new Float32Array(N * 3)), I = m.o.geometry.index.array;
        if (!m.hb) { m.hb = new Uint8Array(N); const SI = m.o.geometry.attributes.skinIndex.array, SW = m.o.geometry.attributes.skinWeight.array; for (let i = 0; i < N; i++) { let b = 0, bw = -1; for (let j = 0; j < 4; j++) if (SW[i * 4 + j] > bw) { bw = SW[i * 4 + j]; b = SI[i * 4 + j]; } m.hb[i] = /head|neck/i.test(m.o.skeleton.bones[b].name) ? 1 : 0; } }
        for (let i = 0; i < N; i++) { m.o.boneTransform(i, v); v.applyMatrix4(m.o.matrixWorld).applyMatrix4(cam.matrixWorldInverse); W[i * 3] = v.x; W[i * 3 + 1] = v.y; W[i * 3 + 2] = v.z;
          if (!(headOff && m.hb[i]) && v.z < 0.02 && Math.hypot(v.x, v.y, v.z) < R) clip = m.grp[i >> 2] || 'part'; }
        const A = [0, 0, 0], Bv = [0, 0, 0], Cv = [0, 0, 0];
        for (let t = 0; t < I.length; t += 3) { const i0 = I[t], i1 = I[t + 1], i2 = I[t + 2]; if (headOff && (m.hb[i0] || m.hb[i1] || m.hb[i2])) continue;
          A[0] = W[i0 * 3]; A[1] = W[i0 * 3 + 1]; A[2] = W[i0 * 3 + 2]; Bv[0] = W[i1 * 3]; Bv[1] = W[i1 * 3 + 1]; Bv[2] = W[i1 * 3 + 2]; Cv[0] = W[i2 * 3]; Cv[1] = W[i2 * 3 + 1]; Cv[2] = W[i2 * 3 + 2];
          c1 += ray(d1, A, Bv, Cv); c2 += ray(d2, A, Bv, Cv); } }
      if (clip) hit.push(clip + ':clip'); if ((c1 & 1) && (c2 & 1)) hit.push('inside');
    }
    return { hit, gap };
  };
});
console.log('parts: ' + (await page.evaluate(() => window.__parts.join(', '))));
let bad = 0;
for (const k of ks) for (const dir of [1, -1]) {
  await goAct(dir > 0 ? k - 1 : k); await page.mouse.move(5, h - 5);
  await page.evaluate(dir => { const c = window.__cj, rows = window.__rows = []; window.__rec = true; c.advance(dir);
    const f = () => { if (c.tr) { const r = window.__near(); rows.push({ q: c.tr.q, hit: r.hit, gap: r.gap, s: c.astro.scale.x }); } if (window.__rec) requestAnimationFrame(f); }; requestAnimationFrame(f); }, dir);
  await page.waitForTimeout(400); await page.waitForFunction(atRest, null, { timeout: 120000, polling: 100 }); await page.waitForTimeout(500);
  const rows = await page.evaluate(() => { window.__rec = false; return window.__rows; });
  const hits = rows.filter(r => r.hit.length), what = [...new Set(hits.flatMap(r => r.hit))];
  let near = 1e9, nq = 0; for (const r of rows) if (r.gap / r.s < near) { near = r.gap / r.s; nq = r.q; }
  if (hits.length) bad++;
  console.log(`${hits.length ? 'FAIL' : 'ok  '} transition ${k} ${dir > 0 ? 'forwards ' : 'backwards'}: ${rows.length} frames, ${hits.length} flagged` + (hits.length ? ` (q ${Math.min(...hits.map(r => r.q)).toFixed(3)} to ${Math.max(...hits.map(r => r.q)).toFixed(3)}: ${what.join(', ')})` : '') + `; nearest drawn part in view ${near > 1e8 ? 'none' : near.toFixed(2) + ' astronaut units ahead of the near plane (q ' + nq.toFixed(3) + ')'}`);
}
console.log(errs.size ? 'page errors: ' + [...errs].join(' | ') : 'no errors'); console.log(bad ? bad + ' FAIL' : 'all pass');
await close();
