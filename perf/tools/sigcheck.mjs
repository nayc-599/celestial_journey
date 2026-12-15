// Phase 50: the signature pose at every act. After arriving it plays once, about 2.5 s later;
// a click on the astronaut plays it again; a second click inside the 1.5 s cooldown does not;
// the pointer over the astronaut shows the label and the rim; each pose has its face.
//   node sigcheck.mjs [acts]         REDUCED=1: no poses, the face still answers a click
import { open, atRest } from './common.mjs';
const acts = (process.argv[2] || '0,1,2,3,4,5,6').split(',').map(Number), reduced = !!process.env.REDUCED;
const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' + (reduced ? '&reduced=1' : '') });
const errs = new Set(); page.on('pageerror', e => errs.add(e.message));
let bad = 0; const expect = (ok, msg) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + msg); };
const FACES = ['happy', 'wink', 'star', 'proud', 'sparkle', 'determined', 'heart'];
// watches the life layer for `ms`: when a sig started (relative to now), how long it ran, the face it showed
const watch = ms => page.evaluate(ms => new Promise(res => { const c = window.__cj, t0 = performance.now(); let s = -1, e = -1, face = '', n = 0, was = false, camMove = 0, turn = 0, big = 1, shift = 0, hold = 0; const cam0 = c.camera.position.clone(), q0 = c.camera.quaternion.clone(), V = new THREE.Vector3(), sz = () => 1 / c.astro.position.distanceTo(c.camera.position), xy = () => { V.copy(c.astro.position).project(c.camera); return [V.x * innerWidth / 2, V.y * innerHeight / 2]; }; const z0 = sz(), p0 = xy();
  const step = () => { const t = performance.now() - t0, on = !!(c.life && c.life.cur && c.life.cur.name === 'sig'); if (on && !was) { n++; if (s < 0) s = t; } if (!on && was && e < 0) e = t; was = on; if (on && c.face && c.face.name && c.face.name !== 'idle') face = c.face.name; camMove = Math.max(camMove, c.camera.position.distanceTo(cam0)); turn = Math.max(turn, c.camera.quaternion.angleTo(q0) * 57.3);
    { const r = sz() / z0; big = Math.max(big, r); if (r > 1.47) hold += 1 / 60; if (c._cu && c._cu.t > 0) { const dir = c.astro.position.clone().sub(cam0), L = dir.length(); dir.normalize(); const mv = c.camera.position.clone().sub(cam0), side = mv.addScaledVector(dir, -mv.dot(dir)).length(); shift = Math.max(shift, side / L * innerHeight / (2 * Math.tan(c.camera.fov * Math.PI / 360))); } }
    if (t < ms) requestAnimationFrame(step); else res({ start: s, end: e, face, n, faceNow: c.face && c.face.name, lvl: c.face && c.face.lvl, camMove, turn, big, shift, hold, back: c._cu && c._cu.t === 0 ? 1 : sz() / z0, ok: !!(c._cu && c._cu.ok), why: c._cu ? c._cu.why : '' }); };
  requestAnimationFrame(step); }), ms);
const astroXY = () => page.evaluate(() => { const c = window.__cj, v = c.astro.position.clone(); v.y += 0.45 * c.astro.scale.x; v.project(c.camera); return [(v.x * 0.5 + 0.5) * innerWidth, (0.5 - v.y * 0.5) * innerHeight]; });
for (const a of acts) {
  await page.mouse.move(30, 690);
  await page.evaluate(a => { const c = window.__cj; c.collected = c.collected.map(() => true); if (c.act !== a) c.jumpTo(a); else c._arrT = performance.now(); }, a);
  await page.waitForTimeout(300); await page.waitForFunction(() => { const c = window.__cj; return !c.tr && !c.nav && !c.jumping && !c._astroBusy && !c.introActive; }, null, { timeout: 60000, polling: 50 });
  const since = a === 0 ? await page.evaluate(() => performance.now() - window.__cj._arrT) : 0;
  const w1 = await watch(7500);
  if (reduced) expect(w1.n === 0, `act ${a}: reduced motion, no pose after arriving`);
  else expect(w1.n === 1 && w1.start + since > (a === 0 ? 1200 : 2000) && w1.start + since < 4500 && w1.end - w1.start > 1400 && w1.end - w1.start < 2700 && w1.face === FACES[a], `act ${a}: plays once after arriving (${w1.n} time(s), ${((w1.start + since) / 1000).toFixed(1)} s after, lasting ${((w1.end - w1.start) / 1000).toFixed(1)} s, face "${w1.face}")`);
  const [x, y] = await astroXY(); await page.mouse.move(x - 40, y - 30); await page.mouse.move(x, y, { steps: 6 }); await page.waitForTimeout(700);
  const hv = await page.evaluate(() => { const c = window.__cj; return { astro: !!(c.cur && c.cur.astro), rim: c._rimW || 0, label: c.cursorRef.current ? c.cursorRef.current.textContent : '' }; });
  expect(hv.astro && hv.rim > 0.8 && /HELLO/.test(hv.label), `act ${a}: pointer on the astronaut: hit ${hv.astro}, rim ${hv.rim.toFixed(2)}, label "${hv.label.trim()}"`);
  await page.mouse.down(); await page.mouse.up();
  const w2 = await watch(3600);
  // Phase 54: the close-up
  if (reduced) expect(w2.big < 1.01, `act ${a}: reduced motion, no close-up`);
  else if (w2.ok) expect(w2.big > 1.46 && w2.big < 1.54 && w2.turn < 0.25 && w2.shift < 8 && Math.abs(w2.back - 1) < 0.02, `act ${a}: close-up to ${w2.big.toFixed(2)} x its rest size, held ${w2.hold.toFixed(1)} s, back to ${w2.back.toFixed(3)} x; the camera turns ${w2.turn.toFixed(3)} deg, the camera's sideways drift is worth ${w2.shift.toFixed(1)} px`);
  else expect(w2.big < 1.01, `act ${a}: no close-up (${w2.why}); the pose plays, size stays ${w2.big.toFixed(2)} x`);
  if (reduced) expect(w2.n === 0 && w2.face === '' , `act ${a}: reduced motion, a click plays no pose`);
  else expect(w2.n === 1 && w2.start < 900 && w2.face === FACES[a], `act ${a}: a click on it plays the pose (${w2.n}, after ${(w2.start / 1000).toFixed(2)} s, face "${w2.face}")`);
  if (reduced) { await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(350); const f = await page.evaluate(() => { const c = window.__cj; return { n: c.face && c.face.name, l: c.face && c.face.lvl }; }); expect(f.l > 0.6, `act ${a}: reduced motion, the click brightens the face ("${f.n}", level ${(f.l || 0).toFixed(2)})`); }
  else {
    // inside the cooldown: nothing; after it: again
    await page.mouse.down(); await page.mouse.up(); const w3 = await watch(1200);
    expect(w3.n === 0, `act ${a}: a click inside the 1.5 s cooldown plays nothing (${w3.n})`);
    await page.waitForTimeout(600); { const [x2, y2] = await astroXY(); await page.mouse.move(x2, y2, { steps: 3 }); await page.waitForTimeout(150); } await page.mouse.down(); await page.mouse.up(); const w4 = await watch(3400);
    expect(w4.n === 1, `act ${a}: after the cooldown it plays again (${w4.n})`);
  }
}
console.log(errs.size ? 'page errors: ' + [...errs].join(' | ') : 'no errors');
await close(); process.exit(bad ? 1 : 0);
