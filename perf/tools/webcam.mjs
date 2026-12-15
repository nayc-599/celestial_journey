// Observer sync checks: with a (fake) camera, with permission denied, with no camera, plus the
// pulse estimator and the arm mapping on synthetic input.
//   node webcam.mjs [outdir]
import { chromium } from 'playwright-core';
import { serve, atRest } from './common.mjs';
const out = process.argv[2];
const { srv, url } = await serve();
const run = async (name, { args = [], init, grant }, body) => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', ...args] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, permissions: grant ? ['camera'] : [] });
  const page = await ctx.newPage();
  const errs = [], reqs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('request', r => reqs.push({ m: r.method(), u: r.url(), body: (r.postData() || '').length }));
  if (init) await page.addInitScript(init);
  await page.goto(`${url}/index.html?debug=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => { const a = window.__cj; return a && a.scene && !a.introActive && a.ready && !a.locked; }, null, { timeout: 180000, polling: 250 });
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.__cj.advance(1)); await page.waitForTimeout(500);
  await page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 }); await page.waitForTimeout(1500);
  console.log('== ' + name);
  try { await body(page, reqs); } catch (e) { console.log('  FAILED', e.message); }
  console.log('  page errors:', errs.length ? errs.join(' | ') : 'none');
  await browser.close();
};
const st = page => page.evaluate(() => { const c = window.__cj, Y = c._sync; return Y ? { state: Y.state, shown: Y.shown, dead: !!c._syncDead, tracks: Y.stream ? Y.stream.getTracks().map(t => t.readyState) : null, model: !!c._syncLm, samples: Y.ts.length, title: Y.title.textContent, mirrorW: c.mirrorPose ? +c.mirrorPose.w.toFixed(2) : null, bpm: c.bpm() } : null; });

await run('camera allowed (Chrome fake device)', { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'], grant: true }, async (page, reqs) => {
  console.log('  before click:', JSON.stringify(await st(page)), '| camera requests so far: none (getUserMedia not called)');
  const n0 = reqs.length;
  await page.evaluate(() => { window.__gum = 0; const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = c => { window.__gum++; return g(c); }; });
  await page.waitForTimeout(1500);
  console.log('  getUserMedia calls while idle for 1.5 s:', await page.evaluate(() => window.__gum));
  await page.evaluate(() => { window.__tracks = []; const g = navigator.mediaDevices.getUserMedia; navigator.mediaDevices.getUserMedia = async c => { const s = await g(c); s.getTracks().forEach(t => window.__tracks.push(t)); return s; }; });
  await page.click('[data-sync] .bk:not([style*="display: none"])');
  await page.waitForFunction(() => window.__cj._sync.state !== 'starting', null, { timeout: 90000 });
  await page.waitForTimeout(5000);
  console.log('  after click:', JSON.stringify(await st(page)));
  if (out) await page.screenshot({ path: out + '/sync-on.png' });
  const after = reqs.slice(n0);
  console.log('  requests after the click:', after.length, '| non-GET:', after.filter(r => r.m !== 'GET').length, '| with a body:', after.filter(r => r.body > 0).length);
  console.log('  hosts:', [...new Set(after.map(r => new URL(r.u).host))].join(', '));
  console.log('  storage:', JSON.stringify(await page.evaluate(async () => ({ local: localStorage.length, session: sessionStorage.length, idb: indexedDB.databases ? (await indexedDB.databases()).length : 'n/a', cookies: document.cookie.length }))));
  await page.evaluate(() => window.__cj.advance(1)); await page.waitForTimeout(400);
  console.log('  0.4 s after leaving About Me:', JSON.stringify(await st(page)), '| tracks:', JSON.stringify(await page.evaluate(() => window.__tracks.map(t => t.readyState))));
});

await run('permission denied', { args: ['--use-fake-device-for-media-stream'], init: `navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));` }, async page => {
  await page.click('[data-sync] .bk:not([style*="display: none"])'); await page.waitForTimeout(1500);
  console.log('  after click:', JSON.stringify(await st(page)), '| card opacity', await page.evaluate(() => window.__cj._sync.el.style.opacity));
  await page.evaluate(() => window.__cj.advance(1)); await page.waitForTimeout(500); await page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 });
  console.log('  journey continues: act', await page.evaluate(() => window.__cj.act), 'bpm', await page.evaluate(() => window.__cj.bpm()));
});

await run('no camera', { init: `navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Requested device not found', 'NotFoundError'));` }, async page => {
  await page.click('[data-sync] .bk:not([style*="display: none"])'); await page.waitForTimeout(1500);
  console.log('  after click:', JSON.stringify(await st(page)), '| card opacity', await page.evaluate(() => window.__cj._sync.el.style.opacity));
  await page.evaluate(() => window.__cj.advance(1)); await page.waitForTimeout(500); await page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 });
  console.log('  journey continues: act', await page.evaluate(() => window.__cj.act), 'bpm', await page.evaluate(() => window.__cj.bpm()));
});

