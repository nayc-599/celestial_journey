// Builds the deployable site into dist/. No dependencies: node build.mjs
//
// Every asset index.html refers to (scripts, the GLB, textures, images, the Draco decoder) is
// copied to dist/_a/ under a name that carries a hash of its contents, and index.html is rewritten
// to point at those names. vercel.json serves /_a/ as immutable for a year; a changed file gets a
// new name, so nothing stale can be served. HTML and the PDFs keep their names and are revalidated.
// Nothing else in the repository reaches dist/: no sources, references, screenshots or tools.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(ROOT, 'dist'), A = path.join(OUT, '_a');
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(A, { recursive: true });
const hash = buf => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 10);
let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const report = [], missing = [];

// the Draco decoder is fetched by fixed file names from a folder, so the folder carries the hash
const dracoDir = path.join(ROOT, 'vendor/draco');
if (html.includes('./vendor/draco/') && fs.existsSync(dracoDir)) {
  const files = fs.readdirSync(dracoDir).filter(f => !f.startsWith('.')).sort();
  const h = crypto.createHash('sha256'); files.forEach(f => h.update(f).update(fs.readFileSync(path.join(dracoDir, f))));
  const name = 'draco.' + h.digest('hex').slice(0, 10);
  fs.mkdirSync(path.join(A, name));
  files.forEach(f => fs.copyFileSync(path.join(dracoDir, f), path.join(A, name, f)));
  html = html.split('./vendor/draco/').join('./_a/' + name + '/');
  report.push(['vendor/draco/', '_a/' + name + '/']);
}

const seen = new Map();
html = html.replace(/(\.\/)?((?:assets|images|vendor)\/[A-Za-z0-9_\-./]+\.(glb|bin|webp|png|jpe?g|js|mp3|ogg|wasm|woff2))/g, (m, dot, rel) => {
  const src = path.join(ROOT, rel);
  if (!fs.existsSync(src)) { missing.push(rel); return m; }
  if (!seen.has(rel)) {
    const buf = fs.readFileSync(src), ext = path.extname(rel), name = path.basename(rel, ext) + '.' + hash(buf) + ext;
    fs.writeFileSync(path.join(A, name), buf); seen.set(rel, '_a/' + name); report.push([rel, '_a/' + name, buf.length]);
  }
  return (dot || '') + seen.get(rel);
});

// documents people link to keep their own names
html.replace(/assets\/[A-Za-z0-9_\-.]+\.pdf/g, rel => {
  const src = path.join(ROOT, rel);
  if (!fs.existsSync(src)) { if (!missing.includes(rel)) missing.push(rel); return rel; }
  fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true }); fs.copyFileSync(src, path.join(OUT, rel));
  return rel;
});

fs.writeFileSync(path.join(OUT, 'index.html'), html);
const size = d => fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? size(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size), 0);
report.forEach(r => console.log(r[0].padEnd(40), '->', r[1]));
if (missing.length) console.log('\nREFERENCED BUT NOT FOUND (left as written):\n  ' + [...new Set(missing)].join('\n  '));
console.log('\ndist/: ' + (size(OUT) / 1048576).toFixed(2) + ' MB');
