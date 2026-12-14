// Captures per-act reference screenshots + layout data for Celestial Journey.
// Reads the running page only; never writes to the site files.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const OUT = process.argv[2];
const URL = (process.env.CJ_URL || 'http://127.0.0.1:8765') + '/index.html?debug=1&eager=1';
const SLUG = ['origin', 'observer', 'cluster', 'trail', 'signals', 'waystation', 'ringed-world'];
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
page.on('pageerror', e => console.log('[pageerror]', e.message));
page.on('console', m => { if (m.type() === 'error') console.log('[console.error]', m.text()); });
await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 90000 });

// wait for the app, the GLB astronaut and the end of the intro
await page.waitForFunction(() => {
  const a = window.__cj;
  return a && a.scene && a.camera && !a.introActive && a.ready && !a.locked;
}, null, { timeout: 120000, polling: 250 });
await page.waitForTimeout(1500);

// runtime-only instrumentation: remember what the camera was last aimed at
await page.evaluate(() => {
  const a = window.__cj, cam = a.camera, orig = cam.lookAt.bind(cam);
  window.__lastLook = null;
  cam.lookAt = function (x, y, z) {
    window.__lastLook = (x && x.isVector3) ? x.clone() : new THREE.Vector3(x, y, z);
    return orig(x, y, z);
  };
  // unlock every rail slot so jumpTo() accepts any act (in-memory only)
  a.collected = a.ACTS.map(() => true);
});

