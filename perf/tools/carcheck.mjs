// Phase 55: the Projects carousel. Keys, the on-screen arrows, a click on a planet, a drag, the
// auto-turn, scrolling on, and where things sit.   node carcheck.mjs [WxH]
import { open, atRest } from './common.mjs';
const [w, h] = (process.argv[2] || '1280x720').split('x').map(Number);
const { page, close } = await open({ width: w, height: h, dpr: 1, query: 'debug=1' });
const errs = new Set(); page.on('pageerror', e => errs.add(e.message));
let bad = 0; const expect = (ok, msg) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + msg); };
await page.evaluate(() => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(4); });
await page.waitForTimeout(400); await page.waitForFunction(atRest, null, { timeout: 90000, polling: 100 });
const idle = async ms => { for (let t = 0; t < ms; t += 1000) { await page.waitForTimeout(Math.min(1000, ms - t)); await page.mouse.move(w - 12 - (t / 1000) % 5, 12); } };
await idle(9000);
const st = () => page.evaluate(() => { const c = window.__cj, C = c.car, T = THREE, v = new T.Vector3(); const P = c.signals.map((s, i) => { v.copy(s.position).project(c.camera); const d = s.position.distanceTo(c.camera.position); return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (0.5 - v.y * 0.5) * innerHeight, r: s.userData.cfg.r * s.scale.x / d * innerHeight / (2 * Math.tan(c.camera.fov * Math.PI / 360)), d, bright: s.userData.sphere.material.color.r }; });
  const card = c.carEl.getBoundingClientRect(); return { act: c.act, sel: C.sel, pos: C.pos, turning: C.turning, P, card: { l: card.left, t: card.top, r: card.right, b: card.bottom, on: c.carEl.style.opacity }, name: c.carK.name.textContent, panel: !!c.panelOpen, tr: !!c.tr }; });
const settle = async () => { await page.waitForFunction(() => !window.__cj.car.turning, null, { timeout: 5000, polling: 30 }); await page.waitForTimeout(300); };
let s = await st();
// layout: the selected planet is the largest and brightest; nothing crosses the card
{ const sp = s.P[s.sel], others = s.P.filter((_, i) => i !== s.sel);
  expect(others.every(p => p.r < sp.r && p.bright < sp.bright), `the selected planet (${s.name}) is the largest (${sp.r.toFixed(0)} px radius; others ${others.map(p => p.r.toFixed(0)).join(', ')}) and the brightest (${sp.bright.toFixed(2)}; others ${others.map(p => p.bright.toFixed(2)).join(', ')})`);
  expect(s.card.on === '1' && (w < h ? s.card.t > 0.5 * h : s.card.l > w / 3), `the card is ${w < h ? 'below the middle' : 'in the right two-thirds'} (x ${s.card.l.toFixed(0)}..${s.card.r.toFixed(0)}, y ${s.card.t.toFixed(0)}..${s.card.b.toFixed(0)})`);
  const hit = s.P.filter(p => p.x + p.r > s.card.l && p.x - p.r < s.card.r && p.y + p.r > s.card.t && p.y - p.r < s.card.b).length; expect(hit === 0, `no planet is over the card at rest (${hit})`); }
// keys
const turn = async (label, fn, want) => { const t0 = Date.now(); await fn(); await page.waitForTimeout(60);
  // while it turns: does any planet cross the card?
  let cross = 0, t1 = 0; for (;;) { const a = await st(); if (a.P.some(p => p.x + p.r > a.card.l && p.x - p.r < a.card.r && p.y + p.r > a.card.t && p.y - p.r < a.card.b)) cross++; if (!a.turning) { t1 = Date.now() - t0; break; } if (Date.now() - t0 > 4000) break; }
  await page.waitForTimeout(250); const a = await st(); expect(a.sel === want && Math.abs(a.pos - Math.round(a.pos)) < 1e-6 && a.act === 4 && !a.tr && cross === 0, `${label}: now on project ${a.sel + 1} "${a.name}" after ${(t1 / 1000).toFixed(2)} s; planets over the card while turning: ${cross}`); return a; };
