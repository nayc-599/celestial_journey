// The glow cap, on pinned frames: in every sampled frame of the given transitions the blown
// amber glow must cover no more than 6% of the figure's box and no blob of it may be wider than
// a quarter of the figure's height (see glowIn in common.mjs). Pinned frames are stills, so the
// trail is judged at a standstill, its worst case. Only the figure's own glow counts: each frame
// is drawn again without the trail and the chest lamp, and what is blown there too is left out.
// record.mjs GLOW=1 checks the frames in motion.
//   node glowcheck.mjs [k,k] [step]        default 3,4 and 0.02
//   SHOTS=dir keeps the crop of the worst frame of each transition
import { open, atRest, figureBox, glowClip, glowIn, GLOW_CAP } from './common.mjs';
import fs from 'node:fs';
const ks = (process.argv[2] || '3,4').split(',').map(Number), step = +(process.argv[3] || 0.02);
const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' });
const errs = new Set(); page.on('pageerror', e => errs.add(e.message));
const rest = async (ms = 500) => { await page.waitForTimeout(250); await page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 }); await page.waitForTimeout(ms); };
let fail = 0;
for (const k of ks) {
  await page.evaluate(a => { const c = window.__cj; c.collected = c.collected.map(() => true); if (c.act !== a) c.jumpTo(a); }, k - 1);
  await rest(5500);
  await page.evaluate(k => { const c = window.__cj; c.trBegin(k, 0); c.tr.pin = 0; }, k);
  const rows = [];
  for (let q = 0; q <= 1.0001; q += step) {
    await page.evaluate(q => { window.__cj.tr.pin = q; }, q);
    await page.waitForTimeout(1600);                                   // long enough for the trail to pile up as far as it will
    const box = await figureBox(page); if (!box) continue;
    const G = glowClip(box); if (!G) continue;
    const png = await page.screenshot({ clip: G.clip });
    // the same frame without the figure's own glows (trail, lamp, halo): what is blown there too is the scene's, not its own
    await page.evaluate(() => { const c = window.__cj; c.trail.visible = false; c.chest.spr.visible = c.chest.patch.visible = false; });
    await page.waitForTimeout(120);
    const base = await page.screenshot({ clip: G.clip });
    await page.evaluate(() => { const c = window.__cj; c.trail.visible = true; c.chest.spr.visible = c.chest.patch.visible = true; });
    const m = await glowIn(page, png, 'image/png', G, false, base);
    rows.push({ q: +q.toFixed(3), share: m.share, w: m.width, png });
  }
  const worst = rows.reduce((a, r) => r.share > a.share ? r : a, rows[0]), wide = rows.reduce((a, r) => r.w > a.w ? r : a, rows[0]);
  const bad = rows.filter(r => r.share > GLOW_CAP.share || r.w > GLOW_CAP.width);
  console.log(`transition ${k}: ${rows.length} frames; most of the figure's box blown ${(worst.share * 100).toFixed(1)}% at q=${worst.q}; widest blown blob ${(wide.w * 100).toFixed(0)}% of the figure's height at q=${wide.q}`);
  console.log(bad.length ? `  FAIL: over the cap (${GLOW_CAP.share * 100}% of the box, ${GLOW_CAP.width * 100}% of the height) in ${bad.length} frames: q ${bad.map(r => r.q + ':' + (r.share * 100).toFixed(0) + '%/' + (r.w * 100).toFixed(0) + '%').join(' ')}` : `  within the cap (${GLOW_CAP.share * 100}% of the box, ${GLOW_CAP.width * 100}% of the height) in every frame`);
  if (bad.length) fail = 1;
  if (process.env.SHOTS) { fs.mkdirSync(process.env.SHOTS, { recursive: true }); fs.writeFileSync(`${process.env.SHOTS}/glow-t${k}-share-q${worst.q}.png`, worst.png); fs.writeFileSync(`${process.env.SHOTS}/glow-t${k}-wide-q${wide.q}.png`, wide.png); }
  await page.evaluate(() => { const c = window.__cj; c.tr.pin = undefined; c.tr.q = 1; });
  await rest(800);
}
console.log(errs.size ? 'page errors: ' + [...errs].join(' | ') : 'no errors');
await close();
process.exit(fail);
