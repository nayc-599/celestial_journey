// Phase 58: bake the Mixamo idles onto the astronaut's rig. Runs in the real page (so the rig,
// its rest pose and its slots are the ones the site uses): the FBX clips are parsed with
// three's FBXLoader, each mapped bone's rotation away from the T-pose is carried over in
// world space onto the matching bone of the astronaut, and the result is written as offsets
// from the bind pose in the same convention as POSES (Euler XYZ, radians), 20 frames a second.
// Rotations only: root motion and hip translation are not carried over.
//   node mocapbake.mjs <three r128 dir> [out file]      (FBX from reference/mocap/)
import { open, ROOT } from './common.mjs';
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
const three = process.argv[2], outFile = process.argv[3] || path.join(ROOT, 'assets/astronaut-idle.bin');
const CLIPS = [['breathe', 'Breathing Idle.fbx'], ['happy', 'Happy Idle.fbx'], ['look', 'Look Around.fbx']];
export const MAP = { hips: 'Hips', spine: 'Spine', chest: 'Spine2', neck: 'Neck', head: 'Head',
  shoulderL: 'LeftShoulder', upperArmL: 'LeftArm', foreArmL: 'LeftForeArm', handL: 'LeftHand',
  shoulderR: 'RightShoulder', upperArmR: 'RightArm', foreArmR: 'RightForeArm', handR: 'RightHand',
  thighL: 'LeftUpLeg', shinL: 'LeftLeg', footL: 'LeftFoot', thighR: 'RightUpLeg', shinR: 'RightLeg', footR: 'RightFoot' };