// Waystation (index 5) never fully stops: the camera follows the platform's continuous bob.
const REST = act => act === 5 ? { tol: 0.01, frames: 90, minMs: 8000 } : { tol: 0.002, frames: 45, minMs: 0 };
async function waitForRest(act) {
  // jump done, input unlocked, and camera + look target still for N consecutive frames
  return page.evaluate(([act, R]) => new Promise(resolve => {
    const a = window.__cj, t0 = performance.now();
    let prevP = null, prevL = null, still = 0;
    const tick = () => {
      const p = a.camera.position.clone(), l = window.__lastLook ? window.__lastLook.clone() : p;
      const settled = a.act === act && !a.jumping && !a.locked && a.ready;
      if (settled && prevP && p.distanceTo(prevP) < R.tol && l.distanceTo(prevL) < R.tol) still++;
      else still = 0;
      prevP = p; prevL = l;
      const ms = performance.now() - t0;
      if ((still >= R.frames && ms >= R.minMs) || ms > 30000) resolve({ ms: Math.round(ms), timedOut: still < R.frames, criterion: `camera + look target moved < ${R.tol} units/frame for ${R.frames} frames` + (R.minMs ? `, >= ${R.minMs}ms after jump` : '') });
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }), [act, REST(act)]);
}

async function snapshot(act) {
  return page.evaluate((act) => {
    const a = window.__cj, T = THREE;
    a.scene.updateMatrixWorld(true);
    const v = x => [+x.x.toFixed(4), +x.y.toFixed(4), +x.z.toFixed(4)];
    const wp = o => v(o.getWorldPosition(new T.Vector3()));
    const ws = o => { const s = o.getWorldScale(new T.Vector3()); return Math.max(s.x, s.y, s.z); };
    const r4 = n => +n.toFixed(4);
    const q = a.astro.getWorldQuaternion(new T.Quaternion());
    const e = new T.Euler().setFromQuaternion(q, 'XYZ');
    const cam = a.camera, look = window.__lastLook;
    const camDir = cam.getWorldDirection(new T.Vector3());
    const ground = a.ground && a.ground.children.find(c => c.isMesh);
    const route = a.routeCurve;
    return {
      act_index: act,
      act_name: a.ACTS[act],
      anchor_param: a.ANCHORS[act],
      anchor_point: v(a.pathAt(a.anchorFor(act, 0))),
      astronaut: {
        position: wp(a.astro),
        rotation_euler_xyz_rad: [r4(e.x), r4(e.y), r4(e.z)],
        rotation_euler_xyz_deg: [e.x, e.y, e.z].map(x => +(x * 180 / Math.PI).toFixed(2)),
        quaternion_xyzw: [q.x, q.y, q.z, q.w].map(r4),
        world_scale: r4(ws(a.astro)),
      },
      camera: {
        position: v(cam.position),
        look_target: look ? v(look) : null,
        forward: v(camDir),
        fov_vertical_deg: cam.fov,
        aspect: r4(cam.aspect), near: cam.near, far: cam.far,
      },
      objects: {
        planetoid: ground ? { position: wp(ground), radius: r4(ground.geometry.parameters.radius * ws(ground)) } : null,
        cluster: {
          core: { position: wp(a.cluster), radius: r4(1.52 * ws(a.cluster)) },
          coursework_stars: a.eduStars.map(s => ({ position: wp(s), radius: r4(0.6 * ws(s)) })),
          society_groups: a.socGroups.map(g => {
            // centre of the grouping + radius enclosing its member spheres
            const c = g.getWorldPosition(new T.Vector3()); let R = 0;
            g.traverse(o => { if (o.isMesh && o.geometry.parameters && o.geometry.parameters.radius) {
              const p = o.getWorldPosition(new T.Vector3());
              R = Math.max(R, p.distanceTo(c) + o.geometry.parameters.radius * ws(o)); } });
            return { position: v(c), radius: r4(R) };
          }),
        },
        timeline: {
          start: { position: v(route.getPointAt(0)), radius: null },
          end: { position: v(route.getPointAt(1)), radius: null },
        },
        project_planets: a.signals.map((s, i) => ({ position: wp(s), radius: r4(a.SIG[i].r * ws(s)) })),
        platforms: a.islands.map(I => ({ position: wp(I.grp), radius: r4(I.size * ws(I.grp)) })),
        ringed_planet: {
          position: wp(a.planet),
          radius: r4(9 * ws(a.planet)),
          ring_outer_radius: r4(a.BANDS[a.BANDS.length - 1].r1 * ws(a.planet)),
        },
      },
    };
  }, act);
}

const results = [];
const order = [1, 2, 3, 4, 5, 6, 0]; // page opens on act 0; jumpTo ignores the current act
for (const act of order) {
  await page.evaluate(a => window.__cj.jumpTo(a), act);
  const rest = await waitForRest(act);
  await page.waitForTimeout(400);
  const data = await snapshot(act);
  data.rest = rest;
  const file = `act-${act + 1}-${SLUG[act]}.png`;
  await page.screenshot({ path: path.join(OUT, file) });
  data.screenshot = file;
  results[act] = data;
  console.log(`act ${act + 1} ${data.act_name}: rest after ${rest.ms}ms${rest.timedOut ? ' (TIMED OUT)' : ''}`);
}

const layout = {
  generated: new Date().toISOString(),
  source: 'index.html (unchanged) via ?debug=1, Chrome headless',
  viewport: { width: 1600, height: 900, device_scale_factor: 1 },
  units: 'three.js world units; Y up; rotations are world-space',
  notes: [
    'Act numbers are 1-based (act 1 = ORIGIN); act_index is the 0-based index used in code.',
    'Acts were visited in order 2,3,4,5,6,7,1 with the rail jump (jumpTo), each from the previous one. Rest = jump finished, input ready, and camera + look target still (see each act\'s rest.criterion).',
    'WAYSTATION has no fully static rest: the camera keeps following the platform bob (about +/-0.4 units, period ~20s), so its values are one sample of that motion.',
    'camera.look_target is the point last passed to camera.lookAt().',
    'Objects bob and drift slightly, so positions are those at the moment of capture.',
    'Radii: spheres use geometry radius x world scale; society_groups radius encloses member spheres; platforms use deck radius (size); timeline ends are points.',
  ],
  acts: results,
};
fs.writeFileSync(path.join(OUT, 'layout.json'), JSON.stringify(layout, null, 2));

// ---------- top-down render of the whole scene ----------
const W = 2400;
const topPng = await page.evaluate(({ results, W }) => {
  const a = window.__cj, T = THREE, r = a.renderer, scene = a.scene;
  // bounds from everything we care about
  const pts = [];
  results.forEach(d => { pts.push(d.anchor_point, d.camera.position, d.astronaut.position); if (d.camera.look_target) pts.push(d.camera.look_target); });
  const o = results[0].objects;
  pts.push(o.ringed_planet.position, ...o.platforms.map(p => p.position), ...o.project_planets.map(p => p.position));
  const g = o.planetoid; pts.push([g.position[0] - g.radius, 0, g.position[2] - g.radius], [g.position[0] + g.radius, 0, g.position[2] + g.radius]);
  const rp = o.ringed_planet; pts.push([rp.position[0] + rp.ring_outer_radius, 0, rp.position[2] - rp.ring_outer_radius]);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  pts.forEach(p => { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); });
  const m = 18; x0 -= m; x1 += m; z0 -= m; z1 += m;
  const H = Math.round(W * (z1 - z0) / (x1 - x0));
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const cam = new T.OrthographicCamera(-(x1 - x0) / 2, (x1 - x0) / 2, (z1 - z0) / 2, -(z1 - z0) / 2, 0.1, 2000);
  cam.position.set(cx, 600, cz); cam.up.set(0, 0, -1); cam.lookAt(cx, 0, cz); cam.updateMatrixWorld(true);

  // force every act's scenery visible for this one render, hide sky layers, drop fog; restore after
  const saved = [];
  const sky = new Set([a.stars ? a.stars.points : null, a.starsNear, a.starsMid, a.starsFar, a.milky]);
  scene.traverse(n => {
    if (n === scene) return;
    const hide = sky.has(n);
    saved.push([n, n.visible]);
    n.visible = !hide;
  });
  // keep text label planes and the debug/HUD overlays hidden (they are camera-facing and unreadable from above)
  (a.islands || []).forEach(I => { I.cat.visible = false; I.names.forEach(nm => { nm.visible = false; }); });
  if (a.astroProcedural) a.astroProcedural.forEach(p => { p.visible = false; });
  const fog = scene.fog; scene.fog = null;
  const size = r.getSize(new T.Vector2()), pr = r.getPixelRatio();
  r.setPixelRatio(1); r.setSize(W, H, false);
  r.render(scene, cam);
  const base = r.domElement.toDataURL('image/png');
  r.setPixelRatio(pr); r.setSize(size.x, size.y, false);
  scene.fog = fog; saved.forEach(([n, vis]) => { n.visible = vis; });
  return { base, W, H, x0, x1, z0, z1 };
}, { results, W });

