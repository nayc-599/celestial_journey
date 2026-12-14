import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { listTextureSlots } from '@gltf-transform/functions';
import sharp from 'sharp';
import { ROOT } from './common.mjs';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(path.join(ROOT, 'assets/source/astronaut_original.glb'));
for (const [i, t] of doc.getRoot().listTextures().entries()) {
  const slot = listTextureSlots(t)[0], img = Buffer.from(t.getImage());
  const meta = await sharp(img).metadata();
  const base = () => sharp(img).resize(1024, 1024, { kernel: 'lanczos3' });
  const sz = async o => ((await base().webp({ effort: 6, ...o }).toBuffer()).length / 1024).toFixed(0);
  const row = [`${i} ${slot} ch=${meta.channels} alpha=${meta.hasAlpha}`];
  for (const q of [80, 88, 92, 95]) row.push(`q${q}:${await sz({ quality: q, smartSubsample: true })}`);
  if (meta.hasAlpha) for (const aq of [50, 70, 85]) row.push(`q85/aq${aq}:${await sz({ quality: 85, alphaQuality: aq, smartSubsample: true })}`);
  row.push(`nearLossless60:${await sz({ nearLossless: true, quality: 60 })}`);
  console.log(row.join('  '));
}
