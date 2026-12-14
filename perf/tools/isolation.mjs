// Act isolation: plays the journey forward, backward and through logbook jumps and, at every
// rest, lists anything on screen that belongs to another act.
//   node isolation.mjs
import { open, atRest } from './common.mjs';
const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' });
const errs = new Set(); page.on('pageerror', e => errs.add(e.message + ' @ ' + ((e.stack || '').split('\n')[1] || '').trim()));
const rest = async () => { await page.waitForTimeout(300); await page.waitForFunction(atRest, null, { timeout: 90000, polling: 100 }); await page.waitForTimeout(2200); };
const check = () => page.evaluate(() => {
  const c = window.__cj, act = c.act, bad = [], p = c.ANCHORS[act];
  const shown = el => { if (!el) return false; const s = getComputedStyle(el); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.05) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  // act groups: only this act's (Observer also shows the home group; Skills shows the planet as a backdrop)
  c.actGroups.forEach((g, i) => { if (!g.visible || i === act) return; if (i === 0 && act === 1) return; if (i === 6 && act === 5) return; bad.push('group ' + i); });
  const ob = (name, o, acts) => { if (o && o.visible && acts.indexOf(act) < 0) { let v = o, vis = true; while (v) { if (!v.visible) vis = false; v = v.parent; } if (vis) bad.push(name); } };
  ob('planetoid', c.ground, [0, 1]); ob('ringed planet', c.planet, [5, 6]);
  if (c.signals) c.signals.forEach((s, i) => ob('project planet ' + i, s, [4]));
  if (c.islands) c.islands.forEach((I, i) => { ob('platform ' + i, I.grp, [5]); if (act !== 5) { if (I.cat.visible) bad.push('skill category ' + i); if (I.names.some(m => m.visible)) bad.push('skill names ' + i); } });
  // copy blocks and other ranged overlays: only those whose range holds this act's anchor
  document.querySelectorAll('[data-range]').forEach(el => { const r = el.getAttribute('data-range').split(',').map(Number); const own = act === 3 && r[0] >= 0.279 && r[1] <= 0.5; if (shown(el) && !own && (p < r[0] || p > r[1])) bad.push('overlay range ' + r.join('-') + ' "' + (el.textContent || '').trim().slice(0, 24) + '"'); });
  const dom = (name, el, acts) => { if (shown(el) && acts.indexOf(act) < 0) bad.push(name); };
  dom('contact block', document.querySelector('[data-range="0.716,1.001"]'), [6]);
  if (c.glintNotes) c.glintNotes.forEach((n, i) => dom('glint note ' + i, n, [6]));
  if (c.glintRet) c.glintRet.forEach((n, i) => dom('glint reticle ' + i, n, [6]));
  dom('orbit hint', c.orbitHintRef && c.orbitHintRef.current, [6]); dom('orbit reset', c.resetRef && c.resetRef.current, [6]);
  dom('sync card', c._sync && c._sync.el, [1]); dom('pose overlay', c._po && c._po.cv, [1]); dom('pulse tag', c._pulseTag, [4]);
  dom('home coordinates', document.getElementById('coordRef'), [0]);
  if (c.reticles) c.reticles.forEach((r, i) => dom('project reticle ' + i, r, [4]));
  if (c.trEls) ['pulse', 'helm', 'charge', 'wipe', 'wash', 'fade'].forEach(k => { if (c.trEls[k] && shown(c.trEls[k])) bad.push('transition hud ' + k); });
  if (c.trGroup && c.trGroup.visible) bad.push('transition lines');
  return { act, cursor: c._curTxt || '', hint: c._hintTxt || '', bad };
});
let fails = 0;
const report = async label => { const r = await check(); if (r.bad.length) fails++; console.log(label.padEnd(34), 'act', r.act, '|', r.bad.length ? 'LEAK: ' + r.bad.join('; ') : 'clean'); };
await page.waitForTimeout(1500); await report('start');
for (let a = 1; a <= 6; a++) { await page.evaluate(() => window.__cj.advance(1)); await rest(); await report('forward'); if (a === 5) {
  const P = await page.evaluate(() => { const c = window.__cj; return c.islands.map(I => { const v = I.grp.position.clone().project(c.camera); return [Math.round((v.x * .5 + .5) * 1280), Math.round((-v.y * .5 + .5) * 720)]; }); });
  await page.mouse.move(P[2][0], P[2][1] - 20); await page.waitForTimeout(900); await report('  Skills, hovering right station');
  await page.mouse.click(P[1][0], P[1][1] - 20); await page.waitForTimeout(1600); await report('  Skills, upper-left focused');
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(1600); await report('  Skills, right focused');
  await page.mouse.move(5, 5);
} }
for (let a = 5; a >= 0; a--) { await page.evaluate(() => window.__cj.advance(-1)); await rest(); await report('backward'); }
await page.evaluate(() => { const c = window.__cj; c.collected = c.collected.map(() => true); });
for (const a of [5, 1, 6, 3, 5, 0, 4, 2, 6, 5]) { await page.evaluate(a => window.__cj.jumpTo(a), a); await rest(); await report('jump to ' + a); }
console.log(fails ? fails + ' rests with something from another act' : 'nothing from another act at any rest');
console.log(errs.size ? [...errs].join('\n') : 'no errors');
await close();