// annotate on a 2D canvas in the page
const annotated = await page.evaluate(({ top, results }) => new Promise(resolve => {
  const img = new Image();
  img.onload = () => {
    const { W, H, x0, x1, z0, z1 } = top;
    const c = document.createElement('canvas'); c.width = W; c.height = H + 120;
    const g = c.getContext('2d');
    g.fillStyle = '#04050a'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0);
    const X = x => (x - x0) / (x1 - x0) * W, Y = z => (z - z0) / (z1 - z0) * H; // -z is up the image
    // grid every 25 units
    g.strokeStyle = 'rgba(255,255,255,0.07)'; g.lineWidth = 1; g.font = '13px monospace'; g.fillStyle = 'rgba(255,255,255,0.35)';
    for (let x = Math.ceil(x0 / 25) * 25; x <= x1; x += 25) { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), H); g.stroke(); g.fillText('x=' + x, X(x) + 3, H - 6); }
    for (let z = Math.ceil(z0 / 25) * 25; z <= z1; z += 25) { g.beginPath(); g.moveTo(0, Y(z)); g.lineTo(W, Y(z)); g.stroke(); g.fillText('z=' + z, 4, Y(z) - 3); }
    // object outlines
    const o = results[0].objects;
    const ring = (p, rad, col, dash) => { g.setLineDash(dash || []); g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); g.arc(X(p[0]), Y(p[2]), rad / (x1 - x0) * W, 0, 6.2832); g.stroke(); g.setLineDash([]); };
    ring(o.planetoid.position, o.planetoid.radius, 'rgba(255,179,71,0.35)', [8, 6]);
    ring(o.ringed_planet.position, o.ringed_planet.ring_outer_radius, 'rgba(200,190,255,0.35)', [8, 6]);
    const COLS = ['#ffb347', '#7fd4ff', '#ffe066', '#ff7fa8', '#9dff8a', '#c79bff', '#ff9a5c'];
    results.forEach((d, i) => {
      const col = COLS[i], A = d.anchor_point, C = d.camera.position, L = d.camera.look_target || A;
      // camera -> look target sight line
      g.strokeStyle = col; g.lineWidth = 2; g.setLineDash([10, 6]);
      g.beginPath(); g.moveTo(X(C[0]), Y(C[2])); g.lineTo(X(L[0]), Y(L[2])); g.stroke(); g.setLineDash([]);
      // anchor: filled circle
      g.fillStyle = col; g.strokeStyle = '#000'; g.lineWidth = 2;
      g.beginPath(); g.arc(X(A[0]), Y(A[2]), 9, 0, 6.2832); g.fill(); g.stroke();
      // camera: square with a view-direction tick
      g.beginPath(); g.rect(X(C[0]) - 9, Y(C[2]) - 9, 18, 18); g.fill(); g.stroke();
      const lbl = (txt, x, y) => { g.font = 'bold 18px monospace'; g.lineWidth = 4; g.strokeStyle = '#000'; g.strokeText(txt, x, y); g.fillStyle = col; g.fillText(txt, x, y); };
      lbl(`${i + 1} ${d.act_name}`, X(A[0]) + 13, Y(A[2]) - 10);
      lbl(`cam ${i + 1}`, X(C[0]) + 13, Y(C[2]) + 22);
    });
    // legend
    g.font = '18px monospace'; g.fillStyle = '#ddd';
    g.fillText('Top-down (orthographic, looking down -Y; image up = -Z, right = +X). Every act\'s scenery forced visible; sky layers and fog removed.', 20, H + 36);
    g.fillText('● circle = act anchor point (path at ANCHORS[act])    ■ square = camera position at rest    dashed line = camera → look target    dashed rings = planetoid / ringed-world ring extent', 20, H + 66);
    g.fillText('Grid every 25 world units.', 20, H + 96);
    resolve(c.toDataURL('image/png'));
  };
  img.src = top.base;
}), { top: topPng, results });
fs.writeFileSync(path.join(OUT, 'top-down-all-acts.png'), Buffer.from(annotated.split(',')[1], 'base64'));
console.log('top-down', topPng.W, 'x', topPng.H, 'bounds x', topPng.x0.toFixed(1), topPng.x1.toFixed(1), 'z', topPng.z0.toFixed(1), topPng.z1.toFixed(1));

await browser.close();
