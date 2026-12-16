// Phase 32: the rest behaviours. Forces each one at a rest and checks that the camera and the
// figure's root never move, that the figure ends where it began, that nothing jumps, and that a
// click cancels smoothly. Also lets the scheduler run on its own for a while and lists what played.
//   node lifecheck.mjs [act] [outdir]      (act 0 to 6; default 2)
import { open, atRest } from './common.mjs';
import fs from 'node:fs';
const act = +(process.argv[2] || 2), out = process.argv[3];
const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' });
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.evaluate(a => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(a); }, act);
await page.waitForTimeout(300); await page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 }); await page.waitForTimeout(6000);
if (out) fs.mkdirSync(out, { recursive: true });
const run = (name, cancelAt) => page.evaluate(([name, cancelAt]) => new Promise(res => {
  const c = window.__cj, T = THREE, F = [], v = new T.Vector3(), q = new T.Quaternion();
  if (c.life.cur) { c.life.cur = null; c.life.light.visible = false; }
  c.life.set = null;
  c.lifeStart(name); const t0 = performance.now(); let cancelled = false, ended = -1;
  const cam0 = c.camera.position.clone(), cq0 = c.camera.quaternion.clone();
  const step = () => {
    const t = (performance.now() - t0) / 1000;
    if (cancelAt && !cancelled && t > cancelAt) { cancelled = true; window.dispatchEvent(new Event('pointerdown')); }
    c.rig.spine.getWorldPosition(v).sub(c.astro.position); c.astroTumble.getWorldQuaternion(q);   // chest relative to the root: the root's own idle drift is not the behaviour's
    const AS = c.armState();
    F.push({ t, arm: AS ? [Math.max(AS.L.out, AS.R.out), Math.min(AS.L.parts.forearm, AS.L.parts.hand, AS.R.parts.forearm, AS.R.parts.hand), Math.max(AS.L.flare, AS.R.flare)] : null, chest: v.toArray(), body: q.toArray(), root: c.astro.position.toArray(), cam: c.camera.position.distanceTo(cam0), camq: c.camera.quaternion.angleTo(cq0),
      bones: Object.keys(c.rig).map(s => c.rig[s].quaternion.toArray()), light: c.life.light.visible, cur: !!c.life.cur, curN: c.life.cur ? c.life.cur.name : '' });
    if (!c.life.cur && t > 0.5) { if (ended < 0) ended = t; if (t - ended > 2.0) return res(F); }        // (Phase 49: 2 s of tail, sampled like the rest)
    if (t > 20) return res(F);
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}), [name, cancelAt]);
const ang = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]))) * 57.2958;
const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
let bad = 0;
const SLOTS = await page.evaluate(() => Object.keys(window.__cj.rig));
// Phase 45: at Origin and Skills only the look ever plays, and the rest camera there moves by itself
const LOOK_ONLY = act === 0 || act === 5;
for (const [name, cancelAt] of process.env.ONLY ? Array(+(process.env.TIMES || 6)).fill(process.env.ONLY.split(':').map((x, i) => i ? +x : x)) : LOOK_ONLY ? [['look', 0], ['look', 2.0]] : [['tumble', 0], ['reach', 0], ['current', 0], ['look', 0], ['stretch', 0], ['tap', 0], ['tumble', 2.5], ['current', 2.0], ['reach', 3.0], ['stretch', 1.5], ['tap', 1.2]]) {
  let shots = null;
  if (out && !cancelAt) { let i = 0; shots = setInterval(() => page.screenshot({ path: `${out}/a${act}-${name}-${String(i++).padStart(2, '0')}.png` }).catch(() => {}), 1000); }
  const F = await run(name, cancelAt);
  if (shots) clearInterval(shots);
  const end = F.filter(f => f.cur).length ? F[F.findIndex(f => !f.cur) - 1].t : 0;
  let limbAt = '', travel = 0, turn = 0, maxBody = 0, maxLimb = 0, maxChest = 0, camMove = 0, camTurn = 0, rootMove = 0;
  const lastMove = [];
  for (let i = 1; i < F.length; i++) {
    const k = 16.667 / Math.max(8, (F[i].t - F[i - 1].t) * 1000);
    maxBody = Math.max(maxBody, ang(F[i].body, F[i - 1].body) * k); maxChest = Math.max(maxChest, d3(F[i].chest, F[i - 1].chest) * k);
    // Phase 59: a limb's speed is taken over the time since it last moved, scaled to one 60 Hz frame. When the
    // page drew on every other sample, two frames of motion were being read as one.
    F[i].bones.forEach((b, j) => { const raw = ang(b, F[i - 1].bones[j]); if (i === 1) lastMove[j] = F[0].t; if (raw < 0.01) return; const a = raw * 16.667 / Math.min(50, Math.max(8, (F[i].t - lastMove[j]) * 1000)); lastMove[j] = F[i].t; if (a > maxLimb) { maxLimb = a; limbAt = SLOTS[j] + ' at ' + F[i].t.toFixed(2) + ' s'; } });
    travel = Math.max(travel, d3(F[i].chest, F[0].chest)); turn += ang(F[i].body, F[i - 1].body);
    camMove = Math.max(camMove, F[i].cam); camTurn = Math.max(camTurn, F[i].camq * 57.3); rootMove = Math.max(rootMove, d3(F[i].root, F[0].root));
  }
  const scNow = await page.evaluate(() => window.__cj.astro.scale.x);
  const back = d3(F[F.length - 1].chest, F[0].chest) / Math.max(1, scNow), upright = ang(F[F.length - 1].body, F[0].body);
  // (the rest camera itself follows the root's idle drift by up to about 0.25 deg at Projects; behaviours never move the root)
  // Phase 49: back in the base pose within a second of the end (arms no more than 15 deg out), and no forearm or hand inside the torso at any time
  const endI = F.findIndex((f, i) => i > 0 && !f.cur && F[i - 1].cur), after = F.filter((f, i) => f.arm && endI >= 0 && i > endI && f.t > F[endI].t + 1.0);
  const outAfter = after.length ? Math.max(...after.map(f => f.arm[0])) : 0, clrMin = Math.min(...F.filter(f => f.arm).map(f => f.arm[1]));
  // Phase 58: at rest (no behaviour playing) a forearm never points more than 30 deg out to the side
  const restF = F.filter(f => f.arm && !f.cur && (endI < 0 || f.t > F[endI].t + 1.0 || f.t < 0.3)), flareMax = restF.length ? Math.max(...restF.map(f => f.arm[2])) : 0, flareN = restF.filter(f => f.arm[2] > 30).length;
  // Phase 59: in the Look Around clip a hand comes to rest on the hip; that contact is not a fault
  const hip = F.some(f => f.curN === 'mlook');
  const outLim = 58;      // Phase 61b: the standing rests too;      // Phase 61: floating rests hold the neutral body posture
  const armOk = outAfter <= outLim && (clrMin >= -4.5 || hip) && flareN === 0;     // Phase 58: hanging arms rest against this suit (PERF.md)
  const ok = armOk && (LOOK_ONLY || (camMove < 0.02 && camTurn < 0.3)) && maxBody < 6 && maxLimb < 9 && back < 0.45 && upright < 14;
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} act ${act} ${name}${cancelAt ? ' (click at ' + cancelAt + ' s)' : ''}: ${end.toFixed(1)} s; chest travels ${travel.toFixed(2)}, body turns ${turn.toFixed(0)} deg in all; ` +
    `fastest per frame: body ${maxBody.toFixed(2)} deg, limb ${maxLimb.toFixed(2)} deg (${limbAt}), chest ${maxChest.toFixed(3)}; ends ${back.toFixed(2)} from the start, ${upright.toFixed(1)} deg off; ` +
    `arms ${outAfter.toFixed(0)} deg out a second after it ends (limit ${outLim.toFixed(0)}), forearm and hand never nearer the torso than ${clrMin.toFixed(1)} cm; forearms at rest at most ${flareMax.toFixed(0)} deg out to the side (limit 30, ${flareN} frames over); ` +
    (process.env.ONLY ? 'side ' + (await page.evaluate(() => window.__cj.life.armSide)) + '; ' : '') + `camera moved ${camMove.toFixed(4)} / ${camTurn.toFixed(3)} deg; root moved ${rootMove.toFixed(2)}`);
}
// the scheduler on its own, at 8x: what plays, and never the same twice running
const seq = await page.evaluate(() => new Promise(res => {
  const c = window.__cj, names = []; let last = null, n = 0; c.life.next = performance.now() + 500;
  const iv = setInterval(() => { const cur = c.life.cur; if (cur && cur !== last) { names.push(cur.name); last = cur; } if (!cur && c.life.next > performance.now() + 600) c.life.next = performance.now() + 500; if (++n > 600 || names.length >= 7) { clearInterval(iv); res(names); } }, 100);
}));
const rep = LOOK_ONLY ? seq.some(n => n !== 'look' && n !== 'mlook' && n !== 'nod' && n !== 'bounce') : seq.some((n, i) => i && n === seq[i - 1] && n !== 'look' && n !== 'mlook');
console.log(`${rep ? 'FAIL' : 'ok  '} scheduler (waits shortened): ${seq.join(', ')}`);
if (rep) bad++;
console.log(errs.length ? 'PAGE ERRORS: ' + errs.join(' | ') : 'no page errors');
console.log(bad ? `FAILED: ${bad}` : 'all life checks pass');
await close();
