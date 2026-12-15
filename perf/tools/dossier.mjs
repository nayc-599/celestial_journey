// Phase 60: every project dossier, at each size: it scrolls inside its own panel to the end by
// wheel, keys and touch, nothing is cut off, the wheel and keys never change act or turn the
// carousel while it is open, and Esc, the close command, the backdrop (and a pull down on a
// phone) close it with the focus handed back. Stills of each dossier at top and bottom.
//   node dossier.mjs [outdir] [WxH,WxH,...]
import fs from 'node:fs';
import { open, atRest } from './common.mjs';
const out = process.argv[2] || '', sizes = (process.argv[3] || '1280x720,1440x900,390x844').split(',').map(s => s.split('x').map(Number));
if (out) fs.mkdirSync(out, { recursive: true });
let bad = 0;
for (const [w, h] of sizes) {
  const { page, cdp, close } = await open({ width: w, height: h, dpr: 1, query: 'debug=1' });
  const errs = new Set(); page.on('pageerror', e => errs.add(e.message));
  const expect = (ok, msg) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + `${w}x${h} ` + msg); };
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await page.evaluate(() => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(4); });
  await page.waitForTimeout(400); await page.waitForFunction(atRest, null, { timeout: 90000, polling: 100 });
  await page.waitForFunction(() => { const C = window.__cj.car; return C && !C.turning && !C.away; }, null, { timeout: 30000, polling: 100 }).catch(() => {});
  await page.waitForTimeout(800);
  const st = () => page.evaluate(() => { const c = window.__cj, host = c.panelRef.current, b = host.querySelector('.pbody'), n = host.querySelector('[data-panel-inner]');
    const r = n ? n.getBoundingClientRect() : null, br = b ? b.getBoundingClientRect() : null, last = b && b.lastElementChild ? b.lastElementChild.getBoundingClientRect() : null;
    const links = b ? Array.from(b.querySelectorAll('.tagline')).find(x => /LINKS/.test(x.textContent)) : null, lr = links ? links.getBoundingClientRect() : null;
    const cards = b ? Array.from(b.querySelectorAll('.mbar')).length : 0;
    return { open: !!c.panelOpen, act: c.act, tr: !!c.tr, sel: c.car ? c.car.sel : -1, turning: c.car ? !!c.car.turning : false, top: b ? b.scrollTop : 0, max: b ? b.scrollHeight - b.clientHeight : 0,
      box: r ? [r.left, r.top, r.right, r.bottom].map(Math.round) : null, body: br ? [br.left, br.top, br.right, br.bottom].map(Math.round) : null, lastB: last ? last.bottom : 0, linksB: lr ? lr.bottom : 0, linksT: lr ? lr.top : 0,
      fade: host.querySelector('[data-sfade]') ? host.querySelector('[data-sfade]').style.opacity : '', bar: host.querySelector('[data-sbar]') ? host.querySelector('[data-sbar]').style.opacity : '',
      bg: n ? n.style.background : '', focusIn: host.contains(document.activeElement), focusOpen: document.activeElement === (c.carK && c.carK.open), bars: cards,
      stats: b ? Array.from(b.querySelectorAll('span')).filter(x => x.style.color === 'rgb(255, 179, 71)' && /clamp/.test(x.style.fontSize)).map(x => x.textContent + ' ' + x.nextElementSibling.textContent) : [],
      chips: b ? Array.from(b.querySelectorAll('span')).filter(x => getComputedStyle(x).borderTopWidth !== '0px').length : 0,
      sbw: b ? b.offsetWidth - b.clientWidth : 0 }; });
  const openIt = async i => { await page.evaluate(i => { const c = window.__cj; c.carK.open.focus(); c.openPanel(i); }, i); await page.waitForTimeout(1100); };
  const shut = async () => { await page.waitForTimeout(450); };
  const touch = async (x, y0, y1, n = 14) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
    for (let k = 1; k <= n; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 + (y1 - y0) * k / n }] }); await page.waitForTimeout(16); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(700); };
  const narrow = w < h;
  for (let i = 0; i < 4; i++) {
    await openIt(i); let s = await st(); const sel0 = s.sel, name = await page.evaluate(i => window.__cj.PROJECTS[i].name, i);
    const cx = (s.body[0] + s.body[2]) / 2, cy = (s.body[1] + s.body[3]) / 2, tag = `dossier ${i + 1} (${name})`;
    expect(s.open && s.focusIn, `${tag}: open at ${s.box.join(',')}, the focus is inside it`);
    expect(s.box[0] >= 0 && s.box[2] <= w && s.box[1] >= 0 && s.box[3] <= h, `${tag}: the panel is inside the window`);
    expect(/rgba\(9, 14, 32, 0\.92\)/.test(s.bg), `${tag}: the panel is navy at 92%`);
    expect(s.sbw === 0 && s.chips === 0, `${tag}: no browser scrollbar (${s.sbw} px) and no chips (${s.chips})`);
    expect(s.max <= 2 || (s.fade === '1' && s.bar === '1'), `${tag}: ${s.max.toFixed(0)} px more below; the bottom fade is ${s.fade === '1' ? 'on' : 'off'} and the amber indicator is ${s.bar === '1' ? 'shown' : 'hidden'}`);
    console.log(`     ${tag} stats: ${s.stats.join(' | ')}; bars: ${s.bars}`);
    if (out) await page.screenshot({ path: `${out}/dossier-${w}x${h}-${i + 1}-top.png` });
    // wheel over the panel, to the end and beyond
    await page.mouse.move(cx, cy);
    for (let k = 0; k < 40; k++) { await page.mouse.wheel(0, 240); await page.waitForTimeout(50); }
    await page.waitForTimeout(500); s = await st();
    expect(s.open && s.act === 4 && !s.tr && s.sel === sel0 && !s.turning && s.top >= s.max - 2, `${tag}: the wheel scrolls it to the end (${s.top.toFixed(0)} of ${s.max.toFixed(0)}) and 40 notches start nothing (act ${s.act}, project ${s.sel + 1})`);
    expect(s.lastB <= s.body[3] + 1 && s.linksB <= s.body[3] + 1 && s.linksT >= s.body[1] && (s.max <= 2 || s.fade === '0'), `${tag}: at the end the last line (${s.lastB.toFixed(0)}) and LINKS (${s.linksB.toFixed(0)}) are above the panel's bottom edge (${s.body[3]}); the fade is off`);
    if (out) await page.screenshot({ path: `${out}/dossier-${w}x${h}-${i + 1}-bottom.png` });
    // wheel over the backdrop
    await page.evaluate(() => { window.__cj.panelBody().scrollTop = 0; });
    await page.mouse.move(narrow ? w / 2 : 30, narrow ? 12 : h / 2);
    for (let k = 0; k < 4; k++) { await page.mouse.wheel(0, 240); await page.waitForTimeout(50); }
    await page.waitForTimeout(300); s = await st();
    expect(s.open && s.act === 4 && !s.tr && (s.max <= 2 || s.top >= Math.min(100, s.max - 2)), `${tag}: the wheel over the backdrop scrolls the dossier too (${s.top.toFixed(0)}) and starts nothing`);
    // keys
    await page.keyboard.press('Home'); await page.waitForTimeout(300); const k0 = (await st()).top;
    await page.keyboard.press('ArrowDown'); await page.waitForTimeout(500); const k1 = (await st()).top;
    await page.keyboard.press('PageDown'); await page.waitForTimeout(700); const k2 = (await st()).top;
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
    for (let k = 0; k < 12; k++) { await page.keyboard.press('PageDown'); await page.waitForTimeout(120); }
    await page.waitForTimeout(700); const k3 = await st();
    await page.keyboard.press('PageUp'); await page.waitForTimeout(700); const k4 = (await st()).top;
    await page.keyboard.press('End'); await page.waitForTimeout(300); s = await st();
    expect(k0 === 0 && (s.max <= 2 || (k1 >= Math.min(20, s.max - 2) && k2 >= k1 && k3.top >= k3.max - 2 && k4 < k3.top && s.top >= s.max - 2)) && s.open && s.act === 4 && !s.tr && s.sel === sel0 && !s.turning,
      `${tag}: keys scroll it (Home ${k0}, Down ${k1.toFixed(0)}, PageDown ${k2.toFixed(0)}, to the end ${k3.top.toFixed(0)}, PageUp ${k4.toFixed(0)}, End ${s.top.toFixed(0)}); left and right do not turn the carousel (project ${s.sel + 1}), act ${s.act}`);
    // touch
    await page.evaluate(() => { window.__cj.panelBody().scrollTop = 0; });
    await touch(cx, Math.min(h - 40, cy + 150), Math.max(s.body[1] + 20, cy - 150)); s = await st();
    for (let k = 0; k < 12 && s.top < s.max - 2; k++) { await touch(cx, Math.min(h - 40, cy + 150), Math.max(s.body[1] + 20, cy - 150)); s = await st(); }
    expect(s.open && s.act === 4 && !s.tr && s.top >= s.max - 2, `${tag}: a finger scrolls it to the end (${s.top.toFixed(0)} of ${s.max.toFixed(0)}) and starts nothing`);
    // closing: Esc (and a wheel straight after starts nothing), the close command, the backdrop
    await page.keyboard.press('Escape'); await page.mouse.wheel(0, 240); await page.waitForTimeout(40); await page.mouse.wheel(0, 240); await shut(); s = await st();
    expect(!s.open && s.focusOpen && !s.tr && s.act === 4, `${tag}: Esc closes it, the focus is back on the planet's OPEN DOSSIER command, and the wheel still turning starts nothing`);
    await openIt(i); await page.click('#panelRef [data-close]'); await shut(); s = await st();
    expect(!s.open && s.focusOpen, `${tag}: the close command closes it`);
    await openIt(i); await page.mouse.click(narrow ? w / 2 : 30, narrow ? 14 : h / 2); await shut(); s = await st();
    expect(!s.open, `${tag}: a click on the backdrop closes it`);
    if (narrow) {
      await openIt(i); s = await st();
      expect(s.box[3] >= h - 1 && s.box[0] <= 0 && s.box[2] >= w && s.box[3] - s.box[1] >= h * 0.9, `${tag}: on a phone it is a sheet from the bottom edge, ${(100 * (s.box[3] - s.box[1]) / h).toFixed(0)}% of the height`);
      await touch(w / 2, s.box[1] + 30, s.box[1] + 90); let s2 = await st();
      expect(s2.open, `${tag}: a short pull (60 px) leaves it open`);
      await touch(w / 2, s.box[1] + 30, s.box[1] + 280); await shut(); s2 = await st();
      expect(!s2.open && s2.act === 4 && !s2.tr, `${tag}: a pull down closes it`);
    }
    await page.waitForTimeout(300);
  }
  // an experience log uses the same panel
  await page.evaluate(() => { const c = window.__cj; c.jumpTo(3); });
  await page.waitForTimeout(400); await page.waitForFunction(atRest, null, { timeout: 90000, polling: 100 });
  for (let i = 0; i < 4; i++) {
    await page.evaluate(i => window.__cj.openLogPanel(i), i); await page.waitForTimeout(900); let s = await st();
    await page.mouse.move((s.body[0] + s.body[2]) / 2, (s.body[1] + s.body[3]) / 2);
    for (let k = 0; k < 30; k++) { await page.mouse.wheel(0, 240); await page.waitForTimeout(40); }
    await page.waitForTimeout(400); s = await st();
    expect(s.open && s.act === 3 && !s.tr && s.top >= s.max - 2 && s.lastB <= s.body[3] + 1 && s.chips === 0, `log ${i + 1}: scrolls to the end (${s.top.toFixed(0)} of ${s.max.toFixed(0)}), starts nothing, no chips`);
    if (out && i === 2) await page.screenshot({ path: `${out}/log-${w}x${h}-${i + 1}-bottom.png` });
    await page.keyboard.press('Escape'); await shut();
  }
  if (errs.size) { bad++; console.log('FAIL page errors:', [...errs].join(' | ')); }
  await close();
}
console.log(bad ? `FAILED: ${bad}` : 'all ok');
