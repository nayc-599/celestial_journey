// Records the journey frame by frame on a stepped clock (not in real time): 1280x720, 30 fps.
//   node record.mjs <outdir>
//   GLOW=1 node record.mjs <outdir>          also checks the glow cap in every recorded frame (the frames of the film itself)
//   node record.mjs <outdir> origin [seconds]  only Origin from the moment the launch sequence begins: the wave, the launch, the rest (origin-wave.mp4, 20 s)
//   node record.mjs <outdir> poses            10 s at every rest with the act's signature pose in it (pose-<act>-<name>.mp4)
//   node record.mjs <outdir> rests [seconds]   only the Cluster and Projects rests, 60 s each (rest-cluster.mp4, rest-projects.mp4)
// Writes <outdir>/journey.mp4 (launch to Contact) and one file per transition cut from it.
import { chromium } from 'playwright-core';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { serve, atRest, SEED_SCRIPT, figureBox, glowClip, glowIn, GLOW_CAP } from './common.mjs';
const out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
const POSES = process.argv[3] === 'poses', RESTS = process.argv[3] === 'rests' || POSES, ORIGIN = process.argv[3] === 'origin', REST_S = +(process.argv[4] || (ORIGIN ? 20 : 60)), MAIN = RESTS ? 'rests-all.mp4' : (ORIGIN ? 'origin-wave.mp4' : 'journey.mp4');
let REC = !RESTS;
const FF = process.env.FFMPEG || '/opt/homebrew/bin/ffmpeg', FPS = 30, STEP = 1000 / FPS;
const { srv, url } = await serve();
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const errs = new Set(); page.on('pageerror', e => errs.add(e.message));
await page.addInitScript(SEED_SCRIPT);
await page.clock.install({ time: new Date() });
await page.goto(`${url}/index.html?debug=1&haul=auto`, { waitUntil: 'domcontentloaded' });
await page.clock.pauseAt(new Date(Date.now() + 2000));     // from here time moves only when a frame is stepped
const ff = spawn(FF, ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17', '-preset', 'medium', '-r', String(FPS), `${out}/${MAIN}`], { stdio: ['pipe', 'inherit', 'inherit'] });
let n = 0;
const GLOW = !!process.env.GLOW, glow = [];
const frame = async rec => { await page.clock.runFor(STEP); if (rec && REC) { const b = await page.screenshot({ type: 'jpeg', quality: 95 }); if (!ff.stdin.write(b)) await new Promise(r => ff.stdin.once('drain', r));
  if (GLOW) { const box = await figureBox(page), G = box && glowClip(box); if (G) { const m = await glowIn(page, b, 'image/jpeg', G, true); glow.push({ n, k: box.k, q: +box.q.toFixed(3), act: box.act, share: m.share, w: m.width }); } }
  n++; } };
const st = () => page.evaluate(() => { const a = window.__cj; return a ? { intro: !!a.introActive, launch: a.introT0 !== undefined && !!a.scene, rest: !a.nav && !a.jumping && !a.tr && !a.locked && !!a.ready, act: a.act } : null; });
// load: step the clock without recording until the launch itself begins
let t0 = Date.now();
for (;;) { await frame(false); const s = await st(); if (s && s.launch) break; if (Date.now() - t0 > 240000) throw new Error('launch never started'); await new Promise(r => setTimeout(r, 15)); }
const marks = [];
if (ORIGIN) { for (let i = 0; i < REST_S * FPS; i++) await frame(true); ff.stdin.end(); await new Promise(r => ff.on('close', r)); await browser.close(); srv.close(); console.log('origin frames', n, errs.size ? [...errs].join(' | ') : 'no errors'); process.exit(0); }
const hold = async secs => { for (let i = 0; i < secs * FPS; i++) await frame(true); };
const until = async (fn, max = 60) => { for (let i = 0; i < max * FPS; i++) { await frame(true); if (await fn()) return; } throw new Error('timed out'); };
await until(async () => { const s = await st(); return s && !s.intro && s.rest; }, 90);
await hold(2);
const ACTS = ['origin', 'about', 'cluster', 'experience', 'projects', 'skills', 'contact'];
const pose = async act => { REC = true; const f0 = n; await hold(1.5); const on = await page.evaluate(() => { const L = window.__cj.life; return !!(L && L.cur && L.cur.name === 'sig'); }); if (!on && act === 0) await page.evaluate(() => { const c = window.__cj; c.life.sigEnd = -1e9; c.lifeBeat('sig', 60); }); await hold(8.5); REC = false; marks.push({ name: `pose-${act}-${ACTS[act]}`, from: f0, to: n }); console.log(marks[marks.length - 1].name, 'frames', f0, '..', n); };
if (POSES) await pose(0);
const NAMES = ['1-origin-observer', '2-observer-cluster', '3-cluster-experience', '4-experience-projects', '5-projects-skills', '6-skills-contact'];
for (let k = 0; k < NAMES.length; k++) {
  const a = n;
  await page.evaluate(() => window.__cj.advance(1));
  await hold(0.3);
  await until(() => page.evaluate(atRest), 90);
  if (POSES) { await pose(k + 1); continue; }
  if (RESTS) {
    if (k === 1 || k === 3) { REC = true; const f0 = n;
      // FLICK=1: in the Projects clip, a flick of the carousel 9 s in (Phase 58)
      if (k === 3 && process.env.FLICK) { await hold(9); await page.mouse.move(1020, 215); await page.mouse.down(); for (let i = 1; i <= 6; i++) { await page.mouse.move(1020 - i * 45, 215); await frame(true); } await page.mouse.up(); await hold(REST_S - 9 - 0.2); }
      else await hold(REST_S); REC = false; marks.push({ name: k === 1 ? 'rest-cluster' : 'rest-projects', from: f0, to: n }); console.log(marks[marks.length - 1].name, 'frames', f0, '..', n); }
    else await hold(1);
    if (k === 3) break;
    continue;
  }
  marks.push({ name: NAMES[k], from: Math.max(0, a - 15), to: n + 30 });
  await hold(k === NAMES.length - 1 ? 6 : 2.5);
  console.log(NAMES[k], 'frames', a, '..', n);
}
ff.stdin.end(); await new Promise(r => ff.on('close', r));
await browser.close(); srv.close();
for (const m of marks) execFileSync(FF, ['-v', 'error', '-y', '-i', `${out}/${MAIN}`, '-vf', `trim=start_frame=${m.from}:end_frame=${m.to},setpts=PTS-STARTPTS`, '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17', '-r', String(FPS), `${out}/${m.name}.mp4`]);
if (RESTS) fs.unlinkSync(`${out}/${MAIN}`);
if (GLOW) {
  // per transition (k) and per rest (k = 0, by act): the worst frame and every frame over the cap
  const groups = {}; for (const r of glow) { const key = r.k ? 'transition ' + r.k : 'rest, act ' + r.act; (groups[key] || (groups[key] = [])).push(r); }
  for (const [key, rows] of Object.entries(groups)) {
    const ws = rows.reduce((a, r) => r.share > a.share ? r : a, rows[0]), ww = rows.reduce((a, r) => r.w > a.w ? r : a, rows[0]), bad = rows.filter(r => r.share > GLOW_CAP.share || r.w > GLOW_CAP.width);
    console.log(`glow, ${key}: ${rows.length} frames, most of the box blown ${(ws.share * 100).toFixed(1)}% (frame ${ws.n}, q ${ws.q}), widest blob ${(ww.w * 100).toFixed(0)}% of the height (frame ${ww.n}, q ${ww.q}); over the cap in ${bad.length} frames${bad.length ? ': q ' + bad[0].q + '..' + bad[bad.length - 1].q + ' frames ' + bad.map(r => r.n).slice(0, 40).join(',') : ''}`);
  }
  fs.writeFileSync(`${out}/glow.json`, JSON.stringify(glow));
}
console.log('total frames', n, (n / FPS).toFixed(1) + ' s');
console.log(errs.size ? [...errs].join('\n') : 'no errors');
