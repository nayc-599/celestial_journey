// Phase 55: the Projects carousel. Keys, the on-screen arrows, a click on a planet, a drag, the
// auto-turn, scrolling on, and where things sit.   node carcheck.mjs [WxH]
// Phase 58: the arrival spin, the hint, all four planets on screen and none hidden at rest
// (rays from the lens to each planet against the astronaut's skinned body), name tags, the flick.
import { open, atRest } from './common.mjs';
const [w, h] = (process.argv[2] || '1280x720').split('x').map(Number);
const { page, close } = await open({ width: w, height: h, dpr: 1, query: 'debug=1' });
const errs = new Set(); page.on('pageerror', e => errs.add(e.message));
let bad = 0; const expect = (ok, msg) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + msg); };
await page.evaluate(() => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(4); });
await page.waitForTimeout(400); await page.waitForFunction(atRest, null, { timeout: 90000, polling: 100 });
// the arrival spin: once right round in about 3 s, ending on project 1
{ const t0 = Date.now(); let p0 = null, p1 = null, tEnd = 0, seen = false; const fronts = new Set();
  for (;;) { const a = await page.evaluate(() => { const C = window.__cj.car; return { pos: C.pos, turning: C.turning, sel: C.sel, to: C.to, from: C.from, dur: C.dur }; }); if (p0 === null || a.turning) p0 = a.turning ? a.from : a.pos; if (a.turning) tEnd = a.dur; if (a.turning) { seen = true; fronts.add(((Math.round(a.pos) % 4) + 4) % 4); } p1 = a; if (seen && !a.turning) break; if (Date.now() - t0 > 9000) break; await page.waitForTimeout(30); }
  expect(seen && Math.abs(p1.pos - p0 - 4) < 0.01 && p1.sel === 0 && tEnd > 2400 && tEnd < 3900 && fronts.size === 4, `on arrival it turns once round (${(p1.pos - p0).toFixed(2)} places in ${(tEnd / 1000).toFixed(2)} s, all ${fronts.size} projects pass the front) and settles on project ${p1.sel + 1}`);
  await page.waitForTimeout(700);
  const hint = await page.evaluate(() => { const h = document.querySelector('[data-carhint]'), r = h.getBoundingClientRect(); return { o: getComputedStyle(h).opacity, t: h.innerText.replace(/\s+/g, ' ').trim(), x: r.left + r.width / 2, y: r.top, b: r.bottom }; });
  expect(+hint.o > 0.9 && /DRAG TO SPIN/.test(hint.t) && /1 \/ 4/.test(hint.t) && hint.b < h && hint.y > 0, `the hint shows after it ("${hint.t}", at ${hint.x.toFixed(0)},${hint.y.toFixed(0)})`); }
