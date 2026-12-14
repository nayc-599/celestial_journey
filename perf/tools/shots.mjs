// Seeded rest screenshot of every act, for regression checks between steps.
//   node shots.mjs <label> [compareLabel]
import fs from 'node:fs';
import path from 'node:path';
import { open, ROOT, atRest } from './common.mjs';
const label = process.argv[2] || 'run', cmp = process.argv[3];
const out = path.join(ROOT, 'perf/shots', label); fs.mkdirSync(out, { recursive: true });
const { page, close } = await open({ width: +(process.env.VW || 1600), height: +(process.env.VH || 900), dpr: +(process.env.DPR || 1), query: 'debug=1' })   // VW, VH: another window size;
const errs = []; page.on('pageerror', e => errs.push(e.message));
const NAMES = await page.evaluate(() => window.__cj.ACTS);
const diff = async (A, B) => page.evaluate(([A, B]) => new Promise(res => {
  const load = u => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = u; });
  Promise.all([load(A), load(B)]).then(([ia, ib]) => {
    const c = document.createElement('canvas'); c.width = ia.width; c.height = ia.height; const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(ia, 0, 0); const da = g.getImageData(0, 0, c.width, c.height).data; g.clearRect(0, 0, c.width, c.height); g.drawImage(ib, 0, 0); const db = g.getImageData(0, 0, c.width, c.height).data;
    let sum = 0, ch = 0; const n = da.length / 4;
    for (let i = 0; i < da.length; i += 4) { const e = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2])); sum += e; if (e > 24) ch++; }
    res({ meanAbs: +(sum / n).toFixed(3), pctChanged: +(100 * ch / n).toFixed(2) });
  });
}), [A, B]);
const MAX = +(process.env.ACTS || NAMES.length);
for (let a = 0; a < MAX; a++) {
  if (a > 0) { await page.evaluate(() => window.__cj.advance(1)); await page.waitForTimeout(300); await page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 }); }
  await page.waitForTimeout(a === 5 ? 9000 : 5000);
  const file = `act-${a + 1}.png`;
  const buf = await page.screenshot({ path: path.join(out, file) });
  let line = `${file} ${NAMES[a]}`;
  if (cmp) {
    const ref = path.join(ROOT, 'perf/shots', cmp, file);
    if (fs.existsSync(ref)) line += '  ' + JSON.stringify(await diff('data:image/png;base64,' + fs.readFileSync(ref).toString('base64'), 'data:image/png;base64,' + buf.toString('base64')));
  }
  console.log(line);
}
if (errs.length) console.log('PAGE ERRORS:', [...new Set(errs)].slice(0, 8));
await close();
