// Walks every act forward, then back, then jumps around, reporting page errors and the
// build-chunk log. Catches anything that touches an act before it is built.
import { open, atRest } from './common.mjs';
const { page, close } = await open({ width: 1280, height: 800, dpr: 1, query: 'debug=1' });
const errs = new Set();
page.on('pageerror', e => errs.add(e.message + ' @ ' + ((e.stack || '').split('\n')[1] || '').trim()));
page.on('console', m => { if (m.type() === 'error') errs.add('[console] ' + m.text().slice(0, 300)); });
// transition 6 waits at its charge for a hold; a second advance plays on through it
const rest = async (ms = 800) => {
  await page.waitForTimeout(300);
  for (;;) {
    const st = await page.evaluate(`(() => { const a = window.__cj; if (a.tr && a.tr.k === 6 && !a.tr.auto && a.tr.q > 0.11 && a.tr.q < 0.13) { a.advance(1); } return ${atRest}; })()`);
    if (st) break;
    await page.waitForTimeout(100);
  }
  await page.waitForTimeout(ms);
};
const st = () => page.evaluate(() => { const a = window.__cj; return { act: a.act, built: a.built.map(b => b ? 1 : 0).join('') }; });
const fast = process.argv.includes('--fast');
console.log('start', JSON.stringify(await st()));
for (let i = 0; i < 6; i++) { await page.evaluate(() => window.__cj.advance(1)); await rest(fast ? 100 : 2500); console.log('fwd', JSON.stringify(await st())); }
for (let i = 0; i < 6; i++) { await page.evaluate(() => window.__cj.advance(-1)); await rest(300); }
console.log('back', JSON.stringify(await st()));
for (const a of [4, 1, 6, 2, 5, 0, 3]) { await page.evaluate(a => { const c = window.__cj; c.collected = c.collected.map(() => true); c.jumpTo(a); }, a); await rest(600); console.log('jump', a, JSON.stringify(await st())); }
const log = await page.evaluate(() => window.__cj.buildLog || []);
const by = {}; for (const [i, d] of log) { (by[i] = by[i] || []).push(d); }
for (const i in by) console.log(`act ${i}: ${by[i].length} chunks, total ${by[i].reduce((a, b) => a + b, 0).toFixed(0)} ms, worst ${Math.max(...by[i])} ms  [${by[i].filter(d => d > 4).join(', ')}]`);
console.log(errs.size ? 'ERRORS:\n' + [...errs].join('\n') : 'no errors');
await close();
