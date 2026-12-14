// Builds the home planetoid's colour and normal maps from NASA's CGI Moon Kit
// (https://svs.gsfc.nasa.gov/4720, public domain).
//   node moon-textures.mjs <lroc_color_poles_4k.tif> <ldem_16_uint.tif>
// Both maps are the near-side hemisphere (longitude -90..+90) at 2048x2048. The site maps it
// twice around the sphere with mirrored wrapping, which doubles the texel density.
import sharp from 'sharp';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const [colorSrc, demSrc] = process.argv.slice(2);
if (!colorSrc || !demSrc) { console.error('usage: moon-textures.mjs <color.tif> <ldem.tif>'); process.exit(1); }
const S = 2048;
const TINT = [0xa8, 0x8d, 0x72], TINT_AMT = 0.3, SATURATION = 0.45, GAIN = 1.0;
const SLOPE = +(process.env.SLOPE || 2.2);          // relief exaggeration baked into the normal map

// colour: near side, desaturated, pulled 30% toward #a88d72 at equal brightness
{
  const meta = await sharp(colorSrc, { limitInputPixels: false }).metadata();
  const w = meta.width, h = meta.height;
  const { data, info } = await sharp(colorSrc, { limitInputPixels: false })
    .extract({ left: Math.round(w / 4), top: 0, width: Math.round(w / 2), height: h })
    .resize(S, S, { kernel: 'lanczos3', fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const ch = info.channels, out = Buffer.alloc(S * S * 3);
  const tl = 0.2126 * TINT[0] + 0.7152 * TINT[1] + 0.0722 * TINT[2];
  let sum = 0;
  for (let i = 0, o = 0; i < data.length; i += ch, o += 3) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    sum += l;
    for (let k = 0; k < 3; k++) {
      const des = l + (data[i + k] - l) * SATURATION;
      const tinted = TINT[k] * (l / tl);
      out[o + k] = Math.max(0, Math.min(255, Math.round((des + (tinted - des) * TINT_AMT) * GAIN)));
    }
  }
  console.log('colour mean luma', (sum / (S * S)).toFixed(1));
  const f = path.join(ROOT, 'assets/planetoid-color.webp');
  const r = await sharp(out, { raw: { width: S, height: S, channels: 3 } }).webp({ quality: 82, effort: 6 }).toFile(f);
  console.log(f, r.size);
}

// normal map from the laser-altimeter elevation model
{
  const meta = await sharp(demSrc, { limitInputPixels: false }).metadata();
  const w = meta.width, h = meta.height;
  const { data } = await sharp(demSrc, { limitInputPixels: false })
    .extract({ left: Math.round(w / 4), top: 0, width: Math.round(w / 2), height: h })
    .resize(S, S, { kernel: 'lanczos3', fit: 'fill' }).toColourspace('grey16').raw({ depth: 'ushort' }).toBuffer({ resolveWithObject: true });
  const H = new Uint16Array(data.buffer, data.byteOffset, S * S);
  const metresPerPx = (Math.PI * 1737400) / S;            // 180 degrees of arc across S texels
  const k = 0.5 * SLOPE / (2 * metresPerPx);              // ldem units are half metres
  const out = Buffer.alloc(S * S * 3);
  const at = (x, y) => H[Math.max(0, Math.min(S - 1, y)) * S + Math.max(0, Math.min(S - 1, x))];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * k;
    const dy = (at(x, y - 1) - at(x, y + 1)) * k;         // image rows run down, v runs up
    const len = Math.hypot(dx, dy, 1), o = (y * S + x) * 3;
    out[o] = Math.round((-dx / len * 0.5 + 0.5) * 255);
    out[o + 1] = Math.round((-dy / len * 0.5 + 0.5) * 255);
    out[o + 2] = Math.round((1 / len * 0.5 + 0.5) * 255);
  }
  const f = path.join(ROOT, 'assets/planetoid-normal.webp');
  const r = await sharp(out, { raw: { width: S, height: S, channels: 3 } }).webp({ quality: 88, effort: 6 }).toFile(f);
  console.log(f, r.size);
}
