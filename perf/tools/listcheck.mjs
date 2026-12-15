// Phase 57: Skills, every list against the astronaut's box. Arrives by transition 5 and samples
// from its last second through 12 s of rest: the smallest gap (px) between the astronaut's box
// (skinned vertices) and each list item or heading. Negative = they overlap. The limit is 0.4 of
// the astronaut's height for a list beside it (so a raised arm does not reach it).
//   node listcheck.mjs [outdir] [WxH,WxH]
import { open, atRest } from './common.mjs';
import fs from 'node:fs';
const out = process.argv[2] || '', sizes = (process.argv[3] || '1280x720,1440x900').split(',').map(s => s.split('x').map(Number));
let bad = 0;
for (const [w, h] of sizes) {
  const { page, close } = await open({ width: w, height: h, dpr: 1, query: 'debug=1' });
  await page.evaluate(() => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(4); });
  await page.waitForTimeout(400); await page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 }); await page.waitForTimeout(3000);
  await page.mouse.move(5, h - 5);
  await page.evaluate(Q0 => { const c = window.__cj, T = THREE, v = new T.Vector3(), rows = window.__rows = []; window.__rec = true; window.__q0 = Q0; c.advance(1); let last = 0;
    const f = t => { if (window.__rec) requestAnimationFrame(f); if (c.tr && c.tr.q < (window.__q0 || 0.9)) return; if (t - last < 100) return; last = t;
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      c.astro.traverse(o => { if (!o.isSkinnedMesh || !o.visible) return; const P = o.geometry.attributes.position; for (let i = 0; i < P.count; i += 9) { o.boneTransform(i, v); v.applyMatrix4(o.matrixWorld).project(c.camera); const x = (v.x * 0.5 + 0.5) * innerWidth, y = (0.5 - v.y * 0.5) * innerHeight; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } });
      let gap = 1e9, who = '';
      if (c.islands) c.islands.forEach(I => I.names.concat([I.cat]).forEach((m, k) => { if (!m.visible || (m.material.opacity !== undefined && m.material.opacity < 0.05)) return; const g = m.geometry.parameters, tex = m.material.map, used = tex && tex.used ? tex.used : 1; let l = 1e9, r = -1e9, tp = 1e9, bt = -1e9;
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) { v.set(sx * g.width / 2 * used, sy * g.height / 2 * 0.5, 0).applyMatrix4(m.matrixWorld).project(c.camera); const x = (v.x * 0.5 + 0.5) * innerWidth, y = (0.5 - v.y * 0.5) * innerHeight; l = Math.min(l, x); r = Math.max(r, x); tp = Math.min(tp, y); bt = Math.max(bt, y); }
        const dx = Math.max(l - x1, x0 - r), dy = Math.max(tp - y1, y0 - bt), d = dx < 0 && dy < 0 ? Math.max(dx, dy) : Math.hypot(Math.max(0, dx), Math.max(0, dy));
        if (d < gap) { gap = d; who = c.NEB[I.cat_i].name + (k < I.names.length ? ': ' + c.NEB[I.cat_i].items[k] : ' heading'); } }));
      rows.push({ q: c.tr ? c.tr.q : -1, gap, who, box: [x0, y0, x1, y1].map(Math.round) }); };
    requestAnimationFrame(f); }, +(process.env.Q0 || 0.9));
  await page.waitForTimeout(400); await page.waitForFunction(atRest, null, { timeout: 120000, polling: 100 }); await page.waitForTimeout(12000);
  const rows = await page.evaluate(() => { window.__rec = false; return window.__rows; });
  const last0 = rows[rows.length - 1];
  let mn = rows[0]; for (const r of rows) if (r.gap < mn.gap) mn = r;
  const ok = mn.gap >= 0.4 * (last0.box[3] - last0.box[1]); if (!ok) bad++;
  const last = rows[rows.length - 1];
  if (process.env.TRACE) console.log(rows.filter(r => r.q >= 0).map(r => r.q.toFixed(2) + ':' + r.gap.toFixed(0)).join(' '));
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${w} x ${h}: ${rows.length} samples; nearest list item to the astronaut ${mn.gap.toFixed(0)} px (${mn.who}, ${mn.q < 0 ? 'at rest' : 'q ' + mn.q.toFixed(3)}); at the end ${last.gap.toFixed(0)} px (${last.who}), astronaut box x ${last.box[0]}..${last.box[2]} y ${last.box[1]}..${last.box[3]}`);
  if (out) { fs.mkdirSync(out, { recursive: true }); await page.screenshot({ path: `${out}/skills-${w}x${h}.png` }); }
  await close();
}
console.log(bad ? bad + ' FAIL' : 'all pass');
