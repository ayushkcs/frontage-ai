/**
 * Runs the compositor and the quality gate against a frontage already on disk.
 *
 * Generation is the expensive stage, and calibrating it by running the whole
 * pipeline means paying for discovery, Street View and qualification every
 * time. This exercises the real `composite()` and `judgeComposite()` against a
 * saved photograph, so a prompt change costs one generation to evaluate.
 *
 *   node --experimental-strip-types --import ./scripts/alias-hooks-register.mjs \
 *     scripts/compose-once.mjs <frontage.jpg> <product-id> "<Venue Name>" [existing-composite.jpg]
 *
 * Passing a fourth argument skips generation and only runs the quality gate
 * over an image produced earlier — useful when iterating on the judge rather
 * than the brief, and the cheapest call in the system.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { productById } from '@/config/catalogue';
import { composite } from '@/services/compositor';
import { dimensions, measureSceneChange } from '@/services/imaging';
import { loadProductImage } from '@/services/product-assets';
import { judgeComposite } from '@/services/vision';

const [file, productId = 'noir-cylinder', venueName = 'the venue', existing] = process.argv.slice(2);
if (!file) throw new Error('usage: compose-once <frontage.jpg> [product-id] [venue name]');

const frontage = new Uint8Array(readFileSync(file));
const product = productById(productId);
const size = await dimensions(frontage);
const venue = { name: venueName, address: 'London', primaryType: null, types: [] };

console.log(`${venueName} · ${product.name} · ${size.width}x${size.height}`);

const started = Date.now();
const result = existing
  ? await reuse(existing)
  : await composite({
      frontage,
      productReference: await loadProductImage(product),
      product,
      venueName,
      size,
      priorFailure: undefined,
    });
console.log(
  existing ? `reusing ${existing}` : `generated in ${((Date.now() - started) / 1000).toFixed(1)}s`,
);

async function reuse(path) {
  const image = new Uint8Array(readFileSync(path));
  return { image, change: await measureSceneChange(frontage, image) };
}
console.log(
  'scene change — total %s%%, upper %s%%, lower %s%%',
  (result.change.total * 100).toFixed(1),
  (result.change.upper * 100).toFixed(1),
  (result.change.lower * 100).toFixed(1),
);

if (!existing) {
  const out = file.replace(/\.(jpe?g|png)$/i, '') + `.${productId}.out.jpg`;
  writeFileSync(out, Buffer.from(result.image));
  console.log('wrote', out);
}

const quality = await judgeComposite({
  original: frontage,
  productReference: await loadProductImage(product),
  composite: result.image,
  product,
  venue,
});
console.log('quality', JSON.stringify(quality, null, 2));
