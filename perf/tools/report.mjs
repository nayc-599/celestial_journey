// Builds the measurement tables for PERF.md from perf/data/*.json  ->  prints markdown
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './common.mjs';
const D = f => { const p = path.join(ROOT, 'perf/data', f + '.json'); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null; };
const sets = process.argv.slice(2);            // e.g. baseline after
const out = [];
for (const kind of ['rest', 'transitions']) {
  for (const set of sets) {
    const c = D(set + '-capped'), u = D(set + '-uncapped'), t = D(set + '-cpu4x');
    if (!c) continue;
    out.push(`\n**${kind === 'rest' ? 'Acts at rest' : 'Transitions'} — ${set}**\n`);
    out.push('| ' + (kind === 'rest' ? 'Act' : 'Transition') + ' | FPS (60 Hz cap) | Frame ms avg / worst (cap) | Frames > 33 ms | True cost ms avg / worst (uncapped) | Worst frame, 4× slower CPU | Draw calls | Triangles | Textures | Geometries | JS heap MB |');
    out.push('|---|---|---|---|---|---|---|---|---|---|---|');
    c[kind].forEach((r, i) => {
      const U = u && u[kind][i], T4 = t && t[kind][i];
      out.push(`| ${r.act || r.name} | ${r.fps} | ${r.avg} / ${r.worst} | ${r.over33} | ${U ? U.avg + ' / ' + U.worst : '–'} | ${T4 ? T4.worst + ' ms' : '–'} | ${r.calls} | ${r.tris.toLocaleString('en')} | ${r.textures} | ${r.geometries} | ${r.heapMB} |`);
    });
  }
}
console.log(out.join('\n'));