await run('estimator and arm mapping on synthetic input', { init: `Object.defineProperty(navigator, 'mediaDevices', { value: undefined });` }, async page => {
  console.log('  no mediaDevices: card built?', await page.evaluate(() => !!window.__cj._sync));
  console.log('  ' + JSON.stringify(await page.evaluate(() => { const c = window.__cj, R = {};
    let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
    const sig = (bpm, amp, noise, drift) => { const ts = [], gs = []; let t = 0; while (t < 12.5) { ts.push(t); gs.push(120 + drift * t + amp * Math.sin(2 * Math.PI * bpm / 60 * t) + 0.4 * amp * Math.sin(4 * Math.PI * bpm / 60 * t + 1) + noise * rnd()); t += 1 / 30 + rnd() * 0.004; } return [ts, gs]; };
    const f = (n, a) => { const E = c.rppgEstimate(a[0], a[1]); R[n] = { bpm: E.bpm, ok: E.ok, share: +E.share.toFixed(2), ratio: +E.ratio.toFixed(1) }; };
    f('66 bpm, clean', sig(66, 0.6, 0.3, 0.2)); f('92 bpm, noisy', sig(92, 0.5, 1.2, -0.3)); f('noise only', sig(70, 0, 1.5, 0.1)); f('drift only', sig(70, 0, 0.05, 2));
    f('58 bpm, weak in heavy noise', sig(58, 0.15, 2.5, 0));
    const P = (x, y, z) => ({ x, y, z, visibility: 0.9 }), wl = [];
    wl[11] = P(0.2, -0.5, 0); wl[12] = P(-0.2, -0.5, 0);
    const pose = (name, eL, wL, eR, wR) => { wl[13] = eL; wl[15] = wL; wl[14] = eR; wl[16] = wR; const g = c.mirrorFromLandmarks(wl, {}); const r = v => +v.toFixed(2); R[name] = { upperArmR: [r(g.upperArmR.y), r(g.upperArmR.z)], foreArmR_y: r(g.foreArmR.y), upperArmL: [r(g.upperArmL.y), r(g.upperArmL.z)], foreArmL_y: r(g.foreArmL.y) }; };
    pose('arms down', P(0.22, -0.2, 0), P(0.22, 0.08, 0), P(-0.22, -0.2, 0), P(-0.22, 0.08, 0));
    pose('T pose', P(0.5, -0.5, 0), P(0.78, -0.5, 0), P(-0.5, -0.5, 0), P(-0.78, -0.5, 0));
    pose('left hand up, elbow bent 90', P(0.5, -0.5, 0), P(0.5, -0.78, 0), P(-0.22, -0.2, 0), P(-0.22, 0.08, 0));
    pose('both arms straight overhead', P(0.2, -0.8, 0), P(0.2, -1.08, 0), P(-0.2, -0.8, 0), P(-0.2, -1.08, 0));
    return R; })).replace(/},/g, '},\n  '));
});
srv.close();
