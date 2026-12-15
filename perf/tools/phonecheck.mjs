// Phase 33: does every act's copy and every label stay inside the frame at phone widths?
//   node phonecheck.mjs [WxH,WxH...]      default 390x844,430x932
import { open, atRest } from './common.mjs';
const sizes = (process.argv[2] || '390x844,430x932').split(',').map(s => s.split('x').map(Number));
let bad = 0;
for (const [w, h] of sizes) {
  const { page, close } = await open({ width: w, height: h, dpr: 2, query: 'debug=1' });
  page.on('pageerror', e => console.log('ERR', e.message));
  const NAMES = await page.evaluate(() => window.__cj.ACTS);
  for (let a = 0; a < NAMES.length; a++) {
    if (a > 0) { await page.evaluate(() => window.__cj.advance(1)); await page.waitForTimeout(300); await page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 }); }
    await page.waitForTimeout(a === 5 ? 9000 : 5000);
    const out = await page.evaluate(() => {
      const c = window.__cj, W = innerWidth, H = innerHeight, res = [];
      const test = (name, l, t, r, b) => { const e = []; if (l < -0.5) e.push('left ' + (-l).toFixed(0)); if (r > W + 0.5) e.push('right ' + (r - W).toFixed(0)); if (t < -0.5) e.push('top ' + (-t).toFixed(0)); if (b > H + 0.5) e.push('bottom ' + (b - H).toFixed(0)); if (e.length) res.push(name + ': ' + e.join(', ')); };
      c.overlays.forEach(o => { if (o.act !== c.act || !(o.op > 0.2)) return;
        // the text inside, not the positioned box around it
        // Phase 60: the contact copy's faint shade is a backdrop with no edge, not copy: it is left out of the box
        const sh = o.el.querySelector('[data-contact-shade]'); if (sh) sh.style.display = 'none';
        const rg = document.createRange(); rg.selectNodeContents(o.el); const b = rg.getBoundingClientRect(); if (sh) sh.style.display = ''; if (!b.width) return;
        test((o.fixed ? 'copy ' : 'label ') + JSON.stringify((o.el.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 34)), b.left, b.top, b.right, b.bottom); });
      if (c.act === 5 && c.islands) c.islands.forEach((I, i) => I.names.concat([I.cat]).forEach((m, k) => { if (!m.visible) return;
        const g = m.geometry.parameters, tex = m.material.map, used = tex && tex.used ? tex.used : 1;
        let l = 1e9, r = -1e9, t = 1e9, b = -1e9;
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) { const v = new THREE.Vector3(sx * g.width / 2 * used, sy * g.height / 2 * 0.5, 0).applyMatrix4(m.matrixWorld).project(c.camera); const x = (v.x * 0.5 + 0.5) * W, y = (0.5 - v.y * 0.5) * H; l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
        test('skills ' + c.NEB[I.cat_i].name + (k < I.names.length ? ' item ' + c.NEB[I.cat_i].items[k] : ' heading'), l, t, r, b); }));
      return res;
    });
    if (out.length) bad += out.length;
    console.log(`${w}x${h} ${NAMES[a]}: ${out.length ? '\n    ' + out.join('\n    ') : 'all inside'}`);
  }
  await close();
}
console.log(bad ? `OUTSIDE THE FRAME: ${bad}` : 'everything inside the frame');
