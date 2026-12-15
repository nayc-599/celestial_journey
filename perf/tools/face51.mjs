// Phase 51: the always-on face, the visor glow at small sizes, and the tunnel rings.
//   node face51.mjs <outdir>          env REDUCED=1 for the reduced-motion pass
import { open, atRest } from './common.mjs';
import fs from 'node:fs';
const out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
const reduced = !!process.env.REDUCED;
const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' + (reduced ? '&reduced=1' : '') });
const errs = new Set(); page.on('pageerror', e => errs.add(e.message));
const rest = async (ms = 500) => { await page.waitForTimeout(250); await page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 }); await page.waitForTimeout(ms); };
const goAct = async a => { const cur = await page.evaluate(() => window.__cj.act); if (cur !== a) { await page.evaluate(a => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(a); }, a); await rest(a === 5 ? 9000 : 5500); } };
const head = () => page.evaluate(() => { const c = window.__cj, T = THREE, v = c.rig.head.getWorldPosition(new T.Vector3()); v.project(c.camera); const F = c.face; return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (0.5 - v.y * 0.5) * innerHeight, px: F.px, small: F.small, name: F.name, lvl: F.lvl, key: F.key, op: F.mesh.material.opacity, col: F.mesh.material.color.getHexString(), rm: c.reducedMotion }; });
const shot = async (name, hd) => { const w = Math.max(48, Math.min(360, hd.px * 2.2)); await page.screenshot({ path: `${out}/${name}.png`, clip: { x: Math.max(0, Math.min(1280 - w, hd.x - w / 2)), y: Math.max(0, Math.min(720 - w, hd.y - w / 2)), width: w, height: w } }); };
let fail = 0; const bad = m => { fail++; console.log('  FAIL ' + m); };
for (const a of [0, 1, 2, 3, 4, 5, 6]) {
  await goAct(a); await page.mouse.move(20, 700);
  // keep the life system quiet so the idle face is what shows
  await page.evaluate(() => { const c = window.__cj, L = c.life || c.lifeInit(); L.next = performance.now() + 600000; L.nextPlay = L.next; });
  await page.waitForTimeout(a === 0 ? 9000 : 3500);            // at Origin, let the intro's wave finish
  // 14 s of the idle face: level, blinks, and what it glances at
  const log = await page.evaluate(() => new Promise(res => { const c = window.__cj, F = c.face, t0 = performance.now(); let blinks = 0, was = false, mn = 9, mx = 0, names = new Set(), gl = new Set(); const times = [];
    const f = () => { const b = /^idle\|1/.test(F.key); if (b && !was) { blinks++; times.push(((performance.now() - t0) / 1000).toFixed(1)); } was = b; mn = Math.min(mn, F.lvl); mx = Math.max(mx, F.lvl); names.add(F.name); gl.add(F.key.split('|').slice(2).join(',')); if (performance.now() - t0 < 14000) requestAnimationFrame(f); else res({ blinks, times, mn, mx, names: [...names], gl: [...gl] }); }; f(); }));
  const hd = await head(); await shot(`${reduced ? 'reduced-' : ''}idle-act${a}`, hd);
  console.log(`act ${a}: helmet ${hd.px.toFixed(1)} px, ${hd.small ? 'glow' : 'dots'}; showing '${log.names.join(',')}', level ${log.mn.toFixed(2)} to ${log.mx.toFixed(2)}, opacity ${hd.op.toFixed(2)}, colour #${hd.col}; ${log.blinks} blinks in 14 s at ${log.times.join(', ')} s`);
  if (log.names.join() !== 'idle') bad('the idle face was not the only face');
  if (Math.abs(log.mx - 0.4) > 0.02 || Math.abs(log.mn - 0.4) > 0.02) bad('idle level is not 0.4');
  if (reduced ? log.blinks !== 0 : (!hd.small && (log.blinks < 2 || log.blinks > 5))) bad(`blinks ${log.blinks}`);
  if (hd.small !== (hd.px < 24)) bad('glow / dots chosen on the wrong side of 24 px');
  // glance: the cursor near the helmet, then far away
  if (!hd.small) {
    await page.mouse.move(Math.min(1270, hd.x + 150), Math.max(5, hd.y - 60), { steps: 6 }); await page.waitForTimeout(700); const near = await head();
    await page.mouse.move(Math.min(1270, hd.x + 520) === hd.x + 520 ? hd.x + 520 : hd.x - 520, hd.y, { steps: 6 }); await page.waitForTimeout(700); const far = await head();
    console.log(`  cursor 160 px away: ${near.key}; 520 px away: ${far.key}`);
    if (reduced ? !/\|0\|0$/.test(near.key) : /\|0\|0$/.test(near.key)) bad('glance near the cursor');
    if (near.name === 'idle' && far.name === 'idle' && !/\|0\|0$/.test(far.key)) bad('glanced at a far cursor');
    await page.mouse.move(20, 700);
  }
  // an expression over it: the click pose
  if (!reduced) {
    await page.evaluate(() => { const c = window.__cj; c.life.sigEnd = -1e9; c.lifeBeat('sig', 60); });
    let peak = null; const t0 = Date.now(); const seen = [];
    while (Date.now() - t0 < 4500) { const h = await head(); if (!seen.length || seen[seen.length - 1] !== h.name) seen.push(h.name); if (h.name !== 'idle' && (!peak || h.lvl > peak.lvl)) { peak = h; if (h.lvl > 0.98 && !peak.shot) { await shot(`expr-act${a}`, h); peak.shot = 1; } } await page.waitForTimeout(60); }
    const back = await head();
    console.log(`  signature pose: ${seen.join(' > ')}; peak level ${peak ? peak.lvl.toFixed(2) : '-'}, colour #${peak ? peak.col : '-'}, ${peak && peak.small ? 'glow' : 'dots'}; afterwards '${back.name}' at ${back.lvl.toFixed(2)}`);
    if (!peak || peak.lvl < 0.98) bad('expression did not reach full brightness');
    if (back.name !== 'idle' || Math.abs(back.lvl - 0.4) > 0.03) bad('did not return to the idle face');
  }
}
console.log(errs.size ? 'page errors: ' + [...errs].join(' | ') : 'no errors'); console.log(fail ? `${fail} FAIL` : 'all pass');
await close();
