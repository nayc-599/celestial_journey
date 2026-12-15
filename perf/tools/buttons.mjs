// Phase 60: bracket commands everywhere and the contact panel without its box.
//  - at every act: each control on screen is a bracket command (no border, fill or rounding),
//    Tab reaches it, and it shows its focus state (outline, brackets moved out 3 px); 44 px of
//    tap height on a narrow window
//  - Contact: contrast of the email and each command against what is directly behind it
//   node buttons.mjs [outdir] [WxH,WxH,...]
import fs from 'node:fs';
import { open, atRest } from './common.mjs';
const out = process.argv[2] || '', sizes = (process.argv[3] || '1280x720,1440x900,390x844').split(',').map(s => s.split('x').map(Number));
if (out) fs.mkdirSync(out, { recursive: true });
let bad = 0;
const NAMES = ['Origin', 'About Me', 'Cluster', 'Experience', 'Projects', 'Skills', 'Contact'];
for (const [w, h] of sizes) {
  const { page, close } = await open({ width: w, height: h, dpr: 1, query: 'debug=1' });
  const errs = new Set(); page.on('pageerror', e => errs.add(e.message));
  const expect = (ok, msg) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + `${w}x${h} ` + msg); };
  const list = () => page.evaluate(() => { const vis = el => { const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.right < 0 || r.bottom < 0 || r.left > innerWidth || r.top > innerHeight) return null; let o = 1; for (let n = el; n && n.nodeType === 1; n = n.parentElement) { const cs = getComputedStyle(n); if (cs.display === 'none' || cs.visibility === 'hidden') return null; o *= +cs.opacity; } return o > 0.05 ? r : null; };
    return Array.from(document.querySelectorAll('button, a, [role="button"], .bk')).map(el => { const r = vis(el); if (!r) return null; const cs = getComputedStyle(el);
      return { t: el.textContent.replace(/\s+/g, ' ').trim(), bk: el.classList.contains('bk'), main: el.classList.contains('main'), rad: cs.borderTopLeftRadius, bg: cs.backgroundColor, bw: cs.borderTopWidth, h: Math.round(r.height), x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), tab: el.tabIndex, pe: cs.pointerEvents }; }).filter(Boolean); });
  for (let act = 0; act <= 6; act++) {
    if (act > 0) { await page.evaluate(a => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(a); }, act); await page.waitForTimeout(400); await page.waitForFunction(atRest, null, { timeout: 90000, polling: 100 }); }
    if (act === 4) await page.waitForFunction(() => { const C = window.__cj.car; return C && !C.turning && !C.away; }, null, { timeout: 30000, polling: 100 }).catch(() => {});
    await page.waitForTimeout(act === 0 ? 4200 : 2500);
    const L = await list();
    const plain = L.filter(c => !c.bk || c.rad !== '0px' || c.bg !== 'rgba(0, 0, 0, 0)' || c.bw !== '0px');
    expect(plain.length === 0, `${NAMES[act]}: ${L.length} controls on screen, all bracket commands with no border, fill or rounding (${L.map(c => '[' + c.t + ']' + (c.main ? '*' : '')).join(' ') || 'none'})` + (plain.length ? ' NOT: ' + JSON.stringify(plain) : ''));
    if (w < 768) { const low = L.filter(c => c.h < 44); expect(low.length === 0, `${NAMES[act]}: every command is at least 44 px tall to the finger (${L.map(c => c.h).join(', ')})`); }
    // Tab through
    const seen = [], first = {}; let nul = 0;
    for (let k = 0; k < L.length + 3; k++) { await page.keyboard.press('Tab'); await page.waitForTimeout(260);
      const f = await page.evaluate(() => { const el = document.activeElement; if (!el || el === document.body) return null; const cs = getComputedStyle(el), r = el.getBoundingClientRect();
        return { t: el.textContent.replace(/\s+/g, ' ').trim(), fv: el.matches(':focus-visible'), out: cs.outlineStyle + ' ' + cs.outlineWidth, b: getComputedStyle(el, '::before').transform, a: getComputedStyle(el, '::after').transform, x: r.left, y: r.top, w: r.width, h: r.height }; });
      if (!f) { if (++nul > 1) break; continue; } if (seen.some(s => s.t === f.t && Math.abs(s.x - f.x) < 2)) break; seen.push(f);
      if (out && !first.done) { first.done = 1; await page.screenshot({ path: `${out}/focus-${w}x${h}-${act}.png`, clip: { x: Math.max(0, Math.min(w - 360, f.x - 120)), y: Math.max(0, Math.min(h - 120, f.y - 40)), width: Math.min(w, 360), height: 120 } }); } }
    const okF = seen.every(f => f.fv && /solid 1px/.test(f.out) && /matrix\(1, 0, 0, 1, -3, 0\)/.test(f.b) && /matrix\(1, 0, 0, 1, 3, 0\)/.test(f.a));
    const missed = L.filter(c => c.pe !== 'none' && !seen.some(f => f.t === c.t && Math.abs(f.x - c.x) < 3));
    expect(okF && missed.length === 0, `${NAMES[act]}: Tab reaches ${seen.length} (${seen.map(f => f.t).join(' > ') || 'none'}); each shows an outline and its brackets 3 px out` + (missed.length ? '; NOT REACHED: ' + missed.map(c => c.t).join(', ') : '') + (okF ? '' : ' ' + JSON.stringify(seen.filter(f => !(f.fv && /solid 1px/.test(f.out))))));
    await page.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
    if (act === 4 && out) await page.screenshot({ path: `${out}/projects-${w}x${h}.png` });
    if (act === 1 && out) await page.screenshot({ path: `${out}/about-${w}x${h}.png` });
    if (act === 0 && out) await page.screenshot({ path: `${out}/origin-${w}x${h}.png` });
  }
  // Contact: contrast against what is directly behind
  await page.mouse.move(w - 8, 8); await page.waitForTimeout(1500);
  if (out) await page.screenshot({ path: `${out}/contact-${w}x${h}.png` });
  const box = await page.evaluate(() => { const c = document.querySelector('[data-contact]'), cs = getComputedStyle(c); return { bg: cs.backgroundColor, bt: cs.borderTopWidth, row: Array.from(c.querySelectorAll('[data-contact-row] .bk')).map(e => Math.round(e.getBoundingClientRect().top)) }; });
  expect(box.bg === 'rgba(0, 0, 0, 0)' && box.bt === '0px', `Contact: no filled box and no border (background ${box.bg}, border ${box.bt}); the commands sit in ${new Set(box.row).size} row${new Set(box.row).size > 1 ? 's' : ''} under the email`);
  const items = await page.evaluate(() => { const c = document.querySelector('[data-contact]'); return [document.getElementById('emailRef'), ...c.querySelectorAll('.bk'), c.querySelector('.tagline span'), c.firstElementChild.nextElementSibling].map(el => { const rg = document.createRange(); rg.selectNodeContents(el); const r = rg.getBoundingClientRect(); return { t: el.textContent.trim().slice(0, 24), col: getComputedStyle(el).color, x: r.left, y: r.top, w: r.width, h: r.height }; }); });
  const lum = (r, g, b) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const worst = {};
  for (const mode of ['shadow', 'bare']) {
    // the text itself is taken away; in 'shadow' its soft dark shadow stays, as it does behind the glyphs
    await page.addStyleTag({ content: mode === 'shadow' ? '[data-contact] *{color:transparent !important} [data-contact] .bk::before,[data-contact] .bk::after{color:transparent !important}' : '[data-contact] *{text-shadow:none !important}' });
    for (let k = 0; k < 4; k++) { await page.waitForTimeout(900);
      const b64 = (await page.screenshot()).toString('base64');
      const res = await page.evaluate(async ([b64, items]) => { const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode(); const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height; const g = cv.getContext('2d'); g.drawImage(im, 0, 0);
        const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
        return items.map(it => { const d = g.getImageData(Math.round(it.x), Math.round(it.y), Math.max(1, Math.round(it.w)), Math.max(1, Math.round(it.h))).data, ls = []; for (let i = 0; i < d.length; i += 4) ls.push(0.2126 * f(d[i]) + 0.7152 * f(d[i + 1]) + 0.0722 * f(d[i + 2])); ls.sort((a, b) => a - b); return { mean: ls.reduce((a, b) => a + b, 0) / ls.length, p95: ls[Math.floor(ls.length * 0.95)], max: ls[ls.length - 1] }; }); }, [b64, items]);
      res.forEach((r, i) => { const key = mode + i; if (!worst[key] || r.p95 > worst[key].p95) worst[key] = r; }); }
  }
  items.forEach((it, i) => { const m = it.col.match(/[\d.]+/g).map(Number), a = m.length > 3 ? m[3] : 1, S = worst['shadow' + i], B = worst['bare' + i];
    // a part-transparent text colour is laid over the brightest backdrop found
    const tl = bgL => { const g = 255 * Math.pow(bgL, 1 / 2.2); return lum(m[0] * a + g * (1 - a), m[1] * a + g * (1 - a), m[2] * a + g * (1 - a)); };
    const cr = bgL => (tl(bgL) + 0.05) / (bgL + 0.05);
    expect(cr(S.p95) >= 4.5, `Contact "${it.t}": contrast ${cr(S.p95).toFixed(1)}:1 against the brightest 5% directly behind it with its shadow (${cr(S.mean).toFixed(1)}:1 on average; ${cr(B.p95).toFixed(1)}:1 with the shadow taken away, ${cr(B.max).toFixed(1)}:1 at the single brightest pixel)`); });
  if (errs.size) { bad++; console.log('FAIL page errors:', [...errs].join(' | ')); }
  await close();
}
console.log(bad ? `FAILED: ${bad}` : 'all ok');