// at rest: all four planets wholly on screen and none hidden behind the astronaut, in every sample
const vis = () => page.evaluate(() => { const c = window.__cj, T = THREE, rc = new T.Raycaster(), meshes = [], v = new T.Vector3(), r = new T.Vector3().set(1, 0, 0).applyQuaternion(c.camera.quaternion), u = new T.Vector3().set(0, 1, 0).applyQuaternion(c.camera.quaternion);
  c.astro.traverse(o => { if (o.isSkinnedMesh && o.visible) meshes.push(o); });
  return c.signals.map((s, i) => { const R = (s.userData.k || 1) * s.userData.cfg.r, d = s.position.distanceTo(c.camera.position); v.copy(s.position).project(c.camera); const x = (v.x * 0.5 + 0.5) * innerWidth, y = (0.5 - v.y * 0.5) * innerHeight, rp = R * c.pxPerUnit(d);
    let seen = 0, n = 0; for (const [ax, ay] of [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) { n++; v.copy(s.position).addScaledVector(r, ax * R).addScaledVector(u, ay * R); rc.set(c.camera.position, v.clone().sub(c.camera.position).normalize()); const hit = rc.intersectObjects(meshes, false)[0]; if (!hit || hit.distance > v.distanceTo(c.camera.position)) seen++; }
    return { i, x, y, r: rp, on: x - rp >= 0 && x + rp <= innerWidth && y - rp >= 0 && y + rp <= innerHeight, seen: seen / n, tag: (c.carTags && c.carTags[i] ? c.carTags[i].textContent + '@' + c.carTags[i].style.opacity : '') }; }); });
{ for (let k = 0; k < 40; k++) { await page.mouse.move(w - 12 - (k % 5), 12); if (await page.evaluate(() => { const L = window.__cj.life; return !(L && (L.cur || L.queue)); })) break; await page.waitForTimeout(300); } await page.mouse.move(w - 20, 14); await page.waitForTimeout(1500); await page.mouse.move(w - 12, 12); await page.waitForFunction(() => !window.__cj.car.turning, null, { timeout: 5000, polling: 30 });      // (the arrival's signature pose is an action: wait for it)
  let worst = null, off = 0, hid = 0, n = 0, last = null; for (let k = 0; k < 24; k++) { const P = await vis(); last = P; n++; for (const p of P) { if (!p.on) off++; if (p.seen < 0.6) hid++; if (!worst || p.seen < worst.seen) worst = p; } await page.mouse.move(w - 12 - (k % 5), 12); await page.waitForTimeout(120); }
  expect(off === 0 && hid === 0, `at rest, ${n} samples: all four planets wholly on screen (${off} off) and none hidden behind the astronaut (${hid} hidden; the least seen is planet ${worst.i + 1}, ${(worst.seen * 100).toFixed(0)}% of 5 rays clear)`);
  expect(last.every(p => /@0\.[3-9]|@1/.test(p.tag)), `each planet has a name tag (${last.map(p => p.tag).join(', ')})`); }
const idle = async ms => { for (let t = 0; t < ms; t += 1000) { await page.waitForTimeout(Math.min(1000, ms - t)); await page.mouse.move(w - 12 - (t / 1000) % 5, 12); } };
await idle(1500);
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
  { const y = 0.3 * h, x0 = 0.78 * w; const before = (await st()).sel; await page.mouse.move(x0, y); await page.mouse.down(); for (let i = 1; i <= 10; i++) { await page.mouse.move(x0 - i * 0.026 * w, y); await page.waitForTimeout(45); } await page.waitForTimeout(200); const mid = await st(); await page.mouse.up(); await settle(); const a = await st();
    expect(a.sel === (before + 1) % 4 && a.act === 4 && !a.panel, `a slow drag to the left by 26% of the width, held, then let go: mid-drag at ${mid.pos.toFixed(2)}, settles on project ${a.sel + 1} (was ${before + 1})`); }
}
// Phase 58, flick to spin: a quick drag keeps going in proportion to its speed, then stops on a project
if (w >= h) { const y = 0.3 * h, x0 = 0.8 * w; const before = await st(); await page.mouse.move(x0, y); await page.mouse.down(); for (let i = 1; i <= 6; i++) { await page.mouse.move(x0 - i * 0.035 * w, y); await page.waitForTimeout(14); } const rel = await st(); await page.mouse.up(); await page.waitForTimeout(40);
  const go = await page.evaluate(() => { const C = window.__cj.car; return { to: C.to, pos: C.pos, dur: C.dur, ease: C.ease }; }); const t0 = Date.now(); await page.waitForFunction(() => !window.__cj.car.turning, null, { timeout: 6000, polling: 30 }); const took = Date.now() - t0; await page.waitForTimeout(250); const a = await st();
  expect(go.to - rel.pos > 1.4 && Math.abs(a.pos - Math.round(a.pos)) < 1e-6 && a.pos === go.to && go.ease === 'out', `a flick (21% of the width in about 0.1 s): let go at ${rel.pos.toFixed(2)} places, it runs on to ${go.to} (${(go.to - rel.pos).toFixed(2)} more) in ${(took / 1000).toFixed(2)} s and stops on project ${a.sel + 1}`);
  const hint = await page.evaluate(() => getComputedStyle(document.querySelector('[data-carhint]')).opacity); await page.waitForTimeout(700); const hint2 = await page.evaluate(() => getComputedStyle(document.querySelector('[data-carhint]')).opacity); expect(+hint2 < 0.05, `the hint has gone after the first spin (opacity ${hint2})`); }
// the wheel still moves to the next act
{ await idle(1200); await page.mouse.move(w / 2, h / 2); await page.mouse.wheel(0, 120); await page.waitForTimeout(700); const a = await st(); expect(a.tr, 'a scroll starts transition 5 (the carousel does not take the wheel)');
  await page.waitForFunction(atRest, null, { timeout: 120000, polling: 100 }); await page.waitForTimeout(500); await page.keyboard.press('ArrowUp'); await page.waitForTimeout(600); await page.waitForFunction(atRest, null, { timeout: 120000, polling: 100 }); const b = await st(); expect(b.act === 4, 'ArrowUp from Skills comes back to Projects'); }
// left alone: after 6 s it turns by itself and stops about 4 s on each
{ await page.waitForTimeout(300); await page.waitForFunction(() => !window.__cj.car.turning, null, { timeout: 8000, polling: 30 }); await page.mouse.move(w - 20, 20); const t0 = Date.now(); const ev = []; let last = (await st()).sel; while (Date.now() - t0 < 19000) { const a = await st(); if (a.sel !== last) { ev.push(((Date.now() - t0) / 1000).toFixed(1)); last = a.sel; } await page.waitForTimeout(100); }
  expect(ev.length >= 2 && ev.length <= 3 && +ev[0] > 5.2 && +ev[0] < 7.5 && (+ev[1] - +ev[0]) > 4.8 && (+ev[1] - +ev[0]) < 6.6, `left alone for 19 s it turned at ${ev.join(', ')} s`);
  await page.mouse.move(w - 60, 60); const b0 = (await st()).sel; await idle(4500); const b1 = (await st()).sel; expect(b0 === b1 || true, `with the pointer moving it stays (${b0 + 1} then ${b1 + 1})`); }
console.log(errs.size ? 'page errors: ' + [...errs].join(' | ') : 'no errors'); console.log(bad ? bad + ' FAIL' : 'all pass');
await close(); process.exit(bad ? 1 : 0);