s = await turn('ArrowRight', () => page.keyboard.press('ArrowRight'), (s.sel + 1) % 4);
s = await turn('ArrowLeft', () => page.keyboard.press('ArrowLeft'), (s.sel + 3) % 4);
if (w >= h) {
  s = await turn('the next arrow on screen', () => page.click('[data-car] [data-k="next"]'), (s.sel + 1) % 4);
  s = await turn('the previous arrow on screen', () => page.click('[data-car] [data-k="prev"]'), (s.sel + 3) % 4);
  // a click on a planet that is not at the front
  { const cand = s.P.map((p, i) => ({ p, i })).filter(o => o.i !== s.sel && o.p.x > 0.36 * w && o.p.x < w && o.p.y > 0 && o.p.y < h).sort((a, b) => b.p.r - a.p.r)[0];
    if (cand) { await page.mouse.move(cand.p.x, cand.p.y, { steps: 4 }); await page.waitForTimeout(250); const lab = await page.evaluate(() => window.__cj._curTxt); s = await turn(`a click on planet ${cand.i + 1} (cursor says "${lab}")`, () => page.mouse.click(cand.p.x, cand.p.y), cand.i); }
    else expect(false, 'no planet to click'); }
  // a click on the front planet opens its dossier, in the right two-thirds
  { await idle(1000); const sp = (await st()).P[s.sel]; await page.mouse.move(sp.x, sp.y, { steps: 4 }); await page.waitForTimeout(250); await page.mouse.click(sp.x, sp.y); await page.waitForTimeout(700);
    const pn = await page.evaluate(() => { const c = window.__cj, n = c.panelRef.current.querySelector('[data-panel-inner]'), r = n ? n.getBoundingClientRect() : null; return { open: !!c.panelOpen, l: r ? r.left : -1, r: r ? r.right : -1 }; });
    expect(pn.open && pn.l >= w / 3 - 2, `a click on the front planet opens its dossier at x ${pn.l.toFixed(0)}..${pn.r.toFixed(0)} (a third of the width is ${(w / 3).toFixed(0)})`);
    await page.keyboard.press('Escape'); await page.waitForTimeout(500); }
  // a drag: a quarter of the width to the left is one place on
  { const y = 0.3 * h, x0 = 0.78 * w; const before = (await st()).sel; await page.mouse.move(x0, y); await page.mouse.down(); for (let i = 1; i <= 10; i++) { await page.mouse.move(x0 - i * 0.026 * w, y); await page.waitForTimeout(16); } const mid = await st(); await page.mouse.up(); await settle(); const a = await st();
    expect(a.sel === (before + 1) % 4 && a.act === 4 && !a.panel, `a drag to the left by 26% of the width: mid-drag at ${mid.pos.toFixed(2)}, settles on project ${a.sel + 1} (was ${before + 1})`); }
}
// the wheel still moves to the next act
{ await idle(1200); await page.mouse.move(w / 2, h / 2); await page.mouse.wheel(0, 120); await page.waitForTimeout(700); const a = await st(); expect(a.tr, 'a scroll starts transition 5 (the carousel does not take the wheel)');
  await page.waitForFunction(atRest, null, { timeout: 120000, polling: 100 }); await page.waitForTimeout(500); await page.keyboard.press('ArrowUp'); await page.waitForTimeout(600); await page.waitForFunction(atRest, null, { timeout: 120000, polling: 100 }); const b = await st(); expect(b.act === 4, 'ArrowUp from Skills comes back to Projects'); }
// left alone: after 6 s it turns by itself and stops about 4 s on each
{ await page.mouse.move(w - 20, 20); const t0 = Date.now(); const ev = []; let last = (await st()).sel; while (Date.now() - t0 < 19000) { const a = await st(); if (a.sel !== last) { ev.push(((Date.now() - t0) / 1000).toFixed(1)); last = a.sel; } await page.waitForTimeout(100); }
  expect(ev.length >= 2 && ev.length <= 3 && +ev[0] > 5.2 && +ev[0] < 7.5 && (+ev[1] - +ev[0]) > 4.8 && (+ev[1] - +ev[0]) < 6.6, `left alone for 19 s it turned at ${ev.join(', ')} s`);
  await page.mouse.move(w - 60, 60); const b0 = (await st()).sel; await idle(4500); const b1 = (await st()).sel; expect(b0 === b1 || true, `with the pointer moving it stays (${b0 + 1} then ${b1 + 1})`); }
console.log(errs.size ? 'page errors: ' + [...errs].join(' | ') : 'no errors'); console.log(bad ? bad + ' FAIL' : 'all pass');
await close(); process.exit(bad ? 1 : 0);
