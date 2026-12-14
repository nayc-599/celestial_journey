// CPU profile + GPU trace for one act at rest and for the transition into it.
//   node trace.mjs <actIndex> <label>
import fs from 'node:fs';
import path from 'node:path';
import { open, ROOT, atRest } from './common.mjs';

const act = +process.argv[2], label = process.argv[3] || ('act' + act);
const { page, cdp, close } = await open({ uncapped: false });
const waitRest = () => page.waitForFunction(atRest, null, { timeout: 60000, polling: 100 });
const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').split('\n');
// map a line of index.html to the enclosing class method, for anonymous callbacks
const methodAt = line => { for (let i = line; i > 0; i--) { const m = /^  ([A-Za-z_]+)\([^)]*\) *\{/.exec(src[i - 1] || ''); if (m) return m[1]; } return '?'; };

async function profile(ms, during) {
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
  const f0 = await page.evaluate(() => window.__perf.frames);
  await cdp.send('Profiler.start');
  const t0 = Date.now();
  if (during) await during(); else await page.waitForTimeout(ms);
  const { profile } = await cdp.send('Profiler.stop');
  const frames = (await page.evaluate(() => window.__perf.frames)) - f0;
  const dt = profile.timeDeltas, self = new Map();
  const byId = new Map(profile.nodes.map(n => [n.id, n]));
  profile.samples.forEach((id, i) => {
    const n = byId.get(id), c = n.callFrame;
    let key;
    if (c.url.includes('three.min')) key = 'three.js: ' + (c.functionName || '(anon)');
    else if (c.url.includes('index.html')) key = `${c.functionName || '(anon)'} @ index.html:${c.lineNumber + 1} [in ${methodAt(c.lineNumber + 1)}]`;
    else key = c.functionName || '(native)';
    self.set(key, (self.get(key) || 0) + (dt[i] || 0) / 1000);
  });
  const rows = [...self.entries()].filter(([k]) => !/^\((idle|program)\)$/.test(k)).sort((a, b) => b[1] - a[1]);
  const total = rows.reduce((a, r) => a + r[1], 0);
  return { wallMs: Date.now() - t0, frames, scriptMsPerFrame: +(total / frames).toFixed(3),
    top: rows.slice(0, 14).map(([k, v]) => ({ fn: k, msPerFrame: +(v / frames).toFixed(3), totalMs: +v.toFixed(1), share: +(100 * v / total).toFixed(1) })) };
}

async function gpuTrace(ms, during) {
  const events = [];
  cdp.on('Tracing.dataCollected', e => events.push(...e.value));
  const done = new Promise(r => cdp.once('Tracing.tracingComplete', r));
  await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['gpu', 'viz', 'devtools.timeline', 'disabled-by-default-devtools.timeline', 'v8'] } });
  const f0 = await page.evaluate(() => window.__perf.frames);
  if (during) await during(); else await page.waitForTimeout(ms);
  const frames = (await page.evaluate(() => window.__perf.frames)) - f0;
  await cdp.send('Tracing.end'); await done;
  const sum = {}, max = {};
  for (const e of events) {
    if (e.ph !== 'X' || !e.dur) continue;
    if (!['GPUTask', 'FunctionCall', 'FireAnimationFrame', 'MajorGC', 'MinorGC', 'V8.GC_SCAVENGER', 'Layout', 'UpdateLayoutTree', 'Paint', 'Layerize', 'CompositeLayers', 'Commit', 'RasterTask', 'ParseHTML', 'EvaluateScript', 'ImageDecodeTask', 'Decode Image'].includes(e.name)) continue;
    sum[e.name] = (sum[e.name] || 0) + e.dur / 1000; max[e.name] = Math.max(max[e.name] || 0, e.dur / 1000);
  }
  const out = {}; Object.keys(sum).sort((a, b) => sum[b] - sum[a]).forEach(k => { out[k] = { msPerFrame: +(sum[k] / frames).toFixed(3), totalMs: +sum[k].toFixed(1), longestMs: +max[k].toFixed(1) }; });
  return { frames, events: out };
}

// walk to the act before the target
for (let a = 1; a < act; a++) { await page.evaluate(() => window.__cj.advance(1)); await page.waitForTimeout(300); await waitRest(); await page.waitForTimeout(600); }
const into = async () => { await page.evaluate(() => window.__cj.advance(1)); await page.waitForTimeout(300); await waitRest(); };
const result = { act, label };
result.transitionCpu = await profile(0, into);
await page.waitForTimeout(1500);
result.restCpu = await profile(5000);
result.restGpu = await gpuTrace(5000);
// second visit to the transition, for GPU/main-thread event totals (textures are already upgraded by now)
await page.evaluate(() => window.__cj.advance(-1)); await page.waitForTimeout(300); await waitRest(); await page.waitForTimeout(800);
result.transitionRepeatGpu = await gpuTrace(0, into);
fs.mkdirSync(path.join(ROOT, 'perf/data'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'perf/data', `trace-${label}.json`), JSON.stringify(result, null, 1));
const show = (t, r) => { console.log(`\n== ${label} ${t}: ${r.frames} frames, script ${r.scriptMsPerFrame} ms/frame`); r.top.slice(0, 9).forEach(x => console.log(`  ${String(x.msPerFrame).padStart(7)} ms/f ${String(x.share).padStart(5)}%  ${x.fn}`)); };
show('REST', result.restCpu); show('TRANSITION IN (first visit)', result.transitionCpu);
console.log('\nrest trace events', JSON.stringify(result.restGpu.events));
console.log('transition (repeat) trace events', JSON.stringify(result.transitionRepeatGpu.events));
await close();
