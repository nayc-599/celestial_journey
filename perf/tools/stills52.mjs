// Phase 52: reference stills. The rests under reduced motion, the idle face at each rest, and the
// tunnel's heartbeat face at tunnel distance.   node stills52.mjs <outdir>
import { open, atRest } from './common.mjs';
import fs from 'node:fs';
const out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
const rest = async (page, ms) => { await page.waitForTimeout(300); await page.waitForFunction(atRest, null, { timeout: 90000, polling: 100 }); await page.waitForTimeout(ms); };
const head = page => page.evaluate(() => { const c = window.__cj, T = THREE, v = c.rig.head.getWorldPosition(new T.Vector3()); v.project(c.camera); const F = c.face; return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (0.5 - v.y * 0.5) * innerHeight, px: F.px, small: F.small, name: F.name, lvl: F.lvl }; });
const crop = async (page, name, hd) => { const w = Math.max(64, Math.min(360, hd.px * 2.4)); await page.screenshot({ path: `${out}/${name}.png`, clip: { x: Math.max(0, Math.min(1280 - w, hd.x - w / 2)), y: Math.max(0, Math.min(720 - w, hd.y - w / 2)), width: w, height: w } }); };
for (const reduced of [true, false]) {
  const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' + (reduced ? '&reduced=1' : '') });
  for (let a = 0; a < 7; a++) {
    if (a > 0) { await page.evaluate(a => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(a); }, a); await rest(page, a === 5 ? 9000 : 6000); }
    await page.mouse.move(5, 715);
    await page.evaluate(() => { const c = window.__cj, L = c.life || c.lifeInit(); L.next = performance.now() + 600000; L.nextPlay = L.next; });
    await page.waitForTimeout(a === 0 ? 9000 : 3000);
    const hd = await head(page);
    if (reduced) await page.screenshot({ path: `${out}/reduced-rest-act${a}.png` });
    else { await crop(page, `idle-face-act${a}`, hd); console.log(`act ${a}: idle face '${hd.name}' at level ${hd.lvl.toFixed(2)}, helmet ${hd.px.toFixed(0)} px, ${hd.small ? 'glow' : 'dots'}`); }
  }
  if (!reduced) {
    await page.evaluate(() => { const c = window.__cj; c.jumpTo(2); }); await rest(page, 6000);
    await page.evaluate(() => { const c = window.__cj; c.trBegin(3, 0); c.tr.pin = 0; });
    for (const q of [0.25, 0.35, 0.45]) { await page.evaluate(q => { window.__cj.tr.pin = q; }, q); await page.waitForTimeout(700); const hd = await head(page); await page.screenshot({ path: `${out}/tunnel-${q}.png` }); await crop(page, `tunnel-face-${q}`, hd); console.log(`tunnel q ${q}: face '${hd.name}', helmet ${hd.px.toFixed(0)} px, ${hd.small ? 'glow' : 'dots'}`); }
  }
  await close();
}
