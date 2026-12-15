// Phase 43: what glows near the figure at a pinned frame.  node probe43.mjs k q
import { open, atRest } from './common.mjs';
const k = +process.argv[2], q = +process.argv[3];
const { page, close } = await open({ width: 1280, height: 720, dpr: 1, query: 'debug=1' });
await page.evaluate(a => { const c = window.__cj; c.collected = c.collected.map(() => true); if (c.act !== a) c.jumpTo(a); }, k - 1);
await page.waitForTimeout(300); await page.waitForFunction(atRest, null, { timeout: 90000, polling: 100 }); await page.waitForTimeout(5000);
await page.evaluate(([k, q]) => { const c = window.__cj; c.trBegin(k, 0); c.tr.pin = q; }, [k, q]);
await page.waitForTimeout(900);
const A = await page.evaluate(() => { const c = window.__cj, v = new THREE.Vector3(); c.chest.holder.getWorldPosition(v).project(c.camera); return [(v.x * 0.5 + 0.5) * innerWidth, (0.5 - v.y * 0.5) * innerHeight]; });
const clip = { x: Math.max(0, A[0] - 60), y: Math.max(0, A[1] - 60), width: 120, height: 120 };
const out = process.argv[4];
await page.screenshot({ path: out + '/0-all.png', clip });
const tests = { 'a-chest': "c.chestUpdate = () => { c.chest.holder.visible = false; }", 'b-astro': "c.astro.traverse(o => { if (o.isMesh || o.isSprite) o.visible = false; })", 'c-lights': "c.scene.traverse(o => { if (o.isLight) o.visible = false; })" };
for (const [n, code] of Object.entries(tests)) {
  await page.evaluate(code => { new Function('c', code)(window.__cj); }, code);
  await page.waitForTimeout(600);
  await page.screenshot({ path: out + '/1-no-' + n + '.png', clip });
}
await close();