const { page, close } = await open({ width: 800, height: 600, dpr: 1, query: 'debug=1' });
page.on('console', m => { if (m.type() === 'error') console.log('[console]', m.text()); });
await page.addScriptTag({ path: path.join(three, 'examples/js/libs/fflate.min.js') });
await page.addScriptTag({ path: path.join(three, 'examples/js/loaders/FBXLoader.js') });
const out = [];
for (const [name, file] of CLIPS) {
  const b64 = fs.readFileSync(path.join(ROOT, 'reference/mocap', file)).toString('base64');
  const r = await page.evaluate(async ([b64, MAP, name]) => {
    const T = THREE, c = window.__cj, rig = c.rig, FPS = 20;
    const buf = Uint8Array.from(atob(b64), ch => ch.charCodeAt(0)).buffer;
    const fbx = new T.FBXLoader().parse(buf, ''), clip = fbx.animations[0];
    const sb = {}; fbx.traverse(o => { if (o.isBone || o.type === 'Bone' || /mixamorig/.test(o.name)) sb[o.name.replace(/^mixamorig:?/, '')] = o; });
    // world rotation of a source bone, within the FBX's own root
    const sq = b => { const q = new T.Quaternion(); const ch = []; for (let o = b; o && o !== fbx; o = o.parent) ch.push(o); for (let i = ch.length - 1; i >= 0; i--) q.multiply(ch[i].quaternion); return q; };
    const sp = b => { fbx.updateMatrixWorld(true); return new T.Vector3().setFromMatrixPosition(b.matrixWorld); };
    // the astronaut: everything in the space of this.astro, from rest quaternions
    const chainOf = b => { const ch = []; for (let o = b; o && o !== c.astro; o = o.parent) ch.push(o); return ch.reverse(); };
    const restL = o => o.userData.restQ || o.quaternion;
    const slots = Object.keys(MAP).filter(k => rig[k] && sb[MAP[k]]);
    const depth = k => chainOf(rig[k]).length; slots.sort((a, b) => depth(a) - depth(b));
    const slotOf = new Map(slots.map(k => [rig[k], k]));
    const restW = {}, restP = {};
    { const tmpM = new T.Matrix4(), acc = new T.Matrix4();
      for (const k of Object.keys(rig)) { const ch = chainOf(rig[k]); const q = new T.Quaternion(); acc.identity();
        for (const o of ch) { q.multiply(restL(o)); tmpM.compose(o.position, restL(o), o.scale); acc.multiply(tmpM); }
        restW[k] = q; restP[k] = new T.Vector3().setFromMatrixPosition(acc); } }
    const front = c._astroFrontSign || 1, Y180 = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI);
    // source rest (the pose the file opens in) and its bone directions
    const s0 = {}, sd = {}; for (const k of slots) s0[k] = sq(sb[MAP[k]]);
    const CH = { shoulderL: 'upperArmL', upperArmL: 'foreArmL', foreArmL: 'handL', shoulderR: 'upperArmR', upperArmR: 'foreArmR', foreArmR: 'handR', thighL: 'shinL', shinL: 'footL', thighR: 'shinR', shinR: 'footR' };
    const align = {}, info = {};
    for (const k of slots) { align[k] = new T.Quaternion(); const ck = CH[k]; if (!ck || !rig[ck] || !sb[MAP[ck]]) continue;
      const ds = sp(sb[MAP[ck]]).sub(sp(sb[MAP[k]])).normalize(); if (front < 0) ds.applyQuaternion(Y180);
      const dt = restP[ck].clone().sub(restP[k]).normalize();
      align[k].setFromUnitVectors(dt, ds); info[k] = { src: ds.toArray().map(v => +v.toFixed(2)), dst: dt.toArray().map(v => +v.toFixed(2)), deg: +(2 * Math.acos(Math.min(1, Math.abs(align[k].w))) * 57.2958).toFixed(1) }; }
    const mixer = new T.AnimationMixer(fbx); mixer.clipAction(clip).play();
    const n = Math.round(clip.duration * FPS), data = [], e = new T.Euler(), prev = {};
    const world = new Map();
    for (let f = 0; f < n; f++) {
      mixer.setTime(f / FPS); world.clear(); const row = [];
      const W = {};
      for (const k of slots) {
        const D = sq(sb[MAP[k]]).multiply(s0[k].clone().invert()); if (front < 0) D.premultiply(Y180).multiply(Y180.clone().invert());
        const want = D.multiply(align[k]).multiply(restW[k]);
        // parent's world this frame: slot ancestors as solved, the rest at their rest
        const ch = chainOf(rig[k]), pw = new T.Quaternion(); for (let i = 0; i < ch.length - 1; i++) { const o = ch[i], sk = slotOf.get(o); pw.multiply(sk && W[sk] ? W[sk].local : restL(o)); }
        const local = pw.clone().invert().multiply(want); W[k] = { local };
        const off = rig[k].userData.restQ.clone().invert().multiply(local); e.setFromQuaternion(off, 'XYZ');
        const v = [e.x, e.y, e.z], p = prev[k];
        if (p) for (let a = 0; a < 3; a++) { while (v[a] - p[a] > Math.PI) v[a] -= 2 * Math.PI; while (v[a] - p[a] < -Math.PI) v[a] += 2 * Math.PI; }
        prev[k] = v; row.push(v[0], v[1], v[2]);
      }
      data.push(row);
    }
    const P = k => restP[k] ? restP[k].toArray().map(v => +v.toFixed(2)) : null;
    return { name, fps: FPS, n, dur: clip.duration, slots, data, info, front, rest: { hips: P('hips'), head: P('head'), handL: P('handL'), handR: P('handR'), footL: P('footL') }, bones: Object.keys(sb).length,
      rigNames: Object.fromEntries(Object.keys(MAP).map(k => [k, [rig[k] ? rig[k].name : null, sb[MAP[k]] ? sb[MAP[k]].name : null]])) };
  }, [b64, MAP, name]);
  console.log(`${name}: ${r.dur.toFixed(2)} s, ${r.n} frames at ${r.fps}, ${r.slots.length} slots, ${r.bones} source bones; front ${r.front}`);
  if (name === 'breathe') { console.log('rest (astro space):', JSON.stringify(r.rest)); console.log('rest alignment per bone (source dir, astronaut dir, degrees apart):'); for (const k in r.info) console.log('  ' + k, JSON.stringify(r.info[k])); console.log('map:'); for (const k in r.rigNames) console.log(`  ${r.rigNames[k][1]} -> ${r.rigNames[k][0]}  (${k})`); }
  let mx = 0; for (const row of r.data) for (const v of row) mx = Math.max(mx, Math.abs(v));
  console.log('  largest offset ' + (mx * 57.2958).toFixed(0) + ' deg');
  out.push(r);
}
await close();
// pack: a JSON header, then int16 (radians x 8192), gzipped
const head = { v: 1, q: 8192, clips: out.map(r => ({ name: r.name, fps: r.fps, n: r.n, slots: r.slots })) };
let hj = JSON.stringify(head); if (hj.length % 2) hj += ' ';
const hb = Buffer.from(hj), parts = [Buffer.alloc(4), hb];
parts[0].writeUInt32LE(hb.length, 0);
for (const r of out) { const a = new Int16Array(r.n * r.slots.length * 3); let i = 0; for (const row of r.data) for (const v of row) a[i++] = Math.max(-32767, Math.min(32767, Math.round(v * 8192))); parts.push(Buffer.from(a.buffer)); }
const raw = Buffer.concat(parts), gz = zlib.gzipSync(raw, { level: 9 });
fs.writeFileSync(outFile, gz);
console.log(`${outFile}: ${gz.length} bytes (${raw.length} before gzip)`);
